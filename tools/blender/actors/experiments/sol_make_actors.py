"""Build and export two skinned characters with Blender 4.0.2."""

import argparse
import math
from pathlib import Path
import random
import sys

import bpy
from mathutils import Quaternion, Vector


TAU = math.tau
UP = Vector((0, 0, 1))
X = Vector((1, 0, 0))


def mix(a, b, t):
    return a + (b - a) * t


def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def bell(x, center, width):
    return math.exp(-((x - center) / width) ** 2)


def weighted(a, b, t):
    return {a: 1 - t, b: t}


PALETTE = {
    'skin': ('Copper skin', (.552, .279, .157)),
    'skin_light': ('Sunlit copper', (.580, .316, .187)),
    'skin_rose': ('Warm copper', (.509, .226, .135)),
    'lip': ('Clay lip', (.267, .086, .050)),
    'lip_low': ('Warm lower lip', (.395, .156, .101)),
    'shadow': ('Facial shadow', (.124, .045, .031)),
    'sclera': ('Eye ivory', (.88, .77, .61)),
    'iris': ('Amber iris', (.19, .079, .026)),
    'pupil': ('Dark pupil', (.029, .016, .011)),
    'glint': ('Eye highlight', (.85, .73, .54)),
    'hair': ('Russet hair', (.198, .058, .027)),
    'hair_lit': ('Russet sunlit', (.265, .087, .036)),
    'hair_dark': ('Russet shadow', (.091, .029, .019)),
    'fur': ('Wheat fleece', (.694, .494, .252)),
    'fur_lit': ('Honey fleece', (.813, .639, .388)),
    'fur_dark': ('Toasted fleece', (.513, .351, .170)),
    'hide': ('Walnut hide', (.125, .057, .032)),
    'hide_lit': ('Dressed hide', (.257, .128, .065)),
    'cord': ('Twisted flax', (.493, .306, .143)),
    'wood': ('Bow wood', (.236, .097, .044)),
    'wood_lit': ('Bow heartwood', (.380, .185, .079)),
    'linen': ('Natural linen', (.729, .635, .490)),
    'linen_lit': ('Ivory linen', (.841, .755, .605)),
    'linen_dark': ('Linen fold', (.561, .454, .340)),
    'linen_edge': ('Woven ochre edge', (.404, .263, .135)),
    'silver': ('Silver hair', (.63, .590, .491)),
    'silver_lit': ('White hair', (.815, .765, .651)),
    'silver_dark': ('Silver in shadow', (.46, .403, .319)),
}


def make_materials(old):
    swatches = dict(PALETTE)
    if old:
        swatches.update({
            'skin': ('Weathered skin', (.576, .330, .190)),
            'skin_light': ('Weathered skin light', (.620, .366, .219)),
            'skin_rose': ('Weathered skin warmth', (.486, .250, .139)),
            'iris': ('Olive-brown iris', (.139, .090, .043)),
        })
    materials = {}
    for key, (name, rgb) in swatches.items():
        mat = bpy.data.materials.new(name)
        mat.diffuse_color = (*rgb, 1)
        mat.use_nodes = True
        shader = mat.node_tree.nodes.get('Principled BSDF')
        shader.inputs['Base Color'].default_value = mat.diffuse_color
        shader.inputs['Roughness'].default_value = .84
        materials[key] = mat
    return materials


def make_rig(proportions):
    arm = bpy.data.armatures.new('Shared human skeleton')
    rig = bpy.data.objects.new('Actor rig', arm)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    rig.show_in_front = True
    bpy.ops.object.mode_set(mode='EDIT')

    def bone(name, parent, head, tail):
        b = arm.edit_bones.new(name)
        b.head, b.tail = proportions.point(head, name), proportions.point(tail, name)
        if parent:
            b.parent = arm.edit_bones[parent]

    bone('root', None, (0, 0, 0), (0, 0, .15))
    bone('hips', 'root', (0, .014, .857), (0, .014, .985))
    bone('spine', 'hips', (0, .014, .985), (0, .018, 1.132))
    bone('chest', 'spine', (0, .018, 1.132), (0, .016, 1.305))
    bone('neck', 'chest', (0, .016, 1.305), (0, .002, 1.416))
    bone('head', 'neck', (0, .002, 1.416), (0, .002, 1.668))
    for s, side in ((1, '.L'), (-1, '.R')):
        def limb(name, parent, head, tail):
            bone(name + side, parent, (s * head[0], *head[1:]), (s * tail[0], *tail[1:]))

        shoulder, elbow, wrist = (.169, .018, 1.267), (.238, .005, 1.056), (.263, -.023, .873)
        hand = (.281, -.035, .773)
        limb('clavicle', 'chest', (.039, .015, 1.279), shoulder)
        limb('upper_arm', 'clavicle' + side, shoulder, elbow)
        limb('forearm', 'upper_arm' + side, elbow, wrist)
        limb('hand', 'forearm' + side, wrist, hand)
        limb('fingers', 'hand' + side, hand, (.286, -.040, .742))
        hip, knee, ankle = (.087, .014, .852), (.100, -.024, .487), (.105, .014, .094)
        ball = (.105, -.115, .040)
        limb('thigh', 'hips', hip, knee)
        limb('shin', 'thigh' + side, knee, ankle)
        limb('foot', 'shin' + side, ankle, ball)
        limb('toes', 'foot' + side, ball, (.105, -.169, .027))

    bpy.ops.object.mode_set(mode='OBJECT')
    return rig


