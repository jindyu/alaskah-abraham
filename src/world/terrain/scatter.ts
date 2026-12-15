import { hash2 } from '../../core/rng.ts';
import type { TerrainGrid } from './terrainGrid.ts';
import type { ByteMap } from './terrainMesh.ts';

/**
 * 식생·자갈 흩뿌리기 (D1-6). 마스크 G 채널(식생 밀도)대로 위치·회전·크기를 정한다.
 * - 시드 고정, 상태 없는 해시(hash2)만 쓴다 → 같은 입력이면 같은 결과, 칸 순서와 무관.
 * - 할당은 짓는 때만 (프레임마다 부르지 않는다). 종류는 3개 이하 → InstancedMesh 3개 이하.
 */

export type ScatterKindId = 'tuft' | 'bush' | 'pebble';

export interface ScatterKind {
  id: ScatterKindId;
  /** 밀도 1(G=255)일 때 1m² 당 기대 개수 */
  perM2: number;
  /** 밀도 곡선 지수: 개수 ∝ density^power (덤불은 풀이 짙은 곳에만) */
  power: number;
  /** 이 밀도(0..1) 미만이면 놓지 않는다 */
  minDensity: number;
  /** 크기 범위 (지오메트리 단위 크기에 곱함) */
  scaleMin: number;
  scaleMax: number;
  /** 인스턴스 상한 (삼각형 예산) */
  cap: number;
}

/** 모바일 예산(삼각형 ≤ 250k): 최대 12000·5 + 1500·20 + 4000·8 ≈ 122k 삼각형, 드로우콜 3. */
export const DEFAULT_KINDS: readonly ScatterKind[] = [
  { id: 'tuft', perM2: 1.5, power: 1, minDensity: 0.05, scaleMin: 0.5, scaleMax: 1.1, cap: 12000 },
  { id: 'bush', perM2: 0.08, power: 2, minDensity: 0.4, scaleMin: 0.7, scaleMax: 1.4, cap: 1500 },
  { id: 'pebble', perM2: 0.25, power: 1, minDensity: 0.05, scaleMin: 0.5, scaleMax: 1.3, cap: 4000 },
];

export const SCATTER_STRIDE = 5; // x, y, z, rotY, scale

export interface ScatterResult {
  id: ScatterKindId;
  count: number;
  /** count·5 개: x, y, z, rotY(라디안), scale */
  data: Float32Array;
}

/** 칸 (i, j) 의 이 종류 기대 개수 (캡 보정 전) */
function cellExpect(mask: ByteMap, k: ScatterKind, i: number, j: number, area: number): number {
  const d = mask.data[(j * mask.nx + i) * 4 + 1] / 255;
  if (d < k.minDensity) return 0;
  return k.perM2 * area * Math.pow(d, k.power);
}

/**
 * 마스크 밀도대로 종류별 인스턴스를 만든다. 마스크가 없으면 빈 결과.
 * 마스크 칸 (i, j) 은 지형 격자 칸 (i, j) 와 같다 (마스크 해상도 = 지형 해상도).
 */
export function scatterInstances(
  grid: TerrainGrid, mask: ByteMap | null, seed: number, kinds: readonly ScatterKind[] = DEFAULT_KINDS,
): ScatterResult[] {
  const out: ScatterResult[] = [];
  const nx = Math.min(grid.nx, mask ? mask.nx : 0);
  const nz = Math.min(grid.nz, mask ? mask.nz : 0);
  for (let ki = 0; ki < kinds.length; ki++) {
    const k = kinds[ki];
    if (!mask || nx < 2 || nz < 2) { out.push({ id: k.id, count: 0, data: new Float32Array(0) }); continue; }
    const area = Math.abs(grid.hf.dx * grid.hf.dz);
    let total = 0;
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) total += cellExpect(mask, k, i, j, area);
    const factor = total > k.cap ? k.cap / total : 1; // 상한을 넘으면 전체를 같은 비율로 솎는다
    const data = new Float32Array(k.cap * SCATTER_STRIDE);
    const s = (seed | 0) + (ki + 1) * 0x3c6ef372;
    let n = 0;
    for (let j = 0; j < nz - 1 && n < k.cap; j++) {
      for (let i = 0; i < nx - 1 && n < k.cap; i++) {
        const e = cellExpect(mask, k, i, j, area) * factor;
        if (e <= 0) continue;
        const cnt = Math.floor(e + hash2(i, j, s));
        const cell = j * nx + i;
        for (let m = 0; m < cnt && n < k.cap; m++) {
          const u = hash2(cell, m * 4 + 1, s);
          const v = hash2(cell, m * 4 + 2, s);
          const x = grid.vx[cell] + u * (grid.vx[cell + 1] - grid.vx[cell]);
          const z = grid.vz[cell] + v * (grid.vz[cell + nx] - grid.vz[cell]);
          const o = n * SCATTER_STRIDE;
          data[o] = x;
          data[o + 1] = grid.heightAt(x, z);
          data[o + 2] = z;
          data[o + 3] = hash2(cell, m * 4 + 3, s) * Math.PI * 2;
          data[o + 4] = k.scaleMin + hash2(cell, m * 4 + 4, s) * (k.scaleMax - k.scaleMin);
          n++;
        }
      }
    }
    out.push({ id: k.id, count: n, data: data.slice(0, n * SCATTER_STRIDE) });
  }
  return out;
}
