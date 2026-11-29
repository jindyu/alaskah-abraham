import { beforeEach, describe, expect, it, vi } from 'vitest';

// 실제 무대(StageManager)를 짓는 시험이라 느린 기계에서 기본 5초를 넘길 수 있다
vi.setConfig({ testTimeout: 180000 });
import * as THREE from 'three';
import { StageManager } from '../src/world/stageManager';
import { Interactions } from '../src/systems/interaction';
import { createChapterFlow } from '../src/game/chapterFlow';
import { createGameState, type GameState } from '../src/game/gameState';
import { ChapterLog, serializeLog, wrapHud } from '../src/game/chapterLog';
import { buildSnapshot, collectCodex, restoreCodex, resumeFromSave } from '../src/game/saveSession';
import { SaveLifecycle, type SaveGate, type WriteOutcome } from '../src/game/saveLifecycle';
import { setupBook6Actions } from '../src/systems/actions/book6Actions';
import { entersFinale, nextChapterTarget } from '../src/game/progression';
import { SAFETY_NET_ID } from '../src/game/guidance';
import { BOOKS } from '../src/data/books';
import { forgetSeen, importIntoSlot, isSlotLocked, readSave, writeSave, writeSaveDetail } from '../src/systems/save';
import type { SaveData } from '../src/systems/save';
import type { Step } from '../src/systems/cutscene/cutscene';

function noop(): any {
  return new Proxy(function () {}, { get: (_t, p) => (p === 'then' || p === Symbol.toPrimitive || p === Symbol.iterator ? undefined : noop()), apply: () => noop(), set: () => true });
}
/** 값은 저장하고, 모르는 메서드는 아무것도 안 하는 HUD (도감·토스트는 실제 모양) */
function makeHud(): any {
  const toasts: string[] = [];
  const store: Record<string | symbol, unknown> = {
    toasts,
    toast: (key: string) => { toasts.push(key); },
    codex: { open: false, entries: [{ id: 'sarah_death', unlocked: false, title: '사라' }, { id: 'machpelah_purchase', unlocked: false, title: '막벨라' }] },
    choice: null,
  };
  return new Proxy(store, { get: (t, p) => (p in t ? t[p] : noop()), set: (t, p, v) => { t[p] = v; return true; } });
}

interface Harness {
  state: GameState; hud: any; interactions: Interactions; log: ChapterLog; sm: StageManager; player: { root: THREE.Object3D; face: () => void };
  played: Array<{ tag?: string; onDone?: () => void }>; sequences: number;
  flow: ReturnType<typeof createChapterFlow>;
}

function harness(state: GameState): Harness {
  const sm = new StageManager(new THREE.Scene());
  const hud = makeHud();
  const interactions = new Interactions();
  const log = new ChapterLog();
  interactions.onAct = (id) => log.recordAct(id);
  const player = { root: new THREE.Object3D(), face: () => undefined };
  const h: Partial<Harness> = { state, hud, interactions, log, sm, player, played: [], sequences: 0 };
  h.flow = createChapterFlow({
    state, hasSave: true, hud, audio: noop(), crowd: noop(), particles: noop(), interactions,
    cutscene: { running: false, tag: '', abort: () => undefined, play(_s: Step[], onDone?: () => void, tag?: string) { h.played!.push({ tag, onDone }); } } as any,
    cutsceneEngine: { running: false, stop: () => undefined, playSequence: () => { h.sequences!++; } } as any,
    stageManager: sm, player: player as any, chapterLog: log, sceneCtx: { ...noop(), stageManager: sm },
    applyAtmosphere: () => undefined, setHero: () => undefined,
  });
  return h as Harness;
}

function savedFrom(snap: Omit<SaveData, 'version' | 'savedAt'>): SaveData {
  return { ...snap, version: 1, savedAt: 1 };
}

