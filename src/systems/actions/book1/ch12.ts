import * as THREE from 'three';
import { kitShot } from '../kit/kitShot';
import type { Rig, Pt } from './rig';
import { propBox } from './rig';
export { OrderedPick, VERB_AIM_NOTICE } from '../kit/orderedPick';
import type { Beat } from '../../../data/chapterSpec/schema';
import { WalkKit } from './walkKits';
import { RitualKit, type RitualBeat } from '../kit/ritual';

/**
 * 12장 · 장막 · 붉은 죽 (에서, 현재 → 액자 닫기). 대표 조작 하나 — **맹세하고, 먹고, 마시고, 일어나 가는 의식을 손으로** (창 25:33~34).
 * 지친 걸음(숨이 차면 무릎을 짚고 E 길게 눌러 숨 고르기) → 야곱 앞: 야곱의 청 → esau_oath 선택 →
 * 의식 (RitualKit — 박자마다 입력이 다르고, 주인공이 그 동작을 한다):
 *  · 맹세: 손을 들고 길게 눌러 버틴다 — 다 차기 전에 손을 내리면 머뭇거림 (다시 들어 이어).
 *  → 「죽을 먹기」(솥 앞에서 E): 야곱이 붉은 죽을 그릇에 퍼 준다 (주인공이 그릇을 든다)
 *  · 먹고: 허기에 떨리는 숟가락이 입에 오는 순간 E (네 술) — 빗맞으면 죽을 흘린다.
 *  · 마시고: 물가죽을 길게 눌러 기울이다 알맞을 때 뗀다 — 너무 기울이면 물이 쏟아진다.
 *  · 일어나: 무릎을 짚고 길게 눌러 일어선다 — 떼면 주저앉는다.
 *  → 갔다: 그릇을 내려놓고 야곱의 솥을 떠나 걸어간다 (세계 안에서 실제로 걸어 나간다) → 결과 장면.
 * 「먹고」 뒤 11장 nimrod_strike, 「마시고」 뒤 10장 esau_heart_2 회수 한 줄 (명세 kit.four_verbs.afterStep).
 * (예전의 그릇 내밀기 지키기 막대·맹세 길게 누르기 막대·동사 고르기 메뉴는 하나의 의식으로 합쳤다 — §10.2)
 */
/** 목표 핀·목표 패널 둘째 줄 — 새 문자열 */
export const CH12_PIN_POT = '솥으로';
export const CH12_TASK_WALK = '숨을 고르며 솥까지 걷자';
export const CH12_TASK_OATH = '손을 들어 맹세하자';
export const CH12_TASK_LEAVE = '그릇을 내려놓고 떠나자';
/** 의식 박자마다의 위젯 안내 — 새 문자열 */
export const RITE_SWEAR = '손을 들어 맹세하자 (길게)';
export const RITE_EAT = '숟가락이 입에 올 때 E';
export const RITE_DRINK = '물가죽을 기울이다 알맞을 때 떼자';
export const RITE_RISE = '무릎을 짚고 일어서자 (길게)';
/** 예전 동사 고르기의 놓인 순서 (테스트 호환 — 의식은 성경의 순서대로 한다) */
export const VERB_LAYOUT: readonly number[] = [2, 0, 3, 1];
/** 맹세하는 손을 들고 있는 초 */
export const OATH_SECONDS = 2.2;
/** 의식: 맹세(1) · 먹고(4술) · 마시고(1) · 일어나(1) */
export const RITE: readonly RitualBeat[] = [
  { label: RITE_SWEAR, mode: 'hold', dur: OATH_SECONDS, missOnRelease: true, pauseAfter: true },
  { label: RITE_EAT, mode: 'timing', count: 4, period: 1.5, tremble: 0.05, zoneStart: 0.7, zoneEnd: 0.9 },
  { label: RITE_DRINK, mode: 'charge', dur: 1.4, zoneStart: 0.58, zoneEnd: 0.8 },
  { label: RITE_RISE, mode: 'hold', dur: 2.4 },
];
/** 동사 번호 (명세 items: 먹고 0 · 마시고 1 · 일어나 2 · 갔다 3) ← 의식 박자 */
const VERB_OF_BEAT = [-1, 0, 1, 2];
const STEPS = ['footstep_dirt_01', 'footstep_dirt_02', 'footstep_dirt_03', 'footstep_dirt_04'];
/** 떠나는 자리 (솥에서 동쪽으로, 야곱의 장막을 등지고) */
const LEAVE_DX = 8.5, LEAVE_DZ = 4.0;

