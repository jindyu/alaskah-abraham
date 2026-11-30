import * as THREE from 'three';
import { ChargeSwing } from '../kit/chargeSwing';
import { propBox, propMat, type Rig } from './rig';
import { CARVED_IDOL_INDEX, eyeDepth, idolMark } from './scenes';
import { CARVE_FLAWS_PICK, markFlaws } from './ch03';
import { beatSteps } from '../../scenes/frame';
import { createTerahMorningSteps } from '../../scenes/book1';
import { noteError } from '../../../core/diagnostics';
import type { Step } from '../../cutscene/cutscene';

/**
 * 5장 · 도끼 (공방 밤 → 아침, 아브람). 밀가루 그릇 들기(제물 탁자에서 E — 두 손에 든다) → 신상들 가운데 차리기(큰 신상 앞에 내려놓기) →
 * 도끼 들기 → 【대표 조작】 신상 다섯 내려치기 (충전 휘두르기): 신상은 큰 신상을 둘러 서 있고, 하나를 부수면 다음 신상 앞으로 걸어가 친다.
 * 신상마다 크기가 달라 알맞은 세기(금빛 구간)가 다르고, 큰 것은 두 번 쳐야 한다 (첫 번에 금이 가고 흔들린다).
 * 너무 약하면 도끼가 미끄러져 신상이 흔들리기만 하고 아브람이 휘청인다. 너무 세면 도끼가 바닥에 박혀 — 바닥에 자국이 남고 —
 * 아브람이 뽑아내느라 1.5초 늦는다. 3장에서 깎은 신상: 깊이 판 신상은 단단해 두 번에 더 세게, 얕게 판 것은 한 번에 가볍게
 * (craft_eyes 회수 — 고른 갈래가 조작을 바꾼다), 깎다 생긴 깨진 자국마다 더 쉽게 부서진다 (3장 CARVE_FLAWS_PICK). 그 신상을 칠 때 회수 대사.
 * → 큰 신상 손에 도끼 걸기(E) → 아침(디졸브, 데라가 문을 열고 들어와 발견) → 데라의 물음 → terah_answer 선택 → 결과 장면.
 */
const BREAK = ['idol_break_01', 'idol_break_02', 'idol_break_03'];
const IDOLS = 5;
/** 신상마다 알맞은 세기 (금빛 구간) — 작은 것은 가볍게, 큰 것은 세게. 고정이라 이어하기가 같은 구간으로 되살린다 */
export const IDOL_ZONES: ReadonlyArray<readonly [number, number]> = [[0.68, 0.9], [0.5, 0.7], [0.74, 0.94], [0.56, 0.76], [0.7, 0.9]];
/** 신상마다 부서지기까지 맞혀야 하는 수 (3장에서 깎은 신상은 craft_eyes·깨진 자국이 정한다) */
export const IDOL_BLOWS: readonly number[] = [1, 1, 2, 1, 2];
/** 3장에서 깎은 신상의 세기·맞힐 수: 깊이 판 것 · 얕게 판 것 */
export const CARVED_DEEP = { zone: [0.78, 0.95] as const, blows: 2 }, CARVED_SHALLOW = { zone: [0.45, 0.66] as const, blows: 1 };
/** 도끼를 다시 들어 올리는 초 · 너무 세게 쳐 바닥에 박힌 도끼를 뽑는 초 */
export const AXE_LIFT = 0.85, AXE_STUCK = 1.6;
/** 목표 패널 둘째 줄 (지금 할 일) — 새 문자열 */
export const CH5_TASK_NEXT = '다음 신상 앞으로 가자';

/** 3장의 선택·깨진 자국으로 정한 신상별 [구간 시작, 끝, 맞힐 수] (순수 — 테스트) */
export function idolPlan(craftTag: string | undefined, flaws: number): Array<[number, number, number]> {
  const depth = eyeDepth(craftTag);
  return IDOL_ZONES.map(([a, b], i): [number, number, number] => {
    if (i !== CARVED_IDOL_INDEX || !depth) return [a, b, IDOL_BLOWS[i]];
    const c = depth === 'deep' ? CARVED_DEEP : CARVED_SHALLOW;
    const w = Math.min(0.12, flaws * 0.05);
    return [Math.max(0.1, c.zone[0] - w), Math.min(0.99, c.zone[1] + w), Math.max(1, c.blows - (flaws > 0 ? 1 : 0))];
  });
}

const tmp = new THREE.Vector3();

