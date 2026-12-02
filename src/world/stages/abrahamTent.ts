import * as THREE from 'three';
import { Collision } from '../collision';
import { PAL } from '../palette';
import { VoxelBuilder } from '../voxel';
import { Px, ditherPick } from '../textures';
import { fbm, hash2, valueNoise } from '../../core/rng';
import { buildFarField, buildHorizonPlane, tintColor } from './common';
import { chapterTimeFor } from '../../game/atmosphere';
import { buildStageGroundPlane } from './scenery12';
import { Emitter, buildStars, sheepskinRug, stripedPanel, bandedPanel, rope, stake, goatTent, camelVox, sheepVox, jarStack, dryStoneWall, glowPatches, pt, type Pt } from '../props/book1Props';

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
  /** 모래판 바벨탑(visuals.setBabelTower 가 짓는 'sand_tower') 배율 — 장막이 찾아서 크게 만든다 */
  towerScale: number;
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
  /**
   * 1권 장별 장막 (docs/BOOK1_SHOTS.md): 0장 밤·화로·사냥 장대 / 1장 전설의 모래판(바벨 모형 도시, 탑 크게) / 10장 새벽·꺼져 가는 불·활과 화살통.
   * 8장 막간은 0장 구성. 새 스폰을 돌려준다
   */
  applyChapter(book: number, chapter: number): { x: number; z: number };
  /** 지금 장막 구성 (0 · 1 · 10) */
  readonly variant: number;
}

