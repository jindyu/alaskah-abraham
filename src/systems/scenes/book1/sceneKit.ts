import * as THREE from 'three';
import { afterCutsceneEnds, type Step } from '../../cutscene/cutscene';
import { Actor, type ActorPose, type EmoteType } from '../../../entities/actor';
import type { Beat } from '../../../data/chapterSpec/schema';
import type { StageId } from '../../../world/stageManager';
import { beatStep } from '../frame/chapterEntry';
import type { SceneContext } from './book1Scenes';

/**
 * 1권 결과 장면의 공용 도구: 연출용 임시 인물(SceneCast), 걷기·카메라 미끄러짐 단계, 명세 대사 엮기(weave).
 * 단계를 만들 때만 할당한다 — animate 의 frame 콜백은 미리 만든 숫자 버퍼·객체만 만진다.
 */

/** 위치 (x, 바닥 높이 y, z) — 단계를 만들 때 한 번 만들고 do 단계에서 값을 채운다 */
export interface P3 { x: number; y: number; z: number }
export const p3 = (x = 0, y = 0, z = 0): P3 => ({ x, y, z });
export function setP3(p: P3, x: number, y: number, z: number): P3 { p.x = x; p.y = y; p.z = z; return p; }

// ─────────────────────────────────────────────────────────────
// 연출용 임시 인물
// ─────────────────────────────────────────────────────────────
/** 지금 무대 위에 살아 있는 연출 인물 묶음 (끊긴 장면이 남긴 인물을 다음 장면이 치운다) */
let live: SceneCast | null = null;

export class SceneCast {
  /** 이름 → 인물 (do 단계에서 채운다) */
  readonly a: Record<string, Actor | undefined> = {};
  private readonly list: Actor[] = [];
  private readonly extras: THREE.Object3D[] = [];

  /** 지난 장면의 남은 인물을 치우고 이 묶음을 살아 있는 묶음으로 */
  begin(): void {
    if (live && live !== this) live.clear();
    live = this;
  }

  /** 인물을 무대에 세운다. y=서 있는 바닥 높이 (자세를 바꿔도 유지된다) */
  spawn(c: SceneContext, key: string, castId: string, x: number, z: number, opts: { y?: number; face?: number; pose?: ActorPose; prop?: string } = {}): Actor {
    const old = this.a[key];
    if (old) this.remove(old);
    const actor = new Actor(`b1r_${key}`, castId);
    actor.root.name = `b1r_${key}`;
    actor.root.userData.baseY = opts.y ?? 0;
    actor.root.userData.b1Temp = true;
    actor.root.position.set(x, opts.y ?? 0, z);
    if (opts.prop) actor.attachProp(opts.prop);
    if (opts.face !== undefined) actor.face(opts.face);
    if (opts.pose) pose(actor, opts.pose);
    const host = c.stageManager?.stage?.root ?? c.scene;
    host?.add(actor.root);
    this.a[key] = actor;
    this.list.push(actor);
    return actor;
  }

  /** 인물이 아닌 임시 물체 (실루엣 등) — clear 때 함께 치운다 */
  add(c: SceneContext, obj: THREE.Object3D): THREE.Object3D {
    const host = c.stageManager?.stage?.root ?? c.scene;
    obj.userData.b1Temp = true;
    host?.add(obj);
    this.extras.push(obj);
    return obj;
  }

  private remove(actor: Actor): void {
    actor.root.parent?.remove(actor.root);
    actor.dispose();
    const i = this.list.indexOf(actor);
    if (i >= 0) this.list.splice(i, 1);
  }

  clear(): void {
    for (const actor of this.list) {
      actor.root.parent?.remove(actor.root);
      actor.dispose();
    }
    this.list.length = 0;
    for (const k of Object.keys(this.a)) delete this.a[k];
    for (const o of this.extras) o.parent?.remove(o);
    this.extras.length = 0;
    if (live === this) live = null;
  }

  get size(): number { return this.list.length; }
}

/** 남아 있는 연출 인물을 모두 치운다 (장 선택 등으로 장면이 끊긴 뒤) */
export function clearSceneCast(): void { live?.clear(); restoreRoof(); }

/** 자세를 바꾸되 서 있는 높이는 지킨다 (Actor.setPose 는 root.y 를 0 으로 되돌린다) */
export function pose(actor: Actor | undefined, p: ActorPose): void {
  if (!actor) return;
  actor.setPose(p);
  const base = (actor.root.userData.baseY as number | undefined) ?? 0;
  actor.root.position.y += base;
}

