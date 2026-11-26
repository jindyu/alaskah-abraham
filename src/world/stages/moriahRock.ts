import { VoxelBuilder, type TexSpec } from '../voxel';
import { PAL } from '../palette';
import { Collision } from '../collision';
import { hash2 } from '../../core/rng';
import { tintColor } from './common';
import { buildSplitWoodBundle } from './scenery36';

/**
 * Weathered Judean limestone & gray-brown highland rock palette for Mount Moriah.
 * 3-step gray-brown/limestone rock variation with earthy soil & dry mountain scrub;
 * golden dawn accents are reserved strictly for the summit altar sanctuary.
 */
export const MORIAH_PAL = {
  // Gray-brown & weathered limestone tones (3 steps: dark crevice -> mid gray-brown -> pale limestone)
  deepSlate: 0x59554e,
  coolSlate: 0x6c675f,
  midLimestone: 0x857e73,
  lightLimestone: 0x9f978a,
  paleCrest: 0xbbb3a4,
  // Texture-friendly multipliers for tex: 'cliff', 'farStrata', 'farGrain', 'stone'
  cliffDark: 0x7c766d,
  cliffMid: 0x968f84,
  cliffLight: 0xb2aa9c,
  stoneCool: 0xa29b8f,
  stonePale: 0xc4bcb0,
  // Earth & highland soil between rocks
  soilDark: 0x766550,
  soilMid: 0x8e7a61,
  soilLight: 0xa48f72,
  // Warm golden dawn accents (summit altar area only)
  goldRim: 0xefc66c,
  goldCap: 0xdfb254,
  goldBright: 0xffdf8c,
  goldStone: 0xe6d29c,
  // Highland scrub & dry mountain grass
  drySage: 0x5c6b47,
  dryOlive: 0x747e50,
  dryGold: 0xb89e56,
  dryOchre: 0x9e8548,
} as const;

const ROCK_SHADE_FAMILIES: ReadonlyArray<readonly [number, number, number]> = [
  // 0: Warm weathered gray-brown limestone
  [0x766f65, 0x8f877a, 0xaba292],
  // 1: Neutral chalky highland limestone
  [0x7c7a74, 0x96928a, 0xb5b0a5],
  // 2: Darker gray-taupe mountain stone
  [0x66625c, 0x7d7870, 0x989186],
];

const ROCK_TEX_STRATA: TexSpec = { top: 'farGrain', side: 'farStrata' };
const ROCK_TEX_CLIFF: TexSpec = { top: 'farGrain', side: 'cliff' };
const ROCK_TEX_STONE: TexSpec = { top: 'stone', side: 'cliff' };

export interface LimestoneCragOpts {
  cx: number;
  cz: number;
  baseW: number;
  baseD: number;
  height: number;
  seed: number;
  leanX?: number;
  leanZ?: number;
  /** Only enabled selectively near the summit altar; mountain crags keep natural stone tops */
  goldRim?: boolean;
  collide?: boolean;
  colScale?: number;
  /** Optional explicit tier count (clamped to 2..4) */
  tiers?: number;
}

/**
 * Emit one chamfered (corner-clipped) irregular rock tier by overlapping two
 * orthogonal slightly offset slabs so sharp 90-degree box corners are eroded away.
 */
function emitChamferedTier(
  vb: VoxelBuilder,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: number,
  tex: TexSpec,
  seed: number,
  layerIdx: number,
  ao: boolean,
): void {
  const cutA = 0.72 + hash2(layerIdx, 1, seed) * 0.1;
  const cutB = 0.7 + hash2(layerIdx, 2, seed) * 0.1;
  const jx = (hash2(layerIdx, 3, seed) - 0.5) * Math.min(0.32, w * 0.1);
  const jz = (hash2(layerIdx, 4, seed) - 0.5) * Math.min(0.28, d * 0.1);
  const hDelta = h * (0.88 + hash2(layerIdx, 5, seed) * 0.16);

  // Primary elongated span (chamfers Z corners)
  vb.box(x, y, z, w, h + 0.02, d * cutB, color, { tex, jitter: 0.05, ao });
  // Cross span (chamfers X corners) with slight natural shade shift & height step
  vb.box(
    x + jx,
    y,
    z + jz,
    w * cutA,
    hDelta + 0.02,
    d,
    tintColor(color, 0.94 + hash2(layerIdx, 6, seed) * 0.12),
    { tex, jitter: 0.05, ao },
  );
}

/**
 * Sculpt an organic, multi-tiered (2..4 strata) irregular Judean limestone rock mass
 * with chamfered edges, jutting shoulders, broken craggy crown stones, earthy base skirt,
 * scree boulders, and occasional crevice dry-grass tufts. Zero flat orange roofs.
 */
