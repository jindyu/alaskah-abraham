import {
  BufferGeometry, DataTexture, Float32BufferAttribute, HalfFloatType, Mesh, OrthographicCamera, RGBAFormat,
  Scene, ShaderMaterial, UnsignedByteType, Vector2, Vector3, WebGLRenderTarget,
  type Camera, type Texture, type WebGLRenderer,
} from 'three';
import type { Grade } from './grades.ts';

/**
 * 후처리 (D1-3): 장면을 HDR 타깃에 그린 뒤 **전체 화면 한 번**으로 색 등급 + 비네트 (+ sRGB 출력).
 * 블룸은 켜고 끌 수 있다 (켜면 1/4 해상도 작은 패스 3개가 더해진다: 밝은 곳 추리기 + 가로·세로 흐리기).
 * 통계(stats)는 장면만 센다 (그림자 포함, 후처리 삼각형 제외) — 성능 예산과 같은 기준.
 */
const FULLSCREEN_VERT = `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const GRADE_FRAG = `
uniform sampler2D tScene, tBloom;
uniform float uExposure, uSat, uContrast, uVignette, uBloom;
uniform vec3 uShadowTint, uHighTint;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tScene, vUv).rgb * uExposure + texture2D(tBloom, vUv).rgb * uBloom;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c *= mix(uShadowTint, uHighTint, smoothstep(0.02, 0.5, l));
  l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSat);
  // 대비는 감마 공간에서 (선형에서 하면 어두운 쪽이 뭉개진다)
  vec3 s = pow(max(c, 0.0), vec3(1.0 / 2.2));
  s = (s - 0.5) * uContrast + 0.5;
  c = pow(max(s, 0.0), vec3(2.2));
  float dist = length(vUv - 0.5) * 1.414;
  c *= 1.0 - uVignette * smoothstep(0.35, 1.0, dist);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const BRIGHT_FRAG = `
uniform sampler2D tScene;
uniform float uThreshold;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tScene, vUv).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  gl_FragColor = vec4(c * smoothstep(uThreshold, uThreshold + 0.5, l), 1.0);
}`;

// 9탭 가우시안을 선형 보간 표본 5번으로
const BLUR_FRAG = `
uniform sampler2D tInput;
uniform vec2 uStep;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tInput, vUv).rgb * 0.2270270270;
  c += texture2D(tInput, vUv + uStep * 1.3846153846).rgb * 0.3162162162;
  c += texture2D(tInput, vUv - uStep * 1.3846153846).rgb * 0.3162162162;
  c += texture2D(tInput, vUv + uStep * 3.2307692308).rgb * 0.0702702703;
  c += texture2D(tInput, vUv - uStep * 3.2307692308).rgb * 0.0702702703;
  gl_FragColor = vec4(c, 1.0);
}`;

export class PostPipeline {
  /** 장면만 센 삼각형·드로우콜 (매 프레임 갱신) */
  readonly stats = { triangles: 0, calls: 0 };
  /** false 면 후처리 없이 화면에 바로 (비교용) */
  enabled = true;
  bloom = false;
  /** 블룸 밝은 곳 문턱 (선형 휘도) */
  bloomThreshold = 0.85;