export function emote(actor: Actor | undefined, e: EmoteType, sec = 2.2): void {
  actor?.showBubble(e, sec);
}

/** 인물을 (x,z) 쪽으로 돌린다 */
export function turnTo(actor: Actor | undefined, x: number, z: number): void {
  if (!actor) return;
  actor.face(Math.atan2(x - actor.root.position.x, z - actor.root.position.z));
}

// ─────────────────────────────────────────────────────────────
// 걷기 단계
// ─────────────────────────────────────────────────────────────
export interface Track { key: string; from: P3; to: P3 }
export const track = (key: string): Track => ({ key, from: p3(), to: p3() });

/** 지금 자리에서 (x,y,z) 로 가는 길 */
export function aim(cast: SceneCast, t: Track, x: number, y: number, z: number): void {
  const a = cast.a[t.key];
  if (a) setP3(t.from, a.root.position.x, (a.root.userData.baseY as number | undefined) ?? 0, a.root.position.z);
  setP3(t.to, x, y, z);
}

const smooth = (p: number): number => p * p * (3 - 2 * p);

/**
 * 여러 인물이 함께 걷는 단계. 끝나면 도착점에서 endPose (null 이면 자세 유지).
 * cam 이 있으면 카메라도 함께 미끄러진다.
 */
export function walkStep(c: SceneContext, cast: SceneCast, tracks: Track[], sec: number, cam?: CamGlide, endPose: ActorPose | null = 'stand', extra?: (p: number) => void): Step {
  const last = new Float64Array(1);
  return {
    animate: sec,
    frame: (p: number) => {
      const dt = Math.max(0, (p - last[0]) * sec);
      last[0] = p >= 1 ? 0 : p;
      for (let i = 0; i < tracks.length; i++) {
        const t = tracks[i];
        const a = cast.a[t.key];
        if (!a) continue;
        const f = t.from, g = t.to;
        const x = f.x + (g.x - f.x) * p;
        const z = f.z + (g.z - f.z) * p;
        const dx = g.x - f.x, dz = g.z - f.z;
        if (dx * dx + dz * dz > 1e-4) a.face(Math.atan2(dx, dz));
        if (p < 1) a.updateAnimation(dt, true);
        else {
          a.root.userData.baseY = g.y;
          if (endPose) pose(a, endPose);
        }
        a.root.position.set(x, f.y + (g.y - f.y) * p, z);
      }
      if (cam) cam.apply(c, smooth(p));
      if (extra) extra(p);
    },
  };
}

// ─────────────────────────────────────────────────────────────
// 카메라
// ─────────────────────────────────────────────────────────────
/** 카메라 미끄러짐: 초점·기울기·화각을 from → to 로 (값은 do 단계에서 채운다) */
export class CamGlide {
  readonly from = p3();
  readonly to = p3();
  /** [기울기 from, to, 화각 from, to] — NaN 이면 건드리지 않음 */
  readonly lens = new Float64Array([NaN, NaN, NaN, NaN]);
  set(fx: number, fy: number, fz: number, tx: number, ty: number, tz: number): this {
    setP3(this.from, fx, fy, fz);
    setP3(this.to, tx, ty, tz);
    return this;
  }
  tilt(a: number, b: number): this { this.lens[0] = a; this.lens[1] = b; return this; }
  framing(a: number, b: number): this { this.lens[2] = a; this.lens[3] = b; return this; }
  apply(c: SceneContext, p: number): void {
    const f = this.from, t = this.to, L = this.lens;
    c.setCameraFocus(f.x + (t.x - f.x) * p, f.y + (t.y - f.y) * p, f.z + (t.z - f.z) * p);
    if (L[0] === L[0]) c.renderer.setTilt(L[0] + (L[1] - L[0]) * p);
    if (L[2] === L[2]) c.renderer.setFraming(L[2] + (L[3] - L[2]) * p);
  }
}

export function glideStep(c: SceneContext, cam: CamGlide, sec: number): Step {
  return { animate: sec, frame: (p: number) => cam.apply(c, smooth(p)) };
}

/** 카메라를 한 자리에 (컷) */
export function camAt(c: SceneContext, x: number, y: number, z: number, tilt?: number, framing?: number): void {
  c.setCameraFocus(x, y, z);
  if (tilt !== undefined) c.renderer.setTilt(tilt);
  if (framing !== undefined) c.renderer.setFraming(framing);
}

