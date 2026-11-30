import { PatrolStealth, type VisionCone } from '../kit/patrolStealth';
import { HoldAction } from '../kit/holdAction';
import { KeepBand } from '../kit/keepBand';
import type * as THREE from 'three';
import { kitShot } from '../kit/kitShot';
import type { Rig, Pt } from './rig';
import { withConeDecals } from './coneDecal';
import { resultEndSteps } from './scenes';

/**
 * 11장 · 들판 (에서, 현재 다음 날). 웅크린 걸음으로 발자국 추적(시야·경계 게이지 — 들키면 직전 덤불로) →
 * 가죽옷 보기(8장 esau_heart_1: 들판에 나선 이유 한 줄 / 10장 esau_heart_2: 니므롯을 알아본 순간의 한 줄) →
 * 늙은 왕 → 덤불 속에서 숨을 죽이고 시위를 당겨 버티기(지키기 — 너무 당기면 시위가 삐걱여 다시; 10장에서 손질한 활) →
 * nimrod_strike 선택(물러서려 함은 경외 갈래만) → 결과 장면(실루엣·컷) →
 * 추격 탈출(8장 순찰 kit 재사용): 덤불까지 → 덤불에서 숨 참기(길게 누르기) → 출구 → 맺음 줄 → 장을 마친다.
 */
/** 무대 앵커 중 시야를 놓는 데 쓰는 것 (esau_field anchors 의 부분) */
export interface FieldWatchAnchors { guards: Pt[]; wadi: Pt[]; chasePath: Pt[] }

/** 무대 세부가 없을 때(테스트 대역)의 값 — esauField.ts 의 앵커와 같다 */
export const FIELD_WATCH_FALLBACK: FieldWatchAnchors = {
  guards: [{ x: 13.9, z: -11.7 }, { x: 13.5, z: -8.7 }, { x: 14.6, z: -16.8 }],
  wadi: [{ x: -34, z: 8 }, { x: -22, z: 11 }, { x: -12, z: 8 }, { x: -2, z: 12 }],
  chasePath: [{ x: 11.5, z: -10.5 }, { x: 6, z: -7 }, { x: 0, z: -2 }, { x: -4, z: 3 }, { x: 2, z: 8 }, { x: 8, z: 12 }, { x: 14, z: 14 }, { x: 20, z: 19 }, { x: 26, z: 25 }],
};

/**
 * 11장 시야 — 모두 무대 앵커에 놓인다 (호위병 guards, 마른 개울 wadi, 추격로 chasePath). 숨는 덤불 다섯 곳은 어떤 시각에도 시야 밖이고,
 * 각 구간은 멈춰 서서 틈을 기다려야 지난다 (tests/book1Stages 의 시간 확장 탐색이 검증).
 *  watch   : 발자국 추적 — 개울 망꾼(wadi[3])이 발자국 길 가운데를, 호위병(guards[1])이 능선 쪽을 훑는다
 *  torches : 추격 1구간(덤불 → 첫 덤불) — 호위병 횃불(guards[1])과 추격로 한가운데 횃불(chasePath[2])
 *  run2    : 추격 2구간(첫 덤불 → 출구) — 추격로 위 두 횃불(chasePath[6]·[5]), 사이 덤불(14,9.5)에서 틈을 본다
 */
