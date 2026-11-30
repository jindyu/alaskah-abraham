// 1권 무대용 공용 소품·앵커 타입 (빌드 때만 실행, 입자 update 는 할당 없음)
import * as THREE from 'three';
import type { VoxelBuilder } from '../voxel';
import type { Collision } from '../collision';
import { hash2 } from '../../core/rng';
import { tintColor } from '../stages/common';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface Pt { x: number; z: number }
export type Path = Pt[];

/** 평면 점 (앵커 생성 단축) */
export const pt = (x: number, z: number): Pt => ({ x, z });
/** [x,z,x,z,...] 숫자열 → Pt 경로 */
export function pathOf(...xz: number[]): Path {
  const p: Path = [];
  for (let i = 0; i + 1 < xz.length; i += 2) p.push({ x: xz[i], z: xz[i + 1] });
  return p;
}
/** 경로를 [x0,z0,x1,z1,..] 숫자열로 (distToPolyline 용) */
export function flatPath(p: Path): number[] {
  const out: number[] = [];
  for (let i = 0; i < p.length; i++) out.push(p[i].x, p[i].z);
  return out;
}

/** 완만한 계단식 둔덕 (타원, 가장자리로 갈수록 낮아짐). 충돌 없음 — 높이는 낮게 유지할 것 */
export function moundVox(vb: VoxelBuilder, cx: number, cz: number, rx: number, rz: number, h: number, colors: ReadonlyArray<number>, cell = 0.5, tex: 'stone' | 'dune' | 'soil' = 'soil'): void {
  const x0 = Math.floor((cx - rx) / cell), x1 = Math.ceil((cx + rx) / cell);
  const z0 = Math.floor((cz - rz) / cell), z1 = Math.ceil((cz + rz) / cell);
  for (let iz = z0; iz <= z1; iz++) {
    for (let ix = x0; ix <= x1; ix++) {
      const x = (ix + 0.5) * cell, z = (iz + 0.5) * cell;
      const d = Math.hypot((x - cx) / rx, (z - cz) / rz);
      if (d >= 1) continue;
      const k = 1 - d * d;
      const hh = Math.max(0.06, Math.round(h * k * 8) / 8);
      const c = colors[Math.floor(hash2(ix, iz, 4711) * colors.length) % colors.length];
      vb.box(x, 0, z, cell + 0.02, hh, cell + 0.02, tintColor(c, 0.9 + hash2(ix, iz, 4713) * 0.2), { tex, jitter: 0.03 });
    }
  }
}

/** 둔덕을 계단형 능선 실루엣(원경)으로: 높이 큰 언덕. 위쪽 y 를 돌려준다 */
export function hillSilhouette(vb: VoxelBuilder, cx: number, cz: number, rx: number, rz: number, h: number, color: number, cell = 1): number {
  moundVox(vb, cx, cz, rx, rz, h, [color, tintColor(color, 0.92), tintColor(color, 1.06)], cell, 'soil');
  return h;
}

/** 형이 있는 돌무지 슬롯 표식 (납작한 돌 자리) */
export function cairnSlotMark(vb: VoxelBuilder, x: number, z: number, color = 0x6a625a): void {
  vb.box(x, 0, z, 0.55, 0.05, 0.55, tintColor(color, 0.8), { tex: 'stone', jitter: 0.04 });
  vb.box(x - 0.1, 0.05, z + 0.08, 0.2, 0.05, 0.16, tintColor(color, 0.95), { tex: 'stone', jitter: 0.05 });
}

