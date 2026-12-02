import type { Rig } from './rig';
import { WalkKit, type BeatJudge } from './walkKits';
import { Actor } from '../../../entities/actor';

/**
 * 2장 · 니므롯 (우르 궁정 광장 → 왕좌, 아브람). 【대표 조작】 신상 상자를 머리 위에 받쳐 들고 행렬 북에 발을 맞춰 왕좌 앞까지 걷는다:
 * 광장 남쪽 끝에서 E 로 상자를 들어 올리면(아브람이 두 팔로 받쳐 든다) 행렬이 시작된다. 북이 울릴 때 E — 맞으면 상자가 바로 서고,
 * 박자 밖에서 누르거나 북을 흘려보내면 상자가 기울고(보인다) 아브람이 휘청이며 걸음이 잠깐 처진다. 그때마다 길가의 근위병이 고개를 돌려
 * 아브람을 본다. 기울기가 넘치면 상자를 내려놓고 무릎 꿇어 고쳐 든다 (2초 — 실패가 아닌 지연).
 * 행렬이 흐트러졌는지(고쳐 든 적이 있거나 박자를 여러 번 놓침)는 기록되어 6장에서 니므롯이 기억한다 (PROCESSION_PICK).
 * 왕좌 앞에서 상자를 내려놓기 → bow_nimrod 선택 → 결과 장면.
 */
const STEPS = ['footstep_stone_01', 'footstep_stone_02', 'footstep_stone_03', 'footstep_stone_04'];
/** 목표 패널 둘째 줄 (지금 할 일) — 새 문자열 */
export const CH2_TASK_WALK = '북이 울릴 때마다 발을 맞춰 왕좌까지';
/** 행렬 걸음 배율 · 박자를 놓쳐 처진 걸음 배율 */
export const CH2_SPEED = 0.45, CH2_SPEED_SLOWED = 0.28;
/** 북 박자(초) — 사람이 걸으며 맞출 수 있는 느린 행렬 북 */
export const CH2_BEAT = 0.8;
/** 행렬이 흐트러졌는지 남기는 기록 이름 (6장이 읽는다) · 갈래 */
export const PROCESSION_PICK = 'b1_procession';
export const PROCESSION_STEADY = 'steady', PROCESSION_SLOPPY = 'sloppy';
/** 박자를 이만큼 놓치면(박자 밖 누름 + 흘려보냄) 흐트러진 행렬로 친다 */
export const SLOPPY_LAPSES = 8;
/**
 * 행렬이 시작되는 자리: 광장 가운데에서 남쪽으로 (행렬 길의 첫 점) — 도입이 끝나 주인공이 서는 자리(staging start z 12)와 같게.
 * 더 남쪽(예전 4.5 → z 15)이면 위젯 위로 주인공을 올린 세로 화면 아래 ⅓ 이상이 궁 밖 사막이었다 (샷 검사 ch02_kit 빈 공간)
 */
const START_BACK = 1.5;
/** 기울기 게이지 1 일 때 상자가 기우는 각도 (rad) */
const CHEST_TILT = 0.5;

