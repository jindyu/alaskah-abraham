import * as THREE from 'three';
import { Actor } from '../../../entities/actor';
import { VoxelBuilder } from '../../../world/voxel';
import type { AbrahamTentStage } from '../../../world/stages/abrahamTent';
import type { SceneContext } from './book1Scenes';
import { getBook1Spec } from '../../../data/chapterSpec/schema';

// 장 논리(WP5)가 이 모듈 하나로 결과 장면까지 찾을 수 있게 다시 내보낸다 (입구는 book1Scenes.ts / index.ts)
export { createBook1ResultSteps, createBook1ResultEndSteps } from './results';

/**
 * 1권 무대 위 연출 소품 (장 논리 WP5 와 결과 장면이 함께 쓴다).
 * - 장막: 모래판 인형(spawnFigurine/clearFigurines), 모래 바벨탑(setBabelTower), 장막 벽 그림자(setWallShadow), 화로 불꽃(fireFlare)
 * - 우르 공방: 신상 눈 깊이 표식(markIdol)
 * - 그 밖: 9장 돌무지 곁 유품(placeKeepsake), 7장 타 버린 결박 줄(dropBurnedCords), 실루엣 인형(buildSilhouette)
 * 모든 함수는 무대 세부(tentDetails·urDetails 등)가 없으면 조용히 아무것도 하지 않는다.
 * 만든 것은 그 무대의 root 아래에 붙어 무대를 바꿀 때 함께 치워진다. 프레임마다 도는 경로는 할당이 없다.
 */

export type FigurineKind = 'noah' | 'shem' | 'ham' | 'japheth' | 'cush_son' | 'nimrod' | 'builder';
export type EyeDepth = 'deep' | 'shallow';

/** 모래판 인형 배율 (사람 크기 대비) */
export const FIGURINE_SCALE = 0.4;
/** 바벨탑 최대 단 수 */
export const TOWER_LEVELS = 10;
/** 탑이 무너질 때 서 있는 아랫단 수 (금은 4~7단에 있다) */
const COLLAPSE_KEEP = 7;
/** 3장에서 아브람이 눈을 깎는 신상 (urDetails.idols.smallIdols 의 번호) — 5장이 같은 번호로 표식을 찾는다 */
export const CARVED_IDOL_INDEX = 1;

const FIGURINE_CAST: Record<FigurineKind, string> = {
  noah: 'noah', shem: 'shem', ham: 'ham', japheth: 'japheth', cush_son: 'nimrod', nimrod: 'nimrod', builder: 'citizen',
};

// ─────────────────────────────────────────────────────────────
// 공용 재질·지오메트리 (처음 쓸 때 한 번 만든다)
// ─────────────────────────────────────────────────────────────
let unitBox: THREE.BoxGeometry | null = null;
const mats = new Map<string, THREE.MeshBasicMaterial>();
function box(): THREE.BoxGeometry {
  if (!unitBox) unitBox = new THREE.BoxGeometry(1, 1, 1);
  return unitBox;
}
function flat(color: number, opacity = 1): THREE.MeshBasicMaterial {
  const k = `${color}:${opacity}`;
  let m = mats.get(k);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
    mats.set(k, m);
  }
  return m;
}
/** 상자 하나 (중심 x, 바닥 y, 중심 z, 크기) */
function slab(parent: THREE.Object3D, mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number): THREE.Mesh {
  const m = new THREE.Mesh(box(), mat);
  m.position.set(x, y + h / 2, z);
  m.scale.set(w, h, d);
  parent.add(m);
  return m;
}

function tentOf(c: SceneContext): AbrahamTentStage | null {
  return c.stageManager?.stage?.tentDetails ?? null;
}

