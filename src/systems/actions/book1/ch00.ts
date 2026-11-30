import { KeepBand } from '../kit/keepBand';
import { TimingBar } from '../kit/timingBar';
import { ChargeSwing } from '../kit/chargeSwing';
import type { Rig } from './rig';
import { clearFigs, figurine, flare, wallShadow, type FigurineKind } from './scenes';

/**
 * 0장 · 노아의 저주 (장막, 에서, 현재 → 전설). 튜토리얼:
 * 사냥감 걸기(운반: 입구에서 메고 → 장대에서 길게 눌러 들어 올려 금빛 높이에서 놓아 고리에 걸기) → 손질(칼질 ×3, 금빛에서 E) → 화로 지피기(불길을 금빛 안에 지키기 —
 * 너무 밀어 넣으면 불길이 치솟는다) → 고기 굽기(익어 가는 표식이 노릇할 때 꼬챙이 돌리기 ×3 — 늦으면 탄다) → 할아버지께 이야기 청하기 →
 * 모래판(여기서 전설층으로) → 셈·함·야벳 인형 놓기(순서 자유, ×3) → 구스의 아들 인형(+1) → 결과 장면.
 */
const SONS: ReadonlyArray<{ id: string; kind: FigurineKind; slot: number; anchor: string }> = [
  { id: 'place_shem', kind: 'shem', slot: 0, anchor: 'sand_slot_shem' },
  { id: 'place_ham', kind: 'ham', slot: 1, anchor: 'sand_slot_ham' },
  { id: 'place_japheth', kind: 'japheth', slot: 2, anchor: 'sand_slot_japheth' },
];

/** 목표 패널 둘째 줄 (지금 할 일) — 새 문자열 */
export const CH0_TASK_DRESS = '걸어 둔 영양을 손질하자';
export const CH0_TASK_STOKE = '화로 불을 고르게 지피자';
export const CH0_TASK_ROAST = '고기가 노릇할 때 꼬챙이를 돌리자';
/** 손질 칼질 수 · 굽는 면 수 */
const CUTS = 3, SIDES = 3;

