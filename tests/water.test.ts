import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, MeshToonMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { WATER, applyWaterMaterials, createWaterMaterial, updateWater } from '../src/world/render/water.ts';

function compile(mat: MeshToonMaterial) {
  const shader = {
    uniforms: {} as Record<string, unknown>,
    vertexShader: '#include <common>\nvoid main(){\n#include <begin_vertex>\n}',
    fragmentShader: '#include <common>\nvoid main(){\n#include <opaque_fragment>\n}',
  };
  (mat.onBeforeCompile as unknown as (s: unknown, r: unknown) => void)(shader, {});
  return shader;
}

describe('수면 재질', () => {
  it('시간 uniform 을 모든 수면 재질이 나눠 쓰고, 정점 셰이더에 출렁임이 들어간다', () => {
    const a = compile(createWaterMaterial('#336677'));
    const b = compile(createWaterMaterial('#224455'));
    expect(a.uniforms.uWaterTime).toBe(WATER.uWaterTime);
    expect(b.uniforms.uWaterTime).toBe(WATER.uWaterTime);
    expect(a.vertexShader).toContain('uniform float uWaterTime;');
    expect(a.vertexShader).toContain('transformed.y +=');
    expect(a.fragmentShader).toContain('uRimColor'); // 림은 그대로
  });

  it('updateWater 는 uniform 값만 바꾼다 (객체 그대로)', () => {
    const u = WATER.uWaterTime;
    updateWater(12.5);
    expect(WATER.uWaterTime).toBe(u);
    expect(u.value).toBe(12.5);
    updateWater(0);
  });
});

describe('applyWaterMaterials', () => {
  function stage() {
    const root = new Group();
    const water = new MeshStandardMaterial({ color: '#547080' });
    water.name = 'water';
    const clay = new MeshStandardMaterial({ color: '#aa6644' });
    clay.name = 'clay';
    const river = new Mesh(new BoxGeometry(), water);
    river.name = 'water_euphrates';
    const jar = new Mesh(new BoxGeometry(), clay);
    jar.name = 'water_jar'; // 이름이 water_ 로 시작해도 재질이 water 가 아니면 그대로
    root.add(river, jar);
    return { root, river, jar, clay };
  }

  it('재질 이름이 water 인 메시만 수면 재질(원본 색)로 바꾼다', () => {
    const { root, river, jar, clay } = stage();
    expect(applyWaterMaterials(root)).toBe(1);
    const m = river.material as unknown as MeshToonMaterial;
    expect(m.isMeshToonMaterial).toBe(true);
    expect(m.userData.isWater).toBe(true);
    expect(m.color.getHexString()).toBe(new Color('#547080').getHexString());
    expect(jar.material).toBe(clay);
  });

  it('두 번 불러도 같은 결과 (이미 바꾼 것은 건너뜀)', () => {
    const { root, river } = stage();
    applyWaterMaterials(root);
    const first = river.material;
    expect(applyWaterMaterials(root)).toBe(0);
    expect(river.material).toBe(first);
  });
});
