import { describe, expect, it } from 'vitest';
import { scatterInstances, DEFAULT_KINDS, SCATTER_STRIDE } from '../src/world/terrain/scatter.ts';
import { TerrainGrid } from '../src/world/terrain/terrainGrid.ts';
import type { ByteMap } from '../src/world/terrain/terrainMesh.ts';
import { testField } from './helpers.ts';

function setup(g: number) {
  const hf = testField();
  const grid = new TerrainGrid(hf, 0.3, 7);
  const data = new Uint8Array(hf.nx * hf.nz * 4);
  for (let k = 0; k < hf.nx * hf.nz; k++) data[k * 4 + 1] = g;
  const mask: ByteMap = { nx: hf.nx, nz: hf.nz, data };
  return { grid, mask };
}
const same = (a: Float32Array, b: Float32Array) => a.length === b.length && a.every((v, i) => v === b[i]);

describe('scatterInstances', () => {
  it('같은 시드·같은 마스크면 결과가 같다', () => {
    const { grid, mask } = setup(200);
    const a = scatterInstances(grid, mask, 5);
    const b = scatterInstances(grid, mask, 5);
    expect(a.reduce((s, r) => s + r.count, 0)).toBeGreaterThan(0);
    a.forEach((r, i) => { expect(r.count).toBe(b[i].count); expect(same(r.data, b[i].data)).toBe(true); });
  });
  it('시드가 다르면 결과가 다르다', () => {
    const { grid, mask } = setup(200);
    const a = scatterInstances(grid, mask, 5);
    const b = scatterInstances(grid, mask, 6);
    expect(same(a[0].data, b[0].data)).toBe(false);
  });
  it('밀도 0 이거나 마스크가 없으면 하나도 놓지 않는다', () => {
    const { grid, mask } = setup(0);
    expect(scatterInstances(grid, mask, 5).every((r) => r.count === 0)).toBe(true);
    expect(scatterInstances(grid, null, 5).every((r) => r.count === 0)).toBe(true);
  });
  it('모든 인스턴스는 지형 높이 위에 있고 상한·종류 수를 지킨다', () => {
    const { grid, mask } = setup(255);
    const res = scatterInstances(grid, mask, 5);
    expect(res.length).toBeLessThanOrEqual(3);
    res.forEach((r, ki) => {
      expect(r.count).toBeLessThanOrEqual(DEFAULT_KINDS[ki].cap);
      for (let n = 0; n < r.count; n++) {
        const o = n * SCATTER_STRIDE;
        expect(r.data[o + 1]).toBeCloseTo(grid.heightAt(r.data[o], r.data[o + 2]), 4);
      }
    });
  });
  it('밀도가 높을수록 더 많이 놓는다', () => {
    const lo = scatterInstances(setup(60).grid, setup(60).mask, 5)[0].count;
    const hi = scatterInstances(setup(250).grid, setup(250).mask, 5)[0].count;
    expect(hi).toBeGreaterThan(lo);
  });
});