/** 작은 입자 방출기: 불똥·김·연기. 위치/속도 버퍼를 한 번 만들고 update 에서 재사용 */
export class Emitter {
  readonly points: THREE.Points;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly life: Float32Array;
  private readonly n: number;
  private seed = 1;
  constructor(
    n: number, readonly ox: number, readonly oy: number, readonly oz: number,
    private readonly spread: number, private readonly rise: number, private readonly maxLife: number,
    color: number, size = 2, opacity = 0.9, additive = true,
  ) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    for (let i = 0; i < n; i++) this.spawn(i, this.rnd() * maxLife);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const m = new THREE.PointsMaterial({
      color, size, sizeAttenuation: false, transparent: true, opacity,
      depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
  }
  private rnd(): number { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }
  private spawn(i: number, age: number): void {
    const s = this.spread;
    this.pos[i * 3] = this.ox + (this.rnd() - 0.5) * s;
    this.pos[i * 3 + 1] = this.oy;
    this.pos[i * 3 + 2] = this.oz + (this.rnd() - 0.5) * s;
    this.vel[i * 3] = (this.rnd() - 0.5) * 0.35;
    this.vel[i * 3 + 1] = this.rise * (0.6 + this.rnd() * 0.8);
    this.vel[i * 3 + 2] = (this.rnd() - 0.5) * 0.35;
    this.life[i] = age;
  }
  update(dt: number, time: number): void {
    const p = this.pos, v = this.vel, l = this.life;
    for (let i = 0; i < this.n; i++) {
      l[i] += dt;
      if (l[i] > this.maxLife) { this.spawn(i, 0); continue; }
      p[i * 3] += (v[i * 3] + Math.sin(time * 2 + i) * 0.12) * dt;
      p[i * 3 + 1] += v[i * 3 + 1] * dt;
      p[i * 3 + 2] += (v[i * 3 + 2] + Math.cos(time * 1.7 + i) * 0.12) * dt;
    }
    (this.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }
}

/** 별 하늘 (카메라를 눕힌 컷신에서 보임). 점 하나 = 별 하나, 재질·지오메트리 1개 */
export function buildStars(n = 160, radius = 110, seed = 5): THREE.Points {
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const az = hash2(i, 1, seed) * Math.PI * 2;
    const el = (6 + hash2(i, 2, seed) * 60) * Math.PI / 180;
    a[i * 3] = Math.cos(az) * Math.cos(el) * radius;
    a[i * 3 + 1] = Math.sin(el) * radius;
    a[i * 3 + 2] = Math.sin(az) * Math.cos(el) * radius;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xfff2d0, size: 2, sizeAttenuation: false, transparent: true, opacity: 0.95, depthWrite: false, fog: false }));
  pts.frustumCulled = false;
  pts.userData.night = true; // StageManager 가 하늘이 어두울 때만 보이게 한다
  return pts;
}

/** 가시 덤불 (숨는 자리): 낮고 촘촘한 가시 복셀 군락. 충돌 원을 함께 추가 */
export function thornBush(vb: VoxelBuilder, col: Collision | null, x: number, z: number, r = 1.0): void {
  const cols = [0x4a6a30, 0x3a5a28, 0x5a7a38, 0x34502a, 0x6a7a3c, 0x4a4a28];
  const n = Math.round(7 + r * 5);
  const rr = r * 0.85;
  for (let k = 0; k < n; k++) {
    const a = hash2(k, 1, Math.round(x * 13 + z * 7)) * Math.PI * 2;
    const d = Math.sqrt(hash2(k, 2, Math.round(x * 13 + z * 7))) * rr;
    const bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d;
    const h = 0.3 + hash2(k, 3, 91) * 0.9 * (1 - d / (rr * 1.3));
    const s = 0.2 + hash2(k, 4, 93) * 0.26;
    vb.box(bx, 0, bz, s, h, s, cols[k % cols.length], { tex: 'canopy', jitter: 0.08 });
    if (k % 3 === 0) vb.box(bx + 0.1, h * 0.6, bz, 0.04, h * 0.7, 0.04, 0x9a8a5c);
    if (k % 4 === 1) vb.box(bx - 0.12, h * 0.9, bz + 0.05, 0.12, 0.04, 0.04, 0x9a8a5c);
  }
  col?.addCircle(x, z, r * 0.45);
}

/** 키 큰 풀 덤불 (마른 가을 풀): 줄기 몇 가닥씩 뭉쳐 꽂는다 */
export function tallGrass(vb: VoxelBuilder, x: number, z: number, r = 0.6, h = 1.0, palette: ReadonlyArray<number> = [0x8a8a44, 0x9a9650, 0x7a7a3c]): void {
  const sd = Math.round(x * 17 + z * 11);
  for (let k = 0; k < 9; k++) {
    const a = hash2(k, 1, sd) * Math.PI * 2, d = hash2(k, 2, sd) * r;
    const hh = h * (0.6 + hash2(k, 3, sd) * 0.6);
    vb.box(x + Math.cos(a) * d, 0, z + Math.sin(a) * d, 0.07, hh, 0.07, tintColor(palette[k % palette.length], 0.9 + hash2(k, 4, sd) * 0.25), { tex: 'reed', jitter: 0.06 });
  }
}