const HALF = 28;
const TX = 6.0; // 장막 반폭
const TZN = -5.5; // 뒷벽
const HEARTH = pt(-2.4, -1.0);
const TABLE = pt(2.6, 0.2);
const TABLE_R = 1.8;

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

  // ── 장막 골조: 줄무늬 염소털 벽 3면(뒤·서·동쪽 뒤 절반), 남쪽(카메라 쪽)은 트임 ──
  stripedPanel(b, 0, 0, TZN, TX * 2 + 0.4, 3.0, 0.3, 'x', 0.6, true);
  stripedPanel(b, 0, 3.0, TZN, TX * 2 + 0.6, 0.18, 0.5, 'x', 0.6);
  col.addBox(0, TZN, TX * 2 + 0.4, 0.4);
  bandedPanel(b, -TX, 0, 0, 0.3, 2.6, 11.0, 'z', 0.6);
  bandedPanel(b, -TX, 2.6, 0, 0.5, 0.16, 11.0, 'z', 0.6);
  col.addBox(-TX, 0, 0.4, 11.0);
  // 동쪽: 뒤쪽 절반만 벽, 앞쪽은 걷어 올려 밖이 보임 (z -5.5..-1.0 벽, -1.0..5.5 트임)
  stripedPanel(b, TX, 0, -3.3, 0.3, 2.6, 4.4, 'z', 0.6, true);
  stripedPanel(b, TX, 2.6, -3.3, 0.5, 0.16, 4.4, 'z', 0.6);
  col.addBox(TX, -3.3, 0.4, 4.4);
  // 처마: 벽 바깥으로 비스듬히 내려오는 천(계단식) + 안쪽 짧은 처마 → 위에서 보면 줄무늬 천막 윤곽
  for (let k = 0; k < 2; k++) {
    bandedPanel(b, -TX - 0.35 - k * 0.5, 2.4 - k * 0.7, 0, 0.5, 0.08, 11.4, 'z', 0.6);
    stripedPanel(b, TX + 0.35 + k * 0.5, 2.4 - k * 0.7, -3.3, 0.5, 0.08, 4.6, 'z', 0.6);
    stripedPanel(b, 0, 2.4 - k * 0.7, TZN - 0.4 - k * 0.5, TX * 2 + 1.0, 0.08, 0.5, 'x', 0.6);
  }
  // 서쪽 바깥 기둥 열: 줄무늬 천 아래로 드러나는 장대 리듬
  for (let z = -5; z <= 5.01; z += 1.25) b.box(-TX - 1.3, 0, z, 0.1, 1.9 - Math.abs(z) * 0.03, 0.1, PAL.wood[0], { tex: 'wood', ao: false });
  col.addBox(-TX - 1.1, 0, 2.2, 11.4);
  col.addBox(TX + 1.1, -3.3, 2.2, 4.6);
  col.addBox(0, TZN - 1.1, TX * 2 + 1.0, 2.2);
  stripedPanel(b, -TX + 0.5, 2.5, 0, 1.0, 0.1, 11.2, 'z', 0.6);
  stripedPanel(b, TX - 0.5, 2.5, -3.3, 1.0, 0.1, 4.4, 'z', 0.6);
  // 기둥 (앞쪽 두 기둥은 가로보 없이 낮게 끝나 카메라를 가리지 않음) + 벽 중간 기둥
  for (const [px, pz, h] of [[-TX, 5.4, 3.0], [TX, 5.4, 3.0], [TX, -1.0, 3.2], [-TX, -5.4, 3.4], [TX, -5.4, 3.4], [0, -5.4, 3.6], [-TX, -2.4, 2.9], [-TX, 1.4, 2.9], [-TX, 3.9, 2.9], [TX, -3.2, 2.9], [-3.0, -5.4, 3.5], [3.0, -5.4, 3.5]] as const) {
    b.box(px, 0, pz, 0.2, h, 0.2, PAL.wood[0], { tex: 'wood' });
    col.addCircle(px, pz, 0.2);
  }
  // 마룻대 (뒤쪽 기둥 위를 잇는 보)
  b.box(0, 3.55, -5.4, TX * 2 + 0.4, 0.12, 0.14, PAL.wood[1], { tex: 'wood' });
  // 앞 처마 보는 두지 않는다: 50° 카메라에서 입구 앞 주인공(z≈4.3)의 머리 위를 가로질러 가렸다. 술 장식은 양 끝 기둥에만
  for (const sg of [-1, 1]) for (let k = 0; k < 3; k++) b.box(sg * (TX - 0.25 - k * 0.24), 2.62, 5.5, 0.1, 0.33, 0.05, k % 2 ? 0xc89a4c : 0x92301f, { tex: 'wool', ao: false });
  // 앞 모서리 차양 (좁고 짧게: 사냥감 장대·입구를 가리지 않는 바깥쪽)
  for (const sg of [-1, 1]) for (let k = 0; k < 3; k++) {
    stripedPanel(b, sg * (TX - 0.5), 3.0 - k * 0.35, 5.6 + k * 0.4, 1.0, 0.1, 0.45, 'x', 0.5);
  }
  // 뒤쪽 지붕 한 줄 (뒷벽 위로 비스듬히)
  stripedPanel(b, 0, 3.1, TZN + 0.7, TX * 2 + 0.8, 0.14, 1.9, 'x', 0.6);
  stripedPanel(b, 0, 3.3, TZN + 0.2, TX * 2 + 0.8, 0.14, 1.0, 'x', 0.6);
  // 밧줄과 말뚝 (바깥)
  for (const z of [-3.6, 0.0, 3.5]) { rope(b, -TX - 0.1, 2.55, z, -8.6, 0.25, z + (z < 0 ? -0.8 : 0.8)); stake(b, -8.6, z + (z < 0 ? -0.8 : 0.8)); }
  for (const z of [-3.6]) { rope(b, TX + 0.1, 2.55, z, 8.7, 0.25, z - 0.8); stake(b, 8.7, z - 0.8); }
  rope(b, TX, 3.2, -1.0, 8.8, 0.25, 0.6); stake(b, 8.8, 0.6);
  rope(b, -TX, 3.0, 5.4, -8.2, 0.25, 7.8); stake(b, -8.2, 7.8);
  rope(b, TX, 3.0, 5.4, 8.2, 0.25, 7.8); stake(b, 8.2, 7.8);
  rope(b, -TX, 3.4, -5.4, -8.6, 0.25, -8.0); stake(b, -8.6, -8.0);
  rope(b, TX, 3.4, -5.4, 8.6, 0.25, -8.0); stake(b, 8.6, -8.0);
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
  // 불꽃은 장마다 다르다: 0·1장 활활 타는 불 / 10장 꺼져 가는 불씨 (따로 묶어 켜고 끈다)
  const fb = new VoxelBuilder(4402, false);
  fb.box(hx, 0.06, hz, 0.95, 0.06, 0.95, 0xff4a0c, { tex: 'flame', jitter: 0, ao: false });
  fb.box(hx, 0.1, hz, 0.62, 0.2, 0.62, 0xff5511, { tex: 'flame', jitter: 0, ao: false });
  fb.box(hx - 0.08, 0.26, hz + 0.05, 0.3, 0.26, 0.3, 0xffa828, { tex: 'flame', jitter: 0, ao: false });
  fb.box(hx + 0.04, 0.48, hz - 0.04, 0.14, 0.22, 0.14, 0xffe080, { tex: 'flame', jitter: 0, ao: false });
  fb.box(hx + 0.1, 0.62, hz + 0.02, 0.08, 0.2, 0.08, 0xfff0b0, { tex: 'flame', jitter: 0, ao: false });
  const fireG = fb.build(false, false);
  const eb = new VoxelBuilder(4403, false);
  eb.box(hx, 0.06, hz, 0.8, 0.05, 0.8, 0x5a2210, { ao: false });
  for (let k = 0; k < 7; k++) eb.box(hx + (hash2(k, 1, 2311) - 0.5) * 0.6, 0.08, hz + (hash2(k, 2, 2311) - 0.5) * 0.6, 0.12, 0.05, 0.12, k % 3 ? 0xb8380c : 0xff7a1c, { tex: 'flame', jitter: 0, ao: false });
  eb.box(hx - 0.05, 0.1, hz, 0.16, 0.1, 0.16, 0xff8a28, { tex: 'flame', jitter: 0, ao: false });
  const emberG = eb.build(false, false);
  emberG.visible = false;
  root.add(fireG, emberG);
  // 장작 쌓임 + 도끼 (화로 옆)
  b.box(hx + 1.5, 0, hz + 0.6, 0.8, 0.22, 0.3, PAL.bark[3], { tex: 'bark' });
  b.box(hx + 1.55, 0.22, hz + 0.6, 0.7, 0.2, 0.28, PAL.bark[2], { tex: 'bark' });
  col.addCircle(hx, hz, 0.95);
  // 감쇠를 낮춰(1.3) 화로 빛이 장막 안 깔개·인물까지 닿게 — 밤이어도 주인공·모래판이 한눈에 읽힌다
  const hearthLight = new THREE.PointLight(0xff8a3a, 5.0, 14.0, 1.3);
  hearthLight.position.set(hx, 0.9, hz);
  root.add(hearthLight);
  const embers = new Emitter(26, hx, 0.4, hz, 0.5, 1.1, 2.4, 0xffa040, 2, 0.95, true);
  const smoke = new Emitter(14, hx, 0.9, hz, 0.4, 0.55, 4.2, 0x6a6460, 3, 0.28, false);
  root.add(embers.points, smoke.points);

  // ── 장막 안 등잔대 (화로와 모래판 사이 뒤쪽): 장막 안 전체를 따뜻하게 받쳐 주는 두 번째 불빛 ──
  const LX = 0.4, LZ = -2.3;
  b.box(LX, 0, LZ, 0.36, 0.12, 0.36, 0x6a625a, { tex: 'stone' });
  b.box(LX, 0.12, LZ, 0.08, 1.5, 0.08, PAL.wood[2], { tex: 'wood' });
  b.box(LX, 1.62, LZ, 0.36, 0.08, 0.36, 0x8a6a3a, { tex: 'metal' });
  b.box(LX, 1.7, LZ, 0.14, 0.16, 0.14, 0xffc040, { tex: 'flame', jitter: 0, ao: false });
  col.addCircle(LX, LZ, 0.25);
  const lampLight = new THREE.PointLight(0xffb060, 4.2, 11.0, 1.2);
  lampLight.position.set(LX, 2.0, LZ + 0.4);
  root.add(lampLight);

  // ── 양가죽 깔개 ──
  sheepskinRug(b, -4.1, -2.6, 0.3, 1.0);
  sheepskinRug(b, 4.6, -3.2, -0.4, 0.9, 0x9a8a64);
  sheepskinRug(b, -4.3, 2.4, 1.2, 0.9, 0xa49470);
  sheepskinRug(b, 1.0, -2.8, 0.1, 0.8, 0xb0a07c);
  sheepskinRug(b, 4.7, 2.0, 0.6, 0.85);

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
  const sand = new THREE.Mesh(new THREE.CircleGeometry(TABLE_R - 0.12, 40), new THREE.MeshLambertMaterial({ map: sandTexture(), emissive: 0x3a2e1c }));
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

  // ── 바깥 진영의 밤: 먼 검은 장막과 작은 모닥불, 양 우리·낙타·항아리·돌담 (카메라 아래쪽 전경) ──
  const far = [[-14, -13, 0.3], [-6, -18, -0.2], [7, -15, 0.5], [16, -9, -0.4], [19, -1, 0.2], [-19, -4, 0.9], [-12, 8, -0.3], [14, 8, 0.6]];
  const glows: [number, number, number][] = [];
  for (let k = 0; k < far.length; k++) {
    goatTent(b, far[k][0], far[k][1], far[k][2], 1.0);
    col.addBox(far[k][0], far[k][1], 4.0, 3.0);
    b.box(far[k][0] + 2.6, 0, far[k][1] + 1.6, 0.4, 0.1, 0.4, 0x2a221c);
    b.box(far[k][0] + 2.6, 0.08, far[k][1] + 1.6, 0.2, 0.2, 0.2, 0xff8a28, { tex: 'flame', jitter: 0, ao: false });
    glows.push([far[k][0] + 2.6, far[k][1] + 1.6, 1.8]);
  }
  // 전경 뒤쪽 장막 셋 (플레이어가 입구 쪽으로 나오면 화면 아래에 보임)
  for (const f of [[-7.5, 14.5, 0.25], [3.5, 16.5, -0.15], [11, 14, -0.5]]) {
    goatTent(b, f[0], f[1], f[2], 1.15);
    b.box(f[0] + 3.0, 0, f[1] + 2.0, 0.45, 0.1, 0.45, 0x2a221c);
    b.box(f[0] + 3.0, 0.08, f[1] + 2.0, 0.24, 0.22, 0.24, 0xff8a28, { tex: 'flame', jitter: 0, ao: false });
    glows.push([f[0] + 3.0, f[1] + 2.0, 2.0]);
  }
  // 낮은 돌담 (가운데 길은 터 둠)
  dryStoneWall(b, null, -11, 11, 10.2, -1.6, 2.4);
  // 양 우리 (왼쪽 전경): 말뚝·가로대·양 여섯
  const PENX0 = -11.5, PENX1 = -5.2, PENZ0 = 8.6, PENZ1 = 12.4;
  for (let x = PENX0; x <= PENX1 + 0.01; x += 1.05) for (const z of [PENZ0, PENZ1]) b.box(x, 0, z, 0.12, 0.85, 0.12, PAL.wood[1], { tex: 'wood' });
  for (let z = PENZ0; z <= PENZ1 + 0.01; z += 0.95) for (const x of [PENX0, PENX1]) b.box(x, 0, z, 0.12, 0.85, 0.12, PAL.wood[1], { tex: 'wood' });
  for (const z of [PENZ0, PENZ1]) { b.box((PENX0 + PENX1) / 2, 0.3, z, PENX1 - PENX0, 0.07, 0.07, PAL.wood[2], { tex: 'wood' }); b.box((PENX0 + PENX1) / 2, 0.62, z, PENX1 - PENX0, 0.07, 0.07, PAL.wood[2], { tex: 'wood' }); }
  for (const x of [PENX0, PENX1]) { b.box(x, 0.3, (PENZ0 + PENZ1) / 2, 0.07, 0.07, PENZ1 - PENZ0, PAL.wood[2], { tex: 'wood' }); b.box(x, 0.62, (PENZ0 + PENZ1) / 2, 0.07, 0.07, PENZ1 - PENZ0, PAL.wood[2], { tex: 'wood' }); }
  for (let k = 0; k < 7; k++) sheepVox(b, -10.4 + (k % 4) * 1.5 + hash2(k, 1, 4411) * 0.5, 9.6 + Math.floor(k / 4) * 1.6 + hash2(k, 2, 4411) * 0.5, hash2(k, 3, 4411) * 6.28, 1.15);
  // 묶여 쉬는 낙타 (오른쪽 전경) + 말뚝·고삐 + 짐
  camelVox(b, 7.0, 9.0, -2.4, 1.2);
  stake(b, 5.4, 8.4, 0.5);
  rope(b, 5.4, 0.45, 8.4, 6.5, 1.9, 9.3, 0x6a5238);
  b.box(8.9, 0, 9.6, 0.9, 0.55, 0.7, 0x6a5238, { tex: 'wool' });
  b.box(9.0, 0.55, 9.6, 0.6, 0.3, 0.5, 0x92301f, { tex: 'wool' });
  // 쌓은 항아리와 곡식 자루
  jarStack(b, -4.2, 8.9, 3);
  jarStack(b, 4.6, 9.0, 2);
  b.box(-3.2, 0, 9.1, 0.7, 0.45, 0.5, 0xb8a888, { tex: 'wool' });
  b.box(-2.7, 0, 9.0, 0.6, 0.38, 0.5, 0xa89878, { tex: 'wool' });
  b.box(3.4, 0, 9.0, 0.5, 0.7, 0.5, 0xa86a44, { tex: 'soil' });
  // 입구 앞 작은 모닥불 자리 (식은 재)
  b.box(-2.2, 0, 7.4, 0.8, 0.08, 0.8, 0x2a221c);
  // 근경 (카메라 쪽 모래): 깔개·항아리·안장 주머니·낮은 화로 불씨
  b.box(-1.0, 0.01, 6.9, 2.6, 0.04, 1.5, 0x92301f, { tex: 'wool', ao: false });
  b.box(-1.0, 0.05, 6.9, 2.0, 0.02, 0.9, 0xc89a4c, { tex: 'wool', ao: false });
  b.box(3.0, 0.01, 7.0, 2.0, 0.04, 1.3, 0x2c5a88, { tex: 'wool', ao: false });
  b.box(3.0, 0.05, 7.0, 1.4, 0.02, 0.7, 0xb8a888, { tex: 'wool', ao: false });
  b.box(-6.0, 0.01, 6.6, 1.8, 0.04, 1.2, 0x7a2418, { tex: 'wool', ao: false });
  b.box(5.2, 0, 6.4, 0.5, 0.55, 0.4, 0x6a5238, { tex: 'wool' });
  b.box(5.7, 0, 6.5, 0.45, 0.5, 0.4, 0x92301f, { tex: 'wool' });
  b.box(5.45, 0.5, 6.45, 0.7, 0.14, 0.3, 0xb8a888, { tex: 'wool' });
  jarStack(b, -5.4, 7.5, 2);
  b.box(-4.4, 0, 7.4, 0.5, 0.7, 0.5, 0xa86a44, { tex: 'soil' });
  b.box(-4.4, 0.7, 7.4, 0.24, 0.08, 0.24, 0x5a3a28, { tex: 'soil', ao: false });
  // 낮은 화로: 다리 셋 + 숯 (바닥에 붉은 빛이 번진다. 화덕보다 훨씬 어둡게)
  for (const [lx, lz] of [[-0.2, -0.2], [0.2, -0.2], [0, 0.22]] as const) b.box(1.5 + lx, 0, 7.8 + lz, 0.06, 0.3, 0.06, 0x2a221c, { tex: 'metal', ao: false });
  b.box(1.5, 0.3, 7.8, 0.6, 0.1, 0.6, 0x3a3028, { tex: 'metal' });
  b.box(1.5, 0.4, 7.8, 0.44, 0.06, 0.44, 0xd04a14, { tex: 'flame', jitter: 0, ao: false });
  root.add(glowPatches([[1.5, 7.8, 1.9]], 0xc85a20, 0.38));

  // 빛: 화로 밑 빛무리 + 장막 트임에서 모래로 흘러나온 불빛 + 먼 모닥불
  const hearthGlow = glowPatches([[HEARTH.x, HEARTH.z, 2.6], [HEARTH.x, HEARTH.z, 1.3]], 0xff7a28, 0.9);
  root.add(hearthGlow);
  root.add(glowPatches([[0.4, 6.4, 3.8], [0.8, 8.2, 3.2], [0.4, 10.0, 2.6], [-1.8, 5.0, 1.3], [1.8, 5.0, 1.3]], 0xd88a40, 0.5, 0.045));
  root.add(glowPatches(glows, 0xff8a30, 0.55, 0.05));

  // ── 1장 전설의 모래판: 시날 평지 모형 (강줄기·흙벽돌 집 무리·벽돌 가마·일꾼 행렬 자리) — 탑은 장 논리가 가운데에 쌓는다 ──
  const lb = new VoxelBuilder(4404, false);
  const ty0 = 0.16;
  for (let k = 0; k < 13; k++) { // 강 (모래판 북쪽 가장자리를 따라 굽이침)
    const a = -2.6 + k * 0.17;
    lb.box(TABLE.x + Math.cos(a) * 1.4, ty0, TABLE.z + Math.sin(a) * 1.4, 0.3, 0.025, 0.24, 0x3a7ab0, { ao: false, jitter: 0 });
  }
  // 시날 성읍 모형: 탑을 둘러싼 흙벽돌 집 (모래판 가장자리 고리) + 탑 기단 (장 논리가 이 위에 벽돌 열 단을 쌓는다)
  for (let k = 0; k < 14; k++) {
    const a = k * Math.PI * 2 / 14 + 0.2, r = 1.28 + (k % 2) * 0.16, h = 0.16 + hash2(k, 1, 2321) * 0.22;
    if (Math.sin(a) < -0.55) continue; // 북쪽은 강
    const hx2 = TABLE.x + Math.cos(a) * r, hz2 = TABLE.z + Math.sin(a) * r;
    lb.box(hx2, ty0, hz2, 0.3, h, 0.26, k % 3 ? 0xa47448 : 0xb88a58, { tex: 'brick', ao: false });
    lb.box(hx2, ty0 + h, hz2, 0.32, 0.025, 0.28, 0xd8b480, { ao: false });
    if (k % 4 === 0) lb.box(hx2, ty0 + h + 0.025, hz2, 0.12, 0.08, 0.12, 0xb88a58, { ao: false });
  }
  lb.box(TABLE.x, ty0, TABLE.z, 1.2, 0.06, 1.2, 0x8a5a34, { tex: 'brick', ao: false });   // 탑 기단
  lb.box(TABLE.x, ty0 + 0.06, TABLE.z + 0.7, 0.34, 0.03, 0.5, 0x9a6a40, { ao: false });  // 기단 오르는 경사로
  lb.box(TABLE.x - 0.95, ty0, TABLE.z + 0.05, 0.3, 0.22, 0.3, 0x6a3a1e, { tex: 'brick', ao: false }); // 벽돌 가마
  lb.box(TABLE.x - 0.95, ty0 + 0.05, TABLE.z + 0.21, 0.14, 0.08, 0.02, 0xff7a1c, { tex: 'flame', jitter: 0, ao: false });
  for (let k = 0; k < 6; k++) lb.box(TABLE.x - 0.85 + k * 0.1, ty0, TABLE.z + 0.55 + (k % 2) * 0.08, 0.09, 0.05, 0.06, 0xb07a48, { ao: false }); // 벽돌 더미
  // 모래판 둘레: 이야기 막대(가리키는 지팡이)와 기름 등잔 둘 — 전설의 판이 장막 안 무대로 읽히게
  lb.box(TABLE.x + 2.05, 0, TABLE.z - 0.7, 0.06, 1.3, 0.06, PAL.wood[2], { tex: 'wood' });
  for (const [lx, lz] of [[TABLE.x - 2.05, TABLE.z + 0.9], [TABLE.x + 1.9, TABLE.z + 1.1]] as const) {
    lb.box(lx, 0, lz, 0.26, 0.55, 0.26, 0x6a625a, { tex: 'stone' });
    lb.box(lx, 0.55, lz, 0.12, 0.14, 0.12, 0xffc040, { tex: 'flame', jitter: 0, ao: false });
  }
  const legendG = lb.build();
  legendG.visible = false;
  root.add(legendG);
  // 모래판 등잔 둘의 빛: 탑과 모형 도시를 앞에서 비춘다 (1장에만 — 광원 수는 그대로, 세기만 바꾼다)
  const legendLight = new THREE.PointLight(0xffb868, 0, 9.0, 1.2);
  legendLight.position.set(TABLE.x + 0.4, 2.2, TABLE.z + 1.9);
  root.add(legendLight);
  const legendGlow = glowPatches([[TABLE.x, TABLE.z, 2.6]], 0xffc070, 0.35);
  legendGlow.visible = false;
  root.add(legendGlow);

  // ── 10장 새벽: 걷어 올린 입구로 드는 새벽빛 + 화로 곁에 꺼내 놓은 에서의 활·화살통·봇짐 (집어 들 물건이 크게 보이게) ──
  const db = new VoxelBuilder(4405, false);
  const BWX = -4.1, BWZ = 2.1;
  db.box(BWX, 0, BWZ, 2.5, 0.05, 1.4, 0xd8c8a0, { tex: 'wool', ao: false }); // 깔아 둔 흰 양털 (활이 도드라지게)
  db.at(BWX, 0.08, BWZ, 0.25, () => {
    db.box(0, 0.02, 0, 2.1, 0.1, 0.14, 0x3a2414, { tex: 'wood' });       // 큰 활 (뉘어 놓음)
    db.box(-1.05, 0.02, 0.16, 0.14, 0.1, 0.3, 0x3a2414, { tex: 'wood' });
    db.box(1.05, 0.02, 0.16, 0.14, 0.1, 0.3, 0x3a2414, { tex: 'wood' });
    db.box(0, 0.05, 0.31, 2.1, 0.03, 0.03, 0x2a1a10, { ao: false });      // 시위
    db.box(0.1, 0.02, -0.05, 0.16, 0.12, 0.12, 0x9a6a3a, { tex: 'wool' }); // 줌통 감개
  });
  db.box(BWX + 0.75, 0, BWZ - 0.5, 0.38, 1.0, 0.38, 0xa83a1c, { tex: 'wool' }); // 화살통 (세움, 붉은 가죽)
  for (let k = 0; k < 5; k++) db.box(BWX + 0.65 + (k % 3) * 0.09, 1.0, BWZ - 0.55 + Math.floor(k / 3) * 0.11, 0.04, 0.34, 0.04, 0x6a4a2a);
  for (let k = 0; k < 5; k++) db.box(BWX + 0.65 + (k % 3) * 0.09, 1.3, BWZ - 0.55 + Math.floor(k / 3) * 0.11, 0.09, 0.12, 0.03, 0xf4ecd8, { ao: false }); // 흰 깃
  db.box(BWX - 0.55, 0, BWZ - 0.4, 0.6, 0.5, 0.45, 0x6a5238, { tex: 'wool' }); // 봇짐
  db.box(BWX - 0.55, 0.5, BWZ - 0.4, 0.4, 0.12, 0.3, 0xb8a888, { tex: 'wool' });
  const dawnG = db.build();
  dawnG.visible = false;
  root.add(dawnG);
  const dawnLight = glowPatches([[0.4, 6.4, 3.4], [0.2, 4.0, 2.4], [-0.4, 1.8, 1.6]], 0xffb8a8, 0.32, 0.05);
  dawnLight.visible = false;
  root.add(dawnLight);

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
    towerScale: 2.2,
  };
  const spawn = { x: 0.6, z: 4.3 };
  /** 화로 세기 (1 = 활활, 0.3 = 꺼져 가는 불) — update 가 깜빡임에 곱한다 */
  let fire = 1;
  let variant = 0;
  let tower: THREE.Object3D | null = null;
  let towerLook = 0;

  const applyChapter = (book: number, chapter: number): { x: number; z: number } => {
    variant = book === 1 && (chapter === 1 || chapter === 10) ? chapter : 0;
    const dying = variant === 10;
    fireG.visible = !dying; emberG.visible = dying;
    fire = dying ? 0.32 : 1;
    embers.points.visible = !dying;
    legendG.visible = legendGlow.visible = variant === 1;
    legendLight.intensity = variant === 1 ? 6 : 0;
    dawnG.visible = dawnLight.visible = dying;
    (hearthGlow.material as THREE.Material & { opacity: number }).opacity = dying ? 0.35 : 0.9;
    // 10장: 집어 들 활은 화로 곁에 꺼내 놓은 것 (벽 걸이가 아니라) — 화로·아브라함·활이 한 화면에
    if (dying) { anchors.bowRack.x = BWX; anchors.bowRack.z = BWZ; } else { anchors.bowRack.x = BX + 0.1; anchors.bowRack.z = BZ + 0.55; }
    if (variant === 1) { spawn.x = TABLE.x + 1.0; spawn.z = TABLE.z + 2.4; }
    else if (dying) { spawn.x = HEARTH.x + 1.4; spawn.z = HEARTH.z + 1.6; }
    else { spawn.x = 0.6; spawn.z = 4.3; }
    return spawn;
  };
  // 장 흐름이 부르지 않으면: 새벽 시간대(10장)면 10장 구성, 아니면 0장 구성 (1장은 모래판에 탑이 생기면 알아챈다)
  applyChapter(1, chapterTimeFor('abraham_tent') === 'dawn' ? 10 : 0);

  return {
    // 무대 경계(보이는 장막 터): 걸을 수 있는 곳(col.bounds, 남쪽 8)보다 남쪽으로 넓다 — 장막 앞 양 우리 돌담(z 10.2)·양 떼·낙타·항아리까지가
    // 이 터의 풍경이다 (세로 화면에서 화면 아래에 들어오는 그곳은 지도 밖이 아니다). 그 너머(장막촌 원경·둘레 능선)는 경계 밖
    root, col, bounds: { ...bounds, maxZ: 11.6 },
    spawn,
    anchors, hearthLight, embers, smoke,
    get variant() { return variant; },
    applyChapter,
    update(dt: number, time: number) {
      hearthLight.intensity = (5.0 + Math.sin(time * 9.0) * 0.45 + Math.cos(time * 14.0) * 0.25 + Math.sin(time * 23.0) * 0.12) * fire;
      embers.update(dt, time);
      smoke.update(dt, time);
      // 모래판 바벨탑: 장 논리(visuals)가 처음 쌓을 때 생긴다 — 찾아서 모래판을 채우는 크기로 (한 번)
      if (!tower && (++towerLook & 7) === 0) {
        const ch = root.children;
        for (let k = ch.length - 1; k >= 0; k--) if (ch[k].name === 'sand_tower') { tower = ch[k]; break; }
        if (tower) {
          tower.scale.setScalar(anchors.towerScale);
          if (variant !== 1) applyChapter(1, 1);
        }
      }
    },
  };
}
