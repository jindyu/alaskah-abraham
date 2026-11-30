import * as THREE from 'three';
import { TimingBar } from '../kit/timingBar';
import { HoldAction } from '../kit/holdAction';
import { OrderedPick } from '../kit/orderedPick';
import { propBox, propMat, type Rig } from './rig';
import { CARVED_IDOL_INDEX, eyeDepth, idolMark } from './scenes';

/**
 * 3장 · 우상 공방 (우르 공방 낮, 아브람). 아버지에게 가기(2장 bow_nimrod 회수 — 데라의 첫 대사) →
 * 【대표 조작】 신상 만들기 — 작업대에 몸을 숙이고:
 *  ① 눈 깎기 (타이밍): 먼저 craft_eyes 로 어떻게 팔지 고른다 — 깊이 파면 끌질 6번(눈마다 셋)·금빛 좁음, 얕게 파면 4번(눈마다 둘)·금빛 넓음.
 *     금빛에서 끌을 치면 눈자리가 파이고(신상 얼굴에 눈이 생긴다), 빗맞으면 끌이 미끄러져 신상 얼굴에 깨진 자국이 남는다 —
 *     자국 수는 기록되어 5장에서 그 신상이 그만큼 약하다 (CARVE_FLAWS_PICK).
 *  ② 칠하기 (순서): 흰 바탕 → 살빛 얼굴 → 붉은 옷 → 검은 눈 → 금박. 칠할 때마다 그 물감이 신상에 입혀진다. 틀리면 물감이 번져 얼룩이 지고 그 차례를 다시.
 * → 받침 뒤집어 살펴보기(길게 — 두 손에 든 신상이 뒤집힌다)와 손님 맞기(customer_answer, 순서 자유) → 결과 장면.
 */
/** 물감이 놓인 자리 (명세 items 의 번호 — 흰 바탕 0 · 살빛 얼굴 1 · 붉은 옷 2 · 검은 눈 3 · 금박 4). 고정이라 이어하기가 같은 자리로 되살린다 */
export const PAINT_LAYOUT: readonly number[] = [3, 1, 4, 0, 2];
/** 목표 패널 둘째 줄 (지금 할 일) · 커서를 옮기기 전 E 알림 — 새 문자열 */
export const CH3_TASK_PAINT = '바탕부터 차례로 신상을 칠하자';
export const PAINT_AIM_NOTICE = '먼저 물감을 고르자';
/** 깎다 생긴 깨진 자국 수를 남기는 기록 이름 (5장이 읽는다) */
export const CARVE_FLAWS_PICK = 'b1_idol_flaws';
/** 눈 깎기: 깊이(끌질 수·금빛) · 얕게 */
export const CARVE_DEEP = { steps: 6, zone: [0.42, 0.58] as const }, CARVE_SHALLOW = { steps: 4, zone: [0.37, 0.63] as const };
/** 깨진 자국이 남을 자리 (신상 앞면, 몸 기준) — 빗맞을 때마다 차례로 */
const FLAW_AT: ReadonlyArray<readonly [number, number]> = [[0.09, 0.7], [-0.1, 0.42], [0.08, 0.2], [-0.07, 0.64], [0.1, 0.33]];
/** 칠: 층마다 [색, 칠할 자리 상자들 (x, 바닥 y, 폭, 높이)] — 명세 items 순서 */
const PAINT: ReadonlyArray<{ color: number; boxes: ReadonlyArray<readonly [number, number, number, number]> }> = [
  { color: 0xf2ead8, boxes: [[0, 0.03, 0.33, 0.55], [0, 0.61, 0.26, 0.26]] }, // 흰 바탕
  { color: 0xd8a070, boxes: [[0, 0.63, 0.24, 0.22]] },                          // 살빛 얼굴
  { color: 0xb8402e, boxes: [[0, 0.05, 0.31, 0.46]] },                          // 붉은 옷
  { color: 0x141010, boxes: [[-0.06, 0.74, 0.05, 0.05], [0.06, 0.74, 0.05, 0.05]] }, // 검은 눈
  { color: 0xe0b040, boxes: [[0, 0.52, 0.35, 0.05], [0, 0.85, 0.28, 0.04]] },   // 금박
];

/** 신상 앞면에 깨진 자국 n 개 (그 전 자국은 지운다) — 5장도 같은 함수로 되살린다 */
export function markFlaws(idol: THREE.Object3D | undefined, n: number): void {
  if (!idol) return;
  for (let i = idol.children.length - 1; i >= 0; i--) if (idol.children[i].name === 'b1_flaw') idol.remove(idol.children[i]);
  for (let k = 0; k < Math.min(n, FLAW_AT.length); k++) {
    const g = new THREE.Group();
    g.name = 'b1_flaw';
    const [x, y] = FLAW_AT[k];
    propBox(g, propMat(0xe8dcc0), x, y, 0.158, 0.07, 0.05, 0.012);
    propBox(g, propMat(0x2a1a10), x + 0.01, y + 0.015, 0.162, 0.05, 0.012, 0.01);
    idol.add(g);
  }
}

