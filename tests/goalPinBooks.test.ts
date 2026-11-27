/**
 * 2~6권: 목표 핀(findGuidanceTarget)은 장의 필수 순서에서 '지금 할 단계'를 가리킨다.
 * 플레이어가 어디(다른 상호작용 바로 옆 등)에 서 있든, 아직 못 하는 단계·이미 끝낸 단계로 끌려가지 않는다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Interactions } from '../src/systems/interaction';
import { findGuidanceTarget, type GuidanceTarget } from '../src/game/guidance';
import { setupBook2Actions } from '../src/systems/actions/book2Actions';
import { setupBook3Actions } from '../src/systems/actions/book3Actions';
import { setupBook4Actions } from '../src/systems/actions/book4Actions';
import { setupBook5Actions } from '../src/systems/actions/book5Actions';
import { setupBook6Actions } from '../src/systems/actions/book6Actions';
import { getChapterContext } from '../src/systems/story';
import { cancelTimers } from '../src/game/timers';

function universal(): any {
  return new Proxy(function () {}, {
    get: (_t, p) => (p === 'then' || p === Symbol.toPrimitive || p === Symbol.iterator ? undefined : universal()),
    apply: () => universal(),
    set: () => true,
  });
}

/** 대입한 값을 기억하는 HUD. 직접 연 선택지(hud.choice)·showChoice 는 마지막 항목(언제나 맞는 답)을 고른다 */
function makeHud(): any {
  const store: Record<string | symbol, unknown> = {
    choice: null,
    toast() {}, unlockCodex() { return true; }, celebrate() {},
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

type Setup = (ctx: any) => void;
const SETUP: Record<number, Setup> = {
  2: (c) => setupBook2Actions({ ...c, onBook2Complete: c.onComplete }),
  3: (c) => setupBook3Actions({ ...c, onBook3Complete: c.onComplete }),
  4: (c) => setupBook4Actions({ ...c, onBook4Complete: c.onComplete }),
  5: (c) => setupBook5Actions({ ...c, onBook5Complete: c.onComplete }),
  6: (c) => setupBook6Actions({ ...c, onBook6Complete: c.onComplete }),
};

/** 한 단계: 핀이 가리켜야 할 대상(여럿이면 그중 아무거나) → 누를 대상 */
interface StepSpec { pin: string[]; act: string }
const s = (pin: string | string[], act?: string): StepSpec => (typeof pin === 'string' ? { pin: [pin], act: act ?? pin } : { pin, act: act ?? pin[0] });

const CASES: Array<{ book: number; ch: number; picks?: Record<string, string>; steps: StepSpec[] }> = [
  { book: 2, ch: 0, steps: [s(['stone_pickup_1', 'stone_pickup_2', 'stone_pickup_3']), s(['stone_pickup_2', 'stone_pickup_3']), s('stone_pickup_3'), s('altar_shechem'), s('altar_shechem')] },
  { book: 2, ch: 1, steps: [s('border_customs_desk'), s('border_chest')] },
  { book: 2, ch: 3, steps: [s('npc_lot'), s('bethel_vista')] },
  { book: 2, ch: 6, steps: [s(['torch_1', 'torch_2']), s('torch_2'), s('rescue_lot')] },
  { book: 3, ch: 0, steps: [s('stars_vista'), s('altar_covenant')] },
  { book: 4, ch: 0, steps: [s('visitors_wash_feet'), s('visitors_bake_bread'), s('dining_table'), s('intercession_spot')] },
  { book: 4, ch: 2, steps: [s('lot_door'), s('lot_courtyard_warn'), s('sodom_city_gate'), s('salt_pillar_escape')] },
  { book: 5, ch: 0, picks: { archery_target: '활을 가르침' }, steps: [s('feast_table'), s('hagar_waterskin'), s('ishmael_bow_gift')] },
  { book: 5, ch: 3, steps: [s('ewe_lambs'), s('beersheba_well'), s('tamarisk_tree')] },
  { book: 5, ch: 4, steps: [s('satan_elder'), s('satan_river'), s('satan_isaac'), s('satan_road_end')] },
  { book: 5, ch: 5, steps: [s('donkey_basecamp'), s('wood_pile'), s('trail_climb')] },
  { book: 5, ch: 6, steps: [s('akedah_altar'), s('ram_in_thicket')] },
  { book: 6, ch: 0, steps: [s('machpelah_tomb')] },
  { book: 6, ch: 1, steps: [s('ephron_scale')] },
  {
    book: 6, ch: 4, steps: [
      s('nahor_well_spot'), // 기도
      s('nahor_well_spot'), // 물 긷기
      s(['nahor_trough_left', 'nahor_trough_right'], 'nahor_trough_left'),
      s('nahor_well_spot'), // 다시 긷기 — 채운 왼쪽 구유로 끌려가지 않는다
      s('nahor_trough_right'),
      s('nahor_well_spot'), // 금 장신구
      s('twilight_return'),
    ],
  },
  { book: 6, ch: 6, steps: [s('abraham_resting_place')] },
];

describe('2~6권 목표 핀은 지금 할 필수 단계를 가리킨다', () => {
  beforeEach(() => { vi.useFakeTimers(); cancelTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  for (const c of CASES) {
    it(`${c.book}권 ${c.ch + 1}장: ${c.steps.map((x) => x.act).join(' → ')}`, () => {
      const interactions = new Interactions();
      const hud = makeHud();
      let completes = 0;
      const picks = { ...(c.picks ?? {}) };
      SETUP[c.book]({
        interactions, hud, audio: universal(), particles: universal(), sceneCtx: universal(),
        cutscene: { running: false, tag: '', abort() {}, play(_s: unknown, onDone?: () => void) { onDone?.(); } },
        stageId: getChapterContext(c.book, c.ch).stageId, chapterIndex: c.ch,
        getPick: (id: string) => picks[id], setPick: (id: string, t: string) => { picks[id] = t; },
        onComplete: () => { completes++; },
      });
      const out: GuidanceTarget = { x: 0, z: 0, height: 0, label: '' };
      for (let k = 0; k < c.steps.length; k++) {
        const step = c.steps[k];
        const want = step.pin.map((id) => interactions.get(id)!.label());
        expect(want.every((l) => l !== null), `${k}단계: 지금 할 단계의 문구가 있어야 한다`).toBe(true);
        // 모든 상호작용 바로 옆과 원점에서: 핀은 언제나 지금 할 단계
        const spots = [{ x: 0, z: 0 }, ...[...interactions.values()].map((it) => ({ ...it.pos() }))];
        for (const p of spots) {
          expect(findGuidanceTarget(interactions, p.x, p.z, out)).toBe(true);
          expect(want, `${k}단계 @ (${p.x},${p.z}) → '${out.label}'`).toContain(out.label);
        }
        interactions.get(step.act)!.act();
        vi.advanceTimersByTime(4000);
        vi.advanceTimersByTime(4000);
      }
      vi.advanceTimersByTime(10000);
      expect(completes, '마지막 단계에서 장이 한 번 끝난다 (두 번째 누름 없이)').toBe(1);
    });
  }
});
