import * as THREE from 'three';
import { afterCutsceneEnds, type Step } from '../../cutscene/cutscene';
import { Camel } from '../../../entities/animals';
import { VoxelBuilder } from '../../../world/voxel';
import { getChapterSpec, type Beat, type ChapterSpec } from '../../../data/chapterSpec/schema';
import { beatStep, beatSteps } from '../frame/chapterEntry';
import { createFrameTransition } from '../frame/frameTransition';
import { setChapterTimeOfDay } from '../../../game/atmosphere';
import type { SceneContext } from './book1Scenes';
import {
  SceneCast, CamGlide, camAt, closeScene, cutRoof, emote, zoomTo, ensureStage, glideStep, openScene, pose, track, aim, turnTo, walkStep, weave, p3, setP3,
  moodLight, measureBox, hideStrays,
} from './sceneKit';
import { shotMark, clearShotMark } from '../shotMark';
import {
  CARVED_IDOL_INDEX, buildSilhouette, dropBurnedCords, dropGarment, eyeDepthOf, figurineOf, fireFlare, keepsakeOf, markIdol, optionIndex, placeKeepsake, wearHideCloak,
  setBabelTower, setWallShadow, setWallShadowGrowth, spawnFigurine, toppleFigurine, buildSkyCard,
} from './visuals';

/**
 * 1권 결과 장면 (docs/BOOK1_PLAN.md §3 「결과 장면」, 명세 result.lines + result.direction).
 * 자막은 명세의 결과 대사(와 그 장에서 회수하는 선택의 갈래 대사)만 쓴다 — 명세에 없는 서술을 덧붙이지 않는다.
 * 9점 장 형식 F4: 인물 동작 ≥2, 카메라 이동 ≥1, 효과음 ≥2, 끝에 스팅어. 끝나면 연출 인물을 치우고 주인공을 되돌린다.
 */

export type GetPick = (id: string) => string | undefined;

const spec = (n: number): ChapterSpec => {
  const s = getChapterSpec(n);
  if (!s) throw new Error(`1권 ${n}장 명세 없음`);
  return s;
};
const stingerOf = (s: ChapterSpec): string => s.audio.stingers[0] ?? 'sting_ominous';
const sfx = (c: SceneContext, key: string): void => c.audio.playSfx(key);
/** 명세 audio.cues 에서 그 순간(at)의 음악 */
const cueBgm = (s: ChapterSpec, at: string): string | undefined => s.audio.cues?.find((q) => q.at === at)?.bgm ?? undefined;

/**
 * 샷 표식 단계 (docs/BOOK1_PLAN.md §10-1, tools/qa/book1Shots.json) — 그 구도가 잡힌 순간 한 번. pick 은 대상 Object3D 를 채운다
 * (배열·이름은 단계를 만들 때 한 번 만들고, do 에서 값만 채운다)
 */
function markStep(id: string, names: readonly string[], pick: (out: Array<THREE.Object3D | undefined>) => void): Step {
  const objs: Array<THREE.Object3D | undefined> = [];
  const live: THREE.Object3D[] = [];
  const liveNames: string[] = [];
  return { do: () => {
    objs.length = 0;
    pick(objs);
    live.length = 0; liveNames.length = 0;
    for (let i = 0; i < names.length; i++) { const o = objs[i]; if (o) { live.push(o); liveNames.push(names[i]); } }
    shotMark(id, live, liveNames);
  } };
}
/** 세로 화면 확대 배율: 화각 하한(폭 ≈15 유닛) 때문에 위아래가 넓게 보이므로 한 단계 더 붙인다 */
const pz = (c: SceneContext, z: number): number => ((c.renderer as { isPortrait?: boolean }).isPortrait ? z + 1 : z);
const stageObj = (c: SceneContext, name: string): THREE.Object3D | undefined => c.stageManager?.stage?.root?.getObjectByName(name) ?? undefined;

/** 그 장의 결과에서 회수되는 선택의 갈래 대사 (없으면 빈 배열) */
function payoffBeats(choiceId: string, chapter: number, tag: string | undefined): Beat[] {
  if (!tag) return [];
  for (let n = 0; n < chapter; n++) {
    const ch = getChapterSpec(n)?.choices.find((q) => q.id === choiceId);
    if (!ch) continue;
    const p = ch.payoffs.find((x) => (x.book ?? 1) === 1 && x.chapter === chapter);
    return p?.lines[tag] ?? [];
  }
  return [];
}

// ─────────────────────────────────────────────────────────────
// 0장 · 노아의 저주 — 구스의 아들 인형, 장막 벽의 거인 그림자
// ─────────────────────────────────────────────────────────────
function ch0(c: SceneContext): Step[] {
  const S = spec(0);
  const cast = new SceneCast();
  const T = { hx: -2.4, hz: -1.0, tx: 2.6, tz: 0.2, ty: 0.16, sx: -2.6, sz: -3.6, fx: 2.6, fz: 0.6 };
  const cam = new CamGlide();
  const back = new CamGlide();
  // 결과 대사: 0 니므롯의 그림자 한 줄 · 1 아브라함이 이름을 부름
  return weave(S.result.lines, {
    0: [
      { do: () => {
        pose(cast.a.abraham, 'point_accuse');
        turnTo(cast.a.abraham, T.fx, T.fz);
      } },
      { do: () => {
        fireFlare(c, 1.2);
        sfx(c, 'fire_burst');
        setWallShadow(c, true);
        setWallShadowGrowth(c, 0);
        pose(cast.a.esau, 'cower');
        emote(cast.a.esau, '!');
        c.renderer.shake(0.15, 0.4);
        // 모래판 인형 → 장막 뒷벽 그림자로 틸트업. 끝 구도: 인형(아래)과 벽 그림자(위, 화면 높이 1/3 이상)가 한 화면 —
        // 정수 확대 2 + 화각 2→1.2 (보이는 폭 1.0→0.6). 기울기 12°면 뒤 지붕 끝이 그림자 머리를 가리지 않는다(20°면 왕관이 지붕 밑으로 숨었다)
        zoomTo(c, pz(c, 2));
        cam.set(T.fx, 0.5, T.fz, T.tx - 0.1, 1.35, -2.2).tilt(40, 12).framing(2.0, 1.2);
      } },
      { animate: 1.8, frame: (p: number) => { cam.apply(c, p * p * (3 - 2 * p)); setWallShadowGrowth(c, p); } },
      markStep('ch00_result_shadow', ['doll', 'wall_shadow'], (o) => { o.push(figurineOf(c, 'cush_son')?.root, stageObj(c, 'wall_shadow_nimrod')); }),
    ],
    1: [
      { do: () => {
        sfx(c, stingerOf(S));
        pose(cast.a.esau, 'kneel');
        pose(cast.a.abraham, 'stand');
        // 그림자 → 아브라함·인형 투샷 (확대 2 유지, 보이는 폭 0.6→1.1)
        back.set(T.tx - 0.1, 1.35, -2.2, (T.sx + T.fx) * 0.5, 0.9, (T.sz + T.fz) * 0.5 + 0.8).tilt(12, 36).framing(1.2, 2.2);
      } },
      glideStep(c, back, 1.4),
    ],
  }, [
    { do: () => {
      ensureStage(c, 'abraham_tent');
      openScene(c, cast);
      const t = c.stageManager?.stage?.tentDetails;
      if (t) {
        const a = t.anchors;
        Object.assign(T, { hx: a.hearth.x, hz: a.hearth.z, tx: a.sandTable.x, tz: a.sandTable.z, ty: a.sandTableY, sx: a.abrahamSeat.x, sz: a.abrahamSeat.z });
      }
      // 구스의 아들 인형: 함의 자리 옆 (함 인형이 없으면 모래판 앞쪽)
      const ham = figurineOf(c, 'ham');
      T.fx = ham ? ham.root.position.x + 0.34 : T.tx;
      T.fz = ham ? ham.root.position.z + 0.22 : T.tz + 0.45;
      spawnFigurine(c, 'cush_son', { x: T.fx, z: T.fz });
      cast.spawn(c, 'abraham', 'abraham', T.sx + 0.3, T.sz + 1.1, { prop: 'staff' });
      turnTo(cast.a.abraham, T.fx, T.fz);
      // 에서는 모래판 서쪽 앞 (인형·벽 그림자를 잡는 낮은 앵글에서 인형을 가리지 않게)
      cast.spawn(c, 'esau', 'esau', T.tx - 1.5, T.tz + 1.2, { pose: 'kneel' });
      turnTo(cast.a.esau, T.fx, T.fz);
      sfx(c, 'foley_jar_place'); // 작은 인형을 모래판에 내려놓는 소리
      camAt(c, T.fx, 0.5, T.fz, 40, 1.0);
    } },
    { wait: 0.8 },
  ], [
    { wait: 1.2 },
    { do: () => { setWallShadow(c, false); closeScene(c, cast); } },
  ]);
}

// ─────────────────────────────────────────────────────────────
// 1장 · 바벨탑 — 말이 갈라지고 탑이 무너져 모래가 화로로, 짧은 현재
// ─────────────────────────────────────────────────────────────
function ch1(c: SceneContext): Step[] {
  const S = spec(1);
  const cast = new SceneCast();
  const T = { hx: -2.4, hz: -1.0, tx: 2.6, tz: 0.2, sx: -2.6, sz: -3.6 };
  const pan = new CamGlide();
  return weave(S.result.lines, {
    1: [
      { do: () => {
        sfx(c, 'tower_crack');
        c.renderer.shake(0.2, 0.5);
      } },
      { wait: 0.5 },
      { do: () => {
        setBabelTower(c, 10, true);
        toppleFigurine(c, 'nimrod');
        sfx(c, 'tower_collapse');
        c.particles?.emit('collapse_dust', T.tx, 0.5, T.tz, 26);
        // 윗단이 무너져 내린 탑을 가까이 붙잡는다 — 금 간 몸통이 화면 높이 1/4 이상 (확대 2, 화각 1.25→1.1)
        pan.set(T.tx, 0.95, T.tz, T.tx - 0.15, 0.75, T.tz + 0.05).tilt(34, 32).framing(1.25, 1.1);
      } },
      { animate: 1.4, frame: (p: number) => {
        pan.apply(c, p * p * (3 - 2 * p));
        if (p < 1 && c.particles) c.particles.emit('desert_dust', T.tx + (T.hx - T.tx) * p * 0.6, 0.3, T.tz + (T.hz - T.tz) * p * 0.6, 1);
      } },
      // 금 간 몸통을 화로 불빛으로 비춘다 (불길이 솟아 탑의 왼쪽 면과 금을 밝힘) — 더 가깝게: 확대 3 · 보이는 폭 0.43
      { do: () => {
        fireFlare(c, 1.6);
        zoomTo(c, 3);
        camAt(c, T.tx - 0.45, 0.85, T.tz + 0.05, 30, 1.3);
      } },
      markStep('ch01_result_tower', ['tower'], (o) => { o.push(stageObj(c, 'sand_tower')); }),
      { wait: 0.6 },
      { do: () => {
        // 에서는 흩어진 모래를 쓸어 모으고, 아브라함은 화로 쪽으로 몸을 기울인다
        pose(cast.a.esau, 'kneel');
        turnTo(cast.a.esau, T.tx, T.tz);
        pose(cast.a.abraham, 'offer');
        turnTo(cast.a.abraham, T.hx, T.hz);
      } },
    ],
    2: [
      // 금 간 탑 → 흩어진 모래를 따라 화로로 팬 (탑·화로 한 화면, 보이는 폭 0.55→0.9)
      { do: () => { zoomTo(c, 2); pan.set(T.tx - 0.15, 0.75, T.tz + 0.05, (T.tx + T.hx) * 0.5 + 0.4, 0.7, (T.tz + T.hz) * 0.5 + 0.3).tilt(32, 34).framing(1.1, 1.8); } },
      glideStep(c, pan, 1.4),
      // 마지막 두 줄은 현재층: 세피아가 빠지며 장막 자연색으로
      ...createFrameTransition(c, 'legend', 'present'),
      { do: () => {
        c.audio.playBgm('bgm_ancient_memory');
        pose(cast.a.esau, 'stand');
        turnTo(cast.a.esau, T.sx, T.sz);
        zoomTo(c, 1);
        camAt(c, (T.sx + T.tx) * 0.5, 0.9, (T.sz + T.tz) * 0.5 + 1.0, 38, 1.15);
      } },
    ],
    3: [{ do: () => {
      pose(cast.a.abraham, 'stand');
      turnTo(cast.a.abraham, cast.a.esau?.root.position.x ?? T.tx, cast.a.esau?.root.position.z ?? T.tz);
    } }],
  }, [
    { do: () => {
      ensureStage(c, 'abraham_tent');
      openScene(c, cast);
      const t = c.stageManager?.stage?.tentDetails;
      if (t) Object.assign(T, { hx: t.anchors.hearth.x, hz: t.anchors.hearth.z, tx: t.anchors.sandTable.x, tz: t.anchors.sandTable.z, sx: t.anchors.abrahamSeat.x, sz: t.anchors.abrahamSeat.z });
      setBabelTower(c, 10);
      spawnFigurine(c, 'nimrod', 1);
      if (!figurineOf(c, 'builder')) { spawnFigurine(c, 'builder', 0); spawnFigurine(c, 'builder', 2); }
      emote(figurineOf(c, 'builder'), '?');
      cast.spawn(c, 'abraham', 'abraham', T.sx + 0.3, T.sz + 1.1, { prop: 'staff' });
      turnTo(cast.a.abraham, T.tx, T.tz);
      // 에서는 모래판 서쪽 (바로 앞에 서면 낮은 앵글에서 탑을 가렸다)
      cast.spawn(c, 'esau', 'esau', T.tx - 2.0, T.tz + 0.9);
      turnTo(cast.a.esau, T.tx, T.tz);
      // 10단에서 말이 갈라진다
      sfx(c, 'crowd_language_confusion');
      c.renderer.shake(0.12, 0.8);
      // 열 단 탑을 가까이 (확대 2 · 화각 1.25 = 보이는 폭 0.62): 탑(2.2배)이 화면 높이 1/4 이상
      zoomTo(c, 2);
      camAt(c, T.tx, 0.95, T.tz, 34, 1.25);
    } },
    { wait: 1.0 },
  ], [
    { do: () => { sfx(c, stingerOf(S)); fireFlare(c, 0.5); } },
    { wait: 1.4 },
    { do: () => closeScene(c, cast) },
  ]);
}

