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
tin_in = surf("roof_inside", 0x767c88, "TIN")
ply = surf("plywood", 0x8d7452, "BOARDS")
red_iron = mat("truss_red", 0x74201f)
sky_slit = mat("roof_slit", 0xd9c0dc, emit=1.3)
foil = mat("duct_foil", 0xa99a6c, 0.4)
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
rock = [mat(f"rubble{k}", c) for k, c in enumerate((0x9a8c74, 0x87796a, 0xa89a82, 0x77705f, 0x8c7a63))]


def block(x0, x1, y0, y1, k, q):
    """Камень кладки: неровный многоугольник, скошенные края, бугристое лицо."""
    cx, cy, n = (x0 + x1) / 2, (y0 + y1) / 2, 12
    rim = []
    for a, b in ((-1, -1), (-0.35, -1), (0.35, -1), (1, -1), (1, -0.35), (1, 0.35), (1, 1), (0.35, 1), (-0.35, 1), (-1, 1), (-1, 0.35), (-1, -0.35)):
        e = q.uniform(0.86, 0.97) if abs(a) == abs(b) else q.uniform(0.95, 1.03)
        rim.append((cx + (x1 - x0) / 2 * a * e, cy + (y1 - y0) / 2 * b * e))
    out = q.uniform(0.03, 0.11)
    v = [P(x, y, Z1 + 0.01) for x, y in rim] + [P(cx + (x - cx) * 0.9, cy + (y - cy) * 0.88, Z1 - out * q.uniform(0.7, 1.1)) for x, y in rim]
    v += [P(cx + (x - cx) * 0.4, cy + (y - cy) * 0.4, Z1 - out * q.uniform(0.8, 1.35)) for x, y in rim] + [P(cx, cy, Z1 - out)]
    faces = [(r_ * n + i, r_ * n + (i + 1) % n, (r_ + 1) * n + (i + 1) % n, (r_ + 1) * n + i) for r_ in (0, 1) for i in range(n)] + [(2 * n + i, 2 * n + (i + 1) % n, 3 * n) for i in range(n)]
    put(add("DECOR", "rubble", v, [f[::-1] for f in faces], rock[k]))  # лицом в чердак


rq, y = random.Random(31), UP
for hgt in (0.42, 0.31, 0.47, 0.36, 0.44, 0.4, 0.34, 0.38):  # ряды разной высоты, у двери камни рваные
    x = -2.7 + rq.uniform(-0.2, 0.2)
    while x < 4.4:
        w = rq.uniform(0.32, 0.78)
        for x0, x1 in ([(x, x + w)] if y >= UP + 2.05 else [(x, min(x + w, 0.41)), (max(x, 1.49), x + w)]):
            if x1 - x0 > 0.12 and y + hgt < top_at(max(abs(x0), abs(x1))) - 0.1:
                block(x0, x1, max(y, UP + 2.05) if y > UP + 1.85 else min(y, UP + 2.05), y + hgt, rq.randrange(5), rq)
        x += w
    y += hgt
for u, n in ((0.445, 26), (1.455, 26)):  # жёлтая пена вокруг рамы: комками и потёками
    for k in range(n):
        y = UP + 0.05 + k * 1.95 / n
        put(tube("DECOR", "foam_yellow", [P(u + rnd.uniform(-0.015, 0.015), y, Z1 - 0.03), P(u + rnd.uniform(-0.035, 0.035), y + 0.09, Z1 - 0.05 - rnd.uniform(0, 0.03))], rnd.uniform(0.018, 0.046), 6, mat("foam_yellow", 0xc48f2e)))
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
    o = put(recalc(add("DECOR", m.name, rings, faces, m)))
    (o or bpy.context.scene.objects[-1]).data.shade_smooth()


duct([(-2.0, UP + 2.2, Z1 - 0.1), (-2.1, UP + 2.12, 9.0), (-2.3, UP + 2.15, 2.0), (-2.2, UP + 2.15, -5.4)], 0.4)
duct([(-2.1, UP + 2.1, 5.2), (-3.4, UP + 1.6, 5.2), (-4.4, UP + 0.05, 5.2)], 0.24, seed=3)
for z in (15.0, 11.6, 8.0, 4.4, 0.8, -3.2):  # хомуты и подвесы
    x = -2.05 if z > 5 else -2.25
    pipe([(x + 0.47 * math.cos(a), UP + 2.15 + 0.47 * math.sin(a), z) for a in (2 * math.pi * k / 14 for k in range(14))], 0.012, C.dark, 4, True)
    beam((x, UP + 2.57, z), (x, top_at(x) - 0.05, z), 0.008, C.dark)
