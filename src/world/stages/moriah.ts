import * as THREE from 'three';
import { VoxelBuilder } from '../voxel';
import { PAL } from '../palette';
import { Collision } from '../collision';
import { buildStoneAltar } from '../props/biblicalProps';
import * as P from '../props';
import { Donkey, RamInThicket } from '../../entities/animals';
import { buildFarField, buildHorizonPlane, scatterGroundCover } from './common';
import {
  createStageGroundMesh,
  buildPerimeterRidges,
  buildSplitWoodBundle,
  buildSmokeColumn,
} from './scenery36';
import { fbm, hash2, valueNoise } from '../../core/rng';
import { Dressing, distToPolyline } from './dressing';
import { ditherPick } from '../textures';
import {
  MORIAH_PAL,
  buildAltarRockPlinth,
  buildHighlandTuftPatch,
  buildLimestoneCrag,
  buildMoriahForeground,
  buildRamThicketHollow,
  buildRockLedge,
  buildSwitchbackPaving,
  buildTrailCairn,
} from './moriahRock';

export interface MoriahStage {
  root: THREE.Group;
  col: Collision;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  altar: THREE.Group;
  ram: RamInThicket;
  donkey: Donkey;
  divineLight: THREE.PointLight;
  update: (dt: number, time: number) => void;
}

const MORIAH_GROUND_HALF = 24;
const MORIAH_FAR_HALF = 22;

// Winding zigzag pilgrimage footpath: south entry -> basecamp (0,8) -> east bend -> trail climb (0,1) -> west bend -> summit clearing (0,-5.5)
const MORIAH_TRAIL_PTS: readonly number[] = [
  0.0, 22.0,
  0.3, 15.5,
  0.0, 11.2,
  0.0, 8.0,
  1.4, 6.2,
  2.4, 4.4,
  1.5, 2.6,
  0.0, 1.0,
  -1.7, -0.7,
  -2.3, -2.5,
  -1.6, -4.4,
  0.0, -5.5,
];

/** High-resolution procedural Mount Moriah ground: cool blue-gray highland limestone, warm dust trail, dry grass patches */
function buildMoriahGroundMesh(): THREE.Mesh {
  const resolution = 512;
  const rockGround = [0x6e7b86, 0x808c96, 0x939ea6, 0xa8b0b4] as const;
  const dryScrubGround = [0x7e8260, 0x909266, 0xa69d6e] as const;
  const trailGround = [0xb69e78, 0xc9b28a, 0xdcc79e, 0xe8d6ae] as const;

  return createStageGroundMesh(MORIAH_GROUND_HALF, resolution, (x, z, _u, _v, i, j) => {
    // 1. Base highland limestone & cool slate-gravel slopes with subtle geological contour banding
    const nRock = fbm(x / 6.5, z / 6.5, 701, 2) * 0.55 + valueNoise(i / 14, j / 14, 702) * 0.3 + hash2(i, j, 703) * 0.15;
    let c = ditherPick(rockGround, nRock, i, j, 0.35);

    // Subtle stratified contour ripples running organically across the slope
    const contour = Math.sin(z * 0.85 + x * 0.18 + fbm(x / 6, z / 6, 707, 2) * 3.6);
    if (contour > 0.82) c = 0xb4bcc2;
    else if (contour < -0.84) c = 0x5c6874;

    // Dry golden-sage mountain grass patches (more abundant on lower southern slopes)
    const grassBias = z > 4 ? 0.08 : z < -4 ? -0.14 : 0;
    const nGrass = fbm(x / 4.2 + 17, z / 4.2 - 9, 709, 2) + grassBias;
    if (nGrass > 0.64) {
      c = ditherPick(dryScrubGround, (nGrass - 0.64) * 2.6, i, j, 0.4);
    }

    // Fine limestone gravel & slate grit
    const hGrit = hash2(i, j, 705);
    if (hGrit < 0.022) c = 0x48525e;
    else if (hGrit > 0.98) c = 0xd2d8dc;

    // 2. Natural compacted basecamp clearing (around donkey -3,8 and wood 0,8; NO wooden deck!)
    const dCamp = Math.hypot((x + 0.5) * 0.85, (z - 8.2) * 1.15);
    if (dCamp < 4.4) {
      const nCamp = fbm(x * 1.4, z * 1.4, 711, 2);
      if (nCamp > 0.25 + (dCamp / 4.4) * 0.38) {
        c = ditherPick([0x9e8c72, 0xb29e80, 0xc2ae8e], nCamp, i, j, 0.35);
      }
    }

    // 3. Winding zigzag earth-and-stone mountain trail
    const dPath = distToPolyline(x, z, MORIAH_TRAIL_PTS);
    const trailW = 1.45 + (valueNoise(x * 0.8, z * 0.8, 719) - 0.5) * 0.45;
    if (dPath < trailW) {
      const t = 1 - dPath / trailW;
      const nPath = valueNoise(i / 8, j / 8, 721) * 0.6 + t * 0.4;
      c = ditherPick(trailGround, nPath, i, j, 0.35);
      if (hash2(i, j, 723) < 0.04) c = 0x8e98a2; // exposed limestone pebbles
    }

    // 4. Summit sanctuary stone clearing (around altar 0,-7 and ram 3.2,-7.5)
    const dSummit = Math.hypot((x - 0.6) * 0.82, (z + 6.7) * 1.05);
    if (dSummit < 4.8) {
      const nSum = fbm(x * 1.8, z * 1.8, 731, 2);
      if (nSum > 0.22 + (dSummit / 4.8) * 0.34) {
        c = nSum > 0.6 ? 0xcac6b8 : 0xaeb6bc;
        if (dSummit < 2.8 && hash2(i, j, 733) < 0.08) c = 0xe8d094; // sunlit golden stone flecks
      }
    }

    return c;
  });
}

