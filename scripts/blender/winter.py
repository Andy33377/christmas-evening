"""
Зима вокруг церкви: картинка главного экрана, 3D-заставка перед залом и пихтовая гирлянда с огоньками.
Запуск: npm run winter:build (--quick — быстрая проверка; --only=picture|model|garland — одна часть).
Здание и двор берутся из build_venue.py; снег, ёлка, кусты и огоньки — украшение, а не факт о дворе.

Результат:
  public/winter.webp                      церковь в снегу
  public/models/exterior.glb              то же для 3D-заставки (сжимается compress.mts)
  public/garland.webp                     гирлянда на прозрачном фоне
  src/components/app/garland-bulbs.json   где на гирлянде лампочки (доли ширины и высоты) — приложение зажигает их
"""
import ast, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = open(os.path.join(HERE, "build_venue.py"), encoding="utf-8").read()
parts = re.split(r"^# -{10} (.+?) -{10}\n", SRC, flags=re.M)
SECTION = {parts[i].split(" (")[0]: parts[i + 1] for i in range(1, len(parts) - 1, 2)}
__file__ = os.path.join(HERE, "build_venue.py")
exec(parts[0])
flames = []
for name_, stop in (("основа", None), ("помещение", None), ("сцена", None), ("рождественское оформление", None), ("свет", None), ("картинки", "# огоньки видны"), ("здание и двор", "EXT, ROOF, IRON = join")):
    exec(SECTION[name_].split(stop)[0] if stop else SECTION[name_])

ONLY = next((a[7:] for a in sys.argv if a.startswith("--only=")), None)
MODEL = ONLY == "model"  # в модели для телефона деревья проще
from bpy_extras.object_utils import world_to_camera_view

snow_m = mat("snow_ext", 0xe9eef6, rough=0.95)
bulb_m = mat("bulb", 0xffc777, emit=16)


def nodes(m):
    return m.node_tree, m.node_tree.nodes["Principled BSDF"]


# лёгкая неровность наста
nt_, bs = nodes(snow_m)
nz, bp = nt_.nodes.new("ShaderNodeTexNoise"), nt_.nodes.new("ShaderNodeBump")
tco = nt_.nodes.new("ShaderNodeTexCoord")
nz.inputs["Scale"].default_value, nz.inputs["Detail"].default_value = 1.6, 7
bp.inputs["Strength"].default_value, bp.inputs["Distance"].default_value = 0.35, 0.25
nt_.links.new(tco.outputs["Object"], nz.inputs["Vector"])
nt_.links.new(nz.outputs[0], bp.inputs["Height"])
nt_.links.new(bp.outputs[0], bs.inputs["Normal"])


def dust(m, amount, scale=0.9):
    """Снег поверх обычного материала: гуще там, где шум выше порога."""
    t, b = nodes(m)
    n, r, mix, c = t.nodes.new("ShaderNodeTexNoise"), t.nodes.new("ShaderNodeValToRGB"), t.nodes.new("ShaderNodeMix"), t.nodes.new("ShaderNodeTexCoord")
    n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = scale, 8
    r.color_ramp.elements[0].position, r.color_ramp.elements[1].position = 0.62 - amount * 0.35, 0.74 - amount * 0.35
    mix.data_type = "RGBA"
    mix.inputs[7].default_value = lin(0xe6ebf4)
    old = b.inputs["Base Color"]
    if old.is_linked:
        t.links.new(old.links[0].from_socket, mix.inputs[6])
    else:
        mix.inputs[6].default_value = old.default_value
    t.links.new(c.outputs["Object"], n.inputs["Vector"])
    t.links.new(n.outputs[0], r.inputs[0])
    t.links.new(r.outputs[0], mix.inputs[0])
    t.links.new(mix.outputs[2], old)


dust(MATS["pavers"], 0.55)
MATS["grass"].node_tree.links.clear()
t_, b_ = nodes(MATS["grass"])
b_.inputs["Base Color"].default_value = lin(0xe6ebf4)
t_.links.new(b_.outputs[0], t_.nodes["Material Output"].inputs[0])
for m in leaf:  # кусты под инеем
    dust(m, 0.42, 3.0)
