import { VoxelBuilder, type TexSpec } from '../voxel';
import { PAL } from '../palette';
import { Collision } from '../collision';
import { fbm, hash2, valueNoise } from '../../core/rng';
import { tintColor } from './common';

/**
 * Red-brown sandstone canyon, glossy black-violet bitumen pit, and opposing war-camp palette
 * for the Valley of Siddim & Hobah stage.
 */
export const SIDDIM_PAL = {
  // Multi-tier reddish-brown sandstone strata (dark iron-rust -> canyon red -> warm terracotta -> sunlit ochre)
  strataDeep: 0x6a2f1f,
  strataDark: 0x823b26,
  strataMid: 0x9e4c30,
  strataWarm: 0xb8603c,
  strataLight: 0xce7a4e,
  strataCap: 0xdc9664,
  strataOchre: 0xc98f5a,
  // Glossy black-purple bitumen/tar liquid tones (paired with wetStone roughness 0.5)
  tarDeep: 0x261a34,
  tarMid: 0x352248,
  tarPlum: 0x452d5e,
  tarIndigo: 0x2d2444,
  tarRich: 0x523670,
  // Iridescent specular oil-slick highlight tones (paired with metal material for glossy sheen)
  tarSheenA: 0x6f5398,
  tarSheenB: 0x8c70ba,
  tarSheenBlue: 0x54649c,
  tarGlint: 0xb49ce0,
  // Scorched asphalt crust rim
  crustDark: 0x322226,
  crustMid: 0x452d2a,
  crustRed: 0x5c382c,
  // War camp bronze & shield trims
  bronzeDark: 0x765c36,
  bronzeMid: 0x9c7c46,
  bronzeBright: 0xc4a25e,
  iron: 0x5a5e68,
} as const;

export interface TarPitSpec {
  readonly x: number;
  readonly z: number;
  readonly rx: number;
  readonly rz: number;
  readonly rot: number;
  readonly seed: number;
}

/** Four curved organic bitumen pits flanking the widened central Siddim battleground */
export const SIDDIM_TAR_PITS: readonly TarPitSpec[] = [
  { x: -3.9, z: -5.0, rx: 1.85, rz: 1.35, rot: 0.35, seed: 441 },
  { x: 4.1, z: -5.4, rx: 1.75, rz: 1.3, rot: -0.42, seed: 442 },
  { x: -3.9, z: 3.1, rx: 1.65, rz: 1.2, rot: -0.28, seed: 443 },
  { x: 4.2, z: 2.9, rx: 1.5, rz: 1.15, rot: 0.38, seed: 444 },
];

const CLIFF_TEX_A: TexSpec = { top: 'farGrain', side: 'farStrata' };
const CLIFF_TEX_B: TexSpec = { top: 'farGrain', side: 'cliff' };
const CLIFF_TEX_STONE: TexSpec = { top: 'stone', side: 'cliff' };

/**
 * Normalized organic signed distance to an irregular curved tar pit:
 * < 1.0 = inside liquid bitumen pool, 1.0..1.24 = damp scorched asphalt crust rim.
 * Shared by both the ground texture painter and the 3D voxel builder so contours match seamlessly.
 */
export function tarPitDist(x: number, z: number, p: TarPitSpec): number {
  const cos = Math.cos(p.rot);
  const sin = Math.sin(p.rot);
  const dx = x - p.x;
  const dz = z - p.z;
  const lx = (dx * cos - dz * sin) / p.rx;
  const lz = (dx * sin + dz * cos) / p.rz;
  const r = Math.hypot(lx, lz);
  const a = Math.atan2(lz, lx);
  const ph1 = hash2(p.seed, 1, 911) * Math.PI * 2;
  const ph2 = hash2(p.seed, 2, 911) * Math.PI * 2;
  const ph3 = hash2(p.seed, 3, 911) * Math.PI * 2;
  const mod =
    1.0
    + 0.22 * Math.sin(a * 2 + ph1)
    + 0.14 * Math.cos(a * 3 + ph2)
    + 0.08 * Math.sin(a * 5 + ph3)
    + (valueNoise(x * 0.85 + p.seed, z * 0.85, 913) - 0.5) * 0.14;
  return r / Math.max(0.55, mod);
}

