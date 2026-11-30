import { KitBase } from './kitBase';
import type { KitInput, KitOutcome } from './types';

/**
 * 움직이는 대상의 길 (정해진 사인 곡선 — 재생·검증이 같다). center(t) = c0 + drift·t + a1·sin(r1·t + p1) + a2·sin(r2·t + p2)
 * (0~1, 구간 반폭만큼 안쪽으로 잘림)
 */
export interface TrackPath {
  c0: number;
  drift?: number;
  a1?: number; r1?: number; p1?: number;
  a2?: number; r2?: number; p2?: number;
}

export interface TrackBandConfig {
  label: string;
  /** 대상 위에 머물러야 하는 초 (모두 합해서) */
  need: number;
  /** 대상(금빛 구간)의 폭 (0~1) */
  width?: number;
  /** 누르는 동안 시선이 오르는 · 떼면 내려가는 빠르기 (초당 0~1) */
  rise?: number; fall?: number;
  path: TrackPath;
  /** 대상에서 이만큼(초) 내리 벗어나 있으면 놓친다 (miss) — 모은 시간을 조금 잃는다 */
  loseAfter?: number;
  /** 놓쳤을 때 잃는 모은 시간 비율 (0~1) */
  loss?: number;
  /** 이만큼 놓친 뒤에는 대상을 넓혀 준다 (막히지 않게) */
  assistAfter?: number;
  /** 시선의 처음 자리 (0~1) */
  start?: number;
}

/**
 * 움직이는 대상을 시선으로 따라가기 (4장 해·달·별 바라보기 — 하늘을 가로지르는 빛을 놓치지 않고 지켜본다).
 * 누르면 시선(marker)이 오르고 떼면 내려간다 — 대상(zoneStart~zoneEnd)이 정해진 길을 따라 움직인다.
 * 대상 위에 머문 시간이 need 만큼 모이면 success. 대상에서 loseAfter 초 내리 벗어나면 miss (빛을 놓침): 모은 시간의 loss 만큼 잃고
 * 놓친 시간은 0 으로 — 곧바로 다시 따라간다 (3초 안 재시도). 위젯은 'keep' 모양(움직이는 금빛 구간과 시선 막대)을 그대로 쓴다.
 * state: marker = 시선, zoneStart/zoneEnd = 대상, progress = 모은 시간 비율. 프레임당 할당 없음.
 */
export class TrackBand extends KitBase {
  private readonly need: number;
  private readonly rise: number;
  private readonly fall: number;
  private readonly loseAfter: number;
  private readonly loss: number;
  private readonly assistAfter: number;
  private readonly start0: number;
  private readonly p: Required<TrackPath>;
  private half: number;
  private readonly half0: number;
  private banked = 0;
  private off = 0;
  /** 대상의 시계 (초) — 장 논리가 대상 메시를 같은 길에 둘 때 쓴다 */
  time = 0;
  /** 지금 대상 위인가 */
  onTarget = false;
  /** 지금 대상의 가운데 (0~1) */
  center = 0.5;

  constructor(cfg: TrackBandConfig) {
    super('keep', cfg.label);
    this.need = Math.max(0.1, cfg.need);
    this.half0 = Math.max(0.04, (cfg.width ?? 0.22) / 2);
    this.half = this.half0;
    this.rise = cfg.rise ?? 0.6;
    this.fall = cfg.fall ?? 0.45;
    this.loseAfter = cfg.loseAfter ?? 1.2;
    this.loss = cfg.loss ?? 0.3;
    this.assistAfter = cfg.assistAfter ?? 2;
    this.start0 = cfg.start ?? 0.15;
    const q = cfg.path;
    this.p = { c0: q.c0, drift: q.drift ?? 0, a1: q.a1 ?? 0, r1: q.r1 ?? 0, p1: q.p1 ?? 0, a2: q.a2 ?? 0, r2: q.r2 ?? 0, p2: q.p2 ?? 0 };
  }

  /** t 초에서 대상의 가운데 (0~1) — 순수 (장 논리·테스트가 같은 길을 그린다) */
  centerAt(t: number): number {
    const q = this.p;
    const c = q.c0 + q.drift * t + q.a1 * Math.sin(q.r1 * t + q.p1) + q.a2 * Math.sin(q.r2 * t + q.p2);
    return Math.max(this.half, Math.min(1 - this.half, c));
  }

  /** 모은 시간 (초) */
  get bankedSeconds(): number { return this.banked; }

  protected reset(): void {
    this.banked = 0; this.off = 0; this.time = 0; this.onTarget = false; this.half = this.half0;
    const s = this.state;
    s.marker = this.start0; s.progress = 0;
    s.zoneStart = 0; s.zoneEnd = 0;
    this.place();
  }

  private place(): void {
    const s = this.state;
    // 밖(조작 돕기)에서 구간을 넓혔으면 그 폭을 지킨다 — 대상만 길을 따라 옮긴다
    const h = Math.max(this.half, Math.min(0.3, (s.zoneEnd - s.zoneStart) / 2));
    this.center = this.centerAt(this.time);
    s.zoneStart = Math.max(0, this.center - h); s.zoneEnd = Math.min(1, this.center + h);
  }

  protected step(dt: number, input: KitInput): void {
    const s = this.state;
    this.time += dt;
    this.place();
    s.marker = Math.max(0, Math.min(1, s.marker + (input.held ? this.rise : -this.fall) * dt));
    this.onTarget = s.marker >= s.zoneStart && s.marker <= s.zoneEnd;
    if (this.onTarget) {
      this.off = 0;
      this.banked += dt;
      s.progress = Math.min(1, this.banked / this.need);
      if (this.banked >= this.need) this.judge('success');
      return;
    }
    // 처음 대상을 찾기 전(모은 것이 없을 때)은 놓침으로 치지 않는다
    if (this.banked <= 0) return;
    this.off += dt;
    if (this.off >= this.loseAfter) this.judge('miss');
  }

  private judge(o: KitOutcome): void {
    const s = this.state;
    this.record(o, this.outN);
    if (o === 'success') { this.banked = this.need; s.progress = 1; this.finish(false); return; }
    this.off = 0;
    this.banked = Math.max(0, this.banked - this.need * this.loss);
    s.progress = this.banked / this.need;
    if (this.misses >= this.assistAfter && this.half < 0.2) { this.half = Math.min(0.2, this.half + 0.04); s.zoneStart = s.zoneEnd = 0; this.place(); }
  }

  protected applyOutcome(o: KitOutcome): void { this.judge(o); }
}
