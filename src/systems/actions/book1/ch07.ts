import { HoldAction } from '../kit/holdAction';
import type { Rig } from './rig';
import { WalkKit } from './walkKits';

/**
 * 7장 · 풀무불 (아브람). 결박된 걸음(속도 35%, 가마에 가까울수록 열기·흔들림) 내내, 길 위 세 지점에서 멈춰 기도(길게 누르기 ×3).
 * 회수: 첫째 기도 — 6장 palace_answer, 둘째 기도 — 3장 customer_answer(군중 속 노인: 갈래마다 다른 반응·소리·입자).
 * 가마 앞 → 니므롯 → 결과 장면.
 */
const PRAYERS = [
  { id: 'pray_1', anchor: 'furnace_path_1' },
  { id: 'pray_2', anchor: 'furnace_path_2' },
  { id: 'pray_3', anchor: 'furnace_path_3' },
];

export function setupCh7(r: Rig): void {
  const START = r.at('walk_start'), MOUTH = r.at('furnace_mouth'), CROWD = r.at('crowd');
  const bound = r.kitSpec('bound_walk'), pray = r.kitSpec('pray_hold');
  const dare = r.interaction('nimrod_dare');
  let prayed = 0;
  let stage = 0; // 0 걸으며 기도 · 1 가마 앞 · 2 결과
  const refresh = (): void => {
    if (prayed < 3) r.goal(r.interaction(PRAYERS[prayed].id).goalText, prayed, 3);
    else r.goal(dare.goalText, 3, 3);
  };
  refresh();
  r.teleport(START);

  // 결박된 걸음: 가까울수록 열기(흔들림·불똥)
  const walk = new WalkKit({ label: bound.verb, mode: 'heat', goalX: MOUTH.x, goalZ: MOUTH.z, goalR: 1.6, beat: 0.6 });
  walk.onBeat = (_ok, heat) => {
    r.shake(0.03 + heat * 0.22, 0.4);
    if (heat > 0.3) r.burst('embers', MOUTH, 1.2, 2 + Math.floor(heat * 6));
  };
  const walking = r.kit('bound_walk', walk, {
    at: START,
    opts: { mobile: true, speedMul: 0.35 },
    feedback: (o) => { if (o === 'success') r.sfx('fire_burst'); },
    done: () => { /* 가마 앞에 닿음 — 니므롯과의 대면은 상호작용이 연다 */ },
  });
  walking.start();

  /** 군중 속 노인(3장 손님): 갈래마다 다른 대사와 행동 */
  const elder = (): void => {
    const tag = r.pick('customer_answer');
    r.say(r.payoff('customer_answer'));
    if (!tag) return;
    if (tag === r.optionTag('customer_answer', 0)) { r.sfx('foley_jar_place'); r.burst('stone_debris', CROWD, 0.3, 10); } // 품에서 신상을 꺼내 발치에 내려놓는다
    else if (tag === r.optionTag('customer_answer', 2)) { r.sfx('crowd_murmur'); r.burst('impact_dust', CROWD, 0.4, 8); } // 흙이라던 말에 웅성임
    else r.burst('altar_smoke', CROWD, 1.2, 6); // 말없이 산 신을 품에 안고 선 채
  };

  PRAYERS.forEach((p, i) => {
    const spec = r.interaction(p.id);
    const at = r.at(p.anchor);
    const kit = r.kit(`pray_hold_${i + 1}`, new HoldAction({ label: pray.verb, duration: 1.5, decay: 0.2 }), {
      at,
      feedback: (o) => { if (o === 'success') { r.sfx('fx_covenant_chime'); r.burst('divine_beam_motes', at, 1.8, 14); } },
      done: () => {
        if (prayed !== i) return;
        prayed = i + 1;
        r.say(spec.lines);
        if (i === 0) r.say(r.payoff('palace_answer'));
        if (i === 1) elder();
        refresh();
      },
    });
    r.add(spec.id, at, {
      label: () => (prayed === i ? spec.label : null), goal: () => prayed === i, r: 1.8,
      act: () => { if (prayed === i) kit.start(); },
    });
  });

  r.add(dare.id, MOUTH, {
    label: () => (prayed >= 3 && stage === 0 ? dare.label : null), goal: () => prayed >= 3 && stage === 0, r: 2.2,
    act: () => {
      if (prayed < 3 || stage !== 0) return;
      stage = 1;
      // 걸음은 여기서 끝 (닿기 전에 눌렀어도)
      r.ctx.interactions.get('bound_walk_done')?.act();
      r.playLines(dare.lines, () => { stage = 2; r.playResult(); });
    },
  });
}
