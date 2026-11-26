import * as THREE from 'three';
import { VoxelBuilder } from '../voxel';
import { PAL, PAL_REGION } from '../palette';
import { Collision } from '../collision';
import * as P from '../props';
import { buildFarField, buildHorizonPlane, scatterGroundCover } from './common';
import {
  createStageGroundMesh,
  buildPerimeterRidges,
  buildMudbrickBuilding,
  buildSmokeColumn,
  buildTorchStand,
  buildStoragePropCluster,
} from './scenery36';
import { fbm, hash2, valueNoise } from '../../core/rng';
import { Dressing } from './dressing';

export interface SodomStage {
  root: THREE.Group;
  col: Collision;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  lotHouse: THREE.Group;
  saltPillar: THREE.Group;
  /** Separated smoke columns and burning street debris (hidden before destruction) */
  destructionGroup: THREE.Group;
  sulfurLights: THREE.PointLight[];
  /** Controls sulfurLights flickering in update(); toggled by setSodomDestructionVisible */
  destructionActive: boolean;
  update: (dt: number, time: number) => void;
}

export type SodomDestructionTarget =
  | SodomStage
  | { readonly sodomDetails?: SodomStage | null }
  | { readonly stageManager?: { readonly stage?: { readonly sodomDetails?: SodomStage | null } | null } | null }
  | null
  | undefined;

/**
 * Toggle Sodom's destruction layer (smoke columns, burning street debris at (3,0,2), and sulfurLights).
 * Mirrors setSodomSaltPillarVisible's null-safe pattern; defaults to OFF (pre-destruction).
 * Accepts SodomStage directly, StageInfo, or SceneContext.
 */
export function setSodomDestructionVisible(stage: SodomDestructionTarget, on: boolean): void {
  let details: SodomStage | null | undefined;
  if (!stage) {
    details = null;
  } else if ('destructionGroup' in stage) {
    details = stage;
  } else if ('sodomDetails' in stage) {
    details = stage.sodomDetails;
  } else if ('stageManager' in stage) {
    details = stage.stageManager?.stage?.sodomDetails;
  }
  if (!details) return;
  if (details.destructionGroup) details.destructionGroup.visible = on;
  details.destructionActive = on;
  const lights = details.sulfurLights;
  if (!lights) return;
  for (let i = 0; i < lights.length; i++) {
    const light = lights[i];
    // 빛은 늘 켜 둔 채 세기만 바꾼다: visible 을 바꾸면 활성 광원 수가 달라져 셰이더가 다시 컴파일된다(컷신 중 끊김)
    light.intensity = on ? 2.4 : 0;
  }
}

const SODOM_HALF = 18;

