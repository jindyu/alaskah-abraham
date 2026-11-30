import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { StageManager } from '../src/world/stageManager';
import { VoxelCrowd, fillRect } from '../src/world/stages/crowd';

describe('VoxelCrowd', () => {
  it('걷는 사람은 목적지에 닿으면 서고, 인스턴스 수는 사람×5', () => {
    const c = new VoxelCrowd(4);
    const i = c.add({ x: 0, y: 0, z: 0, toX: 0, toZ: -2, speed: 1 });
    c.add({ x: 1, y: 0, z: 0 });
    expect(c.mesh.count).toBe(10);
    for (let k = 0; k < 40; k++) c.update(0.1);
    expect(c.posOf(i)).toEqual({ x: 0, z: -2 });
    expect(c.triangles).toBe(2 * 5 * 12);
    c.dispose();
  });
  it('용량을 넘기면 더 넣지 않는다', () => {
    const c = new VoxelCrowd(3);
    const n = fillRect(c, 0, 10, 0, 10, 1, { seed: 1, faceX: 0, faceZ: 0 });
    expect(n).toBe(3);
    expect(c.add({ x: 0, y: 0, z: 0 })).toBe(-1);
  });
});

describe('군중 무대 통합', () => {
  const sm = new StageManager(new THREE.Scene());
  it('2장 우르 궁정: 군중과 행렬이 있고 삼각형이 예산 안', () => {
    const st = sm.loadStage('ur_palace');
    const c = st.palaceDetails!.crowd;
    expect(c.count).toBeGreaterThan(60);
    expect(c.triangles).toBeLessThan(14000);
  });
  it('7장 풀무불: 관람석 군중, 가족 자리는 서로 1.5m 이상 떨어지고 데라가 난간 앞', () => {
    const st = sm.loadStage('ur_furnace');
    const f = st.furnaceDetails!;
    expect(f.crowd.count).toBeGreaterThan(60);
    expect(f.crowd.triangles).toBeLessThan(14000);
    const a = Object.values(f.family);
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) expect(a[i].distanceTo(a[j])).toBeGreaterThan(1.4);
    for (const k of ['haran', 'sarai', 'lot', 'oldman'] as const) expect(f.family.terah.x).toBeGreaterThan(f.family[k].x);
    expect(st.col!.blocked(f.family.terah.x, f.family.terah.z, 0.3)).toBe(false);
  });
  it('무대를 바꿔도 오류 없이 정리된다', () => {
    sm.loadStage('ur_palace');
    expect(() => sm.loadStage('ur_furnace')).not.toThrow();
  });
});
