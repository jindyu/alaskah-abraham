import * as THREE from 'three';
import { PatrolStealth, type VisionCone } from '../kit/patrolStealth';
import type { KitRunOpts } from './kitDriver';

/**
 * 순찰 시야를 바닥 부채꼴로 보이게 한다 (8장 밤거리·11장 들판). kit 가 시작될 때 한 번 짓고 (원뿔마다 부채꼴 하나 +
 * 원점에 횃불 든 파수꾼 하나), 프레임마다 회전만 바꾸며 (할당 없음), kit 가 내려가면 장면에서 빼고 부채꼴 도형을 버린다.
 * 파수꾼 도형·재질은 모듈에서 한 번만 만들어 공유한다 (무대가 바뀌어도 버리지 않는다).
 */

const FAN_SEGMENTS = 18;
const FAN_Y = 0.04;
const CALM = 0xffb347, WARY = 0xff7a2a, ALERT = 0xff4a2a;

let shared: {
  fanMat: THREE.MeshBasicMaterial; edgeMat: THREE.MeshBasicMaterial;
  body: THREE.BoxGeometry; head: THREE.BoxGeometry; stick: THREE.BoxGeometry; flame: THREE.BoxGeometry;
  bodyMat: THREE.MeshLambertMaterial; skinMat: THREE.MeshLambertMaterial; woodMat: THREE.MeshLambertMaterial; flameMat: THREE.MeshBasicMaterial;
} | null = null;