export function buildLimestoneCrag(
  vb: VoxelBuilder,
  col: Collision | null,
  o: LimestoneCragOpts,
): void {
  const {
    cx,
    cz,
    baseW,
    baseD,
    height,
    seed,
    leanX = 0,
    leanZ = 0,
    goldRim = false,
    collide = true,
    colScale = 0.68,
  } = o;

  const family = ROCK_SHADE_FAMILIES[Math.floor(hash2(seed, 1, 701) * ROCK_SHADE_FAMILIES.length)];
  const autoTiers = Math.round(1.75 + height * 0.52 + (hash2(seed, 2, 701) - 0.5) * 0.6);
  const layers = Math.max(2, Math.min(4, o.tiers ?? autoTiers));

  // Subtle earthy soil skirt rooting the rock mass into the slope
  if (hash2(seed, 3, 709) > 0.22) {
    const soilCol = hash2(seed, 4, 709) > 0.5 ? MORIAH_PAL.soilMid : MORIAH_PAL.soilDark;
    vb.box(
      cx + (hash2(seed, 5, 709) - 0.5) * 0.4,
      0,
      cz + baseD * 0.18,
      baseW * 1.12,
      0.08 + hash2(seed, 6, 709) * 0.07,
      baseD * 0.92,
      soilCol,
      { tex: 'farGrain', jitter: 0.06, ao: false },
    );
  }

  let curY = 0;
  let topX = cx;
  let topZ = cz;
  let topW = baseW;
  let topD = baseD;

  for (let l = 0; l < layers; l++) {
    const t0 = l / layers;
    const remain = height - curY;
    const isTop = l === layers - 1;
    const lh = isTop
      ? Math.max(0.28, remain)
      : Math.max(0.32, (height / layers) * (0.8 + hash2(l, 11, seed) * 0.42));

    // Irregular taper from broad base ledge to narrower stepped upper ridge
    const taperW = 1 - Math.pow(t0, 1.12) * (0.52 + hash2(seed, 7, 713) * 0.14);
    const taperD = 1 - Math.pow(t0, 1.08) * (0.5 + hash2(seed, 8, 713) * 0.14);
    const w = Math.max(0.75, baseW * taperW * (0.9 + hash2(l, 12, seed) * 0.2));
    const d = Math.max(0.68, baseD * taperD * (0.9 + hash2(l, 13, seed) * 0.2));

    const ox = leanX * Math.pow(t0, 1.05) + (hash2(l, 14, seed) - 0.5) * 0.55 * (1 - t0 * 0.35);
    const oz = leanZ * Math.pow(t0, 1.05) + (hash2(l, 15, seed) - 0.5) * 0.45 * (1 - t0 * 0.35);
    const lx = cx + ox;
    const lz = cz + oz;

    const shadeIdx = l === 0 ? 0 : isTop ? 2 : 1;
    const baseTone = tintColor(family[shadeIdx], 0.93 + hash2(l, 16, seed) * 0.14);
    const tierTex = l % 2 === 0 ? ROCK_TEX_STRATA : ROCK_TEX_CLIFF;

    emitChamferedTier(vb, lx, curY, lz, w, lh, d, baseTone, tierTex, seed + l * 19, l, l === 0);

    // Asymmetrical jutting shoulder / eroded buttress breaking rectangular mass
    const sideSign = hash2(l, 17, seed) < 0.5 ? -1 : 1;
    const lobeW = w * (0.36 + hash2(l, 18, seed) * 0.24);
    const lobeD = d * (0.4 + hash2(l, 19, seed) * 0.24);
    const lobeH = lh * (0.55 + hash2(l, 20, seed) * 0.35);
    const lobeX = lx + sideSign * (w * 0.36);
    const lobeZ = lz + (hash2(l, 21, seed) - 0.45) * d * 0.42;
    const lobeTone = tintColor(family[Math.min(2, shadeIdx + (l % 2))], 0.92 + hash2(l, 22, seed) * 0.14);
    vb.box(lobeX, curY, lobeZ, lobeW, lobeH, lobeD, lobeTone, {
      tex: l % 2 === 0 ? ROCK_TEX_CLIFF : ROCK_TEX_STONE,
      jitter: 0.05,
      ao: l === 0,
    });

    // Optional downhill rocky bench on lower tier
    if (l === 0 && hash2(seed, 23, 719) > 0.32) {
      const shelfW = w * (0.38 + hash2(seed, 24, 719) * 0.22);
      const shelfD = Math.max(0.45, d * (0.32 + hash2(seed, 25, 719) * 0.18));
      const shelfX = lx - sideSign * w * 0.26;
      const shelfZ = lz + d * 0.38;
      vb.box(shelfX, 0, shelfZ, shelfW, lh * 0.58, shelfD, tintColor(family[1], 0.96), {
        tex: ROCK_TEX_STONE,
        jitter: 0.05,
        ao: true,
      });
    }

    // Occasional tiny dry grass tuft sprouting on a lower stepped shoulder
    if (l === 0 && height > 1.2 && hash2(seed, 26, 727) > 0.42) {
      const gx = lobeX + (hash2(seed, 27, 727) - 0.5) * lobeW * 0.4;
      const gz = lobeZ + (hash2(seed, 28, 727) - 0.5) * lobeD * 0.4;
      const gy = curY + lobeH;
      for (let b = 0; b < 3; b++) {
        const bx = gx + (hash2(b, 1, seed + 77) - 0.5) * 0.24;
        const bz = gz + (hash2(b, 2, seed + 77) - 0.5) * 0.22;
        const bh = 0.16 + hash2(b, 3, seed + 77) * 0.2;
        vb.box(bx, gy, bz, 0.07, bh, 0.07, b === 0 ? MORIAH_PAL.dryGold : MORIAH_PAL.dryOlive, {
          tex: 'plain',
          ao: false,
        });
      }
    }

    topX = lx;
    topZ = lz;
    topW = w;
    topD = d;
    curY += lh;
  }

  // Eroded irregular crown stones breaking the flat top silhouette
  const crestCount = height > 2.2 ? 2 : 1;
  for (let c = 0; c < crestCount; c++) {
    const cw = Math.max(0.42, topW * (0.34 + hash2(c, 31, seed) * 0.24));
    const cd = Math.max(0.38, topD * (0.34 + hash2(c, 32, seed) * 0.24));
    const ch = 0.16 + hash2(c, 33, seed) * Math.min(0.42, height * 0.14);
    const crx = topX + (hash2(c, 34, seed) - 0.5) * topW * 0.38;
    const crz = topZ + (hash2(c, 35, seed) - 0.55) * topD * 0.34;
    const crestColor = tintColor(family[2], 1.02 + hash2(c, 36, seed) * 0.08);
    vb.box(crx, curY - 0.03, crz, cw, ch, cd, crestColor, {
      tex: ROCK_TEX_STRATA,
      jitter: 0.05,
      ao: false,
    });
    // Subtle sunlit limestone glint ONLY when goldRim is explicitly requested near the summit altar
    if (goldRim && c === 0) {
      vb.box(crx - cw * 0.22, curY + ch - 0.04, crz + cd * 0.18, cw * 0.34, 0.05, cd * 0.28, MORIAH_PAL.goldStone, {
        tex: 'farGrain',
        ao: false,
      });
    }
  }

  // Natural talus / fallen scree boulders hugging the downhill & side flanks
  const screeCount = 2 + Math.floor(hash2(seed, 41, 901) * 4);
  for (let k = 0; k < screeCount; k++) {
    const a = (k / screeCount) * Math.PI * 2 + hash2(k, 42, seed) * 1.1;
    const distScale = 0.44 + hash2(k, 43, seed) * 0.22;
    const rx = cx + Math.cos(a) * (baseW * distScale + 0.18);
    const rz = cz + Math.sin(a) * (baseD * distScale + 0.18);
    const sw = 0.34 + hash2(k, 44, seed) * 0.56;
    const sh = 0.16 + hash2(k, 45, seed) * 0.34;
    const sd = 0.32 + hash2(k, 46, seed) * 0.5;
    const sc = tintColor(family[k % 3], 0.9 + hash2(k, 47, seed) * 0.18);
    vb.box(rx, 0, rz, sw, sh, sd, sc, {
      tex: k % 2 === 0 ? ROCK_TEX_STRATA : ROCK_TEX_STONE,
      jitter: 0.05,
    });
  }

  if (col && collide) {
    col.addBox(cx + leanX * 0.12, cz + leanZ * 0.12, baseW * colScale, baseD * colScale);
  }
}

