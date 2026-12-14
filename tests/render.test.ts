import { Color, MeshStandardMaterial, MeshToonMaterial, Texture, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { GRADES, gradeOrDefault } from '../src/world/render/grades.ts';
import { PROP_RAMP, TERRAIN_RAMP, createRampTexture, rampTexels, sharedRamp } from '../src/world/render/ramp.ts';
import { createSky } from '../src/world/render/sky.ts';
import { RIM, addRim, setRim, toonFromStandard } from '../src/world/render/toon.ts';
import { TIME_PRESETS } from '../src/world/stage/lighting.ts';

/** 텍셀 i 의 dot(N,L) (ramp.ts 와 같은 식) */
const dotAt = (i: number, size: number) => ((i + 0.5) / size) * 2 - 1;

describe('계단 텍스처', () => {
  it('dot(N,L) 문턱값마다 정한 밝기가 된다', () => {
    const size = 64;
    const t = rampTexels(PROP_RAMP, size);
    for (let i = 0; i < size; i++) {
      const d = dotAt(i, size);
      const want = d >= 0.38 ? 255 : d >= -0.02 ? 128 : 0;
      expect(t[i]).toBe(want);
    }
  });

  it('지형 계단은 그늘도 완전히 검지 않고 소품보다 대비가 낮다', () => {
    expect(TERRAIN_RAMP[0].value).toBeGreaterThan(PROP_RAMP[0].value);
    expect(TERRAIN_RAMP[1].value).toBeGreaterThan(PROP_RAMP[1].value);
  });

  it('잘못된 계단 표는 거부', () => {
    expect(() => rampTexels([{ from: -0.5, value: 1 }])).toThrow(/-1/);
    expect(() => rampTexels([{ from: -1, value: 0 }, { from: 0.5, value: 1 }, { from: 0.2, value: 0.5 }])).toThrow(/order/);
  });

  it('공용 계단 텍스처는 한 번만 만들고 shared 표시가 붙는다', () => {
    expect(sharedRamp('prop')).toBe(sharedRamp('prop'));
    expect(sharedRamp('prop')).not.toBe(sharedRamp('terrain'));
    expect(createRampTexture(PROP_RAMP).userData.shared).toBe(true);
  });
});

describe('툰 재질', () => {
  it('glTF 재질의 색·텍스처·발광·투명을 옮기고, 같은 원본은 같은 툰 재질', () => {
    const map = new Texture();
    const src = new MeshStandardMaterial({ color: '#336699', map, emissive: '#ff8800', emissiveIntensity: 2, transparent: true, opacity: 0.5 });
    src.name = 'tent_goat';
    const cache = new Map();
    const a = toonFromStandard(src, cache);
    expect(a).toBeInstanceOf(MeshToonMaterial);
    expect(a.color.getHexString()).toBe(new Color('#336699').getHexString());
    expect(a.map).toBe(map);
    expect(a.emissive.getHexString()).toBe(new Color('#ff8800').getHexString());
    expect(a.emissiveIntensity).toBe(2);
    expect(a.transparent).toBe(true);
    expect(a.opacity).toBe(0.5);
    expect(a.name).toBe('tent_goat');
    expect(a.gradientMap).toBe(sharedRamp('prop'));
    expect(toonFromStandard(src, cache)).toBe(a);
  });

  it('림: 셰이더에 공용 uniform 을 넣고, setRim 은 모든 재질에 한 번에 반영', () => {
    const mat = addRim(new MeshToonMaterial());
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: '',
      fragmentShader: '#include <common>\nvoid main() {\n#include <opaque_fragment>\n}',
    };
    mat.onBeforeCompile(shader as never, undefined as never);
    expect(shader.uniforms.uRimColor).toBe(RIM.uRimColor);
    expect(shader.uniforms.uRimStrength).toBe(RIM.uRimStrength);
    expect(shader.fragmentShader).toContain('uniform vec3 uRimColor');
    expect(shader.fragmentShader).toContain('rimF');
    expect(shader.fragmentShader).toContain('#include <opaque_fragment>');
    setRim('#ff0000', 0.4);
    expect(RIM.uRimStrength.value).toBe(0.4);
    expect(RIM.uRimColor.value.getHexString()).toBe('ff0000');
  });
});

describe('하늘', () => {
  it('하늘의 해는 빛이 나아가는 방향의 반대쪽', () => {
    const sky = createSky(100);
    const p = TIME_PRESETS.dusk;
    sky.set({ zenith: p.zenith, horizon: p.fog, glowColor: p.glowColor, glow: p.glow, glowTightness: p.glowTightness },
      new Vector3(1, -1, 0));
    const u = (sky.mesh.material as unknown as { uniforms: Record<string, { value: unknown }> }).uniforms;
    const toSun = u.uToSun.value as Vector3;
    expect(toSun.x).toBeCloseTo(-Math.SQRT1_2);
    expect(toSun.y).toBeCloseTo(Math.SQRT1_2);
    expect((u.uHorizon.value as Color).getHexString()).toBe(new Color(p.fog).getHexString());
    sky.dispose();
  });

  it('모든 시간대 프리셋이 하늘·림 값을 갖는다', () => {
    for (const [name, p] of Object.entries(TIME_PRESETS)) {
      for (const c of [p.zenith, p.glowColor, p.rimColor, p.fog]) expect(c, name).toMatch(/^#[0-9a-f]{6}$/i);
      expect(p.glow, name).toBeGreaterThanOrEqual(0);
      expect(p.rimStrength, name).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('색 등급', () => {
  it('이름이 없거나 틀리면 present', () => {
    expect(gradeOrDefault(null)[0]).toBe('present');
    expect(gradeOrDefault('nope')[0]).toBe('present');
    expect(gradeOrDefault('tent')[1]).toBe(GRADES.tent);
  });

  it('값이 쓸 만한 범위', () => {
    for (const [name, g] of Object.entries(GRADES)) {
      expect(g.saturation, name).toBeGreaterThan(0.5);
      expect(g.saturation, name).toBeLessThan(1.5);
      expect(g.contrast, name).toBeGreaterThan(0.7);
      expect(g.contrast, name).toBeLessThan(1.5);
      expect(g.vignette, name).toBeGreaterThanOrEqual(0);
      expect(g.vignette, name).toBeLessThanOrEqual(1);
    }
  });
});
