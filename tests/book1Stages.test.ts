import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { StageManager } from '../src/world/stageManager';
import type { Pt } from '../src/world/props/book1Props';
import { MINIMAP_LABELS } from '../src/game/atmosphere';
import { PatrolStealth, type VisionCone } from '../src/systems/actions/kit/patrolStealth';
import { ch8Cones } from '../src/systems/actions/book1/ch08';
import { ch11Cones } from '../src/systems/actions/book1/ch11';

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

type Hide = { x: number; z: number; r: number };
type ColLike = { blocked(x: number, z: number, r: number): boolean };

/**
 * 시간 확장 탐색: 플레이어가 속도 speed 로 걷고 (멈춤·우회 자유), 어떤 시각에도 시야 원뿔 밖이거나 숨는 자리 안일 때만 갈 수 있다 —
 * 발각 게이지가 차기 전에 지난다는 보수적 모델. 목표 반경에 닿는 가장 이른 시각(초)을 돌려주고, 못 가면 -1.
 * 시각 0 은 kit 시작 시각 (PatrolStealth 는 시작 때 t=0). 격자 0.5m, 시간 0.25초.
 */
function earliestSafeArrival(col: ColLike, bounds: { minX: number; maxX: number; minZ: number; maxZ: number }, start: Pt, goal: Pt, goalR: number, cones: VisionCone[], hide: Hide[], speed: number): number {
  const C = 0.5, dt = 0.25, x0 = bounds.minX, z0 = bounds.minZ;
  const W = Math.ceil((bounds.maxX - x0) / C) + 1, H = Math.ceil((bounds.maxZ - z0) / C) + 1;
  const free = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) free[j * W + i] = col.blocked(x0 + i * C, z0 + j * C, 0.3) ? 0 : 1;
  const hidden = (x: number, z: number): boolean => hide.some((h) => (x - h.x) ** 2 + (z - h.z) ** 2 <= h.r * h.r);
  let cur = new Uint8Array(W * H);
  cur[Math.round((start.z - z0) / C) * W + Math.round((start.x - x0) / C)] = 1;
  const reach = Math.max(1, Math.floor(speed * dt / C));
  for (let k = 1; k * dt <= 120; k++) {
    const t = k * dt, nxt = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      if (!cur[j * W + i]) continue;
      for (let dj = -reach; dj <= reach; dj++) for (let di = -reach; di <= reach; di++) {
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= W || nj >= H || !free[nj * W + ni] || nxt[nj * W + ni]) continue;
        const x = x0 + ni * C, z = z0 + nj * C;
        if (!hidden(x, z) && cones.some((c) => PatrolStealth.inCone(c, x, z, t))) continue;
        nxt[nj * W + ni] = 1;
        if ((x - goal.x) ** 2 + (z - goal.z) ** 2 <= goalR * goalR) return t;
      }
    }
    cur = nxt;
  }
  return -1;
}
/** 멈추지 않고 경로를 걸을 때, 출발 시각 t0 마다 한 번이라도 시야에 드는가 */
function walkSeen(route: Pt[], cones: VisionCone[], speed: number, t0: number): boolean {
  let t = t0;
  for (let i = 0; i + 1 < route.length; i++) {
    const a = route[i], b = route[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / (speed * 0.1)));
    for (let k = 0; k < n; k++) {
      t += L / n / speed;
      if (cones.some((c) => PatrolStealth.inCone(c, a.x + (b.x - a.x) * k / n, a.z + (b.z - a.z) * k / n, t))) return true;
    }
  }
  return false;
}
/** 그늘이 어떤 시각에도 시야 밖인가 (그늘에서는 늘 쉬어 갈 수 있다) */
function hidesAlwaysClear(cones: VisionCone[], hide: Hide[]): boolean {
  for (const h of hide) for (let t = 0; t < 80; t += 0.2) for (const c of cones) if (PatrolStealth.inCone(c, h.x, h.z, t)) return false;
  return true;
}
/** 시야마다 가까운 그늘이 (사거리 + 2.5m) 안에 있나 */
function everyConeHasShade(cones: VisionCone[], hide: Hide[]): boolean {
  return cones.every((c) => hide.some((h) => Math.hypot(h.x - c.x, h.z - c.z) <= c.range + 2.5));
}

