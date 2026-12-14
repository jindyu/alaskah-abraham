import { Color, MeshToonMaterial, type Material, type MeshStandardMaterial, type Texture } from 'three';
import { sharedRamp } from './ramp.ts';

/**
 * 소품·인물 공용 툰 재질 (D1-2): 계단 텍스처 + 림라이트.
 * 림 세기·색은 모든 툰 재질이 같은 uniform 객체를 나눠 쓴다 → 시간대 프리셋에서 한 번에 바뀐다.
 */
export const RIM = {
  uRimColor: { value: new Color('#ffffff') },
  uRimStrength: { value: 0 },
};

/** 시간대 프리셋에서 림을 바꾼다 (할당 없음) */
export function setRim(color: string, strength: number): void {
  RIM.uRimColor.value.set(color);
  RIM.uRimStrength.value = strength;
}

/** 림: 시선과 면이 거의 나란한 가장자리(프레넬)에 빛 띠. 계단처럼 또렷하게. */
const RIM_GLSL = `
{
  float rimF = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
  outgoingLight += uRimColor * diffuseColor.rgb * (smoothstep(0.6, 0.7, rimF) * uRimStrength);
}
#include <opaque_fragment>`;

/** 툰 재질에 림을 붙인다 */
export function addRim(mat: MeshToonMaterial): MeshToonMaterial {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = RIM.uRimColor;
    shader.uniforms.uRimStrength = RIM.uRimStrength;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRimColor;\nuniform float uRimStrength;')
      .replace('#include <opaque_fragment>', RIM_GLSL);
  };
  mat.customProgramCacheKey = () => 'toon-rim-v1';
  return mat;
}

export interface ToonParams {
  color?: Color | string;
  map?: Texture | null;
  vertexColors?: boolean;
  emissive?: Color | string;
  emissiveIntensity?: number;
}

export function createToonMaterial(p: ToonParams = {}): MeshToonMaterial {
  const mat = new MeshToonMaterial({
    color: p.color ?? '#ffffff',
    map: p.map ?? null,
    vertexColors: p.vertexColors ?? false,
    emissive: p.emissive ?? '#000000',
    emissiveIntensity: p.emissiveIntensity ?? 1,
    gradientMap: sharedRamp('prop'),
  });
  return addRim(mat);
}

/**
 * glTF 에서 읽은 재질(MeshStandardMaterial)을 툰 재질로 바꾼다. 색·텍스처·발광·투명을 옮긴다.
 * cache: 같은 원본 재질은 같은 툰 재질로 (드로우콜·프로그램 공유 유지).
 */
export function toonFromStandard(src: Material, cache: Map<Material, MeshToonMaterial>): MeshToonMaterial {
  const hit = cache.get(src);
  if (hit) return hit;
  const s = src as MeshStandardMaterial;
  const mat = createToonMaterial({
    color: s.color ?? '#ffffff',
    map: s.map ?? null,
    vertexColors: s.vertexColors,
    emissive: s.emissive ?? '#000000',
    emissiveIntensity: s.emissiveIntensity ?? 1,
  });
  if (s.emissiveMap) mat.emissiveMap = s.emissiveMap;
  mat.name = src.name;
  mat.transparent = src.transparent;
  mat.opacity = src.opacity;
  mat.alphaTest = src.alphaTest;
  mat.side = src.side;
  cache.set(src, mat);
  return mat;
}
