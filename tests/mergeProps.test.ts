import { BoxGeometry, Group, Mesh, MeshToonMaterial, Object3D, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { mergeStaticProps } from '../src/world/stage/mergeProps.ts';

const NOBAKE = { bakeFlatColors: false };

function tris(root: Object3D): number {
  let n = 0;
  root.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh) n += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3;
  });
  return n;
}
function meshes(root: Object3D): Mesh[] {
  const out: Mesh[] = [];
  root.traverse((o) => { if ((o as Mesh).isMesh) out.push(o as Mesh); });
  return out;
}

function scene() {
  const a = new MeshToonMaterial();
  const b = new MeshToonMaterial();
  const g = new Group();
  const parent = new Group();
  parent.position.set(10, 0, 0);
  g.add(parent);
  for (let i = 0; i < 5; i++) {
    const m = new Mesh(new BoxGeometry(1, 1, 1), i < 3 ? a : b);
    m.position.set(i, 0, 0);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
  }
  const small = new Mesh(new BoxGeometry(1, 1, 1), a);
  small.castShadow = false; // 그림자 설정이 다르면 따로
  small.receiveShadow = true;
  g.add(small);
  const marker = new Object3D();
  marker.name = 'spawn_player';
  marker.userData.marker = 1;
  marker.position.set(3, 0, 4);
  g.add(marker);
  return { g, marker, a, b };
}

describe('mergeStaticProps', () => {
  it('삼각형 수는 그대로, 메시 수는 줄고, 마커는 그대로', () => {
    const { g, marker } = scene();
    const before = tris(g);
    const r = mergeStaticProps(g, NOBAKE);
    expect(tris(g)).toBe(before);
    expect(r.before).toBe(6);
    expect(r.after).toBe(3); // a(그림자), b(그림자), a(그림자 없음)
    expect(meshes(g).length).toBe(3);
    expect(g.children).toContain(marker);
    expect(marker.position.equals(new Vector3(3, 0, 4))).toBe(true);
  });

  it('월드 변환이 정점에 구워진다', () => {
    const { g } = scene();
    mergeStaticProps(g, NOBAKE);
    const m = meshes(g).find((x) => x.castShadow && (x.material as MeshToonMaterial) !== undefined && x.geometry.getAttribute('position').count === 72)!;
    m.geometry.computeBoundingBox();
    // 재질 a 그림자 그룹: 상자 3개 x = 10, 11, 12 (± 0.5)
    expect(m.geometry.boundingBox!.min.x).toBeCloseTo(9.5);
    expect(m.geometry.boundingBox!.max.x).toBeCloseTo(12.5);
    expect(m.position.length()).toBe(0);
  });

  it('그림자 설정 유지', () => {
    const { g } = scene();
    mergeStaticProps(g, NOBAKE);
    expect(meshes(g).filter((m) => m.castShadow).length).toBe(2);
    expect(meshes(g).filter((m) => !m.castShadow).length).toBe(1);
    for (const m of meshes(g)) expect(m.receiveShadow).toBe(true);
  });

  it('사용자 속성이 있는 메시는 합치지 않는다', () => {
    const { g } = scene();
    const keep = new Mesh(new BoxGeometry(), new MeshToonMaterial());
    keep.userData.light = 'lamp';
    g.add(keep);
    mergeStaticProps(g, NOBAKE);
    expect(g.children).toContain(keep);
  });

  it('격자 칸이 다르면 따로 합친다', () => {
    const { g } = scene();
    const far = new Mesh(new BoxGeometry(), (meshes(g)[0].material as MeshToonMaterial));
    far.castShadow = true;
    far.receiveShadow = true;
    far.position.set(500, 0, 0);
    g.add(far);
    expect(mergeStaticProps(g, { cell: 40, bakeFlatColors: false }).after).toBe(4);
  });

  it('거울 변환은 감김을 뒤집어 법선이 밖을 향하게 한다', () => {
    const g = new Group();
    const m = new Mesh(new BoxGeometry(), new MeshToonMaterial());
    m.scale.set(-1, 1, 1);
    g.add(m);
    const other = new Mesh(new BoxGeometry(), m.material);
    other.position.set(3, 0, 0);
    g.add(other);
    mergeStaticProps(g, NOBAKE);
    const geo = meshes(g)[0].geometry;
    const p = geo.getAttribute('position');
    const idx = geo.index!;
    // 첫 삼각형(거울 쪽)의 면 법선(외적)이 저장된 법선 속성과 같은 방향이어야 한다
    const n = geo.getAttribute('normal');
    const a = new Vector3().fromBufferAttribute(p, idx.getX(0));
    const b = new Vector3().fromBufferAttribute(p, idx.getX(1));
    const c = new Vector3().fromBufferAttribute(p, idx.getX(2));
    const face = b.sub(a).cross(c.sub(a)).normalize();
    const stored = new Vector3().fromBufferAttribute(n, idx.getX(0));
    expect(face.dot(stored)).toBeGreaterThan(0.9);
  });

  it('dispose: 합친 지오메트리를 해제할 수 있다', () => {
    const { g } = scene();
    mergeStaticProps(g, NOBAKE);
    for (const m of meshes(g)) {
      const spy = vi.fn();
      m.geometry.addEventListener('dispose', spy);
      m.geometry.dispose();
      expect(spy).toHaveBeenCalledTimes(1);
    }
  });
});