class Surface:
    """Collect polygons and bone weights in unscaled, shared bind coordinates."""

    def __init__(self, actor, name):
        self.actor, self.name = actor, name
        self.vertices, self.weights, self.polygons, self.colors = [], [], [], []
        self.expression = {}

    def vertex(self, co, weights, delta=None):
        i = len(self.vertices)
        self.vertices.append(Vector(co))
        self.weights.append({weights: 1.0} if isinstance(weights, str) else weights)
        if delta is not None:
            self.expression[i] = Vector(delta)
        return i

    def face(self, vertices, color):
        self.polygons.append(tuple(vertices))
        self.colors.append(color)

    def rows(self, rows, color, *, loop=False, caps=False, reverse=False):
        count = len(rows[0])
        for i, (lower, upper) in enumerate(zip(rows, rows[1:])):
            for j in range(count if loop else count - 1):
                k = (j + 1) % count
                face = (lower[j], lower[k], upper[k], upper[j])
                tint = color(i, j) if callable(color) else color
                if (i + j) % 2:
                    parts = ((face[0], face[1], face[3]), (face[1], face[2], face[3]))
                else:
                    parts = (face[:3], (face[0], face[2], face[3]))
                for part in parts:
                    self.face(part[::-1] if reverse else part, tint)
        if caps:
            for row, i, invert in ((rows[0], 0, True), (rows[-1], len(rows) - 2, False)):
                co = sum((self.vertices[j] for j in row), Vector((0, 0, 0))) / count
                center = self.vertex(co, self.weights[row[0]])
                for j in range(count):
                    tri = (center, row[j], row[(j + 1) % count])
                    tint = color(i, j) if callable(color) else color
                    self.face(tri[::-1] if invert != reverse else tri, tint)

    def tube(self, path, weights, color, *, sides=8, across=X, crease=0, delta=None):
        """Loft elliptical sections along a curved path, with optional fluting."""
        rows = []
        for i, (point, width, depth) in enumerate(path):
            center = Vector(point)
            axis = Vector(path[min(i + 1, len(path) - 1)][0]) - Vector(path[max(0, i - 1)][0])
            axis.normalize()
            radial = Vector(across) - axis * axis.dot(across)
            if radial.length_squared < 1e-6:
                radial = axis.cross(UP)
            radial.normalize()
            normal = axis.cross(radial)
            row = []
            for j in range(sides):
                t = j * TAU / sides
                ridge = 1 + crease * (math.cos(3 * t + .22 * i) + .5 * math.sin(5 * t))
                co = center + (radial * (width * math.cos(t)) + normal * (depth * math.sin(t))) * ridge
                row.append(self.vertex(co, weights(i) if callable(weights) else weights,
                                       delta(i) if delta else None))
            rows.append(row)
        self.rows(rows, color, loop=True, caps=True)

    def finish(self, smooth_faces=0):
        proportions = self.actor.proportions
        positions = [proportions.vertex(v, w) for v, w in zip(self.vertices, self.weights)]
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(positions, [], self.polygons)
        me.update()
        obj = bpy.data.objects.new(self.name, me)
        bpy.context.collection.objects.link(obj)
        slots = {}
        for poly, color in zip(me.polygons, self.colors):
            if color not in slots:
                slots[color] = len(me.materials)
                me.materials.append(self.actor.materials[color])
            poly.material_index = slots[color]
            poly.use_smooth = poly.index < smooth_faces
        groups = {}
        for i, weights in enumerate(self.weights):
            for name, weight in weights.items():
                if weight > .00001:
                    if name not in groups:
                        groups[name] = obj.vertex_groups.new(name=name)
                    groups[name].add([i], weight, 'REPLACE')
        if self.expression:
            obj.shape_key_add(name='Basis')
            worry = obj.shape_key_add(name='worry')
            for i, delta in self.expression.items():
                worry.data[i].co = proportions.vertex(self.vertices[i] + delta, self.weights[i])
        obj.parent = self.actor.rig
        skin = obj.modifiers.new('Weighted skeleton', 'ARMATURE')
        skin.object = self.actor.rig
        return obj


class Proportions:
    """Map the authored landmarks to a new stature before binding skin and actions."""

    def __init__(self, ratio, scale):
        self.stylization = (5.5 - ratio) / 3
        style = self.stylization
        self.height = mix(1.70, 1.217, style)
        head_height = self.height / ratio
        jaw = self.height - head_height
        pelvis = jaw * mix(.614, .520, style)
        shoulders = jaw - mix(.092, .042, style)
        self.landmarks = (
            (0, 0), (.094, .094 * mix(1, .75, style)),
            (.487, pelvis * mix(.568, .520, style)), (.857, pelvis),
            (1.305, shoulders), (1.393, jaw), (1.710, self.height),
        )
        self.body_width = mix(1, .94, style)
        self.body_depth = mix(1, 1.07, style)
        self.head_width = mix(1.025, 1.51, style)
        self.scale = scale

    def height_at(self, z):
        for (lo, a), (hi, b) in zip(self.landmarks, self.landmarks[1:]):
            if z <= hi:
                return mix(a, b, (z - lo) / (hi - lo))
        return self.height + (z - hi) * (b - a) / (hi - lo)

    def point(self, co, bone):
        x, y, z = co
        style = self.stylization
        # Use one continuous map for the neck, beard, hood and the top of the tunic.
        head = smooth(1.305, 1.393, z)
        x_out = x * mix(self.body_width, self.head_width, head)
        y_out = y * mix(self.body_depth, self.head_width, head)
        if bone.startswith(('thigh', 'shin', 'foot', 'toes')):
            sign = 1 if bone.endswith('.L') else -1
            spread = smooth(0, .54, max(0, .857 - z))
            width = mix(1, 1.30 if bone.startswith(('foot', 'toes')) else 1.14, style)
            center = sign * .105
            x_out = center * self.body_width + (x - center) * width + sign * .020 * style * spread
            if bone.startswith(('foot', 'toes')):
                y_out = .014 + (y - .014) * mix(1, 1.32, style)
        if bone.startswith(('clavicle', 'upper_arm', 'forearm', 'hand', 'fingers')):
            sign = 1 if bone.endswith('.L') else -1
            x_out += sign * .022 * style * (1 - smooth(1.20, 1.31, z))
            if bone.startswith(('hand', 'fingers')):
                # Keep the wrist shared with the forearm and give the palm room to read.
                palm = 1 - smooth(.804, .873, z)
                x_out += (x - sign * .271) * .29 * style * palm
                y_out += (y + .023) * .45 * style * palm
                return Vector((x_out, y_out, self.height_at(z) - .022 * style * palm)) * self.scale
        return Vector((x_out, y_out, self.height_at(z))) * self.scale

    def vertex(self, co, weights):
        return sum((self.point(co, bone) * weight for bone, weight in weights.items()), Vector())


class Actor:
    def __init__(self, old, ratio):
        self.old = old
        self.name = 'abraham_old' if old else 'esau'
        self.scale = 1 if old else 1.62 / 1.70
        self.proportions = Proportions(ratio, self.scale)
        self.rig = make_rig(self.proportions)
        self.materials = make_materials(old)
        self.rng = random.Random(291 if old else 603)


def interpolate_rows(rings, z):
    for lower, upper in zip(rings, rings[1:]):
        if z <= upper[0]:
            t = max(0, (z - lower[0]) / (upper[0] - lower[0]))
            return [mix(a, b, t) for a, b in zip(lower[1:], upper[1:])]
    return rings[-1][1:]