export function ch11Cones(a: FieldWatchAnchors): { watch: VisionCone[]; torches: VisionCone[]; run2: VisionCone[]; exposed: VisionCone } {
  const g1 = a.guards[1], w3 = a.wadi[3], c2 = a.chasePath[2], c3 = a.chasePath[3], c5 = a.chasePath[5], c6 = a.chasePath[6];
  return {
    // 복수 갈래의 긴 길에만 서는 횃불 (추격로 chasePath[3] — 와디 쪽 먼 덤불로 가는 길을 훑는다)
    exposed: { x: c3.x, z: c3.z, dir: 1.0, angle: 0.9, range: 4.0, sweep: 0.45, speed: 1.0 },
    watch: [
      { x: w3.x, z: w3.z, dir: -2.18, angle: 0.85, range: 6.5, sweep: 0.4, speed: 1.03 },
      { x: g1.x, z: g1.z, dir: 2.43, angle: 0.75, range: 6.3, sweep: 0.6, speed: 0.85 },
    ],
    torches: [
      { x: g1.x, z: g1.z, dir: 2.5, angle: 0.84, range: 5.0, sweep: 0.64, speed: 1.11 },
      { x: c2.x, z: c2.z, dir: 1.09, angle: 0.72, range: 4.1, sweep: 0.63, speed: 1.13 },
    ],
    run2: [
      { x: c6.x, z: c6.z, dir: -2.6, angle: 0.88, range: 5.6, sweep: 0.41, speed: 1.16 },
      { x: c5.x, z: c5.z, dir: 0.38, angle: 0.84, range: 4.1, sweep: 0.78, speed: 0.93 },
    ],
  };
}

/** 목표 핀·목표 패널 둘째 줄 — 새 문자열 */
export const CH11_PIN_RIDGE = '능선으로';
export const CH11_PIN_BUSH = '덤불로';
export const CH11_PIN_EXIT = '야곱의 장막으로';
export const CH11_TASK_TRACK = '몸을 낮추고 발자국을 따라 능선까지';
export const CH11_TASK_RUN = '덤불에서 덤불로, 야곱의 장막 쪽으로';
export const CH11_TASK_AIM = '숨을 죽이고 시위를 당긴 채 버티자';
/** 시야 게이지가 반을 넘었을 때(들킬 뻔) · 매복 중 시위가 삐걱였을 때 위젯 안내 — 새 문자열 */
export const CH11_NEAR = '들킬 뻔했다 — 몸을 낮추자';
export const CH11_CREAK = '시위가 삐걱였다 — 호위병이 돌아본다';
/** 매복 중 삐걱인 횟수만큼(최대 2) 추격의 시야가 빨리 찬다 (단계마다 +0.15/s) — 실패가 다음 장면을 바꾼다 */
export const CREAK_FILL = 0.15;

/**
 * 추격 길 (10장 esau_heart_2 회수 — 결정적): 복수 다짐이면 와디 쪽 먼 덤불(hideSpots[2])까지 횃불 하나가 더 훑는 긴 길,
 * 다른 갈래면 가까운 덤불(hideSpots[1])까지 숨어 가는 짧은 길. 숨 참기는 그 덤불에서, 2구간은 거기서 출구까지.
 */
export function chaseRoute(revenge: boolean, hide: ReadonlyArray<{ x: number; z: number }>, cones: ReturnType<typeof ch11Cones>): { bush: Pt; legA: VisionCone[]; legB: VisionCone[]; long: boolean } {
  if (revenge && hide.length > 2) {
    return { bush: { x: hide[2].x, z: hide[2].z }, legA: [...cones.torches, cones.exposed], legB: [...cones.run2, cones.exposed], long: true };
  }
  return { bush: { x: hide[1].x, z: hide[1].z }, legA: cones.torches, legB: cones.run2, long: false };
}