/** 양가죽 깔개: 작고 불규칙한 짙은 크림색 가죽 + 털결 + 갈색 얼룩 (대략 0.8m) */
export function sheepskinRug(vb: VoxelBuilder, x: number, z: number, ry: number, s = 1, color = 0xa89870): void {
  const sd = Math.round(x * 31 + z * 17);
  vb.at(x, 0, z, ry, () => {
    // 몸통 + 다리 자리 돌기 (불규칙 윤곽)
    const parts: [number, number, number, number, number][] = [
      [0, 0, 0.62, 0.46, 1], [0.34, 0.1, 0.3, 0.3, 0.96], [-0.34, -0.12, 0.3, 0.32, 0.92], [0.18, -0.28, 0.26, 0.2, 0.9],
      [-0.22, 0.26, 0.28, 0.2, 0.94], [0.42, -0.2, 0.16, 0.2, 0.88], [-0.44, 0.14, 0.16, 0.22, 0.9],
    ];
    for (let k = 0; k < parts.length; k++) {
      const q = parts[k];
      vb.at(q[0] * s, 0, q[1] * s, (hash2(k, 1, sd) - 0.5) * 0.7, () => {
        vb.box(0, 0.02, 0, q[2] * s, 0.05, q[3] * s, tintColor(color, q[4]), { tex: 'wool', jitter: 0.06, ao: false });
      });
    }
    // 털 뭉치 (아주 낮은 짧은 줄)
    for (let k = 0; k < 9; k++) {
      const fx = (hash2(k, 2, sd) - 0.5) * 0.7 * s, fz = (hash2(k, 3, sd) - 0.5) * 0.4 * s;
      vb.box(fx, 0.07, fz, 0.1 * s, 0.025, 0.04 * s, tintColor(color, 1.12 + hash2(k, 4, sd) * 0.12), { tex: 'wool', jitter: 0.05, ao: false });
    }
    vb.box(-0.3 * s, 0.07, 0.04 * s, 0.14 * s, 0.025, 0.2 * s, 0x5a4630, { tex: 'wool', ao: false });
  });
}

/** 줄무늬(검정·갈색·밝은 띠) 염소털 천 판. 길이 방향 along='x'|'z', 띠 폭 band */
export function stripedPanel(vb: VoxelBuilder, cx: number, y: number, cz: number, w: number, h: number, d: number, along: 'x' | 'z', band = 0.55, hi = false): void {
  const len = along === 'x' ? w : d;
  const n = Math.max(1, Math.round(len / band));
  const bw = len / n;
  const cols = [0x2c2420, 0x3c2e24, 0x2c2420, 0x4a382a, 0x2c2420, 0x1e1814];
  for (let k = 0; k < n; k++) {
    const o = -len / 2 + bw * (k + 0.5);
    const c = (hi && k % 5 === 3) ? 0x9a8468 : cols[k % cols.length];
    if (along === 'x') vb.box(cx + o, y, cz, bw + 0.005, h, d, c, { tex: 'wool', jitter: 0.04, ao: false });
    else vb.box(cx, y, cz + o, w, h, bw + 0.005, c, { tex: 'wool', jitter: 0.04, ao: false });
  }
}

/** 밧줄: (x0,y0,z0) → (x1,y1,z1) 가는 상자. 말뚝/장대 사이 */
export function rope(vb: VoxelBuilder, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color = 0x8a7448): void {
  const dx = x1 - x0, dz = z1 - z0, dy = y1 - y0;
  const hz = Math.hypot(dx, dz);
  const len = Math.hypot(hz, dy);
  vb.at(x0, y0, z0, Math.atan2(dx, dz), () => {
    vb.box(0, -0.02, len / 2, 0.04, 0.04, len, color, { tex: 'plain', jitter: 0.04, ao: false });
  }, Math.atan2(-dy, hz));
}

export function stake(vb: VoxelBuilder, x: number, z: number, h = 0.4): void {
  vb.box(x, 0, z, 0.1, h, 0.1, 0x6a5238, { tex: 'wood', ao: false });
}

