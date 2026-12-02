import * as THREE from 'three';
import { FireRevive } from '../kit/fireRevive';
import { kitShot } from '../kit/kitShot';
import type { Rig, Pt } from './rig';
import { propBox, propMat } from './rig';
import { flare } from './scenes';

/**
 * 10장 · 아브라함의 장막 (에서, 현재층 — 0장과 수미상관). 대표 조작 하나 — **꺼져 가는 할아버지의 불을 다시 살린다** (FireRevive).
 * 화로 앞에 쪼그려 앉아 숨을 불어(짧게 세 번, 길게 한 번) 불씨를 살리면, 땔감을 직접 가지러 간다 — 장막 안의 마른 풀 바구니·잔가지 묶음,
 * 장막 밖의 굵은 가지 더미·장작더미 (주인공이 땔감을 안고 온다, 장작은 무거워 걸음이 느리다). 화로에 얹는 차례가 맞으면 불이 한 단 커지고
 * 다시 불어 옮겨 붙인다. 틀리면(굵은 것을 먼저) 불이 숨이 막혀 한 단 사그라들고 연기 — 그 땔감은 제자리로, 다시 불어 살린 뒤 다시 가져온다.
 *  · 불을 살리는 동안 도입의 "…말이 길었구나"에 이어 그날 밤의 대답 회고(4장 star_answer 회수) · 불씨가 처음 살아나면 하란을 떠나던 날(9장 haran_depart 회수)
 * → 할아버지 곁에 앉기: 8장 막간의 반응을 기억하는 첫 마디(esau_heart_1 회수) · 니므롯 이야기로 끝 → esau_heart_2 선택 →
 * 활과 화살통을 집어 멘다 (주인공 손에 활) → 결과 장면.
 * (예전의 시위 걸기·당겨 버티기·화살 고르기는 덧붙인 작은 막대라 걷어냈다 — §10.2)
 */
/** 목표 패널 둘째 줄 (지금 할 일) — 새 문자열 */
export const CH10_TASK_FIRE = '짧게 세 번, 길게 한 번 불어 넣자';
export const CH10_TASK_FETCH = '가는 땔감부터 하나씩 가져와 불에 얹자';
export const CH10_TASK_FEED = '안고 온 땔감을 불에 얹자';
/** 땔감 (명세 items 순서 — 마른 풀 0 · 잔가지 1 · 굵은 가지 2 · 장작 3)이 놓인 자리 [x, z] · 안고 걷는 걸음 배율 */
export const FUEL_SPOTS: ReadonlyArray<readonly [number, number]> = [[0.9, 2.2], [-3.4, 4.2], [2.8, 6.6], [-3.0, 6.8]];
const FUEL_SPEED = [1, 1, 0.85, 0.65];
/** 땔감마다 손에 드는 짐 · 화로에 얹힌 모양 색 */
const FUEL_COLOR = [0xd8c070, 0x8a6a44, 0x6a4a2c, 0x5a3e24];
/** 그리지 않는 재질 (샷 검사용 화로 상자) */
let probeMat: THREE.MeshBasicMaterial | null = null;

