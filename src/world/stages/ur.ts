import * as THREE from 'three';
import { ridgeMound } from './scenery36';
import { buildFarField, scatterGroundCover, groundVariation, tintColor } from './common';
import { Collision } from '../collision';
import { PAL, PAL_REGION } from '../palette';
import { VoxelBuilder } from '../voxel';
import * as P from '../props';
import { buildZiggurat } from '../props/urProps';
import { buildIdols } from '../props/biblicalProps';
import { LAMPS } from '../../systems/lighting';
import { chapterTimeFor } from '../../game/atmosphere';
import { Actor } from '../../entities/actor';
import { Pigeon, KidGoat, Camel } from '../../entities/animals';
import { Px, TD, ditherPick } from '../textures';
import { fbm, hash2, valueNoise } from '../../core/rng';
import { buildStars, glowPatches, nightGlow, pathOf, pt, type Path, type Pt } from '../props/book1Props';

export interface UrAnimal {
  root: THREE.Group;
  update(dt: number, time: number, playerX: number, playerZ: number): void;
}

export interface UrStage {
  root: THREE.Group;
  col: Collision;
  spawn: { x: number; z: number };
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  idols: {
    smallIdols: THREE.Group[];
    largeIdol: THREE.Group;
    axeMesh: THREE.Group;
    brokenRubble: THREE.Group;
    offeringBowl: THREE.Group;
  };
  rooftopSpot: { x: number; y: number; z: number };
  actors: Actor[];
  animals: UrAnimal[];
  anchors: UrAnchors;
  /**
   * 1권 장별 무대 구성 (docs/BOOK1_SHOTS.md). 같은 우르 무대를 장마다 다른 장소로 쓴다:
   * 3장 공방 안(낮, 지붕 걷음) · 4장 밤 옥상 지붕들 · 5장 부서진 신상의 공방(밤, 지붕 걷음) · 8장 동쪽 밤 골목.
   * 신상 자리·앵커·스폰을 그 장에 맞게 옮기고 새 스폰을 돌려준다 (장 행동을 걸기 전에 부른다).
   */
  applyChapter(book: number, chapter: number): { x: number; z: number };
  /** 동문 남쪽 기둥·성벽 몇 칸을 걷어 낸다 (8장 결과 장면: 문을 나서는 행렬을 비스듬히 잡을 때) */
  setGateCut(cut: boolean): void;
  /** 동문 문틀 (문기둥 둘·열린 문짝·횃불). 자식 'ur_east_gate_post' = 뒤 문기둥과 문짝 (8장 결과 샷의 대상) */
  eastGateFrame?: THREE.Object3D;
  /**
   * 공방 지붕(슬래브·난간·옥상 살림·앞벽 윗부분)을 걷는다/덮는다. 결과 장면이 공방 안을 비스듬히 잡을 때 지붕이 화면을 덮지 않게.
   * 3·5장은 applyChapter 가 걷어 둔다. 장면이 끝나도 되돌릴 필요 없음 (무대는 장마다 새로 지어진다)
   */
  setRoofCut(cut: boolean): void;
  readonly roofCut: boolean;
  /**
   * 4장 밤하늘 배경막 (지붕 동네 북쪽에 세운 별 하늘 — 직교 카메라는 낮은 기울기에서 하늘 대신 먼 땅·안개를 비추므로).
   * k = 0 별 밤하늘 → 1 금빛 (결과 장면의 빛기둥). 4장 구성에서만 보인다
   */
  setSkyGold?(k: number): void;
}

/** 우르 밤거리 (8장 탈출): 동문까지의 길, 두 순찰 경로(왕복 폴리라인), 그늘 숨는 자리 + 공방(3·4·5장) 자리 */
export interface UrAnchors {
  /** 공방 안: 신상 깎는 작업대 앞 (3장 눈 깎기) */
  workbench: Pt;
  /** 선반 앞 — 작은 신상 3개 앞에 서는 자리 (3장 받침 뒤집기) */
  idolShelf: Pt;
  /** 작은 신상 3개가 실제로 놓인 자리 (선반 위, 왼쪽부터) */
  idols: Pt[];
  /** 작은 신상 줄 앞에 서는 자리 (5장 도끼 내려치기) */
  idolRow: Pt;
  /** 큰 신상이 서 있는 자리 (받침) */
  bigIdolPedestal: Pt;
  /** 큰 신상 앞에 서는 자리 (5장 도끼 쥐여 주기) */
  bigIdolFront: Pt;
  /** 밀가루 그릇 받침 곁 (5장 제물) */
  flourBowl: Pt;
  /** 도끼 걸이 앞 (5장) */
  axeRack: Pt;
  /** 공방 문 안쪽 (5장 아침) */
  workshopDoor: Pt;
  /** 가게 앞 손님이 서는 자리 (3장) */
  customerSpot: Pt;
  /**
   * 4장 옥상 자리: 북서쪽 '지붕 동네'(땅 높이에 지은 평지붕들 — 난간으로 둘러싼 데라 집 옥상, 둘레는 이웃 지붕과 어두운 골목 틈).
   * 플레이어는 늘 땅 높이(y=0)라 공방 지붕에는 오를 수 없어, 옥상을 따로 지었다
   */
  rooftop: Pt;
  /** 4장 해·달·별 바라보는 자리 (옥상 서·동·북 가운데) */
  rooftopSun: Pt;
  rooftopMoon: Pt;
  rooftopStar: Pt;
  /** 옥상 테라스 중심 (결과 장면의 빛기둥 자리 = rooftopSpot) */
  rooftopTerrace: Pt;
  /** 탈출 시작점 (공방 앞) */
  streetStart: Pt;
  /** 동문 (성벽 틈) 통과 지점 */
  eastGate: Pt;
  /** 시작 → 동문으로 이어지는 골목길 중심선 */
  streetRoute: Path;
  /** 순찰 경로 A(큰길 왕복)·B(남쪽 골목 순환) — 병사가 이 점들을 오감 */
  patrolA: Path;
  patrolB: Path;
  /** 그림자 숨는 자리 (r 안쪽은 시야에서 가려짐) */
  hideSpots: { x: number; z: number; r: number }[];
}

// ─────────────────────────────────────────────────────────────
// 장별 전용 구역 배치 (docs/BOOK1_SHOTS.md)
// ─────────────────────────────────────────────────────────────
/** 4장 지붕 동네: [x0, x1, z0, z1, 높이] — 높이 0 은 땅에 칠한 평지붕(걸을 수 있음), 그 밖은 한 층 높은 이웃집 지붕(상자) */
const ROOFS: ReadonlyArray<readonly [number, number, number, number, number]> = [
  [-21.0, -13.0, -20.0, -12.0, 0],    // 0 데라 집 옥상 (플레이어)
  [-24.5, -21.6, -23.5, -15.4, 1.2],  // 1 서북
  [-24.5, -21.6, -14.8, -8.6, 0.5],   // 2 서남
  [-21.0, -13.0, -23.5, -20.7, 1.6],  // 3 북 (2층)
  [-12.4, -8.5, -23.5, -16.6, 0.9],   // 4 동북
  [-12.4, -8.5, -16.0, -11.4, 0],     // 5 동 (빨래 널린 이웃 옥상)
  [-21.0, -16.8, -11.3, -8.6, 0.6],   // 6 남서
  [-16.2, -8.5, -10.8, -8.6, 0],      // 7 남동
];
function roofCellAt(x: number, z: number): number {
  for (let k = 0; k < ROOFS.length; k++) { const r = ROOFS[k]; if (x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3]) return k; }
  return -1;
}
const ROOF_C = { x: -17.0, z: -16.0 };

/** 8장 밤 골목: 길 세 갈래 [x0, x1, z0, z1] — 1 서쪽 남북길 · 2 동서길 · 3 동쪽 남북길(큰길로) */
const LANES: ReadonlyArray<readonly [number, number, number, number]> = [
  [6.4, 9.8, -15.9, -4.6],
  [6.4, 22.6, -7.6, -4.6],
  [18.7, 22.6, -7.6, 1.6],
];
function isAlleyLane(x: number, z: number): boolean {
  for (let k = 0; k < LANES.length; k++) { const l = LANES[k]; if (x >= l[0] && x <= l[1] && z >= l[2] && z <= l[3]) return true; }
  return false;
}
function alleyGutter(x: number, z: number): boolean {
  return (Math.abs(x - 8.1) < 0.12 && z < -6.2) || (Math.abs(z + 6.1) < 0.12 && x > 8.0 && x < 20.6) || (Math.abs(x - 20.6) < 0.12 && z > -6.1);
}

const UR_HALF = 40; // 80x80 메인 시가지 고해상도 지면 (TD=16 기준 1280x1280 노아 정통 고해상도 픽셀 지면!)