export function setupCh2(r: Rig): void {
  const c = r.c;
  const PLAZA0 = r.at('plaza'), THRONE = r.at('palace_throne');
  const PLAZA = { x: PLAZA0.x, z: PLAZA0.z + START_BACK };
  const carry = r.kitSpec('procession_carry');
  const arrive = r.interaction('throne_arrive');
  let stage = 0; // 0 상자 들기 · 1 걷기 · 2 왕좌 앞 · 3 선택/결과
  /** [북 번호, 놓친 박자 수, 고쳐 든 수, 기울기 방향(±1), 직전 고쳐 들기 중(0/1)] */
  const st = new Float64Array([0, 0, 0, 1, 0]);
  const refresh = (): void => r.goal(stage === 1 ? CH2_TASK_WALK : stage === 0 ? r.spec.goal.ko : arrive.goalText, Math.min(stage, 2), 2);
  refresh();

  // 길가의 근위병 둘 (창을 든 채 길을 본다 — 박자를 놓치면 아브람 쪽으로 고개를 돌린다)
  const guards: Actor[] = [];
  const guardAt = [{ x: -2.1, z: 4.2 }, { x: 2.1, z: 0.6 }];
  for (const g of guardAt) {
    const a = new Actor(`b1_ch2_guard_${guards.length}`, 'guard');
    a.attachProp('spear');
    a.root.position.set(g.x, 0, g.z);
    a.face(g.x < 0 ? Math.PI / 2 : -Math.PI / 2);
    r.prop(a.root);
    guards.push(a);
  }
  const look = (a: Actor, x: number, z: number): void => { a.face(Math.atan2(x - a.root.position.x, z - a.root.position.z)); };

  const walk = new WalkKit({ label: carry.verb, mode: 'pace', goalX: THRONE.x, goalZ: THRONE.z, goalR: 2.2, beat: CH2_BEAT });
  // 북: 발소리는 늘, 북 자체는 박자마다 (사람이 듣고 맞출 수 있게)
  walk.onBeat = () => { r.sfx(STEPS[(st[0]++) & 3]); };
  // 박자 판정 (누른 그 프레임): 맞음 — 상자가 바로 서며 금빛 반짝임(연속일수록 크게), 박자 밖·흘려보냄 — 상자가 기울고 휘청이며 근위병이 돌아본다
  walk.onJudge = (j: BeatJudge, streak: number) => {
    const pl = r.player();
    if (j === 'hit') {
      r.sfx(streak >= 4 && (streak & 3) === 0 ? 'crowd_cheer' : 'foley_bracelet_gold');
      if (pl) r.ctx.particles.emit('glory_sparkles', pl.root.position.x, 1.9, pl.root.position.z, 2 + Math.min(6, streak));
      if (streak === 3) for (const a of guards) a.face(a.root.position.x < 0 ? Math.PI / 2 : -Math.PI / 2);
      return;
    }
    st[1]++;
    st[3] = -st[3];
    pl?.playAction('stumble');
    r.sfx(j === 'off' ? 'wood_chest_close' : 'footstep_stone_03');
    r.shake(j === 'off' ? 0.08 : 0.05, 0.15);
    if (pl) {
      const px = pl.root.position.x, pz = pl.root.position.z;
      // 가까운 근위병이 돌아본다
      const a = Math.abs(guards[0].root.position.z - pz) < Math.abs(guards[1].root.position.z - pz) ? guards[0] : guards[1];
      look(a, px, pz);
    }
  };
  // 기울어 고쳐 드는 2초 동안은 정말 멈춰 서고(무릎 꿇어 상자를 고쳐 든다), 박자를 놓치면 잠깐 처진다. 상자는 기울기 게이지만큼 기운다
  const opts = {
    mobile: true, speedMul: CH2_SPEED,
    onStart: (): void => {
      const pl = r.player();
      if (pl) { pl.setCarry('chest'); pl.playAction('lift'); }
      r.shot(pl?.carryObject ?? guards[1].root, 'chest');
    },
    onStop: (): void => { const pl = r.player(); if (pl) { pl.carryTilt = 0; pl.setPose(null); } },
    onTick: (dt: number): void => {
      opts.speedMul = walk.pausing ? 0 : walk.slowed ? CH2_SPEED_SLOWED : CH2_SPEED;
      const pl = r.player();
      if (pl) {
        pl.carryTilt = walk.pausing ? 0 : walk.state.progress * CHEST_TILT * st[3];
        const p = walk.pausing ? 1 : 0;
        if (p !== st[4]) { st[4] = p; pl.setPose(p ? 'kneel' : null); if (!p) pl.playAction('lift'); }
      }
      for (let i = 0; i < guards.length; i++) guards[i].updateAnimation(dt, false);
    },
  };
  const kit = r.kit('procession_carry', walk, {
    at: PLAZA,
    opts,
    feedback: (o) => {
      if (o === 'miss') {
        // 넘침: 상자를 내려놓고 고쳐 든다 — 대신들이 술렁인다
        st[2]++;
        r.sfx('wood_chest_close'); r.sfx('crowd_murmur'); r.shake(0.15, 0.25);
        r.burst('impact_dust', PLAZA, 0.3, 4);
        for (const a of guards) a.showBubble('!', 1.6);
      } else r.sfx('crowd_cheer');
    },
    done: () => {
      if (stage > 1) return;
      stage = 2;
      r.ctx.setPick?.(PROCESSION_PICK, st[2] > 0 || st[1] >= SLOPPY_LAPSES ? PROCESSION_SLOPPY : PROCESSION_STEADY);
      refresh();
    },
  });
  // 상자를 머리 위로 들어 올리면 행렬이 시작된다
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
    label: () => (stage === 2 ? arrive.label : null), goal: () => stage === 2, r: 2.2,
    act: () => {
      if (stage !== 2) return;
      stage = 3;
      // 왕좌 앞 제단에 상자를 내려놓는다
      const pl = r.player();
      if (pl) { pl.setCarry(null); pl.playAction('place'); pl.faceTo(THRONE.x, THRONE.z - 1); }
      r.sfx('foley_jar_place');
      r.burst('glory_sparkles', THRONE, 0.6, 14);
      r.playLines(arrive.lines, () => r.choose('bow_nimrod', (o) => r.playLines(o.lines, () => r.playResult())));
    },
  });
}

/** 테스트용: 행렬 기록 갈래가 흐트러짐인가 */
export function processionSloppy(tag: string | undefined): boolean { return tag === PROCESSION_SLOPPY; }