bx(1.1, 0.8, 1.5, -4.0, UP + 0.4, -5.6, mat("vent_box", 0x9a9f9f), 0.02)
duct([(-2.25, UP + 2.1, -5.2), (-3.2, UP + 1.5, -5.5), (-3.9, UP + 0.8, -5.6)], 0.26, seed=5)
with place(-4.0, UP, -5.6):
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
    mw = Matrix.Translation(P(x, UP + y, z)) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Translation(P(0, 0.4 * abs(math.sin(lean)), 0)) @ Matrix.Rotation(lean, 4, "X")
    for o in SMALL[n[0]:] + WOODS[n[1]:]:
        o.matrix_world = mw @ o.matrix_world


# справа от входа (если смотреть вглубь, к сцене): поддоны стоят стопкой под наклоном, за ними гора коробок
for k in range(4):
    pallet(2.25 + k * 0.17, 14.35 - k * 0.09, math.pi / 2 + 0.16 - 0.05 * k, -1.02 - 0.04 * k)
pallet(2.3, 12.75, math.pi / 2 - 0.25, -1.12)
pallet(2.45, 11.0, math.pi / 2 + 0.1, -1.2)
with at(2.55, 13.75):
    solid(1.15, 2.9, 0, 0)
with at(2.6, 11.0):
    solid(0.9, 1.3)
bq = random.Random(12)
brand = (0xa67c4e, 0xb88d5c, 0x94703f, 0xb98a55, 0x9d6a3c)
n_ = 0
for i in range(5):  # куча: коробки стоят друг на друге, чем дальше от прохода, тем выше; верхние съехали и накренились
    for j_ in range(10):
        x, z = 3.05 + i * 0.6 + bq.uniform(-0.08, 0.08), 8.8 + j_ * 0.62 + bq.uniform(-0.08, 0.08)
        roof = min(top_at(x + 0.35), top_at(x)) - UP - 0.12
        y, tall_ = 0.0, min(roof, (0.45, 0.9, 1.3, 1.45, 1.2)[i] * (1 - 0.3 * abs(j_ - 5) / 5) + bq.uniform(-0.1, 0.25))
        while y < tall_ - 0.15:
            w, h, d = bq.uniform(0.46, 0.68), min(bq.uniform(0.26, 0.44), roof - y), bq.uniform(0.44, 0.6)
            last = y + h >= tall_ - 0.15
            tip = bq.uniform(0.06, 0.2) if last and y else 0.0
            with at(x, z, bq.uniform(-0.2, 0.2) + (bq.uniform(-0.5, 0.5) if last else 0), y + tip * 0.12):
                STACK.append(STACK[-1] @ Matrix.Rotation(tip * bq.choice((-1, 1)), 4, "Y") @ Matrix.Rotation(tip * bq.uniform(-0.8, 0.8), 4, "X"))
                carton(w, h, d, 0, 0, 0, 0, brand[n_ % 5], open_=last and n_ % 3 == 0)
                if n_ % 3 == 0:  # цветная наклейка или печать на боку
                    for a_ in (0, math.pi / 2):
                        with place(0, h * 0.52, 0, -a_):
                            bx((d if a_ else w) * 0.5, h * 0.4, 0.004, 0, 0, (w if a_ else d) / 2 + 0.002, mat(f"label{n_ % 4}", (0xb0382c, 0x2f6f9f, 0x4f9a3c, 0xe0d8c0)[n_ % 4]), cut=0)
                STACK.pop()
            y, n_ = y + h, n_ + 1
with at(4.35, 11.7):
    solid(2.7, 6.0, tall=True)
# тряпьё у прохода: мягкие комки ткани и мешки, белый столик, фиолетовый пакет
for k, (x, z, r, c) in enumerate(((1.95, 12.2, 0.27, 0x24448f), (2.15, 11.9, 0.3, 0x5a1f33), (1.9, 11.55, 0.24, 0x2f323a), (2.05, 12.6, 0.3, 0x8d97a3), (1.85, 13.2, 0.26, 0x7f8894), (2.1, 10.2, 0.26, 0x4a2a7a), (1.95, 9.8, 0.23, 0x191b22), (1.8, 14.9, 0.24, 0x1f4aa8))):
    cloth = mat(f"cloth_{c:x}", c)
    with at(x, z, k * 0.9):
        sheet_up(18, 7, lambda i, j, s=k: ((lambda a, q: (r * q * math.cos(a) * (1.25 + 0.16 * math.sin(a * 5 + s)), r * 0.85 * (1 - (q / 1.25) ** 2) ** 0.6 * (1 + 0.16 * math.sin(a * 7 + s * 2) * q + 0.1 * math.sin(a * 3 + j * 9)), r * q * math.sin(a) * (1 + 0.14 * math.cos(a * 4 + s))))(i * 2 * math.pi, 1.24 * j)), cloth)
