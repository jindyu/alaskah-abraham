import { VoxelBuilder } from '../voxel';
import { PAL } from '../palette';
import { Collision } from '../collision';
import { hash2 } from '../../core/rng';
import { tintColor } from './common';
import { buildSplitWoodBundle } from './scenery36';

/**
 * Cool blue-gray limestone & warm golden dawn accent palette for Mount Moriah.
 * Cool albedo counters DAWN's warm orange-peach lighting so shaded cliffs read
 * genuinely blue-slate while sunlit ridges glow warm limestone and gold.
 */
export const MORIAH_PAL = {
  // Pure albedo tones for tex: 'plain' (no warm stone texture multiplication)
  deepSlate: 0x4b5c70,
  coolSlate: 0x62758a,
  midLimestone: 0x7e92a6,
  lightLimestone: 0x9cb0c2,
  paleCrest: 0xbbcdd9,
  // Cool blue-shifted multipliers for tex: 'cliff' & 'stone' (offsetting warm PAL.stone map)
  cliffDark: 0x86a2c4,
  cliffMid: 0xa4c0de,
  cliffLight: 0xc4ddf4,
  stoneCool: 0xb6cde4,
  stonePale: 0xd0e2f2,
  // Warm golden dawn accents
  goldRim: 0xf2c868,
  goldCap: 0xe6b650,
  goldBright: 0xffe088,
  goldStone: 0xf4dc9c,
  // Highland scrub & dry grass
  drySage: 0x5d7252,
  dryOlive: 0x768556,
  dryGold: 0xc9ab5c,
  dryOchre: 0xb09048,
} as const;

export interface LimestoneCragOpts {
  cx: number;
  cz: number;
  baseW: number;
  baseD: number;
  height: number;
  seed: number;
  leanX?: number;
  leanZ?: number;
  goldRim?: boolean;
  collide?: boolean;
  colScale?: number;
}

