// 1권 무대용 공용 소품·앵커 타입 (빌드 때만 실행, 입자 update 는 할당 없음)
import * as THREE from 'three';
import type { VoxelBuilder } from '../voxel';
import type { Collision } from '../collision';
import { hash2 } from '../../core/rng';
import { tintColor } from '../stages/common';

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
  const cols = [0x5a5230, 0x4a4428, 0x6a6238, 0x3e3a22];
  const n = Math.round(10 + r * 8);
  for (let k = 0; k < n; k++) {
    const a = hash2(k, 1, Math.round(x * 13 + z * 7)) * Math.PI * 2;
    const d = Math.sqrt(hash2(k, 2, Math.round(x * 13 + z * 7))) * r;
    const bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d;
    const h = 0.55 + hash2(k, 3, 91) * 0.7 * (1 - d / (r * 1.3));
    const s = 0.28 + hash2(k, 4, 93) * 0.22;
    vb.box(bx, 0, bz, s, h, s, cols[k % cols.length], { tex: 'canopy', jitter: 0.08 });
    if (k % 3 === 0) vb.box(bx + 0.1, h * 0.6, bz, 0.04, h * 0.5, 0.04, 0x8a7a50);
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

/** 양가죽 깔개: 크림색 불규칙 판 + 갈색 가장자리 얼룩 */
export function sheepskinRug(vb: VoxelBuilder, x: number, z: number, ry: number, s = 1, color = 0xb8a584): void {
  vb.at(x, 0, z, ry, () => {
    vb.box(0, 0.03, 0, 1.3 * s, 0.07, 0.95 * s, color, { tex: 'wool', jitter: 0.03, ao: false });
    vb.box(0.15 * s, 0.03, 0.4 * s, 0.9 * s, 0.07, 0.3 * s, tintColor(color, 0.94), { tex: 'wool', jitter: 0.03, ao: false });
    vb.box(-0.3 * s, 0.03, -0.38 * s, 0.7 * s, 0.07, 0.3 * s, tintColor(color, 0.9), { tex: 'wool', jitter: 0.03, ao: false });
    vb.box(-0.62 * s, 0.03, 0.12 * s, 0.22 * s, 0.07, 0.34 * s, 0x6a5238, { tex: 'wool', ao: false });
  });
}
