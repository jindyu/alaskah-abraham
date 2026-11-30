import { KitBase } from './kitBase';
import type { KitInput, KitOutcome } from './types';

/**
 * 뒤섞인 낱말을 정해진 순서로 고르기: 숫자·탭은 그 낱말, E·Enter 는 ←→ 로 커서를 옮긴 뒤에만 커서의 낱말 (옮기기 전에는 알림만). 맞으면 그 낱말이 금빛으로 채워지고 다음,
 * 틀리면 miss — 지금 차례만 다시 (앞에 한 것은 그대로, 막히지 않음). E 가 늘 정답이 아니다. 프레임당 할당 없음.
 */
/** E 를 커서를 옮기기 전에 눌렀을 때의 알림 (새 문자열) — 습관처럼 누른 E 가 오답이 되지 않게 */
export const VERB_AIM_NOTICE = '먼저 동사를 고르자';

export class OrderedPick extends KitBase {
  private next = 0;
  /** 마지막 판정 뒤 ←→ 로 커서를 옮겼나 (E·Enter 는 그 뒤에만 커서 낱말을 고른다) */
  private aimed = false;
  /** 화면 자리 → 순서 번호 */
  private readonly layout: readonly number[];

  /** E 를 커서를 옮기기 전에 눌렀을 때의 알림 (한국어 원문) */
  private readonly aimNotice: string;

  constructor(label: string, words: readonly string[], layout: readonly number[], aimNotice: string = VERB_AIM_NOTICE) {
    const ok = layout.length === words.length;
    const lay = ok ? layout : words.map((_w, i) => i);
    super('sequence', label, lay.map((k) => words[k]));
    this.layout = lay;
    this.state.steps = words.length;
    this.aimNotice = aimNotice;
  }

  /** 지금 골라야 할 낱말의 화면 자리 (테스트·안내용) */
  get correctIndex(): number { return this.layout.indexOf(this.next); }

  protected reset(): void { this.next = 0; this.aimed = false; }

  protected step(_dt: number, input: KitInput): void {
    const s = this.state, n = s.items.length;
    if (input.move !== 0) { s.cursor = (s.cursor + input.move + n) % n; this.aimed = true; }
    let got = -1;
    if (input.pick >= 0 && input.pick < n) { got = input.pick; s.cursor = got; }
    else if (input.press || input.confirm) {
      if (this.aimed) got = s.cursor;
      else { this.notice(this.aimNotice); return; }
    }
    if (got < 0) return;
    this.aimed = false;
    if (s.selected[got]) return; // 이미 한 동사 — 다시 눌러도 아무 일 없음
    this.judge(this.layout[got] === this.next ? 'success' : 'miss');
  }

  private judge(o: KitOutcome): void {
    const s = this.state;
    this.record(o, this.next);
    if (o !== 'success') return;
    const at = this.layout.indexOf(this.next);
    if (at >= 0) s.selected[at] = true;
    this.next++; s.step = this.next; s.progress = this.next / s.steps;
    if (this.next >= s.steps) { this.finish(false); return; }
    // 커서는 아직 하지 않은 첫 자리로
    for (let i = 0; i < s.selected.length; i++) if (!s.selected[i]) { s.cursor = i; break; }
  }

  protected applyOutcome(o: KitOutcome): void { this.judge(o); }
}
