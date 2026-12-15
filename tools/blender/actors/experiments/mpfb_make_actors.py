# make_mpfb_actors.py  --  MPFB(2.0-b1, Blender 4.0 호환 레거시 애드온)로 esau / abraham_old 를 헤드리스 생성
# 사용: blender -b --factory-startup --python make_mpfb_actors.py -- <esau|abraham_old|all> [출력폴더]
import bpy, sys, os, math, json, addon_utils, bmesh
import numpy as np
from mathutils import Vector, Matrix, Quaternion

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
WHICH = argv[0] if argv else "all"
_REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", ".."))
OUTDIR = argv[1] if len(argv) > 1 else os.path.join(_REPO, "public", "actors", "_test", "mpfb")
WORK = os.path.join(_REPO, "art", "actors", "_work")  # .blend 작업본 (로컬 전용, .gitignore)
TEXMAX = int(os.environ.get("MPFB_TEXMAX", "1024"))
BODY_PROXY = os.environ.get("MPFB_PROXY", "male1591.proxy")   # 저폴리 몸 프록시
CUR = "x"
os.makedirs(OUTDIR, exist_ok=True); os.makedirs(WORK, exist_ok=True)

addon_utils.enable("mpfb", default_set=True)
from mpfb.services.humanservice import HumanService
from mpfb.services.objectservice import ObjectService

# MakeHuman 나이 슬라이더: 0→1세, 0.1875→11세, 0.5→25세, 1.0→90세
def age_value(years):
    if years <= 11: return 0.1875 * (years - 1) / 10
    if years <= 25: return 0.1875 + 0.3125 * (years - 11) / 14
    return 0.5 + 0.5 * (years - 25) / 65

SPECS = {
    "esau": dict(
        phenotype=dict(gender=1.0, age=age_value(15), muscle=0.42, weight=0.30, height=0.42, proportions=0.5,
                       race={"asian": 0.12, "caucasian": 0.76, "african": 0.12}),
        skin="young_caucasian_male.mhmat", skin_tint=(0.90, 0.68, 0.50),
        eyes="brownlight", eyebrows="eyebrow001.mhclo", eyelashes="eyelashes01.mhclo",
        hair="short04.mhclo", hair_color=(0.42, 0.20, 0.10),
        clothes=[], tunic=True, beard=False, tunic_color=(0.60, 0.42, 0.26),
        yaw_height=None,
    ),
    "abraham_old": dict(
        phenotype=dict(gender=1.0, age=1.0, muscle=0.25, weight=0.12, height=0.36, proportions=0.5,
                       race={"asian": 0.1, "caucasian": 0.6, "african": 0.3}),
        skin="old_caucasian_male.mhmat", skin_tint=(0.88, 0.72, 0.58),
        eyes="brownlight", eyebrows="eyebrow004.mhclo", eyelashes="eyelashes01.mhclo",
        hair="short02.mhclo", hair_color=(0.93, 0.93, 0.90),
        clothes=[], tunic=True, tunic_long=True, beard=True, tunic_color=(0.88, 0.84, 0.72),
    ),
}

# ---------------------------------------------------------------------------------------------
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable("mpfb", default_set=True)

def tris(o):
    dg = bpy.context.evaluated_depsgraph_get()
    e = o.evaluated_get(dg); m = e.to_mesh(); m.calc_loop_triangles(); n = len(m.loop_triangles); e.to_mesh_clear(); return n

def build_human(name, spec, rig, with_clothes=True):
    info = HumanService._create_default_human_info_dict()
    info["phenotype"].update({k: v for k, v in spec["phenotype"].items()})
    info.update(rig=rig, eyes="low-poly.mhclo", eyebrows=spec["eyebrows"], eyelashes=spec["eyelashes"], hair=spec["hair"],
                proxy=BODY_PROXY, clothes=(spec["clothes"] if with_clothes else []),
                skin_mhmat=spec["skin"], skin_material_type="GAMEENGINE", eyes_material_type="GAMEENGINE", name=name)
    s = HumanService.get_default_deserialization_settings()
    s.update(subdiv_levels=0, override_clothes_model="GAMEENGINE", override_eyes_model="GAMEENGINE")
    base = HumanService.deserialize_from_dict(info, s)
    arm = base.parent
    for pb in arm.pose.bones: pb.rotation_mode = "QUATERNION"
    return base, arm

