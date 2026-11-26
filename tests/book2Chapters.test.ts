import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { StageManager, type StageId } from '../src/world/stageManager';
import { Interactions } from '../src/systems/interaction';
import { setupBook2Actions, BOOK2_CHAPTER_ACTIONS, BOOK2_CHAPTER_STAGES } from '../src/systems/actions/book2Actions';
import {
  createShechemAltarSteps, createEgyptBorderSteps, createHobahRescueSteps, createLotPartingSteps, createShieldRewardSteps,
} from '../src/systems/scenes/book2/book2Scenes';
import { getChapterContext } from '../src/systems/story';
import { cancelTimers } from '../src/game/timers';

/** 어떤 속성·호출도 받아 주는 만능 목 */
function universal(): any {
  return new Proxy(function () {}, {
    get: (_t, p) => (p === 'then' || p === Symbol.toPrimitive ? undefined : universal()),
    apply: () => universal(),
    set: () => true,
  });
}

/** 대입한 값을 기억하는 HUD 목. 선택지는 마지막 항목(언제나 '맞는' 답)을 고른다 */
function makeHud(): any {
  const store: Record<string | symbol, unknown> = {
    toast() {}, unlockCodex() {}, celebrate() {},
    showChoice(_p: unknown, opts: unknown[], cb: (i: number) => void) { cb(opts.length - 1); },
  };
  return new Proxy(store, {
    get: (t, p) => (p in t ? t[p] : universal()),
    set: (t, p, v: any) => {
      t[p] = v;
      if (p === 'choice' && v && typeof v.onSelect === 'function') v.onSelect(v.options.length - 1);
      return true;
    },
  });
}

const cutsceneMock = () => ({ play(_s: unknown, onDone?: () => void) { onDone?.(); } });

function setup(chapter: number, picks: Record<string, string> = {}, stage = BOOK2_CHAPTER_STAGES[chapter]) {
  const interactions = new Interactions();
  const hud = makeHud();
  let completed = 0;
  setupBook2Actions({
    interactions, hud, audio: universal(), particles: universal(), cutscene: cutsceneMock() as any, sceneCtx: universal(),
    stageId: stage, chapterIndex: chapter, getPick: (id) => picks[id], setPick: (id, t) => { picks[id] = t; },
    onBook2Complete: () => { completed++; },
  });
  return { interactions, hud, picks, done: () => completed };
}
const idsOf = (i: Interactions): string[] => [...i.values()].map((v) => v.id).sort();

/** 지금 할 수 있는(라벨이 있는) 상호작용을 차례로 눌러 장을 끝까지 진행한다 */
function drive(i: Interactions, done: () => number): void {
  for (let n = 0; n < 60 && done() === 0; n++) {
    const next = [...i.values()].find((it) => it.label() !== null);
    if (!next) { vi.advanceTimersByTime(5000); continue; }
    next.act();
    vi.advanceTimersByTime(5000);
  }
}

/** 장마다 (선택 없음) 걸려야 하는 행동 — 장 순서(창 12 → 15)와 같다 */
const EXPECTED: string[][] = [
  ['stone_pickup_1', 'stone_pickup_2', 'stone_pickup_3', 'altar_shechem'],
  ['border_customs_desk', 'border_chest'],
  ['pharaoh_palace_dais'],
  ['npc_lot', 'bethel_vista'],
  ['war_council', 'war_banner', 'war_envoy', 'war_gate', 'war_gate_end'],
  ['siddim_battle_watch'],
  ['torch_1', 'torch_2', 'rescue_lot'],
  ['melchizedek_altar'],
  ['shield_vision', 'shield_fear', 'shield_word', 'shield_heir', 'shield_heir_end'],
];

