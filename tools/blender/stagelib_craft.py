"""손맛 나는 로우폴리 소품 도우미 (Blender 4.0, 헤드리스) — 브엘세바 단계 1-4.

stagelib.py 의 회색 상자 도우미 위에, 같은 모양을 반복하지 않는 소품(천막·돌·울타리·덤불·나무·항아리 …)을
만든다. 원칙: 가장자리를 깎고(bevel), 꼭짓점을 시드 고정 난수로 조금 흔들고, 기울이고, 크기를 달리하고,
재질을 한 가지 색이 아니라 같은 계열 몇 가지로 섞는다. 모든 난수는 random.Random(seed) 만 쓴다(결정성).

한 소품 = bmesh 하나 + 재질 여러 개(면마다 material_index). 함수는 bmesh 에 면을 더하는 `add_*` 와,
bmesh 를 객체로 만드는 `make_obj` 로 나뉜다.
"""
import math
import random

import bmesh
from mathutils import Euler, Matrix, Vector

import stagelib as L


# ---------------------------------------------------------------- 기본

VC = True   # 재질 색을 정점 색으로 굽고 재질은 하나로 (객체 하나 = 프리미티브 하나 → 드로우콜을 아낀다)


def vertex_color_material():
    return L.material("vertex_color", (1.0, 1.0, 1.0))


def make_obj(name, bm, mats, col, loc=(0, 0, 0), rot=(0.0, 0.0, 0.0), keep=False, vc=None):
    """bm 을 객체로. mats = 재질 목록(면의 material_index 가 이 목록을 가리킨다), rot = (x, y, z) 도.
    keep=True 면 사용자 속성 keep=1 을 달아, 게임이 불러올 때 다른 소품과 합치지 않는다(mergeProps 는 속성 있는
    객체를 합치지 않음). 합쳐진 거대한 메시는 등불 그림자 6면·해 그림자에 전부 다시 그려지므로(삼각형 ×8),
    등불에서 멀리 떨어진 삼각형 많은 소품(우리·우물·나무)만 따로 두어 등불 범위 밖에서는 컬링되게 한다."""
    me = L.bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if VC if vc is None else vc:
        # 면마다 재질 색을 정점 색(COLOR_0)으로 옮기고 재질은 흰색 하나. 게임이 단색 재질을 정점 색으로 굽는 것과 같은 결과.
        attr = me.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="CORNER")
        cols = [tuple(m.diffuse_color) for m in mats]
        for poly in me.polygons:
            c = cols[min(poly.material_index, len(cols) - 1)]
            for li in poly.loop_indices:
                attr.data[li].color = c
        me.color_attributes.active_color = attr
        me.color_attributes.render_color_index = list(me.color_attributes).index(attr)
        me.materials.append(vertex_color_material())
        for poly in me.polygons:
            poly.material_index = 0
    else:
        for m in mats:
            me.materials.append(m)
    obj = L.bpy.data.objects.new(name, me)
    obj.location = loc
    obj.rotation_euler = tuple(math.radians(a) for a in rot)
    if keep:
        obj["keep"] = 1
    col.objects.link(obj)
    return obj


def combine(name, objs, keep=True):
    """여러 객체를 하나로 합친다(재질 칸은 같은 재질끼리 하나로). 합친 객체의 이름 = name."""
    objs = list(objs)
    L.bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    L.bpy.context.view_layer.objects.active = objs[0]
    L.bpy.ops.object.join()
    o = L.bpy.context.view_layer.objects.active
    o.name = name
    o.data.name = name
    if keep:
        o["keep"] = 1
    return o


def _new_objects(col, before):
    return sorted((o for o in col.objects if o.name not in before), key=lambda o: o.name)


def _mark(bm, start, mi):
    bm.faces.ensure_lookup_table()
    for f in bm.faces[start:]:
        f.material_index = mi


