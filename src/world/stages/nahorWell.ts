import * as THREE from 'three';
import { VoxelBuilder } from '../voxel';
import { PAL, PAL_REGION } from '../palette';
import { Collision } from '../collision';
import { buildBorderChest } from '../props/biblicalProps';
import * as P from '../props';
import { Camel } from '../../entities/animals';
import { buildFarField, buildHorizonPlane, scatterGroundCover } from './common';
import {
  createStageGroundMesh,
  buildPerimeterRidges,
  buildStoragePropCluster,
  buildStoneBenchCurved,
} from './scenery36';
import { fbm, hash2, valueNoise } from '../../core/rng';
import { distToPolyline } from './dressing';
import { ditherPick } from '../textures';
import {
  NAHOR_PAL,
  buildAmberTorchStand,
  buildCarvedWaterTrough,
  buildNahorCityGate,
  buildNahorForeground,
  buildNahorHeroWell,
} from './nahorGate';

export interface NahorWellStage {
  root: THREE.Group;
  col: Collision;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  well: THREE.Group;
  eveningLight: THREE.PointLight;
  camels: Camel[];
  update: (dt: number, time: number) => void;
}

const NAHOR_GROUND_HALF = 24;
const NAHOR_FAR_HALF = 23;

// Winding caravan trail from southeast Negev return road into the well plaza
const CARAVAN_ROAD_PTS: readonly number[] = [
  11.0, 21.0,
  9.2, 13.5,
  8.0, 8.0,
  4.6, 5.6,
  1.2, 4.2,
  0.0, 2.2,
];

/** High-resolution procedural Nahor ground: Euphrates alluvial earth, luminous pale-cream limestone well plaza, brick gate avenue, asymmetrical oasis greenery */
function buildNahorGroundMesh(): THREE.Mesh {
  const reg = PAL_REGION.MESOPOTAMIA;
  const resolution = 512;
  const sandTones = [0xa87e4c, reg.ground, 0xc79e6a, 0xd4ae7a] as const;
  const plazaTones = [0xd4c4a2, 0xe0d2b2, 0xebdec2, 0xcab894] as const;
  const roadTones = [0xc09b68, 0xcfa974, 0xdcba86] as const;

  return createStageGroundMesh(NAHOR_GROUND_HALF, resolution, (x, z, _u, _v, i, j) => {
    // 1. Warm Euphrates valley alluvial silt & desert sand
    const nBase = fbm(x / 7, z / 7, 101, 2) * 0.55 + valueNoise(i / 14, j / 14, 102) * 0.3 + hash2(i, j, 103) * 0.15;
    let c = ditherPick(sandTones, nBase, i, j, 0.35);

    const hGrit = hash2(i, j, 105);
    if (hGrit < 0.015) c = 0x825a34;
    else if (hGrit > 0.985) c = 0xe4c694;

    // 2. Asymmetrical oasis grass patches (lush western palm grove + sparse eastern scrub edge)
    const dWestOasis = Math.hypot((x + 11.2) * 0.72, (z + 2.5) * 0.55);
    const dEastOasis = Math.hypot((x - 12.2) * 0.85, (z - 1.5) * 0.65);
    const nGrass = fbm(x * 0.45, z * 0.45, 131, 2);
    if ((dWestOasis < 6.2 && nGrass > 0.36 + (dWestOasis / 6.2) * 0.25) || (dEastOasis < 4.4 && nGrass > 0.46 + (dEastOasis / 4.4) * 0.24)) {
      c = nGrass > 0.62 ? PAL.grass[2] : PAL.dryGrass[1];
    }

    // 3. Winding caravan approach road from southeast (8,8) -> spawn (0,4) -> well (0,0)
    const dRoad = distToPolyline(x, z, CARAVAN_ROAD_PTS);
    if (dRoad < 2.2) {
      const nRoad = valueNoise(i / 10, j / 10, 121);
      c = ditherPick(roadTones, nRoad * 0.7 + (1 - dRoad / 2.2) * 0.3, i, j, 0.35);
      if (hash2(i, j, 123) < 0.03) c = 0x946b3e;
    }

    // 4. Broad luminous cream-limestone well plaza (high value contrast so brown camels & Eliezer read crisply!)
    const plazaD = Math.hypot(x * 0.76, (z - 0.2) * 1.15);
    if (plazaD < 6.4) {
      const nEdge = valueNoise(x * 0.9, z * 0.9, 114);
      if (plazaD < 5.6 + (nEdge - 0.5) * 1.2) {
        const cell = 14;
        const li = i % cell;
        const lj = j % cell;
        if (li === 0 || lj === 0) {
          c = 0xb4a282; // soft warm mortar joint (no harsh black grid!)
        } else {
          const tileH = hash2(Math.floor(i / cell), Math.floor(j / cell), 111);
          c = plazaTones[Math.floor(tileH * plazaTones.length)];
        }
        // Subtle damp stone ring & clear turquoise splash gleams immediately around the well
        const dWell = Math.hypot(x, z);
        if (dWell < 2.4 && dWell > 1.05) {
          if (hash2(i, j, 113) < 0.07) c = 0x70d0d4;
          else if (nEdge > 0.56) c = 0xbec6c4;
        }
      }
    }

    // 5. Paved terracotta-brick & sandstone avenue from the well straight to the arched city gate (z: -12.5 .. -4.6)
    if (z >= -13.0 && z <= -4.4 && Math.abs(x) < 3.4) {
      const edgeBand = Math.abs(x) > 2.85;
      if (edgeBand) {
        c = 0xdccbb0; // pale limestone road curbing
      } else {
        const cellW = 10;
        const cellH = 5;
        const li = i % cellW;
        const lj = j % cellH;
        if (li === 0 || lj === 0) {
          c = 0x8e643e;
        } else {
          c = (Math.floor(i / cellW) + Math.floor(j / cellH)) % 2 === 0 ? 0xc89262 : 0xd6a474;
        }
      }
    }

    return c;
  });
}