// ─────────────────────────────────────────────────────────────
// 무대·정리
// ─────────────────────────────────────────────────────────────
/** 무대가 다르면 불러온다 (개발 훅처럼 장 밖에서 장면만 재생할 때) */
export function ensureStage(c: SceneContext, id: StageId): void {
  const sm = c.stageManager;
  if (!sm) return;
  if (sm.stage?.id !== id) sm.loadStage(id);
}

/** 장면을 연다: 지난 연출 인물 치우기, 주인공 숨기기 */
export function openScene(c: SceneContext, cast: SceneCast): void {
  cast.begin();
  c.hud.cinematicTitle = null;
  c.player.root.visible = false;
}

/** 장면을 닫는다: 연출 인물 치우기, 기울기·화각·제목 되돌리기, 주인공 보이기 */
export function closeScene(c: SceneContext, cast: SceneCast): void {
  cast.clear();
  c.renderer.resetTilt();
  c.hud.cinematicTitle = null;
  if (c.beam) c.beam.strength = 0;
  c.player.root.visible = true;
}

/** 지금 장면이 건 확대 배율 (1 = 평소) */
const zoomState = new Uint8Array(1);
/**
 * 근접 컷: 정수 배율 확대(픽셀이 반듯하게 유지됨). 화각(framing)은 1 아래로 내려가지 않으므로 인물 단독·근접 샷은 이것으로.
 * 컷신이 끝나면(정상·건너뛰기) 1 로 되돌린다.
 */
export function zoomTo(c: SceneContext, z: number): void {
  const r = c.renderer as { setZoom?: (z: number) => void };
  if (typeof r.setZoom !== 'function') return;
  // 되돌리기는 가장 최근에 확대를 건 장면 몫만 (앞 장면이 끝나며 부르는 되돌리기가 다음 장의 도입 확대를 풀지 않게 — 세대 번호로 가린다)
  if (z > 1) {
    const gen = ++zoomGen[0];
    afterCutsceneEnds(() => { if (zoomGen[0] !== gen) return; zoomState[0] = 0; r.setZoom?.(1); });
  }
  zoomState[0] = z > 1 ? z : 0;
  r.setZoom(z);
}
/** 확대를 건 차례 번호 */
const zoomGen = new Uint32Array(1);

// ─────────────────────────────────────────────────────────────
// 지붕 걷어 내기 (공방 안 장면)
// ─────────────────────────────────────────────────────────────
/** 걷어 낸 재질과 원래 값 (컷신이 끝나면 되돌린다) */
const cutMats: Array<{ m: THREE.Material; planes: THREE.Plane[] | null; inter: boolean }> = [];
let cutRenderer: THREE.WebGLRenderer | null = null;
let cutLocalWas = false;
/** 무대가 제공한 지붕 끄기를 쓴 경우 되돌리는 함수 */
let ownRoofOff: (() => void) | null = null;

/** 지붕 걷기를 되돌린다 (컷신이 끝날 때 저절로 — 건너뛰어도) */
export function restoreRoof(): void {
  if (ownRoofOff) { const f = ownRoofOff; ownRoofOff = null; f(); }
  for (const e of cutMats) { e.m.clippingPlanes = e.planes; e.m.clipIntersection = e.inter; e.m.needsUpdate = true; }
  cutMats.length = 0;
  if (cutRenderer) { cutRenderer.localClippingEnabled = cutLocalWas; cutRenderer = null; }
}

/**
 * 상자(x0..x1, z0..z1) 안에서 높이 y 위를 잘라 낸다 — 공방 지붕을 걷고 안을 위에서 들여다보는 컷.
 * 무대가 지붕 걷기를 제공하면(urDetails.setRoofCut) 그것을 쓰고, 없으면 무대 재질에 교집합 절단면을 건다.
 * 상자 밖(이웃집·종려나무)은 그대로다. 컷신이 끝나면(정상·건너뛰기) 되돌린다 — hold=true 면 다음 장면·장 이동까지 둔다
 * (5장 아침 장면 → 선택 → 결과 장면이 같은 걷힌 공방을 본다).
 */
