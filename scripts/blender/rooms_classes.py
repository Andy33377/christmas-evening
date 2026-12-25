"""
Нулевой этаж под залом: охристый коридор, кабинет и два класса.
Запуск: npm run rooms:build -- classes (--quick, --check). Фото 33, 38–47, 51.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rooms_kit import *  # noqa: E402,F403

white = surf("wall_white", 0xf4f3ef, "PAINT")
ceil = surf("ceil_white", 0xf5f4f0, "PAINT")
bark = surf("wall_bark", 0xf4f3ee, "BARK")
gold = surf("soffit_ochre", 0xc79a52, "PAINT")
ochre = surf("tile_ochre", 0xe0bd86, "TILE33")
sand = surf("tile_sand", 0xd3a866, "TILE33")
ochre_w = surf("tile_ochre_wall", 0xcda873, "WTILE")
plate = surf("tile_white_wall", 0xf3f4f3, "WTILE")
lamin = surf("laminate", 0xc4b9aa, "LAMINATE")
boards = surf("boards", 0xb9ad9c, "BOARDS")
cap = mat("cap_white", 0xf4f3ee)
F0, F1, HB = -2.7, -3.04, 2.3
VIEW = ("classes", "cellar")
brown_door = mat("brown_flat", 0x5e3a26)
wood_kinds.add("brown_flat")
seat_grey = mat("seat_grey", 0x56605f)

# ---------- охристый коридор ----------
O = Room("Охристый коридор", 0.2, 1.45, -3.2, 7.9, F0, HB, VIEW)
O.S.holes.append((0.2, 1.45, 0, 2.06))
WALK["zones"].append({"x0": 0.2, "x1": 1.45, "z0": 7.2, "z1": 8.6, "y0": F0, "y1": F0, "c": F0 + 2.06})
OF = Room("Кабинет", -6.1, 0.05, -2.3, 0.35, F0, HB, ("classes",))
OFD = (-1.05, -0.2)
opening(O.W, *OFD, 2.06, 0.05, white, lamin, OF.E)
LB = Room("Площадка у классов", -0.3, 2.0, -6.2, -3.35, F1, 2.64, ("classes",))
opening(O.N, 0.38, 1.27, 2.1, -3.35, bark, ochre, LB.S)
for side, top in ((O.N, 2.1), (LB.S, 2.1 + F0 - F1)):
    spandrels(side, 0.38, 1.27, top, bark)
soffit(O.N, arch_points(0.38, 1.27, 2.1), 0, -0.15, bark, P(0.82, F0 + 1.2, -3.27))
O.finish(ochre, ceil, [(1.02, ochre_w), (HB, bark)])
LB.finish(ochre, ceil, [(1.3, ochre_w), (2.64, bark)])
for s in (O.W, O.E):
    trim(s, 1.005, 1.035, 0.012, cap)
# две ступени вниз с площадки
for k, (z1, y) in enumerate(((-3.62, F0), (-3.92, F0 - 0.17))):
    for pts, see in (([(-0.3, y, -3.35 if k == 0 else -3.62), (2.0, y, -3.35 if k == 0 else -3.62), (2.0, y, z1), (-0.3, y, z1)], P(1, 0, -3.6)), ([(-0.3, y, z1), (2.0, y, z1), (2.0, y - 0.17, z1), (-0.3, y - 0.17, z1)], P(1, y, -6))):
        SURF.append(flat_to("FLOOR", "step", [P(*q) for q in pts], ochre, see))
    step(-0.3, 2.0, z1, -3.35 if k == 0 else -3.62, y)
for q in WALK["zones"]:
    if q["x0"] == -0.3 and q["z0"] == -6.2:
        q["y1"] = F0


def flat_brown(side, u, id_, w=0.82, h=2.02, seed=1, turn_=168, flip=False, size=(1.15, 1.05, 2.25)):
    frame(side, u - w / 2, u + w / 2, h, brown_door, 0.045, 0.02)

    def leaf_(w_, h_, s):
        bx(w_, h_, 0.036, w_ / 2, h_ / 2 + 0.005, 0, brown_door, 0.003, cut=0.7)
        for f_ in (-1, 1):
            disc(w_ - 0.08, 1.0, f_ * 0.018, 0.03, f_ * 0.05, C.yellow, 14)
            disc(w_ - 0.08, 0.98, f_ * 0.018, 0.04, f_ * 0.006, C.yellow, 14)
    closet(side, u, leaf_, id_, store(seed), w - 0.02, h - 0.02, size, wall=white, floor=lamin, ceil_=ceil, turn_=turn_, flip=flip, q=0.022)


def eight(w, h, s):
    panel_door(w, h, door_wood, mat("wood_door_in", 0x55250f), rows=((0.05, 0.3, 2), (0.32, 0.38, 1), (0.4, 0.53, 1), (0.56, 0.93, 2)))
    with place(w / 2, 0, s * 0.036, 0 if s > 0 else math.pi):
        words("8", 0.1, C.yellow, 0, 1.94, 0.002)
        for k in range(5):
            with place(-0.12 + 0.05 * k, 1.66 + 0.03 * math.sin(k * 2), 0.002 + 0.001 * k, 0.0):
                art("butterfly", 0.12, turn=k * 1.1)


def study(r, k):
    """За дверью «8» — маленькая комната для занятий: стол, стулья, доска."""
    with r.at(2.95, 6.3):
        table(1.2, 0.7, C.beech, C.grey)
        for x, y, w, a in ((-0.3, 0.766, 0.2, 0.2), (0.25, 0.766, 0.2, -0.3)):
            bx(w, 0.02, 0.27, x, y, 0.05, mat("copybook", 0x5c7f9a), 0.003, yaw=a, cut=0)
    for x, z, a in ((2.65, 5.68, 0.0), (3.25, 5.68, 0.15), (2.95, 6.95, math.pi)):
        with place(x, F0, z, a):
            seat("study", lambda: chair(mat("seat_blue", 0x35587e), C.grey, w=0.42))
    with r.E.on(6.35, 1.45):
        whiteboard(1.4, 0.9)
        with place(0, 0, 0.0245):
            art("grapes", 0.7)
    with r.N.on(3.5):
        for y in shelves(0.9, 1.7, 0.3, 4, C.oak)[:-1]:
            books(-0.4, 0.4, y + 0.004, 0.06, 0.19, 0.24)
    with r.S.on(3.2):
        radiator(0.9, 0.5)
    panel(r, 2.95, 6.3, 34, 0.6)


flat_brown(O.W, 6.6, "store_a", seed=2)
flat_brown(O.W, 4.3, "store_b", seed=7)
frame(O.E, 6.0, 6.85, 2.05, door_wood)
closet(O.E, 6.42, eight, "eight", study, 0.84, 2.04, (2.3, 2.6, 2.3), wall=white, floor=lamin, ceil_=ceil, turn_=166, q=0.024, shift=-0.05)
for z in (3.4, 2.2, 1.0):
    with O.E.on(z, 1.68):
        canvas("ornament", 0.3, 0.86)
# охристый коридор к празднику: еловая гирлянда под потолком, картины и доска
for s_, u0, u1 in ((O.W, 0.7, 3.7), (O.W, 5.0, 5.95), (O.E, -2.6, 5.7)):
    bow_garland(s_, u0, u1, 2.14, 0.1, 0.05, 46, 0.04, 0.15)
for z, name_, w_ in ((-1.6, "worlds", 0.44), (-2.35, "sun", 0.36), (-0.4, "moldova", 0.46)):
    with O.E.on(z, 1.62):
        canvas(name_, w_, None, 0.02, C.oak, 0.022)
with O.W.on(2.2, 1.6):
    corkboard(1.1, 0.78, C.oak)
    for x_, y_, n_, w_ in ((-0.34, 0.06, "notice", 0.26), (0.0, 0.02, "schedule", 0.32), (0.35, 0.07, "poster", 0.25)):
        with place(x_, y_, 0.026):
            art(n_, w_)
with OF.N.on(-0.15, 1.58):
    canvas("moldova", 0.4, None, 0.02, C.oak, 0.022)
with OF.S.on(-1.7, 1.6):
    canvas("landing", 0.6, None, 0.02, C.oak, 0.022)
with OF.S.on(-2.6, 1.62):
    art("calendar", 0.36)
bow_garland(OF.S, -5.6, -0.5, 2.14, 0.1, 0.05, 40, 0.04, 0.15)
for z in (6.2, 2.6, -1.4):
    if z == 6.2:
        panel(O, 0.82, z, 20, 0.28)
    else:
        lamp(O, 0.82, z, 20, 0.15)
socket(O.W, 0.55, 1.2)
switch(O.E, 7.5, "Охристый коридор")
switch(O.E, -2.8, "Охристый коридор", "Площадка у классов")

# ---------- кабинет ----------


def pine_leaf(w, h):
    bx(w, h, 0.04, w / 2, h / 2 + 0.006, 0, C.beech, 0.003, cut=0.5)
    for k in range(5):
        for s in (-1, 1):
            bx(0.004, h - 0.02, 0.001, w * (k + 1) / 6, h / 2, s * 0.0205, mat("seam", 0x9a7448), cut=0)
    for s in (-1, 1):
        bx(0.04, 0.2, 0.01, w - 0.06, 1.0, s * 0.025, C.steel, cut=0)
        bx(0.12, 0.02, 0.02, w - 0.1, 1.03, s * 0.06, C.steel, cut=0)
    for k, c in enumerate((0x2a5fae, 0x1c1c1e, 0x2a2a2e)):  # наклейки
        bx(0.2, 0.035, 0.002, w * 0.45 + k * 0.06, 1.62 - k * 0.055, 0.0215, mat(f"sticker_{c:x}", c), cut=0)
        bx(0.13, 0.008, 0.001, w * 0.45 + k * 0.06, 1.62 - k * 0.055, 0.0232, C.white, cut=0)


frame(O.W, *OFD, 2.06, mat("frame_red", 0x4a1f16), 0.05, 0.02)
door("office", (0.215, OFD[0] + 0.01), (0.215, OFD[1] - 0.01), 2.04, 172, pine_leaf, y=F0)
OF.finish(lamin, ceil, [(1.0, boards), (HB, white)])
for s in (OF.N, OF.S, OF.W, OF.E):
    trim(s, 0.985, 1.025, 0.02, cap)
    trim(s, 0, 0.055, 0.016, cap)
# балка у входа
bx(0.35, 0.26, 2.63, -1.35, F0 + HB - 0.13, -0.975, C.white)
with OF.N.on(-0.75):  # высокий шкаф сбоку от двери
    bx(0.8, 2.0, 0.42, 0, 1.0, 0.22, C.oak, 0.003)
    boxes(0, 0.2, [(0.5, 0.1, 0.3, 0xd6dadb, 0)], 2.0)
    solid(0.8, 0.44, 0, 0.22, True)
with OF.N.on(-2.15):
    ys = shelves(1.15, 2.05, 0.36, 6, C.oak)
    bx(0.022, 2.05, 0.34, 0.0, 1.02, 0.18, C.oak)
    for r_, y in enumerate(ys[:-1]):
        for k in range(2):
            c = [0x6b6f74, 0xe9e9e8, 0xd78fa6, 0xd78fa6, 0xd9a6b4, 0x5a4a3a][r_] if k == 0 else [0x5c6065, 0x5c6065, 0xf1f1f0, 0xf1f1f0, 0xc98fa0, 0x3a4a5a][r_]
            if r_ == 5:
                books(-0.54 + k * 0.56, -0.08 + k * 0.6, y, 0.08, 0.2, 0.22, lying=0.5)
            else:
                bx(0.42, 0.22, 0.28, -0.28 + k * 0.56, y + 0.12, 0.2, mat(f"bin_{c:x}", c), 0.02, cut=0)
                bx(0.44, 0.03, 0.3, -0.28 + k * 0.56, y + 0.245, 0.2, mat(f"lid_{c:x}", min(0xffffff, c + 0x080808)), 0.008, cut=0)
                bx(0.1, 0.045, 0.006, -0.28 + k * 0.56, y + 0.14, 0.345, C.white, cut=0)
with OF.W.on(-0.45):  # дальний стеллаж с белыми коробками
    ys = shelves(1.3, 2.05, 0.34, 6, mat("shelf_grey", 0x8d8b87))
    bx(0.02, 2.05, 0.32, 0.0, 1.02, 0.17, mat("shelf_grey", 0x8d8b87))
    for r_, y in enumerate(ys[1:-1]):
        for k in (-1, 1):
            bx(0.36, 0.22, 0.26, k * 0.32, y + 0.115, 0.18, C.white, 0.012, cut=0)
            bx(0.08, 0.03, 0.006, k * 0.32, y + 0.17, 0.314, C.dark, cut=0)
# угловой стол с компьютером и принтером
light_top = mat("desk_light", 0xdcc9a4)
with OF.N.on(-4.0):
    bx(2.3, 0.03, 0.62, 0, 0.74, 0.32, light_top, 0.004)
    for x in (-1.05, 1.08):
        cyl(x, 0.55, 0, 0.73, 0.03, C.steel, sides=10)
        cyl(x, 0.1, 0, 0.73, 0.03, C.steel, sides=10)
    solid(2.3, 0.64, 0, 0.32)
    boxes(0.7, 0.3, [(0.55, 0.1, 0.36, 0xc4243f, 0)], 0.756)
    bx(0.48, 0.1, 0.3, 0.7, 0.9, 0.3, mat("cloth_beige", 0xb9ab8f), 0.05)
    bx(0.4, 0.09, 0.3, 0.05, 0.8, 0.28, mat("cloth_dark", 0x2a2f45), 0.04)
    boxes(1.0, 0.36, [(0.36, 0.3, 0.3, 0x4a3524, 0)], 0.02)
with place(-5.72, F0, -1.55, math.pi / 2):
    bx(1.3, 0.03, 0.6, 0, 0.74, 0, light_top, 0.004)
    bx(0.4, 0.7, 0.5, 0.42, 0.36, 0, light_top, 0.003)
    solid(1.3, 0.62)
    bx(0.46, 0.3, 0.03, -0.1, 1.05, -0.14, C.black, 0.006)
    bx(0.05, 0.16, 0.04, -0.1, 0.84, -0.16, C.black, cut=0)
    bx(0.2, 0.012, 0.16, -0.1, 0.762, -0.12, C.black, cut=0)
    with place(-0.1, 1.05, -0.1235):
        art("desktop", 0.42, 0.26)
    bx(0.4, 0.016, 0.13, -0.1, 0.765, 0.12, C.black, cut=0)
    bx(0.4, 0.2, 0.32, 0.42, 0.86, -0.08, C.plastic, 0.02)
    bx(0.3, 0.03, 0.2, 0.42, 0.97, 0.08, C.grey, 0.006, cut=0)
with place(-5.0, F0, -1.2, 0.9):
    seat("office", lambda: chair(mat("seat_brown", 0x4a1f1c), C.black, w=0.42))
with OF.N.on(-4.3, 1.35):
    for x, y, w_ in ((-0.55, 0.1, 0.6), (0.0, 0.32, 0.5)):
        bx(w_, 0.02, 0.24, x, y, 0.12, C.oak)
        bx(w_, 0.02, 0.24, x, y + 0.34, 0.12, C.oak)
        for s in (-1, 1):
            bx(0.02, 0.34, 0.24, x + s * (w_ / 2 - 0.01), y + 0.17, 0.12, C.oak)
        books(x - w_ / 2 + 0.03, x + w_ / 2 - 0.03, y + 0.01, 0.03, 0.17, 0.25, 0.8, 0)
with OF.N.on(-3.1, 1.5):
    canvas("field", 0.62)
with OF.S.on(-4.35, 1.55):
    corkboard(1.0, 0.75)
    with place(0.05, 0.02, 0.024):
        art("corkpapers", 0.84, 0.62)
with OF.S.on(-3.65, 1.35):
    disc(0, 0, 0.002, 0.2, 0.024, C.black, 26)
    with place(0, 0, 0.0285):
        art("darts", 0.4)
with OF.S.on(-2.7):
    radiator(1.0, 0.36, y=0.34, ribs=0)
for x, z, a in ((-4.6, -0.12, math.pi), (-5.2, 0.02, math.pi + 0.3)):
    with place(x, F0, z, a):
        seat("office", lambda: chair(mat("seat_brown", 0x4a1f1c), C.black, w=0.42))
with place(-5.35, F0 + 0.62, 0.05, math.pi):
    bx(0.46, 0.4, 0.12, 0, 0.1, 0.06, mat("coat", 0x8a6f58), 0.05)
with OF.W.on(-0.45, 2.16):
    disc(0, 0, 0.002, 0.07, 0.04, C.plastic, 16)
    disc(0, 0, 0.042, 0.03, 0.004, C.dark, 12)
panel(OF, -3.6, -0.95, 40, 0.62)
panel(OF, -0.9, -0.7, 16, 0.3)
switch(OF.E, 0.12, "Кабинет")

# ---------- площадка у классов ----------
A = Room("Класс 8–9 лет", -6.3, -0.7, -8.4, -3.9, F1, 2.75, ("classes",))
AD = (-5.75, -4.88)
opening(LB.W, *AD, 2.08, -0.7, white, sand, A.E)
T = Room("Класс 10–11 лет", -0.55, 6.3, -12.4, -6.4, F1, 2.75, ("classes",))
TD = (0.0, 0.88)
opening(LB.N, *TD, 2.08, -6.4, white, sand, T.S)
flat_brown(LB.E, -4.75, "store_c", 0.8, 1.98, 4, 100)
lamp(LB, 0.85, -4.8, 24, 0.15)
switch(LB.N, 1.2, "Площадка у классов")
dark = 0x4a332a


def class_door(sign, w_sign, extra=None):
    def build(w, h):
        steel_door(w, h, dark)
        for s, yaw in ((-1, math.pi), (1, 0)):
            if s == (extra or -1):
                with place(w / 2, 1.42, s * 0.043, yaw):
                    art(sign, w_sign)
    return build


for s, d in ((LB.W, AD), (A.E, AD), (LB.N, TD), (T.S, TD)):
    frame(s, *d, 2.08, mat(f"steel_{dark:x}", dark), 0.07, 0.025)
door("class89", (-0.735, AD[1] - 0.01), (-0.735, AD[0] + 0.01), 2.06, -100, class_door("ourclass", 0.25, 1), y=F1)
door("class1011", (TD[1] - 0.01, -6.435), (TD[0] + 0.01, -6.435), 2.06, 96, class_door("class1011", 0.36, 1), y=F1)

# ---------- класс 8–9 ----------


def tile_bands(room):
    room.finish(sand, None, [(0.28, plate), (0.62, bark), (0.95, plate), (room.h, bark)])


def school_chair():
    """Чёрный стул с пёстрой спинкой."""
    m, cloth = C.black, mat("cloth_floral", 0x5a4a55)
    bx(0.4, 0.05, 0.4, 0, 0.45, 0, m, 0.02, cut=0)
    bx(0.34, 0.012, 0.34, 0, 0.479, 0, cloth, 0.004, cut=0)
    for x in (-0.17, 0.17):
        pipe([(x, 0.44, 0.17), (x * 1.08, 0, 0.19)], 0.018, m, 5)
        pipe([(x, 0, -0.21), (x, 0.45, -0.18), (x * 1.02, 0.78, -0.22)], 0.018, m, 5)
    put(tube("DECOR", "oval", [P(0.17 * math.cos(a), 0.73 + 0.16 * math.sin(a), -0.215) for a in (math.pi * k / 7 for k in range(14))], 0.02, 5, m, True))
    bx(0.27, 0.25, 0.018, 0, 0.73, -0.213, cloth, 0.05, cut=0)
    solid(0.44, 0.46)


def upturned_pair(build, w=1.2):
    for s in (-1, 1):
        with place(s * w / 4, 0, 0.02, 0):
            upturned(build, 0.75)


def coffers(room, x_beams, z_beams, drop=0.3, wide=0.34, border=0.42):
    """Потолок кессонами: белый наверху, охристые полосы и балки ниже."""
    top, low = room.y + room.h, room.y + room.h - drop
    x0, x1, z0, z1 = room.x0, room.x1, room.z0, room.z1
    xs = [(x0, x0 + border)] + [(x - wide / 2, x + wide / 2) for x in x_beams] + [(x1 - border, x1)]
    zs = [(z0, z0 + border)] + [(z - wide / 2, z + wide / 2) for z in z_beams] + [(z1 - border, z1)]
    below = lambda x, z: P(x, low - 1, z)
    cells = []
    # полосы вдоль x на всю длину, поперечные — между ними
    for a, b in zs:
        SURF.append(flat_to("ROOF", "beam", [P(x0, low, a), P(x1, low, a), P(x1, low, b), P(x0, low, b)], gold, below((x0 + x1) / 2, (a + b) / 2)))
    for (_, a), (b, _) in zip(zs, zs[1:]):
        for p, q in xs:
            SURF.append(flat_to("ROOF", "beam", [P(p, low, a), P(q, low, a), P(q, low, b), P(p, low, b)], gold, below((p + q) / 2, (a + b) / 2)))
        for (_, p), (q, _) in zip(xs, xs[1:]):
            c = P((p + q) / 2, low, (a + b) / 2)
            SURF.append(flat_to("ROOF", "ceiling", [P(p, top, a), P(q, top, a), P(q, top, b), P(p, top, b)], ceil, c))
            for (ax, az), (bx_, bz) in (((p, a), (q, a)), ((q, a), (q, b)), ((q, b), (p, b)), ((p, b), (p, a))):
                SURF.append(flat_to("ROOF", "coffer", [P(ax, low, az), P(bx_, low, bz), P(bx_, top, bz), P(ax, top, az)], ceil, c))
            cells.append(((p + q) / 2, (a + b) / 2))
    return cells, low


def spots(room, low, pts, power=5):
    for x, z in pts:
        disc_y(x, low - 0.012, z, 0.075, 0.012, lamp_on, 16)
        light("AREA", "spot", P(x, low - 0.03, z), power, 0xfff3e0, P(x, low - 2, z), size=0.12)


tile_bands(A)
cells, low = coffers(A, (-3.4,), (-6.15,))
for x, z in cells:
    panel(A, x, z, 34, 0.7)
spots(A, low, [(x, z) for x in (-5.4, -3.4, -1.5) for z in (-8.19, -6.15, -4.11)])
with A.N.on(-4.6, 1.55):
    whiteboard(1.6, 1.0)
    with place(0, 0, 0.0245):
        art("gift", 1.5, 0.94)
with A.N.on(-3.15, 1.8):
    tv(0.75, 0.46)
    with place(0, 0.008, 0.079):
        screen("class89", 0.71, 0.41)
pipe([A.N.xyz(-3.05, 1.55, 0.02), A.N.xyz(-3.05, 0.7, 0.02)], 0.006, C.white, 4)
frame(A.N, -2.33, -1.47, 2.06, mat(f"steel_{dark:x}", dark), 0.07)
closet(A.N, -1.9, lambda w, h, s: steel_door(w, h, dark), "store_d", store(11), 0.84, 2.04, (1.4, 1.1, 2.3), wall=white, floor=sand, ceil_=ceil, flip=True)
with A.E.on(-7.2, 1.55):
    with place(0, 0, 0.005):
        art("grapes", 1.35)
socket(A.E, -6.0, 1.02, 2)
switch(A.E, -5.98, "Класс 8–9 лет", y=1.2)
with A.W.on(-7.75, 1.25):
    cabinet(0.62, 0.72, 0.3, C.plastic, 2, knob=True, block=False)
with A.W.on(-6.65, 1.55):
    with place(0, 0, 0.005):
        art("birthdays", 0.95)
with A.W.on(-5.2, 1.6):
    with place(0, 0, 0.005):
        art("creativity", 1.15)
with A.W.on(-5.5):
    radiator(1.3, 0.55, y=0.14, ribs=16)
with A.S.on(-4.4, 1.72):
    with place(0, 0, 0.02):
        art("welcome", 0.42)
with A.S.on(-0.95, 1.6):  # крючки
    pipe([(-0.3, 0, 0.03), (0.3, 0, 0.03)], 0.006, C.chrome, 4)
    for k in range(9):
        pipe([(-0.28 + k * 0.07, 0, 0.03), (-0.28 + k * 0.07, -0.05, 0.05), (-0.28 + k * 0.07, -0.02, 0.08)], 0.004, C.chrome, 4)
for i, x in enumerate((-5.3, -4.07, -2.84)):  # справа проход к кладовке
    for j, z in enumerate((-7.0, -6.1)):
        with place(x, F1, z, math.pi):
            school_desk(1.2, 0.5, C.oak)
            upturned_pair(school_chair)
with place(-1.1, F1, -6.95, -math.pi / 2 + math.pi):  # стол учителя
    bx(1.25, 0.03, 0.62, 0, 0.75, 0, C.beech, 0.004)
    bx(0.03, 0.73, 0.56, -0.55, 0.37, 0, C.beech)
    bx(0.36, 0.73, 0.5, 0.4, 0.37, -0.03, C.beech, 0.003)
    bx(1.1, 0.42, 0.02, 0, 0.5, 0.2, C.beech)
    solid(1.25, 0.64)
    cyl(-0.05, 0.05, 0.77, 1.02, 0.1, C.black, 0.13, 14)
    with place(0.36, 0.766, 0, 0.5):
        chair(seat_grey, C.black, w=0.4, block=False)
for x, z, a in ((-4.9, -4.75, 0), (-3.2, -4.85, 0.06)):
    with place(x, F1, z, a):
        table(1.2, 0.72, C.orange, C.black)
        with place(0.3, 0, 0):
            upturned(school_chair, 0.75)
with place(-2.05, F1, -4.35, math.pi):
    stack(5, lambda: chair(seat_grey, C.black, w=0.46), 0.09)
for x, z, a in ((-4.35, -4.22, math.pi + 0.1), (-4.9, -5.46, 0.3)):
    with place(x, F1, z, a):
        seat("school", school_chair)

# ---------- класс 10–11 ----------
tile_bands(T)
cells, low = coffers(T, (), (), 0.3, 0.3, 0.75)
for x in (1.3, 4.3):
    for z in (-10.6, -8.2):
        panel(T, x, z, 34, 0.7)
spots(T, low, [(x, z) for x in (0.0, 1.9, 3.9, 5.8) for z in (-12.03, -6.78)] + [(x, z) for x in (-0.18, 5.92) for z in (-10.3, -8.5)])
window(T.N, 1.0, 1.9, 1.0, 1.9, 0.2, bark, sill=C.white)
oran = mat("curtain_orange", 0xd2451c)
for a, b in ((0.86, 1.4), (1.5, 2.04)):
    put(grid("DECOR", "curtain", 22, 5, lambda i, j, a=a, b=b: P(a + (b - a) * i, F1 + 0.85 + 1.2 * j, -12.4 + 0.08 + 0.03 * math.sin(i * 30)), oran))
cream = mat("valance", 0xf0dfb4)
put(grid("DECOR", "valance", 40, 4, lambda i, j: P(0.78 + 1.34 * i, F1 + 2.08 - 0.34 * j * (1 + 0.12 * math.sin(i * 40)), -12.4 + 0.12 + 0.035 * math.sin(i * 44) * (0.4 + j)), cream))
pipe([(0.7, F1 + 2.1, -12.29), (2.2, F1 + 2.1, -12.29)], 0.014, C.oak, 6)
with T.N.on(3.2, 1.45):  # полка с поделками
    bx(0.8, 0.025, 0.2, 0, 0, 0.1, C.oak)
    for k, c in enumerate((0x4f8f4a, 0xb3342c, 0xf0c531, 0x4a86c0)):
        cyl(-0.3 + 0.2 * k, 0.1, 0.013, 0.14, 0.04, mat(f"craft_{c:x}", c), 0.02, 9)
with T.W.on(-9.1, 1.6):
    canvas("journey", 1.75, 1.05, 0.02, C.white)
frame(T.W, -11.5, -10.65, 2.06, mat(f"steel_{dark:x}", dark), 0.07)


def papered(w, h, s):
    steel_door(w, h, dark)
    with place(w / 2, 1.6, s * 0.045, 0 if s > 0 else math.pi):
        art("paper", 0.16)


closet(T.W, -11.07, papered, "store_e", store(13), 0.84, 2.04, (1.3, 1.1, 2.3), wall=white, floor=sand, ceil_=ceil)
for k in range(3):
    with T.W.on(-8.3 - k * 0.72, 0, 0.36):
        seat("spindle", spindle_chair)
with T.S.on(2.4, 1.55):
    corkboard(1.25, 0.95, C.steel)
    with place(-0.05, 0.3, 0.026):
        art("scroll", 0.34)
pts = [T.S.xyz(1.78 + 1.24 * t, 2.0 - 0.06 * abs(math.sin(t * 12)), 0.04) for t in (k / 18 for k in range(19))]
BULBS.extend(P(*p) for p in pts)
with T.S.on(4.35):  # пианино
    pia = mat("piano", 0x3f120d)
    bx(1.45, 1.18, 0.34, 0, 0.6, 0.18, pia, 0.01)
    bx(1.45, 0.12, 0.3, 0, 0.68, 0.48, pia, 0.01)
    bx(1.5, 0.03, 0.4, 0, 1.2, 0.2, pia, 0.006)
    bx(1.4, 0.05, 0.02, 0, 0.77, 0.4, pia)
    for s in (-1, 1):
        bx(0.08, 0.62, 0.08, s * 0.66, 0.31, 0.56, pia, 0.01)
    solid(1.5, 0.66, 0, 0.32)
    for x in (-0.3, 0.32):
        with place(x, 1.33, 0.2):
            art("houses", 0.44)
        bx(0.4, 0.1, 0.1, x, 1.265, 0.14, C.card, cut=0)
    bx(0.34, 0.05, 0.36, 0.0, 0.5, 1.0, C.black, 0.02, cut=0)
    for a in (-1, 1):
        for b in (-1, 1):
            bx(0.03, 0.48, 0.03, a * 0.14, 0.24, 1.0 + b * 0.14, C.black, cut=0)
    solid(0.36, 0.38, 0, 1.0)
with place(1.35, F1, -6.72):
    bx(0.36, 0.3, 0.28, 0, 0.16, 0, mat("bin_purple", 0x5a2a6a), 0.02)
    bx(0.4, 0.2, 0.32, 0, 0.4, 0, C.black, 0.05)
    solid(0.4, 0.32)
socket(T.S, 1.62, 1.02, 2)
switch(T.S, 1.1, "Класс 10–11 лет", y=1.12)
with T.E.on(-9.6, 1.55):
    whiteboard(1.35, 1.0)
    with place(0, 0, 0.0245):
        art("scribble", 1.28, 0.94)
with T.E.on(-8.2, 1.85):
    tv(0.75, 0.46)
    with place(0, 0.008, 0.079):
        screen("class1011", 0.71, 0.41)
with T.E.on(-8.9):
    radiator(1.7, 0.42, y=0.12, ribs=0)
for i, x in enumerate((1.0, 2.75, 4.4)):
    for j, z in enumerate((-10.95, -9.55, -8.15)):
        if (i, j) == (2, 2):
            continue
        with place(x, F1, z, math.pi / 2):
            school_desk(1.2, 0.5, C.oak)
            upturned_pair(spindle_chair)
with place(5.35, F1, -11.35, 0):  # тёмный стол учителя
    bx(1.4, 0.03, 0.65, 0, 0.75, 0, mat("dark_wood", 0x3a1a12), 0.004)
    bx(0.4, 0.72, 0.6, -0.48, 0.37, 0, mat("dark_wood", 0x3a1a12), 0.004)
    bx(0.4, 0.72, 0.6, 0.48, 0.37, 0, mat("dark_wood", 0x3a1a12), 0.004)
    solid(1.4, 0.66)
for x, z, a in ((5.3, -7.6, 2.4), (3.6, -11.9, 0.2), (1.3, -11.88, 0.4)):
    with place(x, F1, z, a):
        seat("spindle", spindle_chair)

finish("classes", 2048, 1.0)
