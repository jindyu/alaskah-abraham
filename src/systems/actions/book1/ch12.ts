import { KitBase } from '../kit/kitBase';
import type { KitInput, KitOutcome } from '../kit/types';
import type { Rig } from './rig';
import type { Beat } from '../../../data/chapterSpec/schema';
import { WalkKit } from './walkKits';

/**
 * 12장 · 장막 · 붉은 죽 (에서, 현재 → 액자 닫기). 지친 걸음(숨이 차면 E 길게 눌러 숨 고르기) →
 * 야곱 앞: 야곱의 관찰 뒤 11장 nimrod_strike 회수 · 맹세 전 10장 esau_heart_2 회수 → esau_oath 선택 →
 * 죽을 먹기 → 「먹고 / 마시고 / 일어나 / 갔다」 네 동사(창 25:34) — 뒤섞여 놓인 동사를 성경의 순서대로 골라 하나씩 한다
 * (틀리면 그 동사만 다시 — 앞에 한 것은 그대로) → 결과 장면.
 */
/** 위젯에 놓이는 동사 순서 (명세 items 의 번호 — 먹고 0 · 마시고 1 · 일어나 2 · 갔다 3). 고정이라 이어하기가 같은 자리로 되살린다 */
export const VERB_LAYOUT: readonly number[] = [2, 0, 3, 1];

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

  constructor(label: string, words: readonly string[], layout: readonly number[]) {
    const ok = layout.length === words.length;
    const lay = ok ? layout : words.map((_w, i) => i);
    super('sequence', label, lay.map((k) => words[k]));
    this.layout = lay;
    this.state.steps = words.length;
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
      else { this.notice(VERB_AIM_NOTICE); return; }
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
const VERB_SFX = ['stew_eat', 'waterskin_empty', 'foley_cloth_rustle', 'footstep_dirt_01'];
const STEPS = ['footstep_dirt_01', 'footstep_dirt_02', 'footstep_dirt_03', 'footstep_dirt_04'];
/** 목표 핀·목표 패널 둘째 줄 — 새 문자열 */
export const CH12_PIN_POT = '솥으로';
export const CH12_TASK_WALK = '숨을 고르며 솥까지 걷자';

export function setupCh12(r: Rig): void {
  const START = r.at('walk_start'), POT = r.at('stew_pot');
  const looks = r.interaction('jacob_looks'), eat = r.interaction('eat');
  const weary = r.kitSpec('weary_walk'), verbs = r.kitSpec('four_verbs');
  const after = (verbs as { afterStep?: ReadonlyArray<{ step: number; payoff?: string; lines?: readonly Beat[] }> }).afterStep ?? [];
  /** 0 걷기 · 1 야곱 앞 · 2 먹기 · 3 네 동사 · 4 결과 */
  let stage = 0;
  let done = 0;
  const flag = new Uint8Array(2); // [쉬는 중이었나, 발소리 번호]
  const refresh = (): void => {
    if (stage === 0) r.goal(CH12_TASK_WALK);
    else if (stage === 1) r.goal(looks.goalText);
    else r.goal(eat.goalText, done, 4);
  };
  refresh();
  r.teleport(START);

  const walk = new WalkKit({ label: weary.verb, mode: 'breath', goalX: POT.x, goalZ: POT.z, goalR: 2.4, beat: 0.9 });
  walk.onBeat = () => { r.sfx(STEPS[flag[1]++ & 3]); };
  const opts = {
    mobile: true, speedMul: 0.6,
    onTick: (): void => {
      const resting = walk.resting ? 1 : 0;
      opts.speedMul = resting ? 0.05 : 0.6;
      if (resting && !flag[0]) { r.sfx('battle_pain_grunt_01'); r.shake(0.05, 0.2); }
      flag[0] = resting;
    },
  };
  const walking = r.kit('weary_walk', walk, {
    at: START, opts,
    feedback: (o) => { if (o === 'success') r.sfx('stew_bowl'); },
    done: () => { if (stage === 0) { stage = 1; refresh(); } },
  });
  walking.start();
  r.pin('weary_walk', POT, CH12_PIN_POT, () => stage === 0 && walking.running(), 2.2);

  r.add(looks.id, POT, {
    label: () => (stage === 1 ? looks.label : null), goal: () => stage === 1, r: 2.2,
    act: () => {
      if (stage !== 1) return;
      stage = 2;
      // 야곱의 청 · 에서의 대답 (회수 줄은 네 동사 사이로 옮겼다 — kit.four_verbs.afterStep)
      const lines = looks.lines;
      r.playLines(lines, () => r.choose('esau_oath', (o) => r.playLines(o.lines, refresh)));
      refresh();
    },
  });

  const four = r.kit('four_verbs', new OrderedPick(verbs.verb, verbs.items ?? [], VERB_LAYOUT), {
    at: POT,
    feedback: (o, i) => {
      // 틀림: 에서가 머뭇거린다 (그 동사만 다시)
      if (o !== 'success') { r.sfx('ui_cancel'); r.shake(0.04, 0.12); return; }
      done++;
      r.sfx(VERB_SFX[Math.max(0, Math.min(3, i))]);
      // 동사 뒤 회수 한 줄 (「먹고」 뒤 11장 nimrod_strike, 「마시고」 뒤 10장 esau_heart_2)
      for (const a of after) if (a.step === i) r.say(a.payoff ? r.payoff(a.payoff) : a.lines);
      r.burst('impact_dust', POT, 0.4, 4);
      refresh();
    },
    done: () => { if (stage === 3) { stage = 4; done = 4; refresh(); r.playResult(); } },
  });
  r.add(eat.id, POT, {
    label: () => (stage === 2 && r.hasChosen('esau_oath') ? eat.label : null), goal: () => stage === 2 && r.hasChosen('esau_oath'), r: 2.2,
    act: () => {
      if (stage === 2 && r.hasChosen('esau_oath')) {
        stage = 3;
        r.say(eat.lines);
        refresh();
      }
      if (stage === 3) four.start();
    },
  });
}