export function setupCh0(r: Rig): void {
  const c = r.c;
  const ENT = r.at('entrance'), POLE = r.at('hanging_pole'), HEARTH = r.at('hearth'), SEAT = r.at('abraham_seat');
  const TABLE = r.at('sand_table'), HAM = r.at('sand_slot_ham');
  const CUSH = { x: HAM.x + 0.4, z: HAM.z + 0.35 };
  const hang = r.kitSpec('hang_game'), stoke = r.kitSpec('stoke_brazier'), place = r.kitSpec('place_sons');
  const dress = r.kitSpec('dress_game'), roast = r.kitSpec('roast_game');
  const ask = r.interaction('ask_story'), table = r.interaction('sand_table');
  /** 0 메기 · 1 걸기 · 2 손질 · 3 화로 · 4 굽기 · 5 이야기 청하기 · 6 모래판 · 7 세 아들 · 8 구스의 아들 · 9 결과 */
  let stage = 0;
  const placed = [false, false, false];
  let placedN = 0, cuts = 0, sides = 0;
  const t = new Float64Array(1);

  const refresh = (): void => {
    if (stage <= 1) r.goal(r.spec.goal.ko, stage, 2);
    else if (stage === 2) r.goal(CH0_TASK_DRESS, cuts, CUTS);
    else if (stage === 3) r.goal(CH0_TASK_STOKE);
    else if (stage === 4) r.goal(CH0_TASK_ROAST, sides, SIDES);
    else if (stage === 5) r.goal(ask.goalText);
    else if (stage === 6) r.goal(table.goalText);
    else if (stage === 7) r.goal(r.interaction('place_shem').goalText, placedN, 4);
    else r.goal(r.interaction('place_shem').goalText, 3, 4);
  };
  clearFigs(c);
  refresh();

  // 사냥감 걸기 (운반): 입구에 내려 둔 영양을 메고 → 장대 고리에 건다
  r.add('hang_game_take', ENT, {
    label: () => (stage === 0 ? hang.verb : null), goal: () => stage === 0,
    act: () => {
      if (stage !== 0) return;
      stage = 1;
      r.sfx('foley_cloth_rustle');
      r.burst('impact_dust', ENT, 0.3, 8);
      refresh();
    },
  });
  // 걸기 (충전 ×1): 무거운 영양을 길게 눌러 들어 올리고 고리 높이(금빛)에서 놓는다 — 낮으면 미끄러지고, 높으면 고리를 지나친다
  const hoist = r.kit('hang_game_hoist', new ChargeSwing({ label: hang.verb, steps: 1, zoneStart: 0.6, zoneEnd: 0.84, fillTime: 1.4 }), {
    at: POLE,
    feedback: (o) => {
      if (o !== 'success') { r.sfx('foley_cloth_rustle'); r.burst('impact_dust', POLE, 0.6, 5); return; }
      r.sfx('foley_rope_tie');
      r.burst('impact_dust', POLE, 1.4, 12);
      r.shake(0.08, 0.15);
    },
    done: () => { if (stage === 1) { stage = 2; refresh(); } },
  });
  r.add('hang_game', POLE, {
    label: () => (stage === 1 ? hang.verb : null), goal: () => stage === 1,
    act: () => { if (stage === 1) hoist.start(); },
  });

  // 손질 (칼질 ×3): 왕복하는 표식이 금빛일 때 E — 빗맞으면 칼이 가죽에 미끄러지고 같은 자리를 다시
  const knife = r.kit('dress_game', new TimingBar({ label: dress.verb, steps: CUTS, zoneStart: 0.38, zoneEnd: 0.62, period: 1.4, settle: 0.5 }), {
    at: POLE,
    feedback: (o) => {
      if (o !== 'success') { r.sfx('ui_cancel'); r.burst('impact_dust', POLE, 1.0, 3); return; }
      cuts++;
      r.sfx(cuts >= CUTS ? 'meal_prepare' : 'foley_cloth_rustle');
      r.burst('impact_dust', POLE, 1.1, 6);
      refresh();
    },
    done: () => { if (stage === 2) { stage = 3; cuts = CUTS; refresh(); } },
  });
  r.add('dress_game', POLE, {
    label: () => (stage === 2 ? dress.verb : null), goal: () => stage === 2,
    act: () => { if (stage === 2) knife.start(); },
  });

  // 화로 지피기 (지키기): 누르면 장작을 밀어 넣어 불길이 오르고, 떼면 사그라든다. 바람이 불길을 흔든다 —
  // 금빛 안에 머문 만큼 불이 고르게 붙는다. 끝까지 치솟으면 불똥이 튀며(miss) 모은 불을 조금 잃는다
  const fire = r.kit('stoke_brazier', new KeepBand({ label: stoke.verb, need: 4.5, rise: 0.55, fall: 0.32, zoneStart: 0.42, zoneEnd: 0.72, gust: 0.22 }), {
    at: HEARTH,
    opts: {
      onTick: (dt, _x, _z, s) => {
        t[0] += dt;
        if (t[0] < 0.2 || s.marker <= 0) return;
        t[0] = 0;
        r.burst('embers', HEARTH, 0.6, 1 + Math.floor(s.marker * 5));
      },
    },
    feedback: (o) => {
      if (o !== 'success') { r.sfx('fire_burst'); r.burst('embers', HEARTH, 1.0, 16); r.shake(0.1, 0.18); return; }
      r.sfx('kindling_fire');
      r.burst('embers', HEARTH, 0.8, 26);
      flare(c, 0.7);
    },
    done: () => { if (stage === 3) { stage = 4; refresh(); } },
  });
  r.add('stoke_brazier', HEARTH, {
    label: () => (stage === 3 ? stoke.verb : null), goal: () => stage === 3,
    act: () => { if (stage === 3) fire.start(); },
  });

  // 고기 굽기 (×3 면): 익어 가는 표식이 차오르다 노릇한 금빛일 때 E 로 꼬챙이를 돌린다 — 끝까지 두면 타서(miss) 그 면을 다시
  const spit = r.kit('roast_game', new TimingBar({ label: roast.verb, steps: SIDES, zoneStart: 0.6, zoneEnd: 0.82, period: 3.4, oneWay: true, settle: 0.4 }), {
    at: HEARTH,
    feedback: (o) => {
      if (o !== 'success') { r.sfx('fire_burst'); r.burst('impact_dust', HEARTH, 0.9, 8); return; }
      sides++;
      r.sfx(sides >= SIDES ? 'stew_bowl' : 'meal_prepare');
      r.burst('embers', HEARTH, 0.8, 8);
      refresh();
    },
    done: () => { if (stage === 4) { stage = 5; sides = SIDES; refresh(); } },
  });
  r.add('roast_game', HEARTH, {
    label: () => (stage === 4 ? roast.verb : null), goal: () => stage === 4,
    act: () => { if (stage === 4) spit.start(); },
  });

  r.add(ask.id, SEAT, {
    label: () => (stage === 5 ? ask.label : null), goal: () => stage === 5,
    act: () => {
      if (stage !== 5) return;
      stage = 6;
      r.say(ask.lines);
      refresh();
    },
  });

  // 모래판: 여기서 전설층으로 (명세 layerShift.at = sand_table)
  r.add(table.id, TABLE, {
    label: () => (stage === 6 ? table.label : null), goal: () => stage === 6, r: 2.3, // 모래판 반지름 1.8 (3차) — 테 밖에서 닿게
    act: () => {
      if (stage !== 6) return;
      stage = 7;
      const ls = r.spec.layerShift;
      if (ls && ls.at === table.id) r.ctx.frame?.shift(ls.to);
      r.say(table.lines);
      refresh();
    },
  });

  // 세 아들 인형 (순서 자유) — 놓을 때마다 모래 소리·빛·노아의 말
  SONS.forEach((son, i) => {
    const spec = r.interaction(son.id);
    const at = r.at(son.anchor);
    r.add(son.id, at, {
      label: () => (stage === 7 && !placed[i] ? spec.label : null), goal: () => stage === 7 && !placed[i], r: 2.3, height: 0.6,
      act: () => {
        if (stage !== 7 || placed[i]) return;
        placed[i] = true;
        placedN++;
        figurine(c, son.kind, son.slot);
        r.sfx('foley_cloth_rustle');
        r.burst('glory_sparkles', at, 0.5, 10);
        r.say(spec.lines);
        if (placedN >= 3) stage = 8;
        refresh();
      },
    });
  });

  // +1: 할아버지가 건넨 작은 인형(구스의 아들)을 함의 자리 옆에 → 결과 장면
  r.add('place_sons', CUSH, {
    label: () => (stage === 8 ? place.verb : null), goal: () => stage === 8, r: 2.3, height: 0.6,
    act: () => {
      if (stage !== 8) return;
      stage = 9;
      figurine(c, 'cush_son', CUSH);
      r.sfx('fire_burst');
      r.burst('embers', HEARTH, 0.9, 30);
      flare(c, 1);
      wallShadow(c, true);
      r.shake(0.12, 0.3);
      refresh();
      r.playResult();
    },
  });
}
