import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  if (!g.document) {
    const noop: unknown = new Proxy(function () { /* 빈 함수 */ }, { get: (_t, p) => (p === Symbol.toPrimitive ? () => 0 : noop), apply: () => noop });
    g.document = { documentElement: {}, createElement: () => ({ getContext: () => noop, width: 0, height: 0, style: {} }) };
  }
});
vi.setConfig({ testTimeout: 180000 });

import * as THREE from 'three';
import { StageManager, type StageId } from '../src/world/stageManager';
import { Interactions, isGoal } from '../src/systems/interaction';
import { setupBook1Actions, BOOK1_CHAPTER_ACTIONS, BOOK1_CHAPTER_STAGES } from '../src/systems/actions/book1Actions';
import { setupBook2Actions } from '../src/systems/actions/book2Actions';
import { createFurnaceMiracleSteps, createUrDepartureSteps, createHaranSteps, createEsauLentilStewSteps, createNimrodTrialSteps } from '../src/systems/scenes/book1/book1Scenes';
import { getChapterContext } from '../src/systems/story';
import { BOOKS } from '../src/data/books';
import { cancelTimers } from '../src/game/timers';

/** 어떤 속성·호출도 받아 주는 만능 목 */
function universal(): any {
  return new Proxy(function () {}, {
    get: (_t, p) => (p === 'then' || p === Symbol.toPrimitive ? undefined : universal()),
    apply: () => universal(),
    set: () => true,
  });
}

/** 대입한 값을 기억하는 HUD 목. 선택지는 마지막 항목을 고른다 */
function makeHud(): any {
  const store: Record<string | symbol, unknown> = {
    toast() {}, unlockCodex() {}, celebrate() {},
    showChoice(_p: unknown, opts: unknown[], cb: (i: number) => void) { cb(opts.length - 1); },
  };
  return new Proxy(store, { get: (t, p) => (p in t ? t[p] : universal()), set: (t, p, v: any) => { t[p] = v; return true; } });
}

function setup(chapter: number, picks: Record<string, string> = {}, stage = BOOK1_CHAPTER_STAGES[chapter]) {
  const interactions = new Interactions();
  const hud = makeHud();
  let completed = 0;
  const scenes: number[] = [];
  setupBook1Actions({
    interactions, hud, audio: universal(), particles: universal(),
    cutscene: { play(_s: unknown, onDone?: () => void) { scenes.push(chapter); onDone?.(); } } as any,
    sceneCtx: universal(), urStage: { actors: [], idols: { smallIdols: [] } } as any,
    stageId: stage, chapterIndex: chapter,
    getPick: (id) => picks[id], setPick: (id, t) => { picks[id] = t; },
    onBook1Complete: () => { completed++; },
  });
  return { interactions, hud, picks, scenes, done: () => completed };
}
const idsOf = (i: Interactions): string[] => [...i.values()].map((v) => v.id).sort();

/** 지금 할 수 있는(라벨이 있는) 상호작용을 차례로 눌러 장을 끝까지 진행한다 */
function drive(i: Interactions, done: () => number): void {
  for (let n = 0; n < 80 && done() === 0; n++) {
    // 목표(필수 단계)로 표시된 것을 먼저 — 목표 표시가 없는 장(단계형 루프)은 문구가 있는 첫 행동
    const open = [...i.values()].filter((it) => it.label() !== null);
    const next = open.find((it) => isGoal(it) && it.goal !== undefined) ?? open.find((it) => it.goal === undefined && !['npc_merchant', 'animal_camel', 'animal_goat'].includes(it.id));
    if (!next) { vi.advanceTimersByTime(10000); continue; }
    next.act();
    vi.advanceTimersByTime(10000);
  }
}

