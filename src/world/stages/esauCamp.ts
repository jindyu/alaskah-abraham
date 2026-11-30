import * as THREE from 'three';
import { buildFarField, buildHorizonPlane, scatterGroundCover } from './common';
import { Collision } from '../collision';
import { PAL, PAL_REGION } from '../palette';
import { VoxelBuilder } from '../voxel';
import { buildNomadTent } from '../props/biblicalProps';
import { Px, TD, ditherPick } from '../textures';
import { fbm, hash2, valueNoise } from '../../core/rng';
import { Dressing, distToPolyline } from './dressing';
import * as P from '../props';
import { Emitter, glowPatches, hillSilhouette, sheepVox, pt, type Pt } from '../props/book1Props';

export interface EsauCampStage {
  root: THREE.Group;
  col: Collision;
  spawn: { x: number; z: number };
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  potPos: THREE.Vector3;
  jacobSpot: THREE.Vector3;
  esauSpot: THREE.Vector3;
  stewMesh: THREE.Group;
  /** 팥죽 솥 붉은 김 */
  steam: Emitter;
  anchors: EsauCampAnchors;
  /** 언덕 위 불 꺼진 아브라함의 장막 (12장 결과 샷의 대상) */
  distantTentObj?: THREE.Object3D;
  updateAnimations(dt: number, time: number): void;
}

/** 에서 진영 앵커 (야곱의 장막·솥·언덕 위 불 꺼진 아브라함 장막 원경) */
export interface EsauCampAnchors {
  pot: Pt;
  jacobTent: Pt;
  jacobSeat: Pt;
  esauSeat: Pt;
  /** 언덕 위 불 꺼진 아브라함의 장막(원경) */
  distantTent: Pt;
  /** 언덕 꼭대기 높이 */
  distantTentY: number;
}

const CAMP_HALF = 24; // 48x48m
/** 장막·모닥불·가축 우리·사냥터로 이어지는 밟힌 길 */
const CAMP_PATHS: number[][] = [
  [0, 0.5, -3, -1, -5.5, -3.5],
  [0, 0.5, 2.5, -1, 5, -2.5],
  [0, 0.5, 0, 6, 0, 14],
  [0, 6, -9, 9, -14, 11],
  [0, 6, 9, 9, 15, 8],
  [5, -2.5, 10, -9, 14, -13],
  [-5.5, -3.5, -10, -9, -13, -14],
];

