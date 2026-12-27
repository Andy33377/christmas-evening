"""
Стоянка у боковой стены, вторые ворота, навес, сад с беседкой «ВЕРУЮ» и железная лестница на чердак.
Запуск: npm run rooms:build -- back (--quick, --check). Расстановка — по фото и видео организатора 26.12.2026, размеры на глаз.
Номеров машин и чужих вывесок здесь нет намеренно. Зима, сумерки и снег — как во дворе (rooms_yard.py): обе части видны вместе.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from street_kit import *  # noqa: E402,F403

plaster = surf("wall_back", 0xe9e6de, "BARK")
annex_w = surf("wall_annex", 0xe9e6de, "BARK")
plinth = surf("plinth_brick", 0x8a3a2c, "BRICK")
pave = surf("paving", 0x8d8279, "PAVE")
snow = surf("snow", 0xe8eef6, "SNOW")
roof = surf("roof_red", 0xb02f38, "TIN")
pave_red = surf("paving_red", 0x8f5e54, "PAVE")
pink = surf("fence_foot", 0x9a6a5e, "BARK")
coping = mat("coping", 0x8a6552)
wine = surf("sheet_wine", 0x5c1426, "TIN")
fence = surf("fence_white", 0xdedcd5, "BARK")
stone = surf("limestone", 0xb9a98c, "STONE")
mark = surf("bay_mark", 0xeceae2, "TROD")
step_red = surf("step_red", 0x8c3a28, "TILE33")
grey_sheet = surf("sheet_grey", 0x9da3a6, "TIN")
rust, rust_lt = mat("rust", 0x5a3626), mat("rust_light", 0x7a4a32)
glow, bar, wine_m = mat("window_warm", 0xffb068, emit=0.8), mat("window_frame", 0x2a2422), mat("sheet_wine_m", 0x5c1426)
GATE_X = -0.6  # ворота Рождественского сада (rooms_garden.py) в каменной стене
X1, ZB, ZG, EAVE, RISE = 8.9, 16.9, -17.0, 3.75, 3.95  # боковая и задняя стены церкви, линия улицы, свес, подъём крыши
Z_FRONT, X_END, Z_END = -8.4, 29.3, 32.2  # белый забор и каменная стена
UP = 3.72  # пол чердака


def room(name, x0, x1, z0, z1):
    WALK["rooms"].append({"name": name, "x0": x0, "x1": x1, "z0": z0, "z1": z1, "y": G, "h": 9.0, "sees": ["yard", "attic", "ground"]})
    zone(x0, x1, z0, z1, G, 9.0)


room("Стоянка", X1, 28.9, ZG + 0.35, 20.2)
room("Сад", 4.4, 28.9, 19.4, 31.6)
room("Задний двор", -0.35, 9.6, ZB, 20.2)
room("Задний двор", -0.35, 5.6, ZB, 24.9)
room("Задний двор", -18.0, 5.6, 23.05, 24.9)
room("Задний двор", -18.0, -8.35, 16.9, 24.9)
room("Сад", -22.2, 5.6, 24.2, 31.6)
zone(15.95, 20.85, ZG - 1.0, ZG + 1.2, G, 9.0)


def side(key, x0, x1, z0, z1, mid):
    return Side(type("R", (), dict(name="Задний двор", x0=x0, x1=x1, z0=z0, z1=z1, y=G, h=9.0, mid=P(*mid)))(), key)


def banded(s, name, bands, toward):
    for lo, hi, m in bands:
        holes = [(a, b, max(lo, c), min(hi, d)) for a, b, c, d in s.holes if d > lo and c < hi]
        SURF.append(holed_wall("WALLS", name, lambda u, y: s.at(u, y), (*s.span, lo, hi), holes, m, P(*toward)))


def ground(pts, m, y=G, to=SURF):
    cx, cz = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
    to.append(flat_to("FLOOR", "ground", [P(x, y, z) for x, z in pts], m, P(cx, 9, cz)))


rect = lambda x0, x1, z0, z1: [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]

# ---------- боковая стена церкви ----------
E = side("W", X1, X1 + 9, Z_FRONT, ZB, (14, 1.4, 2))
PL = 0.75
E_WIN = (-5.8, -2.3, 1.2, 4.7, 10.9, 13.0)  # первые четыре — окна зала (WINDOWS_RIGHT в venue.ts)
EDOOR = (8.82, 0.92, 2.1)  # коричневая дверь с площадки у лестницы (rooms_ground.py): середина, ширина, высота от пола церкви
E.holes.append((EDOOR[0] - 0.46, EDOOR[0] + 0.46, -G, EDOOR[2] - G))
for zc in E_WIN:
    arch_window(E, zc - 0.85, zc + 0.85, 1.2, 3.15, plaster, 0.18, glow, bar)
    light("AREA", "window_spill", E.at(zc, 2.1, 0.12), 26, 0xffc98a, E.at(zc, 0, 3), size=1.3)
banded(E, "wall_side", ((0, PL, plinth), (PL, EAVE - G, plaster)), (14, 1.4, 2))
for a_, b_ in ((Z_FRONT, 8.0), (9.64, ZB)):
    E.slab(a_, b_, PL - 0.015, PL + 0.02, 0, 0.03, C.grey)
for u in (-7.5, 0.0, 6.5, 14.6):
    with E.on(u, 2.55):
        outdoor_unit()
bx(0.55, 0.06, ZB - Z_FRONT, X1 + 0.2, EAVE + 0.02, (ZB + Z_FRONT) / 2, C.white, cut=1.2)
pipe([(X1 + 0.5, EAVE + 0.02, Z_FRONT), (X1 + 0.5, EAVE + 0.02, ZB)], 0.06, C.plastic, 6)
for z in (Z_FRONT + 0.3, 3.0, ZB - 0.25):
    pipe([(X1 + 0.48, EAVE - 0.02, z), (X1 + 0.09, EAVE - 0.4, z), (X1 + 0.09, G + 0.2, z), (X1 + 0.3, G + 0.08, z)], 0.055, C.plastic, 7)
T = (0, 0.02, 0.05, 0.1, 0.18, 0.28, 0.4, 0.55, 0.75, 1.0)
arc = [(X1 + 0.45 - 9.3 * t, EAVE + 0.1 + 3.4 * (1 - (1 - t) ** 2.1) ** 0.6) for t in T]
for (xa, ya), (xb, yb) in zip(arc, arc[1:]):
    SURF.append(flat_to("ROOF", "roof", [P(xa, ya, Z_FRONT), P(xb, yb, Z_FRONT), P(xb, yb, ZB), P(xa, ya, ZB)], snow if ya > EAVE + 0.95 else roof, P(14, 30, 4)))
sheet_up(44, 4, lambda i, j: (X1 - 0.02 - 0.55 * j, EAVE + 0.86 + (0.0 if j == 0 else 0.15 + 0.05 * wave(i * 25, 5)) + 0.55 * j * 0.75, Z_FRONT + (ZB - Z_FRONT) * i))
icicles((X1 + 0.52, EAVE - 0.04, Z_FRONT + 0.2), (X1 + 0.52, EAVE - 0.04, ZB - 0.2), 60, 0.3, 13)
lights_along([(X1 + 0.55, EAVE - 0.02, Z_FRONT + 0.1), (X1 + 0.55, EAVE - 0.02, ZB - 0.1)], 2.6, 0.07)

brick_m = [mat(f"tooth{k}", c) for k, c in enumerate((0x8a3a2c, 0x7a3126, 0x964434))]
for k in range(29):  # зубчатая кирпичная кайма вокруг двери
    y = 0.18 + k * 0.077
    for s in (-1, 1):
        ln = 0.3 if k // 3 % 2 else 0.17
        with E.on(EDOOR[0] + s * (EDOOR[1] / 2 + 0.04 + ln / 2), y):
            bx(ln, 0.066, 0.016, 0, 0.033, 0.008, brick_m[(k * 7 + s) % 3], cut=0)
with E.on(EDOOR[0], -G - 0.05):  # дуговой козырёк из поликарбоната на белом каркасе, коврик
    cv = lambda t: (2.42 + 0.42 * math.cos(t * math.pi / 2) ** 0.8, 0.02 + 1.05 * t)
    put(grid("DECOR", "canopy_side", 10, 6, lambda i, j: P(-0.78 + 1.56 * i, *cv(j)), mat("canopy_clear", 0x9fa6a4, emit=0.2)))
    put(grid("DECOR", "canopy_side_in", 10, 6, lambda i, j: P(0.78 - 1.56 * i, cv(j)[0] - 0.012, cv(j)[1]), mat("canopy_clear", 0x9fa6a4, emit=0.2)))
    sheet_up(10, 5, lambda i, j: (-0.74 + 1.48 * i, cv(j * 0.62)[0] + 0.012 + 0.06 * math.sin(i * math.pi) ** 0.5 * math.sin(j * math.pi) ** 0.5, cv(j * 0.62)[1]))
    for x in (-0.78, 0.0, 0.78):
        pipe([(x, *cv(k / 8)) for k in range(9)], 0.014, C.plastic, 5)
        pipe([(x, 2.42, 0.02), (x, 2.42, 1.07)], 0.012, C.plastic, 5)
    pipe([(-0.78, 2.42, 1.07), (0.78, 2.42, 1.07)], 0.015, C.plastic, 5)
    bulb((0.6, 2.3, 0.1), 0.055, lamp_lit, 2)
    light("POINT", "side_lamp", STACK[-1] @ P(0.6, 2.2, 0.35), 26, 0xffcf96, shadow_soft_size=0.07)
with E.on(9.86, 1.55):
    bx(0.12, 0.17, 0.07, 0, 0, 0.035, C.grey, 0.008, cut=0)
with E.on(11.95, 0.28):  # жёлтый лючок в цоколе
    bx(0.24, 0.3, 0.02, 0, 0.1, 0.01, mat("hatch_yellow", 0xd3c48a), 0.004, cut=0)


def wheelie(x, z, yaw=0.0):
    """Зелёный мусорный бак на колёсах."""
    g_ = mat("bin_plastic", 0x1f3f35)
    with place(x, G, z, yaw):
        v = [P(a * wx, y, b * wz) for y, wx, wz in ((0.08, 0.2, 0.22), (0.92, 0.28, 0.33)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        put(recalc(add("DECOR", "bin_plastic", v, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], g_)))
        bx(0.62, 0.05, 0.72, 0, 0.955, 0.02, g_, 0.02, cut=0)
        sheet_up(5, 5, lambda i, j: ((i - 0.5) * 0.56, 0.975 + 0.06 * math.sin(i * math.pi) ** 0.5 * math.sin(j * math.pi) ** 0.5, 0.02 + (j - 0.5) * 0.64))
        pipe([(-0.24, 0.93, -0.38), (0.24, 0.93, -0.38)], 0.016, g_, 5)
        for s in (-1, 1):
            put(tube("DECOR", "rubber", [P(s * 0.2, 0.1, -0.24), P(s * 0.26, 0.1, -0.24)], 0.1, 12, rubber))
        solid(0.62, 0.72)


with E.on(EDOOR[0]):  # ступень и коврик
    bx(1.3, 0.15, 0.62, 0, 0.075, 0.31, mat("step_grey", 0x9a958c), 0.012, cut=0.4)
    bx(1.0, 0.014, 0.6, 0, 0.012, 1.0, C.black, 0.004, cut=0.4)
step(X1, X1 + 0.62, EDOOR[0] - 0.65, EDOOR[0] + 0.65, G + 0.15)
wheelie(10.6, 7.55, 0.2)

# ---------- задний фронтон ----------
B = side("N", -X1, X1, ZB, ZB + 9, (0, 1.4, 26))
for u0, u1 in ((-0.4, 1.0), (3.9, 5.3)):  # окна столовой и кухни
    arch_window(B, u0, u1, 1.2, 2.95, plaster, 0.18, glow, bar)
    light("AREA", "window_spill", B.at((u0 + u1) / 2, 2.1, 0.12), 24, 0xffc98a, B.at((u0 + u1) / 2, 0, 3), size=1.2)
banded(B, "wall_back", ((0, PL, plinth), (PL, EAVE - G, plaster)), (0, 1.4, 30))
shoulder = lambda t: 0.84 * (1 - (1 - t) ** 2.1) ** 0.6
half = [(-X1 + a_ * X1, EAVE + q * RISE) for a_, q in [(0, 0), (0.012, 0.13)] + [(t, shoulder(t)) for t in (0.04, 0.08, 0.14, 0.22, 0.32, 0.44, 0.56, 0.68, 0.78)] + [(0.84, 0.86), (0.89, 0.905), (0.925, 0.96), (0.96, 0.99), (1, 1)]]
outline_ = half + [(-x, y) for x, y in half[-2::-1]]
D0, D1, DT = 0.52, 1.38, UP + 1.98  # дверь на чердак
cut_poly(lambda x, y: P(x, y, ZB), outline_, [(D0 - 0.05, D1 + 0.05, UP, DT)], plaster, P(0, 5, 40))
for lift_, m in ((0.03, mat("roof_edge", 0x7a2a26)), (0.05, lump)):  # красная кромка и снег по дуге
    n_ = len(outline_) - 1
    sheet_up(n_ * 2, 3, lambda i, j: (lambda k, f_: (outline_[k][0] + (outline_[k + 1][0] - outline_[k][0]) * f_, outline_[k][1] + (outline_[k + 1][1] - outline_[k][1]) * f_ + lift_ + (0.1 * math.sin(j * math.pi) ** 0.5 * (0.8 + 0.4 * wave(i * 40, ZB)) if m is lump else 0), ZB - 0.3 + 0.39 * j))(min(n_ - 1, int(i * n_)), i * n_ - min(n_ - 1, int(i * n_))), m)
with B.on(-1.6, UP - G + 1.35):  # вентиляционная решётка
    bx(0.55, 0.36, 0.05, 0, 0, 0.02, C.dark, 0.008, cut=0)
    for k in range(5):
        bx(0.5, 0.03, 0.03, 0, -0.13 + k * 0.065, 0.055, C.grey, cut=0)
for u, y in ((3.3, 3.4), (5.9, 2.7), (7.2, 2.4)):
    with B.on(u, y):
        outdoor_unit()
for u in (4.4, 7.6):  # колпаки вытяжек над кромкой крыши
    y_ = next(ya + (yb - ya) * (u - xa) / (xb - xa) for (xa, ya), (xb, yb) in zip(outline_, outline_[1:]) if xa <= u <= xb)
    cyl(u, ZB - 0.5, y_, y_ + 0.5, 0.06, tin, sides=7)
    bulb((u, y_ + 0.56, ZB - 0.5), 0.13, tin)


def cellar_way(x, z, yaw, w=2.3, d=1.25):
    """Козырёк над спуском в подвал: наклонный бордовый лист, перила вокруг, под ним темнота."""
    with place(x, G, z, yaw):
        flat([(-w / 2, 0.012, 0), (w / 2, 0.012, 0), (w / 2, 0.012, d), (-w / 2, 0.012, d)], C.black, (0, 9, 0))
        put(flat_to("ROOF", "cellar_roof", [P(-w / 2, 1.18, 0.02), P(w / 2, 1.18, 0.02), P(w / 2, 0.82, d + 0.12), P(-w / 2, 0.82, d + 0.12)], wine, P(0, 30, 6)), SURF)
        put(flat_to("ROOF", "cellar_under", [P(-w / 2, 1.165, 0.02), P(w / 2, 1.165, 0.02), P(w / 2, 0.805, d + 0.12), P(-w / 2, 0.805, d + 0.12)], C.dark, P(0, -30, 0)), SMALL)
        sheet_up(8, 4, lambda i, j: (-w / 2 + 0.05 + (w - 0.1) * i, 1.18 - 0.36 * j * 0.92 + 0.02 + 0.09 * math.sin(j * math.pi) ** 0.6 * math.sin(min(1, 7 * i, 7 * (1 - i)) * math.pi / 2), 0.04 + d * 0.92 * j))
        for a, b in (((-w / 2, d), (w / 2, d)), ((-w / 2, 0.05), (-w / 2, d)), ((w / 2, 0.05), (w / 2, d))):
            ln = math.dist(a, b)
            for v in (0.12, 0.76):
                pipe([(a[0], v, a[1]), (b[0], v, b[1])], 0.013, iron, 4)
            for k in range(round(ln / 0.14) + 1):
                t = k / round(ln / 0.14)
                pipe([(a[0] + (b[0] - a[0]) * t, 0, a[1] + (b[1] - a[1]) * t), (a[0] + (b[0] - a[0]) * t, 0.76, a[1] + (b[1] - a[1]) * t)], 0.008, iron, 3)
        solid(w, d, 0, d / 2)


cellar_way(4.6, ZB, 0.0, 2.2, 1.15)
cellar_way(-0.62 + 0.3, ZB, 0.0, 1.1, 1.0)
cellar_way(X1, 14.6, math.pi / 2, 2.6, 1.3)
cellar_way(X1, 6.85, math.pi / 2, 2.2, 1.3)

# ---------- железная лестница на чердак ----------
SX0, SX1, SZ, N_ = 0.3, 1.6, 18.15, 22
run, rise = 0.25, (UP - G) / 22
S_END = SZ + run * N_
for k in range(N_ - 1):  # рифлёные ступени на косоурах, без подступенков
    y, z = UP - rise * (k + 1), SZ + run * (k + 0.5)
    bx(SX1 - SX0 - 0.1, 0.035, 0.27, (SX0 + SX1) / 2, y - 0.018, z, rust_lt if k % 5 == 2 else rust, 0.006, cut=0.5)
    bx(SX1 - SX0 - 0.5, 0.014, 0.17, (SX0 + SX1) / 2 + 0.06 * math.sin(k * 2.1), y + 0.004, z - 0.02, lump, 0.006, cut=0)
    for i in range(9):  # рифление «чечевица» видно снизу и у края
        for j in (0, 1):
            o = bx(0.055, 0.004, 0.012, SX0 + 0.14 + i * 0.128 + j * 0.06, y + 0.001, z + 0.07 + j * 0.04, rust_lt, cut=0, yaw=0.7 if (i + j) % 2 else -0.7)
    step(SX0, SX1, z - run / 2, z + run / 2, y)
for x in (SX0 + 0.05, SX1 - 0.05):
    o = bx(0.05, 0.17, math.hypot(S_END - SZ, UP - G), 0, 0, 0, rust, cut=0.6)
    o.matrix_world = Matrix.Translation(P(x, (UP + G) / 2 - 0.09, (SZ + S_END) / 2)) @ Matrix.Rotation(math.atan2(UP - G, S_END - SZ), 4, "X")
    for z, y in ((SZ - 0.06, UP - 0.06), (SZ + run * 11, UP - rise * 11 - 0.1)):
        bx(0.07, y - G, 0.07, x, (y + G) / 2, z, rust, cut=0.6)
for k in range(9):  # площадка: полосы с круглыми отверстиями
    z = ZB + 0.08 + k * 0.137
    bx(SX1 - SX0, 0.04, 0.125, (SX0 + SX1) / 2, UP - 0.02, z, rust if k % 3 else rust_lt, 0.006, cut=0)
    for i in range(8):
        disc_y(SX0 + 0.12 + i * 0.152 + (k % 2) * 0.03, UP + 0.0015, z, 0.034, 0.002, C.black, 9)
step(SX0, SX1, ZB, SZ, UP)
zone(SX0, SX1, ZB - 0.02, S_END + 0.02, G, 9.0, UP)
zone(SX0, SX1, ZB, SZ + 0.05, UP, 5.0)


def stair_rail(x):
    top = [(x, UP + 1.0, ZB + 0.05), (x, UP + 1.0, SZ), (x, G + 1.05, S_END - 0.05)]
    pipe(top, 0.035, mat("rail_grey", 0x5f4b44), 7)
    for a, b in zip(top, top[1:]):
        n = round(math.hypot(b[2] - a[2], b[1] - a[1]) / 0.17)
        for k in range(n + 1):
            y, z = a[1] + (b[1] - a[1]) * k / n, a[2] + (b[2] - a[2]) * k / n
            foot = UP - 0.02 if z <= SZ else max(G, UP - (z - SZ) / run * rise - 0.05)
            pipe([(x, foot, z), (x, y, z)], 0.032 if k in (0, n) else 0.024 if k % 6 == 0 else 0.0105, mat("rail_grey", 0x5f4b44) if k % 6 == 0 or k == n else rust if k % 4 else rust_lt, 6 if k in (0, n) or k % 6 == 0 else 4)
    for lvl in (G + 0.4, G + 1.6, G + 2.8, UP):
        with place(x, lvl, (ZB + S_END) / 2):
            solid(0.07, S_END - ZB)


stair_rail(SX0)
stair_rail(SX1)
# навес над площадкой
CZ, CY = SZ + 0.1, UP + 2.55
for x in (SX0, SX1):
    pipe([(x, UP + 1.0, SZ), (x, CY - 0.1, SZ)], 0.026, rust_lt, 6)
    pipe([(x, CY + 0.18, ZB), (x, CY - 0.1, CZ)], 0.022, rust, 5)
for w_, col, dy, up_ in ((0.08, grey_sheet, 0.0, 30), (0.08, wine_m, -0.012, -30)):
    o = flat_to("ROOF", "stair_roof", [P(SX0 - w_, CY + 0.2 + dy, ZB), P(SX1 + w_, CY + 0.2 + dy, ZB), P(SX1 + w_, CY - 0.1 + dy, CZ + 0.1), P(SX0 - w_, CY - 0.1 + dy, CZ + 0.1)], col, P(1, up_, 17))
    put(o, SURF if up_ > 0 else SMALL)
sheet_up(6, 4, lambda i, j: (SX0 - 0.04 + (SX1 - SX0 + 0.08) * i, CY + 0.21 - 0.27 * j + 0.1 * math.sin(j * math.pi) ** 0.6 * math.sin(i * math.pi) ** 0.5, ZB + 0.04 + 1.25 * j))
bulb((SX1 - 0.12, CY - 0.05, ZB + 0.14), 0.06, lamp_lit, 2)
light("POINT", "stair_lamp", P(SX1 - 0.25, CY - 0.2, ZB + 0.4), 34, 0xffcf96, shadow_soft_size=0.07)
WALK["spots"].append({"kind": "lamp", "x": SX1 - 0.12, "y": CY - 0.05, "z": ZB + 0.14, "yaw": 0.0})
lights_along([(SX1 + 0.05, UP + 1.02, ZB + 0.1), (SX1 + 0.05, UP + 1.02, SZ), (SX1 + 0.05, G + 1.07, S_END - 0.05)], 5.0, 0.02)
# жёлтая газовая труба на стойках
gas = mat("gas_yellow", 0xc9a43a)
pipe([(X1 - 0.05, 2.35, ZB + 0.12), (5.3, 2.5, ZB + 0.2), (5.3, 2.5, 19.6), (2.6, 2.6, 25.2), (2.6, 2.6, 31.9)], 0.028, gas, 6)
for x, z, y in ((5.3, 19.6, 2.5), (2.6, 25.2, 2.6), (2.6, 31.6, 2.6)):
    pipe([(x, G, z), (x, y, z)], 0.03, gas, 6)
    solid_at(x, z, 0.12, 0.12)

# ---------- низкая пристройка сзади ----------
AX0, AX1, AZ1, AH = -8.2, -0.4, 23.0, 2.35
A = side("N", AX0, AX1, AZ1, AZ1 + 3, (-4, 1.2, 26))
AE = side("W", AX1, AX1 + 3, ZB, AZ1, (3, 1.2, 20))
AW = side("E", AX0 - 3, AX0, ZB, AZ1, (-12, 1.2, 20))
inner, inner_floor = surf("wall_white", 0xf4f3ef, "PAINT"), surf("tile_grey", 0xb9b7b1, "TILE33")
bx(1.9, 0.17, 0.55, -7.2, G + 0.085, AZ1 + 0.27, mat("step_red_m", 0x8c3a28), 0.01, cut=0.6)
step(-8.15, -6.25, AZ1, AZ1 + 0.55, G + 0.17)
closet(A, -7.2, lambda w, h, s: pvc_door(w, h, s), "annex", store(31, C.oak), 0.86, 2.06, (1.7, 1.5, 2.3), y=0.17, wall=inner, floor=inner_floor, ceil_=inner, turn_=100, shift=0.05)
for s, span in ((A, "s"), (AE, "e"), (AW, "w")):
    banded(s, "annex_" + span, ((0, 0.62, plinth), (0.62, AH - G, annex_w)), (-4, 1, 60) if s.key == "N" else (60 if s.key == "W" else -60, 1, 20))
with AE.on(21.2, 1.55):  # продух и маленькое окно со стороны лестницы
    bx(0.4, 0.3, 0.05, 0, 0.35, 0.02, C.grey, 0.006, cut=0)
with AE.on(19.6, 1.05):
    lit_window(0.62, 0.72, False, C.white, 1)
with A.on(-3.2, 1.2):
    lit_window(1.1, 0.95, True, C.white, 2)
ROOF_T, ROOF_B = AH + 1.35, AH - 0.05  # скат к лестнице, от западного края вниз
rf = [(AX0 - 0.35, ROOF_T, ZB), (AX1 + 0.35, ROOF_B, ZB), (AX1 + 0.35, ROOF_B, AZ1 + 0.4), (AX0 - 0.35, ROOF_T, AZ1 + 0.4)]
SURF.append(flat_to("ROOF", "annex_roof", [P(*q) for q in rf], roof, P(4, 40, 20)))
flat([(q[0], q[1] - 0.03, q[2]) for q in rf], C.white, (-4, -40, 20))
SURF.append(flat_to("WALLS", "annex_side", [P(AX0, AH, AZ1), P(AX1, AH, AZ1), P(AX0, ROOF_T - 0.07, AZ1)], annex_w, P(-4, 1, 60)))
flat([(AX0, AH, ZB), (AX0, AH, AZ1), (AX0, ROOF_T - 0.07, AZ1), (AX0, ROOF_T - 0.07, ZB)], C.white, (-60, 1, 20))
sheet_up(22, 14, lambda i, j: (lambda u, v: (AX0 - 0.3 + (AX1 - AX0 + 0.1) * u, ROOF_T + (ROOF_B - ROOF_T) * u * 0.985 - 0.012 + 0.03 * min(1, 9 * v) + (0.085 + 0.04 * wave(u * 9, v * 6)) * min(1, 7 * v, 7 * (1 - v), 5 * u, max(-0.4, 6 * (0.5 - u - 0.2 * wave(3, v * 14)))), ZB + 0.05 + (AZ1 - ZB + 0.3) * v))(i * 0.66, j))
bx(0.035, 0.13, AZ1 - ZB + 0.4, AX1 + 0.355, ROOF_B - 0.02, (ZB + AZ1 + 0.4) / 2, wine_m, cut=1.2)
for k in range(30):  # рёбра профлиста по скату
    z = ZB + 0.12 + k * (AZ1 - ZB + 0.2) / 29
    pipe([(AX0 - 0.3, ROOF_T + 0.012, z), (AX1 + 0.33, ROOF_B + 0.018, z)], 0.016, mat("roof_rib", 0xc03a44), 4)
pipe([(AX1 + 0.4, ROOF_B - 0.03, ZB + 0.1), (AX1 + 0.4, ROOF_B - 0.03, AZ1 + 0.42)], 0.05, C.white, 6)
pipe([(AX1 + 0.4, ROOF_B - 0.05, AZ1 + 0.3), (AX1 + 0.08, ROOF_B - 0.35, AZ1 - 0.1), (AX1 + 0.08, G + 0.1, AZ1 - 0.1)], 0.045, C.white, 7)
icicles((AX1 + 0.42, ROOF_B - 0.07, ZB + 1.0), (AX1 + 0.42, ROOF_B - 0.07, AZ1 + 0.35), 18, 0.26, 5)
for u0, u1 in ((AX0, AX1),):
    A.slab(u0, u1, 0.605, 0.64, 0, 0.03, C.grey)
AE.slab(ZB, AZ1, 0.605, 0.64, 0, 0.03, C.grey)

# ---------- земля ----------
K = [(9.7, 21.1), (10.5, 20.75), (11.4, 20.15), (12.7, 20.05), (14.5, 20.3)]  # бордюр сада: левее дорожки к беседке
K2 = [(16.1, 20.4), (19.0, 20.6), (22.0, 20.85), (24.22, 21.2)]
ground(rect(X1 - 0.05, X_END, ZG - 0.1, 22.0), pave)
ground(rect(-0.4, X1, ZB, 20.6), pave)
ground(rect(-0.4, 5.4, 20.6, 25.2), pave)
ground(rect(-26, -8.2, 18.5, 25.2), pave)
ground(rect(-8.2, -0.4, 23.0, 25.2), pave)
soil = surf("garden_snow", 0xdde3ea, "SNOW")
ground([(14.6, 20.3), (16.0, 20.4), (15.9, 23.0), (14.6, 23.0)], pave, G + 0.025)


def lawn(x0, x1, z0, z1, holes=(), cell=0.9, y=0.05):
    """Снег в саду: свет в вершинах, у дорожки к беседке он сходит на нет."""
    nu, nv = round((x1 - x0) / cell), round((z1 - z0) / cell)

    def f(i, j):
        x, z = x0 + (x1 - x0) * i, z0 + (z1 - z0) * j
        k = min([1.0] + [max(0.0, min(1.0, (abs(x - a) - w / 2) / 0.5)) for a, w, zz in holes if z < zz])
        return x, G + snow_at(x, z) * k - 0.02 * (1 - k), z
    sheet_up(nu, nv, f)


snow_at = lambda x, z: 0.085 + 0.06 * (0.5 + 0.5 * wave(x, z, 1.6)) + 0.025 * wave(x * 3, z * 3)


def edge_snow(line, z_in):
    """Снег от бордюра вглубь сада: край ровно лежит за кромкой камня, без зубцов."""
    n = len(line) - 1

    def f(i, j):
        x, z = line[round(i * n)]
        z = z + 0.075 + (z_in + 0.1 - z - 0.075) * j
        return x, G + (0.1 + (snow_at(x, z) - 0.1) * min(1, j * 2.2)), z
    sheet_up(n, 6, f)


CORNER = (24.2, 26.35)  # у дальней постройки снег убран: здесь плитка
lawn(9.7, CORNER[0], 21.2, Z_END, ((15.25, 1.2, 23.0),))
lawn(CORNER[0], X_END, CORNER[1], Z_END)
ground(rect(CORNER[0], X_END, 22.0, CORNER[1]), pave)
curb([(24.22, 21.2), (24.22, 23.8), (24.3, 26.0), (25.2, 26.36), (27.4, 26.36), (29.2, 26.36)])
KW = [(5.55, 25.05), (5.5, 23.4), (5.5, 21.6), (5.95, 20.7), (7.2, 20.45), (8.7, 20.6), (9.7, 21.1)]  # клумба фургона: бордюр обходит её от дорожки
lawn(5.6, 9.8, 21.2, Z_END)
lawn(-26, 5.7, 25.35, Z_END, ((-12.6, 1.2, 25.7),))
line1, line2 = curb(K), curb(K2)
edge_snow([p for p in line1 if p[0] > 9.55], 21.4)
edge_snow(line2, 21.4)
curb([(14.5, 20.3), (14.62, 21.2), (14.6, 22.6)])
curb([(16.1, 20.4), (15.98, 21.2), (16.0, 22.6)])
line3 = curb(KW)
edge_snow([p for p in line3[::-1] if p[1] < 21.25 and p[0] < 9.75][::-1], 21.4)
for a, b in ((-0.2, 5.5), (-8.0, -0.2), (-11.9, -8.0), (-22.0, -13.3)):
    ln_ = curb([(a, 25.12), ((a + b) / 2, 25.12), (b, 25.12)])
    edge_snow(ln_, 25.5)
# красная плитка дорожкой по серой: дуга от лестницы к стоянке и вдоль неё
tiles = smooth_line([(-12.0, 22.0), (-8.6, 24.0), (-3.0, 24.4), (2.6, 23.4), (4.4, 19.6), (8.0, 18.5), (12.0, 18.2), (17.5, 18.8), (22.4, 17.6)], 0.4)
for (xa, za), (xb, zb) in zip(tiles, tiles[1:]):
    d_ = math.dist((xa, za), (xb, zb))
    nx, nz = -(zb - za) / d_ * 0.15, (xb - xa) / d_ * 0.15
    ground([(xa - nx, za - nz), (xb - nx, zb - nz), (xb + nx, zb + nz), (xa + nx, za + nz)], pave_red, G + 0.004)
for x0_, z0_ in ((11.6, 13.4), (12.4, 14.2), (17.0, 13.0), (18.6, 14.4), (20.4, 11.6), (11.8, 16.6)):  # заплаты из красной плитки
    ground(rect(x0_, x0_ + 0.62, z0_, z0_ + 0.62), pave_red, G + 0.004)
puddle = mat("puddle", 0x3d4654)
for x_, z_, r_ in ((12.3, 18.9, 0.55), (17.6, -11.2, 0.8), (19.8, 4.2, 0.6), (-3.4, 23.8, 0.45)):  # подмёрзшие лужи
    put(flat_to("DECOR", "puddle", [P(x_ + r_ * (1 + 0.22 * math.sin(a * 3 + x_)) * math.cos(a), G + 0.008, z_ + r_ * 0.6 * (1 + 0.2 * math.sin(a * 2 + z_)) * math.sin(a)) for a in (2 * math.pi * k / 22 for k in range(22))], puddle, P(x_, 9, z_)))
# разметка стоянки
E_BAYS = [-12.6 + 2.75 * k for k in range(12)]
W_BAYS = [-4.6 + 2.75 * k for k in range(4)]
for z in E_BAYS:
    if z < 19.5:
        ground(rect(23.7, 28.7, z - 0.05, z + 0.05), mark, G + 0.006)
for z in W_BAYS:
    ground([(10.4, z - 0.05), (14.9, z - 0.75), (14.9, z - 0.65), (10.4, z + 0.05)], mark, G + 0.006)
for x, z in ((19.0, 9.5), (3.6, 21.8)):  # люки
    cyl(x, z, G, G + 0.012, 0.36, mat("manhole", 0x4a4540), sides=20)
    for k in range(-2, 3):
        bx(0.56 - abs(k) * 0.09, 0.006, 0.03, x, G + 0.015, z + k * 0.1, C.dark, cut=0)
footprints([(18.3, -16.0), (17.6, -6.0), (15.8, 6.0), (13.2, 14.5), (10.3, 17.9), (4.0, 19.3), (1.5, 24.2)], G + 0.006, 0.38, 0.1, 31)
footprints([(15.3, 18.6), (15.2, 22.0)], G + 0.03, 0.36, 0.1, 32)
footprints([(1.0, 24.4), (-6.8, 24.1), (-12.6, 23.0), (-13.0, 17.0)], G + 0.006, 0.37, 0.1, 33)
footprints([(-12.6, 25.2), (-10.0, 28.0), (-3.0, 29.0)], G + 0.17, 0.36, 0.1, 34)


def swept(at, a, b, wide=0.8, high=0.26, seed=1):
    """Снег, сметённый к стене: at(вдоль, от стены) → (x, z)."""
    n = round(abs(b - a) / 0.7)
    sheet_up(n, 5, lambda i, j: (lambda p: (p[0], G - 0.02 + (high + 0.08 * wave(seed, i * abs(b - a))) * (1 - j) ** 1.4 * min(1, 7 * i, 7 * (1 - i)), p[1]))(at(a + (b - a) * i, (wide + 0.15 * wave(3 + seed, i * abs(b - a))) * j)))


swept(lambda u, q: (X1 + 0.02 + q, u), -7.9, 5.6, seed=2)
swept(lambda u, q: (X1 + 0.02 + q, u), 9.8, 13.2, seed=2)
swept(lambda u, q: (X_END - 0.12 - q, u), ZG + 0.3, 20.8, 0.9, 0.34, 4)
swept(lambda u, q: (u, AZ1 + 0.02 + q), -5.9, -0.7, 0.6, 0.2, 6)
swept(lambda u, q: (21.6 + u, ZG + 0.16 + q), 0.0, 7.4, 0.9, 0.36, 7)

# ---------- вторые ворота, белый забор, каменная стена ----------
def wall_fence(a, b, h=1.95, m=fence, foot=None, to=None, per=3.0, cap=True):
    """Белый забор с пилястрами; лицом в обе стороны."""
    (xa, za), (xb, zb) = a, b
    ln, ang = math.dist(a, b), math.atan2(-(zb - za), xb - xa)
    with place((xa + xb) / 2, G, (za + zb) / 2, ang):
        for s in (-1, 1):
            for y0_, y1_, mm in (((0, 0.42, foot), (0.42, h, m)) if foot else ((0, h, m),)):
                put(flat_to("WALLS", "fence", [P(-ln / 2, y0_, s * 0.1), P(ln / 2, y0_, s * 0.1), P(ln / 2, y1_, s * 0.1), P(-ln / 2, y1_, s * 0.1)], mm, P(0, 1, s * 60)), to if to is not None else SURF)
        for k in range(round(ln / per) + 1):
            u = ln * (k / round(ln / per) - 0.5)
            bx(0.34, h + 0.12, 0.3, u, (h + 0.12) / 2, 0, C.white, 0.01, cut=0.8)
            sheet_up(4, 4, lambda i, j: (u + (i - 0.5) * 0.36, h + 0.12 + 0.1 * math.sin(i * math.pi) ** 0.6 * math.sin(j * math.pi) ** 0.6, (j - 0.5) * 0.34))
        if foot:
            bx(ln, 0.05, 0.3, 0, h + 0.012, 0, coping, 0.008, cut=1.5)
        if cap:
            sheet_up(max(4, int(ln / 0.6)), 4, lambda i, j: ((i - 0.5) * ln, h + (0.035 if foot else -0.01) + (0.07 if foot else 0.11) * math.sin(j * math.pi) ** 0.6 * (0.8 + 0.4 * wave(i * ln, xa)), (j - 0.5) * (0.23 if foot else 0.28)))
        solid(ln, 0.3)


wall_fence((13.3, ZG), (15.6, ZG), foot=pink, per=2.3)
wall_fence((21.2, ZG), (X_END, ZG), foot=pink)
wall_fence((X_END, ZG), (X_END, Z_END), foot=pink)
wall_fence((X_END, Z_END), (GATE_X + 1.3, Z_END), 2.5, stone, per=30, cap=True)
wall_fence((GATE_X - 1.3, Z_END), (-22.6, Z_END), 2.5, stone, per=30, cap=True)
zone(GATE_X - 1.1, GATE_X + 1.1, 31.0, Z_END + 0.2, G, 9.0)
SP = mat("gate_metal", 0x33291f)
for x in (15.75, 21.05):
    bx(0.24, 2.35, 0.24, x, G + 1.175, ZG, SP, 0.012, cut=0.6)
    bulb((x, G + 2.45, ZG), 0.09, SP)
    solid_at(x, ZG, 0.24, 0.24)


def yard_gate(w, h):
    """Створка вторых ворот: тёмный лист, прутья в клетку, крест в квадрате, поверху кольцо и скобы."""
    sheet_, back = mat("gate_sheet", 0x4a4038), -0.012
    bx(w - 0.06, h - 0.12, 0.01, w / 2, h / 2 + 0.03, back, sheet_, cut=0.45)
    for x in (0.035, w - 0.035):
        bx(0.07, h - 0.02, 0.06, x, h / 2 + 0.03, 0, SP, cut=0.7)
    for k in range(7):  # поперечины с обеих сторон
        y = 0.1 + k * (h - 0.16) / 6
        bx(w - 0.08, 0.034, 0.05, w / 2, y, 0, SP, cut=0.9)
    n = round(w / 0.27)
    for k in range(1, n):
        for s in (-1, 1):
            bx(0.024, h - 0.12, 0.016, w * k / n, h / 2 + 0.03, s * 0.026, SP, cut=0.6)
    cx, cy, r = w / 2, h * 0.68, 0.29  # крест, вписанный в квадрат
    for s in (-1, 1):
        for q in (-r, r):
            bx(2 * r + 0.05, 0.045, 0.022, cx, cy + q, s * 0.04, SP, cut=0)
            bx(0.045, 2 * r + 0.05, 0.022, cx + q, cy, s * 0.04, SP, cut=0)
        for a_, b_ in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
            bx(0.13, 0.04, 0.02, cx + a_ * r * 0.72, cy + b_ * r * 0.36, s * 0.042, SP, cut=0)
            bx(0.04, 0.22, 0.02, cx + a_ * r * 0.36, cy + b_ * r * 0.68, s * 0.042, SP, cut=0)
    top_ = h + 0.03
    pipe([(0.03, top_ - 0.1, 0), (0.03, top_ + 0.36, 0)], 0.026, SP, 6)
    pipe([(0.17 + 0.085 * math.cos(a), top_ + 0.16 + 0.085 * math.sin(a), 0) for a in (2 * math.pi * q / 14 for q in range(14))], 0.012, SP, 4, True)
    pipe([(0.17, top_ - 0.02, 0), (0.17, top_ + 0.075, 0)], 0.012, SP, 4)
    for x0_, w_, h_ in ((0.42, 0.16, 0.1), (w * 0.4, 0.34, 0.2), (w * 0.66, 0.16, 0.1), (w * 0.82, 0.22, 0.15)):
        pipe([(x0_, top_ - 0.02, 0), (x0_, top_ + h_, 0), (x0_ + w_, top_ + h_, 0), (x0_ + w_, top_ - 0.02, 0)], 0.012, SP, 4)
    sheet_up(10, 2, lambda i, j: (0.05 + (w - 0.1) * i, h + 0.012 + 0.03 * math.sin(j * math.pi), (j - 0.5) * 0.06))
    for s in (-1, 1):
        bx(0.13, 0.022, 0.022, w - 0.15, 1.05, s * 0.07, C.steel, 0.005, cut=0)


for id_, x0, x1, t in (("gate_a", 15.88, 18.4, -95), ("gate_b", 20.92, 18.4, 95)):
    door(id_, (x0, ZG), (x1, ZG), 1.95, t, yard_gate, y=G + 0.02, opened=True, pair="gate")

# ---------- белый сарай, навес ----------
SHX0, SHX1, SHZ1, SHH = 9.5, 13.2, -13.5, 2.35
SH = side("N", SHX0, SHX1, SHZ1, SHZ1 + 3, (11.4, 1, -10))
SE = side("W", SHX1, SHX1 + 3, ZG, SHZ1, (18, 1, -15))
closet(SH, 11.9, lambda w, h, s: old_door(w, h, s), "shed", store(44, C.oak, (0x6b5a3f, 0x5c7f9a, 0x8a8a80, 0x7b4a35)), 0.84, 1.98, (1.9, 1.6, 2.15), y=0.06, wall=inner, floor=inner_floor, ceil_=inner, turn_=100)
banded(SH, "shed_s", ((0, SHH - G, plaster),), (11, 1, 60))
banded(SE, "shed_e", ((0, SHH - G, plaster),), (60, 1, -15))
SURF.append(flat_to("WALLS", "shed_n", [P(SHX0, G, ZG), P(SHX1, G, ZG), P(SHX1, SHH, ZG), P(SHX0, SHH, ZG)], plaster, P(11, 1, -60)))
SURF.append(flat_to("WALLS", "shed_w", [P(SHX0, G, ZG), P(SHX0, G, SHZ1), P(SHX0, SHH, SHZ1), P(SHX0, SHH, ZG)], plaster, P(-60, 1, -15)))
SURF.append(flat_to("ROOF", "shed_roof", [P(SHX0 - 0.25, SHH + 0.45, ZG - 0.25), P(SHX1 + 0.25, SHH + 0.45, ZG - 0.25), P(SHX1 + 0.25, SHH + 0.02, SHZ1 + 0.3), P(SHX0 - 0.25, SHH + 0.02, SHZ1 + 0.3)], grey_sheet, P(11, 40, -10)))
flat([(SHX0 - 0.25, SHH + 0.43, ZG - 0.25), (SHX1 + 0.25, SHH + 0.43, ZG - 0.25), (SHX1 + 0.25, SHH, SHZ1 + 0.3), (SHX0 - 0.25, SHH, SHZ1 + 0.3)], C.dark, (11, -40, -15))
for x in (SHX0, SHX1):
    flat([(x, SHH, ZG), (x, SHH + 0.42, ZG), (x, SHH, SHZ1)], C.white, (11 + (x - 11.3) * 40, 1, -15))
flat([(SHX0, SHH, ZG), (SHX1, SHH, ZG), (SHX1, SHH + 0.42, ZG), (SHX0, SHH + 0.42, ZG)], C.white, (11, 1, -60))
sheet_up(10, 8, lambda i, j: (SHX0 - 0.2 + (SHX1 - SHX0 + 0.4) * i, SHH + 0.47 - 0.43 * j * 0.9 + 0.13 * min(1, 5 * i, 5 * (1 - i), 6 * j, 5 * (1 - j)) * (1 + 0.3 * wave(i * 5, j * 4)), ZG - 0.2 + (SHZ1 - ZG + 0.45) * j * 0.9))
icicles((SHX0 - 0.2, SHH, SHZ1 + 0.3), (SHX1 + 0.2, SHH, SHZ1 + 0.3), 13, 0.24, 9)
solid_at((SHX0 + SHX1) / 2 - 1.2, (ZG + SHZ1) / 2, 0.8, SHZ1 - ZG, True)
CX0, CX1, CZ0, CZ1, CT = 10.5, 14.7, -12.4, -6.6, 2.7  # навес для машины
for x in (CX0, CX1):
    for z in (CZ0, (CZ0 + CZ1) / 2, CZ1):
        pipe([(x, G, z), (x, CT - 0.1, z)], 0.045, C.dark, 6)
        solid_at(x, z, 0.14, 0.14)
for a, b, to in (((CX1 + 0.12, CZ0 - 0.15), (CX1 + 0.12, CZ1 + 0.15), 60), ((CX0 - 0.12, CZ0 - 0.15), (CX0 - 0.12, CZ1 + 0.15), -60)):
    for q in (1, -1):
        SURF.append(flat_to("WALLS", "carport_side", [P(a[0] + q * 0.01, CT - 0.35, a[1]), P(b[0] + q * 0.01, CT - 0.35, b[1]), P(b[0] + q * 0.01, CT + 0.75, b[1]), P(a[0] + q * 0.01, CT + 0.75, a[1])], wine, P(12 + q * 60, 1, -9)))
for z, s in ((CZ0 - 0.15, -1), (CZ1 + 0.15, 1)):
    for q in (1, -1):
        SURF.append(flat_to("WALLS", "carport_end", [P(CX0 - 0.12, CT - 0.35, z + q * 0.01), P(CX1 + 0.12, CT - 0.35, z + q * 0.01), P(CX1 + 0.12, CT + 0.75, z + q * 0.01), P(CX0 - 0.12, CT + 0.75, z + q * 0.01)], wine, P(12, 1, z + q * 60)))
flat([(CX0, CT + 0.3, CZ0), (CX1, CT + 0.3, CZ0), (CX1, CT + 0.3, CZ1), (CX0, CT + 0.3, CZ1)], C.grey, (12, -40, -9))
sheet_up(10, 12, lambda i, j: (CX0 - 0.08 + (CX1 - CX0 + 0.16) * i, CT + 0.62 + 0.09 * wave(i * 4, j * 6), CZ0 - 0.1 + (CZ1 - CZ0 + 0.2) * j))
sheet_up(18, 3, lambda i, j: (CX1 + 0.02 + 0.2 * j, CT + 0.74 + 0.07 * math.sin(j * math.pi) ** 0.6, CZ0 - 0.15 + (CZ1 - CZ0 + 0.3) * i))
for k in range(3):
    z = CZ0 + (CZ1 - CZ0) * (k + 0.5) / 3
    bx(CX1 - CX0, 0.07, 0.05, (CX0 + CX1) / 2, CT + 0.2, z, C.dark, cut=1)
bulb((12.6, CT + 0.12, -9.5), 0.07, lamp_lit, 2)
light("POINT", "carport_lamp", P(12.6, CT - 0.05, -9.5), 40, 0xffd6a0, shadow_soft_size=0.1)
with place(11.0, G, -11.75, 0.12):  # поддоны и велосипед у стены навеса
    for k in range(3):
        with place(0.15 * k, 0.0, 0.1 * k, 0.05 * k):
            for q in range(6):
                o = bx(0.1, 1.0, 0.022, -0.4 + q * 0.16, 0.52, 0.05 * k, C.oak, cut=0)
                o.matrix_world = STACK[-1] @ Matrix.Rotation(-0.3, 4, "X") @ STACK[-1].inverted() @ o.matrix_world
            for y in (0.12, 0.52, 0.92):
                o = bx(0.95, 0.09, 0.08, 0, y, 0.05 * k - 0.05, C.oak, cut=0)
                o.matrix_world = STACK[-1] @ Matrix.Rotation(-0.3, 4, "X") @ STACK[-1].inverted() @ o.matrix_world
    solid(1.2, 0.6)
with place(13.4, G, -12.05, 0.06):
    bk = mat("bike_black", 0x1c1d20)
    for x in (-0.52, 0.52):
        pipe([(x + 0.33 * math.cos(a), 0.34 + 0.33 * math.sin(a), 0) for a in (2 * math.pi * q / 20 for q in range(20))], 0.018, rubber, 5, True)
        for q in range(6):
            a = math.pi * q / 6
            pipe([(x + 0.31 * math.cos(a), 0.34 + 0.31 * math.sin(a), 0), (x - 0.31 * math.cos(a), 0.34 - 0.31 * math.sin(a), 0)], 0.003, C.steel, 3)
    for pts in ([(-0.52, 0.34, 0), (-0.12, 0.3, 0), (0.34, 0.78, 0), (-0.22, 0.76, 0), (-0.52, 0.34, 0)], [(-0.12, 0.3, 0), (-0.26, 0.92, 0)], [(0.52, 0.34, 0), (0.33, 0.95, 0)]):
        pipe(pts, 0.017, bk, 5)
    pipe([(0.3, 0.98, -0.28), (0.34, 0.96, 0), (0.3, 0.98, 0.28)], 0.013, bk, 5)
    bx(0.24, 0.05, 0.13, -0.27, 0.95, 0, bk, 0.02, cut=0)
    solid(1.6, 0.3)
# грядка с инжиром между пристройкой и сараем
lawn(7.9, 10.1, -13.4, -8.45, cell=0.55)
curb([(10.15, -8.4), (10.2, -10.6), (10.1, -13.4)])
fig(8.75, -10.6, 3.6, 3, 2)
fig(8.6, -15.2, 2.2, 5)

# ---------- машины ----------
def parked(x, z, yaw, color, kind, snow_=1.0, lights=False):
    with place(x, G, z, yaw):
        car(color, kind, snow_, lights)
        solid({"van": 4.9, "box": 5.3, "suv": 4.7, "sedan": 4.7}.get(kind, 4.3), 1.95)


parked(12.75, -9.5, 0.0, 0xe4e5e2, "box", 0.0)  # белый фургон под навесом
parked(26.2, -8.45, math.pi, 0xd2571c, "box", 0.7)  # оранжевый
parked(26.2, 2.6, math.pi - 0.02, 0xe1e1dc, "van", 0.8)
parked(26.0, 10.8, 0.03, 0xa9b0b5, "hatch", 0.55)  # серебристый
parked(26.4, 16.3, math.pi, 0x2a5a9c, "van", 0.8)  # синий
parked(26.1, 13.55, math.pi + 0.02, 0x2f6f92, "hatch", 0.8)
parked(12.6, -3.65, 0.14, 0xd9d8d0, "suv", 0.7)
parked(12.5, -0.85, 0.13, 0xe8e8e4, "van", 0.8)
parked(12.5, 1.9, 0.12, 0x23272b, "hatch", 0.8)
parked(13.9, 7.6, math.pi + 0.1, 0x3c4a3f, "sedan", 1.0)

# ---------- беседка ----------
GX, GZ, GR = 15.2, 25.0, 2.15
wh, plank = mat("gazebo_white", 0xeceae4), mat("gazebo_wood", 0xc98a4a)
wood_kinds.add("gazebo_wood")
shingle = mat("shingle", 0x4a3228)
corner = lambda k, r=GR: (r * math.sin(math.pi / 8 + k * math.pi / 4), -r * math.cos(math.pi / 8 + k * math.pi / 4))  # проём k = 7 смотрит на стоянку
with place(GX, G, GZ):
    put(flat_to("FLOOR", "gazebo_floor", [P(corner(k, GR + 0.15)[0], 0.13, corner(k, GR + 0.15)[1]) for k in range(8)], plank, P(0, 9, 0)), SMALL)
    for k in range(8):
        a, b = corner(k), corner(k + 1)
        yaw = math.atan2(-(b[1] - a[1]), b[0] - a[0])
        ln = math.dist(a, b)
        fa, fb = corner(k, GR + 0.15), corner(k + 1, GR + 0.15)
        flat([(fa[0], 0, fa[1]), (fb[0], 0, fb[1]), (fb[0], 0.13, fb[1]), (fa[0], 0.13, fa[1])], wh, (fa[0] * 20, 0, fa[1] * 20 + fb[1] * 20))
        pipe([(a[0], 0, a[1]), (a[0], 2.72, a[1])], 0.035, wh, 7)
        with place((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, yaw):
            for y in (2.12 + 0.55, 2.7):
                pipe([(-ln / 2, y, 0), (ln / 2, y, 0)], 0.02, wh, 5)
            rib = lambda u: 1.45 + 0.46 * math.sqrt(max(0.0, 1 - (u / (ln / 2)) ** 2))  # арка под решёткой
            pipe([(ln / 2 * math.cos(t), 1.45 + 0.46 * math.sin(t), 0) for t in (math.pi * q / 10 for q in range(11))], 0.016, wh, 4)
            for s in (-1, 1):  # косая решётка: куски прямых между аркой и верхом
                for q in range(-9, 20):
                    pts = [(u, 1.45 + (u * s + ln / 2) + (q - 5) * 0.16) for u in (ln * (t / 24 - 0.5) for t in range(25))]
                    on = [(u, y) for u, y in pts if rib(u) <= y <= 2.68]
                    if len(on) > 1:
                        pipe([(on[0][0], on[0][1], s * 0.008), (on[-1][0], on[-1][1], s * 0.008)], 0.007, wh, 3)
            if k == 7:
                continue
            for q in range(11):  # дощатый бортик и лавка вдоль него
                hq = 0.6 + 0.12 * math.sin(math.pi * (q + 0.5) / 11)  # верх досок волной
                bx(ln / 11 * 0.84, hq, 0.022, ln * ((q + 0.5) / 11 - 0.5), 0.19 + hq / 2, 0.0, plank, 0.004, cut=0)
            for y in (0.3, 0.66):
                bx(ln, 0.06, 0.035, 0, y, 0.025, plank, 0.006, cut=0.6)
            inn = 1 if (a[0] + b[0]) * math.sin(yaw) + (a[1] + b[1]) * math.cos(yaw) < 0 else -1
            for q in range(3):
                bx(ln * (0.92 - 0.13 * q), 0.035, 0.11, 0, 0.52, inn * (0.1 + q * 0.125), plank, 0.006, cut=0.6)
            for u in (-ln * 0.3, ln * 0.3):
                bx(0.05, 0.4, 0.3, u, 0.31, inn * 0.2, wh, cut=0)
            solid(ln, 0.42, 0, inn * 0.16)
            p = STACK[-1] @ P(0, 0, inn * 0.26)
            WALK["spots"].append({"kind": "seat", "x": p.x, "y": p.z + 0.13, "z": -p.y, "yaw": STACK[-1].to_euler().z + (0 if inn > 0 else math.pi)})
    for k in range(8):  # крыша: восемь скатов, дранка рядами, снежная шапка
        a, b = corner(k, GR + 0.45), corner(k + 1, GR + 0.45)
        at = lambda u, v: ((a[0] + (b[0] - a[0]) * u) * (1 - v), 2.7 + 0.42 * v, (a[1] + (b[1] - a[1]) * u) * (1 - v))
        put(flat_to("DECOR", "shingle", [P(*at(0, 0)), P(*at(1, 0)), P(0, 3.12, 0)], shingle, P(a[0] * 9 + b[0] * 9, 30, a[1] * 9 + b[1] * 9)))
        put(flat_to("DECOR", "gazebo_ceil", [P(*at(0, 0)), P(*at(1, 0)), P(0, 3.09, 0)], wh, P(0, -30, 0)))
        for q in range(3):
            pipe([(lambda s: (s[0], s[1] + 0.015, s[2]))(at(u, 0.02 + q * 0.09)) for u in (0, 0.5, 1)], 0.018, shingle, 3)
        sheet_up(5, 4, lambda i, j: (lambda s: (s[0], s[1] + 0.075 * min(1, 4 * j) * (1 + 0.25 * wave(k + i * 3, j * 3)), s[2]))(at(i, 0.12 + 0.05 * wave(k * 3, i * 4) + (0.88 - 0.05) * j)))
        pipe([(a[0], 2.69, a[1]), (b[0], 2.69, b[1])], 0.045, shingle, 4)  # тёмный край кровли
        lights_along([(a[0], 2.64, a[1]), (b[0], 2.64, b[1])], 6, 0.05)
    with place(0.32, 2.02, -GR * math.cos(math.pi / 8) - 0.06, math.pi):
        words("ВЕРУЮ", 0.3, mat("sign_white", 0xf4f2ea, emit=0.35), 0, -0.02, 0.03, font=FONT)
    for x, z, yw, s_ in ((0.25, 0.1, 0.5, 1.0), (-0.45, -0.25, -0.7, 0.85)):  # два аиста на крыше
        with place(x, 3.14, z, yw):
            for q in (-0.04, 0.04):
                pipe([(0, 0, q), (0.02, 0.32 * s_, q)], 0.009, mat("stork_red", 0xb5392a), 4)
            put(tube("DECOR", "stork", [P(-0.24 * s_, 0.38 * s_, 0), P(-0.05, 0.43 * s_, 0), P(0.14 * s_, 0.44 * s_, 0), P(0.2 * s_, 0.5 * s_, 0)], lambda t: 0.02 + 0.085 * math.sin(min(1, t + 0.12) * math.pi) ** 0.8, 8, wh))
            pipe([(0.17 * s_, 0.48 * s_, 0), (0.22 * s_, 0.62 * s_, 0), (0.2 * s_, 0.74 * s_, 0)], 0.022, wh, 6)
            bulb((0.21 * s_, 0.76 * s_, 0), 0.038, wh)
            pipe([(0.23 * s_, 0.76 * s_, 0), (0.42 * s_, 0.7 * s_, 0)], 0.011, mat("stork_red", 0xb5392a), 4)
            bx(0.2 * s_, 0.05, 0.12, -0.24 * s_, 0.4 * s_, 0, C.black, 0.02, cut=0)
    light("POINT", "gazebo_lamp", STACK[-1] @ P(0, 2.4, 0), 85, 0xffc27a, shadow_soft_size=0.15)
    bulb((0, 2.62, 0), 0.09, lamp_lit, 2)
    p = STACK[-1] @ P(0, 2.62, 0)
    WALK["spots"].append({"kind": "lamp", "x": p.x, "y": p.z, "z": -p.y, "yaw": 0.0})
step(GX - 1.85, GX + 1.85, GZ - 1.85, GZ + 1.85, G + 0.13)

# ---------- фургон у лестницы ----------
teal, boxy = mat("truck_teal", 0x2e97a3), mat("truck_box", 0xc6c9c9)
with place(7.3, G, 0, 0):
    L0, L1 = 20.75, 26.1
    bx(2.3, 2.25, L1 - L0, 0, 2.2, (L0 + L1) / 2, boxy, 0.02, cut=0.7)
    for k in range(7):  # рёбра бортов
        z = L0 + 0.15 + k * (L1 - L0 - 0.3) / 6
        for s in (-1, 1):
            bx(0.02, 2.2, 0.05, s * 1.155, 2.2, z, mat("truck_rib", 0xa9adae), cut=0.8)
    for s in (-1, 1):
        bx(0.03, 0.22, L1 - L0, s * 1.15, 1.18, (L0 + L1) / 2, teal, cut=0.8)
        bx(0.5, 2.05, 0.02, s * 0.56, 2.2, L0 - 0.012, mat("truck_door", 0xbabebf), cut=0.6)
        pipe([(s * 0.12, 1.2, L0 - 0.04), (s * 0.12, 3.2, L0 - 0.04)], 0.016, C.steel, 5)
        bx(0.05, 0.11, 0.03, s * 0.95, 1.0, L0 - 0.02, mat("tail", 0x8a1d18), cut=0)
    bx(1.0, 0.3, 7.0, 0, 0.88, 24.2, C.dark, cut=1)
    bx(1.7, 0.75, 0.4, 0, 2.85, L1 + 0.2, mat("truck_fridge", 0xd9dbd8), 0.04, cut=0)
    bx(1.4, 0.4, 0.02, 0, 2.85, L1 + 0.41, C.dark, cut=0)
    cab = [(26.35, 0.62), (28.15, 0.62), (28.22, 1.35), (27.95, 2.35), (27.75, 2.5), (26.45, 2.5), (26.35, 2.35)]
    v, n_ = [], len(cab)
    for x in (-1.05, 1.05):
        v += [P(x, y, z) for z, y in cab]
    put(recalc(add("DECOR", "truck_teal", v, [tuple(range(n_)), tuple(range(2 * n_ - 1, n_ - 1, -1))] + [(i, n_ + i, n_ + (i + 1) % n_, (i + 1) % n_) for i in range(n_)], teal)))
    for s in (-1, 1):
        flat([(s * 1.056, 1.5, 26.75), (s * 1.056, 1.5, 28.0), (s * 1.056, 2.25, 27.8), (s * 1.056, 2.25, 26.75)], mat("car_glass", 0x18222e), (s * 60, 2, 27))
        bx(0.16, 0.36, 0.06, s * 1.2, 1.9, 27.95, C.black, 0.02, cut=0)
        bulb((s * 0.75, 0.95, 28.2), 0.1, C.glass)
    flat([(-0.95, 1.5, 28.19), (0.95, 1.5, 28.19), (0.92, 2.28, 27.99), (-0.92, 2.28, 27.99)], mat("car_glass", 0x18222e), (0, 2, 60))
    bx(2.1, 0.24, 0.12, 0, 0.62, 28.2, C.dark, 0.03, cut=0)
    for z, r in ((22.1, 0.46), (27.3, 0.46)):
        for s in (-1, 1):
            put(tube("DECOR", "rubber", [P(s * 0.7, r, z), P(s * 1.06, r, z)], r, 16, rubber))
            put(tube("DECOR", "tin", [P(s * 1.05, r, z), P(s * 1.075, r, z)], 0.26, 12, tin))
            put(tube("DECOR", "car_trim", [P(s * 1.07, r, z), P(s * 1.1, r, z)], 0.1, 8, C.dark))
    sheet_up(8, 12, lambda i, j: (-1.13 + 2.26 * i, 3.33 + 0.12 * min(1, 7 * i, 7 * (1 - i), 9 * j, 9 * (1 - j)) * (1 + 0.3 * wave(i * 4, j * 9)), L0 + 0.02 + (L1 - L0 - 0.04) * j))
    for z in (22.2, 23.5):  # на крыше лежат два баскетбольных кольца со щитами
        bx(1.0, 0.03, 0.75, -0.05, 3.5, z, C.black, 0.01, cut=0)
        bx(0.92, 0.012, 0.67, -0.05, 3.52, z, C.white, cut=0)
        hoop = mat("hoop_red", 0xb5301f)
        pipe([(-0.05 + 0.23 * math.cos(a), 3.78 + 0.2 * math.sin(a), z + 0.1 + 0.1 * math.sin(a)) for a in (2 * math.pi * q / 14 for q in range(14))], 0.012, hoop, 4, True)
        pipe([(-0.05, 3.52, z), (-0.05, 3.6, z + 0.02)], 0.02, hoop, 4)
    drift(0, 24.0, 1.5, 0.22, 0.0, 2.6, 3)
solid_at(7.3, 24.5, 2.35, 7.7, True)

# ---------- сад ----------
for k in range(19):  # стена можжевельника вдоль каменного забора
    q = random.Random(100 + k)
    x = -3.5 + k * 1.72 + q.uniform(-0.3, 0.3)
    if abs(x - GATE_X) > 2.7:
        thuja(x, 30.7 + q.uniform(-0.5, 0.5), q.uniform(4.6, 7.4), q.uniform(1.15, 1.6), 200 + k, fine=False)
for x, z, h, r, s, li in ((-19.6, 20.0, 4.6, 0.6, 61, False), (-19.4, 22.6, 5.2, 0.65, 62, True), (-19.8, 27.0, 5.4, 0.7, 63, False), (-15.5, 30.6, 4.8, 0.7, 64, False), (-10.5, 30.8, 4.2, 0.65, 65, False)):
    thuja(x, z, h, r, s, li, fine=False)
thuja(18.7, 24.2, 1.9, 1.25, 71, fine=False)  # куст у беседки
for x, z, h, r, s in ((20.4, 24.6, 0.95, 1.5, 72), (22.1, 24.2, 0.8, 1.35, 73), (21.4, 25.7, 1.0, 1.4, 74), (12.2, 26.6, 0.9, 1.2, 75)):  # стелющийся можжевельник
    thuja(x, z, h, r, s, fine=False)
for x, z, h, s, rb in ((11.6, 22.9, 4.4, 11, 0), (20.6, 23.2, 2.6, 12, 0), (-1.8, 26.4, 3.3, 13, 5), (-5.6, 27.2, 3.0, 14, 4), (3.4, 27.4, 2.8, 15, 0), (22.8, 26.2, 2.7, 16, 0)):
    fig(x, z, h, s, rb)
for x, z, h, s in ((-17.0, 28.4, 6.0, 81), (24.6, 28.2, 6.5, 82), (-8.6, 29.4, 5.0, 83)):
    bare(x, z, h, s, True)
    solid_at(x, z, 0.4, 0.4)
gold_b = mat("bush_yellow", 0x8a7434)
for k in range(9):  # пожелтевшие кусты вдоль дорожки к лестнице
    x, z = 6.0 + (k % 2) * 0.35 if k < 5 else 6.3 + (k - 5) * 0.8, 24.4 - k * 0.85 if k < 5 else 20.75
    if 6.1 < x < 8.5 and z > 20.9:
        x = 5.85
    bush(x, z, 0.8 + 0.1 * (k % 3), G, 300 + k, 8)
for k in range(14):  # лаванда рядком
    x, z = -9.4 + k * 0.62, 25.75
    for q in range(9):
        a = q * 2.4
        pipe([(x, G + 0.05, z), (x + 0.16 * math.cos(a), G + 0.34 + 0.05 * (q % 3), z + 0.16 * math.sin(a))], 0.012, mat("lavender", 0x7c8a78), 3)
    drift(x, z, 0.17, 0.1, G + 0.17, seed=k)
q = random.Random(9)
for x, z in ((4.6, 25.9), (10.2, 20.9)):  # юкка
    for k in range(26):
        a, up_ = k * 2.4, 0.25 + 0.6 * (k / 26)
        pipe([(x, G + 0.1, z), (x + 0.3 * math.cos(a), G + 0.15 + 0.45 * up_, z + 0.3 * math.sin(a)), (x + 0.52 * math.cos(a), G + 0.1 + 0.75 * up_, z + 0.52 * math.sin(a))], 0.016, mat("yucca", 0x4f6b45), 3)
with place(-6.8, G, 28.3):  # большой пень
    put(tube("DECOR", "stump", [P(0, 0, 0), P(0, 0.12, 0), P(0, 0.5, 0)], lambda t: 0.62 - 0.17 * min(1, t * 2), 14, mat("bark_dark", 0x2a211d)))
    disc_y(0, 0.503, 0, 0.44, 0.01, mat("stump_cut", 0xa08258), 14)
    drift(0.05, 0.02, 0.36, 0.11, 0.51, seed=4)
    solid(0.95, 0.95)
with place(-15.6, G, 24.35, math.pi):  # лавка у дорожки
    bw = mat("bench_wood", 0x4a2f22)
    wood_kinds.add("bench_wood")
    for k in range(3):
        bx(1.8, 0.035, 0.11, 0, 0.45, 0.02 + k * 0.125, bw, 0.006, cut=0.6)
    for k in range(2):
        bx(1.8, 0.1, 0.03, 0, 0.66 + k * 0.15, -0.09 - k * 0.03, bw, 0.006, cut=0.6)
    for x in (-0.72, 0.72):
        pipe([(x, 0, 0.26), (x, 0.44, 0.27), (x, 0.44, -0.04), (x, 0.86, -0.13)], 0.018, C.steel, 5)
        pipe([(x, 0, -0.06), (x, 0.44, -0.04)], 0.018, C.steel, 5)
    bx(1.76, 0.03, 0.3, 0, 0.482, 0.14, lump, 0.012, cut=0.5)
    solid(1.85, 0.5, 0, 0.1)
    for x in (-0.5, 0.0, 0.5):
        p = STACK[-1] @ P(x, 0, 0.16)
        WALK["spots"].append({"kind": "seat", "x": p.x, "y": p.z, "z": -p.y, "yaw": math.pi})
bin_(9.75, 16.6, G, mat("bin_green", 0x1f4a35))
bin_(10.35, 16.75, G, mat("bin_green", 0x1f4a35))
drift(20.5, 22.6, 1.0, 0.3, G, seed=5)
snowman(12.8, 26.4, G + 0.05, -2.4)
cat(-3.0, ROOF_B + 0.6, 21.6, 1.2)
cat(26.2, 1.45, -8.4, 1.9, 0x3b3a3d)

# белая постройка в дальнем углу: верх стены идёт вниз к двери, розовый цоколь, бордовая железная дверь под навесом
TX0, TX1, TZ0, TZ1, TA, TB = 26.0, 29.2, 22.2, 25.4, 2.55, 1.95
TW = side("E", TX0 - 3, TX0, TZ0, TZ1, (20, 1, 24))


def lumber(r, k):
    """Внутри: старый холодильник, жёлтый шкаф, батареи у стены."""
    s = getattr(r, k)
    a, b = s.span
    with s.on(a + 0.42):
        cabinet(0.7, 1.35, 0.5, mat("cupboard_yellow", 0xc79a2e), 1)
    with s.on(b - 0.4):
        bx(0.6, 1.5, 0.58, 0, 0.77, 0.3, C.plastic, 0.03, cut=0.6)
        bx(0.56, 0.02, 0.02, 0, 1.08, 0.6, C.grey, cut=0)
        bx(0.03, 0.26, 0.04, 0.22, 1.28, 0.61, C.grey, 0.008, cut=0)
        solid(0.6, 0.6, 0, 0.3, True)
    lamp(r, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, 14, 0.09)


tile_pink = surf("tile_pink", 0xc99a8a, "TILE33")
closet(TW, 24.62, lambda w, h, s: steel_door(w, h, 0x4e1a1e, s, trim=False), "wc", lumber, 0.8, 1.9, (1.5, 1.7, 2.05), y=0.05, shift=-0.1, wall=tile_pink, floor=tile_pink, ceil_=inner, turn_=100)
topw = lambda z: TA + (TB - TA) * (z - TZ0) / (TZ1 - TZ0) - G
for lo, hi, m in ((0, 0.42, pink), (0.42, None, plaster)):
    holes = [(a, b, max(lo, c), min(hi or 9, d)) for a, b, c, d in TW.holes if d > lo and c < (hi or 9)]
    cut_poly(lambda u, y: TW.at(u, y), [(TZ0, lo), (TZ1, lo), (TZ1, hi or topw(TZ1)), (TZ0, hi or topw(TZ0))], holes, m, P(-60, 1, 24))
for y0_, y1_, m in ((G, G + 0.42, pink), (G + 0.42, TA, plaster)):
    SURF.append(flat_to("WALLS", "wc_n", [P(TX0, y0_, TZ0), P(TX1, y0_, TZ0), P(TX1, y1_, TZ0), P(TX0, y1_, TZ0)], m, P(27, 1, -60)))
SURF.append(flat_to("WALLS", "wc_s", [P(TX0, G, TZ1), P(TX1, G, TZ1), P(TX1, TB, TZ1), P(TX0, TB, TZ1)], plaster, P(27, 1, 60)))
SURF.append(flat_to("ROOF", "wc_roof", [P(TX0 + 0.1, TA - 0.05, TZ0), P(TX1, TA - 0.05, TZ0), P(TX1, TB - 0.05, TZ1), P(TX0 + 0.1, TB - 0.05, TZ1)], grey_sheet, P(27, 40, 24)))
sheet_up(6, 6, lambda i, j: (TX0 + 0.24 + (TX1 - TX0 - 0.3) * i, TA - 0.05 + (TB - TA) * j + 0.1 * min(1, 5 * i, 5 * (1 - i), 5 * j, 5 * (1 - j)) * (1 + 0.3 * wave(i * 5, j * 4)) + 0.01, TZ0 + 0.05 + (TZ1 - TZ0 - 0.1) * j))
o = bx(0.3, 0.05, math.hypot(TZ1 - TZ0, TA - TB) + 0.12, 0, 0, 0, mat("coping_old", 0x6e6152), 0.01, cut=0.6)
o.matrix_world = Matrix.Translation(P(TX0 + 0.05, (TA + TB) / 2 + 0.02, (TZ0 + TZ1) / 2)) @ Matrix.Rotation(math.atan2(TA - TB, TZ1 - TZ0), 4, "X")
# навес из волнистого шифера над дверью, лавка под ним
for d_, up_ in ((0, 40), (-0.015, -40)):
    sheet_up(24, 1, lambda i, j: (TX0 - 1.05 * j, 1.86 + d_ + 0.2 - 0.26 * j + 0.018 * math.cos(i * 24 * math.pi), 23.95 + 1.75 * i), mat("slate_old", 0x3f4245), up=(0, up_, 0))
for z in (24.0, 25.65):
    pipe([(TX0 - 0.02, 1.5, z), (TX0 - 0.95, 1.78, z)], 0.018, rust, 5)
with place(25.45, G, 25.75, math.pi):
    for k in range(2):
        bx(0.95, 0.03, 0.13, 0, 0.44, -0.06 + k * 0.15, C.orange, 0.006, cut=0.5)
        bx(0.95, 0.12, 0.025, 0, 0.66 + k * 0.16, -0.16, C.orange, 0.006, cut=0.5)
    for x in (-0.38, 0.38):
        pipe([(x, 0, 0.12), (x, 0.43, 0.12), (x, 0.43, -0.12), (x, 0.88, -0.18)], 0.014, C.dark, 5)
        pipe([(x, 0, -0.14), (x, 0.43, -0.12)], 0.014, C.dark, 5)
    solid(1.0, 0.45)


def bar_gate(w, h):
    for x in (0.02, w - 0.02):
        bx(0.045, h, 0.04, x, h / 2, 0, rust, cut=0.6)
    for y in (0.06, h - 0.03):
        bx(w, 0.045, 0.04, w / 2, y, 0, rust, cut=0.6)
    for k in range(1, 6):
        bx(0.026, h - 0.08, 0.026, w * k / 6, h / 2, 0, rust, cut=0.6)


door("corner", (TX0 + 0.02, TZ0 - 0.04), (TX0 + 0.02, TZ0 - 0.98), 1.55, 100, bar_gate, y=G + 0.03, opened=True)
# то, что сложили у стены: укрытая куча, наружный блок, бочка под плёнкой на поддоне
with place(24.9, G, 27.2, 0.15):
    cloth, red_bag = mat("bag_white", 0xe4e2dc), mat("bag_red", 0xb8232b)
    heap = lambda h, rx, rz, s, m: sheet_up(16, 8, lambda i, j: (lambda a, q: (rx * q * math.cos(a) * (1 + 0.1 * math.sin(a * 5 + s)), h * math.cos(j * math.pi / 2) ** 0.45 * (1 + 0.05 * math.sin(a * 4 + s + j * 6)), rz * q * math.sin(a) * (1 + 0.08 * math.cos(a * 6 + s))))(i * 2 * math.pi, math.sin(j * math.pi / 2) ** 0.6), m)
    heap(0.8, 0.52, 0.6, 1.0, cloth)
    with place(0.12, 0.14, -0.1, 0.4):
        heap(0.72, 0.42, 0.46, 2.0, red_bag)
    solid(1.1, 1.2)
with place(24.95, G, 28.25, math.pi / 2):
    outdoor_unit()
    solid(0.85, 0.4)
with place(24.9, G, 29.4, -0.1):
    for k in range(5):
        bx(1.1, 0.025, 0.13, 0, 0.11, -0.4 + k * 0.2, C.oak, cut=0.6)
    film = mat("film", 0xb7bcc0)
    sheet_up(18, 8, lambda i, j: (lambda a, q: (0.52 * q * math.cos(a) * (1 + 0.07 * math.sin(a * 7)), 0.12 + 0.75 * math.cos(j * math.pi / 2) ** 0.6, 0.42 * q * math.sin(a) * (1 + 0.07 * math.cos(a * 6))))(i * 2 * math.pi, math.sin(j * math.pi / 2) ** 0.7), film)
    solid(1.1, 1.0)
solid_at(TX1 - 0.6, (TZ0 + TZ1) / 2, 1.2, TZ1 - TZ0, True)
solid_at((TX0 + TX1) / 2, TZ0 + 0.1, TX1 - TX0, 0.2, True)
solid_at((TX0 + TX1) / 2, TZ1 - 0.1, TX1 - TX0, 0.2, True)

# ---------- за забором ----------
fields(X_END + 0.2, 45, ZG, 32.8, G)
old = surf("old_house", 0xcfcbc2, "BARK")
slate = surf("roof_slate", 0x3f3c3a, "PAINT")
with place(34.5, 0, 0.5, -math.pi / 2):  # старый двухэтажный дом
    walls(-8.5, 8.5, -8, 0, G, 6.3, old, FAR)
    hip_roof(-8.5, 8.5, -8, 0, 6.0, 2.2, slate, 0.5, 0.6, 0.45, hang=False, seed=17, far=FAR)
    for f_ in (0.75, 3.75):
        for k in range(6):
            with place(-7.0 + k * 2.8, f_, 0):
                lit_window(1.25, 1.4, (k * 7 + int(f_)) % 3 != 0, rows=1)
    chimney(-4, 7.2, -4, 1.0, True)
far_home(38, 24, 11, 8, 3.0, 2.3, surf("house_far", 0xc7b49a, "BARK"), slate, -math.pi / 2, (1, 0, 1), G, FAR, 21)
for k in range(9):  # полосатая труба котельной
    cyl(43.0, 13.0, G + 2.2 * k, G + 2.2 * (k + 1), 0.55 - 0.02 * k, mat("stack_yellow", 0xd9a634) if k % 2 else mat("stack_white", 0xdedad0), 0.53 - 0.02 * k, 10)
p = P(43.0, G + 19.9, 13.0)
WALK["spots"].append({"kind": "smoke", "x": p.x, "y": p.z, "z": -p.y, "yaw": 0.0})
with place(11.0, G, 37.5):  # зелёная вышка за стеной
    for a in (-0.9, 0.9):
        for b in (-0.9, 0.9):
            pipe([(a * 1.2, 0, b * 1.2), (a, 5.6, b)], 0.06, C.dark, 5)
    bx(2.2, 1.6, 2.2, 0, 6.4, 0, mat("tower_green", 0x2f6b52), 0.02, cut=1)
    bx(2.24, 0.6, 2.24, 0, 6.75, 0, unlit, cut=0)
    bx(2.9, 0.12, 2.9, 0, 7.3, 0, tin, cut=1)
    bx(2.8, 0.12, 2.8, 0, 7.42, 0, lump, 0.04, cut=1)
for x, z, h, s in ((33.5, 11.5, 8.5, 91), (32.8, 17.8, 7.5, 92), (32.5, -9.6, 8.0, 93), (-12.0, 35.0, 8.0, 94), (22.0, 36.0, 9.0, 95)):
    bare(x, z, h, s)
for x, z, h, s in ((23.6, -18.4, 6.4, 96),):
    bare(x, z, h, s, True)
    solid_at(x, z, 0.4, 0.4)

# ---------- свет ----------
for x, z in ((17.6, 21.9), (-14.3, 25.6), (23.0, -14.6)):
    park_lamp(x, z)
for u, pw in ((2.95, 420), (13.6, 320)):  # прожекторы над стоянкой
    with E.on(u, EAVE - G - 0.28):
        bx(0.32, 0.2, 0.1, 0, 0, 0.34, iron, 0.015, cut=0)
        bx(0.26, 0.14, 0.01, 0, -0.005, 0.395, lamp_lit, cut=0)
        pipe([(0, 0.05, 0), (0, 0.05, 0.3)], 0.02, iron, 5)
    light("SPOT", "parking_flood", E.at(u, EAVE - G - 0.3, 0.45), pw, 0xffe3ba, E.at(u + 1, 0, 11), spot_size=2.2, spot_blend=1, shadow_soft_size=0.08)
    q_ = E.xyz(u, EAVE - G - 0.29, 0.42)
    WALK["spots"].append({"kind": "lamp", "x": q_[0], "y": q_[1], "z": q_[2], "yaw": 0.0})
light("POINT", "gate_lamp", P(18.4, 3.6, -15.0), 80, 0xffcf96, shadow_soft_size=0.25)
light("SUN", "dusk", P(-20, 30, -10), 0.7, 0x9db8e8, P(-10, 0, 5), angle=0.6)
finish("back", 2048, 1.28, world=(0.115, 0.15, 0.235), rays=0.8, split=lambda p: p.y < -19.8, tints=TINTS)
