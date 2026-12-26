"""Общие заготовки для моделей зала и коридора: материалы, простые тела, свет, запекание."""
import math, os, sys, time
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
QUICK = "--quick" in sys.argv  # быстрая проверка: мало лучей, маленькие текстуры
SAMPLES = 24 if QUICK else int(os.environ.get("BAKE_RAYS", 96))  # BAKE_RAYS=32 — втрое быстрее, но чуть больше шума
BIG = 768 if QUICK else 2048  # пол и столы видны вплотную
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
    COL["DECOR"].objects.link(o)
    if to is not None:
        to.append(o)
    return o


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
WHITE = [1.0, 1.0, 1.0]  # баланс белого, как у камеры: сцена правит список под свой свет


def tonemap(rgb):
    """Мягкое сжатие ярких мест: в 8-битной текстуре свет свечей не выбивается в белое."""
    x = np.maximum(rgb * EXPOSURE * np.array(WHITE, np.float32), 0)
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


# Полный расчёт идёт часами. BAKE_CACHE=/папка — складывать туда готовое и после обрыва продолжать с того же места.
# Папка годится только для той же самой сборки: поменялась модель — берите новую.
CACHE = os.environ.get("BAKE_CACHE")


def cached(name, make):
    if not CACHE:
        return make()
    path = os.path.join(CACHE, f"{name}.npy")
    if os.path.exists(path):
        return np.load(path)
    buf = make()
    os.makedirs(CACHE, exist_ok=True)
    np.save(path + ".part.npy", buf)
    os.replace(path + ".part.npy", path)
    return buf


