import * as THREE from 'three';
import { KeepBand } from '../kit/keepBand';
import { propBox, propMat, type Rig } from './rig';
import { clearFigs, figurine, flare, wallShadow, type FigurineKind } from './scenes';

/**
 * 0장 · 노아의 저주 (장막, 에서, 현재 → 전설). 튜토리얼:
 * 사냥감 메기(입구에서 E — 어깨에 지고 느린 걸음) → 장대 고리에 걸기(E) →
 * 【대표 조작】 화로에 고기 굽기: 쪼그려 앉아 장작을 밀어 넣어(누름) 불길을 금빛 안에 지킨다. 불길이 금빛 안이면 꼬챙이의 고기가 익고,
 *   한 면이 익을 때마다 에서가 꼬챙이를 돌린다(네 면). 기름이 떨어지면 불길이 확 솟는다 (면이 바뀔 때 — 미리 지글거림이 들린다).
 *   너무 밀어 넣어 불길이 치솟으면(miss) 고기 그 면이 검게 그을고(자국이 남는다) 에서가 움찔 물러서며 익힌 만큼을 조금 잃는다.
 * → 할아버지께 이야기 청하기 → 모래판(여기서 전설층으로) → 노아의 세 아들 인형: 할아버지가 노아의 말 순서대로 하나씩 건네면(셈 → 야벳 → 함 — 저주는 마지막)
 *   받아 들고 모래판의 그 자리에 놓는다 →
 * 구스의 아들 인형(+1) → 결과 장면.
 */
const SONS: ReadonlyArray<{ id: string; kind: FigurineKind; slot: number; anchor: string }> = [
  // 노아의 말 순서 (창 9:26-27 → 9:25): 셈의 축복 → 야벳의 축복 → 가나안의 저주 — 앞 줄이 쉼표로 이어져 다음 아들에게 넘어간다
  { id: 'place_shem', kind: 'shem', slot: 0, anchor: 'sand_slot_shem' },
  { id: 'place_japheth', kind: 'japheth', slot: 2, anchor: 'sand_slot_japheth' },
  { id: 'place_ham', kind: 'ham', slot: 1, anchor: 'sand_slot_ham' },
];
/** 인형을 놓는 순서 (명세 상호작용 id) — 셈 → 야벳 → 함 */
export const CH0_SON_ORDER: readonly string[] = SONS.map((s) => s.id);

/** 할아버지께 다음 인형을 받는 상호작용 문구 — 새 문자열 */
export const CH0_TAKE_FIGURE = '할아버지께 인형 받기';
/** 목표 패널 둘째 줄 (지금 할 일) — 새 문자열 */
export const CH0_TASK_HANG = '사냥감을 장대 고리에 걸자';
export const CH0_TASK_ROAST = '불길을 고르게 지켜 고기를 굽자';
/** 굽는 면 수 · 한 면이 익는 초(불길이 금빛 안에 있는 시간) */
export const ROAST_SIDES = 4, SIDE_SECONDS = 4.5;
/** 사냥감을 메고 걷는 걸음 배율 */
export const CARRY_SPEED = 0.7;
/** 기름이 떨어져 불길이 솟는 세기 (면이 바뀔 때) · 그 전 지글거림(초) */
export const GREASE_KICK = 0.2, GREASE_WARN = 0.7;

/** 한 면을 돌리는 각 */
const SIDE_TURN = (Math.PI * 2) / ROAST_SIDES;
const RAW = new THREE.Color(0xb8444a), DONE = new THREE.Color(0x9a5a26), CHAR = 0x1c120c;