class Face:
    def __init__(self, actor):
        self.old = actor.old
        self.style = actor.proportions.stylization
        self.surface = Surface(actor, 'Face and expression')
        self.eye_z = 1.550 if self.old else 1.552
        self.mouth_z = 1.474 if self.old else 1.469
        self.rings = [  # height, half-width, anterior depth, posterior depth, center Y
            (1.393, .036, .051, .042, -.009),
            (1.410, .061, .074, .063, -.002),
            (1.432, .080, .102 if self.old else .094, .077, -.001),
            (1.453, .098 if self.old else .090, .106, .090, .002),
            (1.472, .105, .109, .100, .003),
            (1.491, .110, .105, .108, .004),
            (1.507, .117, .106, .114, .004),
            (1.525, .120, .110, .118, .003),
            (1.544, .119, .109, .120, .002),
            (1.560, .115, .109, .123, .002),
            (1.579, .118, .114, .123, .003),
            (1.599, .117, .112, .120, .004),
            (1.623, .113, .102, .114, .007),
            (1.646, .101, .086, .103, .009),
            (1.669, .073, .061, .077, .010),
            (1.683, .037, .034, .042, .011),
        ]
        if not self.old:
            self.rings = [ring for ring in self.rings if ring[0] not in (1.599, 1.669)]

    def front_y(self, x, z):
        w, fore, _, cy = interpolate_rows(self.rings, z)
        u = abs(x)
        y = cy - fore * math.sqrt(max(0, 1 - (x / w) ** 2))
        y += (.018 if self.old else .014) * bell(u, .053, .028) * bell(z, self.eye_z, .016)
        y -= (.010 if self.old else .013) * bell(u, .071, .032) * bell(z, 1.522, .019)
        y -= .010 * bell(u, .056, .038) * bell(z, 1.574, .014)
        y -= mix(.028 if self.old else .023, .018, self.style) * bell(u, 0, .023) * bell(z, 1.517, .020)
        y -= .012 * bell(u, 0, .022) * bell(z, 1.546, .027)
        y -= .008 * bell(u, .020, .013) * bell(z, 1.505, .012)
        y -= .006 * bell(u, 0, .021) * bell(z, self.mouth_z + .015, .020)
        return y

    def skull(self):
        rows = []
        count = 32
        for z, width, _, back, cy in self.rings:
            row = []
            for j in range(count):
                t = j * TAU / count
                c = math.cos(t)
                x = width * math.sin(t)
                y = self.front_y(x, z) if c >= 0 else cy - back * c
                row.append(self.surface.vertex((x, y, z), 'head'))
            rows.append(row)

        def complexion(i, j):
            if i in (6, 7) and j in (3, 4, 27, 28):
                return 'skin_rose'
            return 'skin_light' if i in (7, 9, 10) and j in (1, 30) else 'skin'

        self.surface.rows(rows, complexion, loop=True, caps=True)

    def ribbon(self, path, widths, colors, *, relief, worry=None):
        rows = []
        for i, (x, z) in enumerate(path):
            row = []
            for offset, extra in ((-1, 0), (0, .0016), (1, 0)):
                zz = z + widths[i] * offset
                y = self.front_y(x, zz) - relief - extra
                dz = worry[i] if worry else 0
                dy = self.front_y(x, zz + dz) - self.front_y(x, zz)
                delta = (0, dy, dz) if dz else None
                row.append(self.surface.vertex((x, y, zz), 'head', delta))
            rows.append(row)
        self.surface.rows(rows, lambda i, j: colors[j], reverse=path[-1][0] > path[0][0])

    def eye(self, s):
        zs = self.eye_z
        center = mix(.054, .057, self.style)
        width = mix(.029 if self.old else .032, .035 if self.old else .041, self.style)
        up, down = ((.009, .0075) if self.old else (.012, .010))
        opening = mix(1, 1.26 if self.old else 1.44, self.style)
        up, down = up * opening, down * opening

        def lid(t, contour):
            x = s * (center + width * t)
            z = zs + .003 * t + contour * max(0, 1 - t * t) ** .77
            return x, z

        def eye_y(x, z):
            return self.front_y(x, z) - .009 - .004 * bell(abs(x), center, .019)

        ts = [-1, -.77, -.46, 0, .43, .76, 1]
        rows = []
        for t in ts:
            row = []
            for contour in (-down, 0, up):
                x, z = lid(t, contour)
                row.append(self.surface.vertex((x, eye_y(x, z), z), 'head'))
            rows.append(row)
        self.surface.rows(rows, 'sclera', reverse=s > 0)

        gaze = s * (center - .003)
        for rx, rz, cy, cz, offset, color in (
            (width * .37, down * .93, gaze, zs, .004, 'iris'),
            (width * .19, down * .66, gaze, zs, .0056, 'pupil'),
            (.0018, .0018, gaze - .0028, zs + down * .35, .0070, 'glint'),
        ):
            points = []
            center_vertex = self.surface.vertex((cy, eye_y(cy, cz) - offset, cz), 'head')
            for j in range(10):
                t = TAU * j / 10
                x, z = cy + rx * math.cos(t), cz + rz * math.sin(t)
                points.append(self.surface.vertex((x, eye_y(x, z) - offset, z), 'head'))
            for j in range(10):
                self.surface.face((center_vertex, points[j], points[(j + 1) % 10]), color)

        for contour, color, stroke in ((up, 'shadow', .0023), (-down, 'skin_rose', .0022)):
            path = [lid(t, contour) for t in ts]
            self.ribbon(path if s < 0 else path[::-1], [.0012, stroke, stroke, stroke, stroke, stroke, .0012],
                        (color, color), relief=.0115)

        brow = [(s * x, zs + h + .45 * (up - .010)) for x, h in (
            (.026, .020), (.037, .024), (.054, .026), (.070, .023), (.084, .016), (.092, .013)
        )]
        thickness = [.002, .0052, .0057, .0044, .003, .001]
        change = [.021, .018, .007, -.004, -.008, -.008]
        if s > 0:
            brow, thickness, change = brow[::-1], thickness[::-1], change[::-1]
        self.ribbon(brow, thickness, ('silver_dark', 'silver_lit') if self.old else ('hair_dark', 'hair'),
                    relief=.0065, worry=change)

        if self.old:
            path = [(s * x, zs - down + h) for x, h in (
                (.030, -.005), (.048, -.010), (.064, -.012), (.079, -.009), (.089, -.001)
            )]
            self.ribbon(path if s < 0 else path[::-1], [.0006, .0029, .0037, .0029, .0006],
                        ('skin_rose', 'skin_light'), relief=.0034)

    def mouth_and_ears(self):
        z = self.mouth_z
        xs = [-.043, -.030, -.015, 0, .015, .030, .043]
        line = [.003, .000, -.0005, -.002, -.0005, .000, .003]
        worry = [-.017, -.012, -.003, .003, -.003, -.012, -.017]
        widths = [.0007, .0028, .0038, .0027, .0038, .0028, .0007]
        for h, half, colors, relief in (
            (.0018, widths, ('lip', 'lip_low'), .0031),
            (-.0024, [.0006, .0020, .0036, .0046, .0036, .0020, .0006], ('lip_low', 'lip_low'), .0033),
            (0, [.0005, .0010, .001, .0013, .001, .0010, .0005], ('shadow', 'shadow'), .0051),
        ):
            self.ribbon([(x, z + dz + h) for x, dz in zip(xs, line)], half, colors,
                        relief=relief, worry=worry)

        for s in (-1, 1):
            path = [((s * x, y, z), w, d) for x, y, z, w, d in (
                (.105, .004, 1.478, .008, .009), (.121, .004, 1.490, .015, .011),
                (.126, .011, 1.510, .019, .012), (.126, .012, 1.531, .018, .011),
                (.119, .013, 1.548, .008, .006),
            )]
            self.surface.tube(path, 'head', lambda i, j: 'skin_rose' if j in (4, 5) else 'skin',
                              sides=8)

    def draw(self):
        self.skull()
        self.skin_faces = len(self.surface.polygons)
        self.eye(-1)
        self.eye(1)
        if self.old:
            for z, width in ((1.606, .078), (1.620, .063)):
                xs = [-width, -.61 * width, 0, .61 * width, width]
                self.ribbon([(x, z + .005 * (1 - (x / width) ** 2)) for x in xs],
                            [.0004, .0015, .0021, .0015, .0004], ('skin_rose', 'skin_light'), relief=.003)
        self.mouth_and_ears()

    def finish(self):
        self.surface.finish(smooth_faces=self.skin_faces)


