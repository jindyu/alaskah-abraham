import type { Rig } from './rig';
import { WalkKit } from './walkKits';

/**
 * 2장 · 니므롯 (우르 궁정 광장 → 왕좌, 아브람). 광장에서 신상 상자를 받들고 행렬 북에 발을 맞춰 왕좌 앞까지 걷는다:
 * 북이 울릴 때 E — 맞으면 상자가 바로 서고(금빛), 박자 밖에서 누르거나 북을 흘려보내면 상자가 흔들리며 걸음이 잠깐 처진다.
 * 기울기 게이지가 넘치면 2초 고쳐 들기(실패가 아닌 지연). 왕좌 앞 → bow_nimrod 선택 → 결과 장면.
 */
const STEPS = ['footstep_stone_01', 'footstep_stone_02', 'footstep_stone_03', 'footstep_stone_04'];
/** 목표 패널 둘째 줄 (지금 할 일) — 새 문자열 */
export const CH2_TASK_WALK = '북이 울릴 때마다 발을 맞춰 왕좌까지';
/** 행렬 걸음 배율 · 박자를 놓쳐 처진 걸음 배율 */
export const CH2_SPEED = 0.6, CH2_SPEED_SLOWED = 0.35;
/** 북 박자(초) — 사람이 걸으며 맞출 수 있는 느린 행렬 북 */
export const CH2_BEAT = 0.8;

export function setupCh2(r: Rig): void {
  const PLAZA = r.at('plaza'), THRONE = r.at('palace_throne');
  const carry = r.kitSpec('procession_carry');
  const arrive = r.interaction('throne_arrive');
  let stage = 0; // 0 상자 들기 · 1 걷기 · 2 왕좌 앞 · 3 선택/결과
  const beat = new Int32Array(1);
  const refresh = (): void => r.goal(stage === 1 ? CH2_TASK_WALK : stage === 0 ? r.spec.goal.ko : arrive.goalText, Math.min(stage, 2), 2);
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
  r.add('procession_carry', PLAZA, {
    label: () => (stage === 0 ? carry.verb : null), goal: () => stage === 0, r: 2.0,
    act: () => {
      if (stage !== 0) return;
      stage = 1;
      r.sfx('wood_chest_open');
      kit.start();
      refresh();
    },
  });

  // 걷는 동안 목표 핀은 왕좌 앞 (명세의 상호작용 이름을 그대로)
  r.pin('procession_carry', THRONE, arrive.label, () => stage === 1 && kit.running());

  r.add(arrive.id, THRONE, {
    label: () => (stage === 2 ? arrive.label : null), goal: () => stage === 2, r: 2.0,
    act: () => {
      if (stage !== 2) return;
      stage = 3;
      r.sfx('wood_chest_close');
      r.playLines(arrive.lines, () => r.choose('bow_nimrod', (o) => r.playLines(o.lines, () => r.playResult())));
    },
  });
}
