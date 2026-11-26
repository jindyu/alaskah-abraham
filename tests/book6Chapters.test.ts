import { describe, expect, it, vi } from 'vitest';

// 실제 무대(StageManager)를 짓는 시험이라 느린 기계에서 기본 5초를 넘길 수 있다
vi.setConfig({ testTimeout: 180000 });
import * as THREE from 'three';
import { StageManager } from '../src/world/stageManager';
import { Interactions } from '../src/systems/interaction';
import { setupBook6Actions } from '../src/systems/actions/book6Actions';
import { getChapterContext } from '../src/systems/story';
import { BOOKS } from '../src/data/books';
import { createChapterFlow } from '../src/game/chapterFlow';
import { createGameState, loopSignature, type GameState } from '../src/game/gameState';
import { ChapterLog } from '../src/game/chapterLog';
import { buildFlags, restoreFlags } from '../src/game/storyFlags';
import { SAFETY_NET_ID } from '../src/game/guidance';
import type { Step } from '../src/systems/cutscene/cutscene';

function noop(): any {
  return new Proxy(function () {}, { get: (_t, p) => (p === 'then' || p === Symbol.toPrimitive || p === Symbol.iterator ? undefined : noop()), apply: () => noop(), set: () => true });
}
/** 값은 저장하고, 선택지는 앞에서부터 차례로 골라 맞는 답에 닿게 하는 HUD */
function makeHud(): any {
  const store: Record<string | symbol, unknown> = {
    choice: null,
    toasts: [] as string[],
    toast(key: string) { (store.toasts as string[]).push(key); },
    showChoice(_p: string, opts: unknown[], cb: (i: number) => void) { for (let i = 0; i < opts.length; i++) cb(i); },
  };
  return new Proxy(store, { get: (t, p) => (p in t ? t[p] : noop()), set: (t, p, v) => { t[p] = v; return true; } });
}
const ids = (i: Interactions): string[] => [...i.values()].map((v) => v.id);

/** abraham_6.json 의 장 순서 그대로: 장마다 등록되는 행동 (선택이 없을 때) */
const EXPECTED: Record<number, string[]> = {
  0: ['machpelah_tomb'],
  1: ['ephron_scale'],
  2: ['isaac_field', 'isaac_tent', 'isaac_well', 'isaac_well_end'],
  3: ['oath_call', 'oath_swear', 'oath_blessing', 'oath_camels', 'oath_camels_end'],
  4: ['nahor_well_spot', 'nahor_trough_left', 'nahor_trough_right', 'twilight_return'],
  5: ['dusk_keturah', 'dusk_isaac', 'dusk_bless', 'dusk_sunset', 'dusk_sunset_end'],
  6: ['abraham_resting_place'],
};

function setup(ch: number, picks: Record<string, string> = {}) {
  const interactions = new Interactions();
  const hud = makeHud();
  const played: Array<string | undefined> = [];
  let completed = 0;
  let switched = 0;
  setupBook6Actions({
    interactions, hud, audio: noop(), particles: noop(), sceneCtx: noop(),
    cutscene: { running: false, tag: '', abort() {}, play(_s: Step[], onDone?: () => void, tag?: string) { played.push(tag); onDone?.(); } } as any,
    stageId: getChapterContext(6, ch).stageId, chapterIndex: ch,
    getPick: (id: string) => picks[id], setPick: (id: string, tag: string) => { picks[id] = tag; },
    onBook6Complete: () => { completed++; }, onSwitchStage: () => { switched++; },
  });
  return { interactions, hud, played, picks, get completed() { return completed; }, get switched() { return switched; } };
}

/** 등록 순서대로 몇 바퀴 눌러 장을 끝낸다 (단계형 루프는 앞 단계가 끝나야 다음이 열린다) */
function finish(r: ReturnType<typeof setup>): void {
  for (let round = 0; round < 8 && r.completed === 0; round++) {
    for (const id of ids(r.interactions)) {
      if (r.completed) break;
      r.interactions.get(id)!.act();
      if (r.hud.choice) r.hud.choice.onSelect(0); // 직접 연 선택지(에브론 흥정)
    }
  }
}

describe('6권 막벨라: 장마다 그 장의 행동만, 연대기 순서로', () => {
  it('장 수와 무대가 abraham_6.json·story.ts 와 맞는다', () => {
    expect(BOOKS[6].chapters).toHaveLength(7);
    expect([0, 1, 2, 3, 4, 5, 6].map((c) => getChapterContext(6, c).stageId)).toEqual([
      'hebron_machpelah', 'hebron_machpelah', 'beersheba', 'beersheba', 'nahor_well', 'beersheba', 'hebron_machpelah',
    ]);
  });

  it.each(Object.keys(EXPECTED).map(Number))('%i장: 등록되는 행동 id 가 그 장의 것뿐이다', (ch) => {
    expect(ids(setup(ch).interactions)).toEqual(EXPECTED[ch]);
  });

  it('어느 행동 id 도 두 장에 걸쳐 등록되지 않는다', () => {
    const seen = new Map<string, number>();
    for (const [ch, list] of Object.entries(EXPECTED)) for (const id of list) {
      expect(seen.has(id), `${id} 가 ${seen.get(id)}장과 ${ch}장에 모두 있다`).toBe(false);
      seen.set(id, Number(ch));
    }
  });

  it.each(Object.keys(EXPECTED).map(Number))('%i장: 그 장의 행동을 끝내면 완료 콜백이 정확히 한 번 불리고, 무대를 바꾸지 않는다', (ch) => {
    const r = setup(ch, { isaac_field: '곁에 앉음', archery_target: '활을 가르침' });
    finish(r);
    expect(r.completed).toBe(1);
    expect(r.switched).toBe(0);
  });

  it('결과 장면은 행동에서 한 번: 에브론(1장)·리브가와 황혼(4장)·안식(6장)', () => {
    const acted = (r: ReturnType<typeof setup>) => r.played.filter((t) => t === undefined).length; // 들어올 때의 연출(staging_…)은 빼고 센다
    const one = setup(1); finish(one);
    expect(one.played).toContain('staging_6_1'); // 들어올 때는 짧은 도입 연출
    expect(acted(one)).toBe(1);
    const four = setup(4); finish(four);
    expect(acted(four)).toBe(2); // 리브가의 우물 + 황혼 들판의 만남
    const six = setup(6); finish(six);
    expect(acted(six)).toBe(1);
  });

  it('3장(이삭의 위로)에는 리브가의 도착(낙타 행렬)이 없다 — 그것은 4장의 일', () => {
    const r = setup(2);
    expect(ids(r.interactions)).not.toContain('isaac_camels');
  });

  it('2장에서 고른 이삭 곁의 저녁이 4장 맹세와 6장 대단원에 이어진다 (선택이 뒷장보다 먼저 기록됨)', () => {
    const picks: Record<string, string> = {};
    finish(setup(2, picks));
    expect(picks.isaac_field).toBeDefined();
    const oath = setup(3, picks);
    if (picks.isaac_field === '곁에 앉음') expect(ids(oath.interactions)).toContain('oath_silence');
    else expect(ids(oath.interactions)).toContain('oath_sarah');
  });
});

