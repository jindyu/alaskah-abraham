import { KitBase } from './kitBase';
import type { KitInput, KitOutcome } from './types';

export interface SlotPickerConfig {
  label: string;
  items: string[];
  /** 고를 개수 (칸 수) */
  pick: number;
  /** 정답 항목 번호들 — 없으면 아무거나 pick 개를 고르면 성공 */
  correct?: number[];
}

/** 칸이 덜 찼는데 확정하려 할 때(E·Enter)의 알림 */
export const SLOTS_FILL_NOTICE = '칸을 먼저 다 채우자';

/**
 * 여러 물건 중 N 개 고르기 (봇짐 꾸리기). 항목 누름(pick)으로 켜고 끄고, confirm(Enter)으로 확정.
 * 틀리면 miss — 맞게 고른 것은 그대로 두고 틀린 것만 뺀다 (여섯 칸을 처음부터 다시 채우지 않게).
 * 칸이 다 차면 위젯이 항목 뒤에 「확정」 칸을 하나 더 그린다 — 그 칸(pick = items.length)을 누르거나 E(press)를 누르면 확정 (터치는 Enter 가 없다).
 * 칸이 덜 찼을 때 E 는 ←→ 로 커서를 옮긴 뒤에만 커서 항목을 켜고 끈다 — 옮기지 않고 누른 E(습관·확정하려는 손)는
 * 마지막에 누른 물건을 빼지 않고 「칸을 먼저 다 채우자」 알림만 띄운다.
 */
export class SlotPicker extends KitBase {
  private readonly need: number;
  private readonly correct: number[] | null;
  private chosen = 0;
  /** 마지막 토글 뒤 ←→ 로 커서를 옮겼나 */
  private aimed = false;

  constructor(cfg: SlotPickerConfig) {
    super('slots', cfg.label, cfg.items);
    this.need = cfg.pick;
    this.correct = cfg.correct ?? null;
    this.state.steps = cfg.pick;
  }

  protected reset(): void { this.chosen = 0; this.aimed = false; }

  private toggle(i: number): void {
    const s = this.state;
    if (i < 0 || i >= s.selected.length) return;
    if (s.selected[i]) { s.selected[i] = false; this.chosen--; }
    else if (this.chosen < this.need) { s.selected[i] = true; this.chosen++; }
    s.step = this.chosen; s.progress = this.chosen / this.need; s.cursor = i;
    this.aimed = false;
  }

  /** 칸이 다 찼나 (위젯이 「확정」 칸을 그릴 때) */
  get full(): boolean { return this.chosen === this.need; }

  protected step(_dt: number, input: KitInput): void {
    const s = this.state;
    if (input.move !== 0) { s.cursor = (s.cursor + input.move + s.items.length) % s.items.length; this.aimed = true; }
    const full = this.chosen === this.need;
    // 칸이 다 찼으면 E·Enter·「확정」 칸이 확정이다
    if (full && (input.confirm || input.press || input.pick === s.items.length)) { this.judge(this.matches() ? 'success' : 'miss'); return; }
    if (input.pick >= 0) { if (input.pick < s.items.length) this.toggle(input.pick); }
    else if (input.press && this.aimed) this.toggle(s.cursor);
    else if (input.press || input.confirm) this.notice(SLOTS_FILL_NOTICE);
  }

  private matches(): boolean {
    if (!this.correct) return true;
    const sel = this.state.selected;
    for (let i = 0; i < this.correct.length; i++) if (!sel[this.correct[i]]) return false;
    return true; // 개수가 같고 정답이 모두 켜져 있으면 일치
  }

  private judge(o: KitOutcome): void {
    const s = this.state;
    this.record(o, this.chosen);
    if (o === 'success') { this.finish(false); return; }
    // 틀림: 맞게 고른 것은 남기고 틀린 것만 뺀다 (정답 목록이 없으면 틀릴 수 없다)
    let kept = 0;
    for (let i = 0; i < s.selected.length; i++) {
      if (s.selected[i] && this.isCorrect(i)) kept++;
      else s.selected[i] = false;
    }
    this.chosen = kept; s.step = kept; s.progress = kept / this.need;
    this.aimed = false;
  }

  private isCorrect(i: number): boolean {
    const c = this.correct;
    if (!c) return true;
    for (let k = 0; k < c.length; k++) if (c[k] === i) return true;
    return false;
  }

  protected applyOutcome(o: KitOutcome): void { this.judge(o); }
}
