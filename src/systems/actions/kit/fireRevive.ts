import { KitBase } from './kitBase';
import type { KitInput, KitOutcome } from './types';

export interface FireReviveConfig {
  label: string;
  /** 땔감 수 (얹는 차례대로 0..n-1 — 마른 풀 → 잔가지 → 굵은 가지 → 장작) */
  fuels: number;
  /** 숨 박자 (false 짧게 · true 길게). 기본 [짧게, 짧게, 짧게, 길게] */
  pattern?: boolean[];
  /** 얹은 땔감 수마다 다른 숨 박자 (길이는 pattern 과 같게) — 굵은 땔감일수록 긴 숨이 많다. 없으면 늘 pattern */
  patterns?: boolean[][];
  shortMax?: number; longMin?: number; maxGap?: number;
}

/**
 * 꺼져 가는 불 살리기 (10장 대표 조작 — 0장 화로와 수미상관). 한 kit 이 불 전체를 맡는다:
 *  1) 숨 불기 (rhythm — 화로 앞에 쪼그려 짧게·길게 불어 불씨를 살린다). 박자가 어긋나면 연기만 나고 처음부터.
 *  2) 박자를 다 맞추면 땔감을 가지러 간다 (fetching — 장 논리가 kit 를 자리에서 내리고, 주인공이 장막 안팎의 땔감을 직접 안아 온다).
 *  3) 땔감을 화로에 얹으면(feed) 다음 틱에 판정: 차례가 맞으면 불이 한 단 커지고(success) 다시 숨을 불어 옮겨 붙인다,
 *     틀리면(굵은 것을 먼저) 불이 숨이 막혀 한 단 사그라든다(miss) — 그 땔감은 제자리로, 다시 불어 살린 뒤 다시 가져온다.
 *  마지막 땔감(장작)이 붙으면 끝. 판정 기록: 숨 하나 = success/miss, 얹기 = success/miss (phase 로 구분) — 이어하기는 같은 순서로 되살린다.
 * 자리에서 내린 동안은 running=false (하네스·구동기가 기다리지 않게), 다시 걸면(start) 진행 그대로 이어진다. 프레임당 할당 없음.
 */
export class FireRevive extends KitBase {
  private readonly cfg: FireReviveConfig;
  private readonly pattern: boolean[];
  private shortMax: number; private maxGap: number;
  private readonly longMin: number;
  private holding = false; private holdT = 0; private gapT = 0;
  /** 얹은 땔감 수 (= 다음 차례) */
  fed = 0;
  /** blow = 숨 불기, fetch = 땔감을 가지러 감(자리에서 내림) */
  phase: 'blow' | 'fetch' = 'blow';
  /** 화로에 얹으려고 들고 온 땔감 (-1 = 없음) — 다음 틱에 판정 */
  private pending = -1;
  private resumable = false;

  constructor(cfg: FireReviveConfig) {
    const pat = cfg.pattern ?? [false, false, false, true];
    super('rhythm', cfg.label, pat.map(() => ''));
    this.cfg = cfg;
    this.pattern = pat.slice();
    this.shortMax = cfg.shortMax ?? 0.4; this.longMin = cfg.longMin ?? 0.75; this.maxGap = cfg.maxGap ?? 1.4;
    this.state.steps = pat.length;
    for (let i = 0; i < pat.length; i++) this.state.longs.push(pat[i]);
  }

  /** 땔감을 가지러 간 사이 다시 걸면 진행 그대로 (처음부터가 아니다) */
  start(): void {
    if (this.resumable && !this.done) { this.running = true; return; }
    super.start();
  }

  /** 들고 온 땔감을 화로에 얹는다 (다음 틱 판정 — 다시 건 뒤에 부를 것) */
  feed(fuel: number): void { if (this.phase === 'fetch') this.pending = fuel; }
  /** 지금 얹어야 할 땔감 */
  get want(): number { return this.fed; }

  protected reset(): void {
    this.fed = 0; this.phase = 'blow'; this.pending = -1; this.resumable = false;
    this.restart();
  }

  private restart(): void {
    const s = this.state;
    const pp = this.cfg.patterns?.[this.fed];
    if (pp && pp.length === this.pattern.length) for (let i = 0; i < pp.length; i++) { this.pattern[i] = pp[i]; s.longs[i] = pp[i]; }
    s.cursor = 0; s.step = 0; s.marker = 0; s.progress = this.fed / this.cfg.fuels;
    for (let i = 0; i < s.selected.length; i++) s.selected[i] = false;
    this.holding = false; this.holdT = 0; this.gapT = 0;
  }

  protected step(dt: number, input: KitInput): void {
    if (this.phase === 'fetch') {
      if (this.pending >= 0) { const ok = this.pending === this.fed; this.pending = -1; this.judgeFeed(ok ? 'success' : 'miss'); }
      return;
    }
    const s = this.state;
    const long = this.pattern[s.cursor];
    if (input.press && !this.holding) { this.holding = true; this.holdT = 0; }
    if (this.holding) {
      if (input.held || input.press) this.holdT += dt;
      s.marker = Math.min(1, this.holdT / this.longMin);
      if (long && this.holdT >= this.longMin) { this.holding = false; this.judgeBreath('success'); return; }
      if (!long && this.holdT > this.shortMax && !input.release) { this.holding = false; this.judgeBreath('miss'); return; }
      if (input.release || !input.held) { this.holding = false; this.judgeBreath(long ? 'miss' : 'success'); }
      return;
    }
    s.marker = 0;
    if (s.cursor > 0) { this.gapT += dt; if (this.gapT > this.maxGap) this.judgeBreath('miss'); }
  }

  private judgeBreath(o: KitOutcome): void {
    const s = this.state;
    this.gapT = 0; this.holdT = 0; s.marker = 0;
    if (o !== 'success') {
      this.record(o, s.cursor);
      if (this.misses >= 3) { this.shortMax = Math.max(this.shortMax, 0.6); this.maxGap = Math.max(this.maxGap, 2.4); }
      this.restart();
      return;
    }
    s.selected[s.cursor] = true;
    s.cursor++; s.step = s.cursor;
    const whole = s.cursor >= s.steps;
    // 박자를 다 맞췄다: 마지막 땔감까지 붙었으면 끝, 아니면 땔감을 가지러 간다 (기록 전에 phase 를 바꿔 피드백이 알게)
    if (whole && this.fed < this.cfg.fuels) { this.phase = 'fetch'; this.resumable = true; }
    this.record('success', s.cursor - 1);
    if (whole && this.fed >= this.cfg.fuels) { this.finish(false); return; }
    if (whole) this.running = false;
  }

  private judgeFeed(o: KitOutcome): void {
    if (o === 'success') this.fed++;
    this.phase = 'blow';
    this.restart();
    // 얹은 땔감의 차례 (틀렸으면 그 차례 그대로)
    this.record(o, 100 + this.fed - (o === 'success' ? 1 : 0));
  }

  protected applyOutcome(o: KitOutcome): void {
    if (this.phase === 'fetch') this.judgeFeed(o);
    else this.judgeBreath(o);
  }
}