/**
 * Low irregular stepped limestone outcrop / foothill mound (2..3 chamfered tiers,
 * earthy shoulder, no flat orange top).
 */
export function buildRockLedge(
  vb: VoxelBuilder,
  col: Collision | null,
  cx: number,
  cz: number,
  w: number,
  d: number,
  h: number,
  seed: number,
  opts: { goldRim?: boolean; collide?: boolean } = {},
): void {
  const family = ROCK_SHADE_FAMILIES[Math.floor(hash2(seed, 1, 811) * ROCK_SHADE_FAMILIES.length)];
  const tiers = h > 1.25 ? 3 : 2;

  // Compacted foothill earth mound partially burying the rock edge
  vb.box(
    cx + (hash2(seed, 2, 811) - 0.5) * 0.35,
    0,
    cz + d * 0.14,
    w * 1.12,
    Math.min(0.16, h * 0.2),
    d * 0.95,
    hash2(seed, 3, 811) > 0.5 ? MORIAH_PAL.soilMid : MORIAH_PAL.soilLight,
    { tex: 'farGrain', jitter: 0.05, ao: false },
  );

  let curY = 0;
  for (let l = 0; l < tiers; l++) {
    const t0 = l / tiers;
    const lh = l === tiers - 1 ? Math.max(0.18, h - curY) : h * (0.48 + hash2(l, 4, seed) * 0.14);
    const tw = w * (1 - t0 * 0.38) * (0.92 + hash2(l, 5, seed) * 0.16);
    const td = d * (1 - t0 * 0.36) * (0.92 + hash2(l, 6, seed) * 0.16);
    const ox = (hash2(l, 7, seed) - 0.5) * w * 0.18;
    const oz = (hash2(l, 8, seed) - 0.55) * d * 0.16;
    const tone = tintColor(family[Math.min(2, l)], 0.94 + hash2(l, 9, seed) * 0.12);
    emitChamferedTier(vb, cx + ox, curY, cz + oz, tw, lh, td, tone, l % 2 === 0 ? ROCK_TEX_STRATA : ROCK_TEX_CLIFF, seed + l * 13, l, l === 0);
    curY += lh;
  }

  // Small irregular weathered stone resting off-center on top
  const capW = w * (0.28 + hash2(seed, 10, 811) * 0.18);
  const capD = d * (0.28 + hash2(seed, 11, 811) * 0.18);
  const capH = 0.12 + hash2(seed, 12, 811) * 0.18;
  vb.box(
    cx + (hash2(seed, 13, 811) - 0.5) * w * 0.3,
    curY - 0.02,
    cz + (hash2(seed, 14, 811) - 0.5) * d * 0.25,
    capW,
    capH,
    capD,
    opts.goldRim ? MORIAH_PAL.goldStone : family[2],
    { tex: ROCK_TEX_STRATA, jitter: 0.05, ao: false },
  );

  // Scree stone & dry grass blades tucked beside the ledge
  const side = hash2(seed, 15, 811) < 0.5 ? -1 : 1;
  vb.box(
    cx + side * (w * 0.48),
    0,
    cz + d * 0.28,
    0.42 + hash2(seed, 16, 811) * 0.36,
    0.18 + hash2(seed, 17, 811) * 0.2,
    0.38 + hash2(seed, 18, 811) * 0.32,
    family[1],
    { tex: ROCK_TEX_STONE, jitter: 0.05 },
  );

  if (col && opts.collide) {
    col.addBox(cx, cz, w * 0.72, d * 0.72);
  }
}