def _flip_outward(bm, center):
    """면 법선을 center 에서 바깥쪽으로 맞춘다 (한 겹 천·닫힌 덩어리)."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    c = Vector(center)
    out = sum(1 for f in bm.faces if f.normal.dot(f.calc_center_median() - c) > 0)
    if out < len(bm.faces) / 2:
        for f in bm.faces:
            f.normal_flip()


def _xf(loc, rot_deg):
    e = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
    return Matrix.Translation(Vector(loc)) @ e.to_matrix().to_4x4()


# ---------------------------------------------------------------- 덩어리

def add_block(bm, center, size, rot=(0, 0, 0), mi=0, rnd=None, jit=0.0, bevel=0.0, taper=1.0, base=False):
    """깎은 상자 하나. center = 가운데(base=True 면 밑면 가운데), size = (x, y, z), rot = 도.
    jit = 꼭짓점 흔들림(크기 비율), bevel = 모서리 깎기(m), taper = 위쪽 면 축소 비율."""
    start = len(bm.faces)
    verts = bmesh.ops.create_cube(bm, size=1.0)["verts"]
    sx, sy, sz = size
    for v in verts:
        k = taper if v.co.z > 0 else 1.0
        x, y, z = v.co.x * sx * k, v.co.y * sy * k, (v.co.z + (0.5 if base else 0.0)) * sz
        if rnd and jit:
            x += (rnd.random() - 0.5) * jit * sx
            y += (rnd.random() - 0.5) * jit * sy
            z += (rnd.random() - 0.5) * jit * sz
        v.co = Vector((x, y, z))
    _mark(bm, start, mi)
    bmesh.ops.transform(bm, matrix=_xf(center, rot), verts=verts)
    if bevel > 0:
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, offset_type="OFFSET", segments=1, affect="EDGES")


def add_blob(bm, center, radii, rot=(0, 0, 0), mi=0, rnd=None, jit=0.25, subdiv=2):
    """흔들린 타원체 (바위·덤불·양털·잎덩이). 삼각형 80 (subdiv=2), 20 (subdiv=1)."""
    start = len(bm.faces)
    res = bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    verts = res["verts"]
    for v in verts:
        k = 1.0 + ((rnd.random() - 0.5) * jit if rnd else 0.0)
        v.co = Vector((v.co.x * radii[0] * k, v.co.y * radii[1] * k, v.co.z * radii[2] * k))
    _mark(bm, start, mi)
    bmesh.ops.transform(bm, matrix=_xf(center, rot), verts=verts)
    return verts


def add_bar(bm, p0, p1, r0, r1=None, sides=5, mi=0, caps=True, rnd=None, jit=0.0):
    """p0 → p1 사이의 깎인 기둥(끝 반지름 r0 → r1). 막대·말뚝·밧줄·기둥."""
    r1 = r0 if r1 is None else r1
    a, b = Vector(p0), Vector(p1)
    d = (b - a)
    ln = d.length or 1e-6
    z = d / ln
    ref = Vector((0, 0, 1)) if abs(z.z) < 0.95 else Vector((1, 0, 0))
    x = z.cross(ref).normalized()
    y = z.cross(x)
    ring = []
    for p, r in ((a, r0), (b, r1)):
        row = []
        for k in range(sides):
            ang = k / sides * math.tau
            rr = r * (1.0 + ((rnd.random() - 0.5) * jit if rnd else 0.0))
            row.append(bm.verts.new(p + x * math.cos(ang) * rr + y * math.sin(ang) * rr))
        ring.append(row)
    start = len(bm.faces)
    for k in range(sides):
        n = (k + 1) % sides
        bm.faces.new((ring[0][k], ring[0][n], ring[1][n], ring[1][k]))
    if caps:
        bm.faces.new(list(reversed(ring[0])))
        bm.faces.new(ring[1])
    _mark(bm, start, mi)


def add_chain(bm, pts, r, sides=4, mi=0, taper_end=None):
    """점들을 잇는 가는 관 (밧줄·가지·고리). 이음매를 공유해 끊기지 않게 한다."""
    pts = [Vector(p) for p in pts]
    rings = []
    for k, p in enumerate(pts):
        if k == 0:
            t = pts[1] - pts[0]
        elif k == len(pts) - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[k + 1] - pts[k - 1]
        t = t.normalized() if t.length else Vector((0, 0, 1))
        ref = Vector((0, 0, 1)) if abs(t.z) < 0.95 else Vector((1, 0, 0))
        x = t.cross(ref).normalized()
        y = t.cross(x)
        rr = r
        if taper_end is not None:
            rr = r + (taper_end - r) * k / max(1, len(pts) - 1)
        rings.append([bm.verts.new(p + x * math.cos(a / sides * math.tau) * rr + y * math.sin(a / sides * math.tau) * rr)
                      for a in range(sides)])
    start = len(bm.faces)
    for k in range(len(rings) - 1):
        for a in range(sides):
            n = (a + 1) % sides
            bm.faces.new((rings[k][a], rings[k][n], rings[k + 1][n], rings[k + 1][a]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    _mark(bm, start, mi)


def add_lathe(bm, profile, segs=8, loc=(0, 0, 0), mi=0, rnd=None, jit=0.0, rot=(0, 0, 0), squash=(1.0, 1.0)):
    """회전체: profile = [(반지름, 높이), ...] 아래에서 위로. 반지름 0 이면 축 위의 한 점(뚜껑)."""
    rows = []
    for r, z in profile:
        if r <= 1e-6:
            rows.append([bm.verts.new((0, 0, z))])
        else:
            row = []
            for k in range(segs):
                a = k / segs * math.tau
                rr = r * (1.0 + ((rnd.random() - 0.5) * jit if rnd else 0.0))
                row.append(bm.verts.new((math.cos(a) * rr * squash[0], math.sin(a) * rr * squash[1], z)))
            rows.append(row)
    start = len(bm.faces)
    for i in range(len(rows) - 1):
        a, b = rows[i], rows[i + 1]
        for k in range(segs):
            n = (k + 1) % segs
            if len(a) == 1:
                bm.faces.new((a[0], b[n], b[k]))
            elif len(b) == 1:
                bm.faces.new((a[k], a[n], b[0]))
            else:
                bm.faces.new((a[k], a[n], b[n], b[k]))
    _mark(bm, start, mi)
    allv = [v for row in rows for v in row]
    bmesh.ops.transform(bm, matrix=_xf(loc, rot), verts=allv)
    return allv


def add_grid(bm, pts, mi=0):
    """pts[i][j] (Vector 격자) 를 사각형으로 잇는다. 감김은 (i 증가, j 증가) 의 오른손 법선."""
    vs = [[bm.verts.new(p) for p in row] for row in pts]
    start = len(bm.faces)
    for i in range(len(vs) - 1):
        for j in range(len(vs[0]) - 1):
            bm.faces.new((vs[i][j], vs[i + 1][j], vs[i + 1][j + 1], vs[i][j + 1]))
    _mark(bm, start, mi)
    return vs


def thicken(bm, off, mi=None, flip=True):
    """열린 천에 두께: 모든 면을 법선 반대쪽으로 off 만큼 옮긴 복사본을 겹쳐(뒷면) 붙인다. 안쪽 면 재질 = mi."""
    bm.normal_update()
    geom = bmesh.ops.duplicate(bm, geom=bm.faces[:])["geom"]
    vs = [g for g in geom if isinstance(g, bmesh.types.BMVert)]
    bm.normal_update()
    shifts = [(v, v.normal.copy()) for v in vs]
    for v, nrm in shifts:
        v.co = v.co - nrm * off
    fs = [g for g in geom if isinstance(g, bmesh.types.BMFace)]
    if flip:
        for f in fs:
            f.normal_flip()
    if mi is not None:
        for f in fs:
            f.material_index = mi


# ---------------------------------------------------------------- 천막

def _tent_roof(x, xs_poles, L_, ridge, eave, sag):
    """용마루 높이: 기둥 자리에서 솟고 기둥 사이에서 처진다. 끝(L_ 바깥)으로 갈수록 낮아진다."""
    px = sorted(xs_poles)
    if x <= px[0] or x >= px[-1]:
        edge = px[0] if x <= px[0] else px[-1]
        t = min(1.0, abs(x - edge) / max(0.3, L_ - abs(edge)))
        return ridge - (ridge - eave) * 0.42 * (t ** 1.4)
    for a, b in zip(px, px[1:]):
        if a <= x <= b:
            u = (x - (a + b) / 2) / ((b - a) / 2)
            return ridge - sag * (1 - u * u)
    return ridge


def tent(name, length, depth, ridge, eave, loc, mats, col, rot_z=0.0, seed=1, open_front=False,
         lining=False, keep=False):
    """염소 털 천막 (구릉 베두인 천막). 기둥에서 솟고 사이에서 처지는 용마루, 늘어진 처마(밧줄 자리마다 끌려 올라감),
    끝은 낮게 눌린 앞뒤 천, 밧줄·말뚝. mats = dict(a, b, c: 천 줄무늬 세 가지, lining: 안감, rope, wood).
    open_front=True 면 앞(−y)을 열고 처마를 바깥으로 뻗은 차양(+기둥 둘)·옆으로 걷어 묶은 휘장을 단다.
    lining=True 면 안쪽 면(안감, 등불 빛이 받는 따뜻한 색)을 겹쳐 안에서 보이게 한다."""
    rnd = random.Random(seed)
    before = {o.name for o in col.objects}
    Lh, D = length / 2, depth / 2
    npoles = 3 if length >= 8 else 2
    xp = [(-0.62 + 1.24 * k / (npoles - 1)) * Lh for k in range(npoles)]
    ridge_p = [ridge + 0.05 + (rnd.random() - 0.5) * 0.24 for _ in xp]
    sag = 0.30 + 0.08 * rnd.random()
    N = max(10, round(length / 0.62))
    cloth = [mats["a"], mats["b"], mats["c"], mats["lining"], mats["rope"], mats["wood"]]
    bm = bmesh.new()
    cols_x = [-Lh + 2 * Lh * i / N for i in range(N + 1)]
    spacing = length / 5.0
    phase = rnd.random() * math.tau

    def rz(x):
        r = _tent_roof(x, xp, Lh, ridge, eave, sag)
        wsum, dz = 0.0, 0.0
        for p, rp in zip(xp, ridge_p):   # 기둥마다 높이가 조금씩 다르다
            w = max(0.0, 1 - abs(x - p) / (Lh * 0.7))
            dz += (rp - ridge) * w
            wsum += w
        return r + dz / max(1.0, wsum)

    def lip(x):
        # 처마 높이: 밧줄 자리(spacing 마다)에서 끌려 올라가고 사이에서 처진다
        return eave + 0.10 * math.cos((x / spacing) * math.tau + phase) - 0.04

    def profile(x):
        """x 위치의 단면 점 15개: 뒤 바닥 → 뒤 벽 → 뒤 처마 → … → 용마루(인덱스 7) → … → 앞 처마(12) → 앞 벽 → 앞 바닥"""
        rr, ll = rz(x), lip(x)
        ripple = 0.03 * math.sin(x * 2.7 + phase)
        sides = {}
        for side in (+1, -1):
            pts = []
            for t in (0.0, 0.18, 0.38, 0.58, 0.78, 1.0):   # 지붕: 용마루 → 처마 끝, 천이 처진다
                zz = rr + (ll - rr) * t - 0.11 * (rr - ll) * math.sin(math.pi * t) + ripple * (1 - t) * (1 if t else 0)
                pts.append((side * t * (D + 0.18), zz))
            pts.append((side * (D + 0.04), ll * 0.62))      # 벽: 처마 끝에서 안으로 접혀 내려가 땅 밑까지
            pts.append((side * (D - 0.04), -0.12))
            sides[side] = pts
        return list(reversed(sides[+1])) + sides[-1][1:]

    nprof, front_lip_j = 15, 12
    j_hi = front_lip_j if open_front else nprof - 1
    # 천 줄무늬: 폭 2~3 칸, 이웃과 다른 색 (염소 털 띠를 이어 붙인 모양)
    bands, prev = [], -1
    while len(bands) < N:
        m = rnd.choice([k for k in (0, 1, 2) if k != prev])
        bands += [m] * rnd.choice((2, 3, 3))
        prev = m
    vs = []
    for i, x in enumerate(cols_x):
        pr = profile(x)
        top = nprof if i in (0, N) else j_hi + 1
        vs.append([bm.verts.new((x, pr[j][0], pr[j][1])) for j in range(top)])
    for i in range(N):
        for j in range(j_hi):
            f = bm.faces.new((vs[i][j], vs[i + 1][j], vs[i + 1][j + 1], vs[i][j + 1]))
            f.material_index = bands[i]
    # 끝 천: 이음 링 → 한 겹 안으로 눌린 링 → 꼭짓점 (바닥에 끌린 쐐기)
    for end, sx in ((0, -1), (N, +1)):
        ring = vs[end]
        zc = rz(cols_x[end])
        mid = [bm.verts.new((v.co.x + sx * 0.10, v.co.y * 0.82, v.co.z * 0.90 if v.co.z > 0 else v.co.z)) for v in ring]
        apex = bm.verts.new((cols_x[end] + sx * 0.18, 0, zc * 0.52))
        for j in range(len(ring) - 1):
            f = bm.faces.new((ring[j], ring[j + 1], mid[j + 1], mid[j]))
            f.material_index = bands[min(end, N - 1)]
            f = bm.faces.new((mid[j], mid[j + 1], apex))
            f.material_index = 1
        f = bm.faces.new((mid[-1], mid[0], apex))
        f.material_index = 1
    _flip_outward(bm, (0, 0, eave * 0.6))
    if lining:
        thicken(bm, 0.05, mi=3)          # 안감: 안쪽을 보는 따뜻한 색 한 겹
    if open_front:
        _tent_front(bm, Lh, D, eave, lip, rnd)
    ob = make_obj(name, bm, cloth, col, loc, (0, 0, rot_z))

    # 밧줄·말뚝·차양 기둥 (하나의 객체)
    bm2 = bmesh.new()
    nrope = 3 if not open_front else 4
    for side in (+1, -1):
        if open_front and side == -1:
            continue
        for k in range(nrope + 1):
            x = -Lh + length * k / nrope + (rnd.random() - 0.5) * 0.3
            x = max(-Lh * 0.95, min(Lh * 0.95, x))
            top = Vector((x, side * (D + 0.18), lip(x)))
            foot = Vector((x + (rnd.random() - 0.5) * 0.5, side * (D + 1.5 + rnd.random() * 0.8), 0.0))
            mid = (top + foot) / 2
            mid.z -= 0.10
            add_chain(bm2, (top, mid, foot), 0.017, sides=3, mi=0)
            _stake(bm2, foot, rnd, 1)
    for sx in (-1, 1):  # 끝 밧줄
        top = Vector((sx * (Lh + 0.15), 0, rz(sx * Lh) * 0.55))
        foot = Vector((sx * (Lh + 2.4 + rnd.random() * 0.6), (rnd.random() - 0.5) * 0.6, 0.0))
        add_chain(bm2, (top, (top + foot) / 2 - Vector((0, 0, 0.12)), foot), 0.016, sides=4, mi=0)
        _stake(bm2, foot, rnd, 1)
    if open_front:
        for sx in (-0.8, 0.8):
            tip = Vector((sx * Lh, -(D + 2.05), eave + 0.33))
            add_bar(bm2, Vector((tip.x + (rnd.random() - 0.5) * 0.06, tip.y + 0.04, 0.0)), tip, 0.06, 0.045, sides=6, mi=1)
            top = Vector((sx * Lh, -(D + 0.18), lip(sx * Lh)))
            add_chain(bm2, (tip, (tip + top) / 2 - Vector((0, 0, 0.05)), top), 0.013, sides=4, mi=0)
            foot = Vector((tip.x * 1.1, tip.y - 1.3, 0.0))
            add_chain(bm2, (tip, (tip + foot) / 2 - Vector((0, 0, 0.1)), foot), 0.015, sides=4, mi=0)
            _stake(bm2, foot, rnd, 1)
    make_obj(name + "_rig", bm2, [mats["rope"], mats["wood"]], col, loc, (0, 0, rot_z))

    # 기둥 (안에서 보인다): 용마루를 받치는 기울어진 막대 + 가로대, 기둥 사이를 이은 굵은 용마루 막대
    bm3 = bmesh.new()
    for p, rp in zip(xp, ridge_p):
        lean = (rnd.random() - 0.5) * 0.10
        add_bar(bm3, (p + lean, 0.0, 0.0), (p, 0.0, rp - 0.03), 0.055, 0.04, sides=6, mi=0, rnd=rnd, jit=0.08)
        add_block(bm3, (p, 0.0, rp - 0.1), (0.05, 0.5, 0.05), (0, 0, 0), mi=0, bevel=0.01)
    if lining:
        a = Vector((xp[0], 0, ridge_p[0] - 0.08))
        b = Vector((xp[-1], 0, ridge_p[-1] - 0.08))
        add_chain(bm3, (a, Vector(((a.x + b.x) / 2, 0, (a.z + b.z) / 2 - 0.12)), b), 0.03, sides=5, mi=0)
    make_obj(name + "_poles", bm3, [mats["wood"]], col, loc, (0, 0, rot_z))
    return combine(name, _new_objects(col, before), keep=keep)


def _stake(bm, foot, rnd, mi):
    """땅에 비스듬히 박힌 말뚝"""
    d = Vector(((rnd.random() - 0.5) * 0.4, (rnd.random() - 0.5) * 0.4, 1.0)).normalized()
    add_bar(bm, foot - d * 0.12, foot + d * 0.22, 0.028, 0.02, sides=3, mi=mi, caps=True)


def _tent_front(bm, Lh, D, eave, lip, rnd):
    """차양(처마에서 바깥으로 뻗은 천) + 동쪽(오른쪽)으로 걷어 묶은 휘장. 재질: 차양 = 1, 휘장 = 2."""
    xa = Lh * 0.86
    n = 8
    vs = []
    for k in range(n + 1):
        x = -xa + 2 * xa * k / n
        row = []
        for a in (0.0, 0.33, 0.66, 1.0):
            u = x / (Lh * 0.8)
            zz = lip(x) + 0.12 * a + 0.13 * a * a
            zz -= 0.16 * a * max(0.0, 1 - u * u) + 0.025 * math.sin(x * 3.1) * a   # 두 기둥을 잇는 앞단은 가운데가 처진다
            row.append(bm.verts.new((x, -(D + 0.18 + a * 1.9), zz)))
        vs.append(row)
    s0 = len(bm.faces)
    for i in range(n):
        for j in range(3):
            bm.faces.new((vs[i][j], vs[i][j + 1], vs[i + 1][j + 1], vs[i + 1][j]))
    _mark(bm, s0, 1)
    for f in bm.faces[s0:]:
        f.normal_update()
        if f.normal.z < 0:
            f.normal_flip()
    # 걷어 묶은 휘장: 동쪽 끝에 모인다
    x0, x1 = Lh * 0.12, Lh * 0.97
    nu, nv = 8, 6
    tie_h = 0.50
    vg = []
    for iu in range(nu + 1):
        s = iu / nu
        col_ = []
        for iv in range(nv + 1):
            h = iv / nv                       # 0 위 → 1 아래
            top_x = x0 + s * (x1 - x0)
            g = math.exp(-((h - tie_h) / 0.30) ** 2)     # 묶인 높이에서 가장 모인다
            gather = 0.80 * g + 0.30 * h * (1 - g)
            x = top_x + (x1 - top_x) * gather
            z = lip(top_x) * (1 - h) + h * 0.02
            pleat = 0.075 * math.sin(s * math.pi * 5.0 + h * 0.8) * (0.5 + g)
            y = -(D + 0.10) - 0.18 * g * (0.4 + math.sin(s * math.pi)) - pleat
            col_.append(bm.verts.new((x, y, max(z, 0.0))))
        vg.append(col_)
    s1 = len(bm.faces)
    for iu in range(nu):
        for iv in range(nv):
            bm.faces.new((vg[iu][iv], vg[iu][iv + 1], vg[iu + 1][iv + 1], vg[iu + 1][iv]))
    _mark(bm, s1, 2)
    for f in bm.faces[s1:]:
        f.normal_update()
        if f.normal.y > 0:
            f.normal_flip()


# ---------------------------------------------------------------- 깔개

def rug(name, w, d, loc, mats, col, rot_z=0.0, seed=1, pile=0.03):
    """무늬 깔개: 격자 칸마다 재질을 정해(띠·마름모) 한 겹 면으로, 가장자리는 두툼, 끝에 술. 모서리는 조금 일그러진다.
    mats = [바탕, 테두리, 띠(밝음), 마름모, 포인트(어두움), 술]."""
    rnd = random.Random(seed)
    nx, ny = 20, 14
    bm = bmesh.new()
    hw, hd = w / 2, d / 2

    def cell(i, j):
        # 칸 중심의 정규화 좌표 (−1..1)
        u = (i + 0.5) / nx * 2 - 1
        v = (j + 0.5) / ny * 2 - 1
        e = min(i, nx - 1 - i, j, ny - 1 - j)
        if e == 0:
            return 1                   # 테두리
        if e == 1:
            return 2                   # 밝은 띠
        if e == 2:
            return 0
        # 가운데 마름모 셋
        cxs = (-0.55, 0.0, 0.55)
        for k, cx in enumerate(cxs):
            m = abs(u - cx) / 0.30 + abs(v) / (0.62 if k == 1 else 0.42)
            if m < 0.55:
                return 4
            if m < 1.0:
                return 3 if k == 1 else 2
        if abs(abs(v) - 0.80) < 0.05:
            return 2
        return 0

    pts = []
    for i in range(nx + 1):
        col_ = []
        for j in range(ny + 1):
            x = -hw + w * i / nx
            y = -hd + d * j / ny
            edge = i in (0, nx) or j in (0, ny)
            z = pile + (rnd.random() - 0.5) * 0.004 - (0.012 if edge else 0.0)
            if edge:
                x += (rnd.random() - 0.5) * 0.04
                y += (rnd.random() - 0.5) * 0.04
            # 한쪽 귀퉁이는 조금 접혀 올라온다
            if i > nx - 3 and j < 3:
                z += 0.018 * (i - (nx - 3)) * (3 - j) / 3
            col_.append(Vector((x, y, z)))
        pts.append(col_)
    vs = [[bm.verts.new(p) for p in r] for r in pts]
    for i in range(nx):
        for j in range(ny):
            f = bm.faces.new((vs[i][j], vs[i + 1][j], vs[i + 1][j + 1], vs[i][j + 1]))
            f.material_index = cell(i, j)
    # 옆면(두께) — 가장자리를 땅까지
    ring = [(i, 0) for i in range(nx)] + [(nx, j) for j in range(ny)] + [(i, ny) for i in range(nx, 0, -1)] + [(0, j) for j in range(ny, 0, -1)]
    gv = {}
    for (i, j) in ring:
        p = vs[i][j].co
        gv[(i, j)] = bm.verts.new((p.x, p.y, 0.0))
    for k in range(len(ring)):
        a, b = ring[k], ring[(k + 1) % len(ring)]
        f = bm.faces.new((vs[a[0]][a[1]], gv[a], gv[b], vs[b[0]][b[1]]))
        f.material_index = 1
    _flip_outward(bm, (0, 0, -1.0))
    # 술: 짧은 쪽(±x) 끝의 작은 다발
    n_fr = 18
    for sx in (-1, 1):
        for k in range(n_fr):
            y = -hd + d * (k + 0.5) / n_fr + (rnd.random() - 0.5) * 0.03
            x0 = sx * (hw + 0.01)
            x1 = sx * (hw + 0.09 + rnd.random() * 0.04)
            a = Vector((x0, y - 0.012, 0.008))
            b = Vector((x0, y + 0.012, 0.008))
            c = Vector((x1, y + 0.004, 0.0))
            f = bm.faces.new((bm.verts.new(a), bm.verts.new(b), bm.verts.new(c)))
            f.material_index = 5
            f.normal_update()
            if f.normal.z < 0:
                f.normal_flip()
    return make_obj(name, bm, mats, col, loc, (0, 0, rot_z))


# ---------------------------------------------------------------- 그릇·항아리

JAR_PROFILE = [(0.0, 0.0), (0.10, 0.0), (0.17, 0.05), (0.23, 0.22), (0.22, 0.40), (0.15, 0.52),
               (0.085, 0.60), (0.085, 0.68), (0.115, 0.71), (0.095, 0.715), (0.0, 0.70)]


def jar(name, loc, mats, col, scale=1.0, seed=1, rot=(0, 0, 0), profile=None, handles=True, segs=7):
    """항아리/물동이: 배가 불룩하고 목이 좁은 회전체 + 손잡이 둘. mats = [몸, 띠]. 높이 ≈ 0.7·scale."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    prof = [(r * scale, z * scale) for r, z in (profile or JAR_PROFILE)]
    add_lathe(bm, prof, segs=segs, mi=0, rnd=rnd, jit=0.03)
    # 어깨의 띠
    if handles:
        for sgn in (-1, 1):
            a = Vector((sgn * 0.085 * scale, 0, 0.64 * scale))
            b = Vector((sgn * 0.20 * scale, 0, 0.55 * scale))
            m = Vector((sgn * 0.20 * scale, 0, 0.60 * scale))
            add_chain(bm, (a, m, b), 0.018 * scale, sides=4, mi=0)
    return make_obj(name, bm, mats, col, loc, rot)


