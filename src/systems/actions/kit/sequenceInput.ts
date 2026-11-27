import { KitBase } from './kitBase';
import type { KitInput, KitOutcome } from './types';

export interface SequenceConfig {
  label: string;
  /** 눌러야 할 항목 번호의 순서 (items 의 인덱스). 같은 번호가 반복돼도 된다 (말뚝 박기: [0,0,0]) */
  order: number[];
  /** 화면에 보이는 단어들 (한국어 원문) — 비워 두면 order 길이만큼 단어 없이 진행 점만 */
  items?: string[];
  /** true 면 틀리면 처음부터, false 면 그 자리에서 다시 (기본) */
  restartOnMiss?: boolean;
}

/** 정해진 순서로 연속 입력 (네 동사, 말뚝). input.pick(항목 번호) 또는 항목이 없으면 input.press */
export class SequenceInput extends KitBase {
  private readonly order: number[];
  private readonly restartOnMiss: boolean;

  constructor(cfg: SequenceConfig) {
    super('sequence', cfg.label, cfg.items ?? []);
    this.order = cfg.order;
    this.restartOnMiss = cfg.restartOnMiss ?? false;
    this.state.steps = cfg.order.length;
  }

  protected reset(): void { this.state.cursor = 0; }

  protected step(_dt: number, input: KitInput): void {
    const got = input.pick >= 0 ? input.pick : input.press ? this.order[this.state.cursor] : -1;
    if (got >= 0) this.judge(got === this.order[this.state.cursor] ? 'success' : 'miss');
  }

  private judge(o: KitOutcome): void {
    const s = this.state;
    this.record(o, s.cursor);
    if (o === 'success') {
      const at = this.order[s.cursor];
      if (at < s.selected.length) s.selected[at] = true;
      s.cursor++; s.step = s.cursor; s.progress = s.cursor / s.steps;
      if (s.cursor >= s.steps) this.finish(false);
    } else if (this.restartOnMiss) {
      s.cursor = 0; s.step = 0; s.progress = 0;
      for (let i = 0; i < s.selected.length; i++) s.selected[i] = false;
    }
  }

  protected applyOutcome(o: KitOutcome): void { this.judge(o); }
}
