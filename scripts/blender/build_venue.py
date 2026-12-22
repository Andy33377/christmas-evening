"""
Модель зала для приложения. Запуск: npm run venue:build (нужен Blender 5.x или pip-пакет bpy).

Расстановка (столы, стулья, сцена, колонны) — из assets/venue/venue-layout.json, то есть из src/lib/hall-layout.ts.
Вид зала, сцены и оформления — по фотографии организатора (21.12.2026); размеры по ней оценены, не измерены.
Боковые и ближняя стены зала на фото не видны — условные. Здание и двор — по фотографиям с улицы и со двора (22.12.2026);
окрестности — по спутниковому снимку. Зимний кадр рисует winter.py.
Как зал расположен внутри здания, неизвестно, поэтому окон в стенах зала нет. Уточнять в CONFIG.

Результат:
  public/models/venue.glb           запечённый зал + стул для расстановки в приложении (сжимается compress.mts)
  public/hall.webp                  картинка для главного экрана
  assets/venue/venue-preview.webp   общий вид
  assets/venue/venue-facade.webp    здание снаружи
  assets/venue/venue.blend          исходная сцена (в Git не хранится)
"""
import json, math, os, random, sys, time
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector, geometry

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "assets", "venue")
QUICK = "--quick" in sys.argv  # быстрая проверка: мало лучей, маленькие текстуры
NO_PICTURES = "--model" in sys.argv  # только модель, без картинок
L = json.load(open(os.path.join(OUT, "venue-layout.json"), encoding="utf-8"))

CONFIG = {
    "floor": 0xb48a5c, "wall_back": 0x55565e, "wall": 0xe4dfd4, "ceiling": 0xeeeae2, "pillar": 0xf0ede6, "room": 0xd8d2c6,
    "carpet": 0x8d8b88, "carpet_edge": 0x5f5e5f, "tulle": 0xfaf3e6,
    "cloth": 0xf4efe3, "beam": (0.56, 0.3),  # ширина и высота балок над колоннами
    # x от центра сцены, расстояние от задней стены, высота (м)
    "trees": [(-2.05, 1.25, 1.65), (1.85, 1.2, 2.3), (2.95, 1.35, 1.25)],
    "building": {"w": 17.8, "l": 25.0, "front": 8.6, "eaves": 3.5, "rise": 4.1},
}
SAMPLES = 24 if QUICK else 96
TEX = 512 if QUICK else 1536
BIG = 768 if QUICK else 2048  # пол и столы видны вплотную
rng = random.Random(26122026)
t0 = time.time()
log = lambda m: print(f"[{time.time() - t0:6.1f}s] {m}", flush=True)

# ---------- основа ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.max_bounces = 6
scene.cycles.use_denoising = True
scene.view_settings.view_transform = "Standard"
COL = {}
for name in "EXTERIOR ROOF WALLS WINDOWS DOORS FLOOR STAGE TABLES SEATS DECOR LIGHTING COLLIDERS CAMERAS".split():
    COL[name] = bpy.data.collections.new(name)
    scene.collection.children.link(COL[name])


def P(x, y, z):
    """Координаты приложения (Y вверх, сцена в −Z) → Blender (Z вверх)."""
    return Vector((x, -z, y))


def lin(h):
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c) + (1,)


MATS = {}