/**
 * Small stacked stone trail cairn marking the pilgrimage ascent up Mount Moriah.
 */
export function buildTrailCairn(
  vb: VoxelBuilder,
  col: Collision | null,
  x: number,
  z: number,
  seed: number,
  collide = false,
): void {
  const s = 0.85 + hash2(seed, 1, 733) * 0.3;
  vb.box(x, 0, z, 0.68 * s, 0.24 * s, 0.62 * s, MORIAH_PAL.coolSlate, { tex: ROCK_TEX_STONE, jitter: 0.05 });
  vb.box(x + 0.04, 0.24 * s, z - 0.02, 0.48 * s, 0.22 * s, 0.46 * s, MORIAH_PAL.midLimestone, { tex: ROCK_TEX_STONE, jitter: 0.05 });
  vb.box(x - 0.03, 0.46 * s, z + 0.03, 0.3 * s, 0.18 * s, 0.28 * s, MORIAH_PAL.lightLimestone, { tex: ROCK_TEX_STRATA, jitter: 0.04 });
  vb.box(x - 0.04, 0.64 * s, z + 0.04, 0.18 * s, 0.09 * s, 0.18 * s, MORIAH_PAL.paleCrest, { tex: 'farGrain', ao: false });
  if (col && collide) {
    col.addCircle(x, z, 0.36 * s);
  }
}

/**
 * Flat natural flagstone paving along the switchback ascent (y = 0.04, walkable, no collider).
 */
export function buildSwitchbackPaving(
  vb: VoxelBuilder,
  pts: ReadonlyArray<number>,
  seed: number,
): void {
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const ax = pts[i], az = pts[i + 1];
    const bx = pts[i + 2], bz = pts[i + 3];
    const dist = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.round(dist / 1.15));
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps;
      const px = ax + (bx - ax) * t + (hash2(i * 17 + s, 1, seed) - 0.5) * 0.4;
      const pz = az + (bz - az) * t + (hash2(i * 17 + s, 2, seed) - 0.5) * 0.35;
      const sw = 0.68 + hash2(i * 17 + s, 3, seed) * 0.46;
      const sd = 0.56 + hash2(i * 17 + s, 4, seed) * 0.4;
      const nearSummit = pz < -3.5;
      const colHex = nearSummit && hash2(i * 17 + s, 5, seed) > 0.68
        ? MORIAH_PAL.goldStone
        : (s % 2 === 0 ? MORIAH_PAL.stonePale : MORIAH_PAL.paleCrest);
      vb.box(px, 0, pz, sw, 0.045, sd, colHex, {
        tex: s % 2 === 0 ? 'stone' : 'farGrain',
        jitter: 0.04,
        ao: false,
      });

      // Occasional low kerb stone along the outer edge of the path
      if (s % 2 === 0 && hash2(i, s, seed + 3) > 0.35) {
        const nx = -(bz - az) / (dist || 1);
        const nz = (bx - ax) / (dist || 1);
        const side = (i + s) % 2 === 0 ? 1 : -1;
        const kx = px + nx * side * 1.48;
        const kz = pz + nz * side * 1.48;
        vb.box(kx, 0, kz, 0.34, 0.14 + hash2(i, s, seed + 9) * 0.14, 0.3, MORIAH_PAL.coolSlate, {
          tex: ROCK_TEX_STONE,
          jitter: 0.05,
        });
      }
    }
  }
}