/** High-resolution Sodom ground: wet dark basalt/slate flagstone alleys, grand gate plaza, subtle damp sheen */
function buildSodomGroundMesh(): THREE.Mesh {
  const resolution = 480;
  const alleyStones = [0x3c3a46, 0x464350, 0x504c5a, 0x35333e, 0x42404d] as const;
  const plazaStones = [0x4a4754, 0x54505e, 0x413f4b, 0x5c5866] as const;

  return createStageGroundMesh(SODOM_HALF, resolution, (x, z, _u, _v, i, j) => {
    // 1. Base outer volcanic slate-earth margin (blends into purple-slate perimeter cliffs)
    const nBase = fbm(x / 7, z / 7, 201, 2) * 0.5 + valueNoise(i / 14, j / 14, 202) * 0.3 + hash2(i, j, 203) * 0.2;
    let c = nBase > 0.64 ? 0x4a4552 : nBase > 0.38 ? 0x3e3a46 : 0x33303b;

    const hGrit = hash2(i, j, 205);
    if (hGrit < 0.018) c = 0x26242e;
    else if (hGrit > 0.984) c = 0x5e5a68;

    // 2. Wet dark flagstone city alleys (|x| <= 14.4, z: -10.8 .. +12.2)
    if (Math.abs(x) <= 14.4 && z >= -10.8 && z <= 12.2) {
      const cellW = 11;
      const cellH = 9;
      const row = Math.floor(j / cellH);
      const off = (row & 1) !== 0 ? 5 : 0;
      const si = i + off;
      const li = si % cellW;
      const lj = j % cellH;
      const wear = fbm(x / 5.4, z / 5.4, 211, 2);

      if (li === 0 || lj === 0) {
        c = 0x23212b; // damp mortar seam
      } else if (wear > 0.78) {
        // Worn alley grit between weathered slabs
        c = hash2(i, j, 213) > 0.5 ? 0x33303a : 0x2c2933;
      } else {
        const slabHash = hash2(Math.floor(si / cellW), row, 215);
        c = alleyStones[Math.floor(slabHash * alleyStones.length)];
        if (li === 1 || lj === 1) c = 0x5c5b6c; // subtle damp beveled stone edge
        if (hash2(i, j, 217) < 0.028) c = 0x292732; // fine weathering crack
      }

      // Damp puddles & cool twilight moisture sheen across stone alleys
      const wet = fbm(x / 4.2 + 3.1, z / 4.2 - 1.7, 221, 2);
      if (wet > 0.56) {
        if (li === 0 || lj === 0) {
          c = 0x1c1b24;
        } else if (wet > 0.67) {
          // Glossy shallow puddle reflecting Sodom's twilight sky
          c = (li === 1 || lj === 1) ? 0x6c748e : (hash2(i, j, 223) < 0.14 ? 0x5c647e : 0x2b2e3c);
        } else {
          // Darkened damp stone transition
          c = (li === 1 || lj === 1) ? 0x585e74 : 0x323340;
        }
      }
    }

    // 3. Grand basalt ashlar gate plaza (z: -10.0 .. -3.6, |x| < 6.8)
    if (z >= -10.0 && z <= -3.6 && Math.abs(x) < 6.8) {
      const cell = 13;
      const row = Math.floor(j / cell);
      const si = i + ((row & 1) !== 0 ? 6 : 0);
      const li = si % cell;
      const lj = j % cell;
      if (li === 0 || lj === 0) {
        c = 0x201e28; // deep wet stone joint
      } else {
        const tone = plazaStones[Math.floor(hash2(Math.floor(si / cell), row, 241) * plazaStones.length)];
        c = (li === 1 || lj === 1) ? 0x6e6f80 : tone;
        if (hash2(i, j, 243) < 0.025) c = 0x2a2733;
      }
      const plazaWet = fbm(x / 3.8, z / 3.8, 247, 2);
      if (plazaWet > 0.64 && li !== 0 && lj !== 0) {
        c = (li === 1 || lj === 1) ? 0x747c96 : 0x333646;
      }
    }

    // 4. Subtle pale weathered mineral dust near southeast escape hill (around 8.5, 7.5)
    const dSalt = Math.hypot(x - 8.5, z - 7.5);
    if (dSalt < 5.2) {
      const saltNoise = fbm(x * 1.5, z * 1.5, 231, 2);
      if (saltNoise > 0.48 + (dSalt / 5.2) * 0.36) {
        c = saltNoise > 0.7 ? 0x7c7882 : 0x67646f;
        if (hash2(i, j, 233) < 0.05) c = 0x928e96;
      }
    }

    return c;
  });
}

/**
 * Book 4 Sodom City Gate & Alley 3D voxel stage
 */
