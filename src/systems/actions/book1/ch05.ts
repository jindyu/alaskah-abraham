import { ChargeSwing } from '../kit/chargeSwing';
import { TimingBar } from '../kit/timingBar';
import { KeepBand } from '../kit/keepBand';
import { GazeHold } from './ch04';
import type { Rig } from './rig';
import { CARVED_IDOL_INDEX, eyeDepth, idolMark } from './scenes';
import { beatSteps } from '../../scenes/frame';
import { createTerahMorningSteps } from '../../scenes/book1';
import { noteError } from '../../../core/diagnostics';
import type { Step } from '../../cutscene/cutscene';

/**
 * 5장 · 도끼 (공방 밤 → 아침, 아브람). 어두운 공방에서 부싯돌로 등잔 켜기(타이밍 ×3 — 금빛에서 쳐야 불티가 심지에 붙는다) →
 * 밀가루 그릇 보기 → 신상들 가운데 차리기(배치) →
 * 신상들이 먹는지 지켜보기(길게 누르기 — 눈을 떼면 흐려져 이어 지켜본다; 야살 11: 아무도 먹지도 대답하지도 않았다) → 도끼 들기 →
 * 신상 다섯 내려치기(충전 휘두르기 ×5 — 신상마다 크기가 달라 알맞은 세기(금빛 구간)가 다르고, 휘두른 뒤 도끼를 다시 들어 올리는 동안은
 * 차지 않는다. 3장에서 깎은 신상에 눈 표식, 그것을 칠 때 craft_eyes 회수 대사) →
 * 큰 신상 손에 도끼 쥐여 주기(지키기 — 돌손 위에서 기우는 도끼를 금빛 안에 버텨 세운다, 기울어 떨어지면 다시) → 아침(디졸브, 데라가 문을 열고 들어와 발견 — 발견은 여기서 한 번) → 데라의 물음 →
 * terah_answer 선택 → 결과 장면(데라를 다시 들이지 않고 그 자리에서 손목을 붙잡는다).
 */
const BREAK = ['idol_break_01', 'idol_break_02', 'idol_break_03'];
const SWINGS = 5;
/** 신상마다 알맞은 세기 (금빛 구간) — 작은 것은 가볍게, 큰 것은 세게. 고정이라 이어하기가 같은 구간으로 되살린다 */
export const IDOL_ZONES: ReadonlyArray<readonly [number, number]> = [[0.68, 0.9], [0.5, 0.7], [0.74, 0.94], [0.56, 0.76], [0.7, 0.9]];
/** 도끼를 다시 들어 올리는 초 */
export const AXE_LIFT = 0.6;
/** 목표 패널 둘째 줄 (지금 할 일) — 새 문자열 */
export const CH5_TASK_BALANCE = '기우는 도끼를 큰 신상 손에 바로 세우자';
export const CH5_TASK_WATCH = '신상들이 먹는지 지켜보자';
export const CH5_TASK_LAMP = '부싯돌을 쳐서 등잔을 켜자';
/** 등잔이 붙기까지 불티 수 */
const SPARKS = 3;
/** 지켜보기가 다 차는 초 */
export const WATCH_SECONDS = 2.6;