/**
 * Playable-height (y = 0.60) natural stepped limestone summit crest dais for the Akedah altar,
 * flanked by a glowing fire-bowl stone, reserve split-wood bundle, and selective golden-dawn rim accents.
 */
export function buildAltarRockPlinth(
  vb: VoxelBuilder,
  col: Collision,
  cx: number,
  cz: number,
): void {
  // Subtle flat summit sanctuary flagstones around the dais (walkable at y=0)
  const sanctuarySlabs: ReadonlyArray<[number, number, number, number, boolean]> = [
    [cx, cz + 1.8, 2.8, 1.3, true],
    [cx - 1.8, cz + 1.3, 1.5, 1.2, false],
    [cx + 1.9, cz + 1.2, 1.6, 1.1, false],
    [cx - 2.3, cz - 0.1, 1.3, 1.4, false],
    [cx + 2.2, cz - 0.3, 1.4, 1.3, true],
  ];
  for (const [sx, sz, sw, sd, warm] of sanctuarySlabs) {
    vb.box(sx, 0, sz, sw, 0.05, sd, warm ? MORIAH_PAL.goldStone : MORIAH_PAL.stonePale, {
      tex: warm ? 'farGrain' : 'stone',
      jitter: 0.03,
      ao: false,
    });
  }

  // Tier 1: irregular natural limestone foundation ledge (y = 0 .. 0.30)
  vb.box(cx, 0, cz, 3.3, 0.3, 2.6, MORIAH_PAL.cliffMid, { tex: ROCK_TEX_CLIFF, jitter: 0.04 });
  vb.box(cx - 1.35, 0, cz - 0.35, 1.2, 0.26, 1.45, MORIAH_PAL.coolSlate, { tex: ROCK_TEX_STRATA, jitter: 0.04 });
  vb.box(cx + 1.4, 0, cz + 0.2, 1.1, 0.24, 1.35, MORIAH_PAL.midLimestone, { tex: ROCK_TEX_STRATA, jitter: 0.04 });
  // South approach step stone leading up to the altar
  vb.box(cx, 0, cz + 1.42, 1.9, 0.18, 0.52, MORIAH_PAL.stonePale, { tex: 'stone', jitter: 0.03 });
  vb.box(cx, 0.18, cz + 1.38, 1.45, 0.05, 0.34, MORIAH_PAL.goldRim, { tex: 'farGrain', ao: false });

  // Tier 2: flat-topped summit altar shelf (y = 0.30 .. 0.60) with selective golden-dawn rim highlight
  vb.box(cx, 0.3, cz, 2.55, 0.28, 2.1, MORIAH_PAL.stoneCool, { tex: ROCK_TEX_STONE, jitter: 0.03 });
  vb.box(cx, 0.56, cz, 2.42, 0.06, 1.96, MORIAH_PAL.paleCrest, { tex: 'farGrain', ao: false });
  // Warm golden sunlit altar rim accent strictly along the altar dais edge
  vb.box(cx, 0.58, cz + 0.96, 2.46, 0.06, 0.14, MORIAH_PAL.goldBright, { tex: 'plain', ao: false });
  vb.box(cx - 1.18, 0.58, cz, 0.14, 0.06, 1.96, MORIAH_PAL.goldRim, { tex: 'plain', ao: false });

  // Compact collider only on the altar core so south/west/east approach stays open
  col.addBox(cx, cz, 2.5, 2.1);

  // Fire-carrying bronze brazier resting on a flat rock southwest of the altar
  const bx = cx - 2.05;
  const bz = cz + 1.05;
  vb.box(bx, 0, bz, 0.76, 0.36, 0.72, MORIAH_PAL.coolSlate, { tex: ROCK_TEX_STONE, jitter: 0.04 });
  vb.box(bx, 0.36, bz, 0.52, 0.18, 0.52, 0x9c6e34, { tex: 'metal', jitter: 0.03 });
  vb.box(bx, 0.54, bz, 0.34, 0.14, 0.34, 0xff6a14, { tex: 'flame', ao: false });
  vb.box(bx, 0.66, bz, 0.18, 0.14, 0.18, 0xffda58, { tex: 'flame', ao: false });
  col.addCircle(bx, bz, 0.42);

  // Reserve split firewood bundle resting west of the altar
  buildSplitWoodBundle(vb, col, cx - 2.65, 0, cz - 0.25, 1.15, 0.56, 0.85);
}

