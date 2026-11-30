import { KitBase } from './kitBase';
import type { KitInput, KitOutcome, MinigameKind } from './types';

/** 의식의 한 박자 — 손으로 하는 방식이 박자마다 다르다 (같은 막대를 되풀이하지 않는다) */
export interface RitualBeat {
  /** 위젯 안내 (한국어 원문) */
  label: string;
  /**
   * hold   : 길게 눌러 채운다 (dur 초). 다 차기 전에 떼면 miss 여부는 missOnRelease (머뭇거림) — 아니면 천천히 내려앉을 뿐
   * timing : 떨리는 표식이 금빛일 때 E (count 번) — 떨림이 클수록 어렵다
   * charge : 길게 눌러 기울이다 금빛에서 뗀다 (넘치면 miss)
   */
  mode: 'hold' | 'timing' | 'charge';
  dur?: number;
  count?: number;
  missOnRelease?: boolean;
  zoneStart?: number; zoneEnd?: number;
  /** timing: 왕복 초 · 떨림 크기 */
  period?: number; tremble?: number;
  /** 이 박자를 마치면 장 논리가 kit 를 자리에서 내린다 (세계 안의 다음 행동 뒤에 이어 건다) */
  pauseAfter?: boolean;
}

/**
 * 손으로 하는 의식 (12장 — 맹세하고, 먹고, 마시고, 일어난다). 박자마다 입력 방식과 세계 안의 동작이 다르다.
 * 판정 기록: success = 단위 하나 (맹세 1 · 숟가락마다 1 · 마시기 1 · 일어서기 1 — index = 전체 단위 번호), miss = 그 박자의 실패.
 * pauseAfter 인 박자를 마치면 running=false 로 멈추고, 다시 걸면(start) 다음 박자부터 이어진다. 프레임당 할당 없음.
 */
export class RitualKit extends KitBase {
  private readonly beats: readonly RitualBeat[];
  /** 지금 박자 · 그 박자에서 한 횟수 · 전체 단위 번호 */
  beat = 0;
  private reps = 0;
  private unit = 0;
  private t = 0;
  private wait = 0;
  private resumable = false;

  constructor(beats: readonly RitualBeat[]) {
    super(beats[0]?.mode ?? 'hold', beats[0]?.label ?? '');
    this.beats = beats;
    let n = 0;
    for (const b of beats) n += b.mode === 'timing' ? b.count ?? 1 : 1;
    this.state.steps = n;
  }

  /** 판정 뒤 쉬는 중 (누름을 판정하지 않는다) */
  get settling(): boolean { return this.wait > 0; }
  /** 단위 번호가 어느 박자인가 (장 논리가 피드백에서 쓴다) */
  beatOf(unit: number): number {
    let u = 0;
    for (let i = 0; i < this.beats.length; i++) { u += this.beats[i].mode === 'timing' ? this.beats[i].count ?? 1 : 1; if (unit < u) return i; }
    return this.beats.length - 1;
  }

  start(): void {
    if (this.resumable && !this.done) { this.resumable = false; this.running = true; return; }
    super.start();
  }

  protected reset(): void { this.beat = 0; this.reps = 0; this.unit = 0; this.resumable = false; this.enter(); }

  private enter(): void {
    const s = this.state, b = this.beats[this.beat];
    if (!b) return;
    s.kind = b.mode as MinigameKind;
    s.label = b.label;
    s.progress = 0; s.marker = 0;
    s.zoneStart = b.zoneStart ?? 0.4; s.zoneEnd = b.zoneEnd ?? 0.6;
    this.t = 0; this.wait = b.mode === 'timing' ? 0.3 : 0;
  }

  protected step(dt: number, input: KitInput): void {
    const s = this.state, b = this.beats[this.beat];
    if (!b) return;
    if (this.wait > 0) { this.wait -= dt; s.marker = 0; return; }
    if (b.mode === 'hold') {
      if (input.held) {
        s.progress = Math.min(1, s.progress + dt / (b.dur ?? 1.5));
        if (s.progress >= 1) this.judge('success');
        return;
      }
      if (input.release && b.missOnRelease && s.progress >= 0.2) this.record('miss', this.unit);
      if (s.progress > 0) s.progress = Math.max(0, s.progress - dt * 0.7);
      return;
    }
    if (b.mode === 'timing') {
      this.t += dt / (b.period ?? 1.1);
      const ph = this.t - Math.floor(this.t);
      const tr = (b.tremble ?? 0.04) * (Math.sin(this.t * 37) + 0.6 * Math.sin(this.t * 23));
      s.marker = Math.max(0, Math.min(1, (ph < 0.5 ? ph * 2 : (1 - ph) * 2) + tr));
      if (input.press) this.judge(s.marker >= s.zoneStart && s.marker <= s.zoneEnd ? 'success' : 'miss');
      return;
    }
    // charge
    if (input.held) s.progress = Math.min(1, s.progress + dt / (b.dur ?? 1.3));
    s.marker = s.progress;
    if (input.release && s.progress > 0.05) this.judge(s.progress >= s.zoneStart && s.progress <= s.zoneEnd ? 'success' : 'miss');
    else if (!input.held && s.progress > 0) s.progress = Math.max(0, s.progress - dt * 2);
  }

  private judge(o: KitOutcome): void {
    const s = this.state, b = this.beats[this.beat];
    if (!b) return;
    if (o !== 'success') {
      this.record('miss', this.unit);
      s.progress = 0; s.marker = 0; this.t = 0; this.wait = 0.5;
      if (this.misses >= 3 && s.zoneEnd - s.zoneStart < 0.4) { s.zoneStart = Math.max(0, s.zoneStart - 0.08); s.zoneEnd = Math.min(1, s.zoneEnd + 0.08); }
      return;
    }
    const u = this.unit++;
    this.reps++;
    s.step = this.unit;
    const whole = b.mode !== 'timing' || this.reps >= (b.count ?? 1);
    if (whole) { this.beat++; this.reps = 0; }
    const pause = whole && !!b.pauseAfter && this.beat < this.beats.length;
    if (pause) this.resumable = true;
    this.record('success', u);
    if (this.beat >= this.beats.length) { this.finish(false); return; }
    if (whole) this.enter(); else { s.marker = 0; this.t = 0; this.wait = 0.45; }
    if (pause) this.running = false;
  }

  protected applyOutcome(o: KitOutcome): void {
    if (o === 'success') this.judge('success');
    else this.record('miss', this.unit);
  }
}