def spread(px, size):
    """Пустые места развёртки и середина проёмов в запечённой картинке чёрные: издали чернота протекает на края стен.
    Закрашиваем их цветом ближайших точек: картинка уменьшается вдвое, пока пустого не останется, потом собирается обратно."""
    rgb = px.reshape(size, size, 4)[..., :3].copy()
    full = rgb.sum(-1) > 1e-5
    levels = [(rgb, full)]
    while levels[-1][0].shape[0] > 1 and not levels[-1][1].all():
        c, f = levels[-1]
        n = c.shape[0] // 2
        w = f[: n * 2, : n * 2, None].astype(np.float32)
        s = (c[: n * 2, : n * 2] * w).reshape(n, 2, n, 2, 3).sum((1, 3))
        k = w.reshape(n, 2, n, 2, 1).sum((1, 3))
        levels.append((s / np.maximum(k, 1), k[..., 0] > 0))
    for (c, f), (up, _) in zip(levels[-2::-1], levels[:0:-1]):
        n = c.shape[0]
        i = np.minimum(np.arange(n) // 2, up.shape[0] - 1)
        c[~f] = up[i][:, i][~f]
    out = px.reshape(size, size, 4).copy()
    out[..., :3] = rgb
    return out.ravel()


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

    def make():
        if light_only:
            bake_light("IMAGE_TEXTURES")
        else:
            bpy.ops.object.bake(type="COMBINED", pass_filter={"EMIT", "DIRECT", "INDIRECT", "DIFFUSE", "TRANSMISSION"})
        px = np.empty(size * size * 4, np.float32)
        img.pixels.foreach_get(px)
        return px

    px = spread(cached(f"{o.name}_{size}", make), size)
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
    scene.cycles.samples = SAMPLES if QUICK else SAMPLES * 8 // 3  # вершин мало, а шум на них заметнее
    select(o)

    def make():
        if light_only:
            bake_light("VERTEX_COLORS")
        else:
            bpy.ops.object.bake(type="COMBINED", pass_filter={"EMIT", "DIRECT", "INDIRECT", "DIFFUSE", "TRANSMISSION"}, target="VERTEX_COLORS")
        buf = np.empty(len(at.data) * 4, np.float32)
        at.data.foreach_get("color", buf)
        return buf

    buf = cached(f"{o.name}_v", make).reshape(-1, 4)
    if light_only:
        buf[:, :3] = np.maximum(buf[:, :3], np.array([0.3, 0.25, 0.19]))  # изнанка веток не проваливается в черноту
    else:
        calm(o, buf, passes)
        if o.name.startswith("ART"):
            # углы картин прячутся под рамой и выходят чёрными: светим всю картину, как её самый светлый угол
            for p in o.data.polygons:
                q = buf[p.loop_start:p.loop_start + p.loop_total, :3]
                q[:] = np.maximum(q[q.sum(1).argmax()], 0.32)
    buf[:, :3], buf[:, 3] = tonemap(buf[:, :3]), 1
    at.data.foreach_set("color", buf.ravel())
    scene.cycles.samples = SAMPLES
    final[o.name] = baked_material(o.name + "_baked")
    log(f"{o.name}: запечено")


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


def flat_to(col, name, pts, material, toward):
    """Многоугольник, повёрнутый лицом к точке toward."""
    o = add(col, name, pts, [tuple(range(len(pts)))], material)
    if o.data.polygons[0].normal.dot(Vector(toward) - sum((Vector(q) for q in pts), Vector()) / len(pts)) < 0:
        o.data.polygons[0].flip()
    return o


def holed_wall(col, name, at, size, holes, material, toward, levels=()):
    """Стена с прямоугольными проёмами одной поверхностью, без швов в запечённом свете.
    at(u, y) — точка стены; size — (u0, u1, y0, y1); holes — такие же четвёрки."""
    us = sorted({size[0], size[1]} | {q for h in holes for q in h[:2]})
    ys = sorted({size[2], size[3], *levels} | {q for h in holes for q in h[2:]})
    n, faces = len(ys), []
    for i in range(len(us) - 1):
        for j in range(n - 1):
            u, y = (us[i] + us[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2
            if not any(a < u < b and c < y < d for a, b, c, d in holes):
                faces.append((i * n + j, (i + 1) * n + j, (i + 1) * n + j + 1, i * n + j + 1))
    o = add(col, name, [at(u, y) for u in us for y in ys], faces, material)
    q = o.data.polygons[0]
    if q.normal.dot(Vector(toward) - o.data.vertices[0].co) < 0:
        o.data.flip_normals()
    bm = bmesh.new()  # точки внутри проёмов не нужны
    bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(o.data)
    bm.free()
    return o


FONT = next((f for f in ("/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf", "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf", "/Library/Fonts/Georgia Bold.ttf") if os.path.exists(f)), None)
SANS = next((f for f in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", "/Library/Fonts/Arial Bold.ttf") if os.path.exists(f)), None)


def lettering(col, name, text, size, material, p, yaw=0.0, font=FONT, align="CENTER", depth=0.0, tilt=0.0):
    """Надпись сеткой; yaw = 0 — лицом к +Z (читают, глядя в сторону сцены)."""
    if not font:
        return None
    cu = bpy.data.curves.new(name, "FONT")
    cu.body, cu.font, cu.size, cu.align_x, cu.resolution_u, cu.extrude = text, bpy.data.fonts.load(font, check_existing=True), size, align, 2, depth
    ob = bpy.data.objects.new(name, cu)
    scene.collection.objects.link(ob)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(ob)
    bpy.data.objects.remove(ob)
    me.transform(Matrix.Translation(p) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(math.pi / 2 + tilt, 4, "X"))
    me.materials.clear()
    me.materials.append(material)
    ob = bpy.data.objects.new(name, me)
    COL[col].objects.link(ob)
    return ob


def leaf(col, hinge, w, h, yaw, wood_, glass_, side=1, single=False):
    """Створка деревянной двери: шесть стёкол, скруглённый верх у петель, филёнка с дугой.
    hinge — точка петли, side — куда от неё идёт створка до поворота (+1 или −1 по X)."""
    x0_, y0_, z0_ = hinge
    c, s = math.cos(yaw), math.sin(yaw)
    at = lambda u, y, q=0.0: P(x0_ + side * u * c + q * s, y0_ + y, z0_ - side * u * s + q * c)
    out = []
    b = lambda nm, w_, h_, d_, u, y, m, q=0.0, bev=0.004: out.append(box(col, nm, w_, h_, d_, x0_ + side * u * c + q * s, y0_ + y, z0_ - side * u * s + q * c, m, bev, yaw))
    st, low_, top_ = 0.085, 0.86, 0.1
    b("leaf_stile", st, h, 0.045, st / 2, h / 2, wood_)
    b("leaf_stile", st, h, 0.045, w - st / 2, h / 2, wood_)
    b("leaf_rail", w - 2 * st, top_, 0.043, w / 2, h - top_ / 2, wood_)
    b("leaf_rail", w - 2 * st, 0.1, 0.043, w / 2, low_, wood_)
    b("leaf_rail", w - 2 * st, 0.13, 0.043, w / 2, 0.065, wood_)
    b("leaf_panel", w - 2 * st, low_ - 0.18, 0.02, w / 2, (low_ + 0.08) / 2, wood_, bev=0)
    b("leaf_raised", w - 2 * st - 0.1, low_ - 0.3, 0.036, w / 2, (low_ + 0.08) / 2 - 0.02, wood_, bev=0.012)
    g0, g1 = low_ + 0.05, h - top_
    b("leaf_glass", w - 2 * st, g1 - g0, 0.012, w / 2, (g0 + g1) / 2, glass_, bev=0)
    b("leaf_bar", 0.028, g1 - g0, 0.032, w / 2, (g0 + g1) / 2, wood_)
    for k in (1, 2):
        b("leaf_bar", w - 2 * st, 0.028, 0.03, w / 2, g0 + (g1 - g0) * k / 3, wood_)
    r = min(w - 2 * st, 0.34) * 0.8  # скругление верхнего угла у петель
    arc = [(st + r - r * math.cos(a), g1 - r + r * math.sin(a)) for a in (math.pi / 2 * i / 8 for i in range(9))]
    for q in (-0.0195, 0.0195):
        out.append(flat_to(col, "leaf_corner", [at(st, g1, q)] + [at(u, y, q) for u, y in (arc if q > 0 else arc)], wood_, at(st, g1, q * 9)))
    for q in (-1, 1):
        b("leaf_plate", 0.035, 0.2, 0.008, w - 0.045, 1.0, mat("steel", 0xa9a79f), q * 0.026, 0)
        b("leaf_handle", 0.11, 0.018, 0.018, w - 0.09, 1.03, mat("steel", 0xa9a79f), q * 0.06, 0.005)
    return out


# ---------- хвоя ----------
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


def show_leaf_shape():
    """Запекание закончено: на картинках ветки прозрачны и для камеры."""
    for l_ in list(_any.inputs[1].links):
        _nt.links.remove(l_)
    _any.inputs[1].default_value = 1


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


def panel_frame(col, x, z, top, m, inner=0.3, wide=0.034, deep=0.045):
    """Рамка потолочной панели одной сеткой: у стыкованных брусков концы не видят света и чернеют при запекании."""
    v = [P(x + a * r_, y, z + b * r_) for r_, y in ((inner, top), (inner, top - deep), (inner + wide, top - deep), (inner + wide, top)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    f = [(k * 4 + q, k * 4 + (q + 1) % 4, k * 4 + 4 + (q + 1) % 4, k * 4 + 4 + q) for k in range(3) for q in range(4)]
    o = add(col, "panel_frame", v, f, m)
    if o.data.polygons[4].normal.z > 0:
        o.data.flip_normals()
    return o


def garland(sprigs, lights, rng, path, normal, per_m, spread, size=0.24):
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
            sprigs.add(o - d * ln * 0.3, d, flat, ln, ln * 0.44, ln * 0.16, 2)
            if rng.random() < 0.24:
                lights.append(o + d * ln * 0.45 + out * 0.05)
        done += (b - a).length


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


# ---------- выгрузка ----------
def use_baked():
    """Заменить рабочие материалы запечёнными."""
    for name, m in final.items():
        o = bpy.data.objects[name]
        o.data.materials.clear()
        o.data.materials.append(m)
        o.data.polygons.foreach_set("material_index", [0] * len(o.data.polygons))


def export(name, objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    os.makedirs(os.path.join(ROOT, "public", "models"), exist_ok=True)
    path = os.path.join(ROOT, "public", "models", name)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_apply=True, export_extras=True, export_image_format="WEBP", export_image_quality=84, export_normals=False,
                              export_vertex_color="MATERIAL", export_animations=False, export_cameras=False, export_lights=False, use_mesh_vertices=True)
    log(f"{name}: {os.path.getsize(path) / 1e6:.2f} МБ до сжатия")
