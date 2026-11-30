import * as THREE from 'three';
import { afterCutsceneEnds, type Step } from '../../cutscene/cutscene';
import { Camel } from '../../../entities/animals';
import { getChapterSpec, type Beat, type ChapterSpec } from '../../../data/chapterSpec/schema';
import { beatStep, beatSteps } from '../frame/chapterEntry';
import { createFrameTransition } from '../frame/frameTransition';
import { setChapterTimeOfDay } from '../../../game/atmosphere';
import type { SceneContext } from './book1Scenes';
import {
  SceneCast, CamGlide, camAt, closeScene, cutRoof, emote, zoomTo, ensureStage, glideStep, openScene, pose, track, aim, turnTo, walkStep, weave, p3, setP3,
} from './sceneKit';
import {
  CARVED_IDOL_INDEX, buildSilhouette, dropBurnedCords, dropGarment, eyeDepthOf, figurineOf, fireFlare, keepsakeOf, markIdol, optionIndex, placeKeepsake, wearHideCloak,
  setBabelTower, setWallShadow, setWallShadowGrowth, spawnFigurine, toppleFigurine,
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
        zoomTo(c, 2);
        cam.set(T.fx, 0.5, T.fz, T.tx - 0.1, 1.35, -2.2).tilt(40, 12).framing(2.0, 1.2);
      } },
      { animate: 1.8, frame: (p: number) => { cam.apply(c, p * p * (3 - 2 * p)); setWallShadowGrowth(c, p); } },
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
      sfx(c, 'foley_cloth_rustle');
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
      { do: () => { pan.set(T.tx - 0.15, 0.75, T.tz + 0.05, (T.tx + T.hx) * 0.5 + 0.4, 0.7, (T.tz + T.hz) * 0.5 + 0.3).tilt(32, 34).framing(1.1, 1.8); } },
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
  return weave(S.result.lines, {
    // 결과 대사: 0 니므롯이 데라에게 형상을 명함 · 1 데라의 대답
    0: [
      { do: () => {
        pose(cast.a.nimrod, 'command');
        sfx(c, 'crowd_cheer');
      } },
      { do: () => toTerah.set(P.thX, P.thY + 1.4, P.thZ, P.dX - 1.3, 1.2, P.dZ + 0.6).tilt(26, 32) },
      glideStep(c, toTerah, 1.3),
    ],
    1: [{ do: () => {
      pose(cast.a.terah, 'kneel');
      sfx(c, 'war_drum_stinger');
      c.renderer.shake(0.12, 0.3);
    } }],
    2: [
      { do: () => toAbram.set(P.dX - 1.3, 1.2, P.dZ + 0.6, P.dX + 1.3, 1.1, P.dZ + 1.6).tilt(32, 34) },
      glideStep(c, toAbram, 1.1),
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
      cast.spawn(c, 'g1', 'guard', P.thX - 2.6, P.thZ + 2.6, { face: 0, prop: 'spear' });
      cast.spawn(c, 'g2', 'guard', P.thX + 2.6, P.thZ + 2.6, { face: 0, prop: 'spear' });
      cast.spawn(c, 'terah', 'terah', P.dX - 1.3, P.dZ + 0.6, { face: Math.PI });
      cast.spawn(c, 'abram', 'abram_young', P.dX + 1.3, P.dZ + 1.6, { face: Math.PI, prop: 'wood', pose: 'carry_wood' });
      camAt(c, P.thX, P.thY + 1.4, P.thZ, 26, 1.1);
    } },
    { wait: 0.6 },
  ], [
    { do: () => sfx(c, stingerOf(S)) },
    { wait: 1.4 },
    { do: () => closeScene(c, cast) },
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
      cast.spawn(c, 'abram', 'abram_young', I.x + 0.2, I.z + 0.9, { face: Math.PI, pose: 'offer' });
      cast.spawn(c, 'terah', 'terah', I.x + 3.4, I.z + 2.6);
      turnTo(cast.a.terah, I.x, I.z + 1);
      sfx(c, 'foley_jar_place');
      // 선반의 신상 얼굴 클로즈 (지붕을 걷어 위에서 들여다본다)
      camAt(c, I.x, I.y + 0.5, I.z + 0.3, 46, 1.0);
    } },
    { wait: 0.8 },
    { do: () => {
      // 신상을 올려놓고 돌아선다 (선반 삐걱)
      pose(cast.a.abram, 'stand');
      turnTo(cast.a.abram, I.x + 3.4, I.z + 2.6);
      sfx(c, 'wood_chest_close');
      aim(cast, terahWalk, I.x + 1.4, 0, I.z + 1.5);
      // → 선반·큰 신상·두 사람이 한 화면에 드는 투샷
      pull.set(I.x, I.y + 0.5, I.z + 0.3, I.x + 1.6, 1.0, I.z + 1.0).tilt(46, 40).framing(1.0, 1.0);
    } },
    walkStep(c, cast, [terahWalk], 1.6, pull),
    { do: () => {
      // 데라가 끌을 내려놓는다
      turnTo(cast.a.terah, I.x + 0.2, I.z + 0.9);
      sfx(c, 'foley_jar_place');
    } },
  ], [
    { do: () => sfx(c, stingerOf(S)) },
    { wait: 1.2 },
    { do: () => closeScene(c, cast) },
  ]);
}