def find_parts(base):
    parts = {}
    for o in bpy.data.objects:
        if o.type != "MESH" or o is base: continue
        t = o.name.split(".")[-1] if "." in o.name else o.name
        parts[o.name] = o
    return parts

# --- 텍스처 ------------------------------------------------------------------------------------
def img_array(img):
    a = np.empty(len(img.pixels), dtype=np.float32); img.pixels.foreach_get(a); return a.reshape(-1, 4)

def set_img(img, arr):
    img.pixels.foreach_set(arr.reshape(-1)); img.update()

def shrink(img, mx):
    if max(img.size) > mx:
        w, h = img.size; k = mx / max(w, h); img.scale(max(1, int(w * k)), max(1, int(h * k)))

def tint_image(img, tint):
    a = img_array(img); a[:, :3] = np.clip(a[:, :3] * np.array(tint, dtype=np.float32), 0, 1); set_img(img, a)

def recolor_hair(img, color):
    a = img_array(img)
    lum = a[:, 0] * 0.3 + a[:, 1] * 0.59 + a[:, 2] * 0.11
    mask = a[:, 3] > 0.5
    ref = np.percentile(lum[mask], 90) if mask.any() else 1.0
    l = np.clip(0.45 + 0.65 * lum / max(ref, 1e-3), 0, 1.25)
    a[:, :3] = np.clip(l[:, None] * np.array(color, dtype=np.float32), 0, 1)
    set_img(img, a)

def mat_images(o):
    out = []
    for m in o.data.materials:
        if m and m.use_nodes:
            for n in m.node_tree.nodes:
                if n.type == "TEX_IMAGE" and n.image: out.append((m, n, n.image))
    return out

def fix_alpha(o, blend=True):
    """MPFB 게임엔진 재질은 알파를 별도 노드에서 가져온다 → glTF 가 읽도록 베이스컬러 텍스처의 Alpha 로 잇는다."""
    for m in o.data.materials:
        if not m or not m.use_nodes: continue
        nt = m.node_tree
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        diff = nt.nodes.get("DiffuseTexture") or next((n for n in nt.nodes if n.type == "TEX_IMAGE"), None)
        if not bsdf or not diff: continue
        for l in list(nt.links):
            if l.to_node == bsdf and l.to_socket.name == "Alpha": nt.links.remove(l)
        nt.links.new(diff.outputs["Alpha"], bsdf.inputs["Alpha"])
        m.blend_method = "BLEND" if blend else "OPAQUE"
        if hasattr(m, "show_transparent_back"): m.show_transparent_back = False
        # 이 재질에서 법선맵은 글TF 에는 필요 없다(툰 재질은 쓰지 않음)
        for l in list(nt.links):
            if l.to_node == bsdf and l.to_socket.name == "Normal": nt.links.remove(l)

# --- 포즈 도구 ---------------------------------------------------------------------------------
def depth(pb):
    d = 0
    while pb.parent: pb = pb.parent; d += 1
    return d

def rot_world(arm, bone, axis, deg):
    """뼈를 머리(head) 기준, 월드 축으로 회전. 회전축 'X','Y','Z'. (몸은 -Y 를 보고 +Z 가 위, 인물의 왼쪽이 +X)"""
    pb = arm.pose.bones[bone]
    M = pb.matrix.copy(); h = M.translation.copy()
    R = Matrix.Rotation(math.radians(deg), 4, axis)
    pb.matrix = Matrix.Translation(h) @ R @ Matrix.Translation(-h) @ M
    bpy.context.view_layer.update()

def move_world(arm, bone, vec):
    pb = arm.pose.bones[bone]; M = pb.matrix.copy(); M.translation += Vector(vec); pb.matrix = M
    bpy.context.view_layer.update()

def clear_pose(arm):
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0); pb.rotation_euler = (0, 0, 0); pb.scale = (1, 1, 1)
    bpy.context.view_layer.update()

def visible_meshes(arm):
    return [o for o in bpy.data.objects if o.type == "MESH" and o.parent == arm and not o.hide_viewport]