describe('mergeStaticProps 단색 굽기', () => {
  it('단색 재질들을 정점 색으로 구워 한 재질·한 메시로 합친다', () => {
    const { g } = scene();
    const before = tris(g);
    const r = mergeStaticProps(g);
    expect(tris(g)).toBe(before);
    expect(r.after).toBe(2); // 그림자 있음 / 없음
    const m = meshes(g).find((x) => x.castShadow)!;
    expect((m.material as MeshToonMaterial).vertexColors).toBe(true);
    expect(m.geometry.getAttribute('color').count).toBe(m.geometry.getAttribute('position').count);
  });

  it('색이 정점 색으로 옮겨진다', () => {
    const g = new Group();
    const red = new MeshToonMaterial({ color: '#ff0000' });
    const blue = new MeshToonMaterial({ color: '#0000ff' });
    g.add(new Mesh(new BoxGeometry(), red), new Mesh(new BoxGeometry(), blue));
    mergeStaticProps(g);
    const col = meshes(g)[0].geometry.getAttribute('color');
    expect(col.getX(0)).toBeCloseTo(1);
    expect(col.getZ(0)).toBeCloseTo(0);
    expect(col.getZ(col.count - 1)).toBeCloseTo(1);
  });

  it('텍스처·발광·투명 재질은 굽지 않고 따로 둔다', () => {
    const g = new Group();
    const em = new MeshToonMaterial({ emissive: '#ffaa00' });
    const tr = new MeshToonMaterial({ transparent: true, opacity: 0.5 });
    const flat = new MeshToonMaterial();
    for (const m of [em, tr, flat]) { const x = new Mesh(new BoxGeometry(), m); x.castShadow = true; g.add(x); }
    expect(mergeStaticProps(g).after).toBe(3);
  });
});

describe('mergeStaticProps 와 수면', () => {
  it('수면 재질(keepMaterial)은 정점 색 공용 재질로 바뀌지 않는다', async () => {
    const { createWaterMaterial } = await import('../src/world/render/water.ts');
    const water = createWaterMaterial('#557a80');
    const g = new Group();
    for (let i = 0; i < 2; i++) {
      const m = new Mesh(new BoxGeometry(1, 1, 1), i === 0 ? water : new MeshToonMaterial());
      m.position.set(i * 2, 0, 0);
      g.add(m);
    }
    mergeStaticProps(g);
    const mats = meshes(g).map((m) => m.material);
    expect(mats).toContain(water);
  });
});
