import { KitBase } from '../kit/kitBase';
import type { KitInput, KitOutcome } from '../kit/types';
import type { Rig } from './rig';
import { setChapterTimeOfDay } from '../../../game/atmosphere';
import type { ChapterTime } from '../../../game/timeOfDay';
import { noteError } from '../../../core/diagnostics';

/**
 * 4장 · 첫 부르심 (공방 앞마당 밤하늘, 아브람). 해 → 달 → 별을 차례로 오래 바라본다 (길게 누르기 ×3, 야살 9):
 * 바라보기 시작하면 첫 줄, 다 차면 그 빛이 지고 남은 줄. 셋째 뒤 「띄우고 거두는 분」께 엎드리기(길게 누르기 — 다 차기 전에 일어서면
 * 흐려져 이어 엎드린다) → 결과 장면(빛기둥·말씀) → star_answer 선택 → 장을 마친다.
 *
 * 바라보기는 눈을 떼면 진다 (관조 장의 실패 = 되돌림이 아닌 지연): 다 차기 전에 손을 떼면 빛이 흐려지며(miss) 게이지가 천천히 내려가고,
 * 다시 길게 눌러 이어 바라봐야 한다. 시간대가 바라봄을 따라간다 — 해(해 질 녘) → 해가 지면 밤(달·별) → 별 뒤 새벽빛(결과).
 */
const GAZES: ReadonlyArray<{ id: string; anchor: string }> = [
  { id: 'gaze_sun', anchor: 'roof_west' },
  { id: 'gaze_moon', anchor: 'roof_east' },
  { id: 'gaze_stars', anchor: 'roof_center' },
];
/** 바라보는 하늘마다의 시간대 (첫째는 장 시작, 그다음은 앞 빛이 진 뒤) · 셋째 뒤(결과) */
export const CH4_TIMES: readonly ChapterTime[] = ['dusk', 'night', 'night', 'dawn'];
/** 다 차는 데 걸리는 초 · 손을 뗐을 때 빛이 흐려지는 속도(초당) */
export const GAZE_SECONDS = 3.0, GAZE_FADE = 0.45;
/** 엎드리기가 다 차는 초 */
export const KNEEL_SECONDS = 2.6;
/** 목표 패널 둘째 줄 (지금 할 일) — 새 문자열 */
export const CH4_TASK_KNEEL = '해와 달과 별을 지으신 분께 엎드리자';
/** 이만큼 차기 전에 뗀 것은 빗맞음으로 치지 않는다 (톡 누름·손 고쳐 잡기) */
const GAZE_MISS_MIN = 0.12;

/**
 * 오래 바라보기: 누르는 동안 차고, 다 차기 전에 떼면 miss(빛이 흐려짐) + 천천히 내려간다 — 다시 누르면 그 자리부터 이어 찬다.
 * 두 번 놓친 뒤에는 조금 빨리 찬다 (막히지 않게). 프레임당 할당 없음.
 */
export class GazeHold extends KitBase {
  private readonly dur: number;
  private readonly fade: number;
  /** 지금 빛이 흐려지는 중 (손을 뗀 뒤 다시 누르기 전까지) — 위젯 marker 1 */
  fading = false;

  constructor(label: string, dur = GAZE_SECONDS, fade = GAZE_FADE) {
    super('hold', label);
    this.dur = dur; this.fade = fade;
  }

  protected reset(): void { this.fading = false; }

  protected step(dt: number, input: KitInput): void {
    const s = this.state;
    if (input.held) {
      this.fading = false; s.marker = 0;
      const d = this.misses >= 2 ? this.dur * 0.7 : this.dur;
      s.progress = Math.min(1, s.progress + dt / d);
      if (s.progress >= 1) { this.record('success', 0); this.finish(false); }
      return;
    }
    if (input.release && s.progress >= GAZE_MISS_MIN) { this.fading = true; s.marker = 1; this.record('miss', this.outN); }
    if (s.progress > 0) s.progress = Math.max(0, s.progress - this.fade * dt);
    if (s.progress <= 0 && this.fading) { this.fading = false; s.marker = 0; }
  }

  protected applyOutcome(o: KitOutcome): void {
    if (o === 'success') { this.state.progress = 1; this.record('success', 0); this.finish(false); }
    else this.record('miss', this.outN);
  }
}

function setTime(t: ChapterTime, fade: number): void {
  try { setChapterTimeOfDay(t, fade); } catch (e) { noteError('book1:ch4 time', e); }
}

export function setupCh4(r: Rig): void {
  const gaze = r.kitSpec('gaze_heavens'), kneelK = r.kitSpec('kneel_maker');
  let next = 0; // 다음에 바라볼 하늘 (3 = 엎드리기, 4 = 결과)
  const refresh = (): void => r.goal(next < 3 ? r.interaction(GAZES[next].id).goalText : next === 3 ? CH4_TASK_KNEEL : r.spec.goal.ko, Math.min(next, 3), 3);
  refresh();
  // 해 질 녘에서 시작 (해를 바라본다)
  setTime(CH4_TIMES[0], 0);

  GAZES.forEach((g, i) => {
    const spec = r.interaction(g.id);
    const at = r.at(g.anchor);
    const head = spec.lines.length > 1 ? spec.lines.slice(0, 1) : [];
    const tail = spec.lines.length > 1 ? spec.lines.slice(1) : spec.lines;
    const kit = r.kit(`gaze_heavens_${i + 1}`, new GazeHold(gaze.verb), {
      at,
      feedback: (o) => {
        if (o === 'success') {
          r.sfx('fx_covenant_chime');
          r.burst('divine_beam_motes', at, 2.4, 12);
        } else {
          // 눈을 뗐다 — 빛이 흐려진다 (다시 길게 눌러 이어 바라본다)
          r.sfx('ui_cancel');
          r.burst('glory_sparkles', at, 2.0, 3);
        }
      },
      done: () => {
        if (next !== i) return;
        next = i + 1;
        refresh();
        // 그 빛이 진다 → 다음 시간대 (해가 지면 밤). 별 뒤에는 엎드리기 — 새벽빛은 엎드린 뒤
        if (next < 3) setTime(CH4_TIMES[next], 2);
        r.say(tail);
      },
    });
    let begun = false;
    r.add(spec.id, at, {
      label: () => (next === i ? spec.label : null), goal: () => next === i, height: 2.0,
      act: () => {
        if (next !== i) return;
        if (!begun) { begun = true; r.say(head); }
        kit.start();
      },
    });
  });

  // 엎드리기: 지는 것들을 띄우고 거두는 분께 (다 차면 새벽빛 → 결과 장면)
  const ROOF = r.at('roof_center');
  const kneel = r.kit('kneel_maker', new GazeHold(kneelK.verb, KNEEL_SECONDS), {
    at: ROOF,
    feedback: (o) => {
      if (o !== 'success') { r.sfx('ui_cancel'); return; }
      r.sfx('fx_divine_presence');
      r.burst('divine_beam_motes', ROOF, 1.0, 16);
    },
    done: () => {
      if (next !== 3) return;
      next = 4;
      refresh();
      setTime(CH4_TIMES[3], 3);
      r.playResult(() => r.choose('star_answer', (o) => r.playLines(o.lines, () => r.complete())));
    },
  });
  r.add('kneel_maker', ROOF, {
    label: () => (next === 3 ? kneelK.verb : null), goal: () => next === 3, height: 1.2,
    act: () => { if (next === 3) kneel.start(); },
  });
}
