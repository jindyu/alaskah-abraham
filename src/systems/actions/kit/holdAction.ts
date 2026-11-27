import { KitBase } from './kitBase';
import type { KitInput, KitOutcome } from './types';

export interface HoldActionConfig {
  label: string;
  /** 가득 차는 데 걸리는 초 */
  duration?: number;
  /** 손을 떼면 줄어드는 속도(초당 0~1). 0 이면 그대로 */
  decay?: number;
  /** true 면 도중에 놓을 때(진행 ≥ 0.15) miss 로 기록하고 처음부터 */
  resetOnRelease?: boolean;
}

/** 길게 누르는 동안 채워지는 행동 (기도, 불 피우기, 바라보기) */
export class HoldAction extends KitBase {
  private readonly duration: number;
  private readonly decay: number;
  private readonly resetOnRelease: boolean;

  constructor(cfg: HoldActionConfig) {
    super('hold', cfg.label);
    this.duration = cfg.duration ?? 2;
    this.decay = cfg.decay ?? 0.5;
    this.resetOnRelease = cfg.resetOnRelease ?? false;
  }

  protected reset(): void { /* progress 는 base.start 가 0 으로 */ }

  protected step(dt: number, input: KitInput): void {
    const s = this.state;
    if (input.held) {
      s.progress = Math.min(1, s.progress + dt / this.duration);
      if (s.progress >= 1) { this.record('success', 0); this.finish(false); }
    } else {
      if (this.resetOnRelease && input.release && s.progress >= 0.15) { this.record('miss', this.outN); s.progress = 0; return; }
      if (this.decay > 0 && s.progress > 0) s.progress = Math.max(0, s.progress - this.decay * dt);
    }
  }

  protected applyOutcome(o: KitOutcome): void {
    if (o === 'success') { this.state.progress = 1; this.record('success', 0); this.finish(false); } else this.record('miss', this.outN);
  }
}