export function buildSodomStage(): SodomStage {
  const root = new THREE.Group();
  const col = new Collision();
  const vb = new VoxelBuilder(16, false); // TD=16
  const reg = PAL_REGION.SODOM_NEGEV;

  // 1. Sodom horizon plane and high-resolution wet dark flagstone ground mesh
  root.add(buildHorizonPlane(0x7a4e5e, 360, -0.05, 0.2));
  root.add(buildSodomGroundMesh());

  buildFarField(root, SODOM_HALF, {
    seed: 4,
    pal: [0x2e3040, 0x40465a, 0x5c6076, 0x7a7e92],
    tex: 'cliff',
    accents: [0x4a3c4c],
    haze: 0x7a4e5e,
    depth: 44,
    ground: 0x423d4a,
    rim: { min: 3.0, max: 5.5, south: 0.45, openNorth: true },
  });

  // 2. Outer perimeter boundary colliders (south/east/west)
  buildPerimeterRidges(vb, col, SODOM_HALF, [0x4e3c50, 0x645064, 0x7a5a5c, 0x3c3042], {
    seed: 401,
    minH: 3.8,
    maxH: 7.2,
    tex: 'cliff',
    openNorth: true,
  });

  // 3. Northern massive defense wall & twin gatehouse towers (x: -18 .. 18, z: -11 .. -14)
  const wallZ = -11.5;
  const wallH = 6.8;
  // Left wall
  vb.box(-11, 0, wallZ, 14, wallH, 3.2, 0x9a9088, { tex: 'stone' });
  col.addBox(-11, wallZ, 14, 3.5);
  for (let bx = -17; bx <= -5; bx += 2.0) {
    vb.box(bx, wallH, wallZ, 1.2, 0.9, 0.6, 0xb0a496, { tex: 'stone' });
  }

  // Right wall
  vb.box(11, 0, wallZ, 14, wallH, 3.2, 0x9a9088, { tex: 'stone' });
  col.addBox(11, wallZ, 14, 3.5);
  for (let bx = 5; bx <= 17; bx += 2.0) {
    vb.box(bx, wallH, wallZ, 1.2, 0.9, 0.6, 0xb0a496, { tex: 'stone' });
  }

  // Twin gatehouse towers (x = -3.5 and +3.5, height 9.2)
  const towerH = 9.2;
  vb.box(-3.5, 0, wallZ, 3.2, towerH, 4.2, 0xb0a496, { tex: 'stone' });
  col.addBox(-3.5, wallZ, 3.4, 4.4);
  vb.box(-3.5, towerH, wallZ - 1.8, 3.2, 0.8, 0.5, PAL.stone[3], { tex: 'stone' });
  vb.box(-3.5, towerH, wallZ + 1.8, 3.2, 0.8, 0.5, PAL.stone[3], { tex: 'stone' });
  vb.box(-4.8, towerH, wallZ, 0.5, 0.8, 3.6, PAL.stone[3], { tex: 'stone' });
  vb.box(-3.5, 6.2, wallZ + 2.12, 0.6, 1.0, 0.08, 0xffa030, { tex: 'glow' });

  vb.box(3.5, 0, wallZ, 3.2, towerH, 4.2, 0xb0a496, { tex: 'stone' });
  col.addBox(3.5, wallZ, 3.4, 4.4);
  vb.box(3.5, towerH, wallZ - 1.8, 3.2, 0.8, 0.5, PAL.stone[3], { tex: 'stone' });
  vb.box(3.5, towerH, wallZ + 1.8, 3.2, 0.8, 0.5, PAL.stone[3], { tex: 'stone' });
  vb.box(4.8, towerH, wallZ, 0.5, 0.8, 3.6, PAL.stone[3], { tex: 'stone' });
  vb.box(3.5, 6.2, wallZ + 2.12, 0.6, 1.0, 0.08, 0xffa030, { tex: 'glow' });

  // Gate arch, lintel, and heavy bronze-strapped timber double doors
  vb.box(0, 4.8, wallZ, 4.2, 2.6, 3.6, PAL.stone[3], { tex: 'stone' });
  vb.box(-1.1, 0, wallZ, 2.0, 4.8, 0.45, PAL.wood[0], { tex: 'wood' });
  vb.box(1.1, 0, wallZ, 2.0, 4.8, 0.45, PAL.wood[0], { tex: 'wood' });
  vb.box(0, 2.4, wallZ + 0.25, 3.8, 0.3, 0.12, 0x9a7a40, { tex: 'metal' });
  vb.box(0, 1.2, wallZ + 0.25, 3.8, 0.15, 0.12, 0x9a7a40, { tex: 'metal' });
  col.addBox(-1.3, wallZ, 1.8, 1.0);
  col.addBox(1.3, wallZ, 1.8, 1.0);

  // 3-1. Wall & tower facade masonry courses, windows, side doors, balconies, cracks, braziers
  const faceZ = wallZ + 1.6 + 0.03;
  const towerFaceZ = wallZ + 2.1 + 0.03;
  const darkB = 0x3c3a46, lightB = 0xd8c4a0;
  for (const sx of [-1, 1]) {
    vb.box(sx * 11, 0, faceZ, 14, 1.0, 0.1, darkB, { tex: 'stone' });
    for (let r = 0; r < 4; r++) vb.box(sx * 11, 1.0 + r * 1.35, faceZ, 14, 0.28, 0.1, r % 2 ? lightB : 0xc0a888, { tex: 'stone' });
    vb.box(sx * 11, wallH - 0.4, faceZ + 0.1, 14, 0.4, 0.3, 0xe0cca8, { tex: 'stone' });
  }
  for (const tx of [-3.5, 3.5]) {
    vb.box(tx, 0, towerFaceZ, 3.2, 1.2, 0.1, darkB, { tex: 'stone' });
    for (let r = 0; r < 6; r++) vb.box(tx, 1.2 + r * 1.3, towerFaceZ, 3.2, 0.26, 0.1, r % 2 ? lightB : 0xc0a888, { tex: 'stone' });
    vb.box(tx, towerH - 0.5, towerFaceZ + 0.1, 3.6, 0.5, 0.35, 0xe0cca8, { tex: 'stone' });
  }
  const windowAt = (wx: number, wy: number, fz: number, lit: boolean): void => {
    vb.box(wx, wy, fz, 0.9, 1.3, 0.12, 0x24202a);
    vb.box(wx, wy + 1.3, fz + 0.04, 1.2, 0.22, 0.2, 0xe4d2ae, { tex: 'stone' });
    vb.box(wx, wy - 0.18, fz + 0.08, 1.2, 0.18, 0.3, 0xd8c4a0, { tex: 'stone' });
    if (lit) {
      vb.box(wx, wy + 0.1, fz + 0.07, 0.66, 1.0, 0.05, 0xffb040, { tex: 'glow' });
      vb.box(wx, wy + 1.55, fz + 0.04, 0.5, 1.4, 0.06, 0x1c1814);
    } else {
      vb.box(wx, wy + 0.2, fz + 0.06, 0.6, 0.9, 0.04, 0x15121a);
    }
  };
  for (let k = 0; k < 6; k++) {
    const wxL = -16.6 + k * 2.3, wxR = 5.6 + k * 2.3;
    if (wxL < -5.6) { windowAt(wxL, 2.5, faceZ, hash2(k, 1, 915) < 0.4); windowAt(wxL + 1.1, 4.4, faceZ, hash2(k, 2, 915) < 0.5); }
    if (wxR > 5.4 && wxR < 17) { windowAt(wxR, 2.5, faceZ, hash2(k, 3, 915) < 0.4); windowAt(wxR + 1.1, 4.4, faceZ, hash2(k, 4, 915) < 0.5); }
  }
  for (const tx of [-3.5, 3.5]) { windowAt(tx - 0.8, 7.2, towerFaceZ, true); windowAt(tx + 0.8, 7.2, towerFaceZ, false); }
  for (const dx of [-9.2, 9.2]) {
    vb.box(dx, 0, faceZ, 1.5, 2.5, 0.14, 0x1e1a1c);
    vb.box(dx, 2.5, faceZ, 1.9, 0.3, 0.24, 0xe4d2ae, { tex: 'stone' });
    vb.box(dx, 0, faceZ + 0.2, 2.2, 0.14, 0.7, 0xb8a484, { tex: 'stone' });
    vb.box(dx - 1.2, 0, faceZ + 0.1, 0.18, 2.5, 0.2, 0xd8c4a0, { tex: 'stone' });
    vb.box(dx + 1.2, 0, faceZ + 0.1, 0.18, 2.5, 0.2, 0xd8c4a0, { tex: 'stone' });
    vb.box(dx + 1.45, 1.5, faceZ + 0.15, 0.1, 0.5, 0.1, PAL.wood[1], { tex: 'wood' });
    vb.box(dx + 1.45, 2.0, faceZ + 0.15, 0.24, 0.3, 0.24, 0xffa020, { tex: 'flame' });
  }
  for (const tx of [-3.5, 3.5]) {
    vb.box(tx, 4.7, towerFaceZ + 0.45, 3.4, 0.22, 0.9, 0xcdb894, { tex: 'stone' });
    for (let k = 0; k < 5; k++) vb.box(tx - 1.5 + k * 0.75, 4.92, towerFaceZ + 0.82, 0.18, 0.7, 0.18, 0xe0cca8, { tex: 'stone' });
    vb.box(tx, 5.6, towerFaceZ + 0.82, 3.4, 0.14, 0.24, 0xe0cca8, { tex: 'stone' });
    vb.box(tx - 1.0, 4.92, towerFaceZ + 0.4, 0.55, 0.35, 0.55, 0x2a2428, { tex: 'stone' });
    vb.box(tx - 1.0, 5.27, towerFaceZ + 0.4, 0.4, 0.25, 0.4, 0xff7a1c, { tex: 'flame' });
    vb.box(tx + 1.0, 2.6, towerFaceZ + 0.08, 0.5, 1.8, 0.05, tx < 0 ? 0xa83a2c : 0xd09a30, { tex: 'wool' });
  }
  for (let k = 0; k < 14; k++) {
    const cx = -17 + hash2(k, 5, 917) * 34;
    if (Math.abs(cx) < 5.6) continue;
    const ch = 0.9 + hash2(k, 6, 917) * 1.8, cy = 0.6 + hash2(k, 7, 917) * 3.6;
    vb.box(cx, cy, faceZ + 0.02, 0.07, ch, 0.06, 0x1a1618);
    vb.box(cx + 0.14, cy + ch * 0.5, faceZ + 0.02, 0.07, ch * 0.5, 0.06, 0x1a1618);
    if (k % 3 === 0) vb.box(cx, cy + ch, faceZ + 0.015, 0.7, 2.2, 0.05, 0x2a2224);
  }
  for (const bx of [-12.5, -6.5, 6.5, 12.5]) {
    vb.box(bx, 0, faceZ + 0.9, 0.6, 0.7, 0.6, 0x3a343c, { tex: 'stone' });
    vb.box(bx, 0.7, faceZ + 0.9, 0.8, 0.18, 0.8, 0x1c181c, { tex: 'metal' });
    vb.box(bx, 0.88, faceZ + 0.9, 0.5, 0.3, 0.5, 0xff6a14, { tex: 'flame' });
    vb.box(bx, 1.15, faceZ + 0.9, 0.26, 0.28, 0.26, 0xffcf50, { tex: 'flame' });
  }

  // 4. Lot's two-story mudbrick house (southwest x: -7, z: 2; door at -3.4, 2)
  const lotHouse = new THREE.Group();
  lotHouse.position.set(-7, 0, 2);
  root.add(lotHouse);

  buildMudbrickBuilding(vb, col, -7, 2, 6.6, 5.0, 5.6, {
    brickColor: 0xd8b890,
    roofColor: 0x8a6048,
    doorPos: { side: 'east', offset: 0, dw: 1.2, dh: 2.4 },
    litWindows: [
      { side: 'east', y: 3.4, offset: -1.2 },
      { side: 'north', y: 3.2, offset: -1.5 },
      { side: 'south', y: 2.2, offset: 1.0 },
    ],
    awning: true,
    wallTex: 'plaster',
  });

  // Threshold flagstone at POS_LOT_DOOR (-3.4, 0, 2) & exterior rooftop stairs
  vb.box(-3.4, 0.02, 2, 1.4, 0.08, 1.6, PAL.stone[3], { tex: 'stone' });
  for (let s = 0; s < 7; s++) {
    const sy = s * 0.45;
    const sz = 2 - 2.2 + s * 0.65;
    vb.box(-3.5, sy, sz, 0.8, 0.4, 0.6, PAL.wood[1], { tex: 'wood' });
  }

  // 5. Dense Sodom mudbrick town houses
  buildMudbrickBuilding(vb, col, -12.5, -4.5, 5.2, 4.4, 5.0, {
    brickColor: 0xb8a088,
    roofColor: 0x6e4a3c,
    doorPos: { side: 'east', offset: 0, dw: 1.0, dh: 2.0 },
    litWindows: [{ side: 'east', y: 2.8, offset: 0.8 }],
    wallTex: 'plaster',
  });
  buildMudbrickBuilding(vb, col, -12.5, 7.5, 5.0, 4.0, 5.2, {
    brickColor: 0xe0c49c,
    roofColor: 0x7a5440,
    doorPos: { side: 'north', offset: 0, dw: 1.0, dh: 2.0 },
    litWindows: [{ side: 'north', y: 2.5, offset: -0.8 }],
    wallTex: 'plaster',
  });
  buildMudbrickBuilding(vb, col, 12.0, -4.5, 5.4, 4.6, 5.2, {
    brickColor: 0xc8a888,
    doorPos: { side: 'west', offset: 0, dw: 1.0, dh: 2.0 },
    litWindows: [{ side: 'west', y: 2.8, offset: -0.8 }],
    wallTex: 'plaster',
  });
  buildMudbrickBuilding(vb, col, 12.5, 3.5, 5.2, 4.2, 4.8, {
    brickColor: 0xa89484,
    doorPos: { side: 'west', offset: 0, dw: 1.0, dh: 2.0 },
    litWindows: [{ side: 'west', y: 2.6, offset: 0.8 }],
    wallTex: 'plaster',
  });

  // 6. Escape hill toward Zoar & Pillar of Salt (southeast x: 8, z: 7)
  vb.box(8, 0, 7, 7.5, 1.4, 7.5, PAL.stone[2], { tex: 'cliff' });
  vb.box(9.2, 1.4, 7.8, 5.0, 1.2, 5.5, PAL.stone[3], { tex: 'cliff' });
  col.addBox(8.8, 7.6, 6.5, 6.5);

  vb.box(5.8, 0, 5.8, 1.8, 0.4, 1.8, PAL.stone[2], { tex: 'stone' });
  vb.box(6.8, 0.4, 6.4, 1.6, 0.5, 1.6, PAL.stone[3], { tex: 'stone' });

  const saltPillar = new THREE.Group();
  saltPillar.position.set(8, 1.4, 7);
  const saltVb = new VoxelBuilder(16, false);
  saltVb.box(0, 0, 0, 1.8, 0.6, 1.8, reg.saltPillar, { tex: 'cliff' });
  saltVb.box(0, 0.6, 0, 0.85, 1.6, 0.85, reg.saltPillar, { tex: 'plain' });
  saltVb.box(0, 2.2, 0, 0.65, 0.65, 0.65, reg.saltPillar, { tex: 'plain' });
  saltVb.box(-0.25, 2.25, -0.2, 0.35, 0.4, 0.35, reg.saltPillar, { tex: 'plain' });
  saltVb.box(0.3, 0.8, -0.25, 0.3, 1.0, 0.4, reg.saltPillar, { tex: 'plain' });
  saltPillar.add(saltVb.build());
  root.add(saltPillar);

  // 7. Separated Destruction Layer: Smoke Columns & Burning Street Debris at (3, 0, 2)
  //    Built on an independent VoxelBuilder & THREE.Group so it stays hidden before Sodom's fall.
  const destructionVb = new VoxelBuilder(16, false);
  buildSmokeColumn(destructionVb, -12.5, 4.4, -4.5, 8.5, 601, 0x342f2b);
  buildSmokeColumn(destructionVb, 12.0, 4.6, -4.5, 9.0, 602, 0x3d3632);
  buildSmokeColumn(destructionVb, -3.5, 9.2, -11.5, 7.5, 603, 0x443d38);
  // Burning street rubble pile at (3, 0, 2) with charred timber, flames, and rising smoke column
  destructionVb.box(3.0, 0, 2.0, 1.35, 0.2, 1.25, 0x261f1e, { tex: 'stone', jitter: 0.05 });
  destructionVb.box(2.75, 0.12, 2.2, 0.72, 0.18, 0.22, 0x2a1c14, { tex: 'wood', jitter: 0.04 });
  destructionVb.box(3.25, 0.14, 1.82, 0.24, 0.18, 0.85, 0x362218, { tex: 'wood', jitter: 0.04 });
  destructionVb.box(3.0, 0.2, 2.0, 0.54, 0.24, 0.5, 0xff5a12, { tex: 'flame', ao: false });
  destructionVb.box(3.0, 0.36, 2.0, 0.3, 0.28, 0.28, 0xffc83c, { tex: 'flame', ao: false });
  buildSmokeColumn(destructionVb, 3, 0.45, 2, 6.0, 604, 0x554c46);

  const destructionGroup = new THREE.Group();
  destructionGroup.add(destructionVb.build());
  destructionGroup.visible = false; // Default OFF (pre-destruction)
  root.add(destructionGroup);

  // 8. Street rocks & fallen sandstone column
  P.rock(vb, col, 2.8, -1.5, 1.6);
  P.rock(vb, col, -1.8, -4.2, 1.4);
  P.rock(vb, col, 4.5, -5.5, 1.5);
  P.rock(vb, col, -4.5, 6.2, 1.3);

  vb.box(2.2, 0, 0.8, 1.2, 0.7, 2.8, PAL.stone[2], { tex: 'stone', jitter: 0.05 });
  col.addBox(2.2, 0.8, 1.4, 3.0);

  // 9. Street torch stands, storage clusters, shrubs & alley dressing
  buildTorchStand(vb, col, -2.5, -2.0, 2.2);
  buildTorchStand(vb, col, 2.5, -2.0, 2.2);
  buildTorchStand(vb, col, 5.0, 3.0, 2.0);

  buildStoragePropCluster(vb, -4.2, 0.2, 5, 711);
  buildStoragePropCluster(vb, 4.5, -3.2, 4, 712);

  P.bush(vb, col, -8.0, -8.0, 0.9, PAL.shrub);
  P.bush(vb, col, 7.5, -8.5, 0.9, PAL.shrub);
  P.bush(vb, col, -9.5, 3.5, 0.8, PAL.shrub);

  const dr = new Dressing(vb, col, 1700);
  dr.supplyPile(-9.0, -7.5, 4); dr.supplyPile(8.5, 11.0, 4); dr.supplyPile(-2.0, 10.0, 4);
  dr.rocks(0.5, 5.5, 3, 0x76727c); dr.rocks(-14.0, 0.5, 3, 0x76727c); dr.rocks(14.0, 8.0, 3, 0x76727c);
  dr.rocks(4.0, 12.5, 4, 0x76727c); dr.rocks(-8.0, 12.0, 3, 0x76727c);
  dr.shrubs(-5.5, -6.5, 2, [0x4c483c, 0x5c5846]); dr.shrubs(7.0, 10.0, 2, [0x4c483c, 0x5c5846]);

  scatterGroundCover(vb, col, {
    seed: 601,
    half: 18,
    count: 110,
    tufts: [0x4c483a, 0x5c5644, 0x3c3830],
    pebbles: [0x45434e, 0x595562, 0x302e38],
  });
  const stageMesh = vb.build();
  root.add(stageMesh);

  // 10. Brimstone fire point lights (default OFF until setSodomDestructionVisible(..., true))
  const sulfurLights: THREE.PointLight[] = [];
  const lightPositions = [
    { x: -5, y: 3.5, z: 2 },
    { x: 4, y: 2.8, z: -4 },
    { x: 0, y: 4.5, z: -8 },
    { x: 8, y: 3.0, z: 5 },
  ];

  for (let i = 0; i < lightPositions.length; i++) {
    const pos = lightPositions[i];
    const light = new THREE.PointLight(0xff3a14, 0, 12, 1.8);
    light.position.set(pos.x, pos.y, pos.z);
    root.add(light);
    sulfurLights.push(light);
  }

  col.bounds = { minX: -14.5, maxX: 14.5, minZ: -14.5, maxZ: 14.5 };

  // per-frame zero allocation update obeying destructionActive flag
  const stage: SodomStage = {
    root,
    col,
    bounds: col.bounds,
    lotHouse,
    saltPillar,
    destructionGroup,
    sulfurLights,
    destructionActive: false,
    update: (_dt: number, time: number) => {
      const on = stage.destructionActive;
      for (let i = 0; i < sulfurLights.length; i++) {
        const light = sulfurLights[i];
        if (on) {
          light.intensity = 2.4 + Math.sin(time * 9.0 + i * 2.0) * 0.55;
        } else {
          if (light.intensity !== 0) light.intensity = 0;
        }
      }
    },
  };

  return stage;
}
