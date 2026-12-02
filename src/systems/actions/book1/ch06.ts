import { DebateCards, type DebateRound } from '../kit/debateCards';
import type { Rig } from './rig';
import { Actor } from '../../../entities/actor';
import { PROCESSION_PICK, PROCESSION_SLOPPY } from './ch02';
import type { Beat } from '../../../data/chapterSpec/schema';
import { wearHideCloak } from '../../scenes/book1/visuals';
import { kitShot } from '../kit/kitShot';

/**
 * 6장 · 고발 (우르 왕좌홀, 아브람). 왕 앞에 서기(데라의 고발 — 5장 terah_answer 회수, 니므롯의 첫 마디 — 2장 bow_nimrod 회수) →
 * 원소 논증 카드 4라운드(불→물→구름→바람→사람, 창세기 라바 38:13 — 라운드마다 이기는 카드를 고른 뒤 니므롯이 「어째서냐」 묻고
 * 그 까닭 카드를 하나 더 고른다. 틀리면 같은 물음을 다시) →
 * 【대표 조작】 논증 — 아브람 양옆에 창을 든 근위병이 서 있다: 틀릴 때마다 한 칸씩 다가서고(아브람이 움찔), 세 칸이면 어깨를 눌러 잠깐 무릎 꿇린다.
 * 까닭까지 맞히면 한 칸 물러서고 아브람이 손을 내밀어 따진다. 2장 행렬이 흐트러졌으면 니므롯이 그것을 짚고 근위병이 한 칸 다가선 채 시작한다.
 * 왕의 마지막 말(근위병이 어깨를 누르고 아브람은 버텨 선다) → palace_answer 선택(세 갈래, 아버지를 감쌈은 2권에 침묵으로 맞섬으로 읽힌다) → 결과 장면.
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

/**
 * 라운드마다 이기는 카드를 고른 뒤의 「어째서냐」 물음과 까닭 카드 (새 문자열 — 번역 추가). 정답: 앞 것을 이기는 까닭
 * (물은 불을 끄고, 구름은 물을 머금어 나르고, 바람은 구름을 흩고, 사람은 바람을 숨으로 품고 견딘다 — 창세기 라바 38:13).
 */
export const REASONS: ReadonlyArray<{ ask: string; cards: readonly string[]; correct: number }> = [
  { ask: '어째서 물이냐?', cards: ['물은 더 차갑다', '물은 불을 끈다', '물은 더 흔하다'], correct: 1 },
  { ask: '어째서 구름이냐?', cards: ['구름은 물을 머금어 나른다', '구름은 더 높이 떠 있다', '구름은 해를 가린다'], correct: 0 },
  { ask: '어째서 바람이냐?', cards: ['바람은 보이지 않는다', '바람은 더 빠르다', '바람은 구름을 흩는다'], correct: 2 },
  { ask: '어째서 사람이냐?', cards: ['사람은 바람을 숨으로 품고 견딘다', '사람은 말을 할 줄 안다', '사람은 바람보다 오래 산다'], correct: 0 },
];

/** 2장 행렬이 흐트러졌으면 니므롯이 고발 자리에서 먼저 짚는 한 줄 (새 문자열 — 번역 추가) */
export const SLOPPY_REMARK = { speaker: '니므롯', text: '신의 상자를 메고 비틀거리던 놈이로구나.', en: 'The one who staggered under the god\'s chest.', src: 'story', style: 'voice' } as const;
/** 근위병이 다가오는 칸: 틀릴 때마다 +1, 까닭까지 맞히면 −1. 이만큼 다가오면 어깨를 눌러 무릎 꿇린다 (잠깐 — 그리고 한 칸 물러선다) */
export const GUARD_SEIZE = 3;
/** 무릎 꿇린 채 있는 초 */
const SEIZE_SECONDS = 1.2;