export function setupCh10(r: Rig): void {
  const c = r.c;
  const HEARTH = r.at('hearth'), SEAT = r.at('abraham_seat'), BOW = r.at('bow_rack');
  const talk = r.interaction('fire_talk');
  const revive = r.kitSpec('revive_fire'), bow = r.kitSpec('take_bow'), feedK = r.kitSpec('feed_fire');
  const fuelNames = feedK.items ?? [];
  const pl = r.player();
  /** 0 불 · 1 곁에 앉기 · 2 활 메기 · 3 결과 */
  let stage = 0;
  /** 안고 있는 땔감 (-1 = 없음) · 숨 수(이번 박자) */
  let carried = -1, breaths = 0;
  let recalled = false, revived = false;
  // 숨 박자: 처음은 짧게 셋·길게 하나, 굵은 땔감일수록 긴 숨이 늘어난다 (굵은 가지·장작·마지막 불길은 길게 둘 — 긴 숨 사이엔 짧은 숨)
  const S = false, L = true;
  const fire = new FireRevive({ label: revive.verb, fuels: 4, longMin: 1.1, patterns: [[S, S, S, L], [S, S, S, L], [S, L, S, L], [S, L, S, L], [S, L, S, L]] });
  const refresh = (): void => {
    if (stage === 0 && fire.phase === 'fetch') r.goal(carried >= 0 ? CH10_TASK_FEED : CH10_TASK_FETCH, fire.fed, 4);
    else if (stage === 0) r.goal(CH10_TASK_FIRE, fire.fed, 4);
    else if (stage === 1) r.goal(talk.goalText);
    else r.goal(bow.verb);
  };
  flare(c, 0.15);
  refresh();

  // ── 세계 안의 불: 땔감 더미 넷 · 화로에 얹힌 땔감 · 불꽃 (단마다 커진다) ──
  const world = new THREE.Group();
  world.name = 'b1_fire_world';
  const piles: THREE.Group[] = [];
  for (let k = 0; k < 4; k++) {
    const g = new THREE.Group();
    const [x, z] = FUEL_SPOTS[k];
    const m = propMat(FUEL_COLOR[k]);
    if (k === 0) { propBox(g, propMat(0x8a6a44), x, 0, z, 0.6, 0.3, 0.5); propBox(g, m, x, 0.3, z, 0.5, 0.2, 0.4); }
    else for (let j = 0; j < 3 + k; j++) propBox(g, m, x + ((j % 3) - 1) * 0.12 * (k + 1), Math.floor(j / 3) * (0.06 + k * 0.05), z, 0.12 + k * 0.08, 0.06 + k * 0.05, 0.5 + k * 0.15);
    world.add(g);
    piles.push(g);
  }
  const laid: THREE.Mesh[] = [];
  for (let k = 0; k < 4; k++) {
    const m = propBox(world, propMat(FUEL_COLOR[k]), HEARTH.x + (k % 2 ? 0.08 : -0.08), 0.06 + k * 0.07, HEARTH.z, 0.5 - k * 0.04, 0.06 + k * 0.03, 0.18 + k * 0.05);
    m.rotation.y = k * 0.8;
    m.visible = false;
    laid.push(m);
  }
  const flame = propBox(world, propMat(0xffa828, { lit: false }), HEARTH.x, 0.08, HEARTH.z, 0.3, 0.3, 0.3);
  const flameCore = propBox(world, propMat(0xfff0b0, { lit: false }), HEARTH.x, 0.12, HEARTH.z, 0.14, 0.2, 0.14);
  /** 불의 세기 (0 숯불 ~ 1 활활) — 불꽃 상자의 크기와 화로 빛 */
  const setFire = (k: number): void => {
    const v = Math.max(0, Math.min(1, k));
    flame.visible = flameCore.visible = v > 0.12;
    // 크기는 유닛 그대로 (propBox 가 scale 로 치수를 담는다) — 활활 타도 너비 0.36·높이 0.46 (예전엔 0.8×1.1 의 빛나는 노란 상자가
    // 화로 뒤 아브라함의 몸을 통째로 가렸다)
    flame.scale.set(0.12 + v * 0.24, 0.1 + v * 0.36, 0.12 + v * 0.24); flame.position.y = 0.08 + flame.scale.y / 2;
    flameCore.scale.set(0.05 + v * 0.11, 0.05 + v * 0.25, 0.05 + v * 0.11); flameCore.position.y = 0.12 + flameCore.scale.y / 2;
    flare(c, 0.15 + v * 0.85);
  };
  setFire(0);
  r.prop(world);
  // 샷 검사용 화로 상자 (불꽃이 아직 숨어 있어도 잴 수 있게 — 그리지 않는다)
  if (!probeMat) probeMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const hearthProbe = propBox(new THREE.Group(), probeMat, HEARTH.x, 0, HEARTH.z, 1.6, 0.6, 1.6);
  hearthProbe.name = 'b1_hearth_probe';
  r.prop(hearthProbe);
  /** 지금 불의 단 (얹은 땔감 + 이번 숨) */
  const level = (): number => (fire.fed + breaths * 0.06) / 4;

  const handle = r.kit('revive_fire', fire, {
    at: HEARTH,
    opts: {
      onStart: () => { pl?.faceTo(HEARTH.x, HEARTH.z); pl?.setPose('crouch'); pl?.setCarry(null); },
      onStop: () => { pl?.setPose(null); },
    },
    feedback: (o, i) => {
      if (i >= 100) {
        // 땔감을 얹었다
        const k = i - 100;
        if (o === 'success') {
          laid[Math.max(0, Math.min(3, k))].visible = true;
          pl?.playAction('push');
          r.sfx(k >= 3 ? 'kindling_fire' : 'wood_stack_logs');
          r.burst('embers', HEARTH, 0.6, 6 + k * 5);
        } else {
          // 굵은 것을 먼저 얹었다 — 불이 숨이 막혀 한 단 사그라든다. 그 땔감은 제자리로
          pl?.playAction('recoil');
          r.sfx('fire_burst'); r.shake(0.06, 0.15);
          r.burst('furnace_smoke', HEARTH, 0.5, 14);
          if (carried >= 0) piles[carried].visible = true;
        }
        carried = -1;
        breaths = 0;
        setFire(level() - (o === 'success' ? 0 : 0.15));
        refresh();
        return;
      }
      if (o !== 'success') {
        // 박자가 어긋났다 — 연기만 나고 처음부터
        breaths = 0;
        r.burst('furnace_smoke', HEARTH, 0.4, 6);
        r.sfx('fire_burst');
        setFire(level());
        refresh();
        return;
      }
      breaths++;
      pl?.playAction('nod'); // 몸을 숙여 숨을 불어 넣는다
      r.burst('embers', HEARTH, 0.4, 3 + breaths * 3);
      r.sfx(breaths >= 4 ? 'kindling_fire' : 'fire_ignite');
      setFire(level() + 0.05);
      if (fire.phase === 'fetch') {
        // 불씨가 붙었다 — 땔감을 가지러 간다 (kit 는 자리에서 내리고 진행은 그대로)
        breaths = 0;
        handle.pause();
        pl?.setPose(null);
        if (!revived) {
          revived = true;
          // 회수: 불이 다시 살아난 자리에서 하란을 떠나던 날을 돌아본다 (9장 haran_depart — 2권에서도 한 번 더 회수)
          r.say(r.payoff('haran_depart'));
        }
      }
      refresh();
    },
    done: () => {
      if (stage !== 0) return;
      stage = 1;
      setFire(1);
      pl?.setPose(null);
      refresh();
    },
  });

  // 불 앞: 숨 불기 (처음) · 안고 온 땔감 얹기 (그 뒤)
  r.add('revive_fire', HEARTH, {
    label: () => (stage === 0 && fire.phase === 'blow' && !handle.running() ? revive.verb : null),
    goal: () => stage === 0 && fire.phase === 'blow',
    act: () => {
      if (stage !== 0 || fire.phase !== 'blow') return;
      // 회수: "…말이 길었구나" 바로 뒤, 불을 살리는 동안 그날 밤의 대답을 돌아본다 (4장 star_answer)
      if (!recalled) { recalled = true; r.say(r.payoff('star_answer')); kitShot(10, r.player(), hearthProbe, 'hearth'); }
      handle.start();
    },
  });
  r.add('feed_fire', HEARTH, {
    label: () => (stage === 0 && fire.phase === 'fetch' && carried >= 0 ? feedK.verb : null),
    goal: () => stage === 0 && fire.phase === 'fetch' && carried >= 0,
    act: () => {
      if (stage !== 0 || fire.phase !== 'fetch' || carried < 0) return;
      if (pl) pl.speedMul = 1;
      handle.start();
      fire.feed(carried);
    },
  });
  // 땔감 더미: 빈손이면 하나를 안아 든다 (가는 것부터 — 차례는 플레이어가 고른다)
  for (let k = 0; k < 4; k++) {
    const [x, z] = FUEL_SPOTS[k];
    const at: Pt = { x, z };
    r.add(`fuel_${k}`, at, {
      label: () => (stage === 0 && fire.phase === 'fetch' && carried < 0 && fire.fed <= k ? fuelNames[k] ?? null : null),
      goal: () => stage === 0 && fire.phase === 'fetch' && carried < 0 && fire.fed <= k,
      r: 1.4,
      act: () => {
        if (stage !== 0 || fire.phase !== 'fetch' || carried >= 0 || fire.fed > k) return;
        carried = k;
        piles[k].visible = false;
        pl?.setCarry('bundle');
        pl?.playAction('lift');
        if (pl) pl.speedMul = FUEL_SPEED[k];
        r.sfx(k >= 2 ? 'wood_stack_logs' : 'bush_rustle');
        refresh();
      },
    });
  }

  r.add(talk.id, SEAT, {
    label: () => (stage === 1 ? talk.label : null), goal: () => stage === 1,
    act: () => {
      if (stage !== 1) return;
      stage = 2;
      // 첫 마디(막간의 반응 회수) → 니므롯 이야기로 끝 ("살아 있다")
      const lines = [...r.payoff('esau_heart_1'), ...talk.lines];
      r.playLines(lines, () => r.choose('esau_heart_2', (o) => r.playLines(o.lines, refresh)));
      refresh();
    },
  });

  const chosen = (): boolean => r.hasChosen('esau_heart_2');
  // 활과 화살통을 집어 멘다: 양털 남쪽에 서서 (활과 화살통이 주인공 위쪽에 보이게)
  const TAKE_AT: Pt = { x: BOW.x + 0.3, z: BOW.z + 1.3 };
  r.add('take_bow', TAKE_AT, {
    label: () => (stage === 2 && chosen() ? bow.verb : null), goal: () => stage === 2 && chosen(), r: 1.4,
    act: () => {
      if (stage !== 2 || !chosen()) return;
      stage = 3;
      pl?.faceTo(BOW.x, BOW.z);
      pl?.playAction('lift');
      pl?.setHeld('bow');
      r.sfx('foley_rope_tie'); r.sfx('arrow_release');
      r.burst('impact_dust', BOW, 1.0, 6);
      r.playResult();
    },
  });
}