export function setupCh5(r: Rig): void {
  const c = r.c;
  const ur = r.ctx.urStage;
  const TABLE = r.at('offering_table'), CORNER = r.at('workshop_corner'), ROW = r.at('idol_row'), BIG = r.at('big_idol'), DOOR = r.at('workshop_door');
  const flour = r.interaction('flour_offering'), axe = r.interaction('take_axe'), smash = r.interaction('smash_first');
  const hand = r.interaction('hand_axe'), morning = r.interaction('morning');
  const placeFlour = r.kitSpec('place_flour'), charge = r.kitSpec('axe_charge');
  /** 0 그릇 들기 · 1 차리기 · 2 도끼 · 3 내려치기 · 4 도끼 걸기 · 5 아침 · 6 결과 */
  let stage = 0;
  let broken = 0;
  const flaws = Number(r.pick(CARVE_FLAWS_PICK) ?? 0) || 0;
  const plan = idolPlan(r.pick('craft_eyes'), flaws);
  const hits = new Int32Array(IDOLS);
  const smallIdol = (i: number): THREE.Object3D | undefined => {
    const list = ur?.idols?.smallIdols;
    return Array.isArray(list) ? list[i] : undefined;
  };
  // 3장에서 아브람이 깎은 신상 — 눈 표식과 깨진 자국이 남아 있다 (선택이 없으면 표식 없음)
  idolMark(c, CARVED_IDOL_INDEX, eyeDepth(r.pick('craft_eyes')));
  markFlaws(smallIdol(CARVED_IDOL_INDEX), flaws);
  const goals = [flour.goalText, flour.goalText, axe.goalText, smash.goalText, hand.goalText, morning.goalText, morning.goalText];
  /** 지금 칠 신상 앞 (상호작용 자리 — 같은 객체를 옮긴다) */
  const TARGET = { x: ROW.x, z: ROW.z };
  let resting = false; // 신상 하나를 부수고 다음 신상으로 걸어가는 중
  const refresh = (): void => {
    if (stage === 3) r.goal(resting ? CH5_TASK_NEXT : goals[3], broken, IDOLS);
    else r.goal(goals[stage], Math.min(stage, 5), 5);
  };
  const aim = (i: number): void => {
    const idol = smallIdol(i);
    if (idol) { idol.getWorldPosition(tmp); TARGET.x = tmp.x; TARGET.z = tmp.z + 0.9; } else { TARGET.x = ROW.x + (i - 2) * 0.8; TARGET.z = ROW.z; }
  };
  aim(0);
  refresh();

  // 밀가루 그릇: 탁자에서 두 손에 들고 → 큰 신상 앞에 내려놓는다
  r.add(flour.id, TABLE, {
    label: () => (stage === 0 ? flour.label : null), goal: () => stage === 0, r: 1.8,
    act: () => {
      if (stage !== 0) return;
      stage = 1;
      r.say(flour.lines);
      if (ur?.idols?.offeringBowl) ur.idols.offeringBowl.visible = false;
      const pl = r.player();
      if (pl) { pl.setCarry('bowl'); pl.playAction('lift'); }
      r.sfx('foley_jar_place');
      refresh();
    },
  });
  r.add('place_flour', BIG, {
    label: () => (stage === 1 ? placeFlour.verb : null), goal: () => stage === 1, r: 1.8,
    act: () => {
      if (stage !== 1) return;
      stage = 2;
      const bowl = ur?.idols?.offeringBowl;
      if (bowl) { bowl.position.set(BIG.x, 0.42, BIG.z - 0.4); bowl.visible = true; }
      const pl = r.player();
      if (pl) { pl.setCarry(null); pl.faceTo(BIG.x, BIG.z - 1); pl.playAction('place'); }
      r.sfx('foley_jar_place');
      r.burst('glory_sparkles', BIG, 0.5, 14);
      refresh();
    },
  });
  r.add(axe.id, CORNER, {
    label: () => (stage === 2 ? axe.label : null), goal: () => stage === 2, r: 1.8,
    act: () => {
      if (stage !== 2) return;
      stage = 3;
      r.player()?.setHeld('axe');
      r.sfx('axe_pickup');
      r.say(axe.lines);
      refresh();
    },
  });

  // 바닥에 박힌 도끼 자국 (너무 세게 친 자리마다 하나 — 장이 끝나면 치운다)
  const gouge = (x: number, z: number): void => {
    const g = r.prop(new THREE.Group());
    propBox(g, propMat(0x2a1a10), 0, 0, 0, 0.32, 0.02, 0.06);
    g.position.set(x, 0.005, z);
    g.rotation.y = (x * 7.3) % 1.2;
  };

  const axeKit = new ChargeSwing({ label: charge.verb, steps: plan.reduce((a, p) => a + p[2], 0), zoneStart: plan[0][0], zoneEnd: plan[0][1], settle: AXE_LIFT, fillTime: 1.4 });
  const swing = r.kit('axe_charge', axeKit, {
    at: ROW,
    opts: {
      onStart: () => {
        resting = false;
        const pl = r.player(), idol = smallIdol(broken);
        r.teleport(TARGET); // 칠 신상 바로 앞(남쪽)에 선다 — 신상이 주인공 위쪽에
        if (pl && idol) { idol.getWorldPosition(tmp); pl.faceTo(tmp.x, tmp.z); }
        if (broken === 0) r.shot(idol, 'idol');
        refresh();
      },
    },
    feedback: (o) => {
      const pl = r.player();
      pl?.playAction('swing');
      const cur = Math.min(broken, IDOLS - 1);
      const idol = smallIdol(cur);
      axeKit.setSettle(AXE_LIFT);
      if (o !== 'success') {
        if (axeKit.released > axeKit.state.zoneEnd) {
          // 너무 셌다: 도끼가 바닥에 박혀 뽑아내야 한다 (자국이 남는다)
          axeKit.setSettle(AXE_STUCK);
          pl?.playAction('pull');
          r.sfx('wood_stack_logs');
          r.sfx('axe_swing');
          gouge(TARGET.x + 0.2, TARGET.z - 0.5);
          r.burst('impact_dust', TARGET, 0.2, 12);
          r.shake(0.12, 0.2);
        } else {
          // 너무 약했다: 도끼가 미끄러지고 신상이 흔들리기만 한다
          pl?.playAction('stumble');
          if (idol) idol.rotation.z = idol.rotation.z > 0 ? -0.1 : 0.1;
          r.sfx('axe_swing');
          r.sfx('stone_altar_stack');
          r.burst('impact_dust', TARGET, 0.6, 6);
        }
        return;
      }
      hits[cur]++;
      if (hits[cur] < plan[cur][2]) {
        // 금이 간다 — 한 번 더
        if (idol) { idol.rotation.z = 0.14; markFlaws(idol, cur === CARVED_IDOL_INDEX ? flaws + 2 : 2); }
        r.sfx('tower_crack');
        r.burst('stone_debris', TARGET, 0.8, 10);
        r.shake(0.18, 0.18);
        return;
      }
      broken++;
      if (idol) { idol.rotation.z = 0; idol.visible = false; }
      r.sfx(BREAK[broken % BREAK.length]);
      r.burst('stone_debris', TARGET, 1.0, 22);
      r.burst('impact_dust', TARGET, 0.7, 14);
      r.shake(0.32, 0.26);
      if (broken === 1) r.say(smash.lines);
      // 회수: 3장에서 깎은 그 신상 (눈 표식) — 갈래마다 다른 한 줄
      if (cur === CARVED_IDOL_INDEX) { idolMark(c, CARVED_IDOL_INDEX, null); r.say(r.payoff('craft_eyes')); }
      if (broken < IDOLS) {
        // 다음 신상의 알맞은 세기 — 그 신상 앞으로 걸어간다
        axeKit.setZone(plan[broken][0], plan[broken][1]);
        aim(broken);
        resting = true;
        swing.pause();
      }
      refresh();
    },
    done: () => {
      broken = IDOLS;
      resting = false;
      for (let i = 0; i < IDOLS; i++) { const idol = smallIdol(i); if (idol) idol.visible = false; }
      if (stage === 3) stage = 4;
      refresh();
    },
  });
  r.add(smash.id, TARGET, {
    label: () => (stage === 3 ? smash.label : null), goal: () => stage === 3, r: 1.8,
    act: () => { if (stage === 3) swing.start(); },
  });

  // 큰 신상 손에 도끼를 건다
  r.add(hand.id, BIG, {
    label: () => (stage === 4 ? hand.label : null), goal: () => stage === 4, r: 1.8, height: 2.0,
    act: () => {
      if (stage !== 4) return;
      stage = 5;
      const pl = r.player();
      if (pl) { pl.faceTo(BIG.x, BIG.z - 1); pl.playAction('lift'); pl.setHeld(null); }
      if (ur?.idols?.axeMesh) ur.idols.axeMesh.visible = true;
      r.sfx('axe_pickup');
      r.burst('glory_sparkles', BIG, 1.8, 18);
      r.say(hand.lines);
      refresh();
    },
  });

  r.add(morning.id, DOOR, {
    label: () => (stage === 5 ? morning.label : null), goal: () => stage === 5, r: 1.8,
    act: () => {
      if (stage !== 5) return;
      stage = 6;
      // 아침 장면(디졸브·데라 입장·물음) — 장면을 만들지 못하면 문소리와 명세 대사로
      let steps: Step[];
      try { steps = createTerahMorningSteps(c, (id) => r.pick(id)); } catch (e) { noteError('book1:terahMorning', e); steps = []; }
      if (steps.length === 0) { r.sfx('wood_door_open'); steps = beatSteps(morning.lines); }
      r.play(steps, () => r.choose('terah_answer', (o) => r.playLines(o.lines, () => r.playResult())), 'book1_morning_5');
    },
  });
}
