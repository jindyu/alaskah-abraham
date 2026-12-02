import * as THREE from 'three';
import { VoxelBuilder } from '../voxel';
import { PAL, PAL_REGION } from '../palette';
import { Collision } from '../collision';
import * as P from '../props';
import { buildNomadTent, buildWell } from '../props/biblicalProps';
import { Camel, Sheep } from '../../entities/animals';
import { buildFarField, buildHorizonPlane, scatterGroundCover, tintColor } from './common';
import { buildStageGroundPlane } from './scenery12';
import { buildPerimeterRidges, buildMudbrickBuilding } from './scenery36';
import { fbm, hash2, valueNoise } from '../../core/rng';
import { ditherPick } from '../textures';
import { Dressing, distToPolyline } from './dressing';
import { moundVox, cairnSlotMark, pt, type Pt } from '../props/book1Props';
import { buildTamarisk } from '../props/biblicalProps';

export interface HaranStage {
  root: THREE.Group;
  col: Collision;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  spawn: { x: number; z: number };
  anchors: HaranAnchors;
  /** 무덤 묶음 (평석·흰 천·등잔·돌무지 자리) — 자식 graveStone 이 머리돌 */
  grave?: THREE.Object3D;
  /** 머리돌 (9장 결과 샷의 대상) */
  graveStone?: THREE.Object3D;
}

/** 하란 앵커 (9장: 물 긷기·말뚝 박기·돌무지 장례) */
export interface HaranAnchors {
  /** 북쪽 성문 앞 마을 입구 */
  entrance: Pt;
  terahTent: Pt;
  /** 데라의 장막 앞 (beat haran_terah 와 같은 자리) */
  terahFront: Pt;
  well: Pt;
  wellFront: Pt;
  /** 장막 말뚝 박는 자리 3곳 */
  tentStakes: [Pt, Pt, Pt];
  /** 언덕 무덤 터 중심 / 무덤 */
  burialHill: Pt;
  grave: Pt;
  /** 돌무지(돌 7개) 놓는 자리 */
  cairnSlots: Pt[];
  /** 옮길 돌 더미 */
  stonePile: Pt;
}

const HARAN_HALF = 18;
/** 장막 마당에서 우물·오아시스·양 우리·장터로 뻗는 밟힌 길 (x0,z0,x1,z1,...) */
const HARAN_PATHS: number[][] = [
  [0, 0, -4, -2, -10, -4.5],
  [0, 0, 3, -2.5, 5.5, -3.2],
  [0, 0, -5, 3, -9, 6.5],
  [0, 0, 2, 5, 4.8, 8.5, 8, 8],
  [0, 0, 5, 1.5, 11.5, 3.5],
  [-3.2, 7.8, -3, 13],
  [0, 0, -3, 5, -3.2, 6.4],
  [5.5, -3.2, 8.5, -1.8, 11.4, -0.4],
  [4.8, 8.5, 6, 12.5],
];

/** 오아시스 중심(6.5, -5)으로부터의 불규칙 유기적 거리 (지면 풀밭과 3D 연못 윤곽을 함께 맞춘다) */
function oasisDist(x: number, z: number): number {
  const dx = (x - 6.5) / 1.28;
  const dz = z + 5.0;
  const ang = Math.atan2(dz, dx);
  const lobe = Math.sin(ang * 2 + 0.65) * 0.28 + Math.cos(ang * 3 - 0.5) * 0.22;
  const n = (fbm(x * 0.42 + 7, z * 0.42 - 3, 1213, 2) - 0.5) * 0.9;
  return Math.hypot(dx, dz) + lobe + n;
}

