import { TimingBar } from '../kit/timingBar';
import { HoldAction } from '../kit/holdAction';
import { OrderedPick } from '../kit/orderedPick';
import { SlotPicker } from '../kit/slotPicker';
import type { Rig } from './rig';
import { CARVED_IDOL_INDEX, eyeDepth, idolMark } from './scenes';

/**
 * 3장 · 우상 공방 (우르 공방 낮, 아브람). 아버지에게 가기(2장 bow_nimrod 회수 — 데라의 첫 대사) →
 * 신상 눈 깎기(타이밍 ×3) → craft_eyes 선택(눈 깊이가 선반 신상에 남음) → 신상 칠하기(흰 바탕 → 살빛 얼굴 → 붉은 옷 → 검은 눈 → 금박:
 * 뒤섞여 놓인 물감을 칠하는 차례대로 고른다 — 틀리면 덧칠이 번져 그 차례를 다시) → 팔 신상 셋을 골라 선반에 진열하기(칸 고르기 —
 * 금 가고 귀 떨어지고 칠이 벗겨진 것을 넣으면 그것만 빠진다) → 받침 뒤집어 살펴보기(길게 누르기)와
 * 손님 맞기(customer_answer 선택, 순서 자유) → 결과 장면.
 */
/** 물감이 놓인 자리 (명세 items 의 번호 — 흰 바탕 0 · 살빛 얼굴 1 · 붉은 옷 2 · 검은 눈 3 · 금박 4). 고정이라 이어하기가 같은 자리로 되살린다 */
export const PAINT_LAYOUT: readonly number[] = [3, 1, 4, 0, 2];
/** 목표 패널 둘째 줄 (지금 할 일) · 커서를 옮기기 전 E 알림 — 새 문자열 */
export const CH3_TASK_PAINT = '바탕부터 차례로 신상을 칠하자';
export const PAINT_AIM_NOTICE = '먼저 물감을 고르자';
export const CH3_TASK_SHELF = '흠 없는 신상 셋을 골라 선반에';
/** 진열: 명세 items 중 흠 없는 신상의 번호 */
export const SOUND_IDOLS: readonly number[] = [1, 3, 5];

export function setupCh3(r: Rig): void {
  const c = r.c;
  const BENCH = r.at('workbench'), SHELF = r.at('idol_shelf'), COUNTER = r.at('shop_counter');
  const greet = r.interaction('terah_greet'), flip = r.interaction('flip_idol'), customer = r.interaction('old_customer');
  const carve = r.kitSpec('carve_eyes'), inspect = r.kitSpec('inspect_base'), paint = r.kitSpec('paint_idol'), shelfK = r.kitSpec('stock_shelf');
  /** 0 인사 · 1 깎기(→ 칠하기 painting → 진열 shelving) · 2 살피기/손님 · 3 결과 */
  let stage = 0;
  let carved = 0, painted = 0;
  let painting = false, shelving = false;
  let flipped = false, served = false;
  const refresh = (): void => {
    if (stage === 0) r.goal(greet.goalText);
    else if (stage === 1 && painting) r.goal(CH3_TASK_PAINT, painted, PAINT_LAYOUT.length);
    else if (stage === 1 && shelving) r.goal(CH3_TASK_SHELF);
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

  const chisel = r.kit('carve_eyes', new TimingBar({ label: carve.verb, steps: 3, zoneStart: 0.4, zoneEnd: 0.6, period: 1.2, settle: 0.5 }), {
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
        painting = true;
        refresh();
      });
    },
  });

  // 칠하기: 흰 바탕 → 살빛 얼굴 → 붉은 옷 → 검은 눈 → 금박 (뒤섞여 놓인 물감을 칠하는 차례대로)
  const colors = r.kit('paint_idol', new OrderedPick(paint.verb, paint.items ?? [], PAINT_LAYOUT, PAINT_AIM_NOTICE), {
    at: BENCH,
    feedback: (o) => {
      if (o !== 'success') { r.sfx('ui_cancel'); r.burst('impact_dust', BENCH, 1.0, 4); return; }
      painted++;
      r.sfx(painted >= PAINT_LAYOUT.length ? 'foley_bracelet_gold' : 'foley_cloth_rustle');
      r.burst(painted >= PAINT_LAYOUT.length ? 'glory_sparkles' : 'impact_dust', BENCH, 1.1, painted >= PAINT_LAYOUT.length ? 14 : 5);
      refresh();
    },
    done: () => { if (stage === 1 && painting) { painting = false; painted = PAINT_LAYOUT.length; shelving = true; refresh(); } },
  });

  // 진열: 여섯 신상 중 흠 없는 셋을 골라 선반에 (틀리면 흠 있는 것만 빠진다)
  const stock = r.kit('stock_shelf', new SlotPicker({ label: shelfK.verb, items: shelfK.items ?? [], pick: 3, correct: [...SOUND_IDOLS] }), {
    at: SHELF,
    feedback: (o) => {
      if (o !== 'success') { r.sfx('ui_cancel'); r.burst('impact_dust', SHELF, 1.0, 4); return; }
      r.sfx('foley_jar_place');
      r.burst('impact_dust', SHELF, 1.2, 8);
    },
    done: () => { if (stage === 1 && shelving) { shelving = false; stage = 2; refresh(); } },
  });
  r.add('stock_shelf', SHELF, {
    label: () => (stage === 1 && shelving ? shelfK.verb : null), goal: () => stage === 1 && shelving, r: 1.8,
    act: () => { if (stage === 1 && shelving) stock.start(); },
  });
  r.add('paint_idol', BENCH, {
    label: () => (stage === 1 && painting ? paint.verb : null), goal: () => stage === 1 && painting,
    act: () => { if (stage === 1 && painting) colors.start(); },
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
