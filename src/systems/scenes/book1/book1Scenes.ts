import * as THREE from 'three';
import type { Step } from '../../cutscene/cutscene';
import type { PixelRenderer } from '../../../renderer/pixelRenderer';
import type { Hud } from '../../../ui/hud';
import type { AudioManager } from '../../../audio/audioManager';
import type { Actor } from '../../../entities/actor';
import type { Beam } from '../../../entities/beam';
import type { Player } from '../../../entities/player';
import type { StageManager } from '../../../world/stageManager';
import type { ParticleManager } from '../../../renderer/particles';
import { createBook1ResultSteps } from './results';

export interface SceneContext {
  renderer: PixelRenderer;
  hud: Hud;
  audio: AudioManager;
  player: Player | Actor;
  beam?: Beam;
  stageManager?: StageManager;
  particles?: ParticleManager;
  scene?: THREE.Scene;
  lights?: {
    sun: THREE.DirectionalLight;
    hemi: THREE.HemisphereLight;
    torchLight: THREE.PointLight;
  };
  setCameraFocus: (x: number, y: number, z: number) => void;
  setHour?: (hour: number) => void;
}

/**
 * 1권 장면 입구. 결과 장면은 장 명세(src/data/chapterSpec/book1.json)의 result 를 따른다 (results.ts),
 * 무대 소품 연출은 visuals.ts. 아래 이름들은 예전 호출처(개발 훅·장 논리)를 위해 남긴 별칭이다.
 */
export { createBook1ResultSteps, createBook1ResultEndSteps, type GetPick } from './results';
export {
  spawnFigurine, clearFigurines, figurineOf, toppleFigurine, setBabelTower, setWallShadow, setWallShadowGrowth, fireFlare, markIdol,
  eyeDepthOf, keepsakeOf, optionIndex, placeKeepsake, dropBurnedCords, dropGarment, buildSilhouette,
  CARVED_IDOL_INDEX, FIGURINE_SCALE, TOWER_LEVELS, type FigurineKind, type EyeDepth, type KeepsakeKind,
} from './visuals';
export { SceneCast, clearSceneCast } from './sceneKit';

const noPick = (): undefined => undefined;

/** 새 판 표지: 게임 제목만 잠깐 (노아 이야기는 0장 장막의 모래판에서 한다 — BOOK1_PLAN §1.3) */
export function createBook1IntroSteps(c: SceneContext): Step[] {
  return [
    { do: () => { c.hud.cinematicTitle = '제1권 · 불과 팥죽'; } },
    { wait: 2.4 },
    { do: () => { c.hud.cinematicTitle = null; c.renderer.resetTilt(); } },
  ];
}

/** 4장 첫 부르심 (지붕 위 빛기둥과 말씀) — 결과 장면 4장의 별칭 */
export function createNightCallingSteps(c: SceneContext): Step[] {
  return createBook1ResultSteps(4, c, noPick);
}

/** 7장 풀무불 — 결과 장면 7장의 별칭 (getPick 이 있으면 3장 노인 손님 회수까지) */
export function createFurnaceMiracleSteps(c: SceneContext, getPick: (id: string) => string | undefined = noPick): Step[] {
  return createBook1ResultSteps(7, c, getPick);
}

/** 8장 동문을 나서는 행렬 — 결과 장면 8장의 별칭 */
export function createUrDepartureSteps(c: SceneContext): Step[] {
  return createBook1ResultSteps(8, c, noPick);
}

/** 9장 하란을 떠남 — 결과 장면 9장의 별칭 (개발 훅) */
export function createHaranSteps(c: SceneContext, getPick: (id: string) => string | undefined = noPick): Step[] {
  return createBook1ResultSteps(9, c, getPick);
}

/** 6장 고발과 판결 — 결과 장면 6장의 별칭. onTrialComplete 는 장면 끝에 */
export function createNimrodTrialSteps(c: SceneContext, onTrialComplete?: () => void): Step[] {
  const steps = createBook1ResultSteps(6, c, noPick);
  if (onTrialComplete) steps.push({ do: onTrialComplete });
  return steps;
}

/** 12장 붉은 죽 — 결과 장면 12장의 별칭. onComplete 는 장면 끝에 */
export function createEsauLentilStewSteps(c: SceneContext, onComplete?: () => void): Step[] {
  const steps = createBook1ResultSteps(12, c, noPick);
  if (onComplete) steps.push({ do: onComplete });
  return steps;
}