with at(2.2, 9.1, 0.1):
    bx(0.8, 0.03, 0.5, 0, 0.52, 0, C.white, cut=0)
    for a_ in (-1, 1):
        for b_ in (-1, 1):
            bx(0.035, 0.5, 0.035, a_ * 0.36, 0.26, b_ * 0.21, C.white, cut=0)
    solid(0.8, 0.5)
film = mat("film", 0xa9b2bd, 0.35)
with at(1.95, 14.0, 0.4):  # полиэтилен
    sheet_up(16, 6, lambda i, j: ((lambda a, q: (0.36 * q * math.cos(a) * (1 + 0.25 * math.sin(a * 5)), 0.24 * (1 - q * q) + 0.05 * math.sin(a * 6) * q, 0.3 * q * math.sin(a) * (1 + 0.2 * math.cos(a * 7))))(i * 2 * math.pi, j)), film)
for k, (a, b) in enumerate((((1.62, 0.02, 15.2), (1.6, 0.3, 11.6)), ((1.7, 0.03, 15.1), (1.72, 0.34, 11.7)), ((1.55, 0.02, 14.6), (1.74, 0.1, 10.9)))):  # тонкие белые трубки вдоль прохода
    pipe([(a[0], UP + a[1], a[2]), (b[0], UP + b[1], b[2])], 0.014, C.grey, 5)
with at(1.75, 8.6):  # белая рама-вешалка
    pipe([(-0.02, 0, 0), (-0.02, 1.62, 0), (0.62, 1.66, 0.05), (0.62, 0, 0.05)], 0.015, C.white, 5)
# слева: длинные чёрные щиты прислонены друг к другу, по краю доска, сверху серебристая труба
black = [mat(f"panel_black{k}", c) for k, c in enumerate((0x26282c, 0x1c1d21, 0x33343a))]
LEAN = 0.5  # от вертикали
for k in range(5):
    foot, zc, ln = -0.78 - k * 0.15, 13.55 - 0.12 * k, 3.7 - 0.25 * (k % 3)
    tip = (foot - 1.18 * math.sin(LEAN), 1.18 * math.cos(LEAN))
    v = [P(foot, UP + 0.01, zc - ln / 2), P(foot, UP + 0.01, zc + ln / 2), P(tip[0], UP + tip[1], zc + ln / 2), P(tip[0], UP + tip[1], zc - ln / 2)]
    w_ = [q_ + P(-0.03, -0.012, 0) for q_ in v]
    put(recalc(add("DECOR", "panel_black", v + w_, [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], black[k % 3])))
for t, r_ in ((0.985, 0.02), (0.93, 0.014)):  # кромка из светлой доски по верху и торцу
    a = (-0.78 - 1.18 * t * math.sin(LEAN) + 0.02, UP + 1.18 * t * math.cos(LEAN) + 0.02)
    pipe([(a[0], a[1], 11.75), (a[0], a[1], 15.4)], r_, C.oak, 4)
va, vb = (-0.755, UP + 0.03), (-0.755 - 1.2 * math.sin(LEAN), UP + 0.03 + 1.18 * math.cos(LEAN))
v = [P(va[0], va[1], 15.28), P(va[0], va[1], 15.42), P(vb[0], vb[1], 15.42), P(vb[0], vb[1], 15.28)]
put(recalc(add("DECOR", "plank_edge", v + [q_ + P(-0.035, -0.016, 0) for q_ in v], [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], C.oak)))
zinc = mat("zinc_pipe", 0x9aa1a8, 0.35)
pipe([(-1.58, UP + 1.13, 15.75), (-1.78, UP + 1.12, 11.9)], 0.075, zinc, 14)
disc(-1.58, UP + 1.13, 15.752, 0.062, 0.003, C.dark, 14)
for k in range(5):  # узкие тёмные рейки пучком
    pipe([(-1.85 - 0.07 * k, UP + 1.05 - 0.03 * (k % 2), 15.6 - 0.2 * k), (-2.0 - 0.06 * k, UP + 1.0, 12.0 + 0.1 * k)], 0.02, black[k % 3], 4)
with at(-1.35, 13.55):
    solid(1.35, 3.9, 0, 0)