describe('#1 hud.choice 를 직접 열어도 선택이 기록·재생된다 (wrapHud set 트랩)', () => {
  it('평소에는 고른 번호를 기록하고, 재생 중에는 띄우지 않고 기록값으로 곧바로 응답한다', () => {
    const log = new ChapterLog();
    const raw: any = { choice: null };
    const w = wrapHud(raw, log);
    const picked: number[] = [];
    w.choice = { prompt: 'q', options: [], selectedIndex: 0, onSelect: (i: number) => { picked.push(i); w.choice = null; } };
    expect(raw.choice).not.toBeNull();
    raw.choice.onSelect(1); // HUD 가 고른 번호로 부른다
    expect(log.entries).toEqual([{ k: 'c', i: 1 }]);
    expect(raw.choice).toBeNull();

    log.startReplay([{ k: 'c', i: 1 }]);
    w.choice = { prompt: 'q', options: [], selectedIndex: 0, onSelect: (i: number) => { picked.push(i); w.choice = null; } };
    log.endReplay([{ k: 'c', i: 1 }]);
    expect(raw.choice).toBeNull(); // 재생 중에는 화면에 띄우지 않는다
    expect(picked).toEqual([1, 1]);
    expect(log.entries).toEqual([{ k: 'c', i: 1 }]); // 재생은 다시 기록하지 않는다
  });

  it('6권: 에브론 흥정(직접 연 선택지) 뒤의 저장을 이어하면 매입을 마친 상태로 돌아온다', () => {
    const s1 = createGameState(null);
    s1.book = 6; s1.chapter = 1; s1.playSeconds = 30; // 에브론의 흥정은 6권 2장(장 번호 1)의 사건
    const a = harness(s1);
    a.flow.loadChapter(6, 1);
    a.interactions.get('ephron_scale')!.act();
    expect(a.hud.choice).toBeTruthy();
    a.hud.choice.onSelect(1);
    expect(a.log.entries).toEqual([{ k: 'a', id: 'ephron_scale' }, { k: 'c', i: 1 }]);
    const saved = savedFrom(buildSnapshot(s1, a.log, 1, 2, a.sm.stage?.id));

    const s2 = createGameState(saved);
    const b = harness(s2);
    b.flow.loadChapter(s2.book, s2.chapter);
    resumeFromSave(saved, s2, b.player as any, b.interactions, b.log, b.hud);
    // 매입(선택)이 이 장의 끝이다: 재생이 매입 장면을 곧바로 끝내면 두 번째 누름 없이 다음 장(이삭의 위로)으로 넘어간다
    expect([s2.book, s2.chapter]).toEqual([6, 2]);
    expect(b.interactions.get('ephron_scale')).toBeUndefined();
    expect(b.hud.choice).toBeFalsy(); // 재생이 선택지를 화면에 남기지 않는다
  });
});

describe('#2 장 대본이 끝나도 되살린 진행이 지워지지 않고, 저장 당시 무대로 돌아온다', () => {
  it('대본 재생 종료(onChapterComplete → setupInteractiveLoop)가 이미 건 루프를 다시 걸지 않는다', () => {
    const s = createGameState(null);
    s.book = 6; s.chapter = 0; s.playSeconds = 30;
    const h = harness(s);
    h.flow.loadChapter(6, 0);
    h.interactions.get('machpelah_tomb')!.act();
    h.flow.setupInteractiveLoop(); // 컷신 엔진이 대본을 마칠 때 부르는 것
    expect(h.interactions.get('machpelah_tomb')!.label()).toBeNull(); // 애도를 마친 상태 유지 (자막 뒤 곧바로 장이 끝난다)
    expect(h.hud.goalProgress?.current).toBe(1);
  });

  it('1권: 풀무불 무대에서 한 저장은 이어하기 뒤 풀무불 무대로 돌아오고 위치도 그 무대 기준이다', () => {
    const saved: SaveData = {
      version: 1, savedAt: 1, playSeconds: 30, stageId: 'ur_furnace', player: { x: 0.5, z: 1.5 },
      story: { book: 1, chapter: 2, flags: { ['chlog:' + serializeLog(1, 2, [{ k: 'a', id: 'no_such_act' }])]: true } },
    };
    const s = createGameState(saved);
    expect(s.resumeStageId).toBe('ur_furnace');
    const h = harness(s);
    h.flow.loadChapter(s.book, s.chapter);
    expect(h.sm.stage?.id).toBe('ur_palace'); // 3장(니므롯)의 명세 무대
    resumeFromSave(saved, s, h.player as any, h.interactions, h.log, h.hud);
    expect(h.sm.stage?.id).toBe('ur_furnace');
    expect(h.player.root.position.x).toBe(0.5);
    expect(h.player.root.position.z).toBe(1.5);
    expect(s.resumeStageId).toBeNull();
  });
});

