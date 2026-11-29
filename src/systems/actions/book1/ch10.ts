import { SequenceInput } from '../kit/sequenceInput';
import type { Rig } from './rig';
import { flare } from './scenes';

/**
 * 10장 · 아브라함의 장막 (에서, 현재층 — 0장과 수미상관). 꺼져 가는 불 살리기(숨 불어넣기 4번) →
 * 할아버지 곁에 앉기: 8장 막간의 반응을 기억하는 첫 마디(esau_heart_1 회수) · 니므롯 이야기 · 그날 밤의 대답 회고(4장 star_answer 회수) →
 * esau_heart_2 선택 → 활과 화살통 메기(운반) → 결과 장면.
 */
export function setupCh10(r: Rig): void {
  const c = r.c;
  const HEARTH = r.at('hearth'), SEAT = r.at('abraham_seat'), BOW = r.at('bow_rack');
  const talk = r.interaction('fire_talk');
  const revive = r.kitSpec('revive_fire'), bow = r.kitSpec('take_bow');
  /** 0 불 · 1 곁에 앉기 · 2 활 · 3 결과 */
  let stage = 0;
  let breaths = 0;
  const refresh = (): void => {
    if (stage === 0) r.goal(r.spec.goal.ko, breaths, 4);
    else if (stage === 1) r.goal(talk.goalText);
    else r.goal(bow.verb);
  };
  flare(c, 0.15);
  refresh();

  const blow = r.kit('revive_fire', new SequenceInput({ label: revive.verb, order: [0, 0, 0, 0] }), {
    at: HEARTH,
    feedback: (o) => {
      if (o !== 'success') return;
      breaths++;
      r.burst('embers', HEARTH, 0.5, 4 + breaths * 5);
      flare(c, 0.2 + breaths * 0.2);
      r.sfx(breaths >= 4 ? 'kindling_fire' : 'fire_ignite');
      refresh();
    },
    done: () => { if (stage === 0) { stage = 1; flare(c, 1); refresh(); } },
  });
  r.add('revive_fire', HEARTH, {
    label: () => (stage === 0 ? revive.verb : null), goal: () => stage === 0,
    act: () => { if (stage === 0) blow.start(); },
  });

  r.add(talk.id, SEAT, {
    label: () => (stage === 1 ? talk.label : null), goal: () => stage === 1,
    act: () => {
      if (stage !== 1) return;
      stage = 2;
      const lines = [...r.payoff('esau_heart_1'), ...talk.lines, ...r.payoff('star_answer')];
      r.playLines(lines, () => r.choose('esau_heart_2', (o) => r.playLines(o.lines, refresh)));
      refresh();
    },
  });

  r.add('take_bow', BOW, {
    label: () => (stage === 2 && r.hasChosen('esau_heart_2') ? bow.verb : null), goal: () => stage === 2 && r.hasChosen('esau_heart_2'), r: 1.9,
    act: () => {
      if (stage !== 2 || !r.hasChosen('esau_heart_2')) return;
      stage = 3;
      r.sfx('foley_cloth_rustle');
      r.burst('impact_dust', BOW, 1.0, 6);
      r.playResult();
    },
  });
}
