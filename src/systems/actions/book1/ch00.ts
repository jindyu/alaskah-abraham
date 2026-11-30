import { HoldAction } from '../kit/holdAction';
import type { Rig } from './rig';
import { clearFigs, figurine, flare, wallShadow, type FigurineKind } from './scenes';

/**
 * 0장 · 노아의 저주 (장막, 에서, 현재 → 전설). 튜토리얼:
 * 사냥감 걸기(운반: 입구에서 메고 → 장대에 걸기) → 화로에 장작(길게 누르기) → 할아버지께 이야기 청하기 →
 * 모래판(여기서 전설층으로) → 셈·함·야벳 인형 놓기(순서 자유, ×3) → 구스의 아들 인형(+1) → 결과 장면.
 */
const SONS: ReadonlyArray<{ id: string; kind: FigurineKind; slot: number; anchor: string }> = [
  { id: 'place_shem', kind: 'shem', slot: 0, anchor: 'sand_slot_shem' },
  { id: 'place_ham', kind: 'ham', slot: 1, anchor: 'sand_slot_ham' },
  { id: 'place_japheth', kind: 'japheth', slot: 2, anchor: 'sand_slot_japheth' },
];

export function setupCh0(r: Rig): void {
  const c = r.c;
  const ENT = r.at('entrance'), POLE = r.at('hanging_pole'), HEARTH = r.at('hearth'), SEAT = r.at('abraham_seat');
  const TABLE = r.at('sand_table'), HAM = r.at('sand_slot_ham');
  const CUSH = { x: HAM.x + 0.4, z: HAM.z + 0.35 };
  const hang = r.kitSpec('hang_game'), stoke = r.kitSpec('stoke_brazier'), place = r.kitSpec('place_sons');
  const ask = r.interaction('ask_story'), table = r.interaction('sand_table');
  /** 0 메기 · 1 걸기 · 2 화로 · 3 이야기 청하기 · 4 모래판 · 5 세 아들 · 6 구스의 아들 · 7 결과 */
  let stage = 0;
  const placed = [false, false, false];
  let placedN = 0;
  const t = new Float64Array(1);

  const refresh = (): void => {
    if (stage <= 1) r.goal(r.spec.goal.ko, stage, 2);
    else if (stage === 2) r.goal(r.spec.goal.ko, 1, 2);
    else if (stage === 3) r.goal(ask.goalText);
    else if (stage === 4) r.goal(table.goalText);
    else if (stage === 5) r.goal(r.interaction('place_shem').goalText, placedN, 4);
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
  r.add('hang_game', POLE, {
    label: () => (stage === 1 ? hang.verb : null), goal: () => stage === 1,
    act: () => {
      if (stage !== 1) return;
      stage = 2;
      r.sfx('foley_rope_tie');
      r.burst('impact_dust', POLE, 1.4, 12);
      r.shake(0.08, 0.15);
      refresh();
    },
  });

  // 화로에 장작 (길게 누르기): 누르는 동안 불똥이 늘고, 다 차면 불이 산다
  const fire = r.kit('stoke_brazier', new HoldAction({ label: stoke.verb, duration: 1.2, decay: 0.3 }), {
    at: HEARTH,
    opts: {
      onTick: (dt, _x, _z, s) => {
        t[0] += dt;
        if (t[0] < 0.2 || s.progress <= 0) return;
        t[0] = 0;
        r.burst('embers', HEARTH, 0.6, 1 + Math.floor(s.progress * 5));
      },
    },
    feedback: (o) => {
      if (o !== 'success') return;
      r.sfx('kindling_fire');
      r.burst('embers', HEARTH, 0.8, 26);
      flare(c, 0.7);
    },
    done: () => { stage = 3; refresh(); },
  });
  r.add('stoke_brazier', HEARTH, {
    label: () => (stage === 2 ? stoke.verb : null), goal: () => stage === 2,
    act: () => { if (stage === 2) fire.start(); },
  });

  r.add(ask.id, SEAT, {
    label: () => (stage === 3 ? ask.label : null), goal: () => stage === 3,
    act: () => {
      if (stage !== 3) return;
      stage = 4;
      r.say(ask.lines);
      refresh();
    },
  });

  // 모래판: 여기서 전설층으로 (명세 layerShift.at = sand_table)
  r.add(table.id, TABLE, {
    label: () => (stage === 4 ? table.label : null), goal: () => stage === 4, r: 2.3, // 모래판 반지름 1.8 (3차) — 테 밖에서 닿게
    act: () => {
      if (stage !== 4) return;
      stage = 5;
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
      label: () => (stage === 5 && !placed[i] ? spec.label : null), goal: () => stage === 5 && !placed[i], r: 2.3, height: 0.6,
      act: () => {
        if (stage !== 5 || placed[i]) return;
        placed[i] = true;
        placedN++;
        figurine(c, son.kind, son.slot);
        r.sfx('foley_cloth_rustle');
        r.burst('glory_sparkles', at, 0.5, 10);
        r.say(spec.lines);
        if (placedN >= 3) stage = 6;
        refresh();
      },
    });
  });

  // +1: 할아버지가 건넨 작은 인형(구스의 아들)을 함의 자리 옆에 → 결과 장면
  r.add('place_sons', CUSH, {
    label: () => (stage === 6 ? place.verb : null), goal: () => stage === 6, r: 2.3, height: 0.6,
    act: () => {
      if (stage !== 6) return;
      stage = 7;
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
