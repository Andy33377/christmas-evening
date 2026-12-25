"""
Нулевой этаж под столовой и коридором: площадка у лестницы, главный коридор, комната младшей группы, молодёжный зал с прихожей.
Запуск: npm run rooms:build -- cellar (--quick, --check). Фото 28–32, 34–37, 48.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rooms_kit import *  # noqa: E402,F403

white = surf("wall_white", 0xf4f3ef, "PAINT")
ceil = surf("ceil_white", 0xf4f3ef, "PAINT")
bark = surf("wall_bark", 0xf2f1ec, "BARK")
marble = surf("tile_marble", 0xf1f1ef, "TILE30")
marble_w = surf("tile_marble_wall", 0xeef0f3, "WTILE")
ochre_w = surf("tile_ochre_wall", 0xc9a777, "WTILE")
beige = surf("tile_beige", 0xd9bfae, "WTILE")
sand = surf("tile_sand", 0xd9ab5e, "TILE33")
concrete = surf("tile_long", 0xc9c7c2, "TILE60")
blackt = surf("tile_black", 0x1d1e20, "TILE60")
F0, HB = -2.7, 2.3
TILE = 1.35
cap = mat("cap_white", 0xf4f3ee)
ALL = ("cellar", "classes", "ground")

# ---------- главный коридор и площадка у лестницы ----------
M = Room("Коридор внизу", -1.0, 5.75, 7.9, 9.4, F0, HB, ALL)
B = Room("Площадка внизу", 5.9, 8.2, 7.6, 9.9, F0, HB, ALL)
# арка между ними — во всю ширину коридора, углы скруглены
opening(M.E, 8.0, 9.32, 2.12, 5.9, bark, marble, B.W, door=True)
for side, q in ((M.E, 0), (B.W, 0)):
    for u0, u1 in ((8.0, 8.42), (9.32, 8.90)):
        c = [(u0, 2.12)] + [(u1 + (u0 - u1) * math.cos(a), 1.7 + 0.42 * math.sin(a)) for a in (math.pi / 2 * k / 8 for k in range(9))]
        SURF.append(flat_to("WALLS", "spandrel", [side.at(u, y, q) for u, y in c], bark, side.room.mid))
for u0, u1 in ((8.0, 8.42), (9.32, 8.90)):
    pts = [(u1 + (u0 - u1) * math.cos(a), 1.7 + 0.42 * math.sin(a)) for a in (math.pi / 2 * k / 8 for k in range(9))]
    soffit(M.E, pts, 0, -0.15, bark, M.E.at(8.66, 1.2, -0.07))
B.S.holes.append((5.9, 7.02, 0, HB))  # нижний марш лестницы
SIX = (4.4, 5.28)
R6 = Room("Младшая группа", 2.0, 5.5, 9.55, 14.3, F0, HB, ("cellar",))
opening(M.S, *SIX, 2.08, 9.55, white, sand, R6.N)
OC = (0.2, 1.45)  # проём в охристый коридор
M.N.holes.append((*OC, 0, 2.06))
V = Room("Прихожая молодёжного зала", -3.6, -1.15, 7.9, 9.4, F0, HB, ("cellar", "classes"))
opening(V.E, 8.2, 9.05, 2.06, -1.0, white, marble, M.W)
YF = -3.15
Y = Room("Молодёжный зал", -13.5, -4.5, 7.9, 13.9, YF, 2.62, ("cellar",))
Y.E.holes.append((7.9, 9.4, 0, 2.62))
V.W.holes.append((7.9, 9.4, 0, HB))

B.finish(marble, ceil, [(TILE, marble_w), (HB, bark)], bands_of={"E": [(HB, marble_w)]})
M.finish(marble, ceil, [(TILE, marble_w), (HB, bark)])
R6.finish(sand, ceil, [(0.92, beige), (HB, white)], bands_of={"S": [(HB, beige)]})
V.finish(concrete, ceil, [(HB, bark)])
Y.finish(None, ceil, [(2.62, bark)], (0.08, mat("skirt_grey", 0xb9b7b1)))
for s in (M.N, M.S, B.N, B.W):
    trim(s, TILE - 0.012, TILE + 0.012, 0.012, cap)

# площадка: радиатор, швабры, железная дверь под маршем
def white_leaf(w, h, s):
    bx(w, h, 0.04, w / 2, h / 2 + 0.006, 0, C.plastic, 0.004)
    for f_ in (-1, 1):
        bx(0.09, 0.09, 0.02, w - 0.08, 1.0, f_ * 0.03, C.dark, cut=0)
        bx(0.03, 0.3, 0.012, w - 0.05, 1.5, f_ * 0.026, C.grey, cut=0)
        for k in range(6):
            bx(0.012, 0.09, 0.006, 0.2 + k * 0.03, 0.18, f_ * 0.022, C.grey, cut=0)


frame(B.S, 7.24, 7.96, 1.86, C.white, 0.05, 0.02)
closet(B.S, 7.6, white_leaf, "stairs", store(3), 0.7, 1.82, (1.0, 0.86, 1.9), wall=white, floor=concrete, ceil_=ceil, gap=0.1, turn_=100, flip=True)
with B.E.on(8.35):
    radiator(0.62, 1.3, y=0.45, ribs=0)
with B.N.on(6.9):
    pipe([(-0.35, 0.02, 0.35), (-0.3, 1.25, 0.06)], 0.012, C.blue, 5)
    cyl(-0.35, 0.35, 0.0, 0.0 + 0.3, 0.06, mat("broom", 0xc9a43a), 0.02, 9)
    pipe([(0.0, 0.05, 0.42), (0.05, 1.35, 0.07)], 0.012, C.grey, 5)
    bx(0.34, 0.05, 0.12, 0.0, 0.04, 0.42, mat("mop", 0x8d97b0), 0.02)
    bx(0.12, 1.0, 0.05, -0.05, 0.86, 0.06, mat("rag", 0xb79f7a), 0.02)
with place(7.75, F0, 7.9):
    cyl(0, 0, 0, 0.32, 0.12, C.black, 0.15, 14)
    solid(0.3, 0.3)
lamp(B, 7.0, 8.6, 22, 0.17)
switch(B.W, 9.5, "Площадка внизу", "Лестница")
WALK["spots"].append({"kind": "broom", "x": 6.9, "y": F0, "z": 8.2, "yaw": 0.0})

# коридор: дверь «6», картины, фанера, свет
frame(M.S, *SIX, 2.08, door_wood)


def pine_door(w, h):
    """Тёмная сосновая дверь с волнистыми филёнками."""
    panel_door(w, h, door_wood, mat("wood_door_in", 0x55250f), rows=((0.05, 0.3, 2), (0.32, 0.38, 1), (0.4, 0.53, 1), (0.56, 0.93, 2)))


def six(w, h):
    pine_door(w, h)
    for s, yaw in ((-1, math.pi),):
        with place(w / 2, 0, s * 0.037, yaw):
            words("6", 0.13, C.steel, 0, 1.93, 0.002)
            for n, x, y, w_, t in (("group36", 0.0, 1.38, 0.36, 0), ("mit0", 0.2, 1.62, 0.17, -0.3), ("mit1", -0.24, 1.2, 0.17, 0.5), ("mit2", 0.24, 1.18, 0.15, 0.1), ("mit3", 0.2, 0.86, 0.17, -0.2), ("mit4", -0.17, 0.5, 0.15, 0.4), ("mit1", 0.02, 1.08, 0.15, 1.2), ("mit0", -0.2, 0.86, 0.15, 0.9),
                                   ("mit4", 0.17, 0.52, 0.14, -0.5), ("snowflake", -0.2, 1.74, 0.1, 0), ("snowflake", 0.03, 0.88, 0.08, 0.3), ("snowflake", 0.27, 1.0, 0.08, 0.2)):
                with place(x, y, 0.004 + rng.random() * 0.003):
                    art(n, w_, turn=t)


door("six", (SIX[0] + 0.01, 9.44), (SIX[1] - 0.01, 9.44), 2.05, -96, six, y=F0)
switch(M.S, 4.2, "Коридор внизу")
with M.S.on(3.3, 1.72):
    canvas("teal0", 0.5, 0.64)
with M.N.on(3.4, 1.72):
    canvas("teal1", 0.42, 0.56)
with M.N.on(-0.45, 1.72):
    canvas("teal2", 0.42, 0.56)
# к празднику: гирлянды под потолком, доска объявлений, картины
for s_, u0, u1 in ((M.N, 1.7, 5.6), (M.S, -0.8, 3.4)):
    bow_garland(s_, u0, u1, 2.14, 0.1, 0.05, 46, 0.04, 0.15)
with M.N.on(2.35, 1.7):
    corkboard(1.0, 0.72, C.oak)
    for x_, y_, n_, w_ in ((-0.31, 0.05, "schedule", 0.3), (0.03, 0.03, "notice", 0.25), (0.33, 0.06, "calendar", 0.26)):
        with place(x_, y_, 0.026):
            art(n_, w_)
with M.S.on(1.1, 1.72):
    canvas("worlds", 0.46, None, 0.02, C.oak, 0.022)
with M.S.on(2.0, 1.72):
    canvas("journey", 0.86, None, 0.02, C.oak, 0.022)
with B.N.on(7.0, 1.72):
    canvas("landing", 0.62, None, 0.02, C.oak, 0.022)
bow_garland(B.N, 6.1, 8.0, 2.14, 0.12, 0.05, 46, 0.04, 0.15)
with place(4.75, F0, 8.03, 0):  # фанерный щит у стены
    v = [(-0.75, 0), (0.75, 0), (0.75, 0.5), (0.5, 0.62), (0.32, 0.95), (0.1, 1.02), (-0.12, 0.92), (-0.4, 0.66), (-0.75, 0.6)]
    put(recalc(add("DECOR", "ply", [P(x, y, z + (1.02 - y) * 0.16) for z in (0, 0.02) for x, y in v], [tuple(range(9)), tuple(range(17, 8, -1))] + [(k, k + 9, (k + 1) % 9 + 9, (k + 1) % 9) for k in range(9)], mat("plywood", 0xd8bd92))))
    bx(0.7, 0.05, 0.03, 0.05, 0.42, 0.13, C.dark)
    for x in (-0.25, 0.35):
        bx(0.04, 0.44, 0.03, x, 0.36, 0.145, C.dark)
    solid(1.5, 0.3, 0, 0.12)
lamp(M, 3.4, 8.65, 22, 0.12)
lamp(M, 0.3, 8.65, 20, 0.12)
socket(M.N, 5.4, 1.1, 1)
door("youth", (-0.97, 9.04), (-0.97, 8.21), 2.03, -94, pine_door, y=F0)
frame(V.E, 8.2, 9.05, 2.06, C.white, 0.09)

# ---------- младшая группа ----------
window(R6.S, 3.25, 4.15, 1.0, 1.95, 0.24, beige, sill=C.white)
with R6.S.on(3.7, 1.42, -0.17):
    for x, y in ((-0.28, -0.25), (0.24, -0.22), (0.3, 0.05)):
        with place(x, y, 0):
            art("ginger", 0.13)
with R6.S.on(3.78):
    radiator(0.62, 0.56, y=0.16, ribs=8)


def kid_chair():
    m = mat("kid_wood", 0x7a4526)
    bx(0.3, 0.03, 0.29, 0, 0.29, 0, m, 0.012, cut=0)
    for x in (-0.13, 0.13):
        pipe([(x, 0, 0.12), (x, 0.42, 0.12)], 0.017, m, 5)
        pipe([(x, 0, -0.13), (x, 0.56, -0.15)], 0.017, m, 5)
        pipe([(x, 0.42, 0.12), (x, 0.42, -0.14)], 0.015, m, 5)
    bx(0.24, 0.17, 0.022, 0, 0.5, -0.15, m, 0.03, cut=0)
    solid(0.34, 0.34)


for k in range(3):
    with place(5.2 - k * 0.4, F0, 13.9, math.pi):
        stack(9, kid_chair, 0.115)
for x, z, a in ((4.95, 12.9, -1.4), (2.5, 12.0, 1.6)):
    with place(x, F0, z, a):
        seat("kid", kid_chair)
with place(2.42, F0, 13.8):  # синий стол вверх ножками на таком же
    m = mat("blue_plastic", 0x1f7fe0)
    disc_y(0, 0.44, 0, 0.26, 0.03, m, 20)
    disc_y(0, 0.475, 0, 0.26, 0.03, m, 20)
    for a in (0.78, 2.35, 3.93, 5.5):
        pipe([(0.17 * math.cos(a), 0.44, 0.17 * math.sin(a)), (0.21 * math.cos(a), 0, 0.21 * math.sin(a))], 0.022, m, 6)
        pipe([(0.17 * math.cos(a), 0.5, 0.17 * math.sin(a)), (0.2 * math.cos(a), 0.86, 0.2 * math.sin(a))], 0.022, m, 6)
    solid(0.5, 0.5)
# ворсистый ковёр
rug = [mat(f"rug{k}", c) for k, c in enumerate((0x6f6257, 0x85776a, 0x5c5047, 0x978a7b))]
bx(2.2, 0.03, 2.5, 3.6, F0 + 0.017, 12.35, rug[0], 0.01, cut=0.25)
v, f = [], []
for k in range(5200):
    x, z = rng.uniform(2.5, 4.7), rng.uniform(11.1, 13.6)
    a, ln = rng.uniform(0, 6.28), rng.uniform(0.035, 0.07)
    n = len(v)
    dx, dz = math.cos(a), math.sin(a)
    v += [P(x - dz * 0.007, F0 + 0.03, z + dx * 0.007), P(x + dz * 0.007, F0 + 0.03, z - dx * 0.007), P(x + dx * ln, F0 + 0.03 + rng.uniform(0.02, 0.045), z + dz * ln)]
    f.append((n, n + 1, n + 2))
put(add("DECOR", "rug", v, f, rug[1]))
with R6.W.on(12.75):  # масляный обогреватель
    for k in range(9):
        bx(0.022, 0.5, 0.14, -0.2 + k * 0.04, 0.36, 0.2, C.dark, 0.008, cut=0)
    bx(0.1, 0.5, 0.16, 0.21, 0.36, 0.2, C.grey, 0.01, cut=0)
    solid(0.5, 0.25, 0, 0.2)
# стол с полками, телевизор, стол со стулом у двери
with R6.W.on(10.5):
    bx(1.0, 0.03, 0.55, 0, 0.72, 0.29, C.cherry, 0.004)
    bx(0.4, 0.7, 0.5, -0.29, 0.35, 0.27, C.cherry, 0.003)
    bx(0.03, 0.7, 0.5, 0.48, 0.35, 0.27, C.cherry)
    for x in (-0.49, 0.0, 0.49):
        bx(0.025, 0.95, 0.28, x, 1.21, 0.15, C.cherry)
    for y in (0.98, 1.2, 1.68):
        bx(0.96, 0.022, 0.28, 0, y, 0.15, C.cherry)
    for x in (-0.25, 0.25):
        bx(0.46, 0.44, 0.018, x, 1.44, 0.3, C.beech, 0.004)
        with place(x, 1.44, 0.312):
            art("snowflake", 0.1)
    boxes(0.2, 0.28, [(0.24, 0.06, 0.2, 0x8f98a0, 0), (0.24, 0.06, 0.2, 0xa6adb4, 0), (0.24, 0.06, 0.2, 0x8f98a0, 0)], 0.735)
    solid(1.0, 0.58, 0, 0.29, True)
with R6.N.on(3.2, 1.42):
    tv(1.05, 0.62)
    for k, (x, y) in enumerate(((-0.68, 0.3), (-0.7, 0.02), (-0.66, -0.28), (-0.42, -0.46), (-0.12, -0.48), (0.2, -0.5), (0.5, -0.46), (0.68, -0.2), (0.2, 0.56))):
        with place(x, y, 0.004):
            art("ginger", 0.17, turn=0.2 * math.sin(k * 2))
with place(3.35, F0, 10.35):
    table(1.15, 0.62, C.orange, C.black)
    with place(-0.35, 0.75, 0):
        cyl(0, 0, 0, 0.26, 0.1, C.grey, 0.13, 14)
        cyl(0, 0, 0.2, 0.3, 0.135, C.black, 0.125, 14)
office = lambda: chair(mat("seat_grey", 0x56605f), C.black, w=0.46)
with place(4.55, F0, 10.75, -0.7):
    seat("office", office)
with R6.W.on(11.75, 1.3):
    for n, x, y, w in (("sun", 0, 0.02, 0.17), ("worlds", -0.2, 0.17, 0.16), ("worlds", 0.2, 0.17, 0.16), ("worlds", -0.2, -0.14, 0.16), ("worlds", 0.2, -0.14, 0.16), ("butterfly", -0.55, 0.0, 0.09), ("butterfly", -0.62, -0.16, 0.09)):
        with place(x, y, 0.004):
            art(n, w)
with R6.E.on(11.2, 1.15):
    with place(0, 0, 0.004):
        art("rules", 0.36)
with R6.W.on(12.75, 1.25):
    for x in (-0.16, 0.16):
        with place(x, 0, 0.004):
            art("rules", 0.28)
flags = (0xe3cf8a, 0x5fa79a, 0x7e6aa8, 0xe6a3b6)
bunting((2.02, F0 + 2.05, 11.4), (3.75, F0 + 2.0, 13.9), 11, flags)
bunting((3.75, F0 + 2.0, 13.9), (5.48, F0 + 2.05, 11.6), 11, flags)
for a, b in (((2.03, 10.0), (2.03, 14.2)), ((5.47, 10.0), (5.47, 14.2))):
    pts = [(a[0] + 0.02 * (1 if a[0] < 3 else -1), F0 + 2.16 - 0.1 * abs(math.sin(k * 0.9)), a[1] + (b[1] - a[1]) * k / 28) for k in range(29)]
    pipe(pts, 0.003, C.white, 3)
    BULBS.extend(P(*p) for p in pts[::1])
for x, z in ((2.9, 11.0), (4.5, 11.0), (2.9, 13.2), (4.5, 13.2)):
    lamp(R6, x, z, 11, 0.09)
disc_y(3.7, F0 + HB - 0.012, 12.2, 0.12, 0.012, C.white)
switch(R6.N, 4.2, "Младшая группа")

# ---------- прихожая молодёжного зала ----------
slat = mat("slat_white", 0xeceae5)
for y in (0.42, 0.72, 1.02, 1.32, 1.62, 1.86):
    V.N.slab(-2.6, -1.3, y, y + 0.13, 0.02, 0.05, slat, 0.003)
for u in (-2.5, -1.95, -1.4):
    V.N.slab(u - 0.03, u + 0.03, 0.4, 2.0, 0, 0.02, slat)
for k in range(7):
    x, y, z = V.N.xyz(-2.5 + k * 0.18, 1.9, 0.05)
    pipe([(x, y, z), (x, y + 0.03, z + 0.05), (x, y - 0.06, z + 0.06), (x, y - 0.08, z + 0.02)], 0.006, C.steel, 5)
with place(-1.45, F0, 8.12):
    bx(0.4, 0.5, 0.28, 0, 0.26, 0, C.black, 0.02)
    bx(0.42, 0.04, 0.3, 0, 0.52, 0, C.grey, 0.01)
    solid(0.42, 0.32)
frame(V.S, -3.0, -2.1, 2.05, mat("steel_3d332f", 0x3d332f), 0.05)
closet(V.S, -2.55, lambda w, h, s: steel_door(w, h, 0x3d332f, trim=False), "shield", tech, 0.86, 2.02, (2.0, 1.3, 2.3), wall=white, floor=concrete, ceil_=ceil, turn_=104)


def rails(side, u0, u1, y0=0.62, dy0=0.0, dy1=0.0):
    """Белые доски-поручни вдоль стены; dy — наклон у ступеней."""
    for y in (y0, y0 + 0.22):
        a, b = side.xyz(u0, y + dy0, 0.045), side.xyz(u1, y + dy1, 0.045)
        o = [P(a[0], a[1] + s, a[2]) for s in (0, 0.12)] + [P(b[0], b[1] + s, b[2]) for s in (0, 0.12)]
        q = side.at(0, 0, 0.03) - side.at(0, 0, 0)
        put(recalc(add("DECOR", "rail_board", o + [p + q for p in o], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (1, 5, 7, 3), (0, 2, 6, 4)], slat)))
    n = max(1, round(abs(u1 - u0) / 1.1))
    for k in range(n + 1):
        t = k / n
        u, dy = u0 + (u1 - u0) * t, dy0 + (dy1 - dy0) * t
        side.slab(u - 0.03, u + 0.03, y0 + dy - 0.02, y0 + dy + 0.36, 0, 0.045, slat, cut=0)


rails(V.N, -3.55, -2.7)
rails(V.S, -1.95, -1.2)
rails(V.S, -3.58, -3.08)
panel(V, -2.4, 8.65, 16, 0.26)
switch(V.E, 8.1, "Прихожая молодёжного зала", "Коридор внизу")
# три ступени вниз
black_edge = mat("nosing", 0x15161a)
flight("x", 7.9, 9.4, -3.6, -4.5, F0, 3, (YF - F0) / 3, concrete, nosing=black_edge)
zone(-5.0, -3.1, 7.9, 9.4, YF, F0 + HB - YF, F0, "steps")
for z in (7.9, 9.4):
    at = lambda u, y, z=z: P(u, y, z)
    cut_poly(at, [(-4.5, YF), (-3.6, YF), (-3.6, F0 + HB), (-4.5, F0 + HB)], [], bark, P(-4, -2, 8.65))
SURF.append(flat_to("ROOF", "steps_ceiling", [P(-4.5, F0 + HB, 7.9), P(-3.6, F0 + HB, 7.9), P(-3.6, F0 + HB, 9.4), P(-4.5, F0 + HB, 9.4)], ceil, P(-4, -2, 8.65)))
SURF.append(flat_to("WALLS", "steps_lintel", [P(-4.5, F0 + HB, 7.9), P(-4.5, YF + 2.62, 7.9), P(-4.5, YF + 2.62, 9.4), P(-4.5, F0 + HB, 9.4)], bark, P(-8, -2, 8.65)))
rails(Side(V, "N"), -4.5, -3.55, 0.62, YF - F0, 0)
rails(Side(V, "S"), -4.5, -3.55, 0.62, YF - F0, 0)

# ---------- молодёжный зал ----------
# пол: серые плиты, у кухни — чёрное поле
KX = -7.6
for x0, x1, z0, z1, m in ((-13.5, KX, 7.9, 13.9, concrete), (KX, -4.5, 7.9, 10.3, concrete), (KX, -4.5, 10.3, 13.9, blackt)):
    SURF.append(flat_to("FLOOR", "floor", [P(x0, YF, z0), P(x1, YF, z0), P(x1, YF, z1), P(x0, YF, z1)], m, Y.mid))
for k in range(12):  # реечная стена со сценой
    Y.W.slab(7.95, 13.85, 0.12 + k * 0.205, 0.12 + k * 0.205 + 0.14, 0.03, 0.06, slat, 0.003, cut=0.9)
for u in (8.3, 9.8, 11.3, 12.8):
    Y.W.slab(u - 0.03, u + 0.03, 0.05, 2.5, 0, 0.03, slat)
with Y.W.on(10.6, 1.75, 0.06):
    tv(1.45, 0.82)
    with place(0, 0.008, 0.079):
        screen("youth", 1.4, 0.77)
for u in (8.35, 13.3):
    with Y.W.on(u, 1.95, 0.06):
        bx(0.36, 0.62, 0.34, 0, 0, 0.2, C.black, 0.02)
        disc(0, -0.1, 0.371, 0.13, 0.004, C.dark, 18)
        disc(0, 0.17, 0.371, 0.06, 0.004, C.dark, 14)
with place(-12.45, YF, 9.0, math.pi / 2):  # стол ведущего
    bx(1.2, 0.03, 0.6, 0, 0.75, 0, C.beech, 0.004)
    bx(1.12, 0.5, 0.02, 0, 0.48, 0.24, C.beech)
    for x in (-0.58, 0.58):
        bx(0.025, 0.74, 0.56, x, 0.37, 0, C.beech)
    bx(0.26, 0.14, 0.32, -0.3, 0.84, -0.05, C.black, 0.01)
    boxes(0.1, 0, [(0.3, 0.12, 0.24, 0xb68a5a, 0)], 0.766)
    solid(1.2, 0.62)
with place(-12.95, YF, 9.0, math.pi / 2):
    seat("office", office)
with place(-9.4, YF, 8.42, 0):
    sofa(2.1, C.black, seats=3, frame_white=True)
with place(-8.8, YF, 13.36, math.pi):
    sofa(2.1, C.black, seats=3, frame_white=True)
for i in range(4):
    for j in range(4):
        with place(-10.7 + j * 0.86, YF, 9.75 + i * 0.62, -math.pi / 2 + rng.uniform(-0.08, 0.08)):
            seat("office", office)
for x, z, n in ((-13.0, 13.35, 5), (-12.4, 13.4, 4)):
    with place(x, YF, z, math.pi):
        stack(n, office, 0.09)
frame(Y.S, -11.33, -10.47, 2.06, C.plastic, 0.06)
# молодёжный зал: картины, гирлянды вдоль стен, растение в углу
for u, n_ in ((-6.3, "teal0"), (-5.75, "teal1"), (-5.2, "teal2")):
    with Y.S.on(u, 1.72):
        canvas(n_, 0.44, 0.58)
with Y.N.on(-7.0, 1.75):
    canvas("journey", 1.3, None, 0.02, C.oak, 0.024)
with Y.N.on(-11.4, 1.75):
    canvas("ourclass", 0.5, None, 0.02, C.oak, 0.022)
for s_, u0, u1 in ((Y.N, -13.2, -5.6), (Y.S, -9.8, -4.8)):
    bow_garland(s_, u0, u1, 2.44, 0.12, 0.05, 40, 0.045, 0.16)
with V.S.on(-1.55, 1.75):
    canvas("welcome", 0.42, None, 0.02, C.oak, 0.022)


def chair_store(r, k):
    with r.at(-11.5, 14.95, math.pi):
        stack(6, office, 0.09)
    with r.at(-10.85, 15.0, math.pi + 0.1):
        stack(4, office, 0.09)
    with r.E.on(14.75):
        shelves(0.9, 1.9, 0.34, 4, C.greyoak)
        for y, c, x in ((0.0, 0xb68a5a, -0.2), (0.0, 0x5c7f9a, 0.2), (0.475, 0xd9d6cc, 0.0), (0.95, 0xb3342c, -0.15), (1.425, 0x6b8f5a, 0.12)):
            boxes(x, 0.18, [(0.32, 0.24, 0.26, c, 0)], y + 0.004)
    lamp(r, -10.9, 14.7, 16, 0.12)


closet(Y.S, -10.9, lambda w, h, s: pvc_door(w, h), "chairs", chair_store, 0.84, 2.04, (2.3, 1.45, 2.4), wall=white, floor=concrete, ceil_=ceil, turn_=100)
# кухонный угол
Y.E.slab(10.5, 13.85, 0.0, 0.86, 0, 0.55, mat("kitchen_grey", 0x5f646a), 0.004)
for k in range(5):
    Y.E.slab(10.53 + k * 0.665, 10.53 + k * 0.665 + 0.64, 0.1, 0.82, 0.55, 0.568, mat("kitchen_front", 0x70767c), 0.003)
    Y.E.slab(10.7 + k * 0.665, 10.98 + k * 0.665, 0.74, 0.755, 0.568, 0.59, C.steel, cut=0)
Y.E.slab(10.48, 13.88, 0.86, 0.9, 0, 0.6, mat("counter_light", 0xc9c5bd), 0.006)
Y.E.slab(10.5, 13.88, 0.92, 1.5, 0, 0.012, mat("glass_black", 0x101114))
for y in (0.9, 1.52):
    Y.E.slab(10.36, 13.88, y if y > 1 else 1.5, (y if y > 1 else 1.5) + 0.05, 0, 0.05, slat)
Y.E.slab(10.36, 10.44, 0, 1.55, 0, 0.06, slat)
with Y.E.on(12.2):
    solid(3.4, 0.62, 0, 0.3)
with Y.E.on(12.6, 0.9):
    for x in (-0.6, -0.15):
        cyl(x, 0.3, 0, 0.34, 0.12, C.chrome, sides=18)
        cyl(x, 0.3, 0.34, 0.4, 0.12, C.chrome, 0.03, 18)
        bx(0.03, 0.03, 0.08, x, 0.07, 0.45, C.black, cut=0)
    pipe([(0.45, 0, 0.12), (0.45, 0.26, 0.12), (0.45, 0.3, 0.2), (0.45, 0.22, 0.28)], 0.012, C.chrome, 6)
with Y.E.on(11.7, 1.88):
    with place(0, 0, 0.03):
        disc(0, 0, -0.03, 0.15, 0.028, C.steel, 24)
        art("clock2", 0.28)
with place(-5.4, YF, 9.95):  # белый стол у ступеней
    table(1.5, 0.6, C.white, C.white, leg=0.05)
rails(Y.N, -13.0, -10.7)
rails(Y.N, -8.2, -4.55)
rails(Y.S, -7.5, -5.2)
for s, a, b in ((Y.N, -13.5, -4.5), (Y.S, -13.5, -4.5)):  # короб под проводами
    s.slab(a, b, 2.42, 2.54, 0, 0.09, slat)
for i, x in enumerate((-12.2, -10.2, -8.2, -6.0)):
    for z in (9.4, 12.2):
        panel(Y, x, z, 26 if x < -7 else 20, 0.42)
for i, (a, b) in enumerate((((-4.6, 2.3, 10.2), (-9.4, 2.32, 13.8)), ((-4.6, 2.3, 12.9), (-11.4, 2.34, 8.0)))):  # гирлянда из ламп
    pts = [(a[0] + (b[0] - a[0]) * t, YF + a[1] - 0.42 * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t) for t in (k / 24 for k in range(25))]
    pipe(pts, 0.007, C.black, 4)
    for p in pts[2::3]:
        cyl(p[0], p[2], p[1] - 0.08, p[1], 0.018, C.black, sides=8)
        bulb((p[0], p[1] - 0.115, p[2]), 0.032, mat("edison", 0xffd79a, emit=1.6))
        BULBS.append(P(p[0], p[1] - 0.115, p[2]))
switch(Y.E, 9.62, "Молодёжный зал")

finish("cellar", 2048, 1.0)