// ─────────────────────────────────────────────────────────────
// 장막 상태 (무대 객체마다 따로 — 무대가 바뀌면 함께 버려진다)
// ─────────────────────────────────────────────────────────────
interface FlareState { light: THREE.PointLight; level: Float64Array }
interface TentVisuals {
  figurines: Array<{ kind: FigurineKind; actor: Actor }>;
  tower: { group: THREE.Group; layers: THREE.Group[]; crack: THREE.Object3D; rubble: THREE.Object3D } | null;
  shadow: THREE.Group | null;
  /** 그림자 뒤 장막 벽에 번진 화롯불 (검은 염소털 벽 위에서도 그림자가 읽히게) */
  shadowWall: THREE.Mesh | null;
  flare: FlareState | null;
}
const tentState = new WeakMap<AbrahamTentStage, TentVisuals>();
function visualsOf(t: AbrahamTentStage): TentVisuals {
  let v = tentState.get(t);
  if (!v) {
    v = { figurines: [], tower: null, shadow: null, shadowWall: null, flare: null };
    tentState.set(t, v);
  }
  return v;
}

// ─────────────────────────────────────────────────────────────
// 모래판 인형
// ─────────────────────────────────────────────────────────────
/** 모래판 인형 하나를 놓는다. slot = figurineSlots 번호(0~2) 또는 월드 xz. 같은 종류(일꾼 제외)가 이미 있으면 옮긴다 */
export function spawnFigurine(c: SceneContext, kind: FigurineKind, slot: number | { x: number; z: number }): void {
  const t = tentOf(c);
  if (!t) return;
  const a = t.anchors;
  const p = typeof slot === 'number' ? a.figurineSlots[((slot % 3) + 3) % 3] ?? a.sandTable : slot;
  const v = visualsOf(t);
  let fig = kind === 'builder' ? undefined : v.figurines.find((f) => f.kind === kind)?.actor;
  if (!fig) {
    fig = new Actor(`figurine_${kind}_${v.figurines.length}`, FIGURINE_CAST[kind]);
    fig.root.scale.multiplyScalar(FIGURINE_SCALE);
    if (kind === 'nimrod') fig.attachProp('bow');
    fig.root.name = `figurine_${kind}`;
    t.root.add(fig.root);
    v.figurines.push({ kind, actor: fig });
  }
  fig.setPose('stand');
  fig.root.position.set(p.x, a.sandTableY, p.z);
  // 모래판 가운데를 보게 (카메라 쪽으로 조금 돌려)
  fig.face(Math.atan2(a.sandTable.x - p.x, a.sandTable.z + 1.2 - p.z));
}

/** 놓인 인형 (없으면 undefined) — 결과 장면이 쓰러뜨리거나 돌릴 때 */
export function figurineOf(c: SceneContext, kind: FigurineKind): Actor | undefined {
  const t = tentOf(c);
  if (!t) return undefined;
  return tentState.get(t)?.figurines.find((f) => f.kind === kind)?.actor;
}

/** 인형을 쓰러뜨린다 (모래판 위에 눕힘) */
export function toppleFigurine(c: SceneContext, kind: FigurineKind): void {
  const t = tentOf(c);
  const fig = figurineOf(c, kind);
  if (!t || !fig) return;
  fig.setPose('fallen');
  fig.root.position.y = t.anchors.sandTableY + 0.06;
}

export function clearFigurines(c: SceneContext): void {
  const t = tentOf(c);
  if (!t) return;
  const v = tentState.get(t);
  if (!v) return;
  for (const f of v.figurines) {
    f.actor.root.parent?.remove(f.actor.root);
    f.actor.dispose();
  }
  v.figurines.length = 0;
}