/**
 * Natural limestone shelf and airy, gnarled thorny bramble behind RamInThicket
 * so the white ram and its caught horns remain clearly readable (no solid green box).
 */
export function buildRamThicketHollow(
  vb: VoxelBuilder,
  col: Collision,
  cx: number,
  cz: number,
): void {
  // Low weathered limestone shelf (y = 0 .. 0.28)
  vb.box(cx, 0, cz, 2.05, 0.28, 1.75, MORIAH_PAL.stoneCool, { tex: ROCK_TEX_STONE, jitter: 0.04 });
  vb.box(cx + 0.5, 0, cz - 0.55, 1.45, 0.54, 1.05, MORIAH_PAL.cliffMid, { tex: ROCK_TEX_CLIFF, jitter: 0.04 });
  vb.box(cx - 0.25, 0.28, cz + 0.52, 1.05, 0.05, 0.24, MORIAH_PAL.paleCrest, { tex: 'farGrain', ao: false });

  // Gnarled thorn branches curving behind & northeast of the ram
  const stems: ReadonlyArray<[number, number, number, number, number]> = [
    [cx + 0.55, cz - 0.75, 0.12, 1.35, 0.25],
    [cx - 0.45, cz - 0.8, 0.11, 1.15, -0.3],
    [cx + 0.95, cz - 0.25, 0.12, 1.28, 0.38],
    [cx + 0.1, cz - 0.92, 0.1, 1.42, 0.12],
    [cx + 0.88, cz + 0.28, 0.1, 0.95, 0.42],
  ];
  for (let i = 0; i < stems.length; i++) {
    const [sx, sz, thick, h, tilt] = stems[i];
    vb.at(sx, 0.26, sz, i * 0.9, () => {
      vb.box(0, 0, 0, thick, h, thick, PAL.bark[1], { tex: 'bark', jitter: 0.05 });
      vb.box(0.14, h * 0.6, 0.05, thick * 0.75, h * 0.48, thick * 0.75, PAL.bark[2], { tex: 'bark', ao: false });
    }, 0, tilt);
  }

  // Sparse, airy sage-olive & golden-tipped bramble clusters around the back/east rim
  const clusters: ReadonlyArray<[number, number, number, number, number]> = [
    [cx + 0.6, 0.85, cz - 0.82, 0.68, MORIAH_PAL.drySage],
    [cx - 0.48, 0.72, cz - 0.86, 0.58, PAL.shrub[2]],
    [cx + 1.02, 0.78, cz - 0.32, 0.66, MORIAH_PAL.dryOlive],
    [cx + 0.15, 1.18, cz - 0.95, 0.62, MORIAH_PAL.drySage],
    [cx + 0.92, 0.62, cz + 0.22, 0.52, PAL.shrub[3]],
    [cx + 0.52, 1.38, cz - 0.78, 0.44, MORIAH_PAL.dryGold],
  ];
  for (const [fx, fy, fz, fs, fc] of clusters) {
    vb.box(fx, fy, fz, fs, fs * 0.62, fs * 0.86, fc, { tex: 'canopy', jitter: 0.06, ao: false });
    vb.box(fx - 0.06, fy + fs * 0.52, fz + 0.04, fs * 0.58, fs * 0.32, fs * 0.54, tintColor(fc, 1.18, 0.06), {
      tex: 'canopy',
      jitter: 0.05,
      ao: false,
    });
  }

  col.addBox(cx, cz, 1.85, 1.65);
}

/**
 * Dry highland grass tuft cluster (warm ochre/gold & dusty sage) for foothills & rock crevices.
 */
export function buildHighlandTuftPatch(
  vb: VoxelBuilder,
  cx: number,
  cz: number,
  count: number,
  seed: number,
): void {
  const tones = [MORIAH_PAL.dryGold, MORIAH_PAL.dryOchre, MORIAH_PAL.dryOlive, MORIAH_PAL.drySage, 0xc9b36b];
  for (let k = 0; k < count; k++) {
    const ox = (hash2(k, 1, seed) - 0.5) * 2.2;
    const oz = (hash2(k, 2, seed) - 0.5) * 1.8;
    const blades = 3 + Math.floor(hash2(k, 3, seed) * 3);
    const base = tones[Math.floor(hash2(k, 4, seed) * tones.length)];
    for (let b = 0; b < blades; b++) {
      const bx = cx + ox + (hash2(k * 7 + b, 5, seed) - 0.5) * 0.32;
      const bz = cz + oz + (hash2(k * 7 + b, 6, seed) - 0.5) * 0.28;
      const bh = 0.2 + hash2(k * 7 + b, 7, seed) * 0.34;
      vb.box(bx, 0, bz, 0.07, bh, 0.07, tintColor(base, 0.88 + hash2(b, k, seed) * 0.26), {
        tex: 'plain',
        ao: false,
      });
    }
  }
}

