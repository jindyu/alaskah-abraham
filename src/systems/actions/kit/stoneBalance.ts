import { KitBase } from './kitBase';
import type { KitInput, KitOutcome } from './types';

/** 돌무지 (여러 kit 가 함께 쓰는 쌓인 돌 수) */
export interface Cairn { placed: number; readonly total: number }

export interface StoneBalanceConfig {
  /** 흔들리는 돌을 얹을 때의 안내 (한국어 원문) */
  label: string;
  /** 떨어진 돌을 다시 들어 올릴 때의 안내 (한국어 원문) */
  liftLabel: string;
  cairn: Cairn;
  /** 이 높이(쌓인 돌 수)부터는 빗맞으면 맨 위 돌도 함께 굴러떨어진다. 기본 3 */
  knockFrom?: number;
  /** 다시 들어 올리는 데 걸리는 초. 기본 0.8 */
  liftSeconds?: number;
  /** 처음 돌을 돌무지 위로 들어 올릴 때의 안내 (있으면 kit 가 들어 올리기부터 시작 — 높을수록 오래 걸린다) */
  heaveLabel?: string;
}

/**
 * 돌 하나를 돌무지에 얹기 (9장 대표 조작). 두 팔에 든 돌이 돌무지 위에서 흔들린다(marker 왕복 + 떨림) —
 * 금빛(돌이 자리에 맞는 순간)에 E 를 누르면 돌이 맞물린다. 높을수록 빨리 흔들리고 금빛이 좁다.
 * 빗맞으면 돌이 미끄러져 무덤 발치로 굴러떨어지고, 돌무지가 셋 이상이면 맨 위 돌도 함께 떨어진다 (얹을 돌이 하나 늘어난다).
 * 돌은 먼저 길게 눌러 돌무지 위로 들어 올린다(heaveLabel — 높을수록 무겁다). 떨어진 돌은 길게 눌러 다시 들어 올린 뒤(hold) 다시 얹는다 — 3초 안에 다시. 이 kit 의 돌을 다 얹으면 끝.
 * 판정 기록: success = 돌 하나 맞물림(index = 그 돌의 자리), miss = 미끄러짐(index = 함께 떨어진 맨 위 돌의 자리, 없으면 -1).
 * 이어하기 재생은 같은 순서로 cairn.placed 를 되살린다. 프레임당 할당 없음.
 */
export class StoneBalance extends KitBase {
  private readonly c: StoneBalanceConfig;
  /** 이 kit 에서 아직 얹을 돌 수 */
  private need = 1;
  private t = 0;
  private wait = 0;
  private lifting = false;
  /** 지금 들어 올리는 데 걸리는 초 */
  private liftDur = 0.8;
  /** 직전 빗맞음에 맨 위 돌이 함께 떨어졌나 (피드백에서 읽는다) */
  knocked = false;

  constructor(cfg: StoneBalanceConfig) {
    super('timing', cfg.label);
    this.c = cfg;
    this.state.steps = 1;
  }

  /** 판정 뒤 돌을 고쳐 드는 중 (누름을 판정하지 않는다) */
  get settling(): boolean { return this.wait > 0; }
  /** 떨어진 돌을 다시 들어 올리는 중 */
  get isLifting(): boolean { return this.lifting; }
  /** 아직 얹을 돌 수 (떨어진 맨 위 돌 포함) */
  get remaining(): number { return this.need; }

  protected reset(): void {
    this.need = 1; this.t = 0; this.wait = 0.2; this.lifting = false; this.knocked = false;
    this.toSway();
    if (this.c.heaveLabel) this.toLift(this.c.heaveLabel, 0.9 + 0.12 * this.c.cairn.placed);
  }

  private zone(): void {
    const s = this.state, h = this.c.cairn.placed;
    let w = Math.max(0.14, 0.3 - 0.025 * h);
    if (this.misses >= 3) w = Math.max(w, 0.36);
    s.zoneStart = 0.5 - w / 2; s.zoneEnd = 0.5 + w / 2;
  }

  private toLift(label: string, dur: number): void {
    const s = this.state;
    this.lifting = true; this.liftDur = dur;
    s.kind = 'hold'; s.label = label; s.progress = 0; s.marker = 0;
  }

  private toSway(): void {
    const s = this.state;
    this.lifting = false;
    s.kind = 'timing'; s.label = this.c.label;
    s.progress = 0; s.marker = 0; this.t = 0;
    this.zone();
  }

  protected step(dt: number, input: KitInput): void {
    const s = this.state;
    if (this.wait > 0) { this.wait -= dt; s.marker = 0; return; }
    if (this.lifting) {
      // 떨어진 돌을 다시 들어 올린다 (길게 누르기 — 떼면 천천히 내려앉음)
      if (input.held) s.progress = Math.min(1, s.progress + dt / this.liftDur);
      else if (s.progress > 0) s.progress = Math.max(0, s.progress - dt * 0.8);
      if (s.progress >= 1) { this.toSway(); this.wait = 0.25; }
      return;
    }
    const h = this.c.cairn.placed;
    const period = Math.max(0.75, 1.25 - 0.06 * h);
    this.t += dt / period;
    const ph = this.t - Math.floor(this.t);
    // 0→1→0 왕복에 떨리는 손(높을수록 크게)을 더한다
    const tremble = (0.012 + 0.006 * h) * Math.sin(this.t * 41);
    s.marker = Math.max(0, Math.min(1, (ph < 0.5 ? ph * 2 : (1 - ph) * 2) + tremble));
    if (input.press) this.judge(s.marker >= s.zoneStart && s.marker <= s.zoneEnd ? 'success' : 'miss');
  }

  private judge(o: KitOutcome): void {
    const s = this.state, cairn = this.c.cairn;
    if (o === 'success') {
      cairn.placed = Math.min(cairn.total, cairn.placed + 1);
      this.need--;
      this.knocked = false;
      this.record('success', cairn.placed - 1);
      if (this.need <= 0) { this.finish(false); return; }
      this.toSway(); this.wait = 0.45;
      return;
    }
    // 미끄러졌다: 돌이 굴러떨어지고, 높으면 맨 위 돌도 함께
    this.knocked = cairn.placed >= (this.c.knockFrom ?? 3);
    if (this.knocked) { cairn.placed--; this.need++; }
    this.toLift(this.c.liftLabel, this.c.liftSeconds ?? 0.8);
    this.record('miss', this.knocked ? cairn.placed : -1);
  }

  protected applyOutcome(o: KitOutcome): void { this.judge(o); }
}
