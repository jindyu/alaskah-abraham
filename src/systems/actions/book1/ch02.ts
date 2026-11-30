import type { Rig } from './rig';
import { WalkKit } from './walkKits';
import { KeepBand } from '../kit/keepBand';
import { ChargeSwing } from '../kit/chargeSwing';

/**
 * 2장 · 니므롯 (우르 궁정 광장 → 왕좌, 아브람). 광장에서 무거운 신상 상자를 어깨에 받쳐 들고(충전 ×1 — 길게 눌러 들어 올려 어깨 높이(금빛)에서 멈춘다) 행렬 북에 발을 맞춰 왕좌 앞까지 걷는다:
 * 북이 울릴 때 E — 맞으면 상자가 바로 서고(금빛), 박자 밖에서 누르거나 북을 흘려보내면 상자가 흔들리며 걸음이 잠깐 처진다.
 * 기울기 게이지가 넘치면 2초 고쳐 들기(실패가 아닌 지연). 왕좌 앞 제단에 상자를 소리 없이 내려놓기(지키기 — 눌러 내리고 떼어 멈추며
 * 내려가는 빠르기를 금빛 안에, 너무 빠르면 쿵 하고 부딪혀 대신들이 술렁인다) → bow_nimrod 선택 → 결과 장면.
 */
const STEPS = ['footstep_stone_01', 'footstep_stone_02', 'footstep_stone_03', 'footstep_stone_04'];
/** 목표 패널 둘째 줄 (지금 할 일) — 새 문자열 */
export const CH2_TASK_WALK = '북이 울릴 때마다 발을 맞춰 왕좌까지';
/** 행렬 걸음 배율 · 박자를 놓쳐 처진 걸음 배율 */
export const CH2_SPEED = 0.5, CH2_SPEED_SLOWED = 0.3;
/** 목표 패널 둘째 줄 (지금 할 일) — 새 문자열 */
export const CH2_TASK_SET = '제단 앞에 상자를 소리 없이 내려놓자';
/** 북 박자(초) — 사람이 걸으며 맞출 수 있는 느린 행렬 북 */
export const CH2_BEAT = 0.8;

export function setupCh2(r: Rig): void {
  const PLAZA = r.at('plaza'), THRONE = r.at('palace_throne');
  const carry = r.kitSpec('procession_carry');
  const arrive = r.interaction('throne_arrive');
  const set = r.kitSpec('set_chest');
  let stage = 0; // 0 상자 들기 · 1 걷기 · 2 내려놓기 · 3 왕좌 앞 · 4 선택/결과
  const beat = new Int32Array(1);
  const refresh = (): void => r.goal(stage === 1 ? CH2_TASK_WALK : stage === 0 ? r.spec.goal.ko : stage === 2 ? CH2_TASK_SET : arrive.goalText, Math.min(stage, 3), 3);
  refresh();

  const walk = new WalkKit({ label: carry.verb, mode: 'pace', goalX: THRONE.x, goalZ: THRONE.z, goalR: 2.2, beat: CH2_BEAT });
  // 북: 발소리는 늘, 북 자체는 박자마다 (사람이 듣고 맞출 수 있게)
  walk.onBeat = () => { r.sfx(STEPS[beat[0]++ & 3]); };
  // 박자 판정 (누른 그 프레임): 맞음 — 상자 위 금빛 반짝임(연속일수록 크게), 박자 밖·흘려보냄 — 상자가 삐걱이며 흔들림
  walk.onJudge = (j, streak) => {
    const pl = r.player();
    if (j === 'hit') {
      r.sfx(streak >= 4 && (streak & 3) === 0 ? 'crowd_cheer' : 'ui_confirm');
      if (pl) r.ctx.particles.emit('glory_sparkles', pl.root.position.x, 1.6, pl.root.position.z, 2 + Math.min(6, streak));
    } else {
      r.sfx(j === 'off' ? 'wood_chest_close' : 'ui_cancel');
      r.shake(j === 'off' ? 0.08 : 0.05, 0.15);
    }
  };
  // 기울어 고쳐 드는 2초 동안은 정말 멈춰 서고, 박자를 놓치면 잠깐 처진다
  const opts = {
    mobile: true, speedMul: CH2_SPEED,
    onTick: (): void => { opts.speedMul = walk.pausing ? 0 : walk.slowed ? CH2_SPEED_SLOWED : CH2_SPEED; },
  };
  const kit = r.kit('procession_carry', walk, {
    at: PLAZA,
    opts,
    feedback: (o) => {
      if (o === 'miss') { r.sfx('wood_chest_close'); r.sfx('crowd_murmur'); r.shake(0.15, 0.25); }
      else r.sfx('crowd_cheer');
    },
    done: () => { if (stage <= 1) { stage = 2; refresh(); } },
  });
  // 어깨에 받쳐 들기 (충전 ×1): 낮으면 다시 내려앉고, 높으면 휘청인다 — 들고 나면 행렬이 시작된다
  const lift = r.kit('procession_lift', new ChargeSwing({ label: carry.verb, steps: 1, zoneStart: 0.62, zoneEnd: 0.86, fillTime: 1.5 }), {
    at: PLAZA,
    feedback: (o) => {
      if (o !== 'success') { r.sfx('wood_chest_close'); r.shake(0.06, 0.12); return; }
      r.sfx('wood_chest_open');
    },
    done: () => {
      if (stage !== 0) return;
      stage = 1;
      kit.start();
      refresh();
    },
  });
  r.add('procession_carry', PLAZA, {
    label: () => (stage === 0 ? carry.verb : null), goal: () => stage === 0, r: 2.0,
    act: () => { if (stage === 0) lift.start(); },
  });

  // 걷는 동안 목표 핀은 왕좌 앞 (명세의 상호작용 이름을 그대로)
  r.pin('procession_carry', THRONE, arrive.label, () => stage === 1 && kit.running());

  // 제단 앞에 내려놓기: 누르면 상자가 내려가고(빠르기가 오름) 떼면 멈춘다 — 빠르기를 금빛 안에 지켜 3.2초 동안 천천히.
  // 끝까지 빨라지면 쿵 (miss: 대신들이 술렁이고 내린 만큼을 조금 잃는다)
  const lower = r.kit('set_chest', new KeepBand({ label: set.verb, need: 3.2, rise: 0.5, fall: 0.45, zoneStart: 0.3, zoneEnd: 0.58, gust: 0.16, gustRate: 2.8 }), {
    at: THRONE,
    feedback: (o) => {
      if (o !== 'success') { r.sfx('wood_chest_close'); r.sfx('crowd_murmur'); r.shake(0.12, 0.2); r.burst('impact_dust', THRONE, 0.3, 8); return; }
      r.sfx('foley_jar_place');
      r.burst('glory_sparkles', THRONE, 0.6, 14);
    },
    done: () => { if (stage === 2) { stage = 3; refresh(); } },
  });
  r.add('set_chest', THRONE, {
    label: () => (stage === 2 ? set.verb : null), goal: () => stage === 2, r: 2.2,
    act: () => { if (stage === 2) lower.start(); },
  });

  r.add(arrive.id, THRONE, {
    label: () => (stage === 3 ? arrive.label : null), goal: () => stage === 3, r: 2.0,
    act: () => {
      if (stage !== 3) return;
      stage = 4;
      r.playLines(arrive.lines, () => r.choose('bow_nimrod', (o) => r.playLines(o.lines, () => r.playResult())));
    },
  });
}