dust(roof_old, 0.95, 0.5)
dust(tile_m, 0.55, 1.5)
# дорога: укатанный снег, в колеях проступает асфальт
t_, b_ = nodes(asphalt)
co_, xyz_, wv_, ns_, ad_, rp_, mx2 = (t_.nodes.new(k) for k in ("ShaderNodeTexCoord", "ShaderNodeSeparateXYZ", "ShaderNodeMath", "ShaderNodeTexNoise", "ShaderNodeMath", "ShaderNodeValToRGB", "ShaderNodeMix"))
wv_.operation, ad_.operation = "SINE", "ADD"
sc_ = t_.nodes.new("ShaderNodeMath")
sc_.operation = "MULTIPLY"
sc_.inputs[1].default_value = 3.6
ns_.inputs["Scale"].default_value, ns_.inputs["Detail"].default_value = 0.7, 8
t_.links.new(co_.outputs["Object"], xyz_.inputs[0])
t_.links.new(co_.outputs["Object"], ns_.inputs["Vector"])
t_.links.new(xyz_.outputs[1], sc_.inputs[0])
t_.links.new(sc_.outputs[0], wv_.inputs[0])
ad_.operation = "MULTIPLY_ADD"  # волна колеи × 0.35 + шум
t_.links.new(wv_.outputs[0], ad_.inputs[0])
ad_.inputs[1].default_value = 0.35
t_.links.new(ns_.outputs[0], ad_.inputs[2])
t_.links.new(ad_.outputs[0], rp_.inputs[0])
rp_.color_ramp.elements[0].position, rp_.color_ramp.elements[1].position = 0.0, 1.0
rp_.color_ramp.elements[0].color, rp_.color_ramp.elements[1].color = lin(0x9aa1ad), lin(0xdfe5ee)
t_.links.new(rp_.outputs[0], b_.inputs["Base Color"])

# летние деревья из общей модели меняем на голые, со снегом на ветках
for o in [o for o in thin_ext if o.name.startswith(("tree_ext", "trunk_ext"))]:
    thin_ext.remove(o)
    bpy.data.objects.remove(o)
bark = mat("bark", 0x3a322e, 0.95)
bt, bb = nodes(bark)
geo_, sep_, ramp_, mix_ = bt.nodes.new("ShaderNodeNewGeometry"), bt.nodes.new("ShaderNodeSeparateXYZ"), bt.nodes.new("ShaderNodeValToRGB"), bt.nodes.new("ShaderNodeMix")
ramp_.color_ramp.elements[0].position, ramp_.color_ramp.elements[1].position = 0.3, 0.6
mix_.data_type = "RGBA"
mix_.inputs[6].default_value, mix_.inputs[7].default_value = lin(0x3a322e), lin(0xe6ebf4)
bt.links.new(geo_.outputs["Normal"], sep_.inputs[0])
bt.links.new(sep_.outputs[2], ramp_.inputs[0])
bt.links.new(ramp_.outputs[0], mix_.inputs[0])
bt.links.new(mix_.outputs[2], bb.inputs["Base Color"])
wrng = random.Random(1226)


def bare_tree(x, z, h_, slim=False):
    v, f = [], []

    def limb(a, d, ln, r, depth):
        b = a + d * ln
        s1 = d.orthogonal().normalized()
        s2 = d.cross(s1)
        i0 = len(v)
        for c, rr in ((a, r), (b, r * 0.62)):
            v.extend(c + (s1 * math.cos(k * 2.0944) + s2 * math.sin(k * 2.0944)) * rr for k in range(3))
        f.extend((i0 + k, i0 + (k + 1) % 3, i0 + 3 + (k + 1) % 3, i0 + 3 + k) for k in range(3))
        if depth == 0:
            return
        for k in range(3 if depth > 1 else 4):
            spread = wrng.uniform(0.25, 0.5) if slim else wrng.uniform(0.4, 0.85)
            a_ = k * 2.1 + wrng.uniform(-0.6, 0.6)
            nd = (d + (s1 * math.cos(a_) + s2 * math.sin(a_)) * spread + Vector((0, 0, 0.12))).normalized()
            limb(a + d * ln * (1 if k == 0 else wrng.uniform(0.55, 0.98)), nd, ln * wrng.uniform(0.62, 0.82), r * 0.58, depth - 1)

    limb(P(x, -0.1, z), Vector((wrng.uniform(-0.05, 0.05), wrng.uniform(-0.05, 0.05), 1)).normalized(), h_ * (0.34 if slim else 0.3), h_ * 0.02, 3 if MODEL else 6)
    thin_ext.append(add("EXTERIOR", "tree_bare", v, f, bark))


