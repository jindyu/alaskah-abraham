import {
  createMinigameState, type Kit, type KitComplete, type KitFeedback, type KitInput, type KitOutcome,
  type KitResult, type MinigameKind, type MinigameState,
} from './types';

/** 번쩍임이 남는 시간(초) */
export const FLASH_SECONDS = 0.35;
/** 한 번의 kit 이 기록할 수 있는 최대 판정 수 (넘으면 가장 오래된 것부터 덮지 않고 멈춤 — 실제로는 도달하지 않음) */
export const MAX_OUTCOMES = 96;

/**
 * kit 공통 뼈대: 판정 기록(미리 만든 배열)·번쩍임·완료·재생. 서브클래스는 step(dt,input)과 applyOutcome(o,i)만 구현한다.
 * 프레임당 할당 없음 (result·outcomes 모두 재사용).
 */
export abstract class KitBase implements Kit {
  readonly state: MinigameState;
  done = false;
  running = false;
  onFeedback: KitFeedback | null = null;
  onComplete: KitComplete | null = null;
  protected readonly outs: KitOutcome[] = new Array<KitOutcome>(MAX_OUTCOMES).fill('skip');
  protected outN = 0;
  protected misses = 0;
  protected replaying = false;
  protected readonly result: KitResult;

  constructor(kind: MinigameKind, label: string, items: string[] = []) {
    this.state = createMinigameState(kind, label, items);
    this.result = { success: false, skipped: false, misses: 0, outcomes: this.outs, outcomeCount: 0 };
  }

  /** 서브클래스가 자기 상태를 처음으로 되돌린다 */
  protected abstract reset(): void;
  /** 한 프레임 진행 (done 이 아닐 때만 불림) */
  protected abstract step(dt: number, input: KitInput): void;
  /** 저장된 판정 하나를 입력 없이 적용 */
  protected abstract applyOutcome(o: KitOutcome, index: number): void;

  start(): void {
    this.done = false; this.running = true; this.outN = 0; this.misses = 0;
    const s = this.state;
    s.progress = 0; s.marker = 0; s.step = 0; s.cursor = 0; s.flash = null; s.flashT = 0;
    for (let i = 0; i < s.selected.length; i++) s.selected[i] = false;
    this.result.success = false; this.result.skipped = false; this.result.misses = 0; this.result.outcomeCount = 0;
    this.reset();
  }

  update(dt: number, input: KitInput): void {
    const s = this.state;
    if (s.flashT > 0) { s.flashT -= dt; if (s.flashT <= 0) { s.flashT = 0; s.flash = null; } }
    if (!this.running || this.done) return;
    if (input.skip) { this.record('skip', -1); this.finish(true); return; }
    this.step(dt, input);
  }

  /** 판정을 기록하고 같은 프레임에 피드백을 부른다 */
  protected record(o: KitOutcome, index: number): void {
    if (this.outN < MAX_OUTCOMES) this.outs[this.outN++] = o;
    if (o === 'miss') this.misses++;
    this.state.flash = o; this.state.flashT = FLASH_SECONDS;
    if (!this.replaying) this.onFeedback?.(o, index, this.state);
  }

  protected finish(skipped: boolean): void {
    if (this.done) return;
    this.done = true; this.running = false;
    this.state.progress = skipped ? this.state.progress : 1;
    const r = this.result;
    r.skipped = skipped; r.success = !skipped; r.misses = this.misses; r.outcomeCount = this.outN;
    this.onComplete?.(r);
  }

  replay(outcomes: readonly KitOutcome[]): void {
    this.start();
    this.replaying = true;
    for (let i = 0; i < outcomes.length && !this.done; i++) {
      const o = outcomes[i];
      if (o === 'skip') { this.record('skip', -1); this.finish(true); break; }
      this.applyOutcome(o, i);
    }
    this.replaying = false;
    this.state.flash = null; this.state.flashT = 0;
  }
}
