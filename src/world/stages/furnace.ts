import * as THREE from 'three';
import { Collision } from '../collision';
import { PAL, PAL_REGION } from '../palette';
import { VoxelBuilder } from '../voxel';
import { Px, TD, ditherPick } from '../textures';
import { fbm, hash2, valueNoise } from '../../core/rng';
import { buildZiggurat } from '../props/urProps';
import { buildFarField, tintColor } from './common';
import { VoxelCrowd, fillRect } from './crowd';

export interface FurnaceStage {
  root: THREE.Group;
  col: Collision;
  spawn: { x: number; z: number };
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  furnace: {
    group: THREE.Group;
    flameLight: THREE.PointLight;
    backLight: THREE.PointLight;
    innerFireMesh: THREE.Group;
    chimneyPos: THREE.Vector3;
    /** 불 속 숯 바닥 위 (아궁이 아치 안으로 보이는 자리) */
    pitPos: THREE.Vector3;
    /** 아궁이 문턱 앞 (던지는 자리, y=0) */
    rampPos: THREE.Vector3;
    /** 아궁이 아치 중심 (y=0) */
    mouthPos: THREE.Vector3;
    /** 아궁이에서 군중 쪽으로 비추는 주황 점광원 */
    mouthLight: THREE.PointLight;
    /** 불기운 (0 = 잦아든 불씨 · 1 = 평소 · 2 = 확 치솟음). 불혀 높이·불티·빛이 따라간다 */
    setHeat: (k: number, fadeSec?: number) => void;
  };
  garden: {
    group: THREE.Group;
    springLight: THREE.PointLight;
    show: () => void;
    hide: () => void;
  };
  throne: {
    group: THREE.Group;
    seatPos: THREE.Vector3;
  };
  /** 테라스 가족석 자리 중 데라 자리 (옛 호출부 호환: 다른 가족은 여기서 상대 위치) */
  spectatorSpot: THREE.Vector3;
  /** 가족석 절대 자리 (y=1.2 테라스 위). 데라는 난간 앞 한가운데, 나머지는 2m 이상 떨어져 단독 샷이 가능하다 */
  family: FurnaceFamilyAnchors;
  braziers: THREE.PointLight[];
  /** 관람석·길가 군중 */
  crowd: VoxelCrowd;
  updateAnimations(dt: number, time: number): void;
}

export interface FurnaceFamilyAnchors {
  terah: THREE.Vector3;
  haran: THREE.Vector3;
  sarai: THREE.Vector3;
  lot: THREE.Vector3;
  /** 옛 손님 (낯선 노인) */
  oldman: THREE.Vector3;
  /** 가족석 경비 */
  guard: THREE.Vector3;
}

const FURNACE_HALF = 24; // 48x48m

/** 돔 가마 치수: 중심(x,z), 바깥 반지름 r, 높이 h, 벽 두께, 아궁이 반폭·높이, 숯 바닥 높이, 아궁이 바깥면 z */
const KILN = { x: 0, z: -3.5, r: 3.3, h: 5.4, wall: 0.72, mouthHalf: 1.3, mouthH: 2.6, bed: 0.3, mouthZ: -0.2 };

/** 가마 갱신용 버퍼 (프레임마다 새로 만들지 않는다) */
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

interface Kiln {
  group: THREE.Group;
  fire: THREE.Group;
  flameLight: THREE.PointLight;
  backLight: THREE.PointLight;
  mouthLight: THREE.PointLight;
  setHeat: (k: number, fadeSec?: number) => void;
  update: (dt: number, time: number) => void;
}

/**
 * 벌집 모양 벽돌 돔 가마. 남쪽으로 열린 아궁이 아치 안에 숯 바닥과 불혀가 보이고,
 * 아궁이·꼭대기 구멍으로 불티가 날리며 그 위로 열기가 일렁인다. 아궁이 앞 주황 점광원이 군중을 비춘다.
 */
