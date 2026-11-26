import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { StageManager, type StageId } from '../src/world/stageManager';
import { Interactions } from '../src/systems/interaction';
import { setupBook3Actions, BOOK3_CHAPTER_ACTIONS, BOOK3_CHAPTER_STAGES } from '../src/systems/actions/book3Actions';
import { createStarsCovenantSteps, createAbrahamsLaughterSteps } from '../src/systems/scenes/book3/book3Scenes';
import { getChapterContext } from '../src/systems/story';
import { cancelTimers } from '../src/game/timers';

function universal(): any {
  return new Proxy(function () {}, {
    get: (_t, p) => (p === 'then' || p === Symbol.toPrimitive ? undefined : universal()),
    apply: () => universal(),
    set: () => true,
  });
}

/** 대입한 값을 기억하는 HUD 목. 선택지는 고를 번호(pickIdx, 없으면 첫 항목)를 고른다 */
function makeHud(pickIdx = 0): any {
  const store: Record<string | symbol, unknown> = {
    toast() {}, unlockCodex() {}, celebrate() {},
    showChoice(_p: unknown, opts: unknown[], cb: (i: number) => void) { cb(Math.min(pickIdx, opts.length - 1)); },
  };
  return new Proxy(store, {
    get: (t, p) => (p in t ? t[p] : universal()),
    set: (t, p, v: any) => {
      t[p] = v;
      if (p === 'choice' && v && typeof v.onSelect === 'function') v.onSelect(Math.min(pickIdx, v.options.length - 1));
      return true;
    },
  });
}

function setup(chapter: number, picks: Record<string, string> = {}, opts: { stage?: string; pickIdx?: number } = {}) {
  const interactions = new Interactions();
  const hud = makeHud(opts.pickIdx ?? 0);
  const played: unknown[] = [];
  let completed = 0;
  setupBook3Actions({
    interactions, hud, audio: universal(), particles: universal(),
    cutscene: { play(s: unknown, onDone?: () => void) { played.push(s); onDone?.(); } } as any,
    sceneCtx: universal(), stageId: opts.stage ?? BOOK3_CHAPTER_STAGES[chapter], chapterIndex: chapter,
    getPick: (id) => picks[id], setPick: (id, t) => { picks[id] = t; },
    onBook3Complete: () => { completed++; },
  });
  return { interactions, hud, picks, played, done: () => completed };
}
const idsOf = (i: Interactions): string[] => [...i.values()].map((v) => v.id).sort();

function drive(i: Interactions, done: () => number): void {
  for (let n = 0; n < 30 && done() === 0; n++) {
    const next = [...i.values()].find((it) => it.label() !== null);
    if (next) next.act();
    vi.advanceTimersByTime(5000);
  }
}

const EXPECTED: string[][] = [
  ['stars_vista', 'altar_covenant'],
  ['hagar_lahairoi_well'],
  ['archery_target'],
  ['new_name_ceremony'],
  ['sarah_tent'],
  ['mamre_tent_door_wait'],
];