/**
 * Book 6 Mesopotamia City of Nahor Well 3D voxel stage
 */
export function buildNahorWellStage(): NahorWellStage {
  const root = new THREE.Group();
  const col = new Collision();
  const vb = new VoxelBuilder(16, false); // TD=16
  const reg = PAL_REGION.MESOPOTAMIA;

  // 1. Horizon plane, extended procedural ground (half=24), and gentle outer valley dunes (half=23 -> zero left vertical wall!)
  root.add(buildHorizonPlane(0xa47b50, 360, -0.05, 0.25));
  root.add(buildNahorGroundMesh());

  buildFarField(root, NAHOR_FAR_HALF, {
    seed: 6,
    pal: [0x7e5434, 0x9c6e44, 0xbc8e5c, 0xd4aa76],
    tex: 'dune',
    accents: [0x4c6e38, 0x7e684a],
    depth: 40,
    maxH: 3.0,
    ground: reg.ground,
    haze: 0xa47b50,
    rim: { min: 0.7, max: 1.9, south: 0.25, openNorth: true },
  });

  // Outer invisible perimeter colliders (pushed outside col.bounds ±16)
  buildPerimeterRidges(vb, col, 17.0, [reg.brick, reg.ground], {
    seed: 101,
    minH: 2.5,
    maxH: 4.5,
    tex: 'brick',
    openNorth: true,
  });

  // 2. North Nahor City Wall, Stepped Stone-Framed Arched Gate, Open Timber Doors & Inner Alley
  buildNahorCityGate(vb, col, -12.5);

  // 3. Centerpiece Octagonal Cream-Limestone Well with Luminous Turquoise Water (POS_NAHOR_WELL = 0, 0)
  const well = buildNahorHeroWell();
  well.position.set(0, 0, 0);
  col.addCircle(0, 0, 1.38);
  root.add(well);

  // Flat prayer/pitcher approach flagstones on south side of the well (walkable at y=0)
  vb.box(0, 0.01, 1.95, 2.2, 0.04, 1.15, NAHOR_PAL.limestoneLight, { tex: 'stone', ao: false });
  vb.box(-0.9, 0.01, 2.8, 1.2, 0.03, 0.9, NAHOR_PAL.limestoneMid, { tex: 'stone', ao: false });

  // 4. Distinct Cool-Slate Hollow Stone Water Troughs Filled with Clear Turquoise Water
  // Left trough centered near POS_TROUGH_LEFT (-4, 0), spout facing east toward the well
  buildCarvedWaterTrough(vb, col, -4.3, 0.15, 3.1, 'x', 1);
  // Right trough centered near POS_TROUGH_RIGHT (4, 0), slightly offset asymmetrically in Z, spout facing west
  buildCarvedWaterTrough(vb, col, 4.35, -0.35, 2.9, 'x', -1);

  // 5. Eliezer's Camel Caravan (4 camels arranged asymmetrically around troughs & road, angled toward water, never overlapping Eliezer or well!)
  const camels: Camel[] = [];
  const c1 = new Camel(-6.8, 2.3, true); // kneeling west-southwest of left trough
  c1.root.rotation.y = 2.2;
  const c2 = new Camel(-8.4, -1.6, false); // standing west of left trough
  c2.root.rotation.y = 1.35;
  const c3 = new Camel(7.0, 1.5, true); // kneeling east-southeast of right trough
  c3.root.rotation.y = -2.35;
  const c4 = new Camel(8.6, 4.5, false); // standing along southeast caravan approach
  c4.root.rotation.y = -2.6;
  camels.push(c1, c2, c3, c4);
  root.add(c1.root, c2.root, c3.root, c4.root);

  col.addBox(-6.8, 2.3, 2.0, 2.0);
  col.addBox(-8.4, -1.6, 2.0, 2.0);
  col.addBox(7.0, 1.5, 2.0, 2.0);
  col.addBox(8.6, 4.5, 2.0, 2.0);

  // Bright cream-and-saffron ground rugs & hay sheaves under/near resting camels so chestnut coats stand out cleanly
  vb.box(-6.9, 0.01, 2.35, 2.7, 0.03, 2.3, 0xffffff, { tex: 'fabricCream', ao: false });
  vb.box(7.0, 0.01, 1.5, 2.6, 0.03, 2.2, 0xffffff, { tex: 'fabricCream', ao: false });
  vb.box(-8.4, 0, 2.9, 1.3, 0.44, 0.9, PAL.straw[2], { tex: 'reed' });
  vb.box(8.5, 0, 1.9, 1.25, 0.42, 0.85, PAL.straw[2], { tex: 'reed' });

  // 6. Rebekah's Betrothal Gift Chest (gold nose-ring & bracelets) on woven indigo mat southeast of the well (clear of cutscene -2,2!)
  vb.box(1.9, 0.01, 2.2, 1.7, 0.03, 1.3, 0xffffff, { tex: 'stripeIndigo', ao: false });
  const giftChest = buildBorderChest();
  giftChest.position.set(1.9, 0.04, 2.2);
  giftChest.rotation.y = -0.3;
  root.add(giftChest);
  col.addBox(1.9, 2.2, 1.3, 1.0);

  // 7. Asymmetrical Well-Centered Composition: Oasis Date Palms, Jars, Curved Stone Benches & Cargo
  // West oasis grove (3 clustered palms + foreground sentinel — rich organic asymmetry!)
  P.palmTree(vb, col, -11.8, -6.2, 0);
  P.palmTree(vb, col, -9.0, -7.8, 0);
  P.palmTree(vb, col, -12.8, 3.6, 0);
  P.palmTree(vb, col, -10.8, 11.8, 0);
  // East desert edge (2 widely spaced staggered palms — never mirrored to the west!)
  P.palmTree(vb, col, 11.4, -4.6, 0);
  P.palmTree(vb, col, 13.2, 8.8, 0);

  // Asymmetrical stone rest benches (west oasis shade + southeast Negev departure stop)
  buildStoneBenchCurved(vb, col, -6.2, -6.4, 2.5, 0.82);
  buildStoneBenchCurved(vb, col, 5.4, 9.8, 2.3, 0.82);

  // Asymmetrical clay water jars grouped naturally near well & benches (village women's pitchers)
  P.pot(vb, 1.45, -1.25, 1.15, PAL.clay[2]);
  P.pot(vb, 1.95, -0.85, 0.88, PAL.clay[3]);
  P.pot(vb, 1.18, -1.72, 0.78, PAL.clay[1]);
  P.pot(vb, -1.55, 1.4, 1.05, PAL.clay[2]);
  P.basket(vb, -1.85, 0, 0.9, PAL.produce.fig);
  P.pot(vb, -4.8, -6.3, 1.0, PAL.clay[3]);

  // Asymmetrical caravan cargo piles (west unloading area + smaller east wall supplies)
  buildStoragePropCluster(vb, -9.4, 1.2, 5, 151);
  buildStoragePropCluster(vb, 7.2, -7.4, 4, 152);

  // 8. Sunset Warm Amber Torch Stands (asymmetrical guiding accents from gate -> well -> caravan -> south foreground)
  buildAmberTorchStand(vb, col, -3.5, -7.4, 2.15);
  buildAmberTorchStand(vb, col, 2.7, -2.8, 2.0);
  buildAmberTorchStand(vb, col, -5.8, 5.4, 1.95);
  buildAmberTorchStand(vb, col, 6.6, 6.4, 2.05);
  buildAmberTorchStand(vb, col, -3.8, 11.2, 1.9);

  // Side rocks & desert shrubs framing east/west margins naturally
  P.rock(vb, col, -13.6, -2.4, 1.65);
  P.rock(vb, col, 13.4, -0.8, 1.5);
  P.rock(vb, col, 9.6, -8.2, 1.35);
  P.bush(vb, col, -10.2, -4.2, 1.15, PAL.shrub);
  P.bush(vb, col, -8.8, 6.4, 1.0, PAL.shrub);
  P.bush(vb, col, 9.2, -5.8, 1.05, PAL.shrub);
  P.bush(vb, col, 11.6, 3.2, 0.95, PAL.shrub);

  // 9. Rich Southern Foreground Filling Bottom Viewport (broken garden wall, camp gear, boulders, shrubs, tufts)
  buildNahorForeground(vb, col);

  // Ground cover scatter across open areas
  scatterGroundCover(vb, col, {
    seed: 101,
    half: 18,
    count: 220,
    flowers: [0xf2c848, 0xf6f0dc],
    tufts: [0x588040, 0x6c9048, 0xc0a254],
    pebbles: [0xa0825a, 0xc0a67e, 0x7e6040],
  });

  const stageMesh = vb.build();
  root.add(stageMesh);

  // 10. Warm Sunset Amber Twilight Lighting (well centerpiece + warm archway glow)
  const eveningLight = new THREE.PointLight(0xffb452, 2.3, 20, 1.25);
  eveningLight.position.set(0, 4.6, 0.4);
  root.add(eveningLight);

  const gateLight = new THREE.PointLight(0xff9636, 2.0, 15, 1.4);
  gateLight.position.set(0, 3.5, -11.6);
  root.add(gateLight);

  col.bounds = { minX: -16, maxX: 16, minZ: -16, maxZ: 16 };

  // per-frame zero allocation update
  const update = (_dt: number, time: number) => {
    eveningLight.intensity = 2.3 + Math.sin(time * 3.0) * 0.22;
    gateLight.intensity = 2.0 + Math.sin(time * 4.7 + 1.2) * 0.25;
  };

  return {
    root,
    col,
    bounds: col.bounds,
    well,
    eveningLight,
    camels,
    update,
  };
}