describe('#3 6권은 장마다 그 장의 사건만 — 애도로 되돌아가지 않고, 엘리에셀의 심부름 전에는 죽음이 없다', () => {
  const ids = (i: Interactions): string[] => [...i.values()].map((v) => v.id);
  it('0장(사라의 죽음)에는 안식·파견이 없고, 장을 끝내면 다음 장(에브론)으로 가며 애도로 돌아가지 않는다', () => {
    const s = createGameState(null);
    s.playSeconds = 30;
    const h = harness(s);
    h.flow.loadChapter(6, 0);
    expect(ids(h.interactions)).toEqual(['machpelah_tomb']);
    h.interactions.get('machpelah_tomb')!.act(); // 애도
    // 애도 자막이 끝나면 두 번째 누름 없이 곧바로 다음 장으로
    h.played.filter((p) => p.tag === undefined).pop()?.onDone?.();
    expect([s.book, s.chapter]).toEqual([6, 1]);
    expect(ids(h.interactions)).toEqual(['ephron_scale']);
    expect(h.interactions.get('machpelah_tomb')).toBeUndefined();
  });
  it('안식(아브라함의 죽음)은 나홀 우물 장(4) 뒤의 마지막 장(6)에만 있고, 무대를 바꾸지 않는다', () => {
    for (let ch = 0; ch < 6; ch++) {
      const s = createGameState(null);
      s.playSeconds = 30;
      const h = harness(s);
      h.flow.loadChapter(6, ch);
      expect(h.interactions.get('abraham_resting_place'), `${ch + 1}장에 안식이 있으면 안 된다`).toBeUndefined();
      expect(h.interactions.get('journey_to_nahor')).toBeUndefined();
    }
    const interactions = new Interactions();
    let switched = false;
    setupBook6Actions({
      interactions, hud: makeHud(), audio: noop(), particles: noop(), sceneCtx: noop(), stageId: 'nahor_well', chapterIndex: 4,
      cutscene: { running: false, tag: '', abort() {}, play(_s: unknown, onDone?: () => void) { onDone?.(); } } as any,
      onBook6Complete: () => undefined, onSwitchStage: () => { switched = true; },
    });
    const act = (id: string) => interactions.get(id)!.act();
    act('nahor_well_spot'); act('nahor_well_spot'); act('nahor_trough_left'); act('nahor_well_spot'); act('nahor_trough_right'); act('nahor_well_spot');
    act('twilight_return');
    expect(switched, '황혼의 만남 뒤 헤브론으로 무대를 바꾸지 않는다 (장 완료로 다음 장)').toBe(false);
  });
});

describe('#4 탭 이탈 저장: 메뉴·선택지·컷신 중이면 마지막 일관 체크포인트를 쓰고, 미룬 자동 저장은 곧 다시 시도한다', () => {
  const gateOf = (g: Partial<SaveGate>) => () => ({ disabled: false, leaving: false, started: true, locked: false, cutscene: false, menu: false, ...g });
  it('선택지가 열려 있으면 saveOnExit 는 지금 상태 대신 체크포인트를 쓴다', () => {
    const writes: string[] = [];
    const lc = new SaveLifecycle(gateOf({ menu: true }), () => { writes.push('now'); return true; }, () => undefined, () => undefined, () => { writes.push('checkpoint'); return true; });
    expect(lc.saveOnExit()).toBe(true);
    expect(writes).toEqual(['checkpoint']);
  });
  it('열린 것이 없으면 지금 상태를 쓴다', () => {
    const writes: string[] = [];
    const lc = new SaveLifecycle(gateOf({}), () => { writes.push('now'); return true; }, () => undefined, () => undefined, () => { writes.push('checkpoint'); return true; });
    expect(lc.saveOnExit()).toBe(true);
    expect(writes).toEqual(['now']);
  });
  it('컷신 때문에 거절된 자동 저장은 컷신이 끝나면 retrySave 로 곧바로 다시 저장한다', () => {
    let cut = true;
    let n = 0;
    const lc = new SaveLifecycle(() => ({ disabled: false, leaving: false, started: true, locked: false, cutscene: cut, menu: false }), (): WriteOutcome => { n++; return true; }, () => undefined);
    expect(lc.save()).toBe(false);
    expect(lc.retryPending).toBe(true);
    expect(lc.retrySave()).toBe(false); // 아직 컷신 중
    cut = false;
    expect(lc.retrySave()).toBe(true);
    expect(n).toBe(1);
    expect(lc.retryPending).toBe(false);
    expect(lc.retrySave()).toBe(false); // 미룬 것이 없으면 아무것도 안 함
  });
  it('잠긴 칸이면 이탈 저장도 쓰지 않는다', () => {
    let n = 0;
    const lc = new SaveLifecycle(gateOf({ locked: true, menu: true }), () => { n++; return true; }, () => undefined, () => undefined, () => { n++; return true; });
    expect(lc.saveOnExit()).toBe(false);
    expect(n).toBe(0);
  });
});