describe('3권: 장마다 그 장의 행동만 건다', () => {
  beforeEach(() => { vi.useFakeTimers(); cancelTimers(); });
  afterEach(() => { cancelTimers(); vi.useRealTimers(); });

  it('장 → 무대 표가 story.ts 와 같다', () => {
    expect(BOOK3_CHAPTER_STAGES).toHaveLength(6);
    BOOK3_CHAPTER_STAGES.forEach((st, ch) => expect(getChapterContext(3, ch).stageId, `3권 ${ch + 1}장`).toBe(st));
  });

  for (let ch = 0; ch < EXPECTED.length; ch++) {
    it(`${ch + 1}장 (${BOOK3_CHAPTER_STAGES[ch]}): 행동 id 가 정확히 그 장의 것이고, 마지막 행동을 마치면 완료 콜백이 한 번 불린다`, () => {
      const r = setup(ch);
      expect(idsOf(r.interactions)).toEqual([...EXPECTED[ch]].sort());
      expect([...BOOK3_CHAPTER_ACTIONS[ch]].sort()).toEqual([...EXPECTED[ch]].sort());
      expect(r.done()).toBe(0);
      drive(r.interactions, r.done);
      expect(r.done(), `3권 ${ch + 1}장 완료`).toBe(1);
      for (const it of r.interactions.values()) it.act();
      vi.advanceTimersByTime(10000);
      expect(r.done()).toBe(1);
    });
  }

  it('행동 id 는 장 사이에 겹치지 않는다', () => {
    const all = BOOK3_CHAPTER_ACTIONS.flat();
    expect(new Set(all).size).toBe(all.length);
  });

  it('장의 무대가 아니면 아무것도 걸지 않는다 (2장 번호로 마므레 무대)', () => {
    expect(setup(1, {}, { stage: 'mamre' }).interactions.size).toBe(0);
    expect(setup(0, {}, { stage: 'beersheba' }).interactions.size).toBe(0);
  });

  it('선택 순서: 3장이 archery_target 을 기록하고, 5장 장막이 그것을 읽어 셋째 선택지를 연다', () => {
    const picks: Record<string, string> = {};
    const r3 = setup(2, picks, { pickIdx: 0 });
    drive(r3.interactions, r3.done);
    expect(picks.archery_target).toBe('활을 가르침');
    // 1장에서는 아직 활쏘기가 없다 (이스마엘이 태어나기 전)
    expect(idsOf(setup(0).interactions)).not.toContain('archery_target');
    const r5 = setup(4, picks, { pickIdx: 2 });
    r5.interactions.get('sarah_tent')!.act();
    expect(picks.sarah_tent).toBe('이스마엘을 위한 간구');
    const r5b = setup(4, { archery_target: '지켜봐 줌' }, { pickIdx: 2 });
    r5b.interactions.get('sarah_tent')!.act();
    expect(r5b.done()).toBe(1);
  });

  it('새로 건 상호작용은 막힌 곳에 있지 않다', () => {
    const sm = new StageManager(new THREE.Scene());
    for (let ch = 0; ch < 6; ch++) {
      const stage = sm.loadStage(BOOK3_CHAPTER_STAGES[ch] as StageId);
      for (const it of setup(ch).interactions.values()) {
        const p = it.pos();
        let ok = !stage.col.blocked(p.x, p.z, 0.35);
        for (let a = 0; a < 16 && !ok; a++) for (const rad of [1, 2, it.r - 0.1]) {
          const ang = (a / 16) * Math.PI * 2;
          if (rad <= it.r && !stage.col.blocked(p.x + Math.cos(ang) * rad, p.z + Math.sin(ang) * rad, 0.35)) ok = true;
        }
        expect(ok, `${ch + 1}장 ${it.id} @ (${p.x},${p.z}) 가 막힌 곳에 있다`).toBe(true);
      }
    }
  });

  it('pos() 는 매번 같은 객체를 돌려준다', () => {
    for (let ch = 0; ch < 6; ch++) for (const it of setup(ch).interactions.values()) expect(it.pos()).toBe(it.pos());
  });
});

describe('3권 장면', () => {
  const run = (make: (c: any) => Array<Record<string, unknown>>) => {
    const toasts: string[] = [];
    const hud: Record<string, unknown> = { unlockCodex() {}, toast(_k: string, _i: null, t: string) { toasts.push(t); } };
    const hudProxy = new Proxy(hud, { get: (t, p) => (p in t ? t[p as string] : universal()), set: (t, p, v) => { t[p as string] = v; return true; } });
    const c = new Proxy({ hud: hudProxy } as Record<string, unknown>, { get: (t, p) => (p in t ? t[p as string] : universal()) });
    for (const s of make(c)) if (typeof s.do === 'function') (s.do as () => void)();
    return { hud, toasts };
  };
  it('1장 진입 장면(별과 언약)은 목표를 이스마엘 활쏘기(3장)로 덮어쓰지 않는다', () => {
    const { hud } = run(createStarsCovenantSteps as any);
    expect('goal' in hud).toBe(false);
  });
  it('5장 웃음 장면은 3권 완료 알림을 띄우지 않는다 (6장이 마지막)', () => {
    expect(run(createAbrahamsLaughterSteps as any).toasts).toHaveLength(0);
  });
});
