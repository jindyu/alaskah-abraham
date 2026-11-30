import { RhythmInput } from '../kit/rhythmInput';
import type { Rig } from './rig';
import { flare } from './scenes';

/**
 * 10장 · 아브라함의 장막 (에서, 현재층 — 0장과 수미상관). 꺼져 가는 불 살리기(「짧게 3번, 길게 1번, 박자 어긋나면 처음부터」) —
 * 불을 살리는 동안 도입의 "…말이 길었구나"에 이어 그날 밤의 대답 회고(4장 star_answer 회수) →
 * 불이 살아나면 하란을 떠나던 날의 회고(9장 haran_depart 회수) →
 * 할아버지 곁에 앉기: 8장 막간의 반응을 기억하는 첫 마디(esau_heart_1 회수) · 니므롯 이야기로 끝 →
 * esau_heart_2 선택 → 활과 화살통 메기(운반) → 결과 장면.
 */
/** 목표 패널 둘째 줄 (지금 할 일) — 새 문자열 */
export const CH10_TASK_FIRE = '짧게 세 번, 길게 한 번 불어 넣자';

export function setupCh10(r: Rig): void {
  const c = r.c;
  const HEARTH = r.at('hearth'), SEAT = r.at('abraham_seat'), BOW = r.at('bow_rack');
  const talk = r.interaction('fire_talk');
  const revive = r.kitSpec('revive_fire'), bow = r.kitSpec('take_bow');
  /** 0 불 · 1 곁에 앉기 · 2 활 · 3 결과 */
  let stage = 0;
  let breaths = 0;
  const refresh = (): void => {
    if (stage === 0) r.goal(CH10_TASK_FIRE, breaths, 4);
    else if (stage === 1) r.goal(talk.goalText);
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
      if (stage !== 0) return;
      stage = 1;
      flare(c, 1);
      // 회수: 불이 다시 살아난 자리에서 하란을 떠나던 날을 돌아본다 (9장 haran_depart — 2권에서도 한 번 더 회수)
      r.say(r.payoff('haran_depart'));
      refresh();
    },
  });
  let recalled = false;
  r.add('revive_fire', HEARTH, {
    label: () => (stage === 0 ? revive.verb : null), goal: () => stage === 0,
    act: () => {
      if (stage !== 0) return;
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
