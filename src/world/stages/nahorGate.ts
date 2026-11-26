import * as THREE from 'three';
import { VoxelBuilder } from '../voxel';
import { PAL, PAL_REGION } from '../palette';
import { Collision } from '../collision';
import * as P from '../props';
import { hash2 } from '../../core/rng';
import { tintColor } from './common';

/**
 * Nahor Well twilight palette:
 * - Bright warm ivory limestone for the arch & centerpiece well
 * - Cool blue-gray slate stone for the troughs (clear color/form separation from well & ground)
 * - Luminous turquoise water (bright multiplier on tex:'water' + plain cyan highlights)
 * - Warm amber sunset accents (torch flames, lantern glow, golden ochre tiles)
 */
export const NAHOR_PAL = {
  // Warm limestone (wellhead, gate arch, quoins, benches)
  limestoneBase: 0xcab99c,
  limestoneMid: 0xe2d4ba,
  limestoneLight: 0xf4ead4,
  limestoneTrim: 0xfbf4e4,
  sandstoneWarm: 0xdfb97c,
  // Cool basalt/slate for carved water troughs (distinct from cream well & terracotta/ochre ground)
  troughDark: 0x4c5d6c,
  troughBody: 0x6b7f90,
  troughRim: 0x9cb2c2,
  troughInner: 0x3b4e5e,
  // Clear turquoise water (counters tex:'water' darkness multiplication)
  waterFill: 0xb6fcf8,
  waterSheen: 0x6ae8e4,
  waterSparkle: 0xe2ffff,
  // Mesopotamian brick & glazed ceramic accents
  brickBright: 0xc98d5a,
  brickLight: 0xdea570,
  brickDark: 0xa46c40,
  ishtarTile: 0x2c68a8,
  ishtarBright: 0x4688c8,
  // Sunset amber torch accents
  amberCore: 0xff6e14,
  amberMid: 0xffaa2e,
  amberTip: 0xffe67a,
  bronze: 0xa67a3c,
} as const;

/**
 * Sculpted Mesopotamian arched stone-framed city gate of Nahor with twin towers,
 * stepped limestone voussoir arch, open bronze-studded timber gate doors,
 * recessed vaulted passage, and a warm dusk-lit inner city alley glimpsed beyond.
 */