export function setupCh12(r: Rig): void {
  const START = r.at('walk_start'), POT = r.at('stew_pot');
  const looks = r.interaction('jacob_looks'), eat = r.interaction('eat');
  const weary = r.kitSpec('weary_walk'), verbs = r.kitSpec('four_verbs');
  const after = (verbs as { afterStep?: ReadonlyArray<{ step: number; payoff?: string; lines?: readonly Beat[] }> }).afterStep ?? [];
  const pl = r.player();
  /** 0 걷기 · 1 야곱 앞 · 2 맹세 · 3 죽 받기 · 4 먹고 마시고 일어나 · 5 떠나기 · 6 결과 */
  let stage = 0;
  let verbsDone = 0;
  const flag = new Uint8Array(2); // [쉬는 중이었나, 발소리 번호]
  const refresh = (): void => {
    if (stage === 0) r.goal(CH12_TASK_WALK);
    else if (stage === 1) r.goal(looks.goalText);
    else if (stage === 2) r.goal(CH12_TASK_OATH);
    else if (stage === 5) r.goal(CH12_TASK_LEAVE, 3, 4);
    else r.goal(eat.goalText, verbsDone, 4);
  };
  refresh();
  r.teleport(START);

  // 지친 걸음: 숨이 빨리 차고(1 u 에 0.24), 숨 고르기가 길다 — 사냥에서 빈손으로 돌아온 몸
  const walk = new WalkKit({ label: weary.verb, mode: 'breath', goalX: POT.x, goalZ: POT.z, goalR: 2.4, beat: 0.9, breathFill: 0.24, restSeconds: 2.0 });
  walk.onBeat = () => { r.sfx(STEPS[flag[1]++ & 3]); };
  const opts = {
    mobile: true, speedMul: 0.6,
    onTick: (): void => {
      const resting = walk.resting ? 1 : 0;
      opts.speedMul = resting ? 0.05 : 0.6;
      if (resting && !flag[0]) { r.sfx('battle_pain_grunt_01'); r.shake(0.05, 0.2); pl?.setPose('kneel'); }
      if (!resting && flag[0]) pl?.setPose(null);
      flag[0] = resting;
    },
  };
  const walking = r.kit('weary_walk', walk, {
    at: START, opts,
    feedback: (o) => { if (o === 'success') r.sfx('stew_bowl'); },
    done: () => { pl?.setPose(null); if (stage === 0) { stage = 1; refresh(); } },
  });
  walking.start();
  r.pin('weary_walk', POT, CH12_PIN_POT, () => stage === 0 && walking.running(), 2.2);

  // 의식 (맹세 → [죽 받기] → 먹고·마시고·일어나)
  const rite = new RitualKit(RITE);
  const potProbe = r.prop(probeAt(POT));
  const STAND: Pt = { x: POT.x, z: POT.z + 1.9 };
  let shot = false;
  /** 지금 박자에 맞는 자세·소품 (박자가 바뀔 때만) */
  let posed = -1;
  const poseFor = (b: number): void => {
    if (b === posed || !pl) return;
    posed = b;
    if (b === 0) { pl.setCarry(null); pl.setHeld(null); pl.setPose('pray'); }
    else if (b === 1) { pl.setHeld('ladle'); pl.setCarry('bowl'); pl.setPose('kneel'); }
    else if (b === 2) { pl.setCarry(null); pl.setHeld('jar'); pl.setPose('kneel'); }
    else if (b === 3) { pl.setHeld(null); pl.setPose('kneel'); }
  };
  const handle = r.kit('four_verbs', rite, {
    at: POT,
    opts: {
      onStart: () => {
        // 솥 남쪽의 서는 자리로 (솥이 주인공 위에, 야곱 자리와 겹치지 않게 — 샷 리스트 솥 앞 (0, 2.4))
        if (!shot) r.teleport(STAND);
        pl?.faceTo(POT.x, POT.z); posed = -1; poseFor(rite.beat);
        if (!shot) { shot = true; kitShot(12, r.player(), potProbe, 'cauldron'); }
      },
      onTick: (_dt, _x, _z, st) => {
        poseFor(rite.beat);
        // 일어서기: 반쯤 차면 무릎을 펴고 버틴다
        if (rite.beat === 3 && pl) pl.setPose(st.progress > 0.55 ? 'brace' : 'kneel');
      },
      onStop: () => { posed = -1; },
    },
    feedback: (o, i) => {
      const b = rite.beatOf(i);
      if (o !== 'success') {
        // 박자마다 다른 실패가 세계에 남는다: 머뭇거림 · 죽을 흘림 · 물을 쏟음
        if (b === 0) { pl?.playAction('nod'); r.sfx('foley_jar_place'); }
        else if (b === 1) { pl?.playAction('recoil'); r.sfx('stew_bowl'); r.burst('impact_dust', POT, 0.3, 6); r.shake(0.04, 0.12); }
        else if (b === 2) { pl?.playAction('recoil'); r.sfx('water_pour'); r.burst('miracle_dew', POT, 0.9, 10); }
        else { pl?.playAction('stumble'); r.sfx('body_fall'); }
        return;
      }
      if (b === 0) { r.sfx('seal_contract'); r.shake(0.05, 0.2); pl?.setPose(null); }
      else if (b === 1) { pl?.playAction('tap'); r.sfx('stew_eat'); }
      else if (b === 2) { pl?.playAction('lift'); r.sfx('waterskin_empty'); }
      else { pl?.setPose(null); r.sfx('foley_cloth_rustle'); }
      const next = rite.beatOf(i + 1);
      // 동사 하나를 마쳤다 (박자의 마지막 단위) — 회수 한 줄
      const v = VERB_OF_BEAT[b];
      if (v >= 0 && (next !== b || i + 1 >= rite.state.steps)) {
        verbsDone = v + 1;
        for (const a of after) if (a.step === v) r.say(a.payoff ? r.payoff(a.payoff) : a.lines);
        refresh();
      }
      if (b === 0) {
        // 맹세를 마쳤다 — 야곱이 죽을 퍼 줄 때까지 kit 를 내린다
        stage = 3;
        handle.pause();
        refresh();
      }
    },
    done: () => {
      if (stage !== 4) return;
      stage = 5;
      verbsDone = 3;
      pl?.setPose(null); pl?.setHeld(null); pl?.setCarry(null);
      refresh();
    },
  });

  r.add(looks.id, POT, {
    label: () => (stage === 1 ? looks.label : null), goal: () => stage === 1, r: 2.2,
    act: () => {
      if (stage !== 1) return;
      stage = 2;
      refresh();
      // 야곱의 청 · 에서의 대답 → 맹세의 갈래 → 손을 들어 맹세한다
      r.playLines(looks.lines, () => r.choose('esau_oath', (o) => r.playLines(o.lines, () => { refresh(); handle.start(); })));
    },
  });
  r.add(eat.id, POT, {
    label: () => (stage === 3 ? eat.label : null), goal: () => stage === 3, r: 2.2,
    act: () => {
      if (stage !== 3) return;
      stage = 4;
      // 야곱이 붉은 죽을 그릇에 퍼 준다
      r.say(eat.lines);
      r.sfx('stew_bowl');
      refresh();
      handle.start();
    },
  });
  // 갔다: 실제로 걸어 나간다
  const LEAVE: Pt = { x: POT.x + LEAVE_DX, z: POT.z + LEAVE_DZ };
  r.add('esau_goes', LEAVE, {
    label: () => (stage === 5 ? CH12_TASK_LEAVE : null), goal: () => stage === 5, r: 1.6,
    act: () => {
      if (stage !== 5) return;
      stage = 6;
      verbsDone = 4;
      refresh();
      r.sfx('footstep_dirt_02');
      r.playResult();
    },
  });
}


/** 샷 검사용 솥 상자 (무대의 솥은 병합된 메시라 따로 잴 수 없다 — 그리지 않는 같은 크기 상자) */
let probeMat: THREE.MeshBasicMaterial | null = null;
function probeAt(p: Pt): THREE.Mesh {
  if (!probeMat) probeMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const m = propBox(new THREE.Group(), probeMat, p.x, 0, p.z, 1.3, 1.3, 1.3);
  m.name = 'b1_cauldron_probe';
  return m;
}
