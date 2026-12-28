"""Машины: public/models/cars.glb. Без запечённого света — краску, стекло и хром с отражениями делает приложение (cars.ts).

$BLENDER_PYTHON scripts/blender/cars.py && npx tsx scripts/blender/compress.mts cars
Машина вдоль оси x, передом к +x, колёсами на нуле. Имя предмета: <тип>_<материал>. Марок и номеров нет.
"""
import math, os
import bpy
import bmesh

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "public", "models", "cars.glb")

# сечения: x, низ, пояс (низ окон), крыша или капот, полуширина, полуширина крыши
# затем: лобовое стекло (от, до), заднее стекло (от, до), средняя стойка, радиус колеса, оси
CARS = {
    "sedan": ([(-2.28, .46, .80, .84, .70, .55), (-2.20, .32, .92, .98, .83, .66), (-1.85, .25, .97, 1.05, .89, .70), (-1.42, .22, .97, 1.08, .91, .70), (-.78, .21, .96, 1.40, .92, .62), (-.25, .21, .95, 1.46, .92, .63),
               (.30, .21, .94, 1.43, .92, .62), (1.10, .22, .92, .99, .91, .70), (1.70, .24, .84, .90, .89, .66), (2.10, .28, .72, .79, .82, .56), (2.28, .40, .60, .64, .66, .42)],
              (.34, 1.06), (-1.38, -.82), -.18, .335, (-1.45, 1.40)),
    "hatch": ([(-2.08, .48, .86, .90, .68, .52), (-2.00, .32, 1.00, 1.10, .84, .66), (-1.72, .24, 1.00, 1.42, .89, .63), (-1.15, .22, .99, 1.52, .90, .65), (-.25, .22, .97, 1.55, .90, .65),
               (.28, .22, .95, 1.50, .90, .63), (1.08, .23, .93, 1.01, .89, .70), (1.62, .25, .85, .93, .87, .64), (1.96, .29, .74, .81, .80, .54), (2.10, .40, .60, .64, .64, .42)],
              (.32, 1.04), (-1.98, -1.72), -.30, .325, (-1.35, 1.30)),
    "suv": ([(-2.28, .54, 1.00, 1.06, .74, .58), (-2.20, .40, 1.12, 1.22, .90, .72), (-1.92, .32, 1.14, 1.64, .95, .70), (-1.2, .30, 1.13, 1.74, .95, .72), (-.2, .30, 1.11, 1.75, .95, .72),
             (.38, .30, 1.09, 1.68, .95, .70), (1.14, .31, 1.06, 1.15, .95, .76), (1.74, .33, 1.00, 1.09, .93, .70), (2.14, .37, .87, .95, .86, .60), (2.30, .48, .72, .76, .70, .46)],
            (.42, 1.10), (-2.18, -1.94), -.20, .385, (-1.45, 1.46)),
    "van": ([(-2.40, .48, 1.04, 1.12, .78, .62), (-2.32, .34, 1.14, 1.30, .93, .80), (-2.18, .28, 1.15, 1.86, .96, .79), (-1.2, .26, 1.15, 1.95, .97, .80), (0, .26, 1.13, 1.95, .97, .80),
             (.72, .26, 1.10, 1.86, .97, .77), (1.58, .27, 1.06, 1.15, .97, .80), (2.06, .30, .96, 1.03, .93, .72), (2.30, .34, .82, .87, .83, .60), (2.40, .46, .64, .68, .68, .48)],
            (.76, 1.54), (-2.30, -2.20), -.30, .355, (-1.55, 1.62)),
    # низкий спортивный купе: широкие задние крылья и покатая крыша
    "sport": ([(-2.22, .40, .72, .78, .76, .58), (-2.12, .26, .86, .92, .93, .72), (-1.70, .18, .92, .98, .99, .74), (-1.35, .16, .90, 1.06, .99, .68), (-.80, .15, .82, 1.23, .94, .60), (-.20, .15, .79, 1.31, .92, .60),
               (.30, .15, .78, 1.25, .92, .60), (.98, .16, .76, .84, .93, .70), (1.50, .17, .70, .77, .96, .68), (2.00, .20, .57, .64, .91, .60), (2.24, .28, .43, .47, .74, .50)],
              (.28, 1.00), (-1.45, -.80), -.62, .355, (-1.35, 1.38)),
}

MATS = {
    "paint": (.6, .05, .04), "glass": (.05, .07, .1), "trim": (.02, .02, .022), "chrome": (.7, .72, .75), "rubber": (.012, .012, .014),
    "alloy": (.45, .47, .5), "lamp": (1, .93, .78), "tail": (.6, .02, .01), "snow": (.8, .84, .92),
}


def material(name):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*MATS[name], 1)
    return m


