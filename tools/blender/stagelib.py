"""무대 생성 스크립트 공용 도우미 (Blender 4.0, 헤드리스).

무대 스크립트(tools/blender/stages/<id>.py)는 지형 함수 하나와 소품·마커 배치만 쓰고,
나머지(지형 메시, 땅 종류·마스크 칠하기, 마커 규칙, stage.json 틀, 저장)는 여기서 한다.
좌표는 Blender 기준(x 동, y 북, z 위). 게임(three)에서는 z = -y 가 된다.
"""
import json
import math
import os
import random

import bmesh
import bpy
from mathutils import Vector


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def dist_to_segment(px, py, a, b):
    ax, ay = a
    bx, by = b
    vx, vy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy)))
    return math.hypot(px - (ax + t * vx), py - (ay + t * vy))


def dist_to_polyline(px, py, pts):
    return min(dist_to_segment(px, py, pts[k], pts[k + 1]) for k in range(len(pts) - 1))


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def collection(name):
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def material(name, rgb, emit=0.0):
    """단색 재질 (회색 상자 단계). glTF 로는 baseColor (+ emit > 0 이면 발광색 = rgb·emit) 가 나간다."""
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = 1.0
    mat.diffuse_color = (*rgb, 1.0)
    if emit > 0:
        # Blender 4.0+ 는 "Emission Color", 그 전은 "Emission"
        col = bsdf.inputs.get("Emission Color") or bsdf.inputs.get("Emission")
        col.default_value = (*rgb, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit
    return mat


class Terrain:
    """지형 함수 fn(x, y) -> (높이, (모래, 흙, 풀, 바위), (걷기, 식생, 물, 예비)) 로 TERRAIN 을 만든다."""

    def __init__(self, size, res, grid, splat_grid, fn):
        self.size, self.res, self.grid, self.splat_grid, self.fn = size, res, grid, splat_grid, fn

    def height(self, x, y):
        return self.fn(x, y)[0]

    def build(self):
        half = self.size / 2
        step = self.size / (self.res - 1)
        verts, splat, mask = [], [], []
        for j in range(self.res):
            for i in range(self.res):
                x = -half + i * step
                y = -half + j * step
                h, s, m = self.fn(x, y)
                verts.append((x, y, h))
                tot = sum(s) or 1.0
                splat.append(tuple(v / tot for v in s))
                mask.append(m)
        faces = []
        r = self.res
        for j in range(r - 1):
            for i in range(r - 1):
                a = j * r + i
                faces.append((a, a + 1, a + r + 1, a + r))
        me = bpy.data.meshes.new("TERRAIN")
        me.from_pydata(verts, [], faces)
        me.update()
        # 평면 UV: 지형 전체가 0..1 (SPLAT·MASK 이미지가 읽는 좌표, D1-5)
        uv = me.uv_layers.new(name="UVMap")
        for lp in me.loops:
            vx, vy, _vz = verts[lp.vertex_index]
            uv.data[lp.index].uv = ((vx + half) / self.size, (vy + half) / self.size)
        for name, values in (("splat", splat), ("mask", mask)):
            attr = me.color_attributes.new(name=name, type="FLOAT_COLOR", domain="POINT")
            for k, v in enumerate(values):
                attr.data[k].color = v
        obj = bpy.data.objects.new("TERRAIN", me)
        bpy.context.scene.collection.objects.link(obj)
        obj["stage_size"] = [self.size, self.size]
        obj["stage_grid"] = [self.grid, self.grid]
        obj["stage_splat_grid"] = [self.splat_grid, self.splat_grid]
        self.obj = obj
        return obj

    def paint_image(self, name, res, fn):
        """RGBA 이미지 `name`(SPLAT 또는 MASK)을 res×res 로 만들어 fn(x, y) -> (r, g, b, a) 로 칠한다 (D1-5).

        x, y 는 Blender 월드 좌표(지형 가운데가 원점), 픽셀 중심에서 값을 구한다. 값은 0..1 데이터로 다룬다
        (Non-Color, 알파도 채널). .blend 에 묶어 저장(pack)하고, TERRAIN 재질에 이미지 텍스처 노드를 달아
        Blender 에서 텍스처 페인트로 손볼 수 있게 한다. 내보내기는 이 이미지가 있으면 정점 색 대신 읽는다.
        """
        half = self.size / 2
        img = bpy.data.images.new(name, res, res, alpha=True, float_buffer=False)
        img.colorspace_settings.name = "Non-Color"
        img.alpha_mode = "CHANNEL_PACKED"
        buf = [0.0] * (4 * res * res)
        for j in range(res):
            y = -half + (j + 0.5) / res * self.size
            for i in range(res):
                o = (j * res + i) * 4
                buf[o:o + 4] = fn(-half + (i + 0.5) / res * self.size, y)
        img.pixels.foreach_set(buf)
        img.pack()
        mat = bpy.data.materials.get("terrain_paint")
        if mat is None:
            mat = bpy.data.materials.new("terrain_paint")
            mat.use_nodes = True
            self.obj.data.materials.append(mat)
        node = mat.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = img
        node.name = node.label = name
        return img


def _obj(name, bm, mat, col, loc=(0, 0, 0), rot_z=0.0):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    obj = bpy.data.objects.new(name, me)
    obj.location = loc
    obj.rotation_euler = (0, 0, math.radians(rot_z))
    col.objects.link(obj)
    return obj


def box(name, w, d, h, loc, mat, col, rot_z=0.0, tilt=(0.0, 0.0)):
    """밑면 가운데가 loc 인 상자. w = x 폭, d = y 깊이, h = 높이. tilt = (x축, y축) 기울기(도)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * w, v.co.y * d, (v.co.z + 0.5) * h))
    o = _obj(name, bm, mat, col, loc, rot_z)
    o.rotation_euler = (math.radians(tilt[0]), math.radians(tilt[1]), math.radians(rot_z))
    return o


def cylinder(name, r, h, loc, mat, col, segments=8, r_top=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segments,
                          radius1=r, radius2=r if r_top is None else r_top, depth=h)
    for v in bm.verts:
        v.co.z += h / 2
    return _obj(name, bm, mat, col, loc)


def rock(name, loc, radius, mat, col, seed, squash=0.7):
    rnd = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
    for v in bm.verts:
        v.co *= 1.0 + (rnd.random() - 0.5) * 0.45
        v.co.z *= squash
    o = _obj(name, bm, mat, col, loc, rnd.random() * 360)
    o.scale = (radius, radius * (0.8 + rnd.random() * 0.4), radius)
    return o


def tent(name, length, depth, ridge, eave, loc, mat, col, rot_z=0.0, open_front=False, flap_mat=None):
    """천막: 길이(x) × 깊이(y), 용마루 높이 ridge, 처마 높이 eave. 앞(−y)을 열면 앞 처마에 차양을 올린다."""
    L, D = length / 2, depth / 2
    bm = bmesh.new()
    v = {}
    for sx, tag in ((-L, "w"), (L, "e")):
        v[tag + "bg"] = bm.verts.new((sx, D, 0))       # 뒤 바닥
        v[tag + "be"] = bm.verts.new((sx, D, eave))    # 뒤 처마
        v[tag + "r"] = bm.verts.new((sx, 0, ridge))    # 용마루
        v[tag + "fe"] = bm.verts.new((sx, -D, eave))   # 앞 처마
        v[tag + "fg"] = bm.verts.new((sx, -D, 0))      # 앞 바닥
    f = bm.faces.new
    f((v["wbe"], v["ebe"], v["er"], v["wr"]))           # 뒤 지붕
    f((v["wr"], v["er"], v["efe"], v["wfe"]))           # 앞 지붕
    f((v["wbg"], v["ebg"], v["ebe"], v["wbe"]))         # 뒷벽
    f((v["wfg"], v["wbg"], v["wbe"], v["wr"], v["wfe"]))  # 서쪽 끝벽
    f((v["ebg"], v["efg"], v["efe"], v["er"], v["ebe"]))  # 동쪽 끝벽
    if not open_front:
        f((v["efg"], v["wfg"], v["wfe"], v["efe"]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    o = _obj(name, bm, mat, col, loc, rot_z)
    if open_front:
        # 차양: 앞 처마에서 바깥·위로 올린 천 + 기둥 둘
        bm2 = bmesh.new()
        a = bm2.verts.new((-L * 0.85, -D, eave))
        b = bm2.verts.new((L * 0.85, -D, eave))
        c = bm2.verts.new((L * 0.85, -D - 2.0, eave + 0.35))
        d = bm2.verts.new((-L * 0.85, -D - 2.0, eave + 0.35))
        bm2.faces.new((a, b, c, d))
        fl = _obj(name + "_flap", bm2, flap_mat or mat, col, loc, rot_z)
        pole = material("wood", (0.36, 0.25, 0.16))
        for k, sx in enumerate((-L * 0.8, L * 0.8)):
            p = Vector((sx, -D - 1.9, 0))
            p.rotate(fl.rotation_euler)
            cylinder(f"{name}_pole{k}", 0.05, eave + 0.35, (loc[0] + p.x, loc[1] + p.y, loc[2]), pole, col, segments=5)
    return o


def figure(name, pose, loc, facing_deg, mat, col, height=1.75, head_mat=None):
    """인물 자리표시(회색 상자 단계): 몸통 + 머리. pose = stand | kneel | lie. facing = 보는 쪽(도, 0 = +y 북)."""
    head_mat = head_mat or mat
    rot = facing_deg
    x, y, z = loc
    if pose == "lie":
        # 바닥에 누움: 몸이 facing 방향으로 뻗고 머리가 그 끝
        body = box(name, 0.45, height - 0.25, 0.28, (x, y, z), mat, col, rot_z=rot)
        hx = x - math.sin(math.radians(rot)) * (height / 2 - 0.05)
        hy = y + math.cos(math.radians(rot)) * (height / 2 - 0.05)
        box(name + "_head", 0.22, 0.24, 0.22, (hx, hy, z + 0.04), head_mat, col, rot_z=rot)
        return body
    body_h = (height - 0.25) * (0.62 if pose == "kneel" else 1.0)
    body = box(name, 0.42, 0.26, body_h, (x, y, z), mat, col, rot_z=rot)
    box(name + "_head", 0.22, 0.24, 0.25, (x, y, z + body_h), head_mat, col, rot_z=rot)
    return body


def stepped_mound(name, tiers, loc, mat, col, rot_z=0.0):
    """계단식 기단: tiers = [(가로, 세로, 높이), ...] 아래에서 위로."""
    z = loc[2]
    objs = []
    for k, (w, d, h) in enumerate(tiers):
        objs.append(box(f"{name}_t{k}", w, d, h, (loc[0], loc[1], z), mat, col, rot_z=rot_z))
        z += h
    return objs


def horizon_ring(name, inner_half, outer, z, mat, col):
    """지형 바깥을 메우는 납작한 고리(가운데 정사각형 구멍). 지평선이 비지 않게."""
    bm = bmesh.new()
    i, o = inner_half, outer
    inner = [bm.verts.new(p) for p in ((-i, -i, z), (i, -i, z), (i, i, z), (-i, i, z))]
    outer_v = [bm.verts.new(p) for p in ((-o, -o, z), (o, -o, z), (o, o, z), (-o, o, z))]
    for k in range(4):
        n = (k + 1) % 4
        bm.faces.new((outer_v[k], outer_v[n], inner[n], inner[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for fc in bm.faces:
        if fc.normal.z < 0:
            fc.normal_flip()
    return _obj(name, bm, mat, col)


def _orient_up(bm):
    """면 법선이 위(+z)를 향하게 맞춘다 (한 겹 판의 앞면)."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for fc in bm.faces:
        if fc.normal.z < 0:
            fc.normal_flip()


def far_ridge(name, center, radius, arc, height, mat, col, seed, steps=18, width=60.0, base_z=-4.0):
    """원경 산등성이: 무대 바깥 반지름 radius 의 호(arc = (시작°, 끝°), 0 = +x, 반시계)를 따라 선 낮은 삼각 단면 띠.

    height = 꼭대기 z(안팎에서 들쭉날쭉, 시드 고정), 안쪽·바깥쪽 비탈이 base_z 까지 내려간다. 양 끝은 가라앉는다.
    면 수는 steps×4 삼각형. 재질을 지평선 안개색에 가깝게 잡으면 안개 속으로 녹는다. 플레이 구역 밖에만 둔다.
    """
    rnd = random.Random(seed)
    bm = bmesh.new()
    cx, cy = center
    cols = []
    top = base_z + (height - base_z) * 0.6
    for k in range(steps + 1):
        a = math.radians(arc[0] + (arc[1] - arc[0]) * k / steps)
        ca, sa = math.cos(a), math.sin(a)
        span = height - base_z
        top = max(base_z + span * 0.35, min(height, top + (rnd.random() - 0.5) * span * 0.9))
        fade = min(1.0, k / 2, (steps - k) / 2)
        inner = bm.verts.new((cx + ca * (radius - width), cy + sa * (radius - width), base_z))
        crest = bm.verts.new((cx + ca * radius, cy + sa * radius, base_z + (top - base_z) * (0.15 + 0.85 * fade)))
        outer = bm.verts.new((cx + ca * (radius + width), cy + sa * (radius + width), base_z))
        cols.append((inner, crest, outer))
    for k in range(steps):
        (i0, c0, o0), (i1, c1, o1) = cols[k], cols[k + 1]
        bm.faces.new((i0, i1, c1, c0))
        bm.faces.new((c0, c1, o1, o0))
    _orient_up(bm)
    return _obj(name, bm, mat, col)


def far_wall(name, a, b, height, thick, mat, col, z=0.0, merlon=(2.2, 1.6, 7.0),
             tower=(80.0, 12.0, 1.4), gaps=(), gate_tower=None):
    """원경 성벽 실루엣: 점 a → b 직선 위의 한 덩어리 메시 (벽 + 성가퀴 + 일정 간격 망루).

    merlon = (폭, 높이, 간격), tower = (간격, 한 변, 벽보다 더 솟는 배율). gaps = [(시작, 끝)] 은 a 에서 잰
    거리 구간으로 벽·성가퀴를 비운다(성문). gate_tower = (한 변, 높이) 이면 틈 양끝에 문루를 세운다.
    """
    ax, ay = a
    bx, by = b
    length = math.hypot(bx - ax, by - ay)
    ang = math.atan2(by - ay, bx - ax)
    ca, sa = math.cos(ang), math.sin(ang)
    bm = bmesh.new()

    def add(s0, s1, w, z0, z1):
        """a→b 축 위 s0..s1, 폭 w, 높이 z0..z1 인 상자"""
        new = bmesh.ops.create_cube(bm, size=1.0)["verts"]
        for v in new:
            along = s0 + (v.co.x + 0.5) * (s1 - s0)
            across = v.co.y * w
            v.co = Vector((ax + ca * along - sa * across, ay + sa * along + ca * across,
                           z + z0 + (v.co.z + 0.5) * (z1 - z0)))

    def open_at(s):
        return not any(g0 <= s <= g1 for g0, g1 in gaps)

    cuts = [0.0]
    for g0, g1 in sorted(gaps):
        cuts += [g0, g1]
    cuts.append(length)
    for k in range(0, len(cuts), 2):
        if cuts[k + 1] - cuts[k] > 0.5:
            add(cuts[k], cuts[k + 1], thick, 0.0, height)
    mw, mh, pitch = merlon
    s = pitch / 2
    while s < length:
        if open_at(s):
            add(s - mw / 2, s + mw / 2, thick * 0.8, height, height + mh)
        s += pitch
    tp, tw, tk = tower
    s = tp / 2
    while s < length:
        if open_at(s - tw) and open_at(s + tw):
            add(s - tw / 2, s + tw / 2, tw, 0.0, height * tk)
        s += tp
    if gate_tower:
        gw, gh = gate_tower
        for g0, g1 in gaps:
            add(g0 - gw / 2, g0 + gw / 2, gw, 0.0, gh)
            add(g1 - gw / 2, g1 + gw / 2, gw, 0.0, gh)
    return _obj(name, bm, mat, col)


def water_ribbon(name, centerline, width, z, mat, col, seg=10.0, across=4):
    """강 수면: 중심선(점 목록)을 따라 폭 width 로 깔린 평평한 띠 (z 높이). 게임의 출렁임 셰이더가 정점을
    움직이므로 seg(m) 간격·across 칸으로 나눠 둔다. 재질 이름은 `water` (게임이 이 이름으로 재질을 바꾼다)."""
    pts = []
    for k in range(len(centerline) - 1):
        (x0, y0), (x1, y1) = centerline[k], centerline[k + 1]
        n = max(1, round(math.hypot(x1 - x0, y1 - y0) / seg))
        pts += [(x0 + (x1 - x0) * t / n, y0 + (y1 - y0) * t / n) for t in range(n)]
    pts.append(centerline[-1])
    bm = bmesh.new()
    rows = []
    for k, (x, y) in enumerate(pts):
        px, py = pts[min(k + 1, len(pts) - 1)]
        qx, qy = pts[max(k - 1, 0)]
        dx, dy = px - qx, py - qy
        d = math.hypot(dx, dy) or 1.0
        nx, ny = -dy / d, dx / d
        rows.append([bm.verts.new((x + nx * width * (c / across - 0.5), y + ny * width * (c / across - 0.5), z))
                     for c in range(across + 1)])
    for k in range(len(rows) - 1):
        for c in range(across):
            bm.faces.new((rows[k][c], rows[k][c + 1], rows[k + 1][c + 1], rows[k + 1][c]))
    _orient_up(bm)
    return _obj(name, bm, mat, col)


def marker(name, loc, col, look_at=None, **props):
    """마커(빈 객체). 로컬 +Y 가 앞, +Z 가 위 (R14). props 는 glTF extras 로 나간다 (예: fov=40)."""
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "ARROWS"
    obj.empty_display_size = 1.0
    obj.location = loc
    if look_at is not None:
        d = Vector(look_at) - Vector(loc)
        obj.rotation_mode = "QUATERNION"
        # 운영체제마다 삼각함수의 마지막 비트가 달라 Windows·macOS 결과가 어긋난다 → 소수 5자리로 맞춘다
        q = d.to_track_quat("Y", "Z")
        obj.rotation_quaternion = [round(c, 5) for c in q]
    for k, v in props.items():
        obj[k] = v
    col.objects.link(obj)
    return obj


def stage_template(palette, jitter, seed, sun_dir, time):
    txt = bpy.data.texts.new("stage.json")
    txt.write(json.dumps({
        "terrain": {"palette": palette, "jitter": jitter, "seed": seed},
        "sun": {"dir": sun_dir, "time": time},
    }, ensure_ascii=False, indent=2))


def save(path, tag):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(path))
    print(f"[{tag}] saved {path}")