export function cutRoof(c: SceneContext, x0: number, x1: number, z0: number, z1: number, y: number, hold = false): void {
  const st = c.stageManager?.stage as { root?: THREE.Object3D; urDetails?: { setRoofCut?: (cut: boolean) => void; roofCut?: boolean } } | null | undefined;
  const ur = st?.urDetails;
  restoreRoof();
  if (ur && typeof ur.setRoofCut === 'function') {
    // 무대가 지붕 걷기를 제공한다 (ur.ts setRoofCut — 3·5장은 applyChapter 가 이미 걷어 둔다): 원래 상태로 되돌린다
    const was = !!ur.roofCut;
    ur.setRoofCut(true);
    ownRoofOff = () => ur.setRoofCut?.(was);
    if (!hold) afterCutsceneEnds(restoreRoof);
    return;
  }
  const gl = (c.renderer as { renderer?: THREE.WebGLRenderer }).renderer;
  if (!st?.root || !gl) return;
  const planes = [
    new THREE.Plane(new THREE.Vector3(0, -1, 0), y),
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), x0),
    new THREE.Plane(new THREE.Vector3(1, 0, 0), -x1),
    new THREE.Plane(new THREE.Vector3(0, 0, -1), z0),
    new THREE.Plane(new THREE.Vector3(0, 0, 1), -z1),
  ];
  const seen = new Set<THREE.Material>();
  st.root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || o.userData.b1Temp) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of list) {
      if (!m || seen.has(m)) continue;
      seen.add(m);
      cutMats.push({ m, planes: m.clippingPlanes, inter: m.clipIntersection });
      m.clippingPlanes = planes;
      m.clipIntersection = true;
      m.needsUpdate = true;
    }
  });
  cutRenderer = gl;
  cutLocalWas = gl.localClippingEnabled;
  gl.localClippingEnabled = true;
  if (!hold) afterCutsceneEnds(restoreRoof);
}

// ─────────────────────────────────────────────────────────────
// 명세 대사 엮기
// ─────────────────────────────────────────────────────────────
/**
 * 명세의 결과 대사(lines)를 차례대로 모두 읽히고, 그 사이사이에 연출 단계를 끼운다.
 * before[i] = i 번째 대사 앞에 끼울 단계. 대사 수가 바뀌어도 모든 대사가 정확히 한 번, 순서대로 나온다.
 */
export function weave(lines: ReadonlyArray<Beat>, before: Record<number, Step[]>, opening: Step[], closing: Step[]): Step[] {
  const out: Step[] = [...opening];
  for (let i = 0; i < lines.length; i++) {
    const pre = before[i];
    if (pre) for (const s of pre) out.push(s);
    out.push(beatStep(lines[i]));
  }
  // 대사 수보다 큰 번호에 걸린 연출도 버리지 않는다
  const keys = Object.keys(before).map(Number).filter((k) => k >= lines.length).sort((x, y) => x - y);
  for (const k of keys) for (const s of before[k]) out.push(s);
  for (const s of closing) out.push(s);
  return out;
}

// ─────────────────────────────────────────────────────────────
// 샷 측정 상자 (docs/BOOK1_PLAN.md §10-1)
// ─────────────────────────────────────────────────────────────
const MEASURE_GEO = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
/** 그려지지 않는 재질 (material.visible=false) — 측정기는 Object3D.visible 만 보므로 경계 상자에는 들어간다 */
const MEASURE_MAT = new THREE.MeshBasicMaterial({ visible: false });
/**
 * 무대에 합쳐 구워져 따로 잡을 수 없는 소품(화로·모래판·선반·왕좌 등)의 자리와 크기를 샷 표식(shotMark)에 넘기는 상자.
 * 화면에는 그려지지 않는다. 같은 이름이면 무대 위의 것을 다시 쓴다 (무대를 바꾸면 무대와 함께 치워진다).
 * (cx, y0, cz) = 바닥 가운데, (w, h, d) = 소품의 실제 폭·높이·깊이.
 */
export function measureBox(c: SceneContext, name: string, cx: number, y0: number, cz: number, w: number, h: number, d: number): THREE.Object3D {
  const host = c.stageManager?.stage?.root ?? c.scene;
  const key = `shot_${name}`;
  let m = host?.getObjectByName(key) as THREE.Mesh | undefined;
  if (!m) {
    m = new THREE.Mesh(MEASURE_GEO, MEASURE_MAT);
    m.name = key;
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = false;
    host?.add(m);
  }
  m.position.set(cx, y0, cz);
  m.scale.set(w, h, d);
  return m;
}

