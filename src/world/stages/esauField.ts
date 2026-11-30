import * as THREE from 'three';
import { Collision } from '../collision';
import { PAL } from '../palette';
import { VoxelBuilder } from '../voxel';
import { ditherPick } from '../textures';
import { fbm, hash2, valueNoise } from '../../core/rng';
import { buildFarField, buildHorizonPlane, tintColor } from './common';
import { buildStageGroundPlane } from './scenery12';
import { distToPolyline } from './dressing';
import { buildNomadTent } from '../props/biblicalProps';
import { buildStars, moundVox, tallGrass, thornBush, flatPath, pathOf, pt, strataRock, huntRack, acaciaTree, tamariskTree, glowPatches, type Path, type Pt } from '../props/book1Props';
import * as P from '../props';

/** 들판 (1권 11장): 해 질 녘 → 밤. 64x64, 발자국 길 → 매복 덤불 → 니므롯 사냥 야영 → 추격로 → 야곱의 장막 방향 출구 */
export interface EsauFieldAnchors {
  /** 발자국 사냥 길 (스폰 → 조우 지점 방향, 순서대로 추적) */
  trail: Path;
  /** 니므롯 일행이 보이는 매복 덤불 (안쪽에서 엿봄) */
  ambushBush: Pt;
  /** 조우 장소 */
  encounter: Pt;
  /** 추격 탈출 경로 (조우 → 와디 → 출구) */
  chasePath: Path;
  /** 야곱의 장막(esau_camp)으로 나가는 출구 */
  exitToJacob: Pt;
  nimrodCamp: Pt;
  /** 숨는 가시 덤불 (충돌 없음, 반경 r 안이 그늘) */
  hideSpots: { x: number; z: number; r: number }[];
  /** 마른 개울(와디) 중심선 */
  wadi: Path;
  /** 니므롯 호위병 서는 자리 */
  guards: Pt[];
}

export interface EsauFieldStage {
  root: THREE.Group;
  col: Collision;
  spawn: { x: number; z: number };
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  anchors: EsauFieldAnchors;
  campFireLight: THREE.PointLight;
  update(dt: number, time: number): void;
}

const HALF = 32;
const FIELD_GRASS = [0x6a8a3c, 0x5a7a34, 0x7a9444, 0x8a8a44];
const TRAIL = pathOf(-22, 24, -16, 19, -10, 15, -4, 10, 1, 5, 5, 0, 8, -4);
const WADI = pathOf(-34, 8, -22, 11, -12, 8, -2, 12, 8, 10, 18, 13, 34, 17);
const CAMP = pt(17, -19);
const ENCOUNTER = pt(11.5, -10.5);
const AMBUSH = pt(8.0, -5.5);
const CHASE = pathOf(11.5, -10.5, 6, -7, 0, -2, -4, 3, 2, 8, 8, 12, 14, 14, 20, 19, 26, 25);
const EXIT = pt(26.5, 26);
const TRAIL_FLAT = flatPath(TRAIL);
const CHASE_FLAT = flatPath(CHASE);
const WADI_FLAT = flatPath(WADI);
const HIDE = [pt(8.0, -5.5), pt(1.0, 3.0), pt(-5.5, 6.0), pt(14.0, 9.5), pt(4.5, -9.5)];