def bowl(name, loc, r, h, mat, col, seed=1, segs=9):
    rnd = random.Random(seed)
    bm = bmesh.new()
    add_lathe(bm, [(0.0, 0.0), (r * 0.45, 0.0), (r * 0.8, h * 0.4), (r, h), (r * 0.9, h), (r * 0.72, h * 0.45), (r * 0.40, h * 0.12), (0.0, h * 0.12)],
              segs=segs, mi=0, rnd=rnd, jit=0.04)
    return make_obj(name, bm, [mat], col, loc)


def oil_lamp(name, loc, mats, col, seed=1):
    """작은 점토 기름등잔: 납작한 몸통 + 주둥이 + 손잡이 고리, 위에 불꽃(발광 재질 mats[1])."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    add_lathe(bm, [(0.0, 0.0), (0.04, 0.0), (0.09, 0.03), (0.095, 0.05), (0.05, 0.068), (0.0, 0.06)], segs=8, mi=0, rnd=rnd, jit=0.04)
    # 주둥이 (심지가 나오는 곳)
    add_bar(bm, (0.07, 0, 0.05), (0.15, 0, 0.065), 0.028, 0.02, sides=5, mi=0)
    add_chain(bm, (Vector((-0.07, 0, 0.055)), Vector((-0.14, 0, 0.075)), Vector((-0.09, 0, 0.035))), 0.012, sides=4, mi=0)
    o = make_obj(name, bm, [mats[0]], col, loc)
    # 불꽃
    bm2 = bmesh.new()
    add_lathe(bm2, [(0.0, 0.0), (0.028, 0.012), (0.036, 0.05), (0.022, 0.095), (0.0, 0.15)], segs=6, mi=0)
    make_obj(name + "_flame", bm2, [mats[1]], col, (loc[0] + 0.15, loc[1], loc[2] + 0.06), vc=False)
    return o


# ---------------------------------------------------------------- 낮은 상·방석

def low_table(name, loc, mats, col, rot_z=0.0, seed=1, size=(0.9, 0.55, 0.32)):
    """낮은 나무 상: 조금 울퉁불퉁한 상판, 바깥으로 벌어진 다리 넷, 아래 가로대. mats = [나무, 짙은 나무]."""
    rnd = random.Random(seed)
    w, d, h = size
    bm = bmesh.new()
    add_block(bm, (0, 0, h - 0.03), (w, d, 0.06), (0, 0, 0), mi=0, rnd=rnd, jit=0.05, bevel=0.012, base=False)
    for sx in (-1, 1):
        for sy in (-1, 1):
            top = Vector((sx * (w / 2 - 0.07), sy * (d / 2 - 0.06), h - 0.05))
            foot = Vector((sx * (w / 2 - 0.02 + (rnd.random() - 0.5) * 0.03), sy * (d / 2 + 0.01), 0.0))
            add_bar(bm, foot, top, 0.028, 0.022, sides=5, mi=1, rnd=rnd, jit=0.1)
    for sy in (-1, 1):
        add_bar(bm, (-w / 2 + 0.05, sy * (d / 2 - 0.02), 0.11), (w / 2 - 0.05, sy * (d / 2 - 0.02), 0.11), 0.014, sides=4, mi=1)
    return make_obj(name, bm, mats, col, loc, (0, 0, rot_z))


def cushion(name, loc, size, mats, col, rot_z=0.0, seed=1):
    """부드러운 방석/베개: 모서리가 둥글게 눌린 덩어리 + 끝 매듭 (삼각형 ≈ 120). mats = [천, 끈]."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    verts = add_blob(bm, (0, 0, size[2] / 2), (size[0] / 2, size[1] / 2, size[2] / 2), mi=0, rnd=rnd, jit=0.12, subdiv=2)
    for v in verts:
        # 상자 쪽으로 부풀려 방석 모양
        v.co.x *= 1.12
        v.co.y *= 1.12
    return make_obj(name, bm, mats, col, loc, (0, 0, rot_z))