export function setupCh6(r: Rig): void {
  const STEPS = r.at('throne_steps');
  const accuse = r.interaction('accusation'), verdict = r.interaction('verdict_threat'), wrong = r.interaction('wrong_card');
  const cards = r.kitSpec('element_cards');
  const items = cards.items ?? [];
  // 2장에서 고개를 들었으면 니므롯이 한 번 더 (다섯째 라운드, 뒤섞인 카드)
  const singled = r.pick('bow_nimrod') !== undefined && r.pick('bow_nimrod') === r.optionTag('bow_nimrod', 1) && items.length >= 5;
  // 2장 행렬이 흐트러졌으면 니므롯이 기억한다 — 근위병이 한 칸 다가선 채로 시작한다
  const sloppy = r.pick(PROCESSION_PICK) === PROCESSION_SLOPPY;
  const TOTAL = singled ? ROUNDS.length + 1 : ROUNDS.length;
  /** 0 고발 · 1 논증 · 2 마지막 말 · 3 결과 */
  let stage = 0;
  let round = 0;
  /** [근위병이 다가온 칸, 무릎 꿇린 남은 초] */
  const st = new Float64Array([sloppy ? 1 : 0, 0]);
  const refresh = (): void => {
    if (stage === 0) r.goal(accuse.goalText);
    else if (stage === 1) r.goal(r.interaction(ROUNDS[Math.min(round, 3)]).goalText, round, TOTAL);
    else r.goal(verdict.goalText, TOTAL, TOTAL);
  };
  refresh();

  // 아브람 양옆의 근위병 (창을 든다) — 틀릴 때마다 한 칸씩 다가선다
  const guards: Actor[] = [];
  for (const sx of [-1, 1]) {
    const a = new Actor(`b1_ch6_guard_${sx}`, 'guard');
    a.attachProp('spear');
    r.prop(a.root);
    guards.push(a);
  }
  const placeGuards = (): void => {
    const d = 2.4 - Math.min(GUARD_SEIZE, st[0]) * 0.55;
    for (let i = 0; i < guards.length; i++) {
      const sx = i === 0 ? -1 : 1;
      guards[i].root.position.set(STEPS.x + sx * d, 0, STEPS.z - 0.7);
      guards[i].face(Math.atan2(STEPS.x - guards[i].root.position.x, STEPS.z - guards[i].root.position.z));
    }
  };
  placeGuards();

  // 니므롯: 옥좌에서 내려와 단상 계단 맨 아래 칸에 서서 아브람을 내려다보며 묻는다 (논증 내내 아브람 바로 위 — 위젯 띠 밖에 보이게).
  // 옥좌(z −10.8)는 아브람(계단 앞)에서 7 m 넘게 떨어져 놀이 화면 위로 잘린다 — 왕이 몸소 다가와 따지는 편이 장면도 산다
  const king = new Actor('b1_ch6_nimrod', 'nimrod');
  king.attachProp('scepter');
  wearHideCloak(king);
  r.prop(king.root);
  king.root.position.set(STEPS.x, 0.18, STEPS.z - 2.05);
  king.face({ x: STEPS.x, z: STEPS.z });

  // 왕의 물음은 대사 창이 아니라 카드 위젯의 물음 칸에 (명세 kit.element_cards.prompts — 라운드마다 하나)
  const prompts = (cards as { prompts?: readonly Beat[] }).prompts ?? [];
  for (const id of ROUNDS) {
    const spec = r.interaction(id);
    r.add(id, STEPS, { label: () => null, goal: () => false, act: () => r.say(spec.lines.slice(1)) });
  }
  r.add(wrong.id, STEPS, { label: () => null, goal: () => false, act: () => r.say(wrong.lines) });

  // 불·물·구름·바람·사람 — 라운드마다 앞 것을 이기는 카드가 정답 (불→물, 물→구름, 구름→바람, 바람→사람). 카드 순서는 라운드마다 섞인다.
  // 이기는 카드 뒤에는 「어째서냐」 — 그 까닭 카드 (kit 라운드: 2i = 원소, 2i+1 = 까닭). 둘은 한 물음(위젯·목표 패널의 같은 단계)
  const rounds: DebateRound[] = [];
  ROUNDS.forEach((id, i) => {
    const q = prompts[i] ?? r.interaction(id).lines[0];
    const { cards: c, correct } = roundCards(items, i);
    rounds.push({ cards: c, correct, prompt: q?.text, asker: q?.speaker, group: i });
    const why = REASONS[i];
    if (why) rounds.push({ cards: why.cards.slice(), correct: why.correct, prompt: why.ask, asker: q?.speaker, group: i });
  });
  const PAIRED = rounds.length;
  // 고개 든 갈래만: 니므롯이 콕 집어 다시 묻는다 (물음은 위젯에, 아브람의 대답은 맞혔을 때 한 줄)
  if (singled) rounds.push({ cards: SINGLED_OUT.order.map((k) => items[k]), correct: SINGLED_OUT.correct, prompt: SINGLED_OUT.ask.text, asker: SINGLED_OUT.ask.speaker, group: ROUNDS.length });
  const debate = new DebateCards({ label: cards.verb, rounds, steps: TOTAL });
  const kit = r.kit('element_cards', debate, {
    at: STEPS,
    opts: {
      count: () => round,
      countOf: () => TOTAL,
      onStart: () => {
        const pl = r.player();
        r.teleport(STEPS);
        if (pl) pl.faceTo(STEPS.x, STEPS.z - 3);
        kitShot(6, pl, king.root, 'nimrod');
      },
      onStop: () => { r.player()?.setPose(null); },
      onTick: (dt) => {
        for (let i = 0; i < guards.length; i++) guards[i].updateAnimation(dt, false);
        king.updateAnimation(dt, false);
        if (st[1] > 0) { st[1] -= dt; if (st[1] <= 0) { r.player()?.setPose(null); r.player()?.playAction('lift'); } }
      },
    },
    feedback: (o) => {
      const k = debate.roundIndex;
      const reason = k < PAIRED && REASONS.length > 0 && k % 2 === 1;
      const pl = r.player();
      if (o === 'success') {
        if (k >= PAIRED) { r.say([SINGLED_OUT.answer as unknown as Beat]); round++; }
        else if (reason || REASONS.length === 0) { r.ctx.interactions.get(ROUNDS[round])?.act(); round++; }
        // 까닭까지 대면 근위병이 한 칸 물러선다 — 아브람이 손을 내밀어 따진다
        if (reason || k >= PAIRED) { st[0] = Math.max(0, st[0] - 1); placeGuards(); pl?.playAction('push'); }
        else pl?.playAction('nod');
        r.sfx(reason || k >= PAIRED ? 'seal_contract' : 'foley_bracelet_gold');
        r.sfx('crowd_murmur');
        r.burst('glory_sparkles', STEPS, 1.4, reason ? 12 : 6);
      } else {
        // 틀렸다: 왕이 비웃고 근위병이 한 칸 다가선다. 다 다가서면 어깨를 눌러 무릎 꿇린다 (잠깐)
        r.ctx.interactions.get(wrong.id)?.act();
        st[0]++;
        if (st[0] >= GUARD_SEIZE) {
          pl?.setPose('kneel');
          st[1] = SEIZE_SECONDS;
          st[0] = GUARD_SEIZE - 1;
          r.sfx('capture_chain_bind');
          r.shake(0.14, 0.22);
          for (const a of guards) a.showBubble('anger', 1.4);
        } else {
          pl?.playAction('recoil');
          r.sfx('crowd_murmur');
          r.shake(0.08, 0.15);
        }
        placeGuards();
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
      // 데라의 고발 → 그날 아침의 대답을 옮김(5장 terah_answer) → 니므롯이 행렬 날의 아브람을 기억(2장 bow_nimrod · 흐트러진 행렬)
      const lines: Beat[] = [...accuse.lines, ...r.payoff('terah_answer'), ...r.payoff('bow_nimrod')];
      if (sloppy) lines.push(SLOPPY_REMARK as unknown as Beat);
      r.playLines(lines, () => refresh());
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
      // 마지막 말: 근위병이 양옆에서 어깨를 누른다 — 아브람은 다리를 벌리고 버텨 선다
      st[0] = GUARD_SEIZE - 1; placeGuards();
      r.player()?.setPose('brace');
      r.sfx('fx_name_proclamation');
      r.playLines(verdict.lines, () => r.choose('palace_answer', (o) => r.playLines(o.lines, () => r.playResult())));
    },
  });
}
