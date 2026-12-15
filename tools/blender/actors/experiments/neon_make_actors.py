
#!/usr/bin/env python3
"""
Procedural stylized low-poly character generator for Blender 4.0.2.
Generates `esau` (15yo hunter boy) and `abraham_old` (175yo patriarch)
with a shared 21-bone humanoid rig, named actions, `worry` shape key,
and exports `.glb` and `.blend` files in clean isolated scenes.

Usage:
    blender -b --factory-startup --python make_actors.py -- --out <out_dir>
"""

import argparse
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector


# ---------------------------------------------------------------------------
# CLI & Scene Utilities
# ---------------------------------------------------------------------------

def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1:]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Generate Esau and Old Abraham actors.")
    parser.add_argument("--out", required=True, help="Output directory for .glb and .blend files.")
    return parser.parse_args(argv)


def reset_scene(fps=24, frame_end=85):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps = fps
    sc.frame_start = 1
    sc.frame_end = frame_end
    sc.frame_set(1)
    return sc


def make_material(name, color_rgb, roughness=0.78, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    r, g, b = color_rgb
    mat.diffuse_color = (r, g, b, 1.0)
    mat.roughness = roughness
    mat.metallic = metallic
    nt = mat.node_tree
    bsdf = None
    for node in nt.nodes:
        if node.type == "BSDF_PRINCIPLED":
            bsdf = node
            break
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (r, g, b, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


def smoothstep(edge0, edge1, x):
    if abs(edge1 - edge0) < 1e-8:
        return 1.0 if x >= edge1 else 0.0
    t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


# ---------------------------------------------------------------------------
# Sculpted BMesh Builder with Per-Vertex Metadata & Worry Deltas
# ---------------------------------------------------------------------------

class SculptMesh:
    """Builds faceted low-poly anatomy in bmesh while tracking per-vertex
    skinning region tags and `worry` expression deltas."""

    def __init__(self, name, materials):
        self.name = name
        self.materials = materials
        self.mat_index = {m.name: i for i, m in enumerate(materials)}
        self.bm = bmesh.new()
        self.meta_layer = self.bm.verts.layers.int.new("meta_id")
        self.meta_table = []

    def _add_vert(self, co, region="torso", weight_hint=None, worry_delta=None):
        v = self.bm.verts.new(Vector(co))
        mid = len(self.meta_table)
        self.meta_table.append({
            "region": region,
            "hint": weight_hint if weight_hint is not None else {},
            "worry": Vector(worry_delta) if worry_delta is not None else Vector((0.0, 0.0, 0.0)),
        })
        v[self.meta_layer] = mid
        return v

    def _safe_face(self, verts, mat_idx, smooth=False):
        clean = []
        for v in verts:
            if not clean or clean[-1] != v:
                clean.append(v)
        if len(clean) >= 2 and clean[0] == clean[-1]:
            clean.pop()
        if len(clean) < 3 or len(set(clean)) < 3:
            return None
        try:
            f = self.bm.faces.new(clean)
            f.material_index = mat_idx
            f.smooth = smooth
            return f
        except ValueError:
            return None

    def add_loft(
        self,
        rings,
        mat_name,
        region="torso",
        ring_hints=None,
        ring_worries=None,
        cap_start=True,
        cap_end=True,
        smooth=False,
        recalc_normals=True,
    ):
        """Loft a list of closed 3D coordinate rings (each with identical len N >= 3)."""
        mat_idx = self.mat_index[mat_name]
        num_rings = len(rings)
        if num_rings < 2:
            return []
        seg_n = len(rings[0])
        bm_rings = []
        for r_i, ring in enumerate(rings):
            hint = ring_hints[r_i] if ring_hints is not None else None
            worry_ring = ring_worries[r_i] if ring_worries is not None else None
            bm_r = []
            for s_i, co in enumerate(ring):
                wd = worry_ring[s_i] if worry_ring is not None else None
                bm_r.append(self._add_vert(co, region=region, weight_hint=hint, worry_delta=wd))
            bm_rings.append(bm_r)

        faces = []
        for r_i in range(num_rings - 1):
            r0 = bm_rings[r_i]
            r1 = bm_rings[r_i + 1]
            for s_i in range(seg_n):
                s_next = (s_i + 1) % seg_n
                f = self._safe_face([r0[s_i], r0[s_next], r1[s_next], r1[s_i]], mat_idx, smooth=smooth)
                if f is not None:
                    faces.append(f)

        if cap_start:
            c0 = sum((Vector(p) for p in rings[0]), Vector()) / seg_n
            h0 = ring_hints[0] if ring_hints is not None else None
            w0 = (
                sum((Vector(w) for w in ring_worries[0]), Vector()) / seg_n
                if ring_worries is not None else None
            )
            vc0 = self._add_vert(c0, region=region, weight_hint=h0, worry_delta=w0)
            r0 = bm_rings[0]
            for s_i in range(seg_n):
                s_next = (s_i + 1) % seg_n
                f = self._safe_face([vc0, r0[s_next], r0[s_i]], mat_idx, smooth=smooth)
                if f is not None:
                    faces.append(f)

        if cap_end:
            c1 = sum((Vector(p) for p in rings[-1]), Vector()) / seg_n
            h1 = ring_hints[-1] if ring_hints is not None else None
            w1 = (
                sum((Vector(w) for w in ring_worries[-1]), Vector()) / seg_n
                if ring_worries is not None else None
            )
            vc1 = self._add_vert(c1, region=region, weight_hint=h1, worry_delta=w1)
            r1 = bm_rings[-1]
            for s_i in range(seg_n):
                s_next = (s_i + 1) % seg_n
                f = self._safe_face([vc1, r1[s_i], r1[s_next]], mat_idx, smooth=smooth)
                if f is not None:
                    faces.append(f)

        if recalc_normals and faces:
            bmesh.ops.recalc_face_normals(self.bm, faces=faces)
        return faces

    def add_tube(
        self,
        points,
        radii_xy,
        segs,
        mat_name,
        region="torso",
        hints=None,
        worries=None,
        ref_up=Vector((0.0, -1.0, 0.0)),
        profile_fn=None,
        cap_start=True,
        cap_end=True,
        smooth=False,
    ):
        """Swept organic tube along a 3D polyline using twist-free parallel transport."""
        n_pts = len(points)
        pts = [Vector(p) for p in points]
        tangents = []
        for i in range(n_pts):
            if i == 0:
                t = pts[1] - pts[0]
            elif i == n_pts - 1:
                t = pts[-1] - pts[-2]
            else:
                t = (pts[i + 1] - pts[i]).normalized() + (pts[i] - pts[i - 1]).normalized()
            if t.length < 1e-6:
                t = Vector((0.0, 0.0, 1.0))
            tangents.append(t.normalized())

        t0 = tangents[0]
        n0 = ref_up - t0 * ref_up.dot(t0)
        if n0.length < 1e-5:
            fallback = Vector((1.0, 0.0, 0.0))
            n0 = fallback - t0 * fallback.dot(t0)
        n0.normalize()
        b0 = t0.cross(n0).normalized()

        frames = [(n0, b0)]
        cur_n, cur_b = n0, b0
        for i in range(1, n_pts):
            rot = tangents[i - 1].rotation_difference(tangents[i])
            cur_n = (rot @ cur_n)
            cur_n = cur_n - tangents[i] * cur_n.dot(tangents[i])
            if cur_n.length < 1e-5:
                cur_n = Vector((1.0, 0.0, 0.0))
            cur_n.normalize()
            cur_b = tangents[i].cross(cur_n).normalized()
            frames.append((cur_n, cur_b))

        rings = []
        ring_worries = [] if worries is not None else None
        for i, p in enumerate(pts):
            rx, ry = radii_xy[i]
            rx = max(rx, 0.0008)
            ry = max(ry, 0.0008)
            fn, fb = frames[i]
            u_param = i / max(1, n_pts - 1)
            ring = []
            for s in range(segs):
                th = 2.0 * math.pi * s / segs
                mod = profile_fn(th, u_param) if profile_fn is not None else 1.0
                c = math.cos(th) * rx * mod
                sn = math.sin(th) * ry * mod
                ring.append(p + fn * c + fb * sn)
            rings.append(ring)
            if ring_worries is not None:
                wd = Vector(worries[i])
                ring_worries.append([wd.copy() for _ in range(segs)])

        return self.add_loft(
            rings,
            mat_name=mat_name,
            region=region,
            ring_hints=hints,
            ring_worries=ring_worries,
            cap_start=cap_start,
            cap_end=cap_end,
            smooth=smooth,
        )

    def add_ellipsoid(
        self,
        center,
        radii,
        segs,
        rings_n,
        mat_name,
        region="head",
        hint=None,
        worry_delta=None,
        rot_euler=None,
        smooth=False,
    ):
        """Faceted sculpted ellipsoid/cushion with clean poles."""
        c = Vector(center)
        rx, ry, rz = radii
        rot = Euler(rot_euler, "XYZ").to_matrix() if rot_euler is not None else Matrix.Identity(3)
        rings = []
        ring_hints = []
        ring_worries = [] if worry_delta is not None else None
        for r_i in range(rings_n):
            v = (r_i + 0.5) / rings_n
            phi = -0.5 * math.pi + math.pi * v
            z = math.sin(phi) * rz
            rad = max(math.cos(phi), 0.05)
            ring = []
            for s in range(segs):
                th = 2.0 * math.pi * s / segs
                local = Vector((math.cos(th) * rx * rad, math.sin(th) * ry * rad, z))
                ring.append(c + rot @ local)
            rings.append(ring)
            ring_hints.append(hint)
            if ring_worries is not None:
                wd = Vector(worry_delta)
                ring_worries.append([wd.copy() for _ in range(segs)])
        return self.add_loft(
            rings,
            mat_name=mat_name,
            region=region,
            ring_hints=ring_hints,
            ring_worries=ring_worries,
            cap_start=True,
            cap_end=True,
            smooth=smooth,
        )

    def add_tuft(
        self,
        base_pos,
        direction,
        length,
        width_x,
        thick_y,
        mat_name,
        region="head",
        hint=None,
        worry_fn=None,
        segs=3,
        steps=3,
        curl_vec=Vector((0.0, 0.0, 0.0)),
    ):
        """Sculpted tapered low-poly tuft for hair locks, fur spikes, and beard ridges."""
        d = Vector(direction).normalized()
        pts = []
        radii = []
        worries = [] if worry_fn is not None else None
        for i in range(steps):
            t = i / max(1, steps - 1)
            pos = Vector(base_pos) + d * (length * t) + Vector(curl_vec) * (t * t)
            pts.append(pos)
            taper = (1.0 - 0.85 * (t ** 1.25)) * (0.85 + 0.25 * math.sin(t * math.pi))
            radii.append((max(width_x * taper, 0.002), max(thick_y * taper, 0.002)))
            if worries is not None:
                worries.append(worry_fn(t, pos))
        hints = [hint] * steps if hint is not None else None
        return self.add_tube(
            pts,
            radii,
            segs=segs,
            mat_name=mat_name,
            region=region,
            hints=hints,
            worries=worries,
            ref_up=Vector((0.0, -1.0, 0.0)),
            cap_start=True,
            cap_end=True,
        )

    def to_object(self, scene, add_worry_shape_key=False):
        mesh = bpy.data.meshes.new(self.name)
        self.bm.verts.ensure_lookup_table()
        self.bm.verts.index_update()
        index_meta = [self.meta_table[v[self.meta_layer]] for v in self.bm.verts]
        self.bm.to_mesh(mesh)
        self.bm.free()

        for m in self.materials:
            mesh.materials.append(m)
        mesh.update()

        obj = bpy.data.objects.new(self.name, mesh)
        scene.collection.objects.link(obj)

        if add_worry_shape_key:
            basis = obj.shape_key_add(name="Basis", from_mix=False)
            worry = obj.shape_key_add(name="worry", from_mix=False)
            obj.data.shape_keys.use_relative = True
            worry.value = 0.0
            for i, meta in enumerate(index_meta):
                wd = meta["worry"]
                if wd.length_squared > 1e-10:
                    worry.data[i].co = basis.data[i].co + wd

        return obj, index_meta


# ---------------------------------------------------------------------------
# Shared 21-Bone Humanoid Armature & Exact World-Space Pose Math
# ---------------------------------------------------------------------------

BONE_HIERARCHY = [
    ("hips", None),
    ("spine", "hips"),
    ("chest", "spine"),
    ("neck", "chest"),
    ("head", "neck"),
    ("shoulder.L", "chest"),
    ("upper_arm.L", "shoulder.L"),
    ("forearm.L", "upper_arm.L"),
    ("hand.L", "forearm.L"),
    ("shoulder.R", "chest"),
    ("upper_arm.R", "shoulder.R"),
    ("forearm.R", "upper_arm.R"),
    ("hand.R", "forearm.R"),
    ("thigh.L", "hips"),
    ("shin.L", "thigh.L"),
    ("foot.L", "shin.L"),
    ("toe.L", "foot.L"),
    ("thigh.R", "hips"),
    ("shin.R", "thigh.R"),
    ("foot.R", "shin.R"),
    ("toe.R", "foot.R"),
]


def build_armature(scene, rig_name, joint_coords):
    """Build the shared 21-bone humanoid skeleton with deterministic rolls."""
    arm_data = bpy.data.armatures.new(rig_name)
    arm_obj = bpy.data.objects.new(rig_name, arm_data)
    scene.collection.objects.link(arm_obj)

    bpy.context.view_layer.objects.active = arm_obj
    arm_obj.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")

    ebones = {}
    for bname, parent_name in BONE_HIERARCHY:
        head_co, tail_co = joint_coords[bname]
        eb = arm_data.edit_bones.new(bname)
        eb.head = Vector(head_co)
        eb.tail = Vector(tail_co)
        eb.use_connect = False
        if parent_name is not None:
            eb.parent = ebones[parent_name]
        eb.align_roll(Vector((0.0, -1.0, 0.0)))
        ebones[bname] = eb

    bpy.ops.object.mode_set(mode="OBJECT")
    arm_obj.select_set(False)

    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "QUATERNION"

    return arm_obj


def compute_local_pose_quat(arm_obj, bone_name, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    """Convert intuitive character-space XYZ Euler angles (degrees) into the
    exact pose-bone local quaternion independent of bone roll.
      +X: torso/head pitches forward (-Y); hanging limb swings backward (+Y)
      -X: torso leans back (+Y, -90=lying on back); hanging limb swings forward (-Y)
      +Y: torso leans left (+X); hanging limb swings right (-X)
      +Z: turns face/front (-Y) toward left (+X)
    """
    m_rest = arm_obj.data.bones[bone_name].matrix_local.to_3x3()
    r_world = (
        Matrix.Rotation(math.radians(rz_deg), 3, "Z")
        @ Matrix.Rotation(math.radians(ry_deg), 3, "Y")
        @ Matrix.Rotation(math.radians(rx_deg), 3, "X")
    )
    r_local = m_rest.inverted() @ r_world @ m_rest
    return r_local.to_quaternion()


def compute_local_pose_loc(arm_obj, bone_name, world_delta):
    m_rest = arm_obj.data.bones[bone_name].matrix_local.to_3x3()
    return m_rest.inverted() @ Vector(world_delta)


def create_pose_action(arm_obj, act_name, keyframes, linear=False):
    """Create a pure bone-driven Action via Blender Data API.
    `keyframes`: list of (frame, pose_dict) where pose_dict maps
    bone_name -> (rx_deg, ry_deg, rz_deg) and optional '_hips_loc' -> (dx, dy, dz).
    """
    action = bpy.data.actions.new(name=act_name)
    action.use_fake_user = True
    action.id_root = "OBJECT"

    bone_names = [b for b, _ in BONE_HIERARCHY]
    interp = "LINEAR" if linear else "BEZIER"

    # Hips translation fcurves
    loc_fcs = [
        action.fcurves.new(data_path='pose.bones["hips"].location', index=i)
        for i in range(3)
    ]
    for fc in loc_fcs:
        fc.keyframe_points.add(len(keyframes))

    for k_i, (frame, pdict) in enumerate(keyframes):
        w_loc = pdict.get("_hips_loc", (0.0, 0.0, 0.0))
        l_loc = compute_local_pose_loc(arm_obj, "hips", w_loc)
        for ax in range(3):
            kp = loc_fcs[ax].keyframe_points[k_i]
            kp.co = (float(frame), float(l_loc[ax]))
            kp.interpolation = interp
    for fc in loc_fcs:
        fc.update()

    # Bone rotation fcurves
    for bname in bone_names:
        rot_fcs = [
            action.fcurves.new(data_path=f'pose.bones["{bname}"].rotation_quaternion', index=i)
            for i in range(4)
        ]
        for fc in rot_fcs:
            fc.keyframe_points.add(len(keyframes))

        prev_q = None
        for k_i, (frame, pdict) in enumerate(keyframes):
            rx, ry, rz = pdict.get(bname, (0.0, 0.0, 0.0))
            q = compute_local_pose_quat(arm_obj, bname, rx, ry, rz)
            if prev_q is not None and prev_q.dot(q) < 0.0:
                q = -q
            prev_q = q
            for ax in range(4):
                kp = rot_fcs[ax].keyframe_points[k_i]
                kp.co = (float(frame), float(q[ax]))
                kp.interpolation = interp
        for fc in rot_fcs:
            fc.update()

    return action


def attach_actions_to_armature(arm_obj, actions):
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()
    ad = arm_obj.animation_data
    for act in actions:
        track = ad.nla_tracks.new()
        track.name = act.name
        strip = track.strips.new(act.name, 1, act)
        strip.name = act.name
    ad.use_nla = False
    if actions:
        ad.action = actions[0]


# ---------------------------------------------------------------------------
# Direct Analytical Skinning (4-Influence Normalized, Zero Heat-Weight Errors)
# ---------------------------------------------------------------------------

def bind_mesh_to_armature(obj, arm_obj, index_meta, joints, is_long_robe=False):
    """Assign smooth, anatomically partitioned vertex weights directly."""
    obj.parent = arm_obj
    obj.parent_type = "OBJECT"
    mod = obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj

    vgroups = {}
    for bname, _ in BONE_HIERARCHY:
        vgroups[bname] = obj.vertex_groups.new(name=bname)

    z_hips = joints["hips"][0][2]
    z_spine = joints["spine"][0][2]
    z_chest = joints["chest"][0][2]
    z_neck = joints["neck"][0][2]
    z_head = joints["head"][0][2]

    sh_L = Vector(joints["shoulder.L"][0])
    ua_L = Vector(joints["upper_arm.L"][0])
    el_L = Vector(joints["forearm.L"][0])
    wr_L = Vector(joints["hand.L"][0])

    sh_R = Vector(joints["shoulder.R"][0])
    ua_R = Vector(joints["upper_arm.R"][0])
    el_R = Vector(joints["forearm.R"][0])
    wr_R = Vector(joints["hand.R"][0])

    hip_L = Vector(joints["thigh.L"][0])
    kn_L = Vector(joints["shin.L"][0])
    an_L = Vector(joints["foot.L"][0])
    to_L = Vector(joints["toe.L"][0])

    hip_R = Vector(joints["thigh.R"][0])
    kn_R = Vector(joints["shin.R"][0])
    an_R = Vector(joints["foot.R"][0])
    to_R = Vector(joints["toe.R"][0])

    def proj_t(p, a, b):
        ab = b - a
        l2 = ab.length_squared
        if l2 < 1e-8:
            return 0.0
        return (p - a).dot(ab) / l2

    def add_w(d, bone, w):
        if w > 1e-5:
            d[bone] = d.get(bone, 0.0) + w

    mesh = obj.data
    for vi, v in enumerate(mesh.vertices):
        co = v.co
        meta = index_meta[vi]
        region = meta["region"]
        hint = meta["hint"]
        w = {}

        if "fixed_bone" in hint:
            add_w(w, hint["fixed_bone"], 1.0)

        elif region == "head":
            if co.z >= z_head - 0.015:
                add_w(w, "head", 1.0)
            else:
                t = smoothstep(z_neck - 0.015, z_head - 0.01, co.z)
                add_w(w, "head", t)
                add_w(w, "neck", 1.0 - t)

        elif region == "beard":
            # Upper beard follows head, mid flows through neck, lower rests on chest
            t_head = smoothstep(z_neck - 0.06, z_head - 0.02, co.z)
            t_chest = 1.0 - smoothstep(z_chest - 0.08, z_neck + 0.01, co.z)
            t_neck = max(0.0, 1.0 - t_head - t_chest)
            add_w(w, "head", t_head)
            add_w(w, "neck", t_neck)
            add_w(w, "chest", t_chest)

        elif region == "neck":
            t_h = smoothstep(z_neck + 0.01, z_head + 0.01, co.z)
            t_c = 1.0 - smoothstep(z_chest - 0.02, z_neck + 0.02, co.z)
            t_n = max(0.05, 1.0 - t_h - t_c)
            add_w(w, "head", t_h)
            add_w(w, "neck", t_n)
            add_w(w, "chest", t_c)

        elif region in ("arm_L", "arm_R"):
            side = "L" if region == "arm_L" else "R"
            sh, ua, el, wr = (sh_L, ua_L, el_L, wr_L) if side == "L" else (sh_R, ua_R, el_R, wr_R)
            t_ua = proj_t(co, ua, el)
            t_fa = proj_t(co, el, wr)
            if t_ua < 0.05:
                b = smoothstep(-0.22, 0.08, t_ua)
                add_w(w, f"upper_arm.{side}", b)
                add_w(w, f"shoulder.{side}", 1.0 - b)
            elif t_ua < 0.85:
                add_w(w, f"upper_arm.{side}", 1.0)
            elif t_fa < 0.18:
                b = smoothstep(0.82, 1.0, t_ua) * 0.5 + smoothstep(0.0, 0.18, t_fa) * 0.5
                add_w(w, f"forearm.{side}", b)
                add_w(w, f"upper_arm.{side}", 1.0 - b)
            elif t_fa < 0.88:
                add_w(w, f"forearm.{side}", 1.0)
            else:
                b = smoothstep(0.86, 1.04, t_fa)
                add_w(w, f"hand.{side}", b)
                add_w(w, f"forearm.{side}", 1.0 - b)

        elif region in ("hand_L", "hand_R"):
            side = "L" if region == "hand_L" else "R"
            add_w(w, f"hand.{side}", 1.0)

        elif region in ("leg_L", "leg_R"):
            side = "L" if region == "leg_L" else "R"
            hp, kn, an, to = (hip_L, kn_L, an_L, to_L) if side == "L" else (hip_R, kn_R, an_R, to_R)
            z = co.z
            if z > hp.z - 0.02:
                b = smoothstep(hp.z - 0.02, hp.z + 0.06, z)
                add_w(w, "hips", b)
                add_w(w, f"thigh.{side}", 1.0 - b)
            elif z > kn.z + 0.045:
                add_w(w, f"thigh.{side}", 1.0)
            elif z > kn.z - 0.045:
                b = smoothstep(kn.z + 0.045, kn.z - 0.045, z)
                add_w(w, f"shin.{side}", b)
                add_w(w, f"thigh.{side}", 1.0 - b)
            elif z > an.z + 0.025:
                add_w(w, f"shin.{side}", 1.0)
            elif z > an.z - 0.02:
                b = smoothstep(an.z + 0.025, an.z - 0.02, z)
                add_w(w, f"foot.{side}", b)
                add_w(w, f"shin.{side}", 1.0 - b)
            else:
                # Foot / toe split along -Y forward
                b = smoothstep(to.y + 0.025, to.y - 0.02, co.y)
                add_w(w, f"toe.{side}", b)
                add_w(w, f"foot.{side}", 1.0 - b)

        elif region == "skirt":
            # Softly drapes over hips, thighs, and (for Abraham's long robe) shins
            z = co.z
            lr = smoothstep(-0.075, 0.075, co.x)  # 1 = Left (+X), 0 = Right (-X)
            if z >= z_hips - 0.01:
                t_sp = smoothstep(z_hips - 0.01, z_spine + 0.05, z)
                add_w(w, "spine", t_sp)
                add_w(w, "hips", 1.0 - t_sp)
            else:
                hip_mix = smoothstep(z_hips - 0.16, z_hips, z)
                leg_mix = 1.0 - hip_mix
                add_w(w, "hips", hip_mix)
                if is_long_robe and z < kn_L.z + 0.05:
                    shin_t = smoothstep(kn_L.z + 0.05, kn_L.z - 0.07, z)
                    thigh_t = 1.0 - shin_t
                    add_w(w, "thigh.L", leg_mix * thigh_t * lr)
                    add_w(w, "thigh.R", leg_mix * thigh_t * (1.0 - lr))
                    add_w(w, "shin.L", leg_mix * shin_t * lr)
                    add_w(w, "shin.R", leg_mix * shin_t * (1.0 - lr))
                else:
                    add_w(w, "thigh.L", leg_mix * lr)
                    add_w(w, "thigh.R", leg_mix * (1.0 - lr))

        else:
            # Torso / tunic / shawl / belt / shoulder pelt
            z = co.z
            if z < z_spine:
                t = smoothstep(z_hips - 0.04, z_spine + 0.03, z)
                add_w(w, "spine", t)
                add_w(w, "hips", 1.0 - t)
            elif z < z_chest:
                t = smoothstep(z_spine - 0.02, z_chest + 0.02, z)
                add_w(w, "chest", t)
                add_w(w, "spine", 1.0 - t)
            else:
                # Upper chest blends subtly into neck near center and shoulders at sides
                t_nk = smoothstep(z_neck - 0.03, z_neck + 0.04, z) * (1.0 - smoothstep(0.05, 0.11, abs(co.x)))
                sh_side = smoothstep(0.11, 0.18, abs(co.x)) * smoothstep(z_chest - 0.06, z_chest + 0.05, z) * 0.65
                add_w(w, "neck", t_nk)
                if co.x >= 0.0:
                    add_w(w, "shoulder.L", sh_side)
                else:
                    add_w(w, "shoulder.R", sh_side)
                add_w(w, "chest", max(0.15, 1.0 - t_nk - sh_side))

        # Keep top 4 influences and normalize (glTF 2.0 best practice)
        items = sorted(w.items(), key=lambda kv: kv[1], reverse=True)[:4]
        total = sum(val for _, val in items)
        if total < 1e-6:
            items = [("hips", 1.0)]
            total = 1.0
        for bname, val in items:
            vgroups[bname].add([vi], val / total, "REPLACE")


def bind_rigid_prop(prop_obj, arm_obj, bone_name):
    """Attach a separate prop object rigidly to a single bone via Armature skinning
    so glTF export/import preserves exact placement across all poses."""
    prop_obj.parent = arm_obj
    prop_obj.parent_type = "OBJECT"
    mod = prop_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj
    vg = prop_obj.vertex_groups.new(name=bone_name)
    all_verts = list(range(len(prop_obj.data.vertices)))
    if all_verts:
        vg.add(all_verts, 1.0, "REPLACE")


# ---------------------------------------------------------------------------
# Sculpted Head & Expressive Face Builder (Shared Core, Character-Customized)
# ---------------------------------------------------------------------------

def build_head_and_face(sm, cfg):
    """Build an anatomically sculpted stylized head with recessed eye sockets,
    cheekbones, nose, ears, 3D eyes/eyelids, bold sculpted eyebrows, and lips.
    All facial elements encode clear `worry` expression deltas."""
    cz = cfg["head_base_z"]
    hh = cfg["head_h"]
    hw = cfg["head_w"]
    hd = cfg["head_d"]
    fy = cfg["head_y"]
    skin = cfg["mat_skin"]
    lip = cfg["mat_lip"]
    mouth_in = cfg["mat_mouth_in"]
    brow_mat = cfg["mat_brow"]
    eye_w = cfg["mat_eye_w"]
    eye_d = cfg["mat_eye_d"]
    old_face = cfg.get("elderly", False)

    # 1. Sculpted Head & Upper Neck Loft (16 radial segs x 14 vertical rings)
    # Level specs: (v_frac, rx_scale, ry_front, ry_back, y_shift, jaw_sq, cheek_bulge, socket_depth)
    levels = [
        (-0.22, 0.44, 0.44, 0.46,  0.015, 0.0, 0.0,  0.0),   # neck base
        (-0.10, 0.41, 0.40, 0.44,  0.012, 0.0, 0.0,  0.0),   # mid neck
        (-0.01, 0.36, 0.56, 0.38, -0.008, 0.0, 0.0,  0.0),   # under chin
        ( 0.05, 0.48, 0.84, 0.46, -0.012, 0.15, 0.0, 0.0),   # chin tip
        ( 0.14, 0.68, 0.90, 0.60, -0.006, 0.22, 0.0, 0.0),   # lower jaw
        ( 0.24, 0.80, 0.94, 0.72, -0.002, 0.18, 0.02, 0.0),  # mouth plane
        ( 0.36, 0.87, 0.95, 0.82,  0.000, 0.06, -0.06 if old_face else 0.04, 0.0),  # cheeks
        ( 0.48, 0.95, 0.97, 0.90,  0.002, 0.0,  0.10, 0.02), # cheekbones / nose base
        ( 0.57, 0.93, 0.90, 0.95,  0.004, 0.0,  0.02, 0.11), # eye sockets
        ( 0.66, 0.95, 0.99, 0.99,  0.004, 0.0,  0.0, -0.04), # brow ridge
        ( 0.77, 0.94, 0.95, 1.02,  0.006, 0.0,  0.0,  0.0),  # forehead
        ( 0.88, 0.82, 0.84, 0.94,  0.010, 0.0,  0.0,  0.0),  # upper skull
        ( 0.96, 0.58, 0.60, 0.68,  0.012, 0.0,  0.0,  0.0),  # crown rim
        ( 1.00, 0.26, 0.26, 0.30,  0.012, 0.0,  0.0,  0.0),  # crown top
    ]

    segs = 16
    rings = []
    ring_worries = []
    for lv_i, (vf, rxs, ryf, ryb, ys, jsq, chk, sock) in enumerate(levels):
        z = cz + vf * hh
        ring = []
        wring = []
        for s in range(segs):
            # th=0 at front (-Y), pi/2 at left (+X), pi at back (+Y), 3pi/2 at right (-X)
            th = 2.0 * math.pi * s / segs
            sx = math.sin(th)
            cy = math.cos(th)  # +1 at front (-Y), -1 at back (+Y)
            rx = hw * rxs
            ry = hd * (ryf if cy >= 0.0 else ryb)

            # Anatomical planar modulation
            # Jaw corners near +-65 deg
            if jsq > 0.0 and cy > -0.2:
                jaw_bump = math.exp(-((abs(th - math.pi) - 1.95) ** 2) / 0.22) if th <= math.pi else \
                           math.exp(-(((2.0 * math.pi - th) - 1.15) ** 2) / 0.22)
                rx *= (1.0 + jsq * 0.22 * jaw_bump)
            # Cheekbones / hollow cheeks near +-38 deg
            ang_front = abs(math.atan2(sx, cy))  # 0 at front, pi at back
            if abs(chk) > 1e-4 and ang_front < 1.3:
                c_bump = math.exp(-((ang_front - 0.68) ** 2) / 0.14)
                rx *= (1.0 + chk * c_bump)
                ry *= (1.0 + chk * 0.55 * c_bump)
            # Eye socket hollows near +-32 deg
            if abs(sock) > 1e-4 and ang_front < 1.1:
                s_bump = math.exp(-((ang_front - 0.46) ** 2) / 0.08)
                ry *= (1.0 - sock * s_bump)
            # Subtle narrow chin at very front of lower jaw
            if 0.02 <= vf <= 0.16 and ang_front < 0.45:
                chin_p = math.exp(-(ang_front ** 2) / 0.10)
                ry *= (1.0 + 0.07 * chin_p)

            x = sx * rx
            y = fy + ys - cy * ry
            ring.append(Vector((x, y, z)))

            # Subtle forehead glabella furrow & mouth-corner skin pull for `worry`
            wd = Vector((0.0, 0.0, 0.0))
            if 0.63 <= vf <= 0.76 and ang_front < 0.35:
                glab = math.exp(-(ang_front ** 2) / 0.05)
                wd = Vector((-x * 0.12 * glab, -0.0025 * glab, 0.0055 * glab))
            elif 0.18 <= vf <= 0.30 and 0.22 <= ang_front <= 0.58:
                mc = math.exp(-((ang_front - 0.38) ** 2) / 0.04)
                wd = Vector((0.0, 0.002 * mc, -0.005 * mc))
            wring.append(wd)

        rings.append(ring)
        ring_worries.append(wring)

    # Assign head vs neck region cleanly via loft
    sm.add_loft(rings, mat_name=skin, region="head", ring_worries=ring_worries, cap_start=True, cap_end=True)

    # Key facial reference coordinates
    z_mouth = cz + 0.245 * hh
    z_nose_base = cz + 0.415 * hh
    z_nose_bridge = cz + 0.565 * hh
    z_eye = cz + 0.545 * hh
    z_brow = cz + 0.635 * hh
    y_face_front = fy - hd * 0.94

    # 2. Sculpted Nose (bridge -> tip -> nostril base, clean faceted wedge)
    nose_len = 0.028 if old_face else 0.023
    nose_drop = -0.005 if old_face else 0.001
    nose_pts = [
        Vector((0.0, y_face_front + 0.005, z_nose_bridge)),
        Vector((0.0, y_face_front - nose_len * 0.45, cz + 0.505 * hh)),
        Vector((0.0, y_face_front - nose_len * 0.95, cz + 0.440 * hh + nose_drop * 0.5)),
        Vector((0.0, y_face_front - nose_len * 0.72, z_nose_base + nose_drop)),
        Vector((0.0, y_face_front + 0.008, z_nose_base + 0.004)),
    ]
    nose_rad = [
        (0.011, 0.010),
        (0.012, 0.011),
        (0.015, 0.012),
        (0.017, 0.010),
        (0.014, 0.009),
    ]
    sm.add_tube(nose_pts, nose_rad, segs=6, mat_name=skin, region="head", ref_up=Vector((1.0, 0.0, 0.0)))

    # 3. Stylized Ears (Left +X and Right -X)
    for side in (-1.0, 1.0):
        ear_pts = [
            Vector((side * hw * 0.89, fy + 0.008, cz + 0.42 * hh)),
            Vector((side * hw * 0.99, fy + 0.013, cz + 0.49 * hh)),
            Vector((side * hw * 1.01, fy + 0.015, cz + 0.57 * hh)),
            Vector((side * hw * 0.91, fy + 0.010, cz + 0.62 * hh)),
        ]
        ear_rad = [(0.008, 0.012), (0.010, 0.016), (0.010, 0.015), (0.007, 0.011)]
        sm.add_tube(ear_pts, ear_rad, segs=6, mat_name=skin, region="head", ref_up=Vector((0.0, -1.0, 0.0)))

    # 4. Eyes (Sclera + Bold Dark Iris) + Sculpted Upper & Lower Eyelids
    eye_x_off = hw * 0.37
    eye_y = fy - hd * 0.835
    for side in (-1.0, 1.0):
        ex = side * eye_x_off
        # Sclera almond
        sm.add_ellipsoid(
            center=(ex, eye_y, z_eye),
            radii=(0.0185, 0.011, 0.0115 if not old_face else 0.010),
            segs=6,
            rings_n=3,
            mat_name=eye_w,
            region="head",
            rot_euler=(0.0, 0.0, -side * 0.22),
        )
        # Bold dark iris/pupil sitting cleanly proud of sclera
        sm.add_ellipsoid(
            center=(ex - side * 0.001, eye_y - 0.0095, z_eye - 0.0005),
            radii=(0.0095, 0.0055, 0.0095 if not old_face else 0.0085),
            segs=6,
            rings_n=3,
            mat_name=eye_d,
            region="head",
            rot_euler=(0.0, 0.0, -side * 0.22),
            worry_delta=(0.0, 0.0, 0.001),
        )

        # Upper Eyelid (expressive hood that slants in `worry`)
        ul_pts = []
        ul_rad = []
        ul_wor = []
        lid_drop = -0.003 if old_face else 0.0
        for i in range(4):
            u = i / 3.0  # 0 = inner eye corner, 1 = outer eye corner
            px = ex + side * (-0.019 + 0.038 * u)
            arch = math.sin(u * math.pi)
            pz = z_eye + 0.005 + 0.0075 * arch + lid_drop
            py = eye_y - 0.0095 + 0.009 * ((u - 0.45) ** 2) * 3.0
            ul_pts.append(Vector((px, py, pz)))
            ul_rad.append((0.0042, 0.0055))
            # Inner corner tilts UP, outer droops DOWN in `worry`
            wz = (1.0 - u) * 0.0045 - u * 0.0045
            ul_wor.append(Vector((0.0, -0.0008, wz)))
        sm.add_tube(ul_pts, ul_rad, segs=4, mat_name=skin, region="head", worries=ul_wor)

        # Lower Eyelid rim
        ll_pts = []
        ll_rad = []
        ll_wor = []
        for i in range(4):
            u = i / 3.0
            px = ex + side * (-0.017 + 0.034 * u)
            arch = math.sin(u * math.pi)
            pz = z_eye - 0.0065 - 0.0045 * arch
            py = eye_y - 0.0075 + 0.009 * ((u - 0.45) ** 2) * 3.0
            ll_pts.append(Vector((px, py, pz)))
            ll_rad.append((0.0032, 0.0045))
            ll_wor.append(Vector((0.0, -0.001, 0.0022 * arch)))
        sm.add_tube(ll_pts, ll_rad, segs=4, mat_name=skin, region="head", worries=ll_wor)

    # 5. Bold Sculpted 3D Eyebrows (Primary readability cue for `worry`!)
    brow_thick = 0.0078 if old_face else 0.0062
    for side in (-1.0, 1.0):
        b_pts = []
        b_rad = []
        b_wor = []
        for i in range(6):
            u = i / 5.0  # 0 = inner bridge, 1 = outer temple
            px = side * (0.011 + 0.044 * u)
            arch = math.sin(u * math.pi)
            pz = z_brow + 0.0045 * arch - 0.002 * u
            # Follow forehead curvature around -Y
            curve_y = 0.019 * (u ** 1.7)
            py = y_face_front - 0.0065 + curve_y
            b_pts.append(Vector((px, py, pz)))
            taper = 0.72 + 0.38 * math.sin(u * math.pi * 0.85 + 0.2)
            b_rad.append((brow_thick * taper, 0.0065 * taper))

            # Strong unmistakable `worry` oblique brow raise (inner UP +13.5mm, outer DOWN -6mm)
            wz = (1.0 - u) * 0.0135 - (u ** 1.3) * 0.0065
            wx = -side * (1.0 - u) * 0.0035
            wy = -(1.0 - u) * 0.0025
            b_wor.append(Vector((wx, wy, wz)))

        sm.add_tube(b_pts, b_rad, segs=4, mat_name=brow_mat, region="head", worries=b_wor)

    # 6. Sculpted Lips & Dark Inner Mouth Line (Secondary readability cue for `worry`!)
    mouth_half_w = 0.0265 if not old_face else 0.0255
    y_mouth = fy - hd * 0.905

    # Upper lip
    ulip_pts, ulip_rad, ulip_wor = [], [], []
    # Lower lip
    llip_pts, llip_rad, llip_wor = [], [], []
    # Recessed dark mouth crease (makes calm vs downturned frown read sharply in Workbench!)
    mline_pts, mline_rad, mline_wor = [], [], []

    for i in range(6):
        t = -1.0 + 2.0 * (i / 5.0)  # -1..+1 across mouth
        at = abs(t)
        px = t * mouth_half_w
        py = y_mouth + 0.011 * (at ** 1.8)
        # Calm gentle serenity
        calm_arc = 0.0020 * (at ** 2)
        center_full = 1.0 - 0.55 * (at ** 2)

        # Worry frown: corners plunge -11.5mm, center lifts slightly +2.5mm
        corner_drop = -0.0115 * (at ** 1.5)
        center_lift = 0.0025 * (1.0 - at)
        wx = -t * 0.0025 * at
        wy = 0.0035 * (at ** 1.6)

        ulip_pts.append(Vector((px, py - 0.0045, z_mouth + 0.0042 * center_full + calm_arc)))
        ulip_rad.append((0.0042 * center_full + 0.0018, 0.0052))
        ulip_wor.append(Vector((wx, wy - 0.001, corner_drop + center_lift)))

        llip_pts.append(Vector((px, py - 0.0038, z_mouth - 0.0052 * center_full + calm_arc)))
        llip_rad.append((0.0046 * center_full + 0.0016, 0.0052))
        llip_wor.append(Vector((wx, wy, corner_drop - 0.0012 * (1.0 - at))))

        mline_pts.append(Vector((px * 0.95, py - 0.0055, z_mouth - 0.0005 + calm_arc)))
        mline_rad.append((0.0026 * center_full + 0.0012, 0.0034))
        mline_wor.append(Vector((wx, wy - 0.0018, corner_drop + 0.0006 * (1.0 - at))))

    sm.add_tube(ulip_pts, ulip_rad, segs=4, mat_name=lip, region="head", worries=ulip_wor)
    sm.add_tube(llip_pts, llip_rad, segs=4, mat_name=lip, region="head", worries=llip_wor)
    sm.add_tube(mline_pts, mline_rad, segs=4, mat_name=mouth_in, region="head", worries=mline_wor)

    return {
        "z_mouth": z_mouth,
        "z_eye": z_eye,
        "z_brow": z_brow,
        "y_mouth": y_mouth,
        "y_face_front": y_face_front,
    }


# ---------------------------------------------------------------------------
# Stylized Low-Poly Hand Builder (Palm + Sculpted Thumb + Curled Finger Block)
# ---------------------------------------------------------------------------

def build_hand(sm, wrist_pos, arm_dir, side, scale, mat_skin, slender=False):
    """Build a crisp stylized low-poly hand (palm + thumb + curved finger mass)."""
    region = f"hand_{'L' if side > 0 else 'R'}"
    d = Vector(arm_dir).normalized()
    # Palm faces inward toward body (-side * X), thumb points forward (-Y)
    inward = Vector((-side, 0.0, 0.0))
    fwd = Vector((0.0, -1.0, 0.0))
    out_n = d.cross(fwd).normalized()
    if out_n.dot(inward) < 0.0:
        out_n = -out_n
    # Re-orthogonalize fwd
    fwd = out_n.cross(d).normalized()
    if fwd.y > 0.0:
        fwd = -fwd

    w_sc = 0.84 if slender else 1.0
    palm_len = 0.072 * scale
    p0 = Vector(wrist_pos)
    p1 = p0 + d * (palm_len * 0.45) + out_n * (0.003 * scale)
    p2 = p0 + d * palm_len + out_n * (0.008 * scale)

    sm.add_tube(
        [p0, p1, p2],
        [
            (0.025 * scale * w_sc, 0.015 * scale * w_sc),
            (0.034 * scale * w_sc, 0.016 * scale * w_sc),
            (0.032 * scale * w_sc, 0.013 * scale * w_sc),
        ],
        segs=6,
        mat_name=mat_skin,
        region=region,
        ref_up=fwd,
    )

    # Slightly curled finger mass
    f_len = 0.068 * scale
    f0 = p2 - d * (0.004 * scale)
    f1 = f0 + d * (f_len * 0.52) + out_n * (0.012 * scale)
    f2 = f1 + d * (f_len * 0.48) + out_n * (0.019 * scale)
    sm.add_tube(
        [f0, f1, f2],
        [
            (0.030 * scale * w_sc, 0.011 * scale * w_sc),
            (0.026 * scale * w_sc, 0.0095 * scale * w_sc),
            (0.019 * scale * w_sc, 0.007 * scale * w_sc),
        ],
        segs=5,
        mat_name=mat_skin,
        region=region,
        ref_up=fwd,
    )

    # Distinct sculpted thumb
    th0 = p0 + d * (palm_len * 0.30) + fwd * (0.024 * scale * w_sc)
    th1 = th0 + d * (0.028 * scale) + fwd * (0.022 * scale) + out_n * (0.008 * scale)
    th2 = th1 + d * (0.022 * scale) + fwd * (0.008 * scale) + out_n * (0.012 * scale)
    sm.add_tube(
        [th0, th1, th2],
        [
            (0.011 * scale * w_sc, 0.010 * scale * w_sc),
            (0.0095 * scale * w_sc, 0.0085 * scale * w_sc),
            (0.007 * scale * w_sc, 0.0065 * scale * w_sc),
        ],
        segs=4,
        mat_name=mat_skin,
        region=region,
        ref_up=out_n,
    )


# ---------------------------------------------------------------------------
# Character 1: ESAU (15yo Hunter Boy, ~1.62m)
# ---------------------------------------------------------------------------

def get_esau_joints():
    # Standing height 1.62m, feet at z=0, facing -Y
    return {
        "hips":        ((0.0, 0.008, 0.84), (0.0, 0.005, 0.99)),
        "spine":       ((0.0, 0.005, 0.99), (0.0, 0.002, 1.13)),
        "chest":       ((0.0, 0.002, 1.13), (0.0, -0.005, 1.29)),
        "neck":        ((0.0, -0.005, 1.29), (0.0, -0.010, 1.36)),
        "head":        ((0.0, -0.010, 1.36), (0.0, -0.012, 1.60)),

        "shoulder.L":  (( 0.045, 0.002, 1.255), ( 0.165, 0.005, 1.250)),
        "upper_arm.L": (( 0.165, 0.005, 1.250), ( 0.242, 0.010, 1.005)),
        "forearm.L":   (( 0.242, 0.010, 1.005), ( 0.290, -0.022, 0.785)),
        "hand.L":      (( 0.290, -0.022, 0.785), ( 0.312, -0.038, 0.670)),

        "shoulder.R":  ((-0.045, 0.002, 1.255), (-0.165, 0.005, 1.250)),
        "upper_arm.R": ((-0.165, 0.005, 1.250), (-0.242, 0.010, 1.005)),
        "forearm.R":   ((-0.242, 0.010, 1.005), (-0.290, -0.022, 0.785)),
        "hand.R":      ((-0.290, -0.022, 0.785), (-0.312, -0.038, 0.670)),

        "thigh.L":     (( 0.088, 0.004, 0.825), ( 0.094, -0.004, 0.445)),
        "shin.L":      (( 0.094, -0.004, 0.445), ( 0.090, 0.012, 0.072)),
        "foot.L":      (( 0.090, 0.012, 0.072), ( 0.092, -0.075, 0.026)),
        "toe.L":       (( 0.092, -0.075, 0.026), ( 0.093, -0.145, 0.022)),

        "thigh.R":     ((-0.088, 0.004, 0.825), (-0.094, -0.004, 0.445)),
        "shin.R":      ((-0.094, -0.004, 0.445), (-0.090, 0.012, 0.072)),
        "foot.R":      ((-0.090, 0.012, 0.072), (-0.092, -0.075, 0.026)),
        "toe.R":       ((-0.092, -0.075, 0.026), (-0.093, -0.145, 0.022)),
    }


def build_esau_materials():
    return [
        make_material("esau_skin",           (0.47, 0.25, 0.14), roughness=0.72),
        make_material("esau_skin_lip",       (0.35, 0.14, 0.09), roughness=0.68),
        make_material("esau_hair",           (0.25, 0.085, 0.038), roughness=0.84),
        make_material("esau_brow",           (0.13, 0.042, 0.020), roughness=0.86),
        make_material("esau_eye_white",      (0.76, 0.72, 0.66), roughness=0.45),
        make_material("esau_eye_dark",       (0.032, 0.018, 0.012), roughness=0.30),
        make_material("esau_mouth_inner",    (0.075, 0.022, 0.018), roughness=0.90),
        make_material("esau_fur_outer",      (0.20, 0.105, 0.052), roughness=0.92),
        make_material("esau_fur_trim",       (0.34, 0.19, 0.095), roughness=0.90),
        make_material("esau_undertunic",     (0.47, 0.37, 0.23), roughness=0.85),
        make_material("esau_leather",        (0.11, 0.058, 0.030), roughness=0.65),
        make_material("esau_leather_buckle", (0.46, 0.31, 0.11), roughness=0.42, metallic=0.65),
        make_material("esau_wood",           (0.23, 0.105, 0.042), roughness=0.72),
        make_material("esau_bowstring",      (0.66, 0.58, 0.44), roughness=0.80),
        make_material("esau_pouch",          (0.28, 0.145, 0.068), roughness=0.74),
    ]


def build_esau_body(scene, mats, joints, rng):
    sm = SculptMesh("esau_body", mats)

    # 1. Head & Expressive Face
    head_cfg = {
        "head_base_z": 1.335,
        "head_h": 0.265,
        "head_w": 0.088,
        "head_d": 0.102,
        "head_y": -0.012,
        "mat_skin": "esau_skin",
        "mat_lip": "esau_skin_lip",
        "mat_mouth_in": "esau_mouth_inner",
        "mat_brow": "esau_brow",
        "mat_eye_w": "esau_eye_white",
        "mat_eye_d": "esau_eye_dark",
        "elderly": False,
    }
    build_head_and_face(sm, head_cfg)

    # 2. Shaggy Russet Hair Cap + 14 Individual Sculpted Faceted Hair Locks
    hz = head_cfg["head_base_z"]
    hh = head_cfg["head_h"]
    hw = head_cfg["head_w"]
    hd = head_cfg["head_d"]
    hy = head_cfg["head_y"]

    cap_levels = [
        (0.42, 0.90, 0.30, 1.06, 0.032),
        (0.58, 1.02, 0.62, 1.13, 0.022),
        (0.74, 1.06, 0.96, 1.14, 0.012),
        (0.87, 0.97, 1.02, 1.05, 0.008),
        (0.97, 0.72, 0.78, 0.80, 0.008),
        (1.04, 0.30, 0.34, 0.36, 0.010),
    ]
    cap_rings = []
    for vf, rxs, ryf, ryb, ys in cap_levels:
        z = hz + vf * hh
        ring = []
        for s in range(12):
            th = 2.0 * math.pi * s / 12
            sx = math.sin(th)
            cy = math.cos(th)
            # Keep forehead open above brows in front
            if cy > 0.45 and vf < 0.76:
                ry_local = hd * 0.42
            else:
                ry_local = hd * (ryf if cy >= 0.0 else ryb)
            jitter = 1.0 + 0.04 * math.sin(th * 5.0 + vf * 4.0)
            x = sx * hw * rxs * jitter
            y = hy + ys - cy * ry_local * jitter
            ring.append(Vector((x, y, z)))
        cap_rings.append(ring)
    sm.add_loft(cap_rings, mat_name="esau_hair", region="head", cap_start=True, cap_end=True)

    # 14 shaggy locks: swept side-bangs (leaving eyebrows unobstructed!), temples, crown & nape
    hair_locks = [
        # Forehead swept bangs (parted off-center so both brows read cleanly!)
        (( 0.018, hy - hd * 0.84, hz + 0.88 * hh), ( 0.42, -0.52, -0.74), 0.068, 0.024, 0.015, ( 0.010,  0.006, -0.008)),
        ((-0.024, hy - hd * 0.84, hz + 0.88 * hh), (-0.48, -0.50, -0.72), 0.066, 0.023, 0.015, (-0.010,  0.006, -0.008)),
        (( 0.056, hy - hd * 0.68, hz + 0.84 * hh), ( 0.50, -0.25, -0.83), 0.088, 0.024, 0.016, ( 0.008,  0.012, -0.010)),
        ((-0.056, hy - hd * 0.68, hz + 0.84 * hh), (-0.50, -0.25, -0.83), 0.086, 0.024, 0.016, (-0.008,  0.012, -0.010)),
        # Messy side temple locks framing ears
        (( 0.082, hy - 0.012, hz + 0.74 * hh), ( 0.34,  0.10, -0.93), 0.095, 0.025, 0.017, (-0.006,  0.014, -0.008)),
        ((-0.082, hy - 0.012, hz + 0.74 * hh), (-0.34,  0.10, -0.93), 0.095, 0.025, 0.017, ( 0.006,  0.014, -0.008)),
        # Crown wild tufts (stay <= 1.625m so head framing hits face dead-on)
        (( 0.010, hy - 0.015, hz + 0.99 * hh), ( 0.45,  0.55,  0.28), 0.064, 0.026, 0.018, ( 0.014,  0.018, -0.018)),
        ((-0.022, hy + 0.005, hz + 0.98 * hh), (-0.52,  0.50,  0.25), 0.062, 0.025, 0.018, (-0.014,  0.018, -0.018)),
        (( 0.032, hy + 0.040, hz + 0.92 * hh), ( 0.38,  0.75, -0.35), 0.088, 0.028, 0.020, ( 0.010,  0.010, -0.022)),
        ((-0.032, hy + 0.040, hz + 0.92 * hh), (-0.38,  0.75, -0.35), 0.088, 0.028, 0.020, (-0.010,  0.010, -0.022)),
        # Back nape shaggy layered locks
        (( 0.065, hy + 0.055, hz + 0.66 * hh), ( 0.25,  0.38, -0.89), 0.112, 0.028, 0.020, ( 0.010,  0.016, -0.010)),
        ((-0.065, hy + 0.055, hz + 0.66 * hh), (-0.25,  0.38, -0.89), 0.112, 0.028, 0.020, (-0.010,  0.016, -0.010)),
        (( 0.024, hy + 0.085, hz + 0.64 * hh), ( 0.08,  0.32, -0.94), 0.118, 0.030, 0.021, ( 0.005,  0.018, -0.010)),
        ((-0.024, hy + 0.085, hz + 0.64 * hh), (-0.08,  0.32, -0.94), 0.118, 0.030, 0.021, (-0.005,  0.018, -0.010)),
    ]
    for base, dr, ln, wx, ty, curl in hair_locks:
        sm.add_tuft(base, dr, ln, wx, ty, mat_name="esau_hair", region="head", segs=4, steps=3, curl_vec=curl)

    # 3. Undertunic Neck/Collar + Upper Chest Base (visible at V-neck collar)
    collar_levels = [
        (1.19, 0.145, 0.098,  0.000),
        (1.25, 0.135, 0.092, -0.003),
        (1.30, 0.072, 0.064, -0.007),
        (1.32, 0.052, 0.052, -0.009),
    ]
    c_rings = []
    for z, rx, ry, yc in collar_levels:
        ring = []
        for s in range(12):
            th = 2.0 * math.pi * s / 12
            ring.append(Vector((math.sin(th) * rx, yc - math.cos(th) * ry, z)))
        c_rings.append(ring)
    sm.add_loft(c_rings, mat_name="esau_undertunic", region="torso", cap_start=True, cap_end=True)

    # 4. Main Rugged Animal-Hide Fur Tunic (Torso + Flared Jagged Skirt, 16 segs x 13 rings)
    # Closed manifold with inner hem lip so no backfaces ever show
    tunic_specs = [
        # (z, rx, ry_front, ry_back, y_off, region, hem_jag_amp, fold_amp)
        (0.73, 0.148, 0.095, 0.105,  0.006, "skirt", 0.000, 0.00),  # inner hidden hem top
        (0.66, 0.168, 0.112, 0.122,  0.006, "skirt", 0.032, 0.05),  # inner hem lip
        (0.65, 0.184, 0.128, 0.138,  0.006, "skirt", 0.038, 0.07),  # outer jagged hem
        (0.74, 0.172, 0.122, 0.128,  0.006, "skirt", 0.018, 0.05),  # mid skirt
        (0.83, 0.158, 0.112, 0.118,  0.007, "skirt", 0.000, 0.03),  # hip flare
        (0.92, 0.138, 0.098, 0.102,  0.005, "torso", 0.000, 0.02),  # waist cinch below belt
        (0.97, 0.130, 0.094, 0.096,  0.004, "torso", 0.000, 0.00),  # belt groove
        (1.03, 0.146, 0.106, 0.104,  0.002, "torso", 0.000, 0.02),  # lower ribcage
        (1.12, 0.166, 0.118, 0.112, -0.002, "torso", 0.000, 0.01),  # mid chest
        (1.21, 0.182, 0.118, 0.112, -0.003, "torso", 0.000, 0.01),  # broad youth chest
        (1.27, 0.166, 0.096, 0.098,  0.000, "torso", 0.000, 0.00),  # shoulder slope
        (1.29, 0.090, 0.070, 0.076,  0.002, "torso", 0.000, 0.00),  # collar opening
        (1.25, 0.068, 0.056, 0.060,  0.002, "torso", 0.000, 0.00),  # inner collar tuck
    ]
    t_segs = 16
    jag_offsets = [rng.uniform(-1.0, 1.0) for _ in range(t_segs)]
    t_rings = []
    t_regions = []
    # Build torso + skirt as one continuous loft, tagging skirt vertices cleanly
    t_hints = []
    for z, rx, ryf, ryb, yo, reg, jag, fold in tunic_specs:
        ring = []
        for s in range(t_segs):
            th = 2.0 * math.pi * s / t_segs
            sx = math.sin(th)
            cy = math.cos(th)
            # Squared athletic chest cross-section
            chest_sq = 1.0 + 0.05 * math.cos(4.0 * th)
            fold_mod = 1.0 + fold * math.sin(6.0 * th + 0.5)
            x = sx * rx * chest_sq * fold_mod
            y = yo - cy * (ryf if cy >= 0.0 else ryb) * fold_mod
            # V-neck dip at front collar
            zv = z
            if z >= 1.25 and cy > 0.5:
                zv -= 0.038 * ((cy - 0.5) / 0.5)
            if jag > 0.0:
                zv += jag * jag_offsets[s]
            ring.append(Vector((x, y, zv)))
        t_rings.append(ring)
        t_regions.append(reg)
        t_hints.append({})

    # Loft skirt portion + torso portion seamlessly by building all rings and patching vertex region by Z
    # Note: bind_mesh_to_armature uses `skirt` for z < z_hips when region == 'skirt'
    # Build as two joined lofts or set region per vertex! Let's split cleanly at ring index 4 (z=0.83)
    # Wait: single continuous loft with region='skirt' for rings 0..4 and 'torso' for rings 5..12!
    # We can build via add_loft with region='skirt' for lower and 'torso' for upper? Even cleaner:
    # Let's add a small helper loop using _add_vert directly so it's ONE watertight mesh with exact regions!
    mat_fur_idx = sm.mat_index["esau_fur_outer"]
    bm_rings = []
    for r_i, ring in enumerate(t_rings):
        reg = t_regions[r_i]
        bm_r = [sm._add_vert(co, region=reg) for co in ring]
        bm_rings.append(bm_r)
    t_faces = []
    for r_i in range(len(bm_rings) - 1):
        r0, r1 = bm_rings[r_i], bm_rings[r_i + 1]
        for s in range(t_segs):
            sn = (s + 1) % t_segs
            f = sm._safe_face([r0[s], r0[sn], r1[sn], r1[s]], mat_fur_idx)
            if f is not None:
                t_faces.append(f)
    # Cap inner ends
    for idx_end, rev in ((0, True), (len(bm_rings) - 1, False)):
        c = sum((Vector(p) for p in t_rings[idx_end]), Vector()) / t_segs
        vc = sm._add_vert(c, region=t_regions[idx_end])
        rr = bm_rings[idx_end]
        for s in range(t_segs):
            sn = (s + 1) % t_segs
            verts = [vc, rr[sn], rr[s]] if rev else [vc, rr[s], rr[sn]]
            f = sm._safe_face(verts, mat_fur_idx)
            if f is not None:
                t_faces.append(f)
    bmesh.ops.recalc_face_normals(sm.bm, faces=t_faces)

    # 5. Jagged 3D Hanging Fur Tufts around Tunic Hem (12 sculpted fur pelt spikes!)
    for s in range(12):
        th = 2.0 * math.pi * (s + 0.35) / 12.0
        sx, cy = math.sin(th), math.cos(th)
        base_z = 0.675 + 0.022 * math.sin(th * 3.0 + 0.8)
        bx = sx * 0.180
        by = 0.006 - cy * (0.125 if cy >= 0.0 else 0.135)
        length = rng.uniform(0.065, 0.105)
        out_dir = Vector((sx * 0.20, -cy * 0.18, -0.96))
        mat_t = "esau_fur_trim" if s % 2 == 0 else "esau_fur_outer"
        sm.add_tuft(
            (bx, by, base_z), out_dir, length, 0.028, 0.016,
            mat_name=mat_t, region="skirt", segs=3, steps=3,
            curl_vec=Vector((sx * 0.008, -cy * 0.008, 0.0)),
        )

    # 6. Asymmetric Shaggy Shoulder Pelt Capelet + 8 Hanging Shoulder Fur Tufts
    pelt_specs = [
        (1.09, 0.192, 0.136, 0.138, 0.032),
        (1.16, 0.198, 0.136, 0.136, 0.022),
        (1.23, 0.194, 0.128, 0.126, 0.014),
        (1.28, 0.150, 0.098, 0.104, 0.006),
        (1.30, 0.094, 0.074, 0.080, 0.000),
    ]
    p_rings = []
    for z, rx, ryf, ryb, asym in pelt_specs:
        ring = []
        for s in range(16):
            th = 2.0 * math.pi * s / 16
            sx, cy = math.sin(th), math.cos(th)
            # Drapes lower on right chest (-X) and higher on left shoulder (+X)
            z_off = -asym * sx + 0.018 * math.sin(5.0 * th)
            x = sx * rx
            y = -0.002 - cy * (ryf if cy >= 0.0 else ryb)
            ring.append(Vector((x, y, z + z_off)))
        p_rings.append(ring)
    sm.add_loft(p_rings, mat_name="esau_fur_trim", region="torso", cap_start=True, cap_end=True)

    for s in range(8):
        th = 2.0 * math.pi * (s + 0.2) / 8.0
        sx, cy = math.sin(th), math.cos(th)
        bz = 1.115 - 0.028 * sx + 0.015 * math.sin(3.0 * th)
        bx = sx * 0.190
        by = -0.002 - cy * 0.134
        sm.add_tuft(
            (bx, by, bz), Vector((sx * 0.16, -cy * 0.16, -0.97)),
            rng.uniform(0.055, 0.085), 0.026, 0.015,
            mat_name="esau_fur_trim", region="torso", segs=3, steps=3,
        )

    # 7. Leather Waist Belt, Bronze Buckle & Diagonal Bow Baldric Strap
    belt_rings = []
    for z, rx, ry in (
        (0.935, 0.145, 0.108),
        (0.955, 0.151, 0.114),
        (0.985, 0.151, 0.114),
        (1.005, 0.145, 0.108),
    ):
        belt_rings.append([
            Vector((math.sin(2 * math.pi * s / 16) * rx, 0.004 - math.cos(2 * math.pi * s / 16) * ry, z))
            for s in range(16)
        ])
    sm.add_loft(belt_rings, mat_name="esau_leather", region="torso", cap_start=True, cap_end=True)

    # Bronze belt buckle at front
    sm.add_ellipsoid(
        center=(0.0, -0.116, 0.970), radii=(0.026, 0.011, 0.028),
        segs=4, rings_n=3, mat_name="esau_leather_buckle", region="torso",
    )

    # Diagonal leather bow-strap across torso (from right shoulder -X to left hip +X)
    strap_pts = []
    for i in range(10):
        ang = 2.0 * math.pi * i / 10.0
        # Tilt plane diagonally from (-0.11, 1.28) down to (+0.15, 0.97)
        t = 0.5 * (1.0 - math.cos(ang))
        x = -0.105 + 0.255 * t + 0.045 * math.sin(ang)
        z = 1.285 - 0.305 * t
        y = (-0.135 if math.sin(ang) >= 0.0 else 0.138) * (0.95 + 0.05 * math.cos(ang))
        strap_pts.append(Vector((x, y, z)))
    strap_pts.append(strap_pts[0].copy())
    sm.add_tube(
        strap_pts, [(0.015, 0.007)] * len(strap_pts), segs=4,
        mat_name="esau_leather", region="torso", ref_up=Vector((0.0, 0.0, 1.0)),
        cap_start=False, cap_end=False,
    )

    # 8. Muscular Youth Arms + Left Archery Leather Bracer + Sculpted Hands
    for side in (-1.0, 1.0):
        s_tag = "L" if side > 0 else "R"
        p_sh = Vector(joints[f"upper_arm.{s_tag}"][0])
        p_el = Vector(joints[f"forearm.{s_tag}"][0])
        p_wr = Vector(joints[f"hand.{s_tag}"][0])

        arm_pts = []
        arm_rad = []
        # 11 sculpted anatomical rings: deltoid -> bicep -> elbow -> forearm swell -> wrist
        fracs_u = [
            (-0.08, 0.048, 0.046),
            ( 0.06, 0.052, 0.048),  # deltoid cap
            ( 0.32, 0.044, 0.042),  # mid bicep
            ( 0.65, 0.039, 0.038),
            ( 0.95, 0.035, 0.035),  # elbow
        ]
        for f, rx, ry in fracs_u:
            arm_pts.append(p_sh.lerp(p_el, f))
            arm_rad.append((rx, ry))

        fracs_f = [
            (0.12, 0.038, 0.037),   # upper forearm muscle
            (0.32, 0.039, 0.036),   # forearm swell
            (0.58, 0.033, 0.030),
            (0.82, 0.027, 0.023),
            (0.98, 0.024, 0.019),   # wrist
            (1.04, 0.022, 0.017),
        ]
        for f, rx, ry in fracs_f:
            arm_pts.append(p_el.lerp(p_wr, f))
            arm_rad.append((rx, ry))

        sm.add_tube(
            arm_pts, arm_rad, segs=8, mat_name="esau_skin",
            region=f"arm_{s_tag}", ref_up=Vector((0.0, -1.0, 0.0)),
        )

        # Leather archery bracer on left forearm (+X)
        if side > 0:
            br_pts = [p_el.lerp(p_wr, t) for t in (0.42, 0.65, 0.88)]
            br_rad = [(0.041, 0.038), (0.036, 0.033), (0.030, 0.027)]
            sm.add_tube(br_pts, br_rad, segs=8, mat_name="esau_leather", region="arm_L")

        build_hand(sm, p_wr, p_wr - p_el, side, scale=0.92, mat_skin="esau_skin", slender=False)

    # 9. Bare Youthful Legs + Criss-Cross Leather Shin Wraps + Sandals
    for side in (-1.0, 1.0):
        s_tag = "L" if side > 0 else "R"
        p_hp = Vector(joints[f"thigh.{s_tag}"][0])
        p_kn = Vector(joints[f"shin.{s_tag}"][0])
        p_an = Vector(joints[f"foot.{s_tag}"][0])

        leg_pts = []
        leg_rad = []
        # Thigh: tucked inside skirt -> strong quad -> knee
        thigh_prof = [
            (0.00, 0.068, 0.072,  0.000),
            (0.28, 0.064, 0.068, -0.004),
            (0.62, 0.056, 0.058, -0.004),
            (0.92, 0.048, 0.050, -0.002),
            (1.00, 0.046, 0.048, -0.005),  # kneecap slightly forward
        ]
        for f, rx, ry, yoff in thigh_prof:
            pt = p_hp.lerp(p_kn, f) + Vector((0.0, yoff, 0.0))
            leg_pts.append(pt)
            leg_rad.append((rx, ry))

        # Shin: knee -> calf gastrocnemius bulge (+Y back!) -> slim ankle
        shin_prof = [
            (0.14, 0.045, 0.046,  0.002),
            (0.32, 0.049, 0.054,  0.011),  # sculpted calf muscle bulge backward
            (0.56, 0.041, 0.044,  0.008),
            (0.78, 0.034, 0.036,  0.003),
            (0.96, 0.032, 0.034,  0.000),  # ankle
            (1.06, 0.030, 0.032,  0.000),
        ]
        for f, rx, ry, yoff in shin_prof:
            pt = p_kn.lerp(p_an, f) + Vector((0.0, yoff, 0.0))
            leg_pts.append(pt)
            leg_rad.append((rx, ry))

        sm.add_tube(
            leg_pts, leg_rad, segs=8, mat_name="esau_skin",
            region=f"leg_{s_tag}", ref_up=Vector((0.0, -1.0, 0.0)),
        )

        # Leather shin wraps (3 tilted leather bands around lower shin)
        for band_f in (0.56, 0.72, 0.87):
            c_band = p_kn.lerp(p_an, band_f) + Vector((0.0, 0.004 * (1.0 - band_f), 0.0))
            r_b = 0.045 - 0.011 * band_f
            tilt = 0.012 if band_f == 0.72 else -0.012
            b_ring0 = []
            b_ring1 = []
            for s in range(8):
                th = 2.0 * math.pi * s / 8
                sx, cy = math.sin(th), math.cos(th)
                z_sl = tilt * sx
                b_ring0.append(Vector((c_band.x + sx * r_b, c_band.y - cy * (r_b + 0.003), c_band.z - 0.012 + z_sl)))
                b_ring1.append(Vector((c_band.x + sx * r_b, c_band.y - cy * (r_b + 0.003), c_band.z + 0.012 + z_sl)))
            sm.add_loft([b_ring0, b_ring1], mat_name="esau_leather", region=f"leg_{s_tag}")

        # Foot + Leather-Wrapped Sandal (bottom strictly at z = 0.000!)
        fx = p_an.x
        foot_specs = [
            # (y, z_bot, z_top, half_w)
            ( 0.050, 0.000, 0.056, 0.032),  # heel
            ( 0.005, 0.000, 0.068, 0.036),  # ankle/arch
            (-0.055, 0.000, 0.052, 0.041),  # instep
            (-0.115, 0.000, 0.038, 0.043),  # ball of foot
            (-0.162, 0.004, 0.028, 0.032),  # toes
        ]
        f_rings = []
        for fy_p, zb, zt, hw_f in foot_specs:
            zc = 0.5 * (zb + zt)
            rz = 0.5 * (zt - zb)
            ring = []
            for s in range(8):
                th = 2.0 * math.pi * s / 8
                # Flatten sole cleanly at z = zb
                sn = math.sin(th)
                cs = math.cos(th)
                z_v = zb if sn < -0.35 else zc + sn * rz
                ring.append(Vector((fx + cs * hw_f, fy_p, z_v)))
            f_rings.append(ring)
        sm.add_loft(f_rings, mat_name="esau_leather", region=f"leg_{s_tag}", cap_start=True, cap_end=True)

        # Bare toes peeking slightly out of front sandal strap
        sm.add_ellipsoid(
            center=(fx, -0.145, 0.022), radii=(0.032, 0.025, 0.014),
            segs=6, rings_n=3, mat_name="esau_skin", region=f"leg_{s_tag}",
        )

    return sm.to_object(scene, add_worry_shape_key=True)


def build_esau_props(scene, mats):
    """Build separate prop objects: recurve hunting bow (`chest`) and leather waist pouch (`hips`)."""
    # 1. Short Recurve Hunting Bow slung diagonally across back
    # Keep upper tip <= 1.54m (below head top 1.62m) so framing stays centered on Esau's face!
    bow_sm = SculptMesh("esau_bow", mats)
    # Center on back: (0.01, 0.145, 1.15), tilted ~34 deg in X-Z plane
    bow_center = Vector((0.01, 0.150, 1.145))
    axis_u = Vector((-0.56, 0.03, 0.83)).normalized()   # along bow (lower-left to upper-right)
    axis_b = Vector((0.82, -0.08, 0.56)).normalized()   # belly direction (bow curve)
    axis_n = axis_u.cross(axis_b).normalized()

    bow_pts = []
    bow_rad = []
    for i in range(13):
        t = -1.0 + 2.0 * (i / 12.0)  # -1..+1
        at = abs(t)
        # Classic ancient Near Eastern recurve silhouette
        curve = -0.105 * (at ** 2) + 0.042 * (at ** 4)
        p = bow_center + axis_u * (t * 0.44) + axis_b * curve + axis_n * (0.018 * (at ** 2))
        bow_pts.append(p)
        r_th = 0.016 - 0.008 * (at ** 1.3)
        bow_rad.append((r_th, r_th * 0.72))

    bow_sm.add_tube(bow_pts, bow_rad, segs=5, mat_name="esau_wood", region="prop", ref_up=axis_b)

    # Leather grip wrap in middle of bow
    grip_pts = [bow_center + axis_u * (t * 0.065) for t in (-1.0, 0.0, 1.0)]
    bow_sm.add_tube(grip_pts, [(0.020, 0.017)] * 3, segs=6, mat_name="esau_leather", region="prop", ref_up=axis_b)

    # Taut sinew bowstring connecting recurve tips
    tip0 = bow_pts[0]
    tip1 = bow_pts[-1]
    str_pts = [tip0.lerp(tip1, i / 4.0) for i in range(5)]
    bow_sm.add_tube(str_pts, [(0.0032, 0.0032)] * 5, segs=4, mat_name="esau_bowstring", region="prop", ref_up=axis_b)

    bow_obj, _ = bow_sm.to_object(scene, add_worry_shape_key=False)

    # 2. Leather Waist Pouch hanging on right hip (-X)
    pouch_sm = SculptMesh("esau_pouch", mats)
    pc = Vector((-0.172, -0.018, 0.855))
    # Plump sculpted pouch body
    p_specs = [
        (-0.072, 0.026, 0.042),
        (-0.045, 0.042, 0.062),
        ( 0.000, 0.045, 0.066),
        ( 0.048, 0.036, 0.056),
        ( 0.072, 0.024, 0.044),
    ]
    p_rings = []
    for dz, rx, ry in p_specs:
        ring = []
        for s in range(8):
            th = 2.0 * math.pi * s / 8
            # Slight outward tilt along -X
            tilt_x = -0.14 * dz
            ring.append(Vector((pc.x + math.cos(th) * rx + tilt_x, pc.y + math.sin(th) * ry, pc.z + dz)))
        p_rings.append(ring)
    pouch_sm.add_loft(p_rings, mat_name="esau_pouch", region="prop", cap_start=True, cap_end=True)

    # Folded leather flap over outer face (-X)
    flap_pts = [
        Vector((pc.x + 0.018, pc.y, pc.z + 0.074)),
        Vector((pc.x - 0.032, pc.y, pc.z + 0.066)),
        Vector((pc.x - 0.050, pc.y, pc.z + 0.025)),
        Vector((pc.x - 0.048, pc.y, pc.z - 0.016)),
    ]
    pouch_sm.add_tube(
        flap_pts, [(0.048, 0.012), (0.052, 0.012), (0.046, 0.010), (0.028, 0.008)],
        segs=6, mat_name="esau_leather", region="prop", ref_up=Vector((0.0, 1.0, 0.0)),
    )
    # Bronze clasp button
    pouch_sm.add_ellipsoid(
        center=(pc.x - 0.054, pc.y, pc.z - 0.015), radii=(0.009, 0.012, 0.012),
        segs=4, rings_n=3, mat_name="esau_leather_buckle", region="prop",
    )
    # Belt hanger loop
    loop_pts = [
        Vector((pc.x + 0.015, pc.y, pc.z + 0.068)),
        Vector((pc.x + 0.025, pc.y, pc.z + 0.105)),
        Vector((pc.x + 0.032, pc.y, pc.z + 0.132)),
    ]
    pouch_sm.add_tube(loop_pts, [(0.016, 0.009)] * 3, segs=4, mat_name="esau_leather", region="prop")

    pouch_obj, _ = pouch_sm.to_object(scene, add_worry_shape_key=False)
    return bow_obj, pouch_obj


def build_esau_actions(arm_obj):
    # 1. `stand`: natural athletic hunter stance
    stand_pose = {
        "_hips_loc": (0.0, 0.0, -0.012),
        "hips":        ( 3.0,  0.0,  4.0),
        "spine":       ( 4.0,  0.0, -2.0),
        "chest":       ( 2.0,  0.0, -2.0),
        "neck":        (-3.0,  0.0,  0.0),
        "head":        (-3.0,  0.0, -1.5),
        "shoulder.L":  ( 0.0,  4.0,  0.0),
        "upper_arm.L": (-8.0, 11.0,  0.0),
        "forearm.L":   (-22.0, 6.0,  0.0),
        "hand.L":      (-4.0,  0.0,  0.0),
        "shoulder.R":  ( 0.0, -4.0,  0.0),
        "upper_arm.R": ( 6.0, -10.0, 0.0),
        "forearm.R":   (-28.0, -8.0, 0.0),
        "hand.R":      (-6.0,  0.0,  0.0),
        "thigh.L":     (-9.0, -3.0,  0.0),
        "shin.L":      (10.0,  0.0,  0.0),
        "foot.L":      (-4.0,  0.0,  0.0),
        "thigh.R":     ( 6.0,  4.0,  0.0),
        "shin.R":      ( 6.0,  0.0,  0.0),
        "foot.R":      (-15.0, 0.0,  0.0),
    }
    # Tiny micro-variation on frame 10 prevents constant-channel stripping by glTF optimizers
    stand_pose_end = dict(stand_pose)
    stand_pose_end["chest"] = (2.05, 0.0, -2.0)
    act_stand = create_pose_action(arm_obj, "stand", [(1, stand_pose), (10, stand_pose_end)], linear=True)

    # 2. `kneel`: right knee on ground, left foot planted forward, leaning & looking down tenderly
    # Cumulative X checks:
    #   hips = +10 -> thigh.R (-10) = world 0 (straight down), shin.R (+90) = world +90 (resting back)
    #   hips = +10 -> thigh.L (-105) = world -95 (raised forward), shin.L (+95) = world 0 (vertical down)
    kneel_pose = {
        "_hips_loc": (0.0, 0.04, -0.395),
        "hips":        ( 10.0,  0.0,  5.0),
        "spine":       (  9.0,  0.0, -2.0),
        "chest":       (  7.0,  0.0, -3.0),
        "neck":        (  7.0,  0.0,  0.0),
        "head":        ( 11.0,  0.0, -2.0),

        # Left arm resting gently on raised left knee
        "shoulder.L":  (  0.0,  5.0, -8.0),
        "upper_arm.L": (-54.0, 14.0,  0.0),
        "forearm.L":   (-42.0, 18.0,  0.0),
        "hand.L":      ( 14.0,  0.0,  0.0),

        # Right arm relaxed downward near kneeling right thigh
        "shoulder.R":  (  0.0, -5.0,  6.0),
        "upper_arm.R": (-26.0, -12.0, 0.0),
        "forearm.R":   (-30.0, -10.0, 0.0),
        "hand.R":      ( -8.0,  0.0,  0.0),

        # Left leg planted forward
        "thigh.L":     (-105.0, -8.0,  0.0),
        "shin.L":      (  95.0,  0.0,  0.0),
        "foot.L":      (   0.0,  0.0,  0.0),

        # Right leg kneeling down
        "thigh.R":     ( -10.0,  5.0,  0.0),
        "shin.R":      (  90.0,  0.0,  0.0),
        "foot.R":      (  48.0,  0.0,  0.0),
    }
    kneel_pose_end = dict(kneel_pose)
    kneel_pose_end["chest"] = (7.05, 0.0, -3.0)
    act_kneel = create_pose_action(arm_obj, "kneel", [(1, kneel_pose), (10, kneel_pose_end)], linear=True)

    # 3. `idle_breath`: subtle 3.0s standing breathing cycle (72 frames @ 24fps)
    def breath_pose(phase):
        # phase in [0, 1]: 0.5 = inhale peak
        s = 0.5 - 0.5 * math.cos(2.0 * math.pi * phase)
        p = dict(stand_pose)
        p["spine"]       = (4.0 - 1.4 * s, 0.0, -2.0)
        p["chest"]       = (2.0 - 2.2 * s, 0.0, -2.0)
        p["neck"]        = (-3.0 + 1.8 * s, 0.0, 0.0)
        p["head"]        = (-3.0 + 1.4 * s, 0.0, -1.5)
        p["shoulder.L"]  = (0.0, 4.0 - 2.6 * s, 0.0)
        p["shoulder.R"]  = (0.0, -4.0 + 2.6 * s, 0.0)
        p["upper_arm.L"] = (-8.0 + 1.4 * s, 11.0 + 1.8 * s, 0.0)
        p["upper_arm.R"] = ( 6.0 + 1.0 * s, -10.0 - 1.8 * s, 0.0)
        return p

    breath_keys = [
        (1,  breath_pose(0.0)),
        (19, breath_pose(0.25)),
        (37, breath_pose(0.50)),
        (55, breath_pose(0.75)),
        (73, breath_pose(1.0)),
    ]
    act_breath = create_pose_action(arm_obj, "idle_breath", breath_keys, linear=False)
    return [act_stand, act_kneel, act_breath]


# ---------------------------------------------------------------------------
# Character 2: ABRAHAM_OLD (175yo Patriarch, ~1.70m upright rest height)
# ---------------------------------------------------------------------------

def get_abraham_joints():
    # Standing height 1.70m in rest pose, feet at z=0, facing -Y
    # Subtle elderly upper-back curve & forward head carriage
    return {
        "hips":        ((0.0, 0.010, 0.88), (0.0, 0.010, 1.04)),
        "spine":       ((0.0, 0.010, 1.04), (0.0, 0.014, 1.19)),
        "chest":       ((0.0, 0.014, 1.19), (0.0, 0.004, 1.345)),
        "neck":        ((0.0, 0.004, 1.345), (0.0, -0.014, 1.415)),
        "head":        ((0.0, -0.014, 1.415), (0.0, -0.018, 1.67)),

        "shoulder.L":  (( 0.042, 0.010, 1.315), ( 0.160, 0.010, 1.298)),
        "upper_arm.L": (( 0.160, 0.010, 1.298), ( 0.232, 0.012, 1.045)),
        "forearm.L":   (( 0.232, 0.012, 1.045), ( 0.275, -0.020, 0.815)),
        "hand.L":      (( 0.275, -0.020, 0.815), ( 0.292, -0.036, 0.695)),

        "shoulder.R":  ((-0.042, 0.010, 1.315), (-0.160, 0.010, 1.298)),
        "upper_arm.R": ((-0.160, 0.010, 1.298), (-0.232, 0.012, 1.045)),
        "forearm.R":   ((-0.232, 0.012, 1.045), (-0.275, -0.020, 0.815)),
        "hand.R":      ((-0.275, -0.020, 0.815), (-0.292, -0.036, 0.695)),

        "thigh.L":     (( 0.086, 0.006, 0.865), ( 0.092, -0.004, 0.460)),
        "shin.L":      (( 0.092, -0.004, 0.460), ( 0.088, 0.010, 0.068)),
        "foot.L":      (( 0.088, 0.010, 0.068), ( 0.090, -0.080, 0.024)),
        "toe.L":       (( 0.090, -0.080, 0.024), ( 0.090, -0.150, 0.020)),

        "thigh.R":     ((-0.086, 0.006, 0.865), (-0.092, -0.004, 0.460)),
        "shin.R":      ((-0.092, -0.004, 0.460), (-0.088, 0.010, 0.068)),
        "foot.R":      ((-0.088, 0.010, 0.068), (-0.090, -0.080, 0.024)),
        "toe.R":       ((-0.090, -0.080, 0.024), (-0.090, -0.150, 0.020)),
    }


def build_abraham_materials():
    return [
        make_material("abraham_skin",        (0.54, 0.38, 0.26), roughness=0.76),
        make_material("abraham_skin_lip",    (0.39, 0.22, 0.16), roughness=0.72),
        make_material("abraham_hair",        (0.75, 0.72, 0.66), roughness=0.88),
        make_material("abraham_brow",        (0.41, 0.38, 0.34), roughness=0.88),
        make_material("abraham_eye_white",   (0.74, 0.71, 0.66), roughness=0.48),
        make_material("abraham_eye_dark",    (0.032, 0.022, 0.018), roughness=0.32),
        make_material("abraham_mouth_inner", (0.09, 0.035, 0.030), roughness=0.90),
        make_material("abraham_robe_main",   (0.66, 0.59, 0.47), roughness=0.88),
        make_material("abraham_robe_inner",  (0.46, 0.38, 0.27), roughness=0.88),
        make_material("abraham_shawl",       (0.55, 0.46, 0.35), roughness=0.88),
        make_material("abraham_headwrap",    (0.75, 0.70, 0.60), roughness=0.86),
        make_material("abraham_headband",    (0.17, 0.12, 0.085), roughness=0.82),
        make_material("abraham_sash",        (0.32, 0.22, 0.145), roughness=0.84),
        make_material("abraham_sandal",      (0.19, 0.125, 0.075), roughness=0.72),
    ]


def build_abraham_body(scene, mats, joints, rng):
    sm = SculptMesh("abraham_body", mats)

    # 1. Dignified Elderly Head & Expressive Face
    head_cfg = {
        "head_base_z": 1.395,
        "head_h": 0.275,
        "head_w": 0.089,
        "head_d": 0.104,
        "head_y": -0.018,
        "mat_skin": "abraham_skin",
        "mat_lip": "abraham_skin_lip",
        "mat_mouth_in": "abraham_mouth_inner",
        "mat_brow": "abraham_brow",
        "mat_eye_w": "abraham_eye_white",
        "mat_eye_d": "abraham_eye_dark",
        "elderly": True,
    }
    fref = build_head_and_face(sm, head_cfg)
    hz = head_cfg["head_base_z"]
    hh = head_cfg["head_h"]
    hw = head_cfg["head_w"]
    hd = head_cfg["head_d"]
    hy = head_cfg["head_y"]

    # 2. Ancient Patriarch Headcloth (Keffiyeh / Folded Turban Wrap + Braided Headband + Draped Side Tails)
    # Crown wrap (stays <= 1.70m!)
    hw_specs = [
        (0.60, 1.12, 0.62, 1.24, 0.025),
        (0.73, 1.18, 0.96, 1.28, 0.014),
        (0.84, 1.22, 1.12, 1.26, 0.008),
        (0.94, 1.15, 1.10, 1.18, 0.008),
        (1.03, 0.96, 0.94, 1.00, 0.010),
        (1.09, 0.66, 0.66, 0.72, 0.012),
        (1.11, 0.28, 0.28, 0.32, 0.012),
    ]
    hw_rings = []
    for vf, rxs, ryf, ryb, ys in hw_specs:
        z = hz + vf * hh
        ring = []
        for s in range(14):
            th = 2.0 * math.pi * s / 14
            sx, cy = math.sin(th), math.cos(th)
            # Keep forehead above eyebrows clearly visible!
            if cy > 0.35 and vf < 0.78:
                ry_use = hd * 0.50
                z_use = z + 0.018 * (cy - 0.35)
            else:
                ry_use = hd * (ryf if cy >= 0.0 else ryb)
                z_use = z
            fold = 1.0 + 0.035 * math.sin(6.0 * th + vf * 5.0)
            ring.append(Vector((sx * hw * rxs * fold, hy + ys - cy * ry_use * fold, z_use)))
        hw_rings.append(ring)
    sm.add_loft(hw_rings, mat_name="abraham_headwrap", region="head", cap_start=True, cap_end=True)

    # Dark braided wool headband (Agal) circling upper brow & temples
    band_rings = []
    for dz, r_sc in ((-0.014, 1.20), (-0.005, 1.26), (0.006, 1.26), (0.015, 1.19)):
        ring = []
        for s in range(14):
            th = 2.0 * math.pi * s / 14
            sx, cy = math.sin(th), math.cos(th)
            # Tilts slightly lower in back, higher across forehead so brows never get covered
            z_tilt = hz + 0.84 * hh + 0.015 * cy + dz
            rx = hw * r_sc
            ry = hd * (1.06 if cy >= 0.0 else 1.22) * (r_sc / 1.20)
            ring.append(Vector((sx * rx, hy + 0.010 - cy * ry, z_tilt)))
        band_rings.append(ring)
    sm.add_loft(band_rings, mat_name="abraham_headband", region="head", cap_start=True, cap_end=True)

    # Draped headcloth side-tails falling gently past temples/ears onto shoulders
    for side in (-1.0, 1.0):
        st_pts = [
            Vector((side * 0.095, hy + 0.015, hz + 0.78 * hh)),
            Vector((side * 0.106, hy + 0.018, hz + 0.56 * hh)),
            Vector((side * 0.108, hy + 0.012, hz + 0.32 * hh)),
            Vector((side * 0.104, hy - 0.002, hz + 0.06 * hh)),
            Vector((side * 0.112, hy - 0.015, 1.325)),
            Vector((side * 0.122, hy - 0.025, 1.265)),
            Vector((side * 0.124, hy - 0.030, 1.215)),
        ]
        st_rad = [
            (0.018, 0.032),
            (0.020, 0.042),
            (0.021, 0.048),
            (0.020, 0.048),
            (0.022, 0.045),
            (0.020, 0.040),
            (0.014, 0.026),
        ]
        # Blend upper side-tail to head, lower tip to neck/chest via 'beard' weighting curve!
        sm.add_tube(st_pts, st_rad, segs=6, mat_name="abraham_headwrap", region="beard",
                    ref_up=Vector((side, 0.0, 0.0)))

    # Back headcloth veil draping down behind neck onto upper back
    bv_pts = [
        Vector((0.0, hy + 0.115, hz + 0.76 * hh)),
        Vector((0.0, hy + 0.122, hz + 0.50 * hh)),
        Vector((0.0, hy + 0.120, hz + 0.22 * hh)),
        Vector((0.0, hy + 0.118, 1.340)),
        Vector((0.0, hy + 0.122, 1.260)),
        Vector((0.0, hy + 0.125, 1.195)),
    ]
    bv_rad = [
        (0.092, 0.018),
        (0.105, 0.020),
        (0.112, 0.020),
        (0.120, 0.019),
        (0.126, 0.017),
        (0.114, 0.012),
    ]
    sm.add_tube(bv_pts, bv_rad, segs=8, mat_name="abraham_headwrap", region="beard",
                ref_up=Vector((1.0, 0.0, 0.0)))

    # 3. White Patriarch Hair Locks, Expressive Split Mustache & Long Sculpted Beard
    # Wispy white side hair peeking beneath headwrap
    for side in (-1.0, 1.0):
        sm.add_tuft(
            (side * 0.086, hy - 0.012, hz + 0.62 * hh),
            (side * 0.10, -0.05, -0.99), 0.095, 0.018, 0.014,
            mat_name="abraham_hair", region="head", segs=4, steps=3,
        )

    # Split sculpted white mustache (droops visibly at corners during `worry` while keeping mouth readable!)
    zm = fref["z_mouth"]
    ym = fref["y_mouth"]
    for side in (-1.0, 1.0):
        m_pts, m_rad, m_wor = [], [], []
        for i in range(5):
            u = i / 4.0  # 0 = philtrum center, 1 = outer corner wing
            px = side * (0.005 + 0.040 * u)
            py = ym - 0.012 + 0.022 * (u ** 1.6)
            pz = zm + 0.0135 - 0.016 * (u ** 1.4)
            m_pts.append(Vector((px, py, pz)))
            m_rad.append((0.0095 * (1.0 - 0.35 * u), 0.009 * (1.0 - 0.3 * u)))
            # Mustache wings droop sharply down with mouth corners in `worry`
            m_wor.append(Vector((-side * 0.002 * u, 0.0025 * u, -0.0095 * (u ** 1.3) + 0.002 * (1.0 - u))))
        sm.add_tube(m_pts, m_rad, segs=4, mat_name="abraham_hair", region="head", worries=m_wor)

    # Main long sculpted white patriarch beard (jawline -> flowing down over chest to z = 1.135m!)
    beard_specs = [
        # (z, rx, ry_front, ry_back, y_center)
        (1.445, 0.082, 0.078, 0.026, hy - 0.024),  # cheek/jaw wrap
        (1.415, 0.086, 0.084, 0.032, hy - 0.030),  # below chin
        (1.380, 0.088, 0.076, 0.034, hy - 0.044),  # full upper beard
        (1.335, 0.084, 0.068, 0.032, hy - 0.060),  # resting over collarbone
        (1.285, 0.074, 0.056, 0.028, hy - 0.074),  # mid chest flow
        (1.235, 0.060, 0.044, 0.024, hy - 0.082),  # tapering flow
        (1.185, 0.042, 0.032, 0.018, hy - 0.084),  # lower taper
        (1.140, 0.020, 0.016, 0.012, hy - 0.082),  # soft sculpted beard tip
    ]
    b_rings = []
    b_worries = []
    for r_i, (z, rx, ryf, ryb, yc) in enumerate(beard_specs):
        ring = []
        wring = []
        for s in range(10):
            th = 2.0 * math.pi * s / 10
            sx, cy = math.sin(th), math.cos(th)
            # Leave clean scoop right below lower lip so mouth & frown stay visible
            zv = z
            if r_i == 0 and cy > 0.4:
                zv -= 0.016 * ((cy - 0.4) / 0.6)
            flute = 1.0 + 0.07 * math.cos(5.0 * th)
            x = sx * rx * flute
            y = yc - cy * (ryf if cy >= 0.0 else ryb) * flute
            ring.append(Vector((x, y, zv)))
            # Subtle chin-zone downward tension on top front ring in `worry`
            if r_i <= 1 and cy > 0.3:
                wring.append(Vector((0.0, 0.001, -0.003 * (1 - r_i * 0.5))))
            else:
                wring.append(Vector((0.0, 0.0, 0.0)))
        b_rings.append(ring)
        b_worries.append(wring)
    sm.add_loft(b_rings, mat_name="abraham_hair", region="beard", ring_worries=b_worries, cap_start=True, cap_end=True)

    # 6 Layered sculpted beard lock ridges along front & sides for rich low-poly texture
    beard_locks = [
        (( 0.000, hy - 0.104, 1.380), ( 0.00, -0.18, -0.98), 0.255, 0.024, 0.016, ( 0.000,  0.028, 0.0)),
        (( 0.036, hy - 0.092, 1.395), ( 0.04, -0.16, -0.98), 0.225, 0.021, 0.015, (-0.012,  0.026, 0.0)),
        ((-0.036, hy - 0.092, 1.395), (-0.04, -0.16, -0.98), 0.225, 0.021, 0.015, ( 0.012,  0.026, 0.0)),
        (( 0.064, hy - 0.064, 1.410), ( 0.06, -0.15, -0.98), 0.185, 0.019, 0.014, (-0.020,  0.018, 0.0)),
        ((-0.064, hy - 0.064, 1.410), (-0.06, -0.15, -0.98), 0.185, 0.019, 0.014, ( 0.020,  0.018, 0.0)),
        (( 0.018, hy - 0.102, 1.320), (-0.06, -0.10, -0.99), 0.175, 0.018, 0.013, (-0.008,  0.016, 0.0)),
    ]
    for base, dr, ln, wx, ty, curl in beard_locks:
        sm.add_tuft(base, dr, ln, wx, ty, mat_name="abraham_hair", region="beard", segs=3, steps=4, curl_vec=curl)

    # 4. Inner Tunic Collar (warm sand-ochre peeking at neckline)
    ic_rings = []
    for z, rx, ry, yc in (
        (1.24, 0.135, 0.094,  0.004),
        (1.31, 0.122, 0.088,  0.000),
        (1.36, 0.068, 0.062, -0.010),
        (1.38, 0.052, 0.050, -0.013),
    ):
        ic_rings.append([
            Vector((math.sin(2 * math.pi * s / 12) * rx, yc - math.cos(2 * math.pi * s / 12) * ry, z))
            for s in range(12)
        ])
    sm.add_loft(ic_rings, mat_name="abraham_robe_inner", region="torso", cap_start=True, cap_end=True)

    # 5. Long Humble Cream/Beige Pleated Linen Robe (24 radial segs = 12 crisp alternating fold ridges!)
    # Watertight closed shell with folded inner bottom hem cuff (z=0.075 -> inner z=0.17)
    robe_specs = [
        # (z, rx, ry_f, ry_b, y_off, pleat_amp, region)
        (0.165, 0.185, 0.135, 0.140,  0.005, 0.02, "skirt"),  # inner hidden hem top
        (0.085, 0.228, 0.165, 0.172,  0.006, 0.08, "skirt"),  # inner hem lip
        (0.075, 0.252, 0.184, 0.192,  0.006, 0.10, "skirt"),  # outer ankle hem
        (0.180, 0.238, 0.172, 0.182,  0.006, 0.095, "skirt"),
        (0.320, 0.218, 0.156, 0.166,  0.006, 0.090, "skirt"),
        (0.460, 0.200, 0.144, 0.152,  0.007, 0.085, "skirt"),  # knee level
        (0.600, 0.186, 0.134, 0.142,  0.008, 0.078, "skirt"),
        (0.740, 0.176, 0.126, 0.134,  0.009, 0.068, "skirt"),
        (0.860, 0.168, 0.120, 0.128,  0.010, 0.052, "skirt"),  # hips
        (0.950, 0.150, 0.108, 0.114,  0.010, 0.032, "torso"),  # waist cinch below sash
        (1.010, 0.144, 0.104, 0.110,  0.011, 0.020, "torso"),  # sash groove
        (1.080, 0.158, 0.114, 0.122,  0.012, 0.036, "torso"),  # bloused linen above sash
        (1.160, 0.166, 0.116, 0.128,  0.015, 0.030, "torso"),  # elderly stooped upper back (+Y!)
        (1.240, 0.172, 0.114, 0.128,  0.014, 0.024, "torso"),
        (1.300, 0.162, 0.100, 0.112,  0.008, 0.015, "torso"),  # gently sloped elderly shoulders
        (1.345, 0.094, 0.074, 0.082, -0.002, 0.008, "torso"),  # neckline
        (1.310, 0.072, 0.058, 0.064, -0.004, 0.000, "torso"),  # inner collar tuck
    ]
    r_segs = 24
    bm_rings = []
    r_regions = []
    r_coords = []
    for z, rx, ryf, ryb, yo, p_amp, reg in robe_specs:
        ring_co = []
        bm_r = []
        for s in range(r_segs):
            th = 2.0 * math.pi * s / r_segs
            sx, cy = math.sin(th), math.cos(th)
            # Sharp crisp alternating cloth pleat ridges + broad organic drape asymmetry
            pleat = 1.0 + p_amp * (1.0 if s % 2 == 0 else -0.85) * (0.75 + 0.25 * math.sin(3.0 * th + z * 2.5))
            # Subtle slight hem wave
            zv = z + (0.009 * math.sin(5.0 * th) if z < 0.10 else 0.0)
            if z >= 1.31 and cy > 0.45:
                zv -= 0.032 * ((cy - 0.45) / 0.55)
            x = sx * rx * pleat
            y = yo - cy * (ryf if cy >= 0.0 else ryb) * pleat
            co = Vector((x, y, zv))
            ring_co.append(co)
            bm_r.append(sm._add_vert(co, region=reg))
        r_coords.append(ring_co)
        bm_rings.append(bm_r)
        r_regions.append(reg)

    mat_robe_idx = sm.mat_index["abraham_robe_main"]
    r_faces = []
    for r_i in range(len(bm_rings) - 1):
        r0, r1 = bm_rings[r_i], bm_rings[r_i + 1]
        for s in range(r_segs):
            sn = (s + 1) % r_segs
            f = sm._safe_face([r0[s], r0[sn], r1[sn], r1[s]], mat_robe_idx)
            if f is not None:
                r_faces.append(f)
    for idx_end, rev in ((0, True), (len(bm_rings) - 1, False)):
        c = sum(r_coords[idx_end], Vector()) / r_segs
        vc = sm._add_vert(c, region=r_regions[idx_end])
        rr = bm_rings[idx_end]
        for s in range(r_segs):
            sn = (s + 1) % r_segs
            verts = [vc, rr[sn], rr[s]] if rev else [vc, rr[s], rr[sn]]
            f = sm._safe_face(verts, mat_robe_idx)
            if f is not None:
                r_faces.append(f)
    bmesh.ops.recalc_face_normals(sm.bm, faces=r_faces)

    # 6. Draped Oatmeal-Beige Patriarchal Shoulder Mantle / Shawl
    shawl_specs = [
        (1.06, 0.176, 0.128, 0.142, 0.065),
        (1.12, 0.184, 0.132, 0.144, 0.055),
        (1.19, 0.188, 0.132, 0.144, 0.040),
        (1.26, 0.186, 0.124, 0.134, 0.022),
        (1.32, 0.154, 0.102, 0.114, 0.008),
        (1.34, 0.104, 0.080, 0.088, 0.000),
    ]
    sh_rings = []
    for z, rx, ryf, ryb, diag in shawl_specs:
        ring = []
        for s in range(16):
            th = 2.0 * math.pi * s / 16
            sx, cy = math.sin(th), math.cos(th)
            # Sweeps diagonally across chest: higher over left shoulder (+X), draped lower on right (-X)
            z_d = z + diag * sx + 0.012 * math.sin(6.0 * th)
            fold = 1.0 + 0.04 * math.sin(8.0 * th + z * 8.0)
            ring.append(Vector((sx * rx * fold, 0.010 - cy * (ryf if cy >= 0.0 else ryb) * fold, z_d)))
        sh_rings.append(ring)
    sm.add_loft(sh_rings, mat_name="abraham_shawl", region="torso", cap_start=True, cap_end=True)

    # Draped hanging mantle end over left shoulder front & back
    for y_dir, z_end in ((-1.0, 0.72), (1.0, 0.76)):
        dr_pts = [
            Vector((0.115, 0.008 + y_dir * 0.125, 1.29)),
            Vector((0.125, 0.008 + y_dir * 0.140, 1.15)),
            Vector((0.128, 0.008 + y_dir * 0.142, 1.00)),
            Vector((0.132, 0.008 + y_dir * 0.145, 0.86)),
            Vector((0.136, 0.008 + y_dir * 0.150, z_end)),
        ]
        dr_rad = [(0.048, 0.014), (0.056, 0.015), (0.058, 0.015), (0.054, 0.014), (0.044, 0.010)]
        reg_dr = "torso"
        sm.add_tube(dr_pts, dr_rad, segs=6, mat_name="abraham_shawl", region=reg_dr,
                    ref_up=Vector((1.0, 0.0, 0.0)))

    # 7. Woven Earth-Umber Cloth Waist Sash + Two Hanging Sash Ends
    sash_rings = []
    for z, rx, ry in (
        (0.955, 0.156, 0.118),
        (0.985, 0.164, 0.124),
        (1.020, 0.164, 0.124),
        (1.050, 0.156, 0.118),
    ):
        sash_rings.append([
            Vector((math.sin(2 * math.pi * s / 16) * rx, 0.011 - math.cos(2 * math.pi * s / 16) * ry, z))
            for s in range(16)
        ])
    sm.add_loft(sash_rings, mat_name="abraham_sash", region="torso", cap_start=True, cap_end=True)

    # Two knotted hanging sash ends falling along front-right hip
    for off_x, z_bot in ((-0.075, 0.62), (-0.115, 0.69)):
        se_pts = [
            Vector((off_x, -0.116, 0.98)),
            Vector((off_x - 0.012, -0.134, 0.88)),
            Vector((off_x - 0.018, -0.144, 0.76)),
            Vector((off_x - 0.024, -0.152, z_bot)),
        ]
        sm.add_tube(se_pts, [(0.022, 0.010), (0.026, 0.010), (0.028, 0.009), (0.024, 0.007)],
                    segs=4, mat_name="abraham_sash", region="skirt", ref_up=Vector((1.0, 0.0, 0.0)))

    # 8. Loose Flowing Linen Sleeves + Lean Elderly Wrists & Hands
    for side in (-1.0, 1.0):
        s_tag = "L" if side > 0 else "R"
        p_sh = Vector(joints[f"upper_arm.{s_tag}"][0])
        p_el = Vector(joints[f"forearm.{s_tag}"][0])
        p_wr = Vector(joints[f"hand.{s_tag}"][0])

        # Loose flowing sleeve draping slightly downward (-Z gravity sag!) with folded cuff
        sl_pts = [
            p_sh.lerp(p_el, -0.08),
            p_sh.lerp(p_el,  0.15) + Vector((0.0, 0.0, -0.008)),
            p_sh.lerp(p_el,  0.50) + Vector((0.0, 0.0, -0.015)),
            p_sh.lerp(p_el,  0.90) + Vector((0.0, 0.0, -0.018)),
            p_el.lerp(p_wr,  0.22) + Vector((0.0, 0.0, -0.020)),
            p_el.lerp(p_wr,  0.55) + Vector((0.0, 0.0, -0.022)),
            p_el.lerp(p_wr,  0.86) + Vector((0.0, 0.0, -0.018)),  # wide draped sleeve cuff
            p_el.lerp(p_wr,  0.88) + Vector((0.0, 0.0, -0.012)),  # inner cuff rim
            p_el.lerp(p_wr,  0.74) + Vector((0.0, 0.0, -0.006)),  # inner sleeve tuck
        ]
        sl_rad = [
            (0.056, 0.058),
            (0.064, 0.068),
            (0.062, 0.072),
            (0.060, 0.074),
            (0.062, 0.078),
            (0.064, 0.084),
            (0.062, 0.082),
            (0.050, 0.064),
            (0.036, 0.044),
        ]
        def sleeve_fold(th, u):
            return 1.0 + 0.06 * math.sin(5.0 * th + u * 3.0)
        sm.add_tube(
            sl_pts, sl_rad, segs=10, mat_name="abraham_robe_main",
            region=f"arm_{s_tag}", ref_up=Vector((0.0, -1.0, 0.0)),
            profile_fn=sleeve_fold,
        )

        # Lean elderly forearm/wrist emerging from inside the wide sleeve
        wr_pts = [p_el.lerp(p_wr, 0.58), p_el.lerp(p_wr, 0.82), p_el.lerp(p_wr, 1.02)]
        wr_rad = [(0.028, 0.025), (0.023, 0.019), (0.021, 0.016)]
        sm.add_tube(wr_pts, wr_rad, segs=6, mat_name="abraham_skin", region=f"arm_{s_tag}")

        # Slender elderly hands
        build_hand(sm, p_wr, p_wr - p_el, side, scale=0.95, mat_skin="abraham_skin", slender=True)

    # 9. Lean Ankles, Elderly Feet & Worn Leather Sandals peeking out beneath robe hem
    for side in (-1.0, 1.0):
        s_tag = "L" if side > 0 else "R"
        p_kn = Vector(joints[f"shin.{s_tag}"][0])
        p_an = Vector(joints[f"foot.{s_tag}"][0])
        fx = p_an.x

        # Lower ankle extending cleanly up inside robe hem (no gap when lying down!)
        ank_pts = [p_kn.lerp(p_an, 0.52), p_kn.lerp(p_an, 0.78), p_kn.lerp(p_an, 0.98), p_an - Vector((0, 0, 0.02))]
        ank_rad = [(0.036, 0.038), (0.031, 0.033), (0.029, 0.030), (0.028, 0.029)]
        sm.add_tube(ank_pts, ank_rad, segs=8, mat_name="abraham_skin", region=f"leg_{s_tag}")

        # Thin leather sandal sole (z = 0.000..0.014)
        sole_specs = [
            ( 0.048, 0.000, 0.014, 0.034),
            (-0.005, 0.000, 0.014, 0.037),
            (-0.075, 0.000, 0.014, 0.042),
            (-0.145, 0.000, 0.014, 0.040),
            (-0.175, 0.002, 0.014, 0.028),
        ]
        s_rings = []
        for fy_p, zb, zt, hw_s in sole_specs:
            zc = 0.5 * (zb + zt)
            rz = 0.5 * (zt - zb)
            s_rings.append([
                Vector((fx + math.cos(2 * math.pi * s / 8) * hw_s, fy_p, zc + math.sin(2 * math.pi * s / 8) * rz))
                for s in range(8)
            ])
        sm.add_loft(s_rings, mat_name="abraham_sandal", region=f"leg_{s_tag}", cap_start=True, cap_end=True)

        # Bare elderly foot resting on sandal sole
        foot_specs = [
            ( 0.042, 0.012, 0.056, 0.029),
            (-0.005, 0.012, 0.064, 0.032),
            (-0.068, 0.012, 0.048, 0.036),
            (-0.130, 0.012, 0.034, 0.036),
            (-0.165, 0.012, 0.025, 0.026),
        ]
        ft_rings = []
        for fy_p, zb, zt, hw_f in foot_specs:
            zc = 0.5 * (zb + zt)
            rz = 0.5 * (zt - zb)
            ft_rings.append([
                Vector((fx + math.cos(2 * math.pi * s / 8) * hw_f, fy_p, zc + math.sin(2 * math.pi * s / 8) * rz))
                for s in range(8)
            ])
        sm.add_loft(ft_rings, mat_name="abraham_skin", region=f"leg_{s_tag}", cap_start=True, cap_end=True)

        # Simple leather strap across instep
        st_pts = [
            Vector((fx - 0.038, -0.075, 0.012)),
            Vector((fx - 0.024, -0.075, 0.045)),
            Vector((fx + 0.024, -0.075, 0.045)),
            Vector((fx + 0.038, -0.075, 0.012)),
        ]
        sm.add_tube(st_pts, [(0.009, 0.005)] * 4, segs=4, mat_name="abraham_sandal", region=f"leg_{s_tag}",
                    ref_up=Vector((0.0, 1.0, 0.0)))

    return sm.to_object(scene, add_worry_shape_key=True)


def build_abraham_actions(arm_obj):
    # 1. `lie`: lying peacefully on his back on z=0, head gently propped up, hands folded on belly
    # hips rot_x(-88 deg) lays back along floor (+Y=head, -Y=feet, +Z=face up)
    lie_pose = {
        "_hips_loc": (0.0, 0.0, -0.745),
        "hips":        (-88.0,  0.0,  0.0),
        "spine":       (  6.0,  0.0,  0.0),
        "chest":       ( 10.0,  0.0,  0.0),
        "neck":        ( 14.0,  0.0,  0.0),
        "head":        ( 16.0,  0.0,  6.0),

        # Arms resting gently across chest/belly, hands overlapping softly
        "shoulder.L":  (  0.0,  4.0, -10.0),
        "upper_arm.L": (-16.0, 16.0,   0.0),
        "forearm.L":   (-62.0, 38.0,   0.0),
        "hand.L":      ( -8.0,  0.0,   0.0),

        "shoulder.R":  (  0.0, -4.0,  10.0),
        "upper_arm.R": (-14.0, -16.0,  0.0),
        "forearm.R":   (-54.0, -36.0,  0.0),
        "hand.R":      ( -6.0,  0.0,   0.0),

        # Relaxed legs with gentle knee bend
        "thigh.L":     (-10.0, -4.0,  0.0),
        "shin.L":      ( 14.0,  0.0,  0.0),
        "foot.L":      ( 18.0,  0.0,  0.0),

        "thigh.R":     ( -8.0,  5.0,  0.0),
        "shin.R":      ( 12.0,  0.0,  0.0),
        "foot.R":      ( 20.0,  0.0,  0.0),
    }
    lie_pose_end = dict(lie_pose)
    lie_pose_end["chest"] = (10.05, 0.0, 0.0)
    act_lie = create_pose_action(arm_obj, "lie", [(1, lie_pose), (10, lie_pose_end)], linear=True)

    # 2. `idle_breath`: slow serene lying breath loop (84 frames = 3.5s @ 24fps)
    def lie_breath_pose(phase):
        s = 0.5 - 0.5 * math.cos(2.0 * math.pi * phase)
        p = dict(lie_pose)
        p["spine"]       = ( 6.0 + 1.1 * s, 0.0, 0.0)
        p["chest"]       = (10.0 + 2.4 * s, 0.0, 0.0)
        p["neck"]        = (14.0 - 1.6 * s, 0.0, 0.0)
        p["head"]        = (16.0 - 1.4 * s, 0.0, 6.0)
        p["upper_arm.L"] = (-16.0 - 1.8 * s, 16.0, 0.0)
        p["upper_arm.R"] = (-14.0 - 1.8 * s, -16.0, 0.0)
        return p

    breath_keys = [
        (1,  lie_breath_pose(0.0)),
        (22, lie_breath_pose(0.25)),
        (43, lie_breath_pose(0.50)),
        (64, lie_breath_pose(0.75)),
        (85, lie_breath_pose(1.0)),
    ]
    act_breath = create_pose_action(arm_obj, "idle_breath", breath_keys, linear=False)
    return [act_lie, act_breath]


# ---------------------------------------------------------------------------
# Export Pipeline (GLB + BLEND per actor in isolated clean scene)
# ---------------------------------------------------------------------------

def count_scene_triangles(scene):
    dg = bpy.context.evaluated_depsgraph_get()
    total = 0
    for obj in scene.objects:
        if obj.type == "MESH":
            ev = obj.evaluated_get(dg)
            me = ev.to_mesh()
            me.calc_loop_triangles()
            total += len(me.loop_triangles)
            ev.to_mesh_clear()
    return total


def export_actor(out_dir, actor_name, arm_obj):
    glb_path = os.path.abspath(os.path.join(out_dir, f"{actor_name}.glb"))
    blend_path = os.path.abspath(os.path.join(out_dir, f"{actor_name}.blend"))

    # Export GLB with required glTF 2.0 settings (Blender 4.0.2 safe kwargs)
    kwargs = {
        "filepath": glb_path,
        "export_format": "GLB",
        "export_animations": True,
        "export_animation_mode": "ACTIONS",
        "export_morph": True,
        "export_apply": False,
        "export_yup": True,
        "export_materials": "EXPORT",
        "export_skins": True,
        "export_def_bones": False,
    }
    rna_props = bpy.ops.export_scene.gltf.get_rna_type().properties
    if "export_optimize_animation_size" in rna_props:
        kwargs["export_optimize_animation_size"] = False
    if "export_force_sampling" in rna_props:
        kwargs["export_force_sampling"] = True

    bpy.ops.export_scene.gltf(**kwargs)

    # Reset armature to clean rest pose for the saved .blend file
    if arm_obj.animation_data is not None:
        arm_obj.animation_data.action = None
    for pb in arm_obj.pose.bones:
        pb.matrix_basis.identity()
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()

    bpy.ops.wm.save_as_mainfile(filepath=blend_path)


def generate_esau(out_dir):
    sc = reset_scene(fps=24, frame_end=73)
    rng = random.Random(101)
    mats = build_esau_materials()
    joints = get_esau_joints()
    arm_obj = build_armature(sc, "actor_rig", joints)

    body_obj, body_meta = build_esau_body(sc, mats, joints, rng)
    bind_mesh_to_armature(body_obj, arm_obj, body_meta, joints, is_long_robe=False)

    bow_obj, pouch_obj = build_esau_props(sc, mats)
    bind_rigid_prop(bow_obj, arm_obj, "chest")
    bind_rigid_prop(pouch_obj, arm_obj, "hips")

    actions = build_esau_actions(arm_obj)
    attach_actions_to_armature(arm_obj, actions)

    tris = count_scene_triangles(sc)
    print(f"[make_actors] esau: tris={tris}, actions={[a.name for a in actions]}")
    export_actor(out_dir, "esau", arm_obj)


def generate_abraham(out_dir):
    sc = reset_scene(fps=24, frame_end=85)
    rng = random.Random(202)
    mats = build_abraham_materials()
    joints = get_abraham_joints()
    arm_obj = build_armature(sc, "actor_rig", joints)

    body_obj, body_meta = build_abraham_body(sc, mats, joints, rng)
    bind_mesh_to_armature(body_obj, arm_obj, body_meta, joints, is_long_robe=True)

    actions = build_abraham_actions(arm_obj)
    attach_actions_to_armature(arm_obj, actions)

    tris = count_scene_triangles(sc)
    print(f"[make_actors] abraham_old: tris={tris}, actions={[a.name for a in actions]}")
    export_actor(out_dir, "abraham_old", arm_obj)


def main():
    args = parse_args()
    os.makedirs(args.out, exist_ok=True)
    generate_esau(args.out)
    generate_abraham(args.out)
    print("[make_actors] done:", os.path.abspath(args.out))


if __name__ == "__main__":
    main()
