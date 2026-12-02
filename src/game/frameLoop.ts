import * as THREE from 'three';
import type { PixelRenderer } from '../renderer/pixelRenderer';
import type { Hud, Prompt } from '../ui/hud';
import type { Interactable, Interactions } from '../systems/interaction';
import type { Cutscene } from '../systems/cutscene/cutscene';
import type { CutsceneEngine } from '../systems/cutscene/cutsceneEngine';
import type { StageManager } from '../world/stageManager';
import type { Player } from '../entities/player';
import type { CrowdManager } from '../entities/crowd';
import type { ParticleManager } from '../renderer/particles';
import type { Beam } from '../entities/beam';
import type { Collision } from '../world/collision';
import type { SaveLifecycle } from './saveLifecycle';
import type { PanelStack } from './panels';
import type { AmbientKind } from './timeOfDay';
import type { GameState } from './gameState';
import { updateEnvironmentWind } from '../renderer/environmentWind';
import { showOverlay } from './fatal';
import { FrameHealth } from './guard';
import { findGuidanceTarget, type GuidanceTarget } from './guidance';
import { anyMenuOpen, anyModalOpen } from './panelToggles';
import { resolveMove, stopMove, type MoveInput, type WalkState } from './playerMotion';
import { updateGameLights } from './gameLights';
import { tr } from '../i18n/tr';
import { tickBook1Kits } from '../systems/actions/book1/kitDriver';

export const AUTOSAVE_SECONDS = 20;
/** 안내 핀을 갱신하는 간격 (초) */
export const GUIDANCE_INTERVAL = 0.5;
/** 환경 입자를 내는 간격 (초) */
export const AMBIENT_INTERVAL = 0.35;
/** 전역 오류 토스트 최소 간격 (플레이 초) */
export const ERROR_TOAST_GAP = 10;

/**
 * 개발·QA 전용 시계 고정: frozen 이면 프레임이 dt=0·고정 시각으로 돌아 입자·바람·애니메이션이 멈춘 같은 화면을 다시 그린다
 * (병합 전후 픽셀 비교용, devHooks 의 freeze/step). 프로덕션 경로는 이 값을 건드리지 않는다.
 */
export const clockControl = { frozen: false, now: 0 };

/** 입력이 쓰는 공유 상태: 눌린 키, 클릭 이동, 지금 조준 중인 대상 */
/** 카메라 초점이 지도 가장자리에서 물러나는 거리 (남쪽=화면 아래는 더 많이 보이므로 더 크게) */
const CAM_EDGE_SIDE = 4;
const CAM_EDGE_FAR = 3;
const CAM_EDGE_NEAR = 8;
/** 레터박스가 들어오고 나가는 빠르기 (1/초, 노아 cutsceneFx 와 같은 dt*4 근사) */
export const LETTERBOX_RATE = 4;
/** 컷신 카메라 초점이 목표로 다가가는 빠르기 (1/초, 지수 감쇠라 프레임률과 무관) */
export const CAM_LERP_RATE = 4.5;
/** 이보다 멀리 뛰는 초점(무대 이동·순간 이동)은 미끄러지지 않고 바로 옮긴다 (월드 단위) */
export const CAM_SNAP_DIST = 28;
/** 컷신이 끝난 뒤 플레이어로 돌아오는 미끄러짐이 이만큼 가까워지면 다시 그대로 따라간다 */
const CAM_SETTLE_DIST = 0.05;

/** 레터박스 한 프레임 보간 (target 0/1). 거의 닿으면 딱 맞춘다 — dt=0(QA 고정 시계)이면 바로 목표로 */
export function easeLetterbox(cur: number, target: number, dt: number): number {
  if (dt <= 0) return target;
  const next = cur + (target - cur) * Math.min(1, dt * LETTERBOX_RATE);
  return Math.abs(target - next) < 0.01 ? target : next;
}

/** 마지막으로 그린 kit 위젯 패널 (hudMinigame.minigameRect). hud 모듈은 캔버스(document)가 있어야 읽히므로 정적으로 import 하지 않고 루프를 만들 때 연결한다 */
let widgetRect: { y: number; h: number } | null = null;
export function setWidgetRect(rect: { y: number; h: number } | null): void { widgetRect = rect; }

