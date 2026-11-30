import type { Hud } from '../ui/hud';
import type { Cutscene } from '../systems/cutscene/cutscene';
import type { CutsceneEngine } from '../systems/cutscene/cutsceneEngine';
import type { Interactions } from '../systems/interaction';
import type { SceneContext } from '../systems/scenes/book1/book1Scenes';
import type { StageManager, StageId } from '../world/stageManager';
import * as THREE from 'three';
import { clockControl } from './frameLoop';
import { shotState } from '../systems/scenes/shotMark';
import { minigameRect } from '../ui/hudMinigame';
import { mergeConfig } from '../world/staticMerge';
import { voxelConfig } from '../world/voxel';
import {
  createFurnaceMiracleSteps,
  createNightCallingSteps,
  createHaranSteps,
  createNimrodTrialSteps,
  createEsauLentilStewSteps,
} from '../systems/scenes/book1/book1Scenes';

export interface DevHookDeps {
  cutscene: Cutscene;
  cutsceneEngine: CutsceneEngine;
  hud: Hud;
  sceneCtx: SceneContext;
  stageManager: StageManager;
  interactions: Interactions;
  /** 지금 권·장·무대 */
  state: () => { book: number; chapter: number; stage: string | null };
  goto: (book: number, chapter: number, force?: boolean) => void;
  advance: () => void;
  /** 연출 뒤에 이어 붙기로 한 장 대본 취소 */
  cancelScript?: () => void;
}

/**
 * 개발 모드 전용 훅 (createGame 이 import.meta.env.DEV 안에서만 부른다 → 프로덕션 번들에는 들어가지 않음).
 * - window.__abraham: 헤드리스 QA 용 (상태·상호작용 목록·장 이동·상호작용 실행·컷신 정리)
 * - window.__AGY_DEBUG__ / __GAME__: 장면 즉시 재생 등 수동 디버깅용
 */