// ─────────────────────────────────────────────────────────────
// 모래 바벨탑 (1장)
// ─────────────────────────────────────────────────────────────
const BRICK = [0xb07a48, 0x9e6a3c, 0xc08a52];
function buildTower(t: AbrahamTentStage): NonNullable<TentVisuals['tower']> {
  const group = new THREE.Group();
  group.name = 'sand_tower';
  const a = t.anchors;
  group.position.set(a.sandTable.x, a.sandTableY, a.sandTable.z);
  const layers: THREE.Group[] = [];
  const LH = 0.085;
  for (let i = 0; i < TOWER_LEVELS; i++) {
    const w = 0.78 - i * 0.055;
    const b = new VoxelBuilder(500 + i, false);
    b.box(0, 0, 0, w, LH, w, BRICK[i % 3], { tex: 'brick' });
    // 계단식 테두리 (지구라트처럼 단마다 조금 들어간다)
    b.box(0, LH * 0.8, w * 0.5 - 0.02, w * 0.4, LH * 0.25, 0.04, 0x7a5030);
    const layer = b.build();
    layer.position.y = i * LH;
    layer.visible = false;
    group.add(layer);
    layers.push(layer);
  }
  // 금: 탑 중턱의 검은 틈
  const crack = new THREE.Group();
  const dark = flat(0x1a120c);
  slab(crack, dark, 0.05, LH * 4.2, 0.27, 0.05, LH * 2.6, 0.03);
  slab(crack, dark, -0.03, LH * 5.6, 0.25, 0.18, 0.035, 0.03);
  slab(crack, dark, -0.11, LH * 5.6, 0.24, 0.04, LH * 1.4, 0.03);
  slab(crack, dark, 0.12, LH * 3.4, 0.30, 0.04, LH * 1.0, 0.03);
  crack.visible = false;
  group.add(crack);
  // 무너진 모래: 탑 밑동에서 화로 쪽으로 흩어진 덩이
  const rubble = new THREE.Group();
  const sand = flat(0xa47a4c);
  const dx = a.hearth.x - a.sandTable.x, dz = a.hearth.z - a.sandTable.z;
  const len = Math.hypot(dx, dz) || 1;
  for (let k = 0; k < 9; k++) {
    const f = 0.25 + k * 0.11;
    const side = ((k * 37) % 7) / 7 - 0.5;
    slab(rubble, sand, (dx / len) * f + side * 0.3, 0, (dz / len) * f + side * 0.2, 0.12 + (k % 3) * 0.04, 0.05, 0.1 + (k % 2) * 0.05);
  }
  rubble.visible = false;
  group.add(rubble);
  t.root.add(group);
  return { group, layers, crack, rubble };
}

/** 탑을 level 단까지 쌓는다 (0~10). collapsed: 금이 가고 윗단이 무너져 모래가 화로 쪽으로 흩어진 모습 */
export function setBabelTower(c: SceneContext, level: number, collapsed = false): void {
  const t = tentOf(c);
  if (!t) return;
  const v = visualsOf(t);
  if (!v.tower) {
    if (level <= 0 && !collapsed) return;
    v.tower = buildTower(t);
  }
  const tw = v.tower;
  const n = Math.max(0, Math.min(TOWER_LEVELS, Math.round(level)));
  for (let i = 0; i < TOWER_LEVELS; i++) {
    const L = tw.layers[i];
    // 무너질 때: 금(4~7단)이 남은 몸통 위에 보이게 아래 일곱 단은 서 있고, 윗단만 화로 쪽으로 무너진다
    const standing = collapsed ? i < Math.min(n, COLLAPSE_KEEP) : i < n;
    const fallen = collapsed && i >= COLLAPSE_KEEP && i < n;
    L.visible = standing || fallen;
    if (fallen) {
      // 윗단은 화로 쪽으로 미끄러져 기울어진 채 낮게 쌓인다 (결정적인 흩어짐)
      const k = i - COLLAPSE_KEEP;
      L.position.set(-0.18 - k * 0.09, 0.02 + (k % 2) * 0.05, 0.12 + ((k * 3) % 5) * 0.05);
      L.rotation.set(0.35 * ((k % 3) - 1), 0.6 * k, 0.5 + 0.12 * k);
    } else {
      L.position.set(0, i * 0.085, 0);
      L.rotation.set(0, 0, 0);
    }
  }
  tw.crack.visible = collapsed && n >= 5;
  tw.rubble.visible = collapsed;
}