// ─────────────────────────────────────────────────────────────
// 4장 · 첫 부르심 — 지붕 위 빛기둥, 금빛 말씀 (녹음 없음)
// ─────────────────────────────────────────────────────────────
function ch4(c: SceneContext): Step[] {
  const S = spec(4);
  const cast = new SceneCast();
  const R = p3(0, 3.7, -7);
  const up = new CamGlide();
  const down = new CamGlide();
  return weave(S.result.lines, {
    0: [
      { do: () => {
        // 부르심의 곡은 빛기둥에서만 (명세 audio.cues: result → bgm_divine_call; 바라보기까지는 밤 환경음만)
        c.audio.playBgm(cueBgm(S, 'result') ?? 'bgm_divine_call', 2.5);
        c.beam?.at(R.x, R.z);
        sfx(c, 'fx_divine_presence');
        c.particles?.emit('glory_sparkles', R.x, R.y + 0.6, R.z, 32);
        c.particles?.emit('divine_beam_motes', R.x, R.y + 4, R.z, 24);
        // 아브람에서 하늘로 틸트업
        up.set(R.x, R.y + 0.8, R.z + 0.4, R.x, R.y + 3.5, R.z).tilt(26, 8).framing(1.0, 1.3);
      } },
      { animate: 1.6, frame: (p: number) => {
        up.apply(c, p * p * (3 - 2 * p));
        if (c.beam) c.beam.strength = p;
      } },
    ],
    1: [{ do: () => {
      pose(cast.a.abram, 'kneel');
      sfx(c, 'foley_cloth_rustle');
    } }],
  }, [
    { do: () => {
      ensureStage(c, 'ur_workshop');
      openScene(c, cast);
      const ur = c.stageManager?.stage?.urDetails;
      if (ur) setP3(R, ur.rooftopSpot.x, ur.rooftopSpot.y, ur.rooftopSpot.z);
      cast.spawn(c, 'abram', 'abram_young', R.x, R.z + 0.4, { y: R.y, face: Math.PI });
      if (c.beam) c.beam.strength = 0;
      camAt(c, R.x, R.y + 0.8, R.z + 0.4, 26, 1.0);
    } },
    { wait: 1.0 },
  ], [
    // 무릎 꿇었다가 고개를 든다, 카메라는 천천히 내려온다
    { do: () => {
      pose(cast.a.abram, 'faint_hunger');
      down.set(R.x, R.y + 3.5, R.z, R.x, R.y + 0.8, R.z + 0.4).tilt(8, 26).framing(1.3, 1.0);
    } },
    glideStep(c, down, 2.2),
    { do: () => sfx(c, stingerOf(S)) },
    { animate: 1.2, frame: (p: number) => { if (c.beam) c.beam.strength = 1 - p; } },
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
const M_ABRAM = { dx: 1.2, dz: 1.7 };
const M_TERAH = { dx: -0.6, dz: 3.0 };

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

function ch5(c: SceneContext, getPick: GetPick): Step[] {
  const S = spec(5);
  const cast = new SceneCast();
  const L = p3(0, 0, -9.2);
  const grab = track('terah');
  const two = new CamGlide();
  return weave(S.result.lines, {
    0: [{ do: () => { pose(cast.a.terah, 'point_accuse'); emote(cast.a.terah, 'anger'); sfx(c, 'footstep_stone_01'); } }],
    // 데라가 두려움에 아들의 손목을 붙잡는다 (마지막 줄 뒤)
    1: [
      { do: () => {
        aim(cast, grab, L.x + M_ABRAM.dx - 0.5, 0, L.z + M_ABRAM.dz + 0.5);
        two.set(L.x - 0.6, 1.1, L.z + 1.2, L.x + 0.2, 1.1, L.z + 1.6).tilt(40, 34).framing(1.05, 1.0);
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
      // 선반(왼쪽)·도끼를 쥔 큰 신상(가운데 뒤)·두 사람이 한 화면
      camAt(c, L.x - 0.6, 1.1, L.z + 1.2, 40, 1.05);
    } },
    { wait: 0.6 },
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
        turnTo(cast.a.nimrod, P.dX - 1.4, P.dZ + 0.4);
        push.set(P.thX, 1.8, (P.thZ + P.dZ) * 0.5, P.thX, P.thY + 1.5, P.thZ + 0.4).tilt(30, 22).framing(1.4, 1.0);
      } },
      glideStep(c, push, 2.6),
      { do: () => emote(cast.a.nimrod, 'anger') },
    ],
    1: [{ do: () => { sfx(c, 'crowd_murmur'); c.renderer.shake(0.1, 0.3); } }],
    // 옥으로 끌려 나가는 아브람 (마지막 줄 뒤)
    2: [
      { do: () => {
        // 호위병 둘이 아브람의 양팔을 잡는다
        aim(cast, seize1, P.dX - 0.6, 0, P.dZ + 0.3);
        aim(cast, seize2, P.dX + 0.6, 0, P.dZ + 0.3);
        sfx(c, stingerOf(S));
        camAt(c, P.dX, 1.2, P.dZ + 1.0, 30, 1.15);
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
      cast.spawn(c, 'abram', 'abram_young', P.dX, P.dZ, { face: Math.PI });
      cast.spawn(c, 'terah', 'terah', P.dX - 1.4, P.dZ + 0.4, { face: Math.PI });
      cast.spawn(c, 'g1', 'guard', P.dX - 1.8, P.dZ + 2.6, { face: Math.PI, prop: 'spear' });
      cast.spawn(c, 'g2', 'guard', P.dX + 1.8, P.dZ + 2.6, { face: Math.PI, prop: 'spear' });
      camAt(c, P.thX, 1.8, (P.thZ + P.dZ) * 0.5, 30, 1.4);
    } },
    { wait: 0.6 },
  ], [
    { wait: 1.2 },
    { do: () => closeScene(c, cast) },
  ]);
}

// ─────────────────────────────────────────────────────────────
// 7장 · 풀무불 — 던져짐, 사흘, 결박만 탄 채 걸어 나옴, 하란의 죽음은 데라의 얼굴로
// ─────────────────────────────────────────────────────────────
function ch7(c: SceneContext, getPick: GetPick): Step[] {
  const S = spec(7);
  const cast = new SceneCast();
  const F = { px: 0, py: 0.6, pz: -3.5, rx: 3.4, ry: 2.4, rz: -3.5, sx: 0, sy: 4.4, sz: -11.4, vx: -9.2, vy: 1.2, vz: 0.5 };
  /** 관람 테라스의 가족 자리 (무대 furnace.ts family — 없으면 데라 자리에서 떨어뜨린 옛 배치) */
  const FAM = {
    terah: p3(-9.3, 1.2, 0.6), haran: p3(-10.6, 1.2, -1.5), sarai: p3(-10.3, 1.2, 2.9), lot: p3(-10.8, 1.2, 4.3),
    oldman: p3(-10.9, 1.2, -3.0), guard: p3(-9.4, 1.2, -3.0),
  };
  const customerTag = getPick('customer_answer');
  const oldMan = payoffBeats('customer_answer', 7, customerTag);
  /** 「나이를 물음」 갈래: 기적 뒤 노인이 품의 신상을 발치에 내려놓는다 (자막 없이 동작으로) */
  const oldManDrops = optionIndex('customer_answer', customerTag) === 0;

  const throwA = track('abram');
  const throw1 = track('exec1');
  const throw2 = track('exec2');
  const toPit = new CamGlide();
  const pace = new Float64Array(1);
  const walkOut = track('abram');
  const outCam = new CamGlide();
  const back = track('nimrod');
  const step = track('terah');
  const drag1 = track('haran');
  const drag2 = track('g3');
  const dragCam = new CamGlide();
  /**
   * 데라 단독 샷: 머리부터 발까지 들어오는 미디엄 샷 (확대 2 · 화각 1.0 → 데라가 화면 높이 1/3 이상, 얼굴이 카메라 쪽).
   * 곁의 식구·경비는 비키고, 데라는 테라스 난간 앞 빈자리(남쪽이 비어 있는 곳)로 옮겨 앞을 가리는 것이 없게 한다
   */
  const terahAlone = (): void => {
    const t = cast.a.terah;
    if (!t) return;
    for (const k of ['sarai', 'lot', 'oldman', 'g3', 'haran']) { const a = cast.a[k]; if (a) a.root.visible = false; }
    // 테라스 동쪽 끝의 계단 기둥이 데라 앞(카메라 쪽)을 가렸다 → 가족석 서쪽 빈자리로 물러선다
    t.root.position.set(FAM.terah.x - 0.5, FAM.terah.y, FAM.terah.z + 0.3);
    zoomTo(c, 2);
    camAt(c, t.root.position.x, F.vy + 0.95, t.root.position.z, 18, 1.0);
  };

  // 3장 손님(customer_answer) 회수: 던지기 전, 군중 속 노인의 한 줄 — 하란으로 치닫는 흐름을 끊지 않는다
  const oldManSteps: Step[] = [];
  if (oldMan.length > 0) {
    oldManSteps.push({ do: () => {
      const o = cast.a.oldman;
      // 군중 속 노인 한 사람 (2배 근접, 얼굴이 카메라 쪽)
      zoomTo(c, 2);
      if (o) { turnTo(o, o.root.position.x + 2, o.root.position.z + 5); camAt(c, o.root.position.x + 0.2, F.vy + 1.5, o.root.position.z, 30, 1.0); }
      emote(o, '...');
      sfx(c, 'crowd_murmur');
    } });
    for (const b of oldMan) oldManSteps.push(beatStep(b));
  }

  return weave(S.result.lines, {
    0: [
      ...oldManSteps,
      { do: () => {
        // 가마 위 경사로의 아브람을 2배 근접으로 — 던져지는 동안 화면 가운데에 머문다
        zoomTo(c, 2);
        camAt(c, F.rx - 0.2, F.ry + 0.9, F.rz, 34, 1.0);
        aim(cast, throwA, F.px, F.py, F.pz);
        aim(cast, throw1, F.px + 1.4, F.ry, F.pz + 0.6);
        aim(cast, throw2, F.px + 1.4, F.ry, F.pz - 0.6);
        toPit.set(F.rx - 0.2, F.ry + 0.9, F.rz, F.px, F.py + 0.9, F.pz).tilt(34, 42).framing(1.0, 1.0);
      } },
      walkStep(c, cast, [throwA, throw1, throw2], 1.3, toPit, null),
      { do: () => {
        // 화면이 잠깐 하얗게 타고(짧게 — 자막이 뜰 때는 걷혀 있다), 던진 자들이 불길에 쓰러진다.
        // 아브람은 불 한가운데 결박된 채 화면 가운데에 남는다 (가마 입구 앞에서 1.0 위를 잡아 머리가 잘리지 않게)
        c.hud.flash({ r: 1, g: 0.92, b: 0.8, a: 0.75 }, 0.45);
        sfx(c, 'fire_burst');
        sfx(c, 'body_fall');
        c.particles?.emit('inferno_flame', F.px, 1.6, F.pz - 0.4, 30);
        c.particles?.emit('furnace_smoke', F.px, 5.5, F.pz - 2.5, 18);
        pose(cast.a.exec1, 'fallen');
        pose(cast.a.exec2, 'fallen');
        pose(cast.a.abram, 'bound');
        camAt(c, F.px, F.py + 1.3, F.pz, 26, 1.0);
        c.renderer.shake(0.35, 0.5);
      } },
      { wait: 0.6 },
    ],
    1: [
      // 사흘: 하늘빛 3단 디졸브 — 자막 대신 바람과 잦아드는 불 소리. 카메라는 불 속(가마 한가운데)을 내려다본다
      { do: () => {
        const ab0 = cast.a.abram;
        if (ab0) ab0.root.visible = false; // 사흘 디졸브 동안은 불 속에 보이지 않다가 그림자로 다시 걷는다
        camAt(c, F.px, F.py + 0.9, F.pz, 42, 1.0);
        c.hud.flash({ r: 0.08, g: 0.1, b: 0.25, a: 0.9 }, 0.8);
        c.audio.playAmbience('amb_fire_aftermath', 2.0);
        sfx(c, 'bush_rustle');
      } },
      { wait: 0.7 },
      { do: () => { c.hud.flash({ r: 0.9, g: 0.55, b: 0.35, a: 0.8 }, 0.8); sfx(c, 'bush_rustle'); } },
      { wait: 0.7 },
      { do: () => c.hud.flash({ r: 0.75, g: 0.85, b: 0.95, a: 0.8 }, 0.8) },
      { wait: 0.6 },
      { do: () => {
        const ab = cast.a.abram;
        if (ab) { ab.root.visible = true; ab.root.position.set(F.px - 0.5, F.py, F.pz); }
        pose(ab, 'bound');
        sfx(c, 'fire_protection');
      } },
      { animate: 2.0, frame: (p: number) => {
        // 불 속 그림자 하나가 천천히 오간다 (화면 가운데 ±1)
        const ab = cast.a.abram;
        if (!ab) return;
        const dt = Math.max(0, (p - pace[0]) * 2.0);
        pace[0] = p >= 1 ? 0 : p;
        const x = F.px - 0.5 + Math.sin(p * Math.PI) * 1.0;
        ab.face(p < 0.5 ? Math.PI / 2 : -Math.PI / 2);
        if (p < 1) ab.updateAnimation(dt, true);
        ab.root.position.set(x, F.py, F.pz);
        if (p < 1 && Math.random() < 0.25 && c.particles) c.particles.emit('inferno_flame', F.px, 1.2, F.pz, 3);
      } },
      { do: () => {
        aim(cast, walkOut, F.px, 0, F.pz + 2.7);
        // 걸어 나오는 아브람을 따라 카메라도 가마 입구 앞으로 (늘 화면 가운데)
        outCam.set(F.px, F.py + 0.9, F.pz, F.px, 1.0, F.pz + 2.6).tilt(42, 30).framing(1.0, 1.0);
      } },
      walkStep(c, cast, [walkOut], 2.2, outCam, null),
      { do: () => {
        // 결박만 타서 끊어져 땅에 떨어진다 (시그니처 소품)
        pose(cast.a.abram, 'stand');
        dropBurnedCords(c, F.px + 0.35, 0, F.pz + 2.95);
        c.particles?.emit('dissolve_sparks', F.px, 0.8, F.pz + 2.7, 18);
        sfx(c, 'foley_cloth_rustle');
        camAt(c, F.px + 0.2, 0.5, F.pz + 2.9, 46, 1.0);
      } },
    ],
    2: [
      { do: () => zoomTo(c, 1) },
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
        camAt(c, F.sx, F.sy + 1.3, F.sz + 0.4, 24, 1.0);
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
      camAt(c, F.sx, F.sy + 1.3, F.sz + 0.4, 24, 1.0);
    } }],
    4: [
      { do: () => {
        // 데라가 난간 앞으로 한 걸음 — 가족석 한가운데, 곁의 식구와 떨어져 선다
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
        aim(cast, drag1, F.px - 2.0, 0, F.pz + 2.2);
        aim(cast, drag2, F.px - 2.6, 0, F.pz + 2.4);
        dragCam.set(FAM.haran.x + 0.6, F.vy + 1.1, FAM.haran.z, F.px - 2.2, 1.1, F.pz + 2.3).tilt(28, 30).framing(1.0, 1.0);
      } },
      walkStep(c, cast, [drag1, drag2], 2.0, dragCam),
      { do: () => {
        emote(cast.a.haran, '...');
        turnTo(cast.a.haran, F.px, F.pz + 2.7);
      } },
    ],
    6: [{ do: () => turnTo(cast.a.haran, F.sx, F.sz) }],
    // 여기서부터 카메라는 불길 쪽을 보지 않고 데라 한 사람의 얼굴에 머문다 (단독 샷)
    7: [{ do: terahAlone }, { do: () => {
      const h = cast.a.haran, g = cast.a.g3;
      if (h) h.root.visible = false;
      if (g) g.root.visible = false;
      // 아브람 때의 fire_burst 와 다른 소리 — 화면 밖에서 불이 확 붙는 소리만
      sfx(c, 'fire_ignite');
      // 불 쪽으로 손을 뻗는다 (움츠림은 팔이 얼굴을 가렸다 — 얼굴이 읽혀야 하는 단독 샷)
      pose(cast.a.terah, 'offer');
      // 얼굴이 카메라를 향하게 (불은 화면 밖 오른쪽) — 데라의 얼굴만 본다
      const t = cast.a.terah;
      if (t) turnTo(t, t.root.position.x + 2.5, t.root.position.z + 5);
    } }],
    // 데라는 불 앞에 무릎 꿇은 채 — 서술 대신 3초 정적이 말한다
    8: [{ do: () => {
      sfx(c, stingerOf(S));
      pose(cast.a.terah, 'kneel');
      emote(cast.a.terah, '...', 3);
      const t = cast.a.terah;
      if (t) {
        turnTo(t, t.root.position.x + 1.0, t.root.position.z + 5);
        // 무릎 꿇은 데라: 같은 미디엄 샷에서 조금 내려다본다 (확대 2 유지)
        camAt(c, t.root.position.x, F.vy + 0.7, t.root.position.z, 24, 1.0);
      }
    } }],
  }, [
    { do: () => {
      ensureStage(c, 'ur_furnace');
      openScene(c, cast);
      const fd = c.stageManager?.stage?.furnaceDetails;
      if (fd) {
        fd.garden.hide(); // 장미 동산은 쓰지 않는다
        const f = fd.furnace;
        Object.assign(F, {
          px: f.pitPos.x, py: f.pitPos.y, pz: f.pitPos.z, rx: f.rampPos.x, ry: f.rampPos.y, rz: f.rampPos.z,
          sx: fd.throne.seatPos.x, sy: fd.throne.seatPos.y, sz: fd.throne.seatPos.z,
          vx: fd.spectatorSpot.x, vy: fd.spectatorSpot.y, vz: fd.spectatorSpot.z,
        });
        const fam = (fd as { family?: Record<keyof typeof FAM, { x: number; y: number; z: number }> }).family;
        if (fam) for (const k of Object.keys(FAM) as Array<keyof typeof FAM>) if (fam[k]) setP3(FAM[k], fam[k].x, fam[k].y, fam[k].z);
      } else {
        // 무대 세부가 없으면(테스트 대역) 데라 자리 둘레로
        setP3(FAM.terah, F.vx, F.vy, F.vz);
      }
      c.audio.playBgm('bgm_judgment_fire');
      c.audio.playAmbience('amb_furnace');
      wearHideCloak(cast.spawn(c, 'nimrod', 'nimrod', F.sx, F.sz, { y: F.sy, face: 0, prop: 'scepter', pose: 'command' }));
      cast.spawn(c, 'g1', 'guard', F.sx - 2.0, F.sz + 0.9, { y: F.sy, face: 0, prop: 'spear' });
      cast.spawn(c, 'g2', 'guard', F.sx + 2.0, F.sz + 0.9, { y: F.sy, face: 0, prop: 'spear' });
      cast.spawn(c, 'abram', 'abram_young', F.rx, F.rz, { y: F.ry, face: -Math.PI / 2, pose: 'bound' });
      cast.spawn(c, 'exec1', 'guard', F.rx + 0.8, F.rz + 0.6, { y: F.ry, face: -Math.PI / 2, prop: 'spear' });
      cast.spawn(c, 'exec2', 'guard', F.rx + 0.8, F.rz - 0.6, { y: F.ry, face: -Math.PI / 2 });
      const face = Math.PI * 0.4;
      cast.spawn(c, 'terah', 'terah', FAM.terah.x, FAM.terah.z, { y: FAM.terah.y, face, pose: 'pray' });
      cast.spawn(c, 'haran', 'haran', FAM.haran.x, FAM.haran.z, { y: FAM.haran.y, face });
      cast.spawn(c, 'sarai', 'sarai', FAM.sarai.x, FAM.sarai.z, { y: FAM.sarai.y, face, pose: 'pray' });
      cast.spawn(c, 'lot', 'lot_young', FAM.lot.x, FAM.lot.z, { y: FAM.lot.y, face, pose: 'kneel' });
      cast.spawn(c, 'g3', 'guard', FAM.guard.x, FAM.guard.z, { y: FAM.guard.y, face: Math.PI / 2, prop: 'spear' });
      if (oldMan.length > 0) cast.spawn(c, 'oldman', 'stranger', FAM.oldman.x, FAM.oldman.z, { y: FAM.oldman.y, face });
      camAt(c, F.rx - 0.2, F.ry + 0.9, F.rz, 30, 1.0);
    } },
    { wait: 0.8 },
  ], [
    // 데라의 마지막 줄 뒤 3초 정적
    { do: () => c.audio.stopBgm(1.5) },
    { wait: 3.0 },
    { do: () => { zoomTo(c, 1); closeScene(c, cast); } },
  ]);
}