/** 멀리 보이는 검은 염소털 장막: 능선 지붕 + 줄무늬 천 + 뒷벽. 정면은 +z 쪽이 트임 */
export function goatTent(vb: VoxelBuilder, x: number, z: number, ry: number, s = 1): void {
  vb.at(x, 0, z, ry, () => {
    const w = 4.2 * s, d = 3.2 * s;
    vb.box(-w / 2, 0, 0, 0.12 * s, 2.2 * s, 0.12 * s, 0x4a3a2a, { tex: 'wood' });
    vb.box(w / 2, 0, 0, 0.12 * s, 2.2 * s, 0.12 * s, 0x4a3a2a, { tex: 'wood' });
    stripedPanel(vb, 0, 2.1 * s, 0, w + 0.4, 0.14 * s, 1.0 * s, 'x', 0.5);
    for (const sg of [-1, 1]) {
      stripedPanel(vb, 0, 1.75 * s, sg * 0.85 * s, w + 0.3, 0.14 * s, 0.8 * s, 'x', 0.5);
      stripedPanel(vb, 0, 1.3 * s, sg * 1.45 * s, w + 0.2, 0.14 * s, 0.7 * s, 'x', 0.5);
      stripedPanel(vb, 0, 0.7 * s, sg * 1.95 * s, w + 0.1, 0.14 * s, 0.6 * s, 'x', 0.5);
    }
    vb.box(0, 0, -d / 2 - 0.1 * s, w, 1.7 * s, 0.12 * s, 0x241c18, { tex: 'wool' });
    vb.box(0, 0.8 * s, d / 2, w * 0.7, 0.08 * s, 0.06 * s, 0xc89a4c, { tex: 'wool', ao: false });
  });
}

/** 낙타: 몸통·혹·긴 목·머리·다리 4개. 정면 +z */
export function camelVox(vb: VoxelBuilder, x: number, z: number, ry: number, s = 1): void {
  const hide = 0x9a7a52, dark = 0x7a5c3c;
  vb.at(x, 0, z, ry, () => {
    for (const lx of [-0.28, 0.28]) for (const lz of [-0.72, 0.62]) vb.box(lx * s, 0, lz * s, 0.16 * s, 1.15 * s, 0.16 * s, dark, { tex: 'wool', ao: false });
    vb.box(0, 1.1 * s, 0, 0.85 * s, 0.7 * s, 1.9 * s, hide, { tex: 'wool' });
    vb.box(0, 1.8 * s, -0.25 * s, 0.5 * s, 0.45 * s, 0.6 * s, tintColor(hide, 1.08), { tex: 'wool' });
    vb.box(0, 1.8 * s, 0.55 * s, 0.4 * s, 0.35 * s, 0.4 * s, 0xb06a38, { tex: 'wool' }); // 안장 담요
    vb.box(0, 1.5 * s, 1.0 * s, 0.28 * s, 0.9 * s, 0.3 * s, hide, { tex: 'wool' });
    vb.box(0, 2.3 * s, 1.15 * s, 0.3 * s, 0.3 * s, 0.5 * s, tintColor(hide, 0.95), { tex: 'wool' });
    vb.box(0, 0.4 * s, -0.98 * s, 0.07 * s, 0.7 * s, 0.07 * s, dark, { tex: 'wool', ao: false });
  });
}

/** 양: 털북숭이 몸통 + 머리 + 다리 */
export function sheepVox(vb: VoxelBuilder, x: number, z: number, ry: number, s = 1): void {
  vb.at(x, 0, z, ry, () => {
    for (const lx of [-0.12, 0.12]) for (const lz of [-0.2, 0.2]) vb.box(lx * s, 0, lz * s, 0.07 * s, 0.3 * s, 0.07 * s, 0x3a2e26, { tex: 'wool', ao: false });
    vb.box(0, 0.25 * s, 0, 0.42 * s, 0.34 * s, 0.62 * s, 0xb8aa88, { tex: 'wool', jitter: 0.08 });
    vb.box(0, 0.5 * s, -0.05 * s, 0.3 * s, 0.08 * s, 0.4 * s, 0xcabc9a, { tex: 'wool', ao: false });
    vb.box(0, 0.38 * s, 0.38 * s, 0.2 * s, 0.22 * s, 0.24 * s, 0x2e241e, { tex: 'wool', ao: false });
  });
}