def bedroll(name, loc, length, r, mats, col, rot_z=0.0, seed=1):
    """말아 둔 잠자리 깔개: 약간 불룩한 8각 통 + 끈 두 가닥 + 끝의 말린 소용돌이. mats = [천, 끈]."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    prof = [(0.0, 0.0), (r * 0.92, 0.0), (r, length * 0.1), (r * 1.04, length * 0.5), (r, length * 0.9), (r * 0.92, length), (0.0, length)]
    add_lathe(bm, prof, segs=8, mi=0, rnd=rnd, jit=0.05, rot=(0, 90, 0), loc=(-length / 2, 0, r))
    for f_ in (0.25, 0.75):
        add_lathe(bm, [(r * 1.07, -0.015), (r * 1.1, 0.0), (r * 1.1, 0.03), (r * 1.07, 0.045)], segs=8, mi=1,
                  rot=(0, 90, 0), loc=(-length / 2 + length * f_, 0, r))
    return make_obj(name, bm, mats, col, loc, (0, 0, rot_z))


def sack(name, loc, r, mats, col, seed=1, rot_z=0.0):
    """곡식 자루: 아래가 퍼지고 위를 묶은 모양. mats = [천, 끈]."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    add_lathe(bm, [(0.0, 0.0), (r * 0.8, 0.0), (r, r * 0.45), (r * 0.9, r * 1.1), (r * 0.55, r * 1.6), (r * 0.18, r * 1.95), (r * 0.30, r * 2.2), (0.0, r * 2.15)],
              segs=7, mi=0, rnd=rnd, jit=0.08)
    return make_obj(name, bm, mats, col, loc, (0, 0, rot_z))