/**
 * Emit a chamfered reddish-brown sandstone ledge block (two overlapping slightly offset boxes)
 * to eliminate flat vertical slab edges.
 */
function emitSandstoneBlock(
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
  ao: boolean,
): void {
  const jx = (hash2(seed, 1, 521) - 0.5) * Math.min(0.35, w * 0.12);
  const jz = (hash2(seed, 2, 521) - 0.5) * Math.min(0.35, d * 0.12);
  const cutW = 0.72 + hash2(seed, 3, 521) * 0.12;
  const cutD = 0.72 + hash2(seed, 4, 521) * 0.12;
  vb.box(x, y, z, w, h + 0.02, d * cutD, color, { tex, jitter: 0.05, ao });
  vb.box(
    x + jx,
    y,
    z + jz,
    w * cutW,
    h * (0.9 + hash2(seed, 5, 521) * 0.14) + 0.02,
    d,
    tintColor(color, 0.94 + hash2(seed, 6, 521) * 0.12),
    { tex, jitter: 0.05, ao },
  );
}

/**
 * Multi-tier reddish-brown sandstone stepped canyon walls with irregular jagged contours,
 * projecting spurs, recessed alcoves, sedimentary ochre veins, and talus boulders.
 * Pushed outward to x = ±11.4..±13.4 to widen the central Siddim battlefield.
 */