// ─────────────────────────────────────────────────────────────
// 8장 · 밤중의 탈출 — 동문을 나서는 행렬, 별빛 길로 크레인 업
// ─────────────────────────────────────────────────────────────
function ch8(c: SceneContext): Step[] {
  const S = spec(8);
  const cast = new SceneCast();
  const G = p3(31.5, 0, 3.0);
  const tracks = [track('terah'), track('sarai'), track('lot'), track('abram')];
  const crane = new CamGlide();
  const camel = { obj: null as Camel | null, x0: 0 };
  const camelWalk = (p: number): void => {
    const m = camel.obj;
    if (m) m.root.position.x = camel.x0 + 6.0 * p;
  };
  // 결과 대사: 0 데라의 말(빗장은 장면이 보여 준다) · 1 성경 서술 · 2 맺음
  return weave(S.result.lines, {
    0: [{ do: () => {
      // 데라가 돌아서서 식구들을 본다
      pose(cast.a.terah, 'stand');
      turnTo(cast.a.terah, G.x - 4.4, G.z);
      emote(cast.a.terah, '...');
    } }],
    1: [
      { do: () => {
        aim(cast, tracks[0], G.x + 5.0, 0, G.z);
        aim(cast, tracks[1], G.x + 3.4, 0, G.z + 0.5);
        aim(cast, tracks[2], G.x + 3.4, 0, G.z - 0.3);
        aim(cast, tracks[3], G.x + 1.6, 0, G.z);
        camel.x0 = camel.obj ? camel.obj.root.position.x : 0;
        sfx(c, 'camel_footstep');
        sfx(c, 'camel_bells');
        // 성문 안쪽 행렬 → 문을 지나 성문 밖 별빛 길로 (문 기둥과 행렬이 끝까지 가운데 60%)
        crane.set(G.x - 2.4, 1.0, G.z + 0.3, G.x + 1.8, 1.3, G.z + 0.2).tilt(32, 22).framing(1.6, 2.0);
        // 달빛 보조광·등불 풀이 행렬을 따라가게 (숨긴) 주인공을 문 밖 쪽으로
        c.player.root.position.set(G.x + 1.5, 0, G.z + 0.8);
      } },
      walkStep(c, cast, tracks, 3.4, crane, 'stand', camelWalk),
    ],
  }, [
    { do: () => {
      ensureStage(c, 'ur_workshop');
      openScene(c, cast);
      const ur = c.stageManager?.stage?.urDetails;
      if (ur) setP3(G, ur.anchors.eastGate.x, 0, ur.anchors.eastGate.z);
      // 문 남쪽(카메라 쪽) 6 m 기둥·성벽이 행렬을 가렸다 → 장면 동안 걷어 낸다
      if (ur?.setGateCut) { ur.setGateCut(true); afterCutsceneEnds(() => ur.setGateCut(false)); }
      // (숨긴) 주인공을 문 안쪽으로 옮겨 둔다: 밤 등불 풀·달빛 보조광이 주인공 둘레를 비추므로 문 횃불이 행렬을 비춘다
      c.player.root.position.set(G.x - 2.0, 0, G.z + 0.8);
      cast.spawn(c, 'terah', 'terah', G.x - 0.9, G.z, { face: Math.PI / 2, pose: 'offer' });
      cast.spawn(c, 'sarai', 'sarai', G.x - 2.6, G.z + 0.5, { face: Math.PI / 2 });
      cast.spawn(c, 'lot', 'lot_young', G.x - 2.6, G.z - 0.3, { face: Math.PI / 2 });
      cast.spawn(c, 'abram', 'abram_young', G.x - 4.4, G.z, { face: Math.PI / 2 });
      const m = new Camel(G.x - 5.8, G.z);
      m.root.rotation.y = Math.PI / 2;
      cast.add(c, m.root);
      camel.obj = m;
      // 데라가 빗장을 벗긴다 — 숨죽인 긴장(bgm_tension)에서 길의 곡으로 (명세 audio.cues)
      sfx(c, 'foley_cloth_rustle');
      c.audio.playBgm(cueBgm(S, 'result') ?? 'bgm_nomad_journey', 2.0);
      // 문 기둥과 행렬이 가운데 60% 에 (확대 2 · 화각 1.6 = 보이는 폭 0.8)
      zoomTo(c, 2);
      camAt(c, G.x - 2.4, 1.0, G.z + 0.3, 32, 1.6);
    } },
    { wait: 0.8 },
  ], [
    { do: () => sfx(c, stingerOf(S)) },
    { wait: 1.4 },
    { do: () => { camel.obj = null; closeScene(c, cast); } },
  ]);
}

