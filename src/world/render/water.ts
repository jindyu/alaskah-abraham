import type { Color, Material, Mesh, MeshToonMaterial, Object3D } from 'three';
import { createToonMaterial } from './toon.ts';

/**
 * 수면 (1-3): 면 색 + 느린 정점 출렁임. 반사·투명 없음.
 * 모든 수면 재질이 같은 시간 uniform 하나를 나눠 쓴다 → 매 프레임 `updateWater(t)` 한 번이면 끝 (할당 없음).
 */
export const WATER = {
  uWaterTime: { value: 0 },
};

/** 출렁임: 높이 ±0.06·0.04 m, 물결 길이 약 45·70 m, 느린 속도 */
const WATER_GLSL_VERTEX = `
#include <begin_vertex>
{
  vec4 wp = modelMatrix * vec4(transformed, 1.0);
  transformed.y += 0.06 * sin(wp.x * 0.09 + wp.z * 0.05 + uWaterTime * 0.55)
                 + 0.04 * sin(wp.z * 0.14 - wp.x * 0.03 - uWaterTime * 0.4);
}`;

/** 시간(초)을 올린다. 매 프레임 불러도 uniform 값만 바뀐다. */
export function updateWater(t: number): void {
  WATER.uWaterTime.value = t;
}

/** 수면 툰 재질: 같은 계단 음영 + 정점 출렁임. 프로그램은 모든 수면 재질이 공유한다. */
export function createWaterMaterial(color: Color | string = '#557a80'): MeshToonMaterial {
  const mat = createToonMaterial({ color });
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prev.call(mat, shader, renderer);
    shader.uniforms.uWaterTime = WATER.uWaterTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWaterTime;')
      .replace('#include <begin_vertex>', WATER_GLSL_VERTEX);
  };
  mat.customProgramCacheKey = () => 'water-toon-v1';
  mat.name = 'water';
  mat.userData.isWater = true;
  mat.userData.keepMaterial = true; // 소품 병합(mergeProps)이 정점 색 공용 재질로 바꾸지 않게
  return mat;
}

/** 재질 이름이 `water` 로 시작하면 수면 (`water`, `water_euphrates`, `water.001`). `water_jar` 같은 메시 이름은 상관없다. */
const WATER_NAME = /^water(?:[_.\d]|$)/;

/**
 * glTF 소품 중 재질 이름이 water* 인 메시를 수면 재질로 바꾼다 (원본 색을 이어받음). 바꾼 메시 수를 돌려준다.
 * 툰 재질 변환(toonFromStandard) 뒤에 부른다. 이미 바꾼 메시는 건너뛴다. 짓는 때만 쓴다.
 */
export function applyWaterMaterials(root: Object3D): number {
  let n = 0;
  const made = new Map<Material, MeshToonMaterial>();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const src = mesh.material;
    if (Array.isArray(src) || src.userData.isWater || !WATER_NAME.test(src.name)) return;
    let w = made.get(src);
    if (!w) {
      w = createWaterMaterial((src as MeshToonMaterial).color);
      w.name = src.name;
      made.set(src, w);
    }
    mesh.material = w;
    mesh.castShadow = false;
    n++;
  });
  for (const old of made.keys()) old.dispose();
  return n;
}
