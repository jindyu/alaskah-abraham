import * as THREE from 'three';
import { Collision } from '../collision';
import { PAL } from '../palette';
import { VoxelBuilder } from '../voxel';
import { Px, ditherPick } from '../textures';
import { fbm, hash2, valueNoise } from '../../core/rng';
import { buildFarField, buildHorizonPlane, tintColor } from './common';
import { buildStageGroundPlane } from './scenery12';
import { buildNomadTent } from '../props/biblicalProps';
import { Emitter, buildStars, sheepskinRug, pt, type Pt } from '../props/book1Props';

/** 브엘세바 아브라함의 장막 (밤, 1권 액자 '현재'층): 안쪽을 보여 주려고 남쪽(카메라 쪽)이 열려 있고 지붕은 뒤쪽 한 줄만 둔다 */
export interface AbrahamTentAnchors {
  entrance: Pt;
  hearth: Pt;
  abrahamSeat: Pt;
  /** 이야기 모래판 중심 */
  sandTable: Pt;
  sandTableRadius: number;
  /** 모래판 위 인형 자리 3곳 (월드 xz, 높이는 sandTableY) */
  figurineSlots: [Pt, Pt, Pt];
  sandTableY: number;
  /** 사냥감을 거는 장대 중앙 */
  hangingPole: Pt;
  bowRack: Pt;
}

export interface AbrahamTentStage {
  root: THREE.Group;
  col: Collision;
  spawn: { x: number; z: number };
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  anchors: AbrahamTentAnchors;
  hearthLight: THREE.PointLight;
  /** 불똥 입자: 장면이 hearthBurst 로 세게 터뜨릴 수 있게 노출 (밝기·크기 조절 가능) */
  embers: Emitter;
  smoke: Emitter;
  update(dt: number, time: number): void;
}

const HALF = 28;
const TX = 6.0; // 장막 반폭
const TZN = -5.5; // 뒷벽
const HEARTH = pt(-2.4, -1.0);
const TABLE = pt(2.6, 0.2);
const TABLE_R = 1.5;

function buildTentGround(): THREE.Mesh {
  return buildStageGroundPlane({
    size: HALF * 2,
    res: HALF * 2 * 12,
    painter: (x, z, i, j) => {
      const n = fbm(x / 6, z / 6, 2101, 2) * 0.5 + valueNoise(i / 10, j / 10, 2102) * 0.3 + hash2(i, j, 2103) * 0.2;
      let c = ditherPick([0xa88652, 0xb8946a, 0x98784a, 0xc0a070], n, i, j, 0.35);
      const inTent = Math.abs(x) < TX && z > TZN && z < 5.6;
      if (inTent) {
        // 장막 안: 다져진 흙 바닥 + 큰 깔개 (붉은 바탕, 황토 테두리, 검은 줄무늬)
        c = ditherPick([0x8a6a42, 0x7e6038, 0x947248], n, i, j, 0.3);
        const rx = Math.abs(x - 0.2), rz = Math.abs(z - 0.4);
        if (rx < 4.4 && rz < 3.4) {
          const edge = Math.min(4.4 - rx, 3.4 - rz);
          if (edge < 0.18) c = 0x2a1a14;
          else if (edge < 0.45) c = 0xc89a4c;
          else if (edge < 0.62) c = 0x2a1a14;
          else if (Math.abs(Math.sin(x * 2.2) * Math.cos(z * 2.2)) > 0.86) c = 0xd8b060;
          else c = hash2(i, j, 2107) < 0.08 ? 0x7a2418 : 0x92301f;
        }
      } else {
        // 장막 밖 모래땅 (바람결)
        if (Math.sin((x * 0.8 + z * 1.3) * 1.5 + fbm(x / 4, z / 4, 2111, 2) * 5) > 0.92) c = 0xc8aa78;
        if (valueNoise(x / 3 + 20, z / 3, 2113) > 0.8) c = 0x7a5c38;
      }
      // 화로 재와 그을음
      const dh = Math.hypot(x - HEARTH.x, z - HEARTH.z);
      if (dh < 1.15) c = ditherPick([0x2a221c, 0x3d322a, 0x1f1814], hash2(i, j, 2121), i, j);
      // 입구 앞 밟힌 길
      if (z > 5.2 && Math.abs(x - 0.5 - Math.sin(z * 0.5)) < 1.1 - valueNoise(i / 5, j / 5, 2125) * 0.4) c = 0xc4a474;
      return c;
    },
  });
}