// ─────────────────────────────────────────────────────────────
// 장면 빛 (결과 장면 동안만 낮밤 빛을 덮어쓴다)
// ─────────────────────────────────────────────────────────────
/** 덮어쓰기 전 값: [해 세기, 반구광 세기, 해 r,g,b, 반구광 r,g,b, 하늘 r,g,b, 쓰는 중] */
const moodWas = new Float64Array(13);
/**
 * 결과 장면 동안 해·반구광을 어둡게(k) 하고 색을 입힌다(tint 0xRRGGBB) — 예: 7장 풀무불을 더 어둡고 붉게.
 * sky 가 있으면 하늘색도 바꾼다. 컷신이 끝나면(정상·건너뛰기) 원래 값으로 되돌린다. 무대 빛(점광원)은 건드리지 않는다.
 */
export function moodLight(c: SceneContext, k: number, tint: number, sky?: number): void {
  const L = c.lights;
  if (!L) return;
  const bg = c.scene?.background as THREE.Color | null | undefined;
  if (moodWas[12] === 0) {
    moodWas[0] = L.sun.intensity; moodWas[1] = L.hemi.intensity;
    moodWas[2] = L.sun.color.r; moodWas[3] = L.sun.color.g; moodWas[4] = L.sun.color.b;
    moodWas[5] = L.hemi.color.r; moodWas[6] = L.hemi.color.g; moodWas[7] = L.hemi.color.b;
    if (bg && (bg as THREE.Color).isColor) { moodWas[8] = bg.r; moodWas[9] = bg.g; moodWas[10] = bg.b; moodWas[11] = 1; } else moodWas[11] = 0;
    moodWas[12] = 1;
    afterCutsceneEnds(() => restoreMood(c));
  }
  const t = new THREE.Color(tint);
  L.sun.intensity = moodWas[0] * k;
  L.hemi.intensity = moodWas[1] * k;
  L.sun.color.setRGB(moodWas[2] * t.r, moodWas[3] * t.g, moodWas[4] * t.b);
  L.hemi.color.setRGB(moodWas[5] * t.r, moodWas[6] * t.g, moodWas[7] * t.b);
  if (sky !== undefined && bg && (bg as THREE.Color).isColor) bg.setHex(sky);
}

/** moodLight 를 되돌린다 (컷신이 끝날 때 저절로) */
export function restoreMood(c: SceneContext): void {
  if (moodWas[12] === 0) return;
  moodWas[12] = 0;
  const L = c.lights;
  if (!L) return;
  L.sun.intensity = moodWas[0]; L.hemi.intensity = moodWas[1];
  L.sun.color.setRGB(moodWas[2], moodWas[3], moodWas[4]);
  L.hemi.color.setRGB(moodWas[5], moodWas[6], moodWas[7]);
  const bg = c.scene?.background as THREE.Color | null | undefined;
  if (moodWas[11] === 1 && bg && (bg as THREE.Color).isColor) bg.setRGB(moodWas[8], moodWas[9], moodWas[10]);
}

/**
 * 도입 연출(staging)이 무대에 세워 두고 간 인물을 결과 장면 동안 숨긴다 — 결과 장면은 자기 인물로 다시 세운다
 * (예: 11장 조우지에 서 있던 니므롯이 엉킴 뒤에도 서 있었다). (x,z) 반경 r 안의, 무대 root 바로 아래 연출 인물이 아닌 묶음 중
 * Actor 묶음만. 컷신이 끝나면 되돌린다 (restore=false 면 그대로 둔다 — 11장: 쓰러진 니므롯이 추격 중에 다시 서 있지 않게).
 */
/** Actor 의 뿌리 묶음인가 (다리 둘 + 몸통, 몸통 안에 1.85 높이의 말풍선 자리) — 무대 소품 묶음과 가른다 */
function isActorRoot(o: THREE.Object3D): boolean {
  if (o.children.length !== 3) return false;
  const body = o.children[2];
  for (const ch of body.children) if (ch.type === 'Group' && Math.abs(ch.position.y - 1.85) < 1e-3) return true;
  return false;
}

export function hideStrays(c: SceneContext, x: number, z: number, r: number, restore = true): void {
  const root = c.stageManager?.stage?.root;
  if (!root) return;
  const hidden: THREE.Object3D[] = [];
  for (const o of root.children) {
    if (o.userData.b1Temp || !o.visible || (o as THREE.Group).type !== 'Group') continue;
    const p = o.position;
    if (p.x === 0 && p.z === 0) continue;
    if (Math.hypot(p.x - x, p.z - z) > r) continue;
    if (!isActorRoot(o)) continue;
    o.visible = false;
    hidden.push(o);
  }
  if (restore && hidden.length > 0) afterCutsceneEnds(() => { for (const o of hidden) o.visible = true; });
}
