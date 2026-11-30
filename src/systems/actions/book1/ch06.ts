import { DebateCards, type DebateRound } from '../kit/debateCards';
import type { Rig } from './rig';
import type { Beat } from '../../../data/chapterSpec/schema';

/**
 * 6장 · 고발 (우르 왕좌홀, 아브람). 왕 앞에 서기(데라의 고발 — 5장 terah_answer 회수, 니므롯의 첫 마디 — 2장 bow_nimrod 회수) →
 * 원소 논증 카드 4라운드(불→물→구름→바람→사람, 창세기 라바 38:13 — 틀리면 같은 라운드를 다시) →
 * 왕의 마지막 말 → palace_answer 선택(세 갈래, 아버지를 감쌈은 2권에 침묵으로 맞섬으로 읽힌다) → 결과 장면.
 */
const ROUNDS = ['round_fire', 'round_water', 'round_cloud', 'round_wind'];

/**
 * 라운드마다 카드 순서 (명세 items 의 번호 — 불·물·구름·바람·사람). 정답이 늘 「다음 카드」 자리에 있지 않게 라운드마다 섞되,
 * 고정된 순서라 이어하기 재생(결과만 기록)이 같은 라운드를 같은 카드로 되살린다. 정답 자리: 2 · 4 · 0 · 1.
 */
export const ROUND_ORDERS: ReadonlyArray<readonly number[]> = [
  [2, 4, 1, 0, 3], // 불에 절하라 → 물(1)
  [3, 0, 4, 1, 2], // 물에 절하라 → 구름(2)
  [3, 1, 0, 4, 2], // 구름에 절하라 → 바람(3)
  [1, 4, 3, 2, 0], // 바람에 절하라 → 사람(4)
];

/** i 라운드의 카드와 정답 자리 (명세 카드 수가 다르면 섞지 않고 원래 순서) */
export function roundCards(items: readonly string[], i: number): { cards: string[]; correct: number } {
  const want = Math.min(items.length - 1, i + 1);
  const order = ROUND_ORDERS[i];
  if (!order || order.length !== items.length) return { cards: items.slice(), correct: want };
  return { cards: order.map((k) => items[k]), correct: order.indexOf(want) };
}

/**
 * 2장 bow_nimrod 에서 고개를 들었다면(둘째 갈래) 니므롯이 아브람을 콕 집어 한 번 더 묻는다 — 다섯째 라운드,
 * 카드 순서가 또 바뀐다 (정답: 바람). 새 문자열 (명세에 없음 — 번역 추가 필요).
 */
export const SINGLED_OUT = {
  ask: { speaker: '니므롯', text: '고개 들던 놈, 다시 묻는다. 구름을 흩는 것은?', en: 'You, the one who raised his head — again: what scatters the clouds?', src: 'story', style: 'voice' },
  answer: { speaker: '아브람', text: '바람입니다. 몇 번을 물으셔도 같습니다.', en: 'The wind. Ask as often as you like; the answer is the same.', src: 'story', style: 'voice' },
  /** 뒤섞인 카드 (명세 items 의 번호) — 사람·구름·불·바람·물 */
  order: [4, 2, 0, 3, 1],
  /** 뒤섞인 카드 중 정답(바람)의 자리 */
  correct: 3,
} as const;

export function setupCh6(r: Rig): void {
  const STEPS = r.at('throne_steps');
  const accuse = r.interaction('accusation'), verdict = r.interaction('verdict_threat'), wrong = r.interaction('wrong_card');
  const cards = r.kitSpec('element_cards');
  const items = cards.items ?? [];
  // 2장에서 고개를 들었으면 니므롯이 한 번 더 (다섯째 라운드, 뒤섞인 카드)
  const singled = r.pick('bow_nimrod') !== undefined && r.pick('bow_nimrod') === r.optionTag('bow_nimrod', 1) && items.length >= 5;
  const TOTAL = singled ? ROUNDS.length + 1 : ROUNDS.length;
  /** 0 고발 · 1 논증 · 2 마지막 말 · 3 결과 */
  let stage = 0;
  let round = 0;
  const refresh = (): void => {
    if (stage === 0) r.goal(accuse.goalText);
    else if (stage === 1) r.goal(r.interaction(ROUNDS[Math.min(round, 3)]).goalText, round, TOTAL);
    else r.goal(verdict.goalText, TOTAL, TOTAL);
  };
  refresh();

  // 왕의 물음은 대사 창이 아니라 카드 위젯의 물음 칸에 (명세 kit.element_cards.prompts — 라운드마다 하나)
  const prompts = (cards as { prompts?: readonly Beat[] }).prompts ?? [];
  for (const id of ROUNDS) {
    const spec = r.interaction(id);
    r.add(id, STEPS, { label: () => null, goal: () => false, act: () => r.say(spec.lines.slice(1)) });
  }
  r.add(wrong.id, STEPS, { label: () => null, goal: () => false, act: () => r.say(wrong.lines) });

  // 불·물·구름·바람·사람 — 라운드마다 앞 것을 이기는 카드가 정답 (불→물, 물→구름, 구름→바람, 바람→사람). 카드 순서는 라운드마다 섞인다
  const rounds: DebateRound[] = ROUNDS.map((id, i) => {
    const q = prompts[i] ?? r.interaction(id).lines[0];
    const { cards: c, correct } = roundCards(items, i);
    return { cards: c, correct, prompt: q?.text, asker: q?.speaker };
  });
  // 고개 든 갈래만: 니므롯이 콕 집어 다시 묻는다 (물음은 위젯에, 아브람의 대답은 맞혔을 때 한 줄)
  if (singled) rounds.push({ cards: SINGLED_OUT.order.map((k) => items[k]), correct: SINGLED_OUT.correct, prompt: SINGLED_OUT.ask.text, asker: SINGLED_OUT.ask.speaker });
  const kit = r.kit('element_cards', new DebateCards({ label: cards.verb, rounds }), {
    at: STEPS,
    feedback: (o) => {
      if (o === 'success') {
        if (round < ROUNDS.length) r.ctx.interactions.get(ROUNDS[round])?.act();
        else r.say([SINGLED_OUT.answer as unknown as Beat]);
        round++;
        r.sfx('seal_contract');
        r.sfx('crowd_murmur');
        r.burst('glory_sparkles', STEPS, 1.4, 12);
      } else {
        r.ctx.interactions.get(wrong.id)?.act();
        r.sfx('crowd_murmur');
        r.shake(0.08, 0.15);
      }
      refresh();
    },
    done: () => { round = TOTAL; if (stage === 1) stage = 2; refresh(); },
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
