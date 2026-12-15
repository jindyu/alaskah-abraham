import { describe, expect, it } from 'vitest';
import { paletteFromHex } from '../src/world/terrain/terrainColor.ts';
import { createTerrainMaterial, disposeTerrainMaterial, splatUvScale, DEFAULT_DETAIL_STRENGTH, setTerrainDetailDefault } from '../src/world/terrain/terrainMaterial.ts';
import { DETAIL_TILE_SIZE, detailTileValue, generateDetailTiles, sharedDetailTiles } from '../src/world/terrain/detailTiles.ts';
import type { DataTexture } from 'three';
import { validManifest } from './helpers.ts';

const palette = paletteFromHex(validManifest().terrain.palette);

describe('terrain material (텍스처 칠하기)', () => {
  it('uv 변환이 첫·끝 표본을 첫·끝 텍셀 중심에 맞춘다', () => {
    const [nx, sx] = [513, 256];
    const [a] = splatUvScale(nx, nx, sx, sx);
    const u = (x: number) => x * a + 0.5;
    expect(u(-sx / 2)).toBeCloseTo(0.5 / nx, 9);
    expect(u(sx / 2)).toBeCloseTo((nx - 0.5) / nx, 9);
    expect(u(0)).toBe(0.5);
  });

  it('땅 종류 지도 크기 그대로 텍스처를 만들고, 없으면 모래 한 가지', () => {
    const data = new Uint8Array(4 * 3 * 4);
    const m = createTerrainMaterial({ nx: 4, nz: 3, data }, palette, 10, 10);
    const tex = m.userData.splatTexture as DataTexture;
    expect([tex.image.width, tex.image.height]).toEqual([4, 3]);
    const sand = createTerrainMaterial(null, palette, 10, 10).userData.splatTexture as DataTexture;
    expect(Array.from(sand.image.data as Uint8Array).filter((_, k) => k % 4 === 0)).toEqual([255, 255, 255, 255]);
  });

  it('해제하면 텍스처도 해제된다', () => {
    const m = createTerrainMaterial(null, palette, 10, 10);
    let n = 0;
    (m.userData.splatTexture as DataTexture).addEventListener('dispose', () => n++);
    disposeTerrainMaterial(m);
    expect(n).toBe(1);
  });
});

describe('세부 무늬 타일 (D1-9)', () => {
  it('타일 가장자리가 반대쪽과 이어진다 (이음매 없음)', () => {
    for (let k = 0; k < 4; k++) {
      for (let i = 0; i < DETAIL_TILE_SIZE; i += 7) {
        expect(detailTileValue(k, DETAIL_TILE_SIZE, i)).toBeCloseTo(detailTileValue(k, 0, i), 6);
        expect(detailTileValue(k, i, DETAIL_TILE_SIZE)).toBeCloseTo(detailTileValue(k, i, 0), 6);
      }
    }
  });

  it('결정적이고 값이 낮은 대비 범위 안이다', () => {
    const a = generateDetailTiles(), b = generateDetailTiles();
    expect(Array.from(a)).toEqual(Array.from(b));
    for (let k = 0; k < 4; k++) {
      let min = 255, max = 0, sum = 0;
      for (let i = k; i < a.length; i += 4) { min = Math.min(min, a[i]!); max = Math.max(max, a[i]!); sum += a[i]!; }
      expect(min).toBeGreaterThanOrEqual(0.5 * 255 - 0.31 * 255);
      expect(max).toBeLessThanOrEqual(0.5 * 255 + 0.31 * 255);
      expect(max - min).toBeGreaterThan(20);
      expect(Math.abs(sum / (a.length / 4) - 128)).toBeLessThan(20);
    }
  });

  it('공용 텍스처는 하나이고 shared 표시가 있다', () => {
    const t = sharedDetailTiles();
    expect(sharedDetailTiles()).toBe(t);
    expect(t.userData.shared).toBe(true);
  });

  it('캐시 키가 바뀌었고 세기 기본값이 있다, detail=0 으로 끈다', () => {
    const m = createTerrainMaterial(null, palette, 10, 10);
    expect(m.customProgramCacheKey()).toContain('detail');
    expect((m.userData.detailStrength as { value: number }).value).toBe(DEFAULT_DETAIL_STRENGTH);
    setTerrainDetailDefault(0);
    expect((createTerrainMaterial(null, palette, 10, 10).userData.detailStrength as { value: number }).value).toBe(0);
    setTerrainDetailDefault(DEFAULT_DETAIL_STRENGTH);
  });
});