export function buildSandstoneCanyonCliffs(vb: VoxelBuilder, col: Collision): void {
  const strataColors = [
    SIDDIM_PAL.strataDeep,
    SIDDIM_PAL.strataDark,
    SIDDIM_PAL.strataMid,
    SIDDIM_PAL.strataWarm,
    SIDDIM_PAL.strataLight,
    SIDDIM_PAL.strataCap,
  ] as const;

  // 1. West (-1) and East (+1) stepped sandstone canyon walls
  for (const side of [-1, 1] as const) {
    let z = -18.5;
    let segIdx = 0;
    while (z < 19.5) {
      const segSeed = (side < 0 ? 1400 : 2400) + segIdx * 23;
      const segLen = 2.2 + hash2(segIdx, 1, segSeed) * 1.45;
      const cz = z + segLen * 0.5;

      // Taper cliff height gracefully toward southern camera foreground (z > 10)
      const southFade = cz > 10.5 ? Math.max(0.28, 1 - (cz - 10.5) / 12.0) : 1.0;

      // Irregular undulating inner canyon edge (wide central arena: |x| = 11.6 .. 14.0)
      const undul =
        Math.sin(cz * 0.34 + (side < 0 ? 0.5 : 2.1)) * 0.72
        + (fbm(cz * 0.25 + side * 4.3, side * 1.7, 507, 2) - 0.5) * 1.5;
      const innerEdge = Math.max(11.6, 12.55 + undul + (cz > 12 ? 0.85 : 0));

      // 4 stepped sandstone tiers receding outward from the canyon floor
      const tierCount = southFade < 0.55 ? 3 : 4;
      let prevTopY = 0;
      let curInnerX = innerEdge;

      for (let t = 0; t < tierCount; t++) {
        const tierFrac = t / Math.max(1, tierCount - 1);
        const stepDepth = 1.65 + hash2(t, 2, segSeed) * 1.35 + (t === tierCount - 1 ? 3.2 : 0);
        const tierRise = (1.15 + hash2(t, 3, segSeed) * 0.75) * southFade;
        const tierTop = prevTopY + tierRise;
        const cx = side * (curInnerX + stepDepth * 0.5);
        const d = segLen + 0.55 + hash2(t, 4, segSeed) * 0.65;

        const baseCol = strataColors[Math.min(strataColors.length - 1, t + (hash2(t, 5, segSeed) > 0.65 ? 1 : 0))];
        const tone = tintColor(baseCol, 0.92 + hash2(t, 6, segSeed) * 0.16);
        const tex = t % 2 === 0 ? CLIFF_TEX_B : CLIFF_TEX_A;

        emitSandstoneBlock(vb, cx, 0, cz, stepDepth + 0.4, tierTop, d, tone, tex, segSeed + t * 31, t === 0);

        // Occasional contrasting sunlit ochre sedimentary vein running across mid sandstone tiers
        if (t === 1 && southFade > 0.6 && hash2(segIdx, 7, segSeed) > 0.42) {
          vb.box(
            side * (curInnerX + 0.35),
            Math.max(0.7, tierTop - 0.55),
            cz + (hash2(segIdx, 8, segSeed) - 0.5) * 0.5,
            0.85,
            0.24,
            d * 0.78,
            SIDDIM_PAL.strataOchre,
            { tex: CLIFF_TEX_A, jitter: 0.04, ao: false },
          );
        }

        // Irregular weathered cap stone breaking flat terrace tops
        if (t >= 1 && hash2(t, 9, segSeed) > 0.45) {
          const capW = stepDepth * (0.45 + hash2(t, 10, segSeed) * 0.3);
          const capD = d * (0.42 + hash2(t, 11, segSeed) * 0.32);
          const capH = 0.22 + hash2(t, 12, segSeed) * 0.36 * southFade;
          vb.box(
            cx + side * (hash2(t, 13, segSeed) - 0.3) * 0.4,
            tierTop - 0.02,
            cz + (hash2(t, 14, segSeed) - 0.5) * 0.5,
            capW,
            capH,
            capD,
            tintColor(SIDDIM_PAL.strataCap, 0.92 + tierFrac * 0.12),
            { tex: CLIFF_TEX_A, jitter: 0.05, ao: false },
          );
        }

        // Step outward irregularly for next higher tier
        curInnerX += 1.05 + hash2(t, 15, segSeed) * 1.15;
        prevTopY = tierTop;
      }

      // Talus sandstone scree boulders & dry desert tufts hugging the irregular canyon foot
      const talusCount = 1 + (hash2(segIdx, 16, segSeed) > 0.45 ? 1 : 0);
      for (let k = 0; k < talusCount; k++) {
        const tx = side * (innerEdge - 0.35 - hash2(k, 17, segSeed) * 0.55);
        const tz = cz + (hash2(k, 18, segSeed) - 0.5) * segLen * 0.8;
        const tw = 0.55 + hash2(k, 19, segSeed) * 0.75;
        const th = 0.28 + hash2(k, 20, segSeed) * 0.55 * southFade;
        const td = 0.5 + hash2(k, 21, segSeed) * 0.7;
        vb.box(tx, 0, tz, tw, th, td, k % 2 === 0 ? SIDDIM_PAL.strataDark : SIDDIM_PAL.strataMid, {
          tex: CLIFF_TEX_STONE,
          jitter: 0.05,
        });
      }

      z += segLen;
      segIdx++;
    }
  }

  // 2. Northern stepped red-brown sandstone mesa ridge (irregular central gorge saddle + flanking buttes)
  let nx = -14.8;
  let nIdx = 0;
  while (nx < 14.8) {
    const nSeed = 3400 + nIdx * 29;
    const nw = 2.3 + hash2(nIdx, 1, nSeed) * 1.4;
    const cx = nx + nw * 0.5;
    // Lower saddle notch behind the captive clearing (x near 0), taller flanking buttes left & right
    const gorgeFactor = Math.min(1, Math.abs(cx) / 6.5);
    const frontZ = -15.3 - (1 - gorgeFactor) * 0.9 - hash2(nIdx, 2, nSeed) * 0.95;

    let curZ = frontZ;
    let curY = 0;
    const tiers = 3;
    for (let t = 0; t < tiers; t++) {
      const td = 1.8 + hash2(t, 3, nSeed) * 1.2 + (t === tiers - 1 ? 2.6 : 0);
      const rise = (0.95 + gorgeFactor * 0.85) * (0.78 + hash2(t, 4, nSeed) * 0.45);
      const topY = curY + rise;
      const cz = curZ - td * 0.5;
      const colHex = strataColors[Math.min(strataColors.length - 1, t + 1)];
      emitSandstoneBlock(vb, cx, 0, cz, nw + 0.55, topY, td + 0.35, tintColor(colHex, 0.94 + hash2(t, 5, nSeed) * 0.14), t % 2 === 0 ? CLIFF_TEX_B : CLIFF_TEX_A, nSeed + t * 17, t === 0);
      curZ -= 1.05 + hash2(t, 6, nSeed) * 0.95;
      curY = topY;
    }

    // Northern talus boulders at canyon foot (kept north of z = -14.2)
    if (hash2(nIdx, 7, nSeed) > 0.35) {
      const tw = 0.65 + hash2(nIdx, 8, nSeed) * 0.65;
      const th = 0.32 + hash2(nIdx, 9, nSeed) * 0.45;
      vb.box(cx, 0, frontZ + 0.45, tw, th, tw * 0.85, SIDDIM_PAL.strataDark, { tex: CLIFF_TEX_STONE, jitter: 0.05 });
    }

    nx += nw;
    nIdx++;
  }

  // Clean outer canyon wall colliders (inner edges at x = ±11.0 and z = -15.4 -> widened playable valley!)
  col.addBox(-13.6, 0, 5.2, 38);
  col.addBox(13.6, 0, 5.2, 38);
  col.addBox(0, -17.2, 28, 3.6);
}