function buildKiln(): Kiln {
  const group = new THREE.Group();
  group.name = 'furnace_kiln';
  const K = KILN;
  const vb = new VoxelBuilder(9, false);
  const S = 0.36;
  const drumH = 1.5;
  const outerR = (y: number): number => (y < drumH ? K.r : K.r * Math.sqrt(Math.max(0, 1 - ((y - drumH) / (K.h - drumH)) ** 2)));
  const archTop = (x: number): number => K.mouthH - 0.7 + 0.7 * Math.sqrt(Math.max(0, 1 - (x / K.mouthHalf) ** 2));
  const soot = [0x2a1810, 0x3a2216, 0x1c120c];
  for (let y = 0; y < K.h; y += S) {
    const ro = outerR(y + S * 0.5);
    if (ro < 1.05) break;
    const ri = Math.max(0.9, ro - K.wall - (y > drumH ? 0.25 : 0));
    const n = Math.ceil(ro / S);
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        const x = i * S, z = j * S;
        const d = Math.hypot(x, z);
        if (d > ro || d < ri) continue;
        // 아궁이: 남쪽 벽에 아치 구멍
        if (z > 0.8 && Math.abs(x) < K.mouthHalf && y + S * 0.5 < archTop(x)) continue;
        const k = y / K.h;
        const h = hash2(i * 7 + 31, j * 5 + Math.round(y * 10), 941);
        // 아래는 구운 벽돌, 위로 갈수록·아궁이 위로 그을음
        const overMouth = z > 1.2 && Math.abs(x) < K.mouthHalf + 0.8 && y > K.mouthH - 0.6;
        let c = h < 0.5 ? 0x8a4a2a : h < 0.8 ? 0x7a3e22 : 0x9a5a34;
        if (k > 0.55 || overMouth || h > 0.93) c = soot[Math.floor(h * 3) % 3];
        else if (k > 0.35) c = tintColor(c, 0.78);
        vb.box(K.x + x, y, K.z + z, S, S, S, c, { tex: 'brick' });
      }
    }
  }
  // 꼭대기 연기 구멍 테 (짧은 굴뚝)
  for (let a = 0; a < 12; a++) {
    const t = (a / 12) * Math.PI * 2;
    vb.box(K.x + Math.cos(t) * 0.95, K.h - 0.75, K.z + Math.sin(t) * 0.95, 0.42, 0.85, 0.42, 0x24160e, { tex: 'brick' });
  }
  // 아궁이 문틀: 돌출한 벽돌 기둥 둘 + 아치 테 (안쪽 면은 달아올라 붉다)
  const fz = K.z + K.r - 0.25;
  for (const sx of [-1, 1]) {
    vb.box(sx * (K.mouthHalf + 0.28), 0, fz + 0.2, 0.56, K.mouthH - 0.4, 0.8, 0x6e3a20, { tex: 'brick' });
    vb.box(sx * (K.mouthHalf + 0.05), 0, fz + 0.45, 0.12, K.mouthH - 0.6, 0.3, 0xc85a28, { tex: 'brick' });
  }
  for (let a = 0; a <= 8; a++) {
    const t = Math.PI * (a / 8);
    const ax = Math.cos(t) * (K.mouthHalf + 0.25);
    const ay = K.mouthH - 0.7 + Math.sin(t) * 0.95;
    vb.box(ax, ay - 0.1, fz + 0.2, 0.5, 0.5, 0.8, a % 2 ? 0x5a2e18 : 0x6e3a20, { tex: 'brick' });
  }
  // 문턱 돌 + 아궁이 앞 재 깔린 땅
  vb.box(0, 0, fz + 0.5, K.mouthHalf * 2 + 0.2, 0.14, 0.7, 0x3a2a20, { tex: 'stone' });
  group.add(vb.build());

  // ── 안의 불: 숯 바닥(발광) + 불혀(가산 혼합, 너울댐) ──
  const fire = new THREE.Group();
  fire.name = 'furnace_fire';
  const box = new THREE.BoxGeometry(1, 1, 1);
  box.translate(0, 0.5, 0);
  const coalMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const COALS = 70;
  const coals = new THREE.InstancedMesh(box, coalMat, COALS);
  const cc = new THREE.Color();
  for (let i = 0; i < COALS; i++) {
    const a = hash2(i, 3, 951) * Math.PI * 2, rr = Math.sqrt(hash2(i, 5, 953)) * (K.r - K.wall - 0.25);
    const w = 0.3 + hash2(i, 7, 955) * 0.3;
    _p.set(K.x + Math.cos(a) * rr, 0, K.z + Math.sin(a) * rr);
    _s.set(w, K.bed * (0.6 + hash2(i, 9, 957) * 0.8), w);
    _q.setFromEuler(_e.set(0, hash2(i, 11, 959) * 3, 0));
    coals.setMatrixAt(i, _m4.compose(_p, _q, _s));
    const h = hash2(i, 13, 961);
    coals.setColorAt(i, cc.setHex(h < 0.45 ? 0xff5a10 : h < 0.8 ? 0xffa024 : 0x8a1c06));
  }
  coals.instanceMatrix.needsUpdate = true;
  if (coals.instanceColor) coals.instanceColor.needsUpdate = true;
  fire.add(coals);

  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const TONGUES = 34;
  // 불혀: 네모 뿔(밑이 넓고 끝이 뾰족) — 상자보다 불꽃처럼 읽힌다
  const cone = new THREE.ConeGeometry(0.7, 1, 4, 1);
  cone.translate(0, 0.5, 0);
  const tongues = new THREE.InstancedMesh(cone, flameMat, TONGUES);
  tongues.frustumCulled = false;
  /** 불혀마다 [x, y, z, 폭, 높이, 위상, 기울기 x, 기울기 z] */
  const tg = new Float32Array(TONGUES * 8);
  for (let i = 0; i < TONGUES; i++) {
    const o = i * 8;
    if (i < 24) {
      // 숯 바닥 위 (앞쪽은 낮게 — 불 속 인물이 아궁이로 보이게)
      const a = hash2(i, 21, 971) * Math.PI * 2, rr = Math.sqrt(hash2(i, 23, 973)) * (K.r - K.wall - 0.35);
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      tg[o] = K.x + x; tg[o + 1] = K.bed * 0.8; tg[o + 2] = K.z + z;
      tg[o + 3] = 0.35 + hash2(i, 25, 975) * 0.35; tg[o + 4] = (z > 0.6 ? 0.9 : 1.8) + hash2(i, 27, 977) * 1.2;
      tg[o + 6] = 0; tg[o + 7] = 0;
    } else if (i < 30) {
      // 아궁이 아치 위로 혀를 내밀며 나오는 불
      const k = i - 24;
      tg[o] = (k / 5 - 0.5) * K.mouthHalf * 1.5; tg[o + 1] = K.mouthH - 1.0; tg[o + 2] = fz - 0.1;
      tg[o + 3] = 0.3 + hash2(i, 29, 979) * 0.2; tg[o + 4] = 0.9 + hash2(i, 31, 981) * 0.6;
      tg[o + 6] = 0.55; tg[o + 7] = 0;
    } else {
      // 꼭대기 구멍 위로 솟는 불
      const k = i - 30;
      tg[o] = K.x + (k % 2 ? 0.35 : -0.35); tg[o + 1] = K.h - 0.4; tg[o + 2] = K.z + (k < 2 ? 0.3 : -0.3);
      tg[o + 3] = 0.4; tg[o + 4] = 1.4 + hash2(i, 33, 983) * 0.9;
      tg[o + 6] = 0; tg[o + 7] = 0;
    }
    tg[o + 5] = hash2(i, 35, 985) * Math.PI * 2;
    const h = hash2(i, 37, 987);
    tongues.setColorAt(i, cc.setHex(h < 0.35 ? 0xff4a0a : h < 0.75 ? 0xff8a1a : 0xffd040));
  }
  if (tongues.instanceColor) tongues.instanceColor.needsUpdate = true;
  fire.add(tongues);
  group.add(fire);

  // ── 불티: 아궁이와 꼭대기에서 날아오르는 점 ──
  const SPARKS = 110;
  const sp = new Float32Array(SPARKS * 3);
  const sv = new Float32Array(SPARKS * 4); // vx, vy, vz, 남은 수명
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const sparkMat = new THREE.PointsMaterial({ color: 0xffb040, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  sparks.name = 'furnace_sparks';
  // 꺼진 불티는 가마 안 땅 밑에 둔다 (경계 상자가 가마 밖으로 튀지 않게 — 샷 검사가 가마 크기를 잰다)
  const parkY = -0.4;
  for (let i = 0; i < SPARKS; i++) { sp[i * 3] = K.x; sp[i * 3 + 1] = parkY; sp[i * 3 + 2] = K.z; sv[i * 4 + 3] = -hash2(i, 41, 991) * 2; }
  sparkGeo.boundingBox = new THREE.Box3(new THREE.Vector3(K.x - K.r - 1, 0, K.z - K.r - 1), new THREE.Vector3(K.x + K.r + 1, K.h + 2, K.z + K.r + 1.5));
  sparkGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(K.x, K.h * 0.5, K.z), K.r + K.h);
  group.add(sparks);

  // ── 열기 아지랑이: 아궁이 위·꼭대기 위로 일렁이는 엷은 막 (꼭짓점을 제자리에서 흔든다) ──
  const hazeMat = new THREE.MeshBasicMaterial({ color: 0xffc890, transparent: true, opacity: 0.11, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, vertexColors: true, toneMapped: false });
  const hazes: Array<{ geo: THREE.PlaneGeometry; base: Float32Array }> = [];
  const addHaze = (x: number, y: number, z: number, w: number, h: number): void => {
    const geo = new THREE.PlaneGeometry(w, h, 6, 14);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) / (w / 2), v = pos.getY(i) / h + 0.5;
      const a = Math.max(0, 1 - u * u) * Math.sin(Math.PI * v);
      col[i * 4] = 1; col[i * 4 + 1] = 0.8; col[i * 4 + 2] = 0.6; col[i * 4 + 3] = a;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    const m = new THREE.Mesh(geo, hazeMat);
    m.position.set(x, y + h / 2, z);
    m.frustumCulled = false;
    m.renderOrder = 2;
    group.add(m);
    hazes.push({ geo, base: Float32Array.from(pos.array as Float32Array) });
  };
  addHaze(0, K.mouthH - 0.3, fz + 0.5, K.mouthHalf * 2.6, 3.4);
  addHaze(K.x, K.h, K.z, 2.2, 2.4);

  // ── 빛: 안의 불빛·뒤쪽 빛·아궁이에서 군중을 비추는 주황빛 ──
  const flameLight = new THREE.PointLight(0xff4800, 6.0, 24);
  flameLight.position.set(K.x, 1.4, K.z + 0.6);
  group.add(flameLight);
  const backLight = new THREE.PointLight(0xffaa10, 4.0, 18);
  backLight.position.set(K.x, K.h + 0.6, K.z);
  group.add(backLight);
  const mouthLight = new THREE.PointLight(0xff6a1c, 14, 30, 1.4);
  mouthLight.position.set(0, 1.5, fz + 1.4);
  mouthLight.name = 'furnace_mouth_light';
  group.add(mouthLight);

  // 불기운: [지금, 목표, 바뀌는 속도(초)]
  const heat = new Float32Array([1, 1, 0.5]);
  const setHeat = (k: number, fadeSec = 0.5): void => { heat[1] = Math.max(0, k); heat[2] = Math.max(0.01, fadeSec); if (fadeSec <= 0) heat[0] = heat[1]; };
  let spawnAcc = 0;
  let nextSpark = 0;
  const update = (dt: number, time: number): void => {
    const d = Math.min(0.1, Math.max(0, dt));
    heat[0] += (heat[1] - heat[0]) * Math.min(1, d / heat[2] * 2.5);
    const H = heat[0];
    const vis = fire.visible;
    // 불혀
    for (let i = 0; i < TONGUES; i++) {
      const o = i * 8;
      const ph = tg[o + 5];
      const f = 0.62 + 0.38 * Math.sin(time * (5.5 + (i % 5)) + ph) * Math.sin(time * 2.3 + ph * 1.7);
      const hh = tg[o + 4] * Math.max(0.05, H) * f;
      const w = tg[o + 3] * (0.75 + 0.25 * Math.sin(time * 7 + ph)) * (H < 0.4 ? 0.6 + H : 1);
      _p.set(tg[o] + Math.sin(time * 3 + ph) * 0.06, tg[o + 1], tg[o + 2]);
      _q.setFromEuler(_e.set(tg[o + 6] + Math.sin(time * 2.6 + ph) * 0.1, ph, tg[o + 7] + Math.sin(time * 3.1 + ph) * 0.12));
      _s.set(w, hh, w);
      tongues.setMatrixAt(i, _m4.compose(_p, _q, _s));
    }
    tongues.instanceMatrix.needsUpdate = true;
    // 빛 깜박임
    const fl = 0.85 + 0.15 * Math.sin(time * 13.1) * Math.sin(time * 7.7 + 1.3);
    flameLight.intensity = (vis ? 6.0 : 3.5) * Math.max(0.15, H) * fl;
    mouthLight.intensity = vis ? 14 * Math.max(0.12, H) * fl : 0;
    // 불티
    spawnAcc += d * (vis ? 26 * H * H + 3 : 0);
    while (spawnAcc >= 1) {
      spawnAcc -= 1;
      const i = nextSpark; nextSpark = (nextSpark + 1) % SPARKS;
      const top = (i & 3) === 0;
      const r1 = Math.sin(time * 91.7 + i * 12.9898) * 0.5 + 0.5, r2 = Math.sin(time * 47.3 + i * 78.233) * 0.5 + 0.5;
      if (top) { sp[i * 3] = K.x + (r1 - 0.5) * 1.2; sp[i * 3 + 1] = K.h; sp[i * 3 + 2] = K.z + (r2 - 0.5) * 1.2; sv[i * 4] = (r1 - 0.5) * 1.2; sv[i * 4 + 1] = 2.6 + r2 * 2.4; sv[i * 4 + 2] = (r2 - 0.5) * 1.2; }
      else { sp[i * 3] = (r1 - 0.5) * K.mouthHalf * 1.8; sp[i * 3 + 1] = 0.4 + r2 * (K.mouthH - 0.6); sp[i * 3 + 2] = fz + 0.1; sv[i * 4] = (r1 - 0.5) * 1.6; sv[i * 4 + 1] = 1.2 + r2 * 2.2; sv[i * 4 + 2] = 1.0 + r1 * 1.6; }
      sv[i * 4 + 3] = 1.0 + r2 * 1.4;
    }
    for (let i = 0; i < SPARKS; i++) {
      const o = i * 4;
      if (sv[o + 3] <= 0) { sp[i * 3] = K.x; sp[i * 3 + 1] = parkY; sp[i * 3 + 2] = K.z; continue; }
      sv[o + 3] -= d;
      sv[o + 1] -= 0.6 * d;
      sp[i * 3] += (sv[o] + Math.sin(time * 4 + i) * 0.4) * d;
      sp[i * 3 + 1] += sv[o + 1] * d;
      sp[i * 3 + 2] += sv[o + 2] * d;
    }
    (sparkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    // 열기 아지랑이 (가로로 일렁임)
    for (let k = 0; k < hazes.length; k++) {
      const hz = hazes[k];
      const pos = hz.geo.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array, b = hz.base;
      for (let i = 0; i < arr.length; i += 3) arr[i] = b[i] + Math.sin(b[i + 1] * 3.2 - time * 5.5 + k) * 0.09 * (0.4 + H * 0.6);
      pos.needsUpdate = true;
    }
    hazeMat.opacity = 0.11 * Math.min(1.5, H);
  };
  update(0, 0);
  return { group, fire, flameLight, backLight, mouthLight, setHeat, update };
}

