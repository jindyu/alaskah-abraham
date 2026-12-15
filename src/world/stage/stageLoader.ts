import {
  ConeGeometry, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, OctahedronGeometry, Quaternion, Vector3,
  type BufferGeometry, type Material, type MeshToonMaterial, type Object3D, type Texture } from 'three';
import { createToonMaterial, toonFromStandard } from '../render/toon.ts';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { heightfieldFromU16 } from '../terrain/heightfield.ts';
import { paletteFromHex } from '../terrain/terrainColor.ts';
import { TerrainGrid } from '../terrain/terrainGrid.ts';
import { scatterInstances, SCATTER_STRIDE, type ScatterKindId } from '../terrain/scatter.ts';
import { createTerrainMaterial, disposeTerrainMaterial } from '../terrain/terrainMaterial.ts';
import { buildTerrainChunks, byteMapFromBuffer, type ByteMap } from '../terrain/terrainMesh.ts';
import { collectMarkers, type Marker } from './markers.ts';
import { mergeStaticProps } from './mergeProps.ts';
import { applyWaterMaterials } from '../render/water.ts';
import { parseStageManifest, type StageManifest } from './stageManifest.ts';

export interface StageStats {
  /** 지형 메시 생성 시간 (ms) */
  terrainMs: number;
  /** 파일 받기 + 파싱 + 생성 전체 (ms) */
  loadMs: number;
  terrainTriangles: number;
  chunks: number;
}

export interface LoadedStage {
  manifest: StageManifest;
  grid: TerrainGrid;
  mask: ByteMap | null;
  /** 지형 + 소품을 담은 뿌리. 장면에 이것만 붙인다. */
  root: Group;
  markers: Marker[];
  stats: StageStats;
  /** 지오메트리·재질·텍스처를 모두 해제한다. 두 번 불러도 안전하다. */
  dispose(): void;
}

export interface StageBuffers {
  height: ArrayBuffer;
  splat: ArrayBuffer | null;
  mask: ArrayBuffer | null;
}

export interface BuildOptions {
  /** 식생 흩뿌리기 켜기 (기본 true). 측정용으로 끌 수 있다. */
  scatter?: boolean;
  /** 같은 재질 소품을 합쳐 드로우콜을 줄인다 (기본 true) */
  merge?: boolean;
  /** 소품에서 이 이름의 노드를 뺀다 (인물 자리표시 상자를 실제 인물로 바꿀 때) */
  dropNodes?: readonly string[];
}

/** 소품 병합 격자 칸 크기 (m): 크면 콜이 적고, 작으면 그림자 컬링이 좋다 */
const MERGE_CELL = 0;

/** 흩뿌리기 종류별 자리표시 지오메트리(낮은 면수)와 색 */
function scatterGeometry(id: ScatterKindId): { geo: BufferGeometry; color: string } {
  if (id === 'tuft') {
    const g = new ConeGeometry(0.18, 0.6, 5, 1, true);
    g.translate(0, 0.3, 0);
    return { geo: g, color: '#8a9a5b' };
  }
  if (id === 'bush') {
    const g = new IcosahedronGeometry(0.6, 0);
    g.scale(1, 0.7, 1);
    g.translate(0, 0.35, 0);
    return { geo: g, color: '#6f8a4a' };
  }
  const g = new OctahedronGeometry(0.15, 0);
  g.scale(1, 0.6, 1);
  g.translate(0, 0.05, 0);
  return { geo: g, color: '#8c7f74' };
}