// ─────────────────────────────────────────────────────────────
// 2장 · 니므롯 — 왕좌 → 데라 → 아브람
// ─────────────────────────────────────────────────────────────
function palaceAnchors(c: SceneContext, P: { thX: number; thY: number; thZ: number; dX: number; dZ: number }): void {
  const pd = c.stageManager?.stage?.palaceDetails;
  if (!pd) return;
  P.thX = pd.anchors.throne.x; P.thZ = pd.anchors.throne.z + 0.3; P.thY = Math.max(0, pd.thronePos.y - 0.5);
  P.dX = pd.anchors.debateSpot.x; P.dZ = pd.anchors.debateSpot.z;
}

function ch2(c: SceneContext): Step[] {
  const S = spec(2);
  const cast = new SceneCast();
  const P = { thX: 0, thY: 1.4, thZ: -10.5, dX: 0, dZ: -3.6 };
  const toTerah = new CamGlide();
  const toAbram = new CamGlide();
  // 세 컷이 차례로 가운데: 왕좌의 니므롯 → 무릎 꿇는 데라 → 상자를 든 아브람 (docs/BOOK1_SHOTS.md 2장 결과)
  // 둘 다 붉은 카펫 한가운데 (빈 붉은 바탕이 인물을 떼어 낸다): 데라는 왕좌 앞 행렬 사이, 아브람은 행렬 끝 너머 남쪽 —
  // 카펫 밖(구경꾼 줄 곁)이나 행렬 줄 사이에 서면 미디엄 샷에서 둘레 사람들에 묻혀 누가 누구인지 읽히지 않았다
  const TER = { dx: -0.1, dz: 1.3 }, ABR = { dx: 0.0, dz: 5.0 };
  // 데라·아브람 컷: 광장의 낮빛을 거두고 한 사람에게만 위에서 빛 기둥 — 둘레 군중·행렬은 어둠 속으로 (바쁜 군중 속에서 누가 데라인지 읽히지 않았다)
  const spot = { l: null as THREE.SpotLight | null, rim: null as THREE.PointLight | null };
  const spotOn = (x: number, z: number): void => {
    const l = spot.l;
    if (!l) return;
    // 앞 위에서 (카메라 쪽, 낮게) — 바로 위에서 세게 비추면 정수리만 하얗게 타고 얼굴은 그늘졌다
    l.position.set(x + 0.4, 3.8, z + 3.4);
    l.target.position.set(x, 0.8, z);
    l.intensity = 24;
    // 뒤 위에서 차가운 테두리 빛 — 붉은 카펫 위의 붉은 옷(데라)이 바닥에 녹지 않게 윤곽을 긋는다
    const rim = spot.rim;
    if (rim) { rim.position.set(x - 0.3, 2.3, z - 1.1); rim.intensity = 5; }
  };
  return weave(S.result.lines, {
    // 결과 대사: 0 니므롯이 데라에게 형상을 명함 (왕좌 컷, 해 원반이 한 번 더 빛난다) · 1 데라의 대답 (데라 컷)
    0: [
      { do: () => {
        pose(cast.a.nimrod, 'command');
        sfx(c, 'crowd_cheer');
        c.stageManager?.stage?.palaceDetails?.sunBurst?.(5.5);
      } },
    ],
    1: [
      // 데라·아브람은 미디엄 샷 (확대 2 — 화면 높이 1/4 이상). 확대와 함께 화각을 2.2 로 두면 보이는 폭(2.2/2 = 1.1)이 왕좌 컷과 같아 튀지 않고,
      // 미끄러지며 1.4(보이는 폭 0.7)까지 다가선다
      { do: () => {
        moodLight(c, 0.09, 0xffd0b0);
        spotOn(P.dX + TER.dx, P.dZ + TER.dz);
        // 데라 컷에는 데라 한 사람 (아브람은 다음 컷에 들어선다)
        if (cast.a.abram) cast.a.abram.root.visible = false;
        zoomTo(c, pz(c, 2));
        toTerah.set(P.thX, P.thY + 1.3, P.thZ + 0.4, P.dX + TER.dx, 1.05, P.dZ + TER.dz).tilt(26, 30).framing(2.2, 1.4);
      } },
      glideStep(c, toTerah, 1.3),
      { do: () => {
        pose(cast.a.terah, 'kneel');
        sfx(c, 'footstep_stone_02');
        c.renderer.shake(0.08, 0.25);
      } },
      markStep('ch02_result_terah', ['terah'], (o) => { o.push(cast.a.terah?.root); }),
      { wait: 0.6 },
    ],
    2: [
      { do: () => {
        spotOn(P.dX + ABR.dx, P.dZ + ABR.dz);
        if (cast.a.abram) cast.a.abram.root.visible = true;
        toAbram.set(P.dX + TER.dx, 1.05, P.dZ + TER.dz, P.dX + ABR.dx, 1.05, P.dZ + ABR.dz).tilt(30, 32).framing(1.4, 1.4);
      } },
      glideStep(c, toAbram, 1.2),
      markStep('ch02_result_abram', ['abram'], (o) => { o.push(cast.a.abram?.root); }),
      { wait: 0.6 },
      { do: () => {
        // 상자를 내려놓는다
        const ab = cast.a.abram;
        ab?.detachProp();
        pose(ab, 'stand');
        emote(ab, '...');
        sfx(c, 'wood_chest_close');
      } },
    ],
  }, [
    { do: () => {
      ensureStage(c, 'ur_palace');
      openScene(c, cast);
      palaceAnchors(c, P);
      wearHideCloak(cast.spawn(c, 'nimrod', 'nimrod', P.thX, P.thZ, { y: P.thY, face: 0, prop: 'scepter', pose: 'sit_throne' }));
      cast.spawn(c, 'g1', 'guard', P.thX - 3.2, P.thZ + 3.0, { face: 0, prop: 'spear' });
      cast.spawn(c, 'g2', 'guard', P.thX + 3.2, P.thZ + 3.0, { face: 0, prop: 'spear' });
      // 데라는 카펫(행렬) 쪽을 향해 옆모습으로 무릎 꿇는다 · 아브람은 왕좌를 등지고 아버지 쪽(남서)을 본다 — 카메라는 늘 남쪽이라
      // 둘 다 왕좌(북쪽)를 보면 등만 보여 누가 누구인지 읽히지 않았다
      cast.spawn(c, 'terah', 'terah', P.dX + TER.dx, P.dZ + TER.dz, { face: Math.PI * 0.55 });
      cast.spawn(c, 'abram', 'abram_young', P.dX + ABR.dx, P.dZ + ABR.dz, { face: -Math.PI * 0.18, prop: 'wood', pose: 'offer' });
      const sl = new THREE.SpotLight(0xfff0d8, 0, 9, 0.3, 0.55, 1.0);
      cast.add(c, sl);
      cast.add(c, sl.target);
      spot.l = sl;
      spot.rim = cast.add(c, new THREE.PointLight(0xc8dcff, 0, 2.8, 1.2)) as THREE.PointLight;
      // 첫 컷: 왕좌의 니므롯 (가운데, 가깝게)
      camAt(c, P.thX, P.thY + 1.3, P.thZ + 0.4, 26, 1.1);
    } },
    { wait: 0.4 },
    markStep('ch02_result_nimrod', ['nimrod', 'throne'], (o) => { o.push(cast.a.nimrod?.root, measureBox(c, 'throne', 0, 0, -10.9, 2.4, 3.8, 1.6)); }),
    { wait: 0.6 },
  ], [
    { do: () => sfx(c, stingerOf(S)) },
    { wait: 1.4 },
    { do: () => { zoomTo(c, 1); closeScene(c, cast); } },
  ]);
}

// ─────────────────────────────────────────────────────────────
// 3장 · 우상 공방 — 선반의 신상 얼굴 → 두 사람 투샷
// ─────────────────────────────────────────────────────────────
function idolPos(c: SceneContext, i: number, out: { x: number; y: number; z: number }): void {
  const idols = c.stageManager?.stage?.urDetails?.idols;
  const g = idols ? (i < idols.smallIdols.length ? idols.smallIdols[i] : idols.largeIdol) : null;
  if (g) setP3(out, g.position.x, g.position.y, g.position.z);
}

/** 공방 본채 지붕을 걷는다 — 안의 선반·큰 신상·인물이 지붕에 가리지 않게 (무대 ur.ts: 본채 x±6.2, z -10.6~-3.4, 지붕 y 3.4) */
function openWorkshop(c: SceneContext, hold = false): void {
  cutRoof(c, -6.6, 6.6, -11.0, -3.1, 3.15, hold);
}

function ch3(c: SceneContext, getPick: GetPick): Step[] {
  const S = spec(3);
  const cast = new SceneCast();
  const I = p3(-3.5, 0.9, -9.5);
  const terahWalk = track('terah');
  const pull = new CamGlide();
  return weave(S.result.lines, {
    0: [{ do: () => emote(cast.a.abram, 'resolve') }],
    1: [{ do: () => { pose(cast.a.terah, 'point_accuse'); emote(cast.a.terah, 'anger'); } }],
    // 아브람은 대답하지 않고 신상 쪽으로 돌아선다 (마지막 줄 뒤)
    2: [{ do: () => turnTo(cast.a.abram, I.x, I.z) }],
  }, [
    { do: () => {
      ensureStage(c, 'ur_workshop');
      openScene(c, cast);
      openWorkshop(c);
      idolPos(c, CARVED_IDOL_INDEX, I);
      const depth = eyeDepthOf(getPick('craft_eyes'));
      if (depth) markIdol(c, CARVED_IDOL_INDEX, depth);
      // 공방 일꾼·손님(무대 인물)은 물린다 — 두 사람만 남은 공방 (컷신이 끝나면 되돌린다)
      const urA = c.stageManager?.stage?.urDetails?.actors;
      if (urA) {
        const shown: THREE.Object3D[] = [];
        for (const a of urA) if (a.root.visible) { a.root.visible = false; shown.push(a.root); }
        afterCutsceneEnds(() => { for (const o of shown) o.visible = true; });
      }
      cast.spawn(c, 'abram', 'abram_young', I.x + 0.5, I.z + 1.1, { face: Math.PI, pose: 'offer' });
      cast.spawn(c, 'terah', 'terah', I.x + 3.6, I.z + 2.8);
      turnTo(cast.a.terah, I.x, I.z + 1);
      sfx(c, 'foley_jar_place');
      // 컷 1 — 깎은 신상 얼굴 클로즈: 확대 2 · 보이는 폭 0.6 (선반·작업대 위 얼굴이 화면을 채운다)
      zoomTo(c, 2);
      camAt(c, I.x, I.y + 0.45, I.z + 0.2, 34, 1.2);
    } },
    { wait: 1.8 },
    { do: () => {
      // 신상을 올려놓고 돌아선다 (선반 삐걱)
      pose(cast.a.abram, 'stand');
      turnTo(cast.a.abram, I.x + 3.6, I.z + 2.8);
      sfx(c, 'wood_chest_close');
      aim(cast, terahWalk, I.x + 1.9, 0, I.z + 1.7);
      // 컷 2 — 물러나며 두 사람과 신상의 투샷 (기울기 34→30, 보이는 폭 0.6→0.85)
      pull.set(I.x, I.y + 0.45, I.z + 0.2, I.x + 1.0, 0.9, I.z + 1.1).tilt(34, 30).framing(1.2, 1.7);
    } },
    walkStep(c, cast, [terahWalk], 1.8, pull),
    { do: () => {
      // 데라가 끌을 내려놓는다
      turnTo(cast.a.terah, I.x + 0.5, I.z + 1.1);
      sfx(c, 'foley_jar_place');
    } },
    markStep('ch03_result_twoshot', ['abram', 'terah', 'carved_idol', 'roof'], (o) => {
      const idols = c.stageManager?.stage?.urDetails?.idols;
      o.push(cast.a.abram?.root, cast.a.terah?.root, idols?.smallIdols[CARVED_IDOL_INDEX], stageObj(c, 'ur_workshop_roof'));
    }),
    { wait: 0.6 },
  ], [
    { do: () => sfx(c, stingerOf(S)) },
    { wait: 1.2 },
    { do: () => { zoomTo(c, 1); closeScene(c, cast); } },
  ]);
}

// ─────────────────────────────────────────────────────────────
// 4장 · 첫 부르심 — 지붕 위 빛기둥, 금빛 말씀 (녹음 없음)
// ─────────────────────────────────────────────────────────────
function ch4(c: SceneContext): Step[] {
  const S = spec(4);
  const cast = new SceneCast();
  const R = p3(-17, 0, -16);
  const up = new CamGlide();
  const down = new CamGlide();
  const gold = new Float64Array(1);
  const skyGold = (k: number): void => { gold[0] = k; c.stageManager?.stage?.urDetails?.setSkyGold?.(k); };
  return weave(S.result.lines, {
    0: [
      { do: () => {
        // 부르심의 곡은 빛기둥에서만 (명세 audio.cues: result → bgm_divine_call; 바라보기까지는 밤 환경음만)
        c.audio.playBgm(cueBgm(S, 'result') ?? 'bgm_divine_call', 2.5);
        c.beam?.at(R.x, R.z);
        sfx(c, 'fx_divine_presence'); // 1권에서 이 효과음은 4장(첫 부르심)과 12장에만
        c.particles?.emit('glory_sparkles', R.x, R.y + 0.6, R.z, 32);
        c.particles?.emit('divine_beam_motes', R.x, R.y + 4, R.z, 24);
        c.hud.flash({ r: 1, g: 0.82, b: 0.4, a: 0.35 }, 1.2);
        // 아브람에서 하늘로 틸트업 (26° → 16°: 8° 까지 눕히면 먼 장터 지붕·안개 띠가 아래를 덮는다) — 끝 구도: 아브람은 아래 1/3, 위는 별 → 금빛 하늘
        // 세로 화면은 위아래가 넓어 확대 2 · 초점을 더 올린다 (아브람이 아래 1/3 에 오게)
        const portrait = !!(c.renderer as { isPortrait?: boolean }).isPortrait;
        if (portrait) zoomTo(c, 2);
        up.set(R.x, R.y + 0.9, R.z + 0.4, R.x, R.y + (portrait ? 5.8 : 4.3), R.z - 0.6).tilt(26, 16).framing(1.0, 1.15);
      } },
      { animate: 2.0, frame: (p: number) => {
        up.apply(c, p * p * (3 - 2 * p));
        if (c.beam) c.beam.strength = p;
        skyGold(p * 0.85);
      } },
      markStep('ch04_result_sky', ['abram', 'light_pillar'], (o) => { o.push(cast.a.abram?.root, c.beam?.group); }),
      { wait: 0.5 },
    ],
    1: [{ do: () => {
      pose(cast.a.abram, 'kneel');
      sfx(c, 'footstep_stone_03'); // 무릎이 지붕 흙바닥에 닿는 소리
      c.particles?.emit('glory_sparkles', R.x, R.y + 0.3, R.z + 0.4, 18);
    } }],
  }, [
    { do: () => {
      ensureStage(c, 'ur_workshop');
      openScene(c, cast);
      const ur = c.stageManager?.stage?.urDetails;
      if (ur) setP3(R, ur.rooftopSpot.x, ur.rooftopSpot.y, ur.rooftopSpot.z);
      // 바라보기 끝의 새벽 안개 대신 별이 뜬 밤 (빛기둥이 그 밤을 금빛으로 바꾼다)
      setChapterTimeOfDay('night', 0.6);
      skyGold(0);
      cast.spawn(c, 'abram', 'abram_young', R.x, R.z + 0.4, { y: R.y, face: Math.PI });
      if (c.beam) c.beam.strength = 0;
      camAt(c, R.x, R.y + 0.9, R.z + 0.4, 26, 1.0);
    } },
    { wait: 1.0 },
  ], [
    // 무릎 꿇었다가 고개를 든다, 카메라는 천천히 내려온다
    { do: () => {
      pose(cast.a.abram, 'faint_hunger');
      down.set(R.x, R.y + (pz(c, 1) > 1 ? 5.8 : 4.3), R.z - 0.6, R.x, R.y + 0.9, R.z + 0.4).tilt(16, 26).framing(1.15, 1.0);
    } },
    glideStep(c, down, 2.2),
    { do: () => sfx(c, stingerOf(S)) },
    { animate: 1.2, frame: (p: number) => { if (c.beam) c.beam.strength = 1 - p; skyGold(0.85 * (1 - p)); } },
    { wait: 0.6 },
    { do: () => closeScene(c, cast) },
  ]);
}