def min_z(arm):
    dg = bpy.context.evaluated_depsgraph_get(); lo = 1e9
    for o in visible_meshes(arm):
        e = o.evaluated_get(dg); m = e.to_mesh()
        co = np.empty(len(m.vertices) * 3, dtype=np.float32); m.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
        if len(co): lo = min(lo, float((co[:, 2]).min()))
        e.to_mesh_clear()
    return lo

def ground(arm, root="Root"):
    z = min_z(arm)
    if abs(z) > 1e-4: move_world(arm, root, (0, 0, -z))

def key_all(arm, frame):
    for pb in arm.pose.bones:
        pb.keyframe_insert("rotation_quaternion", frame=frame)
        if pb.name == "Root": pb.keyframe_insert("location", frame=frame)

def new_action(arm, name):
    if arm.animation_data is None: arm.animation_data_create()
    act = bpy.data.actions.new(name); act.use_fake_user = True
    arm.animation_data.action = act
    return act

# 포즈 정의 -----------------------------------------------------------------------------------
def pose_stand(arm, elbow=-22):
    clear_pose(arm)
    for s, sign in (("l", 1), ("r", -1)):
        rot_world(arm, f"upperarm_{s}", "Y", sign * 36)           # 팔을 내린다 (A자 휴지 자세 → 몸 옆)
        rot_world(arm, f"lowerarm_{s}", "X", elbow)               # 팔꿈치 살짝 (앞으로)
        rot_world(arm, f"hand_{s}", "Y", sign * 4)

def pose_kneel(arm):
    """에서: 한쪽 무릎(오른쪽)을 꿇고, 왼발은 앞에 디딘 자세. 시선은 아래 앞."""
    pose_stand(arm)
    rot_world(arm, "thigh_l", "X", -85); rot_world(arm, "calf_l", "X", 85); rot_world(arm, "foot_l", "X", -5)
    rot_world(arm, "thigh_r", "X", 8);   rot_world(arm, "calf_r", "X", 90); rot_world(arm, "foot_r", "X", 40)
    rot_world(arm, "spine_01", "X", 6); rot_world(arm, "spine_02", "X", 6); rot_world(arm, "spine_03", "X", 4)
    rot_world(arm, "neck_01", "X", 12); rot_world(arm, "head", "X", 10)
    rot_world(arm, "upperarm_l", "X", -22); rot_world(arm, "lowerarm_l", "X", -28)   # 왼팔: 앞 무릎 위에
    rot_world(arm, "upperarm_r", "X", -8);  rot_world(arm, "lowerarm_r", "X", -14)

def pose_lie(arm):
    """아브라함: 등을 대고 눕는다(머리 +Y). 머리 약간 든다."""
    pose_stand(arm, elbow=6)
    rot_world(arm, "Root", "X", -90)
    for s_ in ("l", "r"):                      # 팔을 바닥에 내려놓는다 (휴지 팔이 앞쪽으로 뜬 만큼 되돌림)
        rot_world(arm, f"upperarm_{s_}", "X", 24); rot_world(arm, f"lowerarm_{s_}", "X", 14)
    rot_world(arm, "neck_01", "X", 14); rot_world(arm, "head", "X", 12)
    rot_world(arm, "thigh_l", "X", -6); rot_world(arm, "thigh_r", "X", -3)

def breath_frames(arm):
    """idle_breath: 숨쉬기 24프레임 루프 (spine 미세 회전)"""
    out = []
    for f, a in ((1, 0.0), (13, 1.0), (25, 0.0)):
        clear_pose(arm)
        for s, sign in (("l", 1), ("r", -1)):
            rot_world(arm, f"upperarm_{s}", "Y", sign * 36)
            rot_world(arm, f"lowerarm_{s}", "X", -22)
        rot_world(arm, "spine_02", "X", 1.6 * a); rot_world(arm, "spine_03", "X", 2.4 * a)
        for s, sign in (("l", 1), ("r", -1)): rot_world(arm, f"clavicle_{s}", "Z", sign * 1.5 * a)
        rot_world(arm, "head", "X", -1.2 * a)
        key_all(arm, f)

