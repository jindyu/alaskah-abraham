import * as THREE from 'three';
import { TimingBar } from '../kit/timingBar';
import { propBox, propMat, type Rig } from './rig';
import { tower } from './scenes';

/**
 * 1장 · 바벨탑 (장막 모래판, 전설 → 결과 뒤 현재). 【대표 조작】 벽돌 쌓기 (타이밍 ×10):
 * 에서가 모래판 곁에 쪼그려 앉아 벽돌을 한 장씩 탑 꼭대기까지 끌어올리고(줄을 당겨 — 벽돌이 탑 옆을 타고 오른다),
 * 왕복하는 표식이 금빛일 때 놓는다. 단이 오를수록 금빛이 좁아지고 끌어올리는 데 더 오래 걸린다
 * (전해오는 이야기 — 탑이 너무 높아 벽돌 하나를 올리는 데 오래 걸렸다).
 * 빗맞으면 벽돌이 비뚤게 얹혀 탑이 한 칸 기운다(눈에 보인다). 기운 채 또 빗맞으면 윗단이 무너져 내려 그 단을 다시 쌓아야 한다.
 * 바로 놓을 때마다 기울기가 반 칸씩 바로 선다. 3·5·7·10단에서 군중·니므롯의 말 (명세의 tier_* — 숨은 상호작용으로 기록),
 * 10단에서 탑에 금이 가며 무너진다 → 결과 장면 → 현재층으로 (layerShift.at = result).
 * 기울기·무너짐은 판정 결과(성공·빗맞음)만으로 정해진다 — 이어하기가 결과를 다시 넣으면 같은 탑이 된다.
 */
const TIERS = [3, 5, 7, 10];
const LEVELS = 10;
/** 벽돌을 꼭대기까지 끌어올리는 시간(초): 첫 단 · 단마다 더해지는 시간 */
export const LIFT_BASE = 0.7, LIFT_PER_TIER = 0.24;
/** 금빛 반폭: 첫 단 · 단마다 좁아지는 양 · 가장 좁을 때 */
export const ZONE_HALF = 0.14, ZONE_SHRINK = 0.012, ZONE_MIN = 0.06;
/** 기울기: 빗맞을 때 +1, 바로 놓을 때 −0.5. 이만큼 기울었는데 또 빗맞으면 윗단이 무너진다 */
export const LEAN_FALL = 2;
/** 기울기 한 칸의 각도 (rad) */
const LEAN_RAD = 0.06;
/** 모래판 탑의 한 단 높이 (visuals 의 단 높이 × 장막의 탑 배율) */
const TIER_H = 0.085 * 2.2, TABLE_Y = 0.16;

/** 이만큼 빗맞은 뒤에는 금빛을 넓혀 준다 (막히지 않게) */
export const ASSIST_AFTER = 4, ASSIST_WIDEN = 0.05;

/** 단 수(·빗맞은 수) → 금빛 구간 (가운데 0.5) */
export function brickZone(level: number, misses = 0): [number, number] {
  const half = Math.max(ZONE_MIN, ZONE_HALF - level * ZONE_SHRINK) + (misses >= ASSIST_AFTER ? ASSIST_WIDEN : 0);
  return [0.5 - half, 0.5 + half];
}