class Bag:
    """Грани одной машины по материалам."""
    def __init__(self):
        self.parts = {}

    def add(self, mat, pts, faces):
        v, f = self.parts.setdefault(mat, ([], []))
        n = len(v)
        v.extend((x, -z, y) for x, y, z in pts)  # здесь y — вверх, в Blender вверх z
        f.extend([tuple(n + i for i in face) for face in faces])

    def quad(self, mat, a, b, c, d):
        self.add(mat, [a, b, c, d], [(0, 1, 2, 3)])

    def box(self, mat, cx, cy, cz, w, h, d, r=.02):
        """Брусок со скошенными рёбрами."""
        r = min(r, w / 3, h / 3, d / 3)
        pts = [(cx + sx * (w / 2 - (r if a else 0)), cy + sy * (h / 2 - (r if b else 0)), cz + sz * (d / 2 - (r if c else 0)))
               for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1) for a, b, c in ((0, 1, 1), (1, 0, 1), (1, 1, 0))]
        bm = bmesh.new()
        verts = [bm.verts.new(p) for p in pts]
        out = bmesh.ops.convex_hull(bm, input=verts)
        bmesh.ops.recalc_face_normals(bm, faces=[g for g in out["geom"] if isinstance(g, bmesh.types.BMFace)])
        bm.verts.index_update()
        self.add(mat, [tuple(v.co) for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces])
        bm.free()


def smooth(S, x, i):
    """Значение i-го столбца сечений в точке x: плавная кривая через все сечения."""
    k = max([j for j in range(len(S) - 1) if S[j][0] <= x] or [0])
    p0, p1, p2, p3 = (S[max(0, min(len(S) - 1, j))] for j in (k - 1, k, k + 1, k + 2))
    h = p2[0] - p1[0]
    t = (x - p1[0]) / h
    d = (p2[i] - p1[i]) / h
    # касательные без выбросов: на изломе кривая не «переливается» за точки
    def slope(a, b, c):
        l, r = (b[i] - a[i]) / (b[0] - a[0]) if b[0] != a[0] else d, (c[i] - b[i]) / (c[0] - b[0]) if c[0] != b[0] else d
        return 0 if l * r <= 0 else 2 * l * r / (l + r)
    m1, m2 = slope(p0, p1, p2), slope(p1, p2, p3)
    t2, t3 = t * t, t * t * t
    return (2 * t3 - 3 * t2 + 1) * p1[i] + (t3 - 2 * t2 + t) * h * m1 + (-2 * t3 + 3 * t2) * p2[i] + (t3 - t2) * h * m2