# позади щитов: синие половины теннисного стола и белые листы внахлёст, на них зелёный ящик и еловая гирлянда
blue = mat("tennis_blue", 0x1d3fb4)
with at(-3.9, 11.6):
    for x in (-1.0, 1.0):
        for z in (-1.0, 1.0):
            bx(0.5, 0.86, 0.45, x, 0.43, z, mat("carton1", 0xb88d5c), 0.006, cut=0.6)
    for k in range(8):
        c = (blue, C.white, mat("foam0", 0xd9d7cc), blue, mat("board_grey", 0x59626b), C.white, blue, mat("foam1", 0xb9c4cc))[k]
        bx(2.8 - 0.14 * (k % 3), (0.03, 0.06, 0.07, 0.03, 0.025, 0.08, 0.03, 0.09)[k], 1.5 + 0.2 * (k % 2), 0.12 * math.sin(k * 2.3), 0.9 + k * 0.068, 0.1 * math.cos(k * 1.9), c, 0.006, 0.09 * math.sin(k * 1.7), cut=0.6)
    solid(2.9, 2.6)
with at(-3.2, 14.3):
    for k in range(3):
        carton(0.62, 0.36, 0.5, 0.02 * k, 0.36 * k, 0, 0.1 * k, brand[k])
    solid(0.8, 0.7)
with at(-3.2, 14.3, 0.2, 1.08):  # зелёный решётчатый ящик
    grn = mat("crate_green", 0x15906a)
    for s in (-1, 1):
        for q_ in range(5):
            bx(0.6, 0.022, 0.014, 0, 0.03 + q_ * 0.065, s * 0.19, grn, cut=0)
            bx(0.014, 0.022, 0.38, s * 0.3, 0.03 + q_ * 0.065, 0, grn, cut=0)
        for q_ in range(9):
            bx(0.02, 0.3, 0.016, -0.28 + q_ * 0.07, 0.15, s * 0.19, grn, cut=0)
    bx(0.58, 0.02, 0.36, 0, 0.02, 0, grn, cut=0)
fir = random.Random(8)
with at(-1.95, 12.9, 0.3, 1.16):
    for k in range(230):
        t = k / 230 * 2 * math.pi * 3
        r_ = 0.2 + 0.11 * math.sin(t * 0.37) + 0.04 * math.sin(t * 2.3)
        c = STACK[-1] @ P(r_ * 1.25 * math.cos(t), 0.06 + 0.05 * math.sin(t * 1.7) + 0.13 * (k / 230), r_ * 1.5 * math.sin(t))
        d = Vector((fir.uniform(-1, 1), fir.uniform(-1, 1), fir.uniform(-0.1, 1))).normalized()
        spray(c, d, d.cross(Vector((0.3, 0.2, 1))).normalized(), 0.17, 0.1, 0.02, fir.uniform(0.7, 1.0), 1)
    bx(0.42, 0.16, 0.3, -0.1, 0.24, -0.3, C.white, 0.02, 0.4, cut=0)  # кусок пенопласта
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
tinsel(-1.35, 10.6, 1.45, 0.52, 4)
tinsel(-1.6, 9.6, 1.2, 0.46, 9)
tinsel(-2.4, 8.7, 1.5, 0.5, 15)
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
for x, z, w, h, d, yw in ((4.8, -4.2, 0.8, 0.6, 0.6, 0.2), (4.0, -4.5, 0.6, 0.45, 0.5, -0.1), (4.7, -4.1, 0.6, 0.4, 0.5, 0.5), (-4.6, 7.4, 0.7, 0.55, 0.6, 0.1), (-4.5, 6.6, 0.6, 0.5, 0.5, -0.3)):
    carton(w, h, d, x, UP + (0.6 if (x, z) == (4.7, -4.1) else 0), z, yw)
for x, z in ((4.5, -4.3), (-4.6, 7.0)):
    with at(x, z):
        solid(1.5, 1.2)
for k in range(5):  # доски на полу у прохода и обрывки
    bx(0.14, 0.03, 2.4, -0.95 + 0.02 * k, UP + 0.015 + 0.031 * (k % 2), 4.6 - k * 0.3, C.oak, yaw=0.04 * k, cut=0.8)
for k in range(90):
    q = random.Random(400 + k)
    bx(q.uniform(0.03, 0.12), 0.004, q.uniform(0.03, 0.1), q.uniform(-0.6, 1.5), UP + 0.004 + k * 0.0002, q.uniform(-6, 15.5), mat(f"scrap{k % 3}", (0xe4e6ea, 0xb88d5c, 0xaeb6c2)[k % 3]), yaw=q.uniform(0, 3), cut=0)

finish("attic", 2048, 2.2, world=(0.03, 0.035, 0.05), rays=0.7, tints=TINTS)