/** 쌓은 항아리 (피라미드) */
export function jarStack(vb: VoxelBuilder, x: number, z: number, rows = 3): void {
  const cl = [0xa86a44, 0x94583a, 0xb87a50];
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < rows - r; k++) {
      const jx = x + (k - (rows - r - 1) / 2) * 0.5;
      vb.box(jx, r * 0.5, z, 0.42, 0.46, 0.42, cl[(k + r) % 3], { tex: 'soil', jitter: 0.07 });
      vb.box(jx, r * 0.5 + 0.46, z, 0.2, 0.08, 0.2, 0x5a3a28, { tex: 'soil', ao: false });
    }
  }
}

/** 마른돌담: 불규칙 돌 두 단. x0→x1 (z 고정), 틈은 skip 구간 */
export function dryStoneWall(vb: VoxelBuilder, col: Collision | null, x0: number, x1: number, z: number, skipA = 1, skipB = -1): void {
  const sd = Math.round(x0 * 7 + z * 13);
  let k = 0;
  for (let x = x0; x < x1; x += 0.5, k++) {
    if (x > skipA && x < skipB) continue;
    const h1 = 0.22 + hash2(k, 1, sd) * 0.1;
    vb.box(x, 0, z + (hash2(k, 2, sd) - 0.5) * 0.12, 0.55, h1, 0.5, tintColor(0x7a7068, 0.85 + hash2(k, 3, sd) * 0.35), { tex: 'stone', jitter: 0.05 });
    if (hash2(k, 4, sd) < 0.75) vb.box(x + 0.1, h1, z, 0.4 + hash2(k, 5, sd) * 0.15, 0.18 + hash2(k, 6, sd) * 0.1, 0.42, tintColor(0x8a8078, 0.85 + hash2(k, 7, sd) * 0.3), { tex: 'stone', jitter: 0.05 });
  }
  if (col) {
    const a = Math.max(x0, -1e9);
    // 틈 양쪽 두 구간
    const segs: [number, number][] = skipB > skipA ? [[a, Math.min(skipA, x1)], [Math.max(skipB, x0), x1]] : [[a, x1]];
    for (const [s0, s1] of segs) if (s1 > s0) col.addBox((s0 + s1) / 2, z, s1 - s0, 0.5);
  }
}

/** 층리가 보이는 바위 노두: 쌓인 판석 (층마다 색·돌출이 달라 실루엣이 계단식) */
export function strataRock(vb: VoxelBuilder, x: number, z: number, rx: number, rz: number, h: number, seed = 1): void {
  const layers = [0x8a7a64, 0x9c8a70, 0x74665a, 0xa89478, 0x6a5e52, 0x94826a];
  const n = Math.max(3, Math.round(h / 0.45));
  let y = 0;
  for (let l = 0; l < n; l++) {
    const t = 1 - l / (n + 1);
    const lh = (h / n) * (0.8 + hash2(l, 1, seed) * 0.5);
    const cells = 3 + Math.round(t * 3);
    for (let k = 0; k < cells; k++) {
      const a = hash2(l * 9 + k, 2, seed) * Math.PI * 2, d = Math.sqrt(hash2(l * 9 + k, 3, seed)) * 0.6 * t;
      const w = rx * (0.5 + hash2(l * 9 + k, 4, seed) * 0.5) * t * 1.1, dd = rz * (0.5 + hash2(l * 9 + k, 5, seed) * 0.5) * t * 1.1;
      vb.box(x + Math.cos(a) * d * rx, y, z + Math.sin(a) * d * rz, w, lh, dd, tintColor(layers[(l + (seed % 3)) % layers.length], 0.9 + hash2(l * 9 + k, 6, seed) * 0.2), { tex: 'cliff', jitter: 0.04 });
    }
    y += lh * 0.92;
  }
}