/** 가나안 헤브론 구릉지 대지: 메마른 사막 황토와 드문드문 돋아난 에셀나무 풀밭 (TD=16) */
function buildCampGround(): THREE.Mesh {
  const N = CAMP_HALF * 2 * TD; // 768x768
  const px = new Px(N, N);
  const toW = (idx: number) => -CAMP_HALF + (idx + 0.5) / TD;
  const reg = PAL_REGION.CANAAN;

  for (let j = 0; j < N; j++) {
    const z = toW(j);
    for (let i = 0; i < N; i++) {
      const x = toW(i);

      // 1. 기본 대지: 가나안 건조토와 붉은 석회암 모래
      const nBase = fbm(x / 7, z / 7, 711, 2) * 0.5 + valueNoise(i / 12, j / 12, 712) * 0.3 + hash2(i, j, 713) * 0.2;
      let c = ditherPick([reg.ground, 0xb88856, 0xc69664, 0xaa7c4a], nBase, i, j, 0.35);

      // 2. 장막 주변 짓밟힌 마당 및 짚풀 (|x| <= 6, |z| <= 5)
      const dCamp = Math.hypot(x, z);
      if (dCamp < 6.5) {
        const nYard = valueNoise(i / 8, j / 8, 721);
        if (nYard > 0.45) {
          c = ditherPick([0xcbb38a, 0xba9e74, 0xad9066], nYard, i, j);
          if (hash2(i, j, 723) < 0.02) c = PAL.straw[0];
        }
      } else {
        // 외곽 야생 풀밭
        // 풀밭은 큰 덩어리(약 5m)로 — 잔 점 노이즈가 아니라 목초지/맨땅 구획으로 읽히게
        const nWildGrass = fbm(x / 4.5 + 9, z / 4.5, 731, 2);
        if (nWildGrass > 0.54) {
          c = ditherPick([PAL.grass[2], PAL.dryGrass[1], PAL.grass[3]], nWildGrass, i, j, 0.25);
        } else if (nWildGrass < 0.3) {
          c = ditherPick([0xc09a68, 0xa87a48, 0xb88c58], nWildGrass * 3, i, j, 0.3);
        }
        if (valueNoise(x / 3 + 70, z / 3, 733) > 0.78) c = ditherPick([0x8e5a3a, 0x7e4e32, 0x9a6a44], hash2(i, j, 735), i, j); // 붉은 흙 얼룩
      }
      // 밟힌 길
      let dWalk = 99;
      for (let q = 0; q < CAMP_PATHS.length; q++) dWalk = Math.min(dWalk, distToPolyline(x, z, CAMP_PATHS[q]));
      if (dWalk < 0.95 - valueNoise(i / 5, j / 5, 737) * 0.45) c = hash2(i, j, 739) < 0.06 ? 0xd8c090 : 0xc4a474;
      else if (dWalk < 1.5 && hash2(i, j, 743) < 0.22) c = 0xa88858;

      // 모닥불 자리 잿더미 그을음 (|x| <= 1.2, |z - 0.5| <= 1.2)
      const dFire = Math.hypot(x, z - 0.5);
      if (dFire < 1.4) {
        c = ditherPick([0x2a221c, 0x3d322a, 0x1f1814], hash2(i, j, 741), i, j);
      }

      // 가장자리 3m: 원경 능선 색(0xb88856)으로 수렴 → 지면과 원경 사이 이음새 없음
      const eEdge = CAMP_HALF - Math.max(Math.abs(x), Math.abs(z));
      if (eEdge < 3 && hash2(i, j, 751) > eEdge / 3) c = 0xb88856;
      px.set(i, j, c);
    }
  }

  const tex = px.toTexture();
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(CAMP_HALF * 2, CAMP_HALF * 2),
    new THREE.MeshLambertMaterial({ map: tex }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.01;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildEsauCampStage(): EsauCampStage {
  const root = new THREE.Group();
  const col = new Collision();
  col.bounds = { minX: -CAMP_HALF + 4, maxX: CAMP_HALF - 4, minZ: -CAMP_HALF + 4, maxZ: CAMP_HALF - 4 };

  // 원경: 헤브론 구릉 (지평선 평면 + 계단식 능선 + 지면에서 이어지는 가장자리)
  root.add(buildHorizonPlane(0xd8a878, 360, -0.05, 1.2));
  buildFarField(root, CAMP_HALF, { seed: 17, pal: [0x7a5a44, 0x946a48, 0xb08050, 0xc89a62], tex: 'soil', accents: [0x8a6a50, 0x6a5a38, 0x7a6a3c], depth: 44, haze: 0xd8a878, ground: 0xb88856, rim: { min: 2.0, max: 3.8, south: 0.75 }, maxH: 3.5 });
  // 지면 추가
  root.add(buildCampGround());

  const b = new VoxelBuilder(777, false);

  // ─────────────────────────────────────────────────────────────
  // 1. 유목민 검은 염소털 장막 2채 (아브라함/이삭 가문의 장막)
  // ─────────────────────────────────────────────────────────────
  // 본 장막 (북서쪽: 야곱과 가족들의 거처)
  const mainTent = buildNomadTent(PAL_REGION.CANAAN.tentBlack);
  mainTent.position.set(-5.5, 0, -3.5);
  root.add(mainTent);
  col.addBox(-5.5, -3.5, 4.8, 3.8);

  // 부속 장막 (북동쪽: 양털 및 식량 저장고)
  const storeTent = buildNomadTent(PAL.fabric.redDark);
  storeTent.position.set(5.0, 0, -2.5);
  storeTent.rotation.y = -Math.PI * 0.2;
  root.add(storeTent);
  col.addBox(5.0, -2.5, 4.0, 3.4);

  // ─────────────────────────────────────────────────────────────
  // 2. 모닥불과 청동 삼각대 팥죽 솥 (Centerpiece: Red Lentil Cauldron)
  // ─────────────────────────────────────────────────────────────
  const PX = 0, PZ = 0.5;

  // 모닥불 받침 돌
  const stoneAngles = [0, 1.0, 2.1, 3.14, 4.2, 5.2];
  for (const ang of stoneAngles) {
    const sx = PX + Math.cos(ang) * 1.1;
    const sz = PZ + Math.sin(ang) * 1.1;
    b.box(sx, 0, sz, 0.42, 0.4, 0.42, 0x7a6e64, { tex: 'stone' });
  }

  // 타오르는 장작과 붉은 숯불
  b.box(PX, 0, PZ, 1.1, 0.2, 1.1, 0x422618, { tex: 'wood' });
  b.box(PX, 0.12, PZ, 0.75, 0.2, 0.75, 0xff5511, { tex: 'flame' });
  b.box(PX - 0.15, 0.24, PZ + 0.12, 0.34, 0.22, 0.34, 0xffa828, { tex: 'flame' });

  // 청동 삼각대 3다리 (솥 중심 PX, PZ 둘레에서 상단 고리로 모이는 계단형 다리)
  for (let a = 0; a < 3; a++) {
    const legAng = a * (Math.PI * 2 / 3) + 0.35;
    const dx = Math.cos(legAng), dz = Math.sin(legAng);
    b.box(PX + dx * 0.95, 0, PZ + dz * 0.95, 0.13, 0.8, 0.13, 0x3d3024, { tex: 'metal' });
    b.box(PX + dx * 0.6, 0.78, PZ + dz * 0.6, 0.12, 0.65, 0.12, 0x3d3024, { tex: 'metal' });
    b.box(PX + dx * 0.25, 1.4, PZ + dz * 0.25, 0.1, 0.55, 0.1, 0x3d3024, { tex: 'metal' });
  }
  // 삼각대 상단 고리
  b.box(PX, 1.92, PZ, 0.28, 0.18, 0.28, 0x221a14, { tex: 'metal' });

  // 걸려있는 묵직한 쇠솥 (Cauldron Body) — 12장의 대표 소품: 화면 가운데서 한눈에 읽히는 크기
  // 저녁 빛에서도 검은 덩어리로 묻히지 않게 그을린 구릿빛 쇠 (아래 불빛을 받아 윤곽이 산다)
  b.box(PX, 0.6, PZ, 1.25, 0.7, 1.25, 0x4a382a, { tex: 'metal' });
  b.box(PX, 1.3, PZ, 1.4, 0.1, 1.4, 0x8a6a48, { tex: 'metal' }); // 솥 테 (밝은 놋쇠 띠)
  // 솥 귓볼 및 걸쇠 체인
  b.box(PX, 1.4, PZ, 0.08, 0.55, 0.08, 0x3a3430);
  // 국자 (솥 테에 걸침)
  b.box(PX + 0.55, 1.42, PZ + 0.2, 0.06, 0.06, 0.9, PAL.wood[2], { tex: 'wood' });
  b.box(PX + 0.55, 1.36, PZ + 0.68, 0.2, 0.1, 0.2, PAL.wood[1], { tex: 'wood' });

  // 끓어오르는 붉은 렌즈콩 팥죽 복셀 메쉬 (별도 그룹으로 애니메이션 제어)
  const stewMesh = new THREE.Group();
  stewMesh.name = 'bubbling_lentil_stew';
  const sb = new VoxelBuilder(888, false);
  // 붉은 팥죽 표면
  sb.box(PX, 1.3, PZ, 1.16, 0.1, 1.16, 0xb83820);
  // 끓어오르는 팥죽 거품 복셀들
  sb.box(PX - 0.25, 1.36, PZ + 0.16, 0.28, 0.12, 0.28, 0xdd4828);
  sb.box(PX + 0.2, 1.36, PZ - 0.2, 0.24, 0.14, 0.24, 0xee5c34);
  sb.box(PX + 0.1, 1.34, PZ + 0.26, 0.2, 0.1, 0.2, 0xc6381e);
  const stewG = sb.build();
  // 끓는 죽은 스스로 붉게 빛난다 — 저녁 어스름에서도 솥 위가 한눈에 붉다
  // (복셀 재질은 무대끼리 공유하므로 이 메시에만 무늬 없는 제 재질을 준다 — 무대를 치울 때 함께 버려진다)
  const stewMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x7a1a08 });
  stewG.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = stewMat; });
  stewMesh.add(stewG);
  root.add(stewMesh);

  col.addBox(PX, PZ, 1.9, 1.9);

  // 솥의 붉은 김 (signature)
  const steam = new Emitter(24, PX, 1.4, PZ, 0.55, 0.8, 2.6, 0xd04a30, 3, 0.55, false);
  root.add(steam.points);
  // 야곱의 천막 앞 맷돌 자리·돗자리 (에서가 앉는 쪽)
  b.box(1.9, 0.01, 0.8, 1.4, 0.04, 1.0, 0x8a2a1c, { tex: 'wool', ao: false });
  b.box(1.1, 0.05, 0.6, 1.0, 0.02, 0.6, 0xd8b058, { tex: 'wool', ao: false });
  b.box(-2.6, 0, 0.0, 0.5, 0.35, 0.5, 0x7a4a2a, { tex: 'wood' }); // 야곱 쪽 걸상
  b.box(-0.3, 0, 2.1, 0.32, 0.22, 0.32, 0x9a7248, { tex: 'soil' }); // 팥 그릇
  b.box(0.2, 0, 2.2, 0.32, 0.22, 0.32, 0x9a7248, { tex: 'soil' });

  // 언덕 위 불 꺼진 아브라함의 장막 (원경 실루엣, 광원 없음)
  const HILL = pt(12.0, -21.0);
  const hillTop = hillSilhouette(b, HILL.x, HILL.z, 8.5, 5.2, 4.0, 0x6a4a38, 1);
  col.addCircle(HILL.x, HILL.z, 3.2);
  const distantTent = buildNomadTent(0x1c1612);
  distantTent.name = 'abraham_tent_far';
  distantTent.position.set(HILL.x, hillTop, HILL.z);
  distantTent.scale.setScalar(1.15);
  root.add(distantTent);
  b.box(HILL.x + 2.6, hillTop - 0.1, HILL.z + 0.8, 0.5, 0.08, 0.5, 0x1a1410);

  // 모닥불 광원
  // 솥 아래 불(솥 몸통 밖, 낮게) + 카메라 쪽 위에서 솥·국자·두 자리를 비추는 따뜻한 빛: 솥이 화면의 주인공으로 읽히게
  const fireLight = new THREE.PointLight(0xff6622, 4.0, 9.0, 1.3);
  fireLight.position.set(PX, 0.32, PZ + 0.9);
  root.add(fireLight);
  const potLight = new THREE.PointLight(0xffa060, 7.0, 10.0, 1.2);
  potLight.position.set(PX + 0.3, 2.6, PZ + 2.0);
  root.add(potLight);
  root.add(glowPatches([[PX, PZ + 0.4, 3.2], [PX, PZ + 0.6, 1.6]], 0xff7a30, 0.55));

  // ─────────────────────────────────────────────────────────────
  // 3. 야곱의 나무 의자와 국자 소품
  // ─────────────────────────────────────────────────────────────
  // 야곱 의자
  b.box(-1.4, 0, 0.5, 0.5, 0.5, 0.5, 0x5a3e2a, { tex: 'wood' });
  // 나무 숟가락과 식기 그릇
  b.box(-0.8, 0, 0.3, 0.35, 0.15, 0.35, 0x9a7248);

  // ─────────────────────────────────────────────────────────────
  // 4. 에서의 사냥 도구 소품 (들판 사냥꾼의 흔적)
  // ─────────────────────────────────────────────────────────────
  // 활과 화살통 (바닥에 놓임)
  b.box(2.2, 0, 1.2, 0.15, 0.1, 1.1, 0x4a301e, { tex: 'wood' });
  b.box(2.4, 0, 1.0, 0.25, 0.25, 0.7, 0x824424);
  // 노루 뿔과 동물 모피
  b.box(2.0, 0, 2.2, 1.2, 0.08, 1.4, 0x76543a);

  // 야생 들판의 바위와 에셀나무
  b.box(-8.0, 0, 6.0, 1.8, 1.6, 1.8, 0x9a8e80, { tex: 'stone' });
  b.box(9.0, 0, 7.5, 2.2, 1.2, 1.6, 0x8e8276, { tex: 'stone' });
  col.addBox(-8.0, 6.0, 2.0, 2.0);
  col.addBox(9.0, 7.5, 2.4, 2.0);

  // 세트 드레싱: 사냥꾼 야영·건조대·가축 우리·보급품·바위/관목 군락, 남는 6x6 칸은 자동으로 채운다
  const dr = new Dressing(b, col, 1500);
  const pts: number[][] = [
    [0, 0.5], [-5.5, -3.5], [5, -2.5], [-1.4, 0.5], [2.2, 1.2], [2, 2.2], [-8, 6], [9, 7.5],
    [0, 4.8], [3, 5], [-3, 5], [-3, 8], [0, 8],
  ];
  for (const p of pts) dr.mark(p[0], p[1]);
  dr.fireRing(10.5, 0.5, 3, false);
  dr.fireRing(-12.5, 3.5, 3);
  dr.dryingRack(-9.5, -1.5, 2.8, 0x9a5a38);
  dr.dryingRack(8.5, -6.5, 2.4, 0xc89a68);
  dr.dryingRack(6.2, 4.2, 2.4);
  dr.pen(-16, 9, 6, 4.5);
  dr.pen(12, 11, 5.5, 4);
  dr.supplyPile(-5.0, 2.2, 5);
  dr.supplyPile(8.0, 1.8, 5);
  dr.supplyPile(-8.5, -7.0, 5);
  dr.supplyPile(14.0, -3.0, 4);
  dr.workSpot(-5.2, 8.2);
  dr.workSpot(6.0, -9.5);
  dr.rocks(-4.0, -10.0, 5, 0x9a8a78);
  dr.rocks(14.5, 4.5, 4, 0x9a8a78);
  dr.rocks(-14.0, -6.0, 5, 0x9a8a78);
  dr.rocks(3.0, 12.5, 4, 0x9a8a78);
  dr.shrubs(4.6, 8.8, 3, [0x6a7a3c, 0x56683a, 0x7a8a48]);
  dr.shrubs(-11.5, 0.5, 5, [0x6a7a3c, 0x56683a, 0x7a8a48]);
  dr.shrubs(12.5, -10.5, 5, [0x6a7a3c, 0x56683a, 0x7a8a48]);
  dr.shrubs(-6.0, 12.5, 4, [0x6a7a3c, 0x56683a, 0x7a8a48]);
  dr.shrubs(16.0, 5.0, 4, [0x6a7a3c, 0x56683a]);
  dr.fillGaps(-20, 20, -14, 20, [0x6a7a3c, 0x56683a, 0x7a8a48, 0x8a8a50], 0x9a8a78);
  P.bush(b, col, -14.5, 14.5, 1.0, PAL.shrub);
  P.bush(b, col, 15.5, 14.0, 1.0, PAL.shrub);

  // 남쪽 전경: 낮은 울타리, 장작 더미, 양 (화면 아래쪽 빈 모래 채움). 충돌은 경계 안쪽만
  for (let x = -9; x <= 9.01; x += 1.2) {
    if (Math.abs(x) < 2.4) continue; // 가운데 길은 터 둠
    b.box(x, 0, 14.6, 0.12, 0.8, 0.12, PAL.wood[1], { tex: 'wood' });
    b.box(x + 0.6, 0.3, 14.6, 1.2, 0.07, 0.07, PAL.wood[2], { tex: 'wood' });
    b.box(x + 0.6, 0.6, 14.6, 1.2, 0.07, 0.07, PAL.wood[2], { tex: 'wood' });
  }
  for (let k = 0; k < 3; k++) {
    b.box(-6.4, k * 0.24, 11.6, 1.1, 0.22, 0.34, PAL.bark[3], { tex: 'bark' });
    b.box(-6.3, k * 0.24, 12.0, 1.0, 0.22, 0.34, PAL.bark[2], { tex: 'bark' });
  }
  b.box(-6.4, 0.72, 11.8, 0.9, 0.2, 0.3, PAL.bark[3], { tex: 'bark' });
  for (let k = 0; k < 6; k++) sheepVox(b, 5.5 + (k % 3) * 1.4 + hash2(k, 1, 8801) * 0.5, 11.2 + Math.floor(k / 3) * 1.3 + hash2(k, 2, 8801) * 0.4, hash2(k, 3, 8801) * 6.28, 1.15);
  b.box(2.0, 0, 10.0, 1.6, 0.03, 1.0, 0x8a2a1c, { tex: 'wool', ao: false });
  b.box(2.0, 0.03, 10.0, 1.2, 0.02, 0.6, 0xd8b058, { tex: 'wool', ao: false });
  scatterGroundCover(b, col, { seed: 888, half: 24, count: 200, tufts: [0x6a7a3c, 0x7a8a48, 0x56683a], pebbles: [0x8a6a48, 0x705038, 0xa08058] });
  root.add(b.build());

  return {
    root,
    col,
    spawn: { x: 0, z: 4.8 }, // 솥·삼각대·모닥불이 화면 중앙 위 초점이 되는 남쪽 마당 위치
    // 무대 경계: 북쪽은 언덕 위 아브라함의 장막(원경)까지 무대다 (걷는 범위 col.bounds 는 그대로)
    bounds: { minX: -CAMP_HALF + 4, maxX: CAMP_HALF - 4, minZ: HILL.z - 7, maxZ: CAMP_HALF - 4 },
    distantTentObj: distantTent,
    potPos: new THREE.Vector3(PX, 0.85, PZ),
    jacobSpot: new THREE.Vector3(-1.9, 0, 0.6),
    esauSpot: new THREE.Vector3(1.8, 0, 0.7),
    stewMesh,
    steam,
    anchors: {
      pot: pt(PX, PZ), jacobTent: pt(-5.5, -3.5), jacobSeat: pt(-1.9, 0.6), esauSeat: pt(1.8, 0.7),
      distantTent: pt(HILL.x, HILL.z), distantTentY: hillTop,
    },
    updateAnimations(dt: number, time: number) {
      steam.update(dt, time);
      // 팥죽 표면 보글보글 애니메이션
      stewMesh.position.y = Math.sin(time * 6.0) * 0.02;
      fireLight.intensity = 4.0 + Math.sin(time * 9.0) * 0.6 + Math.cos(time * 14.0) * 0.3;
    },
  };
}