// ─────────────────────────────────────────────────────────────
// 5장 · 도끼 — 아침, 부서진 조각 사이의 데라
// ─────────────────────────────────────────────────────────────
/** 5장 아침의 자리: 큰 신상(L) 곁의 아브람, 문에서 들어와 멈춰 선 데라 */
function morningSpots(c: SceneContext, L: { x: number; y: number; z: number }): void {
  idolPos(c, 99, L);
}
// 둘 다 큰 신상의 세로줄 밖 (낮은 기울기에서 신상을 가리지 않게)
const M_ABRAM = { dx: 2.1, dz: 1.9 };
const M_TERAH = { dx: -1.5, dz: 3.0 };

/**
 * 5장 「아침」(상호작용 morning) — 발견은 여기서 한 번: 밤 → 아침 디졸브, 데라가 문을 열고 들어와 부서진 조각 사이에 멈춰 선다,
 * 그리고 데라의 물음(명세 morning.lines). 주인공(아브람)은 숨기지 않고 큰 신상 곁에 세운다.
 * 끝나도 데라는 그 자리에 남는다 (이어지는 terah_answer 선택과 결과 장면이 같은 자리에서 이어진다 — 결과는 데라를 다시 들이지 않는다).
 */
export function createTerahMorningSteps(c: SceneContext, getPick: GetPick): Step[] {
  void getPick; // 갈래에 따라 달라지지 않는다
  const S = spec(5);
  const lines = S.interactions.find((i) => i.id === 'morning')?.lines ?? [];
  const cast = new SceneCast();
  const L = p3(0, 0, -9.2);
  const enter = track('terah');
  const dolly = new CamGlide();
  return weave(lines, {}, [
    { do: () => {
      ensureStage(c, 'ur_workshop');
      cast.begin();
      c.hud.cinematicTitle = null;
      openWorkshop(c, true);
      morningSpots(c, L);
      // 밤 → 아침 디졸브 (하늘·해·안개도 아침으로)
      c.hud.flash({ r: 1, g: 0.86, b: 0.62, a: 0.85 }, 1.4);
      setChapterTimeOfDay('morning', 2);
      const pl = c.player;
      pl.root.position.set(L.x + M_ABRAM.dx, 0, L.z + M_ABRAM.dz);
      pl.face(Math.atan2(M_TERAH.dx - M_ABRAM.dx, M_TERAH.dz - M_ABRAM.dz));
      cast.spawn(c, 'terah', 'terah', L.x, L.z + 5.8, { face: Math.PI });
      // 도끼를 쥔 큰 신상
      camAt(c, L.x, 1.6, L.z + 0.2, 46, 1.0);
    } },
    { wait: 1.2 },
    { do: () => {
      sfx(c, 'wood_door_open');
      aim(cast, enter, L.x + M_TERAH.dx, 0, L.z + M_TERAH.dz);
      // 도끼를 쥔 큰 신상 → 들어서는 데라의 얼굴로 돌리 인
      dolly.set(L.x, 1.6, L.z + 0.2, L.x + M_TERAH.dx + 0.2, 1.3, L.z + M_TERAH.dz - 0.2).tilt(46, 38).framing(1.0, 1.0);
    } },
    walkStep(c, cast, [enter], 2.0, dolly),
    { do: () => {
      pose(cast.a.terah, 'cower');
      emote(cast.a.terah, '!');
      sfx(c, 'footstep_stone_02');
    } },
    { wait: 0.5 },
  ], [
    // 데라를 남겨 둔 채 끝난다 — 선택하는 동안 두 사람이 마주 선 공방 (카메라는 주인공=아브람 곁으로 돌아온다)
    { wait: 0.4 },
  ]);
}

/** 5장 결과의 앞바닥 신상 조각 (머리·팔·몸통 조각·흙가루) — 카메라 쪽 바닥에 흩는다 */
function buildShards(): THREE.Group {
  const b = new VoxelBuilder(5501, false);
  const tones = [0x8c7853, 0xa4482c, 0x6e4a2e, 0xb08a3a, 0x8a8478];
  for (let k = 0; k < 14; k++) {
    const x = ((k * 37) % 29) / 29 * 5.2 - 2.6, z = ((k * 53) % 17) / 17 * 1.2 - 0.6;
    const w = 0.18 + ((k * 7) % 5) * 0.06, h = 0.1 + ((k * 11) % 4) * 0.05;
    b.box(x, 0, z, w, h, w * 0.8, tones[k % tones.length], { tex: 'soil' });
  }
  // 굴러 나온 신상 머리 둘 (흰 눈이 보이게)
  for (const [x, z] of [[-1.3, 0.1], [1.5, -0.2]] as const) {
    b.box(x, 0, z, 0.34, 0.3, 0.3, 0xa38c62, { tex: 'soil' });
    b.box(x - 0.08, 0.14, z + 0.16, 0.08, 0.06, 0.02, 0xf4ecd8, { ao: false });
    b.box(x + 0.08, 0.14, z + 0.16, 0.08, 0.06, 0.02, 0xf4ecd8, { ao: false });
  }
  b.box(0, 0.005, 0, 5.6, 0.02, 1.4, 0x9c8a6a, { tex: 'soil', ao: false }); // 흙가루
  const g = b.build();
  g.name = 'b1r_shards';
  return g;
}

function ch5(c: SceneContext, getPick: GetPick): Step[] {
  const S = spec(5);
  const cast = new SceneCast();
  const L = p3(0, 0, -9.2);
  const shards = buildShards();
  const grab = track('terah');
  const two = new CamGlide();
  const open = new CamGlide();
  return weave(S.result.lines, {
    // 첫 줄 앞: 큰 신상 컷에서 두 사람 컷으로 내려온다
    0: [
      { do: () => { if (pz(c, 1) > 1) zoomTo(c, 2); open.set(L.x, 1.6, L.z + 0.8, L.x + 0.3, 1.1, L.z + 1.6).tilt(26, 40).framing(1.1, 1.05); } },
      glideStep(c, open, 1.2),
      { do: () => { pose(cast.a.terah, 'point_accuse'); emote(cast.a.terah, 'anger'); sfx(c, 'footstep_stone_01'); } },
    ],
    // 데라가 두려움에 아들의 손목을 붙잡는다 (마지막 줄 뒤)
    1: [
      { do: () => {
        aim(cast, grab, L.x + M_ABRAM.dx - 0.5, 0, L.z + M_ABRAM.dz + 0.5);
        two.set(L.x + 0.3, 1.1, L.z + 1.6, L.x + 0.4, 1.1, L.z + 1.9).tilt(40, 34).framing(1.05, 1.0);
      } },
      walkStep(c, cast, [grab], 0.7, two, null),
      { do: () => {
        // 데라가 아브람의 손목을 붙잡는다
        pose(cast.a.terah, 'offer');
        turnTo(cast.a.terah, L.x + M_ABRAM.dx, L.z + M_ABRAM.dz);
        turnTo(cast.a.abram, L.x + M_ABRAM.dx - 0.5, L.z + M_ABRAM.dz + 0.5);
        sfx(c, 'foley_rope_tie');
        c.renderer.shake(0.06, 0.2);
      } },
    ],
  }, [
    { do: () => {
      // 아침 장면(createTerahMorningSteps)에서 이미 들어와 멈춰 선 데라 — 같은 자리에서 이어진다 (다시 들이지 않는다)
      ensureStage(c, 'ur_workshop');
      openScene(c, cast);
      openWorkshop(c);
      morningSpots(c, L);
      // 3장에서 깎은 신상의 눈 표식 (부서지지 않고 남은 채 보일 때)
      const depth = eyeDepthOf(getPick('craft_eyes'));
      if (depth) markIdol(c, CARVED_IDOL_INDEX, depth);
      setChapterTimeOfDay('morning', 0);
      cast.spawn(c, 'abram', 'abram_young', L.x + M_ABRAM.dx, L.z + M_ABRAM.dz);
      turnTo(cast.a.abram, L.x + M_TERAH.dx, L.z + M_TERAH.dz);
      cast.spawn(c, 'terah', 'terah', L.x + M_TERAH.dx, L.z + M_TERAH.dz, { pose: 'cower' });
      turnTo(cast.a.terah, L.x + M_ABRAM.dx, L.z + M_ABRAM.dz);
      // 앞바닥(카메라 쪽)에 흩어진 신상 조각 — 화면 아래 30% 를 채우는 전경 (docs/BOOK1_SHOTS.md 5장 결과)
      shards.position.set(L.x, 0, L.z + 4.5);
      cast.add(c, shards);
      // 첫 컷: 도끼를 쥔 큰 신상 (머리~받침이 화면 안, 기울기 26 · 화각 1.1). 세로 화면은 확대 3 (조각이 아래 30% 에 오게)
      const tall = pz(c, 1) > 1;
      if (tall) zoomTo(c, 3);
      camAt(c, L.x, tall ? 3.1 : 1.6, L.z + 0.8, 26, 1.1);
      c.particles?.emit('embers', L.x + 0.5, 1.9, L.z + 0.3, 10); // 도끼날에 맺힌 등잔 빛
    } },
    { wait: 0.5 },
    markStep('ch05_result_idol', ['big_idol', 'shards', 'roof'], (o) => {
      o.push(c.stageManager?.stage?.urDetails?.idols.largeIdol, shards, stageObj(c, 'ur_workshop_roof'));
    }),
    { wait: 0.7 },
  ], [
    { do: () => sfx(c, stingerOf(S)) },
    { wait: 1.2 },
    { do: () => closeScene(c, cast) },
  ]);
}

// ─────────────────────────────────────────────────────────────
// 6장 · 고발 — 니므롯에게 밀고 들어가는 카메라, 끌려 나가는 아브람
// ─────────────────────────────────────────────────────────────
function ch6(c: SceneContext): Step[] {
  const S = spec(6);
  const cast = new SceneCast();
  const P = { thX: 0, thY: 1.4, thZ: -10.5, dX: 0, dZ: -3.6 };
  const AB = { dx: 1.4, dz: 0.2 };
  const push = new CamGlide();
  const seize1 = track('g1');
  const seize2 = track('g2');
  const out0 = track('abram');
  const out1 = track('g1');
  const out2 = track('g2');
  const follow = new CamGlide();
  return weave(S.result.lines, {
    0: [
      { do: () => {
        pose(cast.a.nimrod, 'command');
        turnTo(cast.a.nimrod, P.dX + AB.dx, P.dZ + AB.dz);
        push.set(P.thX, 1.8, (P.thZ + P.dZ) * 0.5, P.thX, P.thY + 1.5, P.thZ + 0.4).tilt(30, 22).framing(1.4, 1.0);
      } },
      glideStep(c, push, 2.6),
      { do: () => emote(cast.a.nimrod, 'anger') },
      markStep('ch06_result_nimrod', ['nimrod', 'throne'], (o) => { o.push(cast.a.nimrod?.root, measureBox(c, 'throne', 0, 0, -10.9, 2.4, 3.8, 1.6)); }),
      { wait: 0.6 },
    ],
    1: [{ do: () => { sfx(c, 'crowd_murmur'); c.renderer.shake(0.1, 0.3); } }],
    // 옥으로 끌려 나가는 아브람 (마지막 줄 뒤)
    2: [
      { do: () => {
        // 호위병 둘이 아브람의 양팔을 잡는다
        aim(cast, seize1, P.dX + AB.dx - 0.6, 0, P.dZ + AB.dz + 0.3);
        aim(cast, seize2, P.dX + AB.dx + 0.6, 0, P.dZ + AB.dz + 0.3);
        sfx(c, stingerOf(S));
        camAt(c, P.dX + AB.dx * 0.5, 1.2, P.dZ + 1.0, 30, 1.15);
      } },
      walkStep(c, cast, [seize1, seize2], 0.8),
      { do: () => {
        pose(cast.a.abram, 'bound');
        pose(cast.a.terah, 'kneel');
        sfx(c, 'capture_chain_bind');
        aim(cast, out0, P.dX + 4.5, 0, P.dZ + 3.2);
        aim(cast, out1, P.dX + 3.9, 0, P.dZ + 3.5);
        aim(cast, out2, P.dX + 5.1, 0, P.dZ + 3.5);
        follow.set(P.dX, 1.2, P.dZ + 1.0, P.dX + 3.0, 1.2, P.dZ + 3.0).tilt(30, 30).framing(1.15, 1.3);
      } },
      walkStep(c, cast, [out0, out1, out2], 2.6, follow, null),
    ],
  }, [
    { do: () => {
      ensureStage(c, 'ur_palace');
      openScene(c, cast);
      palaceAnchors(c, P);
      wearHideCloak(cast.spawn(c, 'nimrod', 'nimrod', P.thX, P.thZ, { y: P.thY, face: 0, prop: 'scepter', pose: 'sit_throne' }));
      // 인물마다 다른 화면 세로줄: 니므롯 x0 · 아브람 +1.4 · 데라 -1.7 · 호위 ±3.3 (겹쳐 서지 않게)
      cast.spawn(c, 'abram', 'abram_young', P.dX + AB.dx, P.dZ + AB.dz, { face: Math.PI });
      cast.spawn(c, 'terah', 'terah', P.dX - 1.7, P.dZ + 0.9, { face: Math.PI });
      cast.spawn(c, 'g1', 'guard', P.dX - 3.3, P.dZ + 2.6, { face: Math.PI, prop: 'spear' });
      cast.spawn(c, 'g2', 'guard', P.dX + 3.3, P.dZ + 2.6, { face: Math.PI, prop: 'spear' });
      camAt(c, P.thX, 1.8, (P.thZ + P.dZ) * 0.5, 30, 1.4);
    } },
    { wait: 0.6 },
  ], [
    { wait: 1.2 },
    { do: () => closeScene(c, cast) },
  ]);
}