/** 우르의 고해상도 벽돌길, 사막 모래흙, 오아시스 초목 지면 텍스처 평면 생성 (노아 TD=16 벤치마크) */
function buildUrGround(): THREE.Mesh {
  const N = UR_HALF * 2 * TD; // 1280x1280 노아 정통 고해상도 지면!
  const px = new Px(N, N);
  const toW = (idx: number) => -UR_HALF + (idx + 0.5) / TD;
  const reg = PAL_REGION.MESOPOTAMIA;

  for (let j = 0; j < N; j++) {
    const z = toW(j);
    for (let i = 0; i < N; i++) {
      const x = toW(i);

      // 1. 기본 대지: 메소포타미아 황토와 고운 사막 모래 (노아의 grassColor 기법을 사막 흙에 적용)
      const nBase = fbm(x / 10, z / 10, 301, 2) * 0.45 + valueNoise(i / 16, j / 16, 302) * 0.35 + hash2(i, j, 303) * 0.2;
      let c = ditherPick([reg.ground, 0xd2a874, 0xc49c68, 0xb88e54, 0xa87d46], nBase, i, j, 0.32);

      // 모래알 및 미세 자갈 스펙클
      const hGrit = hash2(i, j, 305);
      if (hGrit < 0.012) c = 0x8a623c;
      else if (hash2(i, j - 1, 305) < 0.012) c = 0xe4cc9c;

      // 2. 동서 대로 (z: 1.5 ~ 6.0, |x| < 26) 및 공방 진입로 (|x| < 2.6, z: -8.0 ~ 1.5)
      const isEastWestRoad = z >= 1.5 && z <= 5.8 && Math.abs(x) < 25.5;
      const isWorkshopPath = Math.abs(x) < 2.5 && z >= -3.2 && z <= 1.5;
      const isRoadArea = isEastWestRoad || isWorkshopPath;

      if (isRoadArea) {
        const roadEdgeDist = isEastWestRoad
          ? Math.min(z - 1.5, 5.8 - z, 25.5 - Math.abs(x))
          : Math.min(x - (-2.5), 2.5 - x, z - (-7.5), 1.5 - z);

        if (roadEdgeDist > 0.08) {
          // 벽돌 패턴 (cellW: 10, cellH: 5 텍셀 = 가로 62cm, 세로 31cm 고대 소성 벽돌)
          const cellW = 10, cellH = 5;
          const row = Math.floor(j / cellH);
          const shiftX = (row % 2) * (cellW / 2);
          const col = Math.floor((i + shiftX) / cellW);
          const li = (i + shiftX) % cellW;
          const lj = j % cellH;

          // 벽돌 틈새 줄눈
          if (li === 0 || lj === 0) {
            c = hash2(i, j, 411) < 0.2 ? 0x6e4828 : 0x845a34;
          } else {
            // 벽돌 색상 변량 (가마에서 구워진 벽돌마다 다른 황토/테라코타 톤)
            const brickTones = [0xb87c4a, 0xae7244, 0xc68a56, 0xa2683c];
            const tone = brickTones[Math.floor(hash2(col, row, 412) * brickTones.length)];
            // 입체감 베벨 (상/좌측 밝음, 하/우측 어두움)
            if (li === 1 || lj === 1) c = 0xd49a68;
            else if (li === cellW - 1 || lj === cellH - 1) c = 0x86502a;
            else {
              const nBrick = valueNoise(i / 2, j / 2, 413);
              c = nBrick > 0.65 ? 0xc28652 : tone;
            }
            if (hash2(i, j, 414) < 0.025) c = 0x764220; // 흠집
          }

          // 도로 가장자리 풍화 마모
          if (roadEdgeDist < 0.35 && hash2(i, j, 415) < (0.35 - roadEdgeDist) * 2.2) {
            c = ditherPick([reg.ground, 0xb88e54, 0x8a623c], hash2(i, j, 416), i, j);
          }
        }
      }

      // 3. 서쪽 우물 광장 (x: -12.0, z: 3.5): 방사형 포석 + 오아시스 초목
      const dWell = Math.hypot(x - (-12.0), z - 3.5);
      if (dWell < 5.4) {
        if (dWell < 2.6) {
          // 우물 바로 주변: 젖은 판석 및 물기 머금은 바닥
          const cellP = 8;
          const cxP = Math.floor(i / cellP), cyP = Math.floor(j / cellP);
          const liP = i % cellP, ljP = j % cellP;
          if (liP === 0 || ljP === 0) {
            c = 0x4a3a2a; // 젖은 흙 줄눈
          } else {
            const stoneTones = [0x9a9484, 0xa8a090, 0x8c8676, 0xb2aa98];
            c = stoneTones[Math.floor(hash2(cxP, cyP, 511) * 4)];
            if (liP === 1 || ljP === 1) c = 0xc0b8a4;
            if (hash2(i, j, 512) < 0.08) c = PAL.water[0]; // 튄 물방울
          }
        } else {
          // 우물 바깥 잔디 및 대추야자 잎 그늘 (노아의 grassColor)
          const nGrass = fbm(x * 2, z * 2, 521, 2);
          if (nGrass > 0.40) {
            c = ditherPick([PAL.grass[2], PAL.grass[3], PAL.dryGrass[1], reg.ground], nGrass, i, j, 0.4);
            if (hash2(i, j, 523) < 0.02) c = PAL.grass[4]; // 풀싹
          }
        }
      }

      // 4. 남쪽 장터 (x: -2 ~ 12, z: 8.5 ~ 13.5): 단단히 다져진 마당 + 짚과 향신료 흔적
      if (x >= -3.5 && x <= 13.5 && z >= 8.2 && z <= 13.5) {
        const nMarket = fbm(x * 1.5, z * 1.5, 601, 2);
        if (nMarket > 0.48) {
          c = ditherPick([0xc29462, 0xd4a872, 0xaf7e4e, 0x9e6e40], nMarket, i, j, 0.35);
          if (hash2(i, j, 603) < 0.03) c = PAL.straw[1]; // 흩뿌려진 짚
          if (hash2(i, j, 604) < 0.015) c = 0xa43828; // 석류/향신료 얼룩
        }
      }

      // 5. 공방 안 바닥 (3·5장): 회반죽 바닥 타일 + 가운데 갈대 깔개 + 작업대 둘레 점토 부스러기
      if (Math.abs(x) < 5.45 && z > -10.0 && z < -3.55) {
        const tI = Math.floor((x + 6) / 0.75), tJ = Math.floor((z + 11) / 0.75);
        const edge = Math.min(((x + 6) % 0.75), ((z + 11) % 0.75));
        c = edge < 0.05 ? 0x6e5236 : ditherPick([0xa8885e, 0x9c7c54, 0xb0906a], hash2(tI, tJ, 701) * 0.7 + hash2(i, j, 702) * 0.3, i, j, 0.25);
        if (x > -0.6 && x < 3.4 && z > -7.0 && z < -4.6) c = (Math.floor(i / 3) + Math.floor(j / 3)) % 2 ? 0xc8a860 : 0xb89650; // 갈대 깔개
        if (Math.hypot(x + 3.0, z + 7.7) < 1.9 && hash2(i, j, 703) < 0.18) c = 0x8a6a48; // 깎아 낸 점토 부스러기
      }
      // 6. 북서쪽 지붕 동네 (4장): 평지붕 회반죽 + 지붕 사이 어두운 골목 틈
      if (x > -24.5 && x < -8.5 && z > -23.5 && z < -8.6) {
        const r = roofCellAt(x, z);
        if (r < 0) c = ditherPick([0x2a1e16, 0x34261a, 0x221810], hash2(i, j, 711), i, j); // 지붕 사이 틈 (아래 골목의 그늘)
        else {
          const n = fbm(x / 3, z / 3, 712 + r, 2) * 0.6 + hash2(i, j, 713) * 0.4;
          c = ditherPick([0xc8a878, 0xbe9c6c, 0xd2b486, 0xb09062], n, i, j, 0.3);
          if (valueNoise(x * 1.7, z * 1.7, 714 + r) > 0.82) c = 0xa08058; // 덧바른 자국
          if (hash2(i, j, 715) < 0.01) c = 0x8a6c4a;
        }
      }
      // 7. 동쪽 밤 골목 (8장): 다져진 흙길 + 가운데 낮은 배수 골
      if (isAlleyLane(x, z)) {
        c = ditherPick([0x8c6c48, 0x7e6040, 0x947452, 0x86664a], fbm(x * 1.2, z * 1.2, 721, 2) * 0.6 + hash2(i, j, 722) * 0.4, i, j, 0.35);
        if (alleyGutter(x, z)) c = hash2(i, j, 723) < 0.5 ? 0x5a4430 : 0x644a34;
        if (hash2(i, j, 724) < 0.015) c = 0xa88a60;
      }

      px.set(i, j, groundVariation(c, x, z, 3, 0.8));
    }
  }

  const tex = px.toTexture();
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(UR_HALF * 2, UR_HALF * 2),
    new THREE.MeshLambertMaterial({ map: tex }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.01;
  mesh.receiveShadow = true;
  return mesh;
}

/** 밤하늘 별 (카메라를 눕힌 장면용, 낮에는 StageManager 가 숨김) */
function buildSky(root: THREE.Group): void { root.add(buildStars(180, 110, 21)); }

/** 동문 문기둥 자리 (x = 성벽 안쪽 면, z = 틈의 북·남 끝) */
const GATE_POST_X = 29.6;
const GATE_POST_Z = [0.1, 5.9];

/**
 * 동문 문틀: 문기둥 둘(높이 3.6 + 청동 갓) · 북쪽 기둥에 달려 활짝 열린 문짝 · 기둥 위 횃불 바구니.
 * 돌려주는 묶음의 이름은 'ur_east_gate' — 그 안의 'ur_east_gate_post' 가 뒤(북쪽) 문기둥·문짝 (8장 결과 샷의 대상)
 */
function buildEastGateFrame(): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'ur_east_gate';
  const brick = tintColor(UR_BRICK, 1.05);
  for (const gz of GATE_POST_Z) {
    const g = new VoxelBuilder(gz < 1 ? 781 : 784, false);
    g.box(GATE_POST_X, 0, gz, 0.7, 3.6, 0.7, brick, { tex: 'brick' });
    g.box(GATE_POST_X, 3.6, gz, 0.9, 0.16, 0.9, 0xb88628, { tex: 'metal' });
    // 횃불 바구니: 쇠 바구니 + 불꽃 (밤에 등불 풀이 켜진다)
    g.box(GATE_POST_X, 3.76, gz, 0.5, 0.22, 0.5, 0x2a1a10, { tex: 'metal' });
    g.box(GATE_POST_X, 3.98, gz, 0.36, 0.3, 0.36, 0xff8a24, { tex: 'flame', jitter: 0, ao: false });
    g.box(GATE_POST_X, 4.28, gz, 0.18, 0.2, 0.18, 0xffd060, { tex: 'flame', jitter: 0, ao: false });
    // 기둥 띠 (청유리)
    g.box(GATE_POST_X, 2.6, gz, 0.74, 0.16, 0.74, LAPIS, { tex: 'stone' });
    if (gz < 1) {
      // 북쪽 기둥에 달린 문짝: 서쪽(성 안)으로 활짝 열려 남쪽을 본다 — 판자·청동 띠·징
      const lz = gz + 0.05;
      g.box(GATE_POST_X - 1.05, 0.05, lz, 1.5, 3.1, 0.14, 0x5a3a20, { tex: 'wood' });
      for (const y of [0.5, 1.6, 2.7]) g.box(GATE_POST_X - 1.05, y, lz + 0.08, 1.52, 0.12, 0.04, 0xb88628, { tex: 'metal' });
      for (let k = 0; k < 3; k++) for (const y of [0.95, 2.15]) g.box(GATE_POST_X - 1.55 + k * 0.5, y, lz + 0.1, 0.08, 0.08, 0.04, 0xd8b050, { tex: 'metal', jitter: 0 });
    }
    const part = g.build();
    part.name = gz < 1 ? 'ur_east_gate_post' : 'ur_east_gate_front';
    grp.add(part);
  }
  return grp;
}

/** 동문 밖 사막 땅 + 동쪽으로 뻗은 길 (원경을 비운 자리 x 34.6~48, z -6~12) */
function buildEastGateRoad(): THREE.Group {
  const g = new VoxelBuilder(782, false);
  for (let x = 34.6; x < 48; x += 1.7) {
    for (let z = -6; z < 12; z += 1.7) {
      const h = hash2(Math.round(x * 3), Math.round(z * 3), 783);
      const road = Math.abs(z - 3.0) < 1.3 + Math.sin(x * 0.4) * 0.3;
      g.box(x + 0.85, -0.02, z + 0.85, 1.7, 0.02, 1.7, road ? (h < 0.5 ? 0xb89262 : 0xa88456) : (h < 0.5 ? 0xc8a66a : 0xbc9a60), { tex: road ? 'stone' : 'dune', ao: false, jitter: 0.04 });
    }
  }
  // 길섶 마른 덤불·돌
  for (let k = 0; k < 9; k++) {
    const x = 35.5 + k * 1.4, z = 3.0 + (k % 2 ? 2.2 : -2.0) + hash2(k, 3, 785) * 0.6;
    g.box(x, 0, z, 0.36, 0.22 + hash2(k, 5, 787) * 0.2, 0.3, k % 3 ? 0x8a7650 : 0x6a7040, { tex: 'stone' });
  }
  const grp = g.build(false, true);
  grp.name = 'ur_east_road';
  return grp;
}

