import {
  CapsuleGeometry, CylinderGeometry, Mesh, MeshLambertMaterial, PCFSoftShadowMap, PerspectiveCamera,
  Scene, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Loop } from '../core/loop.ts';
import { noteError } from '../core/diagnostics.ts';
import { applyLighting, type StageLights } from '../world/stage/lighting.ts';
import { findMarker, type Marker, type MarkerKind } from '../world/stage/markers.ts';
import { fitVerticalFov, shotFovFromProps } from '../world/camera/shotFov.ts';
import { gradeOrDefault } from '../world/render/grades.ts';
import { setTerrainDetailDefault } from '../world/terrain/terrainMaterial.ts';
import { updateWater } from '../world/render/water.ts';
import { PostPipeline } from '../world/render/post.ts';
import { createSky } from '../world/render/sky.ts';
import { setRim } from '../world/render/toon.ts';
import { loadActor, type Actor } from '../world/actors/actorLoader.ts';
import { placeActor, type ActorPlacement } from '../world/actors/placement.ts';
import { loadStage, type LoadedStage } from '../world/stage/stageLoader.ts';

/**
 * 개발 뷰어: 무대를 불러 카메라로 돌려 본다.
 * 주소 인자: ?stage=<id> &time=afternoon|dusk &freeze=1 (자동 회전·탐침 멈춤)
 *   &shot=<id>  무대의 구도 마커 cam_<id> 로 본다 (세로 화면이면 cam_<id>_p 가 있으면 그것). 숫자 키 1~9 로 구도 전환
 *   &clean=1    HUD·마커 기둥·탐침을 숨긴다 (콘티·비교 촬영용)
 *   &cam=near   출발점 뒤 가까이 (사람 눈높이에 가까운 구도로 비교할 때)
 *   &grade=present|tent  색 등급 (기본 present)  ·  &bloom=1 블룸 켜기  ·  &post=0 후처리 끄기(비교용)
 *   &scatter=0  식생 흩뿌리기 끄기(측정용)  ·  &detail=0 지형 세부 무늬 끄기(비교용)
 *   &actors=<set>  public/actors/_test/<set>/ 의 인물(esau·abraham_old)을 마커 act_<id> 에 놓는다 (r1·r55·r40·r25; 없으면 인물 없음)
 *   &pose_esau=<클립>  &pose_abraham=<클립>  포즈 클립 접두사 (기본 kneel / lie)  ·  &expr=worry  두 인물 표정 worry=1
 *   &time=night 도 있다 (등불은 무대 마커 light=lamp 에서)
 */
export interface ViewerState {
  ready: boolean;
  error: string | null;
  stageId: string;
  time: string;
  /** 색 등급 이름, 블룸·후처리 켜짐 */
  grade: string;
  bloom: boolean;
  post: boolean;
  /** 지금 보는 구도 id (없으면 '') */
  shot: string;
  fps: number;
  frames: number;
  triangles: number;
  drawCalls: number;
  terrainMs: number;
  loadMs: number;
  terrainTriangles: number;
  chunks: number;
  markers: string[];
  /** 탐침(지형 위를 도는 작은 기둥)의 발 높이와 지형 높이 차 — 0 이어야 한다 */
  probeGap: number;
}

/**
 * 인물 배치표: 마커 id → 파일·기본 포즈·보정. 마커 회전이 없어(항등) 앞이 glTF -Z 이므로 보정이 필요하면 여기서 한다 (무대 데이터는 건드리지 않는다).
 */
const ACTOR_DEFS: Record<string, { file: string; pose: string; placement: ActorPlacement }> = {
  abraham: { file: 'abraham_old', pose: 'lie', placement: { dy: 0.03 } },
  esau: { file: 'esau', pose: 'kneel', placement: {} },
};

/** 무대 소품에 들어 있는 인물 자리표시 상자 (실제 인물을 켜면 뺀다) */
const PLACEHOLDER_NODES = ['abraham', 'abraham_head', 'esau', 'esau_head'];

const MARKER_COLORS: Record<MarkerKind, string> = {
  spawn: '#2f9e44', gate: '#7048e8', act: '#f08c00', cam: '#1c7ed6', path: '#868e96',
};