describe('1권 무대: ur 공방 앵커 (3·4·5장)', () => {
  const st = sm.loadStage('ur_workshop');
  const d = st.urDetails!;
  const a = d.anchors;
  it('작은 신상 3개·큰 신상 앵커가 실제로 지은 자리와 같다', () => {
    expect(a.idols).toHaveLength(3);
    for (let i = 0; i < 3; i++) {
      expect(a.idols[i].x).toBeCloseTo(d.idols.smallIdols[i].position.x, 3);
      expect(a.idols[i].z).toBeCloseTo(d.idols.smallIdols[i].position.z, 3);
    }
    expect(a.bigIdolPedestal.x).toBeCloseTo(d.idols.largeIdol.position.x, 3);
    expect(a.bigIdolPedestal.z).toBeCloseTo(d.idols.largeIdol.position.z, 3);
  });
  it('서는 자리는 모두 닿을 수 있고, 해당 물건 가까이다 (1.8m 이내)', () => {
    const stand: Array<[string, Pt, Pt]> = [
      ['workbench', a.workbench, a.idols[1]], ['idolShelf', a.idolShelf, a.idols[0]], ['idolRow', a.idolRow, a.idols[1]],
      ['bigIdolFront', a.bigIdolFront, a.bigIdolPedestal], ['flourBowl', a.flourBowl, { x: d.idols.offeringBowl.position.x, z: d.idols.offeringBowl.position.z }],
    ];
    for (const [name, p, target] of stand) {
      expect(standable(st.col!, p), `${name} ${p.x},${p.z}`).toBe(true);
      expect(Math.hypot(p.x - target.x, p.z - target.z), name).toBeLessThanOrEqual(1.8);
    }
    for (const p of [a.axeRack, a.workshopDoor, a.customerSpot, a.rooftop, a.rooftopSun, a.rooftopMoon, a.rooftopStar]) expect(standable(st.col!, p), `${p.x},${p.z}`).toBe(true);
  });
  it('옥상은 걸어 오를 수 없어, 하늘이 트인 공방 앞마당이 4장 자리다', () => {
    expect(a.rooftop.z).toBeGreaterThan(a.rooftopTerrace.z + 3.6); // 옥상 중심은 지붕 슬래브 아래(2D 로는 안쪽) — 지붕 밖 남쪽 앞마당을 쓴다
    expect(a.rooftop.z).toBeGreaterThan(a.workshopDoor.z); // 건물(지붕) 밖 남쪽
    expect(a.rooftopSun.x).toBeLessThan(a.rooftopStar.x);
    expect(a.rooftopMoon.x).toBeGreaterThan(a.rooftopStar.x);
    expect(Math.hypot(a.rooftopSun.x - a.rooftopMoon.x, a.rooftopSun.z - a.rooftopMoon.z)).toBeGreaterThan(3.2); // 상호작용 반경(1.6) 두 개 이상 떨어져 서로 안 겹침
  });
});

describe('1권 시야 공정성: 8장 우르 밤거리', () => {
  const st = sm.loadStage('ur_workshop');
  const a = st.urDetails!.anchors;
  const cones = ch8Cones(a.patrolA[1], a.patrolB[2], a.patrolA[a.patrolA.length - 1]);
  const speed = 3.6 * 0.8; // 8장 speedMul
  it('시야 원점이 순찰 경로 위 앵커이고, 그늘은 어느 시각에도 시야 밖이며 시야마다 가까운 그늘이 있다', () => {
    expect(cones[0]).toMatchObject({ x: a.patrolA[1].x, z: a.patrolA[1].z });
    expect(cones[1]).toMatchObject({ x: a.patrolB[2].x, z: a.patrolB[2].z });
    expect(hidesAlwaysClear(cones, a.hideSpots)).toBe(true);
    expect(everyConeHasShade(cones, a.hideSpots)).toBe(true);
  });
  it('출발점은 시야 밖이다', () => {
    expect(cones.some((c) => PatrolStealth.inCone(c, a.streetStart.x, a.streetStart.z, 0))).toBe(false);
  });
  it('멈추지 않고 곧장 걸으면 (어느 출발 박자든) 들킨다 — 열린 길이 아니다', () => {
    for (let t0 = 0; t0 < 12; t0++) expect(walkSeen(a.streetRoute, cones, speed, t0), `t0=${t0}`).toBe(true);
  });
  it('시야를 한 번도 밟지 않고 (그늘에서 쉬며) 동문에 닿는 길이 있다', () => {
    const t = earliestSafeArrival(st.col!, st.bounds, a.streetStart, a.eastGate, 2.0, cones, a.hideSpots, speed);
    expect(t).toBeGreaterThan(0);
    expect(t).toBeLessThan(60);
  });
});

