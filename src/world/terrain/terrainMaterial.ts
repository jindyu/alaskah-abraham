import { DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshToonMaterial, RGBAFormat, UnsignedByteType } from 'three';
import { sharedDetailTiles } from './detailTiles.ts';
import { sharedRamp } from '../render/ramp.ts';
import type { TerrainPalette } from './terrainColor.ts';
import type { ByteMap } from './terrainMesh.ts';

/**
 * 지형 재질: 텍스처 칠하기 (R16).
 *  - 땅 종류 지도(splat)를 텍스처로 올려 픽셀마다 읽는다 → 길·풀밭 경계 해상도가 삼각형 크기와 무관.
 *  - 경계는 값 노이즈로 흔든 뒤 날카롭게(sharp) 해서, 번지지 않고 손으로 칠한 듯한 가장자리를 만든다.
 *  - 면 단위로 남기는 것: 면 법선(각진 음영), 경사 바위(`rock` 속성), 명도 흔들기(정점 색).
 *  - 음영은 툰 계단 (D1-2). 지형용 계단은 소품보다 대비가 낮다 (TERRAIN_RAMP).
 */
export interface TerrainMaterialOptions {
  /** 경계 날카로움 (지수). 1 = 그대로 섞기, 클수록 또렷 */
  sharpness?: number;
  /** 경계 흔들기 세기 (0..1) */
  edgeJitter?: number;
  /** 세부 무늬 세기 (0 = 끔). 기본은 setTerrainDetailDefault 값 */
  detail?: number;
}

/** 세부 무늬 기본 세기 (D1-9: 대비 낮게). 뷰어의 &detail=0 이 바꾼다 */
export const DEFAULT_DETAIL_STRENGTH = 0.3;
/** 무늬 한 칸의 실제 길이 (m) */
export const DETAIL_TILE_METERS = 1.5;
let detailDefault = DEFAULT_DETAIL_STRENGTH;
export function setTerrainDetailDefault(v: number): void { detailDefault = v; }

/** 땅 종류 지도가 없는 무대: 전부 모래 */
const ALL_SAND: ByteMap = { nx: 2, nz: 2, data: new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]) };

export function createTerrainMaterial(
  splatOrNull: ByteMap | null, palette: TerrainPalette, sizeX: number, sizeZ: number, opts: TerrainMaterialOptions = {},
): MeshToonMaterial {
  const splat = splatOrNull ?? { ...ALL_SAND, data: ALL_SAND.data.slice() };
  const tex = new DataTexture(splat.data, splat.nx, splat.nz, RGBAFormat, UnsignedByteType);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;

  // 표본 (i, j) 는 x = -sx/2 + i·dx — 텍셀 중심에 맞춘다: u = x·(w-1)/(sx·w) + 0.5
  const uv = splatUvScale(splat.nx, splat.nz, sizeX, sizeZ);
  const mat = new MeshToonMaterial({ vertexColors: true, gradientMap: sharedRamp('terrain') });
  const detailStrength = { value: opts.detail ?? detailDefault };
  mat.userData.detailStrength = detailStrength;
  mat.userData.splatTexture = tex;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSplat = { value: tex };
    shader.uniforms.uUV = { value: uv };
    shader.uniforms.uSand = { value: palette.sand };
    shader.uniforms.uDirt = { value: palette.dirt };
    shader.uniforms.uGrass = { value: palette.grass };
    shader.uniforms.uRock = { value: palette.rock };
    shader.uniforms.uSharp = { value: opts.sharpness ?? 6 };
    shader.uniforms.uJitter = { value: opts.edgeJitter ?? 0.35 };
    shader.uniforms.uDetail = { value: sharedDetailTiles() };
    shader.uniforms.uDetailStrength = detailStrength;
    shader.uniforms.uDetailScale = { value: 1 / DETAIL_TILE_METERS };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float rock;\nvarying float vRock;\nvarying vec2 vXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = rock;\nvXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uSplat;
uniform vec2 uUV;
uniform vec3 uSand, uDirt, uGrass, uRock;
uniform float uSharp, uJitter, uDetailStrength, uDetailScale;
uniform sampler2D uDetail;
varying float vRock;
varying vec2 vXZ;
float tHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float tNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(tHash(i), tHash(i + vec2(1.0, 0.0)), f.x), mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`)
      .replace('#include <color_fragment>', `
vec4 w = texture2D(uSplat, vXZ * uUV + 0.5);
float n1 = tNoise(vXZ * 0.45) * 0.6 + tNoise(vXZ * 1.7) * 0.4;
float n2 = tNoise(vXZ * 0.45 + 17.3) * 0.6 + tNoise(vXZ * 1.7 + 5.1) * 0.4;
w += (vec4(n1, 1.0 - n1, n2, 1.0 - n2) - 0.5) * uJitter;
w = pow(max(w, 0.0), vec4(uSharp));
w /= max(w.x + w.y + w.z + w.w, 1e-4);
vec3 tc = uSand * w.x + uDirt * w.y + uGrass * w.z + uRock * w.w;
tc = mix(tc, uRock, vRock);
vec4 dw = mix(w, vec4(0.0, 0.0, 0.0, 1.0), vRock);
float dn = dot(texture2D(uDetail, vXZ * uDetailScale), dw) - 0.5;
float dFade = 1.0 - smoothstep(18.0, 60.0, length(vViewPosition));
tc *= 1.0 + dn * uDetailStrength * 2.0 * dFade;
diffuseColor.rgb *= tc * vColor.rgb;`);
  };
  mat.customProgramCacheKey = () => 'terrain-splat-toon-v2-detail';
  return mat;
}

/** 재질과 그 텍스처를 해제한다. */
export function disposeTerrainMaterial(mat: MeshToonMaterial): void {
  (mat.userData.splatTexture as DataTexture | undefined)?.dispose();
  mat.dispose();
}

/** 셰이더가 쓰는 uv 변환 (테스트용으로 밖에 둔다): u = x·uv[0] + 0.5, v = z·uv[1] + 0.5 */
export function splatUvScale(nx: number, nz: number, sizeX: number, sizeZ: number): [number, number] {
  return [(nx - 1) / (sizeX * nx), (nz - 1) / (sizeZ * nz)];
}