/** 칠한 층 n 개를 신상에 입힌다 (그 전 칠은 지운다) */
function paintLayers(idol: THREE.Object3D | undefined, n: number): void {
  if (!idol) return;
  for (let i = idol.children.length - 1; i >= 0; i--) if (idol.children[i].name === 'b1_paint') idol.remove(idol.children[i]);
  for (let k = 0; k < Math.min(n, PAINT.length); k++) {
    const g = new THREE.Group();
    g.name = 'b1_paint';
    for (const [x, y, w, h] of PAINT[k].boxes) propBox(g, propMat(PAINT[k].color), x, y, 0.153 + k * 0.002, w, h, 0.01);
    idol.add(g);
  }
}

export function setupCh3(r: Rig): void {
  const c = r.c;
  const BENCH = r.at('workbench'), SHELF = r.at('idol_shelf'), COUNTER = r.at('shop_counter');
  const greet = r.interaction('terah_greet'), flip = r.interaction('flip_idol'), customer = r.interaction('old_customer');
  const carve = r.kitSpec('carve_eyes'), inspect = r.kitSpec('inspect_base'), paint = r.kitSpec('paint_idol');
  const idol = (): THREE.Object3D | undefined => r.ctx.urStage?.idols?.smallIdols?.[CARVED_IDOL_INDEX];
  /** 0 인사 · 1 깎기(→ 칠하기 painting) · 2 살피기/손님 · 3 결과 */
  let stage = 0;
  let carved = 0, painted = 0, flaws = 0, steps = CARVE_DEEP.steps;
  let painting = false;
  let flipped = false, served = false;
  const refresh = (): void => {
    if (stage === 0) r.goal(greet.goalText);
    else if (stage === 1 && painting) r.goal(CH3_TASK_PAINT, painted, PAINT_LAYOUT.length);
    else if (stage === 1) r.goal(r.spec.goal.ko, carved, steps);
    else r.goal(!flipped ? flip.goalText : customer.goalText, (flipped ? 1 : 0) + (served ? 1 : 0), 2);
  };
  const tryFinish = (): void => {
    if (stage !== 2 || !flipped || !served) return;
    stage = 3;
    r.playResult();
  };
  // 앞서 끊긴 장이 남긴 칠·자국을 지우고 시작한다
  markFlaws(idol(), 0); paintLayers(idol(), 0);
  refresh();

  r.add(greet.id, BENCH, {
    label: () => (stage === 0 ? greet.label : null), goal: () => stage === 0,
    act: () => {
      if (stage !== 0) return;
      stage = 1;
      // 회수: 광장에서 한 행동을 데라가 먼저 짚는다 (2장 bow_nimrod)
      r.say(r.payoff('bow_nimrod'));
      r.say(greet.lines);
      refresh();
    },
  });

  // ① 눈 깎기: 고른 깊이에 따라 끌질 수·금빛이 다르다 (깊이 = 넷·좁음, 얕게 = 셋·넓음)
  const bar = new TimingBar({ label: carve.verb, steps: CARVE_DEEP.steps, zoneStart: CARVE_DEEP.zone[0], zoneEnd: CARVE_DEEP.zone[1], period: 1.35, settle: 0.7 });
  let depth: 'deep' | 'shallow' | null = null;
  const bench = (pose: 'carve' | null, held: string | null): void => {
    const pl = r.player();
    if (!pl) return;
    pl.setPose(pose); pl.setHeld(held);
    if (pose) { r.teleport(BENCH); pl.faceTo(BENCH.x, BENCH.z - 1); }
  };
  const chisel = r.kit('carve_eyes', bar, {
    at: BENCH,
    opts: {
      onStart: () => { bench('carve', 'chisel'); r.shot(idol(), 'idol'); },
      onStop: () => bench(null, null),
    },
    feedback: (o) => {
      const pl = r.player();
      pl?.playAction('tap');
      if (o === 'success') {
        carved++;
        // 눈자리가 파인다 — 깊이 파기로 했으면 반을 넘겨야 깊은 눈이 된다
        idolMark(c, CARVED_IDOL_INDEX, depth === 'deep' && carved * 2 > steps ? 'deep' : 'shallow');
        r.sfx('foley_jar_place');
        r.burst('stone_debris', BENCH, 1.0, 8);
        refresh();
        return;
      }
      // 끌이 미끄러져 얼굴에 깨진 자국이 남는다 (기록 — 5장의 그 신상이 그만큼 약하다)
      flaws++;
      markFlaws(idol(), flaws);
      r.ctx.setPick?.(CARVE_FLAWS_PICK, String(flaws));
      pl?.playAction('recoil');
      r.sfx('idol_break_02');
      r.burst('stone_debris', BENCH, 1.0, 14);
      r.shake(0.05, 0.12);
    },
    done: () => {
      carved = steps;
      idolMark(c, CARVED_IDOL_INDEX, depth);
      painting = true;
      refresh();
    },
  });

  // ② 칠하기: 흰 바탕 → 살빛 얼굴 → 붉은 옷 → 검은 눈 → 금박 (뒤섞여 놓인 물감을 칠하는 차례대로) — 칠한 물감이 신상에 입혀진다
  const smudge = r.prop(new THREE.Group());
  propBox(smudge, propMat(0x8a4a6a), 0, 0, 0, 0.18, 0.1, 0.02);
  smudge.visible = false;
  const colors = r.kit('paint_idol', new OrderedPick(paint.verb, paint.items ?? [], PAINT_LAYOUT, PAINT_AIM_NOTICE), {
    at: BENCH,
    opts: {
      onStart: () => { bench('carve', 'brush'); r.shot(idol(), 'idol', 'kit_paint'); },
      onStop: () => { bench(null, null); smudge.visible = false; },
    },
    feedback: (o) => {
      const pl = r.player();
      pl?.playAction('cut');
      const id = idol();
      if (o !== 'success') {
        // 물감이 번진다 — 얼룩이 지고 그 차례를 다시
        if (id) { id.getWorldPosition(smudge.position); smudge.position.y += 0.45; smudge.position.z += 0.2; }
        smudge.visible = true;
        pl?.playAction('recoil');
        r.sfx('water_pour');
        r.burst('impact_dust', BENCH, 1.0, 4);
        return;
      }
      smudge.visible = false;
      painted++;
      paintLayers(id, painted);
      r.sfx(painted >= PAINT_LAYOUT.length ? 'foley_bracelet_gold' : 'foley_cloth_rustle');
      r.burst(painted >= PAINT_LAYOUT.length ? 'glory_sparkles' : 'impact_dust', BENCH, 1.1, painted >= PAINT_LAYOUT.length ? 14 : 5);
      refresh();
    },
    done: () => {
      if (stage === 1 && painting) { painting = false; painted = PAINT_LAYOUT.length; paintLayers(idol(), painted); stage = 2; refresh(); }
    },
  });
  r.add('paint_idol', BENCH, {
    label: () => (stage === 1 && painting ? paint.verb : null), goal: () => stage === 1 && painting,
    act: () => { if (stage === 1 && painting) colors.start(); },
  });
  r.add('carve_eyes', BENCH, {
    label: () => (stage === 1 && !painting && !chisel.done() ? carve.verb : null), goal: () => stage === 1 && !painting,
    act: () => {
      if (stage !== 1 || painting) return;
      if (r.hasChosen('craft_eyes')) { chisel.start(); return; }
      // 끌을 대기 전에: 어떻게 팔까 — 고른 깊이가 끌질을 바꾼다
      r.choose('craft_eyes', (o) => {
        depth = eyeDepth(o.tag);
        const cfg = depth === 'shallow' ? CARVE_SHALLOW : CARVE_DEEP;
        steps = cfg.steps;
        bar.state.steps = steps;
        bar.setZone(cfg.zone[0], cfg.zone[1]);
        refresh();
        r.playLines(o.lines, () => chisel.start());
      });
    },
  });

  // 받침 뒤집어 살피기: 두 손에 든 신상이 누르는 만큼 뒤집힌다
  const turn = r.kit('inspect_base', new HoldAction({ label: inspect.verb, duration: 2.0, decay: 0.4 }), {
    at: SHELF,
    opts: {
      onStart: () => { const pl = r.player(); if (pl) { pl.setCarry('idol'); pl.setPose('study'); } },
      onStop: () => { const pl = r.player(); if (pl) { pl.carryTilt = 0; pl.setCarry(null); pl.setPose(null); } },
      onTick: (_dt, _x, _z, s) => { const pl = r.player(); if (pl) pl.carryTilt = s.progress * Math.PI; },
    },
    feedback: (o) => { if (o === 'success') { r.sfx('foley_jar_place'); r.burst('impact_dust', SHELF, 1.0, 10); } },
    done: () => { flipped = true; r.say(flip.lines); refresh(); tryFinish(); },
  });
  r.add(flip.id, SHELF, {
    label: () => (stage === 2 && !flipped ? flip.label : null), goal: () => stage === 2 && !flipped, r: 1.8,
    act: () => { if (stage === 2 && !flipped) turn.start(); },
  });

  let asked = false;
  r.add(customer.id, COUNTER, {
    label: () => (stage === 2 && !asked ? customer.label : null), goal: () => stage === 2 && !served,
    act: () => {
      if (stage !== 2 || asked) return;
      asked = true;
      r.playLines(customer.lines, () => r.choose('customer_answer', (o) => r.playLines(o.lines, () => {
        served = true;
        refresh();
        tryFinish();
      })));
    },
  });
}
