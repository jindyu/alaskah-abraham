import { DebateCards } from '../kit/debateCards';
import type { Rig } from './rig';

/**
 * 6장 · 고발 (우르 왕좌홀, 아브람). 왕 앞에 서기(데라의 고발 — 5장 terah_answer 회수, 니므롯의 첫 마디 — 2장 bow_nimrod 회수) →
 * 원소 논증 카드 4라운드(불→물→구름→바람→사람, 창세기 라바 38:13 — 틀리면 같은 라운드를 다시) →
 * 왕의 마지막 말 → palace_answer 선택(세 갈래, 아버지를 감쌈은 2권에 침묵으로 맞섬으로 읽힌다) → 결과 장면.
 */
const ROUNDS = ['round_fire', 'round_water', 'round_cloud', 'round_wind'];

export function setupCh6(r: Rig): void {
  const STEPS = r.at('throne_steps');
  const accuse = r.interaction('accusation'), verdict = r.interaction('verdict_threat'), wrong = r.interaction('wrong_card');
  const cards = r.kitSpec('element_cards');
  const items = cards.items ?? [];
  /** 0 고발 · 1 논증 · 2 마지막 말 · 3 결과 */
  let stage = 0;
  let round = 0;
  const refresh = (): void => {
    if (stage === 0) r.goal(accuse.goalText);
    else if (stage === 1) r.goal(r.interaction(ROUNDS[Math.min(round, 3)]).goalText, round, 4);
    else r.goal(verdict.goalText, 4, 4);
  };
  refresh();

  // 라운드의 왕의 물음(첫 줄)은 라운드를 열 때, 아브람의 답(둘째 줄)은 맞혔을 때 — 숨은 상호작용으로 기록
  const ask = (i: number): void => { if (i < ROUNDS.length) r.say(r.interaction(ROUNDS[i]).lines.slice(0, 1)); };
  for (const id of ROUNDS) {
    const spec = r.interaction(id);
    r.add(id, STEPS, { label: () => null, goal: () => false, act: () => r.say(spec.lines.slice(1)) });
  }
  r.add(wrong.id, STEPS, { label: () => null, goal: () => false, act: () => r.say(wrong.lines) });

  // 불·물·구름·바람·사람 — 라운드마다 앞 것을 이기는 카드가 정답 (불→물, 물→구름, 구름→바람, 바람→사람)
  const rounds = ROUNDS.map((_id, i) => ({ cards: items, correct: Math.min(items.length - 1, i + 1) }));
  const kit = r.kit('element_cards', new DebateCards({ label: cards.verb, rounds }), {
    at: STEPS,
    feedback: (o) => {
      if (o === 'success') {
        r.ctx.interactions.get(ROUNDS[round])?.act();
        round++;
        r.sfx('fx_covenant_chime');
        r.burst('glory_sparkles', STEPS, 1.4, 12);
        ask(round);
      } else {
        r.ctx.interactions.get(wrong.id)?.act();
        r.sfx('crowd_murmur');
        r.shake(0.08, 0.15);
      }
      refresh();
    },
    done: () => { round = 4; if (stage === 1) stage = 2; refresh(); },
  });

  r.add(accuse.id, STEPS, {
    label: () => (stage === 0 ? accuse.label : null), goal: () => stage === 0, r: 1.8,
    act: () => {
      if (stage !== 0) return;
      stage = 1;
      // 데라의 고발 → 그날 아침의 대답을 옮김(5장 terah_answer) → 니므롯이 행렬 날의 아브람을 기억(2장 bow_nimrod)
      r.playLines([...accuse.lines, ...r.payoff('terah_answer'), ...r.payoff('bow_nimrod')], () => refresh());
      refresh();
    },
  });
  r.add('element_cards', STEPS, {
    label: () => (stage === 1 ? cards.verb : null), goal: () => stage === 1, r: 1.8,
    act: () => {
      if (stage !== 1) return;
      if (!kit.running()) ask(round);
      kit.start();
    },
  });
  r.add(verdict.id, STEPS, {
    label: () => (stage === 2 ? verdict.label : null), goal: () => stage === 2, r: 1.8,
    act: () => {
      if (stage !== 2) return;
      stage = 3;
      r.playLines(verdict.lines, () => r.choose('palace_answer', (o) => r.playLines(o.lines, () => r.playResult())));
    },
  });
}