def build(kind):
    S, wind, rear, mid, wheel, axles = CARS[kind]
    tail, nose = S[0][0], S[-1][0]
    bag = Bag()
    arch = wheel + .07
    side0, side1 = rear[0] + (.30 if kind not in ("hatch", "sport") else .42), wind[1] - .28  # боковые окна: от задней стойки до передней
    marks = {tail, nose, wind[0], wind[1], rear[0], rear[1], mid - .05, mid + .05, side0, side1, tail + .2, nose - .24, *[p[0] for p in S]}
    for a in axles:
        marks |= {a + arch * math.cos(math.pi * k / 10) for k in range(11)}
    xs = sorted(marks)
    xs = [x for i, x in enumerate(xs) if tail <= x <= nose and (i == 0 or x - xs[i - 1] > .012)]
    fill = []
    for a, b in zip(xs, xs[1:]):
        n = max(1, int(math.ceil((b - a) / .16)))
        fill += [a + (b - a) * j / n for j in range(n)]
    xs = fill + [nose]

    def ring(x):
        y0, b, t, w, tw = (smooth(S, x, i) for i in range(1, 6))
        cabin = min(1, max(0, (t - b - .06) / .3))
        tw = min(tw, w * .94)
        # половина сечения снизу вверх: днище, порог, бок, пояс, окно, крыша
        half = [(0, y0 + .04), (w * .72, y0 + .02), (w * .93, y0 + .07), (w * .99, y0 + .2), (w, y0 + (b - y0) * .62), (w * .985, b - .1), (w * .955, b - .02), (w * .90, b + .012),
                (w * .90 + (tw - w * .90) * .93 * cabin, b + .02 + (t - b - .09) * cabin), (tw * .93, t - .03), (tw * .7, t - .006), (tw * .36, t + .006), (0, t + .012)]
        out = []
        for j, (z, y) in enumerate(half):
            for a in axles:
                d = abs(x - a)
                if d < arch and j <= 6:
                    y = max(y, wheel + math.sqrt(arch * arch - d * d) - (.02 if j < 3 else 0) + j * .004)
            out.append((z, y))
        return out

    R = [ring(x) for x in xs]
    n = len(R[0])
    for i in range(len(xs) - 1):
        a, b = xs[i], xs[i + 1]
        c = (a + b) / 2
        for j in range(n - 1):
            what = "paint"
            if j == 0 or j == 1:
                what = "trim"
            elif j == 2:
                what = "trim" if kind == "suv" else "paint"
            elif j == 7 and side0 < c < side1:
                what = "trim" if abs(c - mid) < .05 else "glass"
            elif j >= 9 and (wind[0] < c < wind[1] or rear[0] < c < rear[1]):
                what = "glass"
            elif j in (5,) and c > nose - .24:
                what = "lamp"
            elif j in (5,) and c < tail + .2:
                what = "tail"
            for s in (1, -1):
                q = [(a, R[i][j][1], s * R[i][j][0]), (b, R[i + 1][j][1], s * R[i + 1][j][0]), (b, R[i + 1][j + 1][1], s * R[i + 1][j + 1][0]), (a, R[i][j + 1][1], s * R[i][j + 1][0])]
                bag.quad(what, *(q if s > 0 else q[::-1]))
    for k, s in ((len(xs) - 1, 1), (0, -1)):  # торцы
        pts = [(xs[k], y, z) for z, y in R[k]] + [(xs[k], y, -z) for z, y in R[k][-2:0:-1]]
        bag.add("paint", pts, [tuple(range(len(pts))) if s < 0 else tuple(range(len(pts)))[::-1]])

    w_at = lambda x: smooth(S, x, 4)
    for s in (-1, 1):
        belt = [(x, smooth(S, x, 2) + .016, s * w_at(x) * .903) for x in xs if side0 - .04 <= x <= side1 + .08]
        for p, q in zip(belt, belt[1:]):  # хромовый молдинг под окнами
            bag.quad("chrome", p, q, (q[0], q[1] + .022, q[2] - s * .004), (p[0], p[1] + .022, p[2] - s * .004))
        for x in (mid + .2, side0 + .1):  # ручки
            bag.box("chrome", x, smooth(S, x, 2) - .12, s * (w_at(x) + .002), .17, .03, .03, .012)
        for x in (mid, side1 + .02):  # щели дверей
            y0, b = smooth(S, x, 1), smooth(S, x, 2)
            bag.box("trim", x, (y0 + b) / 2 + .03, s * (w_at(x) - .004), .012, b - y0 - .12, .014, 0)
        mx = side1 + .06
        bag.box("paint", mx - .02, smooth(S, mx, 2) + .12, s * (w_at(mx) + .08), .13, .13, .2, .05)
        bag.box("trim", mx, smooth(S, mx, 2) + .06, s * (w_at(mx) - .02), .07, .035, .12, .01)
        bag.box("glass", mx - .09, smooth(S, mx, 2) + .12, s * (w_at(mx) + .085), .006, .09, .15, 0)
        for a in axles:  # подкрылок, шина, диск
            zo = w_at(a) * .97
            lip = [(a + arch * math.cos(math.pi * k / 16), wheel + arch * math.sin(math.pi * k / 16)) for k in range(17)]
            for (x1, y1), (x2, y2) in zip(lip, lip[1:]):
                bag.quad("trim", (x1, y1, s * (zo + .008)), (x2, y2, s * (zo + .008)), (x2, y2, s * (zo - .32)), (x1, y1, s * (zo - .32)))
                bag.quad("trim", (x1, y1, s * (zo + .01)), ((x1 - a) * 1.07 + a, (y1 - wheel) * 1.07 + wheel, s * (zo + .01)), ((x2 - a) * 1.07 + a, (y2 - wheel) * 1.07 + wheel, s * (zo + .01)), (x2, y2, s * (zo + .01)))
                bag.quad("trim", (x1, y1, s * (zo - .32)), (x2, y2, s * (zo - .32)), (x2, wheel * .5, s * (zo - .32)), (x1, wheel * .5, s * (zo - .32)))
            wheel_at(bag, a, wheel, s * (zo - .015), s)

    # нос и корма: решётка, бамперы, пустые номера
    y0, b, w = S[-1][1], S[-1][2], S[-1][4]
    bag.box("trim", nose + .005, y0 + .09, 0, .06, .13, w * 1.55, .03)
    for k in range(3):
        bag.box("chrome", nose + .012, b - .05 - k * .045, 0, .012, .012, w * .9, 0)
    bag.box("trim", nose - .002, b - .095, 0, .02, .15, w * .96, .008)
    bag.box("chrome", nose + .042, y0 + .09, 0, .008, .09, .48, 0)
    y0, b, w = S[0][1], S[0][2], S[0][4]
    bag.box("trim", tail - .005, y0 + .09, 0, .06, .15, w * 1.6, .03)
    bag.box("chrome", tail - .038, b - .2, 0, .008, .1, .48, 0)
    for s in (-1, 1):
        bag.box("tail", tail - .012, b - .06, s * w * .74, .03, .1, w * .34, .012)
        bag.box("lamp", nose + .008, S[-1][2] - .07, s * S[-1][4] * .70, .03, .085, S[-1][4] * .42, .012)
        bag.box("chrome", tail - .02, S[0][1] + .03, s * w * .5, .08, .06, .1, .02)  # выхлоп

    if kind == "sport":  # антикрыло и вторая выхлопная пара
        bag.box("paint", tail + .2, .99, 0, .3, .05, 1.6, .02)
        for s in (-1, 1):
            bag.box("trim", tail + .26, .93, s * .55, .1, .1, .07, .01)
            bag.box("chrome", tail - .02, S[0][1] - .02, s * .3, .1, .08, .12, .025)
    # снег на крыше (спортивную перед выездом обмели)
    top = [] if kind == "sport" else [x for x in xs if rear[1] + .05 <= x <= wind[0] - .02]
    if len(top) > 1:
        def cap(x, k):
            t, tw = smooth(S, x, 3), min(smooth(S, x, 5), w_at(x) * .94)
            u = k / 6 * 2 - 1
            end = min(1, (x - top[0]) / .15, (top[-1] - x) / .15)
            return (x, t + .012 - .045 * u * u + (.075 if abs(u) < 1 else 0) * (1 - u ** 4) * max(0, end) ** .5, u * tw * .9)
        for a, b in zip(top, top[1:]):
            for k in range(6):
                bag.quad("snow", cap(a, k), cap(a, k + 1), cap(b, k + 1), cap(b, k))
    return bag


