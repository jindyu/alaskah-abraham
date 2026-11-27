/**
 * 장 흐름·이어하기 회귀 테스트 (외부 검토가 재현한 문제들):
 *  1 재생 중 기록된 선택이 떨어지면 0 으로 자동 응답하지 않고 진짜 선택지를 띄운다 / 새 장의 기록에 이전 장이 섞이지 않는다
 *  2 장 경계(새 장 불러오기, 들어가는 연출 전)에 저장 훅이 불린다
 *  3 장 선택으로 다시 하던 장의 저장을 이어하면 루프가 비지 않는다
 *  4 장이 바뀐 뒤 이전 장 대상으로 가던 클릭 이동은 실행되지 않는다
 *  5 들어가는 연출이 플레이어를 옮겨도 연출이 끝나면 저장 위치로 돌아온다
 *  8 아우트로를 마치면 아우트로를 다시 불러오지 않고 끝난 상태(장 선택)로 둔다
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.setConfig({ testTimeout: 180000 });
import * as THREE from 'three';
import { StageManager } from '../src/world/stageManager';
import { Interactions, type Interactable } from '../src/systems/interaction';
import { createChapterFlow } from '../src/game/chapterFlow';
import { createGameState, loopSignature, type GameState } from '../src/game/gameState';
import { ChapterLog, serializeLog } from '../src/game/chapterLog';
import { buildSnapshot, resumeFromSave } from '../src/game/saveSession';
import { createWalkState, resolveMove, cancelWalk } from '../src/game/playerMotion';
import { SAFETY_NET_ID } from '../src/game/guidance';
import { Cutscene, type Step } from '../src/systems/cutscene/cutscene';
import { cancelTimers } from '../src/game/timers';
import type { SaveData } from '../src/systems/save';

function noop(): any {
  return new Proxy(function () {}, { get: (_t, p) => (p === 'then' || p === Symbol.toPrimitive || p === Symbol.iterator ? undefined : noop()), apply: () => noop(), set: () => true });
}
function makeHud(): any {
  const toasts: string[] = [];
  const store: Record<string | symbol, unknown> = {
    toasts,
    toast: (key: string) => { toasts.push(key); },
    codex: { open: false, entries: [] },
    chapterSelect: { open: false, bookIndex: 0, chapterIndex: 0 },
    pauseMenu: { open: false }, help: { open: false },
    choice: null,
  };
  return new Proxy(store, { get: (t, p) => (p in t ? t[p] : noop()), set: (t, p, v) => { t[p] = v; return true; } });
}

interface Harness {
  state: GameState; hud: any; interactions: Interactions; log: ChapterLog; sm: StageManager; player: { root: THREE.Object3D; face: () => void };
  loads: boolean[]; flow: ReturnType<typeof createChapterFlow>;
}

function harness(state: GameState, onLoaded?: (boot: boolean) => void, finishCutscenes = false): Harness {
  const sm = new StageManager(new THREE.Scene());
  const hud = makeHud();
  const interactions = new Interactions();
  const log = new ChapterLog();
  interactions.onAct = (id) => log.recordAct(id);
  const player = { root: new THREE.Object3D(), face: () => undefined };
  const loads: boolean[] = [];
  const flow = createChapterFlow({
    state, hasSave: true, hud, audio: noop(), crowd: noop(), particles: noop(), interactions,
    cutscene: { running: false, tag: '', abort: () => undefined, play(_s: Step[], onDone?: () => void) { if (finishCutscenes) onDone?.(); /* 아니면 연출은 끝나지 않은 채로 둔다 */ } } as any,
    cutsceneEngine: { running: false, stop: () => undefined, playSequence: () => undefined } as any,
    stageManager: sm, player: player as any, chapterLog: log, sceneCtx: { ...noop(), stageManager: sm },
    applyAtmosphere: () => undefined, setHero: () => undefined,
    onChapterLoaded: (boot) => { loads.push(boot); onLoaded?.(boot); },
  });
  return { state, hud, interactions, log, sm, player, loads, flow };
}

const savedFrom = (snap: Omit<SaveData, 'version' | 'savedAt'>): SaveData => ({ ...snap, version: 1, savedAt: 1 });

afterEach(() => { vi.useRealTimers(); cancelTimers(); });