// ─────────────────────────────────────────────────────────────
// 9장 · 하란 — 돌무지 위로 해가 뜨고, 일행이 언덕을 내려간다
// ─────────────────────────────────────────────────────────────
function ch9(c: SceneContext, getPick: GetPick): Step[] {
  const S = spec(9);
  const cast = new SceneCast();
  const H = { gx: 13.0, gz: -0.2, tx: -3.2, tz: 7.8, ex: 0, ez: -10.2 };
  const tracks = [track('abram'), track('sarai'), track('lot')];
  const pull = new CamGlide();
  return weave(S.result.lines, {}, [
    { do: () => {
      ensureStage(c, 'haran');
      openScene(c, cast);
      const hd = c.stageManager?.stage?.haranDetails;
      if (hd) Object.assign(H, { gx: hd.anchors.grave.x, gz: hd.anchors.grave.z, tx: hd.anchors.terahTent.x, tz: hd.anchors.terahTent.z, ex: hd.anchors.entrance.x, ez: hd.anchors.entrance.z });
      // 해가 뜬다
      c.hud.flash({ r: 1, g: 0.78, b: 0.5, a: 0.7 }, 1.8);
      placeKeepsake(c, keepsakeOf(getPick('pack_keepsake')), H.gx - 1.1, H.gz + 0.9, 0.42);
      cast.spawn(c, 'abram', 'abram', H.gx - 0.6, H.gz + 1.6, { y: 0.3, face: Math.PI, pose: 'kneel' });
      cast.spawn(c, 'sarai', 'sarai', H.tx + 1.2, H.tz - 2.0, { pose: 'carry_wood', prop: 'wood' });
      cast.spawn(c, 'lot', 'lot', H.tx + 2.2, H.tz - 2.4, { pose: 'carry_wood' });
      sfx(c, 'burial_earth');
      camAt(c, H.gx, 0.9, H.gz + 0.6, 36, 1.0);
    } },
    { wait: 1.2 },
    { do: () => {
      // 지팡이를 짚고 일어선다
      const ab = cast.a.abram;
      ab?.attachProp('staff');
      pose(ab, 'stand');
      turnTo(ab, H.ex, H.ez);
      sfx(c, 'camel_call');
    } },
    { wait: 0.6 },
    { do: () => {
      const mx = (H.gx + H.ex) * 0.5, mz = (H.gz + H.ez) * 0.5;
      aim(cast, tracks[0], mx + 1.5, 0, mz + 1.0);
      aim(cast, tracks[1], mx - 0.2, 0, mz + 0.4);
      aim(cast, tracks[2], mx + 0.6, 0, mz - 0.4);
      sfx(c, 'travel_caravan');
      // 돌무지 클로즈 → 언덕 아래로 떠나는 일행까지 길게 물러남
      pull.set(H.gx, 0.9, H.gz + 0.6, (H.gx + mx) * 0.5, 1.2, (H.gz + mz) * 0.5 + 1.0).tilt(36, 26).framing(1.0, 2.2);
    } },
    walkStep(c, cast, tracks, 4.2, pull),
  ], [
    { do: () => sfx(c, stingerOf(S)) },
    { wait: 1.4 },
    { do: () => closeScene(c, cast) },
  ]);
}

