import { KitBase } from './kitBase';
import type { KitInput, KitOutcome } from './types';

export interface KeepBandConfig {
  label: string;
  /** 금빛 구간 안에 머물러야 하는 초 (모두 합해서) */
  need: number;
  /** 누르는 동안 오르는 속도 · 손을 떼면 내려가는 속도 (초당 0~1) */
  rise?: number; fall?: number;
  zoneStart?: number; zoneEnd?: number;
  /** 바람·떨림: 게이지를 저절로 밀고 당기는 세기 (초당). 정해진 사인 곡선이라 재생·검증이 같다. 0 이면 없음 */
  gust?: number;
  /** 바람이 한 번 오가는 빠르기 (rad/s) */
  gustRate?: number;
  /** 넘쳤을 때(게이지 1) 잃는 모은 시간 비율 (0~1). 기본 0.35 */
  overLoss?: number;
  /** 이만큼 넘친 뒤에는 구간을 넓혀 준다 (막히지 않게). 기본 2 */
  assistAfter?: number;
  /**
   * 톡톡 누르기: 있으면 길게 누르기 대신 누를 때마다 게이지를 이만큼 밀어 올린다 (풀무질·줄 당기기 — 손을 번갈아).
   * 길게 누르고 있어도 더 오르지 않는다. 없으면 누르는 동안 rise 로 오른다
   */
  tap?: number;
}

/**
 * 게이지를 금빛 구간 안에 지키기 (불 지피기·가마 달구기·떨리는 손 버티기): 누르면 오르고 떼면 내려간다.
 * 구간 안에 머문 시간이 need 만큼 모이면 success. 끝까지(1) 넘치면 miss — 불길이 치솟거나 그릇이 기운다:
 * 게이지는 0.25 로 떨어지고 모은 시간의 overLoss 만큼을 잃는다 (막히지 않게, 3초 안에 다시 구간으로 돌아올 수 있다).
 * state: marker = 게이지, progress = 모은 시간 비율, zoneStart/zoneEnd = 금빛 구간. 프레임당 할당 없음.
 */
export class KeepBand extends KitBase {
  private readonly need: number;
  private readonly rise: number;
  private readonly fall: number;
  private readonly z0: number; private readonly z1: number;
  private readonly gust: number;
  private readonly gustRate: number;
  private readonly overLoss: number;
  private readonly assistAfter: number;
  private readonly tap: number;
  private banked = 0;
  private ph = 0;
  /** 지금 금빛 구간 안인가 (장 논리가 연속 효과에 쓴다) */
  inBand = false;

  constructor(cfg: KeepBandConfig) {
    super('keep', cfg.label);
    this.need = Math.max(0.1, cfg.need);
    this.rise = cfg.rise ?? 0.55;
    this.fall = cfg.fall ?? 0.35;
    this.z0 = cfg.zoneStart ?? 0.45; this.z1 = cfg.zoneEnd ?? 0.75;
    this.gust = cfg.gust ?? 0;
    this.gustRate = cfg.gustRate ?? 2.1;
    this.overLoss = cfg.overLoss ?? 0.35;
    this.assistAfter = cfg.assistAfter ?? 2;
    this.tap = cfg.tap ?? 0;
  }

  /**
   * 게이지를 한 번 확 민다 (0장: 기름이 떨어져 불길이 솟음). v 만큼 더하고(음수면 끌어내림) 0~1 로 자른다 — 넘침 판정은 다음 틱.
   * 판정을 기록하지 않는다 (이어하기는 결과만)
   */
  kick(v: number): void {
    if (!this.running || this.done) return;
    this.state.marker = Math.max(0, Math.min(0.999, this.state.marker + v));
  }

  /** 톡톡 누르기 방식인가 (위젯 안내·풀이가 다르다) */
  get tapping(): boolean { return this.tap > 0; }

  protected reset(): void {
    this.banked = 0; this.ph = 0; this.inBand = false;
    const s = this.state;
    s.tap = this.tap > 0;
    s.zoneStart = this.z0; s.zoneEnd = this.z1; s.marker = 0; s.progress = 0;
  }

  protected step(dt: number, input: KitInput): void {
    const s = this.state;
    this.ph += dt * this.gustRate;
    let v = this.tap > 0 ? -this.fall : input.held ? this.rise : -this.fall;
    // 바람: 두 사인을 겹쳐 고르지 않게 (정해진 값 — 재생이 같다)
    if (this.gust > 0) v += this.gust * (0.65 * Math.sin(this.ph) + 0.35 * Math.sin(this.ph * 2.7 + 1.3));
    const next = s.marker + v * dt + (this.tap > 0 && input.press ? this.tap : 0);
    if (next >= 1) { s.marker = 1; this.judge('miss'); return; }
    s.marker = Math.max(0, next);
    this.inBand = s.marker >= s.zoneStart && s.marker <= s.zoneEnd;
    if (this.inBand) {
      this.banked += dt;
      s.progress = Math.min(1, this.banked / this.need);
      if (this.banked >= this.need) this.judge('success');
    }
  }

  private judge(o: KitOutcome): void {
    const s = this.state;
    this.record(o, this.outN);
    if (o === 'success') { this.banked = this.need; s.progress = 1; this.finish(false); return; }
    this.inBand = false;
    s.marker = 0.25;
    this.banked = Math.max(0, this.banked - this.need * this.overLoss);
    s.progress = this.banked / this.need;
    if (this.misses >= this.assistAfter && s.zoneEnd - s.zoneStart < 0.45) {
      s.zoneStart = Math.max(0.05, s.zoneStart - 0.05); s.zoneEnd = Math.min(0.95, s.zoneEnd + 0.05);
    }
  }

  protected applyOutcome(o: KitOutcome): void { this.judge(o); }
}