describe('#1 재생 중 기록된 선택이 떨어지면 진짜 선택지를 띄운다', () => {
  it('4권 중보 기도: 첫 대답 뒤 저장 → 이어하기는 둘째 선택지에서 멈추고 1장으로 넘어가지 않는다', () => {
    vi.useFakeTimers();
    const s1 = createGameState(null);
    s1.playSeconds = 30;
    const a = harness(s1);
    a.flow.loadChapter(4, 0);
    for (const id of ['visitors_wash_feet', 'visitors_bake_bread', 'dining_table', 'intercession_spot']) a.interactions.get(id)!.act();
    expect(a.hud.choice).toBeTruthy();
    a.hud.choice.onSelect(1); // 첫 대답 — 다음 물음은 1.2초 뒤
    const saved = savedFrom(buildSnapshot(s1, a.log, 3, 4, a.sm.stage?.id));
    const savedEntries = a.log.entries.slice();
    cancelTimers();

    const s2 = createGameState(saved);
    const b = harness(s2);
    b.flow.loadChapter(s2.book, s2.chapter);
    resumeFromSave(saved, s2, b.player as any, b.interactions, b.log, b.hud);
    expect([s2.book, s2.chapter]).toEqual([4, 0]);
    expect(b.log.replaying).toBe(false);
    expect(b.hud.choice, '둘째 물음이 진짜 선택지로 떠 있다').toBeTruthy();
    expect(b.log.entries).toEqual(savedEntries);
    b.hud.choice.onSelect(0); // 이제 플레이어가 고른 것은 기록된다
    expect(b.log.entries).toEqual([...savedEntries, { k: 'c', i: 0 }]);
    expect([s2.book, s2.chapter]).toEqual([4, 0]);
  });

  it('재생된 행동이 장을 끝내면 새 장의 기록에 이전 장의 기록이 들어가지 않는다', () => {
    const s = createGameState(null);
    s.book = 6; s.chapter = 0; s.playSeconds = 30;
    const entries = [{ k: 'a' as const, id: 'machpelah_tomb' }, { k: 'a' as const, id: 'machpelah_tomb' }];
    const saved: SaveData = { version: 1, savedAt: 1, playSeconds: 30, story: { book: 6, chapter: 0, flags: { ['chlog:' + serializeLog(6, 0, entries)]: true } } };
    const st = createGameState(saved);
    const h = harness(st);
    h.flow.loadChapter(6, 0);
    resumeFromSave(saved, st, h.player as any, h.interactions, h.log, h.hud);
    expect([st.book, st.chapter]).toEqual([6, 1]);
    expect(h.log.replaying).toBe(false);
    expect(h.log.entries).toEqual([]);
  });

  it('ChapterLog: 재생 중 reset 은 재생을 끝내고, 뒤늦은 endReplay 는 아무것도 하지 않는다', () => {
    const log = new ChapterLog();
    let ends = 0;
    log.onReplayEnd = () => { ends++; };
    log.startReplay([{ k: 'a', id: 'x' }]);
    log.reset();
    expect(log.replaying).toBe(false);
    log.endReplay([{ k: 'a', id: 'x' }]);
    expect(log.entries).toEqual([]);
    expect(ends).toBe(0);
  });
});

describe('#2 장 경계에서 저장 훅이 불린다 (들어가는 연출 전, 끝낸 장 포함)', () => {
  it('첫 불러오기는 boot, 다음 장으로 넘어갈 때는 끝낸 장이 표시된 상태로 불린다', () => {
    const s = createGameState(null);
    s.playSeconds = 30;
    const seen: Array<{ boot: boolean; done: boolean; at: string }> = [];
    const h = harness(s, (boot) => seen.push({ boot, done: s.doneChapters.has('6:0'), at: `${s.book}:${s.chapter}` }), true);
    h.flow.loadChapter(6, 0);
    h.interactions.get('machpelah_tomb')!.act(); // 애도 자막이 끝나면 장을 마치고 6:1 로
    expect(seen).toEqual([{ boot: true, done: false, at: '6:0' }, { boot: false, done: true, at: '6:1' }]);
  });
});