// ─────────────────────────────────────────────────────────────
// 실루엣 (장막 벽 그림자·11장 역광 결투)
// ─────────────────────────────────────────────────────────────
/** 검은 사람 실루엣 (발이 원점, 정면 +z). crown=왕관 가시, bow=어깨의 활, armUp=한 팔을 치켜듦 */
export function buildSilhouette(opts: { crown?: boolean; bow?: boolean; armUp?: boolean; color?: number; opacity?: number } = {}): THREE.Group {
  const g = new THREE.Group();
  const m = flat(opts.color ?? 0x0a0604, opts.opacity ?? 1);
  slab(g, m, -0.1, 0, 0, 0.16, 0.7, 0.12); // 다리
  slab(g, m, 0.1, 0, 0, 0.16, 0.7, 0.12);
  slab(g, m, 0, 0.62, 0, 0.5, 0.72, 0.14); // 몸통
  slab(g, m, 0, 0.5, -0.02, 0.62, 0.5, 0.1); // 망토 자락
  slab(g, m, 0, 1.34, 0, 0.26, 0.28, 0.14); // 머리
  if (opts.armUp) {
    slab(g, m, 0.34, 1.1, 0, 0.13, 0.62, 0.12);
    slab(g, m, -0.34, 0.75, 0, 0.13, 0.55, 0.12);
  } else {
    slab(g, m, 0.34, 0.75, 0, 0.13, 0.55, 0.12);
    slab(g, m, -0.34, 0.75, 0, 0.13, 0.55, 0.12);
  }
  if (opts.crown) {
    slab(g, m, 0, 1.62, 0, 0.3, 0.06, 0.14);
    for (let k = -1; k <= 1; k++) slab(g, m, k * 0.11, 1.68, 0, 0.05, 0.12, 0.05);
  }
  if (opts.bow) {
    slab(g, m, -0.3, 0.6, -0.1, 0.05, 1.15, 0.05);
    slab(g, m, -0.24, 0.62, -0.1, 0.02, 1.05, 0.02);
  }
  return g;
}

/** 0장 결과: 구스의 아들(니므롯) 인형의 그림자가 장막 뒷벽에 거인처럼 선다 */
export function setWallShadow(c: SceneContext, on: boolean): void {
  const t = tentOf(c);
  if (!t) return;
  const v = visualsOf(t);
  if (!v.shadow) {
    if (!on) return;
    const s = buildSilhouette({ crown: true, bow: true, armUp: true, color: 0x100604, opacity: 0.9 });
    s.name = 'wall_shadow_nimrod';
    // 뒷벽(z=-5.5, 두께 0.3) 바로 앞, 모래판 뒤쪽 — 납작하게 눌러 벽에 붙인다
    s.position.set(t.anchors.sandTable.x - 0.2, 0.05, -5.18);
    s.scale.set(1.55, 1.6, 0.05);
    s.traverse((o) => { o.renderOrder = 2; }); // 벽의 불빛(renderOrder 1) 위에 그린다
    t.root.add(s);
    v.shadow = s;
    // 그림자 뒤 벽에 번진 화롯불: 검은 장막 벽에서 검은 그림자가 묻히지 않게, 그림자 둘레를 따뜻하게 밝힌다
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 3.0),
      new THREE.MeshBasicMaterial({ color: 0xc87a3a, transparent: true, opacity: 0.85, depthWrite: false, fog: false }),
    );
    wall.name = 'wall_shadow_fire';
    wall.position.set(t.anchors.sandTable.x - 0.2, 1.55, -5.24);
    wall.renderOrder = 1;
    t.root.add(wall);
    v.shadowWall = wall;
  }
  v.shadow.visible = on;
  if (v.shadowWall) v.shadowWall.visible = on;
}

/** 벽 그림자의 키 배율 (0~1, 결과 장면이 자라나는 연출에 쓴다. 할당 없음) */
export function setWallShadowGrowth(c: SceneContext, k: number): void {
  const t = tentOf(c);
  const s = t ? tentState.get(t)?.shadow : null;
  if (!s) return;
  const f = 0.35 + 0.65 * Math.max(0, Math.min(1, k));
  s.scale.set(1.55 * (0.6 + 0.4 * f), 1.6 * f, 0.05);
}