/**
 * Sculpt an asymmetrical, terraced natural limestone crag with sedimentary strata,
 * stepped shoulder lobes, scree boulders at the base, and optional golden dawn rim highlights.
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
    colScale = 0.76,
  } = o;

  const layers = Math.max(3, Math.min(7, Math.round(height / 0.72)));
  let curY = 0;

  for (let l = 0; l < layers; l++) {
    const t0 = l / layers;
    const t1 = (l + 1) / layers;
    const remain = height - curY;
    const lh = l === layers - 1
      ? Math.max(0.28, remain)
      : Math.max(0.32, (height / layers) * (0.82 + hash2(l, 1, seed) * 0.36));

    // Irregular taper from wide base ledge to narrow craggy crown
    const taperW = 1 - Math.pow(t0, 1.15) * 0.62;
    const taperD = 1 - Math.pow(t0, 1.1) * 0.58;
    const w = Math.max(0.85, baseW * taperW * (0.92 + hash2(l, 2, seed) * 0.16));
    const d = Math.max(0.75, baseD * taperD * (0.92 + hash2(l, 3, seed) * 0.16));

    const ox = leanX * Math.pow(t0, 1.1) + (hash2(l, 4, seed) - 0.5) * 0.45 * (1 - t0 * 0.5);
    const oz = leanZ * Math.pow(t0, 1.1) + (hash2(l, 5, seed) - 0.5) * 0.35 * (1 - t0 * 0.5);
    const lx = cx + ox;
    const lz = cz + oz;

    // Alternate cliff strata texture and smooth cool-slate limestone beds
    const useCliff = l % 2 === 0;
    const mainColor = useCliff
      ? (t0 < 0.3 ? MORIAH_PAL.cliffDark : t0 < 0.7 ? MORIAH_PAL.cliffMid : MORIAH_PAL.cliffLight)
      : (t0 < 0.3 ? MORIAH_PAL.coolSlate : t0 < 0.7 ? MORIAH_PAL.midLimestone : MORIAH_PAL.lightLimestone);

    vb.box(lx, curY, lz, w, lh + 0.02, d, mainColor, {
      tex: useCliff ? 'cliff' : 'plain',
      jitter: 0.04,
      ao: l === 0,
    });

    // Asymmetrical jutting shoulder lobe to break rectangular silhouette
    const sideSign = hash2(l, 6, seed) < 0.5 ? -1 : 1;
    const lobeW = w * (0.42 + hash2(l, 7, seed) * 0.24);
    const lobeD = d * (0.48 + hash2(l, 8, seed) * 0.24);
    const lobeH = lh * (0.68 + hash2(l, 9, seed) * 0.28);
    const lobeX = lx + sideSign * (w * 0.34);
    const lobeZ = lz + (hash2(l, 10, seed) - 0.4) * d * 0.35;
    const lobeColor = useCliff ? MORIAH_PAL.midLimestone : MORIAH_PAL.cliffMid;
    vb.box(lobeX, curY, lobeZ, lobeW, lobeH, lobeD, lobeColor, {
      tex: useCliff ? 'plain' : 'cliff',
      jitter: 0.05,
      ao: l === 0,
    });

    // Secondary front-stepped terrace ledge on lower strata
    if (l < layers - 2 && hash2(l, 11, seed) > 0.25) {
      const shelfW = w * (0.46 + hash2(l, 12, seed) * 0.25);
      const shelfD = Math.max(0.5, d * 0.36);
      const shelfX = lx - sideSign * w * 0.22;
      const shelfZ = lz + d * 0.38;
      vb.box(shelfX, curY, shelfZ, shelfW, lh * 0.62, shelfD, MORIAH_PAL.stoneCool, {
        tex: 'stone',
        jitter: 0.04,
        ao: l === 0,
      });
    }

    // Thin pale weathered cap + sunlit golden west-facing dawn rim on stepped ledges
    const capY = curY + lh;
    if (l === layers - 1) {
      vb.box(lx, capY, lz, w * 0.84, 0.14, d * 0.82, MORIAH_PAL.paleCrest, {
        tex: 'plain',
        jitter: 0.03,
        ao: false,
      });
      if (goldRim) {
        // Warm golden morning light striking the west-southwest crest edge
        vb.box(lx - w * 0.14, capY + 0.12, lz + d * 0.1, w * 0.56, 0.1, d * 0.52, MORIAH_PAL.goldRim, {
          tex: 'plain',
          jitter: 0.03,
          ao: false,
        });
      }
    } else if (goldRim && t1 > 0.48) {
      // Subtle golden dawn bevel along the sunlit western shoulder of upper strata
      vb.box(lx - w * 0.38, capY - 0.08, lz + d * 0.16, Math.max(0.28, w * 0.26), 0.1, Math.max(0.35, d * 0.52), MORIAH_PAL.goldCap, {
        tex: 'plain',
        jitter: 0.04,
        ao: false,
      });
    }

    curY += lh;
  }

  // Natural talus / fallen scree rocks hugging the base perimeter
  const screeCount = 3 + Math.floor(hash2(seed, 21, 901) * 3);
  for (let k = 0; k < screeCount; k++) {
    const a = (k / screeCount) * Math.PI * 2 + hash2(k, 22, seed) * 0.9;
    const rx = cx + Math.cos(a) * (baseW * 0.48 + 0.25);
    const rz = cz + Math.sin(a) * (baseD * 0.46 + 0.25);
    const sw = 0.42 + hash2(k, 23, seed) * 0.55;
    const sh = 0.22 + hash2(k, 24, seed) * 0.38;
    const sd = 0.38 + hash2(k, 25, seed) * 0.48;
    const sc = k % 2 === 0 ? MORIAH_PAL.midLimestone : MORIAH_PAL.stoneCool;
    vb.box(rx, 0, rz, sw, sh, sd, sc, { tex: k % 2 === 0 ? 'plain' : 'stone', jitter: 0.05 });
    if (k === 0 && goldRim) {
      vb.box(rx - sw * 0.1, sh, rz + sd * 0.08, sw * 0.55, 0.07, sd * 0.5, MORIAH_PAL.goldStone, {
        tex: 'plain',
        ao: false,
      });
    }
  }

  if (col && collide) {
    col.addBox(cx + leanX * 0.12, cz + leanZ * 0.12, baseW * colScale, baseD * colScale);
  }
}

/**
 * Low stepped natural limestone terrace slab (decorative visual elevation flanking the trail).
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
  const h1 = h * 0.56;
  const h2 = h - h1;
  vb.box(cx, 0, cz, w, h1, d, MORIAH_PAL.cliffDark, { tex: 'cliff', jitter: 0.04 });
  vb.box(
    cx + (hash2(seed, 1, 811) - 0.5) * 0.3,
    h1,
    cz - 0.12,
    w * 0.84,
    h2,
    d * 0.8,
    MORIAH_PAL.midLimestone,
    { tex: 'plain', jitter: 0.04 },
  );
  vb.box(cx, h, cz - 0.1, w * 0.72, 0.08, d * 0.68, MORIAH_PAL.paleCrest, {
    tex: 'plain',
    ao: false,
  });
  if (opts.goldRim) {
    vb.box(cx - w * 0.18, h + 0.05, cz + d * 0.08, w * 0.42, 0.07, d * 0.34, MORIAH_PAL.goldRim, {
      tex: 'plain',
      ao: false,
    });
  }
  if (col && opts.collide) {
    col.addBox(cx, cz, w * 0.82, d * 0.82);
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
  vb.box(x, 0, z, 0.68 * s, 0.24 * s, 0.62 * s, MORIAH_PAL.coolSlate, { tex: 'plain', jitter: 0.04 });
  vb.box(x + 0.04, 0.24 * s, z - 0.02, 0.48 * s, 0.22 * s, 0.46 * s, MORIAH_PAL.stoneCool, { tex: 'stone', jitter: 0.04 });
  vb.box(x - 0.03, 0.46 * s, z + 0.03, 0.3 * s, 0.18 * s, 0.28 * s, MORIAH_PAL.paleCrest, { tex: 'plain', jitter: 0.03 });
  vb.box(x - 0.04, 0.64 * s, z + 0.04, 0.18 * s, 0.09 * s, 0.18 * s, MORIAH_PAL.goldRim, { tex: 'plain', ao: false });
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
      const sw = 0.72 + hash2(i * 17 + s, 3, seed) * 0.48;
      const sd = 0.58 + hash2(i * 17 + s, 4, seed) * 0.42;
      const warm = hash2(i * 17 + s, 5, seed) > 0.72;
      const colHex = warm
        ? MORIAH_PAL.goldStone
        : (s % 2 === 0 ? MORIAH_PAL.stonePale : MORIAH_PAL.paleCrest);
      vb.box(px, 0, pz, sw, 0.05, sd, colHex, {
        tex: warm ? 'plain' : 'stone',
        jitter: 0.04,
        ao: false,
      });

      // Occasional low kerb stone along the outer edge of the path
      if (s % 2 === 0) {
        const nx = -(bz - az) / (dist || 1);
        const nz = (bx - ax) / (dist || 1);
        const side = (i + s) % 2 === 0 ? 1 : -1;
        const kx = px + nx * side * 1.48;
        const kz = pz + nz * side * 1.48;
        vb.box(kx, 0, kz, 0.34, 0.16 + hash2(i, s, seed + 9) * 0.14, 0.3, MORIAH_PAL.coolSlate, {
          tex: 'plain',
          jitter: 0.05,
        });
      }
    }
  }
}

/**
 * Playable-height (y = 0.60) natural stepped limestone summit crest dais for the Akedah altar,
 * flanked by a glowing fire-bowl stone and reserve split-wood bundle.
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
      tex: warm ? 'plain' : 'stone',
      jitter: 0.03,
      ao: false,
    });
  }

  // Tier 1: irregular natural limestone foundation ledge (y = 0 .. 0.30)
  vb.box(cx, 0, cz, 3.3, 0.3, 2.7, MORIAH_PAL.cliffMid, { tex: 'cliff', jitter: 0.04 });
  vb.box(cx - 1.35, 0, cz - 0.35, 1.2, 0.26, 1.5, MORIAH_PAL.coolSlate, { tex: 'plain', jitter: 0.04 });
  vb.box(cx + 1.4, 0, cz + 0.2, 1.1, 0.24, 1.4, MORIAH_PAL.midLimestone, { tex: 'plain', jitter: 0.04 });
  // South approach step stone leading up to the altar
  vb.box(cx, 0, cz + 1.42, 1.9, 0.18, 0.52, MORIAH_PAL.stonePale, { tex: 'stone', jitter: 0.03 });
  vb.box(cx, 0.18, cz + 1.38, 1.5, 0.05, 0.36, MORIAH_PAL.goldRim, { tex: 'plain', ao: false });

  // Tier 2: flat-topped summit altar shelf (y = 0.30 .. 0.60) with golden dawn bevel
  vb.box(cx, 0.3, cz, 2.55, 0.28, 2.1, MORIAH_PAL.stoneCool, { tex: 'stone', jitter: 0.03 });
  vb.box(cx, 0.56, cz, 2.42, 0.06, 1.96, MORIAH_PAL.paleCrest, { tex: 'plain', ao: false });
  // Warm golden sunlit altar rim accent along south and west faces
  vb.box(cx, 0.58, cz + 0.96, 2.46, 0.06, 0.14, MORIAH_PAL.goldBright, { tex: 'plain', ao: false });
  vb.box(cx - 1.18, 0.58, cz, 0.14, 0.06, 1.96, MORIAH_PAL.goldRim, { tex: 'plain', ao: false });

  // Compact collider only on the altar core so south/west/east approach stays open
  col.addBox(cx, cz, 2.5, 2.1);

  // Fire-carrying bronze brazier resting on a flat rock southwest of the altar
  const bx = cx - 2.05;
  const bz = cz + 1.05;
  vb.box(bx, 0, bz, 0.76, 0.36, 0.72, MORIAH_PAL.coolSlate, { tex: 'plain', jitter: 0.04 });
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
  // Low cool-limestone shelf (y = 0 .. 0.28)
  vb.box(cx, 0, cz, 2.1, 0.28, 1.8, MORIAH_PAL.stoneCool, { tex: 'stone', jitter: 0.04 });
  vb.box(cx + 0.5, 0, cz - 0.55, 1.5, 0.55, 1.1, MORIAH_PAL.cliffMid, { tex: 'cliff', jitter: 0.04 });
  vb.box(cx - 0.25, 0.28, cz + 0.52, 1.1, 0.06, 0.26, MORIAH_PAL.goldRim, { tex: 'plain', ao: false });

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
 * Dry highland grass tuft cluster (warm gold/ochre & dusty sage) for foreground & crevices.
 */