function buildGateTrim(b: VoxelBuilder): void {
  // 문턱 포석 (문 안쪽 길이 성벽 너머로 이어지게)
  for (let k = 0; k < 8; k++) b.box(28.5 + k * 0.95, 0, 3.0, 0.9, 0.04, 2.6 - (k % 2) * 0.3, k % 2 ? 0xb08a5c : 0xa07c52, { tex: 'stone', ao: false });
}

const UR_BRICK = PAL_REGION.MESOPOTAMIA.brick;
const GOLD = 0xd4af37;
const LAPIS = 0x2c4c9a;

/** 진열용 신상 하나 (선반 위, 얼굴이 카메라 쪽 +z). 흰자·검은 눈동자로 멀리서도 '신상'으로 읽히게 */
function shelfIdol(b: VoxelBuilder, x: number, y: number, z: number, s: number, body: number, head: number, crown: number, kind: number): void {
  const bw = 0.34 * s, bh = 0.42 * s, hw = 0.26 * s, hh = 0.24 * s;
  b.box(x, y, z, bw + 0.06 * s, 0.06 * s, bw * 0.9, 0x5a3b22, { tex: 'wood', ao: false }); // 받침
  b.box(x, y + 0.06 * s, z, bw, bh, bw * 0.75, body, { tex: kind === 2 ? 'stone' : kind === 1 ? 'metal' : 'wood', ao: false });
  b.box(x, y + 0.06 * s + bh, z, hw, hh, hw * 0.9, head, { tex: 'plain', ao: false });
  // 크게 뜬 눈 (수메르 기도상처럼)
  const ey = y + 0.06 * s + bh + hh * 0.45, ez = z + hw * 0.46;
  for (const sx of [-1, 1]) {
    b.box(x + sx * hw * 0.24, ey, ez, hw * 0.3, hh * 0.3, 0.02, 0xf4ecd8, { tex: 'plain', jitter: 0, ao: false });
    b.box(x + sx * hw * 0.24, ey + hh * 0.04, ez + 0.012, hw * 0.13, hh * 0.18, 0.02, 0x141008, { tex: 'plain', jitter: 0, ao: false });
  }
  if (kind === 0) b.box(x, y + 0.06 * s + bh + hh, z, hw * 1.25, 0.08 * s, hw, crown, { tex: 'plain', ao: false }); // 납작 관
  else if (kind === 1) { b.box(x, y + 0.06 * s + bh + hh, z, hw * 1.7, 0.06 * s, 0.06 * s, crown, { tex: 'metal', ao: false }); } // 뿔
  else b.box(x, y + 0.06 * s + bh + hh, z, hw * 0.6, 0.14 * s, hw * 0.6, crown, { tex: 'plain', ao: false }); // 높은 관
  b.box(x, y + 0.06 * s + bh * 0.55, z + bw * 0.38, bw * 0.8, 0.05 * s, 0.02, crown, { tex: 'plain', jitter: 0, ao: false }); // 허리띠
}

/** 쓰러진·목이 부러진 신상 (5장 뒤·8장) */
function brokenShelfIdol(b: VoxelBuilder, x: number, y: number, z: number, s: number, body: number, head: number, seed: number): void {
  b.box(x, y, z, 0.4 * s, 0.06 * s, 0.32 * s, 0x5a3b22, { tex: 'wood', ao: false });
  b.at(x, y + 0.06 * s, z, hash2(seed, 1, 731) * 0.8 - 0.4, () => b.box(0, 0, 0, 0.42 * s, 0.3 * s, 0.26 * s, body, { tex: 'stone', ao: false }), 0, Math.PI / 2 * (hash2(seed, 2, 731) > 0.5 ? 1 : -1) * 0.92);
  b.box(x + (hash2(seed, 3, 731) - 0.5) * 0.4 * s, y + 0.02, z + 0.12 * s, 0.24 * s, 0.22 * s, 0.22 * s, head, { tex: 'plain', ao: false });
}

/** 작은 신상 넷째·다섯째 (3장 완성품 / 5장 도끼에 깨지는 다섯) */
function extraIdol(kind: number): THREE.Group {
  const b = new VoxelBuilder(90 + kind, false);
  if (kind === 0) { // 금칠한 수호신 (청금석 눈)
    b.box(0, 0, 0, 0.38, 0.52, 0.32, 0xb08a3a, { tex: 'metal' });
    b.box(0, 0.52, 0, 0.28, 0.3, 0.28, GOLD);
    b.box(0, 0.82, 0, 0.34, 0.08, 0.3, LAPIS);
    for (const sx of [-0.07, 0.07]) b.box(sx, 0.64, 0.145, 0.07, 0.07, 0.02, LAPIS, { jitter: 0 });
  } else { // 붉은 진흙 여신
    b.box(0, 0, 0, 0.42, 0.48, 0.34, 0xa4482c, { tex: 'soil' });
    b.box(0, 0.48, 0, 0.3, 0.3, 0.28, 0xb85a38, { tex: 'soil' });
    b.box(0, 0.78, 0, 0.16, 0.16, 0.16, 0xe8d8b0);
    for (const sx of [-0.07, 0.07]) b.box(sx, 0.6, 0.145, 0.07, 0.07, 0.02, 0x141008, { jitter: 0 });
  }
  return b.build();
}

/** 깨진 신상 조각 (5장: 신상이 깨진 자리마다 드러난다) */
function idolDebris(seed: number): THREE.Group {
  const b = new VoxelBuilder(140 + seed, false);
  const tones = [0x6e4a2e, 0x8c7853, PAL.stone[2], 0xb08a3a, 0xa4482c];
  const tone = tones[seed % tones.length];
  for (let k = 0; k < 6; k++) {
    const a = hash2(seed, k, 741) * Math.PI * 2, r = 0.15 + hash2(seed, k, 742) * 0.55;
    b.box(Math.cos(a) * r, 0, Math.sin(a) * r, 0.1 + hash2(seed, k, 743) * 0.14, 0.06 + hash2(seed, k, 744) * 0.08, 0.1 + hash2(seed, k, 745) * 0.12, k % 2 ? tone : tintColor(tone, 0.8), { tex: 'stone', ao: false });
  }
  b.box(0.32, 0, 0.18, 0.26, 0.24, 0.24, tintColor(tone, 1.15), { tex: 'plain', ao: false }); // 떨어진 머리
  b.box(0.32, 0.12, 0.31, 0.06, 0.05, 0.01, 0x141008, { jitter: 0, ao: false });
  b.box(-0.2, 0, -0.1, 0.36, 0.2, 0.28, tone, { tex: 'stone', ao: false }); // 몸통 밑동
  return b.build();
}

/** 8장 골목의 집: 흙벽돌 상자 + 지붕 테 + 길 쪽 문·창 + (선택) 벽 등잔 */
function alleyHouse(b: VoxelBuilder, col: Collision, x0: number, x1: number, z0: number, z1: number, h: number, seed: number, doors: ReadonlyArray<readonly [number, number, 'n' | 's' | 'e' | 'w']> = []): void {
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const plaster = hash2(seed, 1, 751) > 0.45;
  const wall = plaster ? ditherPick([0xa8845a, 0x9c7a52, 0xb08c62], hash2(seed, 2, 751), seed, 1) : tintColor(UR_BRICK, 0.82 + hash2(seed, 3, 751) * 0.2);
  b.box(cx, 0, cz, w, h, d, wall, { tex: plaster ? 'plaster' : 'brick', jitter: 0.03 });
  b.box(cx, h, cz, w + 0.08, 0.1, d + 0.08, 0xb8986c, { tex: 'mudRoof', ao: false });
  // 지붕 테 (위에서 내려다보면 지붕마다 테두리가 보여 집 단위로 읽힌다)
  b.box(cx, h + 0.1, z0 + 0.06, w, 0.22, 0.12, tintColor(wall, 0.9), { tex: 'brick', ao: false });
  b.box(x0 + 0.06, h + 0.1, cz, 0.12, 0.22, d, tintColor(wall, 0.9), { tex: 'brick', ao: false });
  b.box(x1 - 0.06, h + 0.1, cz, 0.12, 0.22, d, tintColor(wall, 0.9), { tex: 'brick', ao: false });
  b.box(cx, h + 0.1, z1 - 0.06, w, 0.22, 0.12, tintColor(wall, 0.9), { tex: 'brick', ao: false });
  // 지붕 위 살림 한두 개
  if (hash2(seed, 4, 751) > 0.4) b.box(cx + (hash2(seed, 5, 751) - 0.5) * w * 0.5, h + 0.1, cz, 0.9, 0.04, 0.7, 0xc8a860, { tex: 'reed', ao: false });
  if (hash2(seed, 6, 751) > 0.5) b.box(x0 + 0.5, h + 0.1, z0 + 0.5, 0.34, 0.42, 0.34, PAL.clay[2], { tex: 'soil', ao: false });
  for (const [px, pz, side] of doors) {
    const along = side === 'n' || side === 's';
    const fx = along ? px : side === 'e' ? x1 + 0.03 : x0 - 0.03;
    const fz = along ? (side === 's' ? z1 + 0.03 : z0 - 0.03) : pz;
    b.box(fx, 0, fz, along ? 0.8 : 0.08, 1.7, along ? 0.08 : 0.8, 0x24180f, { tex: 'wood', ao: false });
    b.box(fx, 1.7, fz, along ? 1.0 : 0.1, 0.14, along ? 0.1 : 1.0, 0x5a3b22, { tex: 'wood', ao: false }); // 문 인방
  }
  col.addBox(cx, cz, w, d);
}