def sculpted_hair(actor, face):
    hair = Surface(actor, 'Swept russet hair')

    def scalp(a, t, offset=0):
        front = math.cos(a)
        border = 1.541 + .059 * max(0, front) ** 1.1 - .066 * max(0, -front) ** 1.2
        border += .009 * math.cos(5 * a + .45) + .006 * math.sin(8 * a + .30)
        vertical = math.sin(t * math.pi / 2)
        spread = math.cos(t * math.pi / 2)
        radius = (.129 + .005 * math.sin(4 * a + t * 4)) * spread + .009
        return (math.sin(a) * (radius + offset) - .019 * t,
                .013 - math.cos(a) * (radius * 1.06 + offset) + .017 * t,
                mix(border, 1.706, vertical) + offset * (.15 + t))

    count = 24
    rows = [[hair.vertex(scalp(j * TAU / count, t), 'head') for j in range(count)]
            for t in (0, .29, .55, .78, .94, .99)]
    hair.rows(rows, lambda i, j: 'hair_dark' if i == 0 and j % 3 != 0 else 'hair', loop=True)
    hair.face(rows[-1], 'hair')

    for i in range(12):
        a = i * TAU / 12 + actor.rng.uniform(-.06, .06)
        reach = actor.rng.uniform(.36, .68)
        if math.cos(a) > .45:
            reach += .14
        w = actor.rng.uniform(.023, .035)
        sweep = actor.rng.uniform(.39, .86)
        overhang = actor.rng.uniform(-.055, .16)
        if math.cos(a) > .38:
            overhang = max(-.040, overhang)
        lock = [
            (scalp(a + sweep, reach, -.012), w * .39, .006),
            (scalp(a + sweep * .62, reach * .74, .008), w, .010),
            (scalp(a + sweep * .18, reach * .32 + overhang * .40, .008), w * .76, .010),
            (scalp(a - .12, overhang, .002), .006, .004),
        ]
        tangent = Vector((math.cos(a), math.sin(a), 0))
        hair.tube(lock, 'head', lambda k, j: 'hair_lit' if (i + 2 * j) % 7 < 2 else 'hair',
                  sides=5, across=tangent)
    hair.finish(smooth_faces=len(hair.polygons))