// ─────────────────────────────────────────────────────────────
// 7장 · 풀무불 — 아궁이로 떠밀림, 불 속의 그림자, 사흘(바람), 걸어 나옴(숨죽인 정적), 하란의 죽음은 데라의 얼굴로
// ─────────────────────────────────────────────────────────────
function ch7(c: SceneContext, getPick: GetPick): Step[] {
  const S = spec(7);
  const cast = new SceneCast();
  /**
   * 무대 furnace.ts: 돔 가마 아궁이(mouth, 남쪽을 향함) · 불 속 숯 바닥(pit) · 아궁이 문턱 앞(ramp) · 니므롯 왕좌(seat) · 관람 테라스(view).
   * 무대 세부가 없을 때(테스트 대역)의 값은 새 가마 치수와 같다
   */
  const F = { px: 0, py: 0.3, pz: -1.7, rx: 0, ry: 0, rz: 0.5, mx: 0, mz: -0.2, sx: 0, sy: 4.4, sz: -11.4, vx: -9.2, vy: 1.2, vz: 0.5 };
  /** 관람 테라스의 가족 자리 (무대 furnace.ts family — 없으면 데라 자리에서 떨어뜨린 옛 배치) */
  const FAM = {
    terah: p3(-9.3, 1.2, 0.6), haran: p3(-10.6, 1.2, -1.5), sarai: p3(-10.3, 1.2, 2.9), lot: p3(-10.8, 1.2, 4.3),
    oldman: p3(-10.9, 1.2, -3.0), guard: p3(-9.4, 1.2, -3.0),
  };
  const customerTag = getPick('customer_answer');
  const oldMan = payoffBeats('customer_answer', 7, customerTag);
  /** 「나이를 물음」 갈래: 기적 뒤 노인이 품의 신상을 발치에 내려놓는다 (자막 없이 동작으로) */
  const oldManDrops = optionIndex('customer_answer', customerTag) === 0;
  type Heat = { setHeat?: (k: number, fadeSec?: number) => void };
  const kiln = { f: null as Heat | null };
  const heat = (k: number, sec = 0.5): void => kiln.f?.setHeat?.(k, sec);

  const shove = track('abram');
  const push1 = track('exec1');
  const push2 = track('exec2');
  const inCam = new CamGlide();
  /** 불 속의 아브람: 불길을 등진 검은 그림자 (던져진 컷 ~ 걸어 나오기 직전까지) */
  const sil = { abram: null as THREE.Object3D | null };
  const silSubj: THREE.Object3D[] = [];
  const pace = new Float64Array(1);
  const outCam = new CamGlide();
  const back = track('nimrod');
  const step = track('terah');
  const drag1 = track('haran');
  const drag2 = track('g3');
  const dragCam = new CamGlide();
  const haranSubj: THREE.Object3D[] = [];
  const terahSubj: THREE.Object3D[] = [];
  /**
   * 데라 단독 샷: 머리부터 발까지 들어오는 미디엄 샷 (확대 2 → 데라가 화면 높이 1/3 이상, 얼굴이 카메라 쪽, 머리 위 여백).
   * 곁의 식구·경비는 비키고, 데라는 테라스 난간 앞 빈자리(남쪽이 비어 있는 곳)로 옮겨 앞을 가리는 것이 없게 한다
   */
  const terahAlone = (): void => {
    const t = cast.a.terah;
    if (!t) return;
    for (const k of ['sarai', 'lot', 'oldman', 'g3', 'haran']) { const a = cast.a[k]; if (a) a.root.visible = false; }
    // 테라스 동쪽 끝의 계단 기둥이 데라 앞(카메라 쪽)을 가렸다 → 가족석 서쪽 빈자리로 물러선다
    t.root.position.set(FAM.terah.x - 0.5, FAM.terah.y, FAM.terah.z + 0.3);
    zoomTo(c, 2);
    camAt(c, t.root.position.x, F.vy + 1.65, t.root.position.z, 16, 1.0);
    terahSubj[0] = t.root;
    shotMark('ch07_result_terah', terahSubj, TERAH_NAMES);
  };

  // 3장 손님(customer_answer) 회수: 던지기 전, 군중 속 노인의 한 줄 — 하란으로 치닫는 흐름을 끊지 않는다
  const oldManSteps: Step[] = [];
  if (oldMan.length > 0) {
    oldManSteps.push({ do: () => {
      const o = cast.a.oldman;
      // 군중 속 노인 한 사람 (2배 근접, 얼굴이 카메라 쪽)
      zoomTo(c, 2);
      if (o) { turnTo(o, o.root.position.x + 2, o.root.position.z + 5); camAt(c, o.root.position.x + 0.2, F.vy + 1.2, o.root.position.z, 24, 1.0); }
      emote(o, '...');
      sfx(c, 'crowd_murmur');
    } });
    for (const b of oldMan) oldManSteps.push(beatStep(b));
  }

  return weave(S.result.lines, {
    0: [
      ...oldManSteps,
      { do: () => {
        // 아궁이 문턱의 아브람 — 집행자 둘이 등을 떠민다. 아궁이 안 불길이 화면 가운데에서 그를 삼킨다
        zoomTo(c, 2);
        camAt(c, F.mx, 1.3, F.mz + 1.2, 14, 1.0);
        aim(cast, shove, F.px, F.py, F.pz);
        aim(cast, push1, F.mx - 0.6, 0, F.mz + 0.5);
        aim(cast, push2, F.mx + 0.6, 0, F.mz + 0.5);
        inCam.set(F.mx, 1.3, F.mz + 1.2, F.mx, 1.15, F.mz - 0.4).tilt(14, 12).framing(1.0, 1.0);
        sfx(c, 'foley_rope_tie');
      } },
      walkStep(c, cast, [shove, push1, push2], 1.2, inCam, null),
      { do: () => {
        // 화면이 잠깐 하얗게 타고, 불길이 아궁이 밖으로 확 치솟아 던진 자들을 삼킨다.
        // 아브람은 불 한가운데 결박된 채 — 불길을 등진 검은 그림자로 (확대 3 → 화면 높이 1/3 이상, 머리 위 여백)
        c.hud.flash({ r: 1, g: 0.92, b: 0.8, a: 0.75 }, 0.45);
        sfx(c, 'fire_burst');
        sfx(c, 'body_fall');
        heat(2.4, 0.15);
        c.particles?.emit('inferno_flame', F.mx, 1.2, F.mz + 0.4, 34);
        c.particles?.emit('embers', F.mx, 1.4, F.mz + 0.6, 24);
        c.particles?.emit('furnace_smoke', F.mx, 5.8, F.pz - 1.8, 18);
        pose(cast.a.exec1, 'fallen');
        pose(cast.a.exec2, 'fallen');
        const ab = cast.a.abram;
        if (ab) ab.root.visible = false;
        const g = sil.abram;
        if (g) { g.visible = true; g.position.set(F.px, F.py, F.pz); g.rotation.y = 0; }
        zoomTo(c, 3);
        camAt(c, F.px, F.py + 1.0, F.pz + 0.4, 12, 1.0);
        c.renderer.shake(0.35, 0.5);
        if (g) { silSubj[0] = g; shotMark('ch07_result_thrown', silSubj, ABRAM_NAMES); }
      } },
      { wait: 1.0 },
      { do: () => heat(1.4, 1.2) },
    ],
    1: [
      // 사흘: 하늘빛 3단 디졸브 — 자막 대신 밤바람(사막의 밤)과 잦아드는 불. 카메라는 아궁이 안을 본다
      { do: () => {
        clearShotMark();
        zoomTo(c, 2);
        camAt(c, F.mx, 1.3, F.mz + 0.6, 14, 1.0);
        const e1 = cast.a.exec1, e2 = cast.a.exec2;
        if (e1) e1.root.visible = false;
        if (e2) e2.root.visible = false;
        c.hud.flash({ r: 0.08, g: 0.1, b: 0.25, a: 0.9 }, 0.9);
        c.audio.stopBgm(1.6);
        c.audio.playAmbience('amb_desert_night', 1.0);
        heat(0.8, 1.5);
      } },
      { wait: 1.0 },
      { do: () => { c.hud.flash({ r: 0.9, g: 0.55, b: 0.35, a: 0.8 }, 0.9); heat(0.5, 1.5); } },
      { wait: 1.0 },
      { do: () => { c.hud.flash({ r: 0.75, g: 0.85, b: 0.95, a: 0.8 }, 0.9); c.audio.playAmbience('amb_fire_aftermath', 1.6); heat(0.3, 1.5); } },
      { wait: 0.8 },
      { do: () => sfx(c, 'fire_protection') },
      { animate: 2.4, frame: (p: number) => {
        // 잦아든 불 속에서 그림자 하나가 천천히 오간다
        const g = sil.abram;
        if (!g) return;
        pace[0] = p;
        g.position.set(F.px + Math.sin(p * Math.PI * 2) * 0.7, F.py, F.pz);
        g.rotation.y = p < 0.25 || p > 0.75 ? Math.PI / 2 : -Math.PI / 2;
      } },
      { do: () => {
        // 그림자가 아궁이 쪽으로 — 문턱을 넘는 순간 불빛 속 아브람이 된다. 카메라도 아궁이 앞으로 물러선다
        const g = sil.abram;
        if (g) g.rotation.y = 0;
        outCam.set(F.mx, 1.3, F.mz + 0.6, F.rx, 1.05, F.rz + 0.2).tilt(14, 16).framing(1.0, 1.0);
      } },
      { animate: 2.2, frame: (p: number) => {
        const g = sil.abram;
        if (g) g.position.set(F.px, F.py * (1 - p), F.pz + (F.rz - F.pz) * p);
        outCam.apply(c, p * p * (3 - 2 * p));
      } },
      { do: () => {
        const g = sil.abram;
        if (g) g.visible = false;
        const ab = cast.a.abram;
        if (ab) { ab.root.visible = true; ab.root.position.set(F.rx, 0, F.rz); ab.root.userData.baseY = 0; ab.face(0); }
        pose(ab, 'bound');
        // 군중이 숨을 죽인다: 불 소리마저 잦아든 정적 속에 그가 서 있다
        c.audio.stopAmbience?.(1.4);
        heat(0.2, 1.0);
      } },
      { wait: 2.2 },
      { do: () => {
        // 정적을 깨는 작은 소리 하나 — 결박만 타서 끊어져 땅에 떨어진다 (시그니처 소품)
        pose(cast.a.abram, 'stand');
        dropBurnedCords(c, F.rx + 0.35, 0, F.rz + 0.25);
        c.particles?.emit('dissolve_sparks', F.rx, 0.8, F.rz, 18);
        sfx(c, 'foley_rope_tie');
        camAt(c, F.rx + 0.1, 0.75, F.rz + 0.3, 30, 1.0);
      } },
      { wait: 1.0 },
      { do: () => sfx(c, 'crowd_murmur') },
    ],
    2: [
      { do: () => { zoomTo(c, 1); c.audio.playBgm('bgm_judgment_fire', 0.8); c.audio.playAmbience(S.audio.ambience, 1.0); heat(1, 1.0); } },
      ...(oldManDrops ? [
        { do: () => {
          // 노인이 품의 신상을 슬며시 발치에 내려놓는다 (3장 「나이를 물음」)
          const o = cast.a.oldman;
          if (o) camAt(c, o.root.position.x + 0.4, F.vy + 1.0, o.root.position.z, 30, 1.0);
          pose(o, 'kneel');
          sfx(c, 'foley_jar_place');
        } },
        { wait: 1.2 },
      ] as Step[] : []),
      { do: () => {
        // 왕좌의 니므롯 근접 (확대 2) — 뒷걸음질이 읽히게
        zoomTo(c, 2);
        camAt(c, F.sx, F.sy + 1.5, F.sz + 0.2, 20, 1.0);
        sfx(c, 'crowd_murmur');
        aim(cast, back, F.sx, F.sy, F.sz - 0.7);
      } },
      walkStep(c, cast, [back], 0.9, undefined, 'cower'),
      { do: () => {
        pose(cast.a.nimrod, 'command');
        emote(cast.a.nimrod, 'anger');
        c.renderer.shake(0.12, 0.3);
      } },
    ],
    3: [{ do: () => {
      pose(cast.a.nimrod, 'point_accuse');
      turnTo(cast.a.nimrod, FAM.terah.x, FAM.terah.z);
      camAt(c, F.sx, F.sy + 1.5, F.sz + 0.2, 20, 1.0);
    } }],
    4: [
      { do: () => {
        // 데라가 난간 앞으로 한 걸음 — 가족석 한가운데, 곁의 식구와 떨어져 선다
        zoomTo(c, 1);
        aim(cast, step, FAM.terah.x + 0.3, F.vy, FAM.terah.z - 0.2);
        camAt(c, FAM.terah.x + 0.3, F.vy + 1.1, FAM.terah.z - 0.6, 26, 1.0);
      } },
      walkStep(c, cast, [step], 0.8),
      { do: () => { turnTo(cast.a.terah, F.sx, F.sz); pose(cast.a.terah, 'offer'); } },
    ],
    5: [
      { do: () => {
        // 하란이 끌려 나오는 순간부터 판결의 곡을 거둔다 — 가마의 불 소리만 (명세 direction)
        c.audio.stopBgm(1.2);
        c.audio.playAmbience(S.audio.ambience, 1.5);
        const ab = cast.a.abram;
        if (ab) ab.root.visible = false; // 아브람은 식구 곁으로 물러났다 (문턱은 하란의 자리)
        // 아궁이 빛(mouthLight, 문턱 남쪽 1.4 m·높이 1.5)에 가슴을 붙이면 옷이 하얗게 타 버린다(초록 얼룩) → 빛 바로 남쪽,
        // 불빛을 등진 자리에서 멈춘다. 경비가 하란의 팔을 잡고 불 쪽(북)으로 끌고 간다
        aim(cast, drag1, F.rx - 0.15, 0, F.mz + HARAN_STOP_DZ);
        aim(cast, drag2, F.rx - 0.75, 0, F.mz + HARAN_STOP_DZ - 0.35);
        dragCam.set(FAM.haran.x + 0.6, F.vy + 1.1, FAM.haran.z, F.rx - 0.4, 1.1, F.rz + 0.4).tilt(28, 16).framing(1.0, 1.0);
      } },
      walkStep(c, cast, [drag1, drag2], 2.0, dragCam),
      { do: () => {
        emote(cast.a.haran, '...');
        turnTo(cast.a.haran, F.mx, F.mz);
      } },
    ],
    6: [{ do: () => {
      // 하란: 아궁이 불빛을 등진 근접 (확대 2, 화면 높이 1/3 이상, 머리 위 여백) — 고개를 돌려 아버지 쪽을 본다
      const h = cast.a.haran;
      if (h) {
        // 끌려가며 아버지 쪽(왼쪽 앞)을 돌아본다 — 얼굴이 카메라 쪽, 말풍선은 걷는다(얼굴 위 흰 판이 잡음으로 읽혔다)
        h.clearBubble();
        turnTo(h, h.root.position.x - 2.5, h.root.position.z + 5);
        pose(h, 'bound');
        // 경비는 하란의 팔을 쥐고 불 쪽으로 몸을 돌린 채 (등이 반쯤 보이는 옆모습)
        const g = cast.a.g3;
        if (g) { g.root.position.set(h.root.position.x - 0.62, 0, h.root.position.z - 0.3); turnTo(g, F.mx - 0.3, F.mz - 1.0); pose(g, 'command'); }
        // 불빛을 등져 얼굴이 검게 묻혔다 → 카메라 쪽(남서)에서 약한 앞빛 하나 (군중 횃불빛처럼 따뜻하게)
        const fill = new THREE.PointLight(0xffb27a, 5, 5.5, 1.6);
        fill.position.set(h.root.position.x - 1.2, 1.9, h.root.position.z + 2.2);
        cast.add(c, fill);
        zoomTo(c, 2);
        camAt(c, h.root.position.x - 0.25, 1.5, h.root.position.z, 14, 1.0);
        haranSubj[0] = h.root;
        shotMark('ch07_result_haran', haranSubj, HARAN_NAMES);
      }
    } }],
    // 여기서부터 카메라는 불길 쪽을 보지 않고 데라 한 사람의 얼굴에 머문다 (단독 샷)
    7: [{ do: terahAlone }, { do: () => {
      const h = cast.a.haran, g = cast.a.g3;
      if (h) h.root.visible = false;
      if (g) g.root.visible = false;
      // 아브람 때의 fire_burst 와 다른 소리 — 화면 밖에서 불이 확 붙는 소리만, 불빛이 데라의 얼굴에 한 번 일렁인다
      sfx(c, 'fire_ignite');
      heat(2.0, 0.2);
      // 불 쪽으로 손을 뻗는다 (움츠림은 팔이 얼굴을 가렸다 — 얼굴이 읽혀야 하는 단독 샷)
      pose(cast.a.terah, 'offer');
      // 얼굴이 카메라를 향하게 (불은 화면 밖 오른쪽) — 데라의 얼굴만 본다
      const t = cast.a.terah;
      if (t) turnTo(t, t.root.position.x + 2.5, t.root.position.z + 5);
    } }, { wait: 0.6 }, { do: () => heat(1, 2.0) }],
    // 데라는 불 앞에 무릎 꿇은 채 — 서술 대신 3초 정적이 말한다
    8: [{ do: () => {
      sfx(c, stingerOf(S));
      pose(cast.a.terah, 'kneel');
      emote(cast.a.terah, '...', 3);
      const t = cast.a.terah;
      if (t) {
        turnTo(t, t.root.position.x + 1.0, t.root.position.z + 5);
        // 무릎 꿇은 데라: 같은 미디엄 샷에서 조금 내려다본다 (확대 2 유지)
        camAt(c, t.root.position.x, F.vy + 1.35, t.root.position.z, 22, 1.0);
      }
    } }],
  }, [
    { do: () => {
      ensureStage(c, 'ur_furnace');
      openScene(c, cast);
      hideStrays(c, 0, 0, 30); // 도입 연출의 니므롯·경비·하란은 결과 장면의 인물로 다시 선다
      const fd = c.stageManager?.stage?.furnaceDetails;
      if (fd) {
        fd.garden.hide(); // 장미 동산은 쓰지 않는다
        const f = fd.furnace as typeof fd.furnace & { mouthPos?: { x: number; z: number } } & Heat;
        kiln.f = f;
        Object.assign(F, {
          px: f.pitPos.x, py: f.pitPos.y, pz: f.pitPos.z, rx: f.rampPos.x, ry: f.rampPos.y, rz: f.rampPos.z,
          mx: f.mouthPos?.x ?? 0, mz: f.mouthPos?.z ?? f.rampPos.z - 0.7,
          sx: fd.throne.seatPos.x, sy: fd.throne.seatPos.y, sz: fd.throne.seatPos.z,
          vx: fd.spectatorSpot.x, vy: fd.spectatorSpot.y, vz: fd.spectatorSpot.z,
        });
        const fam = (fd as { family?: Record<keyof typeof FAM, { x: number; y: number; z: number }> }).family;
        if (fam) for (const k of Object.keys(FAM) as Array<keyof typeof FAM>) if (fam[k]) setP3(FAM[k], fam[k].x, fam[k].y, fam[k].z);
        afterCutsceneEnds(() => f.setHeat?.(1, 0));
      } else {
        // 무대 세부가 없으면(테스트 대역) 데라 자리 둘레로
        setP3(FAM.terah, F.vx, F.vy, F.vz);
      }
      // 낮빛을 거두어 가마 불이 화면의 빛이 되게 — 어둡고 붉은 하늘 (컷신이 끝나면 되돌린다)
      moodLight(c, 0.42, 0xff9a70, 0x4a2418);
      c.audio.playBgm('bgm_judgment_fire');
      c.audio.playAmbience('amb_furnace');
      wearHideCloak(cast.spawn(c, 'nimrod', 'nimrod', F.sx, F.sz, { y: F.sy, face: 0, prop: 'scepter', pose: 'command' }));
      cast.spawn(c, 'g1', 'guard', F.sx - 2.0, F.sz + 0.9, { y: F.sy, face: 0, prop: 'spear' });
      cast.spawn(c, 'g2', 'guard', F.sx + 2.0, F.sz + 0.9, { y: F.sy, face: 0, prop: 'spear' });
      cast.spawn(c, 'abram', 'abram_young', F.rx, F.rz, { y: F.ry, face: Math.PI, pose: 'bound' });
      cast.spawn(c, 'exec1', 'guard', F.rx - 0.7, F.rz + 0.9, { face: Math.PI, prop: 'spear' });
      cast.spawn(c, 'exec2', 'guard', F.rx + 0.7, F.rz + 0.9, { face: Math.PI });
      // 불 속 그림자 (처음엔 숨김)
      const g = buildSilhouette({ color: 0x050302 });
      g.name = 'b1_abram_in_fire';
      g.visible = false;
      sil.abram = cast.add(c, g);
      const face = Math.PI * 0.4;
      cast.spawn(c, 'terah', 'terah', FAM.terah.x, FAM.terah.z, { y: FAM.terah.y, face, pose: 'pray' });
      cast.spawn(c, 'haran', 'haran', FAM.haran.x, FAM.haran.z, { y: FAM.haran.y, face });
      cast.spawn(c, 'sarai', 'sarai', FAM.sarai.x, FAM.sarai.z, { y: FAM.sarai.y, face, pose: 'pray' });
      cast.spawn(c, 'lot', 'lot_young', FAM.lot.x, FAM.lot.z, { y: FAM.lot.y, face, pose: 'kneel' });
      cast.spawn(c, 'g3', 'guard', FAM.guard.x, FAM.guard.z, { y: FAM.guard.y, face: Math.PI / 2, prop: 'spear' });
      if (oldMan.length > 0) cast.spawn(c, 'oldman', 'stranger', FAM.oldman.x, FAM.oldman.z, { y: FAM.oldman.y, face });
      // 아궁이를 정면에서 — 불길이 화면 가운데, 문턱에 선 결박된 아브람의 등
      zoomTo(c, 2);
      camAt(c, F.mx, 1.3, F.mz + 1.2, 14, 1.0);
    } },
    { wait: 0.9 },
  ], [
    // 데라의 마지막 줄 뒤 3초 정적
    { do: () => c.audio.stopBgm(1.5) },
    { wait: 3.0 },
    { do: () => { clearShotMark(); sil.abram = null; zoomTo(c, 1); closeScene(c, cast); } },
  ]);
}
const ABRAM_NAMES = ['abram'];
const HARAN_NAMES = ['haran'];
/** 하란이 끌려가다 멈추는 자리: 아궁이 문턱(mouthZ)에서 남쪽으로 (아궁이 빛 바로 남쪽 — 빛을 등진다) */
const HARAN_STOP_DZ = 2.0;
const TERAH_NAMES = ['terah'];