def bush(x, z, r):
    v, f = [], []
    for _ in range(int((90 if MODEL else 900) * r)):
        n = Vector((wrng.gauss(0, 1), wrng.gauss(0, 1), abs(wrng.gauss(0, 1)))).normalized()
        c = P(x, 0, z) + Vector((n.x, n.y, n.z * 0.85)) * r * wrng.uniform(0.75, 1.02)
        k = 0.16 if MODEL else 0.055
        i0 = len(v)
        v.extend(c + Vector([wrng.uniform(-k, k) for _ in range(3)]) for _ in range(3))
        f.append((i0, i0 + 1, i0 + 2))
    thin_ext.append(add("EXTERIOR", "bush", v, f, leaf[0]))
    o = grid("EXTERIOR", "bush_snow", 18, 7, lambda u, t: P(x + math.cos(u * 2 * math.pi) * r * 0.86 * math.sin(t * 1.35) * (1 + 0.1 * math.sin(u * 19)), r * (0.16 + 0.78 * math.cos(t * 1.35)) + 0.03 * math.sin(u * 31 + t * 5), z + math.sin(u * 2 * math.pi) * r * 0.86 * math.sin(t * 1.35) * (1 + 0.1 * math.sin(u * 19))), snow_m)
    o.data.shade_smooth()


def conifer(x, z, h_, r):
    """Туя: плотный конус из мелкой хвои, снег на концах веток."""
    v, f, mi = [], [], []
    k = 0.3 if MODEL else 0.085
    for _ in range(int(h_ * r * (45 if MODEL else 900))):
        t = wrng.random() ** 1.25
        a = wrng.uniform(0, 2 * math.pi)
        rr = r * 1.15 * min(1, 0.55 + t * 3) * (1 - t ** 2.1) ** 0.85 * (0.82 + 0.18 * math.sin(a * 5 + t * 23)) * math.sqrt(wrng.uniform(0.55, 1))
        c = P(x + rr * math.cos(a), 0.15 + t * h_ + wrng.uniform(-0.1, 0.1), z + rr * math.sin(a))
        i0 = len(v)
        out = P(math.cos(a), 0.9, math.sin(a)) * k * 1.6
        v.extend((c + Vector([wrng.uniform(-k, k) for _ in range(3)]), c + Vector([wrng.uniform(-k, k) for _ in range(3)]), c + out))
        f.append((i0, i0 + 1, i0 + 2))
        mi.append(wrng.randrange(2))
    o = add("EXTERIOR", "conifer", v, f, leaf[0])
    o.data.materials.append(leaf[1])
    o.data.polygons.foreach_set("material_index", mi)
    thin_ext.append(o)


# сад за церковью: стена высоких туй и голые деревья (фото 22.12.2026), деревья у соседей и вдоль улицы
for x, z, h_, r in ((-24, -27, 15, 2.6), (-19.5, -25, 17, 2.7), (-15, -27, 19.5, 2.8), (-10.5, -25.5, 17.5, 2.7), (-6, -27.5, 20.5, 3), (-1.5, -26, 18.5, 2.8), (3, -28, 20, 2.9), (7, -26, 17, 2.7), (11, -28, 18, 2.8), (14.5, -26, 13.5, 2.5), (18.5, -28.5, 15.5, 2.6), (23, -27, 11.5, 2.3)):
    conifer(x, z, h_, r)
    conifer(x + r * 0.9, z + wrng.uniform(-1, 0.6), h_ * wrng.uniform(0.6, 0.82), r * 0.8)
for x, z, h_ in ((9, -24.5, 14), (-8.5, -23.5, 18), (16.8, -24.5, 11.5), (21.5, -24, 12.5), (25.5, -22, 9), (24, 3, 6), (24.5, 9.5, 7), (37.5, -2, 9), (36, 8, 8), (-25, 6, 9), (-26, -8, 10), (-25, 14, 8), (19.5, -28, 12)):
    bare_tree(x, z, h_)