def make_actions(arm, kneel_ok, lie_ok):
    saved = {}
    def one(name, fn, with_ground=True, ground_to_zero=True):
        new_action(arm, name)
        fn(arm)
        if ground_to_zero: ground(arm)
        key_all(arm, 1)
        saved[name] = tris_dummy()
    def tris_dummy(): return 0
    one("stand", pose_stand)
    if kneel_ok: one("kneel", pose_kneel)
    if lie_ok: one("lie", pose_lie)
    new_action(arm, "idle_breath"); breath_frames(arm)
    arm.animation_data.action = bpy.data.actions["stand"]
    for a in bpy.data.actions:
        a.use_fake_user = True
    clear_pose(arm)

# ---------------------------------------------------------------------------------------------

def export_glb(path, objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_animations=True,
        export_animation_mode="ACTIONS", export_morph=True, export_morph_normal=False, export_skins=True,
        export_apply=False, export_yup=True, export_image_format="AUTO", export_texcoords=True, export_normals=True,
        export_materials="EXPORT", export_force_sampling=True, export_optimize_animation_size=False,
        export_frame_range=False, export_anim_single_armature=True)

# --- 재질 도우미 -------------------------------------------------------------------------------
def solid_material(name, color, rough=0.9):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*[c ** 2.2 for c in color], 1.0); b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = 0.0
    return m

def set_opaque(o):
    for m in o.data.materials:
        if m: m.blend_method = "OPAQUE"; m.use_backface_culling = True

def set_clip(o, thr=0.5):
    for m in o.data.materials:
        if m: m.blend_method = "CLIP"; m.alpha_threshold = thr

def recolor_lum(img, color, lo=0.5, hi=1.05, mask_alpha=False):
    """텍스처의 명암(휘도)을 살리고 색상을 target 으로 바꾼다."""
    a = img_array(img)
    lum = a[:, 0] * 0.3 + a[:, 1] * 0.59 + a[:, 2] * 0.11
    m = a[:, 3] > 0.5 if mask_alpha else np.ones(len(a), bool)
    ref = max(float(np.percentile(lum[m], 90)) if m.any() else 1.0, 1e-3)
    l = np.clip(lo + (hi - lo) * np.clip(lum / ref, 0, 1.2), 0, 1.2)
    a[:, :3] = np.clip(l[:, None] * np.array(color, dtype=np.float32), 0, 1)
    set_img(img, a)

def to_jpeg(img, q=88):
    """불투명 텍스처를 JPEG 파일로 저장해 그 파일을 다시 불러 연결한다 (glTF 가 JPEG 로 담는다)."""
    path = os.path.join(WORK, "tex_%s_%s.jpg" % (CUR, img.name.replace(" ", "_").replace(".", "_")))
    scn = bpy.context.scene; scn.render.image_settings.file_format = "JPEG"; scn.render.image_settings.quality = q
    scn.render.image_settings.color_mode = "RGB"
    img.save_render(path, scene=scn)
    new = bpy.data.images.load(path); new.name = img.name + "_jpg"
    for m in bpy.data.materials:
        if m.use_nodes:
            for n in m.node_tree.nodes:
                if n.type == "TEX_IMAGE" and n.image == img: n.image = new
    return new

def first_image(o):
    for m, n, im in mat_images(o): return im
    return None