# ---------------------------------------------------------------- 돌·우물

def well(name, loc, mats, col, seed=3, r_out=1.2, r_in=0.72, courses=3):
    """우물: 깎은 돌을 어긋나게 쌓은 둥근 테두리(층마다 어긋남·크기 제각각) + 안쪽 어두운 물 + 바닥 둘레 돌 + 나무 틀
    (갈라진 두 기둥, 가로대, 도르래, 밧줄과 두레박). mats = [돌A, 돌B, 돌C, 나무, 밧줄, 물, 흙].
    구도에서 위쪽 한 층은 일부러 비어(무너진 돌) 있다."""
    rnd = random.Random(seed)
    before = {o.name for o in col.objects}
    bm = bmesh.new()
    h0 = 0.28
    for c in range(courses):
        n = 11 - c
        off = (c % 2) * 0.5 / n * math.tau + rnd.random() * 0.2
        for k in range(n):
            if c == courses - 1 and k in (3, 4):
                continue    # 맨 윗층 돌이 빠진 자리
            a0 = off + k / n * math.tau
            span = math.tau / n
            a = a0 + span / 2 + (rnd.random() - 0.5) * 0.06
            rm = (r_out + r_in) / 2 + (rnd.random() - 0.5) * 0.05
            wdt = (r_out - r_in) * (0.95 + rnd.random() * 0.25)
            arc = rm * span * (0.98 + rnd.random() * 0.1)
            hh = h0 * (0.85 + rnd.random() * 0.35)
            add_block(bm, (math.cos(a) * rm, math.sin(a) * rm, c * h0 * 0.92 - 0.04 + (rnd.random() - 0.5) * 0.03),
                      (arc, wdt, hh), (rnd.random() * 4 - 2, rnd.random() * 4 - 2, math.degrees(a) + 90 + rnd.random() * 6 - 3),
                      mi=rnd.randrange(3), rnd=rnd, jit=0.16, bevel=0.045, taper=0.94)
    # 흩어진 돌 (바닥 둘레)
    for k in range(9):
        a = rnd.random() * math.tau
        rr = r_out + 0.25 + rnd.random() * 0.8
        s = 0.16 + rnd.random() * 0.2
        add_block(bm, (math.cos(a) * rr, math.sin(a) * rr, -0.03), (s * 1.3, s, s * 0.6), (0, 0, rnd.random() * 360),
                  mi=rnd.randrange(3), rnd=rnd, jit=0.22, bevel=0.03)
    make_obj(name + "_stones", bm, mats[0:3], col, loc)

    bm2 = bmesh.new()
    n = 14
    pool = [bm2.verts.new((math.cos(k / n * math.tau) * (r_in + 0.03), math.sin(k / n * math.tau) * (r_in + 0.03), 0.34)) for k in range(n)]
    c = bm2.verts.new((0, 0, 0.30))
    for k in range(n):
        f = bm2.faces.new((pool[k], pool[(k + 1) % n], c))
        f.normal_update()
        if f.normal.z < 0:
            f.normal_flip()
    make_obj(name + "_pool", bm2, [mats[5]], col, loc)

    # 나무 틀
    bm3 = bmesh.new()
    for sgn in (-1, 1):
        base = Vector((sgn * (r_out + 0.05), 0.0, 0.1))
        top = Vector((sgn * (r_out - 0.05 + (rnd.random() - 0.5) * 0.06), (rnd.random() - 0.5) * 0.08, 2.05 + rnd.random() * 0.1))
        add_chain(bm3, (base, (base + top) / 2 + Vector((0.02 * sgn, 0.03, 0)), top), 0.065, sides=5, mi=0, taper_end=0.05)
        # 갈라진 끝 (Y 자)
        add_bar(bm3, top - Vector((0, 0, 0.12)), top + Vector((-0.07, -0.05, 0.14)), 0.035, 0.028, sides=4, mi=0)
        add_bar(bm3, top - Vector((0, 0, 0.12)), top + Vector((0.07, 0.06, 0.12)), 0.035, 0.028, sides=4, mi=0)
        # 버팀 (바깥쪽 비스듬한 막대)
        add_bar(bm3, base + Vector((sgn * 0.55, 0.0, 0.0)), base + Vector((0, 0, 1.2)), 0.04, 0.035, sides=4, mi=0)
    beam_a = Vector((-(r_out + 0.1), 0.0, 2.08))
    beam_b = Vector(((r_out + 0.12), 0.02, 2.12))
    add_chain(bm3, (beam_a, (beam_a + beam_b) / 2 + Vector((0, 0.01, -0.01)), beam_b), 0.055, sides=6, mi=0)
    # 도르래
    add_lathe(bm3, [(0.0, -0.04), (0.1, -0.04), (0.12, 0), (0.1, 0.04), (0.0, 0.04)], segs=8, mi=0, loc=(0.0, 0.0, 1.98), rot=(90, 0, 0))
    make_obj(name + "_frame", bm3, [mats[3]], col, loc)

    bm4 = bmesh.new()
    # 밧줄: 도르래 → 두레박 (한쪽은 테두리 위로 늘어짐)
    add_chain(bm4, (Vector((0.0, 0.0, 1.95)), Vector((0.01, -0.02, 1.4)), Vector((0.02, 0.0, 0.95))), 0.018, sides=4, mi=0)
    add_chain(bm4, (Vector((0.0, 0.0, 1.95)), Vector((0.5, 0.1, 1.6)), Vector((0.9, 0.25, 0.9)), Vector((1.0, 0.5, 0.45)), Vector((1.35, 0.7, 0.32))), 0.017, sides=4, mi=0)
    # 두레박 (아래로 좁아지는 통)
    add_lathe(bm4, [(0.0, 0.0), (0.09, 0.0), (0.12, 0.05), (0.14, 0.2), (0.12, 0.21), (0.0, 0.14)], segs=8, mi=1, loc=(0.02, 0.0, 0.78), rnd=rnd, jit=0.04)
    add_chain(bm4, (Vector((-0.12, 0.0, 0.98)), Vector((0.02, 0.0, 1.06)), Vector((0.16, 0.0, 0.98))), 0.012, sides=4, mi=0)
    make_obj(name + "_rope", bm4, [mats[4], mats[3]], col, loc)
    return combine(name, _new_objects(col, before), keep=True)