describe('2권: 장마다 그 장의 행동만 건다', () => {
  beforeEach(() => { vi.useFakeTimers(); cancelTimers(); });
  afterEach(() => { cancelTimers(); vi.useRealTimers(); });

  it('장 → 무대 표가 story.ts 와 같다', () => {
    expect(BOOK2_CHAPTER_STAGES).toHaveLength(9);
    BOOK2_CHAPTER_STAGES.forEach((st, ch) => expect(getChapterContext(2, ch).stageId, `2권 ${ch + 1}장`).toBe(st));
  });

  for (let ch = 0; ch < EXPECTED.length; ch++) {
    it(`${ch + 1}장 (${BOOK2_CHAPTER_STAGES[ch]}): 행동 id 가 정확히 그 장의 것이고, 마지막 행동을 마치면 완료 콜백이 한 번 불린다`, () => {
      const r = setup(ch);
      expect(idsOf(r.interactions)).toEqual([...EXPECTED[ch]].sort());
      for (const id of idsOf(r.interactions)) expect(BOOK2_CHAPTER_ACTIONS[ch]).toContain(id);
      expect(r.done()).toBe(0);
      drive(r.interactions, r.done);
      expect(r.done(), `2권 ${ch + 1}장 완료`).toBe(1);
      // 다시 눌러도 두 번 끝나지 않는다
      for (const it of r.interactions.values()) it.act();
      vi.advanceTimersByTime(10000);
      expect(r.done()).toBe(1);
    });
  }

  it('선택에 따라 생기는 단계도 그 장의 id 묶음 안에 있다 (5장 궁정·9장 방패)', () => {
    for (const t of ['담대히 선포', '침묵으로 맞섬']) {
      for (const id of idsOf(setup(4, { palace_answer: t }).interactions)) expect(BOOK2_CHAPTER_ACTIONS[4]).toContain(id);
    }
    for (const t of ['롯을 염려함', '하나님께 맡김']) {
      for (const id of idsOf(setup(8, { war_envoy: t }).interactions)) expect(BOOK2_CHAPTER_ACTIONS[8]).toContain(id);
    }
  });

  it('행동 id 는 장 사이에 겹치지 않는다 (끝낸 루프 서명이 다른 장을 지우지 않게)', () => {
    const seen = new Map<string, number>();
    BOOK2_CHAPTER_ACTIONS.forEach((ids, ch) => {
      for (const id of ids) {
        expect(seen.has(id), `${id}: ${seen.get(id)}장과 ${ch}장`).toBe(false);
        seen.set(id, ch);
      }
    });
  });

  it('장의 무대가 아니면 아무것도 걸지 않는다 (예: 7장 번호로 싯딤 무대)', () => {
    expect(setup(7, {}, 'siddim_hobah').interactions.size).toBe(0);
    expect(setup(1, {}, 'shechem_bethel').interactions.size).toBe(0);
  });

  it('장 번호가 없으면 그 무대를 쓰는 첫 장의 행동을 건다', () => {
    const interactions = new Interactions();
    setupBook2Actions({ interactions, hud: makeHud(), audio: universal(), particles: universal(), cutscene: cutsceneMock() as any, sceneCtx: universal(), stageId: 'egypt', onBook2Complete: () => undefined });
    expect(idsOf(interactions)).toEqual([...EXPECTED[1]].sort());
  });

  it('1장 제단 돌은 1권 하란 출발의 선택(haran_depart)을 읽는다 (1권 9장 → 2권 1장 순서)', () => {
    const toasts: string[] = [];
    const r = setup(0, { haran_depart: '아버지를 기리며' });
    r.hud.toast = (_k: string, _i: null, t: string) => { toasts.push(t); };
    r.interactions.get('stone_pickup_1')!.act();
    expect(toasts.join('|')).toContain('아버지의 무덤');
  });

  it('5장 전령의 선택(war_envoy)이 기록되고, 9장 방패 루프가 그것을 읽어 단계를 더한다', () => {
    const picks: Record<string, string> = {};
    const r5 = setup(4, picks);
    drive(r5.interactions, r5.done);
    expect(picks.war_envoy).toBe('하나님께 맡김');
    expect(idsOf(setup(8, picks).interactions)).toContain('shield_trust');
  });

  it('모든 장의 상호작용은 막힌 곳에 있지 않다', () => {
    const sm = new StageManager(new THREE.Scene());
    for (let ch = 0; ch < 9; ch++) {
      const stage = sm.loadStage(BOOK2_CHAPTER_STAGES[ch] as StageId);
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

  it('pos() 는 매번 같은 객체를 돌려준다 (프레임마다 새로 만들지 않음)', () => {
    for (let ch = 0; ch < 9; ch++) for (const it of setup(ch).interactions.values()) expect(it.pos()).toBe(it.pos());
  });
});

describe('2권 장면: 진입 장면이 액션 루프의 목표를 다른 장의 목표로 덮어쓰지 않는다', () => {
  const run = (make: (c: any) => Array<Record<string, unknown>>) => {
    const hud: Record<string, unknown> = { unlockCodex() {}, toast() {} };
    const hudProxy = new Proxy(hud, { get: (t, p) => (p in t ? t[p as string] : universal()), set: (t, p, v) => { t[p as string] = v; return true; } });
    const c = new Proxy({ hud: hudProxy } as Record<string, unknown>, { get: (t, p) => (p in t ? t[p as string] : universal()) });
    for (const s of make(c)) if (typeof s.do === 'function') (s.do as () => void)();
    return hud;
  };
  for (const [name, make] of [
    ['세겜 (1장 진입)', createShechemAltarSteps], ['애굽 국경 (2장 진입)', createEgyptBorderSteps],
    ['호바 (7장 진입)', createHobahRescueSteps], ['벧엘 결별 (4장 완료)', createLotPartingSteps],
  ] as const) {
    it(name, () => {
      const hud = run(make as any);
      expect('goal' in hud).toBe(false);
      expect('goalProgress' in hud).toBe(false);
    });
  }
  it('소돔 왕의 제안 거절(8장)은 9장의 “두려워 말라” 말씀과 2권 완료 알림을 미리 띄우지 않는다', () => {
    let toasted = false;
    const hud = { unlockCodex() {}, toast() { toasted = true; } };
    const c = new Proxy({ hud } as Record<string, unknown>, { get: (t, p) => (p in t ? t[p as string] : universal()) });
    const steps = createShieldRewardSteps(c as any) as Array<Record<string, unknown>>;
    for (const s of steps) if (typeof s.do === 'function') (s.do as () => void)();
    expect(toasted).toBe(false);
    expect(steps.some((s) => typeof s.caption === 'string' && (s.caption as string).includes('두려워하지 말라'))).toBe(false);
  });
});