export function buildNahorCityGate(
  vb: VoxelBuilder,
  col: Collision,
  wallZ = -12.5,
): void {
  const reg = PAL_REGION.MESOPOTAMIA;
  const wallH = 6.8;
  const towerH = 8.4;

  // 1. Full-width curtain walls extending well past viewport left/right edges (x: -25 .. +25)
  const leftW = 19.8;
  const leftCx = -5.2 - leftW / 2; // -15.1 -> spans -25.0 .. -5.2
  const rightCx = 5.2 + leftW / 2; // +15.1 -> spans +5.2 .. +25.0

  for (const cx of [leftCx, rightCx]) {
    // Pale limestone plinth base separating mudbrick wall from ground
    vb.box(cx, 0, wallZ, leftW, 0.95, 3.35, NAHOR_PAL.limestoneMid, { tex: 'stone', jitter: 0.03 });
    // Main mudbrick curtain wall
    vb.box(cx, 0.95, wallZ, leftW, wallH - 0.95, 3.0, NAHOR_PAL.brickBright, { tex: 'brick', jitter: 0.03 });
    // Horizontal sandstone stringcourses & glazed Ishtar-blue frieze band
    vb.box(cx, 3.25, wallZ + 1.54, leftW, 0.24, 0.14, NAHOR_PAL.limestoneMid, { tex: 'stone' });
    vb.box(cx, 5.7, wallZ + 1.54, leftW, 0.26, 0.18, NAHOR_PAL.limestoneLight, { tex: 'stone' });
    vb.box(cx, 5.96, wallZ + 1.52, leftW, 0.42, 0.12, NAHOR_PAL.ishtarTile, { tex: 'plain', jitter: 0.02 });
    // Golden ochre frieze studs along the Ishtar band
    const startX = cx - leftW / 2 + 0.8;
    for (let dx = 0; dx < leftW - 1.2; dx += 1.6) {
      vb.box(startX + dx, 6.08, wallZ + 1.58, 0.32, 0.18, 0.06, NAHOR_PAL.sandstoneWarm, { tex: 'plain', ao: false });
    }
  }

  // Stepped mudbrick buttresses along curtain walls (asymmetrical rhythm casting dusk shadows)
  const buttressXs = [-21.4, -16.4, -11.0, -6.4, 6.4, 11.4, 16.8, 21.8];
  for (let i = 0; i < buttressXs.length; i++) {
    const bx = buttressXs[i];
    vb.box(bx, 0, wallZ + 1.65, 1.35, 1.05, 0.65, NAHOR_PAL.limestoneBase, { tex: 'stone' });
    vb.box(bx, 1.05, wallZ + 1.62, 1.2, wallH - 1.05, 0.56, NAHOR_PAL.brickLight, { tex: 'brick', jitter: 0.04 });
    // Recessed warm amber watch slit between selected buttresses
    if (i === 1 || i === 2 || i === 5 || i === 6) {
      const wx = bx + (bx < 0 ? 2.4 : -2.4);
      vb.box(wx, 4.1, wallZ + 1.52, 0.62, 0.95, 0.14, 0x2c2018);
      vb.box(wx, 4.18, wallZ + 1.56, 0.44, 0.76, 0.06, 0xffb844, { tex: 'glow', ao: false });
      vb.box(wx, 5.05, wallZ + 1.56, 0.84, 0.16, 0.22, NAHOR_PAL.limestoneMid, { tex: 'stone' });
      vb.box(wx, 3.96, wallZ + 1.58, 0.82, 0.14, 0.24, NAHOR_PAL.limestoneBase, { tex: 'stone' });
    }
  }

  // Babylonian stepped crenellations along curtain walls
  for (let bx = -24; bx <= 24; bx += 2.0) {
    if (Math.abs(bx) < 5.4) continue;
    vb.box(bx, wallH, wallZ + 1.1, 1.2, 0.7, 0.65, NAHOR_PAL.brickLight, { tex: 'brick' });
    vb.box(bx, wallH + 0.7, wallZ + 1.1, 0.56, 0.4, 0.65, NAHOR_PAL.limestoneMid, { tex: 'stone' });
  }

  // 2. Twin Gatehouse Towers (x = -3.7 and x = +3.7) framing the recessed stone arch
  for (const sx of [-1, 1]) {
    const tx = sx * 3.7;
    // Limestone foundation plinth & lower corner quoins
    vb.box(tx, 0, wallZ, 3.4, 1.1, 4.4, NAHOR_PAL.limestoneMid, { tex: 'stone', jitter: 0.03 });
    vb.box(tx, 1.1, wallZ, 3.2, towerH - 1.1, 4.2, NAHOR_PAL.brickBright, { tex: 'brick', jitter: 0.03 });

    // Alternating pale limestone corner quoins rising up the front tower corners
    for (let q = 0; q < 6; q++) {
      const qy = 1.1 + q * 1.05;
      const qw = q % 2 === 0 ? 0.55 : 0.38;
      vb.box(tx + sx * 1.45, qy, wallZ + 1.98, qw, 0.52, 0.42, NAHOR_PAL.limestoneLight, { tex: 'stone' });
      vb.box(tx - sx * 1.45, qy + 0.5, wallZ + 1.98, qw, 0.52, 0.42, NAHOR_PAL.limestoneLight, { tex: 'stone' });
    }

    // Glazed Ishtar-blue & sandstone horizontal decorative friezes
    vb.box(tx, 5.2, wallZ + 2.12, 3.24, 0.42, 0.14, NAHOR_PAL.ishtarTile, { tex: 'plain' });
    vb.box(tx, 5.62, wallZ + 2.14, 3.36, 0.18, 0.22, NAHOR_PAL.sandstoneWarm, { tex: 'stone' });
    vb.box(tx, 7.1, wallZ + 2.12, 3.28, 0.46, 0.14, NAHOR_PAL.ishtarBright, { tex: 'plain' });
    vb.box(tx, 7.56, wallZ + 2.16, 3.48, 0.24, 0.3, NAHOR_PAL.limestoneLight, { tex: 'stone' });

    // Projecting cedar lookout beams under the tower crown
    for (let k = -1; k <= 1; k++) {
      vb.box(tx + k * 0.85, 7.9, wallZ + 2.22, 0.18, 0.18, 0.5, PAL.wood[1], { tex: 'wood' });
    }

    // Warm amber glowing tower watch windows
    vb.box(tx, 3.5, wallZ + 2.12, 0.72, 1.05, 0.14, 0x2a1d14);
    vb.box(tx, 3.58, wallZ + 2.16, 0.5, 0.84, 0.06, 0xffbd46, { tex: 'glow', ao: false });
    vb.box(tx, 4.55, wallZ + 2.16, 0.96, 0.18, 0.24, NAHOR_PAL.limestoneLight, { tex: 'stone' });

    vb.box(tx, 6.0, wallZ + 2.12, 0.66, 0.82, 0.14, 0x2a1d14);
    vb.box(tx, 6.08, wallZ + 2.16, 0.46, 0.64, 0.06, 0xffc656, { tex: 'glow', ao: false });

    // Stepped tower battlements
    for (const bx of [-1.1, 0, 1.1]) {
      vb.box(tx + bx, towerH, wallZ + 1.85, 0.78, 0.65, 0.5, NAHOR_PAL.brickLight, { tex: 'brick' });
      vb.box(tx + bx, towerH + 0.65, wallZ + 1.85, 0.4, 0.35, 0.5, NAHOR_PAL.limestoneLight, { tex: 'stone' });
    }
  }

  // 3. Gatehouse Overpass & Carved Pale-Limestone Stepped Arch Frame (x = -2.1 .. +2.1, y = 0 .. 5.1)
  // Upper bridge mass above the open archway (trimmed depth 2.6 so 50° view sees right through into the sunlit alley!)
  const archFrontZ = wallZ + 1.45;
  vb.box(0, 5.05, wallZ + 0.15, 4.4, 2.55, 2.6, NAHOR_PAL.brickBright, { tex: 'brick', jitter: 0.03 });
  // Glazed Ishtar-blue & gold lintel panel over the arch
  vb.box(0, 5.55, archFrontZ + 0.04, 4.2, 0.56, 0.14, reg.ishtarBlue, { tex: 'plain' });
  vb.box(0, 6.22, archFrontZ + 0.06, 4.3, 0.24, 0.22, NAHOR_PAL.sandstoneWarm, { tex: 'stone' });
  vb.box(0, 6.56, archFrontZ + 0.04, 4.2, 0.46, 0.14, NAHOR_PAL.ishtarBright, { tex: 'plain' });
  for (let gx = -1.6; gx <= 1.6; gx += 0.8) {
    vb.box(gx, 5.72, archFrontZ + 0.12, 0.24, 0.24, 0.06, NAHOR_PAL.amberTip, { tex: 'plain', ao: false });
  }
  // Crown parapet crenellations over the central arch
  for (const cx of [-1.4, 0, 1.4]) {
    vb.box(cx, 7.6, archFrontZ - 0.2, 0.88, 0.6, 0.55, NAHOR_PAL.limestoneLight, { tex: 'stone' });
    vb.box(cx, 8.2, archFrontZ - 0.2, 0.44, 0.32, 0.55, NAHOR_PAL.limestoneTrim, { tex: 'plain' });
  }

  // Left & Right carved limestone gate jambs (projecting cleanly to frame the arch)
  for (const sx of [-1, 1]) {
    vb.box(sx * 2.02, 0, archFrontZ + 0.1, 0.72, 0.55, 0.95, NAHOR_PAL.limestoneBase, { tex: 'stone' });
    vb.box(sx * 2.0, 0.55, archFrontZ + 0.1, 0.62, 2.6, 0.82, NAHOR_PAL.limestoneLight, { tex: 'stone', jitter: 0.02 });
    // Moulded carved stone impost capital at springline (y = 3.15)
    vb.box(sx * 1.98, 3.15, archFrontZ + 0.15, 0.82, 0.24, 0.98, NAHOR_PAL.limestoneTrim, { tex: 'plain' });
  }

  // Stepped semicircular limestone voussoir arch courses (y = 3.35 .. 5.15) interlocking cleanly into central keystone
  const archSteps: ReadonlyArray<[number, number, number, number, number]> = [
    // [innerHalfSpan, y, h, blockW, color]
    [1.56, 3.35, 0.42, 0.58, NAHOR_PAL.limestoneLight],
    [1.26, 3.75, 0.42, 0.62, NAHOR_PAL.sandstoneWarm],
    [0.88, 4.15, 0.4, 0.64, NAHOR_PAL.limestoneLight],
    [0.42, 4.52, 0.38, 0.66, NAHOR_PAL.sandstoneWarm],
  ];
  for (const [span, ay, ah, bw, ac] of archSteps) {
    for (const sx of [-1, 1]) {
      // Front carved voussoir stone
      vb.box(sx * (span + bw / 2), ay, archFrontZ + 0.12, bw, ah, 0.86, ac, { tex: 'stone', jitter: 0.02 });
      // Spandrel brick infill behind/outside each arch step up to the tower face
      const outerSpan = 2.18 - (span + bw);
      if (outerSpan > 0.04) {
        vb.box(sx * (2.18 - outerSpan / 2), ay, archFrontZ - 0.18, outerSpan + 0.08, ah + 0.02, 0.68, NAHOR_PAL.brickBright, { tex: 'brick' });
      }
      // Vault depth stone step extending back through the trimmed 2.6-unit gate tunnel
      vb.box(sx * (span + bw / 2), ay + 0.04, wallZ + 0.15, bw * 0.92, ah + 0.04, 2.5, NAHOR_PAL.limestoneBase, { tex: 'stone' });
    }
  }
  // Sculpted central keystone crowning the arch (y = 4.60 .. 5.20, interlocking ±0.45 with ±0.42 top voussoirs)
  vb.box(0, 4.6, archFrontZ + 0.2, 0.9, 0.58, 0.98, NAHOR_PAL.limestoneTrim, { tex: 'plain' });
  vb.box(0, 5.18, archFrontZ + 0.16, 1.2, 0.14, 0.82, NAHOR_PAL.sandstoneWarm, { tex: 'stone' });
  // Interior barrel-vault ceiling stone inside the passage
  vb.box(0, 4.78, wallZ + 0.15, 2.6, 0.28, 2.6, 0x84725c, { tex: 'stone' });

  // 4. Recessed Gate Tunnel Floor, Shadowed Side Masonry & Open Heavy Cedar Gate Doors
  // Warm sunlit limestone flagstone passage running cleanly through the gate
  vb.box(0, 0.01, wallZ - 0.2, 3.9, 0.05, 4.8, NAHOR_PAL.limestoneMid, { tex: 'stone', ao: false });
  // Side interior stone lining inside the tunnel
  for (const sx of [-1, 1]) {
    vb.box(sx * 1.94, 0, wallZ + 0.15, 0.24, 3.4, 2.6, 0xa8967c, { tex: 'stone' });
  }
  // Twin heavy cedar gate doors swung open inward inside the archway depth (bronze bands & ring pulls)
  for (const sx of [-1, 1]) {
    // Negative yaw for left door swings -z leaf slightly toward +x (center); positive yaw for right door swings slightly toward -x
    const yaw = sx < 0 ? -0.26 : 0.34;
    vb.at(sx * 1.76, 0.04, archFrontZ - 0.25, yaw, () => {
      // Main banded cedar plank door leaf extending inward along -z
      vb.box(0, 0, -0.82, 0.22, 3.45, 1.62, PAL.wood[2], { tex: 'wood', jitter: 0.03 });
      // Recessed vertical plank framing rails
      vb.box(0, 0, -0.08, 0.26, 3.48, 0.16, PAL.wood[1], { tex: 'wood' });
      vb.box(0, 0, -1.56, 0.26, 3.48, 0.16, PAL.wood[1], { tex: 'wood' });
      // Three hammered bronze reinforcement straps & iron ring pull on the visible inner face
      for (const sy of [0.55, 1.72, 2.85]) {
        vb.box(0, sy, -0.82, 0.28, 0.16, 1.58, NAHOR_PAL.bronze, { tex: 'metal' });
      }
      vb.box(sx < 0 ? 0.16 : -0.16, 1.48, -1.24, 0.08, 0.22, 0.22, NAHOR_PAL.amberMid, { tex: 'metal', ao: false });
    });
  }

  // 5. Warm Dusk-Lit Inner City Alley of Nahor Glimpsed Beyond the Archway (z = -13.8 .. -20.8)
  // Bright sunset-warmed inner cobble street clearly visible right through the stone arch!
  vb.box(0, 0.01, wallZ - 4.4, 6.4, 0.04, 6.8, 0xe8cc98, { tex: 'stone', ao: false });
  // Left inner Mesopotamian plaster house (visible through arch left-center)
  vb.box(-3.3, 0, wallZ - 3.9, 3.4, 5.0, 3.8, 0xe8cea4, { tex: 'plaster', jitter: 0.03 });
  vb.box(-3.3, 5.0, wallZ - 3.9, 3.6, 0.45, 4.0, NAHOR_PAL.brickLight, { tex: 'brick' });
  vb.box(-1.58, 1.75, wallZ - 3.5, 0.08, 0.85, 0.65, 0xffbe4a, { tex: 'glow', ao: false });

  // Right inner plaster house staggered deeper for natural alley perspective
  vb.box(3.5, 0, wallZ - 4.8, 3.6, 5.4, 4.0, 0xdeb986, { tex: 'plaster', jitter: 0.03 });
  vb.box(3.5, 5.4, wallZ - 4.8, 3.8, 0.5, 4.2, NAHOR_PAL.brickBright, { tex: 'brick' });
  vb.box(1.68, 2.05, wallZ - 4.4, 0.08, 0.9, 0.68, 0xffc658, { tex: 'glow', ao: false });

  // Saffron & cream bazaar awning stretched across the inner alley
  vb.box(0, 3.65, wallZ - 3.6, 3.8, 0.09, 1.8, 0xffffff, { tex: 'stripeSaffron', ao: false });
  // Glowing amber hanging wall lantern inside the alley (gives warm golden depth through the gate!)
  vb.box(1.38, 2.25, wallZ - 2.6, 0.42, 0.08, 0.08, PAL.wood[1], { tex: 'wood' });
  vb.box(1.24, 1.85, wallZ - 2.6, 0.24, 0.36, 0.24, NAHOR_PAL.amberMid, { tex: 'flame', ao: false });
  vb.box(1.24, 1.98, wallZ - 2.6, 0.14, 0.18, 0.14, NAHOR_PAL.amberTip, { tex: 'flame', ao: false });

  // Warm twilight mudbrick city house facade closing the far end of the alley (no void!)
  vb.box(0, 0, wallZ - 7.4, 9.5, 6.2, 1.6, 0xdcb886, { tex: 'plaster', jitter: 0.03 });
  vb.box(0, 6.2, wallZ - 7.4, 9.7, 0.55, 1.8, NAHOR_PAL.brickBright, { tex: 'brick' });
  vb.box(-0.85, 2.2, wallZ - 6.58, 0.72, 0.92, 0.08, 0xffbc48, { tex: 'glow', ao: false });
  vb.box(1.0, 2.8, wallZ - 6.58, 0.68, 0.86, 0.08, 0xffca60, { tex: 'glow', ao: false });
  // Terracotta storage jars sitting along the sunlit inner alley wall
  P.pot(vb, -1.15, wallZ - 2.4, 1.0, PAL.clay[2]);
  P.pot(vb, 1.15, wallZ - 3.6, 1.1, PAL.clay[1]);

  // 6. Wall-Mounted Bronze Torch Sconces Flanking the Stone Arch (Warm Amber Sunset Accents)
  for (const sx of [-1, 1]) {
    const fx = sx * 2.68;
    const fz = wallZ + 2.28;
    vb.box(fx, 1.95, fz - 0.12, 0.14, 0.14, 0.34, NAHOR_PAL.bronze, { tex: 'metal' });
    vb.box(fx, 1.9, fz + 0.06, 0.16, 0.52, 0.16, PAL.wood[1], { tex: 'wood' });
    vb.box(fx, 2.4, fz + 0.06, 0.38, 0.2, 0.38, NAHOR_PAL.bronze, { tex: 'metal' });
    vb.box(fx, 2.6, fz + 0.06, 0.28, 0.38, 0.28, NAHOR_PAL.amberCore, { tex: 'flame', ao: false });
    vb.box(fx, 2.8, fz + 0.06, 0.16, 0.26, 0.16, NAHOR_PAL.amberTip, { tex: 'flame', ao: false });
  }

  // Colliders sealing the northern wall & gate threshold
  col.addBox(leftCx, wallZ, leftW, 3.6);
  col.addBox(rightCx, wallZ, leftW, 3.6);
  col.addBox(-3.7, wallZ, 3.4, 4.4);
  col.addBox(3.7, wallZ, 3.4, 4.4);
  col.addBox(0, wallZ, 4.4, 3.8);
}