/** 아카시아(우산형 수관) : 굽은 기둥 + 납작하고 넓은 우산 */
export function acaciaTree(vb: VoxelBuilder, col: Collision | null, x: number, z: number, s = 1, seed = 1): void {
  const bk = 0x4a3a2c;
  vb.box(x, 0, z, 0.34 * s, 1.5 * s, 0.34 * s, bk, { tex: 'bark' });
  vb.box(x + 0.18 * s, 1.5 * s, z, 0.26 * s, 0.9 * s, 0.26 * s, bk, { tex: 'bark' });
  vb.box(x - 0.1 * s, 1.5 * s, z + 0.1 * s, 0.22 * s, 0.7 * s, 0.22 * s, bk, { tex: 'bark' });
  const cy = 2.2 * s;
  const gs = [0x4a5a30, 0x56683a, 0x3e4e2a, 0x5e7040];
  const cells: [number, number, number, number][] = [[0, 0, 2.6, 0.5], [1.5, 0.3, 1.8, 0.4], [-1.4, -0.2, 1.9, 0.42], [0.2, 1.3, 1.7, 0.38], [-0.3, -1.3, 1.6, 0.4], [0.9, -0.9, 1.3, 0.34]];
  for (let k = 0; k < cells.length; k++) {
    const c = cells[k];
    vb.box(x + c[0] * s + 0.15 * s, cy + (k % 2) * 0.15 * s, z + c[1] * s, c[2] * s, c[3] * s, c[2] * 0.85 * s, tintColor(gs[(k + seed) % 4], 0.9 + hash2(k, seed, 61) * 0.2), { tex: 'canopy', jitter: 0.06 });
  }
  col?.addCircle(x, z, 0.35 * s);
}

/** 위성류(타마리스크): 여러 갈래 줄기 위의 깃털 같은 둥근 잎 덩어리 */
export function tamariskTree(vb: VoxelBuilder, col: Collision | null, x: number, z: number, s = 1, seed = 1): void {
  vb.box(x, 0, z, 0.3 * s, 1.1 * s, 0.3 * s, 0x5a4838, { tex: 'bark' });
  vb.box(x - 0.25 * s, 0.9 * s, z, 0.2 * s, 0.9 * s, 0.2 * s, 0x5a4838, { tex: 'bark' });
  vb.box(x + 0.25 * s, 0.9 * s, z + 0.1 * s, 0.2 * s, 0.9 * s, 0.2 * s, 0x5a4838, { tex: 'bark' });
  const gs = [0x6a7a58, 0x7a8a68, 0x586a4c];
  const cells: [number, number, number, number, number][] = [[0, 1.7, 0, 1.8, 1.3], [-0.7, 1.5, 0.3, 1.3, 1.0], [0.7, 1.6, -0.3, 1.2, 1.1], [0, 2.4, 0.1, 1.1, 0.8]];
  for (let k = 0; k < cells.length; k++) {
    const c = cells[k];
    vb.box(x + c[0] * s, c[1] * s, z + c[2] * s, c[3] * s, c[4] * s, c[3] * s, tintColor(gs[(k + seed) % 3], 0.92 + hash2(k, seed, 67) * 0.16), { tex: 'leafVine', jitter: 0.06 });
  }
  col?.addCircle(x, z, 0.3 * s);
}

