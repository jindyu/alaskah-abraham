import { KitBase } from './kitBase';
import type { KitInput, KitOutcome } from './types';

export interface TimingBarConfig {
  label: string;
  /** 성공해야 하는 횟수 (끌질 몇 번 등) */
  steps: number;
  zoneStart?: number; zoneEnd?: number;
  /** 표식이 한 번 왕복하는 데 걸리는 초 */
  period?: number;
  /** 이만큼 빗나가면 구간을 조금 넓혀 준다 (막히지 않게) */
  assistAfter?: number;
}

/** 왕복하는 표식을 금빛 구간에서 멈추기. press → 구간 안이면 success, 밖이면 miss(곧바로 다시 시도) */
export class TimingBar extends KitBase {
  private t = 0;
  private successes = 0;
  private readonly period: number;
  private readonly assistAfter: number;
  private readonly z0: number; private readonly z1: number;

  constructor(cfg: TimingBarConfig) {
    super('timing', cfg.label);
    this.state.steps = cfg.steps;
    this.z0 = cfg.zoneStart ?? 0.4; this.z1 = cfg.zoneEnd ?? 0.6;
    this.period = cfg.period ?? 1.4;
    this.assistAfter = cfg.assistAfter ?? 3;
  }

  protected reset(): void {
    this.t = 0; this.successes = 0;
    this.state.zoneStart = this.z0; this.state.zoneEnd = this.z1; this.state.marker = 0;
  }

  protected step(dt: number, input: KitInput): void {
    const s = this.state;
    this.t += dt / this.period;
    const ph = this.t - Math.floor(this.t);              // 0~1 톱니
    s.marker = ph < 0.5 ? ph * 2 : (1 - ph) * 2;         // 0→1→0 왕복
    if (input.press) this.judge(s.marker >= s.zoneStart && s.marker <= s.zoneEnd ? 'success' : 'miss');
  }

  private judge(o: KitOutcome): void {
    const s = this.state;
    this.record(o, this.outN);
    if (o === 'success') {
      this.successes++; s.step = this.successes; s.progress = this.successes / s.steps;
      if (this.successes >= s.steps) this.finish(false);
    } else if (this.misses >= this.assistAfter && s.zoneEnd - s.zoneStart < 0.5) {
      const c = (s.zoneStart + s.zoneEnd) / 2;           // 구간 가운데는 그대로 두고 넓힘
      s.zoneStart = Math.max(0, c - 0.25); s.zoneEnd = Math.min(1, c + 0.25);
    }
  }

  protected applyOutcome(o: KitOutcome): void { this.judge(o); }
}