export function installDevHooks(d: DevHookDeps): void {
  const { cutscene, cutsceneEngine, hud, sceneCtx, stageManager, interactions } = d;
  const w = window as unknown as Record<string, unknown>;

  const shot = createShotProbe(d);
  w.__abraham = {
    state: d.state,
    /** QA 용 (R4-C): 지금 샷 표식과 대상의 화면 경계 상자·HUD 사각형 (tools/qa/qa-book1-shots.mjs). 부를 때만 계산 — 프레임마다 돌지 않는다 */
    shotInfo: shot.info,
    /** QA 용 (R4-C): 지금 표식 id·seq 만 (가벼움 — 봇이 rAF 마다 본다. 게임과 같은 모듈 인스턴스라 HMR 뒤에도 어긋나지 않는다) */
    shotSeq: () => shotState.seq,
    shotId: () => shotState.id,
    /** QA 용 (R4-C): 3D 화면의 평균 밝기·어두운 비율·빈 공간(아무것도 안 그려진 배경) 비율 — 지금 상태를 한 번 더 그려 읽는다 */
    shotPixels: shot.pixels,
    interactionIds: () => Array.from(interactions.values(), (it) => it.id),
    /** QA 용: 상호작용마다 지금 표시되는 이름(없으면 null) — 대화·목표가 그대로여도 행동의 반응(집어 듦 → '걸기' 등)을 확인한다 */
    interactionLabels: () => Array.from(interactions.values(), (it) => `${it.id}=${it.label() ?? ''}`).join('|'),
    goto: d.goto,
    advance: d.advance,
    activate: (id: string) => { interactions.get(id)?.act(); return !!interactions.get(id); },
    /** QA 용: 마지막 프레임의 드로우콜·삼각형·GPU 지오메트리/텍스처 수 (renderer.info) */
    renderStats: () => sceneCtx.renderer.renderStats(),
    /** QA 용: 현재 장면 그래프의 메시·그룹 수 (병합 효과 확인) */
    sceneStats: () => {
      let meshes = 0, nodes = 0;
      sceneCtx.scene?.traverse((o) => { nodes++; if ((o as { isMesh?: boolean }).isMesh) meshes++; });
      return { meshes, nodes, merge: stageManager.mergeStats };
    },
    /** QA 용: 정적 병합 켜기/끄기 (끄고 다시 장에 들어가면 병합 전 상태 — 전후 비교용) */
    setMergeStatic: (on: boolean) => { stageManager.mergeStatic = on; },
    /** QA·튜닝용: 병합 타일·그림자 컷 반지름 (다음 무대부터 적용) */
    mergeConfig,
    /** QA 용: 그림자 컷(작은 메시 그림자 빼기)을 켜고(true)/되살리기(false) */
    setShadowCull: (on: boolean) => stageManager.setShadowCull(on),
    /** QA 용: 그림자 맵 갱신 주기 (프레임 수, 1 = 매 프레임) */
    setShadowRate: (n: number) => { sceneCtx.renderer.shadowRate = n; },
    /** QA 용: 병합 관찰이 끝났나 */
    mergeReady: () => stageManager.mergeReady,
    /** QA 용: 병합 메시를 켜고(true) 원본을 보이게(false) — 같은 상태 전후 픽셀 비교용 */
    setMergeActive: (on: boolean) => stageManager.setMergeActive(on),
    /** QA 용: 시계 고정 (dt=0·고정 시각: 입자·바람·애니메이션 정지, 렌더는 계속) */
    freeze: (on: boolean, at?: number) => {
      clockControl.now = at ?? performance.now(); clockControl.frozen = on;
      (sceneCtx.renderer as { shakeEnabled?: boolean }).shakeEnabled = !on; // 흔들림은 실제 시계·난수 → 고정 중에는 끈다
    },
    /** QA 용: 마주 붙은 안쪽 면 제거 켜기/끄기 (다음에 짓는 무대부터) */
    setCullInterior: (on: boolean) => { voxelConfig.cullInterior = on; },
    /** QA 용: 다음 N 프레임이 지나면 resolve (rAF 기준) */
    frames: (n: number) => new Promise<void>((res) => { const t = () => (--n <= 0 ? res() : requestAnimationFrame(t)); requestAnimationFrame(t); }),
    skipCutscenes: () => {
      // 완료 콜백은 부른다 (장 완료가 컷신 끝에 걸린 장). 스테이징이 끝나며 바로 이어 붙는 장 대본(마이크로태스크)도 함께 멈춘다
      d.cancelScript?.();
      cutscene.skipToEnd(); cutsceneEngine.stop();
    },
    /** QA 용: 끝낸 장·한 선택을 채워 넣는다 (장 선택 화면의 ✓·선택 요약을 증거 스크린샷에 담기 위해) */
    setProgress: (done: string[], picks: Record<string, string>) => {
      for (const k of done) (hud.doneChapters as Set<string>).add(k);
      for (const [id, tag] of Object.entries(picks)) (hud.picks as Map<string, string>).set(id, tag);
    },
  };

  const debugApi = {
    triggerFurnace: () => {
      cutscene.play(
        createFurnaceMiracleSteps(sceneCtx),
        () => {
          hud.celebrate('풀무불의 승리', '불길 속에서 살아나온 아브람!');
        },
        'furnace_miracle',
      );
    },
    triggerNightCalling: () => {
      cutscene.play(
        createNightCallingSteps(sceneCtx),
        undefined,
        'night_calling',
      );
    },
    triggerHaranJourney: () => {
      cutscene.play(
        createHaranSteps(sceneCtx),
        undefined,
        'haran_journey',
      );
    },
    triggerNimrodTrial: () => {
      cutscene.play(
        createNimrodTrialSteps(sceneCtx),
        undefined,
        'nimrod_trial',
      );
    },
    triggerEsauCoda: () => {
      cutscene.play(
        createEsauLentilStewSteps(sceneCtx),
        undefined,
        'esau_coda',
      );
    },
    toggleCodex: () => {
      hud.codex.open = !hud.codex.open;
    },
    toggleHelp: () => {
      hud.help.open = !hud.help.open;
    },
    advanceCutscene: () => cutscene.key(new KeyboardEvent('keydown', { code: 'Space' })),
    loadStage: (stageId: StageId) => stageManager.loadStage(stageId),
    sceneCtx,
    stageManager,
    hud,
    cutscene,
  };
  w.__AGY_DEBUG__ = debugApi;
  w.__GAME__ = debugApi;
}

