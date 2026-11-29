import { SequenceInput } from '../kit/sequenceInput';
import type { Rig } from './rig';
import { WalkKit } from './walkKits';

/**
 * 12장 · 장막 · 붉은 죽 (에서, 현재 → 액자 닫기). 지친 걸음(숨이 차면 E 길게 눌러 숨 고르기) →
 * 야곱 앞: 야곱의 관찰 뒤 11장 nimrod_strike 회수 · 맹세 전 10장 esau_heart_2 회수 → esau_oath 선택 →
 * 죽을 먹기 → 「먹고 / 마시고 / 일어나 / 갔다」 네 동사(창 25:34) → 결과 장면.
 */
const VERB_SFX = ['stew_eat', 'waterskin_empty', 'foley_cloth_rustle', 'footstep_dirt_01'];
const STEPS = ['footstep_dirt_01', 'footstep_dirt_02', 'footstep_dirt_03', 'footstep_dirt_04'];

export function setupCh12(r: Rig): void {
  const START = r.at('walk_start'), POT = r.at('stew_pot');
  const looks = r.interaction('jacob_looks'), eat = r.interaction('eat');
  const weary = r.kitSpec('weary_walk'), verbs = r.kitSpec('four_verbs');
  /** 0 걷기 · 1 야곱 앞 · 2 먹기 · 3 네 동사 · 4 결과 */
  let stage = 0;
  let done = 0;
  const flag = new Uint8Array(2); // [쉬는 중이었나, 발소리 번호]
  const refresh = (): void => {
    if (stage === 0) r.goal(r.spec.goal.ko);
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

  r.add(looks.id, POT, {
    label: () => (stage === 1 ? looks.label : null), goal: () => stage === 1, r: 2.2,
    act: () => {
      if (stage !== 1) return;
      stage = 2;
      const l = looks.lines;
      // 야곱의 관찰(둘째 줄) 뒤 들판의 일(11장 nimrod_strike), 맹세를 청하는 마지막 줄 앞에 에서의 혼잣말(10장 esau_heart_2)
      const lines = [...l.slice(0, 2), ...r.payoff('nimrod_strike'), ...l.slice(2, l.length - 1), ...r.payoff('esau_heart_2'), ...l.slice(l.length - 1)];
      r.playLines(lines, () => r.choose('esau_oath', (o) => r.playLines(o.lines, refresh)));
      refresh();
    },
  });

  const four = r.kit('four_verbs', new SequenceInput({ label: verbs.verb, order: [0, 1, 2, 3], items: verbs.items ?? [] }), {
    at: POT,
    feedback: (o, i) => {
      if (o !== 'success') { r.sfx('ui_cancel'); return; }
      done++;
      r.sfx(VERB_SFX[Math.max(0, Math.min(3, i))]);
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