// ─────────────────────────────────────────────────────────────
// 화로 불꽃
// ─────────────────────────────────────────────────────────────
/**
 * 화로 불꽃이 확 솟는다 (intensity 0~1+). 밝은 불빛이 잠깐 번졌다가 저절로 잦아든다 —
 * 잦아드는 계산은 불똥 입자(embers)가 그려질 때 한 번씩 돈다 (따로 타이머 없음, 할당 없음).
 * 소리는 내지 않는다 (부르는 쪽이 fire_burst 등을 고른다).
 */
export function fireFlare(c: SceneContext, intensity: number): void {
  const t = tentOf(c);
  const k = Math.max(0, intensity);
  if (t) {
    const v = visualsOf(t);
    if (!v.flare) {
      const light = new THREE.PointLight(0xffa040, 0, 18);
      light.position.set(t.anchors.hearth.x, 1.3, t.anchors.hearth.z);
      t.root.add(light);
      // [지금 세기, 마지막 시각(ms)]
      const level = new Float64Array(2);
      const st: FlareState = { light, level };
      v.flare = st;
      // 감쇠 고리: 늘 그려지는 투명 점 하나 (불똥 입자에 걸면 10장 꺼져 가는 불 구성에서 입자가 숨어 감쇠가 멈췄다 —
      // 불이 세게 한 번 번쩍인 채로 7 세기에 머물러 결과 장면의 아브라함 옷이 하얗게 날아갔다)
      const hook = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
      hook.frustumCulled = false;
      hook.position.copy(light.position);
      t.root.add(hook);
      hook.onBeforeRender = () => {
        if (level[0] <= 0) return;
        const now = performance.now();
        const dt = level[1] > 0 ? Math.min(0.1, (now - level[1]) / 1000) : 0;
        level[1] = now;
        level[0] = Math.max(0, level[0] - dt * 0.9);
        light.intensity = level[0] * 7;
      };
    }
    const lv = v.flare.level;
    lv[0] = Math.max(lv[0], Math.min(1.6, k));
    lv[1] = performance.now();
    v.flare.light.intensity = lv[0] * 7;
    c.particles?.emit('embers', t.anchors.hearth.x, 0.5, t.anchors.hearth.z, Math.round(8 + 28 * Math.min(1.5, k)));
    if (k >= 0.6) c.particles?.emit('inferno_flame', t.anchors.hearth.x, 0.6, t.anchors.hearth.z, Math.round(6 + 10 * Math.min(1.5, k)));
    return;
  }
  // 장막이 아닌 무대: 주인공 곁에 불똥만
  const p = c.player.root.position;
  c.particles?.emit('embers', p.x, 0.6, p.z, Math.round(6 + 20 * Math.min(1.5, k)));
}

// ─────────────────────────────────────────────────────────────
// 우르 공방 신상의 눈 표식 (3장 깎기 결과 → 5장 「네가 깎은 신상」)
// ─────────────────────────────────────────────────────────────
/** 신상마다 [눈 높이, 얼굴 앞면 z, 눈 사이 반폭] (biblicalProps.buildIdols 의 치수) */
const IDOL_FACE: ReadonlyArray<readonly [number, number, number]> = [
  [0.66, 0.128, 0.055], [0.76, 0.142, 0.06], [0.74, 0.152, 0.065], [2.55, 0.302, 0.14],
];

/** idolIndex 번 신상(작은 신상 0~2, 3=큰 신상)에 눈 깊이 표식. depth=null 이면 지운다 */
export function markIdol(c: SceneContext, idolIndex: number, depth: EyeDepth | null): void {
  const idols = c.stageManager?.stage?.urDetails?.idols;
  if (!idols) return;
  const list = idols.smallIdols;
  const target = idolIndex < list.length ? list[idolIndex] : idolIndex === list.length ? idols.largeIdol : undefined;
  if (!target) return;
  const old = target.getObjectByName('b1_eye_mark');
  if (old) target.remove(old);
  if (!depth) return;
  const face = IDOL_FACE[Math.min(IDOL_FACE.length - 1, idolIndex < list.length ? idolIndex : 3)];
  const [y, z, sx] = face;
  const s = idolIndex < list.length ? 1 : 2.2;
  const g = new THREE.Group();
  g.name = 'b1_eye_mark';
  if (depth === 'deep') {
    // 깊이 판 눈: 검고 큰 구멍 + 눈두덩 그늘
    const pit = flat(0x0e0806);
    for (const k of [-1, 1]) {
      slab(g, pit, k * sx, y - 0.03 * s, z, 0.05 * s, 0.05 * s, 0.03);
      slab(g, flat(0x3a2818), k * sx, y + 0.025 * s, z, 0.07 * s, 0.015 * s, 0.025);
    }
  } else {
    // 얕게 판 눈: 흐린 가는 금
    const line = flat(0x5a4430);
    for (const k of [-1, 1]) slab(g, line, k * sx, y - 0.01 * s, z, 0.06 * s, 0.012 * s, 0.015);
  }
  // 아브람이 깎은 신상이라는 표지: 받침 아래 흰 분필 금
  slab(g, flat(0xe8dcc0), 0, 0.02, z + 0.005, 0.12 * s, 0.03, 0.012);
  target.add(g);
}

