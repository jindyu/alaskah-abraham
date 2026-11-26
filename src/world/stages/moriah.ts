import * as THREE from 'three';
import { VoxelBuilder } from '../voxel';
import { PAL } from '../palette';
import { Collision } from '../collision';
import { buildStoneAltar } from '../props/biblicalProps';
import * as P from '../props';
import { Donkey, RamInThicket } from '../../entities/animals';
import { buildFarField, buildHorizonPlane, scatterGroundCover, tintColor } from './common';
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
  buildFoothillKnoll,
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

/** Deterministic LCG PRNG for organic non-grid rock & scrub placement */
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Keep-out check preserving walkability to every interaction, spawn, and cutscene spot:
 * - Spawn & wood pile (0, 8), donkey (-3, 8), campfire (3.3, 8.7)
 * - Staging cutscene lane (-1..0, 3..6)
 * - Winding trail & trail climb (0, 1)
 * - Summit Akedah position (0, -5), altar (0, -7), ram in thicket (3.2, -7.5)
 */
function isMoriahKeepOut(x: number, z: number, pad: number): boolean {
  // Winding pilgrimage footpath
  if (distToPolyline(x, z, MORIAH_TRAIL_PTS) < 2.25 + pad) return true;

  // Basecamp clearing & spawn (0, 8), donkey (-3, 8), campfire (3.3, 8.7)
  if (Math.hypot(x - 0.0, z - 8.0) < 3.1 + pad) return true;
  if (Math.hypot(x - (-3.0), z - 8.0) < 2.7 + pad) return true;
  if (Math.hypot(x - 3.3, z - 8.7) < 2.3 + pad) return true;

  // Staging cutscene walking lane (0,6)->(0,4) and (-1,6)->(-1,3)
  if (x >= -2.5 - pad && x <= 2.2 + pad && z >= 2.2 - pad && z <= 9.2 + pad) return true;

  // Trail climb interaction point (0, 1)
  if (Math.hypot(x - 0.0, z - 1.0) < 2.8 + pad) return true;

  // Summit sanctuary: player Akedah spot (0, -5), altar (0, -7), ram thicket (3.2, -7.5)
  if (Math.hypot(x - 0.0, z - (-5.0)) < 2.5 + pad) return true;
  if (Math.hypot(x - 0.0, z - (-7.0)) < 3.85 + pad) return true;
  if (Math.hypot(x - 3.2, z - (-7.5)) < 2.65 + pad) return true;
  if (Math.hypot(x - 1.6, z - (-6.2)) < 2.15 + pad) return true;

  // Scenic open saddle immediately north behind the altar so altar & dawn glow stay legible
  if (x >= -1.8 - pad * 0.4 && x <= 2.1 + pad * 0.4 && z >= -11.4 && z <= -8.0) return true;

  return false;
}