def beard(actor, face):
    mesh = face.surface

    def beard_weights(z):
        return weighted('head', 'chest', .94 * (1 - smooth(1.238, 1.425, z)))

    sections = [  # height, center X, half-width, Y, frontal depth
        (1.186, -.024, .007, -.106, .009), (1.208, -.021, .033, -.102, .027),
        (1.248, -.018, .061, -.096, .047), (1.296, -.010, .081, -.083, .057),
        (1.352, .001, .090, -.058, .070), (1.400, .002, .100, -.037, .087),
        (1.448, 0, .103, -.028, .090),
    ]
    rows = []
    for i, (z, cx, w, cy, depth) in enumerate(sections):
        row = []
        for j in range(16):
            a = j * TAU / 16
            c = math.cos(a)
            zz = z
            if i == len(sections) - 1:
                zz += .078 * abs(math.sin(a)) ** 2
            y = cy - c * (depth if c > 0 else depth * .43)
            y -= .008 * max(c, 0) * math.cos(a * 9 + i * .63)
            row.append(mesh.vertex((cx + w * math.sin(a), y, zz), beard_weights(zz)))
        rows.append(row)
    mesh.rows(rows, lambda i, j: ('silver_lit', 'silver', 'silver', 'silver_dark')[(j + i // 3) % 4],
              loop=True, caps=True)

    for i in range(10):
        q = 2 * i / 9 - 1
        curl = actor.rng.uniform(-.016, .016)
        w = actor.rng.uniform(.0085, .014)
        path = [
            ((q * .101, -.052 - .055 * (1 - abs(q)), 1.452 + .060 * q * q), w * .8, .005),
            ((q * .090, -.113 - .021 * (1 - abs(q)), 1.409), w, .010),
            ((q * .082 + curl / 2, -.125 - .014 * (1 - abs(q)), 1.343), w, .010),
            ((q * .064 - .014 + curl, -.134, 1.270 + abs(q) * .034), w * .68, .008),
            ((q * .040 - .023 + curl, -.117, 1.191 + abs(q) * .077), .0045, .003),
        ]
        mesh.tube(path, lambda j: beard_weights(path[j][0][2]),
                  lambda k, j: 'silver_lit' if (i + j) % 4 == 0 else 'silver', sides=5)

    for s in (-1, 1):
        mesh.tube([
            ((s * .008, -.118, 1.492), .007, .004),
            ((s * .027, -.121, 1.490), .010, .008),
            ((s * .046, -.112, 1.481), .009, .008),
            ((s * .065, -.105, 1.467), .008, .007),
            ((s * .075, -.105, 1.446), .002, .003),
        ], 'head', ('silver', 'silver_lit')[s > 0], sides=7, across=UP,
                  delta=lambda i: (0, 0, -.009 * bell(i, 3, 1.05)) if i > 1 else (0, 0, 0))
        mesh.tube([
            ((s * .097, .070, 1.599), .023, .019), ((s * .111, .072, 1.537), .027, .020),
            ((s * .113, .069, 1.473), .026, .021), ((s * .101, .052, 1.432), .013, .013),
        ], 'head', lambda i, j: 'silver_lit' if j == 3 else 'silver_dark' if j == 0 else 'silver',
                  sides=6)


def headcloth(actor):
    cloth = Surface(actor, 'Wrapped linen headcloth')

    def hood(t, a):
        c = math.cos(a)
        width = mix(.132, .174, t) + .014 * math.sin(math.pi * t)
        x = math.sin(a) * width * (1 + .045 * math.sin(5 * a + t * 4))
        y = mix(-.104, .125, t) + (.033 + t * .014) * (1 - c)
        y += .010 * math.sin(4 * a + .9) * math.sin(t * math.pi)
        crest = mix(1.651, 1.698, smooth(0, .45, t)) - .336 * smooth(.50, 1, t)
        z = crest - (.133 - t * .042) * (1 - c) + .006 * math.cos(5 * a - t)
        return x, y, z

    samples = [-1.95, -1.71, -1.46, -1.19, -.88, -.56, -.27, 0, .27, .56, .88, 1.19, 1.46, 1.71, 1.95]
    rows = []
    for t in (0, .09, .20, .33, .45, .57, .69, .80, .91, 1):
        w = weighted('head', 'chest', .42 * smooth(.74, 1, t))
        rows.append([cloth.vertex(hood(t, a), w) for a in samples])
    cloth.rows(rows, lambda i, j: 'linen_dark' if j in (1, 12) else 'linen_lit' if i in (1, 5) else 'linen')

    for t, tint in ((.026, 'linen_edge'), (.12, 'linen_lit'), (.25, 'linen')):
        path = []
        for a in samples:
            x, y, z = hood(t, a)
            path.append(((x, y - .003, z + .003), .0045, .0045))
        cloth.tube(path, 'head', tint, sides=5, across=(0, 1, 0))

    for s in (-1, 1):
        cloth.tube([
            ((s * .109, -.050, 1.596), .022, .012), ((s * .130, -.040, 1.518), .028, .022),
            ((s * .128, -.048, 1.453), .029, .020), ((s * .142, -.056, 1.384), .033, .021),
            ((s * .169, -.065, 1.263 + .015 * (s == 1)), .025, .014),
        ], lambda i: weighted('head', 'chest', smooth(1.8, 4.4, i) * .68),
            lambda i, j: 'linen_lit' if j in (1, 2) else 'linen_dark' if j == 4 else 'linen',
            sides=8, crease=.12)

    cloth.finish()


def torso_weights(z):
    if z < 1.045:
        return weighted('hips', 'spine', smooth(.88, 1.045, z))
    if z < 1.28:
        return weighted('spine', 'chest', smooth(1.045, 1.21, z))
    return weighted('chest', 'neck', .50 * smooth(1.28, 1.39, z))


def actor_body(actor):
    old = actor.old
    body = Surface(actor, 'Pleated linen robe' if old else 'Scalloped sheepskin tunic')
    top = [(.840, .182, .105, .088), (.937, .168, .103, .089),
           (1.017, .151, .101, .084), (1.106, .158, .106, .093),
           (1.184, .187, .111, .106), (1.244, .210, .105, .103),
           (1.285, .196, .091, .091), (1.315, .134, .078, .078),
           (1.368, .069, .063, .069)]
    if old:
        bottom = [(.065, .203, .139, .103), (.095, .205, .141, .103),
                  (.170, .195, .134, .100), (.283, .183, .122, .096),
                  (.415, .179, .111, .094), (.551, .174, .113, .098),
                  (.700, .164, .115, .103), (.804, .174, .115, .108)]
        top = [(z, w * .92, f * 1.03, b) for z, w, f, b in top]
    else:
        bottom = [(.704, .168, .103, .095), (.717, .182, .113, .105),
                  (.742, .185, .117, .111), (.781, .188, .119, .109)]
    rings = bottom + top

    def garment(z, a, lift=0):
        w, f, b = interpolate_rows(rings, z)
        s, c = math.sin(a), math.cos(a)
        if old:
            hem = 1 - smooth(rings[0][0], rings[2][0], z)
            phase = a + .23 * z + .22 * math.sin(z * 6)
            fold = (.010 * math.cos(9 * phase) + .006 * math.cos(5 * phase - .4))
            fold *= .62 + .38 * (1 - smooth(.77, 1.25, z))
            dz = hem * (.012 * math.cos(6 * a) + .005 * math.sin(7 * a))
        else:
            # The fleece rolls around the lining as one continuous scalloped edge.
            hem = 1 - smooth(.722, .800, z)
            phase = 8 * a + .24 * math.sin(3 * a) + (z - .718) * 13
            tuft = (.5 + .5 * math.cos(phase)) ** .65
            fold = .005 * math.cos(6 * a + 5 * z) + .003 * math.cos(9 * a - 7 * z)
            fold += hem * .017 * tuft * smooth(.704, .718, z)
            dz = -hem * (.007 + .025 * tuft) * mix(1, .80, actor.proportions.stylization)
        collar = smooth(1.27, 1.368, z) * (.050 if old else .046)
        dz -= collar * max(c, 0) ** 4
        return (s * (w + fold + lift) + .007 * math.sin(z * 3.8),
                .012 - c * ((f if c >= 0 else b) + fold + lift), z + dz)

    def garment_weights(z, x):
        if old and z < .82:
            side = smooth(-.080, .080, x)
            if z < .47:
                return weighted('shin.R', 'shin.L', side)
            if z < .56:
                thigh = smooth(.47, .56, z)
                return {'shin.R': (1 - side) * (1 - thigh), 'shin.L': side * (1 - thigh),
                        'thigh.R': (1 - side) * thigh, 'thigh.L': side * thigh}
            hips = smooth(.64, .82, z)
            return {'thigh.R': (1 - side) * (1 - hips), 'thigh.L': side * (1 - hips), 'hips': hips}
        if not old and z < .825:
            tuck = .34 * (1 - smooth(.71, .825, z))
            return weighted('hips', 'thigh.L' if x >= 0 else 'thigh.R', tuck)
        return torso_weights(z)

    count = 30 if old else 32
    rows = []
    for z, *_ in rings:
        row = []
        for j in range(count):
            co = garment(z, j * TAU / count)
            row.append(body.vertex(co, garment_weights(z, co[0])))
        rows.append(row)

    def cloth_color(i, j):
        if old:
            if i == 0:
                return 'linen_dark'
            return 'linen_lit' if (j + 1) % 9 in (0, 1) else 'linen'
        if i == 0:
            return 'hide'
        if i in (1, 2) and j % 4 in (1, 2):
            return 'fur_dark'
        return 'fur_lit' if i < 4 and j % 8 == 0 else 'fur'

    body.rows(rows, cloth_color, loop=True, caps=True)

    if old:
        wrap = [(1.350, -.57), (1.317, -.52), (1.270, -.45), (1.223, -.28), (1.178, -.04),
                (1.126, .21), (1.069, .45), (1.010, .67), (.957, .85), (.899, .94),
                (.823, 1.03), (.722, 1.07), (.602, 1.10), (.472, 1.19),
                (.328, 1.19), (.213, 1.13), (.102, 1.10)]
        overlap = []
        for i, (z, a) in enumerate(wrap[::-1]):
            span = .23 + .15 * smooth(.9, 1.25, z)
            row = []
            for da, lift in ((0, .012), (.032, .014), (.077, .013), (span, .002)):
                co = garment(z, a + da, lift)
                row.append(body.vertex(co, garment_weights(z, co[0])))
            overlap.append(row)
        body.rows(overlap, lambda i, j: ('linen_edge', 'linen_lit', 'linen_lit')[j])
    else:
        for i, (z, angle) in enumerate(((1.257, -.89), (1.210, -1.09), (1.213, -.43),
                                        (1.267, .83), (1.190, 1.06), (1.236, 2.45), (1.254, 3.55))):
            sweep = -.08 if i % 3 == 0 else .09
            path = [(garment(z + .025, angle - sweep, -.004), .014, .004),
                    (garment(z, angle, .004), .022, .009),
                    (garment(z - .041, angle + sweep, .004), .017, .007),
                    (garment(z - .067, angle + 2 * sweep, -.003), .009, .003)]
            body.tube(path, lambda j: torso_weights(path[j][0][2]),
                      'fur_lit' if i % 4 == 0 else 'fur', sides=5,
                      across=(math.cos(angle), math.sin(angle), 0))

    body.tube([
        ((0, .014, 1.284), .073, .070), ((0, .011, 1.332), .059, .063),
        ((0, .004, 1.379), .055, .057), ((0, -.002, 1.431), .062, .063),
    ], lambda i: weighted('neck', 'head', smooth(1, 3, i) * .75), 'skin', sides=12)
    body.finish(smooth_faces=len(body.polygons))

    trim = Surface(actor, 'Woven sash' if old else 'Rope belt and shoulder sling')
    for turn in range(1 if old else 2):
        belt_rows = []
        for v in (-1, 0, 1):
            row = []
            for j in range(24):
                a = j * TAU / 24
                z = (.995 if old else .956) + .017 * math.sin(a + .22) + v * (.025 if old else .008)
                z += turn * (.021 + .007 * math.cos(a * 2))
                co = garment(z, a, .009 + .005 * (1 - abs(v)))
                row.append(trim.vertex(co, torso_weights(z)))
            belt_rows.append(row)
        trim.rows(belt_rows, ('linen_dark' if old else 'cord'), loop=True)

    if not old:
        weave = [(1.274, -.82), (1.228, -.58), (1.172, -.39), (1.116, -.20),
                 (1.056, .06), (1.000, .35), (.943, .65), (.891, .98), (.876, 1.38),
                 (.909, 1.89), (.979, 2.34), (1.070, 2.81), (1.159, 3.21),
                 (1.221, 3.75), (1.276, 4.24), (1.294, 4.91), (1.291, 5.26)]
        strap = []
        for z, a in weave:
            row = []
            for da in (-.081, 0, .081):
                co = garment(z, a + da, .032)
                row.append(trim.vertex(co, torso_weights(z)))
            strap.append(row)
        trim.rows(strap, lambda i, j: 'hide_lit' if j == 0 else 'hide', reverse=True)
        for s in (-1, 1):
            trim.tube([
                ((.049, -.111, .972), .013, .012), ((.045 + .018 * s, -.137, .948), .009, .008),
                ((.049 + .026 * s, -.134, .907), .007, .007),
                ((.042 + .038 * s, -.126, .861 + .018 * s), .004, .004),
            ], 'hips', 'cord', sides=6)
    trim.finish()


def limbs(actor):
    old = actor.old
    arms = Surface(actor, 'Linen sleeves' if old else 'Bare arms and wrist wraps')
    hands = Surface(actor, 'Hands')
    feet = Surface(actor, 'Linen slippers' if old else 'Legs and leather sandals')
    for s, side in ((1, '.L'), (-1, '.R')):
        def path(spec):
            return [((s * x, y, z), w, d) for x, y, z, w, d in spec]

        def arm_weights(i):
            return weighted('upper_arm' + side, 'forearm' + side, smooth(1.9, 4.8, i))

        if old:
            arm = path([
                (.151, .020, 1.292, .079, .074), (.183, .018, 1.237, .073, .077),
                (.210, .017, 1.171, .066, .069), (.223, .007, 1.096, .059, .060),
                (.239, .006, 1.052, .061, .061), (.253, -.001, 1.004, .053, .058),
                (.256, -.015, .950, .049, .051), (.260, -.019, .908, .042, .046),
                (.263, -.023, .896, .039, .042),
            ])
            arms.tube(arm, arm_weights, lambda i, j: 'linen_dark' if i == 7 else
                      'linen_lit' if (j + i // 3) % 5 == 0 else 'linen', sides=10, crease=.14)
            hands.tube(path([(.259, -.018, .916, .026, .027), (.263, -.023, .876, .024, .022),
                             (.268, -.026, .855, .022, .021)]), 'forearm' + side, 'skin', sides=7)
        else:
            arm = path([
                (.155, .016, 1.287, .049, .057), (.187, .014, 1.230, .055, .057),
                (.208, .018, 1.170, .046, .052), (.229, .009, 1.101, .037, .039),
                (.239, .006, 1.056, .035, .037), (.251, .002, 1.013, .040, .040),
                (.257, -.009, .963, .035, .034), (.262, -.019, .914, .027, .027),
                (.263, -.023, .873, .024, .024),
            ])
            arms.tube(arm, arm_weights, 'skin', sides=9, crease=.04)
            arms.tube(path([(.262, -.019, .918, .030, .030), (.263, -.021, .897, .029, .029),
                            (.263, -.023, .872, .026, .026)]), 'forearm' + side,
                      lambda i, j: 'hide_lit' if i else 'hide', sides=8)

        palm = .023 if old else .029
        hands.tube(path([(.263, -.023, .882, palm * .84, .021), (.271, -.030, .841, palm, .022),
                         (.277, -.034, .809, palm * .94, .019), (.282, -.041, .787, palm * .72, .017),
                         (.278, -.052, .769, palm * .56, .012)]),
                   lambda i: ('hand' if i < 3 else 'fingers') + side, 'skin', sides=8)
        hands.tube(path([(.254, -.039, .846, .012, .013), (.241, -.049, .828, .012, .012),
                         (.242, -.059, .805, .010, .010), (.251, -.062, .796, .005, .006)]),
                   'hand' + side, 'skin_light', sides=6)
        for j in (range(3) if old else (0, 2)):
            dx = (j - 1) * palm * .49
            hands.tube(path([(.280 + dx, -.040, .795, .0085, .009),
                             (.283 + dx, -.045, .778 - .003 * (j == 0), .008, .008),
                             (.277 + dx, -.059, .762 + .004 * (j == 2), .005, .006)]),
                       'fingers' + side, 'skin', sides=5)

        if not old:
            leg = path([
                (.087, .016, .867, .088, .089), (.091, .010, .802, .090, .084),
                (.104, .003, .710, .076, .076), (.103, -.008, .610, .061, .062),
                (.101, -.019, .531, .050, .051), (.100, -.024, .484, .046, .048),
                (.102, -.009, .419, .055, .054), (.107, .012, .355, .056, .055),
                (.107, .016, .268, .043, .046), (.105, .014, .180, .032, .035),
                (.105, .014, .101, .033, .034), (.105, .004, .067, .038, .039),
            ])
            feet.tube(leg, lambda i: weighted('thigh' + side, 'shin' + side, smooth(3.9, 6.0, i)),
                      'skin', sides=8, crease=.045)
            wrap = []
            for j in range(11):
                a = 2 * TAU * j / 10
                z = .113 + .006 * j + .009 * math.sin(a - .5)
                wrap.append(((s * .105 + .036 * math.sin(a), .014 - .038 * math.cos(a), z), .009, .007))
            feet.tube(wrap, 'shin' + side, 'hide_lit', sides=4, across=UP)

        shoe = []
        outline = [(0, .055), (-.029, .045), (-.038, .016), (-.041, -.036),
                   (-.049, -.094), (-.050, -.142), (-.033, -.166), (.002, -.175),
                   (.035, -.162), (.050, -.133), (.045, -.085), (.035, -.027),
                   (.030, .025), (.020, .050)]
        for layer in range(4):
            row = []
            for x, y in outline:
                z = (.000, .013, .028, .035 + .067 * smooth(-.166, -.014, y))[layer]
                taper = (1, 1.04, 1.02, .75)[layer]
                co = (s * .105 + x * taper, -.048 + (y + .048) * taper, z)
                row.append(feet.vertex(co, weighted('foot' + side, 'toes' + side, 1 - smooth(-.159, -.105, y))))
            shoe.append(row)
        feet.rows(shoe, lambda i, j: ('linen_dark', 'linen', 'linen_lit')[i] if old else
                  ('hide', 'hide_lit', 'skin')[i], loop=True, caps=True)

        if not old:
            for yy, slope in ((-.105, -.022), (-.053, .028)):
                feet.tube(path([(.062, yy - slope, .027, .015, .006),
                                (.079, yy - slope * .5, .048, .016, .007),
                                (.109, yy, .059, .016, .007),
                                (.141, yy + slope, .034, .014, .006)]),
                          'foot' + side, 'hide', sides=5, across=(0, 1, 0))

    arms.finish(smooth_faces=len(arms.polygons) if not old else 0)
    hands.finish(smooth_faces=len(hands.polygons))
    feet.finish()


def hunting_gear(actor):
    bow = Surface(actor, 'Recurved hunting bow')
    arc = [(-.212, .193, 1.391), (-.181, .216, 1.368), (-.144, .227, 1.328),
           (-.098, .232, 1.281), (-.037, .229, 1.226), (.027, .212, 1.143),
           (.091, .190, 1.055), (.137, .158, .971), (.157, .131, .914)]
    sizes = [.004, .008, .011, .014, .018, .015, .012, .008, .004]
    bow.tube([(p, w, w * .77) for p, w in zip(arc, sizes)], 'chest',
             lambda i, j: 'wood_lit' if j in (1, 2) else 'wood', sides=6)
    bow.tube([(arc[0], .0021, .0021), (arc[-1], .0021, .0021)], 'chest', 'cord', sides=4)
    for i in range(4):
        p = Vector(arc[4]).lerp(Vector(arc[5]), i * .16)
        q = Vector(arc[4]).lerp(Vector(arc[5]), i * .16 + .10)
        bow.tube([(p, .020, .016), (q, .020, .016)], 'chest', 'hide', sides=6)
    bow.finish()

    pouch = Surface(actor, 'Drawstring hip pouch')
    pouch.tube([((.188, -.045, .748), .030, .029), ((.215, -.051, .779), .051, .041),
                ((.219, -.053, .833), .054, .039), ((.203, -.054, .871), .042, .033),
                ((.186, -.051, .896), .030, .025), ((.179, -.049, .925), .037, .023)],
               'hips', lambda i, j: 'hide_lit' if (i == 4 or j in (1, 2)) else 'hide',
               sides=9, crease=.12)
    pouch.tube([((.186, -.051, .889), .035, .030), ((.185, -.049, .897), .034, .030)],
               'hips', 'cord', sides=8)
    pouch.tube([((.185, -.048, .919), .020, .009), ((.175, -.040, .951), .021, .010),
                ((.158, -.025, .974), .017, .009)], 'hips', 'hide_lit', sides=5)
    pouch.finish()


def pose(actor, kind, breath=0, lift=0, adjustment=0):
    """Specify joint directions in body space and convert to local FK rotations."""
    lie = kind == 'lie'
    kneel = kind == 'kneel'
    style = actor.proportions.stylization
    yaw = Quaternion(UP, math.radians(-40 if lie else 1 if kneel else -3))
    turn = yaw @ Quaternion(X, math.radians(-90 if lie else 12 if kneel else 4))
    upper_turn = turn @ Quaternion(X, math.radians(adjustment)) if lie else turn
    directions = {}
    if lie:
        directions.update(spine=(.012, -.015, 1), chest=(-.012, -.049, 1),
                          neck=(0, -.33, 1), head=(-.045, .23, 1))
    elif kneel:
        directions.update(spine=(.020, -.16, 1), chest=(-.05, -.15, 1),
                          neck=(.055, -.09, 1), head=(.065, mix(-.39, -.27, style), 1))
    else:
        directions.update(spine=(.025, -.015, 1), chest=(.010, .055, 1),
                          neck=(-.007, .018, 1), head=(-.035, .064, 1))

    for s, side in ((1, '.L'), (-1, '.R')):
        if kneel and s == 1:
            leg = ((.13, -.99, .246 + adjustment), (-.075, .13, -.99),
                   (.015, -.94, -.34), (0, -1, -.12))
            arm = ((-.02, -.62, -.81), (.20, -.98, .10), (.11, -.65, -.74))
        elif kneel:
            short_leg = smooth(.5, 1, style)
            toe_pitch = mix(-.29, -.14, short_leg)
            shin_pitch = mix(.34, .52, style) + .065 * short_leg
            leg = ((-.16, .095, -.983), (.11, .99, shin_pitch),
                   (.04, .85, mix(-.79, -.42, style)), (0, .95, toe_pitch))
            arm = ((-.08, .14, -1), (.13, -.51, -.83), (.04, -.34, -1))
        elif lie:
            leg = ((s * .070, mix(-.11, -.25, style), -1), (s * .035, .035, -1), (s * .14, -.68, -.72),
                   (s * .14, -.49, -.87))
            arm = ((s * .42, -.115, -.900), (-s * .43, -.32, -.84), (-s * .67, -.16, -.72))
        else:
            leg = ((s * .055, -.10 if s == 1 else .11, -1), (s * .058, .119, -1),
                   (s * .10, -.94, -.34), (s * .13, -.96, -.12))
            arm = ((s * .16, .105 if s == 1 else -.12, -1), (s * .07, -.28, -1),
                   (s * .043, -.24, -1))
        # Leg targets sit on the ground plane for upright poses.
        leg_turn = turn if lie else yaw
        for key, direction in zip(('thigh', 'shin', 'foot', 'toes'), leg):
            bone = actor.rig.data.bones[key + side]
            if kneel and s == 1 and key in ('foot', 'toes'):
                direction = bone.tail_local - bone.head_local
            directions[key + side] = leg_turn @ Vector(direction)
        for key, direction in zip(('upper_arm', 'forearm', 'hand'), arm):
            directions[key + side] = direction
        directions['fingers' + side] = (arm[-1][0], arm[-1][1] - .13, arm[-1][2])

    world_delta = {'root': Quaternion()}
    hips = actor.rig.pose.bones['hips']
    shift = Vector((0, 0, (-.77 if lie else -.415 if kneel else 0) * actor.scale + lift))
    hips.location = hips.bone.matrix_local.to_quaternion().inverted() @ shift
    for pb in actor.rig.pose.bones:
        key = pb.name
        pb.rotation_mode = 'QUATERNION'
        if key == 'root':
            pb.rotation_quaternion = Quaternion()
            continue
        parent = world_delta[pb.parent.name]
        basis = pb.bone.matrix_local.to_quaternion()
        delta = parent
        if key == 'hips':
            delta = turn
        elif key in directions:
            rest = pb.bone.tail_local - pb.bone.head_local
            target = Vector(directions[key])
            if not key.startswith(('thigh', 'shin', 'foot', 'toes')):
                target = upper_turn @ target
            elif not lie:
                parent = yaw
            delta = (parent @ rest).rotation_difference(target) @ parent
        pb.rotation_quaternion = (world_delta[pb.parent.name] @ basis).inverted() @ (delta @ basis)
        world_delta[key] = delta
        pb.scale = (1 + .010 * breath, 1 + .003 * breath, 1 + .011 * breath) if key == 'chest' else (1, 1, 1)


def ground_contacts(actor, kind):
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    floor = first = second = float('inf')
    bones = actor.rig.data.bones
    for obj in actor.rig.children:
        ev = obj.evaluated_get(dg)
        mesh = ev.to_mesh()
        for v in mesh.vertices:
            z = (ev.matrix_world @ v.co).z
            floor = min(floor, z)
            rest = obj.data.vertices[v.index].co
            if kind == 'kneel' and obj.name == 'Legs and leather sandals':
                groups = {obj.vertex_groups[g.group].name for g in v.groups}
                if groups & {'foot.L', 'toes.L'}:
                    first = min(first, z)
                if groups & {'thigh.R', 'shin.R'} and abs(rest.z - bones['shin.R'].head_local.z) < .061 * actor.scale:
                    second = min(second, z)
            if kind == 'lie':
                if obj.name in ('Face and expression', 'Wrapped linen headcloth') and rest.z >= bones['head'].head_local.z:
                    first = min(first, z)
                if obj.name == 'Pleated linen robe' and bones['hips'].head_local.z <= rest.z <= bones['neck'].head_local.z:
                    second = min(second, z)
        ev.to_mesh_clear()
    return floor, first, second


def resting_pose(actor, kind):
    """Fit the leading sole to the rear knee, or the head to the back of the robe."""
    adjustment = 0
    if kind in ('kneel', 'lie'):
        lo, hi = (-.45, .70) if kind == 'kneel' else (-14, 24)
        best_error = float('inf')
        for step in range(11):
            trial = lo if step == 0 else hi if step == 1 else (lo + hi) / 2
            pose(actor, kind, adjustment=trial)
            _, first, second = ground_contacts(actor, kind)
            error = first - second
            if abs(error) < best_error:
                adjustment, best_error = trial, abs(error)
            if step < 2:
                continue
            if error < 0:
                lo = trial
            else:
                hi = trial
    pose(actor, kind, adjustment=adjustment)
    floor, _, _ = ground_contacts(actor, kind)
    return -floor, adjustment


def animate(actor):
    sc = bpy.context.scene
    sc.render.fps = 24
    sc.frame_end = 73
    rig = actor.rig
    rig.animation_data_create()
    default = 'lie' if actor.old else 'stand'
    names = (default, 'idle_breath') if actor.old else (default, 'kneel', 'idle_breath')
    for name in names:
        rig.animation_data.action = None
        kind = default if name == 'idle_breath' else name
        lift, adjustment = resting_pose(actor, kind)
        action = bpy.data.actions.new(name)
        action.use_fake_user = True
        rig.animation_data.action = action
        frames = ((1, 0), (19, .5), (37, 1), (55, .5), (73, 0)) if name == 'idle_breath' else ((1, 0), (2, 0))
        for frame, breath in frames:
            pose(actor, kind, breath=breath, lift=lift, adjustment=adjustment)
            for pb in rig.pose.bones:
                pb.keyframe_insert('rotation_quaternion', frame=frame, group=pb.name)
            rig.pose.bones['hips'].keyframe_insert('location', frame=frame, group='hips')
            rig.pose.bones['chest'].keyframe_insert('scale', frame=frame, group='chest')
        for channel in action.fcurves:
            for key in channel.keyframe_points:
                key.handle_left_type = key.handle_right_type = 'AUTO_CLAMPED'
    rig.animation_data.action = bpy.data.actions[default]
    sc.frame_set(1)


def build(old, out, ratio):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1
    bpy.context.preferences.filepaths.save_version = 0
    actor = Actor(old, ratio)
    face = Face(actor)
    face.draw()
    if old:
        beard(actor, face)
        headcloth(actor)
    else:
        sculpted_hair(actor, face)
    face.finish()
    actor_body(actor)
    limbs(actor)
    if not old:
        hunting_gear(actor)
    animate(actor)
    triangles = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in actor.rig.children)
    height = max(v.co.z for obj in actor.rig.children for v in obj.data.vertices)
    print(f'[{actor.name}] {triangles} triangles; bind height {height:.3f} m')
    bpy.ops.wm.save_as_mainfile(filepath=str(out / f'{actor.name}.blend'))
    bpy.ops.export_scene.gltf(filepath=str(out / f'{actor.name}.glb'), export_format='GLB',
                              export_animations=True, export_animation_mode='ACTIONS',
                              export_morph=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--ratio', type=float, default=5.5, help='stature in head lengths (2.5–5.5)')
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    if not 2.5 <= args.ratio <= 5.5:
        parser.error('--ratio must be between 2.5 and 5.5')
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    build(False, out, args.ratio)
    build(True, out, args.ratio)


if __name__ == '__main__':
    main()