/** 갈래 이름이 명세 선택지의 몇 번째인가 (없으면 -1) — 한국어 갈래 이름을 코드에 다시 쓰지 않으려고 명세에서 찾는다 */
export function optionIndex(choiceId: string, tag: string | undefined): number {
  if (!tag) return -1;
  for (const ch of getBook1Spec().chapters) for (const q of ch.choices) if (q.id === choiceId) return q.options.findIndex((o) => o.tag === tag);
  return -1;
}

/** 3장 craft_eyes 갈래 → 눈 깊이 (명세 순서: 깊이, 얕게). 'deep'·'shallow' 도 받는다 */
export function eyeDepthOf(tag: string | undefined): EyeDepth | null {
  if (tag === 'deep' || tag === 'shallow') return tag;
  const i = optionIndex('craft_eyes', tag);
  return i === 0 ? 'deep' : i === 1 ? 'shallow' : null;
}

export type KeepsakeKind = 'robe' | 'chisel' | 'camel';
/** 8장 pack_keepsake 갈래 → 유품 종류 (명세 순서: 하란의 겉옷, 데라의 끌, 롯의 나무 낙타) */
export function keepsakeOf(tag: string | undefined): KeepsakeKind | null {
  const i = optionIndex('pack_keepsake', tag);
  return i === 0 ? 'robe' : i === 1 ? 'chisel' : i === 2 ? 'camel' : null;
}

// ─────────────────────────────────────────────────────────────
// 그 밖의 시그니처 소품
// ─────────────────────────────────────────────────────────────
/** 9장: pack_keepsake 로 고른 물건을 돌무지 곁에 둔다 (무대 root 에 남아 무대와 함께 치워진다) */
export function placeKeepsake(c: SceneContext, kindOrTag: KeepsakeKind | string | null | undefined, x: number, z: number, y = 0): THREE.Object3D | null {
  const kind: KeepsakeKind | null = kindOrTag === 'robe' || kindOrTag === 'chisel' || kindOrTag === 'camel' ? kindOrTag : keepsakeOf(kindOrTag ?? undefined);
  if (!kind) return null;
  const host = c.stageManager?.stage?.root ?? c.scene;
  if (!host) return null;
  const old = host.getObjectByName('b1_keepsake');
  if (old) old.parent?.remove(old);
  const b = new VoxelBuilder(77, false);
  if (kind === 'robe') {
    b.box(0, 0, 0, 0.9, 0.06, 0.6, 0x6a3a24, { tex: 'wool' });
    b.box(0.1, 0.06, -0.05, 0.6, 0.05, 0.42, 0x8a4a2c, { tex: 'wool' });
    b.box(-0.3, 0.06, 0.18, 0.2, 0.04, 0.2, 0xc0903a);
  } else if (kind === 'chisel') {
    b.box(0, 0, 0, 0.08, 0.06, 0.34, 0x6e4a2e, { tex: 'wood' });
    b.box(0, 0, 0.24, 0.07, 0.04, 0.16, 0x9e9ea6, { tex: 'metal' });
  } else {
    // 롯의 나무 낙타
    b.box(0, 0.12, 0, 0.16, 0.14, 0.3, 0xb58c54, { tex: 'wood' });
    b.box(0, 0.26, -0.02, 0.1, 0.08, 0.12, 0xa07a44, { tex: 'wood' });
    b.box(0, 0.22, 0.17, 0.06, 0.18, 0.06, 0xb58c54, { tex: 'wood' });
    for (const [lx, lz] of [[-0.05, -0.1], [0.05, -0.1], [-0.05, 0.1], [0.05, 0.1]]) b.box(lx, 0, lz, 0.04, 0.12, 0.04, 0x8a6a3a);
  }
  const g = b.build();
  g.name = 'b1_keepsake';
  g.position.set(x, y, z);
  host.add(g);
  return g;
}

