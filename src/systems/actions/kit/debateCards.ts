import { KitBase } from './kitBase';
import type { KitInput, KitOutcome } from './types';

export interface DebateRound {
  /** 이 라운드의 카드들 (한국어 원문) */
  cards: string[];
  /** 정답 카드 번호 */
  correct: number;
  /** 이 라운드의 물음 (한국어 원문 — 위젯의 물음 칸에 뜬다). 없으면 kit 의 label */
  prompt?: string;
  /** 물음을 하는 사람 (예: 니므롯) */
  asker?: string;
}

export interface DebateCardsConfig {
  label: string;
  rounds: DebateRound[];
}

/** 라운드마다 카드 하나 고르기 (원소 논증). 틀리면 miss 후 같은 라운드를 다시, 맞으면 다음 라운드 */
export class DebateCards extends KitBase {
  private readonly rounds: DebateRound[];
  private round = 0;
  private readonly baseLabel: string;

  constructor(cfg: DebateCardsConfig) {
    let max = 0;
    for (let i = 0; i < cfg.rounds.length; i++) max = Math.max(max, cfg.rounds[i].cards.length);
    super('cards', cfg.label, new Array<string>(max).fill(''));
    this.rounds = cfg.rounds;
    this.baseLabel = cfg.label;
    this.state.steps = cfg.rounds.length;
  }

  protected reset(): void { this.round = 0; this.load(); }

  /** 현재 라운드의 카드를 items 배열 안에 제자리로 옮긴다 (라운드가 바뀔 때만 불림) */
  private load(): void {
    const s = this.state, r = this.rounds[this.round];
    s.items.length = r.cards.length; s.selected.length = r.cards.length;
    for (let i = 0; i < r.cards.length; i++) { s.items[i] = r.cards[i]; s.selected[i] = false; }
    s.cursor = 0; s.step = this.round; s.progress = this.round / s.steps;
    s.label = r.prompt ?? this.baseLabel; s.asker = r.asker ?? '';
  }

  /** 지금 라운드의 정답 카드 번호 (테스트·안내용) */
  get correctIndex(): number { return this.rounds[Math.min(this.round, this.rounds.length - 1)].correct; }
  /** 지금 라운드 번호 (0부터) */
  get roundIndex(): number { return this.round; }

  protected step(_dt: number, input: KitInput): void {
    const s = this.state, n = s.items.length;
    if (input.move !== 0) s.cursor = (s.cursor + input.move + n) % n;
    if (input.pick >= 0 && input.pick < n) { s.cursor = input.pick; this.judge(input.pick); }
    else if (input.confirm || input.press) this.judge(s.cursor);
  }

  private judge(pick: number): void {
    const o: KitOutcome = pick === this.rounds[this.round].correct ? 'success' : 'miss';
    this.apply(o, pick);
  }

  private apply(o: KitOutcome, pick: number): void {
    const s = this.state;
    this.record(o, pick);
    if (o !== 'success') return; // 틀리면 같은 라운드에서 바로 다시
    this.round++;
    if (this.round >= this.rounds.length) { s.step = this.round; s.progress = 1; this.finish(false); } else this.load();
  }

  protected applyOutcome(o: KitOutcome): void { this.apply(o, o === 'success' ? this.rounds[this.round].correct : -1); }
}