/**
 * Centerpiece Octagonal Stone Well of Nahor (returned as NahorWellStage.well).
 * Bright ivory-cream carved masonry, high crystal-clear turquoise water visible from 50° tilt,
 * timber windlass frame, hanging bucket, and pitched saffron canopy offset slightly back
 * so the turquoise water circle stays completely unobstructed.
 */
export function buildNahorHeroWell(): THREE.Group {
  const grp = new THREE.Group();
  const wb = new VoxelBuilder(16, false);

  // 1. Octagonal bright cream-limestone step plinth (lifts well cleanly off the plaza)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    wb.at(Math.cos(a) * 1.12, 0, Math.sin(a) * 1.12, -a + Math.PI / 2, () => {
      wb.box(0, 0, 0, 1.05, 0.14, 0.62, NAHOR_PAL.limestoneLight, { tex: 'stone', jitter: 0.02 });
    });
  }
  wb.box(0, 0, 0, 2.1, 0.14, 2.1, NAHOR_PAL.limestoneMid, { tex: 'stone', ao: false });

  // 2. Octagonal carved stone well wall (h = 0.94, damp base -> ivory ashlar -> crisp bright rim)
  const R = 0.92;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    wb.at(Math.cos(a) * R, 0.14, Math.sin(a) * R, -a + Math.PI / 2, () => {
      // Wet damp collar near ground
      wb.box(0, 0, 0, 0.84, 0.22, 0.36, 0xa8bcc0, { tex: 'wetStone', jitter: 0.02 });
      // Carved warm ivory-cream limestone masonry
      wb.box(0, 0.22, 0, 0.82, 0.52, 0.34, NAHOR_PAL.limestoneLight, { tex: 'stone', jitter: 0.03 });
      // Crisp sunlit coping lip
      wb.box(0, 0.74, 0, 0.88, 0.11, 0.42, NAHOR_PAL.limestoneTrim, { tex: 'plain', jitter: 0.02, ao: false });
    });
  }

  // 3. High, crystal-clear turquoise water surface (y = 0.68 .. 0.78, gleaming clearly below rim 0.99)
  wb.box(0, 0.58, 0, 1.56, 0.1, 1.56, 0x2a7684, { tex: 'plain', ao: false });
  wb.box(0, 0.68, 0, 1.56, 0.11, 1.56, NAHOR_PAL.waterFill, { tex: 'water', jitter: 0, ao: false });
  // Crisp cyan water ripples & bright sky-reflection highlights
  wb.box(-0.18, 0.79, 0.12, 0.72, 0.02, 0.22, NAHOR_PAL.waterSheen, { tex: 'plain', ao: false, jitter: 0 });
  wb.box(0.24, 0.79, -0.18, 0.56, 0.02, 0.18, NAHOR_PAL.waterSheen, { tex: 'plain', ao: false, jitter: 0 });
  wb.box(-0.1, 0.8, 0.18, 0.26, 0.02, 0.1, NAHOR_PAL.waterSparkle, { tex: 'plain', ao: false, jitter: 0 });
  wb.box(0.26, 0.8, -0.06, 0.18, 0.02, 0.08, NAHOR_PAL.waterSparkle, { tex: 'plain', ao: false, jitter: 0 });

  // 4. Sculpted cedar windlass frame, crank, rope & wooden bucket
  for (const sx of [-1, 1]) {
    // Stone post socket
    wb.box(sx * 1.12, 0.14, -0.08, 0.32, 0.22, 0.32, NAHOR_PAL.limestoneBase, { tex: 'stone' });
    // Cedar vertical post
    wb.box(sx * 1.12, 0.36, -0.08, 0.18, 2.2, 0.18, PAL.wood[1], { tex: 'wood' });
    // Diagonal timber brace
    wb.at(sx * 0.94, 2.08, -0.08, 0, () => {
      wb.box(0, 0, 0, 0.12, 0.52, 0.12, PAL.wood[2], { tex: 'wood', ao: false });
    }, 0, sx * 0.62);
  }
  // Top timber lintel beam
  wb.box(0, 2.48, -0.08, 2.6, 0.16, 0.2, PAL.wood[2], { tex: 'wood' });
  // Windlass axle & wooden spool drum
  wb.box(0, 2.02, -0.08, 2.15, 0.08, 0.08, PAL.wood[1], { tex: 'wood', ao: false });
  wb.box(0, 1.96, -0.08, 0.62, 0.22, 0.22, PAL.wood[3], { tex: 'bark', ao: false });
  // Bronze crank handle on the east post
  wb.box(1.28, 2.02, -0.08, 0.18, 0.06, 0.06, NAHOR_PAL.bronze, { tex: 'metal', ao: false });
  wb.box(1.36, 1.88, -0.08, 0.06, 0.24, 0.06, NAHOR_PAL.bronze, { tex: 'metal', ao: false });
  // Hemp rope & copper-hooped wooden bucket suspended above the turquoise water
  wb.box(0.08, 1.24, -0.04, 0.04, 0.76, 0.04, PAL.straw[2], { tex: 'plain', ao: false });
  wb.box(0.08, 0.98, -0.04, 0.32, 0.28, 0.32, PAL.wood[2], { tex: 'wood', ao: false });
  wb.box(0.08, 1.04, -0.04, 0.34, 0.05, 0.34, NAHOR_PAL.bronze, { tex: 'metal', ao: false });
  wb.box(0.08, 1.22, -0.04, 0.26, 0.05, 0.26, NAHOR_PAL.waterSheen, { tex: 'plain', ao: false });

  // Narrow pitched timber & saffron-striped shade eaves set slightly north (-0.18) so water stays 100% visible!
  wb.at(0, 2.68, -0.34, 0, () => {
    wb.box(0, 0, 0, 2.68, 0.07, 0.62, 0xffffff, { tex: 'stripeSaffron', ao: false });
  }, -0.34);
  wb.at(0, 2.68, 0.14, 0, () => {
    wb.box(0, 0, 0, 2.68, 0.07, 0.56, 0xffffff, { tex: 'stripeSaffron', ao: false });
  }, 0.34);
  wb.box(0, 2.78, -0.1, 2.74, 0.1, 0.14, PAL.wood[1], { tex: 'wood', ao: false });

  // Carved stone pitcher resting block + terracotta water jar at the south-east rim
  wb.box(1.06, 0.14, 1.02, 0.52, 0.22, 0.52, NAHOR_PAL.limestoneBase, { tex: 'stone' });
  wb.box(1.06, 0.36, 1.02, 0.3, 0.34, 0.3, PAL.clay[2], { tex: 'plain', ao: false });
  wb.box(1.06, 0.7, 1.02, 0.16, 0.12, 0.16, PAL.clay[3], { tex: 'plain', ao: false });

  grp.add(wb.build());
  return grp;
}