export function buildHighlandTuftPatch(
  vb: VoxelBuilder,
  cx: number,
  cz: number,
  count: number,
  seed: number,
): void {
  const tones = [MORIAH_PAL.dryGold, MORIAH_PAL.dryOchre, MORIAH_PAL.dryOlive, MORIAH_PAL.drySage, 0xdac074];
  for (let k = 0; k < count; k++) {
    const ox = (hash2(k, 1, seed) - 0.5) * 2.2;
    const oz = (hash2(k, 2, seed) - 0.5) * 1.8;
    const blades = 3 + Math.floor(hash2(k, 3, seed) * 3);
    const base = tones[Math.floor(hash2(k, 4, seed) * tones.length)];
    for (let b = 0; b < blades; b++) {
      const bx = cx + ox + (hash2(k * 7 + b, 5, seed) - 0.5) * 0.32;
      const bz = cz + oz + (hash2(k * 7 + b, 6, seed) - 0.5) * 0.28;
      const bh = 0.22 + hash2(k * 7 + b, 7, seed) * 0.34;
      vb.box(bx, 0, bz, 0.07, bh, 0.07, tintColor(base, 0.88 + hash2(b, k, seed) * 0.26), {
        tex: 'plain',
        ao: false,
      });
    }
  }
}

/**
 * Rich southern foreground dressing (z = 11 .. 20.5) filling the bottom third of the viewport
 * with low cool-slate boulders, highland scrub, dry golden grass patches, and twin trail cairns.
 */