// ─────────────────────────────────────────────────────────────
// 8장 · 밤중의 탈출 — 횃불 켠 문기둥 사이로 나서는 행렬 (데라의 횃불이 행렬을 비춘다)
// ─────────────────────────────────────────────────────────────
function ch8(c: SceneContext): Step[] {
  const S = spec(8);
  const cast = new SceneCast();
  const G = p3(31.5, 0, 3.0);
  const tracks = [track('terah'), track('sarai'), track('lot'), track('abram')];
  const crane = new CamGlide();
  const camel = { obj: null as Camel | null, x0: 0 };
  /** 샷 대상: 행렬(인물 넷 + 낙타를 한 묶음으로) · 문틀 */
  const shot: THREE.Object3D[] = [];
  const procession = { g: null as THREE.Group | null };
  const camelWalk = (p: number): void => {
    const m = camel.obj;
    if (m) m.root.position.x = camel.x0 + 5.0 * p;
  };
  // 결과 대사: 0 데라의 말(빗장은 장면이 보여 준다) · 1 성경 서술 · 2 맺음
  return weave(S.result.lines, {
    0: [{ do: () => {
      // 데라가 돌아서서 식구들을 본다 — 횃불 든 손
      pose(cast.a.terah, 'stand');
      turnTo(cast.a.terah, G.x - 4.4, G.z);
      emote(cast.a.terah, '...');
    } }],
    1: [
      { do: () => {
        aim(cast, tracks[0], G.x + 2.6, 0, G.z);
        aim(cast, tracks[1], G.x + 1.2, 0, G.z + 0.5);
        aim(cast, tracks[2], G.x + 1.0, 0, G.z - 0.3);
        aim(cast, tracks[3], G.x - 0.4, 0, G.z);
        camel.x0 = camel.obj ? camel.obj.root.position.x : 0;
        sfx(c, 'camel_footstep');
        sfx(c, 'camel_bells');
        // 문틀 안쪽 → 문 밖 길로 천천히 (행렬과 문기둥이 끝까지 가운데 60%)
        crane.set(G.x - 2.3, 2.5, G.z - 0.4, G.x - 0.9, 2.6, G.z - 0.4).tilt(22, 18).framing(1.0, 1.0);
        c.player.root.position.set(G.x, 0, G.z + 0.8);
      } },
      walkStep(c, cast, tracks, 3.6, crane, 'stand', camelWalk),
    ],
  }, [
    { do: () => {
      ensureStage(c, 'ur_workshop');
      openScene(c, cast);
      const ur = c.stageManager?.stage?.urDetails as (NonNullable<NonNullable<typeof c.stageManager>['stage']>['urDetails'] & { eastGateFrame?: THREE.Object3D }) | undefined;
      if (ur) setP3(G, ur.anchors.eastGate.x, 0, ur.anchors.eastGate.z);
      // 문 남쪽(카메라 쪽) 6 m 기둥·성벽이 행렬을 가렸다 → 장면 동안 걷어 낸다
      if (ur?.setGateCut) { ur.setGateCut(true); afterCutsceneEnds(() => ur.setGateCut(false)); }
      // (숨긴) 주인공을 문 안쪽으로: 밤 등불 풀이 주인공 둘레의 문 횃불을 켠다
      c.player.root.position.set(G.x - 2.0, 0, G.z + 0.8);
      const grp = new THREE.Group();
      grp.name = 'b1_procession';
      procession.g = cast.add(c, grp) as THREE.Group;
      const host = (a: { root: THREE.Object3D } | undefined): void => { if (a) grp.add(a.root); };
      // 행렬은 문틀 안쪽(서쪽)에 모여 있다 — 데라가 맨 앞, 횃불을 든다
      host(cast.spawn(c, 'terah', 'terah', G.x - 2.4, G.z, { face: Math.PI / 2, pose: 'offer', prop: 'torch' }));
      host(cast.spawn(c, 'sarai', 'sarai', G.x - 3.6, G.z + 0.5, { face: Math.PI / 2 }));
      host(cast.spawn(c, 'lot', 'lot_young', G.x - 3.6, G.z - 0.3, { face: Math.PI / 2 }));
      host(cast.spawn(c, 'abram', 'abram_young', G.x - 4.9, G.z, { face: Math.PI / 2 }));
      const m = new Camel(G.x - 6.1, G.z);
      m.root.rotation.y = Math.PI / 2;
      grp.add(m.root);
      camel.obj = m;
      // 데라의 횃불이 행렬을 비춘다 (데라를 따라간다) + 문기둥 횃불 두 개
      const t = cast.a.terah;
      const torch = new THREE.PointLight(0xffa050, 9, 10, 1.3);
      torch.position.set(0.3, 2.0, 0.2);
      t?.root.add(torch);
      const gate = ur?.eastGateFrame?.getObjectByName('ur_east_gate_post') ?? ur?.eastGateFrame;
      for (const gz of [G.z - 2.9, G.z + 2.9]) {
        const l = new THREE.PointLight(0xff9a40, 7.0, 9, 1.3);
        l.position.set(G.x - 1.9, 4.0, gz);
        cast.add(c, l);
      }
      shot.length = 0;
      shot.push(grp);
      if (gate) shot.push(gate);
      // 데라가 빗장을 벗긴다 — 숨죽인 긴장(bgm_tension)에서 길의 곡으로 (명세 audio.cues)
      sfx(c, 'wood_door_open');
      c.audio.playBgm(cueBgm(S, 'result') ?? 'bgm_nomad_journey', 2.0);
      // 문기둥과 행렬이 가운데 60% 에
      zoomTo(c, 1);
      camAt(c, G.x - 2.3, 2.5, G.z - 0.4, 22, 1.0);
    } },
    { wait: 0.8 },
    { do: () => shotMark('ch08_result_gate', shot, GATE_NAMES) },
  ], [
    { do: () => sfx(c, stingerOf(S)) },
    { wait: 1.4 },
    { do: () => { clearShotMark(); camel.obj = null; procession.g = null; closeScene(c, cast); } },
  ]);
}
const GATE_NAMES = ['procession', 'gate'];

