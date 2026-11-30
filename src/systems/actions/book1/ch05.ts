import { ChargeSwing } from '../kit/chargeSwing';
import type { Rig } from './rig';
import { CARVED_IDOL_INDEX, eyeDepth, idolMark } from './scenes';
import { beatSteps } from '../../scenes/frame';
import { createTerahMorningSteps } from '../../scenes/book1';
import { noteError } from '../../../core/diagnostics';
import type { Step } from '../../cutscene/cutscene';

/**
 * 5장 · 도끼 (공방 밤 → 아침, 아브람). 밀가루 그릇 보기 → 신상들 가운데 차리기(배치) → 도끼 들기 →
 * 신상 다섯 내려치기(충전 휘두르기 ×5 — 3장에서 깎은 신상에 눈 표식, 그것을 칠 때 craft_eyes 회수 대사) →
 * 큰 신상 손에 도끼(배치) → 아침(디졸브, 데라가 문을 열고 들어와 발견 — 발견은 여기서 한 번) → 데라의 물음 →
 * terah_answer 선택 → 결과 장면(데라를 다시 들이지 않고 그 자리에서 손목을 붙잡는다).
 */
const BREAK = ['idol_break_01', 'idol_break_02', 'idol_break_03'];
const SWINGS = 5;

export function setupCh5(r: Rig): void {
  const c = r.c;
  const ur = r.ctx.urStage;
  const TABLE = r.at('offering_table'), CORNER = r.at('workshop_corner'), ROW = r.at('idol_row'), BIG = r.at('big_idol'), DOOR = r.at('workshop_door');
  const flour = r.interaction('flour_offering'), axe = r.interaction('take_axe'), smash = r.interaction('smash_first');
  const hand = r.interaction('hand_axe'), morning = r.interaction('morning');
  const placeFlour = r.kitSpec('place_flour'), charge = r.kitSpec('axe_charge');
  /** 0 그릇 보기 · 1 차리기 · 2 도끼 · 3 내려치기 · 4 도끼 쥐여 주기 · 5 아침 · 6 결과 */
  let stage = 0;
  let broken = 0;
  const depth = eyeDepth(r.pick('craft_eyes'));
  // 3장에서 아브람이 깎은 신상 — 표식이 남아 있다 (선택이 없으면 표식 없음)
  idolMark(c, CARVED_IDOL_INDEX, depth);
  const goals = [flour.goalText, flour.goalText, axe.goalText, smash.goalText, hand.goalText, morning.goalText, morning.goalText];
  const refresh = (): void => { if (stage === 3) r.goal(goals[3], broken, SWINGS); else r.goal(goals[stage], Math.min(stage, 5), 5); };
  refresh();
  const smallIdol = (i: number): { visible: boolean } | undefined => {
    const list = ur?.idols?.smallIdols;
    return Array.isArray(list) ? list[i] : undefined;
  };

  r.add(flour.id, TABLE, {
    label: () => (stage === 0 ? flour.label : null), goal: () => stage === 0, r: 1.8,
    act: () => {
      if (stage !== 0) return;
      stage = 1;
      r.say(flour.lines);
      if (ur?.idols?.offeringBowl) ur.idols.offeringBowl.visible = false;
      r.sfx('ui_confirm');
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

  const swing = r.kit('axe_charge', new ChargeSwing({ label: charge.verb, steps: SWINGS, zoneStart: 0.68, zoneEnd: 0.9 }), {
    at: ROW,
    feedback: (o) => {
      r.player()?.playAction();
      if (o !== 'success') {
        r.sfx('axe_swing');
        r.burst('impact_dust', ROW, 0.6, 6);
        return;
      }
      broken++;
      r.sfx(BREAK[broken % BREAK.length]);
      r.burst('stone_debris', ROW, 1.0, 22);
      r.burst('impact_dust', ROW, 0.7, 14);
      r.shake(0.32, 0.26);
      const idol = smallIdol(broken - 1);
      if (idol) idol.visible = false;
      if (broken === 1) r.say(smash.lines);
      // 회수: 3장에서 깎은 그 신상 (눈 표식) — 갈래마다 다른 한 줄
      if (broken - 1 === CARVED_IDOL_INDEX) { idolMark(c, CARVED_IDOL_INDEX, null); r.say(r.payoff('craft_eyes')); }
      refresh();
    },
    done: () => {
      broken = SWINGS;
      for (let i = 0; i < SWINGS; i++) { const idol = smallIdol(i); if (idol) idol.visible = false; }
      if (stage === 3) stage = 4;
      refresh();
    },
  });
  r.add(smash.id, ROW, {
    label: () => (stage === 3 ? smash.label : null), goal: () => stage === 3, r: 1.8,
    act: () => { if (stage === 3) swing.start(); },
  });

  r.add(hand.id, BIG, {
    label: () => (stage === 4 ? hand.label : null), goal: () => stage === 4, r: 1.8, height: 2.0,
    act: () => {
      if (stage !== 4) return;
      stage = 5;
      r.player()?.setHeld(null);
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