/** 이야기 모래판 바닥: 고운 모래 + 손으로 쓸어 낸 동심원 결 */
function sandTexture(): THREE.DataTexture {
  const N = 96;
  const px = new Px(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N - 0.5, y = (j + 0.5) / N - 0.5;
    const r = Math.hypot(x, y) * 2;
    const ring = Math.sin(r * 38 + valueNoise(i / 9, j / 9, 2201) * 3) > 0.7;
    const n = valueNoise(i / 4, j / 4, 2203) * 0.6 + hash2(i, j, 2205) * 0.4;
    px.set(i, j, ring ? ditherPick([0xd8c08a, 0xcdb27a], n, i, j) : ditherPick([0xe8d4a0, 0xdcc48e, 0xe2cc98, 0xd2b880], n, i, j, 0.4));
  }
  const t = px.toTexture();
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function buildAbrahamTentStage(): AbrahamTentStage {
  const root = new THREE.Group();
  const col = new Collision();
  const bounds = { minX: -8.2, maxX: 9.5, minZ: -8.2, maxZ: 8.0 };
  col.bounds = bounds;

  root.add(buildHorizonPlane(0x8a7650, 360, -0.05, 0.9));
  buildFarField(root, HALF, { seed: 44, pal: [0x6a5a3c, 0x7e6a46, 0x8e7a52, 0x9c8860], tex: 'dune', accents: [0x5a4a30, 0x4a5a34], depth: 44, haze: 0x8a7650, ground: 0xa88652, rim: { min: 1.0, max: 2.2, south: 0.6 }, maxH: 3 });
  root.add(buildTentGround());
  root.add(buildStars());

  const b = new VoxelBuilder(4401, false);
  const wool = 0x2c2420; // 검은 염소털 천
  const wool2 = 0x3a2e26;

  // ── 장막 골조: 뒷벽·서쪽벽·동쪽 낮은 벽(밤하늘과 먼 장막이 보이는 열린 쪽), 앞은 트임 ──
  b.box(0, 0, TZN, TX * 2 + 0.4, 3.0, 0.3, wool, { tex: 'wool' });
  b.box(0, 3.0, TZN, TX * 2 + 0.6, 0.18, 0.5, wool2, { tex: 'wool' });
  col.addBox(0, TZN, TX * 2 + 0.4, 0.4);
  b.box(-TX, 0, 0, 0.3, 2.6, 11.0, wool, { tex: 'wool' });
  b.box(-TX, 2.6, 0, 0.5, 0.16, 11.0, wool2, { tex: 'wool' });
  col.addBox(-TX, 0, 0.4, 11.0);
  // 동쪽: 뒤쪽 절반만 벽, 앞쪽은 걷어 올려 밖이 보임 (z -5.5..-1.0 벽, -1.0..5.5 트임)
  b.box(TX, 0, -3.3, 0.3, 2.6, 4.4, wool, { tex: 'wool' });
  b.box(TX, 2.6, -3.3, 0.5, 0.16, 4.4, wool2, { tex: 'wool' });
  col.addBox(TX, -3.3, 0.4, 4.4);
  // 기둥 (앞쪽 두 기둥은 가로보 없이 낮게 끝나 카메라를 가리지 않음)
  for (const [px, pz, h] of [[-TX, 5.4, 3.0], [TX, 5.4, 3.0], [TX, -1.0, 3.2], [-TX, -5.4, 3.4], [TX, -5.4, 3.4], [0, -5.4, 3.6]] as const) {
    b.box(px, 0, pz, 0.2, h, 0.2, PAL.wood[0], { tex: 'wood' });
    col.addCircle(px, pz, 0.2);
  }
  // 뒤쪽 지붕 한 줄 (뒷벽 위로 비스듬히)
  b.box(0, 3.1, TZN + 0.7, TX * 2 + 0.8, 0.14, 1.9, wool, { tex: 'wool' });
  b.box(0, 3.3, TZN + 0.2, TX * 2 + 0.8, 0.14, 1.0, wool2, { tex: 'wool' });
  // 뒷벽에 걸린 직물과 그릇 선반
  for (let k = 0; k < 4; k++) {
    const c = [0x92301f, 0xc89a4c, 0x2c5a88, 0xb8a888][k];
    b.box(-4.2 + k * 2.8, 1.0, TZN + 0.2, 1.3, 1.4, 0.06, c, { tex: 'wool' });
    b.box(-4.2 + k * 2.8, 2.3, TZN + 0.2, 1.3, 0.12, 0.06, 0x2a1a14, { tex: 'wool' });
  }

  // ── 화로 (signature): 돌 테·장작·불꽃 ──
  const hx = HEARTH.x, hz = HEARTH.z;
  for (let k = 0; k < 10; k++) {
    const a = k * Math.PI * 2 / 10;
    b.box(hx + Math.cos(a) * 0.82, 0, hz + Math.sin(a) * 0.82, 0.36, 0.26 + hash2(k, 1, 2301) * 0.1, 0.3, tintColor(0x8a8078, 0.8 + hash2(k, 2, 2301) * 0.35), { tex: 'stone' });
  }
  b.box(hx, 0, hz, 0.9, 0.06, 0.9, 0x1f1814, { ao: false });
  for (let k = 0; k < 4; k++) b.at(hx, 0.06, hz, k * Math.PI / 4 + 0.3, () => b.box(0, 0.02 + (k % 2) * 0.1, 0, 0.8, 0.12, 0.12, PAL.bark[3], { tex: 'bark', ao: false }));
  b.box(hx, 0.1, hz, 0.5, 0.18, 0.5, 0xff5511, { tex: 'flame', jitter: 0, ao: false });
  b.box(hx - 0.08, 0.26, hz + 0.05, 0.3, 0.26, 0.3, 0xffa828, { tex: 'flame', jitter: 0, ao: false });
  b.box(hx + 0.04, 0.48, hz - 0.04, 0.14, 0.22, 0.14, 0xffe080, { tex: 'flame', jitter: 0, ao: false });
  // 장작 쌓임 + 도끼 (화로 옆)
  b.box(hx + 1.5, 0, hz + 0.6, 0.8, 0.22, 0.3, PAL.bark[3], { tex: 'bark' });
  b.box(hx + 1.55, 0.22, hz + 0.6, 0.7, 0.2, 0.28, PAL.bark[2], { tex: 'bark' });
  col.addCircle(hx, hz, 0.95);
  const hearthLight = new THREE.PointLight(0xff8a3a, 3.2, 13.0);
  hearthLight.position.set(hx, 0.9, hz);
  root.add(hearthLight);
  const embers = new Emitter(26, hx, 0.4, hz, 0.5, 1.1, 2.4, 0xffa040, 2, 0.95, true);
  const smoke = new Emitter(14, hx, 0.9, hz, 0.4, 0.55, 4.2, 0x6a6460, 3, 0.28, false);
  root.add(embers.points, smoke.points);

  // ── 양가죽 깔개 ──
  sheepskinRug(b, -4.1, -2.6, 0.3, 1.2);
  sheepskinRug(b, 4.6, -3.2, -0.4, 1.0, 0xa89874);
  sheepskinRug(b, -4.3, 2.4, 1.2, 1.1, 0xb0a07c);
  sheepskinRug(b, 1.0, -2.8, 0.1, 0.9, 0xd0c0a0);
  sheepskinRug(b, 4.7, 2.0, 0.6, 0.9);

  // ── 아브라함의 자리: 낮은 의자(등받이)·방석·지팡이 ──
  const SX = -2.6, SZ = -3.7;
  b.box(SX, 0, SZ, 1.2, 0.34, 0.9, PAL.wood[1], { tex: 'wood' });
  b.box(SX, 0.34, SZ, 1.0, 0.1, 0.7, 0x92301f, { tex: 'wool' });
  b.box(SX, 0.34, SZ - 0.44, 1.2, 0.9, 0.12, PAL.wood[0], { tex: 'wood' });
  b.box(SX - 0.7, 0, SZ + 0.2, 0.06, 1.5, 0.06, PAL.wood[2], { tex: 'wood' });
  b.box(SX - 0.7, 1.5, SZ + 0.2, 0.2, 0.06, 0.06, PAL.wood[2], { tex: 'wood' });
  col.addBox(SX, SZ, 1.3, 1.0);

  // ── 이야기 모래판: 지름 3m, 낮은 나무 테 + 모래 원판 ──
  const tx = TABLE.x, tz = TABLE.z;
  const sand = new THREE.Mesh(new THREE.CircleGeometry(TABLE_R - 0.12, 40), new THREE.MeshLambertMaterial({ map: sandTexture() }));
  sand.rotation.x = -Math.PI / 2;
  sand.position.set(tx, 0.14, tz);
  sand.receiveShadow = true;
  root.add(sand);
  const SEG = 36;
  for (let k = 0; k < SEG; k++) {
    const a = k * Math.PI * 2 / SEG;
    b.at(tx + Math.cos(a) * (TABLE_R - 0.06), 0, tz + Math.sin(a) * (TABLE_R - 0.06), -a + Math.PI / 2, () => {
      b.box(0, 0, 0, 0.3, 0.2, 0.14, tintColor(PAL.wood[1], 0.9 + (k % 3) * 0.08), { tex: 'wood', ao: false });
    });
  }
  col.addCircle(tx, tz, TABLE_R + 0.1);

  // ── 사냥감 거는 장대 (입구 오른쪽) ──
  const PX = 4.7, PZ = 3.5;
  b.box(PX - 0.9, 0, PZ, 0.12, 2.0, 0.12, PAL.wood[0], { tex: 'wood' });
  b.box(PX + 0.9, 0, PZ, 0.12, 2.0, 0.12, PAL.wood[0], { tex: 'wood' });
  b.box(PX, 1.85, PZ, 2.1, 0.1, 0.1, PAL.wood[2], { tex: 'wood' });
  for (const sx of [-0.5, 0.5]) b.box(PX + sx, 1.74, PZ, 0.04, 0.12, 0.04, 0x8a8078, { tex: 'metal' }); // 갈고리
  col.addCircle(PX - 0.9, PZ, 0.15);
  col.addCircle(PX + 0.9, PZ, 0.15);

  // ── 활 걸이 (서쪽 벽): 걸이대 + 활 + 화살통 ──
  const BX = -5.5, BZ = 0.4;
  b.box(BX, 0, BZ, 0.12, 1.7, 0.12, PAL.wood[0], { tex: 'wood' });
  b.box(BX, 0, BZ + 1.1, 0.12, 1.7, 0.12, PAL.wood[0], { tex: 'wood' });
  b.box(BX, 1.4, BZ + 0.55, 0.1, 0.1, 1.3, PAL.wood[2], { tex: 'wood' });
  b.box(BX, 0.5, BZ + 0.55, 0.06, 1.0, 0.07, 0x4a301e, { tex: 'wood' }); // 활
  b.box(BX + 0.02, 0.2, BZ + 0.55, 0.02, 1.4, 0.02, 0xe8dcc0); // 시위
  b.box(BX + 0.12, 0.5, BZ + 0.2, 0.2, 0.8, 0.2, 0x824424, { tex: 'wool' }); // 화살통
  for (let k = 0; k < 3; k++) b.box(BX + 0.12 + (k - 1) * 0.05, 1.3, BZ + 0.2, 0.03, 0.3, 0.03, 0xd8c8a0);
  col.addBox(BX, BZ + 0.55, 0.5, 1.4);

  // ── 생활 소품: 물항아리·바구니·낙타 안장·양털 자루·등잔 ──
  const clay = PAL.clay[2];
  b.box(-5.2, 0, -4.4, 0.6, 0.8, 0.6, clay, { tex: 'soil' });
  b.box(-4.5, 0, -4.7, 0.5, 0.6, 0.5, PAL.clay[1], { tex: 'soil' });
  b.box(-5.0, 0, 4.4, 0.7, 0.4, 0.5, 0xc8a050, { tex: 'reed' });
  b.box(5.0, 0, -4.5, 0.9, 0.5, 0.7, 0x6a5238, { tex: 'wool' });
  b.box(5.0, 0.5, -4.5, 0.7, 0.2, 0.5, 0x92301f, { tex: 'wool' });
  b.box(0.2, 0, -4.7, 0.9, 0.55, 0.6, 0xb8a888, { tex: 'wool' });
  col.addBox(5.0, -4.5, 1.0, 0.8);
  col.addBox(-5.0, -4.5, 1.4, 1.0);
  col.addBox(0.2, -4.7, 1.0, 0.7);
  // 돌 등잔 둘 (입구 양쪽)
  for (const sx of [-1, 1]) {
    b.box(sx * 1.8, 0, 5.0, 0.3, 0.5, 0.3, 0x6a625a, { tex: 'stone' });
    b.box(sx * 1.8, 0.5, 5.0, 0.12, 0.14, 0.12, 0xffc040, { tex: 'flame', jitter: 0, ao: false });
    col.addCircle(sx * 1.8, 5.0, 0.2);
  }

  // ── 먼 진영 장막들 (북·동쪽 밖): 검은 장막과 작은 모닥불 ──
  const far = [[-14, -13, 0.3], [-6, -18, -0.2], [7, -15, 0.5], [16, -9, -0.4], [19, -1, 0.2], [-19, -4, 0.9], [-12, 8, -0.3], [14, 8, 0.6]];
  for (let k = 0; k < far.length; k++) {
    const t = buildNomadTent(k % 3 === 0 ? 0x3a2e26 : k % 3 === 1 ? 0x2c2420 : 0x4a3a2c);
    t.position.set(far[k][0], 0, far[k][1]);
    t.rotation.y = far[k][2];
    root.add(t);
    col.addBox(far[k][0], far[k][1], 4.0, 3.0);
    b.box(far[k][0] + 2.6, 0, far[k][1] + 1.6, 0.4, 0.1, 0.4, 0x2a221c);
    b.box(far[k][0] + 2.6, 0.08, far[k][1] + 1.6, 0.2, 0.2, 0.2, 0xff8a28, { tex: 'flame', jitter: 0, ao: false });
  }
  // 양 우리와 낙타 짐 (원경 생활감)
  b.box(-10.5, 0, -9, 3.0, 0.5, 0.12, PAL.wood[1], { tex: 'wood' });
  b.box(-10.5, 0, -11.5, 3.0, 0.5, 0.12, PAL.wood[1], { tex: 'wood' });
  b.box(-12.0, 0, -10.2, 0.12, 0.5, 2.6, PAL.wood[1], { tex: 'wood' });

  root.add(b.build());

  const anchors: AbrahamTentAnchors = {
    entrance: pt(0.0, 5.5),
    hearth: pt(hx, hz),
    abrahamSeat: pt(SX, SZ + 0.1),
    sandTable: pt(tx, tz),
    sandTableRadius: TABLE_R - 0.12,
    figurineSlots: [pt(tx - 0.7, tz + 0.35), pt(tx, tz - 0.55), pt(tx + 0.7, tz + 0.35)],
    sandTableY: 0.16,
    hangingPole: pt(PX, PZ),
    bowRack: pt(BX + 0.1, BZ + 0.55),
  };

  return {
    root, col, bounds,
    spawn: { x: 0.6, z: 4.3 },
    anchors, hearthLight, embers, smoke,
    update(dt: number, time: number) {
      hearthLight.intensity = 3.0 + Math.sin(time * 9.0) * 0.45 + Math.cos(time * 14.0) * 0.25 + Math.sin(time * 23.0) * 0.12;
      embers.update(dt, time);
      smoke.update(dt, time);
    },
  };
}