/** 위젯 패널을 아직 한 번도 그리지 않았을 때 가정하는 덮인 비율 (화면 아래 약 30%) */
export const WIDGET_RESERVE_DEFAULT = 0.3;
/**
 * kit 위젯이 화면 아래를 덮는 비율 (0 = 위젯 없음). 위젯이 그려지는 조건(hudFrame: minigame·레터박스 없음·모달 없음)과 같게 보고,
 * 덮는 높이는 마지막으로 그린 패널(minigameRect)의 윗변에서 화면 아래까지
 */
export function widgetReserve(hud: { minigame: unknown; letterbox: number; h: number }, modalOpen: boolean): number {
  if (!hud.minigame || hud.letterbox > 0.5 || modalOpen) return 0;
  const r = widgetRect;
  if (!r || r.h <= 0 || hud.h <= 1) return WIDGET_RESERVE_DEFAULT;
  return Math.min(0.6, Math.max(0, 1 - r.y / hud.h));
}

/** 지수 감쇠 보간 계수 (dt 초 동안 rate 로 다가감) */
export function lerpFactor(dt: number, rate: number): number {
  return dt <= 0 ? 1 : 1 - Math.exp(-dt * rate);
}

export interface InputState {
  keys: Set<string>;
  walk: WalkState;
  aimed: Interactable | null;
}

export interface FrameLoopDeps {
  state: GameState;
  pr: PixelRenderer;
  hud: Hud;
  player: Player;
  stageManager: StageManager;
  interactions: Interactions;
  cutscene: Cutscene;
  cutsceneEngine: CutsceneEngine;
  crowd: CrowdManager;
  particles: ParticleManager;
  beam: Beam;
  torchLight: THREE.PointLight;
  cameraFocus: THREE.Vector3;
  panels: PanelStack;
  lifecycle: SaveLifecycle;
  input: InputState;
  /** 터치 단추 (보일 때만 메뉴 동안 숨김) */
  touch: { visible: boolean; suppress(on: boolean): void };
  dummyCol: Collision;
  toUi(x: number, y: number, z: number): { x: number; y: number };
  ambientKind(): AmbientKind | null;
}

/**
 * 프레임 루프 (rAF). 프레임 본문은 할당 없이 돌도록 재사용 버퍼만 쓰고,
 * 한 프레임의 예외가 루프를 멈추지 않게 try/catch + FrameHealth 로 감싼다.
 * 반환된 start() 가 첫 rAF 를 건다.
 */
