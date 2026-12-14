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
        for name, values in (("splat", splat), ("mask", mask)):
            attr = me.color_attributes.new(name=name, type="FLOAT_COLOR", domain="POINT")
            for k, v in enumerate(values):
                attr.data[k].color = v
        obj = bpy.data.objects.new("TERRAIN", me)
        bpy.context.scene.collection.objects.link(obj)
        obj["stage_size"] = [self.size, self.size]
        obj["stage_grid"] = [self.grid, self.grid]
        obj["stage_splat_grid"] = [self.splat_grid, self.splat_grid]
        return obj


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


def marker(name, loc, col, look_at=None, **props):
    """마커(빈 객체). 로컬 +Y 가 앞, +Z 가 위 (R14). props 는 glTF extras 로 나간다 (예: fov=40)."""
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "ARROWS"
    obj.empty_display_size = 1.0
    obj.location = loc
    if look_at is not None:
        d = Vector(look_at) - Vector(loc)
        obj.rotation_mode = "QUATERNION"
        obj.rotation_quaternion = d.to_track_quat("Y", "Z")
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