/**
 * Irregular curved bitumen/tar pool with glossy dark-purple liquid sheen,
 * iridescent oil-slick highlight bands, glistening bubble domes, and broken scorched rim.
 */
export function buildOrganicTarPit(vb: VoxelBuilder, col: Collision | null, p: TarPitSpec): void {
  const tarTones = [
    SIDDIM_PAL.tarDeep,
    SIDDIM_PAL.tarMid,
    SIDDIM_PAL.tarPlum,
    SIDDIM_PAL.tarIndigo,
    SIDDIM_PAL.tarRich,
  ] as const;

  const cell = 0.27;
  const padX = p.rx * 1.5;
  const padZ = p.rz * 1.5;
  const nx = Math.ceil((padX * 2) / cell);
  const nz = Math.ceil((padZ * 2) / cell);

  for (let ix = 0; ix < nx; ix++) {
    const wx = p.x - padX + (ix + 0.5) * cell;
    for (let iz = 0; iz < nz; iz++) {
      const wz = p.z - padZ + (iz + 0.5) * cell;
      const d = tarPitDist(wx, wz, p);

      if (d < 0.96) {
        // Swirling viscous glossy dark-purple bitumen surface
        const swirl = fbm(wx * 1.55 + p.seed * 0.1, wz * 1.55 - p.seed * 0.1, 877, 2);
        const edgeDark = d > 0.78 ? 0.82 : 1.0;
        const baseTone = tarTones[Math.min(tarTones.length - 1, Math.floor(swirl * tarTones.length))];
        const h = 0.1 + swirl * 0.03;

        vb.box(wx, 0.01, wz, cell + 0.015, h, cell + 0.015, tintColor(baseTone, edgeDark), {
          tex: 'wetStone',
          jitter: 0.03,
          ao: false,
        });

        // Curved iridescent black-violet oil-slick sheen & specular reflections
        if (d < 0.86) {
          const wave = Math.sin(wx * 2.9 + wz * 2.1 + swirl * 4.4 + p.seed);
          if (wave > 0.64) {
            const sheenColor = wave > 0.89
              ? SIDDIM_PAL.tarGlint
              : wave > 0.78
                ? SIDDIM_PAL.tarSheenB
                : ((ix + iz) % 2 === 0 ? SIDDIM_PAL.tarSheenA : SIDDIM_PAL.tarSheenBlue);
            vb.box(wx, 0.01 + h, wz, cell * 0.86, 0.018, cell * 0.86, sheenColor, {
              tex: 'metal',
              jitter: 0.02,
              ao: false,
            });
          }
        }
      } else if (d < 1.17) {
        // Broken irregular scorched crust & asphalt bank along the curved perimeter (no square rim!)
        const nRim = valueNoise(wx * 2.4 + p.seed, wz * 2.4, 883);
        if (nRim > 0.34) {
          const rh = 0.06 + (nRim - 0.34) * 0.24;
          const rimCol = nRim > 0.72
            ? SIDDIM_PAL.crustRed
            : nRim > 0.52
              ? SIDDIM_PAL.crustMid
              : SIDDIM_PAL.crustDark;
          vb.box(wx, 0, wz, cell * 0.96, rh, cell * 0.96, rimCol, {
            tex: nRim > 0.6 ? CLIFF_TEX_B : 'farGrain',
            jitter: 0.05,
            ao: false,
          });
        }
      }
    }
  }

  // 2..3 glistening viscous tar bubble domes with tiny lavender specular glints
  const bubbles = 2 + (p.seed % 2);
  for (let b = 0; b < bubbles; b++) {
    const ba = hash2(b, 1, p.seed + 50) * Math.PI * 2;
    const br = 0.2 + hash2(b, 2, p.seed + 50) * 0.32;
    const bx = p.x + Math.cos(ba) * p.rx * br;
    const bz = p.z + Math.sin(ba) * p.rz * br;
    const bw = 0.34 + hash2(b, 3, p.seed + 50) * 0.24;
    vb.box(bx, 0.11, bz, bw, 0.08, bw * 0.92, SIDDIM_PAL.tarPlum, { tex: 'wetStone', ao: false });
    vb.box(bx - bw * 0.14, 0.19, bz + bw * 0.12, bw * 0.44, 0.04, bw * 0.38, SIDDIM_PAL.tarGlint, {
      tex: 'metal',
      ao: false,
    });
  }

  // Half-sunk wooden spear shaft stuck askew in the larger pits
  if (p.rx > 1.6) {
    vb.at(p.x + p.rx * 0.18, 0.1, p.z - p.rz * 0.12, p.rot + 0.7, () => {
      vb.box(0, 0, 0, 0.08, 0.72, 0.08, PAL.wood[0], { tex: 'wood', ao: false });
      vb.box(0, 0.72, 0, 0.12, 0.22, 0.06, SIDDIM_PAL.iron, { tex: 'metal', ao: false });
    }, 0.28, -0.35);
  }

  // Compact dual-circle collider following the curved rotated oval
  if (col) {
    const cos = Math.cos(p.rot);
    const sin = Math.sin(p.rot);
    const off = p.rx * 0.3;
    const r = p.rz * 0.72;
    col.addCircle(p.x - cos * off, p.z - sin * off, r);
    col.addCircle(p.x + cos * off, p.z + sin * off, r);
  }
}