/**
 * Low rolling earthen-and-limestone hillock for southern foothills (gentle contour,
 * earthy soil base with weathered limestone stones poking through, zero boxy silhouette).
 */
export function buildFoothillKnoll(
  vb: VoxelBuilder,
  col: Collision | null,
  cx: number,
  cz: number,
  w: number,
  d: number,
  h: number,
  seed: number,
  collide = false,
): void {
  const family = ROCK_SHADE_FAMILIES[Math.floor(hash2(seed, 1, 763) * ROCK_SHADE_FAMILIES.length)];
  const soil = hash2(seed, 2, 763) > 0.5 ? MORIAH_PAL.soilMid : MORIAH_PAL.soilLight;
  const baseH = h * 0.42;

  // Low irregular earth swell
  emitChamferedTier(vb, cx, 0, cz, w, baseH, d, soil, 'farGrain', seed, 0, true);

  // Embedded weathered limestone outcrop rising out of one side of the earth swell
  const sideX = (hash2(seed, 3, 763) - 0.5) * w * 0.28;
  const sideZ = (hash2(seed, 4, 763) - 0.5) * d * 0.22;
  const rockW = w * (0.48 + hash2(seed, 5, 763) * 0.24);
  const rockD = d * (0.46 + hash2(seed, 6, 763) * 0.24);
  const rockH = h - baseH + 0.08;
  emitChamferedTier(vb, cx + sideX, baseH * 0.68, cz + sideZ, rockW, rockH, rockD, family[1], ROCK_TEX_STRATA, seed + 17, 1, false);

  // Occasional small pale crown stone
  if (hash2(seed, 7, 763) > 0.38) {
    vb.box(
      cx + sideX + (hash2(seed, 8, 763) - 0.5) * rockW * 0.3,
      baseH * 0.68 + rockH - 0.02,
      cz + sideZ + (hash2(seed, 9, 763) - 0.5) * rockD * 0.28,
      rockW * 0.46,
      0.1 + hash2(seed, 10, 763) * 0.14,
      rockD * 0.42,
      family[2],
      { tex: ROCK_TEX_STRATA, jitter: 0.05, ao: false },
    );
  }

  // Dry foothill scrub or grass cluster nestled on the opposite shoulder
  const tx = cx - sideX * 0.85;
  const tz = cz - sideZ * 0.7;
  for (let b = 0; b < 4; b++) {
    const bx = tx + (hash2(b, 11, seed) - 0.5) * 0.55;
    const bz = tz + (hash2(b, 12, seed) - 0.5) * 0.45;
    const bh = 0.18 + hash2(b, 13, seed) * 0.26;
    vb.box(bx, baseH * 0.75, bz, 0.07, bh, 0.07, b % 2 === 0 ? MORIAH_PAL.dryOlive : MORIAH_PAL.dryGold, {
      tex: 'plain',
      ao: false,
    });
  }

  if (col && collide) {
    col.addBox(cx, cz, w * 0.66, d * 0.66);
  }
}

/** Local deterministic PRNG for organic non-grid foothill scattering */
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Natural rolling southern foothills (z = 10.5 .. 20.5) filling the bottom third of the viewport
 * with low scattered earth-and-limestone hillocks, irregular fieldstones, hardy shrubs, and dry grass.
 * Strictly non-grid deterministic scatter; preserves the central southern trail corridor.
 */