# --- 얼굴 표정 'worry' ------------------------------------------------------------------------
def add_worry(parts, eye_obj):
    """눈썹 안쪽 올림 + 입꼬리 내림. 프록시 얼굴 정점을 직접 움직여 셰이프 키 'worry' 로 저장."""
    ec = np.array([ (eye_obj.matrix_world @ v.co)[:] for v in eye_obj.data.vertices ])
    ez = float(ec[:, 2].mean()); ex = float(np.abs(ec[:, 0]).max()) * 0.62   # 눈 중심 간격(대략)
    ey = float(ec[:, 1].min())
    s = max(ex / 0.027, 0.6)
    brow = parts["brows"]; bc = np.array([ (brow.matrix_world @ v.co)[:] for v in brow.data.vertices ])
    inner_x = float(np.abs(bc[:, 0]).min()); outer_x = float(np.abs(bc[:, 0]).max()); brow_z = float(bc[:, 2].mean())
    mouth_z = ez - 0.068 * s; corner_x = 0.027 * s
    def gauss(p, c, sig): return np.exp(-np.sum((p - c) ** 2, axis=1) / (2 * sig * sig))
    for key, o in (("body", parts["body"]), ("brows", brow), ("lashes", parts["lashes"])):
        P = np.array([ (o.matrix_world @ v.co)[:] for v in o.data.vertices ])
        D = np.zeros_like(P)
        front = P[:, 1] < (ey + 0.030)     # 얼굴 앞면만 (귀·뒤통수 제외)
        for sx in (1, -1):
            # 눈썹 안쪽 끝을 위로·안으로
            c = np.array([sx * (inner_x + 0.004 * s), ey - 0.004, brow_z + 0.004 * s])
            w = gauss(P, c, 0.016 * s) * front
            k = 1.0 if key != "lashes" else 0.35
            D[:, 2] += 0.0115 * s * w * k; D[:, 0] += -sx * 0.0040 * s * w * k
            # 눈썹 바깥 끝은 살짝 내림
            c2 = np.array([sx * outer_x, ey, brow_z - 0.004 * s])
            w2 = gauss(P, c2, 0.015 * s) * front
            D[:, 2] += -0.0035 * s * w2 * (1.0 if key != "lashes" else 0.0)
            # 입꼬리 내림 + 약간 바깥
            c3 = np.array([sx * corner_x, ey - 0.002, mouth_z + 0.002 * s])
            w3 = gauss(P, c3, 0.012 * s) * front * (key == "body")
            D[:, 2] += -0.0085 * s * w3; D[:, 0] += sx * 0.0020 * s * w3
        # 윗입술 중앙은 살짝 (찡그린 느낌 방지) 그대로
        if o.data.shape_keys is None: o.shape_key_add(name="Basis", from_mix=False)
        sk = o.shape_key_add(name="worry", from_mix=False)
        for i, v in enumerate(o.data.vertices):
            sk.data[i].co = v.co + (o.matrix_world.inverted().to_3x3() @ Vector(D[i]))
        sk.value = 0.0
    print("[worry] s=%.2f ez=%.3f brow=(%.3f..%.3f, z=%.3f) mouth_z=%.3f" % (s, ez, inner_x, outer_x, brow_z, mouth_z))

# --- 모델링: 튜닉 / 수염 ----------------------------------------------------------------------
def region_faces(bm, pred):
    return [f for f in bm.faces if pred(f)]