for x, z, r in ((9.5, -23, 0.8), (11.3, -23.4, 0.6), (13, -22.8, 0.75), (14.9, -23.2, 0.6), (16.7, -22.9, 0.8), (18.6, -23.2, 0.65), (20, -22.8, 0.7), (4, -23, 0.7), (-2, -23, 0.8), (-8, -23, 0.7), (-14, -23, 0.8),
                (-6.6, 11.55, 0.42), (-5.3, 11.6, 0.5), (-3.9, 11.55, 0.4), (-2.4, 11.6, 0.48), (-1.0, 11.55, 0.42), (0.6, 11.6, 0.5), (2.4, 11.25, 0.4), (3.8, 11.2, 0.45),
                (13.7, 13.5, 0.5), (14.9, 13.7, 0.62), (16.3, 13.5, 0.5), (17.7, 13.7, 0.6), (22.3, 0, 0.7), (22.4, -4, 0.8), (22.2, -9, 0.7), (22.5, 6, 0.7)):
    bush(x, z, r)

# снег на крыше: пухлый слой, у карниза виден край красной черепицы
wob = lambda a, b: 0.5 + 0.5 * math.sin(a * 3.1 + math.sin(b * 1.7) * 2) * math.sin(b * 2.3 + a)


def roof_snow(u, v):
    # от карниза до карниза; край слоя неровный
    e = 0.965 - 0.02 * wob(v * 22, 1.0 if u < 0.5 else 5.0)
    x = (u - 0.5) * 2 * bw * e
    wide = x * (bw + 0.32) / bw  # крыша шире стен на свес
    edge = min(1, min(u, 1 - u) * 14, 1)
    return P(wide, curve(x) + 0.03 + (0.13 + 0.05 * wob(u * 16, v * 20)) * edge ** 0.5, bz - 0.36 - v * (bl - 0.72))


sn = grid("ROOF", "roof_snow", 72, 160, roof_snow, snow_m)
sn.data.shade_smooth()
# снег на кромке фронтона
rim = [(x, y) for x, y in profile if y > eav + 0.6]
for z0, dep in ((bz - 0.15, 0.23), (bz - bl - 0.15, 0.23)):
    o = grid("ROOF", "gable_snow", 120, 8, lambda u, v: (lambda q: P(q[0], q[1] + 0.045 + 0.13 * math.sin(math.pi * v) ** 0.6 * (0.8 + 0.2 * math.sin(u * 60)), z0 + (v - 0.5) * 2 * dep))(
        (lambda f, i: tuple(Vector(rim[i]).lerp(Vector(rim[min(i + 1, len(rim) - 1)]), f)))(*math.modf(u * (len(rim) - 1))[:1], int(u * (len(rim) - 1)))), snow_m)
    o.data.shade_smooth()


def cap(x0, z0, x1, z1, y, w, h):
    """Снежный валик вдоль отрезка."""
    a, b = Vector((x0, z0)), Vector((x1, z1))
    nrm = Vector((-(b - a).y, (b - a).x)).normalized() * w
    n = max(4, int((b - a).length / 0.12))
    o = grid("EXTERIOR", "cap_snow", n, 8, lambda u, v: (lambda q: P(q.x, y + h * math.sin(math.pi * v) ** 0.5 * (0.75 + 0.25 * math.sin(u * n * 0.6 + x0)) * min(1, u * n / 2, (1 - u) * n / 2) ** 0.5, q.y))(a.lerp(b, u) + nrm * (v - 0.5)), snow_m)
    o.data.shade_smooth()


for x0, z0, x1, z1 in ((-10.5, FZ, 5.9, FZ), (GX1 + 0.12, FZ, 21, FZ), (21, FZ, 21, bz - bl + 2), (-22, FZ, -10.5, FZ)):
    cap(x0, z0, x1, z1, 0.55, 0.3, 0.12)
for x in (6.0, GX0, GX1):
    cap(x - 0.11, FZ, x + 0.11, FZ, 2.0, 0.24, 0.13)
for s_ in (-1, 1):  # снег на вывеске
    cap(SX, SZ, SX + s_ * 1.2, SZ, 2.8, 0.13, 0.08)
cap(AX1, bz + 0.6, bw, bz + 0.6, 0.02, 1.7, 0.24)  # сугроб у фронтона
cap(-22, FZ + 0.9, 5.2, FZ + 0.9, 0.02, 1.9, 0.3)
for z_, h_, w_ in ((FZ + 5.7, 0.3, 1.5),):  # вал снега вдоль дороги, напротив ворот расчищено
    for a_, b_ in ((-40, GX0 - 0.6), (GX1 + 0.4, 40)):
        cap(a_, z_, b_, z_, 0.02, w_, h_)


