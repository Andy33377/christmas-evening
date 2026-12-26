"""
Чердак над залом: дуги крыши на красных фермах, тёмный профлист, труба вентиляции в фольге и всё, что туда сложили.
Вход — по железной лестнице сзади (rooms_back.py). По фото и видео организатора 26.12.2026, размеры на глаз; вещи — похожие, а не опись.
Запуск: npm run rooms:build -- attic (--quick, --check).
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from street_kit import *  # noqa: E402,F403

UP, EAVE, X1, Z0, Z1 = 3.72, 3.75, 8.9, -8.1, 16.5
stone = surf("limestone_in", 0xa3967f, "STONE")
slab = surf("attic_floor", 0x77736c, "PAINT")
tin_in = surf("roof_inside", 0x5b6068, "TIN")
ply = surf("plywood", 0x8d7452, "BOARDS")
red_iron = mat("truss_red", 0x6a2420)
sky_slit = mat("roof_slit", 0xaebfe0, emit=1.1)
foil = mat("duct_foil", 0xb9a878, 0.45)
R = Room("Чердак", -6.6, 6.6, Z0 + 0.1, Z1, UP, 3.4)
WALK["rooms"][-1]["sees"] = ["back", "yard"]
rnd = random.Random(77)

# ---------- коробка ----------
T = (0, 0.02, 0.05, 0.1, 0.18, 0.28, 0.4, 0.55, 0.75, 0.93, 1.0)
half = [(-X1 + 9.3 * t * 0.957, EAVE + 3.4 * (1 - (1 - t) ** 2.1) ** 0.6) for t in T]
arc = half + [(-x, y) for x, y in half[-2::-1]]
top_at = lambda x: next(ya + (yb - ya) * (x - xa) / (xb - xa) for (xa, ya), (xb, yb) in zip(arc, arc[1:]) if xa - 1e-6 <= x <= xb + 1e-6)
mid = P(0, UP + 1.5, 4)
SURF.append(flat_to("FLOOR", "floor", [P(-X1, UP, Z0), P(X1, UP, Z0), P(X1, UP, Z1), P(-X1, UP, Z1)], slab, mid))
for (xa, ya), (xb, yb) in zip(arc, arc[1:]):
    SURF.append(flat_to("ROOF", "roof_in", [P(xa, ya, Z0), P(xb, yb, Z0), P(xb, yb, Z1), P(xa, ya, Z1)], tin_in, mid))
shape = [(-X1, UP)] + arc + [(X1, UP)]
opening(R.S, 0.47, 1.43, 2.0, 16.9, stone, floor=slab)
cut_poly(lambda x, y: P(x, y, Z1), shape, [(0.47, 1.43, UP, UP + 2.0)], stone, mid)
SURF.append(flat_to("WALLS", "wall_front", [P(x, y, Z0) for x, y in shape], stone, mid))
zone(0.47, 1.43, Z1 - 0.4, 17.2, UP, 2.0)
for u, y0, y1 in ((0.45, 0, 2.02), (1.45, 0, 2.02)):  # пена и уголок вокруг двери
    for k in range(9):
        y = UP + 0.1 + k * 0.22
        put(tube("DECOR", "foam_yellow", [P(u, y, Z1 - 0.01), P(u + rnd.uniform(-0.02, 0.02), y + 0.24, Z1 - 0.015)], rnd.uniform(0.022, 0.042), 6, mat("foam_yellow", 0xc9a24a)))
for a, b in (((0.5, UP), (0.5, UP + 1.98)), ((1.4, UP), (1.4, UP + 1.98)), ((0.5, UP + 1.98), (1.4, UP + 1.98))):
    bx(max(0.04, abs(b[0] - a[0]) + 0.04), max(0.04, abs(b[1] - a[1]) + 0.04), 0.1, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 16.8, C.dark, cut=0.7)


def attic_door(w, h):
    """Дверь обита коричневой кожей, посередине узкое стекло. Со стороны чердака и со стороны лестницы одинаковая."""
    leather, dark = mat("door_leather", 0x4a231f), mat("door_edge", 0x2c1512)
    g0, g1, y0, y1 = w * 0.36, w * 0.64, 0.86, 1.62
    for x0, x1, ya, yb in ((0, w, 0, y0), (0, w, y1, h), (0, g0, y0, y1), (g1, w, y0, y1)):
        bx(x1 - x0, yb - ya, 0.052, (x0 + x1) / 2, (ya + yb) / 2, 0, leather, cut=0.4)
    for s in (-1, 1):
        for x in (g0, g1):
            bx(0.03, y1 - y0 + 0.05, 0.012, x, (y0 + y1) / 2, s * 0.03, dark, cut=0)
        for y in (y0, y1):
            bx(g1 - g0 + 0.05, 0.03, 0.012, w / 2, y, s * 0.03, dark, cut=0)
        flat([(g0, y0, s * 0.008), (g1, y0, s * 0.008), (g1, y1, s * 0.008), (g0, y1, s * 0.008)], unlit, (w / 2, 1.2, s * 40))
        bx(0.045, 0.17, 0.012, w - 0.075, 1.03, s * 0.032, C.steel, cut=0)
        pipe([(w - 0.075, 1.06, s * 0.035), (w - 0.075, 1.06, s * 0.075), (w - 0.18, 1.06, s * 0.075)], 0.009, C.chrome, 6)
        for k in range(5):
            for x in (0.04, w - 0.04):
                bulb((x, 0.12 + k * (h - 0.24) / 4, s * 0.028), 0.009, C.steel, 1)


door("hatch", (1.38, 16.87), (0.52, 16.87), 1.94, 98, attic_door, y=UP + 0.012, opened=False)

# ---------- фермы, прогоны, щель у конька ----------
beam = lambda a, b, r=0.035, m=red_iron: pipe([a, b], r, m, 4)
FZ = [-6.2 + 2.95 * k for k in range(8)]
for z in FZ:
    pts = [(x, y - 0.1, z) for x, y in arc[2:-2]]
    pipe(pts, 0.045, red_iron, 5)
    low = lambda x: UP + 2.62 + 0.42 * (1 - (x / 6.2) ** 2)
    nodes = [-6.2, -4.65, -3.1, -1.55, 0, 1.55, 3.1, 4.65, 6.2]
    lows = [(x, min(low(x), top_at(x) - 0.12), z) for x in nodes]
    pipe(lows, 0.04, red_iron, 5)
    for k, (a, b) in enumerate(zip(lows, lows[1:])):
        hi = lambda x: (x, top_at(x) - 0.12, z)
        beam(a, hi(b[0]), 0.022) if k < 4 else beam(hi(a[0]), b, 0.022)
        beam(b, hi(b[0]), 0.022)
for x in (-7.2, -5.4, -3.6, -1.8, 1.8, 3.6, 5.4, 7.2):
    beam((x, top_at(x) - 0.05, Z0), (x, top_at(x) - 0.05, Z1), 0.03)
for k in range(32):  # щель под коньком: через неё видно небо
    z = Z0 + 0.4 + k * 0.76
    flat([(0.55, top_at(0.55) - 0.02, z), (0.78, top_at(0.78) - 0.02, z), (0.78, top_at(0.78) - 0.02, z + 0.68), (0.55, top_at(0.55) - 0.02, z + 0.68)], sky_slit, (0, -40, z))
light("AREA", "slit", P(0.66, UP + 3.1, 4), 150, 0x9db8f0, P(0.66, 0, 4), size=1.2)

# ---------- труба вентиляции ----------
def duct(path, r, m=foil, seed=1):
    q = random.Random(seed)
    v = [Vector(p) for p in path]
    rings, faces, S_ = [], [], 16
    n = 0
    for a, b in zip(v, v[1:]):
        k_ = max(2, round((b - a).length / 0.16))
        d = (b - a).normalized()
        s1 = d.cross(Vector((0, 1, 0))).normalized()
        s2 = s1.cross(d)
        for k in range(k_ + (b == v[-1])):
            c = a.lerp(b, k / k_)
            tight = 0.86 if n % 9 == 4 else 1.0
            for i in range(S_):
                an = 2 * math.pi * i / S_
                rr = r * tight * (1 + 0.09 * math.sin(an * 3 + n * 1.7) * math.sin(n * 0.9) + q.uniform(-0.035, 0.035))
                rings.append(P(*(c + s1 * rr * math.cos(an) + s2 * rr * math.sin(an))))
            n += 1
    for k in range(n - 1):
        for i in range(S_):
            j = (i + 1) % S_
            faces.append((k * S_ + i, k * S_ + j, (k + 1) * S_ + j, (k + 1) * S_ + i))
    put(recalc(add("DECOR", m.name, rings, faces, m)))


duct([(3.2, UP + 2.15, Z1 - 0.1), (3.3, UP + 2.05, 9.0), (3.5, UP + 2.1, 2.0), (3.4, UP + 2.1, -5.4)], 0.36)
duct([(3.3, UP + 2.0, 6.5), (4.6, UP + 1.5, 6.4), (5.6, UP + 0.05, 6.4)], 0.24, seed=3)
for z in (15.0, 11.6, 8.0, 4.4, 0.8, -3.2):  # хомуты и подвесы
    x = 3.25 if z > 5 else 3.45
    pipe([(x + 0.39 * math.cos(a), UP + 2.08 + 0.39 * math.sin(a), z) for a in (2 * math.pi * k / 14 for k in range(14))], 0.012, C.dark, 4, True)
    beam((x, UP + 2.45, z), (x, top_at(x) - 0.05, z), 0.008, C.dark)
bx(1.1, 0.8, 1.5, 4.9, UP + 0.4, -5.6, mat("vent_box", 0x9a9f9f), 0.02)
duct([(3.45, UP + 2.05, -5.2), (4.2, UP + 1.5, -5.5), (4.8, UP + 0.8, -5.6)], 0.26, seed=5)
with place(4.9, UP, -5.6):
    solid(1.2, 1.6, tall=True)

# ---------- лампочки на проводе ----------
wire_y = UP + 2.42
cable((0.95, UP + 2.2, Z1 - 0.05), (0.3, wire_y, 13.4), 0.1)
for a, b in ((13.4, 7.6), (7.6, 1.7), (1.7, -4.2)):
    cable((0.3, wire_y, a), (0.3, wire_y, b), 0.16)
for z in (13.4, 7.6, 1.7, -4.2):
    pipe([(0.3, wire_y, z), (0.3, wire_y - 0.2, z)], 0.006, C.black, 4)
    cyl(0.3, z, wire_y - 0.27, wire_y - 0.18, 0.022, C.black, sides=8)
    bulb((0.3, wire_y - 0.32, z), 0.052, lamp_on, 2)
    light("POINT", "attic_bulb", P(0.3, wire_y - 0.36, z), 190, 0xffd2a0, shadow_soft_size=0.05)
switch(R.S, 0.18, "Чердак", y=1.25)

# ---------- вещи ----------
def at(x, z, yaw=0.0, y=0.0):
    return place(x, UP + y, z, yaw)


def carton(w, h, d, x, y, z, yaw=0.0, c=None, open_=False, tilt=0.0):
    m = mat(f"carton_{c:x}", c) if c else mat(f"carton{rnd.randrange(3)}", (0xa67c4e, 0xb88d5c, 0x94703f)[rnd.randrange(3)])
    o = bx(w, h, d, x, y + h / 2, z, m, 0.006, yaw)
    if tilt:
        o.matrix_world = o.matrix_world @ Matrix.Rotation(tilt, 4, "Y")
        return
    if open_:
        with place(x, y, z, yaw):
            flat([(-w / 2 + 0.015, h + 0.002, -d / 2 + 0.015), (w / 2 - 0.015, h + 0.002, -d / 2 + 0.015), (w / 2 - 0.015, h + 0.002, d / 2 - 0.015), (-w / 2 + 0.015, h + 0.002, d / 2 - 0.015)], C.dark, (0, 9, 0))
            for s in (-1, 1):
                flat([(s * w / 2, h, -d / 2), (s * w / 2, h, d / 2), (s * (w / 2 + 0.13), h - 0.06, d / 2), (s * (w / 2 + 0.13), h - 0.06, -d / 2)], m, (0, 9, 0))
    else:
        with place(x, y, z, yaw):
            bx(w * 0.13, 0.003, d - 0.01, 0, h + 0.002, 0, mat("tape", 0xcaa87a), cut=0)


def pallet(x, z, yaw=0.0, lean=0.0, y=0.0):
    """Деревянный поддон; lean — прислонён под углом."""
    m = mat(f"pallet{rnd.randrange(2)}", (0xa68a62, 0x8f7550)[rnd.randrange(2)])
    wood_kinds.update(("pallet0", "pallet1"))
    n = len(SMALL), len(WOODS)
    with place(0, 0, 0):
        for k in range(6):
            bx(1.2, 0.022, 0.105, 0, 0.133, -0.345 + k * 0.138, m, cut=0.6)
        for k in range(3):
            bx(1.2, 0.022, 0.1, 0, 0.011, -0.34 + k * 0.34, m, cut=0.6)
        for i in (-0.55, 0, 0.55):
            bx(0.1, 0.1, 0.8, i, 0.072, 0, m, cut=0)
    mw = Matrix.Translation(P(x, UP + y, z)) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Translation(P(0, 0.4 * math.sin(lean), 0)) @ Matrix.Rotation(lean, 4, "X")
    for o in SMALL[n[0]:] + WOODS[n[1]:]:
        o.matrix_world = mw @ o.matrix_world


# справа от входа (если смотреть вглубь, к сцене): гора коробок
with at(3.4, 12.9):
    for x, y, z, w, h, d, yw in ((0, 0, 0, 0.62, 0.45, 0.5, 0.1), (0.7, 0, 0.2, 0.55, 0.5, 0.55, -0.2), (0.1, 0, -0.7, 0.7, 0.42, 0.5, 0.3), (0.85, 0, -0.65, 0.6, 0.6, 0.5, 0.05), (0.2, 0, -1.4, 0.5, 0.38, 0.45, -0.3), (0.95, 0, -1.4, 0.7, 0.45, 0.6, 0.2),
                              (0.1, 0.45, 0.02, 0.5, 0.35, 0.42, 0.45), (0.75, 0.5, 0.1, 0.5, 0.32, 0.42, 0.1), (0.2, 0.42, -0.7, 0.55, 0.4, 0.4, -0.15), (0.9, 0.6, -0.7, 0.45, 0.34, 0.4, 0.5), (0.95, 0.45, -1.4, 0.5, 0.4, 0.45, -0.1), (0.5, 0.82, -0.3, 0.52, 0.34, 0.42, 0.25), (0.8, 0.95, -0.72, 0.42, 0.3, 0.34, 0.7), (1.6, 0, -0.3, 0.6, 0.7, 0.8, 0.1), (1.7, 0, -1.2, 0.6, 0.5, 0.7, -0.1), (1.6, 0.7, -0.3, 0.5, 0.4, 0.5, 0.3)):
        carton(w, h, d, x, y, z, yw, open_=rnd.random() < 0.25)
    solid(2.5, 2.7, 0.85, -0.6, tall=True)
pallet(2.55, 9.9, 0.12, 1.12)
pallet(2.62, 9.45, 0.05, 1.18)
pallet(2.8, 8.9, 0.2, 0.0)
pallet(2.8, 8.9, 0.12, 0.0, 0.15)
pallet(2.85, 8.95, 0.28, 0.0, 0.3)
with at(2.75, 9.3):
    solid(1.3, 1.9, 0, 0)
with at(4.6, 9.4):
    for k, (w, h, d, c) in enumerate(((0.9, 0.34, 0.6, 0x3a6b8c), (0.85, 0.32, 0.55, 0x8a8f8c), (0.8, 0.3, 0.55, 0x9a4b3a))):
        bx(w, h, d, 0.03 * k, 0.17 + k * 0.33, 0, mat(f"crate_{c:x}", c), 0.02, 0.1 * k)
    solid(1.0, 0.8)
# слева: щиты, синие половины стола, поролон
for k in range(4):
    with at(-1.95 - k * 0.12, 13.0 - k * 0.1, math.pi / 2 + 0.03 * k):
        o = bx(2.4, 1.25, 0.03, 0, 0.6, 0, mat(f"board{k % 2}", (0x5a4a3c, 0x7a6248)[k % 2]), cut=0.5)
        o.matrix_world = o.matrix_world @ Matrix.Rotation(-0.2, 4, "X")
with at(-2.3, 13.0):
    solid(0.8, 2.6)
blue = mat("tennis_blue", 0x1f4f9a)
for k in range(2):
    with at(-4.0, 11.6 - k * 0.12, 0.08 * k):
        bx(2.7, 0.03, 1.5, 0, 0.82 + k * 0.09, 0, blue, 0.004, cut=0.6)
        for x in (-1.33, 1.33):
            bx(0.03, 0.034, 1.5, x, 0.821 + k * 0.09, 0, C.white, cut=0)
        bx(2.7, 0.034, 0.02, 0, 0.822 + k * 0.09, 0, C.white, cut=0)
with at(-4.0, 11.5):
    for x in (-1.1, 1.1):
        for z in (-0.6, 0.6):
            bx(0.05, 0.8, 0.05, x, 0.4, z, C.dark, cut=0)
    for k in range(5):
        bx(1.9 - 0.1 * k, 0.09, 1.0, 0.1 * math.sin(k * 2.3), 1.0 + k * 0.092, 0.05, mat(f"foam{k % 2}", (0xd9d7cc, 0xb9c4cc)[k % 2]), 0.02, 0.07 * math.sin(k), cut=0.6)
    solid(2.8, 1.6)
with at(-2.7, 9.6, 0.3):  # зелёный ящик и еловая гирлянда на нём
    grn = mat("crate_green", 0x1f7a52)
    for y in (0.03, 0.15, 0.27):
        for s in (-1, 1):
            bx(0.6, 0.07, 0.018, 0, y + 0.02, s * 0.19, grn, cut=0)
            bx(0.018, 0.07, 0.4, s * 0.3, y + 0.02, 0, grn, cut=0)
    bx(0.58, 0.02, 0.36, 0, 0.02, 0, grn, cut=0)
    for a_ in (-1, 1):
        for b_ in (-1, 1):
            bx(0.03, 0.34, 0.03, a_ * 0.29, 0.17, b_ * 0.18, grn, cut=0)
    solid(0.65, 0.45)
    fir = random.Random(8)
    for k in range(120):
        t = k / 120 * 2 * math.pi * 2
        r_ = 0.24 + 0.05 * math.sin(t * 2.3)
        c = STACK[-1] @ P(r_ * math.cos(t), 0.38 + 0.05 * math.sin(t * 1.7) + 0.05 * (k / 120), r_ * 0.8 * math.sin(t))
        d = Vector((fir.uniform(-1, 1), fir.uniform(-1, 1), fir.uniform(-0.1, 1))).normalized()
        spray(c, d, d.cross(Vector((0.3, 0.2, 1))).normalized(), 0.17, 0.09, 0.02, fir.uniform(0.7, 1.0), 1)
silver = [mat(f"tinsel{k}", c, 0.3) for k, c in enumerate((0xe8edf2, 0xb9c2cc, 0x98a3b0))]


def tinsel(x, z, h, r, seed):
    """Искусственная серебристая ёлка: ветки из мишуры торчат во все стороны."""
    q = random.Random(seed)
    cyl(x, z, UP, UP + h, 0.02, C.steel, sides=6)
    for k in range(int(150 * h)):
        t = k / (150 * h)
        a, rr = k * 2.39996, r * (1 - t) ** 0.8 + 0.06
        y = UP + 0.15 + t * (h - 0.12)
        e = (x + rr * math.cos(a), y + 0.1 * rr - 0.06 + q.uniform(-0.05, 0.05), z + rr * math.sin(a))
        put(tube("DECOR", "tinsel", [P(x + 0.02 * math.cos(a), y, z + 0.02 * math.sin(a)), P(*e)], lambda u: 0.014 + 0.022 * math.sin(u * math.pi), 3, silver[k % 3]))
    solid_at(x, z, 0.6, 0.6)


with place(0, UP, 0):
    pass
STACK.append(Matrix.Translation((0, 0, 0)))
tinsel(-1.55, 7.9, 1.55, 0.5, 4)
tinsel(-2.4, 7.2, 1.2, 0.42, 9)
STACK.pop()
for b in WALK["blocks"]:
    if b["y"] == 0:
        b["y"] = UP
# белые пластиковые стулья стопками
for x, z, n, yw in ((-2.2, 3.9, 9, 0.2), (-2.95, 4.0, 11, 0.1), (-2.3, 3.0, 7, -0.15)):
    with at(x, z, yw):
        stack(n, lambda: chair(C.white, C.plastic, 0.44, arms=True, block=False), 0.075)
        solid(0.6, 0.6, tall=True)
# мешки с костюмами, трубы у стены, поролоновые рулоны, плоские ящики с игрушками
for x, z, r, c, s in ((1.75, 6.0, 0.4, 0x2b4f8f, 1), (2.35, 5.4, 0.45, 0x5c2a4a, 2), (1.9, 4.9, 0.36, 0x7d8a93, 3), (2.7, 6.2, 0.42, 0xb8b2a4, 4), (-1.75, 0.9, 0.42, 0x3b3f46, 5), (-2.5, 0.4, 0.46, 0x7a2a2a, 6)):
    with at(x, z):
        sheet_up(14, 8, lambda i, j: ((lambda a, q: (r * q * math.cos(a) * (1 + 0.12 * math.sin(a * 4 + s)), 0.95 * r * (1.25 * math.cos(j * math.pi / 2) ** 0.7) * (1 + 0.12 * math.sin(a * 3 + s * 2) * j), r * q * math.sin(a) * (1 + 0.1 * math.cos(a * 5 + s))))(i * 2 * math.pi, math.sin(j * math.pi / 2) ** 0.7)), mat(f"bag_{c:x}", c))
        bulb((0, 1.28 * r, 0), 0.07, mat(f"bag_{c:x}", c))
        solid(r * 1.5, r * 1.5)
for k in range(7):
    pipe([(-5.9 + k * 0.09, UP + 0.05 + 0.03 * (k % 2), 1.0 - 0.2 * k), (-5.8 + k * 0.08, UP + 0.05 + 0.03 * (k % 2), 6.2 - 0.15 * k)], 0.03, (C.steel, C.grey, mat("pipe_rust", 0x6b4030))[k % 3], 6)
with at(-5.6, 3.5):
    solid(0.8, 5.6)
for k in range(3):
    with at(4.9, 1.4 + k * 0.62):
        put(tube("DECOR", "roll", [P(-0.9, 0.3, 0), P(0.9, 0.3, 0)], 0.29, 14, mat(f"roll{k}", (0xcfd6d8, 0xb9a98c, 0x8f9aa0)[k])))
        disc(0.9, 0.3, 0, 0.1, 0.004, C.dark, 12, "x")
with at(4.9, 2.0):
    solid(1.9, 2.0)
with at(2.3, 0.2, -0.1):  # ящик с ёлочными игрушками
    carton(0.7, 0.32, 0.5, 0, 0, 0, open_=True)
    for k in range(16):
        q = random.Random(k)
        bulb((q.uniform(-0.28, 0.28), 0.33 + q.uniform(-0.01, 0.05), q.uniform(-0.18, 0.18)), q.uniform(0.035, 0.06), (mat("toy_red", 0xb3202a, 0.3), mat("toy_gold", 0xe0ab3e, 0.3), mat("toy_white", 0xeef0f2, 0.3), mat("toy_blue", 0x2f5fa8, 0.3))[k % 4], 2)
    solid(0.8, 0.6)
with at(2.6, -1.3):
    for k, (dx, w) in enumerate(((0, 1.2), (0.06, 1.1), (-0.05, 1.15), (0.02, 0.9))):
        carton(w, 0.2, 0.55, dx, 0.2 * k, 0.03 * k, 0.05 * math.sin(k * 2), c=(0xb88d5c, 0xd9d4c6, 0x9fb0a6, 0xa67c4e)[k])
    solid(1.3, 0.7)
# старая мебель у дальней стены
with at(-3.4, -6.9):
    cabinet(1.5, 1.7, 0.5, C.cherry, 3)
with at(-1.4, -7.1):
    table(1.2, 0.6, C.orange, C.black, block=True)
    upturned(lambda: chair(C.brown, C.dark, 0.45, block=False), 0.76)
with at(1.2, -7.0, 0.15):
    drawers(0.9, 0.8, 0.45, C.oak, 3)
    solid(1.0, 0.55)
for x, z, w, h, d, yw in ((-4.8, -4.2, 0.8, 0.6, 0.6, 0.2), (-4.0, -4.5, 0.6, 0.45, 0.5, -0.1), (-4.7, -4.1, 0.6, 0.4, 0.5, 0.5), (-4.6, 7.4, 0.7, 0.55, 0.6, 0.1), (-4.5, 6.6, 0.6, 0.5, 0.5, -0.3)):
    carton(w, h, d, x, UP + (0.6 if (x, z) == (-4.7, -4.1) else 0), z, yw)
for x, z in ((-4.5, -4.3), (-4.6, 7.0)):
    with at(x, z):
        solid(1.5, 1.2)
for k in range(5):  # доски на полу у прохода и обрывки
    bx(0.14, 0.03, 2.4, -0.95 + 0.02 * k, UP + 0.015 + 0.031 * (k % 2), 4.6 - k * 0.3, C.oak, yaw=0.04 * k, cut=0.8)
for k in range(46):
    q = random.Random(400 + k)
    bx(q.uniform(0.03, 0.12), 0.004, q.uniform(0.03, 0.1), q.uniform(-1.2, 1.5), UP + 0.004 + k * 0.0002, q.uniform(-6, 15.5), mat(f"scrap{k % 3}", (0xd9d7cc, 0xb88d5c, 0x9aa1a8)[k % 3]), yaw=q.uniform(0, 3), cut=0)

finish("attic", 2048, 2.2, world=(0.03, 0.035, 0.05), rays=0.7, tints=TINTS)