export function setupCh11(r: Rig): void {
  const START = r.at('trail_start'), RIDGE = r.at('ridge'), THICKET = r.at('thicket'), EXIT = r.at('exit');
  const ENC = r.at('encounter'), WADI = r.at('wadi');
  const garment = r.interaction('see_garment'), king = r.interaction('old_king'), horn = r.interaction('chase_horn'), hide = r.interaction('hide_bush');
  const track = r.kitSpec('track_footprints'), chase = r.kitSpec('chase_escape'), aimK = r.kitSpec('ambush_draw');
  /** 0 추적 · 1 가죽옷 · 2 늙은 왕 · 3 결과 · 4 덤불로 · 5 숨 참기 · 6 출구로 · 7 끝 */
  let stage = 0;
  const refresh = (): void => {
    const g = [CH11_TASK_TRACK, garment.goalText, king.goalText, CH11_TASK_AIM, horn.goalText, hide.goalText, CH11_TASK_RUN, CH11_TASK_RUN];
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
  const fieldA = ((): FieldWatchAnchors => {
    const st = (r.c as { stageManager?: { stage?: { esauFieldDetails?: { anchors?: Partial<FieldWatchAnchors> } } } } | undefined)?.stageManager?.stage;
    const a = st?.esauFieldDetails?.anchors;
    return a && Array.isArray(a.guards) && a.guards.length > 1 && Array.isArray(a.wadi) && a.wadi.length > 3 && Array.isArray(a.chasePath) && a.chasePath.length > 6
      ? a as FieldWatchAnchors : FIELD_WATCH_FALLBACK;
  })();
  const cones = ch11Cones(fieldA);
  const { watch } = cones;
  const route = chaseRoute(r.pick('esau_heart_2') !== undefined && r.pick('esau_heart_2') === r.optionTag('esau_heart_2', 0), bushes, cones);
  const BUSH = route.bush;
  const pl = r.player();
  /** 매복에서 시위가 삐걱인 횟수 (추격의 경계) · 추격 kit 의 시야 차는 속도 기준 */
  let creaks = 0;
  /** 발자국: 추적 길 앵커 (밟을 자리가 앞에서 희미하게 빛난다) */
  const trail = ((): Pt[] => {
    const st = (r.c as { stageManager?: { stage?: { esauFieldDetails?: { anchors?: { trail?: unknown } } } } } | undefined)?.stageManager?.stage;
    const t = st?.esauFieldDetails?.anchors?.trail;
    return Array.isArray(t) && t.length > 1 && typeof (t[0] as Pt)?.x === 'number' ? t as Pt[] : [START, RIDGE];
  })();
  /** [발자국 번호, 다음 빛날 때까지 초, 들킬 뻔 했나(0/1), 웅크렸나(0/1)] */
  const tk = new Float64Array(4);
  const step = { x: 0, z: 0 };
  /** 시야 게이지가 반을 넘는 순간 (들킬 뻔): 호위병이 이쪽을 보고 숨을 삼킨다. 덤불 안에서는 웅크린다 */
  const tension = (st: { progress: number; notice: string; noticeT: number }, hid: boolean, decals: { setLevel(n: number): void } | null): void => {
    const near = st.progress > 0.5 ? 1 : 0;
    if (near && !tk[2]) { r.sfx('knife_raise_tension'); pl?.playAction('recoil'); st.notice = CH11_NEAR; st.noticeT = 1.4; }
    if (near !== tk[2]) decals?.setLevel(near);
    tk[2] = near;
    const c = hid ? 1 : 0;
    if (c !== tk[3]) { tk[3] = c; pl?.setPose(hid ? 'crouch' : null); }
  };
  // 들키면 그 kit 의 마지막 덤불로 — kit 마다 따로 (시작은 그 kit 의 resetX/Z). 옮길 자리는 onReset(x,z) 인자
  const tp = { x: 0, z: 0 };
  const back = (x: number, z: number): void => { tp.x = x; tp.z = z; r.teleport(tp); };
  const hiddenFor = (k: PatrolStealth) => (px: number, pz: number): boolean => {
    for (let i = 0; i < bushes.length; i++) {
      const b = bushes[i], dx = px - b.x, dz = pz - b.z;
      if (dx * dx + dz * dz <= b.r * b.r) { k.setCheckpoint(b.x, b.z); return true; }
    }
    return false;
  };
  const scene = (): THREE.Object3D | null | undefined => r.c?.scene;

  // 발자국 추적: 사냥 무리의 경계 (덤불 소리 — 시야 안에서 경계 게이지). 밟을 발자국이 앞에서 희미하게 빛난다
  const trackKit = new PatrolStealth({
    label: track.verb, cones: watch, goalX: RIDGE.x, goalZ: RIDGE.z, goalRadius: 2.2, resetX: START.x, resetZ: START.z, onReset: back,
  });
  const trackHidden = hiddenFor(trackKit);
  let shotDone = false;
  let hidNow = false;
  const trackOpts = withConeDecals(trackKit, {
    mobile: true, speedMul: 0.55,
    hidden: (x: number, z: number): boolean => (hidNow = trackHidden(x, z)),
    onTick: (dt: number, px: number, pz: number, st: Parameters<typeof tension>[0]): void => {
      tension(st, hidNow, trackOpts.decals());
      // 행동 샷: 추적이 1초 돈 뒤(카메라가 따라잡은 뒤) 한 번 — 주인공과 가장 가까운 시야 부채꼴
      if (trackKit.time >= 1 && !shotDone) {
        shotDone = true;
        let gi = 0, bd = Infinity;
        for (let i = 0; i < trackKit.cones.length; i++) { const d = Math.hypot(trackKit.cones[i].x - px, trackKit.cones[i].z - pz); if (d < bd) { bd = d; gi = i; } }
        kitShot(11, pl, trackOpts.decals()?.fans[gi], 'vision_cone');
      }
      // 다음 발자국 (가까이 온 것은 지나간다)
      let i = tk[0];
      while (i < trail.length - 1 && Math.hypot(trail[i].x - px, trail[i].z - pz) < 2.2) i++;
      tk[0] = i;
      tk[1] -= dt;
      if (tk[1] <= 0) {
        tk[1] = 1.1;
        const a = trail[i], b = trail[Math.max(0, i - 1)];
        step.x = b.x + (a.x - b.x) * 0.6; step.z = b.z + (a.z - b.z) * 0.6;
        r.burst('trail_dust', step, 0.05, 3);
        r.burst('trail_dust', a, 0.05, 3);
      }
    },
  }, scene);
  const tracking = r.kit('track_footprints', trackKit, {
    at: START,
    opts: trackOpts,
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
  const legACfg = {
    label: chase.verb, cones: route.legA.slice(), goalX: BUSH.x, goalZ: BUSH.z, goalRadius: 1.4, resetX: THICKET.x, resetZ: THICKET.z, onReset: back, fillRate: 0.9,
  };
  const legAKit = new PatrolStealth(legACfg);
  const legAHidden = hiddenFor(legAKit);
  let hidA = false;
  const legAOpts = withConeDecals(legAKit, {
    mobile: true, speedMul: 1,
    hidden: (x: number, z: number): boolean => (hidA = legAHidden(x, z)),
    onTick: (_dt: number, _x: number, _z: number, st: Parameters<typeof tension>[0]): void => { tension(st, hidA, legAOpts.decals()); },
  }, scene);
  const legA = r.kit('chase_escape', legAKit, {
    at: THICKET,
    opts: legAOpts,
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
  const legBCfg = {
    label: chase.verb, cones: route.legB, goalX: EXIT.x, goalZ: EXIT.z, goalRadius: 2.6, resetX: BUSH.x, resetZ: BUSH.z, onReset: back, fillRate: 0.9,
  };
  const legBKit = new PatrolStealth(legBCfg);
  const legBHidden = hiddenFor(legBKit);
  let hidB = false;
  const legBOpts = withConeDecals(legBKit, {
    mobile: true, speedMul: 0.9,
    hidden: (x: number, z: number): boolean => (hidB = legBHidden(x, z)),
    onTick: (_dt: number, _x: number, _z: number, st: Parameters<typeof tension>[0]): void => { tension(st, hidB, legBOpts.decals()); },
  }, scene);
  const legB = r.kit('chase_escape_run', legBKit, {
    at: BUSH,
    opts: legBOpts,
    feedback: (o) => { if (o === 'miss') { r.sfx('horn_chase'); r.shake(0.1, 0.2); } },
    done: () => {
      if (stage !== 6) return;
      stage = 7;
      r.play(resultEndSteps(11, r.c), () => r.complete(), 'book1_result_end_11');
    },
  });

  // 걷는 동안의 목표 핀: 능선 · 숨을 덤불 · 야곱의 장막 쪽 출구
  r.pin('track_footprints', RIDGE, CH11_PIN_RIDGE, () => stage === 0 && tracking.running());
  r.pin('chase_escape', BUSH, CH11_PIN_BUSH, () => stage === 4 && legA.running(), 1.4);
  r.pin('chase_escape_run', EXIT, CH11_PIN_EXIT, () => stage === 6 && legB.running(), 2.4);

  r.add(horn.id, WADI, {
    label: () => null, goal: () => false,
    act: () => { r.say(horn.lines); r.sfx('horn_chase'); },
  });
  r.add(hide.id, BUSH, {
    label: () => (stage === 5 ? hide.label : null), goal: () => stage === 5, r: 1.6,
    act: () => { if (stage === 5) breath.start(); },
  });

  // 매복: 숨을 죽이고 시위를 당겨 버틴다 (지키기 — 떨림, 너무 당기면 시위가 삐걱여 무리가 돌아볼 뻔 — 다시). 다 버티면 선택
  // 매복: 덤불 속에서 활을 들고 숨을 죽인 채 시위를 당겨 버틴다 (주인공이 활을 당긴다). 너무 당기면 시위가 삐걱인다 —
  // 호위병이 덤불 쪽을 돌아보고, 그 경계가 추격까지 이어진다 (추격의 시야가 빨리 찬다)
  const draw = r.kit('ambush_draw', new KeepBand({ label: aimK.verb, need: 3, rise: 0.55, fall: 0.38, zoneStart: 0.54, zoneEnd: 0.8, gust: 0.24, gustRate: 2.9 }), {
    at: THICKET,
    opts: {
      onStart: () => { pl?.setHeld('bow'); pl?.faceTo(ENC.x, ENC.z); pl?.setPose('draw'); },
      onStop: () => { pl?.setPose(null); },
    },
    feedback: (o, _i, st) => {
      if (o !== 'success') {
        creaks = Math.min(2, creaks + 1);
        st.notice = CH11_CREAK; st.noticeT = 1.6;
        pl?.playAction('recoil');
        r.sfx('foley_rope_tie'); r.sfx('bush_rustle'); r.shake(0.06, 0.15);
        return;
      }
      r.sfx('arrow_release');
    },
    done: () => {
      if (stage !== 3) return;
      pl?.setPose(null);
      r.choose('nimrod_strike', (o) => r.playLines(o.lines, () => r.playResult(() => {
        stage = 4;
        // 조우가 추격을 바꾼다: 이름을 밝혔으면 무리가 에서를 알아 횃불이 하나 더 길을 훑고, 물러서려다 먼저 쏜 화살에 스쳤으면 다리를 전다.
        // 매복에서 시위가 삐걱였으면 그만큼 시야가 빨리 찬다
        const fill = 0.9 + CREAK_FILL * creaks + (o.tag === r.optionTag('nimrod_strike', 1) ? 0.15 : 0);
        legACfg.fillRate = fill; legBCfg.fillRate = fill;
        if (o.tag === r.optionTag('nimrod_strike', 1) && !legACfg.cones.includes(cones.exposed)) legACfg.cones.push(cones.exposed);
        if (o.tag === r.optionTag('nimrod_strike', 2)) { legAOpts.speedMul = 0.8; legBOpts.speedMul = 0.75; pl?.playAction('stumble'); r.sfx('battle_pain_grunt_03'); }
        refresh();
        r.ctx.interactions.get(horn.id)?.act();
        legA.start();
      })));
    },
  });
  r.add(king.id, THICKET, {
    label: () => (stage === 2 ? king.label : null), goal: () => stage === 2, r: 2.0,
    act: () => {
      if (stage !== 2) return;
      stage = 3;
      refresh();
      r.playLines(king.lines, () => draw.start());
    },
  });
}
