import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';
import { hash2 } from '../../core/rng.ts';

/**
 * 세부 무늬 타일 (D1-9): 땅 종류마다 작은 회색 타일 하나, 대비 낮게. 사진 질감은 쓰지 않는다.
 * 4장을 RGBA 한 텍스처의 채널에 나눠 담는다 (R 모래 물결 · G 길 자갈 · B 풀 결 · A 바위 결 = 지형 splat 채널 순서).
 * 이음매 없이 반복되고, 시드가 고정이라 언제나 같은 값이다. 평균은 128 근처 (셰이더가 0.5 를 기준으로 어둡게·밝게).
 */
export const DETAIL_TILE_SIZE = 64;

const TAU = Math.PI * 2;

/** 타일 한 장 안에서 가로 `period`, 세로 `periodY` 칸으로 이어지는 값 노이즈 (격자 좌표를 감싸 이음매가 없다) */
function tileNoise(x: number, y: number, period: number, seed: number, periodY: number = period): number {
  const fx = (x / DETAIL_TILE_SIZE) * period;
  const fy = (y / DETAIL_TILE_SIZE) * periodY;
  const ix = Math.floor(fx), iy = Math.floor(fy);
  let tx = fx - ix, ty = fy - iy;
  tx = tx * tx * (3 - 2 * tx);
  ty = ty * ty * (3 - 2 * ty);
  const x0 = ix % period, y0 = iy % periodY, x1 = (ix + 1) % period, y1 = (iy + 1) % periodY;
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed), c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  return (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * ty;
}

/** 타일 한 칸의 값 (0..1). kind: 0 모래 물결 · 1 자갈 · 2 풀 결 · 3 바위 결 */
export function detailTileValue(kind: number, x: number, y: number): number {
  const u = x / DETAIL_TILE_SIZE, v = y / DETAIL_TILE_SIZE;
  let t: number;
  if (kind === 0) {
    // 비스듬한 물결 줄무늬, 노이즈로 휘게
    const warp = tileNoise(x, y, 4, 11) * 2.4;
    t = 0.5 + 0.5 * Math.sin(TAU * (4 * u + 1 * v) + warp * TAU * 0.5);
    t = 0.5 + (t - 0.5) * 0.7 + (tileNoise(x, y, 16, 12) - 0.5) * 0.25;
  } else if (kind === 1) {
    // 자갈: 굵은 알갱이 + 잔 알갱이를 문턱값으로 끊어 돌멩이처럼
    const g = tileNoise(x, y, 8, 21) * 0.65 + tileNoise(x, y, 16, 22) * 0.35;
    t = Math.min(1, Math.max(0, (g - 0.5) * 2.2 + 0.5));
  } else if (kind === 2) {
    // 풀 결: 세로로 길쭉한 잔 노이즈
    t = tileNoise(x, y, 32, 31) * 0.5 + tileNoise(x, y, 4, 32, 16) * 0.5;
    t = Math.min(1, Math.max(0, (t - 0.5) * 1.6 + 0.5));
  } else {
    // 바위: 큰 덩어리 + 갈라진 줄
    const a = tileNoise(x, y, 4, 41), b = tileNoise(x, y, 12, 42);
    t = 0.5 + (a - 0.5) * 0.9 + (b - 0.5) * 0.4;
    t = Math.min(1, Math.max(0, t));
  }
  // 대비를 낮춘다: 0.5 중심, 폭 ±0.3
  return 0.5 + (t - 0.5) * 0.6;
}

/** RGBA 바이트로 타일을 만든다 (size×size×4) */
export function generateDetailTiles(size: number = DETAIL_TILE_SIZE): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4;
      for (let k = 0; k < 4; k++) data[o + k] = Math.round(detailTileValue(k, x, y) * 255);
    }
  }
  return data;
}

let shared: DataTexture | null = null;

/** 공용 타일 텍스처 (한 번만 만든다). userData.shared = true 라 무대 해제 때 지우지 않는다. */
export function sharedDetailTiles(): DataTexture {
  if (shared) return shared;
  const tex = new DataTexture(generateDetailTiles(), DETAIL_TILE_SIZE, DETAIL_TILE_SIZE, RGBAFormat, UnsignedByteType);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  tex.userData.shared = true;
  shared = tex;
  return tex;
}