/** 받아 온 데이터로 무대를 짓는다 (네트워크 없음 — 테스트에서 직접 부른다). */
export function buildStage(
  manifest: StageManifest, buffers: StageBuffers, props: Object3D | null, opts: BuildOptions = {},
): LoadedStage {
  const t0 = performance.now();
  const t = manifest.terrain;
  const [nx, nz] = t.grid;
  const hf = heightfieldFromU16(buffers.height, nx, nz, t.size[0], t.size[1], t.height.min, t.height.max);
  const grid = new TerrainGrid(hf, t.jitter, t.seed);
  const [snx, snz] = t.splatGrid ?? t.grid;
  const splat = buffers.splat ? byteMapFromBuffer(buffers.splat, snx, snz, 'splat') : null;
  const mask = buffers.mask ? byteMapFromBuffer(buffers.mask, nx, nz, 'mask') : null;
  const palette = paletteFromHex(t.palette);
  const chunks = buildTerrainChunks(grid);
  const terrainMs = performance.now() - t0;

  const root = new Group();
  root.name = `stage:${manifest.id}`;
  const terrain = new Group();
  terrain.name = 'terrain';
  const material = createTerrainMaterial(splat, palette, t.size[0], t.size[1]);
  for (const c of chunks) {
    const m = new Mesh(c.geometry, material);
    m.name = `terrain_${c.i0}_${c.j0}`;
    m.castShadow = true;
    m.receiveShadow = true;
    terrain.add(m);
  }
  root.add(terrain);

  const scatterMeshes: InstancedMesh[] = [];
  if (opts.scatter !== false && mask) {
    const group = new Group();
    group.name = 'scatter';
    const mat4 = new Matrix4();
    const quat = new Quaternion();
    const pos = new Vector3();
    const scl = new Vector3();
    const up = new Vector3(0, 1, 0);
    for (const r of scatterInstances(grid, mask, t.seed)) {
      if (r.count === 0) continue;
      const { geo, color } = scatterGeometry(r.id);
      const im = new InstancedMesh(geo, createToonMaterial({ color }), r.count);
      im.name = `scatter_${r.id}`;
      im.castShadow = false;
      im.receiveShadow = true;
      for (let n = 0; n < r.count; n++) {
        const o = n * SCATTER_STRIDE;
        pos.set(r.data[o], r.data[o + 1], r.data[o + 2]);
        quat.setFromAxisAngle(up, r.data[o + 3]);
        scl.setScalar(r.data[o + 4]);
        im.setMatrixAt(n, mat4.compose(pos, quat, scl));
      }
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      group.add(im);
      scatterMeshes.push(im);
    }
    root.add(group);
  }

  let markers: Marker[] = [];
  if (props) {
    if (opts.dropNodes?.length) {
      const drop: Object3D[] = [];
      props.traverse((o) => { if (opts.dropNodes!.includes(o.name)) drop.push(o); });
      for (const o of drop) {
        o.removeFromParent();
        o.traverse((c) => (c as Mesh).geometry?.dispose());
      }
    }
    // glTF 재질(MeshStandardMaterial) → 공용 툰 재질 (D1-2). 같은 원본은 같은 툰 재질로.
    const toon = new Map<Material, MeshToonMaterial>();
    props.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map((m) => toonFromStandard(m, toon))
        : toonFromStandard(mesh.material, toon);
    });
    for (const src of toon.keys()) src.dispose(); // 텍스처는 툰 재질이 이어 쓴다
    applyWaterMaterials(props); // 병합보다 먼저: 수면 재질은 keepMaterial 이라 따로 남는다
    root.add(props);
    if (opts.merge !== false) mergeStaticProps(props, { cell: MERGE_CELL });
    const scan = collectMarkers(props);
    if (scan.errors.length) throw new Error(`stage '${manifest.id}' markers:\n${scan.errors.join('\n')}`);
    markers = scan.markers;
  }

  let disposed = false;
  return {
    manifest, grid, mask, root, markers,
    stats: { terrainMs, loadMs: terrainMs, terrainTriangles: grid.triangleCount, chunks: chunks.length },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      disposeTree(root);
      for (const im of scatterMeshes) im.dispose(); // 인스턴스 행렬 버퍼
      disposeTerrainMaterial(material); // 텍스처가 uniform 에만 있어 disposeTree 가 못 찾는다
    },
  };
}

export interface LoadOptions {
  /** 무대 폴더들의 부모 URL. 기본 './stages/' */
  baseUrl?: string;
  /** 식생 흩뿌리기 (기본 true) */
  scatter?: boolean;
  dropNodes?: readonly string[];
}

/** `<baseUrl><id>/stage.json` 과 딸린 파일을 받아 무대를 짓는다. */
export async function loadStage(id: string, opts: LoadOptions = {}): Promise<LoadedStage> {
  const t0 = performance.now();
  const base = `${opts.baseUrl ?? './stages/'}${id}/`;
  const parsed = parseStageManifest(await fetchJson(`${base}stage.json`));
  if (!parsed.ok) throw new Error(`stage '${id}' stage.json:\n${parsed.errors.join('\n')}`);
  const m = parsed.manifest;
  if (m.id !== id) throw new Error(`stage '${id}': stage.json id is '${m.id}'`);
  const [height, splat, mask, props] = await Promise.all([
    fetchBuffer(`${base}${m.terrain.height.file}`),
    m.terrain.splat ? fetchBuffer(`${base}${m.terrain.splat}`) : Promise.resolve(null),
    m.terrain.mask ? fetchBuffer(`${base}${m.terrain.mask}`) : Promise.resolve(null),
    m.props ? new GLTFLoader().loadAsync(`${base}${m.props}`).then((g) => g.scene) : Promise.resolve(null),
  ]);
  const stage = buildStage(m, { height, splat, mask }, props, { scatter: opts.scatter, dropNodes: opts.dropNodes });
  stage.stats.loadMs = performance.now() - t0;
  return stage;
}

async function fetchJson(url: string): Promise<unknown> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const text = await r.text();
  try {
    return JSON.parse(text);
  } catch {
    // 개발·미리보기 서버는 없는 파일에 index.html 을 돌려준다
    throw new Error(`${url}: not found or not JSON (does the stage exist?)`);
  }
}

async function fetchBuffer(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.arrayBuffer();
}

/** 공유된 지오메트리·재질·텍스처도 한 번씩만 해제한다. */
function disposeTree(root: Object3D): void {
  const geos = new Set<BufferGeometry>();
  const mats = new Set<Material>();
  const texs = new Set<Texture>();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    geos.add(mesh.geometry);
    const mm = mesh.material;
    if (Array.isArray(mm)) for (const x of mm) mats.add(x);
    else mats.add(mm);
  });
  for (const mat of mats) {
    for (const v of Object.values(mat)) {
      // 공용 텍스처(계단 텍스처 등, userData.shared)는 무대가 바뀌어도 남긴다
      if (v && (v as Texture).isTexture && !(v as Texture).userData.shared) texs.add(v as Texture);
    }
  }
  for (const g of geos) g.dispose();
  for (const t of texs) t.dispose();
  for (const m of mats) m.dispose();
}