/**
 * Book 5 Mount Moriah 3D voxel stage
 */
export function buildMoriahStage(): MoriahStage {
  const root = new THREE.Group();
  const col = new Collision();
  const vb = new VoxelBuilder(16, false); // TD=16

  // 1. Horizon plane, extended procedural mountain ground, and distant soft highland range (pushed past viewport sides)
  root.add(buildHorizonPlane(0x8a9298, 360, -0.05, 0.2));
  root.add(buildMoriahGroundMesh());

  buildFarField(root, MORIAH_FAR_HALF, {
    seed: 5,
    pal: [0x586472, 0x74808c, 0x949ea4, 0xb8beb8],
    tex: 'soil',
    accents: [0x6e7a84, 0x7c865e, 0xc8aa62],
    haze: 0xc8c0b4,
    depth: 44,
    ground: 0x848e96,
    maxH: 3.4,
    rim: { min: 0.9, max: 2.3, south: 0.25 },
  });

  // Luminous golden-dawn sky backdrop behind the northern summit peak
  {
    const geo = new THREE.PlaneGeometry(96, 42, 1, 8);
    const pos = geo.getAttribute('position');
    const cs = new Float32Array(pos.count * 3);
    const lo = new THREE.Color(0xf0c990), hi = new THREE.Color(0xfff1cc), tmp = new THREE.Color();
    for (let k = 0; k < pos.count; k++) {
      tmp.copy(lo).lerp(hi, (pos.getY(k) + 21) / 42);
      cs[k * 3] = tmp.r; cs[k * 3 + 1] = tmp.g; cs[k * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cs, 3));
    const glow = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
    glow.position.set(0, 15, -34);
    root.add(glow);
  }

  // Invisible outer perimeter bounds colliders (pushed outside col.bounds ±14.5)
  buildPerimeterRidges(vb, col, 16.5, [0x586472, 0x74808c], {
    seed: 701,
    minH: 2.0,
    maxH: 4.0,
    tex: 'cliff',
  });

  // 2. Asymmetrical Stratified Limestone Massif & Stepped Flanking Crags
  // 2-1. Crowning northern summit range behind altar (main high west-central spire, golden saddle behind altar, secondary east spire)
  buildLimestoneCrag(vb, col, {
    cx: -4.2, cz: -12.2, baseW: 8.6, baseD: 5.8, height: 5.5,
    seed: 711, leanX: -0.7, leanZ: -0.5, goldRim: true, collide: true,
  });
  buildLimestoneCrag(vb, col, {
    cx: 0.7, cz: -12.0, baseW: 5.0, baseD: 3.6, height: 2.3,
    seed: 712, leanX: 0.25, leanZ: -0.35, goldRim: true, collide: true,
  });
  buildLimestoneCrag(vb, col, {
    cx: 5.8, cz: -11.8, baseW: 6.8, baseD: 5.2, height: 4.3,
    seed: 713, leanX: 0.85, leanZ: -0.45, goldRim: true, collide: true,
  });

  // 2-2. Mid-mountain asymmetrical cliffs framing the winding switchback path (never blocking trail!)
  // Towering upper-west cliff wall framing summit clearing
  buildLimestoneCrag(vb, col, {
    cx: -8.2, cz: -5.2, baseW: 6.4, baseD: 5.8, height: 4.5,
    seed: 714, leanX: -0.75, leanZ: -0.6, goldRim: true, collide: true,
  });
  // Upper-east summit shoulder framing the ram's rocky cleft
  buildLimestoneCrag(vb, col, {
    cx: 8.8, cz: -6.8, baseW: 6.2, baseD: 5.6, height: 3.7,
    seed: 715, leanX: 0.75, leanZ: -0.5, goldRim: true, collide: true,
  });
  // Mid-east terraced buttress guiding the switchback westward toward (-2.3, -2.5)
  buildLimestoneCrag(vb, col, {
    cx: 5.4, cz: -1.7, baseW: 5.2, baseD: 3.8, height: 2.85,
    seed: 716, leanX: 0.65, leanZ: -0.35, goldRim: true, collide: true,
  });
  // Far-west bold cliff shoulder above the lower trail
  buildLimestoneCrag(vb, col, {
    cx: -9.6, cz: 1.8, baseW: 7.0, baseD: 6.0, height: 4.1,
    seed: 717, leanX: -0.8, leanZ: -0.5, goldRim: true, collide: true,
  });
  // Lower-west limestone outcrop guiding the switchback eastward from basecamp (0,8) toward (2.4,4.4)
  buildLimestoneCrag(vb, col, {
    cx: -4.4, cz: 4.3, baseW: 4.6, baseD: 3.2, height: 2.25,
    seed: 718, leanX: -0.55, leanZ: -0.25, goldRim: true, collide: true,
  });
  // Far-east broad stepped ridge sloping gently toward the lower foothills
  buildLimestoneCrag(vb, col, {
    cx: 10.2, cz: 2.4, baseW: 6.4, baseD: 5.6, height: 3.1,
    seed: 719, leanX: 0.8, leanZ: -0.4, goldRim: true, collide: true,
  });

  // 2-3. Stepped secondary rock terraces hugging the flanks for organic mountainside flow
  buildRockLedge(vb, col, -7.8, 7.8, 4.4, 3.0, 1.5, 720, { goldRim: true, collide: true });
  buildRockLedge(vb, col, 8.2, 7.2, 4.2, 2.8, 1.35, 721, { goldRim: true, collide: true });
  buildRockLedge(vb, col, -5.0, -9.2, 3.2, 2.4, 1.85, 722, { goldRim: true, collide: true });
  buildRockLedge(vb, col, 6.2, -3.9, 2.8, 2.2, 1.45, 723, { goldRim: false, collide: true });

  // 2-4. Outer flanking mountainside crags (|x| > 13.5, sloping smoothly downward toward camera, zero vertical side walls)
  buildLimestoneCrag(vb, null, {
    cx: -14.6, cz: -10.5, baseW: 6.6, baseD: 6.2, height: 4.8,
    seed: 724, leanX: -0.6, leanZ: -0.4, goldRim: true, collide: false,
  });
  buildLimestoneCrag(vb, null, {
    cx: 14.5, cz: -10.2, baseW: 6.4, baseD: 6.0, height: 4.4,
    seed: 725, leanX: 0.6, leanZ: -0.4, goldRim: true, collide: false,
  });
  buildLimestoneCrag(vb, null, {
    cx: -15.2, cz: -2.6, baseW: 6.0, baseD: 6.2, height: 3.5,
    seed: 726, leanX: -0.5, leanZ: -0.3, goldRim: true, collide: false,
  });
  buildLimestoneCrag(vb, null, {
    cx: 15.0, cz: -3.0, baseW: 5.8, baseD: 6.0, height: 3.2,
    seed: 727, leanX: 0.5, leanZ: -0.3, goldRim: true, collide: false,
  });
  buildLimestoneCrag(vb, null, {
    cx: -14.2, cz: 6.8, baseW: 5.6, baseD: 5.2, height: 2.35,
    seed: 728, leanX: -0.4, leanZ: -0.2, goldRim: true, collide: false,
  });
  buildLimestoneCrag(vb, null, {
    cx: 14.2, cz: 6.6, baseW: 5.4, baseD: 5.0, height: 2.2,
    seed: 729, leanX: 0.4, leanZ: -0.2, goldRim: true, collide: false,
  });

  // 3. Winding Zigzag Stone-and-Earth Trail Paving & Wayfinding Cairns
  buildSwitchbackPaving(vb, MORIAH_TRAIL_PTS, 735);
  buildTrailCairn(vb, col, 4.1, 4.8, 743, true);
  buildTrailCairn(vb, col, 2.5, 1.3, 744, true);
  buildTrailCairn(vb, col, -4.2, -2.4, 745, true);
  buildTrailCairn(vb, col, -2.7, -4.8, 746, false);
  buildTrailCairn(vb, col, 2.8, -4.6, 747, false);

  // 4. Summit Burnt-Offering Altar (POS_AKEDAH_ALTAR = 0, -7) at Playable Height (y = 0.60)
  buildAltarRockPlinth(vb, col, 0, -7);
  const altar = buildStoneAltar(true);
  altar.position.set(0, 0.6, -7);
  root.add(altar);

  // Warm wispy incense/offering smoke rising gently from the altar
  buildSmokeColumn(vb, 0, 2.35, -7.0, 4.6, 801, 0x9c9488);

  // 5. Ram Caught in Thorny Thicket (POS_RAM_THICKET = 3.2, -7.5) at Playable Height (y = 0.28)
  buildRamThicketHollow(vb, col, 3.2, -7.5);
  const ram = new RamInThicket(3.2, -7.5);
  ram.root.position.y = 0.28;
  root.add(ram.root);

  // 6. Southern Foothill Basecamp (POS_DONKEY_BASECAMP = -3, 8; POS_WOOD_PILE = 0, 8)
  // Natural earth campsite without flat wooden deck
  const donkey = new Donkey(-3, 8);
  donkey.root.rotation.y = 0.55; // angled naturally toward the campfire and trail
  root.add(donkey.root);
  col.addBox(-3, 8, 2.0, 1.8);

  // Donkey gear: saddlebags, waterskin, hay sheaf, hitching post
  vb.box(-4.4, 0, 8.1, 0.72, 0.44, 0.66, PAL.wood[1], { tex: 'wood' });
  vb.box(-4.35, 0.44, 8.1, 0.6, 0.34, 0.54, PAL.fur.dark, { tex: 'wool' });
  vb.box(-2.0, 0, 9.25, 0.48, 0.34, 0.64, 0x724b2c, { tex: 'plain' });
  vb.box(-1.95, 0, 7.45, 1.05, 0.34, 0.7, PAL.straw[1], { tex: 'reed' });

  // Split firewood bundle & chopping log right beside POS_WOOD_PILE (0,8), keeping spawn (0,8) open
  buildSplitWoodBundle(vb, col, 1.25, 0, 7.65, 1.05, 0.55, 0.78);
  vb.box(1.95, 0, 7.9, 0.42, 0.36, 0.42, PAL.wood[2], { tex: 'bark' });
  vb.box(1.95, 0.36, 7.9, 0.34, 0.04, 0.34, PAL.wood[4], { tex: 'plain', ao: false });

  // Servants' campfire east of basecamp
  P.campfire(vb, col, 3.3, 8.7);

  // 7. Altitude-Graded Highland Vegetation (olive trees at foothills -> hardy scrub mid-slope -> bare golden-lit crags near summit)
  P.oliveTree(vb, col, -9.4, 10.5);
  P.oliveTree(vb, col, 10.4, 10.0);
  P.oliveTree(vb, col, -10.2, 5.8);
  P.oliveTree(vb, col, 6.6, 9.6);
  P.oliveTree(vb, col, -6.2, 10.2);

  // Mid-slope hardy shrubs tucked into rock crevices
  P.bush(vb, col, -5.8, 6.4, 0.85, PAL.shrub);
  P.bush(vb, col, 6.2, 5.2, 0.9, PAL.shrub);
  P.bush(vb, col, 6.5, 1.8, 0.8, PAL.shrub);
  P.bush(vb, col, -5.6, -1.5, 0.78, PAL.shrub);
  P.bush(vb, col, -4.6, -7.8, 0.68, PAL.shrub);
  P.bush(vb, col, 4.9, -9.1, 0.72, PAL.shrub);

  // Dry golden mountain grass patches tucked along the trail & boulders
  const slopeTufts: ReadonlyArray<[number, number, number]> = [
    [-5.2, 9.6, 5], [5.4, 9.2, 5],
    [-2.4, 5.8, 4], [4.4, 3.6, 4],
    [-3.8, 1.2, 4], [2.6, -1.4, 4],
    [-4.8, -4.4, 4], [4.6, -4.8, 4],
  ];
  for (let i = 0; i < slopeTufts.length; i++) {
    const [tx, tz, tc] = slopeTufts[i];
    buildHighlandTuftPatch(vb, tx, tz, tc, 790 + i * 7);
  }

  // Side boulder dressing with cool limestone tone
  const dr = new Dressing(vb, col, 1600);
  dr.rocks(-8.4, 9.4, 3, MORIAH_PAL.midLimestone);
  dr.rocks(8.8, 8.8, 3, MORIAH_PAL.midLimestone);
  dr.rocks(-10.8, 7.2, 3, MORIAH_PAL.midLimestone);
  dr.rocks(11.8, -2.2, 3, MORIAH_PAL.midLimestone);
  dr.shrubs(-5.2, 6.8, 3, [MORIAH_PAL.drySage, MORIAH_PAL.dryOlive]);
  dr.shrubs(5.6, 6.4, 3, [MORIAH_PAL.drySage, MORIAH_PAL.dryOlive]);

  // 8. Rich Southern Foreground Filling Bottom 1/3 of Camera View (z = 11 .. 20)
  buildMoriahForeground(vb, col);

  // Subtle mountain ground cover across open walkable areas
  scatterGroundCover(vb, col, {
    seed: 701,
    half: 18,
    count: 196,
    flowers: [0xf4d878, 0xf2ecd2],
    tufts: [MORIAH_PAL.dryGold, MORIAH_PAL.dryOlive, MORIAH_PAL.drySage],
    pebbles: [MORIAH_PAL.coolSlate, MORIAH_PAL.midLimestone, MORIAH_PAL.paleCrest],
  });

  const stageMesh = vb.build();
  root.add(stageMesh);

  // 9. Warm Golden Divine Dawn Light Over the Summit Altar
  const divineLight = new THREE.PointLight(0xffe084, 2.8, 18, 1.35);
  divineLight.position.set(0, 4.4, -6.8);
  root.add(divineLight);

  col.bounds = { minX: -14.5, maxX: 14.5, minZ: -14.5, maxZ: 14.5 };

  // per-frame zero allocation update
  const update = (_dt: number, time: number) => {
    divineLight.intensity = 2.8 + Math.sin(time * 5.5) * 0.35;
  };

  return {
    root,
    col,
    bounds: col.bounds,
    altar,
    ram,
    donkey,
    divineLight,
    update,
  };
}