/**
 * Hollow carved cool-slate stone watering trough with 4 separate rim walls and
 * gleaming clear turquoise water inside (distinct form & color from the warm cream well).
 */
export function buildCarvedWaterTrough(
  vb: VoxelBuilder,
  col: Collision | null,
  cx: number,
  cz: number,
  length: number,
  dir: 'x' | 'z' = 'x',
  spoutSide: -1 | 1 = 1,
): void {
  const isX = dir === 'x';
  const w = isX ? length : 1.2;
  const d = isX ? 1.2 : length;
  const wallT = 0.22;
  const wallH = 0.58;

  // 1. Stone trough base & cool-slate floor slab
  vb.box(cx, 0, cz, w + 0.12, 0.14, d + 0.12, NAHOR_PAL.troughDark, { tex: 'plain', jitter: 0.03 });

  // 2. Four separate hollow basin walls (NEVER a solid block hiding the water!)
  // North & South walls
  vb.box(cx, 0.14, cz - d / 2 + wallT / 2, w, wallH - 0.14, wallT, NAHOR_PAL.troughBody, { tex: 'plain', jitter: 0.03 });
  vb.box(cx, 0.14, cz + d / 2 - wallT / 2, w, wallH - 0.14, wallT, NAHOR_PAL.troughBody, { tex: 'plain', jitter: 0.03 });
  // West & East end walls
  vb.box(cx - w / 2 + wallT / 2, 0.14, cz, wallT, wallH - 0.14, d - wallT * 2, NAHOR_PAL.troughBody, { tex: 'plain', jitter: 0.03 });
  vb.box(cx + w / 2 - wallT / 2, 0.14, cz, wallT, wallH - 0.14, d - wallT * 2, NAHOR_PAL.troughBody, { tex: 'plain', jitter: 0.03 });

  // Crisp light blue-gray beveled rim coping all around the open basin
  vb.box(cx, wallH, cz - d / 2 + wallT / 2, w + 0.06, 0.06, wallT + 0.06, NAHOR_PAL.troughRim, { tex: 'plain', ao: false });
  vb.box(cx, wallH, cz + d / 2 - wallT / 2, w + 0.06, 0.06, wallT + 0.06, NAHOR_PAL.troughRim, { tex: 'plain', ao: false });
  vb.box(cx - w / 2 + wallT / 2, wallH, cz, wallT + 0.06, 0.06, d - wallT * 2, NAHOR_PAL.troughRim, { tex: 'plain', ao: false });
  vb.box(cx + w / 2 - wallT / 2, wallH, cz, wallT + 0.06, 0.06, d - wallT * 2, NAHOR_PAL.troughRim, { tex: 'plain', ao: false });

  // 3. Crystal-clear turquoise water gleaming high inside the open hollow trough (y = 0.40 .. 0.48)
  const iw = w - wallT * 2;
  const id = d - wallT * 2;
  vb.box(cx, 0.14, cz, iw, 0.24, id, NAHOR_PAL.troughInner, { tex: 'plain', ao: false });
  vb.box(cx, 0.38, cz, iw, 0.11, id, NAHOR_PAL.waterFill, { tex: 'water', jitter: 0, ao: false });
  // Crisp surface cyan sheen & sparkling specular streaks
  vb.box(cx - iw * 0.14, 0.495, cz + id * 0.1, iw * 0.52, 0.02, id * 0.28, NAHOR_PAL.waterSheen, { tex: 'plain', ao: false, jitter: 0 });
  vb.box(cx + iw * 0.18, 0.495, cz - id * 0.12, iw * 0.34, 0.02, id * 0.22, NAHOR_PAL.waterSparkle, { tex: 'plain', ao: false, jitter: 0 });

  // 4. Carved pouring lip stone at the well-facing end (visual link to the well without blocking walkways)
  if (isX) {
    const sx = cx + spoutSide * (w / 2 + 0.18);
    vb.box(sx, 0, cz, 0.36, 0.44, 0.56, NAHOR_PAL.troughDark, { tex: 'plain' });
    vb.box(sx, 0.44, cz, 0.34, 0.07, 0.32, NAHOR_PAL.waterSheen, { tex: 'plain', ao: false });
  }

  if (col) {
    col.addBox(cx, cz, w + 0.16, d + 0.16);
  }
}