export function setupCh0(r: Rig): void {
  const c = r.c;
  const ENT = r.at('entrance'), POLE = r.at('hanging_pole'), HEARTH = r.at('hearth'), SEAT = r.at('abraham_seat');
  const TABLE = r.at('sand_table'), HAM = r.at('sand_slot_ham');
  const CUSH = { x: HAM.x + 0.4, z: HAM.z + 0.35 };
  const FIRE_SEAT = { x: HEARTH.x + 0.3, z: HEARTH.z + 1.9 };
  const hang = r.kitSpec('hang_game'), stoke = r.kitSpec('stoke_brazier'), place = r.kitSpec('place_sons');
  const ask = r.interaction('ask_story'), table = r.interaction('sand_table');
  /** 0 메기 · 1 걸기 · 2 굽기 · 3 이야기 청하기 · 4 모래판 · 5 세 아들 · 6 구스의 아들 · 7 결과 */
  let stage = 0;
  let placedN = 0;
  /** [면, 직전 게이지, 틱 시계, 지글거림 남은 초, 그을린 면 수] */
  const st = new Float64Array(5);

  const refresh = (): void => {
    if (stage === 0) r.goal(r.spec.goal.ko, 0, 2);
    else if (stage === 1) r.goal(CH0_TASK_HANG, 1, 2);
    else if (stage === 2) r.goal(CH0_TASK_ROAST, Math.min(ROAST_SIDES, st[0]), ROAST_SIDES);
    else if (stage === 3) r.goal(ask.goalText);
    else if (stage === 4) r.goal(table.goalText);
    else r.goal(r.interaction('place_shem').goalText, Math.min(placedN, 3), 4);
  };
  clearFigs(c);
  refresh();

  // ── 세계 안의 소품: 장대에 걸린 영양 · 화로 위 꼬챙이와 고기 (고기 색이 익음을 따라가고, 그을린 면에 자국이 남는다) ──
  const hung = r.prop(new THREE.Group());
  hung.position.set(POLE.x - 0.5, 0, POLE.z + 0.05);
  propBox(hung, propMat(0xa8703c), -0.14, 0.75, 0, 0.3, 0.85, 0.26);
  propBox(hung, propMat(0xdcb888), -0.14, 0.55, 0.1, 0.22, 0.4, 0.08);
  propBox(hung, propMat(0x6a4128), -0.1, 1.55, 0, 0.05, 0.2, 0.05);
  hung.visible = false;
  const spit = r.prop(new THREE.Group());
  spit.position.set(HEARTH.x, 1.05, HEARTH.z);
  propBox(spit, propMat(0x6a4128), 0, -0.02, 0, 1.6, 0.04, 0.04);
  for (const sx of [-0.78, 0.78]) propBox(spit, propMat(0x4a2e1e), sx, -1.05, 0, 0.06, 1.05, 0.06);
  const meat = new THREE.Group();
  spit.add(meat);
  const meatMat = new THREE.MeshLambertMaterial({ color: RAW.getHex() });
  propBox(meat, meatMat, 0, -0.14, 0, 0.5, 0.28, 0.28);
  propBox(meat, meatMat, 0.12, -0.2, 0.1, 0.22, 0.18, 0.14);
  /** 그을린 자국 (면마다 하나, 그을리면 보인다) */
  const chars: THREE.Mesh[] = [];
  for (let k = 0; k < ROAST_SIDES; k++) {
    // 면 k 가 불 쪽(아래)을 볼 때 그 면의 자리 — 고기가 k/3 바퀴 돌면 이 자국이 불 위에 온다
    const th = k * SIDE_TURN;
    const m = propBox(meat, propMat(CHAR), 0, 0, 0, 0.3, 0.03, 0.18);
    m.position.set(-0.12 + k * 0.08, -0.15 * Math.cos(th), 0.15 * Math.sin(th));
    m.rotation.x = -th;
    m.visible = false;
    chars.push(m);
  }
  spit.visible = false;
  const meatColor = (k: number): void => { meatMat.color.copy(RAW).lerp(DONE, Math.max(0, Math.min(1, k))); };

  // 1) 사냥감 메기: 입구에 내려 둔 영양을 어깨에 지고 — 무거워 걸음이 느리다
  r.add('hang_game_take', ENT, {
    label: () => (stage === 0 ? hang.verb : null), goal: () => stage === 0,
    act: () => {
      if (stage !== 0) return;
      stage = 1;
      const pl = r.player();
      if (pl) { pl.setCarry('game'); pl.playAction('lift'); pl.speedMul = CARRY_SPEED; }
      r.sfx('foley_rope_tie');
      r.burst('impact_dust', ENT, 0.3, 8);
      refresh();
    },
  });
  // 2) 장대 고리에 건다 (어깨의 영양이 고리로 옮겨 간다)
  r.add('hang_game', POLE, {
    label: () => (stage === 1 ? hang.verb : null), goal: () => stage === 1,
    act: () => {
      if (stage !== 1) return;
      stage = 2;
      const pl = r.player();
      if (pl) { pl.setCarry(null); pl.playAction('lift'); pl.speedMul = 1; pl.faceTo(POLE.x, POLE.z); }
      hung.visible = true;
      spit.visible = true;
      r.sfx('foley_rope_tie');
      r.burst('impact_dust', POLE, 1.4, 12);
      r.shake(0.06, 0.15);
      refresh();
    },
  });

  // 3) 【대표 조작】 굽기: 불길(게이지)을 금빛 안에 — 그동안 고기가 익는다. 면이 바뀔 때 기름이 떨어져 불길이 솟는다
  const band = new KeepBand({ label: stoke.verb, need: ROAST_SIDES * SIDE_SECONDS, rise: 0.55, fall: 0.32, zoneStart: 0.42, zoneEnd: 0.72, gust: 0.22 });
  const fire = r.kit('stoke_brazier', band, {
    at: HEARTH,
    opts: {
      onStart: () => {
        const pl = r.player();
        // 화로 남쪽에 쪼그려 앉는다 (꼬챙이가 주인공 위쪽에 보이게)
        r.teleport(FIRE_SEAT);
        if (pl) { pl.setPose('crouch'); pl.setHeld(null); pl.faceTo(HEARTH.x, HEARTH.z); }
        st[2] = 1;
        r.shot(spit, 'spit');
      },
      onStop: () => { r.player()?.setPose(null); },
      onTick: (dt, _x, _z, s) => {
        // 장작을 밀어 넣는 순간 (게이지가 내려가다 오르기 시작) — 팔로 민다
        if (s.marker > st[1] + 1e-4 && st[2] >= 0) { if (st[2] > 0.35) { r.player()?.playAction('push'); r.sfx('wood_stack_logs'); } st[2] = -1; }
        else if (s.marker < st[1] - 1e-4 && st[2] < 0) st[2] = 0;
        if (st[2] >= 0) st[2] += dt;
        st[1] = s.marker;
        // 고기: 지금 면이 익는 만큼 색이 바뀌고, 면이 다 익으면 돌린다
        const side = Math.min(ROAST_SIDES - 1, Math.floor(s.progress * ROAST_SIDES));
        meatColor(s.progress * ROAST_SIDES - side + side * 0.25);
        meat.rotation.x += ((side * SIDE_TURN) - meat.rotation.x) * Math.min(1, dt * 6);
        if (side > st[0]) {
          st[0] = side;
          r.player()?.playAction('tap');
          r.sfx('meal_prepare');
          r.burst('embers', HEARTH, 0.9, 10);
          st[3] = GREASE_WARN; // 다음 순간 기름이 떨어진다 — 지글거림을 먼저 들려준다
          r.sfx('fire_ignite');
          refresh();
        }
        if (st[3] > 0) { st[3] -= dt; if (st[3] <= 0) { band.kick(GREASE_KICK); r.burst('inferno_flame', HEARTH, 0.7, 6); } }
        // 불길 높이만큼 불똥
        st[4] += dt;
        if (st[4] >= 0.2 && s.marker > 0) { st[4] = 0; r.burst('embers', HEARTH, 0.6, 1 + Math.floor(s.marker * 5)); }
      },
    },
    feedback: (o, _i, s) => {
      const pl = r.player();
      if (o !== 'success') {
        // 치솟음: 그 면이 그을린다 (자국이 남는다) — 에서가 움찔 물러선다
        const side = Math.min(ROAST_SIDES - 1, Math.floor(s.progress * ROAST_SIDES));
        chars[side].visible = true;
        pl?.playAction('recoil');
        r.sfx('fire_burst');
        r.burst('embers', HEARTH, 1.0, 16);
        flare(c, 0.8);
        r.shake(0.1, 0.18);
        return;
      }
      meatColor(1.34);
      pl?.playAction('lift');
      r.sfx('kindling_fire');
      r.sfx('stew_bowl');
      r.burst('embers', HEARTH, 0.8, 26);
      flare(c, 0.7);
    },
    done: () => { if (stage === 2) { stage = 3; st[0] = ROAST_SIDES; meatColor(1.34); refresh(); } },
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

  // 세 아들 인형 — 할아버지가 노아의 말 순서대로 하나씩 건넨다 (셈 → 야벳 → 함, 저주는 마지막). 받아 들고 모래판의 그 자리에 놓는다
  let holding = false;
  r.add('take_figure', SEAT, {
    label: () => ((stage === 5 || stage === 6) && !holding ? CH0_TAKE_FIGURE : null), goal: () => (stage === 5 || stage === 6) && !holding, r: 1.8,
    act: () => {
      if ((stage !== 5 && stage !== 6) || holding) return;
      holding = true;
      const pl = r.player();
      if (pl) { pl.setHeld('figurine'); pl.playAction('lift'); }
      r.sfx('foley_cloth_rustle');
      refresh();
    },
  });
  SONS.forEach((son, i) => {
    const spec = r.interaction(son.id);
    const at = r.at(son.anchor);
    r.add(son.id, at, {
      label: () => (stage === 5 && holding && placedN === i ? spec.label : null), goal: () => stage === 5 && holding && placedN === i, r: 2.3, height: 0.6,
      act: () => {
        if (stage !== 5 || placedN !== i || !holding) return;
        holding = false;
        r.player()?.setHeld(null);
        placedN++;
        figurine(c, son.kind, son.slot);
        const pl = r.player();
        if (pl) { pl.faceTo(at.x, at.z); pl.playAction('place'); }
        r.sfx(i === 2 ? 'fx_ominous_sting' : 'foley_jar_place');
        r.burst('glory_sparkles', at, 0.5, 10);
        r.say(spec.lines);
        if (placedN >= 3) stage = 6;
        refresh();
      },
    });
  });

  // +1: 할아버지가 건넨 작은 인형(구스의 아들)을 함의 자리 옆에 → 결과 장면
  r.add('place_sons', CUSH, {
    label: () => (stage === 6 && holding ? place.verb : null), goal: () => stage === 6 && holding, r: 2.3, height: 0.6,
    act: () => {
      if (stage !== 6 || !holding) return;
      stage = 7;
      holding = false;
      figurine(c, 'cush_son', CUSH);
      const pl = r.player();
      if (pl) { pl.faceTo(CUSH.x, CUSH.z); pl.playAction('place'); pl.setHeld(null); }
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