/** 무대 경계 밖으로 치는 여유 (유닛) — 경계선 바로 위의 담·소품은 안으로 친다 */
const OUTSIDE_MARGIN = 0.75;
/** 월드 위치만 넘기는 덮어쓰기 재질 (인스턴싱·스키닝 포함 — three 의 공용 조각) */
const REGION_VERT = `
#include <common>
#include <skinning_pars_vertex>
varying vec2 vXZ;
void main() {
  #include <skinbase_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  vec4 wp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  wp = instanceMatrix * wp;
  #endif
  wp = modelMatrix * wp;
  vXZ = wp.xz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const REGION_FRAG = `
uniform vec4 uB;
varying vec2 vXZ;
void main() {
  bool inside = vXZ.x >= uB.x && vXZ.x <= uB.y && vXZ.y >= uB.z && vXZ.y <= uB.w;
  gl_FragColor = inside ? vec4(1.0, 0.0, 0.0, 1.0) : vec4(0.0, 1.0, 0.0, 1.0);
}`;

/** 화면 사각형: 픽셀(CSS px, 창 기준)과 3D 화면(WebGL 캔버스) 기준 비율 [x0,y0,x1,y1] */
interface ShotRect { px: [number, number, number, number]; f: [number, number, number, number] }

/**
 * 샷 검사 측정기 (docs/BOOK1_PLAN.md §10-1, R4-C). 개발 모드 전용이라 할당을 아끼지 않지만, QA 가 부를 때만 돈다.
 * - info(): shotState(id·seq·대상)를 읽어 대상마다 보이는 메시들의 월드 경계 상자 8 모서리를 지금 카메라로 투영한다.
 * - pixels(): 지금 상태를 그대로 한 번 더 그려(후처리 포함) 기본 프레임버퍼를 같은 태스크 안에서 읽는다 → 평균 밝기.
 *   빈 공간은 배경(scene.background)을 끄고 투명으로 지운 8비트 타깃에 장면만 다시 그려 알파 0 인 픽셀 비율로 잰다.
 */
function createShotProbe(d: DevHookDeps) {
  const { sceneCtx, hud } = d;
  const box = new THREE.Box3(), tmp = new THREE.Box3(), v = new THREE.Vector3();
  const tmpColor = new THREE.Color();
  let voidRT: THREE.WebGLRenderTarget | null = null;
  let regionMat: THREE.ShaderMaterial | null = null;

  const glRect = () => sceneCtx.renderer.renderer.domElement.getBoundingClientRect();
  const toRect = (x0: number, y0: number, x1: number, y1: number, g: DOMRect): ShotRect => ({
    px: [g.left + x0 * g.width, g.top + y0 * g.height, g.left + x1 * g.width, g.top + y1 * g.height].map((n) => Math.round(n * 10) / 10) as ShotRect['px'],
    f: [x0, y0, x1, y1].map((n) => Math.round(n * 10000) / 10000) as ShotRect['f'],
  });
  /** HUD 의 UI 좌표 사각형 → ShotRect */
  const hudRect = (r: { x: number; y: number; w: number; h: number }, g: DOMRect): ShotRect | null => {
    if (!(r.w > 0 && r.h > 0)) return null;
    const hr = hud.canvas.getBoundingClientRect();
    const k = hr.width / Math.max(1, hud.w);
    const L = hr.left + r.x * k, T = hr.top + r.y * k, R = L + r.w * k, B = T + r.h * k;
    return toRect((L - g.left) / g.width, (T - g.top) / g.height, (R - g.left) / g.width, (B - g.top) / g.height, g);
  };

  /** 대상의 보이는 메시 전체의 월드 경계 상자 (보이지 않으면 false) */
  const worldBox = (o: THREE.Object3D): boolean => {
    box.makeEmpty();
    o.updateWorldMatrix(true, true);
    o.traverseVisible((n) => {
      const m = n as THREE.Mesh & { isInstancedMesh?: boolean; isSprite?: boolean; boundingBox?: THREE.Box3 | null; computeBoundingBox?: () => void };
      if (m.isSprite) { n.getWorldPosition(v); n.getWorldScale(tmp.max); tmp.min.copy(v).addScaledVector(tmp.max, -0.5); tmp.max.multiplyScalar(0.5).add(v); box.union(tmp); return; }
      const geo = m.geometry as THREE.BufferGeometry | undefined;
      if (!geo || !geo.attributes?.position) return;
      if (m.isInstancedMesh && m.computeBoundingBox) { m.computeBoundingBox(); if (m.boundingBox) tmp.copy(m.boundingBox); else return; }
      else { if (!geo.boundingBox) geo.computeBoundingBox(); if (!geo.boundingBox) return; tmp.copy(geo.boundingBox); }
      if (tmp.isEmpty()) return;
      tmp.applyMatrix4(n.matrixWorld);
      box.union(tmp);
    });
    return !box.isEmpty();
  };

  const info = () => {
    const pr = sceneCtx.renderer, cam = pr.camera;
    cam.updateMatrixWorld();
    const g = glRect();
    const subjects = shotState.subjects.map((o, i) => {
      const name = shotState.names[i] ?? (o?.name || `#${i}`);
      if (!o) return { name, visible: false, inScene: false, bbox: null, onScreen: null, depth: null };
      let visible = true, top: THREE.Object3D = o;
      for (let a: THREE.Object3D | null = o; a; a = a.parent) { if (!a.visible) visible = false; top = a; }
      const inScene = top === pr.scene;
      if (!visible || !inScene || !worldBox(o)) return { name, visible: visible && inScene, inScene, bbox: null, onScreen: null, depth: null };
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, zMin = Infinity;
      for (let c = 0; c < 8; c++) {
        v.set(c & 1 ? box.max.x : box.min.x, c & 2 ? box.max.y : box.min.y, c & 4 ? box.max.z : box.min.z).project(cam);
        const fx = (v.x + 1) / 2, fy = (1 - v.y) / 2;
        if (fx < x0) x0 = fx; if (fx > x1) x1 = fx; if (fy < y0) y0 = fy; if (fy > y1) y1 = fy; if (v.z < zMin) zMin = v.z;
      }
      const raw = toRect(x0, y0, x1, y1, g);
      const cx0 = Math.max(0, x0), cy0 = Math.max(0, y0), cx1 = Math.min(1, x1), cy1 = Math.min(1, y1);
      const area = Math.max(1e-9, (x1 - x0) * (y1 - y0));
      const onScreen = cx1 > cx0 && cy1 > cy0 ? ((cx1 - cx0) * (cy1 - cy0)) / area : 0;
      return { name, visible: true, inScene, bbox: raw, onScreen: Math.round(onScreen * 1000) / 1000, depth: Math.round(zMin * 1000) / 1000 };
    });
    const lb = hud.letterbox > 0 ? Math.round(hud.h * 0.12 * hud.letterbox) : 0;
    return {
      id: shotState.id,
      seq: shotState.seq,
      viewport: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio, gl: { x: g.left, y: g.top, w: g.width, h: g.height }, internal: { w: pr.size.w, h: pr.size.h } },
      camera: { tilt: pr.tilt, framing: pr.viewFraming },
      subjects,
      hudRects: {
        widget: hud.minigame ? hudRect(minigameRect, g) : null,
        dialogue: hud.activeDialogue ? hudRect(hud.dialogueRect, g) : null,
        letterbox: lb > 0 ? [hudRect({ x: 0, y: 0, w: hud.w, h: lb }, g), hudRect({ x: 0, y: hud.h - lb, w: hud.w, h: lb }, g)] : null,
      },
      letterboxFrac: lb > 0 ? Math.round((lb / hud.h) * 10000) / 10000 : 0,
      cutscene: d.cutscene.running ? d.cutscene.tag : null,
    };
  };

  const pixels = () => {
    const pr = sceneCtx.renderer, r = pr.renderer, gl = r.getContext();
    const lbFrac = hud.letterbox > 0 ? Math.round(hud.h * 0.12 * hud.letterbox) / Math.max(1, hud.h) : 0;
    // 1) 화면 그대로 (후처리 포함) — 그린 직후 같은 태스크라 preserveDrawingBuffer 없이도 읽힌다
    pr.render();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const buf = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    const r0 = Math.round(h * lbFrac), r1 = h - r0; // 레터박스 띠(HUD 가 덮는 줄)는 빼고 잰다
    let sum = 0, dark = 0, n = 0;
    for (let y = r0; y < r1; y++) {
      for (let x = 0, o = y * w * 4; x < w; x++, o += 4) {
        const l = (0.2126 * buf[o] + 0.7152 * buf[o + 1] + 0.0722 * buf[o + 2]) / 255;
        sum += l; if (l < 0.04) dark++; n++;
      }
    }
    // 2) 빈 공간: 배경 없이 투명으로 지운 타깃에 장면을 "월드 위치가 무대 경계 안인가"로만 칠해 다시 그린다.
    //    알파 0 = 아무것도 안 그려진 하늘/지움색(sky), 초록 = 무대 경계(stage.bounds) 밖 지오메트리(지도 끝 너머 바닥·원경)
    //    병합 메시는 뼈 셰이더라 덮어쓰기 재질로는 자리가 틀어진다 → 이 패스 동안 원본으로 되돌린다.
    const sc = pr.scene, bg = sc.background, ov = sc.overrideMaterial;
    const bounds = d.stageManager.stage?.bounds;
    r.getClearColor(tmpColor); const ca = r.getClearAlpha();
    const smUpd = r.shadowMap.needsUpdate;
    if (!voidRT) voidRT = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true, stencilBuffer: true });
    voidRT.setSize(w, h);
    const mat = (regionMat ??= new THREE.ShaderMaterial({
      uniforms: { uB: { value: new THREE.Vector4(-1e9, 1e9, -1e9, 1e9) } },
      vertexShader: REGION_VERT, fragmentShader: REGION_FRAG, side: THREE.DoubleSide,
    }));
    const M = OUTSIDE_MARGIN;
    if (bounds) mat.uniforms.uB.value.set(bounds.minX - M, bounds.maxX + M, bounds.minZ - M, bounds.maxZ + M);
    else mat.uniforms.uB.value.set(-1e9, 1e9, -1e9, 1e9);
    let sky = 0, outside = 0, vn = 0;
    try {
      d.stageManager.setMergeActive(false);
      sc.background = null; sc.overrideMaterial = mat;
      r.setClearColor(0x000000, 0);
      r.shadowMap.needsUpdate = false;
      r.setRenderTarget(voidRT);
      r.clear();
      r.render(sc, pr.camera);
      r.readRenderTargetPixels(voidRT, 0, 0, w, h, buf);
      for (let y = r0; y < r1; y++) {
        for (let x = 0, o = y * w * 4; x < w; x++, o += 4) {
          if (buf[o + 3] < 8) sky++; else if (buf[o + 1] > 128) outside++;
          vn++;
        }
      }
    } finally {
      sc.background = bg; sc.overrideMaterial = ov;
      d.stageManager.setMergeActive(true);
      r.setClearColor(tmpColor, ca);
      r.shadowMap.needsUpdate = smUpd;
      r.setRenderTarget(null);
    }
    const q = (x: number) => Math.round(x * 10000) / 10000;
    const k = 1 / Math.max(1, vn);
    return { w, h, letterboxFrac: q(lbFrac), meanLum: q(sum / Math.max(1, n)), darkFrac: q(dark / Math.max(1, n)), skyFrac: q(sky * k), outsideFrac: q(outside * k), voidFrac: q((sky + outside) * k), bounds: bounds ?? null };
  };

  return { info, pixels };
}