/** 하란 오아시스 지면: 마른 모래 + 다져진 장막 마당 + 물가 풀밭/젖은 흙 + 성문으로 이어지는 길 */
function buildHaranGround(): THREE.Mesh {
  const reg = PAL_REGION.MESOPOTAMIA;
  return buildStageGroundPlane({
    size: HARAN_HALF * 2 + 8,
    res: 512,
    painter: (x, z, i, j) => {
      const n = fbm(x / 6, z / 6, 1201, 2) * 0.5 + valueNoise(i / 10, j / 10, 1202) * 0.3 + hash2(i, j, 1203) * 0.2;
      let c = n > 0.62 ? 0xc49a62 : n > 0.4 ? reg.ground : 0xa07a48;
      if (hash2(i, j, 1205) < 0.02) c = 0x7a5a38;
      // 바람결 모래 물결
      if (Math.sin((x * 0.9 + z * 1.4) * 1.6 + fbm(x / 4, z / 4, 1207, 2) * 5) > 0.93) c = 0xd6b078;
      // 오아시스 물가: 유기적 풀밭 → 젖은 흙 → 연못 바닥 (네모 경계 없음)
      const dPond = oasisDist(x, z);
      if (dPond < 6.0) {
        const g = fbm(x * 0.6 + 2, z * 0.6 - 1, 1211, 2) * 0.65 + valueNoise(i / 8, j / 8, 1215) * 0.35;
        if (dPond < 2.35) {
          c = ditherPick([0x3b3022, 0x483928, 0x564530], g, i, j, 0.4);
        } else if (dPond < 3.05) {
          c = g > 0.62 ? 0x4d6b34 : ditherPick([0x5a4630, 0x4d3f2c, 0x6a5538], g, i, j, 0.4);
        } else {
          const edgeFade = (dPond - 3.05) / 2.95;
          if (g > edgeFade * 0.78 + 0.14) {
            c = ditherPick([PAL.grass[1], PAL.grass[2], PAL.grass[3], PAL.dryGrass[0]], g, i, j, 0.45);
          } else if (g > edgeFade * 0.65 + 0.04 && hash2(i, j, 1217) < 0.55) {
            c = ditherPick([PAL.dryGrass[0], PAL.dryGrass[1], 0x8e7c4c], g, i, j, 0.35);
          }
        }
      }
      // 장막 마당 다져진 흙 (모닥불 둘레 + 두 장막 사이)
      const dCamp = Math.hypot(x - 0, z - 0);
      if (dCamp < 4.4 && valueNoise(i / 6, j / 6, 1221) > dCamp / 6) c = 0x8a6a42;
      const dT1 = Math.hypot(x + 4.5, z + 3.5), dT2 = Math.hypot(x - 4.0, z - 2.5);
      if ((dT1 < 3.4 || dT2 < 3.4) && hash2(i, j, 1223) < 0.8) c = 0x8e6e46;
      // 장막 마을 곳곳으로 이어지는 밟힌 길 (가장자리가 들쭉날쭉)
      let dWalk = 99;
      for (let q = 0; q < HARAN_PATHS.length; q++) dWalk = Math.min(dWalk, distToPolyline(x, z, HARAN_PATHS[q]));
      if (dWalk < 0.95 - valueNoise(i / 4, j / 4, 1251) * 0.45) c = hash2(i, j, 1253) < 0.06 ? 0xd8bc88 : 0xb48e5c;
      else if (dWalk < 1.5 && hash2(i, j, 1255) < 0.25) c = 0x9a7646;
      // 땅 무늬: 짙은 흙 얼룩 / 마른 풀 얼룩 / 밝은 모래 얼룩이 덩어리로
      const gp = valueNoise(x / 3.2 + 40, z / 3.2, 1261), gq = valueNoise(x / 4.4, z / 4.4 + 80, 1263);
      if (dWalk > 1.5 && dPond >= 6.2) {
        if (gp > 0.7) c = hash2(i, j, 1265) < 0.6 ? 0x8a6a42 : 0x7a5c38;
        else if (gq > 0.72) c = hash2(i, j, 1267) < 0.55 ? 0x8a8a4c : 0x74803f;
        else if (gp < 0.2) c = hash2(i, j, 1269) < 0.5 ? 0xd8b880 : 0xcba46a;
      }
      // 북문으로 이어지는 순례길 (x≈0, z -12 → 0): 밟혀 단단하고 밝은 흙
      const dPath = Math.abs(x - Math.sin(z * 0.35) * 1.2);
      if (z < -0.5 && z > -14 && dPath < 1.5 - valueNoise(i / 5, j / 5, 1231) * 0.5) c = hash2(i, j, 1233) < 0.05 ? 0xe0c490 : 0xcca878;
      // 성문 앞 벽돌 포석
      if (z < -11 && z > -14.5 && Math.abs(x) < 3.2) {
        const li = i % 12, lj = j % 12;
        c = li === 0 || lj === 0 ? 0x6a4c30 : (hash2(Math.floor(i / 12), Math.floor(j / 12), 1241) < 0.5 ? 0xb08a5c : 0xa07c52);
      }
      return c;
    },
  });
}

