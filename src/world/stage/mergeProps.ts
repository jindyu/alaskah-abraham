import { BufferAttribute, Matrix4, Mesh, type BufferGeometry, type Material, type MeshToonMaterial, type Object3D } from 'three';
import { createToonMaterial } from '../render/toon.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface MergeOptions {
  /** 단색 재질(텍스처·발광·투명 없음)은 색을 정점 색으로 구워 하나의 재질로 합친다 (기본 true) */
  bakeFlatColors?: boolean;
  /** 같은 재질을 이 크기(m)의 격자 칸으로 나눠 묶는다. 칸마다 한 번 그린다. 0 이하면 나누지 않는다. */
  cell?: number;
}

export interface MergeResult {
  /** 합치기 전 / 후 메시 수 */
  before: number;
  after: number;
}

/** 마커·애니메이션·특수 메시·이름 말고 다른 사용자 속성이 있는 메시는 합치지 않는다. */
function mergeable(o: Object3D): o is Mesh {
  const mesh = o as Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean };
  if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh) return false;
  if (Array.isArray(mesh.material)) return false;
  const g = mesh.geometry;
  if (!g.getAttribute('position') || g.morphAttributes.position) return false;
  for (let p: Object3D | null = o; p; p = p.parent) {
    for (const k of Object.keys(p.userData)) if (k !== 'name') return false; // marker=1 포함, 코드가 찾는 객체
  }
  return true;
}

function attrSignature(g: BufferGeometry): string {
  let s = g.index ? 'i' : 'n';
  for (const name of Object.keys(g.attributes).sort()) {
    const a = g.attributes[name];
    s += `|${name}:${a.itemSize}:${a.normalized ? 1 : 0}:${a.array.constructor.name}`;
  }
  return s;
}

/** 색 하나뿐인 불투명 툰 재질이면 정점 색으로 대체할 수 있다 */
function isFlat(m: Material): m is MeshToonMaterial {
  const t = m as MeshToonMaterial;
  // keepMaterial: 수면처럼 셰이더가 다른 재질은 공용 정점 색 재질로 바꾸면 효과를 잃는다
  if (!t.isMeshToonMaterial || t.userData.keepMaterial || t.vertexColors || t.map || t.emissiveMap || t.alphaMap || t.normalMap || t.bumpMap) return false;
  return !t.transparent && t.opacity === 1 && t.alphaTest === 0 && t.emissive.getHex() === 0 && t.depthWrite && t.depthTest;
}

/** 월드 변환을 정점에 굽는다. 거울 변환이면 삼각형 감김 방향을 되돌린다. */
function bake(mesh: Mesh, rel: Matrix4): BufferGeometry {
  const g = mesh.geometry.clone();
  g.applyMatrix4(rel);
  if (rel.determinant() < 0) {
    let idx = g.index;
    if (!idx) {
      const n = g.getAttribute('position').count;
      const a = new Uint32Array(n);
      for (let i = 0; i < n; i++) a[i] = i;
      idx = new BufferAttribute(a, 1);
      g.setIndex(idx);
    }
    const arr = idx.array as Uint16Array | Uint32Array;
    for (let i = 0; i + 2 < arr.length; i += 3) {
      const t = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = t;
    }
  }
  return g;
}

/**
 * 로드 때 한 번: 같은 재질·같은 그림자 설정의 정적 소품을 한 메시(격자 칸당)로 합친다.
 * 드로우콜을 줄이는 것이 목적이다 (해 그림자 패스와 등불 그림자 6면이 소품마다 다시 그리므로 효과가 크다).
 * 합친 메시는 root 의 자식으로 들어가고, 월드 변환은 정점에 구워진다.
 * 이 함수만 할당한다(로드 전용). 프레임마다 부르지 않는다.
 */
export function mergeStaticProps(root: Object3D, opts: MergeOptions = {}): MergeResult {
  const cell = opts.cell ?? 0;
  root.updateMatrixWorld(true);
  const inv = new Matrix4().copy(root.matrixWorld).invert();
  const rel = new Matrix4();

  const meshes: Mesh[] = [];
  root.traverse((o) => { if (mergeable(o)) meshes.push(o); });

  const groups = new Map<string, { material: Material; cast: boolean; recv: boolean; geos: BufferGeometry[] }>();
  const matId = new Map<Material, number>();
  const flatMat = new Map<number, MeshToonMaterial>(); // 면 방향(side)별 공용 정점색 재질
  const bakeFlat = opts.bakeFlatColors !== false;
  for (const m of meshes) {
    let mat = m.material as Material;
    const flat = bakeFlat && isFlat(mat);
    let id: number | undefined;
    if (flat) {
      const side = (mat as MeshToonMaterial).side;
      let shared = flatMat.get(side);
      if (!shared) {
        shared = createToonMaterial({ vertexColors: true });
        shared.side = side;
        shared.name = 'merged_flat';
        flatMat.set(side, shared);
      }
      id = -1 - side;
      rel.multiplyMatrices(inv, m.matrixWorld);
      const g0 = bake(m, rel);
      const n = g0.getAttribute('position').count;
      const col = new Float32Array(n * 3);
      const c = (mat as MeshToonMaterial).color;
      for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
      g0.setAttribute('color', new BufferAttribute(col, 3));
      mat = shared;
      addGroup(m, g0, id, mat);
      continue;
    }
    id = matId.get(mat);
    if (id === undefined) { id = matId.size; matId.set(mat, id); }
    rel.multiplyMatrices(inv, m.matrixWorld);
    addGroup(m, bake(m, rel), id, mat);
  }

  function addGroup(m: Mesh, g: BufferGeometry, id: number, mat: Material): void {
    g.computeBoundingBox();
    let cx = 0, cz = 0;
    if (cell > 0) {
      const b = g.boundingBox!;
      cx = Math.floor((b.min.x + b.max.x) * 0.5 / cell);
      cz = Math.floor((b.min.z + b.max.z) * 0.5 / cell);
    }
    const key = `${id}|${m.castShadow ? 1 : 0}${m.receiveShadow ? 1 : 0}|${cx},${cz}|${attrSignature(g)}`;
    let grp = groups.get(key);
    if (!grp) groups.set(key, grp = { material: mat, cast: m.castShadow, recv: m.receiveShadow, geos: [] });
    grp.geos.push(g);
  }

  let after = 0;
  for (const m of meshes) {
    m.removeFromParent();
    m.geometry.dispose();
  }
  for (const grp of groups.values()) {
    const merged = grp.geos.length === 1 ? grp.geos[0] : mergeGeometries(grp.geos, false);
    if (grp.geos.length > 1) for (const g of grp.geos) g.dispose();
    if (!merged) throw new Error('mergeStaticProps: incompatible geometries');
    merged.computeBoundingSphere();
    const mesh = new Mesh(merged, grp.material);
    mesh.name = `merged_${after}`;
    mesh.castShadow = grp.cast;
    mesh.receiveShadow = grp.recv;
    root.add(mesh);
    after++;
  }
  return { before: meshes.length, after };
}