describe('1권 시야 공정성: 11장 들판', () => {
  const st = sm.loadStage('esau_field');
  const a = st.esauFieldDetails!.anchors;
  const { watch, torches, run2 } = ch11Cones(a);
  const hide = a.hideSpots;
  const legs = [
    { name: '발자국 추적', cones: watch, start: st.spawn, goal: a.trail[a.trail.length - 1], r: 2.2, speed: 3.6 * 0.55, route: a.trail },
    { name: '추격 1구간', cones: torches, start: a.ambushBush, goal: hide[1], r: 1.4, speed: 3.6, route: [a.ambushBush, a.chasePath[1], a.chasePath[2], hide[1]] },
    { name: '추격 2구간', cones: run2, start: hide[1], goal: a.exitToJacob, r: 2.6, speed: 3.6 * 0.9, route: [hide[1], ...a.chasePath.slice(4)] },
  ];
  for (const L of legs) {
    it(`${L.name}: 그늘은 늘 시야 밖, 시야마다 가까운 그늘, 출발은 시야 밖`, () => {
      expect(hidesAlwaysClear(L.cones, hide)).toBe(true);
      expect(everyConeHasShade(L.cones, hide)).toBe(true);
      expect(L.cones.some((c) => PatrolStealth.inCone(c, L.start.x, L.start.z, 0))).toBe(false);
    });
    it(`${L.name}: 멈추지 않고 걸으면 들키지만, 그늘에서 쉬며 지나는 길은 있다`, () => {
      for (let t0 = 0; t0 < 12; t0++) expect(walkSeen(L.route, L.cones, L.speed, t0), `t0=${t0}`).toBe(true);
      const t = earliestSafeArrival(st.col!, st.bounds, L.start, L.goal, L.r, L.cones, hide, L.speed);
      expect(t).toBeGreaterThan(0);
      expect(t).toBeLessThan(60);
    });
  }
  it('시야 원점은 무대 앵커(호위병·개울·추격로)에 있다', () => {
    expect(watch[0]).toMatchObject({ x: a.wadi[3].x, z: a.wadi[3].z });
    expect(watch[1]).toMatchObject({ x: a.guards[1].x, z: a.guards[1].z });
    expect(run2[0]).toMatchObject({ x: a.chasePath[6].x, z: a.chasePath[6].z });
  });
});

describe('1권 걷기 시작점 (7·12장)', () => {
  it('7장 풀무불: 걷기 시작점이 경계 안이고 가마 입구까지 길이 열려 있다', () => {
    const st = sm.loadStage('ur_furnace');
    const start = { x: 0, z: 12 };
    expect(inBounds(st, start)).toBe(true);
    expect(standable(st.col!, start)).toBe(true);
    expect(blockedAlong(st.col!, [start, { x: 0.8, z: 9 }, { x: -0.6, z: 6 }, { x: 0.4, z: 3 }, { x: 0, z: 0 }])).toEqual([]);
    expect(start.z - st.spawn.z).toBeLessThan(12); // 무대 스폰에서 한 화면 안
  });
  it('12장 붉은 죽: 걷기 시작점이 남쪽 길 끝이고 솥까지 길이 열려 있다', () => {
    const st = sm.loadStage('esau_camp');
    const start = { x: 0, z: 15 };
    expect(inBounds(st, start)).toBe(true);
    expect(standable(st.col!, start)).toBe(true);
    expect(blockedAlong(st.col!, [start, { x: 0, z: 6 }, { x: 0, z: 2.4 }])).toEqual([]);
  });
});