// ─────────────────────────────────────────────────────────────
// 9장 · 하란 — 해 질 녘 무덤 앞, 일행이 언덕을 내려가고 카메라는 돌무지·머리돌에 남는다
// ─────────────────────────────────────────────────────────────
function ch9(c: SceneContext, getPick: GetPick): Step[] {
  const S = spec(9);
  const cast = new SceneCast();
  const H = { gx: 13.0, gz: -0.2, tx: -3.2, tz: 7.8, ex: 0, ez: -10.2 };
  const tracks = [track('abram'), track('sarai'), track('lot')];
  const stay = new CamGlide();
  const shot: THREE.Object3D[] = [];
  /** 무대 경계 안쪽 (카메라 초점이 지도 끝을 넘지 않게 — 무대 세부가 없으면 하란 기본값) */
  const B = { minX: -16, maxX: 16, minZ: -16, maxZ: 16 };
  // 확대 2 의 화면 반폭 ≈ 4.4 — 무대 경계(걸을 수 있는 곳)에서 2 이상 넘지 않게 (그 너머는 둘레 능선·원경)
  const clampX = (x: number): number => Math.min(B.maxX - 2.0, Math.max(B.minX + 2.0, x));
  return weave(S.result.lines, {
    0: [{ do: () => {
      // 일행이 화면 밖으로 나간 뒤, 해 질 녘 돌무지와 머리돌만 — 자막은 이 화면 위에
      for (const k of ['abram', 'sarai', 'lot']) { const a = cast.a[k]; if (a) a.root.visible = false; }
      if (shot.length > 0) shotMark('ch09_result_grave', shot, GRAVE_NAMES);
    } }],
  }, [
    { do: () => {
      ensureStage(c, 'haran');
      openScene(c, cast);
      hideStrays(c, 0, 0, 30); // 도입 연출의 데라가 서 있지 않게
      const hd = c.stageManager?.stage?.haranDetails as (NonNullable<NonNullable<typeof c.stageManager>['stage']>['haranDetails'] & { graveStone?: THREE.Object3D; grave?: THREE.Object3D }) | undefined;
      if (hd) {
        Object.assign(H, { gx: hd.anchors.grave.x, gz: hd.anchors.grave.z, tx: hd.anchors.terahTent.x, tz: hd.anchors.terahTent.z, ex: hd.anchors.entrance.x, ez: hd.anchors.entrance.z });
        if (hd.bounds) Object.assign(B, hd.bounds);
        shot.length = 0;
        if (hd.graveStone) shot.push(hd.graveStone);
        if (hd.grave) shot.push(hd.grave);
      }
      // 해 질 녘 (떠나기 전날 저녁 — 무덤 위로 해가 진다)
      setChapterTimeOfDay('dusk', 2.0);
      placeKeepsake(c, keepsakeOf(getPick('pack_keepsake')), H.gx - 1.1, H.gz + 0.9, 0.42);
      cast.spawn(c, 'abram', 'abram', H.gx - 0.6, H.gz + 1.6, { y: 0.3, face: Math.PI, pose: 'kneel' });
      cast.spawn(c, 'sarai', 'sarai', H.gx - 2.6, H.gz + 2.6, { face: Math.PI * 0.75 });
      cast.spawn(c, 'lot', 'lot', H.gx - 3.4, H.gz + 2.2, { face: Math.PI * 0.75, pose: 'carry_wood' });
      sfx(c, 'burial_earth');
      // 돌무지는 다 쌓였다 (이어하기·결과만 재생에서도 일곱 돌이 무덤 위에)
      const cairnG = c.stageManager?.stage?.root?.getObjectByName('b1_cairn');
      if (cairnG) for (const o of cairnG.children) if (o.name === 'b1_cairn_stone') o.visible = true;
      // 빛: 황혼의 낮빛을 거두어 언덕 흙을 어둑한 적갈색으로 가라앉히고, 서쪽 지평선의 마지막 햇살 한 줄기만 머리돌·돌무지를 옆에서 낮게 긋는다
      // + 뒤(북쪽) 위에서 금빛 테두리. 예전엔 앞쪽 가까운 주황 점광이 무덤 앞 흙까지 같은 세기로 비춰 머리돌·돌무지가 흙빛에 녹았다
      moodLight(c, 0.42, 0xff8a60);
      const ray = new THREE.SpotLight(0xffd8a0, 30, 9, 0.3, 0.45, 1.0);
      ray.position.set(H.gx - 4.2, 1.9, H.gz + 1.0);
      ray.target.position.set(H.gx, 0.9, H.gz - 0.3);
      cast.add(c, ray);
      cast.add(c, ray.target);
      // 머리돌 앞면에만 좁게 (넓은 면이 남쪽을 본다 — 옆에서 긋는 햇살은 옆면만 비춘다)
      const face = new THREE.SpotLight(0xffe0b0, 26, 8, 0.16, 0.35, 1.0);
      face.position.set(H.gx - 2.2, 1.4, H.gz + 2.6);
      face.target.position.set(H.gx + 0.35, 1.05, H.gz - 0.62);
      cast.add(c, face);
      cast.add(c, face.target);
      const rim = new THREE.PointLight(0xffa040, 14, 3.2, 1.2);
      rim.position.set(H.gx + 0.2, 2.6, H.gz - 1.6);
      cast.add(c, rim);
      // 무덤과 무릎 꿇은 아브람 (확대 2, 지도 안쪽)
      zoomTo(c, 2);
      camAt(c, clampX(H.gx - 0.2), 1.3, H.gz + 0.8, 30, 1.0);
    } },
    { wait: 1.8 },
    { do: () => {
      // 지팡이를 짚고 일어선다 — 사래와 롯이 기다린다
      const ab = cast.a.abram;
      ab?.attachProp('staff');
      pose(ab, 'stand');
      turnTo(ab, H.tx, H.tz);
      sfx(c, 'camel_call');
    } },
    { wait: 0.8 },
    { do: () => {
      // 일행은 서쪽 언덕 아래(장막 쪽)로 내려가 화면 밖으로 — 카메라는 무덤에 남아 조금 낮아진다
      aim(cast, tracks[0], H.gx - 6.5, 0, H.gz + 3.0);
      aim(cast, tracks[1], H.gx - 7.4, 0, H.gz + 3.6);
      aim(cast, tracks[2], H.gx - 7.8, 0, H.gz + 2.8);
      sfx(c, 'travel_caravan');
      // 끝 구도: 머리돌과 무덤이 가운데, 기울기는 30 그대로 (낮추면 남쪽 장막 기둥이 화면 아래를 검게 덮었다)
      stay.set(clampX(H.gx - 0.2), 1.3, H.gz + 0.8, clampX(H.gx), 1.1, H.gz + 0.1).tilt(30, 30).framing(1.0, 1.0);
    } },
    walkStep(c, cast, tracks, 3.6, stay),
  ], [
    { wait: 1.2 },
    { do: () => sfx(c, stingerOf(S)) },
    { wait: 1.6 },
    { do: () => { clearShotMark(); closeScene(c, cast); } },
  ]);
}
const GRAVE_NAMES = ['grave_stone', 'cairn'];

/**
 * 9장 · 데라의 죽음 (상호작용 terah_death) — 장막 차양 아래 누운 데라, 무릎 꿇고 손을 잡은 아브람.
 * 음악 없이 시작한다. 데라의 마지막 말 뒤 숨이 멎는 정적(2초, 같은 투샷에 머묾) → 손이 떨어지고 슬픔의 곡(bgm_lament)이 들어온다 →
 * 카메라가 천천히 물러나고, 마지막 줄에서 언덕(묻을 자리)을 본다.
 * 자막은 명세 9장 terah_death 의 대사 그대로. 9장 장 논리(ch09.ts)가 r.playLines(death.lines) 대신 이 단계를 재생한다.
 */
export function createTerahDeathSteps(c: SceneContext, getPick: GetPick): Step[] {
  void getPick; // 지금은 갈래에 따라 달라지지 않는다 (유품 회수는 무덤 곁에서)
  const S = spec(9);
  const lines = S.interactions.find((i) => i.id === 'terah_death')?.lines ?? [];
  const cast = new SceneCast();
  const H = { x: -3.2, z: 5.6, hx: 12, hz: 0.5 };
  const pull = new CamGlide();
  const toHill = new CamGlide();
  return weave(lines, {
    0: [{ do: () => {
      turnTo(cast.a.terah, H.x + 0.9, H.z);
      emote(cast.a.terah, '...', 2.6);
    } }],
    1: [
      // 숨이 멎는 정적: 같은 투샷에 2초 머문다 (음악 없음, 바람만)
      { wait: 2.2 },
      { do: () => {
        // 손이 떨어진다 — 그때 슬픔의 곡
        sfx(c, 'sting_grief');
        c.audio.playBgm(cueBgm(S, 'terah_death') ?? 'bgm_lament', 2.5);
        c.hud.flash({ r: 0.05, g: 0.04, b: 0.06, a: 0.55 }, 1.2);
        emote(cast.a.abram, '...', 3);
        pose(cast.a.sarai, 'kneel');
        pull.set(H.x + 0.4, 0.9, H.z + 0.2, H.x + 0.8, 1.2, H.z + 1.4).tilt(36, 28).framing(1.0, 1.0);
      } },
      glideStep(c, pull, 3.2),
    ],
    2: [
      { do: () => {
        // 아브람이 일어나 묻을 언덕 쪽을 본다
        pose(cast.a.abram, 'stand');
        turnTo(cast.a.abram, H.hx, H.hz);
        sfx(c, 'burial_earth');
        zoomTo(c, 1);
        toHill.set(H.x + 0.8, 1.2, H.z + 1.4, (H.x + H.hx) * 0.5, 1.4, (H.z + H.hz) * 0.5).tilt(28, 24).framing(1.2, 1.5);
      } },
      glideStep(c, toHill, 2.6),
      { wait: 1.0 },
    ],
  }, [
    { do: () => {
      ensureStage(c, 'haran');
      openScene(c, cast);
      hideStrays(c, 0, 0, 30); // 도입 연출의 데라가 서 있지 않게
      const hd = c.stageManager?.stage?.haranDetails;
      if (hd) Object.assign(H, { x: hd.anchors.terahTent.x, z: hd.anchors.terahFront.z + 0.6, hx: hd.anchors.burialHill.x, hz: hd.anchors.burialHill.z });
      // 장막 앞의 정적: 길의 곡을 거둔다
      c.audio.stopBgm(1.5);
      // 장막 차양 아래 깔개 위에 누운 데라, 곁에 무릎 꿇고 손을 잡은 아브람
      cast.spawn(c, 'terah', 'terah', H.x, H.z, { face: Math.PI / 2, pose: 'fallen' });
      cast.spawn(c, 'abram', 'abram', H.x + 0.9, H.z + 0.1, { pose: 'pray' });
      turnTo(cast.a.abram, H.x, H.z);
      cast.spawn(c, 'sarai', 'sarai', H.x + 1.7, H.z + 0.9, { pose: 'stand' });
      turnTo(cast.a.sarai, H.x, H.z);
      cast.spawn(c, 'lot', 'lot', H.x + 2.3, H.z + 1.3);
      turnTo(cast.a.lot, H.x, H.z);
      sfx(c, 'foley_jar_place');
      // 두 사람 투샷 (확대 2)
      zoomTo(c, 2);
      camAt(c, H.x + 0.4, 0.9, H.z + 0.2, 36, 1.0);
    } },
    { wait: 1.6 },
  ], [
    { wait: 1.0 },
    { do: () => { zoomTo(c, 1); closeScene(c, cast); } },
  ]);
}

/**
 * 9장 · 부르심 (상호작용 the_call) — 돌무지를 다 쌓은 저녁, 무덤 언덕의 아브람. 장 논리(ch09.ts)가 r.playLines(call.lines) 대신 쓸 수 있다.
 * 음악을 거두고 바람만 남긴 정적 1.6초(낮은 기울기, 하늘이 넓게) → 여호와의 말씀(명세 대사 그대로, 신성 효과음 없이) →
 * 말씀 뒤 같은 구도에 1.4초 머문 뒤 아브람이 가나안(서남쪽) 쪽으로 돌아선다.
 */
