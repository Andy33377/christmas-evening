"""
Общие заготовки помещений вокруг зала: комната, проём, окно, лестница и мебель. Из них собраны rooms_*.py.
Размеры сняты на глаз с фотографий 24.12.2026 (масштаб — плитка и двери). Вместе с моделью пишется план для прогулки:
где можно пройти, где препятствия и на какой высоте пол (src/lib/rooms/<часть>.json). Его не правят руками.
"""
import json, random, sys, zlib
from kit import *  # noqa: F401,F403
import kit

STACK = [Matrix.Identity(4)]
SURF, SMALL, WOODS, GLASS, LEAFY, BULBS = [], [], [], [], [], []
LUMPS, FAR = [], []  # снег сугробов — ему приложение рисует искры; FAR — поверхности со своей картинкой света (улица)
WALK = {"zones": [], "floors": [], "blocks": [], "rooms": [], "doors": [], "switches": [], "chairs": [], "spots": []}
MIRRORS = []  # зеркала маленьких комнат
LOOSE, SCREENS, ARTS = [], [], []  # створки и стулья двигаются в приложении, экраны оно рисует само
HUNG = {}  # картинки на створках: приложение вешает их на саму дверь
KIND = {}  # материал поверхности → фактура, которую дорисует приложение
rng = random.Random(2612)


def surf(name, color, kind):
    """Материал стен и полов. kind — имя фактуры (см. venue-rooms.ts)."""
    KIND[name] = kind
    return mat(name, color)


W_ = {k: mat(k, c) for k, c in dict(white=0xf3f1ec, plastic=0xf4f4f1, black=0x17181a, dark=0x2a2c30, grey=0x8c9095, steel=0xa9a79f, chrome=0xc9ccce, brown=0x5a3420, beech=0xc39a66, oak=0xb98d5a,
                                   greyoak=0xa5937d, orange=0xc9813f, cherry=0x9a4f2b, green=0x2f4238, red=0xb3342c, blue=0x2f66b0, yellow=0xf0c531, pink=0xe58fa6, paper=0xf7f4ea, card=0xb68a5a, glass=0x9fb0b2).items()}
C = type("C", (), W_)
door_wood = mat("wood_door", 0x6e3519, 0.6)
wood_kinds = {"wood_door", "beech", "oak", "greyoak", "orange", "cherry", "brown"}
night = mat("night", 0x24344f, emit=0.5)
panel_on, lamp_on = mat("panel_on", 0xfffcf5, emit=2.6), mat("lamp_on", 0xfff3dd, emit=2.6)


# ---------- расстановка ----------
class place:
    """Внутри блока координаты местные: x вправо, y вверх, z к зрителю. yaw — поворот против часовой, если смотреть сверху."""

    def __init__(self, x=0.0, y=0.0, z=0.0, yaw=0.0):
        self.m = Matrix.Translation(P(x, y, z)) @ Matrix.Rotation(yaw, 4, "Z")

    def __enter__(self):
        STACK.append(STACK[-1] @ self.m)

    def __exit__(self, *a):
        STACK.pop()


def put(o, to=None):
    o.matrix_world = STACK[-1] @ o.matrix_world
    name = o.data.materials[0].name
    (to if to is not None else LUMPS if name == "snow_lump" else WOODS if name in wood_kinds else SMALL).append(o)
    return o