/** 우르 풀무불 광장의 그을린 석판, 바벨 황실 보도, 화염 균열 지면 생성 (TD=16 고해상도) */
function buildFurnaceGround(): THREE.Mesh {
  const N = FURNACE_HALF * 2 * TD; // 768x768
  const px = new Px(N, N);
  const toW = (idx: number) => -FURNACE_HALF + (idx + 0.5) / TD;
  const reg = PAL_REGION.MESOPOTAMIA;

  for (let j = 0; j < N; j++) {
    const z = toW(j);
    for (let i = 0; i < N; i++) {
      const x = toW(i);

      // 1. 기본 광장 포석: 바빌로니아 황실 황갈색 및 테라코타 소성 벽돌
      const nBase = fbm(x / 8, z / 8, 801, 2) * 0.5 + valueNoise(i / 12, j / 12, 802) * 0.3 + hash2(i, j, 803) * 0.2;
      let c = ditherPick([0x9c724e, 0x8e6442, 0xa87c54, 0x7e5436], nBase, i, j, 0.3);

      // 격자형 석판 줄눈 (1m x 1m = 16x16 텍셀)
      // 줄은 어긋나게(벽돌 쌓기), 석판마다 밝기·따뜻함이 달라 넓은 바닥이 한 장의 평면으로 보이지 않게
      const row = Math.floor(j / TD);
      const si = i + (row & 1) * (TD >> 1);
      const li = si % TD;
      const lj = j % TD;
      const slab = Math.floor(si / TD);
      const sk = 0.82 + hash2(slab, row, 851) * 0.3;
      c = tintColor(c, sk + (lj / TD - 0.5) * 0.06 * hash2(slab, row, 853), (hash2(slab, row, 855) - 0.5) * 0.1);
      // 마모·잔금: 석판 한 귀퉁이가 닳고, 가는 금이 간다
      if (hash2(slab, row, 857) > 0.8 && li > TD - 5 && lj < 5) c = tintColor(c, 0.78);
      if (hash2(slab, row, 859) > 0.86 && Math.abs(li - lj * 0.7 - 3) < 0.7) c = tintColor(c, 0.62);
      if (li === 0 || lj === 0) {
        c = 0x5a3c26; // 진한 갈색 줄눈
      } else if (li === 1 || lj === 1) {
        c = 0xb48860; // 베벨 하이라이트
      }

      // 2. 풀무불 화로 주변 (x: 0, z: -3.5) 반경 6.5m 그을음 및 검은 현무암 지대
      const dFurnace = Math.hypot(x, z - (-3.5));
      if (dFurnace < 6.8) {
        const sootRatio = 1 - dFurnace / 6.8;
        const nSoot = valueNoise(i / 8, j / 8, 811);
        if (nSoot < sootRatio * 1.25) {
          c = ditherPick([0x1a1410, 0x2b2018, 0x3d2c20, 0x140e0a], nSoot, i, j);
          // 화염 열기에 갈라진 붉은 마그마 틈새
          const crackNoise = hash2(i, j, 813);
          if (dFurnace < 3.8 && crackNoise < 0.045) {
            c = 0xff4810; // 붉은 불씨 균열
          } else if (dFurnace < 3.8 && crackNoise < 0.085) {
            c = 0xffa020; // 황금 불씨 틈새
          }
        }
      }

      // 3. 북쪽 니므롯 왕실 단상 하부 (z: -14.0 ~ -8.5, |x| < 8.0) 청유리 타일 보도
      if (z >= -14.0 && z <= -8.5 && Math.abs(x) < 8.0) {
        const nPalace = (Math.floor(x * 2) + Math.floor(z * 2)) % 2 === 0;
        if (nPalace) {
          c = reg.ishtarBlue; // 이슈타르 청유리
        } else {
          c = 0xd4a024; // 황금 타일
        }
        if (li === 0 || lj === 0) c = 0x112244;
      }

      // 4. 광장 단장: 남쪽 입구에서 풀무불로 이어지는 의식용 카펫 길 (청·금·자주 띠)
      if (z > -1.0 && z < 17 && Math.abs(x) < 2.4) {
        const ax = Math.abs(x);
        const fringe = ((Math.floor(z * 2) % 2) === 0);
        if (ax < 0.3) c = 0xd4a024;
        else if (ax < 1.5) c = (Math.floor(z * 1.5) % 4 === 0) ? 0xd9b24a : 0x7a1c2c;
        else if (ax < 1.9) c = 0xd4a024;
        else c = fringe ? reg.ishtarBlue : 0x16345e;
        if (hash2(i, j, 861) < 0.06) c = tintColor(c, 0.88);
      }
      // 광장 가장자리 띠: 어두운 현무암 테두리 + 청유리 줄 (벽 아래 도랑 느낌)
      const eDist = Math.min(FURNACE_HALF - Math.abs(x), FURNACE_HALF - Math.abs(z));
      if (Math.abs(x) > 15.2 && Math.abs(x) < 17.4) c = Math.abs(x) < 15.6 ? 0x16345e : tintColor(c, 0.7);
      if (eDist < 0) c = 0x3a281a;
      // 큰 얼룩(보도 석판의 색 편차)
      if (valueNoise(x / 3, z / 3, 871) > 0.72 && dFurnace > 7) c = tintColor(c, 0.88);
      // 청동 화로 둘레 원형 상감 (금색 원 + 청색 점)
      const dRing = Math.abs(Math.hypot(x, z - 4.0) - 5.2);
      if (dRing < 0.14 && (z > 0)) c = 0xd4a024;
      px.set(i, j, c);
    }
  }

  const tex = px.toTexture();
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(FURNACE_HALF * 2, FURNACE_HALF * 2),
    new THREE.MeshLambertMaterial({ map: tex }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.01;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildUrFurnaceStage(): FurnaceStage {
  const root = new THREE.Group();
  const col = new Collision();
  col.bounds = {
    minX: -FURNACE_HALF + 3,
    maxX: FURNACE_HALF - 3,
    minZ: -FURNACE_HALF + 3,
    maxZ: FURNACE_HALF - 3,
  };

  const reg = PAL_REGION.MESOPOTAMIA;

  // 1. 지평선 바닥 및 고해상도 광장 타일
  const horizonGeo = new THREE.PlaneGeometry(240, 240);
  const horizonMat = new THREE.MeshLambertMaterial({ color: 0x8a6444 });
  const horizonMesh = new THREE.Mesh(horizonGeo, horizonMat);
  horizonMesh.rotation.x = -Math.PI / 2;
  horizonMesh.position.y = -0.05;
  root.add(horizonMesh);
  root.add(buildFurnaceGround());
  buildFarField(root, FURNACE_HALF, { seed: 31, pal: [0x9c724e, 0x8e6442, 0xa87c54, 0x7e5436], tex: 'brick', accents: [0x6a4a30, 0x4a3a2a], depth: 30, nearH: 1.0, maxH: 3.0, haze: 0xb89870 });

  // ─────────────────────────────────────────────────────────────
  // 2. 풀무불 가마: 벽돌 돔 가마(벌집 모양) + 남쪽(카메라 쪽)으로 열린 아궁이 아치 + 꼭대기 연기 구멍.
  //    안은 숯 바닥과 너울대는 불혀(발광, 가산 혼합), 아궁이·꼭대기로 불티가 날리고 열기가 일렁인다.
  //    아궁이 앞(0, 0)이 결박된 걸음의 끝(furnace_mouth), 가마 중심 (0, -3.5).
  // ─────────────────────────────────────────────────────────────
  const kiln = buildKiln();
  const furnaceGroup = kiln.group;
  const innerFireMesh = kiln.fire;
  const flameLight = kiln.flameLight;
  const backLight = kiln.backLight;
  root.add(furnaceGroup);

  // 충돌체: 돔 둘레 (아궁이 앞은 열어 둔다 — 걸음의 끝이 아궁이 문턱)
  col.addCircle(KILN.x, KILN.z, KILN.r - 0.2);

  // ─────────────────────────────────────────────────────────────
  // 3. 기적의 장미꽃 동산 & 맑은 샘물 세트피스 (Rose Garden Miracle)
  //    중심: (0, 0, -3.5)
  // ─────────────────────────────────────────────────────────────
  const gardenGroup = new THREE.Group();
  gardenGroup.position.set(0, 0, -3.5);
  const gb = new VoxelBuilder(9, false);

  // 푸른 풀밭 카펫
  gb.box(0, 0, 0, 7.0, 0.2, 4.4, 0x2e7d32, { tex: 'soil' });
  // 맑은 샘물 수로
  gb.box(0, 0.1, 0, 2.0, 0.16, 4.0, 0x4fc3f7, { tex: 'water' });

  // 18개의 정밀 복셀 장미꽃 덤불 (진홍 장미 & 순백 백합)
  const roseSpots = [
    { x: -2.2, z: -1.4, col: 0xd32f2f },
    { x: -1.6, z: -0.6, col: 0xffffff },
    { x: -2.4, z: 0.6, col: 0xd32f2f },
    { x: -1.7, z: 1.4, col: 0xffb6c1 },
    { x: 2.2, z: -1.4, col: 0xffffff },
    { x: 1.6, z: -0.5, col: 0xd32f2f },
    { x: 2.4, z: 0.6, col: 0xffffff },
    { x: 1.8, z: 1.4, col: 0xd32f2f },
    { x: -0.9, z: -1.5, col: 0xd32f2f },
    { x: 0.9, z: -1.5, col: 0xffffff },
    { x: -0.9, z: 1.5, col: 0xffffff },
    { x: 0.9, z: 1.5, col: 0xd32f2f },
    { x: -2.7, z: 0.0, col: 0xd32f2f },
    { x: 2.7, z: 0.0, col: 0xffffff },
    { x: -1.3, z: 0.8, col: 0xd32f2f },
    { x: 1.3, z: 0.8, col: 0xffb6c1 },
    { x: -1.3, z: -0.8, col: 0xffffff },
    { x: 1.3, z: -0.8, col: 0xd32f2f },
  ];

  for (const s of roseSpots) {
    gb.box(s.x, 0.2, s.z, 0.52, 0.28, 0.52, 0x1b5e20, { tex: 'soil' });
    gb.box(s.x, 0.48, s.z, 0.32, 0.24, 0.32, s.col);
    gb.box(s.x, 0.72, s.z, 0.14, 0.08, 0.14, 0xffeb3b);
  }

  gardenGroup.add(gb.build());

  const springLight = new THREE.PointLight(0x80deea, 0, 16);
  springLight.position.set(0, 1.8, 0);
  gardenGroup.add(springLight);

  gardenGroup.visible = false;
  root.add(gardenGroup);

  const gardenApi = {
    group: gardenGroup,
    springLight,
    show: () => {
      gardenGroup.visible = true;
      innerFireMesh.visible = false;
      flameLight.color.setHex(0x80deea);
      flameLight.intensity = 3.5;
      backLight.color.setHex(0xffffff);
      backLight.intensity = 2.5;
      springLight.intensity = 4.0;
    },
    hide: () => {
      gardenGroup.visible = false;
      innerFireMesh.visible = true;
      flameLight.color.setHex(0xff4800);
      flameLight.intensity = 6.0;
      backLight.color.setHex(0xffaa10);
      backLight.intensity = 4.0;
      springLight.intensity = 0;
    },
  };

  // ─────────────────────────────────────────────────────────────
  // 4. 북쪽 높은 왕실 테라스 & 황금 사자 왕좌 (Nimrod's Royal Terrace)
  //    위치: z = -11.0, 정면 남쪽(카메라 쪽)을 웅장하게 내려다봄!
  // ─────────────────────────────────────────────────────────────
  const throneGroup = new THREE.Group();
  const tb = new VoxelBuilder(9, false);

  // 테라스 기저부 (가로 14m x 세로 5m, 높이 3.6m, z: -13.5 ~ -8.5)
  tb.box(0, 0, -11.0, 14.0, 3.6, 5.0, reg.brick, { tex: 'brick' });
  // 광택 대리석 바닥
  tb.box(0, 3.6, -11.0, 14.2, 0.2, 5.2, 0xd4af37);

  // 이슈타르 청유리 원기둥 4쌍 (기둥 높이 3.8m)
  const columnX = [-5.5, -2.0, 2.0, 5.5];
  for (const cx of columnX) {
    tb.box(cx, 3.8, -9.0, 0.9, 3.5, 0.9, reg.ishtarBlue, { tex: 'stone' });
    tb.box(cx, 7.3, -9.0, 1.3, 0.4, 1.3, 0xf3c13a); // 황금 주두
  }

  // 테라스 앞쪽 낮은 청동 난간 (높이 0.7m, 시야 가림 없음!)
  tb.box(0, 3.8, -8.6, 14.0, 0.7, 0.15, 0x8a2018);

  // 황금 사자 왕좌 (Golden Lion Throne at 0, 3.8, -11.5)
  tb.box(0, 3.8, -11.4, 3.0, 0.4, 2.4, 0xd4af37);
  // 자줏빛 벨벳 방석
  tb.box(0, 4.2, -11.4, 1.4, 0.35, 1.2, 0x880e4f);
  // 등받이 & 황금 독수리 날개
  tb.box(0, 4.2, -12.1, 1.6, 2.0, 0.3, 0xf5c022);
  tb.box(0, 6.2, -12.1, 0.8, 0.5, 0.35, 0xd32f2f); // 루비 왕관 문장
  // 팔걸이 사자상
  tb.box(-0.85, 4.2, -11.3, 0.3, 0.7, 1.1, 0xd4af37);
  tb.box(0.85, 4.2, -11.3, 0.3, 0.7, 1.1, 0xd4af37);

  // 왕실 군기 2대
  tb.box(-2.8, 3.8, -11.5, 0.1, 4.5, 0.1, 0x3d2817);
  tb.box(-3.4, 6.2, -11.5, 1.2, 1.8, 0.05, 0xb71c1c);
  tb.box(2.8, 3.8, -11.5, 0.1, 4.5, 0.1, 0x3d2817);
  tb.box(3.4, 6.2, -11.5, 1.2, 1.8, 0.05, 0xb71c1c);

  throneGroup.add(tb.build());
  root.add(throneGroup);

  col.addBox(-7.2, 7.2, -13.6, -8.4);

  // ─────────────────────────────────────────────────────────────
  // 5. 서쪽 참관석 테라스 & 청동 화로 4기 (Viewing Gallery & Braziers)
  // ─────────────────────────────────────────────────────────────
  const spectatorGroup = new THREE.Group();
  const sb = new VoxelBuilder(9, false);

  // 서쪽 석조 참관 난간 (x: -9.5, z: -1.0 ~ 3.5, 높이 1.2m)
  // 가족이 한 덩어리로 보이지 않게 앞뒤로 길게 늘렸다 (z: -3.8 ~ 5.4)
  sb.box(-10.0, 0, 0.8, 3.0, 1.2, 9.2, PAL.stone[1], { tex: 'stone' });
  sb.box(-8.7, 1.2, 0.8, 0.3, 0.7, 9.2, PAL.stone[2], { tex: 'stone' });
  spectatorGroup.add(sb.build());
  root.add(spectatorGroup);
  col.addBox(-11.6, -8.4, -3.8, 5.4);

  // 청동 화로 4기
  const braziers: THREE.PointLight[] = [];
  const brazierSpots = [
    { x: -5.5, z: 2.0 },
    { x: 5.5, z: 2.0 },
    { x: -6.5, z: -8.0 },
    { x: 6.5, z: -8.0 },
  ];

  for (const bSpot of brazierSpots) {
    const bb = new VoxelBuilder(9, false);
    bb.box(bSpot.x, 0, bSpot.z, 0.65, 0.9, 0.65, 0x8a623c, { tex: 'metal' });
    bb.box(bSpot.x, 0.9, bSpot.z, 0.9, 0.25, 0.9, 0x22140a);
    bb.box(bSpot.x, 1.15, bSpot.z, 0.7, 0.18, 0.7, 0xff5510, { tex: 'flame' });
    root.add(bb.build());

    const bLight = new THREE.PointLight(0xff6610, 2.0, 10);
    bLight.position.set(bSpot.x, 1.4, bSpot.z);
    root.add(bLight);
    braziers.push(bLight);
  }

  // ─────────────────────────────────────────────────────────────
  // 6. 광장 건축: 측면 성벽(청유리 띠·여장), 관람 계단, 열주, 사자상, 배경 지구라트
  // ─────────────────────────────────────────────────────────────
  const cy = new VoxelBuilder(9, false);
  const brickC = reg.brick;
  for (const sx of [-1, 1]) {
    const wx = sx * 17.6;
    cy.box(wx, 0, -1, 1.8, 4.6, 30, brickC, { tex: 'brick' });
    cy.box(wx, 4.6, -1, 2.1, 0.3, 30.3, 0xd4a024, { tex: 'metal' });
    cy.box(wx - sx * 0.95, 2.9, -1, 0.1, 0.5, 30, reg.ishtarBlue, { tex: 'stone' });
    cy.box(wx - sx * 0.95, 1.2, -1, 0.1, 0.18, 30, 0xd4a024, { tex: 'metal' });
    for (let k = 0; k < 17; k++) cy.box(wx, 4.9, -14.5 + k * 1.75, 1.2, 0.8, 0.9, tintColor(brickC, 1.1 + hash2(k, sx + 2, 881) * 0.1), { tex: 'brick' });
    // 벽면 사자 부조 (청 바탕 + 금빛 사자)
    for (let k = 0; k < 5; k++) {
      const wz2 = -10 + k * 5.6;
      cy.box(wx - sx * 0.95, 1.4, wz2, 0.12, 2.2, 2.0, reg.ishtarBlue, { tex: 'stone' });
      cy.box(wx - sx * 1.02, 1.8, wz2, 0.1, 0.8, 1.2, 0xd4a024, { tex: 'metal' });
      cy.box(wx - sx * 1.02, 2.5, wz2 - 0.35, 0.1, 0.5, 0.45, 0xd4a024, { tex: 'metal' });
    }
    col.addBox(wx, -1, 1.8, 30);
  }
  // 관람 계단 (동쪽: 북쪽 구간, 서쪽: 남쪽 구간) + 청색 깃발
  const tiers = [{ x: 14.4, z0: -4, z1: 8 }, { x: -14.4, z0: 5, z1: 13 }];
  for (const t of tiers) {
    const sgn = t.x > 0 ? 1 : -1;
    for (let r = 0; r < 3; r++) {
      cy.box(t.x + sgn * r * 0.9, 0, (t.z0 + t.z1) / 2, 1.0, 0.5 + r * 0.5, t.z1 - t.z0, tintColor(brickC, 0.95 + r * 0.08), { tex: 'brick' });
      cy.box(t.x + sgn * r * 0.9 - sgn * 0.3, 0.5 + r * 0.5, (t.z0 + t.z1) / 2, 0.35, 0.06, t.z1 - t.z0 - 0.4, r % 2 ? 0x7a1c2c : reg.ishtarBlue, { tex: 'wool' });
    }
    col.addBox(t.x + sgn * 0.9, (t.z0 + t.z1) / 2, 3.2, t.z1 - t.z0);
    for (let k = 0; k < 4; k++) {
      const bz = t.z0 + 1 + k * ((t.z1 - t.z0 - 2) / 3);
      cy.box(t.x + sgn * 2.3, 0, bz, 0.1, 3.4, 0.1, 0x3d2817);
      cy.box(t.x + sgn * 2.3, 2.0, bz + 0.45, 0.06, 1.3, 0.8, k % 2 ? 0xb71c1c : reg.ishtarBlue);
    }
  }
  // 입구 쪽 열주 (청유리 기둥 + 금 주두) 두 줄
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const pz = 7.5 + k * 2.8, px2 = sx * 8.2;
      if (sx < 0 && pz < 5) continue;
      cy.box(px2, 0, pz, 0.9, 0.5, 0.9, 0x5a3c26, { tex: 'brick' });
      cy.box(px2, 0.5, pz, 0.7, 3.4, 0.7, reg.ishtarBlue, { tex: 'stone' });
      cy.box(px2, 3.9, pz, 1.1, 0.35, 1.1, 0xf3c13a, { tex: 'metal' });
      col.addBox(px2, pz, 0.9, 0.9);
    }
    cy.box(sx * 8.2, 4.25, 10.2, 1.0, 0.35, 9.0, tintColor(brickC, 1.1), { tex: 'brick' });
  }
  // 카펫 길 입구 황금 사자상 한 쌍 (z=15)
  for (const sx of [-1, 1]) {
    cy.box(sx * 3.4, 0, 14.5, 1.4, 0.6, 2.2, 0x5a3c26, { tex: 'brick' });
    cy.box(sx * 3.4, 0.6, 14.5, 0.9, 0.8, 1.8, 0xd4a024, { tex: 'metal' });
    cy.box(sx * 3.4, 1.4, 13.8, 0.8, 0.8, 0.8, 0xe6b82c, { tex: 'metal' });
    cy.box(sx * 3.4, 1.5, 13.3, 0.6, 0.5, 0.3, 0xb88628, { tex: 'metal' });
    col.addBox(sx * 3.4, 14.5, 1.5, 2.3);
  }
  root.add(cy.build());

  // ─────────────────────────────────────────────────────────────
  // 7. 군중: 관람 계단 층마다, 카펫 길 양옆, 가마 곁 광장 가장자리
  // ─────────────────────────────────────────────────────────────
  const crowd = new VoxelCrowd(220);
  const faceX = 0, faceZ = -3.5;
  // 관람 계단: 층(0.5m 간격)마다 윗면에 선다
  for (const t of tiers) {
    const sgn = t.x > 0 ? 1 : -1;
    for (let r = 0; r < 3; r++) {
      const cx = t.x + sgn * r * 0.9;
      fillRect(crowd, cx - 0.15, cx + 0.15, t.z0 + 0.5, t.z1 - 0.5, 0.8, { seed: 91 + r * 3 + (sgn > 0 ? 0 : 50), faceX, faceZ, y: 0.5 + r * 0.5, armsUp: 0.3 });
    }
  }
  // 카펫 길 양옆 (카펫 |x|<2.4 는 비운다) — 사자상·화로·열주는 충돌로 거른다
  const crowdBlocked = (x: number, z: number): boolean => col.blocked(x, z, 0.35) || (Math.abs(x) < 2.9 && z > -1.2) || (Math.abs(x) > 5.0 && Math.abs(x) < 8.4 && z < 1 && z > -5.5) || (Math.hypot(x, z + 3.5) < 6.2) || (x < -8.2 && x > -11.8 && z > -4.2 && z < 5.8);
  for (const sx of [-1, 1]) {
    fillRect(crowd, Math.min(sx * 3.0, sx * 4.6), Math.max(sx * 3.0, sx * 4.6), 0.2, 13, 0.9, { seed: 111 + sx, faceX: 0, faceZ: 6, armsUp: 0.2, reject: crowdBlocked });
    fillRect(crowd, Math.min(sx * 5.2, sx * 7.4), Math.max(sx * 5.2, sx * 7.4), 3.0, 13.5, 1.3, { seed: 121 + sx, faceX, faceZ, armsUp: 0.12, reject: crowdBlocked });
    // 가마 곁 광장 가장자리 (램프·테라스 뒤쪽 비움)
    fillRect(crowd, Math.min(sx * 9.0, sx * 12.4), Math.max(sx * 9.0, sx * 12.4), -8, 1, 1.4, { seed: 131 + sx, faceX, faceZ, armsUp: 0.12, reject: crowdBlocked });
  }
  root.add(crowd.mesh);
  crowd.selfDrive(); // 이 무대에는 갱신 훅이 없어도 그릴 때마다 스스로 흔든다

  // 배경 지구라트 (북쪽 멀리, 실루엣만 — 카메라는 위쪽 일부만 본다)
  const zig = buildZiggurat();
  zig.scale.setScalar(0.6);
  zig.position.set(-9, 0, -30);
  root.add(zig);

  return {
    root,
    col,
    spawn: { x: 0, z: 2.0 },
    bounds: { minX: -20, maxX: 20, minZ: -18, maxZ: 18 },
    furnace: {
      group: furnaceGroup,
      flameLight,
      backLight,
      innerFireMesh,
      chimneyPos: new THREE.Vector3(KILN.x, KILN.h + 0.4, KILN.z),
      // 불 속 (숯 바닥 위, 아궁이에서 1.6 m 안 — 아궁이 아치 안으로 보이는 자리)
      pitPos: new THREE.Vector3(0, KILN.bed, KILN.mouthZ - 1.5),
      // 아궁이 문턱 앞 (던지는 자리)
      rampPos: new THREE.Vector3(0, 0, KILN.mouthZ + 0.7),
      mouthPos: new THREE.Vector3(0, 0, KILN.mouthZ),
      mouthLight: kiln.mouthLight,
      setHeat: kiln.setHeat,
    },
    garden: gardenApi,
    throne: {
      group: throneGroup,
      seatPos: new THREE.Vector3(0, 4.4, -11.4),
    },
    spectatorSpot: new THREE.Vector3(-9.3, 1.2, 0.8),
    family: {
      terah: new THREE.Vector3(-9.3, 1.2, 0.6),
      haran: new THREE.Vector3(-10.6, 1.2, -1.5),
      sarai: new THREE.Vector3(-10.3, 1.2, 2.9),
      lot: new THREE.Vector3(-10.8, 1.2, 4.3),
      oldman: new THREE.Vector3(-10.9, 1.2, -3.0),
      guard: new THREE.Vector3(-9.4, 1.2, -3.0),
    },
    crowd,
    updateAnimations(dt: number, time: number) { crowd.update(dt); kiln.update(dt, time); },
    braziers,
  };
}
