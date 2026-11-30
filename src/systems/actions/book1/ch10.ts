import { RhythmInput } from '../kit/rhythmInput';
import { ChargeSwing } from '../kit/chargeSwing';
import { KeepBand } from '../kit/keepBand';
import { SlotPicker } from '../kit/slotPicker';
import { OrderedPick } from '../kit/orderedPick';
import type { Rig } from './rig';
import { flare } from './scenes';

/**
 * 10장 · 아브라함의 장막 (에서, 현재층 — 0장과 수미상관). 꺼져 가는 불 살리기(「짧게 3번, 길게 1번, 박자 어긋나면 처음부터」) —
 * 불을 살리는 동안 도입의 "…말이 길었구나"에 이어 그날 밤의 대답 회고(4장 star_answer 회수) →
 * 불이 살아나면 하란을 떠나던 날의 회고(9장 haran_depart 회수) → 불 키우기(마른 풀 → 잔가지 → 굵은 가지 → 장작, 뒤섞여 놓인 땔감을
 * 얹는 차례대로 — 틀리면 불이 숨이 막혀 그 차례를 다시; 0장 화로와 수미상관) →
 * 할아버지 곁에 앉기: 8장 막간의 반응을 기억하는 첫 마디(esau_heart_1 회수) · 니므롯 이야기로 끝 →
 * esau_heart_2 선택 → 활 손질: 활을 휘어 시위 걸기(충전 ×2) → 당겨 겨누어 버티기(지키기 — 너무 당기면 시위가 삐걱인다) →
 * 화살통에 곧은 화살 셋 고르기(봇짐 칸 kit — 휜 것·깃 빠진 것·촉 무딘 것을 넣으면 다시) → 활과 화살통 메기(운반) → 결과 장면.
 */
/** 목표 패널 둘째 줄 (지금 할 일) — 새 문자열 */
export const CH10_TASK_FIRE = '짧게 세 번, 길게 한 번 불어 넣자';
export const CH10_TASK_STRING = '활을 휘어 시위를 걸자';
export const CH10_TASK_DRAW = '시위를 당겨 겨눈 채 버티자';
export const CH10_TASK_ARROWS = '곧은 화살 셋을 골라 화살통에';
export const CH10_TASK_FEED = '가는 땔감부터 차례로 얹어 불을 키우자';
export const FEED_AIM_NOTICE = '먼저 땔감을 고르자';
/** 땔감이 놓인 자리 (명세 items 의 번호 — 마른 풀 0 · 잔가지 1 · 굵은 가지 2 · 장작 3). 고정이라 이어하기가 같은 자리로 되살린다 */
export const FEED_LAYOUT: readonly number[] = [2, 0, 3, 1];
/** 화살 고르기: 명세 items 중 곧은 화살의 번호 */
export const STRAIGHT_ARROWS: readonly number[] = [0, 3, 5];