def roof_cap(a, b, c, d):
    """Снег на скате пристройки: a-b карниз, d-c конёк."""
    o = grid("ROOF", "cap_snow", 60, 14, lambda u, v: (lambda lo, hi: lo.lerp(hi, 0.06 + 0.94 * v) + Vector((0, 0, 0.03 + 0.1 * min(1, v * 9, (1 - abs(2 * u - 1)) * 12) ** 0.5)))(a.lerp(b, u + 0.0 * v), d.lerp(c, u)), snow_m)
    o.data.shade_smooth()


roof_cap(rv[1], rv[2], rv[5], rv[4])
roof_cap(rv[2], rv[3], rv[5], rv[5])
roof_cap(rv[0], rv[1], rv[4], rv[4])
cap(13.2, FZ + 1.1, 22, FZ + 1.1, 0.02, 2.4, 0.34)
aw = grid("DOORS", "awning_snow", 14, 5, lambda u, v: P(bw + 0.05 + v * 1.2, 2.83 + 0.62 * math.sin(u * math.pi) - 0.1 * v + 0.09 * math.sin(math.pi * v) ** 0.5, dz + (u - 0.5) * 2.3), snow_m)

# ёлка с огоньками во дворе — из той же модели, что на сцене
before = set(bpy.data.objects)
g0 = len(glow_points)
tree(0, 0, 2.75)
TX, TZ, TK = 14.1, 5.6, 2.15
place = Matrix.Translation(P(TX, 0, TZ)) @ Matrix.Scale(TK, 4) @ Matrix.Translation(-P(0, sh, 0))
for o in set(bpy.data.objects) - before:
    o.matrix_world = place @ o.matrix_world
pts = [place @ p for p in glow_points[g0:]]
top_ = place @ P(0, sh + 2.72, 0)


def bulbs_mesh(points, r, name):
    bm = bmesh.new()
    for p in points:
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r, matrix=Matrix.Translation(p))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(bulb_m)
    o = bpy.data.objects.new(name, me)
    COL["LIGHTING"].objects.link(o)
    return o


bulbs_mesh(pts, 0.026, "tree_bulbs")
for k in range(4):
    light("POINT", "yard_tree", P(TX + 0.9 * math.cos(k * 1.6), 0.9 + k * 0.75, TZ + 0.9 * math.sin(k * 1.6) + 0.3), 34, 0xffbd6b, shadow_soft_size=0.4)
# нитка огоньков по кромке фронтона и под карнизом
line = [Vector((x, y)) for x, y in profile]
edge_pts, acc = [], 0.0
for a, b in zip(line, line[1:]):
    d = (b - a).length
    while acc < d:
        q = a.lerp(b, acc / d)
        edge_pts.append(P(q.x, q.y - 0.1, bz + 0.12))
        acc += 0.42
    acc -= d
edge_pts += [P(bw + 0.36, eav - 0.24 - 0.05 * abs(math.sin(i * 0.9)), bz - 0.5 - i * 0.42) for i in range(int((bl - 1) / 0.42))]
bulbs_mesh(edge_pts, 0.034, "edge_bulbs")

# облака: мягкие полосы, снизу подсвеченные закатом
cn, cr, cm, csep, cmap = (wn.nodes.new(k) for k in ("ShaderNodeTexNoise", "ShaderNodeValToRGB", "ShaderNodeMix", "ShaderNodeSeparateXYZ", "ShaderNodeMapping"))
cmap.inputs["Scale"].default_value = (1.5, 1.5, 6.5)
cn.inputs["Scale"].default_value, cn.inputs["Detail"].default_value, cn.inputs["Roughness"].default_value = 1.7, 9, 0.62
cr.color_ramp.elements[0].position, cr.color_ramp.elements[1].position = 0.44, 0.74
cr.color_ramp.elements[1].color = (0.62, 0.62, 0.62, 1)
tint = wn.nodes.new("ShaderNodeValToRGB")
for e_, (pos_, col_) in zip([tint.color_ramp.elements[0], tint.color_ramp.elements[1], tint.color_ramp.elements.new(0.22)], ((0.05, 0xe0a88e), (0.6, 0x52678f), (0.22, 0xa391a6))):
    e_.position, e_.color = pos_, lin(col_)
