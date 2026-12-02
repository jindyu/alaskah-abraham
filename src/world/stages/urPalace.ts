import * as THREE from 'three';
import { Collision } from '../collision';
import { PAL, PAL_REGION } from '../palette';
import { VoxelBuilder } from '../voxel';
import { Px, TD, ditherPick } from '../textures';
import { fbm, hash2, valueNoise } from '../../core/rng';
import { buildFarField, buildHorizonPlane, tintColor } from './common';
import { pathOf, pt, type Path, type Pt } from '../props/book1Props';
import { VoxelCrowd, fillRect } from './crowd';

export interface UrPalaceStage {
  root: THREE.Group;
  col: Collision;
  spawn: { x: number; z: number };
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  thronePos: THREE.Vector3;
  /** 2·6장 앵커: 행렬 길(남쪽 광장 → 왕좌), 신상 상자 행렬 목표, 왕좌 앞 변론 자리 */
  anchors: UrPalaceAnchors;
  braziers: THREE.PointLight[];
  /** 광장 군중·행렬 (삼각형 수 확인용) */
  crowd: VoxelCrowd;
  updateAnimations(dt: number, time: number): void;
  /**
   * 1권 장별 꾸밈 (docs/BOOK1_SHOTS.md §0 「장마다 다른 장소」): 2장 = 낮의 광장 행렬(구경꾼·행렬),
   * 6장 = 재판이 열린 왕좌홀 — 구경꾼을 물리고 창을 든 호위 두 줄·왕좌 뒤 붉은 장막·높은 횃대·단상 앞 불 고리로 닫힌 방처럼.
   */
  applyChapter?(book: number, chapter: number): void;
  /**
   * 「오늘부터 나는 태양이다」(2장): 왕좌 뒤 금빛 해 원반이 떠오르고 왕좌 빛이 확 밝아졌다가 몇 초에 걸쳐 잦아든다 (할당 없음)
   */
  sunBurst?(sec?: number): void;
}

export interface UrPalaceAnchors {
  /** 행렬이 시작되는 남쪽 광장 중심 */
  plazaCenter: Pt;
  /** 행렬 경로 (광장 → 중앙 회랑 → 왕좌 앞), 선두가 순서대로 지남 */
  processionRoute: Path;
  /** 신상 상자를 내려놓는 왕좌 앞 */
  offeringSpot: Pt;
  /** 왕좌 앞 변론 자리 (아브람이 서는 곳) */
  debateSpot: Pt;
  /** 왕이 내려다보는 변론 상대 자리 (니므롯 옥좌) */
  throne: Pt;
}

const PALACE_HALF = 20; // 40x40m