export function buildMoriahForeground(vb: VoxelBuilder, col: Collision): void {
  // Twin weathered trail cairns framing the southern approach path
  buildTrailCairn(vb, col, -2.2, 11.4, 741, true);
  buildTrailCairn(vb, col, 2.5, 11.9, 742, true);

  // Low stepped limestone outcrops framing left and right foreground edges
  buildRockLedge(vb, col, -11.4, 13.0, 4.4, 3.2, 1.45, 751, { goldRim: true, collide: true });
  buildRockLedge(vb, col, 11.6, 12.6, 4.2, 3.0, 1.35, 752, { goldRim: true, collide: true });
  buildRockLedge(vb, null, -14.2, 16.4, 5.2, 3.8, 1.75, 753, { goldRim: true, collide: false });
  buildRockLedge(vb, null, 14.4, 16.0, 5.0, 3.6, 1.65, 754, { goldRim: true, collide: false });

  // Mid-foreground low stratified boulder ledges (south of playable bounds, rich depth without obscuring camp)
  buildRockLedge(vb, null, -7.2, 15.8, 3.6, 2.4, 0.95, 755, { goldRim: true, collide: false });
  buildRockLedge(vb, null, 7.6, 15.6, 3.4, 2.3, 0.9, 756, { goldRim: true, collide: false });
  buildRockLedge(vb, null, -3.4, 17.8, 2.8, 2.0, 0.72, 757, { goldRim: false, collide: false });
  buildRockLedge(vb, null, 3.8, 18.2, 3.1, 2.1, 0.76, 758, { goldRim: true, collide: false });
  buildRockLedge(vb, null, -10.8, 18.8, 3.8, 2.6, 1.15, 759, { goldRim: false, collide: false });
  buildRockLedge(vb, null, 10.6, 19.0, 3.6, 2.5, 1.1, 760, { goldRim: true, collide: false });

  // Scattered low foreground rocks inside & just outside southern edge (preserving central walk corridor)
  const fgRocks: ReadonlyArray<[number, number, number, boolean]> = [
    [-6.6, 11.8, 1.25, true],
    [6.8, 11.6, 1.15, true],
    [-4.8, 13.6, 0.95, true],
    [5.0, 13.8, 1.05, true],
    [-1.9, 15.2, 0.75, false],
    [2.1, 15.4, 0.8, false],
    [-8.8, 14.4, 1.1, false],
    [9.2, 14.2, 1.0, false],
    [0.6, 18.8, 0.7, false],
    [-5.8, 19.4, 0.95, false],
    [6.4, 19.6, 0.9, false],
  ];
  for (let i = 0; i < fgRocks.length; i++) {
    const [rx, rz, rs, block] = fgRocks[i];
    const h = rs * (0.42 + hash2(i, 3, 761) * 0.22);
    vb.box(rx, 0, rz, rs, h * 0.65, rs * 0.85, MORIAH_PAL.coolSlate, { tex: 'plain', jitter: 0.05 });
    vb.box(rx - 0.05, h * 0.65, rz + 0.04, rs * 0.72, h * 0.35, rs * 0.64, MORIAH_PAL.stoneCool, { tex: 'stone', jitter: 0.04 });
    if (i % 3 === 0) {
      vb.box(rx - rs * 0.14, h, rz + rs * 0.08, rs * 0.42, 0.06, rs * 0.36, MORIAH_PAL.goldRim, { tex: 'plain', ao: false });
    }
    if (block) col.addCircle(rx, rz, rs * 0.45);
  }

  // Highland dry shrubs & dense golden dry-grass patches across the southern foreground
  const shrubCols = [MORIAH_PAL.drySage, MORIAH_PAL.dryOlive, PAL.shrub[2], 0x5c6e46];
  const fgShrubs: ReadonlyArray<[number, number, number]> = [
    [-8.6, 12.2, 0.95],
    [8.8, 12.4, 0.9],
    [-5.4, 14.6, 0.82],
    [5.6, 14.8, 0.85],
    [-11.8, 15.4, 1.0],
    [12.0, 15.2, 0.95],
    [-2.8, 16.4, 0.72],
    [2.6, 16.8, 0.78],
    [-7.8, 17.8, 0.9],
    [8.2, 17.6, 0.88],
    [-0.9, 18.2, 0.68],
    [1.4, 19.4, 0.75],
    [-13.4, 18.0, 0.95],
    [13.2, 18.4, 0.92],
  ];
  for (let i = 0; i < fgShrubs.length; i++) {
    const [bx, bz, bs] = fgShrubs[i];
    const base = shrubCols[i % shrubCols.length];
    vb.box(bx, 0, bz, bs, bs * 0.56, bs * 0.88, tintColor(base, 0.78), { tex: 'canopy', jitter: 0.05 });
    vb.box(bx + 0.1, bs * 0.42, bz - 0.06, bs * 0.72, bs * 0.42, bs * 0.66, base, { tex: 'canopy', jitter: 0.05, ao: false });
    vb.box(bx - 0.08, bs * 0.76, bz + 0.04, bs * 0.42, bs * 0.24, bs * 0.4, i % 2 === 0 ? MORIAH_PAL.dryGold : tintColor(base, 1.18, 0.05), {
      tex: 'canopy',
      jitter: 0.04,
      ao: false,
    });
  }

  // Dry golden grass tuft clusters filling the empty ground gaps across z = 11 .. 20
  const tuftSpots: ReadonlyArray<[number, number, number]> = [
    [-4.2, 11.6, 5], [4.4, 11.4, 5],
    [-9.6, 13.6, 6], [-3.2, 13.4, 5], [3.4, 13.6, 5], [9.8, 13.4, 6],
    [-12.6, 16.8, 6], [-6.2, 16.2, 6], [-1.2, 15.8, 5], [1.6, 16.2, 5], [6.4, 16.4, 6], [12.4, 16.6, 6],
    [-9.2, 18.8, 6], [-4.4, 18.6, 6], [0.2, 17.6, 5], [4.6, 18.8, 6], [9.4, 18.6, 6],
  ];
  for (let i = 0; i < tuftSpots.length; i++) {
    const [tx, tz, tc] = tuftSpots[i];
    buildHighlandTuftPatch(vb, tx, tz, tc, 780 + i * 11);
  }
}