/**
 * Warm sunset amber torch brazier stand (limestone plinth + cedar shaft + bronze bowl + bright amber flame).
 */
export function buildAmberTorchStand(
  vb: VoxelBuilder,
  col: Collision | null,
  x: number,
  z: number,
  h = 2.1,
): void {
  // Stepped pale limestone base
  vb.box(x, 0, z, 0.68, 0.18, 0.68, NAHOR_PAL.limestoneBase, { tex: 'stone' });
  vb.box(x, 0.18, z, 0.46, 0.16, 0.46, NAHOR_PAL.limestoneLight, { tex: 'stone' });
  // Cedar shaft with bronze band rings
  vb.box(x, 0.34, z, 0.16, h, 0.16, PAL.wood[1], { tex: 'wood' });
  vb.box(x, 0.34 + h * 0.48, z, 0.22, 0.1, 0.22, NAHOR_PAL.bronze, { tex: 'metal', ao: false });
  // Flared bronze fire basket
  const topY = 0.34 + h;
  vb.box(x, topY, z, 0.34, 0.12, 0.34, NAHOR_PAL.bronze, { tex: 'metal', ao: false });
  vb.box(x, topY + 0.12, z, 0.5, 0.2, 0.5, NAHOR_PAL.bronze, { tex: 'metal', ao: false });
  // Layered glowing sunset-amber flame
  vb.box(x, topY + 0.32, z, 0.34, 0.38, 0.34, NAHOR_PAL.amberCore, { tex: 'flame', ao: false });
  vb.box(x, topY + 0.48, z, 0.22, 0.34, 0.22, NAHOR_PAL.amberMid, { tex: 'flame', ao: false });
  vb.box(x, topY + 0.66, z, 0.12, 0.22, 0.12, NAHOR_PAL.amberTip, { tex: 'flame', ao: false });

  if (col) {
    col.addCircle(x, z, 0.36);
  }
}