/** 니므롯 왕궁 바닥: 청유리 타일, 왕실 대리석, 황금 줄눈 고해상도 지면 (TD=16) */
function buildPalaceGround(): THREE.Mesh {
  const N = PALACE_HALF * 2 * TD; // 640x640
  const px = new Px(N, N);
  const toW = (idx: number) => -PALACE_HALF + (idx + 0.5) / TD;
  const reg = PAL_REGION.MESOPOTAMIA;

  for (let j = 0; j < N; j++) {
    const z = toW(j);
    for (let i = 0; i < N; i++) {
      const x = toW(i);

      // 1. 기본 대리석 바닥 (황갈색 및 테라코타 마노석 톤)
      const nMarble = fbm(x / 6, z / 6, 901, 2) * 0.6 + valueNoise(i / 10, j / 10, 902) * 0.4;
      let c = ditherPick([0xd0bc98, 0xc4b08c, 0xd8c8a8, 0xb8a480], nMarble, i, j, 0.25);

      const li = i % (TD * 2);
      const lj = j % (TD * 2);
      if (li === 0 || lj === 0) {
        c = 0x8a7250; // 금장 줄눈
      }

      // 2. 중앙 어도(왕실 카펫 보도: |x| <= 2.2, z: -10 ~ 12) + 바빌론 금실 마름모 무늬
      if (Math.abs(x) <= 2.2 && z >= -10.0 && z <= 12.0) {
        const carpetBorder = Math.abs(Math.abs(x) - 2.05) < 0.14;
        const innerLine = Math.abs(Math.abs(x) - 1.72) < 0.06;
        const mz = ((z % 3.2) + 3.2) % 3.2 - 1.6;
        const diamond = Math.abs(Math.abs(x) * 0.9 + Math.abs(mz) - 0.95) < 0.08 && Math.abs(x) < 1.3;
        if (carpetBorder) {
          c = 0xf3c13a; // 카펫 황금 테두리
        } else if (innerLine || diamond) {
          c = 0xc8962c; // 금실 문양
        } else {
          // 심홍색 벨벳 카펫
          const nCarpet = hash2(i, j, 915);
          c = nCarpet < 0.15 ? 0x9a2028 : nCarpet > 0.85 ? 0x76141c : 0x881a22;
        }
      }

      // 3. 기둥 기단 열주 주변 청유리 타일 (x = ±5.5, z: -8 ~ 8) + 미세 마모 편차
      if ((Math.abs(x - 5.5) <= 1.5 || Math.abs(x - (-5.5)) <= 1.5) && z >= -9.0 && z <= 9.0) {
        const tileI = Math.floor(i / (TD / 2));
        const tileJ = Math.floor(j / (TD / 2));
        const wear = hash2(tileI, tileJ, 927);
        if ((tileI + tileJ) % 2 === 0) {
          c = wear > 0.86 ? 0x2d5ea0 : reg.ishtarBlue; // 이슈타르 코발트 블루
        } else {
          c = wear < 0.12 ? 0x1c4276 : 0x143460;
        }
      }

      // 4. 북쪽 옥좌 단상 및 전면 의전 문턱 바닥 (|x| <= 5.2, z: -12.5 ~ -5.5)
      if (Math.abs(x) <= 5.2 && z >= -12.5 && z <= -5.5) {
        if (z > -6.0) {
          // 단상 앞 청금석·황금 상감 경계 띠
          const band = (Math.floor(x * 2) + Math.floor(z * 2)) % 2 === 0;
          c = band ? 0xe0b840 : reg.ishtarBlue;
        } else {
          c = 0xe0b840; // 옥좌 단상 황금빛
          if (li % 8 === 0 || lj % 8 === 0) c = 0xa87c20;
        }
      }

      px.set(i, j, c);
    }
  }

  const tex = px.toTexture();
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(PALACE_HALF * 2, PALACE_HALF * 2),
    new THREE.MeshLambertMaterial({ map: tex }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.01;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildUrPalaceStage(): UrPalaceStage {
  const root = new THREE.Group();
  const col = new Collision();
  col.bounds = { minX: -PALACE_HALF + 4, maxX: PALACE_HALF - 4, minZ: -PALACE_HALF + 4, maxZ: PALACE_HALF - 4 };

  // 궁정 테라스 바깥: 하늘색 빈 띠가 보이지 않게 사암 평원과 낮은 구릉을 이어 붙인다 (지평선 평면 + 능선)
  root.add(buildHorizonPlane(0xc4ad84, 360, -0.05, 1.0));
  buildFarField(root, PALACE_HALF, { seed: 31, pal: [0xa88e62, 0xb89c6e, 0xc8ae7e, 0xd8c294], tex: 'dune', accents: [0x9a8460, 0x7a8a50], depth: 44, haze: 0xcfba90, ground: 0xc8b490, rim: { min: 0.8, max: 1.8, south: 0.7 }, maxH: 3 });
  // 지면 추가
  root.add(buildPalaceGround());

  const b = new VoxelBuilder(999, false);
  const reg = PAL_REGION.MESOPOTAMIA;

  // ─────────────────────────────────────────────────────────────
  // 1. 외벽 및 회랑 벽면 (이슈타르 블루 유약 벽돌과 황금 황소/사자 부조)
  // ─────────────────────────────────────────────────────────────
  // 북쪽 옥좌 뒷벽 (z: -14.0)
  b.box(0, 0, -14.0, 24.0, 8.0, 1.6, reg.ishtarBlue, { tex: 'brick' });
  // 상단 황금 처마
  b.box(0, 8.0, -14.0, 25.0, 0.6, 2.0, 0xf3c13a);
  // 황금 날개 달린 사자/황소 상징 부조 (중앙 옥좌 뒤)
  b.box(0, 5.2, -13.1, 3.2, 2.4, 0.3, 0xf3c13a);
  b.box(0, 5.2, -13.0, 2.4, 1.8, 0.4, 0x8a2018); // 사자 방패 문장

  // 동/서 외벽 (x = ±12.0)
  b.box(-12.0, 0, 0, 1.6, 7.0, 28.0, reg.ishtarBlue, { tex: 'brick' });
  b.box(12.0, 0, 0, 1.6, 7.0, 28.0, reg.ishtarBlue, { tex: 'brick' });
  col.addBox(-12.0, 0, 1.6, 28.0);
  col.addBox(12.0, 0, 1.6, 28.0);
  col.addBox(0, -14.0, 24.0, 1.6);

  // ─────────────────────────────────────────────────────────────
  // 2. 5쌍의 웅장한 이슈타르 청유리 대리석 기둥 (x = ±5.5, z: -8 ~ 8)
  //    좌우 기계적 복제를 피하기 위해 현수막·장식 띠·기단 소품을 엇갈려 배치
  // ─────────────────────────────────────────────────────────────
  const pillarZ = [-8.0, -4.0, 0.0, 4.0, 8.0];
  for (let zi = 0; zi < pillarZ.length; zi++) {
    const pz = pillarZ[zi];
    for (const px of [-5.5, 5.5]) {
      const isWest = px < 0;
      // 기단
      b.box(px, 0, pz, 1.4, 0.8, 1.4, 0xf3c13a, { tex: 'stone' });
      // 기둥 몸체 (청유리 타일)
      b.box(px, 0.8, pz, 0.9, 6.0, 0.9, reg.ishtarBlue, { tex: 'stone' });
      // 주두 (황금 조각)
      b.box(px, 6.8, pz, 1.3, 0.6, 1.3, 0xf3c13a);
      // 엇갈린 왕실 현수막 (서쪽 z=-8, 0 / 동쪽 z=-4, 4)
      const hasBanner = (isWest && (zi === 0 || zi === 2)) || (!isWest && (zi === 1 || zi === 3));
      if (hasBanner) {
        const inward = isWest ? 0.52 : -0.52;
        const bLen = isWest ? 2.5 : 2.15;
        const bColor = zi % 2 === 0 ? 0x8a1e24 : 0x1d4078;
        b.box(px + inward, 6.45, pz, 0.12, 0.14, 0.88, 0xd4a024, { tex: 'metal' });
        b.box(px + inward, 6.45 - bLen, pz, 0.07, bLen, 0.68, bColor, { tex: 'wool' });
        b.box(px + inward, 6.45 - bLen - 0.12, pz, 0.08, 0.14, 0.68, 0xf3c13a, { tex: 'metal' });
      } else {
        // 현수막이 없는 기둥에는 중간 청동 장식 띠
        b.box(px, 3.6 + (isWest ? 0.25 : -0.2), pz, 1.02, 0.22, 1.02, 0xd4a024, { tex: 'metal' });
      }
      // 충돌
      col.addBox(px, pz, 1.2, 1.2);
    }
  }

  // ─────────────────────────────────────────────────────────────
  // 3. 3단 계단식 황금 옥좌 단상 (North Throne Dais) + 전면 의전 계단
  // ─────────────────────────────────────────────────────────────
  // 1단 (남쪽으로 살짝 확장해 스폰 시야 상단에 단상 앞면과 계단이 들어오게)
  b.box(0, 0, -9.2, 7.2, 0.5, 5.6, 0x3d2817, { tex: 'stone' });
  // 2단
  b.box(0, 0.5, -9.8, 5.4, 0.4, 4.0, reg.ishtarBlue, { tex: 'brick' });
  // 3단
  b.box(0, 0.9, -10.2, 4.0, 0.4, 3.0, 0xf3c13a);
  // 계단 경사로 (심홍 카펫 + 황금 테두리)
  b.box(0, 0, -5.85, 2.5, 0.18, 1.05, 0x881a22, { tex: 'wool' });
  b.box(-1.28, 0, -5.85, 0.14, 0.2, 1.08, 0xf3c13a, { tex: 'metal' });
  b.box(1.28, 0, -5.85, 0.14, 0.2, 1.08, 0xf3c13a, { tex: 'metal' });
  b.box(0, 0.18, -6.55, 2.2, 0.26, 0.9, 0x881a22, { tex: 'wool' });
  b.box(0, 0.44, -7.25, 2.0, 0.26, 0.8, 0x881a22, { tex: 'wool' });

  // 단상 앞 좌우 비대칭 의전 장식 (서쪽: 웅크린 황금 사자상 / 동쪽: 왕실 군기와 향로대)
  // 서쪽 단상 모서리 (-3.0, -6.8) 황금 사자 수호상
  b.box(-3.0, 0.5, -6.9, 0.9, 0.45, 1.1, 0x5a3c26, { tex: 'stone' });
  b.box(-3.0, 0.95, -6.9, 0.68, 0.55, 0.95, 0xd4a024, { tex: 'metal' });
  b.box(-3.0, 1.45, -6.55, 0.58, 0.55, 0.55, 0xf3c13a, { tex: 'metal' });
  // 동쪽 단상 모서리 (3.0, -6.8) 왕실 군기 깃대 + 청동 향로
  b.box(3.0, 0.5, -7.0, 0.55, 0.35, 0.55, 0x5a3c26, { tex: 'stone' });
  b.box(3.0, 0.85, -7.0, 0.12, 3.6, 0.12, 0x4a2e1e, { tex: 'wood' });
  b.box(3.0, 4.45, -7.0, 0.26, 0.35, 0.26, 0xf3c13a, { tex: 'metal' });
  b.box(2.55, 2.7, -7.0, 0.82, 1.45, 0.07, 0x9a1e24, { tex: 'wool' });
  b.box(2.55, 3.25, -6.96, 0.42, 0.42, 0.04, 0xf3c13a, { tex: 'metal' });

  // 니므롯의 거대 황금 옥좌
  const tz = -10.8;
  // 좌판
  b.box(0, 1.3, tz, 2.0, 0.6, 1.2, 0xf3c13a);
  // 등받이 (날개 달린 황소 형상)
  b.box(0, 1.9, tz - 0.5, 2.0, 1.8, 0.3, 0xf3c13a);
  b.box(0, 2.1, tz - 0.4, 1.4, 1.4, 0.2, 0x8a2018); // 자주색 등받이 쿠션
  // 팔걸이 (황금 사자 머리 조각)
  b.box(-0.95, 1.9, tz, 0.3, 0.6, 1.1, 0xd4a024);
  b.box(0.95, 1.9, tz, 0.3, 0.6, 1.1, 0xd4a024);
  col.addBox(0, tz, 3.2, 2.4);

  // ─────────────────────────────────────────────────────────────
  // 4. 청동 화로 및 실내 광원 시스템 (중간 화로는 좌우 엇갈림 배치)
  // ─────────────────────────────────────────────────────────────
  const braziers: THREE.PointLight[] = [];
  const brazierSpots = [
    { x: -3.8, z: -6.4, tall: true },
    { x: 3.8, z: -6.4, tall: true },
    { x: -3.6, z: 0.6, tall: false },
    { x: 3.6, z: -2.5, tall: false },
    { x: -3.6, z: 7.8, tall: false },
    { x: 3.6, z: 3.6, tall: false },
  ];

  for (const s of brazierSpots) {
    const legH = s.tall ? 0.95 : 0.78;
    // 화로 다리 및 그릇
    b.box(s.x, 0, s.z, 0.7, legH, 0.7, s.tall ? 0x5a3a24 : 0x4a3222, { tex: 'stone' });
    b.box(s.x, legH, s.z, 0.92, 0.25, 0.92, 0x22160e, { tex: 'metal' });
    // 타오르는 숯불 복셀
    b.box(s.x, legH + 0.25, s.z, 0.6, 0.2, 0.6, 0xff4810, { tex: 'flame' });
    b.box(s.x, legH + 0.45, s.z, 0.3, 0.16, 0.3, 0xffaa20, { tex: 'flame' });
    col.addBox(s.x, s.z, 0.8, 0.8);

    const light = new THREE.PointLight(0xff7722, 1.8, 10.0);
    light.position.set(s.x, legH + 0.6, s.z);
    root.add(light);
    braziers.push(light);
  }

  // ─────────────────────────────────────────────────────────────
  // 5. 좌우 회랑 비대칭 궁정 가구 및 의전 소품 (스폰 화면 좌우를 채우며 대칭 완화)
  //    중앙 회랑(|x| <= 5.0) 동선 및 모든 상호작용·연출 좌표와 무관한 외측 회랑(|x| >= 7.4) 중심
  // ─────────────────────────────────────────────────────────────
  // 5-1. 서쪽 회랑: 서기관 두루마리 탁자, 공물 항아리 군락, 신하 석조 좌석, 벽면 부조
  // 서기관·공물 탁자 (-8.4, 0.8) + 바닥 양탄자
  b.box(-8.4, 0.01, 0.8, 2.3, 0.03, 3.2, PAL.fabric.redDark, { tex: 'wool', ao: false });
  b.box(-8.4, 0.04, 0.8, 1.8, 0.02, 2.7, 0xd4a024, { tex: 'wool', ao: false });
  b.box(-8.4, 0, -0.1, 1.3, 0.72, 0.25, PAL.wood[1], { tex: 'wood' });
  b.box(-8.4, 0, 1.7, 1.3, 0.72, 0.25, PAL.wood[1], { tex: 'wood' });
  b.box(-8.4, 0.72, 0.8, 1.5, 0.12, 2.2, PAL.wood[2], { tex: 'wood' });
  // 탁자 위 점토판·두루마리·황금 잔
  b.box(-8.5, 0.84, 0.3, 0.42, 0.08, 0.52, PAL.plaster[2], { tex: 'stone' });
  b.box(-8.2, 0.84, 1.1, 0.16, 0.14, 0.62, PAL.fabric.cream, { tex: 'wool' });
  b.box(-8.7, 0.84, 1.45, 0.22, 0.32, 0.22, 0xf3c13a, { tex: 'metal' });
  col.addBox(-8.4, 0.8, 1.6, 2.3);

  // 서쪽 유약 항아리 묶음 (-7.8, -2.8) & (-9.2, 4.4)
  for (const jPos of [[-7.8, -2.8, 1.0], [-8.4, -3.4, 0.78], [-7.6, -3.6, 0.65], [-9.2, 4.4, 1.05], [-8.5, 4.9, 0.75]]) {
    const [jx, jz, js] = jPos;
    b.box(jx, 0, jz, 0.55 * js, 0.75 * js, 0.55 * js, tintColor(PAL.clay[2], 0.92 + (js - 0.8) * 0.25), { tex: 'stone' });
    b.box(jx, 0.75 * js, jz, 0.32 * js, 0.22 * js, 0.32 * js, 0xd4a024, { tex: 'metal' });
  }
  col.addBox(-8.0, -3.2, 1.4, 1.4);

  // 서쪽 외벽 석조 좌석 & 방석 (-10.3, -5.6 / 3.4)
  for (const bz of [-5.6, 3.4]) {
    b.box(-10.3, 0, bz, 1.1, 0.52, 2.6, PAL.stone[2], { tex: 'stone' });
    b.box(-10.3, 0.52, bz, 0.9, 0.12, 2.3, PAL.fabric.ochre, { tex: 'wool' });
    col.addBox(-10.3, bz, 1.2, 2.6);
  }
  // 서쪽 벽면 황금 장미문양 부조 (z = -6.0, 2.0)
  for (const rz of [-6.0, 2.0]) {
    b.box(-11.12, 2.2, rz, 0.14, 2.0, 2.2, 0x163868, { tex: 'brick' });
    b.box(-11.04, 2.6, rz, 0.12, 1.1, 1.3, 0xf3c13a, { tex: 'metal' });
  }

  // 5-2. 동쪽 회랑: 전략 지도 탁자, 청동 무구 거치대, 전고(북)와 군기, 공물 궤짝
  // 전략 지도 탁자 (8.2, 1.4)
  b.box(8.2, 0.01, 1.4, 2.2, 0.03, 2.8, 0x183a6c, { tex: 'wool', ao: false });
  b.box(8.2, 0, 0.55, 1.25, 0.75, 0.24, PAL.wood[0], { tex: 'wood' });
  b.box(8.2, 0, 2.25, 1.25, 0.75, 0.24, PAL.wood[0], { tex: 'wood' });
  b.box(8.2, 0.75, 1.4, 1.5, 0.12, 2.1, PAL.wood[1], { tex: 'wood' });
  // 양피지 지도와 청동 말(병력 표식)
  b.box(8.2, 0.87, 1.4, 1.15, 0.04, 1.6, PAL.fabric.cream, { tex: 'wool' });
  b.box(7.95, 0.91, 1.1, 0.14, 0.18, 0.14, 0xb02820, { tex: 'metal' });
  b.box(8.42, 0.91, 1.65, 0.14, 0.18, 0.14, 0xf3c13a, { tex: 'metal' });
  col.addBox(8.2, 1.4, 1.6, 2.2);

  // 동쪽 전고(의전 북)와 깃대 (8.0, -3.2)
  b.box(8.0, 0, -3.2, 0.9, 0.65, 0.9, PAL.wood[0], { tex: 'wood' });
  b.box(8.0, 0.65, -3.2, 0.82, 0.08, 0.82, PAL.fabric.cream, { tex: 'wool' });
  b.box(8.8, 0, -3.8, 0.12, 3.8, 0.12, PAL.wood[1], { tex: 'wood' });
  b.box(8.8, 2.4, -3.35, 0.07, 1.3, 0.85, 0x8a1e24, { tex: 'wool' });
  col.addBox(8.2, -3.3, 1.4, 1.4);

  // 동쪽 외벽 청동 방패·창 거치대 (10.3, -1.2 / 4.4)
  for (const wz of [-1.2, 4.4]) {
    b.box(10.3, 0, wz, 0.7, 1.5, 2.2, PAL.wood[0], { tex: 'wood' });
    b.box(9.92, 0.6, wz - 0.5, 0.14, 0.75, 0.65, 0xd4a024, { tex: 'metal' });
    b.box(9.92, 0.6, wz + 0.5, 0.14, 0.75, 0.65, 0xb88628, { tex: 'metal' });
    for (let sp = -1; sp <= 1; sp++) b.box(10.15, 0.1, wz + sp * 0.7, 0.08, 2.4, 0.08, PAL.wood[2], { tex: 'wood' });
    col.addBox(10.3, wz, 1.0, 2.3);
  }
  // 동쪽 공물 궤짝과 말린 양탄자 (8.4, 6.2)
  b.box(8.4, 0, 6.2, 1.2, 0.7, 0.8, PAL.wood[1], { tex: 'wood' });
  b.box(8.4, 0.7, 6.2, 1.24, 0.12, 0.84, 0xd4a024, { tex: 'metal' });
  b.box(7.7, 0, 5.2, 0.35, 0.35, 1.5, PAL.fabric.redDark, { tex: 'wool' });
  col.addBox(8.4, 6.2, 1.3, 0.9);

  // 동쪽 벽면 부조 (서쪽과 어긋난 z = -2.0, 5.6)
  for (const rz of [-2.0, 5.6]) {
    b.box(11.12, 2.2, rz, 0.14, 2.0, 2.2, 0x163868, { tex: 'brick' });
    b.box(11.04, 2.6, rz, 0.12, 1.1, 1.3, 0xf3c13a, { tex: 'metal' });
  }

  // 내측 기둥 발치 비대칭 소품 (동선 밖 기둥 옆)
  b.box(-4.65, 0, -3.75, 0.42, 0.62, 0.42, PAL.plaster[3], { tex: 'stone' }); // 서쪽 기둥 옆 설화석고 항아리
  b.box(4.65, 0, 0.25, 0.46, 0.5, 0.46, 0x8a623c, { tex: 'metal' }); // 동쪽 기둥 옆 청동 향로 받침
  b.box(4.65, 0.5, 0.25, 0.32, 0.14, 0.32, 0xff7a18, { tex: 'flame' });

  // 옥좌 집중 조명 (왕의 위엄을 비추는 천장 황금 앰비언트)
  const throneLight = new THREE.PointLight(0xfff0c0, 2.4, 12.0);
  throneLight.position.set(0, 4.0, tz);
  root.add(throneLight);

  // ─────────────────────────────────────────────────────────────
  // 6. 행렬 광장(남쪽)과 중앙 행렬 길, 왕좌 앞 변론 자리 (충돌 없음 — 바닥 장식)
  // ─────────────────────────────────────────────────────────────
  // 중앙 심홍 카펫 길 (광장에서 왕좌 계단까지) + 황금 가장자리
  b.box(0, 0.015, 3.5, 2.2, 0.03, 18.0, 0x7a1a20, { tex: 'wool', ao: false });
  b.box(-1.18, 0.02, 3.5, 0.1, 0.03, 18.0, 0xd4a024, { tex: 'metal', ao: false });
  b.box(1.18, 0.02, 3.5, 0.1, 0.03, 18.0, 0xd4a024, { tex: 'metal', ao: false });
  for (let k = 0; k < 6; k++) b.box(0, 0.035, 11.5 - k * 3.2, 1.2, 0.02, 0.5, 0xe0b848, { tex: 'wool', ao: false }); // 걸음 표식
  // 남쪽 광장 원형 문장 (행렬 집결지 — 중앙 z=10.5)
  for (let k = 0; k < 24; k++) {
    const a = k * Math.PI * 2 / 24;
    b.at(Math.cos(a) * 3.2, 0.02, 10.5 + Math.sin(a) * 3.2, -a, () => b.box(0, 0, 0, 0.7, 0.03, 0.22, k % 2 ? 0xd4a024 : reg.ishtarBlue, { tex: 'metal', ao: false }));
  }
  b.box(0, 0.02, 10.5, 1.6, 0.03, 1.6, 0xd4a024, { tex: 'metal', ao: false });
  b.box(0, 0.04, 10.5, 1.0, 0.03, 1.0, 0x8a1e24, { tex: 'wool', ao: false });
  // 광장 양옆 행렬 신하 서는 자리 표지 (낮은 기둥 받침 4쌍)
  for (const pz2 of [7.5, 9.5, 11.5, 13.0]) {
    for (const sx of [-1, 1]) b.box(sx * 2.6, 0, pz2, 0.4, 0.5, 0.4, 0xb89a6a, { tex: 'stone' });
  }
  // 변론 자리: 왕좌 단상 앞 황금 팔각 원판과 양옆 낮은 향로 (z=-4.2)
  for (let k = 0; k < 16; k++) {
    const a = k * Math.PI * 2 / 16;
    b.at(Math.cos(a) * 1.35, 0.03, -4.2 + Math.sin(a) * 1.35, -a, () => b.box(0, 0, 0, 0.55, 0.03, 0.2, 0xf3c13a, { tex: 'metal', ao: false }));
  }
  b.box(0, 0.025, -4.2, 1.5, 0.03, 1.5, 0x163868, { tex: 'brick', ao: false });
  b.box(-2.3, 0, -4.2, 0.3, 0.45, 0.3, 0x8a623c, { tex: 'metal' });
  b.box(2.3, 0, -4.2, 0.3, 0.45, 0.3, 0x8a623c, { tex: 'metal' });
  b.box(-2.3, 0.45, -4.2, 0.2, 0.12, 0.2, 0xff7a18, { tex: 'flame', jitter: 0, ao: false });
  b.box(2.3, 0.45, -4.2, 0.2, 0.12, 0.2, 0xff7a18, { tex: 'flame', jitter: 0, ao: false });

  root.add(b.build());

  // ─────────────────────────────────────────────────────────────
  // 5. 군중: 카펫 양옆을 메운 구경꾼 + 카펫 위를 왕좌로 걸어가는 행렬
  // ─────────────────────────────────────────────────────────────
  const crowd = new VoxelCrowd(190);
  // 카펫(|x|≤2.2) 바로 곁 두 줄 — 기둥(x=±5.5) 안쪽, 광장 남쪽 끝까지
  for (const sx of [-1, 1]) {
    fillRect(crowd, Math.min(sx * 3.0, sx * 4.2), Math.max(sx * 3.0, sx * 4.2), -3.6, 13.2, 0.85, { seed: 41 + sx, faceX: 0, faceZ: 4, armsUp: 0.18, reject: (x, z) => col.blocked(x, z, 0.3) });
    // 기둥 바깥~벽 사이는 성긴 뒷줄
    fillRect(crowd, Math.min(sx * 6.6, sx * 10.4), Math.max(sx * 6.6, sx * 10.4), -6, 13, 1.3, { seed: 61 + sx, faceX: 0, faceZ: 3, armsUp: 0.1, reject: (x, z) => col.blocked(x, z, 0.35) });
  }
  // 행렬: 카펫 양쪽 두 줄로 왕좌 단상 앞까지 걸어가 도열한다 (선두가 먼저, 뒤따르는 사람은 조금씩 늦게 출발)
  for (let k = 0; k < 6; k++) {
    for (const sx of [-1, 1]) {
      crowd.add({
        x: sx * 1.2, y: 0, z: 5.5 + k * 0.95, ry: Math.PI, scale: 1.0, bob: 1.2,
        robe: sx < 0 ? 0xc9a24a : 0x7a1c2c, cap: 0xd4a024,
        toX: sx * 1.45, toZ: -4.8 + k * 1.0, speed: 1.4,
      });
    }
  }
  root.add(crowd.mesh);

  // ─────────────────────────────────────────────────────────────
  // 7. 6장 재판의 왕좌홀 꾸밈 (기본 숨김 — applyChapter(1, 6) 이 켠다)
  // ─────────────────────────────────────────────────────────────
  const court = buildCourtDressing(tz);
  court.group.visible = false;
  root.add(court.group);
  for (const l of court.lights) { l.intensity = 0; root.add(l); }
  let courtOn = false;
  // 2장 「나는 태양이다」: 왕좌 뒤 금빛 해 원반과 빛살 (기본 숨김)
  const sun = buildSunDisc();
  sun.position.set(0, 4.6, tz - 1.4);
  sun.visible = false;
  root.add(sun);
  const sunT = new Float64Array(2); // [남은 시간, 전체 시간]

  return {
    root,
    col,
    crowd,
    anchors: {
      plazaCenter: pt(0, 10.5),
      processionRoute: pathOf(0, 13, 0, 10.5, 0, 7, 0, 3, 0, -1, 0, -4.2),
      offeringSpot: pt(0, -4.2),
      debateSpot: pt(0, -3.6),
      throne: pt(0, tz),
    },
    spawn: { x: 0, z: 1.5 },
    // 무대 경계 = 궁의 대리석 바닥이 보이는 끝 (바닥 판은 ±20 이지만 둘레 사막 능선이 18 부터 솟아 덮는다). 걸을 수 있는 곳(col.bounds ±16)보다 넓다 —
    // 남쪽 광장 끝(행렬이 시작되는 2장 어도 끝)에서 화면 아래에 들어오는 16~18 의 바닥은 궁 안의 바닥이지 지도 밖이 아니다
    bounds: { minX: -PALACE_HALF + 2.5, maxX: PALACE_HALF - 2.5, minZ: -PALACE_HALF + 2.5, maxZ: PALACE_HALF - 2.5 },
    thronePos: new THREE.Vector3(0, 1.9, tz),
    braziers,
    applyChapter(book: number, chapter: number) {
      courtOn = book === 1 && chapter === 6;
      court.group.visible = courtOn;
      crowd.mesh.visible = !courtOn;
      throneLight.intensity = courtOn ? 5.5 : 2.4;
      throneLight.color.setHex(courtOn ? 0xffb070 : 0xfff0c0);
      for (const l of court.lights) l.intensity = courtOn ? 3.2 : 0;
    },
    sunBurst(sec = 4.5) {
      sunT[0] = sunT[1] = sec;
      sun.visible = true;
    },
    updateAnimations(dt: number, time: number) {
      if (sunT[0] > 0) {
        sunT[0] = Math.max(0, sunT[0] - dt);
        const age = sunT[1] - sunT[0];
        const k = Math.min(1, age / 0.5) * Math.min(1, sunT[0] / 1.2);
        sun.scale.setScalar(0.6 + 0.4 * Math.min(1, age / 0.8));
        sun.rotation.z = time * 0.25;
        throneLight.intensity = (courtOn ? 5.5 : 2.4) + 14 * k;
        if (sunT[0] === 0) { sun.visible = false; throneLight.intensity = courtOn ? 5.5 : 2.4; }
      }
      if (!courtOn) crowd.update(dt);
      else for (let i = 0; i < court.lights.length; i++) court.lights[i].intensity = 3.0 + Math.sin(time * 7.0 + i * 2.1) * 0.35;
      // 화로 불빛 자연스러운 플리커
      for (let i = 0; i < braziers.length; i++) {
        const bl = braziers[i];
        bl.intensity = 1.6 + Math.sin(time * 8.0 + i * 1.7) * 0.3 + Math.cos(time * 13.0 + i) * 0.15;
      }
    },
  };
}

/**
 * 6장 재판의 왕좌홀: 단상 앞 카펫 양옆에 창을 든 호위 두 줄(복셀 입상), 왕좌 뒤 벽을 덮는 붉은 장막과 금빛 술,
 * 단상 앞 변론 자리를 둘러싼 높은 횃대 넷, 카펫 끝을 막는 낮은 청동 난간. 2장 광장 행렬과 첫눈에 다른 방이 되게.
 */
function buildCourtDressing(tz: number): { group: THREE.Group; lights: THREE.PointLight[] } {
  const b = new VoxelBuilder(1999, false);
  // 왕좌 뒤 붉은 장막 (뒷벽 앞, 세 폭) + 금빛 술 + 위 가로대
  for (const cx of [-4.2, 0, 4.2]) {
    b.box(cx, 0.4, -13.05, 3.6, 6.6, 0.12, cx === 0 ? 0x6a0e16 : 0x8a1820, { tex: 'wool' });
    b.box(cx, 0.4, -12.96, 0.16, 6.6, 0.1, 0xd4a024, { tex: 'metal', ao: false });
  }
  b.box(0, 7.0, -13.0, 13.0, 0.3, 0.3, 0xd4a024, { tex: 'metal' });
  // 창을 든 호위 입상 두 줄 (카펫 |x|=2.6, z -4.8 ~ 5.2) — 투구·갑옷·방패·창
  for (let k = 0; k < 6; k++) {
    const z = -4.8 + k * 2.0;
    for (const sx of [-1, 1]) {
      const x = sx * 2.75;
      b.box(x, 0, z, 0.5, 0.95, 0.36, 0x3a2418, { tex: 'wool' });            // 다리·아랫자락
      b.box(x, 0.95, z, 0.6, 0.7, 0.42, 0x8a6a2a, { tex: 'metal' });          // 비늘 갑옷
      b.box(x, 1.65, z, 0.36, 0.34, 0.34, 0xb08058, { tex: 'plain' });       // 얼굴
      b.box(x, 1.95, z, 0.42, 0.22, 0.42, 0xd4a024, { tex: 'metal' });       // 투구
      b.box(x - sx * 0.38, 0.1, z, 0.1, 2.7, 0.1, 0x4a2e1e, { tex: 'wood' }); // 창대
      b.box(x - sx * 0.38, 2.8, z, 0.16, 0.34, 0.16, 0xc8ccd0, { tex: 'metal' }); // 창날
      b.box(x + sx * 0.36, 0.8, z + 0.05, 0.1, 0.8, 0.6, 0x7a1c24, { tex: 'wool' }); // 방패
    }
  }
  // 변론 자리(0,-4.2)를 둘러싼 높은 횃대 넷
  const torch: [number, number][] = [[-2.0, -2.4], [2.0, -2.4], [-2.6, -5.2], [2.6, -5.2]];
  for (const [x, z] of torch) {
    b.box(x, 0, z, 0.5, 0.25, 0.5, 0x3a2a1c, { tex: 'stone' });
    b.box(x, 0.25, z, 0.14, 2.1, 0.14, 0x2a1a10, { tex: 'metal' });
    b.box(x, 2.35, z, 0.5, 0.2, 0.5, 0x22160e, { tex: 'metal' });
    b.box(x, 2.55, z, 0.34, 0.3, 0.34, 0xff6a18, { tex: 'flame', jitter: 0, ao: false });
    b.box(x, 2.85, z, 0.18, 0.2, 0.18, 0xffc040, { tex: 'flame', jitter: 0, ao: false });
  }
  // 카펫 남쪽 끝을 막는 낮은 청동 난간 (재판이 열린 닫힌 방 — 광장으로 트인 2장과 다르게)
  b.box(-3.4, 0, 6.6, 4.6, 0.7, 0.18, 0x8a623c, { tex: 'metal' });
  b.box(3.4, 0, 6.6, 4.6, 0.7, 0.18, 0x8a623c, { tex: 'metal' });
  for (const x of [-5.6, -1.2, 1.2, 5.6]) b.box(x, 0, 6.6, 0.26, 0.95, 0.26, 0xd4a024, { tex: 'metal' });
  // 난간 밖 남쪽: 바닥에 무릎 꿇고 지켜보는 신하들의 깔개 줄 (재판의 방청석 — 아래쪽이 빈 바닥으로 남지 않게)
  const robes = [0x5a2a1c, 0x2c3c6a, 0x6a5228, 0x4a1c24, 0x3a4a2a];
  for (let row = 0; row < 3; row++) {
    const z = 8.0 + row * 1.5;
    for (const sx of [-1, 1]) {
      b.box(sx * 4.0, 0.01, z, 5.4, 0.04, 1.1, row % 2 ? 0x7a2418 : 0x6a3a1c, { tex: 'wool', ao: false });
      for (let k = 0; k < 4; k++) {
        const x = sx * (2.1 + k * 1.25 + (row % 2) * 0.3);
        const col = robes[(k + row + (sx > 0 ? 2 : 0)) % robes.length];
        b.box(x, 0.04, z, 0.62, 0.55, 0.7, col, { tex: 'wool' });            // 꿇은 몸
        b.box(x, 0.59, z - 0.05, 0.5, 0.42, 0.42, col, { tex: 'wool' });       // 상체
        b.box(x, 1.01, z - 0.08, 0.3, 0.28, 0.3, 0xa87850, { tex: 'plain' });  // 머리
        b.box(x, 1.27, z - 0.08, 0.34, 0.1, 0.34, 0x2a1a10, { tex: 'wool' });  // 두건
      }
    }
  }
  void tz;
  const group = b.build();
  group.name = 'palace_court_dressing';
  const lights: THREE.PointLight[] = [];
  for (const [x, z] of torch) {
    const l = new THREE.PointLight(0xff7a2a, 0, 8.0, 1.3);
    l.position.set(x, 3.0, z);
    lights.push(l);
  }
  return { group, lights };
}

/** 금빛 해 원반 (가운데 원판 + 열두 빛살) — 왕좌 뒤 벽 앞에 세운다 */
function buildSunDisc(): THREE.Group {
  const b = new VoxelBuilder(2001, false);
  b.box(0, -1.1, 0, 2.2, 2.2, 0.2, 0xffd040, { tex: 'metal', ao: false });
  b.box(0, -0.8, 0.08, 1.5, 1.6, 0.2, 0xfff0a0, { tex: 'flame', jitter: 0, ao: false });
  const g = b.build();
  const rg = new THREE.Group();
  for (let k = 0; k < 12; k++) {
    const rb = new VoxelBuilder(2003 + k, false);
    rb.box(0, 1.25, 0, 0.26, 1.1, 0.12, k % 2 ? 0xffc030 : 0xffe680, { tex: 'flame', jitter: 0, ao: false });
    const m = rb.build();
    m.rotation.z = (k / 12) * Math.PI * 2;
    rg.add(m);
  }
  const out = new THREE.Group();
  out.add(g, rg);
  return out;
}