def make_tunic(body, arm, color, long=False, name="tunic"):
    me = body.data.copy(); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    o.parent = body.parent; o.matrix_world = body.matrix_world.copy()
    for vg in body.vertex_groups: o.vertex_groups.new(name=vg.name)
    bm = bmesh.new(); bm.from_mesh(me)
    dl = bm.verts.layers.deform.active
    names = [vg.name for vg in body.vertex_groups]
    def dom(v):
        w = v[dl]
        return names[max(w.keys(), key=lambda k: w[k])] if len(w) else ""
    H = max(v.co.z for v in bm.verts); k = H / 1.46
    neck_base = min(v.co.z for v in bm.verts if dom(v) == "neck_01") - 0.012
    band = [v.co.z for v in bm.verts if abs(v.co.x) < 0.012 and 0.30 * H < v.co.z < 0.62 * H]
    crotch_z = min(band); cut_z = crotch_z + 0.035
    sleeve = {"clavicle_l", "clavicle_r", "upperarm_l", "upperarm_r"} | ({"lowerarm_l", "lowerarm_r"} if long else set())
    torso = {"pelvis", "spine_01", "spine_02", "spine_03", "thigh_l", "thigh_r", "neck_01"}
    def ok_v(v):
        d = dom(v)
        if d in torso:
            if v.co.z < cut_z: return False
            if d == "neck_01" or abs(v.co.x) < 0.085 * k: return v.co.z < neck_base
            return True
        return d in sleeve
    import collections
    print("[tunic] excluded doms in torso band:", collections.Counter(dom(v) for v in bm.verts if cut_z < v.co.z < neck_base and not ok_v(v) and abs(v.co.x) < 0.2).most_common(8))
    drop = [f for f in bm.faces if not all(ok_v(v) for v in f.verts)]
    bmesh.ops.delete(bm, geom=drop, context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.normal_update()
    for v in bm.verts: v.co += v.normal * (0.020 if long else 0.012)
    # 허리 아래: 밑단을 세 번 늘려 무릎 길이 치마
    loop = [e for e in bm.edges if e.is_boundary and max(v.co.z for v in e.verts) < crotch_z + 0.13 * k]
    lv = {v for e in loop for v in e.verts}
    for v in lv: v.co.z = cut_z      # 밑단 가장자리를 같은 높이로 맞춘 뒤 늘린다
    cx = sum(v.co.x for v in lv) / len(lv); cy = sum(v.co.y for v in lv) / len(lv)
    be = loop
    for dz, kk in (((0.16, 1.10), (0.18, 1.08), (0.18, 1.06), (0.12, 1.04)) if long else ((0.10, 1.10), (0.11, 1.10), (0.10, 1.07))):
        res = bmesh.ops.extrude_edge_only(bm, edges=be)
        nv = [g for g in res["geom"] if isinstance(g, bmesh.types.BMVert)]
        for v in nv:
            v.co.z -= dz * k; v.co.x = cx + (v.co.x - cx) * kk; v.co.y = cy + (v.co.y - cy) * kk
        be = [g for g in res["geom"] if isinstance(g, bmesh.types.BMEdge) and all(v in nv for v in g.verts)]
    bm.normal_update()
    bm.to_mesh(me); bm.free()
    o.shape_key_clear()
    me.name = name; o.data.materials.clear(); o.data.materials.append(solid_material(name, color))
    for m in list(o.modifiers): o.modifiers.remove(m)
    mod = o.modifiers.new("Armature", "ARMATURE"); mod.object = arm
    return o

def make_beard(body, arm, eye_obj, color):
    ec = np.array([(eye_obj.matrix_world @ v.co)[:] for v in eye_obj.data.vertices])
    ez = float(ec[:, 2].mean()); ex = float(np.abs(ec[:, 0]).max()) * 0.62; ey = float(ec[:, 1].min())
    s = max(ex / 0.027, 0.6)
    mouth_z = ez - 0.068 * s; chin_z = mouth_z - 0.052 * s; top_z = mouth_z - 0.004 * s
    me = body.data.copy(); o = bpy.data.objects.new("beard", me); bpy.context.collection.objects.link(o)
    o.parent = body.parent; o.matrix_world = body.matrix_world.copy()
    for vg in body.vertex_groups: o.vertex_groups.new(name=vg.name)
    bm = bmesh.new(); bm.from_mesh(me)
    keep = []
    for f in bm.faces:
        c = f.calc_center_median()
        if chin_z - 0.004 <= c.z <= top_z and c.y < ey + 0.075 and abs(c.x) < 0.072 * s \
           and not (abs(c.x) < 0.016 * s and c.z > mouth_z - 0.020 * s and c.y < ey):   # 입술 부근 가운데는 비워 입이 보이게
            keep.append(f)
    print("[beard] ez=%.3f ey=%.3f chin_z=%.3f top_z=%.3f kept=%d / %d" % (ez, ey, chin_z, top_z, len(keep), len(bm.faces)))
    ks = set(keep)
    drop = [f for f in bm.faces if f not in ks]
    bmesh.ops.delete(bm, geom=drop, context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.normal_update()
    for v in bm.verts: v.co += v.normal * 0.007
    for v in bm.verts:                       # 윗 가장자리를 같은 높이로 (톱니 방지)
        if any(e.is_boundary for e in v.link_edges) and v.co.z > (chin_z + top_z) / 2: v.co.z = top_z
    # 아래 가장자리를 두 번 늘려 긴 수염으로
    def bottom_edges():
        return [e for e in bm.edges if e.is_boundary and min(v.co.z for v in e.verts) < chin_z + 0.020 * s and max(v.co.z for v in e.verts) < chin_z + 0.030 * s]
    be = bottom_edges()
    for (dz, xs, dy) in ((0.07, 0.99, -0.020), (0.09, 0.90, -0.034), (0.09, 0.72, -0.030), (0.06, 0.42, -0.018)):
        res = bmesh.ops.extrude_edge_only(bm, edges=be)
        nv = [g for g in res["geom"] if isinstance(g, bmesh.types.BMVert)]
        for v in nv:
            v.co.z -= dz * s; v.co.x *= xs; v.co.y += dy
        be = [g for g in res["geom"] if isinstance(g, bmesh.types.BMEdge) and all(v in nv for v in g.verts)]
    bm.normal_update()
    bm.to_mesh(me); bm.free()
    me.shade_smooth() if hasattr(me, "shade_smooth") else None
    me.name = "beard"; o.data.materials.clear(); o.data.materials.append(solid_material("beard", color, 0.95))
    o.data.materials[0].use_backface_culling = False
    for m in list(o.modifiers): o.modifiers.remove(m)
    o.shape_key_clear()
    mod = o.modifiers.new("Armature", "ARMATURE"); mod.object = arm
    return o

def apply_delete_groups(body):
    """옷이 가리는 몸 정점(Delete.* 그룹)을 지운다. 셰이프 키는 편집 모드에서 같이 정리된다."""
    groups = [g for g in body.vertex_groups if g.name.startswith("Delete.")]
    if not groups: return 0
    for m in list(body.modifiers):
        if m.type == "MASK": body.modifiers.remove(m)
    bpy.ops.object.select_all(action="DESELECT"); body.select_set(True); bpy.context.view_layer.objects.active = body
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="DESELECT")
    bpy.ops.object.mode_set(mode="OBJECT")
    n = 0
    for g in groups:
        for v in body.data.vertices:
            try:
                if g.weight(v.index) > 0.5: v.select = True; n += 1
            except RuntimeError: pass
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.delete(type="VERT"); bpy.ops.object.mode_set(mode="OBJECT")
    return n

def decimate(o, ratio):
    bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
    md = o.modifiers.new("Decimate", "DECIMATE"); md.ratio = ratio
    bpy.ops.object.modifier_move_to_index(modifier="Decimate", index=0)
    bpy.ops.object.modifier_apply(modifier="Decimate")

def glb_swap_jpeg(path):
    """glTF 내보내기가 모두 PNG 로 담으므로, 불투명 텍스처(tex_*)는 같은 이름의 JPEG 파일로 바꿔 끼운다. 'worry' 등 나머지는 건드리지 않는다."""
    import struct
    b = open(path, "rb").read()
    jl = struct.unpack_from("<I", b, 12)[0]; j = json.loads(b[20:20 + jl])
    bo = 20 + jl + 8; binlen = struct.unpack_from("<I", b, 20 + jl)[0]; binb = b[bo:bo + binlen]
    repl = {}
    for im in j.get("images", []):
        if im["name"].startswith("tex_"):
            jp = os.path.join(WORK, im["name"] + ".jpg")
            if os.path.exists(jp):
                repl[im["bufferView"]] = open(jp, "rb").read(); im["mimeType"] = "image/jpeg"
    out = bytearray()
    for i, bv in enumerate(j["bufferViews"]):
        data = repl.get(i, binb[bv.get("byteOffset", 0): bv.get("byteOffset", 0) + bv["byteLength"]])
        while len(out) % 4: out.append(0)
        bv["byteOffset"] = len(out); bv["byteLength"] = len(data); out += data
    while len(out) % 4: out.append(0)
    j["buffers"][0]["byteLength"] = len(out)
    js = json.dumps(j, separators=(",", ":")).encode()
    while len(js) % 4: js += b" "
    total = 12 + 8 + len(js) + 8 + len(out)
    open(path, "wb").write(struct.pack("<III", 0x46546C67, 2, total) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(out), 0x004E4942) + bytes(out))