describe('1권: 장마다 그 장의 행동만 건다', () => {
  beforeEach(() => { vi.useFakeTimers(); cancelTimers(); });
  afterEach(() => { cancelTimers(); vi.useRealTimers(); });

  it('장 → 무대 표가 story.ts 와 같고 1권 13장 모두를 덮는다', () => {
    expect(BOOK1_CHAPTER_STAGES).toHaveLength(BOOKS[1].chapters.length);
    BOOK1_CHAPTER_STAGES.forEach((st, ch) => expect(getChapterContext(1, ch).stageId, `1권 ${ch + 1}장`).toBe(st));
  });

  for (let ch = 0; ch < 13; ch++) {
    it(`${ch + 1}장 (${BOOK1_CHAPTER_STAGES[ch]}): 그 장의 행동만 걸리고, 직접 행동으로 끝내면 완료 콜백이 한 번 불린다`, () => {
      const r = setup(ch);
      expect(r.interactions.size).toBeGreaterThan(0);
      for (const id of idsOf(r.interactions)) expect(BOOK1_CHAPTER_ACTIONS[ch], id).toContain(id);
      expect(r.done()).toBe(0);
      drive(r.interactions, r.done);
      expect(r.done(), `1권 ${ch + 1}장 완료`).toBe(1);
      for (const it of r.interactions.values()) it.act();
      vi.advanceTimersByTime(20000);
      expect(r.done()).toBe(1);
    });
  }

  it('행동 id 는 장 사이에 겹치지 않는다', () => {
    const seen = new Map<string, number>();
    BOOK1_CHAPTER_ACTIONS.forEach((ids, ch) => {
      for (const id of ids) {
        expect(seen.has(id), `${id}: ${seen.get(id)}장과 ${ch}장`).toBe(false);
        seen.set(id, ch);
      }
    });
  });

  it('선택에 따라 생기는 풀무불 단계도 그 장의 id 묶음 안에 있다', () => {
    for (const t of ['담대히 선포', '침묵으로 맞섬']) {
      for (const id of idsOf(setup(7, { palace_answer: t }).interactions)) expect(BOOK1_CHAPTER_ACTIONS[7]).toContain(id);
    }
  });

  it('장의 무대가 아니면 아무것도 걸지 않는다', () => {
    expect(setup(6, {}, 'ur_workshop').interactions.size).toBe(0);
    expect(setup(3, {}, 'ur_palace').interactions.size).toBe(0);
  });

  it('장 번호가 없으면 그 무대를 쓰는 첫 장의 행동을 건다', () => {
    const interactions = new Interactions();
    setupBook1Actions({ interactions, hud: makeHud(), audio: universal(), particles: universal(), cutscene: universal(), sceneCtx: universal(), stageId: 'haran', onBook1Complete: () => undefined });
    expect(idsOf(interactions)).toContain('haran_depart');
  });

  it('보통 진행으로 세 선택(palace_answer·haran_depart·esau_eat)이 그 장에서 기록되고, 2권이 그것을 읽는다', () => {
    const picks: Record<string, string> = {};
    for (let ch = 0; ch < 13; ch++) {
      const r = setup(ch, picks);
      drive(r.interactions, r.done);
      expect(r.done()).toBe(1);
      if (ch < 6) expect(picks.palace_answer).toBeUndefined();
      if (ch === 6) expect(picks.palace_answer).toBe('침묵으로 맞섬');
      if (ch < 9) expect(picks.haran_depart).toBeUndefined();
      if (ch === 9) expect(picks.haran_depart).toBe('새벽에 서둘러');
      if (ch < 12) expect(picks.esau_eat).toBeUndefined();
    }
    expect(picks.esau_eat).toBe('한 그릇 더');
    // 2권 5장(시날 궁정)은 1권 궁정의 선택을 읽어 단계를 더한다
    const i2 = new Interactions();
    setupBook2Actions({ interactions: i2, hud: makeHud(), audio: universal(), particles: universal(), cutscene: universal(), sceneCtx: universal(), stageId: 'ur_palace', chapterIndex: 4, getPick: (id) => picks[id], onBook2Complete: () => undefined });
    expect(i2.get('war_hush')).toBeTruthy();
  });

  it('궁정·풀무불·탈출 장은 마무리에서 그 장의 절정 장면을 한 번 재생한 뒤 끝난다 (첫 부르심도 한 번)', () => {
    for (const ch of [4, 6, 7, 8]) {
      const r = setup(ch);
      drive(r.interactions, r.done);
      expect(r.scenes, `${ch + 1}장`).toEqual([ch]);
    }
  });

  it('모든 장의 상호작용은 막힌 곳에 있지 않고, pos() 는 매번 같은 객체다', () => {
    const sm = new StageManager(new THREE.Scene());
    for (let ch = 0; ch < 13; ch++) {
      const stage = sm.loadStage(BOOK1_CHAPTER_STAGES[ch] as StageId);
      for (const it of setup(ch, { palace_answer: '담대히 선포' }).interactions.values()) {
        expect(it.pos()).toBe(it.pos());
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
});

describe('1권 장면: 성경·전승 표시와 마무리 상태', () => {
  const run = (steps: Array<Record<string, any>>, c: any) => {
    const captions: string[] = [];
    for (const s of steps) {
      if (typeof s.do === 'function') s.do();
      else if (typeof s.caption === 'string') captions.push(s.caption);
    }
    return captions;
  };
  const ctx = () => {
    const hud: Record<string, unknown> = { unlockCodex() {}, toast() {}, celebrate() {} };
    const hudProxy = new Proxy(hud, { get: (t, p) => (p in t ? t[p as string] : universal()), set: (t, p, v) => { t[p as string] = v; return true; } });
    const ambience: string[] = [];
    const audio = new Proxy({ playAmbience: (id: string) => ambience.push(id) } as Record<string, unknown>, { get: (t, p) => (p in t ? t[p as string] : universal()) });
    const player = { root: { visible: true, position: { set() {} } }, face() {} };
    const c = new Proxy({ hud: hudProxy, audio, player, scene: new THREE.Scene() } as Record<string, unknown>, { get: (t, p) => (p in t ? t[p as string] : universal()) });
    return { c, hud, ambience, player };
  };

  it('풀무불: 다니엘 3장의 “네 사람”이 아니라 아브람과 천사, 전승 표시가 있고, 가마 소리로 바뀐다', () => {
    const { c, ambience, hud, player } = ctx();
    const caps = run(createFurnaceMiracleSteps(c as any) as any, c);
    const all = caps.join('|');
    expect(all).not.toContain('네 사람');
    expect(all).not.toContain('넷째');
    expect(all).toContain('천사');
    expect(caps.some((x) => x.includes('또 하나'))).toBe(true);
    expect(caps.some((x) => x.startsWith('전해오는 이야기에 따르면') && x.includes('천사'))).toBe(true);
    expect(caps.some((x) => x.includes('데라') && x.includes('찬양') && x.startsWith('전해오는 이야기'))).toBe(true);
    expect(ambience).toContain('amb_furnace');
    expect(hud.cinematicTitle).toBeNull();
    expect(player.root.visible).toBe(true);
  });

  it('하란·에서·탈출·재판 장면은 타이틀 띠를 남기지 않고 주인공을 다시 보인다', () => {
    for (const make of [createHaranSteps, createEsauLentilStewSteps, createUrDepartureSteps, createNimrodTrialSteps]) {
      const { c, hud, player } = ctx();
      run((make as any)(c), c);
      expect(hud.cinematicTitle, make.name).toBeNull();
      expect(player.root.visible, make.name).toBe(true);
    }
  });

  it('데라의 유언(개종 전승)에는 전승 표시가 있다', () => {
    const { c } = ctx();
    const caps = run(createHaranSteps(c as any) as any, c);
    for (const x of caps.filter((s) => s.includes('살아계신 하나님을... 결코 의심하지'))) expect(x.startsWith('전해오는 이야기')).toBe(true);
  });
});
