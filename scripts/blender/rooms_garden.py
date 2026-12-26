"""
Рождественский сад за церковью: площадь с большой ёлкой, каток, ярмарка, костёр, вертеп, беседка, горка и снежный лабиринт.
Запуск: npm run rooms:build -- garden (--quick, --check). На фотографиях сада нет: всё здесь придумано.
Вход с участка за церковью, через проём в каменной стене (rooms_back.py). Размеры ниже считаны от своей точки, а на
место всё встаёт в конце: SHIFT. Небо, снегопад, огонь и дым рисует приложение.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from street_kit import *  # noqa: E402,F403

snow = surf("snow", 0xe8eef6, "SNOW")
trod = surf("trodden", 0xd3dbe6, "TROD")
pave = surf("paving", 0x8d8279, "PAVE")
pave_red = surf("paving_red", 0x8a4a3e, "PAVE")
ice_rink = surf("rink", 0xb9d2e6, "ICE")
hut = surf("hut_wall", 0x8a5f3c, "PINE")
G = -0.27  # на три сантиметра выше двора: снег сада лежит поверх его плитки
X0, X1, Z0, Z1 = -41.0, 21.0, 19.8, 52.0
SHIFT = (10.6, 17.8)
WALL = (-33.2, 18.2)  # отсюда и досюда вместо забора стоит каменная стена участка
GATE = (-12.4, -10.0)
TREE = (-11.2, 35.5)
WALK["rooms"].append({"name": "Рождественский сад", "x0": X0 - 3, "x1": X1 + 3, "z0": 20.2, "z1": Z1 + 3, "y": G, "h": 9.0, "sees": ["back", "garden"]})
zone(GATE[0] + 0.1, GATE[1] - 0.1, 19.4, 21.8, G, 9.0)  # заходит в проём с запасом
zone(X0 + 0.5, X1 - 0.5, Z0 + 1.0, Z1 - 0.5, G, 9.0)
q = random.Random(2512)
plank, plank_b, plank_c = mat("planks_a", 0x8a5f3c), mat("planks_b", 0x6f4a30), mat("planks_c", 0x9a7350)
bench_w = mat("bench_wood", 0x4a2f22)
wood_kinds.add("bench_wood")
UP = P(0, 90, 0)


# ---------- земля ----------
def lay(pts, m, y):
    SURF.append(flat_to("FLOOR", m.name, [P(x, y, z) for x, z in pts], m, P(pts[0][0], 90, pts[0][1])))


def rect(x0, x1, z0, z1, m, y=G):
    lay([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], m, y)


def ring(cx, cz, r, n=40, k=1.0):
    return [(cx + r * math.cos(2 * math.pi * i / n), cz + r * k * math.sin(2 * math.pi * i / n)) for i in range(n)]


def trail(path, w, m=trod, y=G - 0.006):
    """Дорожка по ломаной: на поворотах края сходятся."""
    side = []
    for i, (x, z) in enumerate(path):
        (xa, za), (xb, zb) = path[max(0, i - 1)], path[min(len(path) - 1, i + 1)]
        ln = math.hypot(xb - xa, zb - za)
        side.append((-(zb - za) / ln * w / 2, (xb - xa) / ln * w / 2))
    for (a, s), (b, t) in zip(zip(path, side), list(zip(path, side))[1:]):
        lay([(a[0] - s[0], a[1] - s[1]), (b[0] - t[0], b[1] - t[1]), (b[0] + t[0], b[1] + t[1]), (a[0] + s[0], a[1] + s[1])], m, y)


def fields(x0, x1, z0, z1, y, cell=2.4, rough=0.3):
    nu, nv = max(2, int((x1 - x0) / cell)), max(2, int((z1 - z0) / cell))
    edge = lambda i, j: min(1.0, 5 * min(i, 1 - i, j, 1 - j))
    sheet_up(nu, nv, lambda i, j: (x0 + (x1 - x0) * i, y + rough * edge(i, j) * (0.5 + wave(x0 + (x1 - x0) * i, z0 + (z1 - z0) * j, 4.0)), z0 + (z1 - z0) * j))


rect(X0, X1, 20.32, Z1, snow, G - 0.02)
fields(-74, X0, 20.4, 57, G - 0.03)
fields(X1, 32, 20.4, 57, G - 0.03)
fields(X0, X1, Z1, 57, G - 0.03)
trail([(-11.2, 20.4), (-11.2, 23.0), (-11.2, 28.0)], 2.3)
trail([(-19.6, 35.5), (-24.0, 35.6), (-29.5, 35.5)], 4.4)
trail([(-33.0, 33.0), (-33.2, 31.0), (-33.0, 29.8)], 2.0)
trail([(-32.5, 38.5), (-30.5, 42.0), (-27.0, 45.5), (-26.4, 48.7)], 1.8)
trail([(-2.4, 34.0), (0.6, 33.4), (3.2, 33.0)], 2.6)
trail([(-14.8, 43.0), (-15.9, 43.8), (-16.6, 44.4)], 1.7)
trail([(-6.2, 42.4), (-1.5, 44.6), (3.4, 45.6)], 1.8)
lay(ring(*TREE, 9.0), pave, G)
for r0, r1 in ((8.55, 8.8), (4.6, 4.85)):  # два красных кольца в мостовой
    a, b = ring(*TREE, r0, 48), ring(*TREE, r1, 48)
    for i in range(48):
        lay([a[i], a[(i + 1) % 48], b[(i + 1) % 48], b[i]], pave_red, G + 0.004)
lay(ring(-32.5, 35.5, 3.4, 28), trod, G - 0.004)

# ---------- ограда ----------
picket_fence(X0, X1, Z1, G, plank_b, 1.25, 0.24, face=-1, wavy=0.06, m2=plank)
for x, z0_, z1_ in ((X0, 20.3, Z1), (X1, 20.3, Z1)):
    with place(x, 0, (z0_ + z1_) / 2, math.pi / 2 if x > 0 else -math.pi / 2):
        ln = (z1_ - z0_) / 2
        picket_fence(-ln, ln, 0, G, plank, 1.25, 0.24, face=-1, wavy=0.06, m2=plank_c)
picket_fence(X0, WALL[0], 20.3, G, plank_c, 1.25, 0.24, m2=plank_b)
picket_fence(WALL[1], X1, 20.3, G, plank_c, 1.25, 0.24, m2=plank_b)
solid_at(-1.1, 25.7, 2.3, 2.3)  # опоры зелёной вышки: сама она в модели участка
for x, z, h in ((-38.4, 23.2, 5.4), (-34.0, 22.6, 4.2), (-27.4, 22.9, 5.0), (19.2, 22.6, 4.6)):
    spruce(x, z, h, h * 0.3, G, int(-x * 7) % 97, dense=0.6)
bank(X0 + 0.3, X1 - 0.3, Z1 - 0.45, 1.0, 0.36, G - 0.02)
for x, s in ((X0 + 0.45, 1), (X1 - 0.45, 1)):
    with place(x, 0, 38, math.pi / 2):
        bank(-13.5, 13.5, 0, 1.0, 0.34, G - 0.02)

# ворота сада: столбы, вывеска со звездой, дальше четыре светящиеся арки
for x in GATE:
    bx(0.2, 2.9, 0.2, x, G + 1.45, Z0, plank_b, 0.015, cut=0.6)
    solid_at(x, Z0, 0.24, 0.24, tall=True)
    drift(x, Z0, 0.4, 0.2, G, seed=x)
bx(3.0, 0.16, 0.16, -11.2, G + 2.95, Z0, plank_b, 0.015, cut=0.6)
bx(3.1, 0.06, 0.24, -11.2, G + 3.06, Z0, lump, 0.02, cut=0)
bx(2.3, 0.42, 0.05, -11.2, G + 2.6, Z0, plank_c, 0.012, cut=0.6)
for s in (-1, 1):
    words("Рождественский сад", 0.2, mat("sign_white", 0xf4efe2), -11.2, G + 2.54, Z0 + s * 0.03, 0.0 if s > 0 else math.pi)
lights_along([(GATE[0], G + 3.1, Z0 - 0.12), (GATE[1], G + 3.1, Z0 - 0.12)], 7)
lights_along([(GATE[0], G + 3.1, Z0 + 0.12), (GATE[1], G + 3.1, Z0 + 0.12)], 7)
light("POINT", "gate_glow", P(-11.2, 2.1, Z0 + 0.9), 34, 0xffc27a, shadow_soft_size=0.3)
for k in range(4):
    z = 21.6 + k * 1.75
    arc = [(-11.2 - 1.5 * math.cos(t * math.pi), G + 1.05 + 1.55 * math.sin(t * math.pi), z) for t in (i / 16 for i in range(17))]
    pts = [(-12.7, G, z)] + arc + [(-9.7, G, z)]
    pipe(pts, 0.03, iron, 6)
    lights_along(pts, 6.5, wire=False)
    for x in (-12.7, -9.7):
        solid_at(x, z, 0.14, 0.14)
        drift(x, z, 0.3, 0.14, G, seed=k + x)
    light("POINT", "arch_glow", P(-11.2, G + 2.2, z), 13, 0xffc27a, shadow_soft_size=0.4)

# ---------- площадь: ёлка, подарки, скамейки, фонари, гирлянды ----------
spruce(*TREE, 10.5, 3.3, G, 77, lights=True, toys=True, snow=0.5, dense=0.95)
WALK["blocks"].pop()  # у такой ёлки ограждение своё
drift(*TREE, 2.7, 0.3, G, seed=5)
for i, (x, z) in enumerate(ring(*TREE, 3.5, 24)):  # низкая ограда вокруг ёлки
    xb, zb = ring(*TREE, 3.5, 24)[(i + 1) % 24]
    pipe([(x, G + 0.42, z), (xb, G + 0.42, zb)], 0.018, iron, 5)
    bx(0.045, 0.52, 0.045, x, G + 0.26, z, iron, 0.006, cut=0)
    bulb((x, G + 0.55, z), 0.04, iron)
for i in range(12):
    a = 2 * math.pi * (i + 0.5) / 12
    solid_at(TREE[0] + 3.35 * math.cos(a), TREE[1] + 3.35 * math.sin(a), 0.4, 1.95, yaw=-a)
wrap = [mat("wrap_red", 0xa8242c), mat("wrap_green", 0x2c5a3e), mat("wrap_gold", 0xc99a3c), mat("wrap_white", 0xe9e4d8), mat("wrap_blue", 0x2d4f86)]
for i in range(22):
    a, r = 2 * math.pi * (i + q.uniform(-0.3, 0.3)) / 22, q.uniform(2.35, 3.1)
    w, h, d = q.uniform(0.28, 0.55), q.uniform(0.22, 0.5), q.uniform(0.28, 0.5)
    with place(TREE[0] + r * math.cos(a), G + 0.06, TREE[1] + r * math.sin(a), q.uniform(0, 3)):
        box_, tape = wrap[i % 5], wrap[(i + 2 + i // 5) % 5]
        bx(w, h, d, 0, h / 2, 0, box_, 0.012, cut=0.4)
        bx(w + 0.012, h + 0.012, 0.055, 0, h / 2, 0, tape, cut=0)
        bx(0.055, h + 0.012, d + 0.012, 0, h / 2, 0, tape, cut=0)
        for s in (-1, 1):
            pipe([(0, h, 0), (s * 0.09, h + 0.09, 0.02), (s * 0.13, h + 0.03, 0), (0, h, 0)], 0.013, tape, 4)


def bench(x, z, yaw, snowy=False):
    """Садовая скамейка лицом в +z, три места."""
    with place(x, G, z, yaw):
        for k in range(4):
            bx(1.8, 0.035, 0.095, 0, 0.45, -0.06 + k * 0.11, bench_w, 0.006, cut=0.6)
        for k in range(3):
            bx(1.8, 0.085, 0.03, 0, 0.62 + k * 0.12, -0.13 - k * 0.025, bench_w, 0.006, cut=0.6)
        for px in (-0.78, 0.78):
            pipe([(px, 0, 0.27), (px, 0.43, 0.29), (px, 0.43, -0.1), (px, 0.92, -0.2)], 0.02, iron, 6)
            pipe([(px, 0, -0.16), (px, 0.43, -0.1)], 0.02, iron, 6)
            pipe([(px, 0.43, 0.27), (px, 0.66, 0.26), (px, 0.68, -0.12)], 0.016, iron, 5)
        sheet_up(12, 3, lambda i, j: (-0.9 + 1.8 * i, 0.895 + 0.05 * math.sin(j * math.pi) ** 0.5, -0.23 + 0.07 * j))
        solid(1.86, 0.5, 0, 0.06)
        for px in (-0.55, 0.0, 0.55):
            p = STACK[-1] @ P(px, 0, 0.12)
            WALK["spots"].append({"kind": "seat", "x": p.x, "y": p.z, "z": -p.y, "yaw": yaw})


LAMPS = [(TREE[0] + 9.4 * math.cos(a), TREE[1] + 9.4 * math.sin(a)) for a in (math.radians(v) for v in (-65, -22, 22, 65, 115, 158, 202, 245))]
for x, z in LAMPS:
    park_lamp(x, z)
for (xa, za), (xb, zb) in zip(LAMPS, LAMPS[1:] + LAMPS[:1]):  # огни от фонаря к фонарю
    lights_along([(xa + (xb - xa) * t, G + 2.98 - 2.0 * t * (1 - t), za + (zb - za) * t) for t in (i / 12 for i in range(13))], 2.6, 0.0, -0.05)
for v in (-43, 43, 137, 223):
    a = math.radians(v)
    bench(TREE[0] + 8.0 * math.cos(a), TREE[1] + 8.0 * math.sin(a), -a - math.pi / 2)
bin_(TREE[0] + 8.2 * math.cos(1.0), TREE[1] + 8.2 * math.sin(1.0), G)
bin_(TREE[0] - 8.2 * math.cos(1.0), TREE[1] - 8.2 * math.sin(1.0), G)

# ---------- каток ----------
RX, RZ, RA, RB = 11.0, 32.8, 7.9, 5.6
def oval(k=1.0, n=44):
    f = lambda v: math.copysign(abs(v) ** 0.62, v)
    return [(RX + RA * k * f(math.cos(2 * math.pi * i / n)), RZ + RB * k * f(math.sin(2 * math.pi * i / n))) for i in range(n)]


lay(oval(), ice_rink, G + 0.006)
rim, board, rail_ = oval(1.02), mat("rink_board", 0xe9edf0), mat("rink_rail", 0x9c2a2c)
for i, ((xa, za), (xb, zb)) in enumerate(zip(rim, rim[1:] + rim[:1])):
    ln, a = math.hypot(xb - xa, zb - za), math.atan2(-(zb - za), xb - xa)
    if xa < RX - RA * 0.9 and xb < RX - RA * 0.9 and abs((za + zb) / 2 - 33.0) < 1.3:
        continue  # вход с дорожки
    with place((xa + xb) / 2, G, (za + zb) / 2, a):
        bx(ln + 0.02, 0.88, 0.06, 0, 0.47, 0, board, 0.008, cut=0.5)
        bx(ln + 0.02, 0.09, 0.075, 0, 0.1, 0, C.blue, 0.006, cut=0)
        bx(ln + 0.03, 0.06, 0.1, 0, 0.94, 0, rail_, 0.012, cut=0)
        bx(ln, 0.035, 0.08, 0, 0.985, 0, lump, 0.012, cut=0)
        bx(0.06, 0.95, 0.09, -ln / 2, 0.475, 0.03, C.steel, cut=0)
        solid(ln + 0.06, 0.16)
        if i % 2:
            drift(0, -0.45 if i < 22 else 0.45, 0.55, 0.22, 0, 0.6, i)
# следы коньков: дуги на льду
scratch = mat("rink_line", 0xdfeaf3)
for k in range(26):
    cx, cz, r, a0 = RX + q.uniform(-4.4, 4.4), RZ + q.uniform(-2.4, 2.4), q.uniform(0.7, 2.2), q.uniform(0, 6)
    pts = [(cx + r * math.cos(a0 + t * 0.16), cz + r * math.sin(a0 + t * 0.16)) for t in range(9)]
    for (xa, za), (xb, zb) in zip(pts, pts[1:]):
        nx, nz = -(zb - za), xb - xa
        e = 0.012 / (math.hypot(nx, nz) or 1)
        put(flat_to("DECOR", "rink_line", [P(xa - nx * e, G + 0.012, za - nz * e), P(xb - nx * e, G + 0.012, zb - nz * e), P(xb + nx * e, G + 0.012, zb + nz * e), P(xa + nx * e, G + 0.012, za + nz * e)], scratch, UP))
for x, z in ((2.2, 27.0), (19.6, 26.6), (19.6, 39.0), (2.2, 39.4)):
    park_lamp(x, z)
corners_ = [(2.2, 27.0), (19.6, 26.6), (19.6, 39.0), (2.2, 39.4), (2.2, 27.0)]
for (xa, za), (xb, zb) in zip(corners_, corners_[1:]):
    lights_along([(xa + (xb - xa) * t, G + 2.98 - 2.6 * t * (1 - t), za + (zb - za) * t) for t in (i / 14 for i in range(15))], 2.2, 0.0, -0.05)
for x in (7.0, 11.0, 15.0):
    bench(x, 25.6, 0.0)
light("POINT", "rink_fill", P(RX, 4.6, RZ), 210, 0xcfe2ff, shadow_soft_size=1.2)

# ---------- ярмарка ----------
def stall(x, z, yaw, color, goods, seed):
    """Ларёк: дощатые стены, прилавок, полосатый навес, товар, гирлянда по краю. Прилавком в +z."""
    r = random.Random(seed)
    stripe = mat(f"awning_{color:x}", color)
    w, d, h = 2.9, 1.9, 2.35
    with place(x, G, z, yaw):
        m = STACK[-1]
        up_ = lambda *p: m @ P(*p)
        inside = up_(0, 1.4, 0)
        for pts in ([(-w / 2, 0, -d / 2), (w / 2, 0, -d / 2), (w / 2, h, -d / 2), (-w / 2, h, -d / 2)], [(-w / 2, 0, -d / 2), (-w / 2, 0, d / 2), (-w / 2, h, d / 2), (-w / 2, h, -d / 2)], [(w / 2, 0, -d / 2), (w / 2, 0, d / 2), (w / 2, h, d / 2), (w / 2, h, -d / 2)]):
            SURF.append(flat_to("WALLS", "hut", [up_(*p) for p in pts], hut, inside))
            c = sum((Vector(p) for p in pts), Vector()) / 4
            n = Vector((c.x, 0, c.z)).normalized() * 0.03  # наружная сторона тех же стен
            SURF.append(flat_to("WALLS", "hut", [up_(p[0] + n.x, p[1], p[2] + n.z) for p in pts], hut, up_(c.x * 9, 1, c.z * 9)))
        for px in (-w / 2, w / 2):
            for pz in (-d / 2, d / 2):
                bx(0.11, h, 0.11, px, h / 2, pz, plank_b, 0.012, cut=0.6)
        bx(w - 0.1, 0.95, 0.05, 0, 0.475, d / 2 - 0.06, plank_c, 0.008, cut=0.6)
        for k in range(9):
            bx(0.02, 0.93, 0.02, -w / 2 + 0.2 + k * 0.31, 0.475, d / 2 - 0.03, plank_b, cut=0)
        bx(w + 0.1, 0.06, 0.62, 0, 0.98, d / 2 - 0.16, C.oak, 0.012, cut=0.6)
        n_ = 9
        for k in range(n_):  # навес полосами, край фестонами
            a, b = -w / 2 - 0.25 + (w + 0.5) * k / n_, -w / 2 - 0.25 + (w + 0.5) * (k + 1) / n_
            mm = stripe if k % 2 == 0 else C.white
            put(flat_to("DECOR", mm.name, [P(a, h + 0.05, d / 2 - 0.1), P(b, h + 0.05, d / 2 - 0.1), P(b, h - 0.42, d / 2 + 0.75), P(a, h - 0.42, d / 2 + 0.75)], mm, P(0, 40, 20)))
            put(flat_to("DECOR", mm.name, [P(a, h + 0.03, d / 2 - 0.1), P(b, h + 0.03, d / 2 - 0.1), P(b, h - 0.44, d / 2 + 0.75), P(a, h - 0.44, d / 2 + 0.75)], mm, P(0, -40, 0)))
            edge = [(a, h - 0.42), (b, h - 0.42)] + [(b - (b - a) * t, h - 0.42 - 0.17 * math.sin(t * math.pi) ** 0.7) for t in (0.0, 0.25, 0.5, 0.75, 1.0)]
            for s in (1, -1):
                put(flat_to("DECOR", mm.name, [P(px, py, d / 2 + 0.75 + s * 0.004) for px, py in edge[2:]], mm, P(0, 1, s * 40)))
        # крыша со снегом
        put(flat_to("ROOF", "hut_roof", [P(-w / 2 - 0.2, h - 0.02, -d / 2 - 0.25), P(w / 2 + 0.2, h - 0.02, -d / 2 - 0.25), P(w / 2 + 0.2, h + 0.08, d / 2), P(-w / 2 - 0.2, h + 0.08, d / 2)], plank_b, P(0, -9, 0)))
        sheet_up(14, 7, lambda i, j: (-w / 2 - 0.28 + (w + 0.56) * i, h + 0.02 + 0.1 * j + 0.24 * (math.sin(i * math.pi) * math.sin(j * math.pi)) ** 0.35 * (1 + 0.25 * wave(x + i * 4, z + j * 3)), -d / 2 - 0.3 + (d + 0.4) * j))
        icicles((-w / 2 - 0.2, h - 0.03, -d / 2 - 0.27), (w / 2 + 0.2, h - 0.03, -d / 2 - 0.27), 10, 0.25, seed)
        lights_along([(-w / 2 - 0.25, h - 0.44, d / 2 + 0.77), (w / 2 + 0.25, h - 0.44, d / 2 + 0.77)], 5.5, 0.05)
        bx(1.7, 0.34, 0.04, 0, h + 0.3, d / 2 + 0.02, plank_b, 0.01, cut=0.6)
        words(goods, 0.19, mat("sign_white", 0xf4efe2), 0, h + 0.235, d / 2 + 0.045)
        bulb((0, h - 0.28, 0), 0.06, lamp_lit)
        light("POINT", "stall_lamp", up_(0, h - 0.4, 0.15), 30, 0xffc27a, shadow_soft_size=0.08)
        light("POINT", "stall_front", up_(0, 1.9, d / 2 + 1.1), 16, 0xffcf96, shadow_soft_size=0.3)
        top = 1.012
        if goods == "Пряники":
            bread, icing = mat("ginger", 0x9a5a2a), mat("icing", 0xf6f1ea)
            for i in range(4):
                bx(0.52, 0.03, 0.4, -1.05 + i * 0.7, top + 0.015, d / 2 - 0.17, C.card, 0.006, cut=0)
                for a in range(3):
                    for b in range(2):
                        px, pz = -1.22 + i * 0.7 + a * 0.17, d / 2 - 0.27 + b * 0.19
                        if (i + a) % 2:
                            cyl(px, pz, top + 0.03, top + 0.05, 0.068, bread, sides=10)
                            cyl(px, pz, top + 0.05, top + 0.054, 0.045, icing, sides=6)
                        else:
                            bx(0.1, 0.022, 0.1, px, top + 0.041, pz, bread, 0.012, yaw=0.78, cut=0)
                            bx(0.05, 0.005, 0.05, px, top + 0.055, pz, icing, cut=0)
            with place(0.0, 1.45, -d / 2 + 0.28):  # пряничный домик на полке
                bx(w - 0.4, 0.04, 0.34, 0, 0, 0, C.oak, 0.006, cut=0)
                for s in (-0.75, 0.75):
                    bx(0.4, 0.26, 0.28, s, 0.15, 0, bread, 0.006, cut=0)
                    for e in (-1, 1):
                        put(flat_to("DECOR", "icing", [P(s - 0.25, 0.27, e * 0.2), P(s + 0.25, 0.27, e * 0.2), P(s + 0.25, 0.48, 0), P(s - 0.25, 0.48, 0)], icing, P(s, 9, e * 9)))
                    bx(0.09, 0.15, 0.01, s, 0.1, 0.145, icing, cut=0)
        elif goods == "Чай и какао":
            pot_m = mat("samovar", 0xc79a42, 0.35)
            for s in (-0.95, 0.85):
                cyl(s, d / 2 - 0.2, top, top + 0.07, 0.13, pot_m, 0.1, 14)
                cyl(s, d / 2 - 0.2, top + 0.07, top + 0.36, 0.12, pot_m, 0.17, 16)
                cyl(s, d / 2 - 0.2, top + 0.36, top + 0.43, 0.17, pot_m, 0.07, 16)
                bulb((s, top + 0.47, d / 2 - 0.2), 0.03, C.dark)
                pipe([(s, top + 0.13, d / 2 - 0.06), (s, top + 0.13, d / 2 + 0.03), (s, top + 0.08, d / 2 + 0.04)], 0.014, pot_m, 6)
                for e in (-1, 1):
                    pipe([(s + e * 0.15, top + 0.31, d / 2 - 0.2), (s + e * 0.22, top + 0.26, d / 2 - 0.2), (s + e * 0.15, top + 0.2, d / 2 - 0.2)], 0.012, C.dark, 5)
            for i in range(9):
                px, pz = -0.52 + (i % 5) * 0.23, d / 2 - 0.3 + (i // 5) * 0.22
                cyl(px, pz, top, top + 0.1, 0.036, (C.red, C.white, C.green)[i % 3], 0.043, 10)
                cyl(px, pz, top + 0.088, top + 0.092, 0.036, C.brown, sides=8)
                pipe([(px + 0.04, top + 0.08, pz), (px + 0.075, top + 0.055, pz), (px + 0.038, top + 0.025, pz)], 0.007, (C.red, C.white, C.green)[i % 3], 4)
            for i in range(6):
                bx(0.26, 0.3, 0.2, -1.05 + i * 0.42, 1.6, -d / 2 + 0.22, wrap[i % 5], 0.01, cut=0)
            bx(w - 0.4, 0.04, 0.32, 0, 1.43, -d / 2 + 0.24, C.oak, 0.006, cut=0)
        elif goods == "Свечи и звёзды":
            wax, gold = mat("wax", 0xefe2c4), mat("star_gold", 0xffd873, emit=1.6)
            for i in range(13):
                px, hh = -1.2 + i * 0.2, r.uniform(0.09, 0.26)
                pz = d / 2 - 0.2 + r.uniform(-0.12, 0.12)
                cyl(px, pz, top, top + hh, 0.032, (wax, C.red, wax, C.white)[i % 4], sides=9)
                pipe([(px, top + hh, pz), (px + 0.004, top + hh + 0.02, pz)], 0.003, C.black, 3)
                put(tube("DECOR", "candle_flame", [P(px, top + hh + 0.015 + 0.012 * t, pz) for t in range(5)], lambda t: 0.011 * math.sin(min(1, t + 0.15) * math.pi) + 0.001, 6, mat("candle_flame", 0xffb650, emit=3)))
            for i in range(6):  # звёзды висят под крышей
                cx, cy = -1.15 + i * 0.46, h - 0.62 - 0.12 * (i % 2)
                pts = [(0.13 * (1 if k % 2 == 0 else 0.45) * math.sin(k * math.pi / 5), 0.13 * (1 if k % 2 == 0 else 0.45) * math.cos(k * math.pi / 5)) for k in range(10)]
                for s in (-1, 1):
                    put(recalc(add("DECOR", "star", [P(cx, cy, 0.25 + s * 0.03)] + [P(cx + a, cy + b, 0.25) for a, b in pts], [(0, 1 + k, 1 + (k + 1) % 10) for k in range(10)], gold if i % 2 else C.red)))
                pipe([(cx, cy + 0.13, 0.25), (cx, h, 0.25)], 0.004, C.dark, 3)
        else:  # вязаные вещи
            for i in range(8):
                px = -1.15 + i * 0.33
                m_ = wrap[i % 5]
                for s in (0, 1):
                    bx(0.09, 0.15, 0.04, px + s * 0.12, top + 0.03, d / 2 - 0.2, m_, 0.018, yaw=0.2 * (i % 3 - 1), cut=0)
                    bx(0.1, 0.05, 0.05, px + s * 0.12, top + 0.02, d / 2 - 0.1, C.white, 0.015, cut=0)
            pipe([(-w / 2, h - 0.35, -0.1), (w / 2, h - 0.35, -0.1)], 0.012, C.oak, 5)
            for i in range(7):
                px = -1.2 + i * 0.4
                bx(0.24, 0.85, 0.035, px, h - 0.78, -0.1, wrap[(i + 1) % 5], 0.012, cut=0)
                for k in range(3):
                    bx(0.245, 0.05, 0.04, px, h - 0.55 - k * 0.2, -0.1, wrap[(i + 3) % 5], cut=0)
        solid(w + 0.15, d + 0.1, tall=True)


for x, z, yaw, color, goods, sd in ((-22.0, 31.6, 0.0, 0xa8242c, "Пряники", 3), (-26.0, 31.6, 0.0, 0x2c5a3e, "Чай и какао", 4), (-22.0, 39.5, math.pi, 0x2d4f86, "Свечи и звёзды", 5), (-26.0, 39.5, math.pi, 0xb0702a, "Варежки", 6)):
    stall(x, z, yaw, color, goods, sd)
for z in (31.9, 39.2):
    park_lamp(-24.0, z)
for x in (-20.6, -23.9, -27.4):  # огни поперёк ярмарки
    lights_along([(x, G + 2.75 - 1.3 * t * (1 - t), 32.7 + 5.7 * t) for t in (i / 10 for i in range(11))], 3.2, 0.0, -0.05)
for x, z, y_ in ((-24.1, 33.0, 0.0), (-19.9, 33.6, 0.4)):  # столики-бочки
    cyl(x, z, G, G + 0.5, 0.25, plank, 0.31, 14)
    cyl(x, z, G + 0.5, G + 0.98, 0.31, plank, 0.25, 14)
    for yy in (0.14, 0.5, 0.84):
        cyl(x, z, G + yy, G + yy + 0.04, 0.318 if yy == 0.5 else 0.285, iron, sides=14)
    cyl(x, z, G + 0.98, G + 1.02, 0.4, C.oak, sides=18)
    solid_at(x, z, 0.62, 0.62)
    for a in (0.4, 2.6):
        px, pz = x + 0.2 * math.cos(a), z + 0.2 * math.sin(a)
        cyl(px, pz, G + 1.02, G + 1.11, 0.034, C.red, 0.04, 9)

# ---------- костёр ----------
FX_, FZ_ = -32.5, 35.5
stone = mat("stone", 0x77736d)
for i in range(14):
    a = 2 * math.pi * i / 14
    with place(FX_ + 0.72 * math.cos(a), G, FZ_ + 0.72 * math.sin(a), -a + q.uniform(-0.3, 0.3)):
        bx(q.uniform(0.2, 0.28), q.uniform(0.16, 0.26), q.uniform(0.26, 0.32), 0, 0.08, 0, stone, 0.05, cut=0)
cyl(FX_, FZ_, G - 0.01, G + 0.03, 0.66, mat("ash", 0x2b2725), sides=16)
ember = mat("ember", 0xff6a1e, emit=2.2)
for i in range(7):
    a = 2 * math.pi * i / 7
    pipe([(FX_ + 0.5 * math.cos(a), G + 0.05, FZ_ + 0.5 * math.sin(a)), (FX_ + 0.03 * math.cos(a), G + 0.62, FZ_ + 0.03 * math.sin(a))], 0.05, mat("char", 0x2a1d16) if i % 2 else plank_b, 7)
for i in range(16):
    a, r = q.uniform(0, 6.28), q.uniform(0, 0.42)
    bulb((FX_ + r * math.cos(a), G + 0.06, FZ_ + r * math.sin(a)), q.uniform(0.03, 0.07), ember)
solid_at(FX_, FZ_, 1.6, 1.6)
solid_at(FX_, FZ_, 1.6, 1.6, yaw=math.pi / 4)
light("POINT", "fire", P(FX_, G + 0.75, FZ_), 260, 0xff8a3a, shadow_soft_size=0.25)
WALK["spots"].append({"kind": "fire", "x": FX_, "y": G + 0.1, "z": FZ_, "yaw": 0.0})
WALK["spots"].append({"kind": "smoke", "x": FX_, "y": G + 1.5, "z": FZ_, "yaw": 0.0})
for v in (55, 125, 235, 305):  # лавки из брёвен
    a = math.radians(v)
    with place(FX_ + 2.35 * math.cos(a), G, FZ_ + 2.35 * math.sin(a), -a - math.pi / 2):
        pipe([(-0.95, 0.24, 0), (0.95, 0.24, 0)], 0.2, plank_b, 10)
        for px in (-0.955, 0.955):
            disc(px, 0.24, 0, 0.19, 0.01, C.beech, 12, axis="x")
        bx(1.7, 0.05, 0.3, 0, 0.44, 0, C.oak, 0.015, cut=0.6)
        for px in (-0.6, 0.6):
            bx(0.16, 0.12, 0.5, px, 0.06, 0, plank_b, 0.02, cut=0)
        solid(1.95, 0.46)
        for px in (-0.5, 0.05, 0.6):
            p = STACK[-1] @ P(px, 0, 0.02)
            WALK["spots"].append({"kind": "seat", "x": p.x, "y": p.z, "z": -p.y, "yaw": -a - math.pi / 2})
woodpile(-36.6, 36.0, G, 2.2, 1.0, math.pi / 2, 8)

# ---------- вертеп: хлев со звездой ----------
with place(-33.0, G, 27.8, 0.0):
    w, d, h = 4.2, 2.4, 2.3
    m0 = STACK[-1]
    for pts, to in (([(-w / 2, 0, -d / 2), (w / 2, 0, -d / 2), (w / 2, h, -d / 2), (-w / 2, h, -d / 2)], (0, 1, 9)), ([(-w / 2, 0, -d / 2), (-w / 2, 0, d / 2), (-w / 2, h, d / 2), (-w / 2, h, -d / 2)], (9, 1, 0)), ([(w / 2, 0, -d / 2), (w / 2, 0, d / 2), (w / 2, h, d / 2), (w / 2, h, -d / 2)], (-9, 1, 0))):
        SURF.append(flat_to("WALLS", "hut", [m0 @ P(*p) for p in pts], hut, m0 @ P(*to)))
        SURF.append(flat_to("WALLS", "hut", [m0 @ P(p[0] * 1.012, p[1], p[2] * 1.02) for p in pts], hut, m0 @ P(-to[0] * 9, 1, -to[2] * 9)))
    for px in (-w / 2, w / 2):
        for pz in (-d / 2, d / 2):
            bx(0.16, h, 0.16, px, h / 2, pz, plank_b, 0.02, cut=0.6)
    bx(w + 0.4, 0.16, 0.16, 0, h, d / 2, plank_b, 0.02, cut=0.6)
    for s in (-1, 1):  # двускатная крыша, сверху снег
        put(flat_to("ROOF", "stable_roof", [P(s * (w / 2 + 0.4), h - 0.12, -d / 2 - 0.3), P(s * (w / 2 + 0.4), h - 0.12, d / 2 + 0.4), P(0, h + 1.0, d / 2 + 0.4), P(0, h + 1.0, -d / 2 - 0.3)], plank_b, P(0, -9, 0)))
        sheet_up(8, 8, lambda i, j: (s * (w / 2 + 0.46) * (1 - i), h - 0.1 + 1.12 * i + 0.16 * (math.sin(min(1, i * 1.6 + 0.15) * math.pi / 2) * math.sin(j * math.pi) ** 0.3) * (1 + 0.2 * wave(i * 5 * s, j * 4)), -d / 2 - 0.36 + (d + 0.82) * j))
    for pts in ([(-w / 2 - 0.3, h - 0.08), (w / 2 + 0.3, h - 0.08), (0, h + 0.98)],):
        for z_, to in ((-d / 2, -9), (-d / 2 + 0.02, 9)):
            put(flat_to("DECOR", "planks_a", [P(a, b, z_) for a, b in pts], plank, P(0, 1, to)))
    icicles((-w / 2 - 0.42, h - 0.12, d / 2 + 0.3), (-w / 2 - 0.42, h - 0.12, -d / 2), 9, 0.26, 3)
    hay = mat("hay", 0xc9a24a)
    for i in range(170):  # солома на полу
        a, b, c = q.uniform(-w / 2 + 0.2, w / 2 - 0.2), q.uniform(-d / 2 + 0.2, d / 2), q.uniform(0, 3.1)
        pipe([(a, 0.02 + q.uniform(0, 0.05), b), (a + 0.24 * math.cos(c), 0.03 + q.uniform(0, 0.07), b + 0.24 * math.sin(c))], 0.006, hay, 3)
    with place(0, 0, 0.1):  # ясли
        for s in (-1, 1):
            for e in (-1, 1):
                pipe([(e * 0.42, 0, s * 0.26), (e * 0.42, 0.68, -s * 0.2)], 0.025, plank_b, 5)
            for k in range(3):
                bx(1.05, 0.09, 0.025, 0, 0.42 + k * 0.1, s * (0.08 + k * 0.06), plank_c, 0.006, cut=0)
        for i in range(90):
            a, b, c = q.uniform(-0.48, 0.48), q.uniform(-0.17, 0.17), q.uniform(0, 3.1)
            pipe([(a, 0.56 + q.uniform(0, 0.1), b), (a + 0.17 * math.cos(c), 0.6 + q.uniform(0, 0.12), b + 0.1 * math.sin(c))], 0.006, hay, 3)
        sheet_up(8, 6, lambda i, j: (-0.3 + 0.6 * i, 0.66 + 0.09 * math.sin(i * math.pi) ** 0.6 * math.sin(j * math.pi) ** 0.6 + 0.01 * wave(i * 9, j * 9), -0.14 + 0.28 * j), mat("cloth", 0xe8e2d2))
        solid(1.2, 0.7)

    def sheep(x, z, yaw, s=1.0):
        """Овечка: кудрявое тело из шариков, тёмная мордочка."""
        r = random.Random(int(x * 10) + 40)
        with place(x, 0, z, yaw):
            wool, face_ = mat("wool", 0xe9e2d2), mat("sheep_face", 0x3a322d)
            for i in range(30):
                t, a = r.uniform(-1, 1), r.uniform(0, 6.28)
                k = math.sqrt(max(0.05, 1 - t * t))
                bulb((0.36 * s * t, s * (0.5 + 0.18 * k * math.sin(a)), 0.18 * s * k * math.cos(a)), 0.105 * s, wool, 1)
            bulb((0.46 * s, 0.64 * s, 0), 0.1 * s, wool, 2)
            put(tube("DECOR", "sheep_face", [P(0.46 * s, 0.66 * s, 0), P(0.56 * s, 0.6 * s, 0), P(0.66 * s, 0.54 * s, 0)], lambda t: (0.075 - 0.03 * t) * s, 9, face_))
            for e in (-1, 1):
                pipe([(0.47 * s, 0.68 * s, e * 0.06), (0.45 * s, 0.65 * s, e * 0.16 * s)], 0.02 * s, face_, 5)
                for px in (-0.2, 0.22):
                    pipe([(px * s, 0.38 * s, e * 0.1 * s), (px * s, 0, e * 0.1 * s)], 0.026 * s, face_, 6)
            solid(0.95 * s, 0.5 * s)

    sheep(-1.35, 0.35, -0.5)
    sheep(1.4, 0.2, 3.7)
    sheep(1.15, 1.75, 2.5, 0.72)
    for s in (-1, 1):
        solid(0.2, d, s * w / 2, 0, tall=True)
    solid(w, 0.2, 0, -d / 2, tall=True)
    gold = mat("star_gold", 0xffd873, emit=1.6)  # звезда на коньке
    pts = [(0.42 * (1 if k % 2 == 0 else 0.42) * math.sin(k * math.pi / 5), 0.42 * (1 if k % 2 == 0 else 0.42) * math.cos(k * math.pi / 5)) for k in range(10)]
    for s in (-1, 1):
        put(recalc(add("DECOR", "star_gold", [P(0, h + 1.55, d / 2 + 0.4 + s * 0.09)] + [P(a, h + 1.55 + b, d / 2 + 0.4) for a, b in pts], [(0, 1 + i, 1 + (i + 1) % 10) for i in range(10)], gold)))
    BULBS.append(m0 @ P(0, h + 1.55, d / 2 + 0.55))
    light("POINT", "stable_star", m0 @ P(0, h + 1.5, d / 2 + 1.0), 40, 0xffd48a, shadow_soft_size=0.2)
    light("POINT", "stable_in", m0 @ P(0, 1.9, 0.5), 38, 0xffb45e, shadow_soft_size=0.15)

# ---------- беседка ----------
BX, BZ, BR = -17.6, 46.8, 2.5
post = [(BX + BR * math.cos(math.radians(22.5 + 45 * k)), BZ + BR * math.sin(math.radians(22.5 + 45 * k))) for k in range(8)]
lay([(BX + (x - BX) * 1.06, BZ + (z - BZ) * 1.06) for x, z in post], surf("deck", 0x9a7350, "BOARDS"), G + 0.14)
step(BX - BR, BX + BR, BZ - BR, BZ + BR, G + 0.14)
white_w = mat("gazebo_white", 0xe8e4da)
for k, (x, z) in enumerate(post):
    xb, zb = post[(k + 1) % 8]
    ln, a = math.hypot(xb - x, zb - z), math.atan2(-(zb - z), xb - x)
    bx(0.13, 2.45, 0.13, x, G + 1.3, z, white_w, 0.015, yaw=-math.radians(22.5 + 45 * k), cut=0.6)
    solid_at(x, z, 0.2, 0.2)
    with place((x + xb) / 2, G + 0.14, (z + zb) / 2, a):
        bx(ln + 0.18, 0.16, 0.05, 0, -0.08, 0, plank_b, 0.006, cut=0.5)
        bx(ln, 0.16, 0.09, 0, 2.32, 0, white_w, 0.01, cut=0.6)
        for s in (-1, 1):  # кружевные уголки
            pipe([(s * ln / 2, 1.85, 0), (s * ln / 4, 2.15, 0), (0, 2.24, 0)], 0.022, white_w, 5)
        if k != 5:  # с этой стороны вход
            for y_ in (0.18, 0.88):
                bx(ln, 0.06, 0.07, 0, y_, 0, white_w, 0.008, cut=0.6)
            for i in range(1, 8):
                bx(0.035, 0.66, 0.035, -ln / 2 + ln * i / 8, 0.53, 0, white_w, cut=0)
            solid(ln + 0.1, 0.12)
            if k not in (4, 6):
                inner = 1 if (P(0, 0, 0) - (STACK[-1].inverted() @ P(BX, 0, BZ))).y > 0 else -1  # к середине беседки
                bx(ln - 0.45, 0.05, 0.36, 0, 0.45, inner * 0.27, bench_w, 0.01, cut=0.6)
                for s in (-1, 1):
                    bx(0.05, 0.43, 0.3, s * (ln / 2 - 0.32), 0.215, inner * 0.27, bench_w, cut=0)
                solid(ln - 0.45, 0.34, 0, inner * 0.27)
                p = STACK[-1] @ P(0, 0, inner * 0.3)
                WALK["spots"].append({"kind": "seat", "x": p.x, "y": p.z, "z": -p.y, "yaw": math.atan2(BX - p.x, BZ + p.y)})
        lights_along([(-ln / 2, 2.22, 0.07), (ln / 2, 2.22, 0.07)], 5, 0.05)
    # грань крыши: доски снизу, снег сверху
    ex, ez, fx_, fz_ = BX + (x - BX) * 1.2, BZ + (z - BZ) * 1.2, BX + (xb - BX) * 1.2, BZ + (zb - BZ) * 1.2
    put(flat_to("ROOF", "gazebo_roof", [P(ex, G + 2.5, ez), P(fx_, G + 2.5, fz_), P(BX, G + 3.9, BZ)], plank_b, P(BX, -9, BZ)))
    sheet_up(5, 6, lambda i, j, ex=ex, ez=ez, fx_=fx_, fz_=fz_: ((ex + (fx_ - ex) * i) * (1 - j) + BX * j, G + 2.5 + 1.42 * j + 0.13 * math.sin(min(1, j * 5 + 0.05) * math.pi / 2) * (1 + 0.25 * wave(ex + i * 3, j * 4)), (ez + (fz_ - ez) * i) * (1 - j) + BZ * j))
    icicles((ex, G + 2.49, ez), (fx_, G + 2.49, fz_), 7, 0.22, k + 1)
bulb((BX, G + 4.12, BZ), 0.13, white_w, 2)
pipe([(BX, G + 3.6, BZ), (BX, G + 2.75, BZ)], 0.012, iron, 4)
bulb((BX, G + 2.65, BZ), 0.13, lamp_lit, 2)
light("POINT", "gazebo_lamp", P(BX, G + 2.45, BZ), 62, 0xffc27a, shadow_soft_size=0.14)
WALK["spots"].append({"kind": "lamp", "x": BX, "y": G + 2.65, "z": BZ, "yaw": 0.0})

# ---------- горка ----------
SZ0, SZ1, TOP = 47.9, 49.7, 1.6
SX0, SX1 = -39.4, -28.2  # низ ската и низ лестницы
zone(SX0 - 0.6, SX1 + 0.6, SZ0, SZ1, G, 9.0, G + TOP)
mid_ = (SZ0 + SZ1) / 2
for k in range(10):
    x1_ = SX1 - k * 0.28
    y_ = G + 0.16 * (k + 1)
    bx(0.3, 0.05, SZ1 - SZ0 - 0.16, x1_ - 0.14, y_ - 0.025, mid_, plank_c, 0.008, cut=0.6)
    bx(0.03, 0.16, SZ1 - SZ0 - 0.2, x1_ - 0.28, y_ - 0.03, mid_, plank_b, cut=0)
    bx(0.12, 0.025, SZ1 - SZ0 - 0.3, x1_ - 0.2, y_ + 0.008, mid_, lump, 0.008, cut=0)
    step(x1_ - 0.28, x1_, SZ0, SZ1, y_)
PX1, PX0 = SX1 - 2.8, SX1 - 4.3
step(PX0, PX1, SZ0, SZ1, G + TOP)
bx(PX1 - PX0, 0.06, SZ1 - SZ0 - 0.1, (PX0 + PX1) / 2, G + TOP - 0.03, mid_, plank_c, 0.01, cut=0.6)
slope = lambda x: G + TOP * ((x - SX0) / (PX0 - SX0)) ** 1.18
n_ = 40
for k in range(n_):
    a, b = SX0 + (PX0 - SX0) * k / n_, SX0 + (PX0 - SX0) * (k + 1) / n_
    step(a, b, SZ0, SZ1, slope((a + b) / 2))
sheet_up(26, 5, lambda i, j: (SX0 - 0.2 + (PX0 - SX0 + 0.2) * i, slope(max(SX0, SX0 - 0.2 + (PX0 - SX0 + 0.2) * i)) + 0.004, SZ0 + 0.1 + (SZ1 - SZ0 - 0.2) * j), ice)
for z in (SZ0 + 0.04, SZ1 - 0.04):  # борта и перила
    sheet = [(SX0, G), (PX0, G), (PX0, G + TOP), *[(PX0 - (PX0 - SX0) * t, slope(PX0 - (PX0 - SX0) * t)) for t in (0.2, 0.4, 0.6, 0.8)]]
    for s in (-1, 1):
        put(flat_to("DECOR", "planks_a", [P(a, b, z + s * 0.02) for a, b in sheet], plank, P(-34, 0, z + s * 40)))
        put(flat_to("DECOR", "planks_a", [P(a, b, z + s * 0.02) for a, b in ((PX0, G), (SX1, G), (SX1, G + 0.12), (PX1, G + TOP), (PX0, G + TOP))], plank, P(-30, 0, z + s * 40)))
    pipe([(PX0 - (PX0 - SX0) * t, slope(PX0 - (PX0 - SX0) * t) + 0.2, z) for t in (0, 0.2, 0.4, 0.6, 0.8, 0.98)], 0.045, mat("slide_red", 0xa8242c), 6)
    pipe([(SX1, G + 1.0, z), (PX1, G + TOP + 0.95, z), (PX0, G + TOP + 0.95, z)], 0.035, mat("slide_red", 0xa8242c), 6)
    for x, y_ in ((SX1, 0.0), (SX1 - 1.4, 0.8), (PX1, TOP), (PX0, TOP)):
        bx(0.09, 1.0, 0.09, x, G + y_ + 0.5, z, plank_b, 0.01, cut=0.5)
    solid_at((SX0 + SX1) / 2, z, SX1 - SX0 - 0.4, 0.1)
for x, z, r in ((-34.0, 47.2, 0.9), (-31.0, 50.4, 0.8), (-37.0, 50.3, 0.7)):
    drift(x, z, r, 0.35, G, seed=x)
lights_along([(SX1, G + 1.06, SZ0 + 0.04), (PX1, G + TOP + 1.01, SZ0 + 0.04), (PX0, G + TOP + 1.01, SZ0 + 0.04)], 5, wire=False)
park_lamp(-30.8, 46.9)
sledge(-38.6, 46.6, G + 0.01, 0.5)
sledge(-27.2, 50.5, G + 0.01, 2.2)

# ---------- снежный лабиринт ----------
MX, MZ, CELL, NX, NZ = 3.6, 42.4, 2.0, 8, 4
maze = random.Random(41)
cut_, seen, stack_ = set(), {(0, 1)}, [(0, 1)]
while stack_:
    i, j = stack_[-1]
    near_ = [(a, b) for a, b in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)) if 0 <= a < NX and 0 <= b < NZ and (a, b) not in seen]
    if not near_:
        stack_.pop()
        continue
    n = maze.choice(near_)
    cut_.add(frozenset(((i, j), n)))
    seen.add(n)
    stack_.append(n)


def snow_wall(xa, za, xb, zb):
    ln, a = math.hypot(xb - xa, zb - za), math.atan2(-(zb - za), xb - xa)
    with place((xa + xb) / 2, G, (za + zb) / 2, a):
        ends = ln / 2 + 0.24

        def f(i, j):
            u = -ends + 2 * ends * i
            t = j * math.pi
            top_ = 1.95 + 0.1 * wave(xa + u, za, 1.3)
            return u, max(0.0, top_ * math.sin(t) ** 0.36) - 0.02, 0.25 * math.copysign(abs(math.cos(t)) ** 0.5, math.cos(t)) * (1 + 0.12 * wave(u * 2 + xa, za + j * 3))
        sheet_up(6 * max(1, round(ln / CELL)), 9, f)
        for s in (-1, 1):  # торцы
            sheet_up(5, 3, lambda i, j: (s * (ends - 0.02 + 0.1 * math.sin(j * math.pi / 2)), (1 - j) * 1.9 * math.sin(max(0.02, min(0.98, i)) * math.pi) ** 0.36, 0.24 * math.cos(i * math.pi)), up=(s, 0, 0))
        solid(ln + 0.42, 0.46, tall=True)


for j in range(NZ + 1):  # стены вдоль x: соседние куски — одной стеной
    run_ = None
    for i in range(NX + 1):
        wall_ = i < NX and (j in (0, NZ) or frozenset(((i, j - 1), (i, j))) not in cut_)
        if wall_ and run_ is None:
            run_ = i
        if not wall_ and run_ is not None:
            snow_wall(MX + run_ * CELL, MZ + j * CELL, MX + i * CELL, MZ + j * CELL)
            run_ = None
for i in range(NX + 1):
    run_ = None
    for j in range(NZ + 1):
        wall_ = j < NZ and ((i == 0 and j != 1) or i == NX or (0 < i < NX and frozenset(((i - 1, j), (i, j))) not in cut_))
        if wall_ and run_ is None:
            run_ = j
        if not wall_ and run_ is not None:
            snow_wall(MX + i * CELL, MZ + run_ * CELL, MX + i * CELL, MZ + j * CELL)
            run_ = None
rect(MX, MX + NX * CELL, MZ, MZ + NZ * CELL, trod, G - 0.008)
far_cell = (MX + (NX - 0.5) * CELL, MZ + 0.5 * CELL)  # в дальнем углу ёлочка с огнями
spruce(*far_cell, 1.7, 0.55, G, 91, lights=True, toys=True)
light("POINT", "maze_tree", P(far_cell[0], G + 1.5, far_cell[1] + 0.9), 20, 0xffc27a, shadow_soft_size=0.2)
for x, z in ((3.0, 41.6), (12.0, 51.2)):
    park_lamp(x, z)
for i in (1, 2):  # фонарики у входа
    with place(MX, G, MZ + CELL * i):
        bx(0.16, 0.22, 0.16, 0, 2.08, 0, lamp_lit, 0.01, cut=0)
        bx(0.22, 0.03, 0.22, 0, 2.21, 0, iron, 0.01, cut=0)

# ---------- снеговики и крепость ----------
snowman(-3.6, 48.4, G, math.pi - 0.3)
snowman(-2.2, 48.9, G, math.pi + 0.1)
with place(-5.0, G, 48.9, math.pi - 0.5):
    for h_, r_ in ((0.24, 0.29), (0.64, 0.21), (0.94, 0.14)):
        bulb((0, h_, 0), r_, lump, 3)
    put(tube("DECOR", "carrot", [P(0, 0.94, 0.12), P(0, 0.93, 0.26)], lambda t: 0.02 * (1 - t) + 0.003, 6, mat("carrot", 0xd9702a)))
    for e in (-1, 1):
        bulb((e * 0.05, 0.99, 0.125), 0.014, C.black)
    cyl(0, 0, 1.03, 1.12, 0.12, C.red, 0.08, 12)
    bulb((0, 1.14, 0), 0.035, C.white)
    solid(0.6, 0.6)
bench(-3.4, 45.4 + 5.3, math.pi)

# ---------- деревья ----------
for x, z, h_, r_, sd, li in ((-20.6, 27.2, 4.6, 1.5, 201, True), (-15.4, 23.0, 3.4, 1.1, 202, True), (-7.0, 23.0, 3.6, 1.15, 203, True), (-2.2, 27.4, 5.0, 1.6, 204, True), (0.6, 22.6, 4.2, 1.4, 205, False), (-28.8, 28.0, 5.2, 1.7, 206, True), (-38.0, 31.0, 5.6, 1.8, 207, False), (-38.4, 41.6, 5.0, 1.6, 208, True), (-22.6, 45.6, 4.4, 1.5, 209, True), (-11.6, 49.4, 4.8, 1.6, 210, True), (0.2, 41.0, 3.8, 1.3, 211, True), (18.4, 22.4, 5.0, 1.6, 212, False)):
    spruce(x, z, h_, r_, G, sd, lights=li, dense=0.8)
    drift(x, z, r_ * 0.8, 0.2, G, seed=sd)
for k in range(15):  # опушка за забором
    spruce(X0 + 1.5 + k * 4.2 + q.uniform(-1, 1), 54.4 + q.uniform(-0.6, 0.9), q.uniform(4.5, 7.5), q.uniform(1.4, 2.0), G, 230 + k, dense=0.55)
    WALK["blocks"].pop()
for x, z, h_, sd in ((-17.6, 26.2, 7.0, 301), (-5.6, 45.8, 7.4, 302), (-36.6, 26.6, 7.6, 303), (-27.6, 42.6, 7.0, 304), (6.0, 22.6, 7.2, 305), (14.0, 22.4, 6.8, 306)):
    bare(x, z, h_, sd)
    solid_at(x, z, 0.4, 0.4)
    drift(x, z, 0.8, 0.2, G, seed=sd)
for k, (x, z) in enumerate(((-14.4, 20.7), (-16.2, 20.8), (-8.0, 20.7), (-5.8, 20.8), (-3.4, 20.7), (3.0, 20.8), (10.0, 20.7), (-30.0, 25.8), (-20.0, 50.6), (-8.4, 50.6))):
    bush(x, z, 0.85, G, 320 + k)
    solid_at(x, z, 0.8, 0.7)
for k in range(26):  # мелкие сугробы, чтобы поле не было столом
    x, z = q.uniform(X0 + 2, X1 - 2), q.uniform(21.5, Z1 - 1.5)
    if math.hypot(x - TREE[0], z - TREE[1]) < 10.5 or (x > 2 and 26 < z) or (-29 < x < -18 and 30 < z < 41) or math.hypot(x - FX_, z - FZ_) < 4 or abs(x + 11.2) < 2.4 or z > 45:
        continue
    drift(x, z, q.uniform(0.6, 1.3), q.uniform(0.1, 0.2), G - 0.01, seed=k)
footprints([(-11.0, 20.8), (-11.5, 23.4), (-11.2, 25.9)], G + 0.004, 0.37, 0.1, 31)
footprints([(-7.5, 27.0), (-3.6, 23.6), (4.0, 24.0), (9.0, 24.6)], G - 0.012, 0.38, 0.1, 32)
footprints([(-28.6, 34.6), (-31.2, 31.2), (-32.6, 30.0)], G + 0.002, 0.36, 0.1, 33)
footprints([(-16.0, 43.4), (-13.0, 47.6), (-6.0, 47.0), (-3.4, 46.6)], G - 0.012, 0.36, 0.1, 34)
cat(-20.4, G + 1.03, 32.6, -1.9, 0x3b3a3d)


def settle():
    """Поставить готовый сад на место: предметы, огни и план разом."""
    bpy.context.view_layer.update()
    by = P(SHIFT[0], 0, SHIFT[1])
    for o in bpy.data.objects:
        if o.parent is None:
            o.matrix_world = Matrix.Translation(by) @ o.matrix_world
    for p in BULBS:
        p += by
    SPRIGS.v = [tuple(Vector(v) + by) for v in SPRIGS.v]
    for list_ in WALK.values():
        for o in list_:
            for k in o:
                if k in ("x", "x0", "x1"):
                    o[k] += SHIFT[0]
                elif k in ("z", "z0", "z1"):
                    o[k] += SHIFT[1]


settle()
light("SUN", "dusk", P(-20, 30, -10), 0.7, 0x9db8e8, P(-10, 0, 5), angle=0.6)
finish("garden", 2048, 1.28, world=(0.115, 0.15, 0.235), rays=0.8, split=lambda p: p.x < -16.5 + SHIFT[0], tints=TINTS)
