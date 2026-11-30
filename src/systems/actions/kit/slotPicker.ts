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

/**
 * 여러 물건 중 N 개 고르기 (봇짐 꾸리기). 항목 누름(pick)으로 켜고 끄고, confirm(Enter)으로 확정. 틀리면 miss 후 비우고 다시.
 * 칸이 다 차면 위젯이 항목 뒤에 「확정」 칸을 하나 더 그린다 — 그 칸(pick = items.length)을 누르거나 E(press)를 누르면 확정 (터치는 Enter 가 없다).
 */
export class SlotPicker extends KitBase {
  private readonly need: number;
  private readonly correct: number[] | null;
  private chosen = 0;

  constructor(cfg: SlotPickerConfig) {
    super('slots', cfg.label, cfg.items);
    this.need = cfg.pick;
    this.correct = cfg.correct ?? null;
    this.state.steps = cfg.pick;
  }

  protected reset(): void { this.chosen = 0; }

  private toggle(i: number): void {
    const s = this.state;
    if (i < 0 || i >= s.selected.length) return;
    if (s.selected[i]) { s.selected[i] = false; this.chosen--; }
    else if (this.chosen < this.need) { s.selected[i] = true; this.chosen++; }
    s.step = this.chosen; s.progress = this.chosen / this.need; s.cursor = i;
  }

  /** 칸이 다 찼나 (위젯이 「확정」 칸을 그릴 때) */
  get full(): boolean { return this.chosen === this.need; }

  protected step(_dt: number, input: KitInput): void {
    const s = this.state;
    if (input.move !== 0) s.cursor = (s.cursor + input.move + s.items.length) % s.items.length;
    const full = this.chosen === this.need;
    // 칸이 다 찼으면 E·「확정」 칸이 확정이다 (Enter 는 언제든)
    if (full && (input.confirm || input.press || input.pick === s.items.length)) { this.judge(this.matches() ? 'success' : 'miss'); return; }
    if (input.pick >= 0) this.toggle(input.pick);
    else if (input.press) this.toggle(s.cursor);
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
    for (let i = 0; i < s.selected.length; i++) s.selected[i] = false;
    this.chosen = 0; s.step = 0; s.progress = 0;
  }

  protected applyOutcome(o: KitOutcome): void { this.judge(o); }
}
