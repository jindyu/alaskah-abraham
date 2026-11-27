import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { StageManager } from '../src/world/stageManager';
import type { Pt } from '../src/world/props/book1Props';
import { MINIMAP_LABELS } from '../src/game/atmosphere';

const scene = new THREE.Scene();
const sm = new StageManager(scene);

function inBounds(s: { bounds: { minX: number; maxX: number; minZ: number; maxZ: number } }, p: Pt): boolean {
  return p.x >= s.bounds.minX && p.x <= s.bounds.maxX && p.z >= s.bounds.minZ && p.z <= s.bounds.maxZ;
}
/** 앵커 지점에 사람(r=0.3)이 서 있을 수 있나 (충돌에 막히지 않나) */
function standable(col: { blocked(x: number, z: number, r: number): boolean }, p: Pt): boolean {
  return !col.blocked(p.x, p.z, 0.3);
}

/** 폴리라인을 0.5m 간격으로 훑어 막힌 점을 모두 돌려준다 */
function blockedAlong(col: { blocked(x: number, z: number, r: number): boolean }, path: Pt[]): string[] {
  const bad: string[] = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.5));
    for (let k = 0; k <= n; k++) {
      const x = a.x + (b.x - a.x) * k / n, z = a.z + (b.z - a.z) * k / n;
      if (col.blocked(x, z, 0.3)) bad.push(`${x.toFixed(1)},${z.toFixed(1)}`);
    }
  }
  return bad;
}

describe('1권 무대: abraham_tent', () => {
  const st = sm.loadStage('abraham_tent');
  const d = st.tentDetails!;
  const a = d.anchors;
  it('앵커가 모두 있고 경계 안이며 서 있을 수 있다', () => {
    expect(MINIMAP_LABELS.abraham_tent).toBeTruthy();
    for (const key of ['entrance', 'hearth', 'abrahamSeat', 'sandTable', 'hangingPole', 'bowRack'] as const) {
      expect(inBounds(d, a[key]), key).toBe(true);
    }
    for (const p of [a.entrance, a.hangingPole, st.spawn]) expect(standable(st.col!, p), `${p.x},${p.z}`).toBe(true);
    expect(standable(st.col!, { x: a.sandTable.x, z: a.sandTable.z + 2.2 })).toBe(true); // 모래판 곁
  });
  it('인형 자리 3곳이 모래판 반지름 안에 있다', () => {
    expect(a.figurineSlots).toHaveLength(3);
    for (const s of a.figurineSlots) expect(Math.hypot(s.x - a.sandTable.x, s.z - a.sandTable.z)).toBeLessThan(a.sandTableRadius);
    expect(a.sandTableRadius * 2).toBeGreaterThan(2.6); // 지름 약 3m
  });
  it('화로 광원·불똥 입자가 있고 update 가 동작한다', () => {
    expect(d.hearthLight).toBeInstanceOf(THREE.PointLight);
    expect(d.embers.points).toBeInstanceOf(THREE.Points);
    const before = d.hearthLight.intensity;
    d.update(0.016, 1.3);
    expect(d.hearthLight.intensity).not.toBe(before);
  });
  it('입구 스폰이 입구 가까이다', () => {
    expect(Math.hypot(st.spawn.x - a.entrance.x, st.spawn.z - a.entrance.z)).toBeLessThan(2);
  });
});

describe('1권 무대: esau_field', () => {
  const st = sm.loadStage('esau_field');
  const d = st.esauFieldDetails!;
  const a = d.anchors;
  it('64x64 이고 길·조우·출구가 경계 안이다', () => {
    expect(d.bounds.maxX - d.bounds.minX).toBeGreaterThanOrEqual(50);
    for (const p of [...a.trail, ...a.chasePath, a.ambushBush, a.encounter, a.exitToJacob, a.nimrodCamp]) expect(inBounds(d, p)).toBe(true);
  });
  it('추적 길·추격로·조우지에 서 있을 수 있다', () => {
    expect(blockedAlong(st.col!, a.trail)).toEqual([]);
    expect(blockedAlong(st.col!, a.chasePath)).toEqual([]);
    expect(standable(st.col!, a.encounter)).toBe(true);
    expect(standable(st.col!, a.exitToJacob)).toBe(true);
    expect(standable(st.col!, st.spawn)).toBe(true);
  });
  it('숨는 덤불은 충돌이 없어 안으로 들어갈 수 있다', () => {
    expect(a.hideSpots.length).toBeGreaterThanOrEqual(3);
    for (const h of a.hideSpots) expect(standable(st.col!, h), `hide ${h.x},${h.z}`).toBe(true);
    expect(a.hideSpots.some((h) => h.x === a.ambushBush.x && h.z === a.ambushBush.z)).toBe(true);
  });
  it('추격로는 조우지에서 시작해 출구에서 끝난다', () => {
    expect(a.chasePath[0]).toEqual(a.encounter);
    const last = a.chasePath[a.chasePath.length - 1];
    expect(Math.hypot(last.x - a.exitToJacob.x, last.z - a.exitToJacob.z)).toBeLessThan(2);
  });
});

