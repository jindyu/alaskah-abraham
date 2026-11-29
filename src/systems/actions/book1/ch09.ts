import { HoldAction } from '../kit/holdAction';
import { SequenceInput } from '../kit/sequenceInput';
import type { Rig } from './rig';
import { keepsake } from './scenes';

/**
 * 9장 · 하란 (아브람). 아버지 곁에 서기 → 물 긷기(길게 누르기) → 장막 말뚝(망치 박자 4번) → 세월 → 아버지의 장막(데라의 죽음) →
 * 돌무지 장례(돌 7개 운반·배치) — 다 쌓으면 8장 pack_keepsake 회수(고른 물건이 무덤 곁에 놓이고 갈래마다 다른 한 줄·소리) →
 * 언덕 위 부르심 → haran_depart 선택(2권이 읽는 두 갈래) → 결과 장면.
 */
const STONES = 7;

export function setupCh9(r: Rig): void {
  const c = r.c;
  const GATE = r.at('haran_gate'), WELL = r.at('well'), STAKES = r.at('stakes'), TENT = r.at('terah_tent');
  const GRAVE = r.at('cairn_site'), PILE = r.at('stone_pile');
  const name = r.interaction('terah_name'), years = r.interaction('years_pass'), death = r.interaction('terah_death'), call = r.interaction('the_call');
  const water = r.kitSpec('draw_water'), stakes = r.kitSpec('drive_stakes'), cairn = r.kitSpec('cairn_stones');
  /** 0 아버지 곁 · 1 물 · 2 말뚝 · 3 세월 · 4 죽음 · 5 돌무지 · 6 부르심 · 7 결과 */
  let stage = 0;
  let stones = 0, carrying = false;
  const goals = [name.goalText, r.spec.goal.ko, r.spec.goal.ko, years.goalText, death.goalText, cairn.verb, call.goalText, call.goalText];
  const refresh = (): void => { if (stage === 5) r.goal(goals[5], stones, STONES); else r.goal(goals[stage], Math.min(stage, 6), 6); };
  refresh();

  r.add(name.id, GATE, {
    label: () => (stage === 0 ? name.label : null), goal: () => stage === 0, r: 2.0,
    act: () => { if (stage !== 0) return; stage = 1; r.say(name.lines); refresh(); },
  });

  const draw = r.kit('draw_water', new HoldAction({ label: water.verb, duration: 1.5, decay: 0.4 }), {
    at: WELL,
    feedback: (o) => { if (o === 'success') { r.sfx('water_draw'); r.burst('miracle_dew', WELL, 0.8, 12); } },
    done: () => { if (stage === 1) { stage = 2; refresh(); } },
  });
  r.add('draw_water', WELL, {
    label: () => (stage === 1 ? water.verb : null), goal: () => stage === 1, r: 1.8,
    act: () => { if (stage === 1) draw.start(); },
  });

  const hammer = r.kit('drive_stakes', new SequenceInput({ label: stakes.verb, order: [0, 0, 0, 0] }), {
    at: STAKES,
    feedback: (o, i) => {
      if (o !== 'success') return;
      r.sfx(i >= 3 ? 'wood_stack_logs' : 'stone_altar_stack');
      r.burst('impact_dust', STAKES, 0.2, 6);
      r.shake(0.06, 0.1);
    },
    done: () => { if (stage === 2) { stage = 3; refresh(); } },
  });
  r.add('drive_stakes', STAKES, {
    label: () => (stage === 2 ? stakes.verb : null), goal: () => stage === 2, r: 1.8,
    act: () => { if (stage === 2) hammer.start(); },
  });

  r.add(years.id, TENT, {
    label: () => (stage === 3 ? years.label : null), goal: () => stage === 3, r: 1.8,
    act: () => { if (stage !== 3) return; stage = 4; r.playLines(years.lines, refresh); refresh(); },
  });
  r.add(death.id, TENT, {
    label: () => (stage === 4 ? death.label : null), goal: () => stage === 4, r: 1.8,
    act: () => {
      if (stage !== 4) return;
      stage = 5;
      r.sfx('burial_earth');
      r.playLines(death.lines, refresh);
      refresh();
    },
  });

  // 돌무지: 돌 더미에서 하나 들고 → 무덤 터에 놓기 ×7
  r.add('cairn_take', PILE, {
    label: () => (stage === 5 && !carrying ? cairn.verb : null), goal: () => stage === 5 && !carrying, r: 1.9,
    act: () => {
      if (stage !== 5 || carrying) return;
      carrying = true;
      r.sfx('foley_cloth_rustle');
      r.burst('impact_dust', PILE, 0.3, 6);
    },
  });
  r.add('cairn_stones', GRAVE, {
    label: () => (stage === 5 && carrying ? cairn.verb : null), goal: () => stage === 5 && carrying, r: 2.0,
    act: () => {
      if (stage !== 5 || !carrying) return;
      carrying = false;
      stones++;
      r.sfx('stone_altar_stack');
      r.burst('impact_dust', GRAVE, 0.4 + stones * 0.05, 10);
      r.shake(0.05, 0.1);
      if (stones >= STONES) {
        stage = 6;
        // 회수: 8장에서 고른 가족의 물건이 무덤 곁에 놓인다 — 갈래마다 다른 소품·소리·한 줄
        const tag = r.pick('pack_keepsake');
        keepsake(c, tag, GRAVE.x - 1.1, GRAVE.z + 1.0);
        if (tag === r.optionTag('pack_keepsake', 0)) r.sfx('foley_cloth_rustle');
        else if (tag === r.optionTag('pack_keepsake', 1)) r.sfx('stone_tomb_roll');
        else if (tag) r.sfx('camel_bells');
        if (tag) r.burst('glory_sparkles', GRAVE, 0.5, 14);
        r.say(r.payoff('pack_keepsake'));
      }
      refresh();
    },
  });

  r.add(call.id, GRAVE, {
    label: () => (stage === 6 ? call.label : null), goal: () => stage === 6, r: 2.0,
    act: () => {
      if (stage !== 6) return;
      stage = 7;
      r.playLines(call.lines, () => r.choose('haran_depart', (o) => r.playLines(o.lines, () => r.playResult())));
    },
  });
}