cm.data_type = "RGBA"
wn.links.new(sky_c.outputs["Generated"], cmap.inputs[0])
wn.links.new(cmap.outputs[0], cn.inputs["Vector"])
wn.links.new(cn.outputs[0], cr.inputs[0])
wn.links.new(sky_s.outputs[2], tint.inputs[0])
wn.links.new(cr.outputs[0], cm.inputs[0])
wn.links.new(sky_r.outputs[0], cm.inputs[6])
wn.links.new(tint.outputs[0], cm.inputs[7])
wn.links.new(cm.outputs[2], bg.inputs[0])

# синий час: небо чуть глубже, свет окон теплее на снегу
bg.inputs[1].default_value = 0.62
bpy.data.objects["dusk"].data.energy = 0.42
bpy.data.objects["gate_lamp"].data.energy = 110
bpy.data.objects["gable_light"].data.energy = 240
for o in bpy.data.objects:
    if o.name.startswith("window_spill"):
        o.data.energy = 46
glass.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 1.7
annex_glass.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 0.75

def stars(path):
    """Звёзды и рождественская звезда над церковью — поверх готового кадра, только там, где видно небо."""
    im = bpy.data.images.load(path)
    w, h = im.size
    px = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    rgb = px[::-1, :, :3].copy()  # строка 0 — верх
    k = w / 1080
    gx = np.abs(np.diff(rgb.mean(-1), axis=1, append=0)) + np.abs(np.diff(rgb.mean(-1), axis=0, append=0))
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32) / k
    edge = np.where((gx > 0.05).any(0), (gx > 0.05).argmax(0), h)  # первая деталь сверху в каждом столбце
    glow = np.zeros((h, w), np.float32)
    srng = random.Random(24)
    for _ in range(150):
        x, y = srng.uniform(6, 1074), 470 * srng.random() ** 1.25
        if y * k > edge[min(w - 1, int(x * k))] - 16 * k:
            continue
        big = srng.random() ** 5
        size_, power = 0.75 + 1.1 * big, (0.3 + 0.7 * big) * (1 - (y / 520) ** 2)
        x0, x1, y0, y1 = (int(max(0, q * k)) for q in (x - 9, x + 9, y - 9, y + 9))
        glow[y0:y1, x0:x1] += power * np.exp(-((xx[y0:y1, x0:x1] - x) ** 2 + (yy[y0:y1, x0:x1] - y) ** 2) / (2 * size_ ** 2))
    dx, dy = np.abs(xx - STAR[0]), np.abs(yy - STAR[1])
    d2 = dx ** 2 + dy ** 2
    ray = np.exp(-dx / 1.5 - dy / 34) + 0.8 * np.exp(-dy / 1.5 - dx / 22) + 0.35 * np.exp(-np.abs(dx - dy) / 1.6 - (dx + dy) / 20)
    star = 1.5 * np.exp(-d2 / (2 * 3.4 ** 2)) + ray + 0.34 * np.exp(-d2 / (2 * 16 ** 2)) + 0.13 * np.exp(-d2 / (2 * 60 ** 2))
    rgb = 1 - (1 - rgb) * (1 - np.clip(glow, 0, 1)[..., None] * np.array([0.95, 0.97, 1.0])) * (1 - np.clip(star, 0, 1)[..., None] * np.array([1.0, 0.93, 0.76]))
    px[::-1, :, :3] = np.clip(rgb, 0, 1)
    im.pixels.foreach_set(px.astype(np.float32).ravel())
    im.filepath_raw, im.file_format = path, "WEBP"
    im.save(quality=84)


STAR = (500, 285)  # где звезда на кадре 1080×1296
if ONLY in (None, "picture"):
    out_ = os.path.join(ROOT, "public", "winter.webp")
    render(camera("winter", P(15.6, 2.5, 31.2), P(2.7, 3.5, 0), 32), out_, 1080, 1296, 160)
    stars(out_)

