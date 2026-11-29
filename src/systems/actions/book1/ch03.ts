import { TimingBar } from '../kit/timingBar';
import { HoldAction } from '../kit/holdAction';
import type { Rig } from './rig';
import { CARVED_IDOL_INDEX, eyeDepth, idolMark } from './scenes';

/**
 * 3장 · 우상 공방 (우르 공방 낮, 아브람). 아버지에게 가기(2장 bow_nimrod 회수 — 데라의 첫 대사) →
 * 신상 눈 깎기(타이밍 ×3) → craft_eyes 선택(눈 깊이가 선반 신상에 남음) → 받침 뒤집어 살펴보기(길게 누르기)와
 * 손님 맞기(customer_answer 선택, 순서 자유) → 결과 장면.
 */
export function setupCh3(r: Rig): void {
  const c = r.c;
  const BENCH = r.at('workbench'), SHELF = r.at('idol_shelf'), COUNTER = r.at('shop_counter');
  const greet = r.interaction('terah_greet'), flip = r.interaction('flip_idol'), customer = r.interaction('old_customer');
  const carve = r.kitSpec('carve_eyes'), inspect = r.kitSpec('inspect_base');
  /** 0 인사 · 1 깎기 · 2 살피기/손님 · 3 결과 */
  let stage = 0;
  let carved = 0;
  let flipped = false, served = false;
  const refresh = (): void => {
    if (stage === 0) r.goal(greet.goalText);
    else if (stage === 1) r.goal(r.spec.goal.ko, carved, 3);
    else r.goal(!flipped ? flip.goalText : customer.goalText, (flipped ? 1 : 0) + (served ? 1 : 0), 2);
  };
  const tryFinish = (): void => {
    if (stage !== 2 || !flipped || !served) return;
    stage = 3;
    r.playResult();
  };
  refresh();

  r.add(greet.id, BENCH, {
    label: () => (stage === 0 ? greet.label : null), goal: () => stage === 0,
    act: () => {
      if (stage !== 0) return;
      stage = 1;
      // 회수: 광장에서 한 행동을 데라가 먼저 짚는다 (2장 bow_nimrod)
      r.say(r.payoff('bow_nimrod'));
      r.say(greet.lines);
      refresh();
    },
  });

  const chisel = r.kit('carve_eyes', new TimingBar({ label: carve.verb, steps: 3, zoneStart: 0.4, zoneEnd: 0.6, period: 1.2 }), {
    at: BENCH,
    feedback: (o) => {
      if (o === 'success') {
        carved++;
        r.sfx('foley_jar_place');
        r.burst('stone_debris', BENCH, 1.0, 8);
        refresh();
      } else {
        r.sfx('ui_cancel');
        r.burst('impact_dust', BENCH, 1.0, 4);
      }
    },
    done: () => {
      carved = 3;
      r.choose('craft_eyes', (o) => {
        idolMark(c, CARVED_IDOL_INDEX, eyeDepth(o.tag));
        r.say(o.lines);
        stage = 2;
        refresh();
      });
    },
  });
  r.add('carve_eyes', BENCH, {
    label: () => (stage === 1 && !r.hasChosen('craft_eyes') ? carve.verb : null), goal: () => stage === 1,
    act: () => { if (stage === 1) chisel.start(); },
  });

  const turn = r.kit('inspect_base', new HoldAction({ label: inspect.verb, duration: 1.2, decay: 0.4 }), {
    at: SHELF,
    feedback: (o) => { if (o === 'success') { r.sfx('foley_jar_place'); r.burst('impact_dust', SHELF, 1.0, 10); } },
    done: () => { flipped = true; r.say(flip.lines); refresh(); tryFinish(); },
  });
  r.add(flip.id, SHELF, {
    label: () => (stage === 2 && !flipped ? flip.label : null), goal: () => stage === 2 && !flipped, r: 1.8,
    act: () => { if (stage === 2 && !flipped) turn.start(); },
  });

  let asked = false;
  r.add(customer.id, COUNTER, {
    label: () => (stage === 2 && !asked ? customer.label : null), goal: () => stage === 2 && !served,
    act: () => {
      if (stage !== 2 || asked) return;
      asked = true;
      r.playLines(customer.lines, () => r.choose('customer_answer', (o) => r.playLines(o.lines, () => {
        served = true;
        refresh();
        tryFinish();
      })));
    },
  });
}
