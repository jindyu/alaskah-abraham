import { KitBase } from './kitBase';
import type { KitInput, KitOutcome } from './types';

export interface RhythmConfig {
  label: string;
  /** 박자 모양: false = 짧게, true = 길게 (불씨: [짧게, 짧게, 짧게, 길게]) */
  pattern: boolean[];
  /** 짧게: 이 초 안에 떼야 한다. 기본 0.4 */
  shortMax?: number;
  /** 길게: 이만큼 누르고 있으면 된다. 기본 0.75 */
  longMin?: number;
  /** 앞 박자를 뗀 뒤 다음을 누르기까지 이 초를 넘기면 박자가 어긋남. 기본 1.4 */
  maxGap?: number;
  /** 이만큼 어긋나면 기준을 느슨하게 (막히지 않게). 기본 3 */
  assistAfter?: number;
}

/**
 * 짧게·길게 누르는 박자 (10장 불씨 살리기 — 「짧게 3번, 길게 1번, 박자 어긋나면 처음부터」).
 * 짧은 박자는 shortMax 안에 떼면 성공, 너무 오래 누르면 miss. 긴 박자는 longMin 만큼 누르면 (떼기 전에) 곧바로 성공, 일찍 떼면 miss.
 * 박자 사이가 maxGap 을 넘기면 miss. miss 는 늘 처음부터. 프레임당 할당 없음.
 * state: cursor = 지금 박자, selected[i] = 맞춘 박자, marker = 지금 누르는 길이(긴 박자 기준 0~1), longs = 박자 모양.
 */
export class RhythmInput extends KitBase {
  private readonly pattern: boolean[];
  private shortMax: number;
  private readonly longMin: number;
  private maxGap: number;
  private readonly assistAfter: number;
  private holding = false;
  private holdT = 0;
  private gapT = 0;

  constructor(cfg: RhythmConfig) {
    super('rhythm', cfg.label, cfg.pattern.map(() => ''));
    this.pattern = cfg.pattern;
    this.shortMax = cfg.shortMax ?? 0.4;
    this.longMin = cfg.longMin ?? 0.75;
    this.maxGap = cfg.maxGap ?? 1.4;
    this.assistAfter = cfg.assistAfter ?? 3;
    this.state.steps = cfg.pattern.length;
    for (let i = 0; i < cfg.pattern.length; i++) this.state.longs.push(cfg.pattern[i]);
  }

  protected reset(): void { this.restart(); }

  private restart(): void {
    const s = this.state;
    s.cursor = 0; s.step = 0; s.progress = 0; s.marker = 0;
    for (let i = 0; i < s.selected.length; i++) s.selected[i] = false;
    this.holding = false; this.holdT = 0; this.gapT = 0;
  }

  protected step(dt: number, input: KitInput): void {
    const s = this.state;
    const long = this.pattern[s.cursor];
    if (input.press && !this.holding) { this.holding = true; this.holdT = 0; }
    if (this.holding) {
      if (input.held || input.press) this.holdT += dt;
      s.marker = Math.min(1, this.holdT / this.longMin);
      if (long && this.holdT >= this.longMin) { this.holding = false; this.judge('success'); return; }
      if (!long && this.holdT > this.shortMax && !input.release) { this.holding = false; this.judge('miss'); return; }
      if (input.release || !input.held) {
        this.holding = false;
        this.judge(long ? 'miss' : 'success');
      }
      return;
    }
    s.marker = 0;
    if (s.cursor > 0) {
      this.gapT += dt;
      if (this.gapT > this.maxGap) this.judge('miss');
    }
  }

  private judge(o: KitOutcome): void {
    const s = this.state;
    this.record(o, s.cursor);
    this.gapT = 0; this.holdT = 0; s.marker = 0;
    if (o !== 'success') {
      if (this.misses >= this.assistAfter) { this.shortMax = Math.max(this.shortMax, 0.6); this.maxGap = Math.max(this.maxGap, 2.4); }
      this.restart();
      return;
    }
    s.selected[s.cursor] = true;
    s.cursor++; s.step = s.cursor; s.progress = s.cursor / s.steps;
    if (s.cursor >= s.steps) this.finish(false);
  }

  protected applyOutcome(o: KitOutcome): void { this.judge(o); }
}