# ---------- модель для заставки ----------
if MODEL:
    mesh_of = lambda col: [o for o in COL[col].objects if o.type == "MESH" and not o.hide_render]
    white = [o for o in mesh_of("EXTERIOR") + mesh_of("DOORS") if o.name.split(".")[0] in ("cap_snow", "gable_snow", "bush_snow", "awning_snow")] + [o for o in mesh_of("ROOF") if o.name.startswith(("gable_snow", "cap_snow"))]
    for o in white:  # снег лежит лицом вверх, иначе запечётся изнутри чёрным
        if sum(p.normal.z * p.area for p in o.data.polygons) < 0:
            o.data.flip_normals()
    fir = [o for o in set(bpy.data.objects) - before if o.type == "MESH" and o.name not in COL["LIGHTING"].objects]
    glow = [o for o in mesh_of("LIGHTING") if o.name in ("tree_bulbs", "edge_bulbs")]
    for o in glow:  # лампочки в модели — точки, приложение рисует их сиянием
        bpy.data.objects.remove(o)
    # из сборки зала нужны только функции запекания и выгрузки, без самого запекания зала
    for sec in ("запекание", "выгрузка"):
        body = [n for n in ast.parse(SECTION[sec]).body if isinstance(n, ast.FunctionDef) or (isinstance(n, ast.Assign) and getattr(n.targets[0], "id", "") in ("EXPOSURE", "final"))]
        exec(compile(ast.Module(body, []), sec, "exec"))
    scene.cycles.samples = SAMPLES
    scene.render.bake.margin = 6
    EXT = join(solid_ext + ground, "BUILDING")
    ROOF = join([roof, sn], "ROOF")
    IRON = join(thin_ext + white + fir, "DETAILS")
    unwrap(EXT, 0.002)
    bake_texture(EXT, TEX)
    for o in (ROOF, IRON):
        o.data.color_attributes.active_color = o.data.color_attributes.new("bake", "FLOAT_COLOR", "CORNER")
        bake_vertices(o)
        # вершины снега, утопленные в бордюр и землю, запекаются чёрными: поднимаем до цвета соседнего снега
        slots = [i for i, m in enumerate(o.data.materials) if m and m.name == snow_m.name]
        if slots:
            at = o.data.color_attributes["bake"]
            c = np.empty(len(at.data) * 4, np.float32)
            at.data.foreach_get("color", c)
            c = c.reshape(-1, 4)
            mi, n_ = np.empty(len(o.data.polygons), np.int32), np.empty(len(o.data.polygons), np.int32)
            o.data.polygons.foreach_get("material_index", mi)
            o.data.polygons.foreach_get("loop_total", n_)
            on = np.isin(np.repeat(mi, n_), slots)
            lum = c[:, :3].mean(1)
            typical = np.median(lum[on])
            low = on & (lum < typical * 0.6)
            c[low, :3] = np.median(c[on, :3], axis=0) * 0.75
            at.data.foreach_set("color", c.ravel())
            log(f"{o.name}: снег, поправлено {low.sum()} из {on.sum()}")
    lights_out = light_cloud("LIGHTS_YARD", pts + edge_pts)
    for name, m in final.items():
        o = bpy.data.objects[name]
        o.data.materials.clear()
        o.data.materials.append(m)
        o.data.polygons.foreach_set("material_index", [0] * len(o.data.polygons))
    export("exterior.glb", (EXT, ROOF, IRON, lights_out))
if ONLY in ("model", "picture"):
    os._exit(0)

# ---------- гирлянда ----------
for o in bpy.data.objects:
    o.hide_render = True
W, HH = 2.0, 0.7  # поле кадра, м
grng = random.Random(7)


def swag(u):
    """Две провисающие дуги, концы и середина подвязаны; u 0..1."""
    s = u * 2 % 1 if u < 1 else 1.0
    return Vector(((u - 0.5) * (W + 0.1), 0, 0.225 - 0.25 * (1 - (2 * s - 1) ** 2)))


v, f, mi, bulbs_p = [], [], [], []


def needle_(a, d, w, side, m):
    i0 = len(v)
    v.extend([a - side * w * 0.5, a + d * 0.6 - side * w * 0.45, a + d, a + d * 0.6 + side * w * 0.45, a + side * w * 0.5])
    f.append((i0, i0 + 1, i0 + 2, i0 + 3, i0 + 4))
    mi.append(m)


