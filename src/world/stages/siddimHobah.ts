import * as THREE from 'three';
import { VoxelBuilder } from '../voxel';
import { PAL, PAL_REGION } from '../palette';
import { Collision } from '../collision';
import { buildNomadTent } from '../props/biblicalProps';
import * as P from '../props';
import { buildFarField, buildHorizonPlane, scatterGroundCover } from './common';
import {
  buildStageGroundPlane,
  buildBattleStandard,
} from './scenery12';
import { fbm, hash2, valueNoise } from '../../core/rng';
import { ditherPick } from '../textures';
import {
  SIDDIM_PAL,
  SIDDIM_TAR_PITS,
  buildCampAwning,
  buildFactionBarricade,
  buildOrganicTarPit,
  buildSandstoneCanyonCliffs,
  buildWarFirePit,
  tarPitDist,
} from './siddimCliffs';

export interface SiddimHobahStage {
  root: THREE.Group;
  col: Collision;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  torchLights: THREE.PointLight[];
  melchizedekTable: THREE.Group;
  update: (dt: number, time: number) => void;
}

/**
 * Book 2 Valley of Siddim & Hobah Night Raid 3D voxel stage:
 * - Multi-tier reddish-brown sandstone stepped canyon cliffs with irregular jagged contours
 * - Irregular curved glossy black-violet bitumen/tar pools
 * - Widened central valley battlefield separating opposing coalition camps, banners, and shields to West & East
 * - Preserved walkability to POS_SIDDIM_FIELD (0,-3), POS_TORCH_1 (-5,0), POS_TORCH_2 (5,0), POS_RESCUE_LOT (0,-9), and POS_MELCHIZEDEK (0,6)
 */