def trough(name, loc, mats, col, rot_z=0.0, seed=1, size=(2.2, 0.7)):
    """돌 물통: 속을 파낸 긴 돌 (옆면 + 안쪽 + 모서리 이 빠짐). mats = [돌A, 돌B, 물]."""
    rnd = random.Random(seed)
    w, d = size
    bm = bmesh.new()
    t = 0.12
    add_block(bm, (0, -d / 2 + t / 2, 0), (w, t, 0.42), mi=0, rnd=rnd, jit=0.06, bevel=0.03, base=True)
    add_block(bm, (0, d / 2 - t / 2, 0), (w, t, 0.42), mi=1, rnd=rnd, jit=0.06, bevel=0.03, base=True)
    for sx in (-1, 1):
        add_block(bm, (sx * (w / 2 - t / 2), 0, 0), (t, d, 0.45), mi=0, rnd=rnd, jit=0.06, bevel=0.03, base=True)
    add_block(bm, (0, 0, 0), (w - 0.1, d - 0.1, 0.12), mi=1, rnd=rnd, jit=0.04, base=True)
    make_obj(name, bm, mats[:2], col, loc, (0, 0, rot_z))
    bm2 = bmesh.new()
    a = [bm2.verts.new(p) for p in ((-w / 2 + t, -d / 2 + t, 0.30), (w / 2 - t, -d / 2 + t, 0.30), (w / 2 - t, d / 2 - t, 0.30), (-w / 2 + t, d / 2 - t, 0.30))]
    bm2.faces.new(a)
    _flip_up(bm2)
    make_obj(name + "_water", bm2, [mats[2]], col, loc, (0, 0, rot_z))


def _flip_up(bm):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()


# ---------------------------------------------------------------- 울타리

