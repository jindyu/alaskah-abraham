import * as THREE from 'three';
import { kitShot } from '../kit/kitShot';
import type { Rig, Pt } from './rig';
import { propBox, propMat } from './rig';
import { keepsake, terahDeathSteps, theCallSteps } from './scenes';
import { beatSteps } from '../../scenes/frame';
import { StoneBalance, type Cairn } from '../kit/stoneBalance';

/**
 * 9장 · 하란 (아브람). 대표 조작 하나 — **아버지의 돌무지를 손으로 쌓는다**.
 * 아버지 곁에 서기 → 세월(아버지와 이야기) → 아버지의 장막(데라의 죽음 — 장면 쪽 createTerahDeathSteps, 없으면 명세 대사) →
 * 돌무지 장례: 언덕의 돌 일곱 개를 **하나씩** 두 팔에 안아(주인공이 돌을 진다, 걸음이 무거워진다) 무덤으로 나르고,
 * 무덤 앞에서 흔들리는 돌을 금빛에 맞춰 돌무지 위에 맞물린다 (StoneBalance — 높을수록 빨리 흔들리고 금빛이 좁다).
 * 빗맞으면 돌이 미끄러져 무덤 발치로 굴러떨어지고, 셋 넘게 쌓였으면 맨 위 돌까지 함께 떨어진다 — 길게 눌러 다시 들어 올려 다시 얹는다.
 * 다 쌓으면 무릎을 꿇고, 8장 pack_keepsake 회수(고른 물건이 무덤 곁에 놓이고 갈래마다 다른 한 줄·소리) →
 * 언덕 위 부르심(하늘을 올려다본다) → haran_depart 선택(2권이 읽는 두 갈래 — 흙 한 줌이면 한 줌을 올린다) → 결과 장면.
 * (예전의 물 긷기·말뚝·줄 당기기는 덧붙인 작은 막대라 걷어냈다 — §10.2)
 */
export const STONES = 7;
/** 목표 패널 둘째 줄 (지금 할 일) — 새 문자열 */
export const CH9_TASK_TAKE = '돌 더미에서 돌을 하나 안아 들자';
export const CH9_TASK_SET = '무덤 앞에서 돌을 돌무지에 얹자';
/** 떨어진 돌을 다시 들 때 위젯 안내 — 새 문자열 */
export const CH9_LIFT = '떨어진 돌을 다시 들어 올리자';
/** 안고 온 돌을 돌무지 위로 들어 올릴 때 위젯 안내 — 새 문자열 */
export const CH9_HEAVE = '돌을 돌무지 위로 들어 올리자';
/** 돌을 안고 걷는 걸음 배율 */
export const CARRY_SPEED = 0.72;

/** 돌무지 돌 일곱의 자리 (무덤 발치 쪽에 3·2·1·1 로 쌓는다) — 무덤 중심 기준 [x, 바닥 y, z] */
const STACK: ReadonlyArray<readonly [number, number, number]> = [
  [-0.95, 0.62, -0.12], [-0.6, 0.62, 0.14], [-0.27, 0.62, -0.1],
  [-0.78, 0.86, 0.02], [-0.44, 0.86, 0.0],
  [-0.62, 1.1, 0.02],
  [-0.6, 1.34, 0.0],
];
const STONE_W = 0.36, STONE_H = 0.24, STONE_D = 0.3;

/** 그리지 않는 재질 (샷 검사용 머리돌 상자) */
let probeMat: THREE.MeshBasicMaterial | null = null;