describe('#5 더 새 버전의 저장이 든 칸은 잠기고 이 빌드가 덮어쓰지 않는다', () => {
  const mem = new Map<string, string>();
  beforeEach(() => {
    mem.clear();
    forgetSeen();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v); },
      removeItem: (k: string) => { mem.delete(k); },
      key: (i: number) => [...mem.keys()][i] ?? null,
      get length() { return mem.size; },
    };
  });
  const NEWER = JSON.stringify({ version: 99, savedAt: 5, story: { book: 3, chapter: 1 } });
  const base = { story: { book: 1, chapter: 0 } };
  it('readSave 가 newer 를 만나면 칸을 잠그고 쓰기를 거절한다', () => {
    mem.set('abraham.save.v1', NEWER);
    expect(readSave(1)).toBeNull();
    expect(isSlotLocked(1)).toBe(true);
    expect(writeSaveDetail(base, 1)).toEqual({ result: 'fail', reason: 'newer' });
    expect(mem.get('abraham.save.v1')).toBe(NEWER);
  });
  it('읽지 않았어도 쓰기 직전에 더 새 버전을 알아보고 덮어쓰지 않는다', () => {
    mem.set('abraham.save.v1', NEWER);
    expect(writeSave(base, 1)).toBe(false);
    expect(mem.get('abraham.save.v1')).toBe(NEWER);
    expect(isSlotLocked(1)).toBe(true);
  });
  it('사용자가 직접 가져오기로 칸을 바꾸면 잠금이 풀린다', () => {
    mem.set('abraham.save.v1', NEWER);
    readSave(1);
    expect(importIntoSlot(1, JSON.stringify({ version: 1, savedAt: 9, story: { book: 2, chapter: 0 } }))).toBe(true);
    expect(isSlotLocked(1)).toBe(false);
    expect(writeSave(base, 1)).toBe(true);
  });
});

describe('#6 도감 해금이 저장되고 이어하기 때 되살아난다', () => {
  it('스냅샷 → 게임 상태 → HUD 도감', () => {
    const hud = makeHud();
    hud.codex.entries[0].unlocked = true;
    const s1 = createGameState(null);
    const snap = buildSnapshot(s1, new ChapterLog(), 0, 0, 'mamre', collectCodex(hud, s1.codex));
    expect(snap.story.flags?.['codex:sarah_death']).toBe(true);
    expect(snap.story.flags?.['codex:machpelah_purchase']).toBeUndefined();
    const s2 = createGameState(savedFrom(snap));
    expect([...s2.codex]).toEqual(['sarah_death']);
    const fresh = makeHud();
    expect(restoreCodex(fresh, s2.codex)).toBe(1);
    expect(fresh.codex.entries[0].unlocked).toBe(true);
    expect(fresh.codex.entries[1].unlocked).toBe(false);
  });
  it('재생 중 다시 해금해도 축하·토스트 없이 표시만 한다', () => {
    const log = new ChapterLog();
    const hud = makeHud();
    const w = wrapHud(hud, log);
    log.startReplay([]);
    w.unlockCodex('machpelah_purchase');
    log.endReplay([]);
    expect(hud.codex.entries[1].unlocked).toBe(true);
    expect(hud.toasts).toEqual([]);
  });
});

describe('#7 프롤로그의 나가는 길과 6권 끝 → 아우트로 앞의 선택 요약', () => {
  it('프롤로그(0권) 대본이 끝나면 "다음 이야기로" 상호작용이 생긴다', () => {
    const s = createGameState(null);
    s.book = 0; s.chapter = 0; s.playSeconds = 30;
    const h = harness(s);
    h.flow.loadChapter(0, 0);
    expect(h.sequences).toBe(1);
    h.flow.setupInteractiveLoop(); // 대본 종료
    const net = h.interactions.get(SAFETY_NET_ID);
    expect(net).toBeTruthy();
    expect(net!.label()).toBe('다음 이야기로 나아가기');
  });

  it('entersFinale: 6권 마지막 장 → 아우트로에서만 참', () => {
    const last6 = BOOKS[6].chapters.length - 1;
    expect(entersFinale(BOOKS, 6, nextChapterTarget(BOOKS, 6, last6))).toBe(true);
    expect(entersFinale(BOOKS, 5, nextChapterTarget(BOOKS, 5, BOOKS[5].chapters.length - 1))).toBe(false);
    expect(entersFinale(BOOKS, 7, nextChapterTarget(BOOKS, 7, 0))).toBe(false);
  });

  it('6권 마지막 장을 마치면 선택 요약(맺음말) 뒤에 아우트로로 가고, 아우트로를 마칠 때 요약을 되풀이하지 않는다', () => {
    const s = createGameState(null);
    s.picks.set('archery_target', '활을 가르침');
    s.picks.set('isaac_field', '곁에 앉음');
    const h = harness(s);
    const last6 = BOOKS[6].chapters.length - 1;
    h.flow.loadChapter(6, last6);
    h.played.length = 0;
    h.flow.advanceChapter();
    const ep = h.played.find((p) => p.tag === 'epilogue');
    expect(ep, '요약 자막이 재생된다').toBeTruthy();
    expect(s.book).toBe(6);
    ep!.onDone!();
    expect(s.book).toBe(7);
    h.flow.setupInteractiveLoop(); // 아우트로 대본 종료
    expect(h.interactions.get(SAFETY_NET_ID)!.label()).toBe('이야기를 마무리하기');
    h.played.length = 0;
    h.flow.advanceChapter();
    expect(h.played.some((p) => p.tag === 'epilogue')).toBe(false);
  });
});
