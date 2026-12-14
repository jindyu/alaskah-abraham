import { Quaternion, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { applyLighting, TIME_PRESETS } from '../src/world/stage/lighting.ts';
import { validManifest } from './helpers.ts';

/** 해가 비추는 방향(해 → 원점) */
const lightDir = (scene: Scene, time?: string) => {
  const m = validManifest();
  m.sun = { dir: [0.8, -0.3, -0.4], time: 'dusk' };
  const l = applyLighting(scene, m, time);
  const d = new Vector3().sub(l.sun.position).normalize();
  l.dispose();
  return { d, time: l.time };
};

describe('lighting', () => {
  it('무대가 정한 시간대에서는 무대의 해 방향을 쓴다', () => {
    const { d, time } = lightDir(new Scene());
    expect(time).toBe('dusk');
    const want = new Vector3(0.8, -0.3, -0.4).normalize();
    expect(d.distanceTo(want)).toBeLessThan(1e-6);
  });

  it('다른 시간대로 볼 때 프리셋에 방향이 있으면 그것을 쓴다', () => {
    const scene = new Scene();
    const preset = TIME_PRESETS.dusk.sunDir!;
    const m = validManifest();
    m.sun = { dir: [0.1, -1, 0.1], time: 'afternoon' };
    const l = applyLighting(scene, m, 'dusk');
    const d = new Vector3().sub(l.sun.position).normalize();
    expect(d.distanceTo(new Vector3(...preset).normalize())).toBeLessThan(1e-6);
    l.dispose();
  });

  it('모르는 시간대는 오후로, 해제하면 장면에서 빠진다', () => {
    const scene = new Scene();
    const l = applyLighting(scene, validManifest(), 'midnight_party');
    expect(l.time).toBe('afternoon');
    l.dispose();
    expect(scene.children.length).toBe(0);
    expect(scene.fog).toBeNull();
  });

  it('light=lamp 마커마다 점광원, 그림자는 첫 등불만, 해제하면 빠진다', () => {
    const scene = new Scene();
    const mk = (name: string, light?: string) => ({
      kind: 'act' as const, id: name, name: `act_${name}`, position: new Vector3(1, 2, 3), quaternion: new Quaternion(),
      props: light ? { light } : {},
    });
    const l = applyLighting(scene, validManifest(), undefined, [mk('a', 'lamp'), mk('b'), mk('c', 'lamp')]);
    expect(l.lamps.length).toBe(2);
    expect(l.lamps.map((x) => x.castShadow)).toEqual([true, false]);
    expect(l.lamps[0].position.toArray()).toEqual([1, 2, 3]);
    l.dispose();
    expect(scene.children.length).toBe(0);
  });
});