export function buildSiddimHobahStage(): SiddimHobahStage {
  const root = new THREE.Group();
  const col = new Collision();
  const vb = new VoxelBuilder(16, false); // TD=16
  const reg = PAL_REGION.SODOM_NEGEV;

  // 1. Distant red sandstone canyon horizon & stepped far-field mesas
  root.add(buildHorizonPlane(reg.canyonRed));
  buildFarField(root, 20, {
    seed: 14,
    pal: [0x7a3824, 0x94482c, 0xb2603c, 0xc87a4e],
    tex: 'cliff',
    accents: [0x683020, 0x86563a],
    depth: 40,
    ground: 0xb66c46,
    haze: reg.canyonRed,
    rim: { min: 1.6, max: 3.8, south: 0.3 },
  });

  // 2. High-resolution procedural valley ground: reddish sandstone dust, trampled battle tracks,
  //    organic dark-plum oil-soaked margins around curved tar pits, and compact southern stone blessing terrace
  const groundMesh = buildStageGroundPlane({
    size: 54,
    res: 512,
    yOffset: -0.01,
    painter: (x, z, i, j) => {
      // 1) Compact feathered limestone terrace around Melchizedek blessing spot (0, 6.3)
      const dSanctuary = Math.hypot(x * 0.85, (z - 6.3) * 1.15);
      if (dSanctuary < 2.8) {
        const nSanc = fbm(x * 1.4, z * 1.4, 401, 2);
        if (nSanc > 0.25 + (dSanctuary / 2.8) * 0.42) {
          return ditherPick([PAL.stone[2], PAL.stone[3], 0xd8d0be, 0xc49c74], nSanc, i, j, 0.35);
        }
      }

      // 2) Exact organic curved oil-soaked damp earth hugging the 4 curved tar pits
      let minTar = 9.0;
      for (let k = 0; k < SIDDIM_TAR_PITS.length; k++) {
        const d = tarPitDist(x, z, SIDDIM_TAR_PITS[k]);
        if (d < minTar) minTar = d;
      }
      if (minTar < 1.38) {
        const nTar = fbm(x * 2.1, z * 2.1, 415, 2);
        if (minTar < 1.02) {
          return ditherPick([0x1c1428, 0x281b38, 0x34234a, 0x221830], nTar, i, j, 0.45);
        }
        if (minTar < 1.2 + nTar * 0.14) {
          return ditherPick([0x3b262a, 0x4e322c, 0x6c4234, 0x8e5638], nTar, i, j, 0.4);
        }
      }

      // 3) Trampled central battleground tracks running north-south through the open valley
      const trackNoise = (valueNoise(x * 0.5, z * 0.4, 425) - 0.5) * 1.4;
      const dTrack = Math.abs(x + trackNoise * 0.55);
      if (dTrack < 2.6 && z > -12.5 && z < 11.5) {
        const nTr = valueNoise(i / 10, j / 10, 427) * 0.65 + (1 - dTrack / 2.6) * 0.35;
        if (nTr > 0.42) {
          return ditherPick([0x9e633d, 0xae7248, 0xbe8254, 0x8a5232], nTr, i, j, 0.35);
        }
      }

      // 4) Scorched hearth & signal-torch rings (torches at ±5,0; camp hearths at ±7.9,-5.6; rescue clearing 0,-11.2)
      const dTorch1 = Math.hypot(x - (-5.0), z);
      const dTorch2 = Math.hypot(x - 5.0, z);
      const dHearthW = Math.hypot(x - (-7.9), z - (-5.7));
      const dHearthE = Math.hypot(x - 7.9, z - (-5.5));
      const dRescueTorch = Math.hypot(x, z - (-11.2));
      const minFire = Math.min(dTorch1, dTorch2, dHearthW, dHearthE, dRescueTorch);
      if (minFire < 2.1) {
        const nBurn = fbm(x * 1.6, z * 1.6, 421, 2);
        if (nBurn > 0.36 + (minFire / 2.1) * 0.3) {
          return ditherPick([0x462d22, 0x5c3a2a, 0x744932, reg.canyonRed], nBurn, i, j, 0.35);
        }
      }

      // 5) Base Siddim canyon red-brown sandstone valley earth
      const nBase = fbm(x / 7, z / 7, 431, 2) * 0.6 + valueNoise(i / 14, j / 14, 432) * 0.4;
      let c = ditherPick([0x924f30, 0xa6603c, reg.canyonRed, 0xc88658], nBase, i, j, 0.32);
      const grit = hash2(i, j, 435);
      if (grit < 0.018) c = 0x6e3722;
      else if (grit > 0.985) c = 0xdba070;
      return c;
    },
  });
  root.add(groundMesh);

  // ─────────────────────────────────────────────────────────────
  // 3. Multi-tier reddish-brown sandstone terraced canyon cliffs (irregular organic contours)
  // ─────────────────────────────────────────────────────────────
  buildSandstoneCanyonCliffs(vb, col);

  // ─────────────────────────────────────────────────────────────
  // 4. Irregular curved glossy dark-purple bitumen/tar pits flanking the wide center
  // ─────────────────────────────────────────────────────────────
  for (let i = 0; i < SIDDIM_TAR_PITS.length; i++) {
    buildOrganicTarPit(vb, col, SIDDIM_TAR_PITS[i]);
  }

  // ─────────────────────────────────────────────────────────────
  // 5. Opposing War Camps Separated to West & East Flanks (Widened Central Battlefield)
  // ─────────────────────────────────────────────────────────────
  // 5-1. West Faction Camp (Crimson / Four Kings Wing: x = -9.6 .. -6.5)
  buildCampAwning(vb, col, -8.8, -2.8, 1, 'stripeRed', 0xd8a8a0);
  buildFactionBarricade(vb, col, -6.6, -7.8, 1, PAL.fabric.redDark, SIDDIM_PAL.bronzeBright);
  buildFactionBarricade(vb, col, -6.9, -3.6, 1, PAL.fabric.redDark, SIDDIM_PAL.bronzeMid);
  buildBattleStandard(vb, -7.1, -11.0, PAL.fabric.redDark, 4.3);
  buildBattleStandard(vb, -6.5, -5.8, 0x8e2c20, 3.8);
  buildBattleStandard(vb, -7.4, -0.8, PAL.fabric.redDark, 3.5);
  buildWarFirePit(vb, col, -7.9, -5.7);
  P.crate(vb, -9.1, 0, -6.1, 0.25, 0.58);
  P.crate(vb, -9.5, 0, -5.3, -0.15, 0.52);
  P.crate(vb, -8.6, 0, -11.4, 0.1, 0.56);
  P.woodpile(vb, col, -9.2, -0.2, 0.35);

  // 5-2. East Faction Camp (Indigo & Ochre Coalition Wing: x = +6.5 .. +9.6)
  buildCampAwning(vb, col, 8.8, -2.5, -1, 'stripeIndigo', 0xd0d8e8);
  buildFactionBarricade(vb, col, 6.6, -7.6, -1, PAL.fabric.indigo, SIDDIM_PAL.bronzeBright);
  buildFactionBarricade(vb, col, 6.9, -3.4, -1, PAL.fabric.indigo, SIDDIM_PAL.bronzeMid);
  buildBattleStandard(vb, 7.1, -10.8, PAL.fabric.indigo, 4.3);
  buildBattleStandard(vb, 6.5, -5.6, PAL.fabric.ochre, 3.8);
  buildBattleStandard(vb, 7.4, -0.8, PAL.fabric.indigo, 3.5);
  buildWarFirePit(vb, col, 7.9, -5.5);
  P.sack(vb, 9.1, -5.9, 0.4);
  P.sack(vb, 9.5, -5.2, -0.25);
  P.crate(vb, 8.6, 0, -11.2, -0.2, 0.56);
  P.woodpile(vb, col, 9.2, 0.0, -0.35);

  // 5-3. Northern Captive Clearing behind POS_RESCUE_LOT (0, -9) — keeps (0, -9) completely walkable!
  vb.box(0, 0, -13.0, 4.2, 0.45, 1.4, SIDDIM_PAL.strataMid, { tex: { top: 'farGrain', side: 'cliff' } });
  vb.box(-1.4, 0.45, -13.0, 0.16, 1.5, 0.16, PAL.wood[0], { tex: 'wood' });
  vb.box(1.4, 0.45, -13.0, 0.16, 1.5, 0.16, PAL.wood[0], { tex: 'wood' });
  vb.box(0, 1.55, -13.0, 3.0, 0.14, 0.14, PAL.wood[1], { tex: 'wood' });
  P.crate(vb, -1.9, 0, -12.4, 0.15, 0.54);
  P.sack(vb, 1.85, -12.3, -0.3);
  col.addBox(0, -13.0, 4.4, 1.6);

  // ─────────────────────────────────────────────────────────────
  // 6. Night-Raid Signal Torches (POS_TORCH_1 = -5,0; POS_TORCH_2 = 5,0) & Guard Torch
  // ─────────────────────────────────────────────────────────────
  P.torchPost(vb, col, -5, 0);
  P.torchPost(vb, col, 5, 0);
  P.torchPost(vb, col, 0, -11.2);

  // ─────────────────────────────────────────────────────────────
  // 7. Compact Southern Melchizedek Blessing Stone Altar (POS_MELCHIZEDEK = 0, 6)
  //    Keeps spawn (0, 5), staging (0, 4), and Hobah cutscene (0, 8) completely unobstructed
  // ─────────────────────────────────────────────────────────────
  vb.box(0, 0, 6.3, 3.6, 0.25, 2.4, PAL.stone[2], { tex: 'stone' });
  vb.box(0, 0.25, 6.3, 2.2, 0.65, 1.3, 0xdcd6c8, { tex: 'stone' });
  col.addBox(0, 6.3, 2.2, 1.3);

  // Bread basket & golden chalice atop the altar
  vb.box(-0.55, 0.9, 6.3, 0.64, 0.14, 0.62, PAL.fabric.cream, { tex: 'plain' });
  vb.box(-0.55, 1.04, 6.3, 0.46, 0.12, 0.44, PAL.produce.bread, { tex: 'plain' });
  vb.box(0.55, 0.9, 6.3, 0.36, 0.1, 0.36, PAL_REGION.EGYPT.gold, { tex: 'metal' });
  vb.box(0.55, 1.0, 6.3, 0.12, 0.22, 0.12, PAL_REGION.EGYPT.gold, { tex: 'metal' });
  vb.box(0.55, 1.22, 6.3, 0.42, 0.3, 0.42, PAL_REGION.EGYPT.gold, { tex: 'metal' });
  vb.box(0.55, 1.44, 6.3, 0.32, 0.05, 0.32, 0x7a1828, { tex: 'plain' });

  P.torchPost(vb, col, -2.1, 6.3);
  P.torchPost(vb, col, 2.1, 6.3);

  // ─────────────────────────────────────────────────────────────
  // 8. Sandstone Boulders, Battlefield Cover, Desert Scrub & Southern Approach Foreground
  // ─────────────────────────────────────────────────────────────
  const boulderSpots: ReadonlyArray<[number, number, number]> = [
    [-8.8, 3.2, 1.5],
    [8.9, 3.4, 1.45],
    [-8.6, 7.8, 1.7],
    [8.6, 7.6, 1.65],
    [-5.2, 9.6, 1.35],
    [5.4, 9.4, 1.3],
    [-8.4, 12.6, 1.6],
    [8.2, 12.8, 1.55],
    [-3.6, 13.4, 1.25],
    [3.8, 13.6, 1.2],
  ];
  for (let i = 0; i < boulderSpots.length; i++) {
    const [rx, rz, rs] = boulderSpots[i];
    const h = rs * (0.46 + hash2(i, 1, 491) * 0.22);
    vb.box(rx, 0, rz, rs, h * 0.64, rs * 0.86, i % 2 === 0 ? SIDDIM_PAL.strataMid : SIDDIM_PAL.strataDark, {
      tex: { top: 'farGrain', side: 'cliff' },
      jitter: 0.05,
    });
    vb.box(rx + (i % 2 === 0 ? 0.08 : -0.08), h * 0.62, rz - 0.05, rs * 0.68, h * 0.38, rs * 0.62, SIDDIM_PAL.strataWarm, {
      tex: { top: 'farGrain', side: 'farStrata' },
      jitter: 0.05,
    });
    if (Math.abs(rx) < 9.5 && rz < 14.5) {
      col.addCircle(rx, rz, rs * 0.44);
    }
  }

  // Dry desert thorn bushes framing flanks and south foreground
  P.bush(vb, col, -6.4, 6.0, 0.88, PAL.dryGrass);
  P.bush(vb, col, 6.4, 5.8, 0.88, PAL.dryGrass);
  P.bush(vb, col, -9.2, 5.4, 0.82, PAL.dryGrass);
  P.bush(vb, col, 9.1, 5.2, 0.8, PAL.dryGrass);
  P.bush(vb, col, -6.2, 11.4, 0.85, PAL.dryGrass);
  P.bush(vb, col, 6.6, 11.6, 0.85, PAL.dryGrass);

  // Dry desert tufts along canyon floor edges
  P.tuft(vb, -2.2, 1.2, true);
  P.tuft(vb, 2.4, 1.0, true);
  P.tuft(vb, -1.8, -7.2, true);
  P.tuft(vb, 1.9, -7.0, true);
  P.tuft(vb, -5.8, 2.2, true);
  P.tuft(vb, 5.8, 2.0, true);
  P.tuft(vb, -3.2, 10.6, true);
  P.tuft(vb, 3.0, 10.8, true);

  // Register command tent colliders before scattering ground cover so tufts never poke through tent mats
  col.addBox(-8.5, -8.6, 3.2, 3.6);
  col.addBox(8.5, -8.4, 3.2, 3.6);

  scatterGroundCover(vb, col, {
    seed: 401,
    half: 18,
    count: 130,
    tufts: [0x6e6030, 0x7e6e3a, 0x5c5028],
    pebbles: [0x78442e, 0x94583c, 0x563224],
  });

  const stageMesh = vb.build();
  root.add(stageMesh);

  // 9. Opposing Faction Command Tents Separated on West and East Flanks (Angled Inward)
  const enemyTent1 = buildNomadTent(PAL.fabric.redDark);
  enemyTent1.position.set(-8.5, 0, -8.6);
  enemyTent1.rotation.y = Math.PI * 0.42;

  const enemyTent2 = buildNomadTent(PAL.fabric.indigo);
  enemyTent2.position.set(8.5, 0, -8.4);
  enemyTent2.rotation.y = -Math.PI * 0.42;

  root.add(enemyTent1, enemyTent2);

  // 10. Night-raid signal torch & camp hearth point lights
  const torchLights: THREE.PointLight[] = [];
  const torchPositions = [
    { x: -5, y: 1.8, z: 0 },
    { x: 5, y: 1.8, z: 0 },
    { x: 0, y: 2.0, z: -11.2 },
    { x: 0, y: 2.0, z: 6.3 },
    { x: -7.9, y: 1.2, z: -5.7 },
    { x: 7.9, y: 1.2, z: -5.5 },
  ];

  for (let i = 0; i < torchPositions.length; i++) {
    const pos = torchPositions[i];
    const light = new THREE.PointLight(0xff6622, 2.0, 11, 1.55);
    light.position.set(pos.x, pos.y, pos.z);
    root.add(light);
    torchLights.push(light);
  }

  const melchizedekTable = new THREE.Group();
  melchizedekTable.position.set(0, 0, 6);
  root.add(melchizedekTable);

  col.bounds = { minX: -10, maxX: 10, minZ: -16, maxZ: 16 };

  // per-frame zero allocation update
  const update = (_dt: number, time: number) => {
    for (let i = 0; i < torchLights.length; i++) {
      torchLights[i].intensity = 2.0 + Math.sin(time * 7.0 + i * 1.5) * 0.4;
    }
  };

  return {
    root,
    col,
    bounds: col.bounds,
    torchLights,
    melchizedekTable,
    update,
  };
}
