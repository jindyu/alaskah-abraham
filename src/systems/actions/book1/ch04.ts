import { HoldAction } from '../kit/holdAction';
import type { Rig } from './rig';

/**
 * 4장 · 첫 부르심 (공방 지붕 밤, 아브람). 해 → 달 → 별을 차례로 오래 바라본다 (길게 누르기 ×3, 야살 9):
 * 바라보기 시작하면 첫 줄, 다 차면 그 빛이 지고 남은 줄. 셋째 뒤 결과 장면(빛기둥·말씀) → star_answer 선택 → 장을 마친다.
 */
const GAZES: ReadonlyArray<{ id: string; anchor: string }> = [
  { id: 'gaze_sun', anchor: 'roof_west' },
  { id: 'gaze_moon', anchor: 'roof_east' },
  { id: 'gaze_stars', anchor: 'roof_center' },
];

export function setupCh4(r: Rig): void {
  const gaze = r.kitSpec('gaze_heavens');
  let next = 0; // 다음에 바라볼 하늘 (3 = 결과)
  const refresh = (): void => r.goal(next < 3 ? r.interaction(GAZES[next].id).goalText : r.spec.goal.ko, next, 3);
  refresh();

  GAZES.forEach((g, i) => {
    const spec = r.interaction(g.id);
    const at = r.at(g.anchor);
    const head = spec.lines.length > 1 ? spec.lines.slice(0, 1) : [];
    const tail = spec.lines.length > 1 ? spec.lines.slice(1) : spec.lines;
    const kit = r.kit(`gaze_heavens_${i + 1}`, new HoldAction({ label: gaze.verb, duration: 2.0, decay: 0 }), {
      at,
      feedback: (o) => {
        if (o !== 'success') return;
        r.sfx('betrothal_chime');
        r.burst('divine_beam_motes', at, 2.4, 12);
      },
      done: () => {
        if (next !== i) return;
        next = i + 1;
        refresh();
        // 마지막 별의 줄은 결과 장면의 첫 자막으로 (바로 앞에 대사 패널로 띄우면 결과 자막과 겹친다)
        if (next === 3) r.playResult(() => r.choose('star_answer', (o) => r.playLines(o.lines, () => r.complete())), tail);
        else r.say(tail);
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
}
