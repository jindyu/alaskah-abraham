import { PatrolStealth, type VisionCone } from '../kit/patrolStealth';
import { HoldAction } from '../kit/holdAction';
import type { Rig } from './rig';
import { resultEndSteps } from './scenes';

/**
 * 11장 · 들판 (에서, 현재 다음 날). 웅크린 걸음으로 발자국 추적(시야·경계 게이지 — 들키면 직전 덤불로) →
 * 가죽옷 보기(8장 esau_heart_1: 들판에 나선 이유 한 줄 / 10장 esau_heart_2: 니므롯을 알아본 순간의 한 줄) →
 * 늙은 왕 → nimrod_strike 선택(물러서려 함은 경외 갈래만) → 결과 장면(실루엣·컷) →
 * 추격 탈출(8장 순찰 kit 재사용): 덤불까지 → 덤불에서 숨 참기(길게 누르기) → 출구 → 맺음 줄 → 장을 마친다.
 */
export function setupCh11(r: Rig): void {
  const START = r.at('trail_start'), RIDGE = r.at('ridge'), THICKET = r.at('thicket'), BUSH = r.at('hiding_bush'), EXIT = r.at('exit');
  const ENC = r.at('encounter'), WADI = r.at('wadi');
  const garment = r.interaction('see_garment'), king = r.interaction('old_king'), horn = r.interaction('chase_horn'), hide = r.interaction('hide_bush');
  const track = r.kitSpec('track_footprints'), chase = r.kitSpec('chase_escape');
  /** 0 추적 · 1 가죽옷 · 2 늙은 왕 · 3 결과 · 4 덤불로 · 5 숨 참기 · 6 출구로 · 7 끝 */
  let stage = 0;
  const refresh = (): void => {
    const g = [r.spec.goal.ko, garment.goalText, king.goalText, king.goalText, horn.goalText, hide.goalText, horn.goalText, horn.goalText];
    r.goal(g[stage]);
  };
  refresh();

  // 덤불 (숨는 자리) — 들키면 마지막으로 지난 덤불로
  const bushes = ((): Array<{ x: number; z: number; r: number }> => {
    const st = (r.c as { stageManager?: { stage?: { esauFieldDetails?: { anchors?: { hideSpots?: unknown } } } } } | undefined)?.stageManager?.stage;
    const hs = st?.esauFieldDetails?.anchors?.hideSpots;
    return Array.isArray(hs) && hs.length && typeof hs[0]?.x === 'number' ? hs as Array<{ x: number; z: number; r: number }>
      : [{ x: 8.0, z: -5.5, r: 1.3 }, { x: 1.0, z: 3.0, r: 1.3 }, { x: -5.5, z: 6.0, r: 1.3 }, { x: 14.0, z: 9.5, r: 1.3 }, { x: 4.5, z: -9.5, r: 1.3 }];
  })();
  const last = new Float64Array([START.x, START.z]);
  const hidden = (px: number, pz: number): boolean => {
    for (let i = 0; i < bushes.length; i++) {
      const b = bushes[i], dx = px - b.x, dz = pz - b.z;
      if (dx * dx + dz * dz <= b.r * b.r) { last[0] = b.x; last[1] = b.z; return true; }
    }
    return false;
  };
  const back = (): void => r.teleport({ x: last[0], z: last[1] });

  // 발자국 추적: 사냥 무리의 경계 (덤불 소리 — 시야 안에서 경계 게이지)
  const watch: VisionCone[] = [
    { x: ENC.x, z: ENC.z, dir: Math.atan2(RIDGE.z - ENC.z, RIDGE.x - ENC.x), angle: 0.7, range: 5.5, sweep: 0.5, speed: 0.7 },
    { x: WADI.x - 6, z: WADI.z + 9, dir: -0.6, angle: 0.6, range: 5.0, sweep: 0.6, speed: 0.9 },
  ];
  const tracking = r.kit('track_footprints', new PatrolStealth({
    label: track.verb, cones: watch, goalX: RIDGE.x, goalZ: RIDGE.z, goalRadius: 2.2, resetX: START.x, resetZ: START.z, onReset: back,
  }), {
    at: START,
    opts: { mobile: true, speedMul: 0.55, hidden },
    feedback: (o) => { if (o === 'miss') { r.sfx('bush_rustle'); r.shake(0.08, 0.15); } else r.sfx('bush_rustle'); },
    done: () => { if (stage === 0) { stage = 1; refresh(); } },
  });
  tracking.start();

  r.add(garment.id, RIDGE, {
    label: () => (stage === 1 ? garment.label : null), goal: () => stage === 1, r: 2.0,
    act: () => {
      if (stage !== 1) return;
      stage = 2;
      // 회수: 들판에 나선 이유(8장 esau_heart_1) → 가죽옷 → 니므롯을 알아본 순간(10장 esau_heart_2)
      r.playLines([...r.payoff('esau_heart_1'), ...garment.lines, ...r.payoff('esau_heart_2')], refresh);
      refresh();
    },
  });

  // 추격: 덤불까지 → 숨 참기 → 출구 (8장 순찰 kit 재사용)
  const torches: VisionCone[] = [
    { x: ENC.x - 2, z: ENC.z + 2, dir: Math.atan2(BUSH.z - ENC.z, BUSH.x - ENC.x), angle: 0.7, range: 6, sweep: 0.6, speed: 1.0 },
    { x: BUSH.x + 6, z: BUSH.z + 3, dir: Math.PI, angle: 0.7, range: 5, sweep: 0.7, speed: 1.2 },
  ];
  const run2: VisionCone[] = [
    { x: EXIT.x - 8, z: EXIT.z - 10, dir: Math.PI / 2, angle: 0.6, range: 5, sweep: 0.8, speed: 0.9 },
  ];
  const legA = r.kit('chase_escape', new PatrolStealth({
    label: chase.verb, cones: torches, goalX: BUSH.x, goalZ: BUSH.z, goalRadius: 1.4, resetX: THICKET.x, resetZ: THICKET.z, onReset: back,
  }), {
    at: THICKET,
    opts: { mobile: true, speedMul: 1, hidden },
    feedback: (o) => { if (o === 'miss') { r.sfx('horn_chase'); r.shake(0.12, 0.2); } else r.sfx('bush_rustle'); },
    done: () => { if (stage === 4) { stage = 5; refresh(); } },
  });
  const breath = r.kit('chase_escape_hold', new HoldAction({ label: chase.verb, duration: 2.0, decay: 0.6, resetOnRelease: true }), {
    at: BUSH,
    feedback: (o) => { if (o === 'success') r.sfx('bush_rustle'); else r.sfx('footstep_run_01'); },
    done: () => {
      if (stage !== 5) return;
      stage = 6;
      r.say(hide.lines);
      refresh();
      legB.start();
    },
  });
  const legB = r.kit('chase_escape_run', new PatrolStealth({
    label: chase.verb, cones: run2, goalX: EXIT.x, goalZ: EXIT.z, goalRadius: 2.6, resetX: BUSH.x, resetZ: BUSH.z, onReset: back,
  }), {
    at: BUSH,
    opts: { mobile: true, speedMul: 0.9, hidden },
    feedback: (o) => { if (o === 'miss') { r.sfx('horn_chase'); r.shake(0.1, 0.2); } },
    done: () => {
      if (stage !== 6) return;
      stage = 7;
      r.ctx.cutscene.play(resultEndSteps(11, r.c), () => r.complete(), 'book1_result_end_11');
    },
  });

  r.add(horn.id, WADI, {
    label: () => null, goal: () => false,
    act: () => { r.say(horn.lines); r.sfx('horn_chase'); },
  });
  r.add(hide.id, BUSH, {
    label: () => (stage === 5 ? hide.label : null), goal: () => stage === 5, r: 1.6,
    act: () => { if (stage === 5) breath.start(); },
  });

  r.add(king.id, THICKET, {
    label: () => (stage === 2 ? king.label : null), goal: () => stage === 2, r: 2.0,
    act: () => {
      if (stage !== 2) return;
      stage = 3;
      r.playLines(king.lines, () => r.choose('nimrod_strike', (o) => r.playLines(o.lines, () => r.playResult(() => {
        stage = 4;
        refresh();
        r.ctx.interactions.get(horn.id)?.act();
        legA.start();
      }))));
    },
  });
}