export function setupCh9(r: Rig): void {
  const c = r.c;
  const GATE = r.at('haran_gate'), TENT = r.at('terah_tent');
  const GRAVE = r.at('cairn_site'), PILE = r.at('stone_pile');
  const name = r.interaction('terah_name'), years = r.interaction('years_pass'), death = r.interaction('terah_death'), call = r.interaction('the_call');
  const cairnK = r.kitSpec('cairn_stones');
  const pl = r.player();
  /** 0 아버지 곁 · 1 세월 · 2 죽음 · 3 돌무지 · 4 부르심 · 5 결과 */
  let stage = 0;
  /** 지금 돌을 안고 있나 · 끝낸 나르기 수 */
  let carrying = false, trips = 0;
  const cairn: Cairn = { placed: 0, total: STONES };
  const refresh = (): void => {
    if (stage === 3) r.goal(carrying ? CH9_TASK_SET : CH9_TASK_TAKE, cairn.placed, STONES);
    else r.goal([name.goalText, years.goalText, death.goalText, '', call.goalText, call.goalText][stage] || call.goalText);
  };
  refresh();

  // ── 세계 안의 돌무지: 쌓인 돌 일곱(처음엔 숨김) · 안고 흔드는 돌 · 굴러떨어진 돌 둘 ──
  const stoneMat = propMat(0x9a8c78), stoneTop = propMat(0x7e725f);
  const stones = new THREE.Group();
  stones.name = 'b1_cairn';
  const set: THREE.Mesh[] = [];
  for (let k = 0; k < STONES; k++) {
    const [x, y, z] = STACK[k];
    const m = propBox(stones, k % 2 ? stoneTop : stoneMat, GRAVE.x + x, y, GRAVE.z + z, STONE_W, STONE_H, STONE_D);
    m.rotation.y = (k * 0.7) % 0.6 - 0.3;
    m.name = 'b1_cairn_stone'; // 결과 장면(results.ts ch9)이 다 쌓인 돌무지를 보일 때 찾는다
    m.visible = false;
    set.push(m);
  }
  const swayStone = propBox(stones, stoneMat, 0, 0, 0, STONE_W, STONE_H, STONE_D);
  swayStone.visible = false;
  /** 굴러떨어진 돌 (손에서 떨어진 것 · 함께 떨어진 맨 위 돌) — 무덤 발치 앞 */
  const fallen = [propBox(stones, stoneMat, GRAVE.x - 0.9, 0, GRAVE.z + 1.15, STONE_W, STONE_H, STONE_D), propBox(stones, stoneTop, GRAVE.x - 0.3, 0, GRAVE.z + 1.3, STONE_W, STONE_H, STONE_D)];
  fallen[0].visible = fallen[1].visible = false;
  r.prop(stones);
  // 샷 검사용 머리돌 상자 (무대의 머리돌은 병합된 메시라 따로 잴 수 없다 — 그리지 않는 같은 크기 상자)
  if (!probeMat) probeMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const head = propBox(new THREE.Group(), probeMat, GRAVE.x + 0.35, 0.3, GRAVE.z - 0.62, 0.86, 1.5, 0.3); // 무대 haran.ts 의 머리돌과 같은 자리·크기
  head.name = 'b1_grave_stone_probe';
  r.prop(head);
  /** 쌓인 돌을 cairn.placed 에 맞춰 보인다 (떨어진 맨 위 돌은 사라진다) */
  const showStack = (): void => { for (let k = 0; k < STONES; k++) set[k].visible = k < cairn.placed; };
  /** 안고 서는 자리: 돌무지 남쪽(카메라 쪽) — 머리돌과 돌무지가 주인공 위에 보인다 */
  const SET_AT: Pt = { x: GRAVE.x - 0.55, z: GRAVE.z + 1.7 };

  r.add(name.id, GATE, {
    label: () => (stage === 0 ? name.label : null), goal: () => stage === 0, r: 2.0,
    act: () => { if (stage !== 0) return; stage = 1; r.say(name.lines); refresh(); },
  });
  r.add(years.id, TENT, {
    label: () => (stage === 1 ? years.label : null), goal: () => stage === 1, r: 1.8,
    act: () => { if (stage !== 1) return; stage = 2; r.playLines(years.lines, refresh); refresh(); },
  });
  r.add(death.id, TENT, {
    label: () => (stage === 2 ? death.label : null), goal: () => stage === 2, r: 1.8,
    act: () => {
      if (stage !== 2) return;
      stage = 3;
      // 데라의 죽음: 장면 쪽 연출(createTerahDeathSteps — 매장 소리도 장면이 낸다). 실패하면 명세 대사를 자막으로
      r.play(terahDeathSteps(c, r.ctx.getPick) ?? beatSteps(death.lines), refresh, 'book1_terah_death_9');
      refresh();
    },
  });

  // 돌을 다 쌓았다: 무릎 꿇고, 8장에서 고른 가족의 물건이 무덤 곁에 놓인다 — 갈래마다 다른 소품·소리·한 줄
  const keepsakeDone = (): void => {
    stage = 4;
    pl?.setPose('kneel');
    const tag = r.pick('pack_keepsake');
    keepsake(c, tag, GRAVE.x - 1.1, GRAVE.z + 1.0);
    if (tag === r.optionTag('pack_keepsake', 0)) r.sfx('foley_cloth_rustle');
    else if (tag === r.optionTag('pack_keepsake', 1)) r.sfx('stone_tomb_roll');
    else if (tag) r.sfx('camel_bells');
    if (tag) r.burst('glory_sparkles', GRAVE, 0.5, 14);
    refresh();
    // 회수 한 줄은 무덤 앞에 멈춰 선 자막으로
    r.playLines(r.payoff('pack_keepsake'), refresh, 'book1_lines_9_keepsake');
  };

  // 돌 하나 얹기 (나르기마다 kit 하나 — 떨어진 맨 위 돌은 같은 kit 에서 다시 얹는다)
  const top = new THREE.Vector3();
  const kits = Array.from({ length: STONES }, (_v, t) => {
    const kit = new StoneBalance({ label: cairnK.verb, liftLabel: CH9_LIFT, heaveLabel: CH9_HEAVE, cairn });
    return r.kit(`cairn_stones_${t + 1}`, kit, {
      at: GRAVE,
      opts: {
        onStart: () => {
          pl?.setCarry(null);
          // 돌무지 남쪽의 서는 자리로 (상호작용 반경 안 — 머리돌·돌무지가 주인공 위에 오게)
          r.teleport(SET_AT);
          pl?.faceTo(GRAVE.x - 0.6, GRAVE.z);
          pl?.setPose('offer');
          swayStone.visible = true;
          if (t === 0) kitShot(9, r.player(), head, 'grave_stone');
        },
        onTick: (_dt, _x, _z, st) => {
          // 두 팔에 든 돌이 돌무지 위에서 흔들린다 (위젯의 표식과 같은 값) — 떨어진 돌을 들 때는 발치에서 올라온다
          const k = Math.min(STONES - 1, cairn.placed), [x, y, z] = STACK[k];
          if (kit.isLifting && st.label === CH9_HEAVE) {
            // 안고 온 돌을 가슴에서 돌무지 위로 밀어 올린다
            top.set(SET_AT.x + (GRAVE.x + x - SET_AT.x) * st.progress, 0.7 + (y + 0.28 - 0.7) * st.progress, SET_AT.z - 0.45 + (GRAVE.z + z - SET_AT.z + 0.45) * st.progress);
            pl?.setPose(st.progress < 0.5 ? 'offer' : 'lift');
          } else if (kit.isLifting) {
            top.set(GRAVE.x - 0.6, 0.1 + st.progress * 0.9, GRAVE.z + 1.15);
            pl?.setPose(st.progress < 0.5 ? 'crouch' : 'offer');
          } else {
            const off = (st.marker - 0.5) * 0.9;
            top.set(GRAVE.x + x + off, y + 0.28 + Math.abs(off) * 0.15, GRAVE.z + z);
          }
          swayStone.position.set(top.x, top.y + STONE_H / 2, top.z);
          swayStone.rotation.z = kit.isLifting ? 0 : (st.marker - 0.5) * 0.6;
        },
        onStop: () => { swayStone.visible = false; pl?.setPose(null); },
      },
      feedback: (o, i) => {
        if (o === 'success') {
          // 돌이 맞물린다
          showStack();
          fallen[0].visible = fallen[1].visible = false;
          pl?.playAction('place');
          r.sfx('stone_altar_stack');
          const p = STACK[Math.max(0, Math.min(STONES - 1, i))];
          top.set(GRAVE.x + p[0], p[1], GRAVE.z + p[2]);
          r.burst('impact_dust', top as unknown as Pt, 0.4 + cairn.placed * 0.05, 10);
          r.shake(0.05, 0.1);
          refresh();
          return;
        }
        // 미끄러졌다: 돌이 무덤 발치로 굴러떨어진다 (높으면 맨 위 돌까지)
        fallen[0].visible = true;
        if (kit.knocked) { fallen[1].visible = true; showStack(); r.sfx('stone_tomb_roll'); r.shake(0.14, 0.25); }
        r.sfx('body_fall'); r.shake(0.06, 0.12);
        pl?.playAction('stumble');
        r.burst('impact_dust', fallen[0].position as unknown as Pt, 0.2, 8);
        refresh();
      },
      done: () => {
        if (stage !== 3 || trips !== t) return;
        trips = t + 1;
        cairn.placed = trips; // 이어하기(결과만 재생)에서도 같은 단 수
        carrying = false;
        showStack();
        fallen[0].visible = fallen[1].visible = false;
        if (trips >= STONES) { keepsakeDone(); return; }
        refresh();
      },
    });
  });

  r.add('cairn_take', PILE, {
    label: () => (stage === 3 && !carrying ? cairnK.verb : null), goal: () => stage === 3 && !carrying, r: 1.9,
    act: () => {
      if (stage !== 3 || carrying || trips >= STONES) return;
      carrying = true;
      // 두 팔에 돌을 안는다 — 걸음이 무거워진다
      pl?.setCarry('stones');
      pl?.playAction('lift');
      if (pl) pl.speedMul = CARRY_SPEED;
      r.sfx('stone_altar_stack');
      r.burst('impact_dust', PILE, 0.3, 6);
      refresh();
    },
  });
  r.add('cairn_stones', SET_AT, {
    label: () => (stage === 3 && carrying ? cairnK.verb : null), goal: () => stage === 3 && carrying, r: 1.3,
    act: () => {
      if (stage !== 3 || !carrying || trips >= STONES) return;
      kits[trips].start();
    },
  });

  r.add(call.id, GRAVE, {
    label: () => (stage === 4 ? call.label : null), goal: () => stage === 4, r: 2.0,
    act: () => {
      if (stage !== 4) return;
      stage = 5;
      // 부르심: 일어나 하늘을 올려다본다
      pl?.setPose('gaze'); pl?.setLook(0.5);
      const afterCall = (): void => r.choose('haran_depart', (o) => {
        pl?.setLook(0);
        // 흙 한 줌을 올리고 떠나는 갈래면 무덤에 한 줌을 올린다
        if (o.tag === r.optionTag('haran_depart', 0)) { pl?.setPose('kneel'); pl?.playAction('place'); r.sfx('burial_earth'); r.burst('impact_dust', GRAVE, 0.7, 8); }
        else { pl?.setPose(null); r.sfx('camel_call'); }
        r.playLines(o.lines, () => r.playResult());
      });
      const callSteps = theCallSteps(c);
      if (callSteps) r.play(callSteps, afterCall, 'book1_the_call_9'); else r.playLines(call.lines, afterCall);
    },
  });
}
