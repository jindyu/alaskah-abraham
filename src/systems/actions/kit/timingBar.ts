import { KitBase } from './kitBase';
import type { KitInput, KitOutcome } from './types';

export interface TimingBarConfig {
  label: string;
  /** 성공해야 하는 횟수 (끌질 몇 번 등) */
  steps: number;
  zoneStart?: number; zoneEnd?: number;
  /** 표식이 한 번 왕복하는 데 걸리는 초 (oneWay 면 0→1 한 번에 걸리는 초) */
  period?: number;
  /** 이만큼 빗나가면 구간을 조금 넓혀 준다 (막히지 않게) */
  assistAfter?: number;
  /**
   * 판정 뒤 표식이 처음(0)으로 돌아가 이만큼(초) 쉬었다가 다시 움직인다 — 한 번의 왕복에 한 번만 칠 수 있다
   * (벽돌 하나를 놓고 다음 벽돌을 드는 사이). 쉬는 동안의 누름은 판정하지 않는다. 없으면 표식이 멈추지 않고 이어 움직인다 (예전 동작)
   */
  settle?: number;
  /**
   * 한 방향 표식: 0→1 로 차오르다(익음·달굼) 1 에 닿을 때까지 누르지 않으면 지나쳐 miss(탐·갈라짐) 후 처음부터.
   * 늘 settle 동작을 함께 쓴다 (기본 0.3초)
   */
  oneWay?: boolean;
}

/**
 * 왕복하는 표식을 금빛 구간에서 멈추기. press → 구간 안이면 success, 밖이면 miss(곧바로 다시 시도).
 * oneWay 면 차오르는 표식을 금빛에서 멈추기 (1 까지 두면 지나쳐 miss). 프레임당 할당 없음.
 */
export class TimingBar extends KitBase {
  private t = 0;
  private successes = 0;
  private wait = 0;
  private readonly period: number;
  private readonly assistAfter: number;
  private z0: number; private z1: number;
  private settle: number;
  private readonly restart: boolean;
  private readonly oneWay: boolean;

  constructor(cfg: TimingBarConfig) {
    super('timing', cfg.label);
    this.state.steps = cfg.steps;
    this.z0 = cfg.zoneStart ?? 0.4; this.z1 = cfg.zoneEnd ?? 0.6;
    this.period = cfg.period ?? 1.4;
    this.assistAfter = cfg.assistAfter ?? 3;
    this.oneWay = cfg.oneWay ?? false;
    this.restart = this.oneWay || cfg.settle !== undefined;
    this.settle = cfg.settle ?? (this.oneWay ? 0.3 : 0);
  }

  /** 판정 뒤 쉬는 초를 바꾼다 (탑이 높아질수록 벽돌을 올리는 데 오래 걸린다 등). settle 을 쓰는 kit 에서만 뜻이 있다 */
  setSettle(sec: number): void { this.settle = Math.max(0, sec); }

  /** 판정 뒤 쉬는 중 (표식이 처음에 멈춰 있다) */
  get settling(): boolean { return this.wait > 0; }

  /** 금빛 구간을 바꾼다 (처음 구간도 — 다시 시작·이어하기도 이 구간으로). 3장: 고른 깊이에 따라 */
  setZone(start: number, end: number): void {
    this.z0 = start; this.z1 = end;
    this.state.zoneStart = start; this.state.zoneEnd = end;
  }

  /** 이룬 것이 무너졌다 (1장: 기운 탑의 윗단이 무너짐) — 성공 수를 n 만큼 되돌려 그만큼 더 해야 끝난다. 판정 피드백 안에서 불러도 된다 */
  setback(n = 1): void {
    const s = this.state;
    this.successes = Math.max(0, this.successes - Math.max(0, n));
    s.step = this.successes; s.progress = this.successes / s.steps;
  }

  /** 지금까지 이룬 성공 수 */
  get successCount(): number { return this.successes; }

  protected reset(): void {
    this.t = 0; this.successes = 0; this.wait = 0;
    this.state.zoneStart = this.z0; this.state.zoneEnd = this.z1; this.state.marker = 0;
  }

  protected step(dt: number, input: KitInput): void {
    const s = this.state;
    if (this.wait > 0) { this.wait -= dt; s.marker = 0; return; }
    this.t += dt / this.period;
    if (this.oneWay) {
      s.marker = Math.min(1, this.t);
      if (input.press) { this.judge(s.marker >= s.zoneStart && s.marker <= s.zoneEnd ? 'success' : 'miss'); return; }
      if (this.t >= 1) this.judge('miss'); // 지나쳤다 (탐·갈라짐)
      return;
    }
    const ph = this.t - Math.floor(this.t);              // 0~1 톱니
    s.marker = ph < 0.5 ? ph * 2 : (1 - ph) * 2;         // 0→1→0 왕복
    if (input.press) this.judge(s.marker >= s.zoneStart && s.marker <= s.zoneEnd ? 'success' : 'miss');
  }

  private judge(o: KitOutcome): void {
    const s = this.state;
    this.record(o, this.outN);
    if (this.restart) { this.t = 0; this.wait = this.settle; s.marker = 0; }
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