/**
 * Timber battle barricade paired with faction-painted bronze shields and leaned spears,
 * angled inward to frame the widened central valley from either West or East camp flank.
 */
export function buildFactionBarricade(
  vb: VoxelBuilder,
  col: Collision | null,
  x: number,
  z: number,
  facing: -1 | 1, // +1 faces east (placed on west flank), -1 faces west (placed on east flank)
  factionColor: number,
  trimColor: number,
): void {
  const ry = facing > 0 ? 0.18 : -0.18;
  vb.at(x, 0, z, ry, () => {
    // Timber defensive stakes & horizontal crossbeam running along Z
    for (let k = -2; k <= 2; k++) {
      const sz = k * 0.56;
      const sh = 1.05 + (Math.abs(k) % 2) * 0.22;
      vb.box(0, 0, sz, 0.14, sh, 0.14, PAL.wood[1], { tex: 'wood' });
    }
    vb.box(0, 0.52, 0, 0.2, 0.14, 2.55, PAL.wood[2], { tex: 'wood' });
    vb.box(0, 0.86, 0, 0.18, 0.12, 2.4, PAL.wood[0], { tex: 'wood' });

    // Three propped war shields facing the central battleground
    for (const sz of [-0.72, 0.06, 0.82]) {
      const sx = facing * 0.18;
      vb.box(sx, 0.08, sz, 0.1, 0.82, 0.54, factionColor, { tex: 'wood', jitter: 0.03 });
      // Bronze rim & boss
      vb.box(sx + facing * 0.05, 0.42, sz, 0.05, 0.24, 0.24, trimColor, { tex: 'metal', ao: false });
      vb.box(sx + facing * 0.03, 0.84, sz, 0.08, 0.08, 0.56, SIDDIM_PAL.bronzeDark, { tex: 'metal', ao: false });
      vb.box(sx + facing * 0.03, 0.08, sz, 0.08, 0.08, 0.56, SIDDIM_PAL.bronzeDark, { tex: 'metal', ao: false });
    }

    // Two tall battle spears resting behind the barricade
    for (const sz of [-0.45, 0.55]) {
      vb.at(-facing * 0.24, 0, sz, 0, () => {
        vb.box(0, 0, 0, 0.07, 2.05, 0.07, PAL.wood[1], { tex: 'wood' });
        vb.box(0, 2.05, 0, 0.12, 0.34, 0.06, SIDDIM_PAL.iron, { tex: 'metal', ao: false });
      }, 0, facing * 0.14);
    }
  });

  if (col) {
    col.addBox(x, z, 0.9, 2.6);
  }
}