/** 7장: 끊어져 땅에 떨어진 타 버린 결박 줄 (시그니처 소품 burned_cords) */
export function dropBurnedCords(c: SceneContext, x: number, y: number, z: number): THREE.Object3D | null {
  const host = c.stageManager?.stage?.root ?? c.scene;
  if (!host) return null;
  const old = host.getObjectByName('b1_burned_cords');
  if (old) old.parent?.remove(old);
  const g = new THREE.Group();
  g.name = 'b1_burned_cords';
  const rope = flat(0x3a2a1c), ash = flat(0x141010), ember = flat(0xd0541c);
  slab(g, rope, -0.18, 0, 0.02, 0.32, 0.04, 0.05).rotation.y = 0.4;
  slab(g, rope, 0.16, 0, -0.04, 0.28, 0.04, 0.05).rotation.y = -0.7;
  slab(g, ash, -0.02, 0, 0.0, 0.08, 0.035, 0.06);
  slab(g, ash, 0.32, 0, 0.06, 0.06, 0.035, 0.05);
  slab(g, ember, -0.34, 0.01, 0.08, 0.04, 0.03, 0.04);
  g.position.set(x, y, z);
  host.add(g);
  return g;
}

/** 11장: 빈 들판에 남은 가죽옷 (에서가 집어 들면 지운다) */
export function dropGarment(c: SceneContext, x: number, z: number): THREE.Object3D | null {
  const host = c.stageManager?.stage?.root ?? c.scene;
  if (!host) return null;
  const old = host.getObjectByName('b1_adam_garment');
  if (old) old.parent?.remove(old);
  const b = new VoxelBuilder(91, false);
  b.box(0, 0, 0, 0.8, 0.07, 0.55, 0x6a4a2a, { tex: 'wool' });
  b.box(0.15, 0.07, 0.05, 0.4, 0.05, 0.3, 0x7e5a34, { tex: 'wool' });
  b.box(-0.28, 0.02, -0.2, 0.18, 0.05, 0.14, 0xb08a4a);
  const g = b.build();
  g.name = 'b1_adam_garment';
  g.position.set(x, 0, z);
  host.add(g);
  return g;
}

/**
 * 니므롯의 짐승 가죽 겉옷 (전승: 아담의 가죽옷 — 야살 7:24-30, 27). 2장 행렬·6장 왕좌·7장 풀무불의 니므롯이 두르고,
 * 11장 「…저 옷」·12장 「니므롯의 옷」 회수가 이 옷을 가리킨다. 몸통(자세를 따라 움직이는 부분)에 붙이고, 두 번 입히지 않는다.
 */
export function wearHideCloak(actor: Actor | undefined): void {
  if (!actor) return;
  const body = (actor as unknown as { body?: THREE.Group }).body ?? actor.root;
  if (body.getObjectByName('b1_hide_cloak')) return;
  const b = new VoxelBuilder(93, false);
  const fur = 0x8a5a2e, dark = 0x4e3018, pale = 0xc8a06a;
  b.box(0, 0.36, -0.25, 0.7, 0.72, 0.08, fur, { tex: 'wool' }); // 등에 늘어진 가죽
  b.box(0, 0.73, -0.02, 0.74, 0.1, 0.46, fur, { tex: 'wool' }); // 어깨를 덮은 목둘레
  b.box(-0.16, 0.5, -0.3, 0.12, 0.1, 0.02, dark); // 얼룩
  b.box(0.18, 0.24, -0.3, 0.14, 0.12, 0.02, dark);
  b.box(0.02, 0.06, -0.3, 0.1, 0.08, 0.02, dark);
  for (const k of [-1, 1]) {
    b.box(k * 0.2, 0.52, 0.18, 0.1, 0.3, 0.04, fur, { tex: 'wool' }); // 가슴 앞으로 늘어뜨린 앞발
    b.box(k * 0.2, 0.35, 0.19, 0.11, 0.06, 0.05, pale); // 발톱 끝
  }
  const g = b.build();
  g.name = 'b1_hide_cloak';
  body.add(g);
}