def wattle_pen(name, center, radius, mats, col, gate=(3.0, 4.2), seed=7, n=30, height=1.15, ground=None):
    """양 우리: 들쭉날쭉한 말뚝 + 가로로 엮은 가지 다발(앞·뒤로 번갈아 엮은 모양) + 입구 쪽 높은 두 기둥과 눕힌 막대.
    mats = [나무, 짙은 나무, 가지(밝음), 돌]. gate = 열어 둘 각도 범위 (라디안, 작은 값 → 큰 값). ground(x,y) → 땅 높이."""
    rnd = random.Random(seed)
    cx, cy = center
    g0, g1 = gate
    bm = bmesh.new()
    gz = ground or (lambda x, y: 0.0)
    posts = []
    for k in range(n):
        a = k / n * math.tau + (rnd.random() - 0.5) * 0.05
        if g0 < a < g1:
            continue
        rr = radius + (rnd.random() - 0.5) * 0.5
        x, y = cx + math.cos(a) * rr, cy + math.sin(a) * rr
        posts.append((a, x, y, gz(x, y)))
    for k, (a, x, y, z) in enumerate(posts):
        h = height * (0.82 + rnd.random() * 0.38)
        lean = (rnd.random() - 0.5) * 0.14
        top = Vector((x + lean, y + (rnd.random() - 0.5) * 0.1, z + h))
        add_bar(bm, Vector((x, y, z - 0.1)), top, 0.07 + rnd.random() * 0.03, 0.055, sides=5, mi=rnd.randrange(2), rnd=rnd, jit=0.12)
        # 비스듬히 잘린 끝
        add_bar(bm, top, top + Vector((0.01, 0, 0.05)), 0.04, 0.012, sides=5, mi=1, caps=True)
    # 가로 엮음: 이웃한 말뚝 사이에 가지 세 줄, 앞뒤로 엇갈려 처진다
    for row, zf in enumerate((0.30, 0.58, 0.84)):
        for k in range(len(posts)):
            a0, x0, y0, z0 = posts[k]
            a1, x1, y1, z1 = posts[(k + 1) % len(posts)]
            if abs(((a1 - a0) + math.pi) % math.tau - math.pi) > math.tau / n * 2.2:
                continue
            h0 = height * zf * (0.85 + rnd.random() * 0.2)
            pts = []
            for s in range(3):
                t = s / 2
                px, py = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
                # 중심에서 바깥/안쪽으로 번갈아 (엮은 모양)
                radial = Vector((px - cx, py - cy, 0)).normalized()
                wob = 0.055 * (1 if (s + row + k) % 2 == 0 else -1) * math.sin(math.pi * t) if s == 1 else 0.0
                pts.append(Vector((px, py, gz(px, py) + h0 - 0.05 * math.sin(math.pi * t))) + radial * wob)
            add_chain(bm, pts, 0.03 + 0.008 * rnd.random(), sides=3, mi=2)
    # 입구 기둥 둘 + 빗장
    for ang in (g0 - 0.06, g1 + 0.06):
        x, y = cx + math.cos(ang) * radius, cy + math.sin(ang) * radius
        z = gz(x, y)
        top = Vector((x + 0.05, y - 0.04, z + height * 1.55))
        add_bar(bm, Vector((x, y, z - 0.1)), top, 0.1, 0.08, sides=6, mi=1, rnd=rnd, jit=0.1)
        add_bar(bm, top, top + Vector((0, 0, 0.1)), 0.07, 0.03, sides=6, mi=0)
    # 눕힌 빗장 한 개 (입구 옆에 기대어 놓음)
    ga = (g0 + g1) / 2
    gx, gy = cx + math.cos(ga) * (radius + 0.8), cy + math.sin(ga) * (radius + 0.8)
    add_bar(bm, Vector((gx - 0.8, gy - 1.1, gz(gx, gy) + 0.06)), Vector((gx + 0.9, gy + 1.0, gz(gx, gy) + 0.08)), 0.05, 0.04, sides=5, mi=0)
    # 밑동에 쌓인 돌과 가시덤불 한 줌
    for k in range(10):
        a = rnd.random() * math.tau
        if g0 - 0.15 < a < g1 + 0.15:
            continue
        rr = radius + 0.35 + rnd.random() * 0.4
        x, y = cx + math.cos(a) * rr, cy + math.sin(a) * rr
        s = 0.14 + rnd.random() * 0.18
        add_block(bm, (x, y, gz(x, y) - 0.04), (s * 1.4, s, s * 0.7), (0, 0, rnd.random() * 360), mi=3, rnd=rnd, jit=0.25, bevel=0.03)
    return make_obj(name, bm, mats, col, (0, 0, 0))


def sheep(name, loc, mats, col, rot_z=0.0, seed=1, scale=1.0):
    """로우폴리 양: 털뭉치 몸 + 어두운 얼굴·다리·귀. mats = [털, 얼굴/다리]. 길이 ≈ 0.9 m."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    s = scale
    add_blob(bm, (0, 0, 0.52 * s), (0.42 * s, 0.26 * s, 0.27 * s), mi=0, rnd=rnd, jit=0.22)
    add_blob(bm, (-0.05 * s, 0.0, 0.64 * s), (0.28 * s, 0.22 * s, 0.17 * s), mi=0, rnd=rnd, jit=0.22, subdiv=1)
    add_block(bm, (0.50 * s, 0, 0.58 * s), (0.2 * s, 0.14 * s, 0.17 * s), (0, 12, 0), mi=1, rnd=rnd, jit=0.1, bevel=0.02, taper=0.85)
    for sy in (-1, 1):
        add_block(bm, (0.48 * s, sy * 0.095 * s, 0.67 * s), (0.04 * s, 0.1 * s, 0.03 * s), (0, 0, sy * 20), mi=1)
    for sx, sy in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
        top = Vector((sx * 0.25 * s, sy * 0.12 * s, 0.34 * s))
        add_bar(bm, Vector((top.x + (rnd.random() - 0.5) * 0.03, top.y, 0.0)), top, 0.032 * s, 0.026 * s, sides=4, mi=1)
    add_blob(bm, (-0.43 * s, 0, 0.55 * s), (0.08 * s, 0.07 * s, 0.07 * s), mi=0, rnd=rnd, jit=0.2, subdiv=1)
    return make_obj(name, bm, mats, col, loc, (0, 0, rot_z))


# ---------------------------------------------------------------- 식물

def bush(name, loc, mats, col, size=1.0, seed=1, n=4):
    """마른 덤불: 낮은 속덩이 하나 + 바깥으로 휘어 뻗은 가지 여럿, 가지 끝마다 납작한 잎 뭉치. mats = [잎A, 잎B, 가지].
    둥근 덩어리(바위처럼 보임) 대신 들쭉날쭉한 실루엣."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    add_blob(bm, (0, 0, 0.14 * size), (0.32 * size, 0.32 * size, 0.2 * size), mi=2, rnd=rnd, jit=0.3, subdiv=1)
    for k in range(5 + n):
        a = k / (5 + n) * math.tau + rnd.random() * 0.5
        ln = (0.55 + rnd.random() * 0.5) * size
        up = (0.35 + rnd.random() * 0.45) * size
        p0 = Vector((math.cos(a) * 0.08 * size, math.sin(a) * 0.08 * size, 0.08 * size))
        p1 = p0 + Vector((math.cos(a) * ln * 0.55, math.sin(a) * ln * 0.55, up * 0.8))
        p2 = p0 + Vector((math.cos(a + 0.2) * ln, math.sin(a + 0.2) * ln, up))
        add_chain(bm, (p0, p1, p2), 0.016 * size, sides=3, mi=2, taper_end=0.008 * size)
        r = (0.16 + rnd.random() * 0.1) * size
        add_blob(bm, p2 + Vector((0, 0, 0.02)), (r * 1.4, r * 1.2, r * 0.7), (0, 0, rnd.random() * 360), mi=k % 2, rnd=rnd, jit=0.4, subdiv=1)
    return make_obj(name, bm, mats, col, loc, (0, 0, rnd.random() * 360))