/** 발자국 텍셀 집합: 길을 따라 0.8m 간격으로 좌우 번갈아 (지면 텍스처에 찍힘) */
function footprintTexels(res: number): Set<number> {
  const set = new Set<number>();
  const at = (x: number) => Math.floor((x + HALF) / (HALF * 2) * res);
  let k = 0;
  for (let s = 0; s + 1 < TRAIL.length; s++) {
    const a = TRAIL[s], b = TRAIL[s + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
    for (let t = 0.6; t < len; t += 0.8, k++) {
      const side = k % 2 ? 1 : -1;
      const cx = a.x + dx * t - dz * side * 0.2, cz = a.z + dz * t + dx * side * 0.2;
      const ci = at(cx), cj = at(cz);
      const wide = Math.abs(dx) > Math.abs(dz);
      for (let u = -1; u <= 0; u++) for (let v = -1; v <= 1; v++) set.add((wide ? cj + u : cj + v) * res + (wide ? ci + v : ci + u));
    }
  }
  return set;
}

function buildFieldGround(): THREE.Mesh {
  const res = HALF * 2 * 12;
  const prints = footprintTexels(res);
  const trailFlat = flatPath(TRAIL), wadiFlat = flatPath(WADI), chaseFlat = flatPath(CHASE);
  return buildStageGroundPlane({
    size: HALF * 2, res,
    painter: (x, z, i, j) => {
      const n = fbm(x / 7, z / 7, 3101, 2) * 0.5 + valueNoise(i / 10, j / 10, 3102) * 0.3 + hash2(i, j, 3103) * 0.2;
      let c = ditherPick([0x9a8a50, 0x8a7c48, 0xa89658, 0x7e7442], n, i, j, 0.35);
      // 풀밭 덩어리 / 맨땅 덩어리
      const g = fbm(x / 5 + 11, z / 5, 3111, 2);
      if (g > 0.58) c = ditherPick([0x7a8a44, 0x6a7a3c, 0x8a9250], g, i, j, 0.3);
      else if (g < 0.3) c = ditherPick([0xb89a68, 0xa88858, 0xc0a472], g * 3, i, j, 0.3);
      // 마른 개울(와디): 굽이치는 연한 자갈 띠
      const dW = distToPolyline(x, z, wadiFlat) + (valueNoise(i / 8, j / 8, 3121) - 0.5) * 1.1;
      if (dW < 2.3) c = ditherPick([0xcdb88a, 0xc0aa7c, 0xb89c70, 0xd6c496], valueNoise(i / 4, j / 4, 3123), i, j, 0.4);
      else if (dW < 2.9 && hash2(i, j, 3125) < 0.5) c = 0x8a6a42;
      // 사냥 길 (밟혀 단단) — 와디 안은 제외
      const dT = distToPolyline(x, z, trailFlat);
      if (dT < 0.75 - valueNoise(i / 5, j / 5, 3131) * 0.4 && dW >= 2.3) c = hash2(i, j, 3133) < 0.06 ? 0xcdb078 : 0xb89c68;
      const dC = distToPolyline(x, z, chaseFlat);
      if (dC < 0.6 - valueNoise(i / 5, j / 5, 3135) * 0.35 && dW >= 2.3 && dT > 0.9) c = 0xae9262;
      // 발자국
      if (prints.has(j * res + i)) c = hash2(i, j, 3137) < 0.7 ? 0x5a4028 : 0x6e5232;
      // 니므롯 야영지 마당 + 조우 자리
      const dCamp = Math.hypot(x - CAMP.x, z - CAMP.z);
      if (dCamp < 6 && valueNoise(i / 6, j / 6, 3141) > dCamp / 8) c = ditherPick([0x8a6a42, 0x7e6038, 0x947248], hash2(i, j, 3143), i, j);
      if (dCamp < 1.0) c = 0x2a221c;
      const dE = Math.hypot(x - ENCOUNTER.x, z - ENCOUNTER.z);
      if (dE < 2.6 && valueNoise(i / 5, j / 5, 3147) > dE / 3.4) c = 0xc8aa78;
      // 가장자리: 원경 색으로 수렴
      const eEdge = HALF - Math.max(Math.abs(x), Math.abs(z));
      if (eEdge < 3 && hash2(i, j, 3151) > eEdge / 3) c = 0x8a7c48;
      return c;
    },
  });
}

export function buildEsauFieldStage(): EsauFieldStage {
  const root = new THREE.Group();
  const col = new Collision();
  const bounds = { minX: -HALF + 3, maxX: HALF - 3, minZ: -HALF + 3, maxZ: HALF - 3 };
  col.bounds = bounds;

  root.add(buildHorizonPlane(0x8a7c48, 360, -0.05, 1.0));
  buildFarField(root, HALF, { seed: 53, pal: [0x5a6038, 0x6e7040, 0x84804c, 0x9c9060], tex: 'soil', accents: [0x6a5a3c, 0x56683a, 0x5a5230], depth: 44, haze: 0x8a7c48, ground: 0x8a7c48, rim: { min: 1.6, max: 3.4, south: 0.6 }, maxH: 4 });
  root.add(buildFieldGround());
  root.add(buildStars(140, 110, 9));

  const b = new VoxelBuilder(5301, false);
  const rockC = [0x8a7e6e, 0x9a8e7a, 0x7a6e60];

  // ── 바위 언덕: 북서·북동·동쪽 가장자리 (위협적 실루엣, 중심부 충돌) ──
  const hills: [number, number, number, number, number][] = [[-22, -18, 9, 8, 3.0], [-8, -26, 8, 5, 2.2], [26, -26, 8, 7, 3.2], [-27, -4, 5, 7, 2.0], [28, 4, 4, 6, 1.8]];
  for (const h of hills) {
    moundVox(b, h[0], h[1], h[2], h[3], h[4], rockC, 1, 'stone');
    col.addCircle(h[0], h[1], Math.min(h[2], h[3]) * 0.5);
  }
  for (let k = 0; k < 14; k++) {
    const hh = hills[k % hills.length];
    const a = hash2(k, 1, 3201) * Math.PI * 2, d = 0.35 + hash2(k, 2, 3201) * 0.5;
    P.rock(b, null, hh[0] + Math.cos(a) * hh[2] * d, hh[1] + Math.sin(a) * hh[3] * d, 0.8 + hash2(k, 3, 3201) * 1.0);
  }

  // ── 층리 바위 노두: 판석이 쌓인 실루엣 (가장자리와 길가) ──
  const outcrops: [number, number, number, number, number][] = [
    [-22, -18, 4.2, 3.4, 5.2], [-9, -26, 3.6, 3.0, 4.0], [26, -25, 4.0, 3.4, 5.0], [-27, -4, 2.8, 3.2, 3.6], [28, 4, 2.4, 3.0, 3.2],
    [-16, -9, 2.4, 2.0, 2.6], [15, 2, 2.0, 1.8, 2.2], [-2, -20, 2.6, 2.2, 3.0], [-26, 20, 2.8, 2.4, 3.2], [24, 20, 2.4, 2.2, 2.6],
    [-18, 11, 1.6, 1.5, 1.7], [9, -16, 1.8, 1.6, 2.0],
  ];
  for (let k = 0; k < outcrops.length; k++) {
    const o = outcrops[k];
    strataRock(b, o[0], o[1], o[2], o[3], o[4], 40 + k);
    col.addCircle(o[0], o[1], Math.min(o[2], o[3]) * 0.55);
  }

  // ── 먼 능선: 북·동·서 지평선에 겹겹이 (안개색으로 멀수록 흐리게) ──
  const ridgeC = [[0x5a4a58, 0x66566a, 0x504050], [0x6a5a62, 0x76666e, 0x5e4e5a]];
  for (let k = 0; k < 9; k++) {
    const x = -44 + k * 11 + hash2(k, 1, 3260) * 4;
    moundVox(b, x, -41 - hash2(k, 2, 3260) * 4, 10 + hash2(k, 3, 3260) * 5, 5, 6 + hash2(k, 4, 3260) * 5, ridgeC[k % 2], 1.5, 'soil');
  }
  for (let k = 0; k < 6; k++) {
    moundVox(b, -39 - hash2(k, 5, 3260) * 3, -26 + k * 12, 5, 8, 4 + hash2(k, 6, 3260) * 3.5, ridgeC[k % 2], 1.5, 'soil');
    moundVox(b, 40 + hash2(k, 7, 3260) * 3, -26 + k * 12, 5, 8, 4 + hash2(k, 8, 3260) * 3.5, ridgeC[(k + 1) % 2], 1.5, 'soil');
  }
  for (let k = 0; k < 7; k++) moundVox(b, -36 + k * 12, 41 + hash2(k, 9, 3260) * 3, 8, 4, 3 + hash2(k, 10, 3260) * 2.5, ridgeC[k % 2], 1.5, 'soil');

  // ── 와디: 둑의 바위·마른 가지·자갈 ──
  for (let s = 0; s + 1 < WADI.length; s++) {
    const a = WADI[s], e = WADI[s + 1];
    const len = Math.hypot(e.x - a.x, e.z - a.z);
    for (let t = 0; t < len; t += 2.2) {
      const f = t / len, x = a.x + (e.x - a.x) * f, z = a.z + (e.z - a.z) * f;
      const side = hash2(s, Math.round(t), 3211) < 0.5 ? -1 : 1;
      const off = 2.7 + hash2(s, Math.round(t), 3213) * 0.8;
      const bx = x + side * 0.25 * off, bz = z + side * off;
      // 길(추적로)·조우지와 겹치지 않게 와디 위 사냥 길 건널목은 비움
      if (Math.abs(bx + 4) < 5 && bz > 5 && bz < 14) continue;
      if (distToPolyline(bx, bz, CHASE_FLAT) < 2.2 || distToPolyline(bx, bz, TRAIL_FLAT) < 2.2) continue;
      P.rock(b, col, bx, bz, 0.5 + hash2(s, Math.round(t), 3215) * 0.7);
      if (hash2(s, Math.round(t), 3217) < 0.35) b.box(x + (hash2(s, 1, 3219) - 0.5) * 2, 0, z, 0.9, 0.08, 0.06, 0x6a5238, { tex: 'wood' }); // 마른 가지
    }
  }

  // 와디 바닥: 둑의 낮은 흙 턱(양쪽 윤곽) + 자갈·마른 가지·갈라진 흙 조각
  for (let s2 = 0; s2 + 1 < WADI.length; s2++) {
    const a2 = WADI[s2], e2 = WADI[s2 + 1];
    const len = Math.hypot(e2.x - a2.x, e2.z - a2.z);
    const nx = -(e2.z - a2.z) / len, nz = (e2.x - a2.x) / len;
    for (let t = 0; t < len; t += 0.9) {
      const f = t / len, x = a2.x + (e2.x - a2.x) * f, z = a2.z + (e2.z - a2.z) * f;
      const sd = s2 * 100 + Math.round(t * 5);
      const crossing = Math.abs(x + 4) < 5.5 && z > 5 && z < 14;
      for (const sg of [-1, 1]) {
        const off = 2.45 + hash2(sd, sg, 3270) * 0.5;
        const bx = x + nx * sg * off, bz = z + nz * sg * off;
        if (distToPolyline(bx, bz, CHASE_FLAT) < 1.4 || distToPolyline(bx, bz, TRAIL_FLAT) < 1.4) continue;
        b.box(bx, 0, bz, 1.0 + hash2(sd, sg, 3271) * 0.6, 0.14 + hash2(sd, sg, 3272) * 0.12, 0.5, tintColor(0x7a5c3c, 0.85 + hash2(sd, sg, 3273) * 0.3), { tex: 'soil', jitter: 0.04 });
      }
      if (crossing) continue;
      for (let q = 0; q < 2; q++) {
        const off = (hash2(sd, q, 3274) - 0.5) * 3.6;
        const px = x + nx * off, pz = z + nz * off;
        if (distToPolyline(px, pz, CHASE_FLAT) < 0.9 || distToPolyline(px, pz, TRAIL_FLAT) < 0.9) continue;
        const sz = 0.14 + hash2(sd, q, 3275) * 0.3;
        b.box(px, 0, pz, sz * 1.3, sz * 0.55, sz, tintColor([0x9a8a70, 0x6a5e50, 0xb0a084][q + (sd % 2)], 0.9 + hash2(sd, q, 3276) * 0.2), { tex: 'stone', jitter: 0.05 });
      }
    }
  }

  // ── 나무 군락: 아카시아·위성류 (와디 둑, 가장자리, 길 곁) ──
  const groves: [number, number, number][] = [[-14, 14, 0], [-17, 3, 1], [18, 6, 0], [23, -2, 1], [-1, 18, 0], [22, 15, 1], [-20, -2, 0], [6, 20, 1], [-8, -12, 0], [14, -14, 1], [-29, 9, 0], [28, 24, 1]];
  for (let k = 0; k < groves.length; k++) {
    const g = groves[k];
    const n = 3 + (k % 3);
    for (let m = 0; m < n; m++) {
      const x = g[0] + (hash2(k, m, 3281) - 0.5) * 7, z = g[1] + (hash2(k, m, 3282) - 0.5) * 6;
      if (distToPolyline(x, z, TRAIL_FLAT) < 2.4 || distToPolyline(x, z, CHASE_FLAT) < 2.2 || distToPolyline(x, z, WADI_FLAT) < 3.0) continue;
      if (Math.hypot(x - CAMP.x, z - CAMP.z) < 8 || Math.hypot(x - ENCOUNTER.x, z - ENCOUNTER.z) < 4) continue;
      let near = false;
      for (const h of HIDE) if (Math.hypot(x - h.x, z - h.z) < 2.6) near = true;
      if (near) continue;
      const sc = 0.85 + hash2(k, m, 3283) * 0.6;
      if ((g[2] + m) % 2 === 0) acaciaTree(b, col, x, z, sc, k + m); else tamariskTree(b, col, x, z, sc, k + m);
    }
  }
  // 더 먼 가장자리의 줄지은 나무 (실루엣)
  for (let k = 0; k < 12; k++) {
    const a3 = k / 12 * Math.PI * 2;
    const x = Math.cos(a3) * 30.5, z = Math.sin(a3) * 30.5;
    if (Math.abs(x - EXIT.x) < 4 && Math.abs(z - EXIT.z) < 4) continue;
    if (k % 2) acaciaTree(b, null, x, z, 1.3, k); else tamariskTree(b, null, x, z, 1.4, k);
  }

  // ── 와디 둑의 빽빽한 키 큰 풀 띠 ──
  for (let s2 = 0; s2 + 1 < WADI.length; s2++) {
    const a2 = WADI[s2], e2 = WADI[s2 + 1];
    const len = Math.hypot(e2.x - a2.x, e2.z - a2.z);
    const nx = -(e2.z - a2.z) / len, nz = (e2.x - a2.x) / len;
    for (let t = 0; t < len; t += 1.2) { // 삼각형 예산(220k): 0.75 → 1.2
      const f = t / len, x = a2.x + (e2.x - a2.x) * f, z = a2.z + (e2.z - a2.z) * f;
      const sd = s2 * 77 + Math.round(t * 4);
      for (const sg of [-1, 1]) {
        const off = 3.3 + hash2(sd, sg, 3291) * 2.0;
        const gx = x + nx * sg * off, gz = z + nz * sg * off;
        if (hash2(sd, sg, 3292) < 0.4) continue;
        if (distToPolyline(gx, gz, TRAIL_FLAT) < 1.5 || distToPolyline(gx, gz, CHASE_FLAT) < 1.4 || Math.hypot(gx - ENCOUNTER.x, gz - ENCOUNTER.z) < 3.5) continue;
        let near = false;
        for (const h of HIDE) if (Math.hypot(gx - h.x, gz - h.z) < 1.8) near = true;
        if (near || Math.abs(gx) > 29 || Math.abs(gz) > 29) continue;
        tallGrass(b, gx, gz, 0.6, 0.8 + hash2(sd, sg, 3293) * 0.8, FIELD_GRASS);
      }
    }
  }

  // ── 가시 덤불: 숨는 자리(충돌 없음) + 장식(충돌 있음) ──
  for (const h of HIDE) thornBush(b, null, h.x, h.z, h.x === AMBUSH.x ? 1.5 : 1.2);
  const deco = [[-12, 0], [-17, -8], [20, 2], [24, 12], [-3, -14], [4, -18], [-19, 18], [-26, 14], [12, 22], [2, 26], [-9, 26], [21, -8]];
  for (const d of deco) thornBush(b, col, d[0], d[1], 0.9 + hash2(Math.round(d[0]), Math.round(d[1]), 3231) * 0.5);

  // ── 키 큰 풀 덤불: 3m 격자에 노이즈로 군락, 길·와디·야영지 비움 ──
  const trailFlat = flatPath(TRAIL), wadiFlat = flatPath(WADI), chaseFlat = flatPath(CHASE);
  for (let gz = -29; gz <= 29; gz += 2.4) {
    for (let gx = -29; gx <= 29; gx += 2.4) {
      const x = gx + (hash2(gx * 10, gz * 10, 3241) - 0.5) * 1.8, z = gz + (hash2(gx * 10, gz * 10, 3243) - 0.5) * 1.8;
      if (fbm(x / 8 + 3, z / 8, 3245, 2) < 0.63) continue; // 군락만 남겨 삼각형 예산 안으로
      if (distToPolyline(x, z, wadiFlat) < 3.2 || distToPolyline(x, z, trailFlat) < 1.4 || distToPolyline(x, z, chaseFlat) < 1.2) continue;
      if (Math.hypot(x - CAMP.x, z - CAMP.z) < 8 || Math.hypot(x - ENCOUNTER.x, z - ENCOUNTER.z) < 3.5) continue;
      tallGrass(b, x, z, 0.55, 0.6 + hash2(gx, gz, 3247) * 0.7, FIELD_GRASS);
    }
  }
  // 사냥 길 시작 (스폰 곁): 활 걸이와 잡은 사슴
  huntRack(b, col, -25.2, 21.2, 0.4);
  // 사냥 길 옆에 낮게 꺾인 풀 (누군가 지나간 흔적)
  for (let k = 0; k < 6; k++) {
    const s = TRAIL[k], e = TRAIL[k + 1];
    b.box((s.x + e.x) / 2 + 1.1, 0, (s.z + e.z) / 2 - 0.4, 0.5, 0.14, 0.08, 0x8a8a44, { tex: 'reed' });
  }

  // ── 니므롯의 작은 사냥 야영: 장막 둘·횃불 넷·모닥불·창 걸이·깃발 ──
  const t1 = buildNomadTent(0x5a1c18); t1.position.set(CAMP.x - 5, 0, CAMP.z - 2); t1.rotation.y = 0.5; root.add(t1);
  const t2 = buildNomadTent(0x2c2420); t2.position.set(CAMP.x + 4.5, 0, CAMP.z - 3.5); t2.rotation.y = -0.4; root.add(t2);
  col.addBox(CAMP.x - 5, CAMP.z - 2, 4.2, 3.2);
  col.addBox(CAMP.x + 4.5, CAMP.z - 3.5, 4.2, 3.2);
  for (const tp of [[-3, 3], [3.5, 3.5], [-7.5, -4.5], [7.5, -6.5]]) P.torchPost(b, col, CAMP.x + tp[0], CAMP.z + tp[1]);
  // 모닥불 (돌 테 + 불꽃, 광원은 따로)
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4;
    b.box(CAMP.x + Math.cos(a) * 0.7, 0, CAMP.z + Math.sin(a) * 0.7, 0.32, 0.22, 0.28, tintColor(0x8a8078, 0.85 + hash2(k, 1, 3251) * 0.3), { tex: 'stone' });
  }
  b.box(CAMP.x, 0, CAMP.z, 0.7, 0.14, 0.7, 0x422618, { tex: 'wood' });
  b.box(CAMP.x, 0.12, CAMP.z, 0.45, 0.28, 0.45, 0xff6a18, { tex: 'flame', jitter: 0, ao: false });
  b.box(CAMP.x, 0.36, CAMP.z, 0.2, 0.24, 0.2, 0xffc040, { tex: 'flame', jitter: 0, ao: false });
  col.addCircle(CAMP.x, CAMP.z, 0.9);
  const campFireLight = new THREE.PointLight(0xff7a2a, 2.4, 11);
  campFireLight.position.set(CAMP.x, 0.9, CAMP.z);
  root.add(campFireLight);
  // 창 걸이, 사냥감(사슴) 건조대, 깃발
  b.box(CAMP.x - 1.5, 0, CAMP.z + 4.2, 0.1, 1.5, 0.1, PAL.wood[0], { tex: 'wood' });
  b.box(CAMP.x + 1.5, 0, CAMP.z + 4.2, 0.1, 1.5, 0.1, PAL.wood[0], { tex: 'wood' });
  b.box(CAMP.x, 1.1, CAMP.z + 4.2, 3.1, 0.08, 0.08, PAL.wood[2], { tex: 'wood' });
  for (let k = 0; k < 4; k++) b.box(CAMP.x - 1.0 + k * 0.7, 0, CAMP.z + 4.35, 0.04, 1.9, 0.04, 0x6a5238, { tex: 'wood' }); // 기대 놓은 창
  b.box(CAMP.x + 8.5, 0, CAMP.z + 1, 0.12, 4.2, 0.12, PAL.wood[0], { tex: 'wood' });
  b.box(CAMP.x + 9.3, 2.9, CAMP.z + 1, 1.5, 1.0, 0.06, 0x8a1a18, { tex: 'wool' });
  b.box(CAMP.x + 9.3, 3.2, CAMP.z + 1, 0.9, 0.3, 0.08, 0xd8a840, { tex: 'metal' });
  col.addBox(CAMP.x, CAMP.z + 4.2, 3.3, 0.7);
  // 사냥 전리품 (쌓인 가죽과 뿔)
  b.box(CAMP.x + 2.0, 0, CAMP.z + 1.6, 1.3, 0.2, 0.9, 0x76543a, { tex: 'wool' });
  b.box(CAMP.x + 2.3, 0.2, CAMP.z + 1.5, 0.5, 0.2, 0.3, 0xe8dcc0);

  // ── 조우 지점: 모래 둘레의 낮은 돌 몇 개와 부러진 화살 ──
  for (let k = 0; k < 5; k++) {
    const a = k * 1.3 + 0.4;
    b.box(ENCOUNTER.x + Math.cos(a) * 2.7, 0, ENCOUNTER.z + Math.sin(a) * 2.7, 0.4, 0.25, 0.36, tintColor(0x8a7e6e, 0.9 + k * 0.05), { tex: 'stone' });
  }
  b.box(ENCOUNTER.x - 0.4, 0.02, ENCOUNTER.z + 0.5, 0.7, 0.03, 0.04, 0xd8c8a0);

  root.add(glowPatches([[CAMP.x, CAMP.z, 4.5], [CAMP.x - 3, CAMP.z + 3, 2.4], [CAMP.x + 3.5, CAMP.z + 3.5, 2.4], [CAMP.x - 7.5, CAMP.z - 4.5, 2.4], [CAMP.x + 7.5, CAMP.z - 6.5, 2.4]], 0xff8a30, 0.6));
  root.add(b.build());

  const anchors: EsauFieldAnchors = {
    trail: TRAIL.map((p) => ({ x: p.x, z: p.z })),
    ambushBush: pt(AMBUSH.x, AMBUSH.z),
    encounter: pt(ENCOUNTER.x, ENCOUNTER.z),
    chasePath: CHASE.map((p) => ({ x: p.x, z: p.z })),
    exitToJacob: pt(EXIT.x, EXIT.z),
    nimrodCamp: pt(CAMP.x, CAMP.z),
    hideSpots: HIDE.map((p) => ({ x: p.x, z: p.z, r: 1.3 })),
    wadi: WADI.map((p) => ({ x: p.x, z: p.z })),
    guards: [pt(ENCOUNTER.x + 2.4, ENCOUNTER.z - 1.2), pt(ENCOUNTER.x + 2.0, ENCOUNTER.z + 1.8), pt(CAMP.x - 2.4, CAMP.z + 2.2)],
  };
  return {
    root, col, bounds, anchors, campFireLight,
    spawn: { x: -22, z: 24 },
    update(_dt: number, time: number) {
      campFireLight.intensity = 2.3 + Math.sin(time * 9.0) * 0.4 + Math.cos(time * 15.0) * 0.2;
    },
  };
}
