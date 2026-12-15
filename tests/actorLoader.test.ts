import {
  AnimationClip, BoxGeometry, Bone, DataTexture, Float32BufferAttribute, Group, MeshStandardMaterial, MeshToonMaterial,
  Skeleton, SkinnedMesh, Uint16BufferAttribute, VectorKeyframeTrack, type Object3D,
} from 'three';
import { describe, expect, it, vi } from 'vitest';
import { buildActor, findClip } from '../src/world/actors/actorLoader.ts';
import { placeActor } from '../src/world/actors/placement.ts';
import { sharedRamp } from '../src/world/render/ramp.ts';
import { Quaternion, Vector3 } from 'three';

/** glTF 와 같은 모양의 합성 인물: 뼈 하나 + 스킨 메시(morph 'worry') + 클립 */
function synth() {
  const scene = new Group();
  const bone = new Bone();
  bone.name = 'root';
  const geo = new BoxGeometry(1, 1, 1);
  const n = geo.getAttribute('position').count;
  geo.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  const w = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) w[i * 4] = 1;
  geo.setAttribute('skinWeight', new Float32BufferAttribute(w, 4));
  geo.morphAttributes.position = [new Float32BufferAttribute(new Float32Array(n * 3), 3)];
  const tex = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const mat = new MeshStandardMaterial({ map: tex });
  const mesh = new SkinnedMesh(geo, mat);
  mesh.morphTargetDictionary = { worry: 0 };
  mesh.morphTargetInfluences = [0];
  mesh.add(bone);
  mesh.bind(new Skeleton([bone]));
  scene.add(mesh);
  const clip = (name: string) => new AnimationClip(name, 1, [new VectorKeyframeTrack('root.position', [0, 1], [0, 0, 0, 0, 1, 0])]);
  return { scene, mesh, mat, tex, animations: [clip('kneel_Actor rig'), clip('idle_breath_Actor rig'), clip('stand')] };
}

describe('findClip', () => {
  it('정확한 이름을 먼저, 없으면 접두사', () => {
    const { animations } = synth();
    expect(findClip(animations, 'kneel')!.name).toBe('kneel_Actor rig');
    expect(findClip(animations, 'stand')!.name).toBe('stand');
    expect(findClip(animations, 'idle')!.name).toBe('idle_breath_Actor rig');
    expect(findClip(animations, 'lie')).toBeNull();
  });
});

describe('buildActor', () => {
  it('툰 재질로 바꾸고 스킨·morph 를 유지하며 그림자를 켠다', () => {
    const s = synth();
    const a = buildActor('t', s);
    const m = s.mesh;
    expect(m.material).toBeInstanceOf(MeshToonMaterial);
    expect((m.material as unknown as MeshToonMaterial).map).toBe(s.tex);
    expect(m.isSkinnedMesh).toBe(true);
    expect(m.castShadow && m.receiveShadow).toBe(true);
    expect(a.root.children[0]).toBe(s.scene);
  });

  it('포즈 클립(접두사)을 켜고 없는 접두사는 false', () => {
    const a = buildActor('t', synth(), { pose: 'kneel' });
    expect(a.poseName).toBe('kneel_Actor rig');
    expect(a.setPose('lie')).toBe(false);
    expect(a.poseName).toBe('kneel_Actor rig');
    expect(a.setPose('stand')).toBe(true);
    expect(a.poseName).toBe('stand');
    a.update(0.1);
  });

  it('setExpression: 있는 이름만 바꾼다', () => {
    const s = synth();
    const a = buildActor('t', s);
    expect(a.setExpression('worry', 0.7)).toBe(true);
    expect(s.mesh.morphTargetInfluences![0]).toBe(0.7);
    expect(a.setExpression('nope', 1)).toBe(false);
    expect(s.mesh.morphTargetInfluences![0]).toBe(0.7);
  });

  it('dispose: 지오메트리·재질·텍스처를 해제하되 공용 계단 텍스처는 남기고, 두 번 불러도 안전', () => {
    const s = synth();
    const a = buildActor('t', s, { pose: 'kneel' });
    const toon = s.mesh.material as unknown as MeshToonMaterial;
    const ramp = sharedRamp('prop');
    expect(toon.gradientMap).toBe(ramp);
    const spies = [vi.spyOn(s.mesh.geometry, 'dispose'), vi.spyOn(toon, 'dispose'), vi.spyOn(s.tex, 'dispose'), vi.spyOn(ramp, 'dispose'), vi.spyOn(s.mesh.skeleton, 'dispose')];
    a.dispose();
    a.dispose();
    expect(spies[0]).toHaveBeenCalledTimes(1);
    expect(spies[1]).toHaveBeenCalledTimes(1);
    expect(spies[2]).toHaveBeenCalledTimes(1);
    expect(spies[3]).not.toHaveBeenCalled();
    expect(spies[4]).toHaveBeenCalledTimes(1);
  });
});

describe('placeActor', () => {
  it('마커 앞(항등이면 glTF -Z)을 인물 앞(+Z)에 맞춘다', () => {
    const t: Object3D = new Group();
    placeActor(t, { kind: 'act', id: 'x', name: 'act_x', position: new Vector3(1, 2, 3), quaternion: new Quaternion(), props: {} }, { dy: 0.5 });
    expect(t.position.toArray()).toEqual([1, 2.5, 3]);
    const f = new Vector3(0, 0, 1).applyQuaternion(t.quaternion);
    expect(f.z).toBeCloseTo(-1);
  });
});
