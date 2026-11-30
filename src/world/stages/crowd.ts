import * as THREE from 'three';
import { hash2 } from '../../core/rng';

/**
 * 복셀 군중 — 사람 한 명을 상자 5개(옷·머리·모자·두 팔)로 그려 한 장의 InstancedMesh(드로우콜 1)로 묶는다.
 * 옷·피부·모자 색과 키·팔 든 모양이 사람마다 달라 한 덩어리로 보이지 않고, 숨 쉬듯 위아래로 흔들린다.
 * 행렬은 미리 만든 배열에 직접 써 넣어 프레임마다 할당이 없다. 걷는 사람(행렬)은 목적지에 닿으면 선다.
 */

const PARTS = 5;
/** 부위별 [중심 x, 중심 y, 중심 z, 폭, 높이, 깊이] (사람 키 약 1.5m 기준, 발 y=0) */
const P_ROBE = 0, P_HEAD = 1, P_CAP = 2, P_ARM_L = 3, P_ARM_R = 4;
const LOCAL = new Float32Array([
  0, 0.62, 0, 0.42, 1.0, 0.28, // 옷 (발목까지)
  0, 1.34, 0, 0.26, 0.26, 0.26, // 머리
  0, 1.5, 0, 0.3, 0.1, 0.3, // 모자·머리띠
  -0.27, 0.95, 0, 0.12, 0.5, 0.14, // 왼팔
  0.27, 0.95, 0, 0.12, 0.5, 0.14, // 오른팔
]);

export const CROWD_ROBES: readonly number[] = [0x8a2a2a, 0x2f4f8a, 0xc9a24a, 0x5a7a3a, 0x7a4a8a, 0xb86a3a, 0xd8cdb0, 0x3a6a70];
export const CROWD_SKINS: readonly number[] = [0xd9a877, 0xc48e5c, 0xa6713f, 0xe3b98d];
export const CROWD_CAPS: readonly number[] = [0x2a1c14, 0x4a2a18, 0xe8dcc0, 0x7a1c2c, 0x16345e, 0xd4a024];

export interface CrowdFigure {
  x: number; y: number; z: number;
  /** 바라보는 방향 (rad, 0 = +z) */
  ry?: number;
  scale?: number;
  robe?: number; skin?: number; cap?: number;
  /** 팔을 치켜든다 (환호) */
  armsUp?: boolean;
  /** 흔들림 세기 배율 (0 이면 정지) */
  bob?: number;
  /** 걷기: 목적지 (닿으면 선다), 속도 m/s, 출발 지연 s */
  toX?: number; toZ?: number; speed?: number; delay?: number;
}

export class VoxelCrowd {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private readonly cap: number;
  private readonly fx: Float32Array;
  private readonly fy: Float32Array;
  private readonly fz: Float32Array;
  private readonly fry: Float32Array;
  private readonly fs: Float32Array;
  private readonly fph: Float32Array;
  private readonly fbob: Float32Array;
  private readonly farms: Uint8Array;
  private readonly ftx: Float32Array;
  private readonly ftz: Float32Array;
  private readonly fsp: Float32Array;
  private readonly fdl: Float32Array;
  private readonly fwalk: Uint8Array;
  private clock = 0;
  private lastTs = 0;
  private extTs = -1e9;
  private readonly col = new THREE.Color();