describe('1권 무대: esau_camp 개편', () => {
  const st = sm.loadStage('esau_camp');
  const d = st.esauCampDetails!;
  it('원경 불 꺼진 장막 앵커와 붉은 김이 있다', () => {
    expect(d.anchors.distantTent.z).toBeLessThan(-15);
    expect(d.anchors.distantTentY).toBeGreaterThan(2);
    expect(d.steam.points).toBeInstanceOf(THREE.Points);
    d.updateAnimations(0.016, 1);
  });
  it('기존 beat 지점(-3,8)(0,7)(3,5)(-3,5)(0,3)에 서 있을 수 있다', () => {
    for (const [x, z] of [[-3, 8], [0, 7], [3, 5], [-3, 5], [0, 3]]) expect(standable(st.col!, { x, z }), `${x},${z}`).toBe(true);
  });
});

describe('1권 무대: haran 개편', () => {
  const st = sm.loadStage('haran');
  const a = st.haranDetails!.anchors;
  it('돌무지 자리 7곳이 서로 떨어져 있고 서 있을 수 있다', () => {
    expect(a.cairnSlots).toHaveLength(7);
    for (const p of a.cairnSlots) expect(standable(st.col!, p), `${p.x},${p.z}`).toBe(true);
    for (let i = 1; i < 7; i++) expect(Math.hypot(a.cairnSlots[i].x - a.cairnSlots[i - 1].x, a.cairnSlots[i].z - a.cairnSlots[i - 1].z)).toBeGreaterThan(0.7);
  });
  it('기존 beat 지점(-3,5)(3,4)(0,0)(3,1)에 서 있을 수 있다', () => {
    for (const [x, z] of [[-3, 5], [3, 4], [0, 0], [3, 1]]) expect(standable(st.col!, { x, z }), `${x},${z}`).toBe(true);
  });
  it('말뚝·돌더미·입구·우물 앵커가 서 있을 수 있다', () => {
    for (const p of [a.entrance, a.wellFront, a.stonePile, ...a.tentStakes]) expect(inBounds(st, p)).toBe(true);
    for (const p of [a.entrance, a.wellFront, a.terahFront, ...a.tentStakes]) expect(standable(st.col!, p), `${p.x},${p.z}`).toBe(true);
    expect(standable(st.col!, { x: a.stonePile.x, z: a.stonePile.z + 1.2 })).toBe(true);
  });
});

describe('1권 무대: ur 밤거리·동문', () => {
  const st = sm.loadStage('ur_workshop');
  const a = st.urDetails!.anchors;
  it('밤길 경로와 두 순찰 경로가 걸을 수 있다', () => {
    for (const path of [a.streetRoute, a.patrolA, a.patrolB]) expect(blockedAlong(st.col!, path)).toEqual([]);
    expect(standable(st.col!, a.eastGate)).toBe(true);
    expect(a.patrolA.length).toBeGreaterThanOrEqual(3);
    expect(a.patrolB.length).toBeGreaterThanOrEqual(3);
  });
  it('숨는 자리는 길에서 가깝다 (경로 점에서 8m 이내)', () => {
    for (const h of a.hideSpots) {
      let best = 99;
      for (const p of a.streetRoute) best = Math.min(best, Math.hypot(p.x - h.x, p.z - h.z));
      expect(best).toBeLessThan(8);
      expect(standable(st.col!, h), `${h.x},${h.z}`).toBe(true);
    }
  });
});

describe('1권 무대: ur_palace 행렬 광장·변론 자리', () => {
  const st = sm.loadStage('ur_palace');
  const a = st.palaceDetails!.anchors;
  it('행렬 길이 서 있을 수 있고 왕좌 쪽으로 향한다', () => {
    expect(blockedAlong(st.col!, a.processionRoute)).toEqual([]);
    expect(a.processionRoute[0].z).toBeGreaterThan(a.processionRoute[a.processionRoute.length - 1].z);
    expect(standable(st.col!, a.debateSpot)).toBe(true);
    expect(standable(st.col!, a.plazaCenter)).toBe(true);
  });
  it('기존 beat 지점(0,4)(-4,6)(-2,2)(4,6)에 서 있을 수 있다', () => {
    for (const [x, z] of [[0, 4], [-4, 6], [-2, 2], [4, 6]]) expect(standable(st.col!, { x, z }), `${x},${z}`).toBe(true);
  });
});

describe('색 보정 프리셋', () => {
  it('PixelRenderer 가 setGradePreset 을 노출한다 (소스 검사)', async () => {
    const src = (await import('node:fs')).readFileSync('src/renderer/pixelRenderer.ts', 'utf8');
    expect(src).toContain('setGradePreset(name: GradePreset');
    for (const k of ['present', 'legend', 'memory']) expect(src).toContain(`${k}:`);
    expect(src).toMatch(/legend: \{ tint: \[1\.0, 0\.85, 0\.65\], [^}]*sat: 0\.45/);
    expect(src).toMatch(/memory: \{[^}]*sat: 0\.85/);
    expect(src).toMatch(/present: \{[^}]*vignette: 0\.35/);
  });
});
