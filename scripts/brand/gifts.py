"""Картинка для баннера «Подпишите подарки»: коробки в красной обёртке с белыми бантами.

Запуск: BLENDER_PYTHON scripts/brand/gifts.py [--quick] → assets/brand/gifts-render.jpg, дальше npm run brand:build.
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
QUICK = "--quick" in sys.argv
R = random.Random(26)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def rgb(h):
    return tuple(((c / 255 + 0.055) / 1.055) ** 2.4 if c > 10 else c / 3294.6 for c in ((h >> 16) & 255, (h >> 8) & 255, h & 255)) + (1,)


def material(name, color, rough=0.5, **extra):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = rgb(color)
    b.inputs["Roughness"].default_value = rough
    for k, v in extra.items():
        b.inputs[k.replace("_", " ")].default_value = v
    return m


def bumpy(m, scale, strength, detail=4):
    nt = m.node_tree
    n, b, c = nt.nodes.new("ShaderNodeTexNoise"), nt.nodes.new("ShaderNodeBump"), nt.nodes.new("ShaderNodeTexCoord")
    n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = scale, detail
    b.inputs["Strength"].default_value, b.inputs["Distance"].default_value = strength, 0.01
    nt.links.new(c.outputs["Object"], n.inputs["Vector"])
    nt.links.new(n.outputs["Fac"], b.inputs["Height"])
    nt.links.new(b.outputs[0], nt.nodes["Principled BSDF"].inputs["Normal"])
    return m


RED = bumpy(material("paper", 0xA80F1C, 0.26, Coat_Weight=0.5, Coat_Roughness=0.12), 5, 0.25, 2)
WHITE = material("satin", 0xF6F1E8, 0.34, Sheen_Weight=0.4)
CARD = bumpy(material("card", 0xF3E7CF, 0.8), 120, 0.15)
INK = material("ink", 0x3A2418, 0.7)
SNOW = bumpy(material("snow", 0xEEF2F6, 0.75, Subsurface_Weight=0.25), 26, 0.6, 8)
GREEN = material("needle", 0x1F4A2C, 0.5)
GREEN2 = material("needle2", 0x2F6238, 0.5)
BARK = material("bark", 0x4A3222, 0.9)
CONE = material("cone", 0x6B452B, 0.75)
GOLD = material("gold", 0xD9A94E, 0.22, Metallic=1.0)


def glow(name, color, power):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    e, o = nt.nodes.new("ShaderNodeEmission"), nt.nodes.new("ShaderNodeOutputMaterial")
    e.inputs[0].default_value, e.inputs[1].default_value = rgb(color), power
    nt.links.new(e.outputs[0], o.inputs[0])
    return m


def mesh(name, verts, faces, mat, at=Matrix(), smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    for m in mat if isinstance(mat, list) else [mat]:
        me.materials.append(m)
    if smooth:
        me.shade_smooth()
    o = bpy.data.objects.new(name, me)
    o.matrix_world = at
    scene.collection.objects.link(o)
    return o


def solid(o, thick, bevel=0.0):
    s = o.modifiers.new("s", "SOLIDIFY")
    s.thickness, s.offset = thick, 0
    if bevel:
        b = o.modifiers.new("b", "BEVEL")
        b.width, b.segments = bevel, 3
    return o


def cuboid(w, d, h, mat, at, bevel):
    x, y = w / 2, d / 2
    v = [(-x, -y, 0), (x, -y, 0), (x, y, 0), (-x, y, 0), (-x, -y, h), (x, -y, h), (x, y, h), (-x, y, h)]
    o = mesh("box", v, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], mat, at, False)
    b = o.modifiers.new("b", "BEVEL")
    b.width, b.segments = bevel, 4
    o.data.shade_smooth()
    o.modifiers.new("n", "WEIGHTED_NORMAL")
    return o


def strip(path, width, side, mat, at, thick=0.006):
    """Лента вдоль ломаной: side — куда смотрит её ширина, width — ширина в каждой точке."""
    v = []
    for p, w in zip(path, width):
        for k in (-1, -0.5, 0, 0.5, 1):
            v.append(Vector(p) + side * (w / 2 * k) + Vector((0, 0, 1)) * (0.02 * w * (1 - k * k)))
    f = [(i * 5 + j, i * 5 + j + 1, i * 5 + j + 6, i * 5 + j + 5) for i in range(len(path) - 1) for j in range(4)]
    o = solid(mesh("ribbon", v, f, mat, at), thick)
    s = o.modifiers.new("d", "SUBSURF")
    s.levels = s.render_levels = 2
    return o


def bow(at, size):
    """Пышный бант: ярусы петель, хвосты и узел."""
    for n, lift, length, turn in ((7, 0.12, 1.0, 0.0), (6, 0.55, 0.9, 0.4), (5, 0.98, 0.76, 0.1), (3, 1.32, 0.58, 0.6)):
        for i in range(n):
            a = turn + i * math.tau / n + R.uniform(-0.09, 0.09)
            out, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
            e = lift + R.uniform(-0.07, 0.07)
            along = out * math.cos(e) + Vector((0, 0, math.sin(e)))
            up = -out * math.sin(e) + Vector((0, 0, math.cos(e)))
            le = size * length * R.uniform(0.94, 1.06)
            path, width = [], []
            for k in range(15):
                t = k / 14
                path.append(along * (le * math.sin(math.pi * t)) - up * (le * 0.3 * math.sin(math.tau * t)) + Vector((0, 0, size * 0.1)))
                width.append(size * (0.2 + 0.36 * math.sin(math.pi * t) ** 0.7))
            strip(path, width, side, WHITE, at)
    for a in (-0.5, -2.3):
        out, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
        path = [out * (size * 1.5 * t) + Vector((0, 0, size * (0.1 + 0.16 * math.sin(t * 7)) * (1 - 0.6 * t) + 0.012)) for t in (k / 12 for k in range(13))]
        strip(path, [size * (0.3 + 0.2 * k / 12) for k in range(13)], side, WHITE, at)


def gift(x, y, z, w, d, h, turn, size=0.3, ribbon=0.13):
    at = Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, "Z")
    cuboid(w, d, h, RED, at, 0.014)
    lid = 0.0
    for a, b in ((w, d), (d, w)):
        side = Vector((1, 0, 0)) if a == w else Vector((0, 1, 0))
        run = Vector((0, 1, 0)) if a == w else Vector((1, 0, 0))
        e, c = b / 2 + 0.006, 0.012
        pts = [run * -e + Vector((0, 0, 0.0)), run * -e + Vector((0, 0, h - c)), run * -(e - c) + Vector((0, 0, h + 0.006 + lid)), Vector((0, 0, h + 0.006 + lid)), run * (e - c) + Vector((0, 0, h + 0.006 + lid)), run * e + Vector((0, 0, h - c)), run * e]
        v = [p + side * (ribbon / 2 * k) for p in pts for k in (-1, 1)]
        solid(mesh("tape", v, [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(len(pts) - 1)], WHITE, at, False), 0.006)
        lid += 0.005
    bow(at @ Matrix.Translation((0, 0, h + 0.01)), size)
    return at


def branch(at, length, seed):
    """Еловая ветка: стебель, боковые побеги и иголки."""
    g = random.Random(seed)
    v, f, mats = [], [], []

    def needle(p, direction, le):
        q = direction.to_track_quat("Z", "Y").to_matrix()
        n = len(v)
        for k in range(3):
            v.append(p + q @ Vector((0.0032 * math.cos(k * 2.094), 0.0032 * math.sin(k * 2.094), 0)))
        v.append(p + direction * le)
        m = g.randrange(2)
        for k in range(3):
            f.append((n + k, n + (k + 1) % 3, n + 3))
            mats.append(m)

    def twig(p, direction, le, r):
        q = direction.to_track_quat("Z", "Y").to_matrix()
        n = len(v)
        for end, rr in ((p, r), (p + direction * le, r * 0.4)):
            for k in range(6):
                v.append(end + q @ Vector((rr * math.cos(k * math.pi / 3), rr * math.sin(k * math.pi / 3), 0)))
        for k in range(6):
            f.append((n + k, n + (k + 1) % 6, n + 6 + (k + 1) % 6, n + 6 + k))
            mats.append(2)
        for i in range(int(le * 620)):
            t = g.random()
            a = g.uniform(0, math.tau)
            needle(p + direction * (le * t), (direction * 0.75 + q @ Vector((math.cos(a), math.sin(a), 0))).normalized(), g.uniform(0.05, 0.075) * (1.1 - 0.4 * t))

    main = Vector((1, 0, 0.1)).normalized()
    twig(Vector(), main, length, 0.011)
    for i in range(int(length * 11)):
        t = 0.1 + 0.8 * i / max(1, length * 11)
        s = 1 if i % 2 else -1
        twig(main * (length * t), Vector((0.75, s * 0.75, g.uniform(-0.05, 0.22))).normalized(), length * 0.42 * (1.1 - t), 0.006)
    o = mesh("branch", v, f, [GREEN, GREEN2, BARK], at)
    o.data.polygons.foreach_set("material_index", mats)


def cone(x, y, size, turn):
    at = Matrix.Translation((x, y, size * 0.42)) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(1.35, 4, "Y")
    v, f = [], []
    for i in range(110):
        t = i / 110
        a, r = i * 2.39996, size * 0.44 * math.sin(math.pi * min(1, 0.16 + t * 0.86)) ** 0.8
        z = size * (t - 0.4) * 1.3
        out, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
        p, n, w = Vector((0, 0, z)), len(v), size * 0.13
        v += [p + side * w * 0.5, p - side * w * 0.5, p + out * r - side * w + Vector((0, 0, w * 0.5)), p + out * (r * 1.12) + Vector((0, 0, w * 0.9)), p + out * r + side * w + Vector((0, 0, w * 0.5))]
        f.append((n, n + 1, n + 2, n + 3, n + 4))
    solid(mesh("cone", v, f, CONE, at), size * 0.03)


def ball(at, r, mat, seg=24):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, radius=r, location=at)
    o = bpy.context.object
    o.data.materials.append(mat)
    o.data.shade_smooth()
    return o


# снег: мягкие бугры
N = 90
v = [((i / N - 0.5) * 9, (j / N - 0.35) * 7, 0.035 * math.sin(i * 0.31 + j * 0.17) + 0.025 * math.sin(j * 0.43 - i * 0.11) - 0.05) for j in range(N + 1) for i in range(N + 1)]
mesh("snow", v, [(j * (N + 1) + i, j * (N + 1) + i + 1, (j + 1) * (N + 1) + i + 1, (j + 1) * (N + 1) + i) for j in range(N) for i in range(N)], SNOW)

front = gift(0.62, -0.12, 0, 0.92, 0.66, 0.5, 0.2, 0.3, 0.13)
gift(1.62, 0.42, 0, 0.8, 0.8, 0.86, -0.32, 0.3, 0.13)
gift(0.74, 0.86, 0, 1.05, 0.66, 0.98, 0.12, 0.32, 0.14)
gift(1.66, -0.52, 0, 0.5, 0.46, 0.34, -0.5, 0.21, 0.085)
gift(-0.1, 0.42, 0, 0.5, 0.5, 0.42, 0.55, 0.22, 0.09)

# бирка на передней коробке: видно, как подписать
w, h, c = 0.47, 0.25, 0.06
tag = front @ Matrix.Translation((-0.23, -0.356, 0.225)) @ Matrix.Rotation(-0.1, 4, "Y") @ Matrix.Rotation(math.pi / 2 - 0.05, 4, "X")
solid(mesh("tag", [(-w / 2 + c, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2 + c, h / 2, 0), (-w / 2, h / 2 - c, 0), (-w / 2, -h / 2 + c, 0)], [(0, 1, 2, 3, 4, 5)], CARD, tag, False), 0.007, 0.002)
bpy.ops.mesh.primitive_torus_add(major_radius=0.014, minor_radius=0.004)
bpy.context.object.matrix_world = tag @ Matrix.Translation((-w / 2 + 0.034, 0, 0.005))
bpy.context.object.data.materials.append(GOLD)
font = next((p for p in ("/usr/share/fonts/truetype/liberation/LiberationSerif-BoldItalic.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf") if os.path.exists(p)), None)
for text, size, y in (("Кому:", 0.062, 0.04), ("Имя Фамилия", 0.054, -0.058)):
    cu = bpy.data.curves.new("t", "FONT")
    cu.body, cu.size, cu.extrude = text, size, 0.0004
    if font:
        cu.font = bpy.data.fonts.load(font)
    cu.materials.append(INK)
    o = bpy.data.objects.new("t", cu)
    o.matrix_world = tag @ Matrix.Translation((-w / 2 + 0.066, y - 0.004, 0.0052))
    scene.collection.objects.link(o)
# шнурок от бирки к банту
cu = bpy.data.curves.new("cord", "CURVE")
cu.dimensions, cu.bevel_depth = "3D", 0.0035
cu.materials.append(GOLD)
sp = cu.splines.new("NURBS")
a, b = tag @ Vector((-w / 2 + 0.034, 0, 0.012)), front @ Vector((-0.06, -0.1, 0.54))
pts = [a, a + Vector((0.0, -0.02, 0.12)), front @ Vector((-0.3, -0.35, 0.5)), front @ Vector((-0.2, -0.24, 0.53)), b]
sp.points.add(len(pts) - 1)
for q, p in zip(sp.points, pts):
    q.co = (*p, 1)
sp.use_endpoint_u, sp.order_u = True, 4
scene.collection.objects.link(bpy.data.objects.new("cord", cu))

for x, y, a, le in ((0.2, -0.62, 3.5, 0.95), (0.5, -0.72, 2.95, 0.8), (1.25, -0.75, -0.25, 0.9), (1.9, -0.2, 0.5, 0.9), (-0.35, 0.3, 2.8, 0.85), (1.1, -0.86, 3.4, 0.6), (-0.2, 0.9, 2.5, 1.0)):
    branch(Matrix.Translation((x, y, 0.06)) @ Matrix.Rotation(a, 4, "Z"), le, int(x * 100 + y * 1000))
cone(0.12, -0.78, 0.17, 0.5)
cone(1.42, -0.98, 0.15, 2.4)
cone(-0.34, -0.42, 0.13, 1.6)
for x, y, r in ((-0.12, -0.66, 0.075), (1.02, -0.92, 0.06), (2.05, -0.62, 0.08)):
    ball((x, y, r - 0.01), r, GOLD, 48)
LAMP = glow("lamp", 0xFFC46B, 26)
for i in range(34):
    t = i / 33
    ball((-0.75 + 2.95 * t, -0.68 + 0.16 * math.sin(i * 1.7) - 0.12 * math.sin(math.pi * t), 0.1 + 0.05 * math.sin(i * 2.3)), 0.011, LAMP, 10)
# огоньки вдали расплываются в тёплые круги
BOKEH = [glow(f"bokeh{i}", c, p) for i, (c, p) in enumerate(((0xFFB65C, 2.6), (0xFFD59A, 1.8), (0xFF9A4A, 1.5)))]
for i in range(95):
    x = R.uniform(-5.5, 6.5)
    ball((x, R.uniform(4.5, 8), R.uniform(0.0, 4.2) if x > -0.5 else R.uniform(1.4, 4.2)), R.uniform(0.03, 0.085), R.choice(BOKEH), 16)
back = mesh("back", [(-14, 9, -2), (14, 9, -2), (14, 9, 9), (-14, 9, 9)], [(0, 1, 2, 3)], glow("back", 0x24523D, 0.5), smooth=False)
# снежинки в воздухе
FLAKE = glow("flake", 0xFFFFFF, 0.9)
for i in range(70):
    ball((R.uniform(-2.2, 2.8), R.uniform(-1.6, 2.6), R.uniform(0.2, 2.2)), R.uniform(0.004, 0.009), FLAKE, 6)


def area(at, to, size, power, color):
    la = bpy.data.lights.new("l", "AREA")
    la.size, la.energy, la.color = size, power, rgb(color)[:3]
    o = bpy.data.objects.new("l", la)
    o.matrix_world = Matrix.Translation(at) @ (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_matrix().to_4x4()
    scene.collection.objects.link(o)


area((-2.2, -3.0, 3.2), (0.8, 0, 0.4), 1.6, 150, 0xFFE2BD)
area((3.6, -1.2, 2.4), (0.9, 0, 0.5), 1.2, 60, 0xFFC98F)
area((0.6, 3.4, 3.0), (0.8, 0, 0.6), 1.4, 110, 0xBFD6FF)
world = scene.world = bpy.data.worlds.new("w")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = rgb(0x35564A)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.35

cam = bpy.data.cameras.new("c")
cam.lens = 50
cam.dof.use_dof, cam.dof.focus_distance, cam.dof.aperture_fstop = True, 4.35, 1.1
co = scene.camera = bpy.data.objects.new("c", cam)
eye, aim = Vector((-0.12, -4.75, 1.32)), Vector((0.12, 0, 0.62))
co.matrix_world = Matrix.Translation(eye) @ (aim - eye).to_track_quat("-Z", "Y").to_matrix().to_4x4()
scene.collection.objects.link(co)

r = scene.render
r.engine = "CYCLES"
r.resolution_x, r.resolution_y = (800, 450) if QUICK else (1280, 720)
scene.cycles.samples = 40 if QUICK else 100
scene.cycles.use_denoising = True
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = 0.35
r.image_settings.file_format, r.image_settings.quality = "JPEG", 93
r.filepath = os.environ.get("OUT") or os.path.join(ROOT, "assets/brand/gifts-render.jpg")
bpy.ops.render.render(write_still=True)
