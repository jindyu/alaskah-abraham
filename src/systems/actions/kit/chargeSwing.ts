import { KitBase } from './kitBase';
import type { KitInput, KitOutcome } from './types';

export interface ChargeSwingConfig {
  label: string;
  steps: number;
  zoneStart?: number; zoneEnd?: number;
  /** 0→1 까지 차는 데 걸리는 초 */
  fillTime?: number;
  assistAfter?: number;
}

/** 길게 눌러 게이지를 채우고 놓을 때 구간 안이면 success (도끼 휘두르기). 놓았는데 밖이면 miss 후 게이지가 비워지고 다시 */
export class ChargeSwing extends KitBase {
  private successes = 0;
  private readonly fillTime: number;
  private readonly assistAfter: number;
  private readonly z0: number; private readonly z1: number;

  constructor(cfg: ChargeSwingConfig) {
    super('charge', cfg.label);
    this.state.steps = cfg.steps;
    this.z0 = cfg.zoneStart ?? 0.7; this.z1 = cfg.zoneEnd ?? 0.9;
    this.fillTime = cfg.fillTime ?? 1.2;
    this.assistAfter = cfg.assistAfter ?? 3;
  }

  protected reset(): void {
    this.successes = 0;
    this.state.zoneStart = this.z0; this.state.zoneEnd = this.z1; this.state.progress = 0; this.state.marker = 0;
  }

  protected step(dt: number, input: KitInput): void {
    const s = this.state;
    if (input.held) s.progress = Math.min(1, s.progress + dt / this.fillTime);
    s.marker = s.progress;
    if (input.release && s.progress > 0.05) this.judge(s.progress >= s.zoneStart && s.progress <= s.zoneEnd ? 'success' : 'miss');
    else if (!input.held && s.progress > 0) s.progress = Math.max(0, s.progress - dt * 2); // 짧게 눌렀다 놓으면 가라앉음
  }

  private judge(o: KitOutcome): void {
    const s = this.state;
    this.record(o, this.outN);
    if (o === 'success') {
      this.successes++; s.step = this.successes;
      if (this.successes >= s.steps) { this.finish(false); return; }
    } else if (this.misses >= this.assistAfter && s.zoneEnd - s.zoneStart < 0.35) {
      s.zoneStart = Math.max(0, s.zoneStart - 0.08); s.zoneEnd = Math.min(1, s.zoneEnd + 0.08);
    }
    s.progress = 0; s.marker = 0;
  }

  protected applyOutcome(o: KitOutcome): void { this.judge(o); }
}