export function startViewer(container: HTMLElement): ViewerState {
  const q = new URLSearchParams(location.search);
  const stageId = q.get('stage') ?? 'test_dunes';
  const freeze = q.get('freeze') === '1';
  const camNear = q.get('cam') === 'near';
  const clean = q.get('clean') === '1';
  const actorSet = q.get('actors');
  const expr = q.get('expr');
  const actors: Actor[] = [];
  if (q.get('detail') === '0') setTerrainDetailDefault(0);
  let shotId = q.get('shot');
  let shot: Marker | null = null;
  let shotFov = 45;
  const [gradeName, grade] = gradeOrDefault(q.get('grade'));
  const state: ViewerState = {
    ready: false, error: null, stageId, time: q.get('time') ?? '', shot: shotId ?? '', fps: 0, frames: 0,
    grade: gradeName, bloom: q.get('bloom') === '1', post: q.get('post') !== '0',
    triangles: 0, drawCalls: 0, terrainMs: 0, loadMs: 0, terrainTriangles: 0, chunks: 0, markers: [], probeGap: 0,
  };

  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  const post = new PostPipeline(renderer);
  post.enabled = state.post;
  post.bloom = state.bloom;
  post.setGrade(grade);

  const scene = new Scene();
  const sky = createSky();
  scene.add(sky.mesh);
  const camera = new PerspectiveCamera(45, 1, 0.15, 3500);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.autoRotate = !freeze;
  controls.autoRotateSpeed = 0.35;
  controls.maxPolarAngle = Math.PI * 0.48;

  const hud = document.createElement('div');
  hud.style.cssText = 'position:fixed;left:8px;top:8px;padding:6px 8px;font:12px/1.4 ui-monospace,monospace;'
    + 'color:#fff;background:rgba(0,0,0,.45);border-radius:6px;pointer-events:none;white-space:pre';
  if (!clean) container.appendChild(hud);

  const resize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setSize(w, h);
    post.setSize();
    camera.aspect = w / h;
    if (shot) camera.fov = fitVerticalFov(shotFov, camera.aspect);
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  let stage: LoadedStage | null = null;
  let lights: StageLights | null = null;
  const probe = new Mesh(new CapsuleGeometry(0.35, 1.1, 4, 8), new MeshLambertMaterial({ color: '#c92a2a' }));
  probe.castShadow = true;
  const probeCenter = new Vector3();
  let probeAngle = 0;
  let fpsFrames = 0;
  let fpsTime = 0;
  let hudTime = 0;
  let waterTime = 0;

  const loop = new Loop((dt) => {
    if (!shot) controls.update(dt);
    if (!freeze) waterTime += dt; // freeze=1(QA 촬영)이면 수면도 멈춰 같은 화면
    if (!freeze) for (let i = 0; i < actors.length; i++) actors[i].update(dt);
    updateWater(waterTime);
    if (stage) {
      if (!freeze) probeAngle += dt * 0.25;
      const px = probeCenter.x + Math.cos(probeAngle) * 18;
      const pz = probeCenter.z + Math.sin(probeAngle) * 18;
      const ground = stage.grid.heightAt(px, pz);
      probe.position.set(px, ground + 0.9, pz);
      state.probeGap = probe.position.y - 0.9 - ground;
    }
    sky.follow(camera);
    post.render(scene, camera);
    state.frames++;
    fpsFrames++;
    fpsTime += dt;
    if (fpsTime >= 1) {
      state.fps = Math.round(fpsFrames / fpsTime);
      fpsFrames = 0;
      fpsTime = 0;
    }
    state.triangles = post.stats.triangles;
    state.drawCalls = post.stats.calls;
    hudTime += dt;
    if (hudTime >= 0.5) {
      hudTime = 0;
      hud.textContent = `${state.stageId} · ${state.time} · ${state.post ? state.grade : 'no post'}${state.bloom ? ' + bloom' : ''}${state.shot ? ` · ${state.shot}` : ''}\nfps ${state.fps}  tris ${state.triangles}  calls ${state.drawCalls}\n`
        + `terrain ${state.terrainMs.toFixed(0)}ms (${state.terrainTriangles} tris, ${state.chunks} chunks)  load ${state.loadMs.toFixed(0)}ms`;
    }
  }, undefined, (n) => fail(new Error(`render loop stopped after ${n} consecutive failures`)));

  function fail(err: unknown) {
    noteError('viewer', err);
    state.error = err instanceof Error ? err.message : String(err);
    hud.textContent = `오류: ${state.error}`;
    hud.style.background = 'rgba(160,20,20,.85)';
  }

  loadStage(stageId, { scatter: q.get('scatter') !== '0', dropNodes: actorSet ? PLACEHOLDER_NODES : undefined })
    .then((s) => {
      stage = s;
      scene.add(s.root);
      lights = applyLighting(scene, s.manifest, state.time || s.manifest.sun.time, s.markers);
      state.time = lights.time;
      sky.set({
        zenith: lights.preset.zenith, horizon: lights.preset.fog, glowColor: lights.preset.glowColor,
        glow: lights.preset.glow, glowTightness: lights.preset.glowTightness,
      }, lights.sunDir);
      setRim(lights.preset.rimColor, lights.preset.rimStrength);
      Object.assign(state, {
        terrainMs: s.stats.terrainMs, loadMs: s.stats.loadMs,
        terrainTriangles: s.stats.terrainTriangles, chunks: s.stats.chunks,
        markers: s.markers.map((m) => m.name),
      });
      for (const m of s.markers) {
        if (clean) break;
        const pin = new Mesh(new CylinderGeometry(0.25, 0.25, 2.4, 6), new MeshLambertMaterial({ color: MARKER_COLORS[m.kind] }));
        pin.position.copy(m.position).add(new Vector3(0, 1.2, 0));
        pin.name = `pin:${m.name}`;
        s.root.add(pin);
      }
      const spawn = findMarker(s.markers, 'spawn', 'player');
      if (spawn) probeCenter.copy(spawn.position);
      if (!clean) s.root.add(probe);
      placeCamera(s);
      return actorSet ? addActors(s) : undefined;
    })
    .then(() => { state.ready = true; })
    .catch(fail);

  /** &actors=<set>: 무대 마커 act_<id> 에 인물을 놓는다. 무대 root 에 붙이므로 무대와 함께 해제된다. */
  async function addActors(s: LoadedStage): Promise<void> {
    if (!/^[a-z0-9_]+$/.test(actorSet ?? '')) throw new Error(`actors '${actorSet}': invalid set name`);
    await Promise.all(Object.entries(ACTOR_DEFS).map(async ([id, def]) => {
      const marker = findMarker(s.markers, 'act', id);
      if (!marker) return; // 이 무대에 자리가 없는 인물
      const pose = q.get(`pose_${id}`) ?? def.pose;
      const actor = await loadActor(id, `./actors/_test/${actorSet}/${def.file}.glb`, { pose });
      if (!actor.poseName) throw new Error(`actor '${id}': no clip '${pose}'`);
      if (expr) actor.setExpression(expr, 1);
      placeActor(actor.root, marker, def.placement);
      s.root.add(actor.root);
      actors.push(actor);
    }));
  }

  /** 구도 마커로 카메라를 놓는다. 세로 화면이면 세로용(cam_<id>_p)이 있으면 그것을 쓴다. */
  function useShot(s: LoadedStage, id: string): boolean {
    const portrait = camera.aspect < 1;
    const m = (portrait ? findMarker(s.markers, 'cam', `${id}_p`) : undefined) ?? findMarker(s.markers, 'cam', id);
    if (!m) return false;
    shot = m;
    shotId = id;
    state.shot = id;
    shotFov = shotFovFromProps(m.props);
    // 구도는 고정이다: 궤도 조작을 끈다 (OrbitControls 의 각도 제한이 올려다보는 구도를 비틀어 버린다)
    controls.autoRotate = false;
    controls.enabled = false;
    camera.position.copy(m.position);
    camera.quaternion.copy(m.quaternion);
    resize();
    return true;
  }

  // 숫자 키 1~9: 무대의 구도 마커를 차례로 (세로용 _p 는 빼고)
  window.addEventListener('keydown', (e) => {
    if (!stage || e.key < '1' || e.key > '9') return;
    const cams = stage.markers.filter((m) => m.kind === 'cam' && !m.id.endsWith('_p'));
    const m = cams[Number(e.key) - 1];
    if (m) useShot(stage, m.id);
  });

  /** &shot 이 있으면 그 구도, 아니면 cam_overview 마커, 없으면 무대를 비스듬히 내려다본다. */
  function placeCamera(s: LoadedStage) {
    if (shotId && useShot(s, shotId)) return;
    if (shotId) fail(new Error(`shot '${shotId}': no marker cam_${shotId}`));
    const cam = findMarker(s.markers, 'cam', 'overview');
    const fwd = new Vector3();
    if (cam) {
      camera.position.copy(cam.position);
      camera.quaternion.copy(cam.quaternion);
      camera.getWorldDirection(fwd);
    } else {
      const r = Math.max(...s.manifest.terrain.size) * 0.55;
      camera.position.set(r * 0.6, r * 0.45, r * 0.6);
      fwd.set(-0.6, -0.45, -0.6).normalize();
    }
    const spawn = findMarker(s.markers, 'spawn', 'player');
    if (camNear && spawn) {
      // 사람 눈높이에 가까운 구도: 출발점 9m 뒤, 4.5m 위에서 앞쪽 12m 를 본다
      const h = new Vector3(fwd.x, 0, fwd.z).normalize();
      const look = spawn.position.clone().addScaledVector(h, 12);
      look.y = s.grid.heightAt(look.x, look.z);
      camera.position.copy(spawn.position).addScaledVector(h, -9);
      camera.position.y = s.grid.heightAt(camera.position.x, camera.position.z) + 4.5;
      camera.lookAt(look);
      controls.target.copy(look);
      controls.update();
      return;
    }
    // 시선이 지형에 닿는 곳을 회전 중심으로 (닿지 않으면 원점)
    const p = camera.position.clone();
    controls.target.set(0, s.grid.heightAt(0, 0), 0);
    for (let k = 0; k < 400; k++) {
      p.addScaledVector(fwd, 1.5);
      if (p.y <= s.grid.heightAt(p.x, p.z)) {
        controls.target.copy(p);
        break;
      }
    }
    controls.update();
  }

  loop.start();
  return state;
}