def mat(name, color, rough=1.0, emit=0.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = lin(color)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Specular IOR Level"].default_value = 0
    if emit:
        b.inputs["Emission Color"].default_value = lin(color)
        b.inputs["Emission Strength"].default_value = emit
    MATS[name] = m
    return m


def add(col, name, verts, faces, material, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.materials.append(material)
    me.validate()
    if smooth:
        me.shade_smooth()
    o = bpy.data.objects.new(name, me)
    COL[col].objects.link(o)
    return o


def recalc(o):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    return o


def box(col, name, w, h, d, x, y, z, material, bevel=0.0, yaw=0.0):
    """Размеры и центр — в координатах приложения."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=2, affect="EDGES", profile=0.6)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material)
    o = bpy.data.objects.new(name, me)
    o.matrix_world = Matrix.Translation(P(x, y, z)) @ Matrix.Rotation(yaw, 4, "Z")
    COL[col].objects.link(o)
    return o


def plane(col, name, pts, material):
    return add(col, name, pts, [(0, 1, 2, 3)], material)


def tube(col, name, path, radius, sides, material, closed=False):
    """Трубка вдоль ломаной."""
    n = len(path)
    verts, faces = [], []
    for i, p in enumerate(path):
        a = path[(i + 1) % n] if closed or i < n - 1 else p
        b = path[i - 1] if closed or i else p
        t = (Vector(a) - Vector(b)).normalized()
        u = t.cross(Vector((0.13, 0.2, 1))).normalized()
        v = t.cross(u)
        r = radius(i / max(1, n - 1)) if callable(radius) else radius
        for k in range(sides):
            an = 2 * math.pi * k / sides
            verts.append(Vector(p) + (u * math.cos(an) + v * math.sin(an)) * r)
    for i in range(n if closed else n - 1):
        for k in range(sides):
            j = (i + 1) % n
            faces.append((i * sides + k, i * sides + (k + 1) % sides, j * sides + (k + 1) % sides, j * sides + k))
    if not closed:
        faces += [tuple(range(sides))[::-1], tuple((n - 1) * sides + k for k in range(sides))]
    return recalc(add(col, name, verts, faces, material, True))


def grid(col, name, nu, nv, f, material):
    verts = [f(i / nu, j / nv) for i in range(nu + 1) for j in range(nv + 1)]
    faces = [(i * (nv + 1) + j, (i + 1) * (nv + 1) + j, (i + 1) * (nv + 1) + j + 1, i * (nv + 1) + j + 1) for i in range(nu) for j in range(nv)]
    return add(col, name, verts, faces, material, True)


def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    return o


def ball(name, p, r, material, detail=1, to=None):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=r)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material)
    me.shade_smooth()
    o = bpy.data.objects.new(name, me)
    o.location = p
    COL["DECOR" if to is None else "STAGE"].objects.link(o)
    (decor if to is None else to).append(o)


# ---------- помещение ----------
W, D, H = L["hall"]["w"], L["hall"]["d"], L["hall"]["h"]
w2, d2 = W / 2, D / 2


def image_material(name, path, color, scale=None):
    """Картинка из textures.py: по координатам пола (scale — размер плитки, м) или по развёртке."""
    m = mat(name, color)
    nt = m.node_tree
    img = nt.nodes.new("ShaderNodeTexImage")
    img.image = bpy.data.images.load(os.path.join(ROOT, *path))
    if scale:
        tc, mp = nt.nodes.new("ShaderNodeTexCoord"), nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (1 / scale[0], 1 / scale[1], 1)
        nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
        nt.links.new(mp.outputs[0], img.inputs["Vector"])
    nt.links.new(img.outputs["Color"], nt.nodes["Principled BSDF"].inputs["Base Color"])
    return m, img


def floor_material():
    """Дубовые доски идут к сцене. В модель пол попадает как карта света, доски рисует приложение: вблизи они чёткие."""
    return image_material("floor", ("public", "models", "wood.webp"), CONFIG["floor"], (1.2, 2.4))[0]


floor = plane("FLOOR", "floor", [P(-w2, 0, d2), P(w2, 0, d2), P(w2, 0, -d2), P(-w2, 0, -d2)], floor_material())
uv = floor.data.uv_layers.new(name="bake")
for i, c in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
    uv.data[i].uv = c

wall_m, ceil_m = mat("wall", CONFIG["wall"]), mat("ceiling", CONFIG["ceiling"])
black, white = mat("black", 0x17181a), mat("white", 0xf3f1ec)
# Снаружи стены не видны камере: в кадре «общий вид» ближняя стена не загораживает зал
for m in (wall_m, mat("wall_back", CONFIG["wall_back"])):
    nt = m.node_tree
    geo, lp, tr, mix, mul = (nt.nodes.new(f"ShaderNode{k}") for k in ("NewGeometry", "LightPath", "BsdfTransparent", "MixShader", "Math"))
    mul.operation = "MULTIPLY"
    nt.links.new(geo.outputs["Backfacing"], mul.inputs[0])
    nt.links.new(lp.outputs["Is Camera Ray"], mul.inputs[1])
    nt.links.new(mul.outputs[0], mix.inputs[0])
    nt.links.new(nt.nodes["Principled BSDF"].outputs[0], mix.inputs[1])
    nt.links.new(tr.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], nt.nodes["Material Output"].inputs[0])
room = [  # стены смотрят внутрь
    plane("WALLS", "wall_back", [P(-w2, 0, -d2), P(w2, 0, -d2), P(w2, H, -d2), P(-w2, H, -d2)], MATS["wall_back"]),
    plane("WALLS", "wall_front", [P(w2, 0, d2), P(-w2, 0, d2), P(-w2, H, d2), P(w2, H, d2)], wall_m),
    plane("WALLS", "wall_right", [P(w2, 0, -d2), P(w2, 0, d2), P(w2, H, d2), P(w2, H, -d2)], wall_m),
]


def windowed_wall():
    """Левая стена с арочными окнами в глубоких нишах — по фотографии зала с канала церкви.
    Окна те же, что снаружи: фасад стоит за сценой, поэтому с улицы они справа, а из зала слева."""
    x, depth, sill, wh, r = -w2, 0.2, 0.9, 1.95, 0.85
    ring_n, spring = 16, sill + wh - r
    glass_i, frame_i = mat("window_dusk", 0x31466e, emit=0.55), mat("window_frame_in", 0x33241c)
    walls, reveals, panes = [], [], []
    quad = lambda y0, z0, y1, z1: walls.append([P(x, y0, z0), P(x, y0, z1), P(x, y1, z1), P(x, y1, z0)])
    # простенок с точками на высоте подоконника и начала арки: вся стена — одна поверхность, без швов в запечённом свете
    levels = (0, sill, spring, H)
    post = lambda z0, z1: walls.append([P(x, y, z0) for y in levels] + [P(x, y, z1) for y in levels[::-1]])
    edge = -d2
    for i in range(5):
        zc = -(CONFIG["building"]["front"] - 4.2 - i * 2.35)
        post(edge, zc - r)
        quad(0, zc - r, sill, zc + r)
        arch = [(zc - r * math.cos(math.pi * k / ring_n), spring + r * math.sin(math.pi * k / ring_n)) for k in range(ring_n + 1)]
        for (za, ya), (zb, yb) in zip(arch, arch[1:]):
            walls.append([P(x, ya, za), P(x, yb, zb), P(x, H, zb), P(x, H, za)])
        rim = [(zc - r, sill)] + arch + [(zc + r, sill)]
        for (za, ya), (zb, yb) in zip(rim, rim[1:] + rim[:1]):
            reveals.append(([P(x, ya, za), P(x, yb, zb), P(x - depth, yb, zb), P(x - depth, ya, za)], P(x - depth / 2, sill + 0.95, zc)))
        panes.append([P(x - depth, y, z) for z, y in rim])
        xf = x - depth + 0.03
        room.append(tube("WINDOWS", "frame_in", [P(xf, y, z) for z, y in rim], 0.035, 4, frame_i, closed=True))
        for k in (-1, 0, 1):
            dz = k * r / 2
            room.append(tube("WINDOWS", "bar_in", [P(xf, sill, zc + dz), P(xf, spring + math.sqrt(r * r - dz * dz), zc + dz)], 0.018, 4, frame_i))
        room.append(tube("WINDOWS", "bar_in", [P(xf, spring, zc - r), P(xf, spring, zc + r)], 0.024, 4, frame_i))
        edge = zc + r
    post(edge, d2)

    def facing(name, polys, m, target=None):
        v, f = [], []
        for n_, q in enumerate(polys):
            q, to = q if target else (q, None)
            nrm = geometry.normal(q)
            want = (to - sum(q, Vector()) / len(q)) if to else Vector((1, 0, 0))
            if nrm.dot(want) < 0:
                q = q[::-1]
            f.append(tuple(range(len(v), len(v) + len(q))))
            v += q
        o = add("WALLS", name, v, f, m)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bm.to_mesh(o.data)
        bm.free()
        room.append(o)

    facing("wall_left", walls, wall_m)
    facing("window_reveal", reveals, wall_m, True)
    facing("window_pane", panes, glass_i)


windowed_wall()
door_in, trim_m, steel = mat("door_in", 0x70757a), mat("trim", 0x565a5f), mat("steel", 0xa9a79f)
room.append(box("WALLS", "door_in", 0.86, 2.02, 0.05, -7.62, 1.01, -d2 + 0.03, door_in, 0.01))
for k_ in (-1, 1):  # наличник
    room.append(box("WALLS", "door_trim", 0.08, 2.04, 0.075, -7.62 + k_ * 0.475, 1.02, -d2 + 0.038, trim_m, 0.008))
room.append(box("WALLS", "door_trim", 1.03, 0.08, 0.075, -7.62, 2.08, -d2 + 0.038, trim_m, 0.008))
for y_, h_ in ((0.5, 0.66), (1.42, 0.86)):  # филёнки: рамка и вставка
    room.append(box("WALLS", "door_panel", 0.62, h_, 0.02, -7.62, y_, -d2 + 0.058, trim_m, 0.008))
    room.append(box("WALLS", "door_panel", 0.55, h_ - 0.07, 0.022, -7.62, y_, -d2 + 0.062, door_in, 0.01))
room.append(box("WALLS", "door_plate", 0.045, 0.2, 0.012, -7.27, 1.0, -d2 + 0.062, steel, 0.004))
room.append(box("WALLS", "door_handle", 0.13, 0.02, 0.02, -7.31, 1.03, -d2 + 0.1, steel, 0.006))

for name_, w_, d_, x_, z_ in (("n", W, 0.018, 0, -d2 + 0.009), ("s", W, 0.018, 0, d2 - 0.009), ("e", 0.018, D, w2 - 0.009, 0), ("w", 0.018, D, -w2 + 0.009, 0)):
    room.append(box("WALLS", "skirting_" + name_, w_, 0.09, d_, x_, 0.045, z_, white, 0.004))
# Всё, что под потолком, — отдельный объект: приложение показывает его, только когда камера внутри зала
top = [plane("ROOF", "ceiling", [P(-w2, H, -d2), P(w2, H, -d2), P(w2, H, d2), P(-w2, H, d2)], ceil_m)]
inner = []  # колонны и комнаты: при виде сверху приложение срезает их, чтобы они не закрывали столы
pillar_m = mat("pillar", CONFIG["pillar"])
beam_w, beam_h = CONFIG["beam"]
for i, p in enumerate(L["pillars"]):
    inner.append(box("WALLS", f"pillar_{i}", p["w"], H, p["d"], p["x"], H / 2, p["z"], pillar_m, 0.012))
    for y in (0.93, 1.13):  # пояски на колоннах
        inner.append(box("WALLS", "band", p["w"] + 0.07, 0.13, p["d"] + 0.07, p["x"], y, p["z"], pillar_m, 0.012))
for x in sorted({round(p["x"], 3) for p in L["pillars"]}):
    top.append(box("ROOF", "beam", beam_w, beam_h, D, x, H - beam_h / 2, 0, ceil_m, 0.02))
room_m, sash_m, door_m = mat("room", CONFIG["room"]), mat("sash", 0x4a3a2e), mat("door_room", 0xb59a78)
WT, SILL, LINTEL = 0.1, 1.1, 2.1  # толщина стен; проёмы выше линии разреза (CUT в hall-scene.ts)
room_props, room_lights = [], []
rb = lambda name, w, h, d, x, y, z, m, bev=0.0, yaw=0.0: room_props.append(box("WALLS", name, w, h, d, x, y, z, m, bev, yaw=yaw))


def room_shell(r, window, door):
    """Стены комнаты до потолка: окно в зал (центр, ширина) и дверь (центр, ширина) на стороне к сцене."""
    x0, x1, z0, z1 = r["x"] - r["w"] / 2, r["x"] + r["w"] / 2, r["z"] - r["d"] / 2, r["z"] + r["d"] / 2
    (wc, ww), (dc, dw) = window, door
    holes = [(wc - ww / 2, wc + ww / 2, SILL, LINTEL), (dc - dw / 2, dc + dw / 2, 0, LINTEL)]
    # Стены — одна цельная поверхность: у приставленных друг к другу коробок грани в углах совпадают и рябят
    sides = [x0] + ([x1] if x1 < w2 - 0.05 else [])
    xs = sorted({x0, x0 + WT, x1 - WT, x1} | {e for h_ in holes for e in h_[:2]})
    ys, zs = [0, SILL, LINTEL, H], [z0, z0 + WT, z1]
    mid = lambda q, i: (q[i] + q[i + 1]) / 2

    def solid(i, j, k):
        if not (0 <= i < len(xs) - 1 and 0 <= j < len(ys) - 1 and 0 <= k < len(zs) - 1):
            return False
        x, y, z = mid(xs, i), mid(ys, j), mid(zs, k)
        if z < z0 + WT:
            return not any(a < x < b and lo < y < hi for a, b, lo, hi in holes)
        return any(abs(x - q) < WT for q in sides)

    corner, vs, fs = {}, [], []
    at_ = lambda i, j, k: corner.setdefault((i, j, k), len(corner))
    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            for k in range(len(zs) - 1):
                if not solid(i, j, k):
                    continue
                for ax, d_ in ((0, -1), (0, 1), (1, -1), (1, 1), (2, -1), (2, 1)):
                    n_ = [i, j, k]
                    n_[ax] += d_
                    if solid(*n_) or (ax == 1 and n_[1] in (-1, len(ys) - 1)) or (ax == 2 and n_[2] == len(zs) - 1):
                        continue
                    base = [i, j, k]
                    base[ax] += d_ > 0
                    u, v = [q for q in range(3) if q != ax]
                    ring = []
                    for du, dv in ((0, 0), (1, 0), (1, 1), (0, 1)):
                        c = list(base)
                        c[u] += du
                        c[v] += dv
                        ring.append(at_(*c))
                    # обход грани: наружу от стены (ось Y приложения при переводе в Blender меняет знак поворота)
                    fs.append(ring if (d_ > 0) == (ax != 1) else ring[::-1])
    for (i, j, k), n_ in sorted(corner.items(), key=lambda q: q[1]):
        vs.append(P(xs[i], ys[j], zs[k]))
    inner.append(add("WALLS", "room_walls", vs, fs, room_m))
    # дверь, наличник и рама окна
    inner.append(box("WALLS", "room_door", dw - 0.04, LINTEL - 0.03, 0.05, dc, (LINTEL - 0.03) / 2, z0 + WT / 2, door_m, 0.008))
    inner.append(box("WALLS", "handle", 0.12, 0.025, 0.05, dc + dw / 2 - 0.13, 1.0, z0 - 0.01, sash_m))
    for y in (SILL, LINTEL):
        inner.append(box("WALLS", "sash", ww + 0.1, 0.05, WT + 0.05, wc, y, z0 + WT / 2, sash_m))
    for k in range(4):
        inner.append(box("WALLS", "sash", 0.045, LINTEL - SILL, WT + 0.03, wc - ww / 2 + ww * k / 3, (SILL + LINTEL) / 2, z0 + WT / 2, sash_m))
    room_lights.append((r["x"], r["z"]))
    return x0, x1, z0, z1


booth, nursery = sorted(L["rooms"], key=lambda r: r["x"])  # аппаратная ближе к середине, комната матери и ребёнка в углу
# --- аппаратная: пульт у окна, мониторы, стойка с усилителями ---
x0, x1, z0, z1 = room_shell(booth, (booth["x"] - 0.4, 2.1), (booth["x"] + 1.1, 0.72))
desk_m, dark_m, screen_m = mat("desk", 0x8a6a48), mat("gear", 0x1d1f22), mat("screen", 0x86b8d8, emit=0.55)
dx, dz = booth["x"] - 0.45, z0 + WT + 0.34
rb("desk", 2.05, 0.04, 0.62, dx, 0.76, dz, desk_m, 0.008)
for s_ in (-0.98, 0.98):
    rb("desk_side", 0.04, 0.74, 0.56, dx + s_, 0.37, dz, desk_m)
rb("mixer", 0.92, 0.07, 0.46, dx - 0.12, 0.815, dz + 0.02, dark_m, 0.012)
rb("mixer_bridge", 0.92, 0.1, 0.06, dx - 0.12, 0.87, dz - 0.19, dark_m, 0.012)
rb("mixer_screen", 0.3, 0.004, 0.13, dx - 0.12, 0.853, dz - 0.09, screen_m)
fader = [mat("fader_a", 0xe9e4d8), mat("fader_b", 0xc7584d), mat("fader_c", 0xd8b25a)]
for i in range(18):
    fx = dx - 0.12 - 0.41 + i * 0.048
    rb("fader", 0.02, 0.016, 0.03, fx, 0.858, dz + 0.1 + 0.05 * math.sin(i * 1.9), fader[0])
    rb("knob", 0.017, 0.012, 0.017, fx, 0.856, dz + 0.02, fader[1 + i % 2])
for sx_, yaw_ in ((0.62, -0.25), (-0.82, 0.25)):
    rb("monitor", 0.46, 0.28, 0.025, dx + sx_, 1.0, dz - 0.14, dark_m, 0.006, yaw_)
    rb("monitor_view", 0.43, 0.25, 0.006, dx + sx_ + 0.016 * math.sin(yaw_), 1.0, dz - 0.14 + 0.016 * math.cos(yaw_), screen_m, 0, yaw_)
    rb("monitor_leg", 0.05, 0.12, 0.05, dx + sx_, 0.83, dz - 0.16, dark_m)
rb("rack", 0.5, 0.95, 0.5, x0 + WT + 0.3, 0.475, z1 - 0.32, dark_m, 0.012)
for i in range(5):
    rb("rack_unit", 0.44, 0.13, 0.01, x0 + WT + 0.3, 0.14 + i * 0.17, z1 - 0.575, mat("rack_unit", 0x3a3d42))
    rb("rack_led", 0.02, 0.02, 0.012, x0 + WT + 0.14, 0.14 + i * 0.17, z1 - 0.582, mat("led", 0x7fe0a0, emit=1.2))
for sx_ in (-0.35, 0.45):  # два рабочих кресла
    rb("op_seat", 0.44, 0.08, 0.42, dx + sx_, 0.46, dz + 0.62, mat("pad_op", 0x3f4c47), 0.03)
    rb("op_back", 0.42, 0.42, 0.06, dx + sx_, 0.76, dz + 0.83, mat("pad_op", 0x3f4c47), 0.03)
    rb("op_leg", 0.05, 0.42, 0.05, dx + sx_, 0.22, dz + 0.62, dark_m)
    rb("op_foot", 0.44, 0.03, 0.05, dx + sx_, 0.03, dz + 0.62, dark_m, 0.01, 0.7)
    rb("op_foot", 0.44, 0.024, 0.05, dx + sx_, 0.03, dz + 0.62, dark_m, 0.01, -0.7)
# --- комната матери и ребёнка: диван, кроватка, пеленальный комод, ковёр ---
x0, x1, z0, z1 = room_shell(nursery, (nursery["x"] + 0.3, 1.7), (x_door := nursery["x"] - 1.0, 0.72))
sofa_m, cream_m, birch, sage_m = mat("sofa", 0x8fa695), mat("cream", 0xf1e8d6), mat("birch", 0xd9b98c), mat("sage", 0x6e8f7d)
sx_, sz_ = nursery["x"] - 0.35, z1 - 0.42
rb("sofa", 1.45, 0.24, 0.66, sx_, 0.28, sz_, sofa_m, 0.05)
rb("sofa_back", 1.45, 0.5, 0.18, sx_, 0.56, sz_ + 0.27, sofa_m, 0.06)
for k in (-1, 1):
    rb("sofa_arm", 0.16, 0.36, 0.66, sx_ + k * 0.72, 0.42, sz_, sofa_m, 0.05)
    rb("sofa_seat", 0.62, 0.1, 0.5, sx_ + k * 0.32, 0.45, sz_ - 0.05, sofa_m, 0.035)
rb("pillow", 0.34, 0.3, 0.12, sx_ - 0.44, 0.62, sz_ + 0.12, cream_m, 0.05, 0.2)
rb("pillow", 0.32, 0.28, 0.12, sx_ + 0.42, 0.61, sz_ + 0.12, mat("pillow_gold", 0xd3b273), 0.05, -0.25)
bx, bz_ = x1 - 0.42, z1 - 0.72  # кроватка с рейками
rb("crib_base", 0.6, 0.05, 1.1, bx, 0.32, bz_, birch, 0.01)
rb("crib_mattress", 0.54, 0.1, 1.04, bx, 0.4, bz_, cream_m, 0.03)
rb("crib_blanket", 0.55, 0.04, 0.6, bx, 0.46, bz_ - 0.18, mat("blanket", 0x9db7a7), 0.015)
rb("crib_pillow", 0.34, 0.06, 0.22, bx, 0.48, bz_ + 0.36, mat("white_soft", 0xfbf8f0), 0.025)
for k in (-1, 1):
    rb("crib_rail", 0.035, 0.04, 1.12, bx + k * 0.3, 0.86, bz_, birch, 0.008)
    rb("crib_end", 0.62, 0.05, 0.035, bx, 0.88, bz_ + k * 0.55, birch, 0.008)
    for q in range(9):
        rb("crib_slat", 0.02, 0.5, 0.02, bx + k * 0.3, 0.6, bz_ - 0.48 + q * 0.12, birch)
    for q in range(5):
        rb("crib_slat", 0.02, 0.5, 0.02, bx - 0.24 + q * 0.12, 0.6, bz_ + k * 0.55, birch)
    for kk in (-1, 1):
        rb("crib_post", 0.045, 0.9, 0.045, bx + k * 0.3, 0.45, bz_ + kk * 0.55, birch, 0.008)
rb("chest", 0.95, 0.82, 0.4, nursery["x"] + 0.3, 0.41, z0 + WT + 0.22, birch, 0.012)
for q in range(3):
    rb("chest_drawer", 0.88, 0.22, 0.012, nursery["x"] + 0.3, 0.16 + q * 0.25, z0 + WT + 0.425, mat("drawer", 0xe7cda4), 0.004)
rb("changing_mat", 0.72, 0.06, 0.36, nursery["x"] + 0.34, 0.85, z0 + WT + 0.22, mat("white_soft", 0xfbf8f0), 0.025)
disc = lambda r_, y, x, z, m, nm: room_props.append(add("WALLS", nm, [P(x + r_ * math.cos(k * math.pi / 16), y, z + r_ * math.sin(k * math.pi / 16)) for k in range(32)][::-1], [tuple(range(32))], m))
disc(0.52, 0.012, nursery["x"] - 0.2, nursery["z"] - 0.12, sage_m, "rug")
disc(0.4, 0.016, nursery["x"] - 0.2, nursery["z"] - 0.12, cream_m, "rug_inner")
for (ox, oz, sz2), c_ in zip(((-0.05, -0.02, 0.1), (0.09, 0.03, 0.1), (0.02, 0.0, 0.1), (-0.28, 0.1, 0.08)), (0xc86a58, 0xd8b25a, 0x5d8a74, 0x7f9fb5)):  # кубики
    rb("toy", sz2, sz2, sz2, nursery["x"] - 0.2 + ox, 0.165 if ox == 0.02 else 0.016 + sz2 / 2, nursery["z"] - 0.12 + oz, mat(f"toy_{c_}", c_), 0.008, ox * 4)
panels = [(x, z) for x in (-6.0, 0.0, 6.0) for z in (-5.6, -1.9, 1.8, 5.5)]
for x, z in panels:
    top.append(box("LIGHTING", "panel", 1.16, 0.03, 0.58, x, H - 0.015, z, mat("panel", 0xfff1dc, emit=2.2)))
    for k_ in (-1, 1):  # рамка светильника
        top.append(box("LIGHTING", "panel_frame", 1.24, 0.045, 0.035, x, H - 0.022, z + k_ * 0.305, white, 0.006))
        top.append(box("LIGHTING", "panel_frame", 0.035, 0.045, 0.572, x + k_ * 0.6, H - 0.022, z, white, 0.006))
for w_, d_, x_, z_ in ((W, 0.07, 0, -d2 + 0.035), (W, 0.07, 0, d2 - 0.035), (0.07, D - 0.142, w2 - 0.035, 0), (0.07, D - 0.142, -w2 + 0.035, 0)):  # потолочный плинтус
    top.append(box("ROOF", "cornice", w_, 0.07, d_, x_, H - 0.035, z_, white, 0.02))

# ---------- сцена ----------
S = L["stage"]
sx, sz, sw, sd, low = S["x"], S["z"], S["w"], S["d"], S["h"]
back = sz - sd / 2
UP = S["upper"]
sh = low + UP["h"]  # пол верхней ступени
carpet, edge = mat("carpet", CONFIG["carpet"]), mat("carpet_edge", CONFIG["carpet_edge"])
stage = [
    box("STAGE", "platform", sw, low - 0.03, sd, sx, (low - 0.03) / 2, sz, edge),
    box("STAGE", "stage_floor", sw + 0.03, 0.03, sd + 0.02, sx, low - 0.015, sz + 0.01, carpet, 0.008),
    box("STAGE", "step", 5.57, low / 2, 0.33, sx, low / 4, sz + sd / 2 + 0.165, edge, 0.01),
    box("STAGE", "upper", UP["w"], UP["h"] - 0.03, UP["d"], sx, low + (UP["h"] - 0.03) / 2, back + UP["d"] / 2, edge),
    box("STAGE", "upper_floor", UP["w"] + 0.03, 0.03, UP["d"] + 0.02, sx, sh - 0.015, back + UP["d"] / 2, carpet, 0.008),
]
wood, wood2 = mat("wood", 0x6b4426), mat("wood_light", 0x8f6a45)
for s in (-1, 1):  # телевизоры на задней стене
    tx_ = sx + s * 6.15
    room.append(box("WALLS", "tv_mount", 0.5, 0.36, 0.05, tx_, 2.35, back + 0.025, black))
    room.append(box("WALLS", "tv", 1.5, 0.86, 0.045, tx_, 2.35, back + 0.075, mat("tv_frame", 0x2c2e31), 0.012))
    room.append(box("WALLS", "tv_screen", 1.46, 0.8, 0.004, tx_, 2.36, back + 0.099, mat("tv_screen", 0x0e1114)))
    room.append(box("WALLS", "tv_led", 0.03, 0.006, 0.004, tx_, 1.94, back + 0.1, mat("tv_led", 0xc7584d, emit=1.0)))

glow_points = []
props = []
# алюминиевый уголок по краю ступеней: видно, где заканчивается сцена
nosing = mat("nosing", 0xb3aea2)
for w_, x_, y_, z_ in ((sw + 0.04, sx, low, sz + sd / 2 + 0.02), (5.6, sx, low / 2, sz + sd / 2 + 0.3315), (UP["w"] + 0.04, sx, sh, back + UP["d"] + 0.02)):
    props.append(box("STAGE", "nosing", w_, 0.006, 0.035, x_, y_ + 0.002, z_ - 0.014, nosing))
    props.append(box("STAGE", "nosing", w_, 0.03, 0.006, x_, y_ - 0.012, z_ + 0.004, nosing))
for x_ in (-3.6, 3.6):  # лючки с розетками в переднем крае
    props.append(box("STAGE", "stage_box", 0.22, 0.12, 0.012, sx + x_, low * 0.5, sz + sd / 2 + 0.006, black, 0.004))
    for k_ in (-1, 0, 1):
        props.append(tube("STAGE", "stage_jack", [P(sx + x_ + k_ * 0.06, low * 0.5, sz + sd / 2 + 0.01), P(sx + x_ + k_ * 0.06, low * 0.5, sz + sd / 2 + 0.02)], 0.018, 10, steel))


def cable(a, b, sway, y):
    """Провод лежит на полу сцены мягкой волной."""
    pts = [P(a[0] + (b[0] - a[0]) * t + sway * math.sin(t * math.pi * 2) * 0.5, y + 0.007, a[1] + (b[1] - a[1]) * t + sway * math.sin(t * math.pi)) for t in (k / 14 for k in range(15))]
    props.append(tube("STAGE", "cable", pts, 0.007, 4, black))


# белый рояль слева
px, pz = sx - 3.85, sz + 0.35
n = 40


def piano_edge(t):
    """Контур корпуса рояля: прямой левый бок, изогнутый правый; клавиатура — к зрителям слева."""
    pts = [(-0.72, 0.8), (0.72, 0.8), (0.72, 0.2), (0.55, -0.25), (0.2, -0.6), (-0.1, -0.95), (-0.45, -1.05), (-0.72, -0.85)]
    k = t * len(pts)
    i = int(k) % len(pts)
    a, b = Vector(pts[i]), Vector(pts[(i + 1) % len(pts)])
    return a.lerp(b, k - int(k))


def slab(name, y0, y1, lift=0.0):
    ring = [piano_edge(i / n) for i in range(n)]
    f = lambda q, y: P(px + q.x, y + (max(0, q.x + 0.72) * lift), pz + q.y)
    v = [f(q, y0) for q in ring] + [f(q, y1) for q in ring]
    fs = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return recalc(add("STAGE", name, v, fs, white))


props += [slab("piano_body", low + 0.68, low + 0.98), slab("piano_lid", low + 1.0, low + 1.03, 0.62)]
props.append(box("STAGE", "keys_shelf", 1.36, 0.1, 0.26, px, low + 0.7, pz + 0.9, white, 0.01))
props.append(box("STAGE", "keys", 1.2, 0.02, 0.14, px, low + 0.76, pz + 0.92, mat("keys", 0xdedad0)))
for k in range(1, 40):  # щели между белыми клавишами
    props.append(box("STAGE", "key_gap", 0.003, 0.0215, 0.14, px - 0.6 + k * 0.03, low + 0.76, pz + 0.92, mat("key_gap", 0x77736a)))
for k in range(39):  # чёрные клавиши группами по две и три
    if k % 7 not in (2, 6):
        props.append(box("STAGE", "keys_black", 0.017, 0.022, 0.085, px - 0.57 + k * 0.03, low + 0.776, pz + 0.89, black, 0.003))
props.append(box("STAGE", "key_felt", 1.2, 0.012, 0.02, px, low + 0.772, pz + 0.842, mat("velvet", 0x7c2230)))
props.append(box("STAGE", "lyre", 0.14, 0.5, 0.05, px, low + 0.42, pz + 0.55, white, 0.01))
for k in (-1, 0, 1):
    props.append(box("STAGE", "pedal", 0.025, 0.012, 0.14, px + k * 0.05, low + 0.1, pz + 0.64, mat("gold", 0xe0b65a), 0.005))
for x, z in ((-0.6, 0.65), (0.6, 0.65), (-0.35, -0.75)):
    props.append(tube("STAGE", "piano_wheel", [P(px + x - 0.02, low + 0.03, pz + z), P(px + x + 0.02, low + 0.03, pz + z)], 0.03, 10, mat("gold", 0xe0b65a)))
    props.append(tube("STAGE", "piano_leg", [P(px + x, low, pz + z), P(px + x, low + 0.7, pz + z)], lambda t: 0.04 + 0.035 * t, 8, white))
props.append(tube("STAGE", "lid_prop", [P(px + 0.55, low + 0.98, pz + 0.1), P(px + 0.62, low + 1.8, pz + 0.05)], 0.012, 5, wood))
props.append(box("STAGE", "bench", 0.75, 0.09, 0.34, px - 0.1, low + 0.47, pz + 1.45, white, 0.02))
for x in (-0.42, 0.22):
    for z in (1.32, 1.58):
        props.append(box("STAGE", "bench_leg", 0.045, 0.43, 0.045, px + x, low + 0.215, pz + z, white))
# напольные мониторы у края сцены
for x in (-4.3, -1.75, 1.75, 4.1):
    v = [P(sx + x + s * 0.3, low + y, sz + sd / 2 - 0.42 + z) for s in (-1, 1) for y, z in ((0, -0.22), (0, 0.2), (0.12, 0.2), (0.4, -0.12), (0.4, -0.22))]
    props.append(recalc(add("STAGE", "monitor", v, [(0, 1, 2, 3, 4), (9, 8, 7, 6, 5)] + [(i, (i + 1) % 5, 5 + (i + 1) % 5, 5 + i) for i in range(5)], black)))
    # решётка на наклонной стороне и ручка сбоку
    slope = lambda u, k_: P(sx + x + u * 0.26, low + 0.12 + 0.28 * k_ + 0.006, sz + sd / 2 - 0.42 + 0.2 - 0.32 * k_ + 0.008)
    props.append(recalc(add("STAGE", "monitor_grille", [slope(-1, 0.1), slope(1, 0.1), slope(1, 0.92), slope(-1, 0.92)], [(0, 1, 2, 3)], mat("grille_floor", 0x34373b))))
    for s_ in (-1, 1):  # ручка-ниша, значок и ножки
        props.append(box("STAGE", "monitor_grip", 0.012, 0.05, 0.13, sx + x + s_ * 0.303, low + 0.2, sz + sd / 2 - 0.5, mat("grille", 0x141517), 0.004))
        props.append(box("STAGE", "monitor_foot", 0.04, 0.012, 0.3, sx + x + s_ * 0.24, low + 0.006, sz + sd / 2 - 0.42, mat("rubber", 0x0c0d0e)))
    badge = slope(0.72, 0.17)
    props.append(tube("STAGE", "monitor_badge", [badge, badge + P(0, 0.004, 0.004)], 0.016, 10, steel))
    props.append(tube("STAGE", "monitor_cone", [slope(-0.25, 0.5), slope(-0.25, 0.5) + P(0, 0.006, 0.006)], 0.115, 20, mat("cone", 0x222427)))

# чугунная рама и струны под открытой крышкой, петля крышки, клап, пуговицы на банкетке
iron = mat("piano_iron", 0xb8934e)
ring = [piano_edge(i / n) * 0.9 for i in range(n)]
props.append(recalc(add("STAGE", "piano_iron", [P(px + q.x, low + 0.984, pz + min(q.y, 0.5)) for q in ring], [tuple(range(n))], iron)))
for k in range(16):
    x_ = px - 0.58 + k * 0.066
    far = -0.86 + max(0.0, k - 5) * 0.085
    props.append(tube("STAGE", "piano_string", [P(x_, low + 0.992, pz + 0.42), P(x_ - 0.03, low + 0.992, pz + far)], 0.0022, 3, steel))
for k in range(3):
    props.append(tube("STAGE", "piano_rib", [P(px - 0.4 + k * 0.36, low + 0.995, pz + 0.44), P(px - 0.44 + k * 0.33, low + 0.995, pz - 0.78 + k * 0.3)], 0.014, 5, iron))
for z_ in (-0.55, 0.0, 0.5):
    props.append(box("STAGE", "piano_hinge", 0.012, 0.05, 0.09, px - 0.727, low + 0.99, pz + z_, mat("gold", 0xe0b65a), 0.003))
props.append(box("STAGE", "piano_fall", 1.24, 0.1, 0.014, px, low + 0.84, pz + 0.822, black, 0.004))
props.append(box("STAGE", "piano_name", 0.2, 0.018, 0.003, px, low + 0.85, pz + 0.8305, mat("gold", 0xe0b65a)))
for x_ in (-0.21, 0.0, 0.21):
    for z_ in (-0.09, 0.09):
        ball("bench_button", P(px - 0.1 + x_, low + 0.516, pz + 1.45 + z_), 0.011, mat("bench_button", 0xcfcabd), 1, props)

# ноты на пюпитре рояля
props.append(box("STAGE", "sheet", 0.2, 0.2, 0.004, px - 0.103, low + 1.15, pz + 0.563, mat("paper", 0xf6f2e6)))
props.append(box("STAGE", "sheet", 0.2, 0.2, 0.004, px + 0.103, low + 1.15, pz + 0.563, mat("paper", 0xf6f2e6)))
for side_ in (-1, 1):
    for k in range(5):
        props.append(box("STAGE", "staff", 0.17, 0.009, 0.002, px + side_ * 0.103, low + 1.08 + k * 0.035, pz + 0.566, mat("ink", 0x6f6a62)))
props.append(box("STAGE", "music", 0.42, 0.26, 0.012, px, low + 1.14, pz + 0.55, white, 0.003))
chrome = mat("chrome", 0x6d7174)


def mic_stand(x, z, y0, h_, lean):
    """Микрофонная стойка: тренога, штанга и наклонный «журавль», как на фотографии."""
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.4
        props.append(tube("STAGE", "mic_foot", [P(x, y0 + 0.1, z), P(x + 0.26 * math.cos(a), y0 + 0.01, z + 0.26 * math.sin(a))], 0.008, 5, black))
    props.append(tube("STAGE", "mic_pole", [P(x, y0 + 0.05, z), P(x, y0 + h_, z)], 0.0095, 6, black))
    props.append(tube("STAGE", "mic_boom", [P(x - lean * 0.35, y0 + h_ - 0.05, z - 0.04), P(x + lean, y0 + h_ + 0.16, z + 0.1)], 0.0075, 5, black))
    props.append(tube("STAGE", "mic_collar", [P(x, y0 + h_ * 0.52, z), P(x, y0 + h_ * 0.52 + 0.06, z)], 0.017, 8, black))
    props.append(tube("STAGE", "mic_knob", [P(x - 0.03, y0 + h_ - 0.005, z), P(x + 0.03, y0 + h_ - 0.005, z)], 0.017, 8, black))
    props.append(tube("STAGE", "mic_lead", [P(x + lean * 0.95, y0 + h_ + 0.14, z + 0.09), P(x + lean * 0.5, y0 + h_ + 0.02, z + 0.06), P(x + 0.014, y0 + h_ * 0.8, z + 0.012), P(x - 0.013, y0 + h_ * 0.45, z + 0.012), P(x + 0.014, y0 + 0.16, z + 0.012), P(x + 0.06, y0 + 0.01, z + 0.12)], 0.0045, 4, black))
    ball("mic_head", P(x + lean * 1.29, y0 + h_ + 0.206, z + 0.134), 0.029, mat("mic_mesh", 0x8a8e91), 2, props)
    props.append(tube("STAGE", "mic", [P(x + lean, y0 + h_ + 0.16, z + 0.1), P(x + lean * 1.25, y0 + h_ + 0.2, z + 0.13)], lambda t: 0.013 + 0.014 * t, 8, chrome))


mic_stand(sx - 4.55, sz + 1.75, low, 1.25, 0.3)
mic_stand(sx - 2.05, sz + 1.55, low, 1.2, -0.28)
mic_stand(sx + 2.0, sz + 1.5, low, 1.2, 0.28)
front_z = sz + sd / 2
for (ax, az), (bx_, bz2), k in (((-4.55, 1.75), (-4.3, 2.0), 0.12), ((-2.05, 1.55), (-3.6, 2.5), 0.22), ((2.0, 1.5), (3.6, 2.5), -0.2), ((-1.75, 2.05), (-3.5, 2.52), 0.07), ((1.75, 2.05), (3.5, 2.52), -0.07)):
    cable((sx + ax, sz + az), (sx + bx_, sz + bz2), k, low)
# деревянный стол с книгами справа
oak = mat("oak_table", 0xb5702f)
qx, qz = sx + 4.35, sz + 0.55
props.append(box("STAGE", "side_table", 1.0, 0.045, 0.62, qx, low + 0.74, qz, oak, 0.008))
props.append(box("STAGE", "side_apron", 0.9, 0.08, 0.52, qx, low + 0.68, qz, oak))
for x in (-0.45, 0.45):
    for z in (-0.26, 0.26):
        props.append(box("STAGE", "side_leg", 0.06, 0.72, 0.06, qx + x, low + 0.36, qz + z, oak, 0.005))
props.append(box("STAGE", "book_pages", 0.29, 0.024, 0.214, qx - 0.117, low + 0.7805, qz + 0.043, mat("paper", 0xf6f2e6), 0.0, 0.15))
props.append(box("STAGE", "book", 0.3, 0.035, 0.22, qx - 0.12, low + 0.78, qz + 0.04, white, 0.006, 0.15))
props.append(box("STAGE", "book", 0.25, 0.03, 0.19, qx + 0.24, low + 0.778, qz + 0.02, mat("book_red", 0x9c2738), 0.006, -0.2))
# прозрачная кафедра: в приложении рисуется тем же стеклом, что и бокалы
lx, lz, acrylic = sx, sz + sd / 2 - 0.42, []
acr_m = mat("acrylic", 0xdfe8ea)
for s_ in (-1, 1):
    acrylic.append(grid("STAGE", "lectern_side", 2, 12, lambda u, v, s_=s_: P(lx + s_ * (0.19 + 0.1 * (2 * v - 1) ** 2 + 0.05 * v), low + 0.02 + v * 1.0, lz + (u - 0.5) * (0.26 + 0.08 * v)), acr_m))
acrylic.append(grid("STAGE", "lectern_front", 6, 12, lambda u, v: P(lx + (u - 0.5) * 2 * (0.19 + 0.1 * (2 * (0.45 + 0.55 * v) - 1) ** 2 + 0.05 * (0.45 + 0.55 * v)), low + 0.02 + (0.45 + 0.55 * v), lz + 0.15 + 0.03 * v), acr_m))
acrylic.append(box("STAGE", "lectern_top", 0.66, 0.014, 0.42, lx, low + 1.06, lz, acr_m, 0.004))
props.append(box("STAGE", "lectern_paper", 0.3, 0.003, 0.21, lx, low + 1.0695, lz + 0.02, mat("paper", 0xf6f2e6), 0.0, 0.04))
for s_ in (-1, 1):
    for z_ in (-0.13, 0.13):  # стальные крепления столешницы и основания
        props.append(tube("STAGE", "lectern_bolt", [P(lx + s_ * 0.25, low + 1.067, lz + z_), P(lx + s_ * 0.25, low + 1.073, lz + z_)], 0.011, 10, steel))
acrylic.append(box("STAGE", "lectern_base", 0.6, 0.02, 0.4, lx, low + 0.012, lz, acr_m, 0.004))


def truss(x0, x1, y, z, depth=0.28):
    """Чёрная ферма: четыре трубы и раскосы."""
    for dy in (0, -depth):
        for dz in (-depth / 2, depth / 2):
            top.append(tube("LIGHTING", "truss", [P(x0, y + dy, z + dz), P(x1, y + dy, z + dz)], 0.02, 6, black))
    k = max(2, round((x1 - x0) / 0.42))
    for dz in (-depth / 2, depth / 2):
        for i in range(k):
            a, b = x0 + (x1 - x0) * i / k, x0 + (x1 - x0) * (i + 1) / k
            top.append(tube("LIGHTING", "brace", [P(a, y - (i % 2) * depth, z + dz), P(b, y - (1 - i % 2) * depth, z + dz)], 0.01, 4, black))


def par(x, y, z, aim=0.35):
    """Прожектор под фермой, смотрит на сцену."""
    a, b = Vector(P(x, y - 0.1, z + 0.13)), Vector(P(x, y - 0.12 - 0.3 * aim, z - 0.2))
    d = (b - a).normalized()
    top.append(tube("LIGHTING", "par", [a, a + d * 0.04, a + d * 0.24], lambda t: 0.055 + 0.055 * min(1, t * 2), 18, black))
    top.append(tube("LIGHTING", "par_ring", [b - d * 0.1, b - d * 0.02], 0.122, 18, mat("speaker", 0x2b2d30)))
    top.append(tube("LIGHTING", "par_lens", [b - d * 0.025, b - d * 0.015], 0.102, 18, mat("lens", 0x9a8f78)))
    mid = a.lerp(b, 0.5)
    for s_ in (-1, 1):
        top.append(tube("LIGHTING", "yoke", [mid + Vector((s_ * 0.13, 0, 0)), P(x + s_ * 0.13, y + 0.02, z), P(x, y + 0.03, z)], 0.01, 5, black))
    for k in range(5):  # рёбра охлаждения
        c0 = a + d * (0.045 + k * 0.022)
        top.append(tube("LIGHTING", "par_fin", [c0, c0 + d * 0.006], 0.108, 14, mat("speaker", 0x2b2d30)))
    top.append(tube("LIGHTING", "par_lead", [a, a + Vector(P(0.05, 0.02, 0.06)), P(x + 0.1, y + 0.18, z + 0.1), P(x + 0.16, y + 0.27, z + 0.12)], 0.006, 4, black))
    top.append(tube("LIGHTING", "clamp", [P(x, y + 0.02, z), P(x, y + 0.28, z)], 0.016, 6, black))


front = sz + sd / 2
truss(sx - 3.1, sx + 3.1, H - 0.34, front + 2.6)
for x in (-2.95, -1.75, 0.0, 1.75):
    par(sx + x, H - 0.62, front + 2.6)
truss(sx - 2.55, sx + 2.55, H - 0.34, back + UP["d"] + 0.75)
for x in (-1.75, 0, 1.75):
    par(sx + x, H - 0.62, back + UP["d"] + 0.75)
for s in (-1, 1):
    top.append(box("LIGHTING", "speaker", 0.85, 0.46, 0.42, sx + s * 1.2, H - 0.55, back + UP["d"] + 1.0, mat("speaker", 0x2b2d30), 0.02))
    top.append(box("LIGHTING", "grille", 0.77, 0.38, 0.02, sx + s * 1.2, H - 0.55, back + UP["d"] + 1.215, mat("grille", 0x141517)))
    for q_ in (-1, 1):  # подвес к ферме
        top.append(box("LIGHTING", "speaker_arm", 0.03, 0.05, 0.3, sx + s * 1.2 + q_ * 0.3, H - 0.3, back + UP["d"] + 0.86, black))
    top.append(box("LIGHTING", "speaker_badge", 0.07, 0.022, 0.004, sx + s * 1.2 - 0.3, H - 0.7, back + UP["d"] + 1.2265, steel))
    top.append(box("LIGHTING", "horn", 0.2, 0.3, 0.034, sx + s * 1.2 + 0.24, H - 0.55, back + UP["d"] + 1.217, mat("horn", 0x232527), 0.01))
    truss(sx + s * 6.1 - 1.0, sx + s * 6.1 + 1.0, H - 0.34, front + 0.6)

# ---------- рождественское оформление (по фотографии) ----------


def cloth_material(name, color, through):
    """Тюль: часть света проходит насквозь."""
    m = mat(name, color)
    nt = m.node_tree
    t, x = nt.nodes.new("ShaderNodeBsdfTranslucent"), nt.nodes.new("ShaderNodeMixShader")
    t.inputs[0].default_value = lin(color)
    x.inputs[0].default_value = through
    nt.links.new(nt.nodes["Principled BSDF"].outputs[0], x.inputs[1])
    nt.links.new(t.outputs[0], x.inputs[2])
    nt.links.new(x.outputs[0], nt.nodes["Material Output"].inputs[0])
    return m


tulle, linen = cloth_material("tulle", CONFIG["tulle"], 0.45), cloth_material("linen", 0xfdf8ee, 0.3)
gold, thorn = mat("gold", 0xe0b65a), mat("thorn", 0x55391f)
straw, velvet, snow = mat("straw", 0xdcbb6b), mat("velvet", 0x7c2230), mat("snow", 0xfbfaf7)
cx, cz = sx, back + 0.95
decor = []
dw = 7.0
curtain_top = H - 0.12
pleat = lambda u: 0.05 * math.sin(u * 2 * math.pi * 46 + 1.3 * math.sin(u * 37)) + 0.02 * math.sin(u * 311)
decor.append(grid("DECOR", "curtain", 460, 14, lambda u, v: P(cx + (u - 0.5) * dw, sh + v * (curtain_top - sh), back + 0.3 + pleat(u) * (1.15 - 0.35 * v)), tulle))
STRANDS = 15
for i in range(STRANDS):  # вертикальные нити огоньков
    u = (i + 0.5) / STRANDS
    if abs(u - 0.5) < 0.03:
        continue
    decor.append(tube("DECOR", "strand", [P(cx + (u - 0.5) * dw * 0.94 + 0.012 * math.sin(k * 1.9 + i), sh + 0.1 + k * 0.33, back + 0.412) for k in range(9)], 0.0022, 3, mat("strand", 0xcdbb94)))
    for k in range(24):
        glow_points.append(P(cx + (u - 0.5) * dw * 0.94 + rng.uniform(-0.03, 0.03), sh + 0.18 + k * 0.105, back + 0.42))
# балдахин: три провисающих полотна от фермы к задней стене
z0, z1 = back + UP["d"] + 0.6, back + 0.35
for i in range(3):
    x0, x1 = cx - 3.45 + i * 2.3, cx - 3.45 + (i + 1) * 2.3
    sag = 0.26 if i == 1 else 0.6

    def canopy(u, v, x0=x0, x1=x1, sag=sag):
        belly = math.sin(u * math.pi)
        return P(x0 + (x1 - x0) * u, H - 0.36 - sag * belly * math.sin(math.pi * (0.12 + 0.6 * v)) * 0.95 + 0.03 * math.sin(v * 60 + u * 5), z0 + (z1 - z0) * v + 0.02 * math.sin(u * 50))

    top.append(grid("DECOR", "canopy", 44, 60, canopy, tulle))
    for k in range(34):
        u, v = rng.uniform(0.08, 0.92), rng.uniform(0.05, 0.8)
        glow_points.append(canopy(u, v) + Vector((0, 0, 0.05)))
CANOPY_POINTS = 102
glow_canopy, glow_points = glow_points[-CANOPY_POINTS:], glow_points[:-CANOPY_POINTS]

arm = sh + 2.02
decor += [box("DECOR", "cross_v", 0.16, 2.62, 0.13, cx, sh + 1.31, cz, wood, 0.01), box("DECOR", "cross_h", 1.62, 0.16, 0.138, cx, arm, cz, wood, 0.01)]
# полотно: провис в середине и два длинных крыла до пола, расходящихся в стороны
decor.append(grid("DECOR", "swag", 64, 24, lambda u, v: P(
    cx + (u - 0.5) * 1.1, arm + 0.1 - (1 - (2 * u - 1) ** 2) * (0.14 + 0.24 * v) - 0.02 * v, cz + 0.09 + 0.05 * math.sin(u * math.pi) + 0.02 * math.sin(v * math.pi * 6)), linen))
for s in (-1, 1):
    def wing(u, v, s=s):
        w = 0.2 + 0.5 * v ** 1.6
        x = 0.55 + 0.75 * v ** 2.1 + (u - 0.5) * w
        lying = max(0.0, v - 0.9) / 0.1
        return P(cx + s * x, max(sh + 0.035, arm + 0.1 - (arm + 0.06 - sh) * min(1, v / 0.9)), cz + 0.1 + 0.35 * v ** 2 + 0.3 * lying + (0.018 + 0.035 * v) * math.sin(u * math.pi * 9))
    decor.append(grid("DECOR", "wing", 54, 72, wing, linen))
    decor.append(grid("DECOR", "over", 12, 6, lambda u, v, s=s: P(cx + s * (0.55 + (u - 0.5) * 0.24), arm + 0.095 + 0.012 * math.sin(v * math.pi), cz + 0.1 - v * 0.2), linen))
# терновый венец на пересечении
hy = arm + 0.02
for k in range(3):
    path = [P(cx + (0.17 + 0.016 * math.sin(3 * a + k * 2.1)) * math.cos(a), hy + (0.17 + 0.016 * math.sin(3 * a + k * 2.1)) * math.sin(a), cz + 0.17 + 0.02 * math.cos(4 * a + k * 2.1)) for a in (2 * math.pi * i / 32 for i in range(32))]
    decor.append(tube("DECOR", "thorns", path, 0.012, 5, thorn, closed=True))
for i in range(30):
    a, tilt = rng.uniform(0, 2 * math.pi), rng.uniform(-0.9, 0.9)
    r1 = 0.17 + rng.choice((-1, 1)) * 0.07
    decor.append(tube("DECOR", "thorn", [P(cx + 0.17 * math.cos(a), hy + 0.17 * math.sin(a), cz + 0.17), P(cx + r1 * math.cos(a + tilt * 0.25), hy + r1 * math.sin(a + tilt * 0.25), cz + 0.17 + tilt * 0.05)], lambda t: 0.007 * (1 - t) + 0.0008, 4, thorn))

# ясли перед крестом: скрещённые ножки, доски, пышная солома
mx, mz = cx, cz + 0.72
for z in (-0.24, 0.24):
    for a in (-1, 1):
        o = box("DECOR", "manger_x", 0.98, 0.1, 0.05, mx, sh + 0.28, mz + z + a * 0.027, wood2, 0.006)
        o.matrix_world = o.matrix_world @ Matrix.Rotation(a * 0.55, 4, "Y")
        decor.append(o)
for s in (-1, 1):
    for k in range(3):
        o = box("DECOR", "manger_slat", 1.08, 0.1, 0.03, mx, sh + 0.36 + k * 0.085, mz + s * (0.14 + k * 0.05), wood2, 0.005)
        decor.append(o)
    decor.append(box("DECOR", "manger_end", 0.03, 0.26, 0.42, mx + s * 0.52, sh + 0.44, mz, wood2, 0.005))
decor.append(grid("DECOR", "straw_bed", 16, 10, lambda u, v: P(mx + (u - 0.5) * 1.1, sh + 0.53 + 0.1 * math.sin(v * math.pi) + 0.02 * math.sin(u * 19), mz + (v - 0.5) * 0.52), straw))
for i in range(520):
    x, z = mx + rng.uniform(-0.56, 0.56), mz + rng.gauss(0, 0.13)
    a, l = rng.uniform(0, math.pi), rng.uniform(0.12, 0.26)
    y = sh + 0.6 + 0.07 * math.cos((z - mz) * 6) + rng.uniform(-0.04, 0.06)
    dx, dz, k = math.cos(a) * l / 2, math.sin(a) * l / 2, 0.0065
    e0, e1 = rng.uniform(-0.08, 0.05), rng.uniform(-0.08, 0.05)
    nx, nz = -math.sin(a) * k, math.cos(a) * k
    decor.append(add("DECOR", "straw", [P(x - dx + nx, y + e0, z - dz + nz), P(x + dx + nx, y + e1, z + dz + nz), P(x + dx - nx, y + e1, z + dz - nz), P(x - dx - nx, y + e0, z - dz - nz)], [(0, 1, 2, 3)], straw))

# корона на подушке слева от яслей
kx, kz = cx - 1.05, mz + 0.18
decor += [box("DECOR", "pedestal", 0.4, 0.4, 0.4, kx, sh + 0.2, kz, white, 0.015), box("DECOR", "cushion", 0.36, 0.09, 0.36, kx, sh + 0.445, kz, velvet, 0.04)]
CR, cy = 0.14, sh + 0.49


def crown(u, v):
    a = 2 * math.pi * u
    spike = abs(((u * 8) % 1) * 2 - 1)
    return P(kx + (CR + 0.025 * v) * math.cos(a), cy + v * (0.06 + 0.13 * spike), kz + (CR + 0.025 * v) * math.sin(a))


decor.append(grid("DECOR", "crown", 128, 8, crown, gold))
decor.append(tube("DECOR", "crown_ring", [P(kx + CR * math.cos(a), cy + 0.012, kz + CR * math.sin(a)) for a in (2 * math.pi * i / 32 for i in range(32))], 0.014, 6, gold, closed=True))


for i in range(8):
    a = 2 * math.pi * i / 8
    ball("crown_ball", P(kx + (CR + 0.025) * math.cos(a), cy + 0.2, kz + (CR + 0.025) * math.sin(a)), 0.018, gold, 2)

for i in range(16):  # камни на ободе короны
    a = 2 * math.pi * (i + 0.5) / 16
    ball("gem", P(kx + (CR + 0.016) * math.cos(a), cy + 0.03, kz + (CR + 0.016) * math.sin(a)), 0.0085, mat("gem_red", 0xa8303c) if i % 2 else mat("gem_green", 0x2f7a57), 1)
for q in (-1, 1):  # кант и кисти подушки
    for k in (-1, 1):
        ball("tassel", P(kx + q * 0.175, sh + 0.435, kz + k * 0.175), 0.016, gold, 2)

# «снег» из белого меха вдоль верхней ступени
hill = lambda u: 0.075 + 0.035 * math.sin(u * 31) + 0.025 * math.sin(u * 77 + 1)
decor.append(grid("DECOR", "snow", 300, 24, lambda u, v: P(
    cx + (u - 0.5) * (UP["w"] - 0.25), sh + 0.004 + hill(u) * math.sin(math.pi * v) ** 0.7 * (0.86 + 0.14 * math.sin(u * 190 + v * 23)) + (0.006 * math.sin(u * 610 + v * 41) * math.sin(v * 57 + u * 90) if 0 < v < 1 else 0), back + UP["d"] - 0.1 - v * (0.62 + 0.14 * math.sin(u * 23))), snow))

sprig_m, sprig_img = image_material("sprig", ("assets", "venue", "sprig.png"), 0x35694a)
sprig_img.image.alpha_mode = "CHANNEL_PACKED"  # иначе на прозрачных краях цвет чёрный, и свет туда не запекается
_nt = sprig_m.node_tree  # тень от ветки — по её форме; сама точка запекания считается непрозрачной
_lp, _tr, _mx, _sub, _any, _mul = (_nt.nodes.new(f"ShaderNode{k}") for k in ("LightPath", "BsdfTransparent", "MixShader", "Math", "Math", "Math"))
_sub.operation, _any.operation, _mul.operation = "SUBTRACT", "MAXIMUM", "MULTIPLY"
_sub.inputs[0].default_value = 1
_nt.links.new(sprig_img.outputs["Alpha"], _sub.inputs[1])
_nt.links.new(_lp.outputs["Ray Depth"], _any.inputs[0])
_nt.links.new(_lp.outputs["Is Shadow Ray"], _any.inputs[1])
_nt.links.new(_any.outputs[0], _mul.inputs[0])
_mul.use_clamp = True
_nt.links.new(_sub.outputs[0], _mul.inputs[1])
_nt.links.new(_mul.outputs[0], _mx.inputs[0])
_nt.links.new(_nt.nodes["Principled BSDF"].outputs[0], _mx.inputs[1])
_nt.links.new(_tr.outputs[0], _mx.inputs[2])
_nt.links.new(_mx.outputs[0], _nt.nodes["Material Output"].inputs[0])
foliage = []


class Sprigs:
    """Ветки-карточки: гнутая полоска с картинкой ветки. Собираются в одну сетку."""

    def __init__(self):
        self.v, self.f, self.uv = [], [], []

    def add(self, base, direction, side, length, width, droop=0.0, parts=3):
        i0 = len(self.v)
        for k in range(parts + 1):
            t = k / parts
            c = base + direction * (length * t) - Vector((0, 0, droop * t * t))
            for s_ in (-1, 1):
                self.v.append(c + side * (s_ * width / 2))
                self.uv.append(((s_ + 1) / 2, t))
        for k in range(parts):
            a = i0 + k * 2
            self.f.append((a, a + 1, a + 3, a + 2))

    def build(self, col, name):
        o = add(col, name, self.v, self.f, sprig_m)
        layer = o.data.uv_layers.new(name="leaf")
        for l in o.data.loops:
            layer.data[l.index].uv = self.uv[l.vertex_index]
        foliage.append(o)
        return o


def tree(x, z, total):
    k = total / 2.75
    height, base = 2.4 * k, 0.24 * k
    decor.append(tube("DECOR", "trunk", [P(x, sh, z), P(x, sh + base + height * 0.92, z)], lambda t: 0.05 * k * (1 - 0.8 * t), 8, wood))
    core = grid("DECOR", "tree_core", 20, 6, lambda u, v: P(x + math.cos(2 * math.pi * u) * 0.4 * k * (1 - v), sh + base + height * 0.94 * v, z + math.sin(2 * math.pi * u) * 0.4 * k * (1 - v)), mat("tree_core", 0x35694a, emit=0.1))
    decor.append(core)
    tiers = max(14, round(24 * k ** 0.5))
    sp = Sprigs()
    for t in range(tiers):
        f = t / (tiers - 1)
        y = sh + base + height * (0.02 + 0.93 * f)
        reach = (0.86 * (1 - f) ** 0.9 + 0.09) * k
        n = round(13 * (1 - f) + 12)
        for b in range(n):
            a = 2 * math.pi * (b + 0.5 * (t % 2)) / n + rng.uniform(-0.2, 0.2)
            r_ = reach * rng.uniform(0.82, 1.14)
            rise = 0.55 * f - 0.12 + rng.uniform(-0.08, 0.08)  # внизу лапы опущены, у верхушки тянутся вверх
            out = P(math.cos(a), rise, math.sin(a)).normalized()
            flat = P(-math.sin(a), 0, math.cos(a))
            lift = out.cross(flat).normalized()
            for roll in (rng.uniform(0.35, 0.6), -rng.uniform(0.35, 0.6)):
                sp.add(P(x, y, z) + out * r_ * 0.06, out, (flat * math.cos(roll) + lift * math.sin(roll)).normalized(), r_, r_ * 0.62, r_ * rng.uniform(0.1, 0.24))
            if rng.random() < 0.6 and f < 0.98:
                u = rng.uniform(0.6, 0.98)
                glow_points.append(P(x, y, z) + out * r_ * u + Vector((0, 0, 0.03 * k - r_ * 0.16 * u * u)))
            if rng.random() < 0.14 and f < 0.9:
                ball("bauble", P(x, y - 0.05 * k, z) + out * r_ * 0.86 - Vector((0, 0, r_ * 0.13)), 0.034 * k ** 0.5, rng.choice((gold, mat("bauble_ivory", 0xf2e7cf), mat("bauble_red", 0x9c3234))), 2)
    for a in (0, 1.05, 2.1):
        sp.add(P(x, sh + base + height * 0.9, z), Vector((0, 0, 1)), P(math.cos(a), 0, math.sin(a)), 0.16 * total, 0.08 * total)
    sp.build("DECOR", "tree")


for tx, tz, k in CONFIG["trees"]:
    tree(cx + tx, back + tz, k)
    # прозрачная ткань, спадающая с ёлки к полу
    s = -1 if tx < 0 else 1

    def veil(u, v, x=cx + tx, z=back + tz, k=k, s=s):
        w = 0.1 + 0.3 * v
        return P(x + s * (-0.16 * k + 0.62 * k * v) + (u - 0.5) * w * 0.5, max(sh + 0.05, sh + 0.62 * k * (1 - v) ** 1.25 + 0.05 * math.sin(v * 9)), z + 0.36 * k * (0.35 + 0.65 * v) + 0.12 + (u - 0.5) * w * 0.6 + 0.02 * math.sin(u * 22))

    decor.append(grid("DECOR", "veil", 20, 40, veil, linen))

# подарки под ёлками
def gift(x, z, w, h, d, paper, ribbon, yaw):
    y = sh + 0.05
    for a, b, c, m in ((w, h, d, paper), (w + 0.006, h + 0.004, 0.035, ribbon), (0.035, h + 0.009, d + 0.009, ribbon)):
        decor.append(box("DECOR", "gift", a, b, c, x, y + h / 2, z, m, 0.006 if m is paper else 0, yaw))
    for k in range(4):  # бант
        a = yaw + math.pi / 4 + k * math.pi / 2
        pt = lambda r_, y_, o: P(x + r_ * math.cos(a + o), y + h + y_, z + r_ * math.sin(a + o))
        decor.append(add("DECOR", "bow", [pt(0, 0.004, 0), pt(0.055, 0.045, 0.45), pt(0.085, 0.03, 0), pt(0.055, 0.045, -0.45)], [(0, 1, 2, 3)], ribbon))


papers = [mat("paper_ivory", 0xf1e6cf), mat("paper_green", 0x3f6b52), mat("paper_red", 0x93303a), mat("paper_kraft", 0xb98a58)]
for i, (gx, gz, w_, h_, d_) in enumerate(((-2.35, 1.5, 0.34, 0.22, 0.26), (-1.98, 1.62, 0.2, 0.28, 0.2), (-2.72, 1.66, 0.24, 0.14, 0.3), (1.5, 1.66, 0.28, 0.18, 0.22), (1.86, 1.78, 0.36, 0.24, 0.26), (2.28, 1.82, 0.2, 0.2, 0.2), (2.62, 1.74, 0.3, 0.13, 0.24))):
    gift(cx + gx, back + gz, w_, h_, d_, papers[(i * 3) % 4], gold if (i * 3) % 4 else mat("ribbon_red", 0x93303a), -0.5 + 0.37 * i)

# --- еловые гирлянды в духе второго фото организатора. Само зеркало в еловой раме будет в коридоре, в зале его нет ---
# Они на стенах и колоннах, которые сверху срезаны, поэтому показываются вместе с потолком
wall_sprigs, wall_lights = Sprigs(), []


def garland(path, normal, per_m, spread, size=0.24):
    """Пышная гирлянда вдоль ломаной; normal(t) — от стены в зал."""
    legs = [(Vector(a), Vector(b)) for a, b in zip(path, path[1:])]
    total, done = sum((b - a).length for a, b in legs), 0.0
    for a, b in legs:
        n = max(1, round((b - a).length * per_m))
        along = (b - a).normalized()
        for k in range(n):
            t = (k + rng.random()) / n
            out = normal((done + (b - a).length * t) / total)
            side = along.cross(out).normalized()
            o = a.lerp(b, t) + side * rng.gauss(0, spread) + out * rng.uniform(0.01, 0.06)
            an = rng.uniform(-1.25, 1.25)
            d = (along * math.cos(an) * rng.choice((-1, 1)) + side * math.sin(an) + out * rng.uniform(0.05, 0.6)).normalized()
            flat = d.cross(out).normalized()
            flat = (flat + out * rng.uniform(-0.45, 0.45)).normalized()
            ln = size * rng.uniform(0.75, 1.3)
            wall_sprigs.add(o - d * ln * 0.3, d, flat, ln, ln * 0.44, ln * 0.16, 2)
            if rng.random() < 0.24:
                wall_lights.append(o + d * ln * 0.45 + out * 0.05)
        done += (b - a).length


into_right = lambda t: P(-1, 0, 0)


def swag(z0_, z1_, y, sag):
    garland([P(w2 - 0.03, y - sag * math.sin(math.pi * k / 10), z0_ + (z1_ - z0_) * k / 10) for k in range(11)], into_right, 85, 0.045)


for a, b in ((-6.9, -4.8), (-4.8, -2.7), (-2.7, -0.6), (-0.6, 1.5), (1.5, 3.6), (3.6, 5.7)):
    swag(a, b, 2.75, 0.34)
for p in L["pillars"]:  # спираль вокруг колонны
    hw = p["w"] / 2 + 0.02
    turn = [P(p["x"] + hw * cx_, 1.35 + (k + j / 4) * 0.42, p["z"] + hw * cz_) for k in range(4) for j, (cx_, cz_) in enumerate(((-1, 1), (1, 1), (1, -1), (-1, -1)))]
    garland(turn, lambda t: P(math.cos(math.radians(135 - 1350 * t)), 0.1, math.sin(math.radians(135 - 1350 * t))).normalized(), 95, 0.035, 0.2)

window_z = [-(CONFIG["building"]["front"] - 4.2 - i * 2.35) for i in range(5)]
for zc in window_z:  # гирлянда по арке каждого окна и подоконник
    ring = [(zc - 0.93, 1.45)] + [(zc - 0.93 * math.cos(math.pi * k / 12), 2.0 + 0.93 * math.sin(math.pi * k / 12)) for k in range(13)] + [(zc + 0.93, 1.45)]
    garland([P(-w2 + 0.03, y, z) for z, y in ring], lambda t: P(1, 0, 0), 75, 0.035, 0.2)
    room.append(box("WALLS", "sill_in", 0.17, 0.035, 1.84, -w2 + 0.035, 0.885, zc, white, 0.008))

# ---------- столы ----------
runner_m = mat("runner", 0xd9cdb4)
cloth_m, candle_m = mat("cloth", CONFIG["cloth"]), mat("candle", 0xfbf5e4)
TW, TD, TH = L["table"]["w"], L["table"]["d"], L["table"]["h"]
tables, flames = [], []


def outline(n, grow, corner=0.07):
    """Точки прямоугольника со скруглёнными углами, равномерно по периметру."""
    hw, hd = TW / 2 + grow, TD / 2 + grow
    r = corner + max(grow, 0)
    pts = []
    for (qx, qy, a0) in ((hw - r, hd - r, 0), (-hw + r, hd - r, 90), (-hw + r, -hd + r, 180), (hw - r, -hd + r, 270)):
        pts += [Vector((qx + r * math.cos(math.radians(a0 + g)), qy + r * math.sin(math.radians(a0 + g)))) for g in range(0, 91, 15)]
    seg = [(pts[i], pts[(i + 1) % len(pts)]) for i in range(len(pts))]
    total = sum((b - a).length for a, b in seg)
    res, k, acc = [], 0, 0.0
    for i in range(n):
        want = total * i / n
        while acc + (seg[k][1] - seg[k][0]).length < want:
            acc += (seg[k][1] - seg[k][0]).length
            k += 1
        a, b = seg[k]
        res.append(a.lerp(b, (want - acc) / max(1e-9, (b - a).length)))
    return res


def cone(p, r_, h_, turn):
    """Еловая шишка лежит на боку: чешуйки по спирали."""
    axis, up = Vector((math.cos(turn), math.sin(turn), 0.12)).normalized(), Vector((0, 0, 1))
    u = axis.cross(up).normalized()
    v = u.cross(axis)
    vs, fs = [], []
    for k in range(46):
        t, a = k / 45, k * 2.39996
        rr = r_ * math.sin(math.pi * (0.16 + 0.8 * t)) ** 0.8
        d = u * math.cos(a) + v * math.sin(a)
        side = axis.cross(d)
        c = p + axis * (h_ * (t - 0.5))
        i0 = len(vs)
        vs += [c + d * rr * 0.35 - side * rr * 0.3, c + d * rr * 0.35 + side * rr * 0.3, c + d * rr * 1.05 + side * rr * 0.26 + axis * h_ * 0.11, c + d * rr * 1.12 + axis * h_ * 0.15, c + d * rr * 1.05 - side * rr * 0.26 + axis * h_ * 0.11]
        fs.append((i0, i0 + 1, i0 + 2, i0 + 3, i0 + 4))
    decor.append(add("TABLES", "pine_cone", vs, fs, mat("pine_cone", 0x7a5236)))


for zc in window_z:  # свечи на подоконниках
    for dz_, ch in ((-0.6, 0.17), (-0.47, 0.1), (0.55, 0.13)):
        c = P(-w2 - 0.05, 0.903, zc + dz_)
        decor.append(tube("DECOR", "candle", [c, c + Vector((0, 0, ch - 0.004)), c + Vector((0, 0, ch))], lambda t: 0.034 - 0.004 * max(0, t - 0.9) * 10, 12, candle_m))
        decor.append(tube("DECOR", "wick", [c + Vector((0, 0, ch)), c + Vector((0.002, 0, ch + 0.016))], 0.0022, 4, black))
        flames.append(c + Vector((0, 0, ch + 0.03)))
        glow_points.append(flames[-1])

for t in L["tables"]:
    M = Matrix.Translation(P(t["x"], 0, t["z"])) @ Matrix.Rotation(t["yaw"], 4, "Z")
    n, drop = 160, 0.42
    verts, faces = [], []
    rings = [(-0.02, TH + 0.025, 0), (-0.002, TH + 0.018, 0), (0.004, TH - 0.02, 0.1), (0.01, TH - drop * 0.3, 0.45), (0.02, TH - drop * 0.65, 0.9), (0.034, TH - drop, 1.25)]
    for g, z, wave in rings:
        for i, q in enumerate(outline(n, g)):
            out = q.normalized() * wave * (0.013 * math.sin(i / n * 2 * math.pi * 26 + t["number"]) + 0.007 * math.sin(i / n * 2 * math.pi * 11 + 2 * t["number"]))
            verts.append(M @ Vector((q.x + out.x, q.y + out.y, z)))
    faces.append(tuple(range(n)))
    faces += [(r * n + i, (r + 1) * n + i, (r + 1) * n + (i + 1) % n, r * n + (i + 1) % n) for r in range(len(rings) - 1) for i in range(n)]
    tables.append(add("TABLES", f"T{t['number']:02d}", verts, faces, cloth_m))
    at = lambda name, w, h, d, x, y, z, m, bev=0.0: (lambda o: (setattr(o, "matrix_world", M @ Matrix.Translation(Vector((x, -z, y)))), tables.append(o)))(box("TABLES", name, w, h, d, 0, 0, 0, m, bev))
    at("leg", 0.12, TH - 0.05, 0.12, 0, (TH - 0.05) / 2, 0, wood)
    at("foot", 0.6, 0.04, 0.6, 0, 0.02, 0, wood, 0.01)
    at("runner", TW - 0.62, 0.006, 0.3, 0, TH + 0.027, 0, runner_m)
    for k_ in (-1, 1):  # золотистая кромка дорожки
        at("runner_edge", TW - 0.616, 0.011, 0.008, 0, TH + 0.0275, k_ * 0.142, gold)
    for dx_, ch in ((-0.34, 0.12), (0.0, 0.19), (0.34, 0.14)):
        c = M @ Vector((dx_, 0, TH + 0.03))
        tables.append(tube("TABLES", "candle_plate", [c, c + Vector((0, 0, 0.008))], 0.052, 18, gold))
        tables.append(tube("TABLES", "candle", [c + Vector((0, 0, 0.008)), c + Vector((0, 0, ch - 0.004)), c + Vector((0, 0, ch))], lambda t: 0.033 - 0.004 * max(0, t - 0.9) * 10, 16, candle_m))
        tables.append(tube("TABLES", "wick", [c + Vector((0, 0, ch)), c + Vector((0.002, 0, ch + 0.016))], 0.0022, 4, black))
        fl = c + Vector((0, 0, ch + 0.03))
        flames.append(fl)
        glow_points.append(fl)
    # еловая гирлянда с огоньками вдоль стола — в духе второго фото организатора
    sp = Sprigs()
    axis_, across = (M.to_3x3() @ Vector((1, 0, 0))), (M.to_3x3() @ Vector((0, 1, 0)))
    for i in range(58):
        along = -0.52 + 1.04 * (i + rng.random()) / 58
        a = rng.choice((0, math.pi)) + rng.gauss(0, 0.75)
        d = (axis_ * math.cos(a) + across * math.sin(a) + Vector((0, 0, rng.uniform(0.02, 0.42)))).normalized()
        side = d.cross(Vector((0, 0, 1))).normalized()
        side = (side + Vector((0, 0, rng.uniform(-0.5, 0.5)))).normalized()
        o = M @ Vector((along, 0.02 * math.sin(along * 9) + rng.gauss(0, 0.02), TH + 0.034 + rng.uniform(0, 0.018)))
        ln = rng.uniform(0.11, 0.19) * (1 if abs(along) < 0.42 else 0.8)
        sp.add(o - d * ln * 0.25, d, side, ln, ln * 0.6, ln * 0.18, 2)
        if i % 4 == 0:
            glow_points.append(o + d * ln * 0.5 + Vector((0, 0, 0.02)))
    sp.build("TABLES", "garland")
    for i in range(9):  # шарики и ягоды в хвое
        along = -0.46 + 0.92 * (i + 0.5) / 9
        big = i % 3 == 1
        ball("bauble", M @ Vector((along, (-1) ** i * rng.uniform(0.035, 0.07), TH + (0.05 if big else 0.042))), 0.021 if big else 0.0095, (gold if i % 2 else mat("bauble_ivory", 0xf2e7cf)) if big else mat("bauble_red", 0x9c3234), 2 if big else 1)

    for i in range(4):
        cone(M @ Vector((-0.42 + 0.28 * i, (-1) ** i * 0.075, TH + 0.045)), 0.022, 0.05, rng.uniform(0, 6.28))

# ---------- стул (образец + расстановка для теней) ----------
# в приложении мягкая часть красится по статусу места, каркас остаётся тёмным
pad_m, frame_m = mat("pad", 0x3f4c47), mat("frame", 0x1c1d1f)


def cushion(w, h, d, r, bend):
    """Мягкая подушка: скруглённый параллелепипед, bend(x, y, z) доводит форму. Координаты приложения."""
    half = (w / 2, h / 2, d / 2)
    lines = [[-q, -q + r, 0, q - r, q] for q in half]
    q = half[0]
    lines[0] = [-q, -q + r * 0.45, -q + r, -q * 0.55, 0, q * 0.55, q - r, q - r * 0.45, q]
    verts, faces, index = [], [], {}

    def vert(p):
        key = tuple(round(c, 5) for c in p)
        if key not in index:
            core = [max(-q + r, min(q - r, c)) for c, q in zip(p, half)]
            off = Vector([a - b for a, b in zip(p, core)])
            if off.length > 1e-6:
                off = off.normalized() * r
            index[key] = len(verts)
            verts.append(P(*bend(*(b + o for b, o in zip(core, off)))))
        return index[key]

    for ax in range(3):
        u, v = [k for k in range(3) if k != ax]
        for sgn in (-1, 1):
            for i in range(len(lines[u]) - 1):
                for j in range(len(lines[v]) - 1):
                    q = []
                    for a, b in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)):
                        p = [0, 0, 0]
                        p[ax], p[u], p[v] = sgn * half[ax], lines[u][a], lines[v][b]
                        q.append(vert(p))
                    faces.append(q)
    return recalc(add("SEATS", "c", verts, faces, pad_m, True))


bow = lambda x, z, k: max(0, 1 - (x / 0.24) ** 2) * k
seat_at = lambda x, y, z: (x * (1 - 0.05 * (z + 0.23)), 0.45 + y + (0.018 * max(0, 1 - (x / 0.22) ** 2) * max(0, 1 - (z / 0.22) ** 2) if y > 0 else 0) - (0.012 * max(0, -z - 0.12) * 8 if y > 0 else 0), z - 0.01)
# спинка охватывает сидящего и чуть отклонена назад, верхние углы скруглены
back_at = lambda x, y, z: (x * (1 - 0.09 * max(0, (y - 0.08) / 0.13)), 0.745 + y - 0.028 * (x / 0.235) ** 4 * (1 if y > 0.1 else 0), 0.222 + z + 0.12 * y - 0.035 * (x / 0.235) ** 2)
pipe_m, shell_m, foot_m = mat("piping", 0x27302c), mat("shell", 0x36423d), mat("chair_foot", 0x101112)


def piping(at_, w, h, r, z, radius, per=4):
    """Кант по шву подушки: труба по скруглённому контуру."""
    pts = []
    for sx_, sy_, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for k in range(per):
            a_ = math.radians(a0 + 90 * k / (per - 1))
            pts.append((sx_ * (w / 2 - r) + r * math.cos(a_), sy_ * (h / 2 - r) + r * math.sin(a_)))
    return tube("SEATS", "c", [P(*at_(x_, y_, z)) for x_, y_ in pts], radius, 4, pipe_m, closed=True)


cp = [
    cushion(0.47, 0.085, 0.46, 0.038, seat_at),
    cushion(0.47, 0.42, 0.062, 0.03, back_at),
    # по фотографии: кант по краю спинки, гладкая панель сзади и карман для книги под ней
    piping(back_at, 0.462, 0.412, 0.05, 0.024, 0.0055),
    piping(back_at, 0.458, 0.408, 0.05, -0.024, 0.005),
    piping(lambda x, z, y: seat_at(x, y, z), 0.462, 0.45, 0.05, 0.028, 0.0045),
    grid("SEATS", "c", 6, 3, lambda u, v: P(*back_at((u - 0.5) * 0.37, 0.165 - v * 0.24, 0.0335)), shell_m),
    grid("SEATS", "c", 6, 1, lambda u, v: P(*back_at((u - 0.5) * 0.37, -0.172 + v * 0.085, 0.034 + 0.012 * v)), shell_m),
    tube("SEATS", "c", [P(*back_at((u / 4 - 0.5) * 0.37, -0.087, 0.046)) for u in range(5)], 0.0045, 4, pipe_m),
]
for x in (-0.205, 0.205):  # подпятники и планка сцепки рядов
    for z in (-0.2, 0.215):
        cp.append(tube("SEATS", "c", [P(x, 0, z), P(x, 0.022, z)], 0.018, 7, foot_m))
    cp.append(box("SEATS", "c", 0.022, 0.03, 0.07, x * 1.05, 0.33, -0.12, frame_m))
for x in (-0.205, 0.205):
    cp.append(tube("SEATS", "c", [P(x, 0.42, -0.19), P(x, 0, -0.2)], 0.013, 6, frame_m))
    cp.append(tube("SEATS", "c", [P(x, 0.66, 0.2), P(x, 0.56, 0.196), P(x, 0.46, 0.188), P(x, 0.36, 0.188), P(x, 0, 0.215)], 0.013, 6, frame_m))
    cp.append(tube("SEATS", "c", [P(x, 0.13, -0.197), P(x, 0.13, 0.205)], 0.009, 5, frame_m))
for z in (-0.19, 0.19):  # рама под сиденьем
    cp.append(tube("SEATS", "c", [P(-0.205, 0.4, z), P(0.205, 0.4, z)], 0.011, 5, frame_m))
chair = join(cp, "chair")
SHADE = dict(frame=0.12, piping=0.5, shell=0.78, chair_foot=0.05)
tint = chair.data.color_attributes.new("bake", "FLOAT_COLOR", "CORNER")
for p in chair.data.polygons:
    for i in p.loop_indices:
        k = SHADE.get(chair.data.materials[p.material_index].name.split(".")[0], 1)
        tint.data[i].color = (k, k, k, 1)
seats = []


# --- прибор: тарелки, салфетка в золотом кольце, вилка, нож, бокал. Образец, приложение расставляет его само ---
def lathe(name, profile, material, seg=20, at_=(0, 0)):
    """Тело вращения: (радиус, высота над столом)."""
    vs = [P(at_[0] + r_ * math.cos(2 * math.pi * k / seg), y, at_[1] + r_ * math.sin(2 * math.pi * k / seg)) for r_, y in profile for k in range(seg)]
    fs = [(i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k) for i in range(len(profile) - 1) for k in range(seg)]
    return recalc(add("TABLES", name, vs, fs, material, True))


plate_m, rim_m, napkin_m, brass = mat("plate", 0xfaf6ec), mat("plate_rim", 0xcda35c), mat("napkin", 0x5d7f6a), mat("brass", 0xc79a4e)
bit = lambda w, h, d, x, y, z, m, bev=0.0: sp_.append(box("TABLES", "bit", w, h, d, x, y, z, m, bev))
sp_ = [
    lathe("plate", [(0.112, 0.013), (0.106, 0.0145), (0.074, 0.006), (0.0005, 0.005)], plate_m, 36),
    lathe("plate_rim", [(0.1145, 0.0125), (0.1135, 0.0148), (0.109, 0.0152)], rim_m, 36),
    lathe("plate2", [(0.076, 0.012), (0.08, 0.019), (0.074, 0.0205), (0.05, 0.0125), (0.0005, 0.0115)], plate_m, 30),
    lathe("plate2_rim", [(0.0805, 0.0185), (0.0785, 0.0215), (0.0755, 0.021)], rim_m, 30),
]
sp_.append(grid("TABLES", "napkin", 12, 8, lambda u, v: P((u - 0.5) * (0.034 + 0.05 * abs(2 * v - 1) ** 1.3), 0.026 + 0.007 * math.sin(math.pi * u) + 0.0025 * math.cos(u * math.pi * 6), (v - 0.5) * 0.165), napkin_m))
sp_.append(tube("TABLES", "ring", [P(0.021 * math.cos(a), 0.031 + 0.011 * math.sin(a), 0) for a in (2 * math.pi * k / 12 for k in range(12))], 0.0035, 5, brass, closed=True))
fx = -0.138
bit(0.008, 0.003, 0.11, fx, 0.003, 0.045, brass, 0.001)
bit(0.021, 0.003, 0.026, fx, 0.0035, -0.02, brass, 0.001)
for k in (-1.5, -0.5, 0.5, 1.5):
    bit(0.003, 0.0025, 0.042, fx + k * 0.0055, 0.004, -0.052, brass)
bit(0.009, 0.004, 0.09, -fx, 0.003, 0.055, brass, 0.001)
bit(0.017, 0.002, 0.11, -fx, 0.003, -0.043, brass, 0.0008)
setting = join(sp_, "setting")
# издалека хватает тарелки с каймой и салфетки
setting_far = join([
    lathe("plate", [(0.108, 0.013), (0.0005, 0.013)], plate_m, 14),
    lathe("rim", [(0.1145, 0.0125), (0.107, 0.0152)], rim_m, 14),
    add("TABLES", "napkin", [P(x_, 0.028, z_) for x_, z_ in ((-0.026, 0.08), (0.026, 0.08), (0.026, -0.08), (-0.026, -0.08))], [(0, 1, 2, 3)], napkin_m),
], "setting_far")
setting_far.hide_render = True
for o in (setting, setting_far):
    tint = o.data.color_attributes.new("bake", "FLOAT_COLOR", "CORNER")
    for p in o.data.polygons:
        c = o.data.materials[p.material_index].node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value
        for i in p.loop_indices:
            tint.data[i].color = c
glass_m = mat("glass", 0xf4f6f2)
goblet = lathe("glass", [(0.0005, 0.002), (0.031, 0.0015), (0.03, 0.004), (0.0045, 0.009), (0.0038, 0.075), (0.012, 0.083), (0.031, 0.108), (0.0345, 0.135), (0.0305, 0.178), (0.0292, 0.178), (0.033, 0.135), (0.0295, 0.11), (0.008, 0.087)], glass_m, 26, (0.112, -0.128))
goblet.name = goblet.data.name = "glass"
laid = []
for q in L["settings"]:
    o = bpy.data.objects.new("laid", setting.data)
    o.matrix_world = Matrix.Translation(P(q["x"], TH + 0.026, q["z"])) @ Matrix.Rotation(q["yaw"], 4, "Z")
    COL["TABLES"].objects.link(o)
    laid.append(o)
setting.hide_render = goblet.hide_render = True
for x_, z_, yaw_ in ((qx + 0.2, qz - 0.62, math.pi + 0.15), (qx - 0.42, qz - 0.66, math.pi - 0.2)):  # два стула у стола на сцене
    o = chair.copy()
    o.data = chair.data.copy()
    o.matrix_world = Matrix.Translation(P(x_, low, z_)) @ Matrix.Rotation(yaw_, 4, "Z")
    COL["STAGE"].objects.link(o)
    o.data.color_attributes.remove(o.data.color_attributes["bake"])
    props.append(o)
for s in L["seats"]:
    o = bpy.data.objects.new(s["id"], chair.data)
    o.matrix_world = Matrix.Translation(P(s["x"], 0, s["z"])) @ Matrix.Rotation(s["yaw"], 4, "Z")
    COL["SEATS"].objects.link(o)
    seats.append(o)
    c = bpy.data.objects.new(f"hit_{s['id']}", None)
    c.empty_display_type, c.empty_display_size = "CUBE", 0.3
    c.matrix_world = Matrix.Translation(P(s["x"], 0.6, s["z"])) @ Matrix.Rotation(s["yaw"], 4, "Z")
    COL["COLLIDERS"].objects.link(c)
chair.hide_render = True

# ---------- свет ----------


def light(kind, name, p, energy, color, target=None, **kw):
    d = bpy.data.lights.new(name, kind)
    d.energy, d.color = energy, lin(color)[:3]
    for k, v in kw.items():
        setattr(d, k, v)
    o = bpy.data.objects.new(name, d)
    o.location = p
    if target is not None:
        o.rotation_euler = (Vector(target) - Vector(p)).to_track_quat("-Z", "Y").to_euler()
    COL["LIGHTING"].objects.link(o)
    return o


for x, z in panels:
    light("AREA", "panel_light", P(x, H - 0.04, z), 54, 0xffecd4, P(x, 0, z), shape="RECTANGLE", size=1.1, size_y=0.55)
for s in (-1, 1):
    light("SPOT", "stage_spot", P(cx + s * 2.2, H - 0.75, front + 2.4), 330, 0xffdcab, P(cx, sh + 1.0, cz), spot_size=1.0, spot_blend=0.9, shadow_soft_size=0.2)
for i in range(7):  # общий свет нитей огоньков
    light("POINT", "strand", P(cx + (i - 3) * 1.0, sh + 1.3, back + 0.62), 13, 0xffb867, shadow_soft_size=0.3)
for i in range(3):
    light("POINT", "canopy_glow", P(cx + (i - 1) * 2.3, H - 0.42, back + 1.6), 15, 0xffc27a, shadow_soft_size=0.3)
for x, z in room_lights:  # тёплый свет внутри комнат
    light("AREA", "room_light", P(x, H - 0.05, z), 62 if x < 5 else 40, 0xffd9a8, P(x, 0, z), size=0.7)
for i, f in enumerate(flames):
    light("POINT", f"candle_{i}", f + Vector((0, 0, 0.05)), 1.1, 0xffb35c, shadow_soft_size=0.1)
for tx, tz, k in CONFIG["trees"]:
    light("POINT", "tree_glow", P(cx + tx, sh + 0.5 * k, back + tz + 0.42 * k), 7, 0xffc478, shadow_soft_size=0.35)
scene.world = bpy.data.worlds.new("w")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.004, 0.006, 0.005, 1)


def light_cloud(name, points):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in points], [], [])
    o = bpy.data.objects.new(name, me)
    COL["LIGHTING"].objects.link(o)
    return o


lights_obj, canopy_lights = light_cloud("LIGHTS", glow_points), light_cloud("LIGHTS_TOP", glow_canopy + wall_lights)

def clashes(objs):
    """Грани разных предметов в одной плоскости рябят на экране. Проверяем те, что параллельны осям, и называем виновников."""
    seen, bad = {}, {}
    for o in objs:
        mw = o.matrix_world
        r3 = mw.to_3x3()
        for f in o.data.polygons:
            nrm = r3 @ f.normal
            ax = max(range(3), key=lambda q: abs(nrm[q]))
            if abs(nrm[ax]) < 0.9995 or f.area < 4e-4 or len(f.vertices) != 4:
                continue
            pts = [mw @ o.data.vertices[i].co for i in f.vertices]
            u, v = [q for q in range(3) if q != ax]
            rect = (min(p[u] for p in pts), max(p[u] for p in pts), min(p[v] for p in pts), max(p[v] for p in pts))
            plane_ = round(pts[0][ax] / 0.0015)
            for near in (plane_ - 1, plane_, plane_ + 1):
                for other, q in seen.get((ax, nrm[ax] > 0, near), ()):
                    w_, h_ = min(rect[1], q[1]) - max(rect[0], q[0]), min(rect[3], q[3]) - max(rect[2], q[2])
                    if other is not o and w_ > 0.004 and h_ > 0.004:
                        k = tuple(sorted((other.name.split(".")[0], o.name.split(".")[0])))
                        bad[k] = max(bad.get(k, 0), w_ * h_)
            seen.setdefault((ax, nrm[ax] > 0, plane_), []).append((o, rect))
    for k, a in sorted(bad.items(), key=lambda q: -q[1]):
        log(f"совпали плоскости: {k[0]} и {k[1]}, {a * 1e4:.0f} см²")


clashes(room + stage + inner + tables + decor + props + room_props + top)
if "--check" in sys.argv:
    sys.exit()

# ---------- запекание ----------
for o in acrylic + [goblet]:
    o.hide_render = True  # стекло рисует приложение, в свете оно не участвует
def pick(*names):
    """Забрать из мелочей предметы по имени: у них в приложении свой материал."""
    res = [o for o in decor + props if o.name.split(".")[0] in names]
    for q in (decor, props):
        q[:] = [o for o in q if o not in res]
    return res


def lengthwise(objs):
    """Развёртка деревянных деталей в метрах: рисунок дерева идёт вдоль доски."""
    for o in objs:
        while o.data.uv_layers:
            o.data.uv_layers.remove(o.data.uv_layers[0])
        layer = o.data.uv_layers.new(name="grain")
        size = [max(v.co[q] for v in o.data.vertices) - min(v.co[q] for v in o.data.vertices) for q in range(3)]
        long = size.index(max(size))
        off = rng.random(), rng.random()
        for f in o.data.polygons:
            ax = max(range(3), key=lambda q: abs(f.normal[q]))
            cross = [q for q in range(3) if q != long and q != ax] or [q for q in range(3) if q != long]
            for l in f.loop_indices:
                c = o.data.vertices[o.data.loops[l].vertex_index].co
                layer.data[l].uv = (c[cross[0]] / 0.5 + off[0], c[long] / 1.4 + off[1])
    return objs


SPECIAL = [
    join(pick("curtain", "swag", "wing", "over", "veil"), "CLOTH"),
    join(pick("snow"), "SNOW"),
    join(lengthwise(pick("cross_v", "cross_h", "manger_x", "manger_slat", "manger_end", "side_table", "side_apron", "side_leg")), "WOOD"),
    join(pick("crown", "crown_ring", "crown_ball", "tassel", "pedal"), "GOLD"),
]
ROOM, STG, INNER, TBL, DEC, TOP = join(room, "ROOM"), join(stage, "STAGE"), join(inner, "INNER"), join(tables, "TABLES"), join(decor + props + room_props, "DECOR"), join(top, "TOP")
WALLFOL = wall_sprigs.build("LIGHTING", "FOLIAGE_TOP")
foliage.remove(WALLFOL)
FOL, ACR = join(foliage, "FOLIAGE"), join(acrylic, "GLASS_LECTERN")
FLOOR = join([floor], "FLOOR")
log(f"геометрия: комната {len(ROOM.data.polygons)}, столы {len(TBL.data.polygons)}, декор {len(DEC.data.polygons)}, потолок {len(TOP.data.polygons)}, стул {len(chair.data.polygons)}")


def unwrap(o, margin):
    while o.data.uv_layers:
        o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.uv_layers.new(name="bake")
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=margin, area_weight=0.6)
    bpy.ops.object.mode_set(mode="OBJECT")


EXPOSURE = 1.0


def tonemap(rgb):
    """Мягкое сжатие ярких мест: в 8-битной текстуре свет свечей не выбивается в белое."""
    x = np.maximum(rgb * EXPOSURE, 0)
    knee = 0.6
    return np.where(x > knee, knee + (1 - knee) * (1 - np.exp(-(x - knee) / (1 - knee))), x)


def denoise(px, size, light_only=False):
    """Билатеральный фильтр 5×5: зерно запекания уходит, края остаются. Чистый свет без рисунка сглаживаем сильнее."""
    a = px.reshape(size, size, 4)[..., :3]
    if light_only:  # одиночные чёрные и белые точки
        a = np.median(np.stack([np.roll(a, (dy, dx), (0, 1)) for dy in (-1, 0, 1) for dx in (-1, 0, 1)]), 0)
    for gap in (1, 2, 4) if light_only else ():
        a = bilateral(a, gap, 0.5)
    return bilateral(a, 1, 0.09)


def bilateral(a, gap, k):
    lum = np.log(a.mean(-1) + 0.02)
    acc, wsum = np.zeros_like(a), np.zeros((*a.shape[:2], 1), a.dtype)
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            s = np.roll(a, (dy * gap, dx * gap), (0, 1))
            w = np.exp(-(dx * dx + dy * dy) / 4 - ((np.roll(lum, (dy * gap, dx * gap), (0, 1)) - lum) / k) ** 2)[..., None]
            acc += s * w
            wsum += w
    return acc / wsum


def baked_material(name, image=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    # стены видны только изнутри; листья, ткань и балдахин — тонкие, их видно с обеих сторон
    m.use_backface_culling = not name.startswith(("DECOR", "TOP", "DETAILS", "FOLIAGE", "CLOTH", "SNOW", "WOOD", "GOLD"))
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = 1
    if image:
        n = m.node_tree.nodes.new("ShaderNodeTexImage")
        n.image = image
        m.node_tree.links.new(n.outputs["Color"], b.inputs["Base Color"])
    else:
        n = m.node_tree.nodes.new("ShaderNodeVertexColor")
        n.layer_name = "bake"
        m.node_tree.links.new(n.outputs["Color"], b.inputs["Base Color"])
    return m


scene.cycles.samples = SAMPLES
scene.render.bake.margin = 6


def select(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


final = {}  # имя объекта → материал для выгрузки


def bake_light(target):
    """Только свет, без цвета поверхности: цвет накладывает приложение из чёткой плитки."""
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, target=target)


def bake_texture(o, size, light_only=False, rays=1.0):
    """rays — доля лучей: на крупной картинке соседних точек больше, шум убирает сглаживание."""
    scene.cycles.samples = max(8, int(SAMPLES * rays))
    img = bpy.data.images.new(o.name + "_raw", size, size, float_buffer=True, alpha=False)
    img.colorspace_settings.name = "Linear Rec.709"
    for m in o.data.materials:
        n = m.node_tree.nodes.new("ShaderNodeTexImage")
        n.image = img
        m.node_tree.nodes.active = n
    select(o)
    if light_only:
        bake_light("IMAGE_TEXTURES")
    else:
        bpy.ops.object.bake(type="COMBINED", pass_filter={"EMIT", "DIRECT", "INDIRECT", "DIFFUSE", "TRANSMISSION"})
    px = np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(px)
    rgb = tonemap(denoise(px, size, light_only))
    srgb = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * np.power(np.maximum(rgb, 1e-8), 1 / 2.4) - 0.055)
    out = bpy.data.images.new(o.name + "_bake", size, size, alpha=False)
    full = np.ones((size, size, 4), np.float32)
    full[..., :3] = np.clip(srgb, 0, 1)
    out.pixels.foreach_set(full.ravel())
    out.file_format = "PNG"
    out.pack()
    final[o.name] = baked_material(o.name + "_baked", out)
    log(f"{o.name}: запечено, средняя яркость {full[..., :3].mean():.2f}")


unwrap(ROOM, 0.002)
unwrap(TBL, 0.002)
unwrap(INNER, 0.003)
unwrap(STG, 0.003)
bake_texture(FLOOR, BIG, True, 0.6)
bake_texture(STG, BIG, rays=0.75)
bake_texture(ROOM, BIG)
bake_texture(INNER, BIG * 3 // 4)
bake_texture(TBL, BIG)
unwrap(TOP, 0.002)
bake_texture(TOP, BIG * 3 // 4, rays=0.75)
scene.cycles.samples = SAMPLES



def calm(o, buf, passes):
    """Цвет запекается для каждого угла грани отдельно, с зерном: ткань и снег выглядят лоскутными.
    Углы одной точки на гладком месте приводим к общему цвету, затем passes раз сглаживаем с соседями."""
    me = o.data
    co = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", co)
    vert = np.empty(len(me.loops), np.int64)
    me.loops.foreach_get("vertex_index", vert)
    nrm = np.empty(len(me.polygons) * 3, np.float32)
    me.polygons.foreach_get("normal", nrm)
    count = np.empty(len(me.polygons), np.int64)
    me.polygons.foreach_get("loop_total", count)
    face = np.repeat(np.arange(len(me.polygons)), count)
    n = nrm.reshape(-1, 3)[face]
    # группа — точка пространства и направление грани с шагом около 50°
    place_ = np.round(co.reshape(-1, 3)[vert] / 2e-4).astype(np.int64)
    ax = np.abs(n).argmax(1)
    side = ax * 2 + (n[np.arange(len(n)), ax] > 0)
    keys = np.column_stack([place_, side if passes == 0 else np.zeros(len(n), np.int64)])
    _, group = np.unique(keys, axis=0, return_inverse=True)
    group = group.ravel()
    size = np.bincount(group)
    mean = lambda c: np.stack([np.bincount(group, c[:, q]) / size for q in range(3)], 1)[group]
    c = mean(buf[:, :3])
    start = np.concatenate([[0], np.cumsum(count)[:-1]])
    for _ in range(passes):
        avg = np.add.reduceat(c, start, axis=0) / count[:, None]
        c = mean(avg[face])
    buf[:, :3] = c


def bake_vertices(o, light_only=False, passes=0):
    """Мелкие детали — цветом по вершинам, без текстуры."""
    at = o.data.color_attributes["bake"]
    scene.cycles.samples = SAMPLES if QUICK else 256  # вершин мало, а шум на них заметнее
    select(o)
    if light_only:
        bake_light("VERTEX_COLORS")
    else:
        bpy.ops.object.bake(type="COMBINED", pass_filter={"EMIT", "DIRECT", "INDIRECT", "DIFFUSE", "TRANSMISSION"}, target="VERTEX_COLORS")
    buf = np.empty(len(at.data) * 4, np.float32)
    at.data.foreach_get("color", buf)
    buf = buf.reshape(-1, 4)
    if light_only:
        buf[:, :3] = np.maximum(buf[:, :3], np.array([0.3, 0.25, 0.19]))  # изнанка веток не проваливается в черноту
    else:
        calm(o, buf, passes)
    buf[:, :3], buf[:, 3] = tonemap(buf[:, :3]), 1
    at.data.foreach_set("color", buf.ravel())
    scene.cycles.samples = SAMPLES
    final[o.name] = baked_material(o.name + "_baked")
    log(f"{o.name}: запечено")


for o, only, passes in ((DEC, False, 0), *((q, False, {"CLOTH": 2, "SNOW": 3}.get(q.name, 0)) for q in SPECIAL), (FOL, True, 0), (WALLFOL, True, 0)):
    o.data.color_attributes.active_color = o.data.color_attributes.new("bake", "FLOAT_COLOR", "POINT" if only else "CORNER")
    bake_vertices(o, only, passes)

# ---------- картинки ----------


def camera(name, p, target, lens):
    c = bpy.data.objects.new(name, bpy.data.cameras.new(name))
    c.location = p
    c.rotation_euler = (Vector(target) - Vector(p)).to_track_quat("-Z", "Y").to_euler()
    c.data.lens = lens
    COL["CAMERAS"].objects.link(c)
    return c


def render(cam, path, w, h, samples):
    if NO_PICTURES:
        return
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = (w // 3, h // 3) if QUICK else (w, h)
    scene.cycles.samples = 24 if QUICK else samples
    s = scene.render.image_settings
    s.file_format, s.quality = "WEBP", 82
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    log(f"кадр {os.path.basename(path)}")


# огоньки видны в кадре как маленькие светящиеся шарики
bm = bmesh.new()
for p in glow_points + glow_canopy + wall_lights:
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.011, matrix=Matrix.Translation(p))
me = bpy.data.meshes.new("bulbs")
bm.to_mesh(me)
bm.free()
me.materials.append(mat("bulb", 0xffcf87, emit=14))
bulbs = bpy.data.objects.new("bulbs", me)
COL["LIGHTING"].objects.link(bulbs)

# запекание закончено: на картинках ветки прозрачны и для камеры
for l_ in list(_any.inputs[1].links):
    _nt.links.remove(l_)
_any.inputs[1].default_value = 1

hero = camera("hero", P(0.2, 1.74, 1.95), P(0, 1.2, back), 29)
hero.data.dof.use_dof = True
hero.data.dof.focus_distance = 1.95 - back - 1.2
hero.data.dof.aperture_fstop = 1.1  # свечи на переднем плане уходят в мягкое боке
render(hero, os.path.join(ROOT, "public", "hall.webp"), 1080, 1080, 160)
cut = camera("preview", P(0, 19.5, 16.5), P(0, 0, 0.3), 36)
TOP.visible_camera = WALLFOL.visible_camera = canopy_lights.visible_camera = False
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.0052, 0.0086, 0.0065, 1)
render(cut, os.path.join(OUT, "venue-preview.webp"), 1200, 1000, 96)

# ---------- здание и двор ----------
for o in bpy.data.objects:  # зал и его свет больше не нужны в кадре
    o.hide_render = True
B = CONFIG["building"]
bw, bl, bz, eav, rise = B["w"] / 2, B["l"], B["front"], B["eaves"], B["rise"]
plaster, red, iron = mat("plaster", 0xefe8d6), mat("plinth_red", 0xb23a2c), mat("iron", 0x2a201d)
solid_ext, thin_ext = [], []
# силуэт фронтона по фотографии: (доля полуширины от края, доля подъёма)
def shoulder(t):
    """Круглая дуга ската, t: 0 у карниза, 1 у конька."""
    return 0.84 * (1 - (1 - t) ** 2.1) ** 0.6


GABLE = [(0, 0), (0.012, 0.13)] + [(t, shoulder(t)) for t in (0.04, 0.08, 0.14, 0.22, 0.32, 0.44, 0.56, 0.68, 0.78)] + [(0.84, 0.86), (0.89, 0.905), (0.925, 0.96), (0.96, 0.99), (1, 1)]
half = [(-bw + a * bw, eav + q * rise) for a, q in GABLE]
profile = half + [(-x, y) for x, y in half[-2::-1]]


def curve(x):
    """Крыша: та же дуга, но чуть ниже фронтона — он закрывает её торец."""
    t = max(0.0, 1 - abs(x) / bw)
    return eav + rise * shoulder(t) - 0.32 * min(1, t / 0.05)


def gable(z, th, name):
    n = len(profile)
    v = [P(-bw, 0, z), P(bw, 0, z)] + [P(x, y, z) for x, y in profile[::-1]]
    v += [P(q.x, q.z, -q.y - th) for q in [Vector(k) for k in v]]
    m = n + 2
    solid_ext.append(recalc(add("EXTERIOR", name, v, [tuple(range(m)), tuple(range(2 * m - 1, m - 1, -1))] + [(i, (i + 1) % m, m + (i + 1) % m, m + i) for i in range(m)], plaster)))
    cap = [P(x, y + 0.03, zz) for x, y in profile for zz in (z + 0.07, z - th - 0.07)]
    o = add("ROOF", "cap", cap, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(n - 1)], red)
    thin_ext.append(o)


gable(bz, 0.3, "gable_front")
gable(bz - bl, 0.3, "gable_back")
for s in (-1, 1):
    solid_ext.append(recalc(add("WALLS", "side", [P(s * (bw - 0.02), 0, bz - 0.1), P(s * (bw - 0.02), 0, bz - bl), P(s * (bw - 0.02), eav, bz - bl), P(s * (bw - 0.02), eav, bz - 0.1)], [(0, 1, 2, 3) if s > 0 else (3, 2, 1, 0)], plaster)))
    solid_ext.append(box("WALLS", "plinth", 0.1, 0.55, bl, s * (bw + 0.03), 0.275, bz - bl / 2, red))
    thin_ext.append(tube("ROOF", "gutter", [P(s * (bw + 0.3), eav - 0.12, bz - 0.35), P(s * (bw + 0.3), eav - 0.12, bz - bl + 0.3)], 0.055, 6, plaster))
    thin_ext.append(tube("ROOF", "downpipe", [P(s * (bw + 0.28), eav - 0.14, bz - 0.5), P(s * (bw + 0.07), eav - 0.4, bz - 0.5), P(s * (bw + 0.07), 0.1, bz - 0.5)], 0.045, 6, plaster))
solid_ext.append(box("WALLS", "plinth_front", 2 * bw + 0.12, 0.55, 0.1, 0, 0.275, bz + 0.03, red))

# металлочерепица: волна поперёк ската и ступень через каждые 35 см
roof_m = mat("roof", 0xb8201c, rough=0.9)
nt = roof_m.node_tree
uvn, sep, wave, step_, mx_, hue = nt.nodes.new("ShaderNodeUVMap"), nt.nodes.new("ShaderNodeSeparateXYZ"), nt.nodes.new("ShaderNodeMath"), nt.nodes.new("ShaderNodeMath"), nt.nodes.new("ShaderNodeMath"), nt.nodes.new("ShaderNodeVectorMath")
uvn.uv_map = "tiles"
wave.operation, step_.operation, mx_.operation, hue.operation = "SINE", "FRACT", "MULTIPLY_ADD", "SCALE"
nt.links.new(uvn.outputs[0], sep.inputs[0])
nt.links.new(sep.outputs[0], wave.inputs[0])
nt.links.new(sep.outputs[1], step_.inputs[0])
sh_ = nt.nodes.new("ShaderNodeMapRange")  # тень под кромкой листа
sh_.inputs["From Max"].default_value, sh_.inputs["To Min"].default_value, sh_.inputs["To Max"].default_value = 0.35, 0.55, 1.0
nt.links.new(step_.outputs[0], sh_.inputs[0])
mx_.inputs[1].default_value, mx_.inputs[2].default_value = 0.2, 0.85
nt.links.new(wave.outputs[0], mx_.inputs[0])
both = nt.nodes.new("ShaderNodeMath")
both.operation = "MULTIPLY"
nt.links.new(mx_.outputs[0], both.inputs[0])
nt.links.new(sh_.outputs[0], both.inputs[1])
hue.inputs[0].default_value = lin(0xc4241f)[:3]
nt.links.new(both.outputs[0], hue.inputs["Scale"])
nt.links.new(hue.outputs[0], nt.nodes["Principled BSDF"].inputs["Base Color"])
NU = 48
roof = grid("ROOF", "roof", NU, 4, lambda u, v: P((u - 0.5) * 2 * (bw + 0.32), (curve((u - 0.5) * 2 * bw) if abs(u - 0.5) < 0.499 else eav - 0.1), bz - 0.28 - v * (bl - 0.56)), roof_m)
arc = [0.0]
for i in range(NU):
    arc.append(arc[-1] + (roof.data.vertices[(i + 1) * 5].co - roof.data.vertices[i * 5].co).length)
tl = roof.data.uv_layers.new(name="tiles")
for lp_ in roof.data.loops:
    i, j = divmod(lp_.vertex_index, 5)
    d = abs(arc[i] - arc[NU // 2])
    tl.data[lp_.index].uv = (j / 4 * bl / 0.19 * 2 * math.pi, -d / 0.35)
for q in roof.data.polygons:
    if q.normal.z < 0:
        q.flip()

glass, frame_e = mat("window_glow", 0xffc27c, emit=1.15), mat("window_frame", 0x2a2422)


def arch_window(z, y, w, h):
    x = bw + 0.012
    r = w / 2
    rim = [(z + r, y)] + [(z + r * math.cos(a), y + h - r + r * math.sin(a)) for a in (math.pi * i / 14 for i in range(15))] + [(z - r, y)]
    o = add("WINDOWS", "window", [P(x, yy, zz) for zz, yy in rim], [tuple(range(len(rim)))], glass)
    if o.data.polygons[0].normal.x < 0:
        o.data.polygons[0].flip()
    thin_ext.append(o)
    thin_ext.append(tube("WINDOWS", "frame", [P(x + 0.02, yy, zz) for zz, yy in rim], 0.035, 4, frame_e, closed=True))
    for k in (-1, 0, 1):
        zz = z + k * w / 4
        thin_ext.append(tube("WINDOWS", "bar", [P(x + 0.02, y, zz), P(x + 0.02, y + h - r + math.sqrt(r * r - (k * w / 4) ** 2), zz)], 0.016, 4, frame_e))
    for yy in (y + h * 0.3, y + h - r):
        thin_ext.append(tube("WINDOWS", "bar", [P(x + 0.02, yy, z - r), P(x + 0.02, yy, z + r)], 0.018, 4, frame_e))


for i in range(5):
    zc = bz - 4.2 - i * 2.35
    arch_window(zc, 0.9, 1.7, 1.95)
    light("AREA", "window_spill", P(bw + 0.15, 1.8, zc), 16, 0xffbe78, P(bw + 3, 0, zc), size=1.3)
# вход с красным козырьком
dz = bz - bl + 5.2
solid_ext.append(box("DOORS", "door", 0.1, 2.4, 1.5, bw + 0.03, 1.35, dz, mat("door", 0x6d2a20), 0.02))
solid_ext.append(box("DOORS", "porch", 1.7, 0.16, 2.4, bw + 0.85, 0.08, dz, mat("stone", 0xb9a08c)))
canopy_e = grid("DOORS", "awning", 14, 3, lambda u, v: P(bw + v * 1.35, 2.75 + 0.62 * math.sin(u * math.pi) - 0.1 * v, dz + (u - 0.5) * 2.5), red)
thin_ext.append(canopy_e)
for s in (-1, 1):
    thin_ext.append(tube("DOORS", "post", [P(bw + 1.3, 0, dz + s * 1.2), P(bw + 1.3, 2.7, dz + s * 1.2)], 0.035, 6, iron))
# крест от пристройки до самого верха фронтона (фото 22.12.2026)
wood_x = mat("cross_wood", 0x3b2a26)
thin_ext += [box("EXTERIOR", "cross", 0.24, 4.2, 0.12, 0, eav + rise - 1.95, bz + 0.12, wood_x), box("EXTERIOR", "cross", 1.75, 0.22, 0.12, 0, eav + rise - 1.35, bz + 0.13, wood_x)]

# пристройка перед фронтоном: белые стены, кирпичный цоколь, бордовая вальмовая крыша; одно окно со скошенным низом
AX0, AX1, AD, AH = -7.6, 2.7, 2.3, 2.75
tile_m, brick_m = mat("roof_annex", 0x5e2a30, 0.8), mat("brick", 0x6b2f28)
nt = brick_m.node_tree
br, tc = nt.nodes.new("ShaderNodeTexBrick"), nt.nodes.new("ShaderNodeTexCoord")
br.inputs["Scale"].default_value, br.inputs["Brick Width"].default_value, br.inputs["Row Height"].default_value, br.inputs["Mortar Size"].default_value = 1, 0.26, 0.08, 0.008
for k, h_ in (("Color1", 0x74342b), ("Color2", 0x5b2722), ("Mortar", 0x3a1f1c)):
    br.inputs[k].default_value = lin(h_)
rot = nt.nodes.new("ShaderNodeMapping")
rot.inputs["Rotation"].default_value = (math.pi / 2, 0, 0)  # ряды кирпича идут по высоте
nt.links.new(tc.outputs["Object"], rot.inputs[0])
nt.links.new(rot.outputs[0], br.inputs["Vector"])
nt.links.new(br.outputs[0], nt.nodes["Principled BSDF"].inputs["Base Color"])
acx, aw_ = (AX0 + AX1) / 2, AX1 - AX0
solid_ext.append(box("WALLS", "annex", aw_, AH, AD, acx, AH / 2, bz + AD / 2, plaster))
solid_ext.append(box("WALLS", "annex_plinth", aw_ + 0.08, 0.6, AD + 0.04, acx, 0.3, bz + AD / 2 + 0.02, brick_m))
OV, RT = 0.35, 1.35  # свес и подъём крыши
xa, xb, zf = AX0 - OV, AX1 + OV, bz + AD + OV
rv = [P(xa, AH, bz), P(xa, AH, zf), P(xb, AH, zf), P(xb, AH, bz), P(xa + 2.1, AH + RT, bz + 0.05), P(xb - 2.1, AH + RT, bz + 0.05)]
solid_ext.append(recalc(add("ROOF", "annex_roof", rv, [(0, 1, 4), (1, 2, 5, 4), (2, 3, 5), (0, 3, 2, 1), (0, 4, 5, 3)], tile_m)))
for p0, p1 in ((rv[1], rv[4]), (rv[2], rv[5]), (rv[4], rv[5])):
    thin_ext.append(tube("ROOF", "annex_ridge", [p0, p1], 0.07, 6, tile_m))
for k in range(1, 7):  # ступени черепицы
    t = k / 7
    thin_ext.append(tube("ROOF", "annex_step", [rv[1].lerp(rv[4], t), rv[2].lerp(rv[5], t)], 0.022, 4, tile_m))
thin_ext.append(tube("ROOF", "annex_gutter", [P(xa, AH - 0.03, zf + 0.03), P(xb, AH - 0.03, zf + 0.03)], 0.055, 6, plaster))
zw = bz + AD + 0.012
annex_glass = mat("window_annex", 0xffc27c, emit=0.6)
panes = [[(-6.9, 0.95), (-5.2, 0.95), (-5.2, 2.35), (-6.9, 2.35)], [(-4.5, 0.95), (-2.8, 0.95), (-2.8, 2.35), (-4.5, 2.35)], [(-2.0, 0.95), (-1.5, 0.95), (0.6, 1.75), (0.6, 2.35), (-2.0, 2.35)]]
for q in panes:
    thin_ext.append(add("WINDOWS", "annex_window", [P(x, y, zw) for x, y in q], [tuple(range(len(q)))], annex_glass))
    thin_ext.append(tube("WINDOWS", "annex_frame", [P(x, y, zw + 0.02) for x, y in q], 0.045, 4, frame_e, closed=True))
    mid = (q[0][0] + q[1][0]) / 2 if len(q) == 4 else -0.7
    thin_ext.append(tube("WINDOWS", "annex_bar", [P(mid, 0.95 if len(q) == 4 else 1.27, zw + 0.02), P(mid, 2.35, zw + 0.02)], 0.025, 4, frame_e))

# деревянная вывеска на двух белых столбах; надписи — с самой вывески
SX, SZ = 3.1, bz + 3.0
plank, letter = mat("sign_wood", 0x3a2a22, 0.8), mat("sign_text", 0xe9e2d2, emit=0.25)
for s in (-1.22, 1.22):
    thin_ext.append(tube("EXTERIOR", "sign_post", [P(SX + s, 0, SZ), P(SX + s, 2.95, SZ)], 0.075, 8, plaster))
top_board = [(-1.16, 2.05), (1.16, 2.05), (1.16, 2.72), (0, 2.92), (-1.16, 2.72)]
n5 = len(top_board)
thin_ext.append(recalc(add("EXTERIOR", "sign_board", [P(SX + x, y, SZ + d) for d in (0.04, -0.04) for x, y in top_board], [tuple(range(n5)), tuple(range(2 * n5 - 1, n5 - 1, -1))] + [(i, n5 + i, n5 + (i + 1) % n5, (i + 1) % n5) for i in range(n5)], plank)))
for y, h_ in ((1.84, 0.27), (1.5, 0.3), (1.17, 0.25)):
    thin_ext.append(box("EXTERIOR", "sign_board", 2.32, h_, 0.07, SX, y, SZ, plank))
FONT = next((f for f in ("/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf", "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf", "/Library/Fonts/Georgia Bold.ttf") if os.path.exists(f)), None)
if FONT:
    font_ = bpy.data.fonts.load(FONT)
    for txt, y, size_ in (("христианская миссия", 2.66, 0.115), ("«СПАСЕНИЕ»", 2.51, 0.135), ("ДОМ МОЛИТВЫ", 2.2, 0.255), ("ПЯТНИЦА 18:00", 1.8, 0.135), ("СУББОТА 17:00", 1.52, 0.125), ("(молодежное)", 1.4, 0.095), ("ВОСКРЕСЕНИЕ 10:00", 1.13, 0.135)):
        cu = bpy.data.curves.new("sign_text", "FONT")
        cu.body, cu.font, cu.size, cu.align_x, cu.resolution_u = txt, font_, size_, "CENTER", 2
        ob = bpy.data.objects.new("sign_text", cu)
        scene.collection.objects.link(ob)
        bpy.context.view_layer.update()
        me = bpy.data.meshes.new_from_object(ob)
        bpy.data.objects.remove(ob)
        me.transform(Matrix.Translation(P(SX, y, SZ + 0.052)) @ Matrix.Rotation(math.pi / 2, 4, "X"))
        me.materials.clear()
        me.materials.append(letter)
        ob = bpy.data.objects.new("sign_text", me)
        COL["EXTERIOR"].objects.link(ob)
        thin_ext.append(ob)

# ограда и ворота
FZ = bz + 3.6
GX0, GX1 = 7.6, 12.6


def rail(x0, z0, x1, z1, base=0.55, top_=1.5, arches=True):
    a, b = Vector((x0, z0)), Vector((x1, z1))
    ln, yaw = (b - a).length, -math.atan2(z1 - z0, x1 - x0)
    c = (a + b) / 2
    solid_ext.append(box("EXTERIOR", "fence_base", ln, base, 0.26, c.x, base / 2, c.y, plaster, yaw=yaw))
    if arches:
        solid_ext.append(box("EXTERIOR", "fence_foot", ln, 0.2, 0.32, c.x, 0.1, c.y, red, yaw=yaw))
    for y in (base + 0.1, top_ - 0.14):
        thin_ext.append(tube("EXTERIOR", "rail", [P(a.x, y, a.y), P(b.x, y, b.y)], 0.018, 4, iron))
    n = max(2, round(ln / 0.17))
    for i in range(n + 1):
        q = a.lerp(b, i / n)
        if not arches:
            thin_ext.append(tube("EXTERIOR", "picket", [P(q.x, base, q.y), P(q.x, top_ - 0.14, q.y)], 0.011, 4, iron))
            continue
        # рисунок ограды: дуга на два прута, затем три прута с навершиями, средний выше
        k = i % 5
        thin_ext.append(tube("EXTERIOR", "picket", [P(q.x, base, q.y), P(q.x, top_ + (0, 0, 0.02, 0.12, 0.02)[k], q.y)], 0.012, 4, iron))
        if k == 0 and i < n:
            w = a.lerp(b, (i + 1) / n) - q
            thin_ext.append(tube("EXTERIOR", "loop", [P(q.x + w.x * (0.5 - 0.5 * math.cos(t)), top_ + 0.09 * math.sin(t), q.y + w.y * (0.5 - 0.5 * math.cos(t))) for t in (math.pi * m / 6 for m in range(7))], 0.012, 4, iron))
        elif k > 1:
            thin_ext.append(box("EXTERIOR", "finial", 0.045, 0.035, 0.045, q.x, top_ + (0.03, 0.13, 0.03)[k - 2], q.y, iron))


rail(-10.5, FZ, 5.9, FZ)
rail(GX1 + 0.12, FZ, 21, FZ)
rail(21, FZ, 21, bz - bl + 2)
for x in (6.0, GX0, GX1):
    thin_ext.append(box("EXTERIOR", "gate_post", 0.2, 2.0, 0.2, x, 1.0, FZ, iron))
gc, gw = (GX0 + GX1) / 2, GX1 - GX0
thin_ext.append(box("EXTERIOR", "gate_plate", gw - 0.2, 0.62, 0.05, gc, 0.42, FZ, iron))
ga = lambda x: 1.65 + 0.72 * math.cos((x - gc) / gw * math.pi) ** 1.5
for off, r in ((0, 0.03), (-0.17, 0.018)):
    thin_ext.append(tube("EXTERIOR", "gate_arc", [P(gc + (t / 24 - 0.5) * (gw - 0.2), ga(gc + (t / 24 - 0.5) * (gw - 0.2) * 0.999) + off, FZ) for t in range(25)], r, 5, iron))
for i in range(27):
    x = GX0 + 0.2 + (gw - 0.4) * i / 26
    thin_ext.append(tube("EXTERIOR", "gate_bar", [P(x, 0.7, FZ), P(x, ga(x) - 0.05, FZ)], 0.03 if i in (6, 13, 20) else 0.012, 4, iron))
thin_ext += [box("EXTERIOR", "gate_cross", 0.04, 0.62, 0.03, gc, 2.68, FZ, iron), box("EXTERIOR", "gate_cross", 0.32, 0.04, 0.03, gc, 2.78, FZ, iron)]

# плитка, газон, деревья
pav = mat("pavers", 0xb99a86)
nt = pav.node_tree
br, tc = nt.nodes.new("ShaderNodeTexBrick"), nt.nodes.new("ShaderNodeTexCoord")
br.inputs["Scale"].default_value, br.inputs["Brick Width"].default_value, br.inputs["Row Height"].default_value, br.inputs["Mortar Size"].default_value = 1, 0.5, 0.25, 0.012
for k, h_ in (("Color1", 0xc9ab95), ("Color2", 0xb07f6c), ("Mortar", 0x7d6a5e)):
    br.inputs[k].default_value = lin(h_)
nt.links.new(tc.outputs["Object"], br.inputs["Vector"])
nt.links.new(br.outputs[0], nt.nodes["Principled BSDF"].inputs["Base Color"])
flat = lambda name, x0, z0, x1, z1, y, m: plane("EXTERIOR", name, [P(x0, y, z1), P(x1, y, z1), P(x1, y, z0), P(x0, y, z0)], m)
ground = [flat("yard", bw, bz - bl, 21, FZ, 0.02, pav), flat("walk", -10.5, bz, bw, FZ, 0.02, pav), flat("street", -22, FZ, 14.5, FZ + 5.9, 0.015, pav), flat("lawn", -30, -32, 40, 42, 0, mat("grass", 0x4a5f38))]
gm = MATS["grass"].node_tree
gn, gr = gm.nodes.new("ShaderNodeTexNoise"), gm.nodes.new("ShaderNodeValToRGB")
gn.inputs["Scale"].default_value, gn.inputs["Detail"].default_value = 90, 6
gr.color_ramp.elements[0].position, gr.color_ramp.elements[1].position = 0.35, 0.68
gr.color_ramp.elements[0].color, gr.color_ramp.elements[1].color = lin(0x35492a), lin(0x64784a)
gm.links.new(gn.outputs[0], gr.inputs[0])
gm.links.new(gr.outputs[0], gm.nodes["Principled BSDF"].inputs["Base Color"])
leaf = [mat("leaf_a", 0x243a26), mat("leaf_b", 0x2d4a2f)]
for x, z, h_ in ((-15, 4, 7), (-16, -6, 9), (14, -21, 11), (19.5, -20, 12.5), (6, -23, 9), (24.5, -14, 10), (25, 3, 6), (-15, -16, 10)):
    v, f, mi = [], [], []
    for i in range(3200):
        t = rng.random() ** 0.8
        rr = (1.6 if h_ > 9 else 2.6) * math.sin(math.pi * min(1, t * 0.86 + 0.1)) ** 0.7 * math.sqrt(rng.uniform(0.45, 1))
        a = rng.uniform(0, 2 * math.pi)
        c = P(x + rr * math.cos(a), 0.9 + t * h_, z + rr * math.sin(a))
        i0 = len(v)
        v += [c + Vector([rng.uniform(-0.27, 0.27) for _ in range(3)]) for _ in range(3)]
        f.append((i0, i0 + 1, i0 + 2))
        mi.append(rng.randrange(2))
    o = add("EXTERIOR", "tree_ext", v, f, leaf[0])
    o.data.materials.append(leaf[1])
    o.data.polygons.foreach_set("material_index", mi)
    thin_ext.append(o)
    thin_ext.append(tube("EXTERIOR", "trunk_ext", [P(x, 0, z), P(x, h_ * 0.7, z)], 0.14, 6, wood))

# окрестности — по спутниковому снимку Google Карт (22.12.2026): слева большой мощёный двор, справа
# соседский дом с красной крышей, позади сад с оградой и деревья. Место и размеры сняты на глаз, высоты условные.
# позади — площадка, белый бордюр, низкая ограда из прямых прутьев и сад (фото 22.12.2026)
rail(-20, bz - bl - 5, 21, bz - bl - 5, 0.2, 1.05, arches=False)
rail(21, bz - bl + 2, 21, bz - bl - 5, 0.2, 1.05, arches=False)
ground.append(flat("yard_back", -bw, bz - bl - 5, 21, bz - bl, 0.018, pav))
rail(-22, FZ, -10.5, FZ)
wall_out = [("yard_wall", 0.24, 1.9, 30, -22, -2.8), ("yard_wall", 2, 1.9, 0.24, -21, -17.8)]
for nm, w, h, d, x, z in wall_out:
    solid_ext.append(box("EXTERIOR", nm, w, h, d, x, h / 2, z, plaster))
ground.append(flat("yard_left", -22, bz - bl - 5, -bw, FZ, 0.02, pav))
# дорога перед церковью и тротуар с бордюром
asphalt = mat("asphalt", 0x4a4b4f)
ground.append(flat("road", -60, FZ + 6, 60, FZ + 12.5, 0.012, asphalt))
for z in (FZ + 5.9, FZ + 12.6):
    solid_ext.append(box("EXTERIOR", "curb", 120, 0.14, 0.16, 0, 0.07, z, mat("curb", 0xb9b6ae)))
roof_old = mat("roof_old", 0x8e2f2a)


def hut(x, z, w, d, h, rise_, windows):
    """Дом с вальмовой крышей."""
    solid_ext.append(box("EXTERIOR", "hut", w, h, d, x, h / 2, z, plaster))
    e, rg = 0.45, max(0.3, (max(w, d) - min(w, d)) / 2)
    X, Z = w / 2 + e, d / 2 + e
    ridge = [(-rg, 0), (rg, 0)] if w >= d else [(0, -rg), (0, rg)]
    v = [P(x + a, h, z + b) for a, b in ((-X, -Z), (X, -Z), (X, Z), (-X, Z))] + [P(x + a, h + rise_, z + b) for a, b in ridge]
    f = [(0, 1, 5, 4), (1, 2, 5), (2, 3, 4, 5), (3, 0, 4)] if w >= d else [(0, 1, 4), (1, 2, 5, 4), (2, 3, 5), (3, 0, 4, 5)]
    solid_ext.append(recalc(add("ROOF", "hut_roof", v, f + [(0, 3, 2, 1)], roof_old)))
    for wx, wz, along in windows:
        thin_ext.append(box("WINDOWS", "hut_window", 1.1 if along else 0.06, 1.2, 0.06 if along else 1.1, x + wx, 1.7, z + wz, glass))


hut(31, -5, 9.5, 11, 3.1, 2.5, [(-4.76, -2.4, False), (-4.76, 2.2, False), (-2, 5.51, True), (2, 5.51, True)])
solid_ext.append(box("EXTERIOR", "chimney", 0.6, 1.7, 0.6, 32.4, 5.4, -6, plaster))

# вечер: холодное небо, тёплые окна и подсветка
light("SUN", "dusk", P(0, 30, 30), 1.1, 0xb9cbe6, P(-9, 0, -4), angle=0.35)
light("SPOT", "gable_light", P(1.8, 5.0, bz + 5.5), 420, 0xffdcae, P(0, 5.4, bz), spot_size=2.2, spot_blend=1, shadow_soft_size=0.3)
light("POINT", "gate_lamp", P(gc, 3.6, FZ + 2.2), 170, 0xffcf96, shadow_soft_size=0.25)
light("POINT", "door_lamp", P(bw + 0.9, 2.55, dz), 90, 0xffc98a, shadow_soft_size=0.2)
bg = scene.world.node_tree.nodes["Background"]
wn = scene.world.node_tree
sky_c, sky_s, sky_r = wn.nodes.new("ShaderNodeTexCoord"), wn.nodes.new("ShaderNodeSeparateXYZ"), wn.nodes.new("ShaderNodeValToRGB")
wn.links.new(sky_c.outputs["Generated"], sky_s.inputs[0])
wn.links.new(sky_s.outputs[2], sky_r.inputs[0])
SKY = [(0.0, 0xc79a86), (0.07, 0xa98d92), (0.2, 0x66789a), (0.5, 0x2f4469), (1.0, 0x1a2947)]  # те же цвета — в hall-scene.ts
sky_r.color_ramp.elements[0].color, sky_r.color_ramp.elements[1].color = lin(SKY[0][1]), lin(SKY[-1][1])
for pos_, col_ in SKY[1:-1]:
    sky_r.color_ramp.elements.new(pos_).color = lin(col_)
wn.links.new(sky_r.outputs[0], bg.inputs[0])
bg.inputs[1].default_value = 0.85
EXT, ROOF, IRON = join(solid_ext + ground, "BUILDING"), join([roof], "ROOF"), join(thin_ext, "DETAILS")
render(camera("facade", P(20.5, 3.0, 27), P(6.2, 3.0, 0), 34), os.path.join(OUT, "venue-facade.webp"), 1200, 900, 96)

# ---------- выгрузка ----------
bpy.data.objects.remove(bulbs)
for o in bpy.data.objects:
    o.hide_render = False
chair.hide_render = setting.hide_render = setting_far.hide_render = True
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "venue.blend"), compress=True)
final["chair"], final["setting"], final["setting_far"] = (baked_material(n + "_tint") for n in ("chair", "setting", "setting_far"))
final["glass"] = final["GLASS_LECTERN"] = mat("clear", 0xffffff)
for name, m in final.items():
    o = bpy.data.objects[name]
    o.data.materials.clear()
    o.data.materials.append(m)
    o.data.polygons.foreach_set("material_index", [0] * len(o.data.polygons))
FLOOR["layout"] = L["hash"]
os.makedirs(os.path.join(ROOT, "public", "models"), exist_ok=True)


def export(name, objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    path = os.path.join(ROOT, "public", "models", name)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_apply=True, export_extras=True, export_image_format="WEBP", export_image_quality=84, export_normals=False,
                              export_vertex_color="MATERIAL", export_animations=False, export_cameras=False, export_lights=False, use_mesh_vertices=True)
    log(f"{name}: {os.path.getsize(path) / 1e6:.2f} МБ до сжатия")


export("venue.glb", (FLOOR, ROOM, STG, INNER, TBL, DEC, *SPECIAL, FOL, WALLFOL, TOP, ACR, chair, setting, setting_far, goblet, lights_obj, canopy_lights))