export function buildMoriahForeground(vb: VoxelBuilder, col: Collision): void {
  // Twin weathered trail cairns framing the southern approach path
  buildTrailCairn(vb, col, -2.35, 11.4, 741, true);
  buildTrailCairn(vb, col, 2.55, 11.85, 742, true);

  const rnd = makeRng(7801);
  const placed: Array<{ x: number; z: number; r: number }> = [
    { x: -2.35, z: 11.4, r: 1.4 },
    { x: 2.55, z: 11.85, r: 1.4 },
    { x: 3.3, z: 8.7, r: 2.8 },
    { x: -3.0, z: 8.0, r: 3.0 },
    { x: 0.0, z: 8.0, r: 3.0 },
    // Protect foothill olive trees so foreground knolls never clip trunks
    { x: -9.2, z: 10.6, r: 1.6 },
    { x: 10.2, z: 9.8, r: 1.6 },
    { x: 6.8, z: 9.5, r: 1.5 },
    { x: -6.1, z: 10.0, r: 1.5 },
  ];

  // 1. Scattered low rolling foothill knolls & low ledges (gently taller only near far edges)
  let knollCount = 0;
  for (let attempt = 0; attempt < 95 && knollCount < 18; attempt++) {
    const x = (rnd() * 2 - 1) * 18.0;
    const z = 11.2 + rnd() * 9.2;
    // Keep southern approach trail clear
    if (Math.abs(x) < 2.9 && z < 17.0) continue;
    if (Math.abs(x) < 2.2) continue;

    const edgeFactor = Math.min(1, Math.max(0, (Math.abs(x) - 5.5) / 11.0));
    const southSlope = Math.min(1, Math.max(0, (z - 11.0) / 9.5));
    const w = 1.65 + rnd() * (1.85 + edgeFactor * 1.1);
    const d = w * (0.62 + rnd() * 0.36);
    const rad = Math.max(w, d) * 0.56;

    let tooClose = false;
    for (let i = 0; i < placed.length; i++) {
      const p = placed[i];
      if (Math.hypot(x - p.x, z - p.z) < rad + p.r * 0.78) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    // Gentle rolling hill height: low toward camera, slightly rising at outer flanks
    const h = (0.38 + edgeFactor * 0.62 - southSlope * 0.14) * (0.72 + rnd() * 0.52);
    const seed = 750 + attempt * 13;
    const collide = Math.abs(x) < 13.8 && z < 13.8;

    if (rnd() < 0.62) {
      buildFoothillKnoll(vb, col, x, z, w, d, Math.max(0.32, h), seed, collide);
    } else {
      buildRockLedge(vb, col, x, z, w * 0.9, d * 0.88, Math.max(0.4, h * 1.12), seed, {
        goldRim: false,
        collide,
      });
    }

    placed.push({ x, z, r: rad });
    knollCount++;
  }

  // 2. Irregular scattered small foothill boulders between knolls
  let boulderCount = 0;
  for (let attempt = 0; attempt < 70 && boulderCount < 16; attempt++) {
    const x = (rnd() * 2 - 1) * 16.5;
    const z = 11.0 + rnd() * 9.0;
    if (Math.abs(x) < 1.9) continue;

    let clash = false;
    for (let i = 0; i < placed.length; i++) {
      if (Math.hypot(x - placed[i].x, z - placed[i].z) < placed[i].r * 0.82 + 0.65) {
        clash = true;
        break;
      }
    }
    if (clash) continue;

    const rs = 0.55 + rnd() * 0.72;
    const h = rs * (0.34 + rnd() * 0.28);
    const fam = ROCK_SHADE_FAMILIES[boulderCount % ROCK_SHADE_FAMILIES.length];
    vb.box(x, 0, z, rs, h * 0.65, rs * (0.72 + rnd() * 0.3), fam[0], { tex: ROCK_TEX_STONE, jitter: 0.05 });
    vb.box(x + (rnd() - 0.5) * 0.14, h * 0.62, z + (rnd() - 0.5) * 0.12, rs * 0.68, h * 0.38, rs * 0.62, fam[2], {
      tex: ROCK_TEX_STRATA,
      jitter: 0.05,
    });
    if (Math.abs(x) < 13.5 && z < 13.8 && rs > 0.85) {
      col.addCircle(x, z, rs * 0.44);
    }
    placed.push({ x, z, r: rs * 0.65 });
    boulderCount++;
  }

  // 3. Scattered dry highland shrubs nestled between the foothill boulders
  const shrubCols = [MORIAH_PAL.drySage, MORIAH_PAL.dryOlive, PAL.shrub[2], 0x5c6e46];
  let shrubCount = 0;
  for (let attempt = 0; attempt < 80 && shrubCount < 20; attempt++) {
    const bx = (rnd() * 2 - 1) * 16.8;
    const bz = 11.0 + rnd() * 8.8;
    if (Math.abs(bx) < 1.8 && bz < 16.5) continue;

    let clash = false;
    for (let i = 0; i < placed.length; i++) {
      if (Math.hypot(bx - placed[i].x, bz - placed[i].z) < placed[i].r * 0.75 + 0.45) {
        clash = true;
        break;
      }
    }
    if (clash) continue;

    const bs = 0.58 + rnd() * 0.48;
    const base = shrubCols[shrubCount % shrubCols.length];
    vb.box(bx, 0, bz, bs, bs * 0.54, bs * 0.86, tintColor(base, 0.78), { tex: 'canopy', jitter: 0.05 });
    vb.box(bx + (rnd() - 0.5) * 0.2, bs * 0.38, bz + (rnd() - 0.5) * 0.18, bs * 0.7, bs * 0.4, bs * 0.66, base, {
      tex: 'canopy',
      jitter: 0.05,
      ao: false,
    });
    if (rnd() > 0.35) {
      vb.box(bx - 0.06, bs * 0.7, bz + 0.05, bs * 0.42, bs * 0.24, bs * 0.4, tintColor(base, 1.15, 0.04), {
        tex: 'canopy',
        jitter: 0.05,
        ao: false,
      });
    }
    shrubCount++;
  }

  // 4. Scattered dry golden grass tuft clusters across the foothills
  for (let i = 0; i < 24; i++) {
    const tx = (rnd() * 2 - 1) * 16.5;
    const tz = 10.8 + rnd() * 9.0;
    if (Math.abs(tx) < 1.3 && tz < 15.5) continue;
    buildHighlandTuftPatch(vb, tx, tz, 4 + Math.floor(rnd() * 4), 780 + i * 11);
  }
}