export function buildUrStage(): UrStage {
  const root = new THREE.Group();
  const col = new Collision();
  col.bounds = { minX: -UR_HALF + 4, maxX: UR_HALF - 4, minZ: -UR_HALF + 4, maxZ: UR_HALF - 4 };

  const b = new VoxelBuilder(777, false);
  /** 공방 지붕 묶음 (3·5장·결과 장면에서 걷는다) */
  const rb = new VoxelBuilder(778, false);
  const reg = PAL_REGION.MESOPOTAMIA;

  // 1. 대형 지면 텍스처 평면 + 광활한 사막 지평선 바닥 (원경 컷신에서도 단색 틈새 완전 차단)
  const horizonGeo = new THREE.PlaneGeometry(360, 360);
  const horizonMat = new THREE.MeshLambertMaterial({ color: reg.ground });
  const horizonMesh = new THREE.Mesh(horizonGeo, horizonMat);
  horizonMesh.rotation.x = -Math.PI / 2;
  horizonMesh.position.y = -0.05;
  horizonMesh.receiveShadow = true;
  root.add(horizonMesh);
  root.add(buildUrGround());

  // ─────────────────────────────────────────────────────────────
  // 2. 외곽을 감싸는 메소포타미아 계단식 점토 언덕과 사구 (바깥이 뚝 끊기지 않게 둘러쌈!)
  // ─────────────────────────────────────────────────────────────
  // 북쪽 외곽 고원 (z: -26 ~ -44). 북서쪽은 지구라트 자리라 벽돌 단을 비운다
  for (let x = -44; x <= 44; x += 1.6) {
    const h1 = 2.0 + Math.sin(x * 0.2) * 0.8 + Math.sin(x * 0.9) * 0.15; // 잔물결로 계단 느낌을 줄인다
    ridgeMound(b, x, -28, 1.8, 8.0, h1, reg.ground, 0xb89258, 'dune');
    if (x < -27) continue;
    const h2 = 4.2 + Math.cos(x * 0.15) * 1.2;
    b.box(x, 0, -36, 3.4, h2, 9.0, 0x8a5e38, { tex: 'brick', jitter: 0.05 });
  }

  // 남·서쪽 원경은 블록 능선 대신 다른 무대와 같은 부드러운 사구 원경으로 (줄무늬 띠가 화면 아래를 덮지 않게)
  // 동쪽은 성벽(x 29.5~34.5)까지가 성 안 — 원경 능선이 성 안 길(8장 회랑·동문 앞)을 덮어 사람이 묻혔다. 성 안과 동문 밖 길은 비운다
  buildFarField(root, 24, {
    seed: 11, pal: [reg.ground, 0xb89258, 0xc8a66a, 0xa88450], tex: 'dune', accents: [0x8a7650], depth: 40, haze: 0xd0b890,
    keepOut: [[23.0, 34.6, -23.0, 23.0], [34.6, 44.0, -1.2, 7.2]],
  });

  // 동쪽 고대 도시 성벽 라인 (x: 28 ~ 38)
  // 동문: z -0.5 ~ 6.5 (중심 3.0) 는 성벽을 비워 문을 낸다 (문 앞뒤 기둥과 횃불, 가로보 없음 — 카메라 시야 유지)
  // 문 남쪽(카메라 쪽) 기둥과 성벽 몇 칸은 따로 묶는다: 8장 결과 장면이 동문을 비스듬히 잡을 때 걷어 내야
  // 문을 나서는 행렬이 6 m 기둥 뒤에 숨지 않는다 (setGateCut)
  const gb = new VoxelBuilder(779, false);
  for (let z = -24; z <= 24; z += 3.6) {
    if (z > 0.5 && z < 6) continue;
    (z > 6 ? gb : b).box(32, 0, z, 5.0, 5.0, 3.8, reg.brick, { tex: 'brick', jitter: 0.03 });
  }
  for (const gz of [-0.9, 7.0]) {
    const tb = gz > 1 ? gb : b;
    tb.box(32, 0, gz, 5.0, 6.2, 1.4, tintColor(reg.brick, 1.1), { tex: 'brick' });
    tb.box(30.0, 6.2, gz, 1.2, 0.3, 1.8, 0xd8b050, { tex: 'metal' });
    P.torchPost(b, col, 29.0, gz + (gz < 1 ? 1.4 : -1.4));
  }
  const gateSouthG = gb.build();
  root.add(gateSouthG);
  // (걷어 낸 동안에는 문틀의 앞 문기둥이 문을 읽히게 한다 — 예전의 낮은 밑동은 행렬의 다리를 가려 뺐다)
  buildGateTrim(b);
  // 문틀: 성벽 틈 안쪽(서쪽 면)의 문기둥 둘 + 활짝 열린 뒤쪽 문짝 + 기둥 위 횃불 바구니 (8장 결과: 행렬이 이 문틀 사이로 나간다).
  // 남쪽에서 보면 뒤 문기둥·열린 문짝이 행렬의 배경이 되고, 앞 문기둥은 가는 기둥 하나라 행렬을 가리지 않는다
  const gateFrame = buildEastGateFrame();
  root.add(gateFrame);
  for (const gz of GATE_POST_Z) { LAMPS.push({ x: GATE_POST_X, y: 3.9, z: gz, kind: 'torch' }); col.addBox(GATE_POST_X, gz, 0.7, 0.7); }
  // 동문 밖 길: 성벽 너머 원경을 비워 둔 자리(keepOut)에 사막 땅과 길을 깐다 — 문을 나서는 행렬 뒤가 빈 공간이 아니게
  root.add(buildEastGateRoad());

  // ─────────────────────────────────────────────────────────────
  // 3. 데라의 우상 공방 (북쪽 중앙: x 0, z -7). 3·5장은 지붕을 걷어 안을 비스듬히 내려다본다
  // ─────────────────────────────────────────────────────────────
  const WX = 0, WZ = -7;
  b.box(WX, 0, WZ - 3.4, 12.4, 3.4, 0.8, reg.brick, { tex: 'brick' });
  col.addBox(WX, WZ - 3.4, 12.5, 0.9);
  b.box(WX - 5.8, 0, WZ, 0.8, 3.4, 7.0, reg.brick, { tex: 'brick' });
  col.addBox(WX - 5.8, WZ, 0.9, 7.1);
  b.box(WX + 5.8, 0, WZ, 0.8, 3.4, 7.0, reg.brick, { tex: 'brick' });
  col.addBox(WX + 5.8, WZ, 0.9, 7.1);
  // 앞벽 두 덩이: 아랫부분(1.3)은 늘, 윗부분은 지붕 묶음 (걷으면 낮은 담 너머로 공방 안이 보인다)
  for (const sx of [-1, 1]) {
    b.box(WX + sx * 4.2, 0, WZ + 3.4, 3.2, 1.3, 0.8, reg.brick, { tex: 'brick' });
    b.box(WX + sx * 4.2, 1.3, WZ + 3.4, 3.3, 0.12, 0.9, 0x8a5e38, { tex: 'brick', ao: false });
    rb.box(WX + sx * 4.2, 1.42, WZ + 3.4, 3.2, 1.98, 0.8, reg.brick, { tex: 'brick' });
    col.addBox(WX + sx * 4.2, WZ + 3.4, 3.3, 0.9);
  }
  rb.box(WX, 2.8, WZ + 3.4, 5.4, 0.6, 0.85, 0x4a3222, { tex: 'brick' });

  // 공방 전면 직물 차양막 (줄무늬 샤프란) — 3장 낮 가게 앞
  // (지붕 묶음: 3·5장 공방 안을 비스듬히 볼 때 차양이 바닥을 가리지 않게 같이 걷는다. 기둥은 낮게 남긴다)
  rb.box(WX, 3.0, WZ + 4.8, 5.8, 0.1, 2.0, 0xd4a040, { tex: 'stripeSaffron' });
  rb.box(WX - 2.8, 1.2, WZ + 5.7, 0.15, 1.8, 0.15, PAL.wood[3], { tex: 'wood' });
  rb.box(WX + 2.8, 1.2, WZ + 5.7, 0.15, 1.8, 0.15, PAL.wood[3], { tex: 'wood' });
  b.box(WX - 2.8, 0, WZ + 5.7, 0.15, 1.2, 0.15, PAL.wood[3], { tex: 'wood' });
  b.box(WX + 2.8, 0, WZ + 5.7, 0.15, 1.2, 0.15, PAL.wood[3], { tex: 'wood' });
  col.addBox(WX - 2.8, WZ + 5.7, 0.3, 0.3);
  col.addBox(WX + 2.8, WZ + 5.7, 0.3, 0.3);

  // 공방 평지붕·난간·옥상 살림 (지붕 묶음)
  rb.box(WX, 3.4, WZ, 12.0, 0.3, 7.2, 0xd6b894, { tex: 'mudRoof' });
  rb.box(WX, 3.7, WZ - 3.4, 12.4, 0.35, 0.3, reg.brick, { tex: 'brick' });
  rb.box(WX - 5.8, 3.7, WZ, 0.3, 0.35, 7.0, reg.brick, { tex: 'brick' });
  rb.box(WX + 5.8, 3.7, WZ, 0.3, 0.35, 7.0, reg.brick, { tex: 'brick' });
  rb.box(WX, 3.7, WZ + 3.4, 12.4, 0.35, 0.3, reg.brick, { tex: 'brick' });
  rb.box(WX + 2.4, 3.7, WZ - 1.0, 2.2, 0.04, 2.2, 0xd8c28a, { tex: 'reed' });
  rb.box(WX - 3.0, 3.7, WZ + 1.2, 0.34, 0.5, 0.34, 0xa8693c, { tex: 'plain' });
  rb.box(WX - 2.5, 3.7, WZ + 1.35, 0.28, 0.38, 0.28, 0xb87848, { tex: 'plain' });

  // 옥상 계단 (공방 서쪽 바깥)
  for (let s = 0; s < 10; s++) {
    const sy = s * 0.34;
    const sz = WZ + 3.0 - s * 0.65;
    b.box(WX - 6.8, sy, sz, 1.2, 0.34, 0.68, 0x6e4830, { tex: 'stone' });
    col.addBox(WX - 6.8, sz, 1.3, 0.7);
  }

  LAMPS.push({ x: WX, y: 2.2, z: WZ, kind: 'torch' });

  // ── 공방 안 (3장 낮 · 5장 밤) ──
  // 뒷벽 서쪽: 3단 신상 선반 — 3장의 대표 소품 (진열 신상 아홉, 얼굴이 카메라 쪽)
  const SHX = WX - 3.2, SHZ = WZ - 2.75;
  b.box(SHX, 0, SHZ - 0.12, 3.8, 2.9, 0.12, 0xc8a878, { tex: 'plaster' }); // 뒤판 (밝은 회벽 — 신상 윤곽이 서게)
  for (const sx of [-1.85, 1.85]) b.box(SHX + sx, 0, SHZ, 0.14, 2.9, 0.6, PAL.wood[2], { tex: 'wood' });
  const tiers = [0.5, 1.3, 2.1];
  for (const ty of tiers) b.box(SHX, ty - 0.06, SHZ, 3.7, 0.08, 0.6, PAL.wood[3], { tex: 'wood', ao: false });
  b.box(SHX, 2.9, SHZ, 3.9, 0.1, 0.66, PAL.wood[2], { tex: 'wood', ao: false });
  col.addBox(SHX, SHZ, 3.9, 0.7);
  const shelfWhole = new VoxelBuilder(779, false);
  const shelfBroken = new VoxelBuilder(780, false);
  const bodyTones = [0x6e4a2e, 0x8c7853, 0x8a8478, 0xb08a3a, 0xa4482c, 0x5a6a8a];
  const headTones = [0x7a5a3a, 0xa38c62, 0x9a948a, GOLD, 0xb85a38, 0xd8c8a8];
  for (let t = 0; t < 3; t++) for (let k = 0; k < 3; k++) {
    const n = t * 3 + k, s = 1.55 - t * 0.1;
    const ix = SHX - 1.2 + k * 1.2, iy = tiers[t] - 0.02, iz = SHZ + 0.02;
    shelfIdol(shelfWhole, ix, iy, iz, s, bodyTones[n % 6], headTones[(n + 2) % 6], n % 2 ? GOLD : LAPIS, n % 3);
    brokenShelfIdol(shelfBroken, ix, iy, iz, s, bodyTones[n % 6], headTones[(n + 2) % 6], n);
  }
  const shelfWholeG = shelfWhole.build();
  const shelfBrokenG = shelfBroken.build();
  shelfBrokenG.visible = false;
  root.add(shelfWholeG, shelfBrokenG);

  // 작업대 (3장 눈 깎기): 신상 셋을 올려 두고 깎는다
  const BNX = WX - 3.0, BNZ = WZ - 0.7;
  b.box(BNX, 0, BNZ, 2.9, 0.85, 1.0, PAL.wood[2], { tex: 'wood' });
  b.box(BNX, 0.85, BNZ, 3.0, 0.06, 1.08, PAL.wood[3], { tex: 'wood', ao: false });
  col.addBox(BNX, BNZ, 3.0, 1.1);
  b.box(BNX + 1.25, 0.91, BNZ + 0.25, 0.1, 0.08, 0.35, PAL.wood[4]);           // 망치 자루
  b.box(BNX + 1.25, 0.91, BNZ + 0.05, 0.22, 0.12, 0.12, 0x7a8288, { tex: 'metal' });
  b.box(BNX - 1.25, 0.91, BNZ + 0.3, 0.05, 0.06, 0.3, 0x9aa2aa, { tex: 'metal' }); // 끌
  b.box(BNX - 1.2, 0.91, BNZ - 0.25, 0.35, 0.18, 0.35, 0x9c7a52, { tex: 'soil' });  // 점토 덩어리
  // 바닥 점토 반죽통
  b.box(WX - 4.8, 0, WZ + 1.4, 0.9, 0.5, 0.9, 0x5a3b22, { tex: 'wood' });
  b.box(WX - 4.8, 0.3, WZ + 1.4, 0.76, 0.2, 0.76, 0x8a6242, { tex: 'soil' });
  col.addBox(WX - 4.8, WZ + 1.4, 1.0, 1.0);

  // 큰 신상 자리 (가운데 뒤) + 신상 다섯이 둘러서는 낮은 받침 + 제물 놓는 단
  const BIX = WX + 1.4, BIZ = WZ - 2.2;
  const ARC = 1.3;
  const arcPt = (k: number): Pt => { const a = (k - 2) * (33 * Math.PI / 180); return pt(BIX + Math.sin(a) * ARC, BIZ + Math.cos(a) * ARC); };
  for (let k = 0; k < 5; k++) { const p = arcPt(k); b.box(p.x, 0, p.z, 0.5, 0.28, 0.46, k % 2 ? 0x8a6a4a : 0x7a5a3e, { tex: 'brick', ao: false }); }
  b.box(BIX, 0, BIZ + 1.85, 0.9, 0.4, 0.5, 0x8a5e38, { tex: 'brick' }); // 제물 단
  b.box(BIX, 0.4, BIZ + 1.85, 0.96, 0.05, 0.56, 0xb08a5c, { tex: 'stone', ao: false });

  // 동쪽: 제물 탁자 (5장 밀가루 그릇) + 도끼·연장 걸이 + 작은 가마
  const OTX = WX + 3.9, OTZ = WZ - 1.6;
  b.box(OTX, 0, OTZ, 1.4, 0.8, 0.8, PAL.wood[1], { tex: 'wood' });
  b.box(OTX, 0.8, OTZ, 1.5, 0.05, 0.9, 0xa8723c, { tex: 'wool', ao: false }); // 탁자보
  col.addBox(OTX, OTZ, 1.5, 0.9);
  const AXX = WX + 5.05, AXZ = WZ + 1.6;
  b.box(AXX, 0, AXZ, 0.35, 1.5, 1.3, PAL.wood[3], { tex: 'wood' });
  b.box(AXX - 0.22, 0.9, AXZ - 0.3, 0.06, 0.06, 0.7, PAL.wood[4]);
  b.box(AXX - 0.24, 1.2, AXZ - 0.4, 0.06, 0.3, 0.06, 0x8a9298, { tex: 'metal' });
  b.box(AXX - 0.24, 1.2, AXZ + 0.2, 0.06, 0.24, 0.06, 0x8a9298, { tex: 'metal' });
  col.addBox(AXX, AXZ, 0.45, 1.4);
  b.box(WX + 4.4, 0, WZ - 2.75, 1.3, 1.2, 1.0, 0x7a4a2c, { tex: 'brick' }); // 신상 굽는 작은 가마
  b.box(WX + 4.4, 0.3, WZ - 2.23, 0.5, 0.4, 0.04, 0x2a1408, { ao: false });
  b.box(WX + 4.4, 0.32, WZ - 2.21, 0.36, 0.24, 0.03, 0xd8601c, { tex: 'flame', jitter: 0, ao: false });
  col.addBox(WX + 4.4, WZ - 2.75, 1.4, 1.0);
  // 가게 앞 판매대 (3장 손님)
  b.box(WX - 2.0, 0, WZ + 2.7, 1.6, 0.8, 0.6, PAL.wood[1], { tex: 'wood' });
  b.box(WX - 2.0, 0.8, WZ + 2.7, 1.7, 0.05, 0.7, 0xd4a040, { tex: 'stripeSaffron', ao: false });
  col.addBox(WX - 2.0, WZ + 2.7, 1.7, 0.7);
  for (let k = 0; k < 3; k++) shelfIdol(b, WX - 2.55 + k * 0.55, 0.85, WZ + 2.7, 0.7, bodyTones[k + 2], headTones[k], GOLD, k);

  // 벽 등잔 (밤에 공방 안을 밝힌다)
  const lampXZ: [number, number][] = [[WX - 5.3, WZ - 1.2], [WX + 5.3, WZ - 0.6], [WX - 0.8, WZ - 2.95], [WX + 3.4, WZ - 2.95]];
  for (const [lx, lz] of lampXZ) {
    b.box(lx, 1.7, lz, 0.3, 0.1, 0.22, 0x8a5a38, { tex: 'soil', ao: false });
    b.box(lx, 1.8, lz, 0.12, 0.14, 0.12, 0xffc040, { tex: 'flame', jitter: 0, ao: false });
    LAMPS.push({ x: lx, y: 1.85, z: lz, kind: 'torch' });
  }

  // ─────────────────────────────────────────────────────────────
  // 4. 신상 (3장: 작업대 셋 + 받침 둘 / 5장: 큰 신상을 둘러선 다섯)
  // ─────────────────────────────────────────────────────────────
  const idols = buildIdols();
  idols.smallIdols.push(extraIdol(0), extraIdol(1));
  const IDOL_S = 1.6;
  for (const g of idols.smallIdols) { g.scale.setScalar(IDOL_S); root.add(g); }
  const benchSpots = [pt(BNX - 0.95, BNZ), pt(BNX, BNZ), pt(BNX + 0.95, BNZ)];
  const debris: THREE.Group[] = [];
  for (let k = 0; k < 5; k++) { const g = idolDebris(k); g.scale.setScalar(1.3); g.visible = false; debris.push(g); root.add(g); }

  idols.largeIdol.position.set(BIX, 0, BIZ);
  idols.largeIdol.name = 'ur_big_idol';
  root.add(idols.largeIdol);
  col.addBox(BIX, BIZ, 2.0, 1.7);
  idols.offeringBowl.position.set(OTX, 0.85, OTZ);
  root.add(idols.offeringBowl);
  idols.brokenRubble.visible = false;

  // ─────────────────────────────────────────────────────────────
  // 5. 이웃 가옥들 (서쪽·남쪽) — 동쪽은 8장 골목 동네(아래 9절)
  // ─────────────────────────────────────────────────────────────
  P.house(b, col, -22.0, 10.5, { w: 5.8, d: 4.8, h: 2.8, style: 'brick', awning: 'stripeIndigo' });
  P.bench(b, col, -14.2, -2.4);
  P.house(b, col, -15.0, 13.0, { w: 5.4, d: 4.2, h: 2.7, style: 'brick', roofProps: true });
  P.house(b, col, 14.5, 14.0, { w: 5.0, d: 4.0, h: 2.6, style: 'brick' });
  P.rock(b, col, -7.5, 1.2, 0.7);
  P.rock(b, col, -18.2, 4.5, 0.6);
  P.tuft(b, -7.0, 2.2);

  // ─────────────────────────────────────────────────────────────
  // 6. 서쪽 광장: 우물과 종려나무(대추야자) 쉼터
  // ─────────────────────────────────────────────────────────────
  P.well(b, col, -12.5, 3.5);
  // (서쪽 두 그루는 남쪽으로 물려 심는다 — 4장 옥상을 낮은 각도로 볼 때 앞을 가리지 않게)
  P.palmTree(b, col, -26.5, 6.5);
  P.palmTree(b, col, -6.5, 0.5);
  P.palmTree(b, col, -9.0, 8.6);
  P.palmTree(b, col, -6.5, 6.5);
  P.bench(b, col, -12.5, 6.0);
  P.bench(b, col, -12.5, 1.0);
  P.pot(b, -14.5, 2.0, 0.95);
  P.pot(b, -14.5, 5.0, 0.8, PAL.clay[2]);
  P.torchPost(b, col, -14.5, 3.5);

  // ─────────────────────────────────────────────────────────────
  // 7. 남쪽 장터: 활기찬 수메르 장터 (과일, 토기, 양탄자 가판대)
  // ─────────────────────────────────────────────────────────────
  P.stall(b, col, -1.0, 10.5, 'stripeRed', 'fruit');
  P.stall(b, col, 4.5, 10.5, 'stripeIndigo', 'pots');
  P.stall(b, col, 10.0, 10.5, 'stripeSaffron', 'cloth');
  P.cart(b, col, 15.0, 11.2);
  P.crate(b, -3.2, 0, 10.8);
  P.crate(b, -3.2, 0.5, 10.8, 0.3, 0.4);
  col.addBox(-3.2, 10.8, 0.6, 0.6);
  P.sack(b, 2.0, 11.2, 0.4);
  P.sack(b, 2.4, 11.0, 0.8);
  P.basket(b, -2.4, 0, 11.8, PAL.produce.fig);
  P.basket(b, -1.8, 0, 11.9, PAL.produce.pomegranate);
  P.basket(b, 6.2, 0, 11.5, PAL.produce.melon);
  P.torchPost(b, col, 1.5, 8.8);
  P.torchPost(b, col, 7.5, 8.8);

  // ─────────────────────────────────────────────────────────────
  // 8. 남동쪽 우르 성문 회랑 (x: 22, z: 3.5)
  // ─────────────────────────────────────────────────────────────
  b.box(23.5, 0, -4.0, 1.8, 5.0, 12.0, reg.brick, { tex: 'brick' });
  col.addBox(23.5, -4.0, 1.9, 12.1);
  b.box(23.5, 0, 12.0, 1.8, 5.0, 12.0, reg.brick, { tex: 'brick' });
  col.addBox(23.5, 12.0, 1.9, 12.1);
  b.box(23.5, 3.6, 3.5, 2.2, 1.4, 5.0, reg.brick, { tex: 'brick' });
  b.box(23.5, 5.0, 3.5, 2.4, 0.4, 5.4, 0x4a3222, { tex: 'brick' });
  P.torchPost(b, col, 22.2, 5.5);

  // ─────────────────────────────────────────────────────────────
  // 9. 동쪽 밤 골목 동네 (8장): 북쪽은 높은 집(2.6~3.2), 동서길 남쪽은 낮은 안뜰 담(1.5) — 위에서 내려다봐도 길이 보이게.
  //    서쪽 남북길(공방 동쪽 벽) → 동서길 → 동쪽 남북길 → 큰길 → 회랑 → 동문
  // ─────────────────────────────────────────────────────────────
  // 북쪽 막음 (서쪽 남북길 끝) + 공방 뒤 집
  alleyHouse(b, col, 2.0, 6.3, -16.2, -10.6, 2.8, 1);
  b.box(8.1, 0, -16.1, 3.6, 2.4, 0.4, tintColor(UR_BRICK, 0.85), { tex: 'brick' });
  col.addBox(8.1, -16.1, 3.6, 0.4);
  // 북쪽 집들 (동서길 북쪽 면에 문)
  alleyHouse(b, col, 9.8, 13.6, -11.2, -7.6, 3.0, 2, [[11.6, 0, 's']]);
  alleyHouse(b, col, 13.8, 17.6, -10.6, -7.6, 2.6, 3, [[15.4, 0, 's']]);
  alleyHouse(b, col, 17.8, 22.6, -11.4, -7.6, 3.2, 4, [[19.4, 0, 's']]);
  alleyHouse(b, col, 9.8, 14.2, -16.2, -11.4, 2.8, 5, [[0, -13.6, 'w']]);
  alleyHouse(b, col, 14.4, 22.6, -16.2, -11.6, 3.0, 6);
  alleyHouse(b, col, 13.8, 17.6, -11.4, -10.6, 2.6, 7);
  // 남쪽: 낮은 안뜰 담 (안에 대추야자·가축 우리·항아리)
  const yardWall = (x0: number, x1: number, z0: number, z1: number, seed: number): void => {
    const h = 1.45, t = 0.3, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, tone = tintColor(UR_BRICK, 0.8 + hash2(seed, 1, 761) * 0.15);
    b.box(cx, 0, z0 + t / 2, x1 - x0, h, t, tone, { tex: 'brick' }); col.addBox(cx, z0 + t / 2, x1 - x0, t);
    b.box(cx, 0, z1 - t / 2, x1 - x0, h, t, tone, { tex: 'brick' }); col.addBox(cx, z1 - t / 2, x1 - x0, t);
    b.box(x0 + t / 2, 0, cz, t, h, z1 - z0, tone, { tex: 'brick' }); col.addBox(x0 + t / 2, cz, t, z1 - z0);
    b.box(x1 - t / 2, 0, cz, t, h, z1 - z0, tone, { tex: 'brick' }); col.addBox(x1 - t / 2, cz, t, z1 - z0);
    b.box(cx, h, z0 + t / 2, x1 - x0 + 0.06, 0.08, t + 0.06, 0xb8986c, { tex: 'mudRoof', ao: false });
  };
  yardWall(6.3, 9.7, -4.6, 0.6, 11);
  yardWall(9.8, 13.6, -4.6, 0.9, 12);
  yardWall(13.8, 18.6, -4.6, 0.9, 13);
  P.palmTree(b, col, 11.6, 0.0);
  for (let k = 0; k < 3; k++) P.pot(b, 7.2 + k * 0.6, -0.6, 0.9 - k * 0.1, PAL.clay[k % 3]);
  b.box(16.2, 0, -1.4, 2.6, 0.9, 1.6, 0x6a4a30, { tex: 'wood' }); // 우리 지붕 낮은 헛간
  b.box(16.2, 0.9, -1.4, 2.8, 0.1, 1.8, 0xc8a860, { tex: 'reed', ao: false });
  // 골목 소품: 빨래줄(길 위를 가로지름), 차양, 항아리 무더기, 수레 — 그늘(숨는 자리)
  const line = (x0: number, z0: number, x1: number, z1: number, y: number, cloths: ReadonlyArray<number>): void => {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, L = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(-(z1 - z0), x1 - x0);
    b.at(cx, y, cz, ry, () => {
      b.box(0, 0, 0, L, 0.03, 0.03, 0x8a7448, { ao: false });
      for (let k = 0; k < cloths.length; k++) b.box(-L / 2 + (k + 1) * L / (cloths.length + 1), -0.55, 0, 0.5, 0.55, 0.03, cloths[k], { tex: 'wool', ao: false });
    });
  };
  line(6.3, -9.0, 9.8, -9.6, 2.5, [0x9a3a28, 0xd8c8a8]);
  line(13.6, -7.6, 13.8, -4.6, 2.3, [0x2c4c9a, 0xc89a4c, 0xd8c8a8]);
  line(18.6, -2.8, 22.6, -2.4, 2.6, [0xd8c8a8, 0x7a2418]);
  // 그늘 1: 서쪽 길 공방 벽 쪽 — 항아리 무더기와 기댄 거적
  P.pot(b, 6.7, -11.9, 1.1, PAL.clay[2]); P.pot(b, 6.75, -10.1, 1.0, PAL.clay[1]);
  b.box(6.75, 0, -11.0, 0.5, 1.6, 1.4, 0x5a3a2c, { tex: 'reed' });
  col.addBox(6.75, -11.0, 0.5, 1.4);
  // 그늘 2: 동서길 남쪽 담에 덧댄 차양 (아래가 깊은 그늘)
  b.box(16.5, 1.9, -5.1, 2.4, 0.08, 1.1, 0x5a3a2c, { tex: 'wool', ao: false });
  for (const sx of [-1.1, 1.1]) { b.box(16.5 + sx, 0, -5.55, 0.1, 1.9, 0.1, PAL.wood[1], { tex: 'wood' }); col.addCircle(16.5 + sx, -5.55, 0.1); }
  P.sack(b, 15.7, -4.95, 0.3); P.sack(b, 17.3, -4.95, 1.2);
  // 그늘 3: 동쪽 길 회랑 벽 쪽 — 쌓은 궤짝
  P.crate(b, 22.15, 0, -1.6, 0.2, 0.6); P.crate(b, 22.15, 0.6, -1.6, 0.5, 0.45); P.crate(b, 22.2, 0, -3.6, 0.1, 0.55);
  col.addBox(22.2, -1.6, 0.6, 0.6); col.addBox(22.2, -3.6, 0.6, 0.6);
  // 그늘 4: 동문 앞 항아리 군 (예전 자리)
  P.pot(b, 26.2, 6.6, 1.2, PAL.clay[2]); P.pot(b, 26.9, 7.0, 1.0, PAL.clay[1]); P.pot(b, 26.4, 7.5, 0.9, PAL.clay[2]);
  P.sack(b, 27.4, 6.9, 0.4);
  // 골목 등불: 벽에 박은 등잔 (점광원 + 후광). 등불 사이는 어둡게 남는다
  const alleyLamps: [number, number, number][] = [[9.75, 2.0, -13.0], [11.6, 2.1, -7.55], [19.4, 2.2, -7.55], [18.65, 1.6, -2.0], [6.35, 2.0, -7.0]];
  for (const [lx, ly, lz] of alleyLamps) {
    b.box(lx, ly - 0.1, lz, 0.26, 0.1, 0.26, 0x6a4a30, { tex: 'soil', ao: false });
    b.box(lx, ly, lz, 0.12, 0.16, 0.12, 0xffc040, { tex: 'flame', jitter: 0, ao: false });
    LAMPS.push({ x: lx, y: ly, z: lz, kind: 'torch' });
  }
  P.torchPost(b, col, 22.2, -0.3);

  // ─────────────────────────────────────────────────────────────
  // 10. 북서쪽 지붕 동네 (4장): 난간으로 둘러싼 데라 집 옥상 + 둘레 이웃 지붕(한 층 높은 상자) — 하늘을 보는 자리
  // ─────────────────────────────────────────────────────────────
  const parapet = (x0: number, x1: number, z0: number, z1: number, y: number, h: number, withCol: boolean): void => {
    const t = 0.28, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, tone = 0xa07850;
    b.box(cx, y, z0 + t / 2, x1 - x0, h, t, tone, { tex: 'brick', ao: false });
    b.box(cx, y, z1 - t / 2, x1 - x0, h, t, tone, { tex: 'brick', ao: false });
    b.box(x0 + t / 2, y, cz, t, h, z1 - z0 - t * 2, tone, { tex: 'brick', ao: false });
    b.box(x1 - t / 2, y, cz, t, h, z1 - z0 - t * 2, tone, { tex: 'brick', ao: false });
    if (withCol) {
      col.addBox(cx, z0 + t / 2, x1 - x0, t); col.addBox(cx, z1 - t / 2, x1 - x0, t);
      col.addBox(x0 + t / 2, cz, t, z1 - z0); col.addBox(x1 - t / 2, cz, t, z1 - z0);
    }
  };
  for (let k = 0; k < ROOFS.length; k++) {
    const [x0, x1, z0, z1, h] = ROOFS[k];
    if (h > 0) {
      b.box((x0 + x1) / 2, 0, (z0 + z1) / 2, x1 - x0, h, z1 - z0, ditherPick([0xb89868, 0xa88a5e, 0xc0a072], hash2(k, 1, 771), k, 2), { tex: 'mudRoof' });
      col.addBox((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0);
    }
    parapet(x0, x1, z0, z1, h, k === 0 ? 0.6 : 0.4, k === 0 || h === 0);
  }
  // 지붕 동네 바깥 둘레: 더 먼 지붕들 (서쪽·북쪽으로 도시가 이어지게, 충돌 없음 — 걸어 닿지 않는 곳)
  const farRoofs: [number, number, number, number, number][] = [
    [-31, -25.2, -24, -18.6, 1.0], [-31, -25.2, -18.0, -12.4, 1.6], [-31, -25.2, -11.8, -6.4, 0.7],
    [-24.5, -16.6, -29, -24.2, 2.2], [-16.0, -9.0, -29, -24.2, 1.3], [-8.4, -3.5, -24, -17.2, 0.8],
  ];
  for (let k = 0; k < farRoofs.length; k++) {
    const [x0, x1, z0, z1, h] = farRoofs[k];
    b.box((x0 + x1) / 2, 0, (z0 + z1) / 2, x1 - x0, h, z1 - z0, ditherPick([0xa88a5e, 0x9c7e54, 0xb09068], hash2(k, 5, 771), k, 3), { tex: 'mudRoof' });
    parapet(x0, x1, z0, z1, h, 0.35, false);
    if (k % 2 === 0) b.box(x0 + 1.2, h, z0 + 1.2, 0.34, 0.45, 0.34, PAL.clay[k % 3], { tex: 'soil', ao: false });
  }

  // 데라 집 옥상 살림: 갈대 자리·물항아리·빨래 널이·등잔·낮은 걸상, 아래층으로 내려가는 사다리 구멍
  const RX = ROOF_C.x, RZ = ROOF_C.z;
  b.box(RX, 0.01, RZ + 0.6, 2.6, 0.04, 1.8, 0xd8c28a, { tex: 'reed', ao: false });
  b.box(RX + 0.6, 0.05, RZ + 0.6, 0.9, 0.12, 0.5, 0x92301f, { tex: 'wool', ao: false }); // 접은 담요
  b.box(RX - 3.0, 0, RZ - 2.8, 1.0, 0.05, 1.0, 0x1a120c, { ao: false }); // 사다리 구멍
  for (const sx of [-0.35, 0.35]) b.box(RX - 3.0 + sx, 0, RZ - 2.8, 0.08, 1.1, 0.08, PAL.wood[1], { tex: 'wood' });
  col.addBox(RX - 3.0, RZ - 2.8, 1.0, 1.0);
  P.pot(b, RX + 3.2, RZ - 3.0, 1.1, PAL.clay[2]); P.pot(b, RX + 2.6, RZ - 3.3, 0.85, PAL.clay[1]);
  col.addBox(RX + 2.9, RZ - 3.1, 1.2, 0.9);
  for (const sx of [-1.4, 1.4]) b.box(RX + sx, 0, RZ - 3.4, 0.08, 1.4, 0.08, PAL.wood[1], { tex: 'wood' });
  b.box(RX, 1.36, RZ - 3.4, 2.9, 0.05, 0.05, 0x8a7448, { ao: false });
  b.box(RX - 0.6, 0.8, RZ - 3.4, 0.7, 0.56, 0.03, 0x2c4c9a, { tex: 'wool', ao: false });
  b.box(RX + 0.5, 0.86, RZ - 3.4, 0.6, 0.5, 0.03, 0xd8c8a8, { tex: 'wool', ao: false });
  b.box(RX - 3.4, 0, RZ + 2.6, 0.32, 0.7, 0.32, UR_BRICK, { tex: 'brick' });
  b.box(RX - 3.4, 0.7, RZ + 2.6, 0.12, 0.14, 0.12, 0xffc040, { tex: 'flame', jitter: 0, ao: false });
  col.addCircle(RX - 3.4, RZ + 2.6, 0.2);
  LAMPS.push({ x: RX - 3.4, y: 0.8, z: RZ + 2.6, kind: 'torch' });
  // 이웃 지붕 살림: 빨래, 대추 말리는 자리, 항아리, 다른 집 등불 (밤 지붕 동네가 사는 곳으로 읽히게)
  b.box(-10.4, 0.01, -13.6, 2.4, 0.04, 1.6, 0x7a2418, { tex: 'wool', ao: false });
  for (let k = 0; k < 10; k++) b.box(-11.2 + (k % 5) * 0.4, 0.05, -14.0 + Math.floor(k / 5) * 0.6, 0.18, 0.06, 0.18, 0x5a2a1a, { ao: false });
  for (const sx of [-1.2, 1.2]) b.box(-12.2 + sx, 0, -9.6, 0.08, 1.3, 0.08, PAL.wood[1], { tex: 'wood' });
  b.box(-12.2, 1.26, -9.6, 2.5, 0.04, 0.04, 0x8a7448, { ao: false });
  b.box(-12.6, 0.78, -9.6, 0.6, 0.5, 0.03, 0xc89a4c, { tex: 'wool', ao: false });
  P.pot(b, -23.0, -13.2, 1.0, PAL.clay[1]);
  P.pot(b, -10.0, -20.0, 0.9, PAL.clay[2]);
  const roofLamps: [number, number, number][] = [[-22.9, 1.6, -19.0], [-10.2, 1.3, -18.2], [-19.0, 2.0, -21.6]];
  for (const [lx, ly, lz] of roofLamps) {
    b.box(lx, ly - 0.08, lz, 0.22, 0.08, 0.22, 0x6a4a30, { tex: 'soil', ao: false });
    b.box(lx, ly, lz, 0.1, 0.14, 0.1, 0xffc040, { tex: 'flame', jitter: 0, ao: false });
  }

  // ─────────────────────────────────────────────────────────────
  // 11. 원경 복셀 지구라트 (북서쪽 멀리 — 4장 옥상에서 고개를 들면 보이는 자리)
  // ─────────────────────────────────────────────────────────────
  const ziggurat = buildZiggurat();
  ziggurat.position.set(-42, 0, -40);
  root.add(ziggurat);

  // ─────────────────────────────────────────────────────────────
  // 12. 낮의 사람들 (3장 낮에만 보인다 — 밤 장에서는 숨김)
  // ─────────────────────────────────────────────────────────────
  const actors: Actor[] = [];
  const terahActor = new Actor('terah', 'terah');
  terahActor.root.position.set(-2.5, 0, 0.8);
  terahActor.face(Math.PI * 0.25);
  root.add(terahActor.root);
  col.addCircle(-2.5, 0.8, 0.45);
  actors.push(terahActor);
  const lotActor = new Actor('lot', 'lot');
  lotActor.root.position.set(-8.5, 0, 3.5);
  lotActor.face(Math.PI * 0.5);
  root.add(lotActor.root);
  col.addCircle(-8.5, 3.5, 0.45);
  actors.push(lotActor);
  const saraiActor = new Actor('sarai', 'sarai');
  saraiActor.root.position.set(11.5, 0, 6.9);
  saraiActor.face(Math.PI);
  root.add(saraiActor.root);
  col.addCircle(11.5, 6.9, 0.45);
  actors.push(saraiActor);
  const merchantActor = new Actor('merchant', 'citizen');
  merchantActor.root.position.set(4.0, 0, 7.8);
  merchantActor.face(0);
  root.add(merchantActor.root);
  col.addCircle(4.0, 7.8, 0.45);
  actors.push(merchantActor);

  // ─────────────────────────────────────────────────────────────
  // 13. 동물 (우물가 비둘기, 장터 낙타, 아기 염소) + 5장 깨진 신상 조각 지킴이
  // ─────────────────────────────────────────────────────────────
  const animals: UrAnimal[] = [];
  const p1 = new Pigeon(-12.0, 3.2, 0);
  const p2 = new Pigeon(-13.4, 4.0, 1);
  const p3 = new Pigeon(-11.2, 2.7, 2);
  animals.push(p1, p2, p3);
  root.add(p1.root, p2.root, p3.root);
  const marketCamel = new Camel(5.5, 12.0, false);
  marketCamel.root.rotation.y = -Math.PI * 0.4;
  animals.push({ root: marketCamel.root, update: (dt, time) => marketCamel.update(dt, time) });
  root.add(marketCamel.root);
  col.addCircle(5.5, 12.0, 0.75);
  const yardGoat = new KidGoat(12.6, 7.4);
  animals.push(yardGoat);
  root.add(yardGoat.root);
  col.addCircle(12.6, 7.4, 0.45);

  /** 5장: 신상이 사라진(깨진) 자리마다 조각을 드러내고, 다섯이 다 깨지면 선반 신상도 쓰러진다. 할당 없음 */
  let watchBreaks = false;
  /** applyChapter 를 아무도 부르지 않았을 때(시간대로 고른 기본 구성) 첫 프레임에 8장·4장을 알아챈다 */
  let autoPending = false;
  let stageRef: UrStage | null = null;
  const watcher: UrAnimal = {
    root: new THREE.Group(),
    update: (_dt, _time, px, pz) => {
      if (autoPending && stageRef) {
        autoPending = false;
        // 8장 장 논리는 시작하자마자 작은 신상을 모두 숨기고 큰 신상 손에 도끼를 쥐여 둔다 (이미 깨진 뒤)
        let allHidden = true;
        for (let k = 0; k < idols.smallIdols.length; k++) if (idols.smallIdols[k].visible) { allHidden = false; break; }
        // (스폰은 이미 지난 뒤라 주인공이 공방 안에 서 있을 수 있다 — 지붕은 걷은 채로 둔다. 장 흐름이 applyChapter 를 부르면 골목에서 시작)
        if (allHidden && idols.axeMesh.visible) { stageRef.applyChapter(1, 8); setRoofCut(true); }
      }
      if (!roofCut && !watchBreaks) return;
      // 4장: 옥상 동네에 올라서면 공방 지붕을 덮어 둔다 (도시의 지붕 선이 이어지게)
      if (roofCut && px < -8 && pz < -8 && px > -25) setRoofCut(false);
      if (!watchBreaks) return;
      let all = true;
      const list = idols.smallIdols;
      for (let k = 0; k < debris.length && k < list.length; k++) {
        const gone = !list[k].visible;
        if (gone && !debris[k].visible) { debris[k].position.set(list[k].position.x, 0, list[k].position.z + 0.15); debris[k].visible = true; }
        if (!gone) all = false;
      }
      if (all && !shelfBrokenG.visible) { shelfBrokenG.visible = true; shelfWholeG.visible = false; }
    },
  };
  animals.push(watcher);

  // 풀포기·자갈은 길과 맨땅에만 (공방 바닥·지붕·골목에는 없다)
  const coverCol = { blocked: (x: number, z: number, r: number): boolean => col.blocked(x, z, r) || (Math.abs(x) < 6.5 && z > -11 && z < -2.8) || roofCellAt(x, z) >= 0 || (x > -25 && x < -8 && z > -24 && z < -8) || isAlleyLane(x, z) || (x > 6 && x < 23 && z > -17 && z < 1.5) } as unknown as Collision;
  scatterGroundCover(b, coverCol, { seed: 777, half: 40, count: 420, flowers: [0xe8d070, 0xd8d0c0], tufts: [0x7a8a48, 0x8a9250, 0x6a7a3c], pebbles: [0xb09068, 0xc8a878, 0x8a6a48] });
  buildSky(root);

  // 밤 후광 (하늘이 어두울 때만 보임): 성문·광장·장터·회랑·골목·지붕 동네·공방 등잔
  const glowPts: [number, number, number][] = [
    [29.0, 2.1, 0.5], [29.0, 2.1, 5.6], [-14.5, 2.1, 3.5], [1.5, 2.1, 8.8], [7.5, 2.1, 8.8], [22.2, 2.1, 5.5], [22.2, 2.1, -0.3],
    [RX - 3.4, 0.95, RZ + 2.6],
  ];
  for (const [lx, ly, lz] of alleyLamps) glowPts.push([lx, ly + 0.1, lz]);
  for (const [lx, ly, lz] of roofLamps) glowPts.push([lx, ly + 0.1, lz]);
  for (const [lx, lz] of lampXZ) glowPts.push([lx, 1.9, lz]);
  root.add(nightGlow(glowPts, 0xffa848, 40));

  root.add(b.build());
  const roofG = rb.build();
  roofG.name = 'ur_workshop_roof'; // 샷 표식(3·5장 「지붕이 화면에 없다」)이 찾는 이름
  root.add(roofG);

  // ── 앵커 (기본 = 3장 구성. applyChapter 가 장마다 자리를 옮긴다 — 객체는 그대로 두고 값만 바꾼다) ──
  const anchors: UrAnchors = {
    workbench: pt(BNX + 0.6, BNZ + 1.0),
    idolShelf: pt(BNX - 1.4, BNZ + 1.0),
    idols: [pt(0, 0), pt(0, 0), pt(0, 0), pt(0, 0), pt(0, 0)],
    idolRow: pt(BIX - 1.2, BIZ + 2.3),
    bigIdolPedestal: pt(BIX, BIZ),
    bigIdolFront: pt(BIX, BIZ + 2.25),
    flourBowl: pt(OTX, OTZ + 1.2),
    axeRack: pt(AXX - 0.75, AXZ),
    workshopDoor: pt(WX, WZ + 3.8),
    customerSpot: pt(WX - 0.4, WZ + 4.6),
    rooftop: pt(RX, RZ + 1.6),
    rooftopSun: pt(RX - 2.6, RZ + 0.6),
    rooftopMoon: pt(RX + 2.6, RZ + 0.6),
    rooftopStar: pt(RX, RZ - 1.6),
    rooftopTerrace: pt(RX, RZ),
    streetStart: pt(8.1, -13.4),
    eastGate: pt(31.5, 3.0),
    streetRoute: pathOf(8.1, -13.4, 8.1, -6.1, 14.2, -6.1, 20.6, -6.1, 20.6, 0.8, 21.2, 3.4, 25.0, 3.5, 31.5, 3.0),
    patrolA: pathOf(12.0, -6.1, 20.6, -6.1, 20.6, 1.8, 20.0, 3.6),
    patrolB: pathOf(24.8, 1.4, 26.6, 0.6, 28.4, 0.2, 28.6, -0.4),
    hideSpots: [{ x: 7.2, z: -12.6, r: 1.0 }, { x: 16.5, z: -5.0, r: 0.9 }, { x: 21.5, z: -2.6, r: 1.0 }, { x: 26.4, z: 5.8, r: 1.3 }],
  };
  const spawn = { x: WX + 0.6, z: WZ + 2.6 };

  const placeIdols = (layout: 'workbench' | 'circle'): void => {
    const list = idols.smallIdols;
    for (let k = 0; k < list.length; k++) {
      const p = layout === 'circle' || k >= 3 ? arcPt(layout === 'circle' ? k : k === 3 ? 1 : 3) : benchSpots[k];
      const y = layout === 'circle' || k >= 3 ? 0.28 : 0.91;
      list[k].position.set(p.x, y, p.z);
      list[k].visible = true;
      anchors.idols[k].x = p.x; anchors.idols[k].z = p.z;
    }
  };
  placeIdols('workbench');
  let roofCut = false;
  const setRoofCut = (cut: boolean): void => { roofCut = cut; roofG.visible = !cut; };
  const gateFront = gateFrame.getObjectByName('ur_east_gate_front');
  // 걷을 때는 남쪽 성벽과 함께 앞 문기둥도 걷는다 (행렬 한가운데를 세로로 가렸다) — 뒤 문기둥·문짝·횃불이 문을 읽히게 한다
  const setGateCut = (cut: boolean): void => { gateSouthG.visible = !cut; if (gateFront) gateFront.visible = !cut; };
  setRoofCut(true);
  idols.axeMesh.visible = false;
  idols.largeIdol.scale.setScalar(1.3);

  const showActors = (on: boolean): void => {
    for (let k = 0; k < actors.length; k++) actors[k].root.visible = on && actors[k] !== terahActor;
  };
  showActors(true);

  // 5장 밤: 큰 신상 발치의 기름 등잔과 바닥 불빛 (신상들이 어둠 속 윤곽으로 읽히게) — 5장에만
  const nb = new VoxelBuilder(781, false);
  for (const [lx, lz] of [[BIX - 1.6, BIZ + 0.2], [BIX + 1.6, BIZ + 0.2]] as const) {
    nb.box(lx, 0, lz, 0.3, 0.7, 0.3, 0x6a4a30, { tex: 'wood' });
    nb.box(lx, 0.7, lz, 0.26, 0.08, 0.26, 0xa8723c, { tex: 'soil', ao: false });
    nb.box(lx, 0.78, lz, 0.12, 0.16, 0.12, 0xffc040, { tex: 'flame', jitter: 0, ao: false });
  }
  // 4장 밤하늘 배경막: 지붕 동네 북쪽 먼 지붕 뒤(z -34)에 세운 큰 판 — 짙은 남색에서 지평선 쪽으로 옅어지는 하늘과 별 (안개 없음)
  const skyCard = buildSkyCard();
  skyCard.position.set(ROOF_C.x, -0.5, -27.5);
  skyCard.visible = false;
  root.add(skyCard);
  const skyGoldMat = (skyCard.getObjectByName('ur_sky_gold') as THREE.Mesh).material as THREE.MeshBasicMaterial;
  const starMat = (skyCard.getObjectByName('ur_sky_stars') as THREE.Points).material as THREE.PointsMaterial;
  const nightSet = nb.build();
  const nightGlowFloor = glowPatches([[BIX, BIZ + 1.2, 2.6], [BIX - 1.6, BIZ + 0.4, 1.2], [BIX + 1.6, BIZ + 0.4, 1.2], [OTX, OTZ + 0.6, 1.4], [BNX, BNZ + 0.5, 1.6]], 0xffa050, 0.5, 0.03);
  nightSet.visible = nightGlowFloor.visible = false;
  root.add(nightSet, nightGlowFloor);
  // 8장 밤 골목: 벽 등잔마다 바닥에 번지는 빛 웅덩이 (등잔 사이는 어둡게 남는다 — 숨는 그늘). 데라 집 앞 등잔은 조금 크게
  const alleyGlowFloor = glowPatches(alleyLamps.map(([lx, , lz], i) => [lx + (lx < 8 ? 0.7 : lx > 21 ? -0.7 : 0), lz + 0.6, i === 0 ? 3.0 : 1.9] as const), 0xffa850, 0.42, 0.03);
  alleyGlowFloor.visible = false;
  root.add(alleyGlowFloor);
  // 큰 신상 얼굴·몸통을 앞(카메라 쪽) 위에서 비추는 등잔 빛 — 발치 등잔만으로는 머리가 어둠에 묻혔다. 5장에만 켠다
  // (광원 수가 장마다 바뀌지 않게 끄는 대신 세기를 0 으로)
  const idolKey = new THREE.PointLight(0xffa050, 0, 8.0, 1.2);
  idolKey.position.set(BIX + 0.3, 3.0, BIZ + 2.0);
  root.add(idolKey);
  LAMPS.push({ x: BIX - 1.6, y: 0.85, z: BIZ + 0.2, kind: 'torch' }, { x: BIX + 1.6, y: 0.85, z: BIZ + 0.2, kind: 'torch' });

  const stage: UrStage = {
    root,
    col,
    anchors,
    spawn,
    bounds: col.bounds,
    idols,
    rooftopSpot: { x: RX, y: 0, z: RZ },
    actors,
    animals,
    get roofCut() { return roofCut; },
    setRoofCut,
    setGateCut,
    setSkyGold(k: number) {
      const t = Math.max(0, Math.min(1, k));
      // 별 하늘 위에 금빛이 번지고 별은 그 빛에 묻힌다
      skyGoldMat.opacity = 0.78 * t;
      starMat.opacity = 1 - 0.7 * t;
    },
    eastGateFrame: gateFrame,
    applyChapter(book: number, chapter: number) {
      if (book !== 1) return spawn;
      watchBreaks = false;
      nightSet.visible = nightGlowFloor.visible = chapter === 5;
      skyCard.visible = chapter === 4;
      skyGoldMat.opacity = 0; starMat.opacity = 1;
      // 5장: 큰 신상 얼굴을 비추는 등잔 빛 · 8장: 같은 빛을 데라 집 앞(반쯤 열린 이웃 문간의 등잔빛)으로 옮겨 떠나는 식구의 얼굴을 비춘다 (빛 수는 그대로 — 셰이더 재컴파일 없음)
      idolKey.intensity = chapter === 5 ? 24 : chapter === 8 ? 12 : 0;
      if (chapter === 8) idolKey.position.set(8.9, 2.7, -9.9); else idolKey.position.set(BIX + 0.3, 3.0, BIZ + 2.0);
      alleyGlowFloor.visible = chapter === 8;
      for (const g of debris) g.visible = false;
      shelfWholeG.visible = true; shelfBrokenG.visible = false;
      if (chapter === 4) {
        // 밤 옥상: 공방은 화면 밖, 낮의 사람들은 집에 들었다
        showActors(false);
        setRoofCut(false);
        idols.largeIdol.scale.setScalar(1.0);
        spawn.x = RX; spawn.z = RZ + 2.4;
      } else if (chapter === 5) {
        // 부서진 신상의 공방: 신상 다섯이 큰 신상을 둘러서 있고, 깨질 때마다 조각이 남는다
        showActors(false);
        setRoofCut(true);
        idols.largeIdol.scale.setScalar(1.3);
        idols.axeMesh.visible = false;
        placeIdols('circle');
        watchBreaks = true;
        spawn.x = BIX - 0.4; spawn.z = WZ + 3.0;
      } else if (chapter === 8) {
        // 밤 골목: 공방은 지붕을 덮은 채 골목 서쪽 끝 벽으로만 보인다 (안은 이미 깨진 뒤)
        showActors(false);
        setRoofCut(false);
        idols.largeIdol.scale.setScalar(1.0);
        idols.axeMesh.visible = true;
        placeIdols('circle');
        for (let k = 0; k < debris.length; k++) { const p = anchors.idols[k]; debris[k].position.set(p.x, 0, p.z + 0.15); debris[k].visible = true; }
        shelfWholeG.visible = false; shelfBrokenG.visible = true;
        spawn.x = anchors.streetStart.x; spawn.z = anchors.streetStart.z;
      } else {
        // 3장(기본): 낮의 공방 — 작업대 위 신상 셋, 받침 위 완성품 둘, 가게 앞 손님
        showActors(true);
        setRoofCut(true);
        idols.largeIdol.scale.setScalar(1.3);
        idols.axeMesh.visible = false;
        placeIdols('workbench');
        spawn.x = WX + 0.6; spawn.z = WZ + 2.6;
      }
      return spawn;
    },
  };
  stageRef = stage;
  // 장 시간대(장 명세 stageVariant — 무대를 짓기 전에 정해진다)로 기본 구성을 고른다: 낮 = 3장 공방, 밤 = 5장 공방.
  // 4·8장은 첫 프레임 감지(위 watcher)로 바로잡는다. 장 흐름이 applyChapter 를 직접 부르면 그것이 우선한다
  const tod = chapterTimeFor('ur_workshop');
  if (tod && tod !== 'day') { stage.applyChapter(1, 5); autoPending = true; }
  else stage.applyChapter(1, 3);
  const explicit = stage.applyChapter;
  stage.applyChapter = (book, chapter) => { autoPending = false; return explicit(book, chapter); };
  return stage;
}

/**
 * 4장 밤하늘 배경막: 70×44 판 (위로 갈수록 짙은 남색 — 꼭짓점 색) + 별 점 (직교 화면에서도 크기가 같은 점) + 금빛 덧판(결과 장면 빛기둥).
 * 안개·조명 영향 없음. 자식 'ur_sky_gold' 의 불투명도로 별 하늘 → 금빛
 */
function buildSkyCard(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(70, 44, 1, 8).translate(0, 22, 0);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const v = pos.getY(i) / 44; // 0 = 아래(지평선)
    col[i * 3] = 0.2 - 0.14 * v; col[i * 3 + 1] = 0.24 - 0.16 * v; col[i * 3 + 2] = 0.5 - 0.26 * v;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  m.name = 'ur_night_sky_card';
  m.castShadow = m.receiveShadow = false;
  // 별: 판 바로 앞 (z +0.2), 지평선 위 3 m 부터
  const N = 260;
  const sp = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    sp[i * 3] = (hash2(i, 1, 4401) - 0.5) * 68;
    sp[i * 3 + 1] = 3 + Math.pow(hash2(i, 2, 4401), 0.8) * 40;
    sp[i * 3 + 2] = 0.2;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xfff4d8, size: 2, sizeAttenuation: false, fog: false, transparent: true, opacity: 1, depthWrite: false }));
  stars.name = 'ur_sky_stars';
  stars.frustumCulled = false;
  m.add(stars);
  const goldGeo = new THREE.PlaneGeometry(70, 44).translate(0, 22, 0.35);
  const gold = new THREE.Mesh(goldGeo, new THREE.MeshBasicMaterial({ color: 0xffc860, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  gold.name = 'ur_sky_gold';
  m.add(gold);
  return m;
}