export function setupCh1(r: Rig): void {
  const c = r.c;
  const TOWER = r.at('sand_tower');
  const brick = r.kitSpec('brick_timing');
  const BUILD_SEAT = { x: TOWER.x + 0.3, z: TOWER.z + 2.1 };
  const first = r.interaction('tier_3');
  /** [단 수, 기울기, 끌어올린 뒤 지난 초, 끌어올리는 초, 기울기 방향(±1), 빗맞은 수] */
  const st = new Float64Array([0, 0, 99, LIFT_BASE, 1, 0]);
  let stage = 0; // 0 쌓기 · 1 결과
  const refresh = (): void => {
    const level = st[0];
    r.goal(level >= LEVELS - 1 ? r.interaction('tier_10').goalText : first.goalText, level, LEVELS);
  };
  tower(c, 0);
  refresh();

  // 탑 옆을 타고 오르는 벽돌 (끌어올리는 동안 보인다) — 다 올라오면 꼭대기 곁에서 기다린다
  const hoist = r.prop(new THREE.Group());
  propBox(hoist, propMat(0xc08a52), -0.09, 0, -0.06, 0.18, 0.09, 0.12);
  propBox(hoist, propMat(0x6a4128), 0, 0.09, 0, 0.02, 0.5, 0.02);
  hoist.position.set(TOWER.x + 0.95, TABLE_Y, TOWER.z + 0.1);
  hoist.visible = false;
  let towerGroup: THREE.Object3D | null = null;
  const lean = (): void => {
    if (!towerGroup) towerGroup = (c.stageManager?.stage?.root as THREE.Object3D | undefined)?.getObjectByName('sand_tower') ?? null;
    if (towerGroup) towerGroup.rotation.z = st[1] * LEAN_RAD * st[4];
  };

  // 단마다의 말 (플레이어가 직접 누르지 않는 자리 — 탑이 그 단에 닿으면 불린다)
  for (const n of TIERS) {
    const spec = r.interaction(`tier_${n}`);
    r.add(spec.id, TOWER, { label: () => null, goal: () => false, act: () => r.say(spec.lines) });
  }
  const told = new Set<number>();
  const tierAct = (n: number): void => { if (told.has(n)) return; told.add(n); r.ctx.interactions.get(`tier_${n}`)?.act(); };

  const z0 = brickZone(0);
  const bar = new TimingBar({ label: brick.verb, steps: LEVELS, zoneStart: z0[0], zoneEnd: z0[1], period: 1.5, settle: LIFT_BASE, assistAfter: 99 });
  const setLevel = (level: number, s: { zoneStart: number; zoneEnd: number }): void => {
    st[0] = level;
    const z = brickZone(level, st[5]);
    s.zoneStart = z[0]; s.zoneEnd = z[1];
    st[3] = LIFT_BASE + level * LIFT_PER_TIER;
    bar.setSettle(st[3]);
    st[2] = 0;
  };
  const kit = r.kit('brick_timing', bar, {
    at: TOWER,
    opts: {
      onStart: () => {
        const pl = r.player();
        // 모래판 남쪽 테 밖에 쪼그려 앉는다 (탑과 끌어올리는 벽돌이 주인공 위쪽에)
        r.teleport(BUILD_SEAT);
        if (pl) { pl.setPose('crouch'); pl.setHeld('brick'); pl.faceTo(TOWER.x, TOWER.z); }
        hoist.visible = true;
        r.shot(hoist, 'brick');
      },
      onStop: () => { const pl = r.player(); if (pl) { pl.setPose(null); pl.setHeld(null); } hoist.visible = false; },
      onTick: (dt) => {
        // 끌어올리는 동안: 벽돌이 탑 옆을 타고 오르고, 에서가 줄을 당긴다 (손을 번갈아)
        const top = TABLE_Y + Math.max(1, st[0]) * TIER_H + 0.05;
        if (st[2] < st[3]) {
          const before = st[2];
          st[2] += dt;
          const k = Math.min(1, st[2] / st[3]);
          hoist.position.y = TABLE_Y + (top - TABLE_Y) * k;
          if (Math.floor(before / 0.45) !== Math.floor(st[2] / 0.45)) r.player()?.playAction('pull');
        } else hoist.position.y = top;
      },
    },
    feedback: (o, _i, s) => {
      const pl = r.player();
      if (o === 'success') {
        const level = st[0] + 1;
        st[1] = Math.max(0, st[1] - 0.5);
        setLevel(level, s);
        lean();
        pl?.playAction('place');
        if (level >= LEVELS) {
          tower(c, LEVELS, true);
          r.sfx('tower_crack');
          r.sfx('crowd_language_confusion');
          r.burst('collapse_dust', TOWER, 0.8, 30);
          r.shake(0.35, 0.45);
        } else {
          tower(c, level);
          lean();
          r.sfx('stone_altar_stack');
          r.burst('impact_dust', TOWER, 0.3 + level * 0.12, 6);
          if (level === 3 || level === 5 || level === 7) r.sfx('crowd_cheer');
        }
        if (TIERS.includes(level)) tierAct(level);
        refresh();
        return;
      }
      // 빗맞음: 벽돌이 비뚤게 얹혀 탑이 한 칸 기운다. 이미 기운 채면 윗단이 무너져 내린다 (그 단을 다시)
      pl?.playAction('recoil');
      st[5]++;
      if (st[5] === ASSIST_AFTER) { const z = brickZone(st[0], st[5]); s.zoneStart = z[0]; s.zoneEnd = z[1]; }
      if (st[1] + 1 >= LEAN_FALL && st[0] > 0) {
        const level = st[0] - 1;
        bar.setback(1);
        st[1] = 0;
        st[4] = -st[4]; // 다음엔 반대쪽으로 기운다 (무너진 자리)
        setLevel(level, s);
        tower(c, level);
        lean();
        r.sfx('tower_collapse');
        r.sfx('crowd_murmur');
        r.burst('collapse_dust', TOWER, 0.3 + (level + 1) * 0.18, 18);
        r.shake(0.16, 0.25);
        refresh();
        return;
      }
      st[1] += 1;
      st[2] = 0;
      lean();
      r.sfx('tower_crack');
      r.burst('impact_dust', TOWER, 0.3 + st[0] * 0.18, 10);
      r.shake(0.06, 0.12);
    },
    done: () => {
      if (stage !== 0) return;
      stage = 1;
      st[0] = LEVELS;
      tower(c, LEVELS, true);
      refresh();
      r.playResult();
    },
  });
  r.add('brick_timing', TOWER, {
    label: () => (stage === 0 ? brick.verb : null), goal: () => stage === 0, r: 1.9,
    act: () => { if (stage === 0) kit.start(); },
  });
}