N = 620
for i in range(N):
    u = (i + grng.random()) / N
    c = swag(u)
    tan = (swag(min(1, u + 0.004)) - swag(max(0, u - 0.004))).normalized()
    a = grng.uniform(0, 2 * math.pi)
    sidev = Vector((0, 1, 0))
    up = tan.cross(sidev)
    radial = sidev * math.cos(a) + up * math.sin(a)
    dirn = (tan * grng.choice((-1, 1)) * grng.uniform(0.5, 1.1) + radial).normalized()
    ln = grng.uniform(0.045, 0.092) * (1.25 if min(abs(u - k) for k in (0, 0.5, 1)) < 0.03 else 1)
    base = c + radial * 0.012
    flat_ = dirn.cross(Vector((grng.gauss(0, 1), grng.gauss(0, 1), grng.gauss(0, 1)))).normalized()
    needle_(base, dirn * ln, 0.0035, flat_, 3)
    tone = grng.randrange(3)
    for k in range(15):
        t = 0.12 + 0.88 * k / 14
        for s in (-1, 1):
            nd = (dirn * 0.75 + flat_ * s * grng.uniform(0.7, 1) + Vector((0, grng.uniform(-0.3, 0.3), 0))).normalized()
            needle_(base + dirn * ln * t, nd * grng.uniform(0.017, 0.026) * (1.1 - 0.45 * t), 0.0026, nd.cross(Vector((0, -1, 0.2))).normalized(), tone)
gar = add("DECOR", "garland_home", v, f, mat("fir_a", 0x2f6044, 0.7))
for nm_, c_ in (("fir_b", 0x25503a), ("fir_c", 0x46795a), ("twig", 0x5a4430)):
    gar.data.materials.append(mat(nm_, c_, 0.8))
gar.data.polygons.foreach_set("material_index", mi)

# матовые шары цвета шампань и несколько тёмно-зелёных, на короткой нитке
champagne, deep = mat("ball_gold", 0xd8b87e, 0.32), mat("ball_deep", 0x2b5a45, 0.3)
for m_ in (champagne, deep):
    m_.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0.6
champagne.node_tree.nodes["Principled BSDF"].inputs["Metallic"].default_value = 0.75
for u, r, drop_, m_ in ((0.09, 0.024, 0.075, champagne), (0.2, 0.03, 0.085, deep), (0.29, 0.022, 0.1, champagne), (0.4, 0.027, 0.07, champagne), (0.6, 0.025, 0.08, deep), (0.7, 0.03, 0.095, champagne), (0.81, 0.022, 0.08, champagne), (0.91, 0.027, 0.075, deep)):
    c = swag(u) + Vector((0, -0.03, -drop_))
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=24, radius=r, matrix=Matrix.Translation(c))
    me = bpy.data.meshes.new("ball")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(m_)
    me.shade_smooth()
    COL["DECOR"].objects.link(bpy.data.objects.new("home_ball", me))
    tube("DECOR", "home_string", [c + Vector((0, 0, r)), swag(u)], 0.0012, 5, champagne)
    tube("DECOR", "home_cap", [c + Vector((0, 0, r - 0.002)), c + Vector((0, 0, r + 0.007))], 0.006, 10, champagne)

for i in range(30):
    u = (i + 0.5) / 30
    a = grng.uniform(-1.1, 1.1)
    bulbs_p.append(swag(u) + Vector((0, -0.062, 0.05 * math.sin(a * 1.4))))
bulbs_mesh(bulbs_p, 0.0062, "home_bulbs")
for i, p in enumerate(bulbs_p):
    if i % 2 == 0:
        light("POINT", "home_glow", p + Vector((0, -0.03, 0)), 0.1, 0xffbe70, shadow_soft_size=0.02)
light("AREA", "home_key", Vector((-0.7, -1.6, 1.3)), 17, 0xfff0dc, Vector((0, 0, 0)), size=1.2)
light("AREA", "home_rim", Vector((0.6, 0.9, 0.9)), 9, 0xbcd0ff, Vector((0, 0, 0)), size=1.2)
for l_ in list(wn.links):
    if l_.to_node == bg:
        wn.links.remove(l_)
bg.inputs[0].default_value, bg.inputs[1].default_value = (0.05, 0.06, 0.055, 1), 1
cam = camera("garland", Vector((0, -5, -HH / 2 + 0.355)), Vector((0, 0, -HH / 2 + 0.355)), 50)
cam.data.type, cam.data.ortho_scale = "ORTHO", W
scene.render.film_transparent = True
scene.render.image_settings.color_mode = "RGBA"
PXW, PXH = 1260, round(1260 * HH / W)
render(cam, os.path.join(ROOT, "public", "garland.webp"), PXW, PXH, 200)
bpy.context.view_layer.update()
where = [world_to_camera_view(scene, cam, p) for p in bulbs_p]
json.dump([[round(q.x, 4), round(1 - q.y, 4)] for q in where], open(os.path.join(ROOT, "src", "components", "app", "garland-bulbs.json"), "w"))
log("готово")
os._exit(0)
