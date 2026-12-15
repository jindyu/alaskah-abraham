# 공용 렌더 틀 (지휘자 소유, 연주자는 고치지 않는다)
# blender -b --factory-startup --python render_actor.py -- <actor.glb> <out_dir>
# glb 를 불러와 정면·측면·3/4·얼굴 클로즈업, 그리고 액션(포즈)마다 3/4 한 장씩 찍는다. 삼각형 수를 출력한다.
import bpy, sys, os, math
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
GLB, OUT = argv[0], argv[1]
os.makedirs(OUT, exist_ok=True)
name = os.path.splitext(os.path.basename(GLB))[0]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
sc = bpy.context.scene

# glTF 가져오기가 뼈 표시용으로 만드는 숨은 Icosphere 등은 뺀다 (보이는 메시만)
meshes = [o for o in sc.objects if o.type == "MESH" and o.visible_get()]
for o in sc.objects:
    if o.type == "MESH" and o not in meshes:
        o.hide_render = True
tris = 0
dg = bpy.context.evaluated_depsgraph_get()
for o in meshes:
    m = o.evaluated_get(dg).to_mesh()
    m.calc_loop_triangles()
    tris += len(m.loop_triangles)
    o.evaluated_get(dg).to_mesh_clear()
arms = [o for o in sc.objects if o.type == "ARMATURE"]
actions = sorted(a.name for a in bpy.data.actions)
print(f"[render_actor] {name}: meshes={len(meshes)} tris={tris} armatures={len(arms)} actions={actions}")

def bounds():
    lo = Vector((1e9, 1e9, 1e9)); hi = Vector((-1e9, -1e9, -1e9))
    dg = bpy.context.evaluated_depsgraph_get()
    for o in meshes:
        e = o.evaluated_get(dg)
        m = e.to_mesh()
        for v in m.vertices:
            w = e.matrix_world @ v.co
            lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
        e.to_mesh_clear()
    return lo, hi

# 렌더 설정: Workbench, 재질 색, 스튜디오 빛 + 외곽선 약하게 (형태·비율·색을 보기 위한 판정용)
sc.render.engine = "BLENDER_WORKBENCH"
sh = sc.display.shading
sh.light = "STUDIO"
sh.color_type = "MATERIAL"
sh.show_shadows = True
sh.show_cavity = True
sh.show_object_outline = True
sc.render.resolution_x = 900
sc.render.resolution_y = 1200
sc.render.film_transparent = False
world = bpy.data.worlds.new("w"); sc.world = world
world.color = (0.62, 0.6, 0.58)

cam_data = bpy.data.cameras.new("cam"); cam = bpy.data.objects.new("cam", cam_data)
sc.collection.objects.link(cam); sc.camera = cam
cam_data.lens = 70

def shoot(tag, az_deg, focus, dist, elev=0.0):
    az = math.radians(az_deg)
    # 앞 = -Y (glTF +Z 가 Blender -Y 로 들어옴). az 0 = 정면
    pos = focus + Vector((math.sin(az) * dist, -math.cos(az) * dist, elev))
    cam.location = pos
    cam.rotation_euler = (focus - pos).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, f"{name}_{tag}.png")
    bpy.ops.render.render(write_still=True)

def frame_all(tag_prefix):
    lo, hi = bounds()
    c = (lo + hi) / 2; h = max(hi.z - lo.z, 0.3)
    r = max((hi - lo).length / 2, 0.3)          # 경계구 반지름: 누운 자세도 화면에 들어오게
    fov = 2 * math.atan(36 / 2 / cam_data.lens) * (900 / 1200)  # 좁은 쪽(가로) 시야 근사
    d = r / math.sin(fov / 2) * 0.8
    return c, h, d

def set_action(act_name):
    for a in arms:
        if a.animation_data is None:
            a.animation_data_create()
        a.animation_data.action = bpy.data.actions.get(act_name) if act_name else None
        if not act_name:
            for pb in a.pose.bones:
                pb.matrix_basis.identity()
    sc.frame_set(1)
    bpy.context.view_layer.update()

# 휴지 자세(액션 없음)
set_action(None)
c, h, d = frame_all("rest")
shoot("front", 0, c, d)
shoot("side", 90, c, d)
shoot("three_quarter", 35, c, d)
lo, hi = bounds()
head = Vector((c.x, c.y, hi.z - h * 0.09))
shoot("face", 15, head, h * 0.55)
# 표정: 셰이프 키 'worry' 가 있으면 1 로 올려 한 장 더
keyed = [o for o in meshes if o.data.shape_keys and "worry" in o.data.shape_keys.key_blocks]
for o in keyed:
    o.data.shape_keys.key_blocks["worry"].value = 1.0
if keyed:
    shoot("face_worry", 15, head, h * 0.55)
    for o in keyed:
        o.data.shape_keys.key_blocks["worry"].value = 0.0
print(f"[render_actor] {name}: worry_shape_key={'yes' if keyed else 'no'}")

for act in actions:
    set_action(act)
    c, h, d = frame_all(act)
    shoot(f"pose_{act}", 35, c, d, elev=d * 0.35)
print("[render_actor] done", OUT)