  constructor(capacity: number) {
    this.cap = capacity;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity * PARTS);
    this.mesh.name = 'voxel-crowd';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.count = 0;
    this.fx = new Float32Array(capacity); this.fy = new Float32Array(capacity); this.fz = new Float32Array(capacity);
    this.fry = new Float32Array(capacity); this.fs = new Float32Array(capacity); this.fph = new Float32Array(capacity);
    this.fbob = new Float32Array(capacity); this.farms = new Uint8Array(capacity);
    this.ftx = new Float32Array(capacity); this.ftz = new Float32Array(capacity);
    this.fsp = new Float32Array(capacity); this.fdl = new Float32Array(capacity); this.fwalk = new Uint8Array(capacity);
  }

  get count(): number { return this.n; }
  /** 삼각형 수 (상자 12 × 부위) */
  get triangles(): number { return this.n * PARTS * 12; }

  add(f: CrowdFigure): number {
    if (this.n >= this.cap) return -1;
    const i = this.n++;
    const h = hash2(Math.round(f.x * 13), Math.round(f.z * 17), i + 7);
    this.fx[i] = f.x; this.fy[i] = f.y; this.fz[i] = f.z;
    this.fry[i] = f.ry ?? 0;
    this.fs[i] = f.scale ?? 0.92 + hash2(i, 3, 11) * 0.2;
    this.fph[i] = h * 6.283;
    this.fbob[i] = f.bob ?? 1;
    this.farms[i] = f.armsUp ? 1 : 0;
    const walk = f.toX !== undefined && f.toZ !== undefined;
    this.fwalk[i] = walk ? 1 : 0;
    this.ftx[i] = f.toX ?? f.x; this.ftz[i] = f.toZ ?? f.z;
    this.fsp[i] = f.speed ?? 0.9; this.fdl[i] = f.delay ?? 0;
    const robe = f.robe ?? CROWD_ROBES[Math.floor(hash2(i, 5, 21) * CROWD_ROBES.length)];
    const skin = f.skin ?? CROWD_SKINS[Math.floor(hash2(i, 6, 22) * CROWD_SKINS.length)];
    const cap = f.cap ?? CROWD_CAPS[Math.floor(hash2(i, 7, 23) * CROWD_CAPS.length)];
    const b = i * PARTS;
    this.mesh.setColorAt(b + P_ROBE, this.col.setHex(robe));
    this.mesh.setColorAt(b + P_HEAD, this.col.setHex(skin));
    this.mesh.setColorAt(b + P_CAP, this.col.setHex(cap));
    this.mesh.setColorAt(b + P_ARM_L, this.col.setHex(robe));
    this.mesh.setColorAt(b + P_ARM_R, this.col.setHex(robe));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.count = this.n * PARTS;
    this.write(i, 0);
    this.mesh.instanceMatrix.needsUpdate = true;
    return i;
  }

  /** 걷는 사람의 현재 위치 (테스트·연출용) */
  posOf(i: number): { x: number; z: number } { return { x: this.fx[i], z: this.fz[i] }; }

  private write(i: number, t: number): void {
    const s = this.fs[i];
    const ry = this.fry[i];
    const c = Math.cos(ry), sn = Math.sin(ry);
    const walking = this.fwalk[i] === 1 && (this.fx[i] !== this.ftx[i] || this.fz[i] !== this.ftz[i]);
    const ph = this.fph[i];
    const rate = walking ? 7.5 : 1.7;
    const amp = (walking ? 0.05 : 0.016) * this.fbob[i];
    const bobY = Math.abs(Math.sin(t * rate + ph)) * amp;
    const swing = walking ? Math.sin(t * rate + ph) * 0.09 : 0;
    const arr = this.mesh.instanceMatrix.array as Float32Array;
    const up = this.farms[i] === 1;
    const raise = up ? 0.28 + Math.sin(t * 4.2 + ph) * 0.06 : 0;
    for (let p = 0; p < PARTS; p++) {
      const o = p * 6;
      const ox = LOCAL[o]; let oy = LOCAL[o + 1], oz = LOCAL[o + 2];
      let h = LOCAL[o + 4];
      if (p === P_ARM_L) { oz += swing; if (up) { oy += raise; } }
      else if (p === P_ARM_R) { oz -= swing; if (up) { oy += raise * 0.8; h += 0.1; } }
      const sx = LOCAL[o + 3] * s, sy = h * s, sz = LOCAL[o + 5] * s;
      const e = (i * PARTS + p) * 16;
      arr[e] = c * sx; arr[e + 1] = 0; arr[e + 2] = -sn * sx; arr[e + 3] = 0;
      arr[e + 4] = 0; arr[e + 5] = sy; arr[e + 6] = 0; arr[e + 7] = 0;
      arr[e + 8] = sn * sz; arr[e + 9] = 0; arr[e + 10] = c * sz; arr[e + 11] = 0;
      arr[e + 12] = this.fx[i] + (c * ox + sn * oz) * s;
      arr[e + 13] = this.fy[i] + bobY + oy * s;
      arr[e + 14] = this.fz[i] + (-sn * ox + c * oz) * s;
      arr[e + 15] = 1;
    }
  }

  /** 프레임마다 (할당 없음) */
  update(dt: number): void {
    this.extTs = performance.now();
    this.step(dt);
  }

  private step(dt: number): void {
    this.clock += dt;
    const t = this.clock;
    for (let i = 0; i < this.n; i++) {
      if (this.fwalk[i] === 1) {
        if (this.fdl[i] > 0) {
          this.fdl[i] -= dt;
        } else {
          const dx = this.ftx[i] - this.fx[i], dz = this.ftz[i] - this.fz[i];
          const d = Math.sqrt(dx * dx + dz * dz);
          if (d > 1e-4) {
            const st = this.fsp[i] * dt;
            if (st >= d) { this.fx[i] = this.ftx[i]; this.fz[i] = this.ftz[i]; } else {
              this.fx[i] += dx / d * st; this.fz[i] += dz / d * st;
            }
            this.fry[i] = Math.atan2(dx, dz);
          }
        }
      }
      this.write(i, t);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** 무대 갱신 훅이 없는 무대용 — 그릴 때마다(최대 약 30Hz) 스스로 흔든다 */
  selfDrive(): void {
    this.mesh.onBeforeRender = () => {
      const now = performance.now();
      if (now - this.extTs < 200 || now - this.lastTs < 30) return; // 무대 훅이 구동 중이면 양보
      const dt = this.lastTs === 0 ? 0.033 : Math.min(0.1, (now - this.lastTs) / 1000);
      this.lastTs = now;
      this.step(dt);
    };
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}

export interface ScatterOpts {
  seed: number;
  /** 바라볼 지점 (사람들이 이쪽을 본다) */
  faceX: number; faceZ: number;
  y?: number;
  /** 거부 조건 (참이면 그 자리는 비운다) */
  reject?: (x: number, z: number) => boolean;
  /** 환호하는 사람 비율 */
  armsUp?: number;
  robes?: readonly number[];
}

/** 격자 + 흔들림으로 직사각형 구역을 채운다 (한 줄로 선 듯한 기계적 배열을 피한다). 넣은 사람 수를 돌려준다 */
export function fillRect(crowd: VoxelCrowd, x0: number, x1: number, z0: number, z1: number, step: number, o: ScatterOpts): number {
  let n = 0;
  const jit = step * 0.32;
  let row = 0;
  for (let z = z0; z <= z1 + 1e-6; z += step, row++) {
    let ci = 0;
    for (let x = x0 + (row & 1) * step * 0.5; x <= x1 + 1e-6; x += step, ci++) {
      const k = hash2(ci + Math.round(x0 * 7), row + Math.round(z0 * 5), o.seed);
      if (k < 0.1) continue; // 군데군데 빈 곳
      const px = x + (hash2(ci, row, o.seed + 1) - 0.5) * 2 * jit;
      const pz = z + (hash2(ci, row, o.seed + 2) - 0.5) * 2 * jit;
      if (o.reject && o.reject(px, pz)) continue;
      const ry = Math.atan2(o.faceX - px, o.faceZ - pz) + (hash2(ci, row, o.seed + 3) - 0.5) * 0.5;
      const robe = o.robes ? o.robes[Math.floor(hash2(ci, row, o.seed + 4) * o.robes.length)] : undefined;
      const id = crowd.add({ x: px, y: o.y ?? 0, z: pz, ry, robe, armsUp: hash2(ci, row, o.seed + 5) < (o.armsUp ?? 0.12) });
      if (id < 0) return n;
      n++;
    }
  }
  return n;
}