export function setupCh5(r: Rig): void {
  const c = r.c;
  const ur = r.ctx.urStage;
  const TABLE = r.at('offering_table'), CORNER = r.at('workshop_corner'), ROW = r.at('idol_row'), BIG = r.at('big_idol'), DOOR = r.at('workshop_door');
  const flour = r.interaction('flour_offering'), axe = r.interaction('take_axe'), smash = r.interaction('smash_first');
  const hand = r.interaction('hand_axe'), morning = r.interaction('morning');
  const lampK = r.kitSpec('light_lamp');
  const BENCH = r.at('workbench');
  const placeFlour = r.kitSpec('place_flour'), charge = r.kitSpec('axe_charge'), give = r.kitSpec('give_axe'), watchK = r.kitSpec('watch_idols');
  /** 0 그릇 보기 · 1 차리기 · 2 도끼 · 3 내려치기 · 4 도끼 쥐여 주기 · 5 아침 · 6 결과 */
  let stage = 0;
  let broken = 0;
  const depth = eyeDepth(r.pick('craft_eyes'));
  // 3장에서 아브람이 깎은 신상 — 표식이 남아 있다 (선택이 없으면 표식 없음)
  idolMark(c, CARVED_IDOL_INDEX, depth);
  const goals = [flour.goalText, flour.goalText, axe.goalText, smash.goalText, hand.goalText, morning.goalText, morning.goalText];
  let balancing = false, watched = false, lit = false, sparks = 0;
  const refresh = (): void => {
    if (!lit) { r.goal(CH5_TASK_LAMP, sparks, SPARKS); return; }
    if (stage === 3) r.goal(goals[3], broken, SWINGS);
    else if (stage === 2 && !watched) r.goal(CH5_TASK_WATCH, 2, 5);
    else if (stage === 4 && balancing) r.goal(CH5_TASK_BALANCE, 4, 5);
    else r.goal(goals[stage], Math.min(stage, 5), 5);
  };
  refresh();
  const smallIdol = (i: number): { visible: boolean } | undefined => {
    const list = ur?.idols?.smallIdols;
    return Array.isArray(list) ? list[i] : undefined;
  };

  // 등잔 켜기: 부싯돌을 금빛에서 쳐야 불티가 심지에 붙는다 (빗맞으면 불티가 흩어지고 다시)
  const flint = r.kit('light_lamp', new TimingBar({ label: lampK.verb, steps: SPARKS, zoneStart: 0.42, zoneEnd: 0.62, period: 1.2, settle: 0.4 }), {
    at: BENCH,
    feedback: (o) => {
      if (o !== 'success') { r.sfx('ui_cancel'); r.burst('embers', BENCH, 1.0, 2); return; }
      sparks++;
      r.sfx(sparks >= SPARKS ? 'kindling_fire' : 'fire_ignite');
      r.burst('embers', BENCH, 1.0, 3 + sparks * 3);
      refresh();
    },
    done: () => { if (!lit) { lit = true; sparks = SPARKS; refresh(); } },
  });
  r.add('light_lamp', BENCH, {
    label: () => (!lit ? lampK.verb : null), goal: () => !lit, r: 1.8,
    act: () => { if (!lit) flint.start(); },
  });

  r.add(flour.id, TABLE, {
    label: () => (lit && stage === 0 ? flour.label : null), goal: () => lit && stage === 0, r: 1.8,
    act: () => {
      if (stage !== 0 || !lit) return;
      stage = 1;
      r.say(flour.lines);
      if (ur?.idols?.offeringBowl) ur.idols.offeringBowl.visible = false;
      r.sfx('ui_confirm');
      refresh();
    },
  });
  r.add('place_flour', BIG, {
    label: () => (stage === 1 ? placeFlour.verb : null), goal: () => stage === 1, r: 1.8,
    act: () => {
      if (stage !== 1) return;
      stage = 2;
      const bowl = ur?.idols?.offeringBowl;
      if (bowl) { bowl.position.set(BIG.x, 0.42, BIG.z - 0.4); bowl.visible = true; }
      r.sfx('foley_jar_place');
      r.burst('glory_sparkles', BIG, 0.5, 14);
      refresh();
    },
  });
  // 지켜보기: 차려 놓은 밀가루 앞에서 신상들이 먹는지 오래 지켜본다 (아무 일도 없다) — 눈을 떼면 흐려진다
  const watch = r.kit('watch_idols', new GazeHold(watchK.verb, WATCH_SECONDS), {
    at: BIG,
    feedback: (o) => {
      if (o !== 'success') { r.sfx('ui_cancel'); return; }
      r.sfx('fx_ominous_sting');
      r.burst('impact_dust', BIG, 0.5, 6);
    },
    done: () => { if (stage === 2 && !watched) { watched = true; refresh(); } },
  });
  r.add('watch_idols', BIG, {
    label: () => (stage === 2 && !watched ? watchK.verb : null), goal: () => stage === 2 && !watched, r: 1.8,
    act: () => { if (stage === 2 && !watched) watch.start(); },
  });
  r.add(axe.id, CORNER, {
    label: () => (stage === 2 && watched ? axe.label : null), goal: () => stage === 2 && watched, r: 1.8,
    act: () => {
      if (stage !== 2 || !watched) return;
      stage = 3;
      r.player()?.setHeld('axe');
      r.sfx('axe_pickup');
      r.say(axe.lines);
      refresh();
    },
  });

  const axeKit = new ChargeSwing({ label: charge.verb, steps: SWINGS, zoneStart: IDOL_ZONES[0][0], zoneEnd: IDOL_ZONES[0][1], settle: AXE_LIFT });
  const swing = r.kit('axe_charge', axeKit, {
    at: ROW,
    feedback: (o) => {
      r.player()?.playAction();
      if (o !== 'success') {
        r.sfx('axe_swing');
        r.burst('impact_dust', ROW, 0.6, 6);
        return;
      }
      broken++;
      // 다음 신상의 알맞은 세기
      const z = IDOL_ZONES[Math.min(broken, IDOL_ZONES.length - 1)];
      axeKit.setZone(z[0], z[1]);
      r.sfx(BREAK[broken % BREAK.length]);
      r.burst('stone_debris', ROW, 1.0, 22);
      r.burst('impact_dust', ROW, 0.7, 14);
      r.shake(0.32, 0.26);
      const idol = smallIdol(broken - 1);
      if (idol) idol.visible = false;
      if (broken === 1) r.say(smash.lines);
      // 회수: 3장에서 깎은 그 신상 (눈 표식) — 갈래마다 다른 한 줄
      if (broken - 1 === CARVED_IDOL_INDEX) { idolMark(c, CARVED_IDOL_INDEX, null); r.say(r.payoff('craft_eyes')); }
      refresh();
    },
    done: () => {
      broken = SWINGS;
      for (let i = 0; i < SWINGS; i++) { const idol = smallIdol(i); if (idol) idol.visible = false; }
      if (stage === 3) stage = 4;
      refresh();
    },
  });
  r.add(smash.id, ROW, {
    label: () => (stage === 3 ? smash.label : null), goal: () => stage === 3, r: 1.8,
    act: () => { if (stage === 3) swing.start(); },
  });

  // 도끼 쥐여 주기 (지키기): 누르면 도끼를 돌손 쪽으로 밀고 떼면 놓는다 — 도끼가 기운다(흔들림). 금빛 안에 모두 3초 버티면 선다.
  // 끝까지 밀면 도끼가 미끄러져 떨어지고(miss) 다시
  const lean = r.kit('give_axe', new KeepBand({ label: give.verb, need: 3, rise: 0.5, fall: 0.38, zoneStart: 0.44, zoneEnd: 0.68, gust: 0.26, gustRate: 2.2 }), {
    at: BIG,
    feedback: (o) => {
      if (o !== 'success') { r.sfx('axe_swing'); r.burst('impact_dust', BIG, 0.4, 6); r.shake(0.06, 0.12); return; }
      stage = 5;
      balancing = false;
      r.player()?.setHeld(null);
      if (ur?.idols?.axeMesh) ur.idols.axeMesh.visible = true;
      r.sfx('axe_pickup');
      r.burst('glory_sparkles', BIG, 1.8, 18);
      r.say(hand.lines);
      refresh();
    },
    done: () => { if (stage === 4) { stage = 5; balancing = false; if (ur?.idols?.axeMesh) ur.idols.axeMesh.visible = true; r.player()?.setHeld(null); refresh(); } },
  });
  r.add(hand.id, BIG, {
    label: () => (stage === 4 ? hand.label : null), goal: () => stage === 4, r: 1.8, height: 2.0,
    act: () => {
      if (stage !== 4) return;
      balancing = true;
      refresh();
      lean.start();
    },
  });

  r.add(morning.id, DOOR, {
    label: () => (stage === 5 ? morning.label : null), goal: () => stage === 5, r: 1.8,
    act: () => {
      if (stage !== 5) return;
      stage = 6;
      // 아침 장면(디졸브·데라 입장·물음) — 장면을 만들지 못하면 문소리와 명세 대사로
      let steps: Step[];
      try { steps = createTerahMorningSteps(c, (id) => r.pick(id)); } catch (e) { noteError('book1:terahMorning', e); steps = []; }
      if (steps.length === 0) { r.sfx('wood_door_open'); steps = beatSteps(morning.lines); }
      r.play(steps, () => r.choose('terah_answer', (o) => r.playLines(o.lines, () => r.playResult())), 'book1_morning_5');
    },
  });
}
