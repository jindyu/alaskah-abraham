import { OrderedPick } from '../kit/orderedPick';
import type { Rig } from './rig';
import type { Beat } from '../../../data/chapterSpec/schema';
import { WalkKit } from './walkKits';
import { KeepBand } from '../kit/keepBand';
import { GazeHold } from './ch04';

/**
 * 12장 · 장막 · 붉은 죽 (에서, 현재 → 액자 닫기). 지친 걸음(숨이 차면 E 길게 눌러 숨 고르기) →
 * 야곱 앞: 야곱의 청 → 떨리는 손으로 빈 그릇 내밀기(지키기 — 허기에 손이 떨린다, 너무 들이밀면 그릇이 솥에 부딪힌다) → esau_oath 선택 →
 * 손을 들어 맹세하기(길게 누르기 — 다 차기 전에 손을 내리면 머뭇거림, 다시 들어 이어) →
 * 죽을 먹기 → 「먹고 / 마시고 / 일어나 / 갔다」 네 동사(창 25:34) — 뒤섞여 놓인 동사를 성경의 순서대로 골라 하나씩 한다
 * (틀리면 그 동사만 다시 — 앞에 한 것은 그대로) → 결과 장면.
 */
/** 위젯에 놓이는 동사 순서 (명세 items 의 번호 — 먹고 0 · 마시고 1 · 일어나 2 · 갔다 3). 고정이라 이어하기가 같은 자리로 되살린다 */
export const VERB_LAYOUT: readonly number[] = [2, 0, 3, 1];

export { OrderedPick, VERB_AIM_NOTICE } from '../kit/orderedPick';
const VERB_SFX = ['stew_eat', 'waterskin_empty', 'foley_cloth_rustle', 'footstep_dirt_01'];
const STEPS = ['footstep_dirt_01', 'footstep_dirt_02', 'footstep_dirt_03', 'footstep_dirt_04'];
/** 목표 핀·목표 패널 둘째 줄 — 새 문자열 */
export const CH12_PIN_POT = '솥으로';
export const CH12_TASK_WALK = '숨을 고르며 솥까지 걷자';
export const CH12_TASK_BOWL = '떨리는 손으로 그릇을 내밀자';
export const CH12_TASK_OATH = '손을 들어 맹세하자';
/** 맹세하는 손을 들고 있는 초 */
export const OATH_SECONDS = 2.2;

export function setupCh12(r: Rig): void {
  const START = r.at('walk_start'), POT = r.at('stew_pot');
  const looks = r.interaction('jacob_looks'), eat = r.interaction('eat');
  const weary = r.kitSpec('weary_walk'), verbs = r.kitSpec('four_verbs'), bowlK = r.kitSpec('hold_bowl'), oathK = r.kitSpec('swear_oath');
  const after = (verbs as { afterStep?: ReadonlyArray<{ step: number; payoff?: string; lines?: readonly Beat[] }> }).afterStep ?? [];
  /** 0 걷기 · 1 야곱 앞 · 2 먹기 · 3 네 동사 · 4 결과 */
  let stage = 0;
  let done = 0;
  let sworn = false;
  const flag = new Uint8Array(2); // [쉬는 중이었나, 발소리 번호]
  const refresh = (): void => {
    if (stage === 0) r.goal(CH12_TASK_WALK);
    else if (stage === 1) r.goal(looks.goalText);
    else if (stage === 2 && !r.hasChosen('esau_oath')) r.goal(CH12_TASK_BOWL);
    else if (stage === 2 && !sworn) r.goal(CH12_TASK_OATH);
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

  // 빈 그릇 내밀기 (지키기): 누르면 그릇을 솥 쪽으로 내밀고 떼면 거둔다 — 허기에 손이 떨린다(바람 대신 떨림).
  // 금빛 안에 모두 3.8초 버티면 맹세를 묻는다. 끝까지 들이밀면 그릇이 솥에 부딪혀(miss) 다시
  const bowl = r.kit('hold_bowl', new KeepBand({ label: bowlK.verb, need: 3.8, rise: 0.5, fall: 0.36, zoneStart: 0.5, zoneEnd: 0.76, gust: 0.3, gustRate: 3.6 }), {
    at: POT,
    feedback: (o) => {
      if (o !== 'success') { r.sfx('foley_jar_place'); r.shake(0.06, 0.14); r.burst('impact_dust', POT, 0.6, 5); return; }
      r.sfx('stew_bowl');
    },
    done: () => { if (stage === 2) r.choose('esau_oath', (o) => r.playLines(o.lines, () => { refresh(); oath.start(); })); },
  });
  // 맹세: 손을 들어 버틴다 (다 차기 전에 내리면 머뭇거림 — 다시 들어 이어)
  const oath = r.kit('swear_oath', new GazeHold(oathK.verb, OATH_SECONDS), {
    at: POT,
    feedback: (o) => {
      if (o !== 'success') { r.sfx('foley_cloth_rustle'); return; }
      r.sfx('seal_contract');
      r.shake(0.05, 0.2);
    },
    done: () => { if (stage === 2 && !sworn) { sworn = true; refresh(); } },
  });

  r.add(looks.id, POT, {
    label: () => (stage === 1 ? looks.label : null), goal: () => stage === 1, r: 2.2,
    act: () => {
      if (stage !== 1) return;
      stage = 2;
      // 야곱의 청 · 에서의 대답 → 떨리는 손으로 그릇 내밀기 → 맹세 (회수 줄은 네 동사 사이로 옮겼다 — kit.four_verbs.afterStep)
      r.playLines(looks.lines, () => bowl.start());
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
    label: () => (stage === 2 && sworn ? eat.label : null), goal: () => stage === 2 && sworn, r: 2.2,
    act: () => {
      if (stage === 2 && sworn) {
        stage = 3;
        r.say(eat.lines);
        refresh();
      }
      if (stage === 3) four.start();
    },
  });
}
