"""
Братская за сценой: проходная с серой дверью и большая комната с шатровым потолком.
Запуск: npm run rooms:build -- annex (--quick, --check). Фото 1–4. Пол на уровне сцены.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rooms_kit import *  # noqa: E402,F403

white = surf("wall_white", 0xf4f3ef, "PAINT")
bark = surf("wall_bark", 0xf2f3f1, "BARK")
ceil = surf("ceil_white", 0xf5f4f0, "PAINT")
tent = surf("tent", 0xeef0ee, "BARK")
veined = surf("tile_veined", 0xdcc3a0, "VEINED")
carpet = surf("carpet_grey", 0x4d5052, "CARPET")
F = 0.4
VIEW = ("annex",)
B = Room("Братская", -2.7, 3.7, -12.2, -7.8, F, 2.55, VIEW)
A = Room("Проходная", 3.9, 7.3, -10.9, -7.8, F, 2.95, VIEW)
LOW, X = 2.55, 3.7
corner = [(-1.9, -7.8), (-2.7, -9.5), (-1.7, -12.2), (X, -12.2)]  # стены шестигранного конца
top, side_top = (2.6, 4.15, -7.8), (X, 3.85, -7.8)
see = P(0.6, F + 1.4, -9.9)

# ---------- проход со сцены ----------
SD = (4.19, 5.05)
opening(A.S, *SD, 2.02, -7.5, bark, carpet)
grey = mat("door_grey", 0x5a5d66)
frame(A.S, *SD, 2.02, mat("door_grey_trim", 0x6b6e78), 0.07, 0.02)


def grey_door(w, h):
    f, g = C.plastic, mat("pane_dark", 0x3a4046)
    for s, m in ((-1, f), (1, grey)):
        for x in (0.05, w - 0.05):
            bx(0.1, h, 0.03, x, h / 2 + 0.005, s * 0.0155, m, 0.003)
        for y in (0.055, h * 0.36, h * 0.66, h - 0.055):
            bx(w - 0.2, 0.09, 0.03, w / 2, y + 0.005, s * 0.0155, m, 0.003)
        bx(0.13, 0.022, 0.022, w - 0.1, 1.0, s * 0.06, C.steel, cut=0)
    bx(w - 0.2, h - 0.1, 0.012, w / 2, h / 2, 0, g, cut=0.4)
    solid(w, 0.1, w / 2, 0, True)


door("stage", (SD[1] - 0.01, -7.84), (SD[0] + 0.01, -7.84), 2.0, -92, grey_door, y=F)

# ---------- перегородка ----------
PD = (-9.52, -8.1)
opening(A.W, *PD, 2.36, X, white, veined, B.E)
g_clear = mat("pane_clear", 0xaebcc0)
with place(3.8, F, 0):
    for z0, z1, y0, y1 in ((PD[0], PD[0] + 0.06, 0, 2.36), (PD[1] - 0.06, PD[1], 0, 2.36), (-8.99, -8.92, 0, 2.36), (*PD, 2.04, 2.1), (*PD, 2.3, 2.36), (PD[0], -8.92, 0, 0.07), (PD[0], -8.92, 0.86, 0.94)):
        bx(0.07 if y1 - y0 > 1 else 0.064, y1 - y0, z1 - z0, 0, (y0 + y1) / 2, (z0 + z1) / 2, C.plastic, 0.004)
    for z0, z1, y0, y1 in ((PD[0] + 0.06, -8.99, 0.94, 2.04), (PD[0] + 0.06, -8.99, 0.07, 0.86), (PD[0] + 0.06, -8.99, 2.1, 2.3), (-8.92, PD[1] - 0.06, 2.1, 2.3)):
        bx(0.012, y1 - y0, z1 - z0, 0, (y0 + y1) / 2, (z0 + z1) / 2, g_clear, cut=0.4)
    solid(0.1, 0.56, 0, -9.24, True)
door("annex", (3.84, PD[1] - 0.07), (3.84, -8.91), 2.02, 100, lambda w, h: pvc_door(w, h, glass=g_clear), y=F)

# ---------- стены братской ----------
WINDOWS = {}


def facet(a, b, wins):
    """Грань дальнего конца: стена от a до b и окна в ней — многоугольники (вдоль, вверх)."""
    (xa, za), (xb, zb) = a, b
    ln = math.hypot(xb - xa, zb - za)
    ux, uz = (xb - xa) / ln, (zb - za) / ln
    n = P(-uz, 0, ux)
    inward = 1 if n.dot(see - P(xa, F + 1.4, za)) > 0 else -1
    at = lambda u, y, q=0.0: P(xa + ux * u - uz * q * inward, F + y, za + uz * u + ux * q * inward)
    cells = [(0, ln, 0, LOW)]
    rects = [(min(u for u, _ in w), max(u for u, _ in w), min(y for _, y in w), max(y for _, y in w)) for w in wins]
    cut_poly(at, [(0, 0), (ln, 0), (ln, LOW), (0, LOW)], rects, bark, see)
    for w, (u0, u1, y0, y1) in zip(wins, rects):
        m0 = at((u0 + u1) / 2, (y0 + y1) / 2, -0.1)
        for p, q in zip(w, w[1:] + w[:1]):
            SURF.append(flat_to("WALLS", "reveal", [at(*p), at(*q), at(*q, -0.2), at(*p, -0.2)], white, m0))
        if len(w) == 4 and abs(w[0][1] - w[1][1]) > 0.2:  # скошенный низ: угол под ним — стена
            SURF.append(flat_to("WALLS", "wall_poly", [at(u0, y0), at(u1, y0), at(*max(w[:2], key=lambda q: q[1]))], bark, see))
        put(flat_to("DECOR", "pane", [at(*q, -0.17) for q in w], frosted_dark, see))
        for p, q in zip(w, w[1:] + w[:1]):
            put(tube("DECOR", "frame", [at(*p, -0.15), at(*q, -0.15)], 0.04, 4, C.plastic))
    return at, ln


frosted_dark = mat("pane_night", 0x39434c, emit=0.12)
facet(corner[0], corner[1], [[(0.35, 1.75), (1.6, 0.95), (1.6, 2.2), (0.35, 2.2)]])
at2, l2 = facet(corner[1], corner[2], [[(0.25, 0.95), (1.35, 0.95), (1.35, 2.2), (0.25, 2.2)], [(1.42, 0.95), (2.65, 1.9), (2.65, 2.2), (1.42, 2.2)]])
put(tube("DECOR", "frame", [at2(0.8, 0.95, -0.14), at2(0.8, 2.2, -0.14)], 0.045, 4, C.plastic))
cut_poly(B.N.at, [(corner[2][0], 0), (X, 0), (X, LOW), (corner[2][0], LOW)], [], bark, see)
cut_poly(B.S.at, [(corner[0][0], 0), (X, 0), (X, side_top[1]), (top[0], top[1]), (corner[0][0], LOW)], [], bark, see)
cut_poly(B.E.at, [(-12.2, 0), (-7.8, 0), (-7.8, side_top[1]), (-12.2, LOW)], [(*PD, 0, 2.36)], bark, see)
rim = [(x, LOW, z) for x, z in corner] + [side_top]
for p, q in zip(rim, rim[1:]):
    SURF.append(flat_to("ROOF", "tent", [P(top[0], F + top[1], top[2])] + [P(a, F + b, c) for a, b, c in (p, q)], tent, see))
for p, q in zip(rim[:-1], rim[1:-1]):  # карниз под потолком
    pipe([(p[0], F + LOW - 0.02, p[2]), (q[0], F + LOW - 0.02, q[2])], 0.03, C.white, 4)
pipe([(X - 0.02, F + LOW - 0.02, -12.2), (X - 0.02, F + side_top[1] - 0.02, -7.82)], 0.03, C.white, 4)
SURF.append(flat_to("FLOOR", "floor", [P(x, F, z) for x, z in [*corner, (X, -7.8)]], veined, see))
B.finish(None, None, [])
A.finish(veined, ceil, [(2.95, bark)])
for (xa, za), (xb, zb), dz in ((corner[0], corner[1], 1), (corner[1], corner[2], 1)):  # срезанные углы непроходимы
    ln, a = math.hypot(xb - xa, zb - za), math.atan2(-(zb - za), xb - xa)
    nx, nz = (za - zb) / ln, (xb - xa) / ln
    k = -0.5 if nx * (0.6 - xa) + nz * (-9.9 - za) > 0 else 0.5
    with place((xa + xb) / 2 + nx * k, F, (za + zb) / 2 + nz * k, a):
        solid(ln + 0.5, 1.0, tall=True)

# ---------- у стены зала ----------
green = lambda: chair(C.green, C.black, w=0.5)
for k in range(6):
    with B.S.on(3.2 - k * 0.55, 0, 0.32):
        seat("green", green)
with B.S.on(1.55, 1.75):
    whiteboard(1.75, 1.2)
    with place(-0.05, 0.03, 0.0245):
        art("plan2026", 1.05, 0.98)
with B.S.on(2.35, 2.62):
    disc(0, 0, 0.0, 0.17, 0.03, mat("clock_wood", 0x4a1c14), 24)
    with place(0, 0, 0.032):
        art("clock", 0.27)
with B.S.on(-0.05, 1.6):
    bx(0.24, 0.34, 0.015, 0, 0, 0.01, C.black, cut=0)
    bx(0.2, 0.3, 0.004, 0, 0, 0.02, C.paper, cut=0)
with B.S.on(-0.85):  # стол с компьютером
    bx(1.25, 0.03, 0.62, 0, 0.74, 0.33, C.orange, 0.004)
    bx(0.03, 0.72, 0.58, -0.6, 0.36, 0.33, C.orange)
    bx(0.4, 0.7, 0.55, 0.4, 0.36, 0.32, C.orange, 0.003)
    for k in range(3):
        bx(0.36, 0.2, 0.012, 0.4, 0.14 + k * 0.22, 0.602, C.orange, 0.004, cut=0)
        bx(0.1, 0.012, 0.02, 0.4, 0.18 + k * 0.22, 0.615, C.steel, cut=0)
    solid(1.25, 0.64, 0, 0.32)
    bx(0.62, 0.38, 0.03, -0.05, 1.08, 0.16, C.black, 0.006)
    bx(0.06, 0.18, 0.04, -0.05, 0.85, 0.13, C.black, cut=0)
    bx(0.24, 0.014, 0.18, -0.05, 0.763, 0.16, C.black, cut=0)
    with place(-0.05, 1.085, 0.1765):
        screen("pc", 0.58, 0.33)
    bx(0.42, 0.018, 0.14, -0.05, 0.766, 0.43, C.black, 0.004, cut=0)
    for k in range(4):
        bx(0.39, 0.003, 0.018, -0.05, 0.777, 0.385 + k * 0.03, C.dark, cut=0)
    bx(0.06, 0.03, 0.1, 0.26, 0.772, 0.44, C.black, 0.012, cut=0)
    pipe([(-0.5, 0.76, 0.18), (-0.5, 1.02, 0.12), (-0.36, 1.2, 0.2)], 0.01, C.yellow, 5)
    cyl(-0.5, 0.18, 0.755, 0.775, 0.07, C.yellow)
    cyl(-0.34, 0.21, 1.13, 1.23, 0.075, C.yellow, 0.03, 12)
    for x, c, h in ((0.42, 0x3f9a4a, 0.12), (0.52, 0xe07a2a, 0.1), (0.34, 0xf0c531, 0.09)):
        cyl(x, 0.2, 0.755, 0.755 + h, 0.035, mat(f"cup_{c:x}", c), sides=9)
    bx(0.21, 0.02, 0.3, 0.45, 0.765, 0.42, C.paper, cut=0)
    p = STACK[-1] @ P(-0.05, 0, 0.98)
    WALK["spots"].append({"kind": "pc", "x": p.x, "y": p.z, "z": -p.y, "yaw": 0.0})
with place(-0.8, F, -8.78, 0.0):  # чёрное кресло, лицом к столу у стены зала
    for a in (math.pi * 2 * k / 5 for k in range(5)):
        bx(0.28, 0.03, 0.05, 0.15 * math.cos(a), 0.06, -0.15 * math.sin(a), C.black, 0.01, a, cut=0)
        bulb((0.28 * math.cos(a), 0.03, -0.28 * math.sin(a)), 0.028, C.dark)
    cyl(0, 0, 0.06, 0.42, 0.03, C.dark)
    bx(0.52, 0.1, 0.5, 0, 0.47, 0, C.black, 0.04, cut=0.2)
    bx(0.5, 0.68, 0.1, 0, 0.88, -0.26, C.black, 0.045, cut=0.2)
    for s in (-1, 1):
        pipe([(s * 0.27, 0.47, 0.1), (s * 0.3, 0.68, 0.14), (s * 0.3, 0.68, -0.2)], 0.022, C.black, 6)
with place(-1.62, F + 0.95, -8.9):  # кубок на подоконнике
    cyl(0, 0, 0, 0.05, 0.04, C.black)
    cyl(0, 0, 0.05, 0.22, 0.015, mat("cup_gold", 0xb8923a), 0.06)

# ---------- дальний конец ----------
xc, zc = (corner[1][0] + corner[2][0]) / 2, (corner[1][1] + corner[2][1]) / 2
ya = math.atan2(corner[2][0] - corner[1][0], corner[2][1] - corner[1][1]) + math.pi / 2
for k in range(4):
    t = -1.05 + 0.55 * k
    ux, uz = (corner[2][0] - corner[1][0]) / l2, (corner[2][1] - corner[1][1]) / l2
    with place(xc + ux * t - uz * 0.36, F, zc + uz * t + ux * 0.36, ya):
        seat("green", green)
with place(xc - uz * 0.02 + ux * -0.3, F, zc + ux * 0.02 + uz * -0.3, ya):
    radiator(1.4, 0.5)
with place(-1.25, F, -11.75, 0.5):  # аквариум на кованой подставке
    iron = C.black
    for a in (-1, 1):
        for b in (-1, 1):
            pipe([(a * 0.32, 0.0, b * 0.14), (a * 0.27, 0.35, b * 0.12), (a * 0.32, 0.72, b * 0.14)], 0.012, iron, 5)
    bx(0.72, 0.03, 0.36, 0, 0.73, 0, iron)
    bx(0.7, 0.46, 0.34, 0, 0.98, 0, mat("water", 0x12342c, emit=0.35), cut=0.12)
    bx(0.74, 0.07, 0.38, 0, 1.24, 0, C.black, 0.01)
    for k in range(9):
        x = -0.28 + 0.07 * k
        bx(0.012, 0.1 + 0.04 * (k * 7 % 5), 0.004, x, 0.84 + 0.02 * (k * 7 % 5), 0.1735, mat("weed", 0x3f8a3f, emit=0.25), cut=0)
    for x, y in ((-0.12, 1.06), (0.14, 0.98), (0.2, 1.12)):
        bx(0.05, 0.02, 0.004, x, y, 0.1745, mat("fish", 0xe0702a, emit=0.5), 0.004, cut=0)
    solid(0.76, 0.4)
    ship = mat("ship", 0x6a4a2c)
    bx(0.24, 0.05, 0.07, 0, 1.31, 0, ship, 0.02, cut=0)
    for x, h in ((-0.07, 0.2), (0.0, 0.26), (0.08, 0.18)):
        pipe([(x, 1.32, 0), (x, 1.34 + h, 0)], 0.004, ship, 4)
        for y in (0.3, 0.7):
            bx(0.075, h * 0.36, 0.006, x, 1.35 + h * y, 0.01, C.paper, cut=0)

# ---------- стена с диваном ----------
with B.N.on(0.15, 0, 0.47):
    sofa(2.1, C.black, depth=0.86)
for k in range(3):
    WALK["spots"].append({"kind": "seat", "x": -0.42 + 0.57 * k, "y": F, "z": -11.6, "yaw": 0.0})
with B.N.on(1.55, 0, 0.33):
    seat("green", green)
with B.N.on(0.35, 1.75):
    canvas("hitherto", 0.82, 0.36, 0.02, mat("frame_gilt", 0x7a5a2c), 0.04)


def sconce(at, yaw):
    x, y, z = at
    with place(x, F + y, z, yaw):
        bx(0.1, 0.12, 0.02, 0, 0, 0.012, C.chrome, 0.004, cut=0)
        for s in (-1, 1):
            pipe([(0, 0, 0.02), (s * 0.07, -0.03, 0.08), (s * 0.09, 0.02, 0.1)], 0.008, C.chrome, 5)
            cyl(s * 0.09, 0.1, 0.02, 0.17, 0.035, lamp_on, 0.075, 12)
        p = STACK[-1] @ P(0, 0.16, 0.24)
        light("POINT", "sconce", p, 34, 0xfff4e2, shadow_soft_size=0.12)


sconce((-0.6, 2.12, -12.19), 0)
sconce((1.9, 2.12, -12.19), 0)
sconce((-2.1, 2.1, -11.12), ya)
sconce((3.69, 2.3, -10.6), -math.pi / 2)

# на фото комната светлая до самого пола: бра светят вверх, а белый потолок рассеивает свет по всей комнате
light("AREA", "tent_bounce", P(0.5, F + 2.42, -9.9), 95, 0xfff6ea, P(0.5, F, -9.9), size=3.0)

# ---------- стеллажи у входа ----------
with B.E.on(-10.6):  # книжный шкаф: вишня, белые полки
    for k in (-0.52, 0.52):
        with place(k, 0, 0):
            ys = shelves(1.0, 2.02, 0.36, 5, C.cherry)
            for y in ys[:-1]:
                books(-0.46, 0.46, y + 0.001, 0.12, 0.2, 0.33, 0.95, 0.3)
            for s in (-1, 1):
                bx(0.07, 2.02, 0.02, s * 0.465, 1.01, 0.37, C.cherry, 0.004)
            bx(0.88, 0.1, 0.02, 0, 1.97, 0.37, C.cherry, 0.004)
    with place(-0.2, 2.2, 0.2):
        art("great", 0.36)
    bx(0.4, 0.05, 0.1, 0.4, 2.06, 0.2, mat("ship", 0x6a4a2c), 0.02)
    for x in (0.3, 0.42, 0.54):
        bx(0.09, 0.2, 0.01, x, 2.22, 0.2, mat("sail", 0x8a7a62), cut=0)
with B.N.on(2.85):  # белый шкафчик и низкий стеллаж
    cabinet(0.8, 0.95, 0.4, C.white, 2)
    with place(0.0, 0.96, 0.03):
        ys = shelves(0.8, 0.8, 0.3, 2, C.cherry, block=False)
        for y in ys[:-1]:
            books(-0.36, 0.36, y + 0.001, 0.08, 0.18, 0.28)
for k in (0, 1):  # две алюминиевые стремянки
    with place(2.12 + k * 0.16, F, -11.35 + k * 0.1, -0.35):
        for s in (-1, 1):
            for z0 in (-0.12, 0.14):
                pipe([(s * 0.22, 0.02, z0), (s * 0.17, 1.28, 0.0)], 0.017, C.chrome, 5)
            bulb((s * 0.17, 1.28, 0), 0.04, C.black)
        for q in range(5):
            bx(0.36, 0.02, 0.05, 0, 0.24 + q * 0.23, 0.115 - q * 0.02, C.chrome, cut=0)
with place(2.2, F, -11.3):
    solid(0.62, 0.42)

# ---------- стол посередине ----------
with place(0.95, F, -9.95, 0.1):
    dark = mat("dark_wood", 0x2a1613)
    wood_kinds.add("dark_wood")
    pts = [(-0.95, -0.3), (-0.6, -0.58), (0.6, -0.58), (0.95, -0.3), (0.95, 0.3), (0.6, 0.58), (-0.6, 0.58), (-0.95, 0.3)]
    n = len(pts)
    v = [P(x, y, z) for y in (0.755, 0.715) for x, z in pts]
    put(recalc(add("DECOR", "table_top", v, [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], dark)))
    for a in (-1, 1):
        for b in (-1, 1):
            bx(0.07, 0.7, 0.07, a * 0.6, 0.36, b * 0.36, dark, 0.006)
    bx(1.2, 0.06, 0.03, 0, 0.67, 0.36, dark)
    bx(1.2, 0.06, 0.03, 0, 0.67, -0.36, dark)
    solid(1.8, 1.1)
    with place(0.05, 0.757, 0, 0.35):
        bx(0.3, 0.17, 0.2, 0, 0.085, 0, C.beech, 0.004)
        bx(0.05, 0.06, 0.01, 0, 0.09, 0.104, C.black, cut=0)
for x, z, a in ((0.45, -9.16, math.pi - 0.12), (1.5, -9.16, math.pi + 0.12), (2.3, -9.75, -math.pi / 2 - 0.2), (1.75, -10.95, 0.35), (0.7, -11.0 + 0.05, -0.1), (-0.4, -10.3, math.pi / 2 + 0.3)):
    with place(x, F, z, a):
        seat("green", green)

# ---------- проходная ----------
with A.S.on(5.75, 1.35):
    bx(0.4, 0.3, 0.1, 0, 0, 0.05, C.plastic, 0.012, cut=0)
    bx(0.34, 0.14, 0.02, 0, 0.01, 0.105, mat("panel_dark", 0x23262a), 0.006, cut=0)
with A.N.on(4.5):
    cabinet(1.05, 2.05, 0.48, C.cherry, 2)
    boxes(-0.2, 0.25, [(0.4, 0.22, 0.3, 0xe9e9e6, 0), (0.36, 0.2, 0.28, 0x2f62a8, 0.02)], 2.06)
    boxes(0.3, 0.25, [(0.34, 0.16, 0.26, 0xf1f1ee, 0)], 2.06)
window(A.N, 5.35, 6.55, 0.95, 2.15, 0.2, white, sill=C.white, pane=frosted_dark)
with A.N.on(5.95):
    radiator(0.9, 0.52)
yellow = mat("karcher", 0xf2c40f)
with place(6.1, F, -10.35, 0.4):  # жёлтый пылесос
    cyl(0, 0, 0.08, 0.4, 0.17, yellow, 0.18, 18)
    cyl(0, 0, 0.4, 0.56, 0.18, C.dark, 0.12, 18)
    cyl(0, 0, 0.2, 0.26, 0.182, C.dark, 0.183, 18)
    pipe([(-0.1, 0.55, 0), (0, 0.66, 0), (0.1, 0.55, 0)], 0.014, C.black, 6)
    pipe([(0.16, 0.36, 0), (0.42, 0.5, 0.1), (0.4, 0.9, 0.0), (0.3, 1.0, -0.12), (0.3, 0.02, -0.1)], 0.02, C.black, 6)
    for a in (0.7, 2.3, 3.9, 5.4):
        bulb((0.17 * math.cos(a), 0.05, 0.17 * math.sin(a)), 0.045, C.black)
    solid(0.5, 0.4)
with A.E.on(-9.4):
    boxes(0, 0.28, [(0.6, 0.4, 0.45, 0xb68a5a, 0), (0.5, 0.32, 0.4, 0xa67a4c, 0.04)])
    solid(0.62, 0.5, 0, 0.28)
lamp(A, 5.4, -9.3, 38, 0.18)
switch(A.S, 5.42, "Проходная")
switch(B.E, -9.78, "Братская")
finish("annex", 2048, 1.0)