export function createFrameLoop(d: FrameLoopDeps): { start(): void; frameBody(now: number): void } {
  // kit 위젯 패널 자리 (위젯 예약 구역). 브라우저에서는 hud 가 이미 읽어 둔 모듈이라 바로 풀린다
  if (!widgetRect) import('../ui/hudMinigame').then((m) => setWidgetRect(m.minigameRect), (e) => console.warn('[frame] 위젯 자리 연결 실패', e));
  const { state, pr, hud, player, stageManager, interactions, cutscene, cutsceneEngine, crowd, particles, beam, cameraFocus, panels, lifecycle, input, touch } = d;
  const prompt: Prompt = { x: 0, y: 0, label: '' };
  const targetPinObj = { x: 0, z: 0, label: '' };
  const targetMarkerObj = { x: 0, y: 0, z: 0 };
  const guideOut: GuidanceTarget = { x: 0, z: 0, height: 1, label: '' };
  const focus = new THREE.Vector3();
  /** 실제로 카메라가 보는 초점 (컷신 중에는 focus 로 미끄러져 다가감) */
  const camFocus = new THREE.Vector3();
  /** 컷신 뒤 플레이어로 돌아올 때 남은 어긋남 (플레이어가 걸어도 정해진 빠르기로 줄어듦 — 따라가며 뒤처지지 않게) */
  const camOff = new THREE.Vector3();
  // 카메라 상태: [초기화됨, 돌아오기 단계 (0 없음 · 1 컷신 초점 중 · 2 플레이어로 돌아오는 중)] (클로저 let 대신 고정 배열)
  const CAM_INIT = 0, CAM_SETTLING = 1;
  const camState = new Uint8Array(2);
  let camStage: unknown = null;

  // 컷신 공통 정리: 어떤 장면이 끝나거나 건너뛰어져도 기울기·제목 띠·카메라 초점이 남지 않게 (장면별 정리 단계를 빠뜨려도 안전)
  cutscene.onEnd = () => {
    pr.resetTilt();
    hud.cinematicTitle = null;
    cameraFocus.set(0, 0, 0);
    // 연출용 액터를 쓰려고 플레이어를 숨긴 장면이 중간에 끊겨도 플레이어가 사라진 채 남지 않게
    player.root.visible = true;
  };
  const moveInput: MoveInput = { x: 0, z: 0, run: false };
  const EMPTY: { x: number; z: number; r: number }[] = [];
  // 클로저에 잡힌 let 숫자는 쓸 때마다 힙 숫자를 새로 만들므로, 타이머는 고정 Float64Array 에 둔다 (프레임당 할당 0)
  const T_GUIDE = 0, T_AMBIENT = 1, T_SAVE = 2, T_LAST = 3;
  const tm = new Float64Array(4);
  tm[T_LAST] = performance.now();

  const frameBody = (realNow: number): void => {
    const frozen = clockControl.frozen;
    const now = frozen ? clockControl.now : realNow;
    const dt = frozen ? 0 : Math.min(0.05, (realNow - tm[T_LAST]) / 1000);
    tm[T_LAST] = realNow;
    state.playSeconds += dt;
    tm[T_SAVE] += dt;
    if (tm[T_SAVE] >= AUTOSAVE_SECONDS) { tm[T_SAVE] = 0; lifecycle.save(); }
    // 전체 화면 메뉴가 열려 있는 동안은 터치 단추가 메뉴 위에 떠서 잘못 눌리지 않게 숨긴다 (닫기는 메뉴 안의 ✕·바깥 탭)
    if (touch.visible) touch.suppress(anyMenuOpen(hud));

    // 컷신 및 군중 업데이트. 일시정지·장 선택·도움말·도감이 열려 있는 동안은 컷신 시간을 멈춘다 (메뉴 뒤에서 대사가 흘러가지 않게)
    const menuPaused = anyMenuOpen(hud);
    if (cutsceneEngine.running && !menuPaused) cutsceneEngine.update(dt);
    if (cutscene.running) {
      if (!menuPaused) cutscene.update(dt);
      hud.caption = cutscene.caption;
    } else if (!cutsceneEngine.running) {
      hud.caption = null;
    }
    crowd.update(dt);
    particles.update(dt);
    updateEnvironmentWind(now * 0.001, 0, pr.fx);
    stageManager.update(dt, now * 0.001);

    const st = stageManager.stage;
    const p = player.root.position;

    // 미니맵 위치 동기화 및 플레이어 화면 좌표 추적
    hud.minimap.playerX = p.x;
    hud.minimap.playerZ = p.z;
    hud.minimap.playerFacing = player.facing;
    hud.markerFrom.x = p.x;
    hud.markerFrom.z = p.z;

    // NPC 및 동물 애니메이션 업데이트
    if (st && st.urDetails) {
      const actors = st.urDetails.actors;
      for (let i = 0; i < actors.length; i++) actors[i].updateAnimation(dt, false);
      const animals = st.urDetails.animals;
      if (animals) {
        for (let i = 0; i < animals.length; i++) animals[i].update(dt, now * 0.001, p.x, p.z);
      }
    }

    // 고대 우르 대기 중 미세 모래 먼지(Dust Motes) 방출
    const inAnyCutscene = cutsceneEngine.running || cutscene.running;
    // 레터박스: 컷신 동안 서서히 들어오고 끝나면 서서히 빠진다 (hudFrame 이 letterbox>0 이면 미니맵·목표·안내 마커를 숨김)
    hud.letterbox = easeLetterbox(hud.letterbox, inAnyCutscene ? 1 : 0, dt);
    if (st && st.urDetails && !inAnyCutscene) {
      if (dt > 0 && Math.random() < 0.22) {
        particles.emit('desert_dust', p.x - 12 + Math.random() * 24, 0.4 + Math.random() * 2.2, p.z - 12 + Math.random() * 24, 1);
      }
    }

    // 동적 횃불/화로 조명 깜빡임
    // 밤에는 주인공 곁 달빛 보조광 + 가까운 등잔·횃불 자리에 등불 점광원 (gameLights.ts, 할당 없음)
    const nightAmt = pr.scene.userData.night;
    updateGameLights(st ? st.id : null, st ? st.root : null, now, p.x, p.z, typeof nightAmt === 'number' ? nightAmt : 0);

    // 플레이어 이동 (컷신·메뉴 중이 아닐 때만)
    const col = st?.col ?? d.dummyCol;
    if (!inAnyCutscene && !anyModalOpen(hud)) { // 메뉴(대사 기록 [L] 포함)·선택지 중에는 움직이지 않는다
      resolveMove(input.keys, input.walk, p.x, p.z, moveInput, interactions);
      player.update(dt, moveInput, col, EMPTY);
      input.aimed = interactions.nearest(p.x, p.z, player.facing);
    } else {
      input.aimed = null;
      stopMove(moveInput);
      player.update(dt, moveInput, col, EMPTY);
    }
    // 손맛 kit (1권): 컷신·메뉴·선택지 중에는 멈춘다
    tickBook1Kits(dt, p.x, p.z, inAnyCutscene || anyModalOpen(hud));

    // ── 환경 입자: 약 0.35초마다 플레이어 주변에 한두 알갱이 (컷신·메뉴 중에는 쉼) ──
    tm[T_AMBIENT] += dt;
    if (tm[T_AMBIENT] >= AMBIENT_INTERVAL) {
      tm[T_AMBIENT] = 0;
      const kind = d.ambientKind();
      if (kind && !inAnyCutscene) {
        particles.emit(kind, p.x + (Math.random() - 0.5) * 12, 0.6 + Math.random() * 2.2, p.z + (Math.random() - 0.5) * 9, 1);
      }
    }

    // ── 목표 안내 (약 0.5초마다 가장 가까운 활성 상호작용 위치로 타겟 핀 갱신) ──
    const inMenu = panels.anyOpen() || anyModalOpen(hud);
    if (inAnyCutscene || inMenu) {
      hud.minimap.targetPin = null;
      hud.targetMarker = null;
      tm[T_GUIDE] = GUIDANCE_INTERVAL;
    } else {
      tm[T_GUIDE] += dt;
      if (tm[T_GUIDE] >= GUIDANCE_INTERVAL) {
        tm[T_GUIDE] = 0;
        if (findGuidanceTarget(interactions, p.x, p.z, guideOut)) {
          targetPinObj.x = guideOut.x;
          targetPinObj.z = guideOut.z;
          targetPinObj.label = guideOut.label;
          hud.minimap.targetPin = targetPinObj;
          targetMarkerObj.x = guideOut.x;
          targetMarkerObj.y = guideOut.height;
          targetMarkerObj.z = guideOut.z;
          hud.targetMarker = targetMarkerObj;
        } else {
          hud.minimap.targetPin = null;
          hud.targetMarker = null;
        }
      }
    }

    // 빛기둥: 컷신이 끝났는데 켜진 채 남은 기둥(컷신 건너뛰기 등)은 서서히 거둔다. 평소 안내는 바닥 고리 + (가만히 있을 때만) 가는 줄기
    if (!inAnyCutscene && beam.strength > 0) beam.strength = Math.max(0, beam.strength - dt * 1.2);
    beam.update(dt);
    const tmk = hud.targetMarker;
    const guideOn = !inAnyCutscene && !inMenu && !hud.dialogue && !hud.activeDialogue && !hud.letterbox && !hud.caption;
    beam.updateGuide(dt, guideOn, tmk !== null, tmk ? tmk.x : 0, tmk ? tmk.z : 0, p.x, p.z);

    let pp: Prompt | null = null;
    const aimed = input.aimed;
    if (aimed) {
      const at = aimed.pos();
      const s = d.toUi(at.x, aimed.height, at.z);
      prompt.x = s.x; prompt.y = s.y; prompt.label = aimed.label() ?? '';
      pp = prompt;
    }

    const sceneFocus = cutscene.running && cameraFocus.lengthSq() > 0;
    if (sceneFocus) focus.copy(cameraFocus);
    else {
      focus.set(p.x, 0.7, p.z);
      // 지도 가장자리에서는 카메라가 지도 밖(빈 지평선)까지 비추지 않도록 초점을 안쪽으로 붙잡는다
      const cb = st ? st.bounds : null;
      if (cb && cb.maxZ - cb.minZ > 24 && cb.maxX - cb.minX > 24) {
        focus.x = Math.min(Math.max(focus.x, cb.minX + CAM_EDGE_SIDE), cb.maxX - CAM_EDGE_SIDE);
        // 위젯이 화면 아래를 덮는 동안은 아래쪽(남) 여유를 그만큼 줄인다 — 지도 밖이 보여도 위젯 뒤라서, 주인공을 위젯 위로 올릴 수 있다
        const nearEdge = CAM_EDGE_NEAR - Math.min(CAM_EDGE_NEAR - 2, widgetReserve(hud, anyModalOpen(hud)) * 16);
        focus.z = Math.min(Math.max(focus.z, cb.minZ + CAM_EDGE_FAR), cb.maxZ - nearEdge);
      }
    }
    // 카메라 초점: 평소엔 플레이어를 그대로 따라가고, 컷신 초점과 그 뒤 돌아오는 길은 부드럽게 미끄러진다.
    // 무대가 바뀌었거나(새 무대 불러옴) 멀리 뛰면 바로 옮긴다
    const stageChanged = st !== camStage;
    camStage = st;
    const jump = camFocus.distanceToSquared(focus);
    if (!camState[CAM_INIT] || stageChanged || jump > CAM_SNAP_DIST * CAM_SNAP_DIST) {
      camState[CAM_INIT] = 1;
      camState[CAM_SETTLING] = 0;
      camFocus.copy(focus);
    } else if (sceneFocus) {
      camFocus.lerp(focus, lerpFactor(dt, CAM_LERP_RATE));
      camState[CAM_SETTLING] = 1;
    } else if (camState[CAM_SETTLING]) {
      if (camState[CAM_SETTLING] === 1) { camOff.subVectors(camFocus, focus); camState[CAM_SETTLING] = 2; }
      camOff.multiplyScalar(1 - lerpFactor(dt, CAM_LERP_RATE));
      if (camOff.lengthSq() < CAM_SETTLE_DIST * CAM_SETTLE_DIST) { camState[CAM_SETTLING] = 0; camFocus.copy(focus); }
      else camFocus.addVectors(focus, camOff);
    } else camFocus.copy(focus);
    // 위젯 예약 구역: kit 위젯이 화면 아래를 덮는 동안 주인공이 남은 위쪽에 오게 초점 높이를 옮긴다 (pixelRenderer.setScreenReserve)
    pr.setScreenReserve(widgetReserve(hud, anyModalOpen(hud)), dt);
    // 세로 화면: 놀이 중에는 화각을 좁혀 주인공을 키우고(폭 8 유닛), 컷신은 넓은 화각(폭 15 유닛) 그대로
    pr.setPortraitPlay(!cutscene.running && !cutsceneEngine.running, dt);
    pr.follow(camFocus);
    pr.render();
    hud.draw(dt, pp);
  };

  // 한 프레임의 예외가 루프를 영구히 멈추지 않게 한다: 예외는 기록하고, rAF 는 항상 다시 건다.
  // 연속 실패가 이어지면 '문제가 생겼다' 안내 화면을 띄운다 (guard.ts FrameHealth).
  const frameHealth = new FrameHealth();
  const frame = (now: number): void => {
    try {
      frameBody(now);
      frameHealth.ok();
    } catch (err) {
      console.error('[frame] 프레임 처리 중 오류', err);
      if (frameHealth.fail()) {
        showOverlay(document, {
          id: 'abraham-frame-fatal',
          text: '게임을 계속 진행할 수 없는 문제가 생겼다. 새로고침하면 마지막 저장에서 이어진다',
          button: { label: '새로고침', onClick: () => location.reload() },
        });
      }
    } finally {
      requestAnimationFrame(frame);
    }
  };

  // 전역 오류도 조용히 삼키지 않고 기록한다 (토스트는 10초에 한 번만)
  let lastErrorToast = -1e9;
  const reportGlobalError = (what: string, err: unknown): void => {
    console.error('[' + what + ']', err);
    if (state.playSeconds - lastErrorToast > ERROR_TOAST_GAP) {
      lastErrorToast = state.playSeconds;
      hud.toast('global-error', null, tr('문제가 생겼다. 계속 이상하면 새로고침하자'));
    }
  };

  return {
    frameBody,
    start() {
      window.addEventListener('error', (e) => reportGlobalError('error', e.error ?? e.message));
      window.addEventListener('unhandledrejection', (e) => reportGlobalError('unhandledrejection', e.reason));
      requestAnimationFrame(frame);
    },
  };
}