/** 하란 정착 캠프: 오아시스, 장막 마을, 우물, 양 우리, 북쪽 성문과 흙벽돌 도시 성벽 */
export function buildHaranStage(): HaranStage {
  const root = new THREE.Group();
  const col = new Collision();
  col.bounds = { minX: -16, maxX: 16, minZ: -16, maxZ: 16 };
  const reg = PAL_REGION.MESOPOTAMIA;
  const vb = new VoxelBuilder(9, false);

  root.add(buildHorizonPlane(reg.ground));
  buildFarField(root, HARAN_HALF, { seed: 21, pal: [0xc49a62, 0xb58e58, 0xd2aa70, 0xa07a48], tex: 'dune', accents: [0x8a7650, 0x4a6a34], depth: 44, haze: 0xd0b890 });
  root.add(buildHaranGround());
  buildPerimeterRidges(vb, col, HARAN_HALF, [0xc49a62, 0xb58e58, 0xd2aa70, 0xa07a48], { seed: 1301, minH: 2.4, maxH: 4.6, tex: 'dune', openNorth: true });

  // 오아시스: 불규칙 계단형 복셀 연못 + 물가 돌·갈대 군락·유기적 풀 포기 (직사각 녹색 판 제거)
  const pondPalmKeepout: ReadonlyArray<[number, number]> = [[7.5, -3.0], [5.0, -7.0], [3.6, -5.0]];
  const cell = 0.45;
  for (let gx = 2.6; gx <= 10.6; gx += cell) {
    for (let gz = -8.2; gz <= -1.8; gz += cell) {
      const d = oasisDist(gx, gz);
      if (d >= 2.2) continue;
      let nearPalm = false;
      for (let p = 0; p < pondPalmKeepout.length; p++) {
        if (Math.hypot(gx - pondPalmKeepout[p][0], gz - pondPalmKeepout[p][1]) < 0.78) { nearPalm = true; break; }
      }
      if (nearPalm) continue;
      const h = hash2(Math.round(gx * 10), Math.round(gz * 10), 1309);
      const wc = d < 1.25 ? (h < 0.45 ? PAL.water[0] : PAL.water[1])
        : d < 1.85 ? (h < 0.7 ? PAL.water[1] : PAL.water[2])
        : (h < 0.18 ? PAL.water[3] : PAL.water[2]);
      vb.box(gx, 0.01, gz, cell + 0.03, 0.04, cell + 0.03, wc, { tex: 'water', ao: false, jitter: 0.02 });
    }
  }
  // 불규칙 연못 윤곽을 따라 뭉쳐 자란 갈대·부들 군락과 물가 돌
  for (let k = 0; k < 22; k++) {
    const clump = (k % 5) * 1.22 + 0.25;
    const a = clump + (hash2(k, 1, 1301) - 0.5) * 0.48;
    let rad = 2.25;
    for (let step = 0; step < 6; step++) {
      const tx = 6.5 + Math.cos(a) * rad * 1.28;
      const tz = -5.0 + Math.sin(a) * rad;
      const d = oasisDist(tx, tz);
      if (d > 2.22 && d < 2.65) break;
      rad += (2.4 - d) * 0.55;
    }
    const rxp = 6.5 + Math.cos(a) * rad * 1.28;
    const rzp = -5.0 + Math.sin(a) * rad;
    const rh = 0.65 + hash2(k, 3, 1301) * 0.75;
    vb.box(rxp, 0, rzp, 0.07, rh, 0.07, tintColor(0x5c7a3c, 0.8 + hash2(k, 4, 1301) * 0.4), { tex: 'reed' });
    vb.box(rxp + 0.1, 0, rzp + 0.06, 0.06, rh * 0.78, 0.06, tintColor(0x6a8a44, 0.8 + hash2(k, 5, 1301) * 0.4), { tex: 'reed' });
    if (k % 3 === 0) vb.box(rxp, rh, rzp, 0.12, 0.24, 0.12, 0x6a4a2a);
  }
  // 물가 잔돌·이끼돌 (불규칙 윤곽 밀착)
  for (let k = 0; k < 12; k++) {
    const a = k * 0.54 + hash2(k, 6, 1303) * 0.28;
    let rad = 2.25;
    for (let step = 0; step < 6; step++) {
      const d = oasisDist(6.5 + Math.cos(a) * rad * 1.28, -5.0 + Math.sin(a) * rad);
      if (d > 2.15 && d < 2.55) break;
      rad += (2.35 - d) * 0.55;
    }
    const sx = 6.5 + Math.cos(a) * rad * 1.28;
    const sz = -5.0 + Math.sin(a) * rad;
    const sw = 0.24 + hash2(k, 7, 1303) * 0.34;
    const sh = 0.12 + hash2(k, 9, 1303) * 0.14;
    vb.box(sx, 0, sz, sw, sh, sw * 0.85, tintColor(k % 3 === 0 ? PAL.stone[1] : PAL.stone[2], 0.85 + hash2(k, 8, 1303) * 0.3), { tex: 'stone' });
  }
  // 오아시스 주변 입체 풀 포기 (지면 유기적 풀밭과 어우러지게)
  for (let k = 0; k < 26; k++) {
    const gx = 1.8 + hash2(k, 11, 1307) * 9.6;
    const gz = -9.6 + hash2(k, 12, 1307) * 8.6;
    const d = oasisDist(gx, gz);
    if (d < 2.6 || d > 5.0) continue;
    const baseC = k % 3 === 0 ? PAL.grass[2] : k % 3 === 1 ? PAL.grass[3] : PAL.dryGrass[1];
    for (let b2 = 0; b2 < 3; b2++) {
      const ox = (hash2(k * 3 + b2, 13, 1307) - 0.5) * 0.28;
      const oz = (hash2(k * 3 + b2, 14, 1307) - 0.5) * 0.28;
      const bh = 0.16 + hash2(k * 3 + b2, 15, 1307) * 0.22;
      vb.box(gx + ox, 0, gz + oz, 0.06, bh, 0.06, tintColor(baseC, 0.85 + hash2(k, b2 + 16, 1307) * 0.3));
    }
  }

  // 오아시스 종려나무 숲 (그늘진 물가)
  P.palmTree(vb, col, 7.5, -3.0);
  P.palmTree(vb, col, 5.0, -7.0);
  P.palmTree(vb, col, 9.8, -6.8);
  P.palmTree(vb, col, 10.6, -2.4);
  P.palmTree(vb, col, 3.6, -5.0);
  P.palmTree(vb, col, 12.5, -9.5);
  P.palmTree(vb, col, -13.0, -2.0);
  P.palmTree(vb, col, -12.0, 8.5);
  P.bush(vb, col, -6.0, 4.0, 0.9);
  P.bush(vb, col, 8.8, -8.6, 0.8);
  P.bush(vb, col, 2.5, -8.0, 0.8);

  // 야외 모닥불과 둘러앉는 통나무·돗자리
  P.campfire(vb, col, 0, 0);
  vb.box(-1.3, 0, 0.9, 1.0, 0.3, 0.35, PAL.wood[2], { tex: 'wood' });
  vb.box(1.4, 0, -0.9, 1.0, 0.3, 0.35, PAL.wood[2], { tex: 'wood' });
  vb.box(1.1, 0.01, 1.3, 1.6, 0.04, 1.1, 0xa84a38, { tex: 'wool' });
  vb.box(1.1, 0.05, 1.3, 1.2, 0.02, 0.7, 0xe0c070, { tex: 'wool' });

  // 북쪽 흙벽돌 도시 성벽 + 성문 (z=-12.5): 하란 도성으로 이어지는 문
  const wz = -12.5;
  const brick = reg.brick;
  for (const sx of [-1, 1]) {
    // 성벽 (벽돌 줄눈이 보이도록 두 단 + 여장)
    const cx = sx * 9.2;
    vb.box(cx, 0, wz, 11.6, 3.0, 1.6, brick, { tex: 'brick' });
    vb.box(cx, 3.0, wz, 11.6, 0.25, 1.9, tintColor(brick, 1.15), { tex: 'brick' });
    for (let k = 0; k < 8; k++) vb.box(cx - 5.2 + k * 1.5, 3.25, wz, 0.85, 0.7, 1.2, tintColor(brick, 1.05 + hash2(k, sx + 3, 1311) * 0.12), { tex: 'brick' });
    col.addBox(cx, wz, 11.6, 1.7);
    // 성벽 앞 기대 놓은 흙벽돌 더미 / 항아리
    vb.box(cx + 1.8, 0, wz + 1.5, 1.4, 0.6, 0.8, tintColor(brick, 0.9), { tex: 'brick' });
    P.pot(vb, cx - 2.2, wz + 1.5, 1.1, PAL.clay[2]);
    P.pot(vb, cx - 1.6, wz + 1.7, 0.8, PAL.clay[1]);
  }
  // 성문 문주 + 아치 상인방 + 청색 타일 띠 + 횃불
  for (const sx of [-1, 1]) {
    vb.box(sx * 2.7, 0, wz, 1.8, 4.6, 2.2, tintColor(brick, 1.08), { tex: 'brick' });
    vb.box(sx * 2.7, 4.6, wz, 2.2, 0.35, 2.5, 0xd8b050, { tex: 'metal' });
    vb.box(sx * 2.7, 3.5, wz + 1.12, 1.4, 0.35, 0.06, reg.ishtarBlue, { tex: 'stone' });
    vb.box(sx * 2.7, 2.6, wz + 1.12, 1.4, 0.12, 0.06, 0xd8b050, { tex: 'metal' });
    col.addBox(sx * 2.7, wz, 1.9, 2.3);
    P.torchPost(vb, col, sx * 4.3, wz + 2.1);
  }
  vb.box(0, 3.6, wz, 3.6, 1.0, 2.0, tintColor(brick, 1.12), { tex: 'brick' });
  vb.box(0, 4.6, wz, 3.8, 0.35, 2.4, 0xd8b050, { tex: 'metal' });

  // 성벽 너머로 보이는 도시 지붕들 (낮은 흙벽돌 집들 — 하란 도성)
  buildMudbrickBuilding(vb, col, -9.5, -17.0, 5.4, 4.4, 4.6, { brickColor: 0xc09a68, roofColor: 0x9a6a40, seed: 1331 });
  buildMudbrickBuilding(vb, col, 8.5, -17.5, 5.0, 5.2, 4.6, { brickColor: 0xb48c5c, roofColor: 0x8e5e38, seed: 1332 });
  buildMudbrickBuilding(vb, col, -1.5, -19.5, 4.6, 6.0, 4.2, { brickColor: 0xcaa474, roofColor: 0xa07048, seed: 1333 });

  // 데라의 장막 (signature 1): 큰 장막 앞에 차양 기둥·깔개·물항아리, 앞마당이 beat 지점(-3,5)으로 이어진다
  vb.box(-5.3, 0, 6.2, 0.1, 2.0, 0.1, PAL.wood[0], { tex: 'wood' });
  vb.box(-1.1, 0, 6.2, 0.1, 2.0, 0.1, PAL.wood[0], { tex: 'wood' });
  vb.box(-3.2, 1.95, 6.2, 4.3, 0.08, 0.08, PAL.wood[2], { tex: 'wood' });
  vb.box(-3.2, 1.6, 6.3, 4.1, 0.4, 0.06, 0xb89a6a, { tex: 'wool' });
  vb.box(-3.2, 0.01, 5.5, 2.4, 0.04, 1.2, 0x8a2a1c, { tex: 'wool' });
  vb.box(-3.2, 0.05, 5.5, 1.8, 0.02, 0.7, 0xe0c070, { tex: 'wool' });
  P.pot(vb, -5.6, 5.4, 1.2, PAL.clay[2]);
  // 장막 말뚝 박는 자리 표식 (말뚝 + 망치돌)
  for (const [sx, sz] of [[-5.9, 6.9], [-0.5, 6.9], [-3.2, 9.8]] as const) {
    vb.box(sx, 0, sz, 0.08, 0.35, 0.08, PAL.wood[1], { tex: 'wood' });
    vb.box(sx + 0.25, 0, sz + 0.1, 0.22, 0.14, 0.18, PAL.stone[2], { tex: 'stone' });
  }

  // 우물 가는 길의 징검돌과 두레박 (우물까지 시선을 이끎)
  for (let k = 0; k < 6; k++) vb.box(-4.5 - k * 0.95, 0, -2.2 - k * 0.38, 0.5, 0.06, 0.4, tintColor(PAL.stone[1], 0.9 + (k % 3) * 0.08), { tex: 'stone' });
  vb.box(-8.0, 0, -4.9, 0.4, 0.35, 0.4, PAL.wood[1], { tex: 'wood' });

  // 언덕 무덤 터 (signature 2): 낮은 구릉 + 데라의 무덤 + 돌무지 자리 7곳 + 옮길 돌 더미 + 홀로 선 위성류
  const HX = 12.0, HZ = 0.5, GX = 13.0, GZ = -0.2;
  moundVox(vb, HX, HZ, 4.2, 3.3, 0.45, [0xb89a6a, 0xa88a5c, 0xc4a674], 0.5, 'dune');
  // 무덤 (따로 묶음 'haran_grave': 9장 결과 샷이 무덤·머리돌을 대상으로 잰다)
  const gvb = new VoxelBuilder(1341, false);
  gvb.box(GX, 0.3, GZ, 1.9, 0.18, 0.9, 0x8a7a68, { tex: 'stone', jitter: 0.05 });
  gvb.box(GX, 0.48, GZ, 1.5, 0.14, 0.7, 0x9a8a76, { tex: 'stone', jitter: 0.05 });
  gvb.box(GX - 0.2, 0.62, GZ, 1.2, 0.05, 0.5, 0xd8ccb0, { tex: 'wool', ao: false }); // 덮은 흰 천
  for (const dz of [-0.75, 0.75]) { // 무덤 머리맡 기름 등잔 둘
    gvb.box(GX + 1.25, 0.3, GZ + dz, 0.22, 0.22, 0.22, PAL.clay[1], { tex: 'soil' });
    gvb.box(GX + 1.25, 0.52, GZ + dz, 0.1, 0.12, 0.1, 0xffc040, { tex: 'flame', jitter: 0, ao: false });
  }
  const cairnSlots: Pt[] = [];
  for (let k = 0; k < 7; k++) {
    const th = Math.PI + (k * Math.PI) / 6;
    const sx = GX + Math.cos(th) * 2.0, sz = GZ + 0.2 + Math.sin(th) * 1.8;
    cairnSlots.push(pt(sx, sz));
    cairnSlotMark(gvb, sx, sz);
  }
  const grave = gvb.build();
  grave.name = 'haran_grave';
  // 머리돌 (9장 대표 소품 — 멀리서도 무덤으로 읽히게 높게). 무덤 북쪽(뒤)에 넓은 면이 남쪽(카메라 쪽)을 보게 세운다 —
  // 예전처럼 동쪽 끝에 남북으로 세우면 북쪽을 보는 카메라에는 0.3 m 좁은 옆면만 보여 어두운 막대로 읽혔다
  const hvb = new VoxelBuilder(1343, false);
  hvb.box(GX + 0.35, 0.3, GZ - 0.62, 0.86, 1.5, 0.3, 0xd6c8a8, { tex: 'stone' });
  hvb.box(GX + 0.35, 1.8, GZ - 0.62, 1.0, 0.12, 0.4, 0xb8a888, { tex: 'stone' });
  const graveStone = hvb.build();
  graveStone.name = 'haran_grave_stone';
  grave.add(graveStone);
  root.add(grave);
  const STONES = pt(8.6, 1.6);
  for (let k = 0; k < 9; k++) {
    vb.box(STONES.x + (k % 3) * 0.45 - 0.45, Math.floor(k / 6) * 0.22, STONES.z + Math.floor((k % 6) / 3) * 0.4, 0.4, 0.22, 0.34, tintColor(PAL.stone[1 + (k % 2)], 0.9 + (k % 4) * 0.05), { tex: 'stone', jitter: 0.05 });
  }
  col.addBox(STONES.x, STONES.z, 1.5, 1.0);
  const tam = buildTamarisk();
  tam.position.set(GX - 2.8, 0, GZ - 2.6); // 머리돌 뒤를 비워 둔다 (9장 결과: 머리돌이 나무 둥치와 겹치지 않게)
  root.add(tam);

  // 마당 가장자리 우물 (낙타·양이 물 마시는 곳)
  const well = buildWell();
  well.position.set(-10.0, 0, -4.5);
  well.rotation.y = 0.3;
  root.add(well);
  col.addBox(-10.0, -4.5, 3.4, 2.2);
  vb.box(-8.0, 0, -6.2, 0.9, 0.4, 0.5, PAL.stone[2], { tex: 'stone' });
  P.pot(vb, -8.3, -3.0, 1.2, PAL.clay[2]);
  P.pot(vb, -7.6, -2.7, 0.9, PAL.clay[1]);

  // 양 우리: 울타리 + 건초 + 구유
  P.fence(vb, col, -14, 4, -9, 4);
  P.fence(vb, col, -14, 4, -14, 10);
  P.fence(vb, col, -14, 10, -9, 10);
  P.fence(vb, col, -9, 4, -9, 10, [[6.0, 8.0]]);
  P.hay(vb, col, -12.6, 5.4, 0.2);
  P.trough(vb, col, -10.8, 8.8, 0);

  // 장막 마을: 추가 장막과 생활 소품
  const extra = [
    { x: -10.5, z: -9.0, c: 0x6a3a2c, r: 0.4 },
    { x: 11.5, z: 7.5, c: 0x3a3028, r: -0.5 },
    { x: -3.2, z: 7.8, c: 0xb89a6a, r: 0.0 },
    { x: 10.5, z: -12.0, c: 0x7a5a3a, r: 2.9 },
  ];
  for (const e of extra) {
    const t = buildNomadTent(e.c);
    t.position.set(e.x, 0, e.z);
    t.rotation.y = e.r;
    root.add(t);
    col.addBox(e.x, e.z, 3.8, 2.6);
  }
  P.cart(vb, col, 4.8, 8.0, 0.6);
  P.sack(vb, -7.2, 7.4, 0.4); P.sack(vb, -6.6, 7.9, 1.0); P.sack(vb, 3.0, -1.4, 0.2);
  P.crate(vb, 7.8, 0, 7.2, 0.3, 0.6); P.crate(vb, 8.5, 0, 7.8, 0.1, 0.5); P.crate(vb, 8.1, 0.6, 7.5, 0.5, 0.4);
  P.woodpile(vb, col, -7.0, 10.0, 0.5);
  P.laundry(vb, col, 1.0, 11.6, 0);
  P.hay(vb, col, 8.8, 4.5, 0.6);
  P.basket(vb, -5.4, 0, -1.0, 0xc8a050);
  P.basket(vb, 6.6, 0, 0.6, 0xa0703c);
  // 양탄자 줄: 길가 천막 장터 느낌
  vb.box(-3.0, 0.01, -8.6, 2.4, 0.04, 1.2, 0x9a3a2c, { tex: 'wool' });
  vb.box(-3.0, 0.05, -8.6, 1.9, 0.02, 0.8, 0xe0b848, { tex: 'wool' });
  vb.box(3.2, 0.01, -9.6, 2.0, 0.04, 1.0, 0x2c5a88, { tex: 'wool' });
  vb.box(3.2, 0.05, -9.6, 1.5, 0.02, 0.6, 0xe0d0a0, { tex: 'wool' });

  // 세트 드레싱: 활동 구역(화덕·건조대·보급품·우리)을 군락으로, 남는 6x6 칸은 바위·관목·작업 자리로
  const dr = new Dressing(vb, col, 1400);
  const pts: number[][] = [[0, 0], [6.5, -5], [-10, -4.5], [-4.5, -3.5], [4, 2.5], [-10.5, -9], [11.5, 7.5], [-3.2, 7.8], [10.5, -12], [-11.5, 7], [4.8, 8], [-7, 7.5], [8, 7.5], [1, 11.6], [8.8, 4.5], [6.5, 4.5], [-4.5, -8.6], [3.2, -9.6], [-9, -12], [9, -9]];
  for (const p of pts) dr.mark(p[0], p[1]);
  dr.fireRing(-7.5, 0.8, 3);
  dr.fireRing(9.5, 11.5, 3);
  dr.dryingRack(-1.5, 5.6, 2.6);
  dr.dryingRack(12.0, -5.0, 2.2, 0xe0d0b0);
  dr.dryingRack(-6.5, -6.5, 2.0, 0xc89a68);
  dr.pen(5.0, 12.2, 5.4, 3.3);
  dr.supplyPile(-5.0, 13.0, 5);
  dr.supplyPile(-8.5, -1.8, 4);
  dr.workSpot(5.5, 4.5);
  dr.workSpot(-2.5, -6.5);
  dr.rocks(-13.5, -1.5, 4, 0xa89070);
  dr.rocks(14, -8, 4, 0xa89070);
  dr.rocks(2, -4.5, 3, 0xa89070);
  dr.shrubs(-13, 11.5, 4, [0x7a8a48, 0x6a7a3c, 0x8a8a50]);
  dr.shrubs(-2, -10, 3, [0x7a8a48, 0x6a7a3c]);
  dr.fillGaps(-15, 15, -11, 15, [0x7a8a48, 0x6a7a3c, 0x8a8a50, 0x9a8a52], 0xa89070, (x, z) => Math.hypot((x - 6.5) / 1.3, z + 5) < 6.5);

  scatterGroundCover(vb, col, { seed: 1337, half: 18, count: 150, flowers: [0xf0e0a0, 0xe8a8b8], tufts: [0x9a8a52, 0x8a7a46, 0x6a8a48], pebbles: [0x9a8460, 0xb89c70, 0x7a6448] });
  root.add(vb.build());

  // 쉬고 있는 낙타와 양 (기존 위치 유지 + 마을 가축)
  const camel = new Camel(6.5, 4.5, true);
  camel.root.rotation.y = -Math.PI * 0.3;
  const camel2 = new Camel(10.2, 5.2, true);
  camel2.root.rotation.y = Math.PI * 0.6;
  const sheep = new Sheep(-5.0, 3.0);
  root.add(camel.root, camel2.root, sheep.root);
  const flock = [[-12.4, 6.8], [-11.2, 7.4], [-13.0, 8.4], [-11.6, 5.6]];
  for (let i = 0; i < flock.length; i++) root.add(new Sheep(flock[i][0], flock[i][1]).root);

  const anchors: HaranAnchors = {
    entrance: pt(0, -10.2),
    terahTent: pt(-3.2, 7.8),
    terahFront: pt(-3, 5),
    well: pt(-10, -4.5),
    wellFront: pt(-7.6, -3.8),
    tentStakes: [pt(-5.9, 6.9), pt(-0.5, 6.9), pt(-3.2, 9.8)],
    burialHill: pt(HX, HZ),
    grave: pt(GX, GZ),
    cairnSlots,
    stonePile: pt(STONES.x, STONES.z),
  };
  return { root, col, bounds: col.bounds, spawn: { x: 0, z: 3 }, anchors, grave, graveStone };
}