function mats(): NonNullable<typeof shared> {
  if (shared) return shared;
  shared = {
    fanMat: new THREE.MeshBasicMaterial({ color: CALM, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
    edgeMat: new THREE.MeshBasicMaterial({ color: CALM, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }),
    body: new THREE.BoxGeometry(0.5, 1.1, 0.34),
    head: new THREE.BoxGeometry(0.32, 0.32, 0.32),
    stick: new THREE.BoxGeometry(0.07, 0.8, 0.07),
    flame: new THREE.BoxGeometry(0.2, 0.26, 0.2),
    bodyMat: new THREE.MeshLambertMaterial({ color: 0x5a3a26 }),
    skinMat: new THREE.MeshLambertMaterial({ color: 0xb07a52 }),
    woodMat: new THREE.MeshLambertMaterial({ color: 0x3a2616 }),
    flameMat: new THREE.MeshBasicMaterial({ color: 0xffc24a }),
  };
  return shared;
}

/** 부채꼴 도형: 원점에서 +x 방향을 가운데로, 각도 angle, 반지름 range (XZ 평면). 바깥 테두리 띠는 따로 */
function fanGeometry(angle: number, range: number, inner: number): THREE.BufferGeometry {
  const pos: number[] = [];
  for (let i = 0; i < FAN_SEGMENTS; i++) {
    const a0 = -angle / 2 + (angle * i) / FAN_SEGMENTS, a1 = -angle / 2 + (angle * (i + 1)) / FAN_SEGMENTS;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    if (inner <= 0) pos.push(0, 0, 0, c1 * range, 0, s1 * range, c0 * range, 0, s0 * range);
    else {
      const r0 = inner;
      pos.push(c0 * r0, 0, s0 * r0, c1 * r0, 0, s1 * r0, c0 * range, 0, s0 * range);
      pos.push(c1 * r0, 0, s1 * r0, c1 * range, 0, s1 * range, c0 * range, 0, s0 * range);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

export interface ConeDecals {
  readonly group: THREE.Group;
  /** 원뿔마다의 부채꼴 (테스트: 회전이 kit 시각을 따르는지) */
  readonly fans: THREE.Object3D[];
  /** 원점의 파수꾼 */
  readonly guards: THREE.Object3D[];
  update(t: number, alert: boolean): void;
  /** 파수꾼 경계 단계 (0 평소 · 1~2 들킨 뒤 — 부채꼴이 붉어지고 횃불이 커진다) */
  setLevel(level: number): void;
  dispose(): void;
}

/** 원뿔들의 바닥 장식을 짓는다 (scene 에 붙인다) */
export function buildConeDecals(scene: THREE.Object3D, cones: readonly VisionCone[]): ConeDecals {
  const m = mats();
  const group = new THREE.Group();
  group.name = 'book1_vision_cones';
  const fans: THREE.Object3D[] = [];
  const guards: THREE.Object3D[] = [];
  const flames: THREE.Object3D[] = [];
  const owned: THREE.BufferGeometry[] = [];
  for (const c of cones) {
    const pivot = new THREE.Group();
    pivot.position.set(c.x, FAN_Y, c.z);
    const fg = fanGeometry(c.angle, c.range, 0), eg = fanGeometry(c.angle, c.range, Math.max(0, c.range - 0.18));
    owned.push(fg, eg);
    const fan = new THREE.Mesh(fg, m.fanMat), edge = new THREE.Mesh(eg, m.edgeMat);
    fan.renderOrder = 2; edge.renderOrder = 3;
    pivot.add(fan, edge);
    pivot.rotation.y = -c.dir;
    group.add(pivot);
    fans.push(pivot);

    // 원점의 파수꾼: 몸·머리·횃불 (시야 쪽을 본다 — 횃불을 앞으로)
    const guard = new THREE.Group();
    guard.position.set(c.x, 0, c.z);
    const body = new THREE.Mesh(m.body, m.bodyMat); body.position.y = 0.55;
    const head = new THREE.Mesh(m.head, m.skinMat); head.position.y = 1.27;
    const stick = new THREE.Mesh(m.stick, m.woodMat); stick.position.set(0.32, 1.0, 0.0);
    const flame = new THREE.Mesh(m.flame, m.flameMat); flame.position.set(0.32, 1.5, 0.0);
    guard.add(body, head, stick, flame);
    flames.push(flame);
    guard.rotation.y = -c.dir;
    group.add(guard);
    guards.push(guard);
  }
  scene.add(group);
  let alive = true;
  let lastAlert = -1;
  let level = 0;
  return {
    group, fans, guards,
    setLevel(n: number): void {
      level = Math.max(0, Math.min(2, n));
      for (let i = 0; i < flames.length; i++) flames[i].scale.setScalar(1 + level * 0.45);
      lastAlert = -1; // 다음 update 에서 색을 다시
    },
    update(t: number, alert: boolean): void {
      if (!alive) return;
      for (let i = 0; i < cones.length; i++) {
        const d = PatrolStealth.coneDir(cones[i], t);
        fans[i].rotation.y = -d;
        guards[i].rotation.y = -d;
      }
      const a = alert ? 9 : level;
      if (a !== lastAlert) {
        lastAlert = a;
        const col = alert ? ALERT : level > 0 ? WARY : CALM;
        m.fanMat.color.setHex(col); m.edgeMat.color.setHex(col);
        m.fanMat.opacity = alert ? 0.32 : 0.22 + level * 0.04;
      }
    },
    dispose(): void {
      if (!alive) return;
      alive = false;
      group.removeFromParent();
      for (const g of owned) g.dispose();
      m.fanMat.color.setHex(CALM); m.edgeMat.color.setHex(CALM); m.fanMat.opacity = 0.22;
      for (let i = 0; i < flames.length; i++) flames[i].scale.setScalar(1);
    },
  };
}

/**
 * 순찰 kit 의 구동 옵션에 시야 장식을 붙인다 (opts 를 그대로 고쳐 돌려준다 — 장 논리가 speedMul 을 바꿔도 같은 객체).
 * getScene 이 null 이면 (테스트 대역) 아무것도 짓지 않는다.
 */
export function withConeDecals(kit: PatrolStealth, opts: KitRunOpts, getScene: () => THREE.Object3D | null | undefined): KitRunOpts & { decals(): ConeDecals | null } {
  let decals: ConeDecals | null = null;
  const prevTick = opts.onTick, prevStart = opts.onStart, prevStop = opts.onStop;
  const o = opts as KitRunOpts & { decals(): ConeDecals | null };
  o.onStart = () => {
    prevStart?.();
    decals?.dispose();
    const sc = getScene();
    decals = sc && typeof (sc as THREE.Object3D).add === 'function' ? buildConeDecals(sc, kit.cones) : null;
    decals?.update(kit.time, false);
  };
  o.onStop = () => { prevStop?.(); decals?.dispose(); decals = null; };
  o.onTick = (dt, px, pz, state) => {
    prevTick?.(dt, px, pz, state);
    decals?.update(kit.time, state.marker === 1);
  };
  o.decals = () => decals;
  return o;
}
