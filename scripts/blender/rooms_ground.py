"""
Первый этаж за задней стеной зала: столовая с кладовой, лестничная площадка, кухня и лестница вниз.
Запуск: npm run rooms:build -- ground (--quick, --check). Фото 18–27, 49, 50.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rooms_kit import *  # noqa: E402,F403

white = surf("wall_white", 0xf4f3ef, "PAINT")
ceil = surf("ceil_white", 0xf6f5f1, "PAINT")
bark = surf("wall_bark", 0xf2f1ec, "BARK")
marble = surf("tile_marble", 0xf1f1ef, "TILE30")
marble_w = surf("tile_marble_wall", 0xf1f2f3, "WTILE")
laminate = surf("laminate", 0xb9aea1, "LAMINATE")
boards = surf("boards", 0xb3a28b, "BOARDS")
terra = surf("terracotta_tile", 0xb5694a, "TILE33")
glaze = surf("tile_white", 0xf3f4f2, "METRO")
cap = mat("cap_grey", 0xa9acad)
H = 3.1

# ---------- столовая ----------
D = Room("Столовая", -2.95, 3.25, 7.8, 14.6, 0, H, ("ground", "corridor", "entry"))
opening(D.W, 8.10, 8.92, 2.12, -3.25, white, laminate)
P0, P1 = -1.55, 12.9  # выступ кладовой в углу
arch_window(D.S, -0.35, 0.95, 0.95, 2.45, white)
L = Room("Площадка", 3.4, 8.2, 7.8, 9.9, 0, 2.9, ("ground", "hall", "corridor", "cellar", "back"))
opening(L.W, 8.1, 9.0, 2.1, 3.25, white, laminate, D.E)
D.finish(laminate, ceil, [(1.05, boards), (H, white)])
# кладовая: два своих угла комнаты, дверь к столовой открыта
pan = Room("Кладовая", -2.95 + 0.01, P0 - 0.12, P1 + 0.12, 14.59, 0.006, 2.6, ("ground",))
face = Side(D, "S")
face.line = P1
door_x = (-2.78, -1.98)
for lo, hi, m in ((0, 1.05, boards), (1.05, H, white)):
    SURF.append(holed_wall("WALLS", "pantry", lambda u, y: P(u, y, P1), (-2.95, P0, lo, hi), [(*door_x, lo, min(hi, 2.1))] if lo < 2.1 else [], m, P(-2, 1, 10)))
    SURF.append(holed_wall("WALLS", "pantry_side", lambda u, y: P(P0, y, u), (P1, 14.6, lo, hi), [], m, P(1, 1, 13)))
pan.N.holes.append((*door_x, 0, 2.1))
for a, b in (((door_x[0], 0), (door_x[0], 2.1)), ((door_x[0], 2.1), (door_x[1], 2.1)), ((door_x[1], 2.1), (door_x[1], 0))):
    SURF.append(flat_to("WALLS", "reveal", [P(*a, P1), P(*b, P1), P(*b, P1 + 0.12), P(*a, P1 + 0.12)], white, P(-2.38, 1, P1 + 0.06)))
pan.finish(surf("pantry_floor", 0x2f6f6c, "PAINT"), ceil, [(2.6, white)])
zone(*door_x, P1 - 0.5, P1 + 0.62, 0, 2.1, name="pantry")
with place(P0 - 0.06, 0, (P1 + 14.6) / 2):
    solid(0.12, 14.6 - P1, tall=True)
for a, b in ((-2.95, door_x[0]), (door_x[1], P0)):
    with place((a + b) / 2, 0, P1 + 0.06):
        solid(b - a, 0.12, tall=True)
frame(face, *door_x, 2.1, door_wood)
door("pantry", (door_x[0] + 0.01, P1 - 0.03), (door_x[1], P1 - 0.03), 2.07, 100, old_door, opened=False)
switch(face, -1.75, "Столовая", "Кладовая")
for y in (0.45, 0.85, 1.25, 1.65, 2.05):  # посуда на полках
    bx(1.34, 0.03, 0.42, (-2.95 + P0) / 2 - 0.05, y, 14.34, C.oak)
    x = -2.82
    while x < -1.85:
        k = rng.choice(("plates", "cups", "bowl", "box"))
        if k == "plates":
            disc_y(x + 0.1, y + 0.016, 14.34, 0.11, rng.uniform(0.06, 0.16), C.white, 14)
            x += 0.25
        elif k == "cups":
            for q in range(3):
                cyl(x + 0.05 + q * 0.09, 14.3 + 0.05 * (q % 2), y + 0.016, y + 0.11, 0.035, C.white, 0.042, 10)
            x += 0.3
        elif k == "bowl":
            cyl(x + 0.13, 14.34, y + 0.016, y + 0.11, 0.07, C.steel, 0.13, 14)
            x += 0.3
        else:
            boxes(x + 0.12, 14.34, [(0.22, 0.17, 0.26, rng.choice((0xb68a5a, 0x3b5f86, 0xd8d2c2)), 0)], y + 0.016)
            x += 0.26
with place((-2.95 + P0) / 2, 0, 14.4):
    solid(1.4, 0.5)
lamp(pan, (-2.95 + P0) / 2, 13.75, 24, 0.12)
with pan.W.on(13.45):  # мешки с мукой и крупой, ящик с яблоками
    for x_, c, h_ in ((-0.2, 0xd9cdb2, 0.5), (0.2, 0xc4ab80, 0.42)):
        put(grid("DECOR", "sack", 16, 7, lambda i, j, x_=x_, h_=h_: P(x_ + 0.17 * math.cos(i * 6.2832) * (1 - 0.75 * j ** 4), h_ * j, 0.16 + 0.13 * math.sin(i * 6.2832) * (1 - 0.75 * j ** 4)), mat(f"sack_{c:x}", c)))
    solid(0.76, 0.32, 0, 0.16)
bx(0.02, 0.62, 0.42, P0 + 0.012, 2.45, 13.4, C.greyoak)  # крышка вентиляции на выступе

# рейка над панелями и потолочный плинтус
for s in (D.N, D.S, D.W, D.E):
    for y0, y1, q in ((1.04, 1.085, 0.022), (0, 0.06, 0.018)):
        trim(s, y0, y1, q, cap, P0 if s is D.S else None, P1 if s is D.W else None)
for a, b in ((-2.95, door_x[0] - 0.06), (door_x[1] + 0.06, P0)):  # у двери кладовой рейка прерывается
    bx(b - a, 0.045, 0.022, (a + b) / 2, 1.0625, P1 - 0.011, cap)
bx(0.022, 0.045, 14.6 - P1, P0 + 0.011, 1.0625, (P1 + 14.6) / 2, cap)
for x, z in ((-1.2, 9.4), (1.6, 9.4), (-0.2, 11.2), (1.9, 12.9), (-0.4, 13.6)):
    panel(D, x, z, 30)
pipe([(-0.5, H, 11.2), (-0.5, H - 0.5, 11.2)], 0.008, C.yellow, 4)
bulb((-0.5, H - 0.52, 11.2), 0.016, C.red)

# стена к коридору: открытая дверь, сейф, тумба с кулером, стойка со сложенными столами, полочки-кубики
frame(D.W, 8.10, 8.92, 2.12, door_wood)
door("dining", (-2.92, 8.91), (-2.92, 8.11), 2.09, -92, old_door)
switch(D.W, 9.06, "Столовая", "Кладовая")
with D.at(-2.74, 7.93):
    bx(0.3, 0.52, 0.22, 0, 0.27, 0, mat("safe", 0x53585e), 0.006)
    disc(0.06, 0.3, 0.11, 0.02, 0.012, C.yellow, 10)
    solid(0.3, 0.24)
with D.W.on(9.62):
    cabinet(0.78, 0.62, 0.42, C.plastic, 2, knob=True)
    for s in (-1, 1):
        bx(0.1, 0.24, 0.4, s * 0.33, 0.74, 0.21, C.plastic, 0.006)
    bx(0.32, 0.92, 0.32, 0, 1.08, 0.2, C.plastic, 0.02)
    bx(0.22, 0.24, 0.02, 0, 1.24, 0.362, mat("niche_grey", 0xc4c9cc), cut=0)
    for k, c in ((-0.05, 0xc7584d), (0.05, 0x4a86c0)):
        bx(0.03, 0.04, 0.04, k, 1.34, 0.39, mat(f"tap_{c:x}", c), cut=0)
    blue = mat("bottle", 0x5d9ed0)
    for y0, y1, a, b in ((1.54, 1.6, 0.06, 0.13), (1.6, 1.9, 0.135, 0.135), (1.9, 1.96, 0.135, 0.09)):
        cyl(0, 0.2, y0, y1, a, blue, b, 18)
with D.at(-2.7, 10.16):
    bx(0.3, 0.46, 0.24, 0, 0.23, 0, mat("bin_blue", 0x8fb4d6), 0.02)
    bx(0.32, 0.05, 0.26, 0, 0.48, 0, mat("bin_lid", 0x5b8dc0), 0.012)
with D.W.on(11.2):
    bx(1.5, 0.98, 0.62, 0, 0.49, 0.36, C.beech, 0.004)
    bx(1.62, 0.04, 0.8, 0, 1.0, 0.4, C.beech, 0.012)
    solid(1.62, 0.8, 0, 0.4)
    for k in range(4):  # складные столы
        bx(1.3, 0.045, 0.7, 0.04 * (k % 2), 1.045 + k * 0.062, 0.4, mat("fold_top", 0xe9e9e6), 0.012)
        bx(1.24, 0.014, 0.66, 0.04 * (k % 2), 1.074 + k * 0.062, 0.4, C.dark, cut=0)
with place(-1.75, 0, 10.05, 2.5):
    seat("cafe", cafe_chair)


def cubes(side, items):
    """Полочки-кубики: (вдоль, низ, ширина, высота)."""
    for u, y, w, h in items:
        for a, b, c, d in ((u, u + w, y, y + 0.02), (u, u + w, y + h - 0.02, y + h), (u, u + 0.02, y + 0.02, y + h - 0.02), (u + w - 0.02, u + w, y + 0.02, y + h - 0.02)):
            side.slab(a, b, c, d, 0, 0.2, C.greyoak, cut=0)


def teapot(x, y, z, r, m, band=None):
    cyl(x, z, y, y + r, r * 0.75, m, r, 12)
    cyl(x, z, y + r, y + r * 1.8, r, m, r * 0.5, 12)
    bulb((x, y + r * 1.95, z), r * 0.2, band or m)
    pipe([(x + r * 0.9, y + r * 0.6, z), (x + r * 1.5, y + r, z), (x + r * 1.7, y + r * 1.6, z)], r * 0.16, m, 6)
    pipe([(x - r * 0.8, y + r * 1.5, z), (x - r * 1.5, y + r * 1.3, z), (x - r * 0.9, y + r * 0.5, z)], r * 0.1, m, 5)
    if band:
        pipe([(x + r * math.cos(a), y + r, z + r * math.sin(a)) for a in (math.pi * k / 7 for k in range(14))], r * 0.09, band, 4, True)


cubes(D.W, [(9.95, 1.35, 0.3, 0.26), (10.15, 1.6, 0.46, 0.4), (10.55, 1.98, 0.34, 0.28), (11.15, 1.98, 0.36, 0.3), (11.45, 1.52, 0.56, 0.5), (11.95, 1.4, 0.3, 0.26)])
gzhel, pot_w = mat("gzhel", 0x2b4c96), mat("china", 0xf2f1ec)
for u, y, r, a, b in ((10.36, 1.62, 0.08, pot_w, gzhel), (10.7, 2.0, 0.06, gzhel, pot_w), (11.33, 2.0, 0.07, mat("clay", 0xc77d3d), C.red), (11.66, 1.54, 0.1, pot_w, gzhel), (10.45, 2.01, 0.07, mat("clay2", 0xd9a55a), None), (10.1, 1.61, 0.06, pot_w, C.red)):
    x, yy, z = D.W.xyz(u, y, 0.11)
    teapot(x, yy, z, r, a, b)
for k in range(5):
    x, yy, z = D.W.xyz(11.98 + k * 0.05, 1.42, 0.1)
    cyl(x, z, yy, yy + 0.07, 0.02, pot_w, 0.024, 8)

# окно со шторами, кондиционер, стол, стопки табуретов
sash = mat("curtain_rose", 0xb98379)
for a, b in ((-0.62, -0.02), (0.6, 1.22)):
    put(grid("DECOR", "curtain", 30, 6, lambda i, j, a=a, b=b: P(a + (b - a) * i * (0.94 + 0.06 * j), 0.72 + 1.86 * j, 14.6 - 0.1 - 0.035 * math.sin(i * 34) * (1.2 - 0.5 * j)), sash))
pipe([(-0.75, 2.6, 14.5), (1.35, 2.6, 14.5)], 0.012, C.chrome, 6)
with D.S.on(0.3, 2.82):
    conditioner(0.8, mat("ac_cream", 0xeee5c9))
with place(0.35, 0, 13.65):
    table(1.2, 0.7, C.oak, C.brown, leg=0.05)
for x, z, a in ((-0.4, 13.1, 0.4), (0.7, 13.0, 3.0), (1.35, 13.5, 1.9)):
    with place(x, 0, z, a + math.pi):
        seat("cafe", cafe_chair)


def stool(seat, leg):
    disc_y(0, 0.45, 0, 0.16, 0.035, seat, 14)
    for a in (0.78, 2.36, 3.93, 5.5):
        pipe([(0.11 * math.cos(a), 0.45, 0.11 * math.sin(a)), (0.19 * math.cos(a), 0.0, 0.19 * math.sin(a))], 0.01, leg, 4)


for x, z, n, s_, l_ in ((-1.25, 14.25, 12, mat("stool_red", 0x5a1f22), C.black), (-0.86, 14.28, 11, mat("stool_red", 0x5a1f22), C.black), (-1.2, 13.8, 7, C.plastic, C.grey), (-0.72, 13.86, 6, C.plastic, C.grey)):
    with place(x, 0, z):
        stack(n, lambda: stool(s_, l_), 0.062)
        solid(0.4, 0.4)

# стена к кухне: стеллажи с посудой, кубики, коробки, коляски, холодильник
for u in (13.75, 12.55):
    with D.E.on(u):
        for y in shelves(1.16, 1.15, 0.42, 5, mat("rack_steel", 0x8f9698), back=False)[:-1]:
            for k in range(4):
                x = -0.42 + 0.28 * k + rng.uniform(-0.03, 0.03)
                if rng.random() < 0.55:
                    disc_y(x, y + 0.012, 0.22, 0.1, rng.uniform(0.05, 0.12), C.white, 12)
                else:
                    cyl(x, 0.22, y + 0.012, y + 0.12, 0.06, rng.choice((C.white, C.steel, C.red)), 0.09, 12)
with D.E.on(13.6):
    boxes(0.05, 0.2, [(0.42, 0.28, 0.34, 0xb68a5a, 0)], 1.16)
    boxes(-0.42, 0.2, [(0.34, 0.22, 0.3, 0x6f4e2e, 0)], 1.16)
with D.E.on(12.6):
    cyl(-0.2, 0.2, 1.16, 1.42, 0.13, C.chrome, 0.12, 16)
    boxes(0.3, 0.2, [(0.4, 0.2, 0.3, 0xb68a5a, 0)], 1.16)
cubes(D.E, [(13.3, 1.75, 0.34, 0.3), (13.58, 1.5, 0.5, 0.42), (12.2, 1.55, 0.36, 0.3), (12.0, 1.8, 0.3, 0.26)])
with D.E.on(12.95, 1.95):
    canvas("field", 0.7, 0.42, frame_m=C.oak)
for u, s_ in ((13.45, 3), (13.85, 5), (12.35, 7)):
    x, y, z = D.E.xyz(u, 2.06 if u > 13 else 1.86, 0.1)
    pot(x, z, 0.05, 0.08, C.plastic, y)
    leafy(x, y + 0.08, z, 0.14, 0.18, 7, 0.07, 0.025, (0x7e9a58, 0xb5473c, 0x3f7a3c), seed=s_)
with D.E.on(11.0):
    bx(0.6, 0.85, 0.58, 0, 0.44, 0.32, C.plastic, 0.012)
    bx(0.56, 0.8, 0.02, 0, 0.44, 0.625, C.white, 0.006)
    boxes(0, 0.3, [(0.46, 0.16, 0.36, 0xd9742c, 0), (0.42, 0.18, 0.34, 0x2a2c30, 0.02)], 0.87)
    solid(0.62, 0.66, 0, 0.33)


def stroller(cloth, m=C.dark):
    for a, b in ((-0.22, 0.26), (0.22, 0.26), (-0.2, -0.3), (0.2, -0.3)):
        disc(a - 0.02, 0.1, b, 0.1, 0.04, m, 12, "x")
    for s in (-1, 1):
        pipe([(s * 0.2, 0.12, 0.28), (s * 0.2, 0.55, -0.05), (s * 0.2, 0.98, -0.42)], 0.013, C.grey, 5)
        pipe([(s * 0.2, 0.12, -0.3), (s * 0.2, 0.55, 0.05)], 0.013, C.grey, 5)
    pipe([(-0.2, 0.98, -0.42), (0.2, 0.98, -0.42)], 0.018, m, 6)
    bx(0.36, 0.06, 0.36, 0, 0.46, 0.04, cloth, 0.02, cut=0)
    put(grid("DECOR", "hood", 8, 6, lambda i, j: P(-0.2 + 0.4 * i, 0.5 + 0.42 * math.sin(math.pi * 0.62 * j + 0.2), -0.24 + 0.36 * (1 - math.cos(math.pi * 0.62 * j)) - 0.05), cloth))
    solid(0.5, 0.7)


with place(2.45, 0, 11.75, -2.2):
    stroller(mat("stroller_a", 0x5e6468))
with place(1.75, 0, 13.95, 2.6):
    stroller(mat("stroller_b", 0x2b2f38))

# ---------- площадка ----------
opening(L.N, 4.62, 5.4, 2.06, 7.5, bark, marble)
K = Room("Кухня", 3.45, 5.75, 10.05, 14.6, 0, H, ("ground",))
opening(L.S, 4.1, 4.95, 2.1, 10.05, white, terra, K.N)
L.S.holes.append((5.9, 8.2, 0, 2.9))
TILE = 1.35
L.finish(None, ceil, [(TILE, marble_w), (2.9, bark)])
# пол площадки не заходит на лестницу; торец плиты над маршем
SURF.append(flat_to("FLOOR", "landing", [P(3.4, 0, 7.8), P(8.2, 0, 7.8), P(8.2, 0, 9.9), P(3.4, 0, 9.9)], marble, P(5, 1, 8)))
SURF.append(flat_to("FLOOR", "slab_edge", [P(5.9, 0, 9.9), P(7.1, 0, 9.9), P(7.1, -0.35, 9.9), P(5.9, -0.35, 9.9)], ceil, P(6.5, 0, 12)))
for s, a, b, h in ((L.W, 8.1, 9.0, 2.1), (L.S, 4.1, 4.95, 2.1), (L.N, 4.62, 5.4, 2.06)):
    frame(s, a, b, h, door_wood, 0.05, 0.03)
frame(D.E, 8.1, 9.0, 2.1, door_wood)
door("landing", (3.21, 8.11), (3.21, 8.99), 2.07, -100, old_door)  # открыта в столовую, как на фото 21
door("hall", (4.63, 7.77), (5.39, 7.77), 2.03, -96, old_door)  # из зала, как на фото 24
door("kitchen", (4.94, 10.09), (4.11, 10.09), 2.07, -98, old_door)  # внутрь кухни
switch(L.S, 5.1, "Площадка", "Лестница")
switch(L.N, 5.56, "Площадка", "Лестница")
switch(K.N, 5.05, "Кухня")
switch(D.E, 9.14, "Столовая", "Кладовая")
lamp(L, 4.7, 8.85, 20, 0.14)
lamp(L, 6.9, 8.85, 20, 0.14)
# дверь на стоянку: снаружи коричневая, внутри светлая; проём сквозь всю стену, сама стоянка — в rooms_back.py
EXIT = (8.36, 9.28)
opening(L.E, *EXIT, 2.1, 8.9, white, marble)
ash, brown_door = mat("ash_door", 0xb7a68f), mat("door_street", 0x6a4a3c)
for a, b, y0, y1 in ((8.3, 8.36, 0, 2.16), (9.28, 9.34, 0, 2.16), (8.3, 9.34, 2.1, 2.16)):
    L.E.slab(a, b, y0, y1, 0, 0.03, C.dark, cut=0)


def exit_leaf(w, h):
    bx(w, h, 0.028, w / 2, h / 2 + 0.006, -0.014, brown_door, 0.004)
    bx(w, h, 0.028, w / 2, h / 2 + 0.006, 0.0142, ash, 0.004)
    for x0_, x1_, y0_, y1_ in ((0.1, w - 0.1, 0.12, 0.92), (0.1, w - 0.1, 1.02, h - 0.12)):  # выштамповка снаружи
        pipe([(x0_, y0_, -0.0292), (x1_, y0_, -0.0292), (x1_, y1_, -0.0292), (x0_, y1_, -0.0292)], 0.007, brown_door, 4, True)
    pipe([(0.1, 0.35, 0.029), (w - 0.1, 0.35, 0.029)], 0.006, C.dark, 4)
    for f_ in (-1, 1):
        bx(0.04, 0.22, 0.012, w - 0.07, 1.0, f_ * 0.034, C.black, cut=0)
        bx(0.12, 0.02, 0.02, w - 0.11, 1.05, f_ * 0.068, C.black, 0.004, cut=0)


door("back", (8.79, EXIT[0] + 0.01), (8.79, EXIT[1] - 0.01), 2.08, 100, exit_leaf, y=0.005, opened=False)
with place(7.55, 0, 8.8):
    bx(0.62, 0.014, 1.0, 0, 0.008, 0, mat("doormat", 0x2c211c), 0.004)
# электрощит за решёткой: белый шкаф, на полке три стабилизатора, внутри швабра и совок
cage, wire, amber_d, blue_d = mat("cage_grey", 0x858d98), mat("cage_wire", 0xb4b8bb), mat("digits", 0xff8a1c, emit=2.2), mat("dial_blue", 0x2f6fd8, emit=0.9)
with L.N.on(6.78):
    bx(0.92, 1.32, 0.3, 0.02, 0.84, 0.15, C.white, 0.008, cut=0.5)
    bx(0.84, 1.0, 0.008, 0.02, 0.86, 0.303, C.plastic, 0.004, cut=0.5)
    bx(1.24, 0.025, 0.36, 0.04, 1.515, 0.18, mat("shelf_grey", 0xc9ccce), 0.004, cut=0.4)
    flat([(-0.085, 1.27, 0.309), (0.085, 1.27, 0.309), (0, 1.42, 0.309)], C.black, (0, 1.3, 4))
    flat([(-0.068, 1.28, 0.311), (0.068, 1.28, 0.311), (0, 1.402, 0.311)], C.yellow, (0, 1.3, 4))
    flat([(0.012, 1.375, 0.313), (-0.022, 1.33, 0.313), (0.0, 1.33, 0.313), (-0.01, 1.292, 0.313), (0.024, 1.343, 0.313), (0.002, 1.343, 0.313)], C.black, (0, 1.3, 4))
    for k in range(3):  # стабилизаторы напряжения: круглый экран с цифрами
        with place(-0.4 + k * 0.42, 1.53, 0.18, (0.05, -0.03, 0.12)[k]):
            bx(0.32, 0.41, 0.3, 0, 0.205, 0, C.black, 0.02, cut=0.3)
            bx(0.27, 0.34, 0.006, 0, 0.2, 0.152, mat("psu_face", 0x222327), 0.01, cut=0)
            disc(0, 0.29, 0.155, 0.055, 0.004, C.dark, 18)
            disc(0, 0.29, 0.159, 0.048, 0.002, blue_d, 18)
            disc(0, 0.29, 0.161, 0.041, 0.002, C.black, 18)
            for q in (-1, 0, 1):
                words(("220", "220", "230")[q + 1], 0.024, amber_d, 0, 0.29 + q * 0.022 - 0.008, 0.164)
            for q in range(5):
                bx(0.1, 0.004, 0.002, 0, 0.09 + q * 0.012, 0.156, C.dark, cut=0)
    bx(0.24, 0.3, 0.08, -0.72, 1.5, 0.04, mat("meter_ivory", 0xd8cfae), 0.01, cut=0)  # щиток с автоматами
    bx(0.2, 0.2, 0.01, -0.72, 1.5, 0.082, C.dark, cut=0)
    for q in range(8):
        for r_ in (0, 1):
            bx(0.014, 0.03, 0.01, -0.8 + q * 0.022, 1.46 + r_ * 0.08, 0.09, C.plastic, cut=0)
    XA, XB, DD, TT = -0.78, 0.78, 0.62, 1.3
    bars = lambda a, b, n: [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for k in range(1, n)]
    for a, b, n in (((XA, DD), (XB, DD), 12), ((XA, 0.03), (XA, DD), 5)):
        for x, z in (a, b):
            pipe([(x, 0, z), (x, TT + 0.04, z)], 0.024, cage, 6)
            bulb((x, TT + 0.07, z), 0.034, cage, 2)
        for y in (0.14, 1.02, TT - 0.02):
            pipe([(a[0], y, a[1]), (b[0], y, b[1])], 0.016, cage, 5)
        for x, z in bars(a, b, n):
            pipe([(x, 0.14, z), (x, 1.02, z)], 0.0085, cage, 4)
        for x, z in bars((a[0] * 0.999, a[1] - 0.012), (b[0] * 0.999, b[1] - 0.012), n * 3):  # сварная сетка
            pipe([(x, 0.14, z), (x, 1.02, z)], 0.0022, wire, 3)
        for k in range(1, 22):
            pipe([(a[0], 0.14 + 0.04 * k, a[1] - 0.012), (b[0], 0.14 + 0.04 * k, b[1] - 0.012)], 0.0022, wire, 3)
    pipe([(-0.42, 0.06, 0.46), (-0.47, 1.36, 0.36)], 0.011, mat("mop_yellow", 0xd8b52e), 5)
    pipe([(-0.55, 0.1, 0.46), (-0.56, 1.3, 0.36)], 0.01, C.black, 5)
    bx(0.36, 0.05, 0.12, -0.42, 0.04, 0.46, mat("mop", 0x8d97b0), 0.02, cut=0)
    bx(0.24, 0.2, 0.03, -0.56, 0.12, 0.44, C.red, 0.02, cut=0)
    solid(1.64, 0.68, 0, 0.34)
with place(5.85, 0, 8.05):
    cyl(0, 0, 0, 0.5, 0.13, mat("bin_grey", 0x6d7074), 0.16, 14)
    cyl(0, 0, 0.5, 0.56, 0.165, mat("bin_lid2", 0x8b8f93), 0.12, 14)
    solid(0.32, 0.32)
with place(6.35, 0, 9.55):
    v = [P(a * r_, y, b * r_) for r_, y in ((0.13, 0), (0.19, 0.55), (0.165, 0.55), (0.16, 0.5)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    put(recalc(add("DECOR", "planter", v, [(3, 2, 1, 0)] + [(r_ * 4 + k, r_ * 4 + (k + 1) % 4, r_ * 4 + 4 + (k + 1) % 4, r_ * 4 + 4 + k) for r_ in range(3) for k in range(4)] + [(12, 13, 14, 15)], C.black)))
    leafy(0, 0.5, 0, 0.42, 1.25, 26, 0.2, 0.032, stems=7, seed=11)
    solid(0.4, 0.4)
socket(L.E, 9.45, 1.2, 3)
rail = mat("rail_blue", 0x8593a0)

# ---------- лестница ----------
X0, XM, X1, Z0, ZM, Z1, MID, LOW = 5.9, 7.05, 8.2, 9.9, 12.4, 13.6, -1.35, -2.7
flight("z", XM + 0.03, X1, Z0, ZM, 0, 9, MID / 9, marble)
flight("z", X0, XM - 0.03, ZM, Z0, MID, 9, MID / 9, marble)
SURF.append(flat_to("FLOOR", "half_landing", [P(X0, MID, ZM), P(X1, MID, ZM), P(X1, MID, Z1), P(X0, MID, Z1)], marble, P(7, 0, 13)))
zone(XM + 0.03, X1, Z0 - 0.5, ZM + 0.5, MID, 3.4, 0.0, "flight_a")
zone(X0, X1, ZM, Z1, MID, 2.35, name="half")
zone(X0, XM - 0.03, Z0 - 0.5, ZM + 0.5, LOW, 2.25, MID, "flight_b")
for x0, x1, z0, z1, sees, y in ((XM, X1, Z0, 11.6, ("ground", "hall", "cellar"), -0.6), (X0, X1, Z0, Z1, ("ground", "cellar"), MID)):
    WALK["rooms"].append({"name": "Лестница", "x0": x0, "x1": x1, "z0": z0, "z1": z1, "y": LOW if y == MID else y, "h": 3 - (LOW if y == MID else y), "sees": list(sees)})
mid = P(XM, 0, 11.5)
CEIL, FALL0, FALL1, LOWC = 2.9, 11.3, 12.7, 1.05  # потолок опускается к площадке между маршами
top_ = lambda z: CEIL if z < FALL0 else LOWC if z > FALL1 else CEIL + (LOWC - CEIL) * (z - FALL0) / (FALL1 - FALL0)
for pts in ([(X0, CEIL, Z0), (X1, CEIL, Z0), (X1, CEIL, FALL0), (X0, CEIL, FALL0)], [(X0, CEIL, FALL0), (X1, CEIL, FALL0), (X1, LOWC, FALL1), (X0, LOWC, FALL1)], [(X0, LOWC, FALL1), (X1, LOWC, FALL1), (X1, LOWC, Z1), (X0, LOWC, Z1)]):
    SURF.append(flat_to("ROOF", "stair_ceiling", [P(*q) for q in pts], ceil, mid))
WIN, RAD = (10.35, 11.25, 1.0, 2.2), (11.35, 12.15, -0.55, 0.3)  # окно с цветами и ниша радиатора
east, west = lambda z, y: P(X1, y, z), lambda z, y: P(X0, y, z)
cut_poly(east, [(Z0, -0.3), (Z0, TILE), (ZM, TILE + MID), (Z1, TILE + MID), (Z1, MID), (ZM, MID - 0.2)], [WIN, RAD], marble_w, mid)
cut_poly(east, [(Z0, TILE), (Z0, CEIL), (FALL0, CEIL), (FALL1, LOWC), (Z1, LOWC), (Z1, TILE + MID), (ZM, TILE + MID)], [WIN, RAD], bark, mid)
cut_poly(west, [(Z0, LOW - 0.2), (Z0, LOW + TILE), (ZM, MID + TILE), (Z1, MID + TILE), (Z1, MID), (ZM, MID - 0.3)], [], marble_w, mid)
cut_poly(west, [(Z0, LOW + TILE), (Z0, CEIL), (FALL0, CEIL), (FALL1, LOWC), (Z1, LOWC), (Z1, MID + TILE), (ZM, MID + TILE)], [], bark, mid)
south = lambda x, y: P(x, y, Z1)
cut_poly(south, [(X0, MID), (X1, MID), (X1, MID + TILE), (X0, MID + TILE)], [], marble_w, mid)
cut_poly(south, [(X0, MID + TILE), (X1, MID + TILE), (X1, LOWC), (X0, LOWC)], [], bark, mid)
# стенка под верхним маршем со стороны нижнего
cut_poly(lambda z, y: P(XM - 0.03, y, z), [(Z0, LOW - 0.2), (Z0, 0.0), (ZM, MID), (ZM, MID - 0.3)], [], bark, P(X0, -1.5, 11))
cut_poly(lambda z, y: P(XM + 0.03, y, z), [(Z0, -0.3), (Z0, 0.0), (ZM, MID), (ZM, MID - 0.3)], [], bark, P(X1, -0.5, 11))
SURF.append(flat_to("WALLS", "stringer", [P(XM - 0.03, 0.0, Z0), P(XM + 0.03, 0.0, Z0), P(XM + 0.03, MID, ZM), P(XM - 0.03, MID, ZM)], white, P(XM, 2, 11)))
for (a, b, c, d), dp in ((WIN, 0.22), (RAD, 0.16)):
    rim_ = [(a, c), (a, d), (b, d), (b, c)]
    for (za, ya), (zb, yb) in zip(rim_, rim_[1:] + rim_[:1]):
        SURF.append(flat_to("WALLS", "reveal", [P(X1, ya, za), P(X1, yb, zb), P(X1 + dp, yb, zb), P(X1 + dp, ya, za)], white, P(X1 + dp / 2, (c + d) / 2, (a + b) / 2)))
    flat([(X1 + dp, y, z) for z, y in rim_], night if dp > 0.2 else C.white, (X1, (c + d) / 2, (a + b) / 2))
wf = mat("window_frame", 0x4a2a1c)
a, b, c, d = WIN
for y0, y1, z0, z1 in ((c, d, a, a + 0.07), (c, d, b - 0.07, b), (c, c + 0.07, a, b), (d - 0.07, d, a, b), (c, d, (a + b) / 2 - 0.035, (a + b) / 2 + 0.035)):
    bx(0.05, y1 - y0, z1 - z0, X1 + 0.18, (y0 + y1) / 2, (z0 + z1) / 2, wf, cut=0)
bx(0.3, 0.03, b - a + 0.08, X1 + 0.08, c - 0.01, (a + b) / 2, C.white, 0.006)
for z, r, s_ in ((10.52, 0.07, 1), (10.78, 0.08, 2), (11.05, 0.07, 4)):
    pot(X1 + 0.04, z, r, 0.13, None, c + 0.005)
    leafy(X1 + 0.04, c + 0.13, z, 0.13, 0.22, 9, 0.07, 0.04, (0x3f7a3c, 0x2f5f34, 0xb3342c), seed=s_)
with place(X1 + 0.15, -0.55, (RAD[0] + RAD[1]) / 2, -math.pi / 2):
    radiator(0.66, 0.6, y=0.1)
with place((X0 + X1) / 2, MID + 1.75, Z1, math.pi):
    canvas("landing", 0.7)
railing([(X0 + 0.04, 0, Z0 - 0.03), (XM, 0, Z0 - 0.03)], rail)
railing([(XM, 0, Z0 + 0.02), (XM, MID, ZM)], rail)
pipe([(X0 + 0.07, MID + 0.9, ZM), (X0 + 0.07, LOW + 0.9, Z0)], 0.02, rail, 6)
for x_, z_, w_, d_ in (((X0 + XM) / 2, Z0 - 0.03, XM - X0, 0.08),):
    with place(x_, 0, z_):
        solid(w_, d_)
lamp(type("R", (), {"y": 0, "h": CEIL}), 7.6, 10.6, 16, 0.13)
light("AREA", "half_lamp", P(7.05, LOWC - 0.05, 13.1), 14, 0xfffaf2, P(7.05, -1, 13.1), size=0.3)
disc_y(7.05, LOWC - 0.03, 13.1, 0.12, 0.03, lamp_on)

# ---------- кухня ----------
arch_window(K.S, 4.05, 5.2, 1.0, 2.35, white)
K.finish(terra, ceil, [(1.6, glaze), (H, white)])
frame(K.N, 4.1, 4.95, 2.1, door_wood)
panel(K, 4.6, 11.4, 26)
panel(K, 4.6, 13.4, 26)
with K.S.on(4.62, 2.68):
    conditioner(0.8, mat("ac_cream", 0xeee5c9))
enamel, cook, inox = C.plastic, mat("cooktop", 0x222326), mat("inox", 0xb4b8ba)
with K.E.on(10.55):
    cabinet(0.85, 2.15, 0.55, C.beech, 1, C.chrome)


def stove(m=enamel):
    bx(0.55, 0.85, 0.56, 0, 0.44, 0.3, m, 0.008)
    bx(0.54, 0.015, 0.55, 0, 0.872, 0.3, cook, cut=0)
    bx(0.44, 0.34, 0.01, 0, 0.4, 0.586, cook, cut=0)
    bx(0.42, 0.02, 0.03, 0, 0.62, 0.6, C.steel, cut=0)
    for k in range(5):
        disc(-0.2 + 0.1 * k, 0.76, 0.58, 0.018, 0.025, C.dark, 8)
    for a in (-0.13, 0.13):
        for b in (0.17, 0.43):
            pipe([(a + 0.08 * math.cos(q), 0.888, b + 0.08 * math.sin(q)) for q in (math.pi * k / 5 for k in range(10))], 0.007, C.black, 4, True)
    solid(0.56, 0.62, 0, 0.31)


def pan(x, z, r, h, m, y=0.9, lid=False):
    cyl(x, z, y, y + h, r * 0.94, m, r, 16)
    if lid:
        cyl(x, z, y + h, y + h + 0.03, r, m, r * 0.3, 16)
        bulb((x, y + h + 0.045, z), 0.018, C.black)
    for s in (-1, 1):
        pipe([(x + s * r, y + h * 0.7, z - 0.04), (x + s * (r + 0.05), y + h * 0.75, z), (x + s * r, y + h * 0.7, z + 0.04)], 0.007, m, 4)


for i, u in enumerate((11.35, 11.95)):
    with K.E.on(u):
        stove()
        pan(-0.12, 0.2, 0.15, 0.2, inox, lid=True)
        pan(0.13, 0.42, 0.17, 0.1, C.plastic if i == 0 else inox)
with K.E.on(11.65, 1.72):  # вытяжка и труба
    v = [P(a * w_, y, z_) for w_, y, zs in ((0.5, 0, (0.02, 0.5)), (0.5, 0.06, (0.02, 0.5)), (0.16, 0.3, (0.02, 0.28))) for a, z_ in ((-1, zs[0]), (1, zs[0]), (1, zs[1]), (-1, zs[1]))]
    put(recalc(add("DECOR", "hood", v, [(3, 2, 1, 0)] + [(r_ * 4 + k, r_ * 4 + (k + 1) % 4, r_ * 4 + 4 + (k + 1) % 4, r_ * 4 + 4 + k) for r_ in range(2) for k in range(4)] + [(8, 9, 10, 11)], inox)))
    cyl(0, 0.15, 0.3, 1.36, 0.09, C.plastic, sides=14)
with K.E.on(12.5):  # слайсер на тумбе
    cabinet(0.5, 0.82, 0.55, C.beech, 1, C.chrome, top=mat("counter", 0x4a3a30))
    bx(0.3, 0.1, 0.36, 0, 0.92, 0.3, inox, 0.012)
    disc(0.02, 1.08, 0.24, 0.13, 0.012, C.chrome, 20, "x")
    bx(0.12, 0.16, 0.12, -0.1, 1.04, 0.24, inox, 0.012)
with K.E.on(13.12):  # стиральная машина
    bx(0.6, 0.85, 0.56, 0, 0.44, 0.3, enamel, 0.012)
    disc(0, 0.42, 0.58, 0.19, 0.02, C.chrome, 22)
    disc(0, 0.42, 0.598, 0.145, 0.01, C.dark, 22)
    bx(0.52, 0.09, 0.012, 0, 0.78, 0.585, mat("wash_panel", 0xdfe1e2), cut=0)
    pan(0, 0.3, 0.2, 0.13, inox, 0.87)
    solid(0.6, 0.6, 0, 0.3)
with K.E.on(12.9, 1.55):
    shelves(1.2, 0.55, 0.26, 1, C.steel, back=False, sides=False, block=False)
    for k in range(6):
        pan(-0.48 + 0.19 * k, 0.13, 0.075, 0.12, rng.choice((inox, C.white, C.red)), 0.0)
        cyl(-0.46 + 0.19 * k, 0.13, 0.55, 0.55 + rng.uniform(0.1, 0.24), 0.05, rng.choice((C.white, C.blue, C.yellow, inox)), sides=10)
# правая сторона: нижние шкафы, посудомойка, верхние шкафы
top_m = mat("counter", 0x4a3a30)
for u, w_, kind in ((10.75, 0.6, "dish"), (11.6, 1.05, "box"), (12.45, 0.6, "fridge"), (13.4, 1.25, "box")):
    with K.W.on(u):
        if kind == "dish":
            bx(0.6, 0.84, 0.54, 0, 0.42, 0.28, enamel, 0.008)
            bx(0.56, 0.1, 0.01, 0, 0.76, 0.555, C.grey, cut=0)
            bx(0.62, 0.035, 0.6, 0, 0.86, 0.3, top_m, 0.005)
            solid(0.62, 0.6, 0, 0.3)
        elif kind == "fridge":
            bx(0.6, 1.3, 0.6, 0, 0.66, 0.32, inox, 0.012)
            bx(0.02, 0.6, 0.03, 0.24, 0.85, 0.64, C.dark, cut=0)
            solid(0.62, 0.64, 0, 0.32)
        else:
            cabinet(w_, 0.84, 0.54, C.beech, 3 if w_ > 1.1 else 2, C.chrome, top=top_m)
with K.W.on(11.45, 0.88):
    cyl(0, 0.3, 0, 0.17, 0.08, C.black, 0.06, 14)  # чайник
    pipe([(0.07, 0.03, 0.3), (0.13, 0.05, 0.3), (0.13, 0.14, 0.3), (0.05, 0.17, 0.3)], 0.01, C.black, 5)
    boxes(0.4, 0.3, [(0.3, 0.02, 0.2, 0xc39a66, 0)], 0)
with K.W.on(13.45, 0.88):
    bx(0.5, 0.012, 0.4, 0, 0.002, 0.3, inox, cut=0)
    bx(0.42, 0.01, 0.32, 0, 0.01, 0.3, C.grey, cut=0)
    pipe([(0, 0.0, 0.1), (0, 0.26, 0.1), (0, 0.28, 0.2), (0, 0.22, 0.24)], 0.012, C.chrome, 6)
for u, w_ in ((10.75, 0.8), (11.55, 0.8), (12.35, 0.8), (13.15, 0.8)):
    with K.W.on(u, 1.5):
        cabinet(w_, 0.72, 0.32, C.beech, 2, C.chrome, y=0.0, block=False)
for k in range(5):  # бутылки на подоконнике
    cyl(4.25 + 0.09 * k, 14.68, 1.0, 1.2, 0.03, mat("bottle_green", 0x2f7a5a), 0.025, 8)
with K.S.on(4.62):
    radiator(0.9, 0.55, y=0.18)
with place(5.0, 0, 13.95, 3.6):
    seat("cafe", cafe_chair)
with place(4.15, 0, 14.25):
    cyl(0, 0, 0, 0.42, 0.13, C.plastic, 0.16, 14)
    solid(0.3, 0.3)

finish("ground", 2048, 1.0)