def bx(w, h, d, x, y, z, m, bev=0.0, yaw=0.0, name=None, cut=0.55):
    """Брусок: размеры и центр. Большие грани режутся: свет запекается в вершинах, и на них видны тени."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts)
    if bev:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bev, min(w, h, d) * 0.45), segments=1, affect="EDGES")
    for ax, size in enumerate((w, d, h)):
        n = min(8, int(size / cut)) if cut else 0
        for k in range(1, n + 1):
            co, no = [0, 0, 0], [0, 0, 0]
            co[ax], no[ax] = -size / 2 + size * k / (n + 1), 1
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    me = bpy.data.meshes.new(name or m.name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(m)
    o = bpy.data.objects.new(name or m.name, me)
    o.matrix_world = Matrix.Translation(P(x, y, z)) @ Matrix.Rotation(yaw, 4, "Z")
    COL["DECOR"].objects.link(o)
    return put(o)


def pipe(pts, r, m, sides=5, closed=False):
    return put(tube("DECOR", m.name, [P(*q) for q in pts], r, sides, m, closed))


def cyl(x, z, y0, y1, r, m, r1=None, sides=12):
    """Стоячий цилиндр или конус."""
    return put(tube("DECOR", m.name, [P(x, y0, z), P(x, y1, z)], (lambda t: r + ((r1 if r1 is not None else r) - r) * t), sides, m))


def disc(x, y, z, r, d, m, sides=18, axis="z"):
    a, b = (P(x, y, z), P(x, y, z + d)) if axis == "z" else (P(x, y, z), P(x + d, y, z))
    return put(tube("DECOR", m.name, [a, b], r, sides, m))


def flat(pts, m, toward, to=None):
    return put(flat_to("DECOR", m.name, [P(*q) for q in pts], m, P(*toward)), to)


def words(text, size, m, x, y, z, yaw=0.0, font=None, align="CENTER", tilt=0.0):
    o = lettering("DECOR", "letters", text, size, m, P(x, y, z), yaw, font or SANS, align, 0.0, tilt)
    return put(o) if o else None


def bulb(p, r, m, detail=1):
    o = ball("ball", P(*p), r, m, detail)
    bpy.context.view_layer.update()
    return put(o)


def solid(w, d, x=0.0, z=0.0, tall=False, yaw=0.0):
    """Препятствие для прогулки: прямоугольник вокруг точки. tall — выше глаз, камера за него не заходит."""
    m = STACK[-1]
    c = m @ P(x, 0, z)
    a = m.to_euler().z + yaw
    WALK["blocks"].append({"x": c.x, "z": -c.y, "w": w, "d": d, "deg": -math.degrees(a), "y": c.z, **({"tall": 1} if tall else {})})


# ---------- комнаты ----------
ROOMS = []
OUT = {"N": (0, -1), "S": (0, 1), "W": (-1, 0), "E": (1, 0)}


class Side:
    """Стена комнаты: at(вдоль, вверх, от стены). Вдоль — настоящая координата x или z, вверх — от пола комнаты."""

    def __init__(self, room, key):
        self.room, self.key, self.holes = room, key, []
        r = room
        self.line = {"N": r.z0, "S": r.z1, "W": r.x0, "E": r.x1}[key]
        self.span = (r.x0, r.x1) if key in "NS" else (r.z0, r.z1)
        self.yaw = {"N": 0.0, "S": math.pi, "W": math.pi / 2, "E": -math.pi / 2}[key]

    def xyz(self, u, y, q=0.0):
        ox, oz = OUT[self.key]
        return (u, self.room.y + y, self.line - oz * q) if self.key in "NS" else (self.line - ox * q, self.room.y + y, u)

    def at(self, u, y, q=0.0):
        return P(*self.xyz(u, y, q))

    def slab(self, u0, u1, y0, y1, q0, q1, m, bev=0.0, cut=0.55):
        a, b = self.xyz(u0, y0, q0), self.xyz(u1, y1, q1)
        s = [abs(p - q) for p, q in zip(a, b)]
        return bx(s[0], s[1], s[2], *((p + q) / 2 for p, q in zip(a, b)), m, bev, cut=cut)

    def on(self, u, y=0.0, q=0.0):
        """Местные координаты предмета у стены: спиной к ней, лицом в комнату."""
        x, yy, z = self.xyz(u, y, q)
        return place(x, yy, z, self.yaw)

    def write(self, text, size, m, u, y, q=0.004, **kw):
        x, yy, z = self.xyz(u, y, q)
        return words(text, size, m, x, yy, z, self.yaw, **kw)


class Room:
    def __init__(self, name, x0, x1, z0, z1, y, h, sees=(), walk=True):
        self.name, self.x0, self.x1, self.z0, self.z1, self.y, self.h = name, x0, x1, z0, z1, y, h
        self.N, self.S, self.W, self.E = (Side(self, k) for k in "NSWE")
        self.mid = P((x0 + x1) / 2, y + min(1.4, h / 2), (z0 + z1) / 2)
        if walk:
            zone(x0, x1, z0, z1, y, h)
        WALK["rooms"].append({"name": name, "x0": x0, "x1": x1, "z0": z0, "z1": z1, "y": y, "h": h, "sees": list(sees)})
        self.look = None
        ROOMS.append(self)

    def at(self, x, z, yaw=0.0, y=0.0):
        return place(x, self.y + y, z, yaw)

    def finish(self, *a, **kw):
        """Отделка строится в самом конце, когда известны все проёмы. Параметры — как у build."""
        self.look = (a, kw)

    def flat_(self, col, name, y, m):
        """Пол или потолок заходит за стены на полсантиметра: иначе на стыке светится щель."""
        x0, x1, z0, z1 = self.x0 - 0.005, self.x1 + 0.005, self.z0 - 0.005, self.z1 + 0.005
        SURF.append(flat_to(col, name, [P(x0, y, z0), P(x1, y, z0), P(x1, y, z1), P(x0, y, z1)], m, self.mid))

    def build(self, floor, ceil, bands, skirting=None, bands_of=None):
        """bands — [(до какой высоты, материал), …] снизу вверх; bands_of — свои полосы для отдельных стен."""
        if floor:
            self.flat_("FLOOR", "floor", self.y, floor)
        if ceil:
            self.flat_("ROOF", "ceiling", self.y + self.h, ceil)
        for key in "NSWE":
            s, lo = getattr(self, key), 0.0
            for hi, m in (bands_of or {}).get(key, bands):
                hi = min(hi, self.h)
                holes = [(a, b, max(lo, c), min(hi, d)) for a, b, c, d in s.holes if d > lo and c < hi]
                whole = any(a <= s.span[0] and b >= s.span[1] and c <= lo and d >= hi for a, b, c, d in holes)
                if m and not whole:
                    SURF.append(holed_wall("WALLS", "wall_" + key, lambda u, y, s=s: s.at(u, y), (*s.span, lo, hi), holes, m, self.mid))
                lo = hi
            if skirting:
                for a, b in s.free(0.05):
                    s.slab(a, b, 0, skirting[0], 0, 0.014, skirting[1], cut=0)


def _free(self, y):
    """Отрезки стены без проёмов на высоте y."""
    at, out = self.span[0], []
    for a, b, c, d in sorted(self.holes):
        if c < y < d:
            if a - at > 0.03:
                out.append((at, a))
            at = max(at, b)
    if self.span[1] - at > 0.03:
        out.append((at, self.span[1]))
    return out


Side.free = _free
TRIM = []


def trim(side, y0, y1, q, m, lo=None, hi=None):
    """Рейка вдоль всей стены. Ставится в самом конце, когда известны все двери: иначе она перечёркивает проём."""
    TRIM.append((side, y0, y1, q, m, lo, hi))


def trims():
    for side, y0, y1, q, m, lo, hi in TRIM:
        for a, b in side.free((y0 + y1) / 2):
            a, b = a if lo is None else max(a, lo), b if hi is None else min(b, hi)
            if b - a > 0.05:
                side.slab(a, b, y0, y1, 0, q, m)
    TRIM.clear()


def zone(x0, x1, z0, z1, y, h, y1=None, name=None):
    """Где можно ходить: y — пол, y1 — его верх, если внутри есть ступени, h — потолок над полом."""
    WALK["zones"].append({"x0": x0, "x1": x1, "z0": z0, "z1": z1, "y0": y, "y1": y if y1 is None else y1, "c": y + h, **({"door": name} if name else {})})


def step(x0, x1, z0, z1, y):
    WALK["floors"].append({"x0": x0, "x1": x1, "z0": z0, "z1": z1, "y": y})


def opening(side, u0, u1, h, to, m, floor=None, other=None, y0=0.0, door=None, lintel=None):
    """Проём в стене до линии to. other — стена соседней комнаты: в ней появится такой же проём. Порог на уровне пола."""
    r = side.room
    side.holes.append((u0, u1, y0, h))
    if other:
        dy = r.y - other.room.y
        other.holes.append((u0, u1, y0 + dy, h + dy))
    q = abs(to - side.line)
    rim = [(u0, y0), (u0, h), (u1, h), (u1, y0)]
    mid = side.at((u0 + u1) / 2, (y0 + h) / 2, -q / 2)
    for (ua, ya), (ub, yb) in zip(rim, rim[1:] + rim[:1]):
        low = ya == yb == y0
        if low and not floor:
            continue
        up = 0.002 if low else 0
        SURF.append(flat_to("WALLS", "reveal", [side.at(ua, ya + up, 0.002), side.at(ub, yb + up, 0.002), side.at(ub, yb + up, -q - 0.002), side.at(ua, ya + up, -q - 0.002)], floor if low else m, mid))
    if y0 == 0.0 and door is not False:
        a, b = sorted((side.line, to))
        ys = [r.y, other.room.y if other else r.y]
        box_ = (u0, u1, a - 0.5, b + 0.5) if side.key in "NS" else (a - 0.5, b + 0.5, u0, u1)
        zone(*box_, min(ys), h + r.y - min(ys), max(ys))
        step(*((u0, u1, a, b) if side.key in "NS" else (a, b, u0, u1)), r.y)


def frame(side, u0, u1, h, m, w=0.06, d=0.03, y0=0.0):
    """Наличник вокруг проёма."""
    side.slab(u0 - w, u0, y0, h + w, 0, d, m)
    side.slab(u1, u1 + w, y0, h + w, 0, d, m)
    side.slab(u0, u1, h, h + w, 0, d, m)


# ---------- то, что двигается ----------
def lift(build):
    """Построить предмет отдельно от остальных: возвращает его детали и препятствия."""
    a, b, c, n = len(SMALL), len(WOODS), len(LUMPS), len(WALK["blocks"])
    build()
    objs, blocks = SMALL[a:] + WOODS[b:] + LUMPS[c:], WALK["blocks"][n:]
    del SMALL[a:], WOODS[b:], LUMPS[c:], WALK["blocks"][n:]
    return objs, blocks


def seat(kind, build):
    """Стул, который можно сдвинуть. У одинаковых стульев (kind) в файле одна сетка на всех."""
    objs, blocks = lift(build)
    m = STACK[-1]
    p = m @ P(0, 0, 0)
    LOOSE.append((f"CHAIR_{kind}", m.copy(), objs))
    WALK["chairs"].append({"kind": kind, "x": p.x, "y": p.z, "z": -p.y, "yaw": m.to_euler().z, "w": blocks[0]["w"], "d": blocks[0]["d"]})


def door(name, hinge, latch, h, swing_, build, y=0.0, opened=True, pair=None):
    """Створка на петлях: hinge и latch — (x, z) косяков, swing_ — куда и на сколько градусов открывается (плюс — против часовой, если смотреть сверху).
    build(ширина, высота) строит её от петли по +x."""
    dx, dz = latch[0] - hinge[0], latch[1] - hinge[1]
    w, shut = math.hypot(dx, dz) - 0.012, math.atan2(-dz, dx)
    ajar = shut + math.radians(swing_)
    n = len(ARTS)
    with place(hinge[0], y, hinge[1], ajar if opened else shut):
        objs, _ = lift(lambda: build(w, h))
        LOOSE.append((f"DOOR_{name}", STACK[-1].copy(), objs))
    if ARTS[n:]:
        HUNG[name] = ARTS[n:]
        del ARTS[n:]
    WALK["doors"].append({"id": name, "x": hinge[0], "y": y, "z": hinge[1], "w": w, "h": h, "shut": shut, "open": ajar, "on": int(opened), **({"pair": pair} if pair else {})})


def closet(side, u, build, name, inside, w=0.82, h=2.04, size=(1.2, 1.1, 2.3), shift=0.0, y=0.0, turn_=100, flip=False, wall=None, floor=None, ceil_=None, bands=None, gap=0.14, q=0.0, sky=False):
    """Дверь и маленькая комната за ней: чулан, туалет, щитовая. Что там на самом деле, мы не видели — это заготовка, а не план здания.
    size — ширина вдоль стены, глубина, высота; shift — сдвиг комнаты вдоль стены; flip — петли с другой стороны.
    build(ширина, высота, s) строит створку, s — с какой стороны от неё исходная комната: +1 — лицом в +z.
    inside(комната, ключ дальней стены) обставляет. Свет общий с комнатой, из которой ведёт дверь. sky — без потолка, там двор."""
    r, (ox, oz), k = side.room, OUT[side.key], side.key
    u0, u1 = u - w / 2, u + w / 2
    near = side.line + (ox + oz) * gap
    far = near + (ox + oz) * size[1]
    a, b = u + shift - size[0] / 2, u + shift + size[0] / 2
    lo, hi = sorted((near, far))
    box_ = (a, b, lo, hi) if k in "NS" else (lo, hi, a, b)
    seen = next((q_["sees"] for q_ in WALK["rooms"] if q_["name"] == r.name), [])
    c = Room(r.name, *box_, r.y + y, size[2], seen)
    opening(side, u0, u1, y + h + 0.02, near, wall, floor, getattr(c, {"N": "S", "S": "N", "W": "E", "E": "W"}[k]), y0=y)
    if y:
        l0, l1 = sorted((side.line, near))
        gate_ = (u0, u1, l0, l1) if k in "NS" else (l0, l1, u0, u1)
        step(*gate_, r.y + y)
        zone(*(v + d * (0.5 if (i < 2) == (k in "WE") else 0) for i, (v, d) in enumerate(zip(gate_, (-1, 1, -1, 1)))), r.y, h + y, r.y + y)
    c.finish(floor, None if sky else ceil_, bands or [(size[2], wall)])
    p, l_ = side.xyz(u1 - 0.008 if flip else u0 + 0.008, y, q), side.xyz(u0 + 0.008 if flip else u1 - 0.008, y, q)
    dx, dz = l_[0] - p[0], l_[2] - p[2]
    way = 1 if dx * oz + dz * -ox > 0 else -1  # створка открывается туда, где человек стоял
    face = 1 if side.yaw == 0 and dx > 0 or side.yaw == math.pi and dx < 0 or side.key == "W" and dz < 0 or side.key == "E" and dz > 0 else -1
    door(name, (p[0], p[2]), (l_[0], l_[2]), h, way * turn_, lambda w_, h_: build(w_, h_, face), y=r.y + y, opened=False)
    inside(c, k)
    return c


def garment(m, ln, wide=0.42, thick=0.1, sleeves=True, y=0.0):
    """Одежда на крючке или плечиках: плечи, складки, расклёшенный низ, рукава. Верх в начале координат, лицом в +z."""
    def body(i, j):  # i — вокруг, j — сверху вниз
        a = i * 2 * math.pi
        w = wide / 2 * (0.32 + 0.68 * min(1, j / 0.1) ** 0.6) * (1 - 0.1 * math.sin(math.pi * min(1, j * 1.4)) + 0.1 * j)
        d = thick / 2 * (0.6 + 0.5 * j) * (1 + 0.28 * j * math.sin(a * 5 + 1))
        return P(w * math.cos(a), y - 0.05 * min(1, j / 0.1) - ln * j, d * math.sin(a))
    put(grid("DECOR", "garment", 24, 9, body, m))
    if sleeves:
        for s in (-1, 1):
            put(tube("DECOR", "sleeve", [P(s * wide * 0.44, y - 0.07, 0), P(s * wide * 0.53, y - 0.3, 0.012), P(s * wide * 0.55, y - 0.62, 0.03)], lambda t: thick * (0.52 - 0.12 * t), 10, m))
        pipe([(-0.06, y + 0.0, thick * 0.3), (0, y - 0.05, thick * 0.42), (0.06, y + 0.0, thick * 0.3), (0, y + 0.015, -thick * 0.25)], 0.016, m, 6, True)
        pipe([(0, y - 0.06, thick * 0.38), (0, y - ln * 0.96, thick * 0.6)], 0.004, C.steel, 4)


def store(seed=1, m=None, stuff=(0xb68a5a, 0x5c7f9a, 0xd9d6cc, 0x7b4a35, 0x6b8f5a)):
    """Чулан: стеллаж с коробками у дальней стены, ведро и швабра."""
    def inside(r, k):
        g = random.Random(seed)
        s = getattr(r, k)
        a, b = s.span
        w = b - a - 0.16
        with s.on((a + b) / 2):
            ys = shelves(w, min(1.9, r.h - 0.3), 0.34, 4, m or C.greyoak)
            for y in ys[:-1]:
                x = -w / 2 + 0.05
                while x < w / 2 - 0.2:
                    bw, bh = g.uniform(0.16, 0.34), g.uniform(0.14, 0.3)
                    if x + bw > w / 2 - 0.04:
                        break
                    if g.random() < 0.82:
                        boxes(x + bw / 2, 0.18, [(bw, bh, 0.26, g.choice(stuff), 0)], y + 0.004)
                        bx(bw * 0.42, 0.045, 0.002, x + bw / 2, y + bh * 0.55, 0.3115, C.paper, cut=0)
                    x += bw + g.uniform(0.02, 0.07)
        side_ = getattr(r, "E" if k in "NS" else "S")
        q = side_.span[0] if (OUT[k][0] + OUT[k][1]) > 0 else side_.span[1]
        t = q + (0.3 if (OUT[k][0] + OUT[k][1]) > 0 else -0.3)
        with side_.on(t):
            cyl(0, 0.16, 0.0, 0.24, 0.1, C.blue, 0.13, 12)
            pipe([(0.02, 0.05, 0.16), (0.03, 1.35, 0.04)], 0.011, C.oak, 5)
            bx(0.26, 0.05, 0.1, 0.02, 0.27, 0.16, mat("mop", 0x8d97b0), 0.02, cut=0)
        near_ = getattr(r, "W" if k in "NS" else "N")  # напротив — крючки с халатом, сумкой и веником
        q = near_.span[0] if (OUT[k][0] + OUT[k][1]) > 0 else near_.span[1]
        d_ = 1 if (OUT[k][0] + OUT[k][1]) > 0 else -1
        near_.slab(*sorted((q + d_ * 0.14, q + d_ * 0.6)), 1.6, 1.68, 0, 0.018, C.oak, cut=0)
        for i, c in enumerate((0x4f6f8f, 0xa88b5c)):
            with near_.on(q + d_ * (0.25 + i * 0.24), 1.62, 0.02):
                pipe([(0, 0.02, 0), (0, 0, 0.05), (0, 0.03, 0.06)], 0.006, C.steel, 5)
                garment(mat(f"apron_{c:x}", c), 0.62 - 0.22 * i, 0.24, 0.05, sleeves=False)
        lamp(r, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, min(20, 11 * (r.x1 - r.x0) * (r.z1 - r.z0)), 0.09)  # в тесном чулане та же лампа слепит
    return inside


def tech(r, k):
    """Щитовая: электрический щит, трубы под потолком, вентили."""
    s = getattr(r, k)
    a, b = s.span
    g_ = mat("shield_grey", 0xb9bdbd)
    with s.on(a + 0.55, 1.05):
        bx(0.6, 0.85, 0.18, 0, 0.35, 0.095, g_, 0.008, cut=0)
        bx(0.54, 0.79, 0.012, 0, 0.35, 0.19, mat("shield_door", 0xc6caca), 0.004, cut=0)
        bx(0.02, 0.09, 0.02, 0.22, 0.35, 0.2, C.black, cut=0)
        flat([(-0.09, 0.44, 0.198), (0.09, 0.44, 0.198), (0.0, 0.6, 0.198)], C.yellow, (0, 0.5, 2))
        bx(0.012, 0.07, 0.002, 0, 0.51, 0.2, C.black, cut=0)
    for i, c in enumerate((0xb9b4a8, 0x8a2f28, 0x35587e)):
        y = 1.95 - i * 0.13
        pipe([s.xyz(a + 0.02, y, 0.07 + i * 0.02), s.xyz(b - 0.3 - i * 0.14, y, 0.07 + i * 0.02), s.xyz(b - 0.3 - i * 0.14, 0.02, 0.07 + i * 0.02)], 0.028, mat(f"pipe_{c:x}", c), 7)
        v = s.xyz(b - 0.3 - i * 0.14, 0.95 + i * 0.16, 0.13 + i * 0.02)
        bulb(v, 0.045, C.red)
    lamp(r, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, 10, 0.1)


def toilet(r, k):
    """Туалет: унитаз у дальней стены, раковина с зеркалом сбоку."""
    s = getattr(r, k)
    a, b = s.span
    w = mat("ceramic", 0xf6f7f5)
    with s.on((a + b) / 2):
        bx(0.38, 0.36, 0.17, 0, 0.6, 0.1, w, 0.03, cut=0)
        disc_y(0, 0.785, 0.1, 0.02, 0.012, C.chrome, 10)
        put(tube("DECOR", "bowl", [P(0, 0.0, 0.34), P(0, 0.16, 0.34), P(0, 0.3, 0.38), P(0, 0.4, 0.4)], lambda t: 0.12 + 0.075 * t * t, 18, w))
        bx(0.2, 0.36, 0.2, 0, 0.18, 0.2, w, 0.03, cut=0)
        put(tube("DECOR", "seat", [P(0, 0.4, 0.4), P(0, 0.43, 0.4)], 0.205, 20, C.plastic))
        put(tube("DECOR", "hole", [P(0, 0.431, 0.42), P(0, 0.433, 0.42)], 0.125, 18, mat("bowl_in", 0xd3dcde)))
        solid(0.42, 0.62, 0, 0.31)
    with s.on(b - 0.16, 0.72):
        disc(0, 0, 0.03, 0.055, 0.1, C.paper, 14)
    side_ = getattr(r, "E" if k in "NS" else "N")
    m_ = sum(side_.span) / 2 - (OUT[k][0] + OUT[k][1]) * 0.28
    with side_.on(m_):
        bx(0.42, 0.13, 0.3, 0, 0.82, 0.16, w, 0.05, cut=0)
        bx(0.32, 0.01, 0.2, 0, 0.886, 0.17, mat("bowl_in", 0xd3dcde), 0.004, cut=0)
        cyl(0, 0.1, 0.0, 0.76, 0.06, w, 0.05, 12)
        pipe([(0, 0.88, 0.05), (0, 1.02, 0.06), (0, 1.03, 0.16)], 0.011, C.chrome, 6)
        mirror(0.44, 0.6, 0, 1.5)
        bx(0.46, 0.018, 0.12, 0, 1.14, 0.062, C.white, 0.004, cut=0)  # полочка: мыло, стакан, веточка
        cyl(-0.15, 0.065, 1.149, 1.25, 0.026, mat("soap", 0x7fb3a6), 0.026, 12)
        pipe([(-0.15, 1.25, 0.065), (-0.15, 1.29, 0.065), (-0.15, 1.29, 0.105)], 0.006, C.chrome, 5)
        cyl(0.16, 0.065, 1.149, 1.21, 0.028, C.white, 0.034, 12)
        leafy(0.16, 1.2, 0.065, 0.06, 0.12, 6, 0.06, 0.02, seed=3, stems=4)
        solid(0.42, 0.32, 0, 0.16)
    d_ = OUT[k][0] + OUT[k][1]
    with side_.on(m_ + d_ * 0.36, 1.12):  # полотенце на кольце
        pipe([(0.07 * math.cos(q), 0.07 * math.sin(q), 0.03) for q in (k_ * math.pi / 6 for k_ in range(12))], 0.006, C.chrome, 5, True)
        garment(mat("towel", 0xb9544a), 0.4, 0.2, 0.04, sleeves=False, y=-0.03)
    with s.on(a + 0.17, 0, 0.16):  # ёршик и ведёрко
        cyl(0, 0, 0, 0.13, 0.05, C.white, 0.055, 12)
        cyl(0, 0, 0.13, 0.42, 0.008, C.chrome, sides=6)
    with s.on(b - 0.15, 0, 0.17):
        cyl(0, 0, 0, 0.26, 0.085, C.steel, 0.1, 14)
        disc_y(0, 0.26, 0, 0.104, 0.014, C.dark, 14)
    with s.on((a + b) / 2, 1.62):
        canvas("landing", 0.34, 0.34, 0.02, C.oak, 0.02)
    with s.on((a + b) / 2, 0, 0.78):
        bx(0.56, 0.014, 0.36, 0, 0.012, 0, mat("bath_mat", 0x7f8f9a), 0.005)
    lamp(r, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, 17, 0.11)


def bowl():
    """Унитаз с бачком, спиной к z=0."""
    w = mat("ceramic", 0xf6f7f5)
    bx(0.38, 0.36, 0.17, 0, 0.6, 0.1, w, 0.03, cut=0)
    disc_y(0, 0.785, 0.1, 0.02, 0.012, C.chrome, 10)
    put(tube("DECOR", "bowl", [P(0, 0.0, 0.34), P(0, 0.16, 0.34), P(0, 0.3, 0.38), P(0, 0.4, 0.4)], lambda t: 0.12 + 0.075 * t * t, 18, w))
    bx(0.2, 0.36, 0.2, 0, 0.18, 0.2, w, 0.03, cut=0)
    put(tube("DECOR", "seat", [P(0, 0.4, 0.4), P(0, 0.43, 0.4)], 0.205, 20, C.plastic))
    put(tube("DECOR", "hole", [P(0, 0.431, 0.42), P(0, 0.433, 0.42)], 0.125, 18, mat("bowl_in", 0xd3dcde)))
    solid(0.42, 0.62, 0, 0.31)


def cabin(r, k):
    """Кабинка: унитаз, бумага, ёршик и ведёрко."""
    s = getattr(r, k)
    a, b = s.span
    with s.on((a + b) / 2):
        bowl()
    with s.on(b - 0.16, 0.72):
        disc(0, 0, 0.03, 0.055, 0.1, C.paper, 14)
    with s.on(a + 0.15, 0, 0.16):
        cyl(0, 0, 0, 0.13, 0.05, C.white, 0.055, 12)
        cyl(0, 0, 0.13, 0.42, 0.008, C.chrome, sides=6)
    with s.on(b - 0.14, 0, 0.17):
        cyl(0, 0, 0, 0.26, 0.085, C.white, 0.1, 14)
    lamp(r, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, 15, 0.11)


def vanity(w=0.56):
    """Раковина на бежевом шкафчике: ящик с прорезью, две дверцы, ножки, смеситель и мыло. Спиной к z=0."""
    cer, wood_, slot = mat("ceramic", 0xf6f7f5), mat("vanity", 0xe6d8bd), mat("vanity_slot", 0x8f8674)
    bx(w - 0.04, 0.58, 0.38, 0, 0.42, 0.2, wood_, 0.006, cut=0)  # без лишних точек: под прорезью они запеклись бы чёрными
    bx(w - 0.05, 0.004, 0.004, 0, 0.5, 0.392, slot, cut=0)
    bx(0.004, 0.36, 0.004, 0, 0.315, 0.392, slot, cut=0)
    bx(w * 0.42, 0.028, 0.004, 0.04, 0.535, 0.392, slot, cut=0)
    for x in (-w / 2 + 0.06, w / 2 - 0.06):
        for z in (0.06, 0.34):
            cyl(x, z, 0, 0.13, 0.015, C.steel, sides=8)
    # чаша с выпуклым передним краем: сверху овал, внутри углубление
    n = 20
    edge = [(-w / 2, 0.005)] + [(-w / 2 + w * i / n, 0.36 + 0.11 * math.sin(math.pi * i / n) ** 0.7) for i in range(n + 1)] + [(w / 2, 0.005)]
    m = len(edge)
    ring = lambda k, y: [P(x * k, y, 0.005 + (z - 0.005) * k) for x, z in edge]
    v = ring(0.86, 0.711) + ring(0.9, 0.73) + ring(1, 0.83)
    hole = [(0.72 * (x if abs(x) > 1e-6 else 0), 0.1 + (z - 0.005) * 0.68) for x, z in edge]
    v += [P(x, 0.832, z) for x, z in hole] + [P(x * 0.6, 0.745, 0.13 + (z - 0.1) * 0.55) for x, z in hole]
    f = [(i + k * m, (i + 1) % m + k * m, (i + 1) % m + (k + 1) * m, i + (k + 1) * m) for k in range(4) for i in range(m)] + [tuple(range(4 * m, 5 * m)), tuple(reversed(range(m)))]
    put(recalc(add("DECOR", "basin", v, f, cer)))
    disc_y(0, 0.7455, 0.24, 0.018, 0.004, C.steel, 12)
    cyl(0, 0.055, 0.83, 0.9, 0.022, C.chrome, 0.02, 12)
    pipe([(0, 0.885, 0.06), (0, 0.91, 0.1), (0, 0.9, 0.17)], 0.013, C.chrome, 7)
    pipe([(0, 0.9, 0.055), (0.0, 0.95, 0.035)], 0.009, C.chrome, 6)
    for x, c_ in ((-w * 0.33, 0xd98f7c), (w * 0.33, 0xd98a2e)):
        cyl(x, 0.06, 0.832, 0.93, 0.026, mat(f"soap_{c_:x}", c_), 0.022, 12)
        cyl(x, 0.06, 0.93, 0.97, 0.006, C.white, sides=6)
        bx(0.018, 0.012, 0.045, x, 0.973, 0.072, C.white, 0.003, cut=0)
    solid(w, 0.46, 0, 0.23)


def urinal():
    """Писсуар: овальная чаша, над ней кран с трубкой. Спиной к z=0."""
    w = mat("ceramic", 0xf6f7f5)
    n = 26
    rim = [(0.17 * math.sin(a) * (1 - 0.22 * math.cos(a)), 0.9 + 0.31 * math.cos(a)) for a in (2 * math.pi * i / n for i in range(n))]
    lay_ = [(1.0, 0.01), (1.02, 0.12), (1.0, 0.24), (0.82, 0.25), (0.74, 0.2), (0.5, 0.08)]
    v = [P(x * k, 0.9 + (y - 0.9) * k, z + (0.07 if y < 0.8 else 0) * min(1, z * 6) * (0.8 - y) / 0.21) for k, z in lay_ for x, y in rim]
    f = [(i + q * n, (i + 1) % n + q * n, (i + 1) % n + (q + 1) * n, i + (q + 1) * n) for q in range(len(lay_) - 1) for i in range(n)] + [tuple(range((len(lay_) - 1) * n, len(lay_) * n))]
    put(recalc(add("DECOR", "urinal", v, f, w)))
    pipe([(0, 1.2, 0.05), (0, 1.36, 0.05), (0, 1.36, 0.01)], 0.011, C.chrome, 7)
    disc(0, 1.38, 0.02, 0.03, 0.07, C.chrome, 14)
    solid(0.4, 0.36, 0, 0.18)


def mirror(w, h, x, y):
    """Зеркало в тонкой раме, спиной к z=0. Отражение рисует приложение: снимок комнаты вокруг человека."""
    bx(w + 0.04, h + 0.04, 0.014, x, y, 0.009, C.steel, 0.004, cut=0)
    put(flat_to("DECOR", "glass_plate", [P(x + a * w / 2, y + b * h / 2, 0.0175) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], mat("mirror_dark", 0x262c2e), P(x, y, 1)), MIRRORS)


def coats(r, k):
    """Гардероб: штанга с куртками, полка с шапками."""
    s = getattr(r, k)
    a, b = s.span
    pipe([s.xyz(a + 0.02, 1.62, 0.28), s.xyz(b - 0.02, 1.62, 0.28)], 0.014, C.steel, 6)
    s.slab(a + 0.02, b - 0.02, 1.76, 1.785, 0, 0.36, C.oak)
    g = random.Random(5)
    n = int((b - a - 0.2) / 0.135)
    for i in range(n):
        c = (0x4f6485, 0x8a5f45, 0x9a4747, 0x5f7a60, 0xa39b8c, 0x4a4d57, 0xb08a4e)[(i * 3 + 1) % 7]
        ln = g.uniform(0.72, 1.0)
        with s.on(a + 0.16 + i * 0.135, 1.53, 0.28):
            pipe([(0, 0.02, 0), (0, 0.085, 0), (0, 0.11, 0.02), (0, 0.095, 0.035)], 0.004, C.steel, 4)
            with place(0, 0, 0, math.pi / 2 + g.uniform(-0.16, 0.16)):
                garment(mat(f"coat_{c:x}", c), ln, 0.42, 0.1)
    for i, c in enumerate((0x2a2422, 0x5b3a28, 0x2f3338)):  # обувь на полу
        for q in (-0.055, 0.055):
            with s.on(a + 0.28 + i * 0.4 + q, 0, 0.26):
                put(grid("DECOR", "boot", 14, 6, lambda i_, j: P(0.045 * math.cos(i_ * 6.2832) * math.cos(j * 1.4), 0.004 + 0.1 * j, (0.12 * math.sin(i_ * 6.2832) + 0.02) * math.cos(j * 1.1)), mat(f"boot_{c:x}", c)))
                cyl(0, -0.05, 0.05, 0.24, 0.045, mat(f"boot_{c:x}", c), 0.05, 10)
    for i, c in enumerate((0xb3342c, 0xd9d6cc, 0x2f4238)):
        with s.on(a + 0.3 + i * 0.36, 1.79, 0.18):
            put(grid("DECOR", "hat", 12, 5, lambda i_, j: P(0.11 * math.cos(j * 1.57) * math.cos(i_ * 6.2832), 0.14 * math.sin(j * 1.57), 0.11 * math.cos(j * 1.57) * math.sin(i_ * 6.2832)), mat(f"hat_{c:x}", c)))
            put(tube("DECOR", "brim", [P(0, 0, 0), P(0, 0.045, 0)], 0.118, 16, mat(f"hat_{c:x}", c)))
            bulb((0, 0.15, 0), 0.03, C.paper, 2)
    lamp(r, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, 18, 0.1)


def switch(side, u, *rooms, y=1.02, m=None):
    """Выключатель у двери: гасит свет в названных комнатах."""
    m = m or C.plastic
    side.slab(u - 0.041, u + 0.041, y, y + 0.082, 0.001, 0.011, m, 0.003, cut=0)
    side.slab(u - 0.026, u + 0.026, y + 0.013, y + 0.069, 0.011, 0.017, m, 0.002, cut=0)
    x, yy, z = side.xyz(u, y + 0.04, 0)
    WALK["switches"].append({"x": x, "y": yy, "z": z, "yaw": side.yaw, "rooms": list(rooms or (side.room.name,))})


def screen(name, w, h):
    """Светящийся экран лицом в +z, середина в начале координат: картинку на него выводит приложение."""
    o = flat_to("DECOR", f"SCREEN_{name}", [P(-w / 2, -h / 2, 0), P(w / 2, -h / 2, 0), P(w / 2, h / 2, 0), P(-w / 2, h / 2, 0)], mat("screen", 0x10151c), P(0, 0, 1))
    layer = o.data.uv_layers.new(name="uv")
    for l in o.data.loops:
        v = o.data.vertices[l.vertex_index].co
        layer.data[l.index].uv = (v.x / w + 0.5, v.z / h + 0.5)
    o.matrix_world = STACK[-1] @ o.matrix_world
    SCREENS.append(o)


def art_mesh(name):
    """Картинки: свет — по вершинам на белом, рисунок накладывает приложение."""
    plain = mat("art_white", 0xffffff)
    for q in ARTS:
        q.data.materials.clear()
        q.data.materials.append(plain)
    o = join(ARTS, name)
    o.data.color_attributes.active_color = o.data.color_attributes.new("bake", "FLOAT_COLOR", "CORNER")
    bake_vertices(o)
    return o


def mirrors(chunk):
    if not MIRRORS:
        return []
    o = join(MIRRORS, f"MIRROR_{chunk}")
    MIRRORS.clear()
    o.data.color_attributes.active_color = o.data.color_attributes.new("bake", "FLOAT_COLOR", "CORNER")
    bake_vertices(o)
    return [o]


def hung():
    """Картинки на дверях, каждая дверь отдельно: ART_door_<дверь>"""
    out = []
    for name, objs in HUNG.items():
        ARTS[:] = objs
        out.append(art_mesh(f"ART_door_{name}"))
    ARTS.clear()
    return out


def even(colors, base):
    """Створку запекают в одном положении, у стены или в проёме, и тень от него остаётся на ней чёрным пятном навсегда.
    Свет по створке выравниваем: общий тон от лучше освещённых мест, от своей тени — четверть."""
    out = colors.copy()
    lum = colors[:, :3].sum(1) / np.maximum(base.sum(1), 1e-3)
    tone = max(np.percentile(lum, 70), 0.3)
    tint = colors[:, :3][lum >= tone].sum(0) / np.maximum(base[lum >= tone].sum(0), 1e-3) if (lum >= tone).any() else np.full(3, tone)
    tint *= tone / max(tint.mean(), 1e-3)
    out[:, :3] = np.clip(base * tint * (0.75 + 0.25 * np.clip(lum / tone, 0.2, 1.3))[:, None], 0, 1)
    return out


def split_loose():
    """Запечь подвижные предметы на своих местах и разложить обратно: каждая створка и по одному стулу каждого вида."""
    for i, (_, _, objs) in enumerate(LOOSE):
        for k, o in enumerate(objs):
            while o.data.uv_layers:
                o.data.uv_layers.remove(o.data.uv_layers[0])
            o.data.attributes.new("part", "INT", "POINT").data.foreach_set("value", [i * 1000 + k] * len(o.data.vertices))
    o = join([q for _, _, objs in LOOSE for q in objs], "MOVE")
    o.data.color_attributes.active_color = o.data.color_attributes.new("bake", "FLOAT_COLOR", "CORNER")
    bake_vertices(o)
    final.pop("MOVE")
    me = o.data
    co, part, col = np.empty(len(me.vertices) * 3, np.float32), np.empty(len(me.vertices), np.int32), np.empty(len(me.loops) * 4, np.float32)
    me.vertices.foreach_get("co", co)
    me.attributes["part"].data.foreach_get("value", part)
    me.color_attributes["bake"].data.foreach_get("color", col)
    co, col, faces = co.reshape(-1, 3), col.reshape(-1, 4), {}
    for f in me.polygons:
        q = int(part[f.vertices[0]])
        faces.setdefault(q // 1000, []).append((q % 1000, f.index))
    base = [np.array(q.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value[:3], np.float32) for q in me.materials]
    kinds, out = {}, []
    for i, (name, m, _) in enumerate(LOOSE):
        polys = [me.polygons[k] for _, k in sorted(faces[i])]
        colors = np.concatenate([col[p.loop_start:p.loop_start + p.loop_total] for p in polys])
        if name.startswith("DOOR_"):
            colors = even(colors, np.concatenate([np.tile(base[p.material_index], (p.loop_total, 1)) for p in polys]))
        kinds.setdefault(name, []).append((m, polys, colors))
    for name, same in kinds.items():
        m, polys, _ = same[0]
        levels = [c[:, :3].mean(0) for _, _, c in same]
        mean = sum(levels) / len(levels)
        colors = sum(np.clip(c[:, :3] * (mean / np.maximum(l_, 1e-3)), 0, 1) for (_, _, c), l_ in zip(same, levels)) / len(same)
        used = sorted({v for p in polys for v in p.vertices})
        at, back = {v: k for k, v in enumerate(used)}, m.inverted()
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([tuple(back @ Vector(co[v])) for v in used], [], [[at[v] for v in p.vertices] for p in polys])
        a = mesh.color_attributes.new("bake", "FLOAT_COLOR", "CORNER")
        a.data.foreach_set("color", np.concatenate([colors, np.ones((len(colors), 1), np.float32)], 1).astype(np.float32).ravel())
        mesh.color_attributes.active_color = a
        n = bpy.data.objects.new(name, mesh)
        scene.collection.objects.link(n)
        final[name] = baked_material(name)
        if name.startswith("CHAIR_"):
            n["light"] = [round(float(v), 3) for l_ in levels for v in l_ / np.maximum(mean, 1e-3)]
        out.append(n)
    bpy.data.objects.remove(o)
    return out


# ---------- двери ----------
def swing(side, hinge, y=0.0, q=0.0, yaw=0.0):
    x, yy, z = side.xyz(hinge, y, q)
    return place(x, yy, z, side.yaw + yaw)


def panel_door(w, h, m, inset=None, rows=((0.12, 0.5, 2), (0.56, 0.62, 2), (0.68, 0.95, 2)), glass=None, handle=C.steel, d=0.045, side=1, block=True):
    """Филёнчатая створка от петли в начале координат по +x (side=-1 — в другую сторону). rows — (низ, верх в долях высоты, сколько в ряд)."""
    bx(w, h, d, side * w / 2, h / 2 + 0.008, 0, m, 0.004, name="leaf")
    st = 0.09
    for lo, hi, n in rows:
        cw = (w - st * 2 - 0.05 * (n - 1)) / n
        for k in range(n):
            x = side * (st + cw * (k + 0.5) + 0.05 * k)
            for s in (-1, 1):
                bx(cw, h * (hi - lo) - 0.05, 0.012, x, h * (lo + hi) / 2, s * (d / 2 + 0.004), inset or m, 0.008, name="panel", cut=0)
    for g in glass or ():
        for s in (-1, 1):
            bx(g[2], g[3], 0.014, side * g[0], g[1], s * (d / 2 + 0.006), g[4] if len(g) > 4 else C.glass, name="pane", cut=0)
    for s in (-1, 1):
        bx(0.04, 0.2, 0.008, side * (w - 0.055), 1.0, s * (d / 2 + 0.008), handle, name="plate", cut=0)
        bx(0.12, 0.02, 0.02, side * (w - 0.1), 1.03, s * (d / 2 + 0.05), handle, 0.005, name="handle", cut=0)
    if block:
        solid(w, 0.1, side * w / 2, 0, True)


OLD_ROWS = ((0.03, 0.17, 3), (0.19, 0.42, 3), (0.44, 0.5, 3), (0.52, 0.82, 3), (0.84, 0.96, 3))


def old_door(w, h, side=1, amber=0xb8862f):
    """Деревянная дверь пятью рядами филёнок, по углам янтарные стёкла: столовая, кухня, кладовая."""
    a = mat("amber", amber)
    k, y0, y1 = (w - 0.28) / 3, h * 0.1, h * 0.9
    panel_door(w, h, door_wood, rows=OLD_ROWS, glass=[(0.09 + k / 2, y1, k - 0.02, h * 0.085, a), (w - 0.09 - k / 2, y1, k - 0.02, h * 0.085, a), (0.09 + k / 2, y0, k - 0.02, h * 0.1, a), (w - 0.09 - k / 2, y0, k - 0.02, h * 0.1, a)], side=side)


def steel_door(w, h, color=0x3a302c, side=1, trim=True):
    """Железная дверь с выбитым узором."""
    m, t = mat(f"steel_{color:x}", color), mat(f"steel_t{color:x}", color + 0x0a0a0a)
    bx(w, h, 0.06, side * w / 2, h / 2 + 0.01, 0, m, 0.004, name="leaf")
    if trim:
        for s in (-1, 1):
            for lo, hi in ((0.06, 0.4), (0.46, 0.94)):
                a, b, x0, x1 = h * lo, h * hi, 0.14, w - 0.14
                arch = [(x0, a), (x1, a), (x1, b - 0.12), ((x0 + x1) / 2 + 0.12, b), ((x0 + x1) / 2 - 0.12, b), (x0, b - 0.12)]
                for in_ in (0, 0.07):
                    cx, cy = (x0 + x1) / 2, (a + b) / 2
                    pipe([(side * (cx + (x - cx) * (1 - in_ * 2)), cy + (y - cy) * (1 - in_), s * 0.032) for x, y in arch], 0.008, t, 4, True)
    for s in (-1, 1):
        bx(0.05, 0.24, 0.012, side * (w - 0.07), 1.0, s * 0.036, C.steel, cut=0)
        bx(0.13, 0.022, 0.022, side * (w - 0.12), 1.05, s * 0.075, C.steel, 0.005, cut=0)
    solid(w, 0.12, side * w / 2, 0, True)


def pvc_door(w, h, side=1, glass=C.glass, split=0.42, solid_low=False):
    """Белая пластиковая дверь: рама, стекло сверху и низ."""
    f = C.plastic
    for x in (0.05, w - 0.05):
        bx(0.1, h, 0.06, side * x, h / 2 + 0.01, 0, f, 0.006)
    for y in (0.06, h * split, h - 0.05):
        bx(w - 0.2, 0.1, 0.058, side * w / 2, y + 0.01, 0, f, 0.006)
    bx(w - 0.2, h * (1 - split) - 0.15, 0.02, side * w / 2, h * (1 + split) / 2, 0, glass, name="pane")
    bx(w - 0.2, h * split - 0.15, 0.02, side * w / 2, h * split / 2 + 0.01, 0, f if solid_low else glass, name="pane")
    for s in (-1, 1):
        bx(0.13, 0.022, 0.022, side * (w - 0.11), 1.0, s * 0.06, C.grey, 0.005, cut=0)
    solid(w, 0.1, side * w / 2, 0, True)


# ---------- окна ----------
def window(side, u0, u1, y0, y1, depth=0.22, m=None, frame_m=None, bars=1, cross=(), pane=night, sill=None):
    """Прямоугольное окно в нише."""
    f = frame_m or C.plastic
    side.holes.append((u0, u1, y0, y1))
    rim = [(u0, y0), (u0, y1), (u1, y1), (u1, y0)]
    mid = side.at((u0 + u1) / 2, (y0 + y1) / 2, -depth / 2)
    for (ua, ya), (ub, yb) in zip(rim, rim[1:] + rim[:1]):
        SURF.append(flat_to("WALLS", "reveal", [side.at(ua, ya), side.at(ub, yb), side.at(ub, yb, -depth), side.at(ua, ya, -depth)], m, mid))
    put_flat(side, rim, -depth + 0.005, pane)
    q0, q1 = -depth + 0.01, -depth + 0.06
    for a, b, c, d in ((u0, u0 + 0.06, y0, y1), (u1 - 0.06, u1, y0, y1), (u0 + 0.06, u1 - 0.06, y0, y0 + 0.06), (u0 + 0.06, u1 - 0.06, y1 - 0.06, y1)):
        side.slab(a, b, c, d, q0, q1, f)
    for k in range(1, bars + 1):
        u = u0 + (u1 - u0) * k / (bars + 1)
        side.slab(u - 0.035, u + 0.035, y0 + 0.06, y1 - 0.06, q0, q1, f)
    for y in cross:
        side.slab(u0 + 0.06, u1 - 0.06, y - 0.03, y + 0.03, q0, q1 - 0.005, f)
    if sill:
        side.slab(u0 - 0.04, u1 + 0.04, y0 - 0.03, y0 + 0.004, -depth + 0.06, 0.06, sill, 0.006)


def put_flat(side, rim, q, m, to=None):
    return put(flat_to("DECOR", m.name, [side.at(u, y, q) for u, y in rim], m, side.room.mid), to)


def arch_points(u0, u1, top, n=16):
    r = (u1 - u0) / 2
    return [((u0 + u1) / 2 - r * math.cos(math.pi * k / n), top - r + r * math.sin(math.pi * k / n)) for k in range(n + 1)]


def spandrels(side, u0, u1, top, m, q=0.0, toward=None):
    """Углы над аркой: проём в стене прямоугольный, дуга набирается отдельно."""
    pts = arch_points(u0, u1, top)
    half = len(pts) // 2
    for part, corner in ((pts[: half + 1], (u0, top)), (pts[half:], (u1, top))):
        SURF.append(flat_to("WALLS", "spandrel", [side.at(*corner, q)] + [side.at(u, y, q) for u, y in part], m, toward or side.room.mid))
    return pts


def soffit(side, pts, q0, q1, m, inside):
    """Внутренняя поверхность арки или ниши вдоль точек pts."""
    for (ua, ya), (ub, yb) in zip(pts, pts[1:]):
        SURF.append(flat_to("WALLS", "soffit", [side.at(ua, ya, q0), side.at(ub, yb, q0), side.at(ub, yb, q1), side.at(ua, ya, q1)], m, inside))


def arch_window(side, u0, u1, y0, top, m, depth=0.25, pane=night, frame_m=None):
    f = frame_m or mat("window_frame", 0x4a2a1c)
    side.holes.append((u0, u1, y0, top))
    pts = spandrels(side, u0, u1, top, m)
    rim = [(u0, y0)] + pts + [(u1, y0)]
    inside = side.at((u0 + u1) / 2, (y0 + top) / 2, -depth / 2)
    soffit(side, rim + rim[:1], 0, -depth, m, inside)
    put_flat(side, rim, -depth + 0.005, pane)
    r, mid, spring = (u1 - u0) / 2, (u0 + u1) / 2, top - (u1 - u0) / 2
    pipe([side.xyz(u, y, -depth + 0.03) for u, y in rim], 0.035, f, 4, True)
    pipe([side.xyz(u0, spring, -depth + 0.03), side.xyz(u1, spring, -depth + 0.03)], 0.025, f, 4)
    for k in (-0.5, 0, 0.5):
        pipe([side.xyz(mid + k * r, y0, -depth + 0.03), side.xyz(mid + k * r, spring + r * math.sqrt(1 - k * k), -depth + 0.03)], 0.02, f, 4)


# ---------- свет ----------
def panel(room, x, z, power=34, size=0.6, on=True, color=0xfffaf2):
    y = room.y + room.h
    bx(size, 0.03, size, x, y - 0.014, z, panel_on if on else C.white, cut=0)
    put(panel_frame("LIGHTING", x, z, y, C.white, size / 2))
    if on:
        light("AREA", "panel_light", P(x, y - 0.06, z), power, color, P(x, y - 2, z), size=size)


def lamp(room, x, z, power=22, r=0.15, color=0xfff1dc, on=True, drop=0.0):
    y = room.y + room.h - drop
    disc_y(x, y - 0.035, z, r, 0.035, lamp_on if on else C.white)
    if on:
        light("AREA", "lamp_light", P(x, y - 0.06, z), power, color, P(x, y - 2, z), size=r * 1.6)


def disc_y(x, y, z, r, h, m, sides=20):
    return put(tube("LIGHTING", m.name, [P(x, y, z), P(x, y + h, z)], r, sides, m))


# ---------- мебель. Начало координат — на полу, лицо в +z ----------
def chair(seat=C.green, frame_m=C.black, h=0.46, arms=False, block=True, w=0.48):
    """Стул с мягким сиденьем на трубчатом каркасе."""
    bx(w, 0.07, 0.44, 0, h, 0.02, seat, 0.025, cut=0)
    with place(0, 0, -0.22):
        o = bx(w, 0.42, 0.055, 0, h + 0.3, 0, seat, 0.022, cut=0)
    for s in (-1, 1):
        x = s * (w / 2 - 0.02)
        pipe([(x, 0.01, 0.22), (x, h - 0.04, 0.2), (x, h - 0.04, -0.2), (x, 0.01, -0.24)], 0.012, frame_m, 4)
        pipe([(x, h - 0.04, -0.2), (x, h + 0.46, -0.24)], 0.012, frame_m, 4)
        if arms:
            bx(0.05, 0.025, 0.34, x, h + 0.2, 0.0, frame_m, 0.006, cut=0)
    if block:
        solid(w, 0.5)


def cafe_chair(m=C.black):
    """Чёрный стул из столовой: круглое сиденье, гнутая спинка."""
    disc_y(0, 0.44, 0, 0.2, 0.05, m, 16)
    for a in (0.8, 2.34, 3.94, 5.48):
        pipe([(0.15 * math.cos(a), 0.44, 0.15 * math.sin(a)), (0.22 * math.cos(a), 0.01, 0.22 * math.sin(a))], 0.011, m, 4)
    pipe([(-0.16, 0.45, -0.13), (-0.18, 0.8, -0.2), (-0.1, 0.86, -0.23), (0.1, 0.86, -0.23), (0.18, 0.8, -0.2), (0.16, 0.45, -0.13)], 0.011, m, 4)
    pipe([(-0.18, 0.7, -0.19), (0.0, 0.71, -0.22), (0.18, 0.7, -0.19)], 0.011, m, 4)
    solid(0.42, 0.42)


def stack(n, build, step_=0.075, lean=0.0):
    """Стопка одинаковых стульев: одно препятствие на всю."""
    keep = len(WALK["blocks"])
    for k in range(n):
        with place(0, k * step_, k * lean):
            build()
    del WALK["blocks"][keep + 1:]


def upturned(build, h):
    """Стул вверх ножками на столе."""
    keep = len(WALK["blocks"])
    STACK.append(STACK[-1] @ Matrix.Translation(P(0, h + 0.47, 0)) @ Matrix.Rotation(math.pi, 4, "X"))
    build()
    STACK.pop()
    del WALK["blocks"][keep:]


def spindle_chair(m=None):
    """Деревянный стул с точёными рейками в спинке."""
    m = m or mat("spindle", 0x3a2115)
    bx(0.42, 0.045, 0.42, 0, 0.45, 0.0, mat("spindle_seat", 0x7a5a42), 0.016, cut=0)
    for x in (-0.18, 0.18):
        pipe([(x, 0.43, 0.17), (x * 1.06, 0, 0.2)], 0.016, m, 5)
        pipe([(x, 0, -0.2), (x, 0.45, -0.18), (x, 0.92, -0.25)], 0.016, m, 5)
    bx(0.4, 0.07, 0.025, 0, 0.92, -0.25, m, 0.01, cut=0)
    bx(0.36, 0.03, 0.02, 0, 0.56, -0.2, m, cut=0)
    for k in range(4):
        x = -0.108 + 0.072 * k
        pipe([(x, 0.56, -0.2), (x, 0.9, -0.247)], 0.008, m, 4)
    for z in (0.1,):
        pipe([(-0.18, 0.2, z), (0.18, 0.2, z)], 0.01, m, 4)
    solid(0.44, 0.46)


def sofa(w, m=C.black, legs=C.black, depth=0.82, seats=3, frame_white=False):
    if frame_white:  # диван из белого бруса в молодёжном зале
        f = C.white
        for s in (-1, 1):
            for z in (-depth / 2 + 0.05, depth / 2 - 0.05):
                bx(0.07, 0.62, 0.07, s * (w / 2 - 0.035), 0.31, z, f)
            bx(0.07, 0.07, depth, s * (w / 2 - 0.035), 0.6, 0, f)
        bx(w, 0.1, 0.06, 0, 0.28, depth / 2 - 0.03, f)
        bx(w, 0.1, 0.06, 0, 0.28, -depth / 2 + 0.03, f)
        a = w - 0.16
        for k in range(seats):
            x = -a / 2 + a * (k + 0.5) / seats
            bx(a / seats - 0.02, 0.16, depth - 0.16, x, 0.4, 0.03, m, 0.03)
            bx(a / seats - 0.02, 0.46, 0.16, x, 0.66, -depth / 2 + 0.14, m, 0.04)
    else:
        bx(w, 0.26, depth, 0, 0.2, 0, m, 0.03)
        a = w - 0.4
        for s in (-1, 1):
            bx(0.2, 0.56, depth, s * (w / 2 - 0.1), 0.34, 0, m, 0.05)
        for k in range(seats):
            x = -a / 2 + a * (k + 0.5) / seats
            bx(a / seats - 0.012, 0.14, depth - 0.24, x, 0.39, 0.11, m, 0.035)
            bx(a / seats - 0.012, 0.46, 0.2, x, 0.62, -depth / 2 + 0.13, m, 0.05)
    solid(w, depth)


def table(w, d, top=C.orange, legs=C.black, h=0.75, leg=0.035, thick=0.03, inset=0.05, block=True):
    bx(w, thick, d, 0, h - thick / 2, 0, top, 0.004)
    for a in (-1, 1):
        for b in (-1, 1):
            bx(leg, h - thick, leg, a * (w / 2 - inset), (h - thick) / 2, b * (d / 2 - inset), legs, cut=0)
        bx(0.02, 0.03, d - 2 * inset, a * (w / 2 - inset), h - thick - 0.03, 0, legs, cut=0)
    for b in (-1, 1):
        bx(w - 2 * inset, 0.03, 0.02, 0, h - thick - 0.03, b * (d / 2 - inset), legs, cut=0)
    if block:
        solid(w, d)


def school_desk(w=1.2, d=0.5, top=C.orange, h=0.74):
    """Парта на двух металлических опорах."""
    bx(w, 0.022, d, 0, h, 0, top, 0.004)
    for s in (-1, 1):
        x = s * (w / 2 - 0.12)
        bx(0.05, 0.03, d - 0.02, x, 0.02, 0, C.black, cut=0)
        bx(0.045, h - 0.05, 0.06, x, h / 2, 0, C.black, cut=0)
        bx(0.04, 0.025, d - 0.1, x, h - 0.025, 0, C.black, cut=0)
    bx(w - 0.28, 0.03, 0.03, 0, 0.3, 0, C.black, cut=0)
    solid(w, d)


def cabinet(w, h, d, m=C.greyoak, doors=2, handle=C.steel, y=0.0, block=True, top=None, base=0.0, gap=0.006, knob=False):
    """Тумба или шкаф: корпус, дверцы, ручки. Стоит спиной к z=0."""
    bx(w, h - base, d, 0, y + base + (h - base) / 2, d / 2, m, 0.003, name="case")
    dw = w / max(1, doors)
    for k in range(doors):
        x = -w / 2 + dw * (k + 0.5)
        bx(dw - gap * 2, h - base - gap * 2, 0.018, x, y + base + (h - base) / 2, d + 0.009, m, 0.003, name="front")
        s = 1 if k % 2 == 0 and doors > 1 else -1
        hy = y + base + (h - base) * (0.75 if h < 1.1 else 0.5) if y < 1 else y + 0.12
        if knob:
            disc(x + s * (dw / 2 - 0.05), hy, d + 0.018, 0.014, 0.025, handle, 8)
        else:
            bx(0.014, min(0.16, h * 0.3), 0.022, x + s * (dw / 2 - 0.045), hy, d + 0.032, handle, 0.003, cut=0)
    if top:
        bx(w + 0.03, 0.035, d + 0.05, 0, y + h + 0.0175, d / 2 + 0.012, top, 0.005)
    if block:
        solid(w, d + 0.03, 0, d / 2, h > 1.5)


def drawers(w, h, d, m, n=3, handle=C.steel, base=0.05):
    bx(w, h, d, 0, h / 2, d / 2, m, 0.003)
    for k in range(n):
        hh = (h - base) / n
        bx(w - 0.02, hh - 0.012, 0.018, 0, base + hh * (k + 0.5), d + 0.009, m, 0.003, cut=0)
        bx(w * 0.3, 0.012, 0.02, 0, base + hh * (k + 0.72), d + 0.028, handle, cut=0)
    solid(w, d, 0, d / 2)


def shelves(w, h, d, levels, m=C.greyoak, back=True, t=0.022, sides=True, block=True):
    """Стеллаж спиной к z=0; возвращает высоты полок."""
    ys = [h * k / levels for k in range(levels + 1)]
    for y in ys:
        bx(w - (2 * t if sides else 0), t, d, 0, max(t / 2, y - t / 2 if y else t / 2), d / 2, m)
    if sides:
        for s in (-1, 1):
            bx(t, h, d, s * (w / 2 - t / 2), h / 2, d / 2, m)
    if back:
        bx(w - 2 * t, h, 0.008, 0, h / 2, 0.005, m)
    if block:
        solid(w, d, 0, d / 2, h > 1.5)
    return ys


SPINES = (0x5a2a27, 0x2f4a3b, 0x27344f, 0x6b4a2b, 0x3b3b40, 0xe9e4d8, 0x8a1f24, 0x1f5a6b, 0xd8c9a0, 0x4a3a5a)


def books(x0, x1, y, z, depth=0.17, hmax=0.27, fill=0.95, lying=0.1):
    """Ряд книг на полке; корешки смотрят в +z, полка у z."""
    x = x0
    while x < x1 - 0.05 and x < x0 + (x1 - x0) * fill:
        c = mat(f"spine_{(k := rng.choice(SPINES))}", k)
        if rng.random() < lying and x < x1 - 0.26:
            for q in range(rng.randint(2, 4)):
                bx(0.24, 0.03, depth, x + 0.12, y + 0.016 + q * 0.031, z + depth / 2, mat(f"spine_{(k := rng.choice(SPINES))}", k), cut=0)
            x += 0.25
            continue
        w, h = rng.uniform(0.022, 0.05), rng.uniform(hmax * 0.68, hmax)
        bx(w - 0.002, h, depth, x + w / 2, y + h / 2, z + depth / 2, c, cut=0)
        x += w


def radiator(w, h=0.55, m=C.plastic, ribs=None, y=0.12):
    """Радиатор спиной к стене: панельный (ribs=0) или секционный."""
    n = round(w / 0.08) if ribs is None else ribs
    if n:
        for k in range(n):
            bx(w / n - 0.012, h, 0.07, -w / 2 + w * (k + 0.5) / n, y + h / 2, 0.075, m, 0.01, cut=0)
        for yy in (y + 0.05, y + h - 0.05):
            bx(w, 0.035, 0.03, 0, yy, 0.075, m, cut=0)
    else:
        bx(w, h, 0.07, 0, y + h / 2, 0.075, m, 0.008)
        for k in range(round(w / 0.05)):
            bx(0.006, h - 0.08, 0.004, -w / 2 + 0.03 + k * 0.05, y + h / 2, 0.112, mat("rad_line", 0xd9d8d2), cut=0)
    pipe([(w / 2 - 0.02, y + 0.05, 0.075), (w / 2 + 0.05, y + 0.05, 0.075), (w / 2 + 0.05, 0, 0.075)], 0.011, m, 5)


def conditioner(w=0.85, m=C.plastic):
    """Внутренний блок кондиционера, середина в начале координат."""
    bx(w, 0.28, 0.2, 0, 0, 0.1, m, 0.03, cut=0)
    bx(w - 0.08, 0.014, 0.012, 0, -0.085, 0.203, C.grey, cut=0)
    bx(w - 0.08, 0.03, 0.12, 0, -0.135, 0.12, mat("ac_slot", 0x55585c), cut=0)


def outdoor_unit():
    bx(0.85, 0.6, 0.3, 0, 0, 0.17, mat("ac_out", 0xdcdad2), 0.012)
    disc(-0.12, 0, 0.32, 0.23, 0.006, C.dark, 22)
    for r in (0.23, 0.16, 0.09):
        pipe([(-0.12 + r * math.cos(a), r * math.sin(a), 0.335) for a in (math.pi * k / 9 for k in range(18))], 0.005, C.grey, 4, True)
    for s in (-1, 1):
        bx(0.03, 0.04, 0.36, s * 0.3, -0.32, 0.16, C.grey, cut=0)


def tv(w=1.0, h=0.58, d=0.05):
    bx(w, h, d, 0, 0, 0.05, mat("tv_frame", 0x1c1d20), 0.008, cut=0)
    bx(w - 0.04, h - 0.05, 0.004, 0, 0.008, 0.05 + d / 2 + 0.001, mat("tv_screen", 0x0b0d10), cut=0)
    bx(0.3, 0.2, 0.04, 0, 0, 0.012, C.black, cut=0)


def whiteboard(w=1.6, h=1.0):
    bx(w, h, 0.02, 0, 0, 0.012, mat("whiteboard", 0xfbfcfb), cut=0.6)
    for y in (-h / 2, h / 2):
        bx(w + 0.03, 0.022, 0.03, 0, y, 0.016, C.steel, cut=0)
    for x in (-w / 2, w / 2):
        bx(0.022, h, 0.03, x, 0, 0.016, C.steel, cut=0)
    bx(w * 0.4, 0.014, 0.07, 0, -h / 2 - 0.012, 0.045, C.steel, cut=0)


def corkboard(w=1.1, h=0.8, frame_m=C.black):
    bx(w, h, 0.02, 0, 0, 0.012, mat("cork", 0xa97c4a), cut=0)
    for y in (-h / 2, h / 2):
        bx(w + 0.05, 0.035, 0.03, 0, y, 0.016, frame_m, cut=0)
    for x in (-w / 2, w / 2):
        bx(0.035, h, 0.03, x, 0, 0.016, frame_m, cut=0)


def sheet(x, y, w, h, color=0xf7f4ea, lines=0, z=0.026, ink=0x6b6e75, head=None, turn=0.0):
    """Лист на доске: бумага и строчки вместо текста."""
    with place(x, y, z):
        STACK.append(STACK[-1] @ Matrix.Rotation(turn, 4, "Y"))
        bx(w, h, 0.003, 0, 0, 0, mat(f"sheet_{color:x}", color), cut=0)
        if head:
            bx(w * 0.86, h * 0.14, 0.002, 0, h * 0.38, 0.002, mat(f"sheet_{head:x}", head), cut=0)
        for k in range(lines):
            ln = w * rng.uniform(0.5, 0.84)
            bx(ln, max(0.004, h * 0.022), 0.0016, -w * 0.42 + ln / 2, h * (0.24 - 0.62 * k / max(1, lines - 1)), 0.002, mat(f"ink_{ink:x}", ink), cut=0)
        STACK.pop()


def bunting(a, b, n, colors, drop=0.14, size=0.17, sag=0.12):
    """Гирлянда из флажков между точками a и b (местные координаты)."""
    pts = [tuple(p + (q - p) * t - (sag * 4 * t * (1 - t) if i == 1 else 0) for i, (p, q) in enumerate(zip(a, b))) for t in (k / (n * 2) for k in range(n * 2 + 1))]
    pipe(pts, 0.004, C.white, 3)
    dx, dz = b[0] - a[0], b[2] - a[2]
    ln = math.hypot(dx, dz) or 1
    ux, uz = dx / ln, dz / ln
    for k in range(n):
        x, y, z = pts[k * 2 + 1]
        s = size / 2
        m = mat(f"flag_{colors[k % len(colors)]:x}", colors[k % len(colors)])
        v = [P(x - ux * s, y, z - uz * s), P(x + ux * s, y, z + uz * s), P(x, y - drop * 1.25, z)]
        off = P(uz * 0.003, 0, -ux * 0.003)
        put(add("DECOR", "flag", v + [q + off for q in v], [(0, 1, 2), (5, 4, 3)], m))


def bow_garland(room_side, u0, u1, y, sag=0.06, q=0.05, per_m=70, spread=0.045, size=0.17, lights=True):
    """Еловая гирлянда вдоль стены."""
    n = max(1, round((u1 - u0) / 1.2))
    path = [room_side.at(u0 + (u1 - u0) * k / (n * 6), y - sag * 4 * ((k / 6) % 1) * (1 - (k / 6) % 1), q) for k in range(n * 6 + 1)]
    normal = (room_side.at(0, 0, 1) - room_side.at(0, 0, 0)).normalized()
    garland(SPRIGS, BULBS if lights else [], rng, path, lambda t: normal, per_m, spread, size)


SPRIGS = Sprigs()


def boxes(x, z, items, y=0.0):
    """Картонные и пластиковые коробки друг на друге: (ширина, высота, глубина, цвет, сдвиг)."""
    for w, h, d, c, dx in items:
        bx(w, h, d, x + dx, y + h / 2, z, mat(f"box_{c:x}", c), 0.006)
        bx(w * 0.12, 0.003, d - 0.01, x + dx, y + h + 0.001, z, mat("tape", 0xcaa87a), cut=0)
        y += h + 0.002


def pot(x, z, r=0.09, h=0.15, m=None, y=0.0):
    m = m or mat("terracotta", 0xa8512c)
    cyl(x, z, y, y + h, r * 0.72, m, r, 12)
    disc_y(x, y + h - 0.02, z, r * 0.9, 0.012, mat("soil", 0x2a1c14), 12)


def leafy(x, y, z, r, h, n=26, long=0.13, wide=0.03, colors=(0x2f5f34, 0x3f7a3c, 0x274f2c), droop=0.4, seed=1, stems=5):
    """Куст: стебли и узкие листья. Листья смотрят вверх, на лампы: запекается только лицевая сторона."""
    g = random.Random(seed)
    for s in range(stems):
        a = 2 * math.pi * s / stems + g.uniform(-0.3, 0.3)
        tip = (x + r * 0.62 * math.cos(a), y + h * g.uniform(0.75, 1), z + r * 0.62 * math.sin(a))
        mid = (x + r * 0.2 * math.cos(a), y + h * 0.5, z + r * 0.2 * math.sin(a))
        pipe([(x, y, z), mid, tip], 0.007, mat("stem", 0x5a5236), 4)
        for k in range(n):
            t = 0.25 + 0.75 * k / n
            p = [((1 - t) ** 2) * o + 2 * t * (1 - t) * m_ + t * t * e for o, m_, e in zip((x, y, z), mid, tip)]
            b = g.uniform(0, 2 * math.pi)
            up = g.uniform(0.1, 0.9)
            d = Vector((math.cos(b), math.sin(b), up)).normalized()
            ln = long * g.uniform(0.7, 1.25)
            side = d.cross(Vector((0, 0, 1))).normalized() * wide / 2
            c = P(*p)
            m_ = c + d * ln * 0.5 + Vector((0, 0, ln * 0.06))
            e = c + d * ln - Vector((0, 0, ln * droop * 0.5))
            put(add("DECOR", "leaf_green", [c, m_ + side, e, m_ - side], [(0, 1, 2, 3)], mat(f"leaf_{colors[k % len(colors)]:x}", colors[k % len(colors)])), LEAFY)


def socket(side, u, y, n=1, m=C.plastic):
    for k in range(n):
        side.slab(u + k * 0.08 - 0.038, u + k * 0.08 + 0.038, y, y + 0.08, 0.001, 0.012, m, 0.003, cut=0)


with open(os.path.join(ROOT, "assets", "rooms", "art.json"), encoding="utf-8") as _f:
    SHEET = json.load(_f)
sheet_img = image_material("art_sheet", ("public", "models", "rooms-art.webp"), 0xffffff)[0]


def art(name, w, h=None, turn=0.0):
    """Картинка с общего листа (rooms_art.py) лицом в +z, середина в начале координат."""
    u, v, uw, vh, clear = SHEET[name]
    h = h or w * vh / uw
    c, s = math.cos(turn), math.sin(turn)
    o = add("DECOR", "ART", [P(x * c - y * s, x * s + y * c, 0) for x, y in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2))], [(0, 1, 2, 3)], sheet_img)
    layer = o.data.uv_layers.new(name="uv")
    for l, q in zip(o.data.loops, ((u, 1 - v - vh), (u + uw, 1 - v - vh), (u + uw, 1 - v), (u, 1 - v))):
        layer.data[l.index].uv = q
    o.matrix_world = STACK[-1] @ o.matrix_world
    ARTS.append(o)
    return o


def canvas(name, w, h=None, d=0.03, frame_m=None, fw=0.025):
    """Картина на подрамнике или в раме, спиной к z=0."""
    h = h or w * SHEET[name][3] / SHEET[name][2]
    bx(w, h, d, 0, 0, d / 2 + 0.002, C.white, cut=0)
    with place(0, 0, d + 0.0035):
        art(name, w, h)
    if frame_m:
        for y in (-h / 2, h / 2):
            bx(w + fw * 2, fw, d + 0.015, 0, y, d / 2 + 0.012, frame_m, cut=0)
        for x in (-w / 2, w / 2):
            bx(fw, h, d + 0.015, x, 0, d / 2 + 0.012, frame_m, cut=0)




def clip(poly, ax, at, keep):
    """Часть многоугольника по одну сторону от прямой: keep = 1 — где координата больше."""
    out = []
    for p, q in zip(poly, poly[1:] + poly[:1]):
        a, b = (p[ax] - at) * keep, (q[ax] - at) * keep
        if a >= 0:
            out.append(p)
        if a * b < 0:
            t = a / (a - b)
            out.append(tuple(u + (v - u) * t for u, v in zip(p, q)))
    return out


def cut_poly(at, poly, rects, m, toward):
    """Многоугольник стены (вдоль, вверх) с вырезанными прямоугольниками — для стен с наклонной плиткой."""
    parts = [poly]
    for a, b, c, d in rects:
        parts = [r for q in parts for r in (clip(q, 0, a, -1), clip(q, 0, b, 1), clip(clip(clip(q, 0, a, 1), 0, b, -1), 1, c, -1), clip(clip(clip(q, 0, a, 1), 0, b, -1), 1, d, 1))]
    for q in parts:
        q = [p for i, p in enumerate(q) if math.dist(p, q[i - 1]) > 1e-4]
        if len(q) > 2:
            SURF.append(flat_to("WALLS", "wall_poly", [at(*p) for p in q], m, toward))


# ---------- лестница ----------
def flight(axis, u0, u1, a, b, y0, n, rise, m, solid_sides=(), nosing=None):
    """Марш: ступени идут от a к b, первая на y0-rise (вниз) или y0+rise (вверх). axis — вдоль чего он идёт."""
    run = (b - a) / n
    for k in range(n):
        y = y0 + rise * (k + 1)
        p, q = a + run * k, a + run * (k + 1)
        top = [(u0, p), (u1, p), (u1, q), (u0, q)] if axis == "z" else [(p, u0), (q, u0), (q, u1), (p, u1)]
        xs, zs = [t[0] for t in top], [t[1] for t in top]
        mid_ = P(sum(xs) / 4, y + 1, sum(zs) / 4)
        SURF.append(flat_to("FLOOR", "tread", [P(x, y, z) for x, z in top], m, mid_))
        edge = p
        lo, hi = sorted((y, y - rise))
        r_ = [(u0, lo), (u1, lo), (u1, hi), (u0, hi)]
        pts = [P(u, yy, edge) if axis == "z" else P(edge, yy, u) for u, yy in r_]
        see = P((u0 + u1) / 2, y, edge + (run if rise < 0 else -run) * 2) if axis == "z" else P(edge + (run if rise < 0 else -run) * 2, y, (u0 + u1) / 2)
        SURF.append(flat_to("FLOOR", "riser", pts, m, see))
        if nosing:
            c = edge - (0.01 if rise < 0 else -0.01) * (1 if run > 0 else -1)
            hy = hi - 0.004 + 0.008
            if axis == "z":
                bx(u1 - u0, 0.012, 0.035, (u0 + u1) / 2, hy, c, nosing, cut=0)
            else:
                bx(0.035, 0.012, u1 - u0, c, hy, (u0 + u1) / 2, nosing, cut=0)
        step(min(xs), max(xs), min(zs), max(zs), y)


def railing(pts, m, h=0.92, per=0.11, r=0.02):
    """Перила вдоль ломаной по полу: стойки по концам, частые прутья, поручень."""
    for a, b in zip(pts, pts[1:]):
        a, b = Vector(a), Vector(b)
        ln = math.hypot(b.x - a.x, b.z - a.z)
        up = Vector((0, 1, 0))
        for lift, rr in ((h, r), (0.12, 0.014)):
            pipe([tuple(a + up * lift), tuple(b + up * lift)], rr, m, 6)
        n = max(1, round(ln / per))
        for k in range(1, n):
            c = a.lerp(b, k / n)
            pipe([tuple(c + up * 0.12), tuple(c + up * h)], 0.008, m, 4)
    for p in pts:
        bx(0.045, h + 0.06, 0.045, p[0], p[1] + (h + 0.06) / 2, p[2], m, cut=0)
        bulb((p[0], p[1] + h + 0.085, p[2]), 0.032, m)


# ---------- сборка ----------
def shots(chunk):
    """Снимки для проверки без запекания: --shot=x,y,z,куда_x,куда_y,куда_z[;…]"""
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens, cam.data.clip_start = 17, 0.03
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.cycles.samples, scene.cycles.max_bounces = 10, 3
    scene.render.resolution_x, scene.render.resolution_y = 570, 420
    scene.view_settings.view_transform = "AgX"
    spec = next(a for a in sys.argv if a.startswith("--shot="))[7:]
    for i, one in enumerate(spec.split(";")):
        v = [float(q) for q in one.split(",")]
        cam.location = P(*v[:3])
        cam.rotation_euler = (P(*v[3:]) - P(*v[:3])).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(os.environ["SHOTS"], f"{chunk}_{i}.png")
        bpy.ops.render.render(write_still=True)


def write_plan(chunk):
    """План для прогулки: src/lib/rooms/<часть>.json. По отпечатку приложение узнаёт, что модель и план от одной сборки."""
    plan = {k: [{q: round(v, 3) if isinstance(v, float) else v for q, v in o.items()} for o in WALK[k]] for k in WALK}
    plan["hash"] = f"{zlib.crc32(json.dumps(plan, ensure_ascii=False).encode()):08x}"
    path = os.path.join(ROOT, "src", "lib", "rooms", f"{chunk}.json")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write("{\n" + ",\n".join(f'"{k}": ' + (json.dumps(v) if k == "hash" else "[\n" + ",\n".join("  " + json.dumps(o, ensure_ascii=False) for o in v) + "\n]") for k, v in plan.items()) + "\n}\n")
    return plan


def finish(chunk, tex=2048, exposure=1.0, world=(0.006, 0.007, 0.008), rays=0.6, extra=(), split=None, tints=()):
    """Запечь, разложить по фактурам и выгрузить. Рядом сохранить план для прогулки.
    split(точка) — True для предметов, которые выгружаются отдельной сеткой: то, что за спиной, телефон не рисует."""
    kit.EXPOSURE = exposure
    trims()
    for q in ROOMS:
        if q.look:
            q.build(*q.look[0], **q.look[1])
    scene.world = bpy.data.worlds.new("w")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (*world, 1)
    bpy.context.view_layer.update()
    if "--check" in sys.argv:
        clashes(SURF + FAR + SMALL + LUMPS + WOODS + [o for _, _, objs in LOOSE for o in objs])
    plan = write_plan(chunk)
    log(f"{chunk}: поверхностей {len(SURF)}, мелочей {len(SMALL)}, дерева {len(WOODS)}, препятствий {len(WALK['blocks'])}, дверей {len(WALK['doors'])}, стульев {len(WALK['chairs'])}")
    if "--check" in sys.argv:
        sys.exit()
    if any(a.startswith("--shot=") for a in sys.argv):
        shots(chunk)
        sys.exit()
    out = []
    shells = []
    for surfaces, tag, size in ((SURF, "", tex), (FAR, "_far", tex)):
        if not surfaces:
            continue
        kinds = {}
        for o in surfaces:
            kinds.setdefault(KIND.get(o.data.materials[0].name, "PAINT"), set()).add(o.data.materials[0].name)
        S = join(surfaces, "SURF" + tag)
        unwrap(S, 0.0015)
        bake_texture(S, size // (3 if QUICK else 1), rays=rays)
        image_m = final.pop(S.name)
        shells.append((S, kinds, image_m, tag))
    for S, kinds, image_m, tag in shells:
        slots = [m.name for m in S.data.materials]
        for kind, names in sorted(kinds.items()):
            me = S.data.copy()
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if slots[f.material_index] not in names], context="FACES")
            bm.to_mesh(me)
            bm.free()
            o = bpy.data.objects.new(f"{kind}_{chunk}{tag}", me)
            scene.collection.objects.link(o)
            me.materials.clear()
            me.materials.append(image_m)
            me.polygons.foreach_set("material_index", [0] * len(me.polygons))
            out.append(o)
        S.hide_render = False
    bpy.context.view_layer.update()
    apart = lambda objs: [([o for o in objs if not split or not split(o.matrix_world @ (sum((Vector(c) for c in o.bound_box), Vector()) / 8))], ""), ([o for o in objs if split and split(o.matrix_world @ (sum((Vector(c) for c in o.bound_box), Vector()) / 8))], "_far")]
    for objs, name in [(q, name + tag) for objs, name in ((SMALL, "DECOR"), (LUMPS, "SNOW_lumps"), (WOODS, "WOOD"), (LEAFY, "DETAILS")) for q, tag in apart(objs)]:
        if not objs:
            continue
        for q in objs:  # развёртки мелочам не нужны
            while q.data.uv_layers:
                q.data.uv_layers.remove(q.data.uv_layers[0])
        o = join(objs, f"{name}_{chunk}")
        o.data.color_attributes.active_color = o.data.color_attributes.new("bake", "FLOAT_COLOR", "CORNER")
        bake_vertices(o)
        out.append(o)
    if ARTS:
        out.append(art_mesh(f"ART_{chunk}"))
    out += mirrors(chunk)
    out += hung()
    if SPRIGS.v:
        f = SPRIGS.build("DECOR", f"FOLIAGE_{chunk}")
        f.data.color_attributes.active_color = f.data.color_attributes.new("bake", "FLOAT_COLOR", "POINT")
        bake_vertices(f, True)
        if tints:  # у каждой ветки свой оттенок
            col = np.empty(len(f.data.vertices) * 4, np.float32)
            f.data.color_attributes["bake"].data.foreach_get("color", col)
            col = col.reshape(-1, 4)
            col[: len(tints), :3] *= np.array(tints, np.float32)[:, None]
            f.data.color_attributes["bake"].data.foreach_set("color", col.ravel())
        out.append(f)
    if BULBS:
        me = bpy.data.meshes.new(f"LIGHTS_{chunk}")
        me.from_pydata([tuple(p) for p in BULBS], [], [])
        o = bpy.data.objects.new(f"LIGHTS_{chunk}", me)
        COL["LIGHTING"].objects.link(o)
        out.append(o)
    if LOOSE:
        out += split_loose()
    use_baked()
    if GLASS:
        out.append(join(GLASS, f"PANES_{chunk}"))
    out += SCREENS
    out += extra
    out[0]["plan"] = plan["hash"]
    log("треугольников " + ", ".join(f"{o.name} {sum(len(p.vertices) - 2 for p in o.data.polygons)}" for o in out))
    export(f"rooms_{chunk}.glb", out)
    log("ГОТОВО")