export function setupCh10(r: Rig): void {
  const c = r.c;
  const HEARTH = r.at('hearth'), SEAT = r.at('abraham_seat'), BOW = r.at('bow_rack');
  const talk = r.interaction('fire_talk');
  const revive = r.kitSpec('revive_fire'), bow = r.kitSpec('take_bow');
  const stringK = r.kitSpec('string_bow'), drawK = r.kitSpec('draw_bow'), arrowsK = r.kitSpec('pick_arrows'), feedK = r.kitSpec('feed_fire');
  /** 0 불 · 1 곁에 앉기 · 2 시위 걸기 · 3 당겨 버티기 · 4 화살 고르기 · 5 메기 · 6 결과 */
  let stage = 0;
  let breaths = 0, strung = 0, fed = 0;
  let feeding = false;
  const refresh = (): void => {
    if (stage === 0 && feeding) r.goal(CH10_TASK_FEED, fed, 4);
    else if (stage === 0) r.goal(CH10_TASK_FIRE, breaths, 4);
    else if (stage === 1) r.goal(talk.goalText);
    else if (stage === 2) r.goal(CH10_TASK_STRING, strung, 2);
    else if (stage === 3) r.goal(CH10_TASK_DRAW);
    else if (stage === 4) r.goal(CH10_TASK_ARROWS);
    else r.goal(bow.verb);
  };
  flare(c, 0.15);
  refresh();

  const blow = r.kit('revive_fire', new RhythmInput({ label: revive.verb, pattern: [false, false, false, true] }), {
    at: HEARTH,
    feedback: (o) => {
      if (o !== 'success') {
        // 박자가 어긋났다 — 연기만 나고 처음부터
        breaths = 0;
        r.burst('impact_dust', HEARTH, 0.6, 6);
        flare(c, 0.15);
        r.sfx('foley_cloth_rustle');
        refresh();
        return;
      }
      breaths++;
      r.burst('embers', HEARTH, 0.5, 4 + breaths * 5);
      flare(c, 0.2 + breaths * 0.2);
      r.sfx(breaths >= 4 ? 'kindling_fire' : 'fire_ignite');
      refresh();
    },
    done: () => {
      if (stage !== 0 || feeding) return;
      feeding = true;
      flare(c, 0.6);
      // 회수: 불이 다시 살아난 자리에서 하란을 떠나던 날을 돌아본다 (9장 haran_depart — 2권에서도 한 번 더 회수)
      r.say(r.payoff('haran_depart'));
      refresh();
    },
  });

  // 불 키우기: 가는 땔감부터 — 마른 풀 → 잔가지 → 굵은 가지 → 장작 (틀리면 불이 숨이 막혀 연기만, 그 차례를 다시)
  const feed = r.kit('feed_fire', new OrderedPick(feedK.verb, feedK.items ?? [], FEED_LAYOUT, FEED_AIM_NOTICE), {
    at: HEARTH,
    feedback: (o) => {
      if (o !== 'success') { r.sfx('foley_cloth_rustle'); r.burst('impact_dust', HEARTH, 0.6, 6); return; }
      fed++;
      r.sfx(fed >= 4 ? 'kindling_fire' : 'wood_stack_logs');
      r.burst('embers', HEARTH, 0.6, 4 + fed * 4);
      flare(c, 0.6 + fed * 0.1);
      refresh();
    },
    done: () => { if (stage === 0 && feeding) { feeding = false; fed = 4; stage = 1; flare(c, 1); refresh(); } },
  });
  r.add('feed_fire', HEARTH, {
    label: () => (stage === 0 && feeding ? feedK.verb : null), goal: () => stage === 0 && feeding,
    act: () => { if (stage === 0 && feeding) feed.start(); },
  });
  let recalled = false;
  r.add('revive_fire', HEARTH, {
    label: () => (stage === 0 && !feeding ? revive.verb : null), goal: () => stage === 0 && !feeding,
    act: () => {
      if (stage !== 0 || feeding) return;
      // 회수: "…말이 길었구나" 바로 뒤, 불을 살리는 동안 그날 밤의 대답을 돌아본다 (4장 star_answer)
      if (!recalled) { recalled = true; r.say(r.payoff('star_answer')); }
      blow.start();
    },
  });

  r.add(talk.id, SEAT, {
    label: () => (stage === 1 ? talk.label : null), goal: () => stage === 1,
    act: () => {
      if (stage !== 1) return;
      stage = 2;
      // 첫 마디(막간의 반응 회수) → 니므롯 이야기로 끝 ("살아 있다")
      const lines = [...r.payoff('esau_heart_1'), ...talk.lines];
      r.playLines(lines, () => r.choose('esau_heart_2', (o) => r.playLines(o.lines, refresh)));
      refresh();
    },
  });

  const chosen = (): boolean => r.hasChosen('esau_heart_2');
  // 시위 걸기 (충전 ×2): 길게 눌러 활을 휘고 금빛에서 떼어 시위 고리를 건다 — 덜 휘면 닿지 않고, 너무 휘면 활이 튕겨 나간다
  const bend = r.kit('string_bow', new ChargeSwing({ label: stringK.verb, steps: 2, zoneStart: 0.66, zoneEnd: 0.86, fillTime: 1.3 }), {
    at: BOW,
    feedback: (o) => {
      if (o !== 'success') { r.sfx('ui_cancel'); r.shake(0.05, 0.12); r.burst('impact_dust', BOW, 1.0, 3); return; }
      strung++;
      r.sfx(strung >= 2 ? 'arrow_release' : 'foley_rope_tie');
      r.burst('impact_dust', BOW, 1.1, 5);
      refresh();
    },
    done: () => { if (stage === 2) { stage = 3; strung = 2; refresh(); } },
  });
  r.add('string_bow', BOW, {
    label: () => (stage === 2 && chosen() ? stringK.verb : null), goal: () => stage === 2 && chosen(), r: 1.9,
    act: () => { if (stage === 2 && chosen()) bend.start(); },
  });

  // 당겨 버티기 (지키기): 누르면 시위가 당겨지고 떼면 풀린다. 팔이 떨린다 — 금빛 안에 모두 3초 버텨 활이 성한지 본다.
  // 끝까지 당기면 시위가 삐걱이며(miss) 다시
  const aim = r.kit('draw_bow', new KeepBand({ label: drawK.verb, need: 3, rise: 0.6, fall: 0.4, zoneStart: 0.56, zoneEnd: 0.8, gust: 0.2, gustRate: 3.1 }), {
    at: BOW,
    feedback: (o) => {
      if (o !== 'success') { r.sfx('foley_rope_tie'); r.shake(0.06, 0.15); return; }
      r.sfx('arrow_release');
      r.burst('glory_sparkles', BOW, 1.2, 8);
    },
    done: () => { if (stage === 3) { stage = 4; refresh(); } },
  });
  r.add('draw_bow', BOW, {
    label: () => (stage === 3 ? drawK.verb : null), goal: () => stage === 3, r: 1.9,
    act: () => { if (stage === 3) aim.start(); },
  });

  // 화살 고르기 (칸 3): 곧은 것만 — 틀리면 맞게 고른 것은 남고 틀린 것만 빠진다
  const quiver = r.kit('pick_arrows', new SlotPicker({ label: arrowsK.verb, items: arrowsK.items ?? [], pick: 3, correct: [...STRAIGHT_ARROWS] }), {
    at: BOW,
    feedback: (o) => {
      if (o !== 'success') { r.sfx('ui_cancel'); r.burst('impact_dust', BOW, 0.8, 4); return; }
      r.sfx('foley_cloth_rustle');
      r.burst('impact_dust', BOW, 0.9, 6);
    },
    done: () => { if (stage === 4) { stage = 5; refresh(); } },
  });
  r.add('pick_arrows', BOW, {
    label: () => (stage === 4 ? arrowsK.verb : null), goal: () => stage === 4, r: 1.9,
    act: () => { if (stage === 4) quiver.start(); },
  });

  r.add('take_bow', BOW, {
    label: () => (stage === 5 ? bow.verb : null), goal: () => stage === 5, r: 1.9,
    act: () => {
      if (stage !== 5) return;
      stage = 6;
      r.sfx('foley_cloth_rustle');
      r.burst('impact_dust', BOW, 1.0, 6);
      r.playResult();
    },
  });
}