  private readonly renderer: WebGLRenderer;
  private readonly sceneTarget: WebGLRenderTarget;
  private readonly bloomA: WebGLRenderTarget;
  private readonly bloomB: WebGLRenderTarget;
  private readonly black: DataTexture;
  private readonly quad: Mesh;
  private readonly quadScene = new Scene();
  private readonly quadCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly gradeMat: ShaderMaterial;
  private readonly brightMat: ShaderMaterial;
  private readonly blurMat: ShaderMaterial;
  private readonly size = new Vector2();
  private gradeBloom = 0;

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
    renderer.info.autoReset = false; // 한 프레임에 render() 를 여러 번 부르므로 직접 리셋한다
    this.sceneTarget = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
    this.bloomA = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
    this.bloomB = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
    this.black = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, RGBAFormat, UnsignedByteType);
    this.black.needsUpdate = true;

    this.gradeMat = new ShaderMaterial({
      vertexShader: FULLSCREEN_VERT, fragmentShader: GRADE_FRAG, depthTest: false, depthWrite: false,
      uniforms: {
        tScene: { value: this.sceneTarget.texture }, tBloom: { value: this.black as Texture },
        uExposure: { value: 1 }, uSat: { value: 1 }, uContrast: { value: 1 }, uVignette: { value: 0 }, uBloom: { value: 0 },
        uShadowTint: { value: new Vector3(1, 1, 1) }, uHighTint: { value: new Vector3(1, 1, 1) },
      },
    });
    this.brightMat = new ShaderMaterial({
      vertexShader: FULLSCREEN_VERT, fragmentShader: BRIGHT_FRAG, depthTest: false, depthWrite: false,
      uniforms: { tScene: { value: this.sceneTarget.texture }, uThreshold: { value: this.bloomThreshold } },
    });
    this.blurMat = new ShaderMaterial({
      vertexShader: FULLSCREEN_VERT, fragmentShader: BLUR_FRAG, depthTest: false, depthWrite: false,
      uniforms: { tInput: { value: null as Texture | null }, uStep: { value: new Vector2() } },
    });
    const tri = new BufferGeometry();
    tri.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new Mesh(tri, this.gradeMat);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
  }

  /** 창 크기가 바뀐 뒤 (renderer.setSize 다음에) 부른다 */
  setSize(): void {
    this.renderer.getDrawingBufferSize(this.size);
    const w = Math.max(1, this.size.x);
    const h = Math.max(1, this.size.y);
    this.sceneTarget.setSize(w, h);
    const bw = Math.max(1, Math.floor(w / 4));
    const bh = Math.max(1, Math.floor(h / 4));
    this.bloomA.setSize(bw, bh);
    this.bloomB.setSize(bw, bh);
  }

  setGrade(g: Grade): void {
    const u = this.gradeMat.uniforms;
    u.uExposure.value = g.exposure;
    u.uSat.value = g.saturation;
    u.uContrast.value = g.contrast;
    u.uVignette.value = g.vignette;
    (u.uShadowTint.value as Vector3).set(...g.shadowTint);
    (u.uHighTint.value as Vector3).set(...g.highlightTint);
    this.gradeBloom = g.bloom;
  }

  render(scene: Scene, camera: Camera): void {
    const r = this.renderer;
    r.info.reset();
    if (!this.enabled) {
      r.setRenderTarget(null);
      r.render(scene, camera);
      this.captureStats();
      return;
    }
    r.setRenderTarget(this.sceneTarget);
    r.render(scene, camera);
    this.captureStats();

    const u = this.gradeMat.uniforms;
    if (this.bloom) {
      this.brightMat.uniforms.uThreshold.value = this.bloomThreshold;
      this.pass(this.brightMat, this.bloomA);
      const bu = this.blurMat.uniforms;
      bu.tInput.value = this.bloomA.texture;
      (bu.uStep.value as Vector2).set(1 / this.bloomA.width, 0);
      this.pass(this.blurMat, this.bloomB);
      bu.tInput.value = this.bloomB.texture;
      (bu.uStep.value as Vector2).set(0, 1 / this.bloomB.height);
      this.pass(this.blurMat, this.bloomA);
      u.tBloom.value = this.bloomA.texture;
      u.uBloom.value = this.gradeBloom;
    } else {
      u.tBloom.value = this.black;
      u.uBloom.value = 0;
    }
    this.pass(this.gradeMat, null);
  }

  dispose(): void {
    this.sceneTarget.dispose();
    this.bloomA.dispose();
    this.bloomB.dispose();
    this.black.dispose();
    this.quad.geometry.dispose();
    this.gradeMat.dispose();
    this.brightMat.dispose();
    this.blurMat.dispose();
  }

  private pass(mat: ShaderMaterial, target: WebGLRenderTarget | null): void {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  private captureStats(): void {
    this.stats.triangles = this.renderer.info.render.triangles;
    this.stats.calls = this.renderer.info.render.calls;
  }
}