/** 가산 합성 빛무리 (바닥 위 원판) 여러 개를 지오메트리 하나로 병합 → 드로우콜 1 */
export function glowPatches(points: ReadonlyArray<readonly [number, number, number]>, color: number, opacity: number, y = 0.04): THREE.Mesh {
  const geos: THREE.BufferGeometry[] = [];
  for (const p of points) {
    const g = new THREE.CircleGeometry(p[2], 24);
    g.rotateX(-Math.PI / 2);
    g.translate(p[0], y, p[1]);
    // 중심은 밝고 가장자리로 갈수록 투명: 정점 색 (검정 = 가산에서 투명)
    const pos = g.getAttribute('position');
    const cols = new Float32Array(pos.count * 3);
    const c = new THREE.Color(color);
    for (let i = 0; i < pos.count; i++) {
      const d = Math.hypot(pos.getX(i) - p[0], pos.getZ(i) - p[1]) / p[2];
      const f = Math.pow(Math.max(0, 1 - d), 1.6);
      cols[i * 3] = c.r * f; cols[i * 3 + 1] = c.g * f; cols[i * 3 + 2] = c.b * f;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    geos.push(g);
  }
  const merged = mergeGeometries(geos, false)!;
  for (const g of geos) g.dispose();
  const m = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  m.renderOrder = 2;
  return m;
}

/** 따뜻한 줄무늬 천 판 (밝은 갈색·크림·적갈 띠): 검은 염소털 덩어리를 피할 때 */
export function bandedPanel(vb: VoxelBuilder, cx: number, y: number, cz: number, w: number, h: number, d: number, along: 'x' | 'z', band = 0.55): void {
  const len = along === 'x' ? w : d;
  const n = Math.max(1, Math.round(len / band));
  const bw = len / n;
  const cols = [0x7a5a3c, 0xb89a70, 0x5a3a2a, 0x9a7a52, 0xc8b088, 0x6a4430];
  for (let k = 0; k < n; k++) {
    const o = -len / 2 + bw * (k + 0.5);
    const c = cols[k % cols.length];
    if (along === 'x') vb.box(cx + o, y, cz, bw + 0.005, h, d, c, { tex: 'wool', jitter: 0.04, ao: false });
    else vb.box(cx, y, cz + o, w, h, bw + 0.005, c, { tex: 'wool', jitter: 0.04, ao: false });
  }
}

let glowTex: THREE.DataTexture | null = null;
/** 밤에만 켜지는 불빛 후광 (Points, userData.night → StageManager 가 어두울 때만 보이게). 점 하나 = 빛 하나, 가산 합성, 드로우콜 1 */
export function nightGlow(points: ReadonlyArray<readonly [number, number, number]>, color = 0xffa040, size = 34): THREE.Points {
  if (!glowTex) {
    const N = 32, d = new Uint8Array(N * N * 4);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const r = Math.hypot(i + 0.5 - N / 2, j + 0.5 - N / 2) / (N / 2);
      const f = Math.pow(Math.max(0, 1 - r), 1.8);
      const k = (j * N + i) * 4;
      d[k] = d[k + 1] = d[k + 2] = 255; d[k + 3] = Math.round(f * 255);
    }
    glowTex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
    glowTex.needsUpdate = true;
  }
  const a = new Float32Array(points.length * 3);
  for (let i = 0; i < points.length; i++) { a[i * 3] = points[i][0]; a[i * 3 + 1] = points[i][1]; a[i * 3 + 2] = points[i][2]; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ color, size, map: glowTex, sizeAttenuation: false, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  pts.frustumCulled = false;
  pts.renderOrder = 3;
  pts.userData.night = true;
  return pts;
}

/** 활 걸이 + 사냥 전리품 (사슴 한 마리) : 사냥 길 시작 표지 */
export function huntRack(vb: VoxelBuilder, col: Collision | null, x: number, z: number, ry = 0): void {
  vb.at(x, 0, z, ry, () => {
    for (const sx of [-1.0, 1.0]) vb.box(sx, 0, 0, 0.12, 1.9, 0.12, 0x5a3e2a, { tex: 'wood' });
    vb.box(0, 1.8, 0, 2.2, 0.1, 0.1, 0x6a4a30, { tex: 'wood' });
    vb.box(-0.55, 0.6, 0.02, 0.06, 1.1, 0.07, 0x4a301e, { tex: 'wood' }); // 활
    vb.box(-0.52, 0.5, 0.02, 0.02, 1.3, 0.02, 0xe8dcc0); // 시위
    vb.box(-0.1, 1.0, 0.0, 0.2, 0.7, 0.2, 0x824424, { tex: 'wool' }); // 화살통
    for (let k = 0; k < 3; k++) vb.box(-0.15 + k * 0.07, 1.65, 0.0, 0.03, 0.3, 0.03, 0xd8c8a0);
    // 매달린 사슴
    vb.box(0.6, 0.7, 0.0, 0.3, 0.45, 0.7, 0x9a6a40, { tex: 'wool' });
    vb.box(0.6, 0.45, -0.25, 0.1, 0.3, 0.1, 0x7a5030, { tex: 'wool', ao: false });
    vb.box(0.6, 0.45, 0.25, 0.1, 0.3, 0.1, 0x7a5030, { tex: 'wool', ao: false });
    vb.box(0.6, 1.2, 0.0, 0.06, 0.6, 0.06, 0x8a8078, { tex: 'metal', ao: false });
  });
  col?.addCircle(x - Math.cos(ry), z + Math.sin(ry), 0.15);
  col?.addCircle(x + Math.cos(ry), z - Math.sin(ry), 0.15);
}