export function createTheCallSteps(c: SceneContext): Step[] {
  const S = spec(9);
  const lines = S.interactions.find((i) => i.id === 'the_call')?.lines ?? [];
  const cast = new SceneCast();
  const H = { gx: 13.0, gz: -0.2 };
  const rise = new CamGlide();
  return weave(lines, {
    0: [
      { wait: 1.6 },
      { do: () => { c.hud.flash({ r: 1, g: 0.86, b: 0.55, a: 0.22 }, 1.6); } },
    ],
    1: [{ do: () => pose(cast.a.abram, 'stand') }],
  }, [
    { do: () => {
      ensureStage(c, 'haran');
      openScene(c, cast);
      hideStrays(c, 0, 0, 30); // 도입 연출의 데라가 서 있지 않게
      const hd = c.stageManager?.stage?.haranDetails;
      if (hd) Object.assign(H, { gx: hd.anchors.grave.x, gz: hd.anchors.grave.z });
      c.audio.stopBgm(1.2);
      c.audio.playAmbience('amb_desert_night', 1.2);
      cast.spawn(c, 'abram', 'abram', H.gx - 0.9, H.gz + 1.8, { y: 0.3, face: Math.PI, pose: 'kneel' });
      sfx(c, 'stone_altar_stack');
      // 돌무지 앞 아브람에서 하늘 쪽으로 천천히 (낮은 기울기 — 머리 위가 넓다)
      zoomTo(c, 2);
      rise.set(H.gx - 0.6, 1.2, H.gz + 1.2, H.gx - 0.6, 1.8, H.gz + 0.4).tilt(30, 16).framing(1.0, 1.0);
      rise.apply(c, 0);
    } },
    glideStep(c, rise, 3.0),
  ], [
    { wait: 1.4 },
    { do: () => { turnTo(cast.a.abram, H.gx - 8, H.gz + 6); sfx(c, 'footstep_dirt_02'); } },
    { wait: 1.0 },
    { do: () => { zoomTo(c, 1); closeScene(c, cast); } },
  ]);
}

// ─────────────────────────────────────────────────────────────
// 10장 · 아브라함의 장막 — 새벽, 화로 너머 눈 감은 아브라함(얼굴이 카메라 쪽), 에서는 화로 동쪽에서 일어나 떠난다.
// 마지막은 아브라함 한 사람에게 머무는 롱테이크 — 아브라함을 보는 마지막 화면
// ─────────────────────────────────────────────────────────────
function ch10(c: SceneContext): Step[] {
  const S = spec(10);
  const cast = new SceneCast();
  const T = { hx: -2.4, hz: -1.0, sx: -2.6, sz: -3.6, ex: 0, ez: 5.5 };
  const leave = track('esau');
  const hold = new CamGlide();
  const away = new CamGlide();
  const shot: THREE.Object3D[] = [];
  /** 아브라함 자리: 화로 북쪽 그의 낮은 의자 (화로를 사이에 두고 카메라를 본다) · F: 아브라함과 화로 사이 (카메라 초점) */
  const A = p3();
  const F = p3();
  return weave(S.result.lines, {
    // 에서가 화로 동쪽에서 일어나 활을 메고 입구로 → 돌아본다 → 눈 감은 할아버지의 한마디
    0: [
      { do: () => {
        const e = cast.a.esau;
        pose(e, 'stand');
        e?.attachProp('bow');
        // 떠나기 전 화로에 장작 하나를 얹는다 (할아버지 불을 지켜 두고)
        sfx(c, 'wood_stack_logs');
        c.particles?.emit('embers', T.hx, 0.4, T.hz, 8);
        aim(cast, leave, T.ex + 0.6, 0, T.ez - 0.6);
        // 두 사람 투샷 → 입구 쪽으로 조금 물러나며 에서를 보낸다 (아브라함은 화면 왼쪽 위에 남는다)
        hold.set(F.x + 0.9, 1.2, F.z, F.x + (T.ex - F.x) * 0.3 + 0.4, 1.2, F.z + (T.ez - F.z) * 0.3).tilt(30, 32).framing(1.0, 1.0);
      } },
      walkStep(c, cast, [leave], 2.8, hold),
      { do: () => {
        // 장막 입구에서 한 번 돌아본다
        turnTo(cast.a.esau, A.x, A.z);
        emote(cast.a.esau, '...');
      } },
      { wait: 0.8 },
    ],
  }, [
    { do: () => {
      ensureStage(c, 'abraham_tent');
      openScene(c, cast);
      hideStrays(c, 0, 0, 30); // 도입 연출의 아브라함이 결과 장면의 아브라함과 겹치지 않게
      const t = c.stageManager?.stage?.tentDetails;
      if (t) Object.assign(T, { hx: t.anchors.hearth.x, hz: t.anchors.hearth.z, sx: t.anchors.abrahamSeat.x, sz: t.anchors.abrahamSeat.z, ex: t.anchors.entrance.x, ez: t.anchors.entrance.z });
      // 의자(등받이·방석, 방석 윗면 0.44)에 앉는다 — 화로 바로 뒤에 무릎 꿇으면 화로 불꽃이 몸을 가려 노란 덩어리로만 읽혔다
      setP3(A, T.sx, 0, T.sz - 0.05);
      setP3(F, (A.x + T.hx) * 0.5, 0, (A.z + T.hz) * 0.5);
      // 밤 → 새벽빛 (입구로 장밋빛이 든다)
      c.hud.flash({ r: 0.75, g: 0.6, b: 0.75, a: 0.5 }, 2.2);
      setChapterTimeOfDay('dawn', 2.5);
      // 아브라함: 화로 북쪽에 앉아 눈을 감고 — 얼굴이 카메라(남쪽) 쪽
      cast.spawn(c, 'abraham', 'abraham', A.x, A.z, { pose: 'sit_throne', face: 0, prop: 'staff' });
      // 에서: 화로 동쪽 1.7 m (화면에서 아브라함과 겹치지 않게 옆으로 떨어져 앉는다)
      cast.spawn(c, 'esau', 'esau', T.hx + 1.7, T.hz + 0.2, { pose: 'kneel' });
      turnTo(cast.a.esau, T.hx, T.hz);
      // 새벽 보조광: 입구에서 드는 차가운 분홍 빛 (아브라함의 얼굴이 화로 반대쪽에서도 읽히게)
      const dawn = new THREE.PointLight(0xffb8c8, 3.2, 10, 1.4);
      dawn.position.set(T.ex - 0.8, 1.8, T.ez - 2.2);
      cast.add(c, dawn);
      // 아브라함의 얼굴빛: 입구 쪽 위에서 드는 하얀 새벽빛 (가까이·약하게) — 화로의 주황만 받으면 흰 수염·크림 옷·살빛이 한 덩어리로 뭉쳤다
      const face = new THREE.PointLight(0xe8eeff, 2.2, 3.2, 1.4);
      face.position.set(A.x + 0.7, 2.0, A.z + 1.5);
      cast.add(c, face);
      sfx(c, 'kindling_fire');
      zoomTo(c, 2);
      camAt(c, F.x + 0.9, 1.2, F.z, 30, 1.0);
      shot.length = 0;
      shot.push(cast.a.abraham!.root, measureBox(c, 'brazier', T.hx, 0, T.hz, 1.3, 1.3, 1.3));
    } },
    { wait: 1.2 },
  ], [
    { do: () => {
      // 천막 자락이 닫힌다 — 에서는 나갔다. 카메라는 아브라함에게 돌아가 오래 머문다
      sfx(c, 'wood_door_close');
      const e = cast.a.esau;
      if (e) e.root.visible = false;
      away.set(F.x + (T.ex - F.x) * 0.3 + 0.4, 1.2, F.z + (T.ez - F.z) * 0.3, F.x, 1.0, F.z).tilt(32, 22).framing(1.0, 1.0);
    } },
    glideStep(c, away, 2.4),
    { wait: 1.6 },
    { do: () => {
      // 롱테이크: 화로와 아브라함에서 천천히 멀어진다 (끝까지 두 대상이 가운데, 장막 안에 머문다 — 밖의 빈 하늘이 들지 않게)
      away.set(F.x, 1.0, F.z, F.x, 1.1, F.z + 0.1).tilt(22, 20).framing(1.0, 1.4);
    } },
    glideStep(c, away, 5.0),
    { do: () => shotMark('ch10_result_wide', shot, WIDE_NAMES) },
    { wait: 1.0 },
    { do: () => sfx(c, stingerOf(S)) },
    { wait: 1.8 },
    { do: () => { clearShotMark(); zoomTo(c, 1); closeScene(c, cast); } },
  ]);
}
const WIDE_NAMES = ['abraham', 'brazier'];

// ─────────────────────────────────────────────────────────────
// 11장 · 들판 — 지는 해(원반)를 등진 두 실루엣. 다가가는 방식은 nimrod_strike 갈래를 따른다
// (매복: 덤불에서 낮게 튀어나옴 · 이름을 밝힘: 마주 선 채 한 박자 · 물러서려 함: 돌아선 등 뒤로 화살).
// 엉킴 → 컷 → 쓰러진 니므롯과 두 사람, 홀로 선 에서 → 떨리는 손 → 가죽옷을 벗겨 들고 달림
// ─────────────────────────────────────────────────────────────
function ch11(c: SceneContext, getPick: GetPick): Step[] {
  const S = spec(11);
  const cast = new SceneCast();
  const E = { ex: 11.5, ez: -10.5, nx: 17, nz: -19, rx: 6, rz: -7, gx: 13.9, gz: -11.7 };
  const sil = { esau: null as THREE.Object3D | null, nimrod: null as THREE.Object3D | null, sky: null as THREE.Object3D | null };
  const garment = { obj: null as THREE.Object3D | null };
  const run = track('esau');
  const torches = new CamGlide();
  const shot: THREE.Object3D[] = [];
  /** 0 매복 · 1 이름을 밝힘 · 2 물러서려 함 (선택 없음 = 매복) */
  const way = Math.max(0, optionIndex('nimrod_strike', getPick('nimrod_strike')));
  /** 에서 실루엣의 출발 자리 (갈래마다): x 오프셋, 높이 낮춤(웅크림), 바라보는 쪽 */
  // 실루엣은 판 인형이라 옆으로 돌리면 막대가 된다 — 카메라 쪽에서 살짝(±0.35)만 돌려 서로를 향하게
  const START = [{ dx: -2.6, crouch: 0.55, face: 0.35 }, { dx: -2.2, crouch: 1, face: 0.35 }, { dx: -1.8, crouch: 1, face: -0.35 }][way];
  const lunge = new Float64Array(1);
  // 결과 대사: 0 그림자가 엉키고 두 사람도 눕힘 · 1 에서의 한마디 · 2 가죽옷을 들고 달림
  return weave(S.result.lines, {
    0: [
      // 갈래마다 다른 첫 박자 (샷: 해 원반을 등진 니므롯 실루엣이 가운데)
      { do: () => {
        shotMark('ch11_result_silhouette', shot, NIMROD_NAMES);
        if (way === 0) sfx(c, 'bush_rustle');
        else if (way === 1) { sfx(c, 'battle_shout'); }
        else { sfx(c, 'arrow_release'); }
      } },
      { wait: 1.2 },
      { do: () => {
        if (way === 2) { sfx(c, 'arrow_hit'); if (sil.esau) sil.esau.rotation.y = 0.35; } // 돌아서던 등 곁으로 화살 — 에서가 돌아선다
        if (way === 1 && sil.nimrod) sil.nimrod.rotation.z = 0.08; // 니므롯이 먼저 팔을 든다
        lunge[0] = sil.esau ? sil.esau.position.x : E.ex - 1;
      } },
      { animate: 0.7, frame: (p: number) => {
        // 해를 등진 두 그림자가 엉킨다
        const a = sil.esau, b = sil.nimrod;
        if (!a || !b) return;
        const sway = Math.sin(p * Math.PI * 5) * 0.12;
        const ax = lunge[0] + (E.ex - 0.35 - lunge[0]) * Math.min(1, p * 1.6);
        a.position.set(ax + sway, 0, E.ez + 0.1);
        a.scale.y = START.crouch + (1 - START.crouch) * Math.min(1, p * 2);
        b.position.set(E.ex + 0.6 - 0.25 * p + sway, 0, E.ez);
        a.rotation.z = -0.25 * p;
        b.rotation.z = 0.3 * p;
      } },
      { do: () => {
        // 컷: 해가 진 들판 — 쓰러진 니므롯과 두 사람, 홀로 선 에서
        c.hud.flash({ r: 0, g: 0, b: 0, a: 1 }, 0.7);
        sfx(c, 'body_fall');
        for (const o of [sil.esau, sil.nimrod, sil.sky]) if (o) o.visible = false;
        const n = cast.a.nimrod;
        if (n) { n.root.visible = true; layDown(n, 1); }
        for (const k of ['guard', 'guard2']) { const g = cast.a[k]; if (g) { g.root.visible = true; layDown(g, k === 'guard' ? -1 : 1); } }
        const e = cast.a.esau;
        if (e) { e.root.visible = true; pose(e, 'stand'); }
        camAt(c, E.ex + 0.2, 0.8, E.ez + 0.4, 34, 1.0);
      } },
      { wait: 0.7 },
      { do: () => sfx(c, 'battle_pain_grunt_02') },
    ],
    1: [{ do: () => {
      // 에서가 쓰러진 니므롯 곁에 무릎 꿇고 떨리는 손을 내려다본다 (니므롯은 누워 있다)
      const e = cast.a.esau;
      pose(e, 'kneel');
      turnTo(e, E.ex + 0.8, E.ez);
      zoomTo(c, 2);
      camAt(c, E.ex + 0.3, 0.8, E.ez + 0.5, 40, 1.0);
    } }],
    2: [
      { do: () => {
        // 시신에서 가죽옷을 벗겨 든다
        const n = cast.a.nimrod;
        const cloak = n?.root.getObjectByName('b1_hide_cloak');
        if (cloak) cloak.visible = false;
        pose(cast.a.esau, 'stand');
        sfx(c, 'gift_bundle_place'); // 무거운 가죽을 끌어 올리는 둔탁한 소리
        garment.obj = dropGarment(c, E.ex - 0.1, E.ez + 0.2);
      } },
      { wait: 0.6 },
      { do: () => {
        const g = garment.obj;
        if (g) { g.parent?.remove(g); garment.obj = null; }
        zoomTo(c, 1);
        aim(cast, run, E.rx, 0, E.rz);
        sfx(c, 'footstep_run_01');
      } },
      walkStep(c, cast, [run], 1.4, undefined, null),
      { do: () => {
        sfx(c, 'horn_chase');
        c.audio.playBgm(cueBgm(S, 'chase_horn') ?? 'bgm_danger_pursuit', 0.8);
        c.audio.playAmbience(S.audio.lateAmbience ?? 'amb_field_night');
        // 에서 손 → 등 뒤 들판의 횃불로 팬
        torches.set(E.rx, 0.8, E.rz, E.nx, 1.4, E.nz).tilt(30, 22).framing(1.0, 1.6);
      } },
      glideStep(c, torches, 1.8),
    ],
  }, [
    { do: () => {
      ensureStage(c, 'esau_field');
      openScene(c, cast);
      hideStrays(c, 0, 0, 60, false); // 도입 연출의 니므롯·용사가 조우지에 서 있지 않게 (결과 장면이 쓰러진 니므롯을 다시 세운다)
      const fd = c.stageManager?.stage?.esauFieldDetails;
      if (fd) {
        const a = fd.anchors;
        const r = a.chasePath[1] ?? a.chasePath[0] ?? a.encounter;
        const g = a.guards[0] ?? a.encounter;
        Object.assign(E, { ex: a.encounter.x, ez: a.encounter.z, nx: a.nimrodCamp.x, nz: a.nimrodCamp.z, rx: r.x, rz: r.z, gx: g.x, gz: g.z });
      }
      // 해 질 녘 역광: 인물 뒤 5 m 에 노을 하늘과 낮은 해 원반
      c.hud.flash({ r: 1, g: 0.45, b: 0.18, a: 0.45 }, 1.6);
      const sky = buildSkyCard({ w: 30, h: 14, sunY: 1.35, sunR: 1.1, sunX: 0.3 });
      sky.position.set(E.ex, 0, E.ez - 5.0);
      sil.sky = cast.add(c, sky);
      const a = buildSilhouette({ bow: true });
      a.position.set(E.ex + START.dx, 0, E.ez + 0.1);
      a.rotation.y = START.face;
      a.scale.y = START.crouch;
      const b = buildSilhouette({ crown: true, armUp: way !== 0 });
      b.position.set(E.ex + 0.6, 0, E.ez);
      b.rotation.y = -0.35;
      sil.esau = cast.add(c, a);
      sil.nimrod = cast.add(c, b);
      shot.length = 0;
      shot.push(b);
      // 엉킴 뒤에 보일 사람들 (처음엔 숨김): 니므롯(가죽옷)·두 용사·에서
      const n = cast.spawn(c, 'nimrod', 'nimrod', E.ex + 0.8, E.ez - 0.1, { face: -Math.PI / 2 });
      wearHideCloak(n);
      n.root.visible = false;
      cast.spawn(c, 'guard', 'guard', E.gx, E.gz, { prop: 'spear' });
      turnTo(cast.a.guard, E.ex, E.ez);
      cast.spawn(c, 'guard2', 'guard', E.ex - 1.6, E.ez - 1.2, { prop: 'spear', face: Math.PI / 2 });
      // 두 용사는 엉킴 뒤에 달려든다 — 실루엣 컷에서는 보이지 않는다
      for (const k of ['guard', 'guard2']) { const g = cast.a[k]; if (g) g.root.visible = false; }
      const e = cast.spawn(c, 'esau', 'esau', E.ex - 0.4, E.ez + 0.4, { prop: 'bow' });
      e.root.visible = false;
      // 낮은 기울기 · 확대 2: 노을과 해 원반이 두 실루엣의 상반신 뒤에
      zoomTo(c, 2);
      camAt(c, E.ex - 0.5, 1.05, E.ez + 0.3, 10, 1.0);
    } },
    { wait: 0.8 },
  ], [
    { do: () => sfx(c, stingerOf(S)) },
    { wait: 0.8 },
    { do: () => {
      // 추격(chase_escape)은 에서가 멈춘 자리에서 이어진다
      const e = cast.a.esau;
      const pl = c.player;
      if (e) {
        pl.root.position.set(e.root.position.x, 0, e.root.position.z);
        pl.face(Math.atan2(E.nx - e.root.position.x, E.nz - e.root.position.z) + Math.PI);
      }
      sil.esau = null;
      sil.nimrod = null;
      sil.sky = null;
      clearShotMark();
      closeScene(c, cast);
    } },
  ]);
}
const NIMROD_NAMES = ['nimrod'];