# ---------------------------------------------------------------------------------------------
def main_one(name):
    reset_scene()
    global CUR; CUR = name
    spec = SPECS[name]
    base, arm = build_human(name, spec, "game_engine")
    print("ARM LOC", tuple(arm.location), "BASE", base.name)
    parts = {}
    for o in list(bpy.data.objects):
        if o.type != "MESH" or o is base: continue
        short = o.name.split(".")[-1]
        key = {"low-poly": "eyes", "eyebrow001": "brows", "eyebrow004": "brows", "eyelashes01": "lashes"}.get(short)
        if short.startswith("male"): key = "body"
        elif short in ("short02", "short04", "long01"): key = "hair"
        elif short.startswith("donitz") or short.startswith("Monk"): key = "robe"
        if key: o.name = key; o.data.name = key; parts[key] = o
    print("PARTS", list(parts))
    body = parts["body"]
    # MPFB 2.0-b1 은 소문자 asset_type("clothes") 로 부르면 프록시에 '옷 가림' 그룹을 안 옮긴다 → 직접 옮긴다
    from mpfb.services.clothesservice import ClothesService
    for vg in list(base.vertex_groups):
        if vg.name.startswith("Delete."):
            ClothesService.interpolate_vertex_group_from_basemesh_to_clothes(base, body, vg.name, mhclo_full_path=None)
    print("[proxy groups]", [g.name for g in body.vertex_groups if g.name.startswith("Delete")])
    # 맨몸 위에 표정 키 → 이후 옷이 가리는 정점 삭제
    add_worry(parts, parts["eyes"])
    if "robe" in parts:
        n = apply_delete_groups(body); print("deleted body verts under robe:", n)
        decimate(parts["robe"], 0.55)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.data.objects.remove(base, do_unlink=True)
    # 모델링 의상
    if spec.get("tunic"): parts["robe" if spec.get("tunic_long") else "tunic"] = make_tunic(body, arm, spec["tunic_color"], long=bool(spec.get("tunic_long")), name="robe" if spec.get("tunic_long") else "tunic")
    if spec.get("beard"): parts["beard"] = make_beard(body, arm, parts["eyes"], (0.93, 0.93, 0.91))
    # 마스크 모디파이어(몸 프록시)는 이미 정리됨. 나머지 오브젝트의 MASK 도 제거
    for o in parts.values():
        for m in list(o.modifiers):
            if m.type == "MASK": o.modifiers.remove(m)
    # 텍스처
    sk = first_image(body); shrink(sk, TEXMAX); tint_image(sk, spec["skin_tint"]); to_jpeg(sk)
    set_opaque(body)
    ei = first_image(parts["eyes"])
    alt = os.path.join(os.path.dirname(bpy.utils.user_resource("CONFIG")), "mpfb", "data", "eyes", "materials", spec["eyes"] + "_eye.png")
    if os.path.exists(alt):
        ni = bpy.data.images.load(alt)
        for m, n, im in mat_images(parts["eyes"]): n.image = ni
        ei = ni
    shrink(ei, 256); to_jpeg(ei); set_opaque(parts["eyes"])
    hi = first_image(parts["hair"]); shrink(hi, 512); recolor_hair(hi, spec["hair_color"]); fix_alpha(parts["hair"]); set_clip(parts["hair"], 0.4)
    for k in ("brows", "lashes"):
        im = first_image(parts[k])
        if k == "brows": recolor_lum(im, spec["hair_color"], 0.55, 1.0, mask_alpha=True)
        fix_alpha(parts[k]); set_clip(parts[k], 0.3)
    if "robe" in parts and spec["clothes"]:
        ri = first_image(parts["robe"]); shrink(ri, TEXMAX); recolor_lum(ri, (0.86, 0.80, 0.66), 0.55, 1.0); to_jpeg(ri)
        for m in parts["robe"].data.materials:
            nt = m.node_tree
            for l in list(nt.links):
                if l.to_socket.name in ("Normal", "Alpha"): nt.links.remove(l)
        set_opaque(parts["robe"])
    for o in parts.values():
        for m in o.data.materials:
            if m and m.use_nodes:
                bs = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
                if bs:
                    bs.inputs["Metallic"].default_value = 0.0
                    if "Roughness" in bs.inputs: bs.inputs["Roughness"].default_value = 0.85
                    if "Specular IOR Level" in bs.inputs: bs.inputs["Specular IOR Level"].default_value = 0.15
    # 포즈·애니메이션
    make_actions(arm, kneel_ok=True, lie_ok=True)
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    out = os.path.join(OUTDIR, name + ".glb")
    export_glb(out, [arm] + meshes)
    glb_swap_jpeg(out)
    print("EXPORTED", out, os.path.getsize(out))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, name + ".blend"))

if __name__ == "__main__":
    for n in (["esau", "abraham_old"] if WHICH == "all" else [WHICH]):
        main_one(n)