describe('루프 완료 기록은 (권, 장)별: 한 장을 끝내도 다른 장의 상호작용이 비지 않는다', () => {
  function flowHarness(state: GameState) {
    const sm = new StageManager(new THREE.Scene());
    const interactions = new Interactions();
    const hud = makeHud();
    const flow = createChapterFlow({
      state, hasSave: true, hud, audio: noop(), crowd: noop(), particles: noop(), interactions,
      cutscene: { running: false, tag: '', abort: () => undefined, play(_s: Step[], onDone?: () => void) { onDone?.(); } } as any,
      cutsceneEngine: { running: false, stop: () => undefined, playSequence: () => undefined } as any,
      stageManager: sm, player: { root: new THREE.Object3D(), face: () => undefined } as any, chapterLog: new ChapterLog(),
      sceneCtx: { ...noop(), stageManager: sm }, applyAtmosphere: () => undefined, setHero: () => undefined,
    });
    return { flow, interactions };
  }

  it('같은 행동 id 라도 장이 다르면 서명이 다르고, 장 번호가 없으면 예전 형식이다', () => {
    expect(loopSignature(6, ['a', 'b'], 2)).toBe('6.2:a,b');
    expect(loopSignature(6, ['a', 'b'], 3)).not.toBe(loopSignature(6, ['a', 'b'], 2));
    expect(loopSignature(6, ['a', 'b'])).toBe('6:a,b');
  });

  it.each([0, 1, 2, 3, 4, 5])('6권 %i장을 끝내면 다음 장의 상호작용이 그대로 있다 (안전망만 남지 않는다)', (n) => {
    const s = createGameState(null);
    s.playSeconds = 30;
    const h = flowHarness(s);
    h.flow.loadChapter(6, n);
    const before = ids(h.interactions);
    expect(before.length).toBeGreaterThan(0);
    h.flow.advanceChapter(); // 장을 끝냄 (완료 콜백이 부르는 것)
    expect([s.book, s.chapter]).toEqual([6, n + 1]);
    expect(ids(h.interactions)).toEqual(EXPECTED[n + 1]);
    expect(h.interactions.get(SAFETY_NET_ID)).toBeUndefined();
  });

  it('끝낸 장에 다시 들어오면 그 장만 비고(안전망), 장 선택(forceLoop)으로는 다시 할 수 있다', () => {
    const s = createGameState(null);
    s.playSeconds = 30;
    const h = flowHarness(s);
    h.flow.loadChapter(6, 2);
    h.flow.advanceChapter();
    h.flow.loadChapter(6, 2);
    expect(ids(h.interactions)).toEqual([SAFETY_NET_ID]);
    h.flow.loadChapter(6, 3);
    expect(ids(h.interactions)).toEqual(EXPECTED[3]);
    h.flow.loadChapter(6, 2, true);
    expect(ids(h.interactions)).toEqual(EXPECTED[2]);
  });

  it('옛 저장(장 번호 없는 loop: 키)도 읽히고, 그 키가 새 장을 비우지 않는다. 새 키는 저장·복원된다', () => {
    const oldSig = loopSignature(6, EXPECTED[3]); // 예전 형식 "6:oath_call,…"
    const s = createGameState({ version: 1, savedAt: 1, story: { book: 6, chapter: 3, flags: { ['loop:' + oldSig]: true } } });
    expect(s.loopsDone.has(oldSig)).toBe(true);
    s.playSeconds = 30;
    const h = flowHarness(s);
    h.flow.loadChapter(6, 3);
    expect(ids(h.interactions)).toEqual(EXPECTED[3]);
    h.flow.advanceChapter();
    const flags = buildFlags({ loopsDone: s.loopsDone, picks: s.picks, doneChapters: s.doneChapters, chapterLog: { book: 6, chapter: 4, entries: [] } });
    const back = { loopsDone: new Set<string>(), picks: new Map<string, string>(), doneChapters: new Set<string>() };
    restoreFlags(flags, [], back);
    expect(back.loopsDone.has(oldSig)).toBe(true);
    expect(back.loopsDone.has(loopSignature(6, EXPECTED[3], 3))).toBe(true);
  });
});