describe('#3 장 선택으로 다시 하던 장의 저장을 이어하면 루프가 그대로다', () => {
  it('끝낸 장을 다시 하다 저장 → 이어하기에 진행과 행동이 남아 있다', () => {
    const s1 = createGameState(null);
    s1.playSeconds = 30;
    s1.loopsDone.add(loopSignature(6, ['ephron_scale'], 1));
    const a = harness(s1);
    a.flow.loadChapter(6, 1, true); // 장 선택으로 다시 들어옴
    expect(a.interactions.get('ephron_scale')).toBeTruthy();
    a.interactions.get('ephron_scale')!.act(); // 흥정 선택지가 열린 채 저장
    const saved = savedFrom(buildSnapshot(s1, a.log, 1, 1, a.sm.stage?.id));
    expect(saved.story.flags?.['replay:6:1']).toBe(true);

    const s2 = createGameState(saved);
    expect(s2.forceLoop).toBe(true);
    const b = harness(s2);
    b.flow.loadChapter(s2.book, s2.chapter);
    resumeFromSave(saved, s2, b.player as any, b.interactions, b.log, b.hud);
    expect(b.interactions.get('ephron_scale')).toBeTruthy();
    expect(b.interactions.get(SAFETY_NET_ID)).toBeUndefined();
    expect(b.hud.choice).toBeTruthy();
    expect(b.log.entries).toEqual(a.log.entries);
  });
  it('다시 하는 중이 아니면 끝낸 루프는 여전히 비운다', () => {
    const s = createGameState(null);
    s.playSeconds = 30;
    s.loopsDone.add(loopSignature(6, ['machpelah_tomb'], 0));
    const h = harness(s);
    h.flow.loadChapter(6, 0);
    expect(h.interactions.get('machpelah_tomb')).toBeUndefined();
  });
});

describe('#4 등록이 풀린 상호작용으로 가던 클릭 이동은 실행하지 않는다', () => {
  const out = { x: 0, z: 0, run: false };
  const mk = (id: string, hit: { n: number }): Interactable => ({ id, pos: () => ({ x: 0, z: 0 }), height: 1, r: 1, label: () => 'x', act: () => { hit.n++; } });
  it('도착했을 때 대상이 더는 등록돼 있지 않으면 건너뛴다', () => {
    const reg = new Interactions();
    const hit = { n: 0 };
    const it = mk('old', hit);
    reg.add(it);
    const walk = createWalkState();
    walk.on = true; walk.act = it;
    reg.clear(); // 장이 바뀜
    resolveMove(new Set(), walk, 0, 0, out, reg);
    expect(hit.n).toBe(0);
    expect(walk.act).toBeNull();
    // 등록돼 있으면 실행
    reg.add(it);
    walk.on = true; walk.act = it;
    resolveMove(new Set(), walk, 0, 0, out, reg);
    expect(hit.n).toBe(1);
  });
  it('cancelWalk 는 목적지와 대상을 지운다', () => {
    const walk = createWalkState();
    walk.on = true; walk.act = mk('a', { n: 0 });
    cancelWalk(walk);
    expect(walk.on).toBe(false);
    expect(walk.act).toBeNull();
  });
});

describe('#5 진행을 되살린 이어하기: 들어가는 연출이 끝나면 저장 위치로 돌아온다', () => {
  it('연출이 플레이어를 옮겨도 연출 종료 뒤 저장 위치', () => {
    const entries = [{ k: 'a' as const, id: 'ephron_scale' }];
    const saved: SaveData = { version: 1, savedAt: 1, playSeconds: 30, player: { x: 1.25, z: -2.5 }, story: { book: 6, chapter: 1, flags: { ['chlog:' + serializeLog(6, 1, entries)]: true } } };
    const s = createGameState(saved);
    const h = harness(s);
    h.flow.loadChapter(6, 1);
    const staging = new Cutscene({});
    staging.play([{ wait: 10 }], undefined, 'staging_6_1');
    resumeFromSave(saved, s, h.player as any, h.interactions, h.log, h.hud, staging);
    expect(h.player.root.position.x).toBe(1.25);
    h.player.root.position.set(9, 0, 9); // 연출의 걷기
    staging.abort();
    expect(h.player.root.position.x).toBe(1.25);
    expect(h.player.root.position.z).toBe(-2.5);
  });
});

describe('#8 아우트로를 마치면 끝난 상태로 둔다', () => {
  it('아우트로를 다시 불러오지 않고 장 선택을 연다', () => {
    const s = createGameState(null);
    s.playSeconds = 30;
    const h = harness(s);
    h.flow.loadChapter(7, 0);
    h.flow.setupInteractiveLoop(); // 아우트로 대본 종료
    const before = h.loads.length;
    h.interactions.get(SAFETY_NET_ID)!.act();
    expect(h.loads.length, '아우트로를 다시 불러오지 않는다').toBe(before);
    expect([s.book, s.chapter]).toEqual([7, 0]);
    expect(s.doneChapters.has('7:0')).toBe(true);
    expect(h.hud.chapterSelect.open).toBe(true);
  });
});