/**
 * Secondary open-sided camp supply awning with faction canopy, rugs, and weapon rack
 * for the flanking military camps (distinct from the command tents).
 */
export function buildCampAwning(
  vb: VoxelBuilder,
  col: Collision | null,
  x: number,
  z: number,
  facing: -1 | 1,
  canopyTex: 'stripeRed' | 'stripeIndigo' | 'stripeSaffron',
  canopyTint: number,
): void {
  const w = 2.1;
  const d = 3.0;
  // Four cedar posts
  for (const sx of [-w / 2 + 0.12, w / 2 - 0.12]) {
    for (const sz of [-d / 2 + 0.15, d / 2 - 0.15]) {
      const h = (sx * facing > 0) ? 2.1 : 1.75;
      vb.box(x + sx, 0, z + sz, 0.12, h, 0.12, PAL.wood[0], { tex: 'wood' });
    }
  }
  // Sloped woven military canopy roof
  vb.box(x, 1.98, z, w + 0.28, 0.1, d + 0.24, canopyTint, { tex: canopyTex, ao: false });
  // Back windbreak canvas
  vb.box(x - facing * (w / 2), 0.1, z, 0.1, 1.6, d - 0.2, canopyTint, { tex: canopyTex });
  // Camp mat & resting bronze shield rack inside
  vb.box(x, 0.02, z, w * 0.78, 0.05, d * 0.78, PAL.fabric.cream, { tex: 'fabricCream', ao: false });
  vb.box(x - facing * 0.35, 0.07, z - 0.65, 0.56, 0.52, 0.56, PAL.wood[2], { tex: 'wood' });
  vb.box(x - facing * 0.35, 0.07, z + 0.6, 0.62, 0.44, 0.5, PAL.wood[1], { tex: 'wood' });

  if (col) {
    col.addBox(x, z, w + 0.3, d + 0.3);
  }
}

/**
 * Compact military camp fire-pit (stone ring, ash bed, crossed logs, and glowing flame)
 * that fits cleanly between flanking barricades and tents without oversized picnic logs.
 */
export function buildWarFirePit(
  vb: VoxelBuilder,
  col: Collision | null,
  x: number,
  z: number,
): void {
  vb.box(x, 0, z, 0.85, 0.04, 0.85, 0x2a201c, { jitter: 0.02, ao: false });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const sx = x + Math.cos(a) * 0.46;
    const sz = z + Math.sin(a) * 0.46;
    vb.box(sx, 0, sz, 0.2, 0.16 + (i % 2) * 0.05, 0.2, i % 2 === 0 ? SIDDIM_PAL.strataDark : PAL.stone[1], {
      tex: 'stone',
      jitter: 0.05,
    });
  }
  vb.box(x, 0.04, z, 0.55, 0.1, 0.12, PAL.wood[0], { tex: 'bark', ao: false });
  vb.box(x, 0.06, z, 0.12, 0.1, 0.55, PAL.wood[1], { tex: 'bark', ao: false });
  vb.box(x, 0.12, z, 0.34, 0.24, 0.34, 0xff5e14, { tex: 'flame', ao: false });
  vb.box(x, 0.28, z, 0.18, 0.22, 0.18, 0xffd04a, { tex: 'flame', ao: false });
  if (col) {
    col.addCircle(x, z, 0.52);
  }
}
