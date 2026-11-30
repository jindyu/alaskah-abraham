import { KitBase } from './kitBase';
import type { KitInput, KitOutcome } from './types';

export interface ChargeSwingConfig {
  label: string;
  steps: number;
  zoneStart?: number; zoneEnd?: number;
  /** 0→1 까지 차는 데 걸리는 초 */
  fillTime?: number;
  assistAfter?: number;
  /**
   * 판정 뒤 이만큼(초) 다시 들어 올리는 동안은 채워지지 않는다 (도끼처럼 무거운 것 — 휘두른 뒤 곧바로 다시 휘두를 수 없다).
   * 그동안 누르고 있던 손은 그대로 이어진다 (다 들어 올린 뒤부터 찬다). 없으면 0 (예전 동작)
   */
  settle?: number;
}

/** 길게 눌러 게이지를 채우고 놓을 때 구간 안이면 success (도끼 휘두르기). 놓았는데 밖이면 miss 후 게이지가 비워지고 다시 */
export class ChargeSwing extends KitBase {
  private successes = 0;
  private readonly fillTime: number;
  private readonly assistAfter: number;
  private readonly z0: number; private readonly z1: number;
  private settle: number;
  private wait = 0;
  /** 마지막으로 놓았을 때의 게이지 (0~1) — 판정 피드백 안에서 너무 약했는지·셌는지 가른다 */
  released = 0;

  /** 판정 뒤 다시 들어 올리는 초를 바꾼다 (판정 피드백 안에서 부르면 이번 쉼에 바로 적용 — 너무 세게 쳐 도끼가 박혔을 때 등) */
  setSettle(sec: number): void { this.settle = Math.max(0, sec); }

  /** 판정 뒤 다시 들어 올리는 중 */
  get settling(): boolean { return this.wait > 0; }

  /** 다음 판정의 금빛 구간을 바꾼다 (신상마다 다른 세기 등 — 장 논리가 판정 피드백에서 부른다) */
  setZone(start: number, end: number): void { this.state.zoneStart = start; this.state.zoneEnd = end; }

  constructor(cfg: ChargeSwingConfig) {
    super('charge', cfg.label);
    this.state.steps = cfg.steps;
    this.z0 = cfg.zoneStart ?? 0.7; this.z1 = cfg.zoneEnd ?? 0.9;
    this.fillTime = cfg.fillTime ?? 1.2;
    this.assistAfter = cfg.assistAfter ?? 3;
    this.settle = cfg.settle ?? 0;
  }

  protected reset(): void {
    this.successes = 0; this.wait = 0;
    this.state.zoneStart = this.z0; this.state.zoneEnd = this.z1; this.state.progress = 0; this.state.marker = 0;
  }

  protected step(dt: number, input: KitInput): void {
    const s = this.state;
    if (this.wait > 0) { this.wait -= dt; s.progress = 0; s.marker = 0; return; }
    if (input.held) s.progress = Math.min(1, s.progress + dt / this.fillTime);
    s.marker = s.progress;
    if (input.release && s.progress > 0.05) this.judge(s.progress >= s.zoneStart && s.progress <= s.zoneEnd ? 'success' : 'miss');
    else if (!input.held && s.progress > 0) s.progress = Math.max(0, s.progress - dt * 2); // 짧게 눌렀다 놓으면 가라앉음
  }

  private judge(o: KitOutcome): void {
    const s = this.state;
    this.released = s.progress;
    this.record(o, this.outN);
    if (o === 'success') {
      this.successes++; s.step = this.successes;
      if (this.successes >= s.steps) { this.finish(false); return; }
    } else if (this.misses >= this.assistAfter && s.zoneEnd - s.zoneStart < 0.35) {
      s.zoneStart = Math.max(0, s.zoneStart - 0.08); s.zoneEnd = Math.min(1, s.zoneEnd + 0.08);
    }
    s.progress = 0; s.marker = 0;
    this.wait = this.settle;
  }

  protected applyOutcome(o: KitOutcome): void {
    // 재생: 놓은 세기는 기록하지 않는다 — 성공은 구간 가운데, 빗맞음은 약하게 친 것으로
    this.state.progress = o === 'success' ? (this.state.zoneStart + this.state.zoneEnd) / 2 : 0.1;
    this.judge(o);
  }
}