/**
 * 9장 · 데라의 죽음 (상호작용 terah_death) — 장막 차양 아래 누운 데라, 무릎 꿇고 손을 잡은 아브람.
 * 카메라는 두 사람에게 바짝 붙었다가 천천히 물러나고, 마지막 줄에서 언덕(묻을 자리)을 본다.
 * 자막은 명세 9장 terah_death 의 대사 그대로. 슬픔의 곡(bgm_lament)은 여기서부터 (명세 audio.cues).
 * 9장 장 논리(ch09.ts)가 r.playLines(death.lines) 대신 이 단계를 재생한다. pack_keepsake 회수는 돌무지를 다 쌓은 뒤(무덤 곁)에 그대로 둔다.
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
      { do: () => {
        // 손을 잡은 채 숨이 멎는다
        sfx(c, 'sting_grief');
        c.hud.flash({ r: 0.05, g: 0.04, b: 0.06, a: 0.55 }, 1.2);
        emote(cast.a.abram, '...', 3);
        pose(cast.a.sarai, 'kneel');
        pull.set(H.x + 0.4, 0.6, H.z + 0.2, H.x + 0.8, 1.0, H.z + 1.4).tilt(40, 30).framing(0.75, 1.5);
      } },
      glideStep(c, pull, 2.8),
    ],
    2: [
      { do: () => {
        // 아브람이 일어나 묻을 언덕 쪽을 본다
        pose(cast.a.abram, 'stand');
        turnTo(cast.a.abram, H.hx, H.hz);
        sfx(c, 'burial_earth');
        toHill.set(H.x + 0.8, 1.0, H.z + 1.4, (H.x + H.hx) * 0.5, 1.4, (H.z + H.hz) * 0.5).tilt(30, 24).framing(1.5, 2.0);
      } },
      glideStep(c, toHill, 2.4),
    ],
  }, [
    { do: () => {
      ensureStage(c, 'haran');
      openScene(c, cast);
      const hd = c.stageManager?.stage?.haranDetails;
      if (hd) Object.assign(H, { x: hd.anchors.terahTent.x, z: hd.anchors.terahFront.z + 0.6, hx: hd.anchors.burialHill.x, hz: hd.anchors.burialHill.z });
      c.audio.playBgm(cueBgm(S, 'terah_death') ?? 'bgm_lament', 2.0);
      // 장막 차양 아래 깔개 위에 누운 데라, 곁에 무릎 꿇고 손을 잡은 아브람
      cast.spawn(c, 'terah', 'terah', H.x, H.z, { face: Math.PI / 2, pose: 'fallen' });
      cast.spawn(c, 'abram', 'abram', H.x + 0.9, H.z + 0.1, { pose: 'pray' });
      turnTo(cast.a.abram, H.x, H.z);
      cast.spawn(c, 'sarai', 'sarai', H.x + 1.7, H.z + 0.9, { pose: 'stand' });
      turnTo(cast.a.sarai, H.x, H.z);
      cast.spawn(c, 'lot', 'lot', H.x + 2.3, H.z + 1.3);
      turnTo(cast.a.lot, H.x, H.z);
      sfx(c, 'foley_cloth_rustle');
      camAt(c, H.x + 0.4, 0.6, H.z + 0.2, 40, 0.75);
    } },
    { wait: 1.2 },
  ], [
    { wait: 1.0 },
    { do: () => closeScene(c, cast) },
  ]);
}

// ─────────────────────────────────────────────────────────────
// 10장 · 아브라함의 장막 — 새벽, 잠든 아브라함, 멀어지는 카메라
// ─────────────────────────────────────────────────────────────
function ch10(c: SceneContext): Step[] {
  const S = spec(10);
  const cast = new SceneCast();
  const T = { hx: -2.4, hz: -1.0, sx: -2.6, sz: -3.6, ex: 0, ez: 5.5 };
  const leave = track('esau');
  const away = new CamGlide();
  return weave(S.result.lines, {
    // 새벽빛 속에 잠든 할아버지(서술 없이), 에서가 활을 메고 나서다 돌아본다 → 할아버지의 한마디
    0: [
      { do: () => {
        const e = cast.a.esau;
        pose(e, 'stand');
        e?.attachProp('bow');
        sfx(c, 'foley_cloth_rustle');
        aim(cast, leave, T.ex + 0.3, 0, T.ez - 0.4);
      } },
      walkStep(c, cast, [leave], 2.6),
      { do: () => {
        // 장막 입구에서 한 번 돌아본다
        turnTo(cast.a.esau, T.sx, T.sz + 1.0);
        emote(cast.a.esau, '...');
      } },
    ],
  }, [
    { do: () => {
      ensureStage(c, 'abraham_tent');
      openScene(c, cast);
      const t = c.stageManager?.stage?.tentDetails;
      if (t) Object.assign(T, { hx: t.anchors.hearth.x, hz: t.anchors.hearth.z, sx: t.anchors.abrahamSeat.x, sz: t.anchors.abrahamSeat.z, ex: t.anchors.entrance.x, ez: t.anchors.entrance.z });
      // 밤 → 새벽빛
      c.hud.flash({ r: 0.55, g: 0.66, b: 0.9, a: 0.55 }, 2.2);
      setChapterTimeOfDay('dawn', 2.5);
      cast.spawn(c, 'abraham', 'abraham', T.sx + 0.3, T.sz + 1.1, { pose: 'kneel' });
      turnTo(cast.a.abraham, T.hx, T.hz);
      cast.spawn(c, 'esau', 'esau', T.hx + 1.4, T.hz + 0.6, { pose: 'kneel' });
      turnTo(cast.a.esau, T.hx, T.hz);
      sfx(c, 'kindling_fire');
      camAt(c, (T.sx + T.hx) * 0.5 + 0.6, 0.9, (T.sz + T.hz) * 0.5 + 0.8, 40, 1.0);
    } },
    { wait: 1.0 },
  ], [
    { do: () => {
      sfx(c, 'wood_door_close');
      const e = cast.a.esau;
      if (e) e.root.visible = false;
      // 화로 앞 아브라함 → 장막 밖으로 천천히 멀어지는 롱테이크
      away.set((T.sx + T.hx) * 0.5 + 0.6, 0.9, (T.sz + T.hz) * 0.5 + 0.8, T.ex, 1.0, T.ez + 5.0).tilt(40, 26).framing(1.0, 2.4);
    } },
    glideStep(c, away, 4.6),
    { do: () => sfx(c, stingerOf(S)) },
    { wait: 1.6 },
    { do: () => closeScene(c, cast) },
  ]);
}

// ─────────────────────────────────────────────────────────────
// 11장 · 들판 — 역광 실루엣 0.6초 → 컷 → 가죽옷만 남은 들판
// ─────────────────────────────────────────────────────────────
function ch11(c: SceneContext): Step[] {
  const S = spec(11);
  const cast = new SceneCast();
  const E = { ex: 11.5, ez: -10.5, nx: 17, nz: -19, rx: 6, rz: -7, gx: 13.9, gz: -11.7 };
  const sil = { esau: null as THREE.Object3D | null, nimrod: null as THREE.Object3D | null };
  const garment = { obj: null as THREE.Object3D | null };
  const run = track('esau');
  const torches = new CamGlide();
  // 결과 대사: 0 그림자가 엉키고 두 사람도 눕힘 · 1 에서의 한마디 · 2 가죽옷을 들고 달림, 뿔나팔
  return weave(S.result.lines, {
    0: [
      { do: () => { emote(cast.a.guard, '!'); sfx(c, 'battle_shout'); } },
      { animate: 0.6, frame: (p: number) => {
        // 해를 등진 두 그림자가 엉킨다
        const a = sil.esau, b = sil.nimrod;
        if (!a || !b) return;
        const sway = Math.sin(p * Math.PI * 5) * 0.12;
        a.position.set(E.ex - 0.9 + 0.55 * p + sway, 0, E.ez + 0.1);
        b.position.set(E.ex + 0.9 - 0.55 * p + sway, 0, E.ez);
        a.rotation.z = -0.25 * p;
        b.rotation.z = 0.3 * p;
      } },
      { do: () => {
        // 컷: 빈 들판에 가죽옷만
        c.hud.flash({ r: 0, g: 0, b: 0, a: 1 }, 0.6);
        sfx(c, 'body_fall');
        if (sil.esau) sil.esau.visible = false;
        if (sil.nimrod) sil.nimrod.visible = false;
        const g = cast.a.guard;
        if (g) g.root.visible = false;
        garment.obj = dropGarment(c, E.ex + 0.5, E.ez);
        camAt(c, E.ex + 0.4, 0.5, E.ez, 36, 1.2);
      } },
      { wait: 0.6 },
      { do: () => sfx(c, 'battle_pain_grunt_02') },
    ],
    1: [{ do: () => {
      // 에서가 떨리는 손을 내려다본다
      const e = cast.a.esau;
      if (e) e.root.visible = true;
      pose(e, 'kneel');
      camAt(c, E.ex - 0.2, 0.7, E.ez + 0.3, 46, 1.0);
    } }],
    2: [
      { do: () => {
        pose(cast.a.esau, 'stand');
        const g = garment.obj;
        if (g) { g.parent?.remove(g); garment.obj = null; }
        sfx(c, 'foley_cloth_rustle');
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
      const fd = c.stageManager?.stage?.esauFieldDetails;
      if (fd) {
        const a = fd.anchors;
        const r = a.chasePath[1] ?? a.chasePath[0] ?? a.encounter;
        const g = a.guards[0] ?? a.encounter;
        Object.assign(E, { ex: a.encounter.x, ez: a.encounter.z, nx: a.nimrodCamp.x, nz: a.nimrodCamp.z, rx: r.x, rz: r.z, gx: g.x, gz: g.z });
      }
      // 해 질 녘 역광
      c.hud.flash({ r: 1, g: 0.45, b: 0.18, a: 0.45 }, 1.6);
      const a = buildSilhouette({ bow: true });
      a.position.set(E.ex - 0.9, 0, E.ez + 0.1);
      a.rotation.y = Math.PI / 2;
      const b = buildSilhouette({ crown: true, armUp: true });
      b.position.set(E.ex + 0.9, 0, E.ez);
      b.rotation.y = -Math.PI / 2;
      sil.esau = cast.add(c, a);
      sil.nimrod = cast.add(c, b);
      cast.spawn(c, 'guard', 'guard', E.gx, E.gz, { prop: 'spear' });
      turnTo(cast.a.guard, E.ex, E.ez);
      const e = cast.spawn(c, 'esau', 'esau', E.ex - 0.3, E.ez + 0.3, { prop: 'bow' });
      e.root.visible = false;
      camAt(c, E.ex, 1.2, E.ez + 0.6, 16, 1.7);
    } },
    { wait: 0.6 },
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
      closeScene(c, cast);
    } },
  ]);
}

// ─────────────────────────────────────────────────────────────
// 12장 · 장막 · 붉은 죽 — 언덕 위 불 꺼진 장막으로 카메라, 검은 화면 마지막 줄
// ─────────────────────────────────────────────────────────────
function ch12(c: SceneContext, getPick: GetPick): Step[] {
  const S = spec(12);
  const cast = new SceneCast();
  const K = { px: 0, pz: -0.2, jx: -1.4, jz: 0.5, ex: 1.0, ez: 0.5, dx: 12, dy: 4, dz: -21 };
  const look = track('esau');
  const zoom = new CamGlide();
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
    1: [...beatSteps(oath), { do: () => {
      // 야곱이 남은 죽을 그릇에 덜어 덮는다
      pose(cast.a.jacob, 'offer');
      turnTo(cast.a.jacob, K.ex, K.ez);
      sfx(c, 'stew_bowl');
    } }],
    // 에서가 언덕을 본다 → 언덕 위 불 꺼진 장막 원경에서 오래 멈춘다 → 마지막 줄은 검은 화면
    2: [
      { do: () => {
        aim(cast, look, K.ex + 1.0, 0, K.ez - 1.4);
        sfx(c, 'foley_cloth_rustle');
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
        // 에서 어깨 너머 → 언덕 위 불 꺼진 아브라함의 장막 원경
        camAt(c, x, 1.6, z + 0.6, 26, 1.0);
        zoom.set(x, 1.6, z + 0.6, K.dx, K.dy + 1.0, K.dz).tilt(26, 16).framing(1.0, 2.0);
      } },
      glideStep(c, zoom, 3.6),
      { wait: 5.0 },
      { do: () => sfx(c, stingerOf(S)) },
      { wait: 0.8 },
      { do: () => c.hud.fadeTo(false, 1.0) },
      { wait: 2.0 },
      // 무음 2초 뒤 희망의 주제 한 소절 (명세 audio.cues: resultEnd)
      { do: () => c.audio.playBgm(cueBgm(S, 'resultEnd') ?? 'bgm_hope_legacy', 2.0) },
    ],
  }, [
    { do: () => {
      ensureStage(c, 'esau_camp');
      openScene(c, cast);
      const cd = c.stageManager?.stage?.esauCampDetails;
      if (cd) {
        const a = cd.anchors;
        Object.assign(K, { px: a.pot.x, pz: a.pot.z, jx: a.jacobSeat.x, jz: a.jacobSeat.z, ex: a.esauSeat.x, ez: a.esauSeat.z, dx: a.distantTent.x, dy: a.distantTentY, dz: a.distantTent.z });
      }
      cast.spawn(c, 'jacob', 'jacob', K.jx, K.jz, { prop: 'ladle', pose: 'stir_pot' });
      turnTo(cast.a.jacob, K.px, K.pz);
      cast.spawn(c, 'esau', 'esau', K.ex, K.ez);
      turnTo(cast.a.esau, K.jx, K.jz);
      camAt(c, (K.jx + K.ex) * 0.5, 1.1, K.jz + 0.4, 34, 1.0);
    } },
    { wait: 0.8 },
  ], [
    { wait: 1.6 },
    { do: () => { restoreLights(); c.hud.fadeTo(true, 1.0); closeScene(c, cast); } },
  ]);
}

const BUILDERS: Array<(c: SceneContext, getPick: GetPick) => Step[]> = [ch0, ch1, ch2, ch3, ch4, ch5, ch6, ch7, ch8, ch9, ch10, ch11, ch12];

/**
 * 1권 chapter 장(0~12)의 결과 장면. 명세 result.lines 를 모두 순서대로 읽히고, 그 장에서 회수되는 선택(getPick)의 갈래 대사를 끼운다.
 * 없는 장 번호면 빈 배열.
 */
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
