import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, Vector3, type Camera } from 'three';

/**
 * 하늘: 카메라를 따라다니는 그라디언트 돔 (1-2).
 * 지평선 색 = 안개 색 → 지형 끝이 하늘에 녹는다. 해(밤에는 달) 둘레에 부드러운 빛.
 */
export interface SkyLook {
  zenith: string;
  horizon: string;
  /** 해 둘레 빛 색 */
  glowColor: string;
  /** 해 둘레 빛 세기 (0 = 없음) */
  glow: number;
  /** 빛 퍼짐: 클수록 작고 또렷 */
  glowTightness: number;
}

const VERT = `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww; // 언제나 가장 먼 깊이
}`;

const FRAG = `
uniform vec3 uZenith, uHorizon, uGlowColor, uToSun;
uniform float uGlow, uTight;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
  float s = max(dot(d, uToSun), 0.0);
  col += uGlowColor * (uGlow * (pow(s, uTight) * 0.8 + pow(s, uTight * 12.0) * 1.5));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface Sky {
  mesh: Mesh;
  /** 시간대에 맞춘다. sunLightDir 는 빛이 나아가는 방향(무대 sun.dir) — 하늘의 해는 그 반대쪽 */
  set(look: SkyLook, sunLightDir: Vector3): void;
  /** 매 프레임: 카메라를 따라간다 (할당 없음) */
  follow(camera: Camera): void;
  dispose(): void;
}

export function createSky(radius = 3000): Sky {
  const uniforms = {
    uZenith: { value: new Color() },
    uHorizon: { value: new Color() },
    uGlowColor: { value: new Color() },
    uToSun: { value: new Vector3(0, 1, 0) },
    uGlow: { value: 0 },
    uTight: { value: 8 },
  };
  const mat = new ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
    side: BackSide, depthWrite: false, fog: false,
  });
  const mesh = new Mesh(new SphereGeometry(radius, 32, 16), mat);
  mesh.name = 'sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return {
    mesh,
    set(look, sunLightDir) {
      uniforms.uZenith.value.set(look.zenith);
      uniforms.uHorizon.value.set(look.horizon);
      uniforms.uGlowColor.value.set(look.glowColor);
      uniforms.uGlow.value = look.glow;
      uniforms.uTight.value = look.glowTightness;
      uniforms.uToSun.value.copy(sunLightDir).negate().normalize();
    },
    follow(camera) {
      mesh.position.copy(camera.position);
    },
    dispose() {
      mesh.geometry.dispose();
      mat.dispose();
      mesh.removeFromParent();
    },
  };
}