/** High-resolution procedural Mount Moriah ground: weathered gray-brown limestone, highland soil, dry grass foothills, warm dust trail */
function buildMoriahGroundMesh(): THREE.Mesh {
  const resolution = 512;
  const rockGround = [0x6f6b63, 0x827c73, 0x958e82, 0xa8a092] as const;
  const earthGround = [0x816f59, 0x937f65, 0xa59072] as const;
  const dryScrubGround = [0x6d744d, 0x808556, 0x978e5b] as const;
  const trailGround = [0xb69c75, 0xc9b086, 0xdcc49a, 0xe7d3aa] as const;

  return createStageGroundMesh(MORIAH_GROUND_HALF, resolution, (x, z, _u, _v, i, j) => {
    // 1. Base highland weathered limestone & earthy slope transitioning north (rocky) -> south (earthy foothills)
    const northRock = Math.min(1, Math.max(0, (6 - z) / 20));
    const nRock = fbm(x / 6.5, z / 6.5, 701, 2) * 0.55 + valueNoise(i / 14, j / 14, 702) * 0.3 + hash2(i, j, 703) * 0.15;
    let c = ditherPick(rockGround, nRock, i, j, 0.35);

    // Earth pockets woven between rock slopes (richer on mid & lower foothills)
    const nEarth = fbm(x / 5.2 - 11, z / 5.2 + 7, 706, 2) + (1 - northRock) * 0.24;
    if (nEarth > 0.58) {
      c = ditherPick(earthGround, (nEarth - 0.58) * 2.2, i, j, 0.4);
    }

    // Subtle stratified geological contour ripples
    const contour = Math.sin(z * 0.8 + x * 0.22 + fbm(x / 6, z / 6, 707, 2) * 3.8);
    if (northRock > 0.35) {
      if (contour > 0.84) c = 0xb4aca0;
      else if (contour < -0.85) c = 0x615c54;
    }

    // Dry sage-olive mountain grass patches (abundant on southern foothills, sparse near rocky crest)
    const grassBias = z > 5 ? 0.14 : z < -5 ? -0.18 : 0.02;
    const nGrass = fbm(x / 4.4 + 17, z / 4.4 - 9, 709, 2) + grassBias;
    if (nGrass > 0.6) {
      c = ditherPick(dryScrubGround, (nGrass - 0.6) * 2.4, i, j, 0.4);
    }

    // Fine limestone gravel & dark highland grit
    const hGrit = hash2(i, j, 705);
    if (hGrit < 0.022) c = 0x4f4a43;
    else if (hGrit > 0.982) c = 0xcdc5b6;

    // 2. Natural compacted basecamp clearing (around donkey -3,8 and wood 0,8)
    const dCamp = Math.hypot((x + 0.5) * 0.85, (z - 8.2) * 1.15);
    if (dCamp < 4.4) {
      const nCamp = fbm(x * 1.4, z * 1.4, 711, 2);
      if (nCamp > 0.25 + (dCamp / 4.4) * 0.38) {
        c = ditherPick([0x9c896e, 0xb09b7c, 0xc0aa8a], nCamp, i, j, 0.35);
      }
    }

    // 3. Winding zigzag earth-and-stone mountain trail
    const dPath = distToPolyline(x, z, MORIAH_TRAIL_PTS);
    const trailW = 1.45 + (valueNoise(x * 0.8, z * 0.8, 719) - 0.5) * 0.45;
    if (dPath < trailW) {
      const t = 1 - dPath / trailW;
      const nPath = valueNoise(i / 8, j / 8, 721) * 0.6 + t * 0.4;
      c = ditherPick(trailGround, nPath, i, j, 0.35);
      if (hash2(i, j, 723) < 0.04) c = 0x90897d;
    }

    // 4. Summit sanctuary stone clearing (around altar 0,-7 and ram 3.2,-7.5)
    const dSummit = Math.hypot((x - 0.6) * 0.82, (z + 6.7) * 1.05);
    if (dSummit < 4.8) {
      const nSum = fbm(x * 1.8, z * 1.8, 731, 2);
      if (nSum > 0.22 + (dSummit / 4.8) * 0.34) {
        c = nSum > 0.6 ? 0xc8c0b0 : 0xaea79b;
        if (dSummit < 2.6 && hash2(i, j, 733) < 0.08) c = 0xe6ce92; // sunlit golden stone flecks near altar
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

  // 1. Horizon plane, extended procedural mountain ground, and distant soft highland range
  root.add(buildHorizonPlane(0x8e877d, 360, -0.05, 0.22));
  root.add(buildMoriahGroundMesh());

  buildFarField(root, MORIAH_FAR_HALF, {
    seed: 5,
    pal: [0x635d55, 0x7b746a, 0x968e82, 0xb4ab9c],
    tex: 'soil',
    accents: [0x746d64, 0x737d52, 0x9b8c60],
    haze: 0xc8beb0,
    depth: 44,
    ground: 0x857e74,
    maxH: 3.6,
    rim: { min: 0.8, max: 2.3, south: 0.22 },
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
  buildPerimeterRidges(vb, col, 16.5, [0x68625a, 0x847d72], {
    seed: 701,
    minH: 2.0,
    maxH: 4.0,
    tex: 'cliff',
  });

  // 2. Organic Irregular Mountain Massif: High Northern Summit Crags -> Varied Mid-Slope Outcrops -> Low Southern Foothills
  // Strictly non-grid deterministic pseudo-random placement with rejection spacing!
  const rnd = makeRng(7503);
  const placedRocks: Array<{ x: number; z: number; r: number }> = [];

  // 2-1. Key crowning northern summit peaks framing the altar amphitheater (asymmetrical, high north silhouette)
  const anchorPeaks: ReadonlyArray<{
    x: number; z: number; w: number; d: number; h: number; leanX: number; leanZ: number; tiers: number; goldRim: boolean;
  }> = [
    // Looming northwest summit massif behind & left of altar
    { x: -5.6, z: -13.1, w: 7.4, d: 5.4, h: 5.8, leanX: -0.65, leanZ: -0.45, tiers: 4, goldRim: false },
    // Lower weathered saddle ridge directly behind altar (subtle sunlit crest accent near altar)
    { x: 0.5, z: -12.8, w: 4.3, d: 3.1, h: 2.35, leanX: 0.2, leanZ: -0.3, tiers: 2, goldRim: true },
    // Secondary jagged northeast spire framing the ram's rocky cleft
    { x: 6.4, z: -12.4, w: 6.2, d: 4.8, h: 4.7, leanX: 0.75, leanZ: -0.4, tiers: 4, goldRim: false },
    // High far-west & far-east mountain shoulders framing the upper viewport
    { x: -12.6, z: -12.2, w: 7.0, d: 5.6, h: 5.5, leanX: -0.7, leanZ: -0.4, tiers: 4, goldRim: false },
    { x: 13.1, z: -11.4, w: 6.6, d: 5.2, h: 4.9, leanX: 0.7, leanZ: -0.35, tiers: 4, goldRim: false },
  ];

  for (let i = 0; i < anchorPeaks.length; i++) {
    const p = anchorPeaks[i];
    buildLimestoneCrag(vb, col, {
      cx: p.x,
      cz: p.z,
      baseW: p.w,
      baseD: p.d,
      height: p.h,
      seed: 711 + i * 17,
      leanX: p.leanX,
      leanZ: p.leanZ,
      goldRim: p.goldRim,
      collide: Math.abs(p.x) < 14.2 && p.z > -14.8,
      tiers: p.tiers,
    });
    placedRocks.push({ x: p.x, z: p.z, r: Math.max(p.w, p.d) * 0.46 });
  }

  // 2-2. Deterministic pseudo-random scattered irregular mountain crags & boulders (north high -> south low)
  let scatteredCrags = 0;
  for (let attempt = 0; attempt < 220 && scatteredCrags < 34; attempt++) {
    const x = (rnd() * 2 - 1) * 19.2;
    const z = -15.2 + rnd() * 24.4; // spans z = -15.2 .. +9.2

    // Strong north-to-south height gradient + rising outer mountain flanks
    const northT = Math.min(1, Math.max(0, (9.5 - z) / 24.5));
    const flankT = Math.min(1, Math.max(0, (Math.abs(x) - 3.6) / 13.5));

    // Organic varied widths & depths (no uniform sizes!)
    const sizeRoll = rnd();
    const isLarge = sizeRoll > 0.68 && (northT > 0.35 || flankT > 0.42);
    const baseW = isLarge
      ? 3.8 + rnd() * (2.6 + northT * 1.4)
      : 1.55 + rnd() * (2.35 + northT * 1.1);
    const baseD = baseW * (0.64 + rnd() * 0.44);
    const footprintR = Math.max(baseW, baseD) * 0.5;

    if (isMoriahKeepOut(x, z, footprintR)) continue;

    // Non-grid organic spacing (allow slight rocky clustering on outer flanks, avoid overlap inside)
    let tooClose = false;
    const spacingK = flankT > 0.6 ? 0.64 : 0.78;
    for (let i = 0; i < placedRocks.length; i++) {
      const p = placedRocks[i];
      if (Math.hypot(x - p.x, z - p.z) < (footprintR + p.r) * spacingK) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    // Height rises steeply northward and toward outer flanks, slopes down to low rolling foothills southward
    const rawH = (0.62 + northT * 3.1 + flankT * 1.55) * (0.58 + rnd() * 0.72);
    const height = z > 4.5 ? Math.min(2.1, rawH * 0.72) : Math.min(5.6, rawH);
    const seed = 820 + attempt * 19;
    const insidePlay = Math.abs(x) < 13.8 && z > -13.8 && z < 13.5;

    if (height < 1.15 && z > 1.5 && rnd() < 0.55) {
      buildFoothillKnoll(vb, col, x, z, baseW, baseD, height, seed, insidePlay && height > 0.7);
    } else if (height < 1.65 && rnd() < 0.45) {
      buildRockLedge(vb, col, x, z, baseW, baseD, height, seed, {
        goldRim: false,
        collide: insidePlay,
      });
    } else {
      const leanX = (x < 0 ? -1 : 1) * (0.25 + rnd() * 0.55);
      const leanZ = -(0.15 + rnd() * 0.42);
      const nearAltar = Math.hypot(x, z + 7) < 6.2 && z < -6.0;
      buildLimestoneCrag(vb, insidePlay ? col : null, {
        cx: x,
        cz: z,
        baseW,
        baseD,
        height,
        seed,
        leanX,
        leanZ,
        goldRim: nearAltar && rnd() < 0.35,
        collide: insidePlay,
        colScale: 0.66,
      });
    }

    placedRocks.push({ x, z, r: footprintR });
    scatteredCrags++;
  }

  // 2-3. Earth pockets, tumbled crevice stones, hardy mountain shrubs, and dry grass tucked between rocks
  const shrubCols = [MORIAH_PAL.drySage, MORIAH_PAL.dryOlive, PAL.shrub[2], 0x5c6e46];
  let interstitialCount = 0;
  for (let attempt = 0; attempt < 150 && interstitialCount < 42; attempt++) {
    const x = (rnd() * 2 - 1) * 16.0;
    const z = -10.5 + rnd() * 20.5;
    if (isMoriahKeepOut(x, z, 0.7)) continue;

    let insideRock = false;
    for (let i = 0; i < placedRocks.length; i++) {
      if (Math.hypot(x - placedRocks[i].x, z - placedRocks[i].z) < placedRocks[i].r * 0.72) {
        insideRock = true;
        break;
      }
    }
    if (insideRock) continue;

    const kind = rnd();
    if (kind < 0.42) {
      buildHighlandTuftPatch(vb, x, z, 3 + Math.floor(rnd() * 4), 1200 + attempt * 7);
    } else if (kind < 0.74) {
      // Hardy highland shrub nestled in soil between rocks
      const bs = 0.52 + rnd() * 0.44;
      const base = shrubCols[interstitialCount % shrubCols.length];
      vb.box(x, 0, z, bs * 1.15, 0.05, bs * 1.05, MORIAH_PAL.soilMid, { tex: 'farGrain', ao: false });
      vb.box(x, 0.03, z, bs, bs * 0.54, bs * 0.88, tintColor(base, 0.78), { tex: 'canopy', jitter: 0.05 });
      vb.box(x + (rnd() - 0.5) * 0.16, bs * 0.38, z - 0.04, bs * 0.68, bs * 0.38, bs * 0.64, base, {
        tex: 'canopy',
        jitter: 0.05,
        ao: false,
      });
    } else {
      // Small irregular weathered fieldstone + soil patch
      const sw = 0.45 + rnd() * 0.55;
      const sh = 0.18 + rnd() * 0.28;
      const sd = 0.4 + rnd() * 0.5;
      vb.box(x, 0, z, sw * 1.25, 0.04, sd * 1.2, MORIAH_PAL.soilDark, { tex: 'farGrain', ao: false });
      vb.box(x, 0, z, sw, sh, sd, rnd() > 0.5 ? MORIAH_PAL.midLimestone : MORIAH_PAL.coolSlate, {
        tex: { top: 'farGrain', side: 'cliff' },
        jitter: 0.05,
      });
    }
    interstitialCount++;
  }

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
  const donkey = new Donkey(-3, 8);
  donkey.root.rotation.y = 0.55;
  root.add(donkey.root);
  col.addBox(-3, 8, 2.0, 1.8);

  // Donkey gear: saddlebags, waterskin, hay sheaf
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

  // 7. Altitude-Graded Highland Vegetation (olive trees on southern foothills -> hardy shrubs mid-slope -> bare rocky summit)
  const oliveSpots: ReadonlyArray<[number, number]> = [
    [-9.2, 10.6],
    [10.2, 9.8],
    [-10.4, 6.1],
    [6.8, 9.5],
    [-6.1, 10.0],
  ];
  for (let i = 0; i < oliveSpots.length; i++) {
    const [ox, oz] = oliveSpots[i];
    if (!col.blocked(ox, oz, 0.9)) {
      P.oliveTree(vb, col, ox, oz);
    }
  }

  // Mid-slope hardy shrubs tucked into rock crevices
  const midShrubs: ReadonlyArray<[number, number, number]> = [
    [-5.8, 6.4, 0.85],
    [6.2, 5.2, 0.9],
    [6.5, 1.8, 0.8],
    [-5.6, -1.5, 0.78],
    [-4.6, -7.8, 0.68],
    [4.9, -9.1, 0.72],
  ];
  for (let i = 0; i < midShrubs.length; i++) {
    const [sx, sz, ss] = midShrubs[i];
    if (!col.blocked(sx, sz, 0.75)) {
      P.bush(vb, col, sx, sz, ss, PAL.shrub);
    }
  }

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

  // Side boulder dressing with weathered limestone tone
  const dr = new Dressing(vb, col, 1600);
  dr.rocks(-8.4, 9.4, 3, MORIAH_PAL.midLimestone);
  dr.rocks(8.8, 8.8, 3, MORIAH_PAL.midLimestone);
  dr.shrubs(-5.2, 6.8, 3, [MORIAH_PAL.drySage, MORIAH_PAL.dryOlive]);
  dr.shrubs(5.6, 6.4, 3, [MORIAH_PAL.drySage, MORIAH_PAL.dryOlive]);

  // 8. Low Rolling Southern Foothills Filling Bottom 1/3 of Camera View (z = 11 .. 20.5)
  buildMoriahForeground(vb, col);

  // Subtle mountain ground cover across open walkable areas
  scatterGroundCover(vb, col, {
    seed: 701,
    half: 18,
    count: 210,
    flowers: [0xecd27a, 0xeee8d0],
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