def tamarisk(name, loc, mats, col, seed=4, height=6.5, spread=4.2):
    """능수 위성류(에셀 나무) — 아브라함이 브엘세바에 심은 나무: 굽은 굵은 줄기, 갈래 가지, 가지 끝의 납작한 잎 덩이.
    mats = [줄기, 잎A, 잎B, 잎C]. 구도의 실루엣용 큰 나무."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    h = height
    trunk = [Vector((0, 0, -0.2)), Vector((0.25, 0.1, h * 0.25)), Vector((-0.1, 0.25, h * 0.5)), Vector((0.2, 0.05, h * 0.72))]
    add_chain(bm, trunk, 0.34, sides=6, mi=0, taper_end=0.16)
    tips = []
    for k in range(5):
        a = k / 5 * math.tau + rnd.random() * 0.6
        start = trunk[2 + (k % 2)] if k > 1 else trunk[1]
        lenh = spread * (0.6 + rnd.random() * 0.5)
        mid = start + Vector((math.cos(a) * lenh * 0.45, math.sin(a) * lenh * 0.45, h * 0.12))
        end = start + Vector((math.cos(a) * lenh, math.sin(a) * lenh, h * (0.08 + rnd.random() * 0.12)))
        add_chain(bm, (start, mid, end), 0.12, sides=5, mi=0, taper_end=0.05)
        tips.append((end, a))
    tips.append((trunk[-1] + Vector((0, 0, 0.5)), 0.0))
    for end, a in tips:
        for j in range(2):
            o = Vector(((rnd.random() - 0.5) * 2.6, (rnd.random() - 0.5) * 2.6, rnd.random() * 0.5))
            rad = 0.8 + rnd.random() * 0.7
            add_blob(bm, end + o, (rad * 1.5, rad * 1.3, rad * 0.40), (0, 0, rnd.random() * 360), mi=1 + (j + int(a * 3)) % (len(mats) - 1), rnd=rnd, jit=0.3)
    return make_obj(name, bm, mats, col, loc, (0, 0, rnd.random() * 360), keep=True)


def campfire(name, loc, mats, col, seed=2):
    """모닥불: 둘레 돌, 엇갈려 놓은 장작, 불꽃 셋(발광). mats = [돌A, 돌B, 장작, 숯, 불꽃(발광)]."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    n = 7
    for k in range(n):
        a = k / n * math.tau + rnd.random() * 0.2
        rr = 0.62 + rnd.random() * 0.12
        s = 0.17 + rnd.random() * 0.12
        add_block(bm, (math.cos(a) * rr, math.sin(a) * rr, -0.04), (s * 1.3, s, s * 0.9), (rnd.random() * 10, rnd.random() * 10, rnd.random() * 360),
                  mi=k % 2, rnd=rnd, jit=0.25, bevel=0.035)
    for k in range(5):
        a = k / 5 * math.tau + rnd.random() * 0.4
        p0 = Vector((math.cos(a) * 0.45, math.sin(a) * 0.45, 0.04))
        p1 = Vector((-math.cos(a) * 0.1, -math.sin(a) * 0.1, 0.28 + rnd.random() * 0.1))
        add_bar(bm, p0, p1, 0.05, 0.04, sides=5, mi=2, rnd=rnd, jit=0.1)
    add_blob(bm, (0, 0, 0.04), (0.35, 0.35, 0.06), mi=3, rnd=rnd, jit=0.2)
    make_obj(name, bm, mats[:4], col, loc)
    bm2 = bmesh.new()
    for k, (dx, dy, hh, rr) in enumerate(((0.0, 0.0, 0.62, 0.19), (0.15, 0.06, 0.42, 0.12), (-0.13, -0.08, 0.38, 0.11))):
        add_lathe(bm2, [(0.0, 0.2), (rr, 0.24), (rr * 0.85, 0.2 + hh * 0.35), (rr * 0.4, 0.2 + hh * 0.7), (0.0, 0.2 + hh)], segs=6, mi=0, loc=(dx, dy, 0))
    make_obj(name + "_flame", bm2, [mats[4]], col, loc, vc=False)


def stone_pile(name, loc, mats, col, n=6, spread=0.8, seed=1, size=0.35):
    """돌 무더기 / 길가 돌. mats = [돌A, 돌B, 돌C]."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    for k in range(n):
        a = rnd.random() * math.tau
        r = rnd.random() * spread
        s = size * (0.5 + rnd.random() * 0.8)
        add_block(bm, (math.cos(a) * r, math.sin(a) * r, 0.0), (s * 1.3, s, s * 0.7), (rnd.random() * 12 - 6, rnd.random() * 12 - 6, rnd.random() * 360),
                  mi=rnd.randrange(3), rnd=rnd, jit=0.3, bevel=s * 0.15, base=True)
    return make_obj(name, bm, mats, col, loc)


def camel(name, loc, mats, col, rot_z=0.0, seed=1, scale=1.0):
    """엎드려 쉬는 낙타(실루엣용): 몸통·혹, 굽은 긴 목, 작은 머리, 접은 다리, 꼬리. mats = [털, 어두운 털]. 길이 ≈ 2.4 m."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    s = scale
    add_blob(bm, (0, 0, 0.62 * s), (0.95 * s, 0.42 * s, 0.40 * s), mi=0, rnd=rnd, jit=0.12)
    add_blob(bm, (-0.15 * s, 0, 1.02 * s), (0.32 * s, 0.26 * s, 0.30 * s), mi=0, rnd=rnd, jit=0.15, subdiv=1)
    add_blob(bm, (-0.78 * s, 0, 0.55 * s), (0.34 * s, 0.34 * s, 0.30 * s), mi=0, rnd=rnd, jit=0.12, subdiv=1)
    neck = [Vector((0.72 * s, 0, 0.78 * s)), Vector((1.00 * s, 0, 1.12 * s)), Vector((1.12 * s, 0, 1.48 * s)), Vector((1.28 * s, 0, 1.72 * s))]
    add_chain(bm, neck, 0.17 * s, sides=5, mi=0, taper_end=0.095 * s)
    add_blob(bm, (1.46 * s, 0, 1.74 * s), (0.24 * s, 0.1 * s, 0.1 * s), (0, 8, 0), mi=1, rnd=rnd, jit=0.1, subdiv=1)
    for sy in (-1, 1):   # 접어 깐 다리
        add_block(bm, (0.50 * s, sy * 0.36 * s, 0.0), (0.7 * s, 0.14 * s, 0.2 * s), (0, 0, sy * 8), mi=1, rnd=rnd, jit=0.1, bevel=0.03, base=True)
        add_block(bm, (-0.50 * s, sy * 0.36 * s, 0.0), (0.7 * s, 0.14 * s, 0.2 * s), (0, 0, -sy * 8), mi=1, rnd=rnd, jit=0.1, bevel=0.03, base=True)
    add_chain(bm, (Vector((-1.05 * s, 0, 0.6 * s)), Vector((-1.2 * s, 0, 0.35 * s)), Vector((-1.18 * s, 0, 0.12 * s))), 0.03 * s, sides=3, mi=1)
    return make_obj(name, bm, mats, col, loc, (0, 0, rot_z))