def wheel_at(bag, x, r, z, s, steps=24):
    """Колесо у борта z (s — с какой стороны): шина, обод, пять двойных спиц, тормозной диск."""
    def lathe(mat, profile):
        for (r1, d1), (r2, d2) in zip(profile, profile[1:]):
            for k in range(steps):
                a, b = 2 * math.pi * k / steps, 2 * math.pi * (k + 1) / steps
                q = [(x + r1 * math.cos(a), r + r1 * math.sin(a), z + s * d1), (x + r1 * math.cos(b), r + r1 * math.sin(b), z + s * d1),
                     (x + r2 * math.cos(b), r + r2 * math.sin(b), z + s * d2), (x + r2 * math.cos(a), r + r2 * math.sin(a), z + s * d2)]
                bag.quad(mat, *(q[::-1] if s > 0 else q))
    lathe("rubber", [(r * .72, -.2), (r * .94, -.2), (r, -.16), (r, .0), (r * .97, .03), (r * .9, .045), (r * .76, .04), (r * .71, .02)])
    lathe("alloy", [(r * .71, .02), (r * .69, .05), (r * .63, .045), (r * .61, -.02)])
    lathe("trim", [(r * .61, -.02), (r * .5, -.07), (.001, -.07)])
    lathe("chrome", [(r * .42, -.055), (r * .17, -.045)])
    lathe("alloy", [(r * .19, -.02), (r * .16, .03), (r * .07, .04), (.001, .042)])
    for k in range(5):
        for e in (-.17, .17):
            a = 2 * math.pi * k / 5 + e * .55 + .3
            b = 2 * math.pi * k / 5 + e + .3
            def at(rad, ang, d, side):
                return (x + rad * math.cos(ang) - side * math.sin(ang), r + rad * math.sin(ang) + side * math.cos(ang), z + s * d)
            q = [at(r * .15, a, .022, -.022), at(r * .63, b, .032, -.017), at(r * .63, b, .032, .017), at(r * .15, a, .022, .022)]
            bag.quad("alloy", *(q if s > 0 else q[::-1]))
            for side, rev in ((-1, False), (1, True)):
                q = [at(r * .15, a, .022, side * .022), at(r * .63, b, .032, side * .017), at(r * .61, b, -.01, side * .017), at(r * .17, a, -.02, side * .022)]
                bag.quad("alloy", *(q[::-1] if rev == (s > 0) else q))


def export():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    total = 0
    for kind in CARS:
        for mat, (verts, faces) in build(kind).parts.items():
            me = bpy.data.meshes.new(f"{kind}_{mat}")
            me.from_pydata(verts, [], faces)
            me.materials.append(material(mat))
            me.validate()
            # грани добавлялись по одной: склеиваем вершины, иначе кузов гранёный
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0015)
            bm.to_mesh(me)
            bm.free()
            me.shade_smooth()
            me.set_sharp_from_angle(angle=math.radians(38))
            o = bpy.data.objects.new(me.name, me)
            bpy.context.scene.collection.objects.link(o)
            total += sum(len(f) - 2 for f in faces)
    bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_yup=True, export_apply=True, export_normals=True, export_animations=False, export_cameras=False, export_lights=False, export_materials="EXPORT")
    print(f"треугольников на {len(CARS)} машины: {total}; {os.path.getsize(OUT) / 1e3:.0f} КБ")


export()
