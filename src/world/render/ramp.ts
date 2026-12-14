import { DataTexture, NearestFilter, RedFormat, UnsignedByteType } from 'three';

/**
 * 툰 계단 텍스처 (D1-2).
 * three 의 MeshToonMaterial 은 gradientMap 을 x = dot(N, L)·0.5 + 0.5 로 읽는다.
 * 계단은 dot(N, L) 문턱값으로 적는다: { from, value } = "dot(N,L) 이 from 이상이면 밝기 value".
 */
export interface RampStep {
  /** dot(N, L) 하한 (-1..1). 첫 계단은 -1 */
  from: number;
  /** 직접광에 곱할 밝기 (0..1) */
  value: number;
}

/** 소품·인물: 그늘 / 중간 / 빛 — 또렷한 3단 */
export const PROP_RAMP: readonly RampStep[] = [
  { from: -1, value: 0.0 },
  { from: -0.02, value: 0.5 },
  { from: 0.38, value: 1.0 },
];

/** 지형: 텍스처 칠하기와 겹쳐 얼룩지지 않게 대비를 낮춘 3단 (계획 §8 위험 대응) */
export const TERRAIN_RAMP: readonly RampStep[] = [
  { from: -1, value: 0.12 },
  { from: 0.0, value: 0.62 },
  { from: 0.3, value: 1.0 },
];

/** 계단 표 → 텍셀 값 (테스트용으로 밖에 둔다) */
export function rampTexels(steps: readonly RampStep[], size = 64): Uint8Array {
  if (steps.length === 0 || steps[0].from > -1) throw new Error('ramp: first step must start at -1');
  for (let k = 1; k < steps.length; k++) {
    if (!(steps[k].from > steps[k - 1].from)) throw new Error('ramp: steps must be in increasing order');
  }
  const out = new Uint8Array(size);
  for (let i = 0; i < size; i++) {
    const dotNL = ((i + 0.5) / size) * 2 - 1;
    let v = steps[0].value;
    for (const s of steps) if (dotNL >= s.from) v = s.value;
    out[i] = Math.round(Math.min(1, Math.max(0, v)) * 255);
  }
  return out;
}

/** 계단 텍스처. 여러 재질이 나눠 쓰므로 userData.shared = true (무대 해제 때 지우지 않는다) */
export function createRampTexture(steps: readonly RampStep[], size = 64): DataTexture {
  const tex = new DataTexture(rampTexels(steps, size), size, 1, RedFormat, UnsignedByteType);
  tex.minFilter = NearestFilter;
  tex.magFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.userData.shared = true;
  tex.needsUpdate = true;
  return tex;
}

let propRamp: DataTexture | null = null;
let terrainRamp: DataTexture | null = null;
/** 공용 계단 텍스처 (처음 부를 때 한 번 만든다) */
export function sharedRamp(kind: 'prop' | 'terrain'): DataTexture {
  if (kind === 'prop') return (propRamp ??= createRampTexture(PROP_RAMP));
  return (terrainRamp ??= createRampTexture(TERRAIN_RAMP));
}