/**
 * Rich asymmetrical southern foreground dressing (z = 8.5 .. 19.5) filling the lower viewport
 * with a low broken garden wall, caravan camp supplies, oasis boulders, desert shrubs, and tufted grass.
 */
export function buildNahorForeground(vb: VoxelBuilder, col: Collision): void {
  // 1. Weathered low Mesopotamian sandstone & mudbrick garden boundary wall on southwest (x: -12 .. -6.2, z: 10.6)
  const wallSegs: ReadonlyArray<[number, number, number, number]> = [
    [-11.2, 10.6, 2.2, 1.05],
    [-9.1, 10.7, 2.0, 0.85],
    [-7.2, 10.5, 1.8, 0.62],
  ];
  for (const [wx, wz, ww, wh] of wallSegs) {
    vb.box(wx, 0, wz, ww, 0.28, 0.72, NAHOR_PAL.limestoneBase, { tex: 'stone' });
    vb.box(wx, 0.28, wz, ww - 0.08, wh - 0.28, 0.62, NAHOR_PAL.brickBright, { tex: 'brick', jitter: 0.04 });
    vb.box(wx, wh, wz, ww - 0.16, 0.1, 0.66, NAHOR_PAL.limestoneMid, { tex: 'stone', ao: false });
  }
  col.addBox(-9.2, 10.6, 6.2, 0.9);
  P.pot(vb, -6.2, 11.1, 1.15, PAL.clay[2]);
  P.pot(vb, -5.7, 10.7, 0.85, PAL.clay[3]);

  // 2. Caravan resting supply camp on southwest foreground (clear of spawn 0,4 and Eliezer -2,2)
  // Woven cream & crimson caravan ground cloth
  vb.box(-4.6, 0.01, 9.2, 2.8, 0.04, 2.0, 0xffffff, { tex: 'stripeRed', ao: false });
  P.crate(vb, -5.3, 0.05, 8.8, 0.2, 0.56);
  P.sack(vb, -4.4, 8.7, 0.4);
  P.sack(vb, -4.9, 9.5, -0.3);
  P.basket(vb, -3.7, 0.05, 9.4, PAL.produce.date);
  P.pot(vb, -3.5, 8.6, 1.0, PAL.clay[1]);
  // Rolled saffron tapestry rug
  vb.box(-5.5, 0.05, 9.6, 0.32, 0.28, 1.15, 0xffffff, { tex: 'stripeSaffron', ao: false });
  col.addBox(-4.6, 9.1, 2.6, 1.8);

  // 3. Southeast Negev desert waystone cairn & signpost next to POS_TWILIGHT_RETURN (8, 8)
  // Keeping (8, 8) itself directly walkable!
  vb.box(9.8, 0, 8.6, 1.25, 0.42, 1.15, NAHOR_PAL.limestoneBase, { tex: 'stone' });
  vb.box(9.8, 0.42, 8.6, 0.88, 0.72, 0.84, NAHOR_PAL.limestoneLight, { tex: 'stone' });
  vb.box(9.8, 1.14, 8.6, 0.56, 0.46, 0.56, NAHOR_PAL.limestoneTrim, { tex: 'plain' });
  vb.box(9.8, 1.6, 8.6, 0.34, 0.24, 0.34, NAHOR_PAL.sandstoneWarm, { tex: 'plain', ao: false });
  col.addBox(9.8, 8.6, 1.35, 1.25);

  // 4. Low foreground sandstone boulders & oasis outcrops across z = 11.8 .. 19.2
  const fgRocks: ReadonlyArray<[number, number, number, boolean]> = [
    [-13.4, 11.8, 1.75, true],
    [-8.6, 13.8, 1.45, true],
    [-1.8, 13.6, 0.95, true],
    [3.4, 13.8, 1.15, true],
    [11.8, 13.2, 1.55, true],
    [-12.6, 16.4, 1.85, false],
    [-5.8, 16.8, 1.35, false],
    [0.8, 16.6, 1.05, false],
    [7.4, 16.4, 1.4, false],
    [13.6, 16.2, 1.7, false],
    [-9.4, 18.6, 1.5, false],
    [-2.6, 18.4, 1.1, false],
    [4.4, 18.8, 1.25, false],
    [10.8, 18.6, 1.45, false],
  ];
  for (let i = 0; i < fgRocks.length; i++) {
    const [rx, rz, rs, block] = fgRocks[i];
    const h = rs * (0.4 + hash2(i, 1, 651) * 0.22);
    const cBase = i % 2 === 0 ? NAHOR_PAL.limestoneBase : 0xb4966e;
    const cTop = i % 2 === 0 ? NAHOR_PAL.limestoneMid : NAHOR_PAL.sandstoneWarm;
    vb.box(rx, 0, rz, rs, h * 0.62, rs * 0.86, cBase, { tex: 'stone', jitter: 0.04 });
    vb.box(rx - 0.06, h * 0.62, rz + 0.05, rs * 0.72, h * 0.38, rs * 0.66, cTop, { tex: 'plain', jitter: 0.04 });
    if (block) col.addCircle(rx, rz, rs * 0.45);
  }

  // 5. Asymmetrical foreground desert shrubs, reed tufts & warm sunset wildflowers (z = 10.5 .. 19.0)
  const shrubCols = [0x4c743c, 0x5f8646, 0x6e884a, 0x3f6434];
  const fgShrubs: ReadonlyArray<[number, number, number]> = [
    [-12.2, 13.4, 1.05],
    [-6.6, 12.6, 0.9],
    [-3.2, 14.6, 0.82],
    [1.8, 14.8, 0.86],
    [8.8, 12.4, 0.95],
    [12.8, 14.8, 1.0],
    [-10.4, 16.0, 0.96],
    [-4.2, 17.6, 0.88],
    [2.6, 17.8, 0.84],
    [9.4, 17.2, 0.94],
    [-7.6, 18.8, 0.9],
    [6.2, 19.0, 0.86],
  ];
  for (let i = 0; i < fgShrubs.length; i++) {
    const [bx, bz, bs] = fgShrubs[i];
    const base = shrubCols[i % shrubCols.length];
    vb.box(bx, 0, bz, bs, bs * 0.56, bs * 0.9, tintColor(base, 0.76), { tex: 'canopy', jitter: 0.05 });
    vb.box(bx + 0.08, bs * 0.42, bz - 0.04, bs * 0.72, bs * 0.44, bs * 0.68, base, { tex: 'canopy', jitter: 0.05, ao: false });
    vb.box(bx - 0.06, bs * 0.78, bz + 0.04, bs * 0.42, bs * 0.24, bs * 0.4, tintColor(base, 1.2, 0.06), {
      tex: 'canopy',
      ao: false,
    });
  }

  // Dense foreground tufts & warm desert flowers across z = 11 .. 19.2
  const grassCols = [0x5d8242, 0x7a924a, 0xc2a452, 0x4d7038];
  for (let i = 0; i < 42; i++) {
    const tx = -15.5 + hash2(i, 11, 671) * 31.0;
    const tz = 11.2 + hash2(i, 12, 671) * 8.0;
    const base = grassCols[i % grassCols.length];
    for (let b = 0; b < 4; b++) {
      const bx = tx + (hash2(i * 5 + b, 13, 671) - 0.5) * 0.45;
      const bz = tz + (hash2(i * 5 + b, 14, 671) - 0.5) * 0.4;
      const bh = 0.2 + hash2(i * 5 + b, 15, 671) * 0.34;
      vb.box(bx, 0, bz, 0.07, bh, 0.07, tintColor(base, 0.85 + b * 0.08), { tex: 'plain', ao: false });
    }
    if (i % 4 === 0) {
      vb.box(tx + 0.08, 0.32, tz - 0.06, 0.14, 0.1, 0.14, i % 8 === 0 ? 0xf2c848 : 0xf4eee0, { tex: 'plain', ao: false });
    }
  }
}