/** 쓰러진 사람: 옆으로 눕힌다 (fallen 자세는 카메라 쪽으로 누워 남쪽 카메라에서는 서 있는 듯 보였다). side = 머리 방향 ±x */
function layDown(a: { root: THREE.Object3D } | undefined, side: number): void {
  if (!a) return;
  pose(a as Parameters<typeof pose>[0], 'stand');
  a.root.rotation.set(0, 0, side * Math.PI / 2);
  a.root.position.y = 0.22;
}

// ─────────────────────────────────────────────────────────────
// 12장 · 장막 · 붉은 죽 — 솥 곁 두 형제(천천히 다가감) → 야곱에게 팬 → 에서 어깨 너머 → 노을을 등진 언덕 위 불 꺼진 장막 원경 → 검은 화면 마지막 줄
// ─────────────────────────────────────────────────────────────
function ch12(c: SceneContext, getPick: GetPick): Step[] {
  const S = spec(12);
  const cast = new SceneCast();
  const K = { px: 0, pz: -0.2, jx: -1.4, jz: 0.5, ex: 1.0, ez: 0.5, dx: 12, dy: 4, dz: -21 };
  const look = track('esau');
  const push = new CamGlide();
  const pan = new CamGlide();
  const zoom = new CamGlide();
  const shot: THREE.Object3D[] = [];
  /** 원경 장막 곁에서 잠시 끈 불빛들과 원래 세기 (장면을 닫을 때 되돌린다) */
  const dimmed: Array<{ light: THREE.Light; was: number }> = [];
  const restoreLights = (): void => {
    for (const d of dimmed) d.light.intensity = d.was;
    dimmed.length = 0;
  };
  // 12장 esau_oath (명세 result.byChoice): 「가볍게 여겼더라」 바로 뒤, 맹세한 방식에 따라 한 줄
  const bc = S.result.byChoice;
  const oathTag = bc ? getPick(bc.choice) : undefined;
  const oath = bc && oathTag ? bc.lines[oathTag] ?? [] : [];
  return weave(S.result.lines, {
    0: [
      // 두 형제에게 천천히 다가간다
      { do: () => push.set((K.jx + K.ex) * 0.5, 1.1, K.jz + 0.6, (K.jx + K.ex) * 0.5, 1.0, K.jz + 0.2).tilt(30, 26).framing(1.2, 1.0) },
      glideStep(c, push, 2.6),
    ],
    1: [...beatSteps(oath), { do: () => {
      // 야곱이 남은 죽을 그릇에 덜어 덮는다 — 카메라가 야곱 쪽으로 옮겨 간다
      pose(cast.a.jacob, 'offer');
      turnTo(cast.a.jacob, K.ex, K.ez);
      sfx(c, 'stew_bowl');
      pan.set((K.jx + K.ex) * 0.5, 1.0, K.jz + 0.2, K.jx + 0.2, 1.0, K.jz + 0.1).tilt(26, 24).framing(1.0, 1.0);
    } }, glideStep(c, pan, 1.8)],
    // 에서가 언덕을 본다 → 노을을 등진 언덕 위 불 꺼진 장막 원경에서 오래 멈춘다 → 마지막 줄은 검은 화면
    2: [
      { do: () => {
        aim(cast, look, K.ex + 1.0, 0, K.ez - 1.4);
        sfx(c, 'footstep_dirt_03');
      } },
      walkStep(c, cast, [look], 1.2),
      { do: () => {
        turnTo(cast.a.esau, K.dx, K.dz);
        emote(cast.a.esau, '...');
        c.audio.stopBgm(1.2);
        // 원경의 장막은 어둡게: 그 곁의 불빛은 끄고, 화면 안의 불은 야곱의 솥 곁 화톳불뿐
        const root = c.stageManager?.stage?.root;
        root?.traverse((o) => {
          const l = o as THREE.Light;
          if (!l.isLight || l.intensity <= 0) return;
          const p = l.getWorldPosition(new THREE.Vector3());
          if (Math.hypot(p.x - K.dx, p.z - K.dz) < 8) { dimmed.push({ light: l, was: l.intensity }); l.intensity = 0; }
        });
        const pot = new THREE.PointLight(0xff8a3a, 1.6, 6);
        pot.name = 'b1_pot_glow';
        pot.position.set(K.px, 0.7, K.pz);
        cast.add(c, pot);
        c.particles?.emit('embers', K.px, 0.5, K.pz, 10);
        const e = cast.a.esau;
        const x = e ? e.root.position.x : K.ex, z = e ? e.root.position.z : K.ez;
        // 에서 어깨 너머 → 언덕 위 불 꺼진 아브라함의 장막 원경 (장막이 화면 위 1/3, 그 뒤로 해 진 하늘)
        camAt(c, x, 1.6, z + 0.6, 26, 1.0);
        // 세로 화면은 위아래로 훨씬 많이 보이므로 초점을 내려 장막을 화면 위 1/3 로 올린다
        const sz = (c.renderer as { size?: { w: number; h: number } }).size;
        const tall = !!sz && sz.h > sz.w;
        zoom.set(x, 1.6, z + 0.6, K.dx, K.dy - 1.2 - (tall ? 2.4 : 0), K.dz + 4.0).tilt(26, tall ? 18 : 12).framing(1.0, tall ? 1.0 : 1.3);
      } },
      glideStep(c, zoom, 3.6),
      { do: () => { if (shot.length > 0) shotMark('ch12_result_tent', shot, TENT_NAMES); } },
      { wait: 5.0 },
      { do: () => sfx(c, stingerOf(S)) },
      { wait: 0.8 },
      { do: () => { clearShotMark(); c.hud.fadeTo(false, 1.0); } },
      { wait: 2.0 },
      // 무음 2초 뒤 희망의 주제 한 소절 (명세 audio.cues: resultEnd)
      { do: () => c.audio.playBgm(cueBgm(S, 'resultEnd') ?? 'bgm_hope_legacy', 2.0) },
    ],
  }, [
    { do: () => {
      ensureStage(c, 'esau_camp');
      openScene(c, cast);
      hideStrays(c, 0, 0, 30); // 도입 연출의 야곱이 둘이 되지 않게
      const cd = c.stageManager?.stage?.esauCampDetails as (NonNullable<NonNullable<typeof c.stageManager>['stage']>['esauCampDetails'] & { distantTentObj?: THREE.Object3D }) | undefined;
      if (cd) {
        const a = cd.anchors;
        Object.assign(K, { px: a.pot.x, pz: a.pot.z, jx: a.jacobSeat.x, jz: a.jacobSeat.z, ex: a.esauSeat.x, ez: a.esauSeat.z, dx: a.distantTent.x, dy: a.distantTentY, dz: a.distantTent.z });
        shot.length = 0;
        if (cd.distantTentObj) shot.push(cd.distantTentObj);
      }
      // 언덕 너머 해 진 하늘 (원경 장막이 검은 실루엣으로 읽히게 — 직교 카메라는 땅 너머 하늘을 못 본다)
      const sky = buildSkyCard({ w: 44, h: 18, sunY: K.dy - 0.6, sunR: 1.4, sunX: -3.0, colors: [0xe08a5a, 0x9a4a5a, 0x2a1c3a], sunColor: 0xffb070 });
      sky.position.set(K.dx, -1.0, K.dz - 5.5);
      cast.add(c, sky);
      cast.spawn(c, 'jacob', 'jacob', K.jx, K.jz, { prop: 'ladle', pose: 'stir_pot' });
      turnTo(cast.a.jacob, K.px, K.pz);
      cast.spawn(c, 'esau', 'esau', K.ex, K.ez);
      turnTo(cast.a.esau, K.jx, K.jz);
      camAt(c, (K.jx + K.ex) * 0.5, 1.1, K.jz + 0.6, 30, 1.2);
    } },
    { wait: 0.8 },
  ], [
    { wait: 1.6 },
    { do: () => { restoreLights(); c.hud.fadeTo(true, 1.0); closeScene(c, cast); } },
  ]);
}
const TENT_NAMES = ['dark_tent'];

const BUILDERS: Array<(c: SceneContext, getPick: GetPick) => Step[]> = [ch0, ch1, ch2, ch3, ch4, ch5, ch6, ch7, ch8, ch9, ch10, ch11, ch12];

/**
 * 1권 chapter 장(0~12)의 결과 장면. 명세 result.lines 를 모두 순서대로 읽히고, 그 장에서 회수되는 선택(getPick)의 갈래 대사를 끼운다.
 * 없는 장 번호면 빈 배열.
 */
/** 2장 니므롯의 선언 (명세 throne_arrive 의 「…태양이다」 줄, 한·영 — 영어 본문의 「the sun」으로 찾는다) — 그 줄이 뜨는 순간 해 연출 */
let sunLines: string[] | null = null;
function isSunLine(text: string): boolean {
  if (!sunLines) {
    sunLines = [];
    for (const it of spec(2).interactions) for (const b of it.lines) if (/\bthe sun\b/i.test(b.en ?? '')) { sunLines.push(b.text); if (b.en) sunLines.push(b.en); }
  }
  for (let i = 0; i < sunLines.length; i++) if (sunLines[i] === text) return true;
  return false;
}
/**
 * 줄 단위 연출 신호 (장 흐름이 hud.onLineShown 에서 부른다 — 자막·대사창이 바뀔 때 한 번):
 * 2장 「오늘부터 나는 태양이다」 = 왕좌 뒤 금빛 해가 떠오르고 니므롯 위로 빛이 쏟아진다 (정지 원경이 아니게)
 */
export function onBook1Line(c: SceneContext, chapter: number, text: string): void {
  if (chapter !== 2 || !isSunLine(text)) return;
  const pd = c.stageManager?.stage?.palaceDetails;
  pd?.sunBurst?.(4.8);
  c.hud.flash({ r: 1, g: 0.85, b: 0.4, a: 0.45 }, 0.9);
  sfx(c, 'fire_burst');
  if (pd) {
    c.particles?.emit('glory_sparkles', pd.thronePos.x, pd.thronePos.y + 1.2, pd.thronePos.z, 40);
    c.renderer.shake(0.08, 0.3);
  }
}

export function createBook1ResultSteps(chapter: number, c: SceneContext, getPick: GetPick): Step[] {
  const make = BUILDERS[chapter];
  return make ? make(c, getPick) : [];
}

/** 결과 뒤 놀이(11장 추격)가 끝난 다음 읽힐 맺음 대사 (result.endLines, 없으면 빈 배열) */
export function createBook1ResultEndSteps(chapter: number, c: SceneContext): Step[] {
  const end = getChapterSpec(chapter)?.result.endLines;
  if (!end?.length) return [];
  return [
    { do: () => { c.hud.cinematicTitle = null; c.audio.playSfx('footstep_dirt_01'); } },
    { wait: 0.4 },
    ...beatSteps(end),
  ];
}
