import type { Rig } from './rig';
import { WalkKit } from './walkKits';

/**
 * 2장 · 니므롯 (우르 궁정 광장 → 왕좌, 아브람). 광장에서 신상 상자를 받들고 행렬 북소리에 맞춰 왕좌 앞까지 걷는다
 * (너무 빠르거나 오래 서면 기울기 게이지 — 넘치면 2초 고쳐 들기). 왕좌 앞 → bow_nimrod 선택 → 결과 장면.
 */
const STEPS = ['footstep_stone_01', 'footstep_stone_02', 'footstep_stone_03', 'footstep_stone_04'];
/** 목표 패널 둘째 줄 (지금 할 일) — 새 문자열 */
export const CH2_TASK_WALK = '북소리에 맞춰 왕좌까지 걷자';

export function setupCh2(r: Rig): void {
  const PLAZA = r.at('plaza'), THRONE = r.at('palace_throne');
  const carry = r.kitSpec('procession_carry');
  const arrive = r.interaction('throne_arrive');
  let stage = 0; // 0 상자 들기 · 1 걷기 · 2 왕좌 앞 · 3 선택/결과
  const beat = new Int32Array(1);
  const refresh = (): void => r.goal(stage === 1 ? CH2_TASK_WALK : stage === 0 ? r.spec.goal.ko : arrive.goalText, Math.min(stage, 2), 2);
  refresh();

  const walk = new WalkKit({ label: carry.verb, mode: 'pace', goalX: THRONE.x, goalZ: THRONE.z, goalR: 2.2, beat: 0.7 });
  walk.onBeat = (ok) => {
    r.sfx(STEPS[beat[0]++ & 3]);
    const pl = r.player();
    if (ok && pl) r.ctx.particles.emit('glory_sparkles', pl.root.position.x, 1.6, pl.root.position.z, 2);
  };
  // 기울어 고쳐 드는 2초 동안은 정말 멈춰 선다 (speedMul 0)
  const opts = {
    mobile: true, speedMul: 0.85,
    onTick: (): void => { opts.speedMul = walk.pausing ? 0 : 0.85; },
  };
  const kit = r.kit('procession_carry', walk, {
    at: PLAZA,
    opts,
    feedback: (o) => {
      if (o === 'miss') { r.sfx('wood_chest_close'); r.shake(0.15, 0.25); }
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