/**
 * 역광 하늘 카드 (11장 조우): 낮은 기울기에서 인물 뒤에 세우는 세로 판 — 위는 짙은 주황·아래는 붉은 노을, 가운데 낮게 해 원반.
 * 직교 카메라는 땅이 끝나지 않으면 하늘을 못 보므로, 인물 뒤 몇 m 에 이 판을 세워 상반신이 노을·해를 등지게 한다.
 * (x,z) = 판 가운데 바닥, w·h = 크기, sunY = 해 중심 높이, sunR = 해 반지름. 판은 +z(카메라 쪽)를 본다.
 */
export function buildSkyCard(opts: { w?: number; h?: number; sunY?: number; sunR?: number; sunX?: number; colors?: [number, number, number]; sunColor?: number } = {}): THREE.Group {
  const w = opts.w ?? 40, h = opts.h ?? 16, sunY = opts.sunY ?? 1.6, sunR = opts.sunR ?? 1.5, sunX = opts.sunX ?? 0;
  const g = new THREE.Group();
  g.name = 'b1_sky_card';
  const geo = new THREE.PlaneGeometry(w, h, 1, 8);
  geo.translate(0, h / 2 - 1.0, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const cs = opts.colors ?? [0xff7a2a, 0xe0481c, 0x5a1c30];
  const lo = new THREE.Color(cs[0]), mid = new THREE.Color(cs[1]), hi = new THREE.Color(cs[2]), cc = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = Math.min(1, Math.max(0, (pos.getY(i) + 1.0) / h));
    if (t < 0.25) cc.copy(lo).lerp(mid, t / 0.25); else cc.copy(mid).lerp(hi, (t - 0.25) / 0.75);
    col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const card = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false }));
  card.name = 'b1_sky_card_plane';
  g.add(card);
  // 해 원반 (바깥 테 + 밝은 속) — 판보다 조금 앞 (sunR 0 이면 해 없이 노을만)
  if (sunR <= 0) return g;
  const halo = new THREE.Mesh(new THREE.CircleGeometry(sunR * 1.45, 28), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.55, fog: false, depthWrite: false, toneMapped: false }));
  halo.position.set(sunX, sunY, 0.02);
  g.add(halo);
  const sun = new THREE.Mesh(new THREE.CircleGeometry(sunR, 28), new THREE.MeshBasicMaterial({ color: opts.sunColor ?? 0xffe08a, fog: false, toneMapped: false }));
  sun.position.set(sunX, sunY, 0.04);
  sun.name = 'b1_sun_disc';
  g.add(sun);
  // 지평선 띠: 판 아래쪽 먼 능선의 검은 실루엣
  const ridge = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.9), new THREE.MeshBasicMaterial({ color: 0x1a0c0c, fog: false }));
  ridge.position.set(0, -0.55, 0.06);
  g.add(ridge);
  return g;
}

/**
 * 쓰러진 사람의 실루엣 (11장: 엉킴 뒤 땅에 누운 니므롯). buildSilhouette 을 눕힌 것 — 서 있지 않다.
 */
export function buildFallenSilhouette(opts: { crown?: boolean; color?: number } = {}): THREE.Group {
  const g = new THREE.Group();
  const s = buildSilhouette({ crown: opts.crown, color: opts.color });
  s.rotation.x = -Math.PI / 2;
  s.position.y = 0.08;
  g.add(s);
  return g;
}
