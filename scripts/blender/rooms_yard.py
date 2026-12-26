"""
Двор у входа и улица перед церковью: стена зала с арочными окнами, козырёк, мостовая, скамейки, туи, фасад с крестом,
пристройка, вывеска, ограда с воротами и калиткой, тротуар, дорога, фонари, машины и дома напротив.
Запуск: npm run rooms:build -- yard (--quick, --check). Двор — фото 12–16, фасад — фото организатора 22.12.2026.
Дома через дорогу и машины придуманы: на фото видны только забор и крыши. Небо, снегопад и дым рисует приложение.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from street_kit import *  # noqa: E402,F403

plaster = surf("wall_yard", 0xe9e6de, "BARK")
annex_w = surf("wall_annex", 0xe9e6de, "BARK")
plinth = surf("plinth_brick", 0x6b2a22, "BRICK")
pave = surf("paving", 0x8d8279, "PAVE")
pave_red = surf("paving_red", 0x8a4a3e, "PAVE")
snow = surf("snow", 0xe8eef6, "SNOW")
roof = surf("roof_red", 0x7a2a26, "PAINT")
fence = surf("fence_white", 0xdedcd5, "BARK")
house = surf("house_brick", 0xb9a184, "PAINT")
step_red = surf("step_red", 0x7c3323, "TILE33")
ROAD_MARKS = FAR
zebra = surf("zebra", 0xf2f0e6, "ROAD")
road, trod = surf("road", 0xaab2be, "ROAD"), surf("trodden", 0xd3dbe6, "TROD")
apron = surf("apron", 0x9a8f86, "PAVE")
tile_roof = surf("roof_annex", 0x5e2a30, "PAINT")
FX = -8.9  # плоскость стены
LOT = 28.8  # восточный край участка: стоянка (rooms_back.py)
Z_BACK, Z_FRONT, X_FAR, Z_GATE = 16.9, -8.4, -18.0, -17.0
EAVE = 3.75
VIEW = ("entry", "yard")
WALK["rooms"].append({"name": "Двор", "x0": X_FAR - 4, "x1": FX, "z0": Z_GATE + 0.2, "z1": Z_BACK + 1.6, "y": G, "h": 9.0, "sees": list(VIEW)})
WALK["rooms"].append({"name": "Улица", "x0": -44.0, "x1": LOT, "z0": -32.6, "z1": Z_GATE, "y": G, "h": 9.0, "sees": list(VIEW)})
WALK["rooms"].append({"name": "Улица", "x0": FX, "x1": 13.2, "z0": Z_GATE, "z1": Z_FRONT, "y": G, "h": 9.0, "sees": list(VIEW)})
zone(X_FAR, FX, Z_GATE + 0.4, Z_BACK + 1.6, G, 9.0)
eye = P(-14, 1.4, 2)
W = Side(type("R", (), dict(name="Двор", x0=FX - 9, x1=FX, z0=Z_FRONT, z1=Z_BACK, y=G, h=9.0, mid=eye)), "E")

# ---------- стена церкви ----------
YARD_Z = [-(8.6 - 4.2 - i * 2.35) for i in range(5)]  # те же окна, что в build_venue.py
glow, bar = mat("window_warm", 0xffb068, emit=0.8), mat("window_frame", 0x2a2422)
PL = 0.75
DOOR = (9.3, 10.7)
W.holes.append((*DOOR, 0.3, 2.72))
W.holes.append((14.18, 15.02, 0.17, 2.23))  # вторая дверь
for zc in YARD_Z:
    arch_window(W, zc - 0.85, zc + 0.85, 1.2, 3.15, plaster, 0.18, glow, bar)
    light("AREA", "window_spill", W.at(zc, 2.1, 0.12), 30, 0xffc98a, W.at(zc, 0, 3), size=1.3)
for lo, hi, m in ((0, PL, plinth), (PL, EAVE - G, plaster)):
    holes = [(a, b, max(lo, c), min(hi, d)) for a, b, c, d in W.holes if d > lo and c < hi]
    SURF.append(holed_wall("WALLS", "wall_yard", lambda u, y: W.at(u, y), (*W.span, lo, hi), holes, m, eye))
for a, b in ((Z_FRONT, DOOR[0] - 0.5), (DOOR[1] + 0.5, 14.1), (15.1, Z_BACK)):
    W.slab(a, b, PL - 0.015, PL + 0.02, 0, 0.03, C.grey)
# свес, водосток, снег на кромке крыши
bx(0.55, 0.06, Z_BACK - Z_FRONT, FX - 0.2, EAVE + 0.02, (Z_BACK + Z_FRONT) / 2, C.white, cut=1.2)
pipe([(FX - 0.5, EAVE + 0.02, Z_FRONT), (FX - 0.5, EAVE + 0.02, Z_BACK)], 0.06, C.plastic, 6)
for z in (Z_FRONT + 0.35, 12.75):
    pipe([(FX - 0.48, EAVE - 0.02, z), (FX - 0.08, EAVE - 0.4, z), (FX - 0.08, G + 0.15, z), (FX - 0.25, G + 0.05, z)], 0.05, C.plastic, 7)
n = 10
arc_x = [FX - 0.45 + 9.3 * t for t in (0, 0.02, 0.05, 0.1, 0.18, 0.28, 0.4, 0.55, 0.75, 1.0)]
arc_y = [EAVE + 0.1 + 3.4 * (1 - (1 - t) ** 2.1) ** 0.6 for t in (0, 0.02, 0.05, 0.1, 0.18, 0.28, 0.4, 0.55, 0.75, 1.0)]
for (xa, ya), (xb, yb) in zip(zip(arc_x, arc_y), list(zip(arc_x, arc_y))[1:]):
    SURF.append(flat_to("ROOF", "roof", [P(xa, ya, Z_FRONT), P(xb, yb, Z_FRONT), P(xb, yb, Z_BACK), P(xa, ya, Z_BACK)], snow if ya > EAVE + 0.5 else roof, P(-14, 30, 4)))
# тот же скат с другой стороны и стена под ним: их видно с улицы
for (xa, ya), (xb, yb) in zip(zip(arc_x, arc_y), list(zip(arc_x, arc_y))[1:]):
    FAR.append(flat_to("ROOF", "roof", [P(-xa, ya, Z_FRONT), P(-xb, yb, Z_FRONT), P(-xb, yb, Z_BACK), P(-xa, ya, Z_BACK)], snow if ya > EAVE + 0.5 else roof, P(14, 30, 4)))
FAR.append(holed_wall("WALLS", "side_far", lambda z, y: P(-FX, y, z), (Z_FRONT, Z_BACK, G, EAVE), [(8.36, 9.28, G, 2.08)], plaster, P(30, 2, 0)))  # проём двери на стоянку (rooms_ground.py)
# кромка снега на крыше: неровный валик, ряды черепицы под ним и сосульки
sheet_up(44, 4, lambda i, j: (FX - 0.42 + 0.75 * j, EAVE + 0.13 + (0.0 if j == 0 else (0.16 + 0.05 * wave(i * 25, 2)) * (0.8 if j < 0.3 else 1)) + 0.75 * j * 1.15 * (1 - 0.35 * j), Z_FRONT + (Z_BACK - Z_FRONT) * i))
icicles((FX - 0.52, EAVE - 0.04, Z_FRONT + 0.2), (FX - 0.52, EAVE - 0.04, Z_BACK - 0.2), 74, 0.34, 3)
lights_along([(FX - 0.55, EAVE - 0.02, Z_FRONT + 0.1), (FX - 0.55, EAVE - 0.02, Z_BACK - 0.1)], 3.2, 0.07)

# фронтоны: дуга с уступом к коньку, как на фото
RISE = 3.95
shoulder = lambda t: 0.84 * (1 - (1 - t) ** 2.1) ** 0.6
half = [(FX - a_ * FX, EAVE + q * RISE) for a_, q in [(0, 0), (0.012, 0.13)] + [(t, shoulder(t)) for t in (0.04, 0.08, 0.14, 0.22, 0.32, 0.44, 0.56, 0.68, 0.78)] + [(0.84, 0.86), (0.89, 0.905), (0.925, 0.96), (0.96, 0.99), (1, 1)]]
outline_ = half + [(-x, y) for x, y in half[-2::-1]]
FAR.append(flat_to("WALLS", "gable", [P(FX, G, Z_FRONT), P(-FX, G, Z_FRONT)] + [P(x, y, Z_FRONT) for x, y in outline_[::-1]], plaster, P(-10, 2, Z_FRONT - 20)))
# задний фронтон с проёмом двери на чердак (rooms_back.py)
cut_poly(lambda x, y: P(x, y, Z_BACK), [(FX, G), (-FX, G)] + outline_[::-1], [(-1.1, -0.25, 3.6, 5.57)], plaster, P(-10, 2, Z_BACK + 20))
for z0_, z1_, to in ((Z_FRONT - 0.09, Z_FRONT + 0.3, SMALL), (Z_BACK - 0.3, Z_BACK + 0.09, SMALL)):  # красная кромка и снег по дуге
    for lift_, m in ((0.03, mat("roof_edge", 0x7a2a26)), (0.05, lump)):
        n_ = len(outline_) - 1
        sheet_up(n_ * 2, 3, lambda i, j: (lambda k, f_: (outline_[k][0] + (outline_[k + 1][0] - outline_[k][0]) * f_, outline_[k][1] + (outline_[k + 1][1] - outline_[k][1]) * f_ + lift_ + (0.1 * math.sin(j * math.pi) ** 0.5 * (0.8 + 0.4 * wave(i * 40, z0_)) if m is lump else 0), z0_ + (z1_ - z0_) * j))(min(n_ - 1, int(i * n_)), i * n_ - min(n_ - 1, int(i * n_))), m)
lights_along([(x, y - 0.06, Z_FRONT - 0.13) for x, y in outline_[1:-1]], 3.4, 0.05)
# крест от пристройки до самого верха
cross_m = mat("cross_wood", 0x3b2a26)
bx(0.24, 4.6, 0.12, 0, EAVE + RISE - 2.2, Z_FRONT - 0.09, cross_m, 0.01, cut=0.5)
bx(1.75, 0.22, 0.14, 0, EAVE + RISE - 1.35, Z_FRONT - 0.1, cross_m, 0.01, cut=0.5)
bx(1.72, 0.05, 0.13, 0, EAVE + RISE - 1.22, Z_FRONT - 0.1, lump, 0.02, cut=0.4)
FAR_W = Side(type("R", (), dict(name="Улица", x0=FX, x1=-FX, z0=Z_FRONT, z1=Z_BACK, y=G, h=9.0, mid=P(0, 1, -20)))(), "S")
bx(6.0, 0.6, 0.07, -5.95, G + 0.3, Z_FRONT - 0.035, mat("plinth_paint", 0x6b2a22), cut=0.8)
pipe([(FX + 0.12, EAVE - 0.1, Z_FRONT - 0.09), (FX + 0.12, G + 0.1, Z_FRONT - 0.09)], 0.05, C.plastic, 7)

# ---------- вход ----------
porch = [(-10.55, 8.95), (FX, 8.95), (FX, 11.05), (-10.55, 11.05)]
py = -0.13
SURF.append(flat_to("FLOOR", "porch", [P(x, py, z) for x, z in porch], step_red, P(-10, 3, 10)))
for a, b in ((porch[0], porch[1]), (porch[3], porch[0]), (porch[2], porch[3])):
    SURF.append(flat_to("FLOOR", "porch_side", [P(a[0], G, a[1]), P(b[0], G, b[1]), P(b[0], py, b[1]), P(a[0], py, a[1])], step_red, P(-11.5 if a[0] != FX and b[0] != FX else -10, 0, 10 + (a[1] + b[1] - 20) * 3)))
step(-10.55, FX, 8.95, 11.05, py)
with place(-9.55, py + 0.008, 10.0):
    bx(0.8, 0.014, 1.2, 0, 0, 0, C.black, 0.004, cut=0.4)
amber, arm = mat("canopy_amber", 0x9a5a1e, emit=0.12), C.plastic
cz0, cz1, cy, N = 8.75, 11.45, 2.62, 12
curve = lambda t: (FX - 1.35 * t, cy + 0.42 * math.cos(t * math.pi / 2) ** 0.8 - 0.02)
put(grid("DECOR", "canopy", N, 6, lambda i, j: P(curve(j)[0], curve(j)[1], cz0 + (cz1 - cz0) * i), amber))
put(grid("DECOR", "canopy_snow", N, 4, lambda i, j: P(curve(j * 0.72)[0], curve(j * 0.72)[1] + 0.035 + 0.03 * math.sin(math.pi * min(1, i * 1.02)), cz0 + 0.03 + (cz1 - cz0 - 0.06) * i), mat("snow_lump", 0xeef3fa)))
for z in (cz0, (cz0 + cz1) / 2, cz1):
    pipe([(*curve(k / 8), z) for k in range(9)], 0.016, arm, 5)
    pipe([(FX, cy - 0.02, z), (*curve(1.0), z)], 0.014, arm, 5)
for z in (cz0 + 0.02, cz1 - 0.02):
    pipe([(FX - 0.02, cy - 0.85, z), (FX - 0.35, cy - 0.7, z), (FX - 0.62, cy - 0.32, z), (FX - 0.7, cy - 0.02, z)], 0.014, arm, 5)
    pipe([(FX - 0.02, cy - 0.85, z), (FX - 0.02, cy, z)], 0.014, arm, 5)
pipe([(curve(1.0)[0], curve(1.0)[1], cz0), (curve(1.0)[0], curve(1.0)[1], cz1)], 0.018, arm, 5)
light("AREA", "vestibule", P(FX - 0.05, 1.3, 10), 46, 0xfff4e4, P(-12, -0.3, 10), size=1.2)
light("POINT", "canopy_lamp", P(FX - 0.5, 2.35, 10), 40, 0xffc27a, shadow_soft_size=0.12)
for k in range(28):  # гирлянда по краю козырька
    BULBS.append(P(curve(1.0)[0] - 0.02, curve(1.0)[1] - 0.05 - 0.05 * abs(math.sin(k * 0.9)), cz0 + (cz1 - cz0) * k / 27))
with W.on(12.55, 3.35, 0.02):  # камера на углу
    bx(0.09, 0.09, 0.24, 0, 0, 0.2, C.plastic, 0.012, cut=0)
    pipe([(0, 0.05, 0), (0, 0.05, 0.12)], 0.02, C.plastic, 6)
    disc(0, 0, 0.32, 0.03, 0.004, C.black, 10)
for u in (7.3, -7.2):
    with W.on(u, 2.75):
        outdoor_unit()
for u in (8.2, 12.0):
    W.slab(u - 0.1, u + 0.1, 0.32, 0.52, 0, 0.015, C.grey)
# вторая белая дверь с маленьким козырьком
with W.on(14.6):
    bx(1.0, 0.16, 0.8, 0, 0.08, 0.4, C.grey)
    for s in (-1, 1):
        bx(0.07, 2.2, 0.09, s * 0.46, 1.2, 0.045, C.plastic, 0.004)
        pipe([(s * 0.55, 1.9, 0.02), (s * 0.55, 2.1, 0.4), (s * 0.55, 2.42, 0.62)], 0.012, arm, 5)
    put(grid("DECOR", "canopy_small", 8, 3, lambda i, j: P(-0.62 + 1.24 * i, 2.42 + 0.16 * math.sin(math.pi * i), 0.02 + 0.66 * j), mat("canopy_grey", 0xb9c0c4)))
inner, inner_floor = surf("wall_white", 0xf4f3ef, "PAINT"), surf("tile_grey", 0xb9b7b1, "TILE33")
step(FX - 0.85, FX, 14.1, 15.1, G + 0.165)
closet(W, 14.6, lambda w, h, s: pvc_door(w, h, solid_low=True), "side", store(21, C.oak), 0.84, 2.04, (1.4, 1.2, 2.4), y=0.17, wall=inner, floor=inner_floor, ceil_=inner, turn_=100)

# ---------- пристройка со стороны улицы ----------
az0, ax0, ax1, AH = -12.6, -3.0, 7.8, 2.95
walls(ax0, ax1, az0, Z_FRONT, G, AH - G, annex_w, FAR)
brick_f = surf("plinth_annex", 0x6b2a22, "BRICK")
for a_, b_, to in (((ax0 - 0.05, az0 - 0.05), (ax1 + 0.05, az0 - 0.05), (0, 0, -40)), ((ax0 - 0.05, az0 - 0.05), (ax0 - 0.05, Z_FRONT), (-40, 0, -10)), ((ax1 + 0.05, az0 - 0.05), (ax1 + 0.05, Z_FRONT), (40, 0, -10))):
    FAR.append(flat_to("WALLS", "plinth_annex", [P(a_[0], G, a_[1]), P(b_[0], G, b_[1]), P(b_[0], G + 0.62, b_[1]), P(a_[0], G + 0.62, a_[1])], brick_f, P(*to)))
bx(ax1 - ax0 + 0.14, 0.03, 0.07, (ax0 + ax1) / 2, G + 0.635, az0 - 0.035, C.grey, cut=0.8)
hip_roof(ax0, ax1, az0, Z_FRONT + 2.0, AH, 1.5, tile_roof, 0.35, 1.0, 0.24, gutter=C.white, seed=5, far=FAR)
for x in (ax0 - 0.3, ax1 + 0.3):  # водостоки по углам
    pipe([(x, AH - 0.08, az0 - 0.35), (x * 0.985, AH - 0.4, az0 - 0.07), (x * 0.985, G + 0.12, az0 - 0.07), (x * 0.985, G + 0.04, az0 - 0.25)], 0.045, C.white, 7)
for x, w, skew in ((6.05, 1.7, 0), (3.65, 1.7, 0), (0.7, 2.6, 0.8)):
    with place(x, G + 1.0, az0, math.pi):
        lit_window(w, 1.42, True, mat("window_dark", 0x2a2422), 2, True, 1 if skew else 0, skew)
        light("AREA", "annex_spill", STACK[-1] @ P(0.2, 0.8, 0.2), 26, 0xffbe78, STACK[-1] @ P(0.2, 0.2, 4), size=1.2)
    if not skew:  # свеча-дуга на подоконнике видна силуэтом
        for k in range(7):
            q = abs(k - 3)
            BULBS.append(P(x + (k - 3) * 0.1, G + 1.42 - q * 0.045, az0 - 0.03))
lights_along([(ax0 - 0.33, AH - 0.03, Z_FRONT), (ax0 - 0.33, AH - 0.03, az0 - 0.38), (ax1 + 0.33, AH - 0.03, az0 - 0.38)], 4.0, 0.06)
with place(-3.0, G + 1.72, az0 + 1.9, -math.pi / 2):  # наружный блок кондиционера на торце
    outdoor_unit()

# вывеска на двух белых столбах; надписи — с самой вывески
plank_m, letter_m = mat("sign_wood", 0x3a2a22, 0.8), mat("sign_text", 0xe9e2d2, emit=0.3)
with place(-3.6, G, -14.6, math.pi):
    for s in (-1, 1):
        cyl(s * 1.22, 0, 0, 2.95, 0.075, C.white, sides=9)
        bx(0.2, 0.06, 0.2, s * 1.22, 2.97, 0, lump, 0.025, cut=0)
    pts5 = [(-1.16, 2.05), (1.16, 2.05), (1.16, 2.72), (0, 2.92), (-1.16, 2.72)]
    put(recalc(add("DECOR", "sign_wood", [P(x, y, d) for d in (0.04, -0.04) for x, y in pts5], [tuple(range(5)), tuple(range(9, 4, -1))] + [(i, 5 + i, 5 + (i + 1) % 5, (i + 1) % 5) for i in range(5)], plank_m)))
    for y, h_ in ((1.84, 0.27), (1.5, 0.3), (1.17, 0.25)):
        bx(2.32, h_, 0.07, 0, y, 0, plank_m, 0.008, cut=0.5)
    for y in (2.7, 2.55, 2.38, 2.2, 1.88, 1.78, 1.55, 1.43, 1.2, 1.1):  # щели и волокна досок
        bx(2.2, 0.006, 0.004, 0.02 * math.sin(y * 9), y, 0.041, mat("sign_groove", 0x1e1512), cut=0)
    for txt, y, size_ in (("христианская миссия", 2.66, 0.115), ("«СПАСЕНИЕ»", 2.51, 0.135), ("ДОМ МОЛИТВЫ", 2.2, 0.255), ("ПЯТНИЦА 18:00", 1.8, 0.135), ("СУББОТА 17:00", 1.52, 0.125), ("(молодежное)", 1.4, 0.095), ("ВОСКРЕСЕНИЕ 10:00", 1.13, 0.135)):
        words(txt, size_, letter_m, 0, y, 0.052, font=FONT)
    for (xa, ya), (xb, yb) in (((-1.2, 2.72), (0, 2.93)), ((0, 2.93), (1.2, 2.72))):
        sheet_up(6, 3, lambda i, j: (xa + (xb - xa) * i, ya + (yb - ya) * i + 0.01 + 0.07 * math.sin(j * math.pi) ** 0.6, (j - 0.5) * 0.12))
    for y in (1.99, 1.66, 1.305):
        bx(2.28, 0.03, 0.085, 0, y, 0, lump, 0.012, cut=0.5)
    pipe([(-0.5, 2.95, 0), (-0.5, 3.12, 0.12), (-0.5, 3.12, 0.36)], 0.012, iron, 5)
    pipe([(0.5, 2.95, 0), (0.5, 3.12, 0.12), (0.5, 3.12, 0.36)], 0.012, iron, 5)
    for x in (-0.5, 0.5):
        bx(0.2, 0.05, 0.1, x, 3.1, 0.4, iron, 0.01, cut=0)
        bx(0.16, 0.015, 0.07, x, 3.07, 0.4, lamp_lit, cut=0)
    light("AREA", "sign_lamp", STACK[-1] @ P(0, 3.05, 0.55), 16, 0xffd9a8, STACK[-1] @ P(0, 1.9, 0), size=0.9)
    solid(2.6, 0.3)

# ---------- земля ----------


def ground(x0, x1, z0, z1, m, y=G):
    SURF.append(flat_to("FLOOR", "ground", [P(x0, y, z0), P(x1, y, z0), P(x1, y, z1), P(x0, y, z1)], m, P((x0 + x1) / 2, 9, (z0 + z1) / 2)))


BED = [(X_FAR + 0.4, 24.2), (X_FAR + 0.6, 18.5), (X_FAR + 1.5, 12.0), (X_FAR + 0.4, 8.0), (X_FAR + 0.7, 1.5), (X_FAR + 1.9, -2.6), (X_FAR + 0.3, -7.5), (X_FAR + 0.8, Z_GATE)]  # белый бордюр зигзагом
ground(-26, FX, Z_GATE - 0.1, 24.2, pave)
FAR.append(flat_to("FLOOR", "garden", [P(FX, G + 0.02, Z_GATE), P(13.2, G + 0.02, Z_GATE), P(13.2, G + 0.02, Z_FRONT), P(FX, G + 0.02, Z_FRONT)], snow, P(0, 9, -12)))


def fields(x0, x1, z0, z1, y, cell=2.4, rough=0.16):
    """Снежное поле вдали: свет в вершинах, картинку света на него не тратим."""
    nu, nv = max(2, int((x1 - x0) / cell)), max(2, int((z1 - z0) / cell))
    edge = lambda i, j: min(1.0, 6 * min(i, 1 - i, j, 1 - j))
    sheet_up(nu, nv, lambda i, j: (x0 + (x1 - x0) * i, y + rough * edge(i, j) * (0.4 + wave(x0 + (x1 - x0) * i, z0 + (z1 - z0) * j, 4.0)), z0 + (z1 - z0) * j))


fields(-60, 40, 38.2, 56, G)
fields(-60, -26, Z_GATE, 38.2, G)
fields(LOT + 0.2, 42, Z_GATE, 38.2, G)
ZK, ZR, ZF = -22.6, -29.2, -32.6  # кромка тротуара, дальняя кромка дороги, заборы напротив
fields(-62, 42, -58, ZF, G, 2.6, 0.2)


def far_ground(x0, x1, z0, z1, m, y=G):
    FAR.append(flat_to("FLOOR", "street", [P(x0, y, z0), P(x1, y, z0), P(x1, y, z1), P(x0, y, z1)], m, P((x0 + x1) / 2, 9, (z0 + z1) / 2)))


far_ground(-62, -16.6, ZK, Z_GATE - 0.1, trod)
far_ground(-16.6, -7.9, ZK, Z_GATE - 0.1, apron)
far_ground(-7.9, 20.6, ZK, Z_GATE - 0.1, trod)
far_ground(20.6, 25.2, ZK, Z_GATE - 0.1, apron)
far_ground(25.2, 42, ZK, Z_GATE - 0.1, trod)
far_ground(-62, 42, ZR, ZK - 0.15, road, G - 0.1)
far_ground(-62, 42, ZF, ZR - 0.15, trod)
kerb = mat("kerb", 0xaaa79f)
for a_, b_, z, low in ((-62, -16.6, ZK - 0.075, 0), (-16.6, -7.9, ZK - 0.075, 0.06), (-7.9, 20.6, ZK - 0.075, 0), (20.6, 25.2, ZK - 0.075, 0.06), (25.2, 42, ZK - 0.075, 0), (-62, 42, ZR - 0.075, 0)):
    n_ = round((b_ - a_) / 2)
    for k in range(n_):
        bx((b_ - a_) / n_ - 0.012, 0.17, 0.15, a_ + (b_ - a_) * (k + 0.5) / n_, G - 0.075 - low, z, kerb, 0.012, cut=0)
for z in (-12.5, -5.5, 1.5, 8.2, 14.6):  # красные полосы мостовой
    SURF.append(flat_to("FLOOR", "band", [P(X_FAR + 1.2, G + 0.004, z), P(FX - 0.6, G + 0.004, z - 1.8), P(FX - 0.6, G + 0.004, z - 1.35), P(X_FAR + 1.2, G + 0.004, z + 0.45)], pave_red, P(-13, 9, z)))
g = random.Random(4)
for (xa, za), (xb, zb) in zip(BED, BED[1:]):
    ln, a = math.hypot(xb - xa, zb - za), math.atan2(-(zb - za), xb - xa)
    with place((xa + xb) / 2, G, (za + zb) / 2, a):
        bx(ln + 0.05, 0.17, 0.16, 0, 0.085, 0, C.white, 0.02, cut=0.7)
        bx(ln, 0.03, 0.15, 0, 0.183, 0, mat("snow_lump", 0xeef3fa), 0.012, cut=0.7)
    with place((xa + xb) / 2 - 1.05, G, (za + zb) / 2, a):
        solid(ln + 0.9, 2.1 * abs(math.sin(a)) + 0.1)
    SURF.append(flat_to("FLOOR", "bed", [P(-26, G + 0.12, za), P(xa - 0.07, G + 0.12, za), P(xb - 0.07, G + 0.12, zb), P(-26, G + 0.12, zb)], snow, P(-20, 9, (za + zb) / 2)))
# сугробы вдоль бордюра и у стены
for k in range(26):
    t = k / 25
    z = 17 - 33 * t
    x = next(xa + (xb - xa) * (z - za) / (zb - za) for (xa, za), (xb, zb) in zip(BED, BED[1:]) if zb <= z <= za) - g.uniform(0.7, 1.6)
    r = g.uniform(0.5, 1.1)
    put(grid("DECOR", "drift", 8, 4, lambda i, j, x=x, z=z, r=r: P(x + r * j * math.cos(i * 2 * math.pi), G + 0.1 + 0.26 * r * math.cos(j * math.pi / 2), z + r * 1.5 * j * math.sin(i * 2 * math.pi)), lump))

# тропинка от ворот к двери, снег, сметённый к стене, и всё, что оживляет двор
def swept(z0, z1):
    sheet_up(round((z1 - z0) / 0.7), 5, lambda i, j: (FX - 0.02 - (0.75 + 0.2 * wave(3, i * (z1 - z0))) * j, G - 0.02 + (0.24 + 0.09 * wave(1, i * (z1 - z0))) * (1 - j) ** 1.4 * min(1, 7 * i, 7 * (1 - i)), z0 + (z1 - z0) * i))


swept(Z_FRONT, 7.2)
swept(12.2, 13.9)
sheet_up(12, 5, lambda i, j: (-10.5 + 1.6 * i, py + 0.004 + 0.05 * math.sin(j * math.pi) * min(1, 5 * i, 5 * (1 - i)), 10.75 + 0.28 * j))
footprints([(-12.9, -16.4), (-12.3, -9.0), (-11.7, -1.0), (-11.2, 6.0), (-10.9, 8.7)], G + 0.006, 0.37, 0.1, 2)
footprints([(-12.4, 7.6), (-13.5, 2.5), (-13.2, -5.0), (-13.9, -15.8)], G + 0.006, 0.39, 0.1, 5)
footprints([(-11.4, 11.4), (-14.8, 9.2), (-16.4, 6.2)], G + 0.006, 0.34, 0.09, 7)
snowman(-16.9, -8.6, G, 0.75)
drift(-16.5, -7.4, 0.7, 0.2, G, seed=2)
spruce(-17.2, -13.6, 5.4, 1.75, G, 5, lights=True, toys=True, snow=0.42)  # ёлка у ворот
drift(-17.2, -13.6, 1.35, 0.24, G, seed=4)
for k, (z, y0_, y1_) in enumerate(((-4.6, 3.35, 3.3), (1.0, 3.35, 3.4), (6.6, 3.35, 3.3))):  # гирлянды через двор
    xb_ = -18.6
    cyl(xb_, z, G, y1_ + 0.12, 0.045, iron, 0.035, 7)
    bulb((xb_, y1_ + 0.16, z), 0.06, iron)
    lights_along([(FX - 0.06 + (xb_ - FX) * t, y0_ + (y1_ - y0_) * t - 2.2 * t * (1 - t), z) for t in (q / 12 for q in range(13))], 2.4, 0.0, -0.05)
    light("POINT", "festoon", P(-13.7, 2.55, z), 26, 0xffc27a, shadow_soft_size=0.5)
with place(FX - 0.35, G, 7.95, -math.pi / 2):  # лопата и метла у стены
    pipe([(0.0, 0.3, 0.02), (0.02, 1.4, -0.26)], 0.015, C.oak, 5)
    bx(0.4, 0.36, 0.02, 0, 0.18, 0.05, C.blue, 0.01, cut=0)
    pipe([(0.45, 0.3, 0.0), (0.42, 1.45, -0.26)], 0.013, C.oak, 5)
    cyl(0.45, 0.0, 0.0, 0.34, 0.11, mat("broom", 0xb08a3a), 0.025, 9)
bin_(-11.3, 12.1, G)
for u, y in ((8.55, 2.5), (11.6, 2.5)):  # фонари по сторонам двери
    with W.on(u, y + 0.3):
        bx(0.1, 0.16, 0.05, 0, 0, 0.025, iron, 0.006, cut=0)
        pipe([(0, 0.04, 0.03), (0, 0.1, 0.12), (0, 0.04, 0.2)], 0.012, iron, 5)
        bx(0.13, 0.2, 0.13, 0, -0.1, 0.2, lamp_lit, 0.01, cut=0)
        for a_ in (-1, 1):
            for b_ in (-1, 1):
                bx(0.012, 0.21, 0.012, a_ * 0.066, -0.1, 0.2 + b_ * 0.066, iron, cut=0)
        bx(0.18, 0.03, 0.18, 0, 0.015, 0.2, iron, 0.01, cut=0)
        bx(0.17, 0.05, 0.17, 0, 0.05, 0.2, lump, 0.02, cut=0)
        light("POINT", "wall_lantern", STACK[-1] @ P(0, -0.1, 0.36), 14, 0xffc27a, shadow_soft_size=0.08)

# ---------- скамейки ----------
wood_kinds.add("bench_wood")
bw = mat("bench_wood", 0x4a2f22)
for z in (3.3, 5.5):
    with place(X_FAR + 1.45, G, z, math.pi / 2):
        for k in range(3):
            bx(1.9, 0.035, 0.11, 0, 0.45, 0.02 + k * 0.125, bw, 0.006, cut=0.6)
        for k in range(2):
            bx(1.9, 0.1, 0.03, 0, 0.66 + k * 0.15, -0.09 - k * 0.03, bw, 0.006, cut=0.6)
        bx(1.86, 0.03, 0.3, 0, 0.482, 0.14, lump, 0.012, cut=0.5)
        for x in (-0.75, 0.75):
            pipe([(x, 0, 0.26), (x, 0.44, 0.27), (x, 0.44, -0.04), (x, 0.86, -0.13)], 0.018, C.steel, 5)
            pipe([(x, 0, -0.06), (x, 0.44, -0.04)], 0.018, C.steel, 5)
        solid(1.95, 0.5, 0, 0.1)
        for x in (-0.55, 0.0, 0.55):
            p = STACK[-1] @ P(x, 0, 0.16)
            WALK["spots"].append({"kind": "seat", "x": p.x, "y": p.z, "z": -p.y, "yaw": math.pi / 2})


# ---------- деревья ----------


for x, z, h, r, s, li in ((-19.2, 14.2, 5.2, 0.75, 1, False), (-18.7, 7.6, 6.6, 0.85, 2, True), (-19.3, 5.9, 5.0, 0.7, 3, False), (-19.0, 1.6, 6.4, 0.85, 4, True), (-19.6, -0.4, 4.6, 0.65, 5, False), (-19.0, -4.4, 5.8, 0.8, 6, True), (-19.4, -6.1, 5.2, 0.7, 7, False), (-19.0, -10.2, 4.0, 0.6, 8, False), (-7.9, -9.6, 3.2, 0.6, 9, True)):
    thuja(x, z, h, r, s, li)


for x, z, h, s in ((-20.8, 3.6, 8.5, 3), (-21.6, 10.5, 7.5, 8), (-20.5, -13.0, 7.0, 21)):
    bare(x, z, h, s)

# ---------- ограда, соседний дом, ворота ----------
FXX = -22.6
SURF.append(flat_to("WALLS", "fence", [P(FXX, G, Z_GATE), P(FXX, G, 38), P(FXX, G + 2.0, 38), P(FXX, G + 2.0, Z_GATE)], fence, eye))
bx(0.3, 0.06, 38 - Z_GATE, FXX, G + 2.03, (38 + Z_GATE) / 2, lump, 0.02, cut=1.5)
for k in range(12):  # косые подпорки и колючая проволока
    z = -15 + k * 4.6
    pipe([(FXX + 0.05, G + 1.6, z), (FXX + 0.95, G + 0.1, z)], 0.035, C.dark, 5)
    pipe([(FXX, G + 2.0, z), (FXX, G + 2.5, z)], 0.02, C.dark, 4)
for y in (2.2, 2.45):
    pipe([(FXX, G + y, Z_GATE), (FXX, G + y, 38)], 0.007, C.dark, 3)
hx0, hx1, hz0, hz1, hh = -33, -25.2, 2.5, 13.5, 5.6
for pts, to in (([(hx1, G, hz0), (hx1, G, hz1), (hx1, hh, hz1), (hx1, hh, hz0)], eye), ([(hx0, G, hz0), (hx1, G, hz0), (hx1, hh, hz0), (hx0, hh, hz0)], P(-29, 1, -20))):
    SURF.append(flat_to("WALLS", "house", [P(*q) for q in pts], house, to))
rx, rz = (hx0 + hx1) / 2, (hz0 + hz1) / 2
for pts, to in (([(hx1 + 0.5, hh, hz0 - 0.5), (hx1 + 0.5, hh, hz1 + 0.5), (rx, hh + 2, hz1 - 3), (rx, hh + 2, hz0 + 3)], (0, 30, rz)), ([(hx0 - 0.5, hh, hz0 - 0.5), (hx1 + 0.5, hh, hz0 - 0.5), (rx, hh + 2, hz0 + 3)], (rx, 30, -40))):
    SURF.append(flat_to("ROOF", "house_roof", [P(*q) for q in pts], snow, P(*to)))
for z, y, on in ((5.0, 3.6, True), (8.2, 3.6, False), (11.2, 3.6, False), (5.0, 0.9, False), (11.2, 0.9, False)):
    bx(0.06, 1.35, 1.25, hx1 + 0.02, y + 0.67, z, glow if on else mat("window_off", 0x33455f, emit=0.55), cut=0)
    for k in (-0.62, 0, 0.62):
        bx(0.05, 1.4, 0.06, hx1 + 0.06, y + 0.67, z + k, C.white, cut=0)
# соседний дом ближе: рустованные углы, водосток, прожектор и кондиционер
quoin = mat("quoin", 0x7a4a38)
for k in range(18):
    bx(0.06, 0.26, 0.34 if k % 2 else 0.22, hx1 + 0.03, G + 0.2 + k * 0.32, hz0 + (0.17 if k % 2 else 0.11), quoin, 0.006, cut=0)
    bx(0.34 if k % 2 else 0.22, 0.26, 0.06, hx1 - (0.17 if k % 2 else 0.11), G + 0.2 + k * 0.32, hz0 - 0.03, quoin, 0.006, cut=0)
pipe([(hx1 + 0.45, hh - 0.02, hz0 - 0.4), (hx1 + 0.45, hh - 0.02, hz1 + 0.4)], 0.055, C.white, 6)
pipe([(hx1 + 0.42, hh - 0.05, hz1), (hx1 + 0.08, hh - 0.45, hz1 - 0.1), (hx1 + 0.08, 1.4, hz1 - 0.1)], 0.045, C.white, 6)
icicles((hx1 + 0.48, hh - 0.06, hz0), (hx1 + 0.48, hh - 0.06, hz1), 26, 0.4, 8)
bx(0.12, 0.12, 0.2, hx1 + 0.12, 3.4, 6.1, lamp_lit, 0.02, cut=0)
light("SPOT", "neighbour_flood", P(hx1 + 0.3, 3.4, 6.1), 240, 0xfff0cf, P(-19, 0, 5.0), spot_size=1.9, spot_blend=1, shadow_soft_size=0.05)
with place(hx1 + 0.02, 2.5, 8.2, math.pi / 2):
    outdoor_unit()
# на белом заборе облетела штукатурка — видна кладка
g3 = random.Random(16)
for k in range(9):
    for c_ in range(2 + k % 2):
        bx(0.012, 0.062, 0.2, FXX + 0.006, G + 1.62 - k * 0.075, -2.9 + 0.11 * k + c_ * 0.215 - 0.1 * (k % 2), mat(f"old_brick{g3.randrange(3)}", (0xa98f6c, 0xb79f7c, 0x97795a)[g3.randrange(3)]), cut=0)

# ограда вдоль улицы: рисунок с фото — дуга на два прута, три прута с навершиями
white_f, red_f = mat("fence_base", 0xe6e2d8), mat("fence_red", 0x8e342a)
arc_fence(-26, -16.25, Z_GATE, G, white=white_f, red=red_f)
arc_fence(-8.3, 13.2, Z_GATE, G, white=white_f, red=red_f)
for x in (-16.12, -9.8, -8.42):
    bx(0.2, 2.15, 0.2, x, G + 1.075, Z_GATE, iron, 0.012, cut=0.5)
    bx(0.26, 0.04, 0.26, x, G + 2.17, Z_GATE, iron, 0.01, cut=0)
    sheet_up(5, 5, lambda i, j: (x + (i - 0.5) * 0.26, G + 2.19 + 0.13 * math.sin(i * math.pi) ** 0.6 * math.sin(j * math.pi) ** 0.6, Z_GATE + (j - 0.5) * 0.26))
for id_, x0, x1, t in (("gate_a", -15.98, -12.97, 100), ("gate_b", -9.94, -12.97, -100)):
    door(id_, (x0, Z_GATE), (x1, Z_GATE), 1.95, t, lambda w, h, id_=id_: church_gate(w, h, id_ == "gate_a"), y=G, opened=False, pair="gate")


def wicket(w, h):
    """Калитка рядом с воротами."""
    for x in (0.02, w - 0.02):
        bx(0.04, 1.72, 0.04, x, 0.95, 0, iron, cut=0.6)
    for y in (0.12, 0.72, 1.62):
        bx(w - 0.04, 0.045, 0.04, w / 2, y, 0, iron, cut=0.6)
    bx(w - 0.06, 0.56, 0.03, w / 2, 0.42, 0, iron, cut=0.6)
    for k in range(1, 8):
        bx(0.018, 0.92, 0.018, w * k / 8, 1.17, 0, iron, cut=0.5)
    pipe([(w * t, 1.62 + 0.2 * math.sin(t * math.pi), 0) for t in (k / 10 for k in range(11))], 0.02, iron, 5)
    for s in (-1, 1):
        bx(0.12, 0.02, 0.02, w - 0.1, 1.0, s * 0.05, C.steel, 0.005, cut=0)


door("wicket", (-9.68, Z_GATE), (-8.54, Z_GATE), 1.85, 100, wicket, y=G, opened=False)
with place(-8.42, G, Z_GATE - 0.14, math.pi):  # почтовый ящик на столбе калитки
    bx(0.26, 0.34, 0.11, 0, 1.25, 0.05, mat("mail_blue", 0x2d5486), 0.012, cut=0)
    bx(0.18, 0.02, 0.01, 0, 1.36, 0.108, C.dark, cut=0)
    bx(0.28, 0.04, 0.14, 0, 1.44, 0.05, lump, 0.015, cut=0)

# ---------- ворота стоянки: видео организатора 26.12.2026 ----------
base_pink, cap_m, gate_m = mat("plinth_pink", 0x9a6d60), mat("wall_cap", 0x8a5a3c), mat("gate_brown", 0x4a3531)
for x0, x1, h_ in ((13.3, 18.6, 2.05), (18.6, 20.4, 2.3), (25.4, LOT, 2.3)):  # белая стена с розовым цоколем
    for s in (-1, 1):
        FAR.append(flat_to("WALLS", "lot_wall", [P(x0, G, Z_GATE + s * 0.14), P(x1, G, Z_GATE + s * 0.14), P(x1, G + h_, Z_GATE + s * 0.14), P(x0, G + h_, Z_GATE + s * 0.14)], annex_w, P((x0 + x1) / 2, 1, Z_GATE + s * 30)))
    bx(x1 - x0, 0.5, 0.34, (x0 + x1) / 2, G + 0.25, Z_GATE, base_pink, cut=0.8)
    bx(x1 - x0, 0.05, 0.42, (x0 + x1) / 2, G + h_ + 0.02, Z_GATE, cap_m, 0.01, cut=0.8)
    bx(x1 - x0 - 0.04, 0.09, 0.36, (x0 + x1) / 2, G + h_ + 0.085, Z_GATE, lump, 0.035, cut=0.6)
for x in (20.65, 25.15):
    bx(0.5, 2.75, 0.44, x, G + 1.375, Z_GATE, mat("post_white", 0xe9e6de), 0.01, cut=0.6)
    bx(0.6, 0.07, 0.54, x, G + 2.78, Z_GATE, cap_m, 0.01, cut=0)
    sheet_up(5, 5, lambda i, j: (x + (i - 0.5) * 0.6, G + 2.81 + 0.16 * math.sin(i * math.pi) ** 0.6 * math.sin(j * math.pi) ** 0.6, Z_GATE + (j - 0.5) * 0.54))


def bar_gate(w, h):
    """Створка ворот стоянки: частые прутья и квадрат с крестом посередине."""
    for x in (0.04, w - 0.04):
        bx(0.08, h, 0.06, x, h / 2 + 0.05, 0, gate_m, cut=0.5)
    for y in (0.12, 0.5, 1.05, 1.62, h):
        bx(w - 0.1, 0.05, 0.05, w / 2, y, 0, gate_m, cut=0.6)
    n_ = round(w / 0.17)
    for k in range(1, n_):
        bx(0.045, h - 0.1, 0.022, w * k / n_, h / 2 + 0.05, 0, gate_m, cut=0.5)
    c_ = w / 2
    bx(0.13, 0.66, 0.035, c_, 1.34, 0, gate_m, cut=0)
    bx(0.42, 0.13, 0.035, c_, 1.42, 0, gate_m, cut=0)
    for a_, b_, ww, hh in ((-0.3, 1.34, 0.035, 0.8), (0.3, 1.34, 0.035, 0.8), (0, 1.75, 0.63, 0.035), (0, 0.94, 0.63, 0.035)):
        bx(ww, hh, 0.045, c_ + a_, b_, 0, gate_m, cut=0)
    bx(w - 0.06, 0.035, 0.06, w / 2, h + 0.04, 0, lump, 0.012, cut=0.5)


for id_, x0, t in (("lot_a", 20.92, -100), ("lot_b", 24.88, 100)):
    door(id_, (x0, Z_GATE), (22.9, Z_GATE), 2.15, t, bar_gate, y=G, opened=False, pair="lot")
zone(20.95, 24.85, Z_GATE - 1.0, Z_GATE + 1.2, G, 9.0)
lights_along([(13.4, G + 2.18, Z_GATE - 0.2), (18.6, G + 2.18, Z_GATE - 0.2), (18.6, G + 2.42, Z_GATE - 0.2), (20.4, G + 2.42, Z_GATE - 0.2)], 3.0, 0.05)
light("POINT", "lot_lamp", P(22.9, 3.2, -18.4), 70, 0xffcf96, shadow_soft_size=0.25)
# будка у стены: коричневая дверь, серый фронтон из профлиста
shed_grey = mat("shed_grey", 0xaeb2b5)
walls(13.7, 16.0, Z_GATE - 0.2, -14.7, G, 2.75, annex_w, FAR, base_pink, 0.5)
for z_, s in ((Z_GATE - 0.22, -1), (-14.68, 1)):
    put(flat_to("DECOR", "shed_grey", [P(13.7, G + 2.75, z_), P(16.0, G + 2.75, z_), P(16.0, G + 3.2, z_), P(13.7, G + 3.75, z_)], shed_grey, P(14.8, 2, z_ + s * 30)))
for x_, h_, s in ((13.7, 3.75, -1), (16.0, 3.2, 1)):
    put(flat_to("DECOR", "shed_grey", [P(x_, G + 2.75, Z_GATE - 0.22), P(x_, G + 2.75, -14.68), P(x_, G + h_, -14.68), P(x_, G + h_, Z_GATE - 0.22)], shed_grey, P(x_ + s * 30, 2, -16)))
sheet_up(8, 4, lambda i, j: (13.45 + 2.8 * i, G + 3.86 - 0.66 * i + 0.1 * math.sin(j * math.pi) ** 0.5, Z_GATE - 0.45 + 3.0 * j))
with place(14.9, G, Z_GATE - 0.2, math.pi):
    bx(0.9, 2.0, 0.05, 0, 1.0, 0.03, gate_m, 0.006, cut=0.6)
    bx(0.05, 0.12, 0.05, 0.34, 1.1, 0.07, C.steel, cut=0)

# ---------- палисадник перед фасадом ----------
zone(FX - 1.0, 12.6, Z_GATE + 0.4, az0 - 0.4, G, 9.0)
zone(FX - 1.0, ax0 - 0.35, az0 - 1.0, Z_FRONT - 0.35, G, 9.0)
sheet_up(40, 4, lambda i, j: (FX + 0.1 + 21.6 * i, G - 0.02 + (0.3 + 0.1 * wave(i * 21, 5)) * math.sin(j * math.pi) ** 0.8 * min(1, 9 * i, 9 * (1 - i)), Z_GATE + 0.2 + 0.85 * j))
sheet_up(26, 4, lambda i, j: (ax0 + 0.1 + 10.6 * i, G - 0.02 + (0.3 + 0.1 * wave(i * 13, 9)) * (1 - j) ** 1.2 * min(1, 9 * i, 9 * (1 - i)), az0 - 0.06 - 0.8 * j))
for k, (x, z, h_) in enumerate(((-1.4, -13.7, 1.0), (0.3, -13.5, 1.25), (1.9, -13.8, 0.9), (3.9, -13.5, 1.2), (5.4, -13.7, 1.0), (7.0, -13.6, 1.15), (-4.4, -15.7, 0.8), (-2.6, -15.8, 0.75), (-6.2, -9.1, 1.1), (-4.6, -9.2, 0.9))):
    bush(x, z, h_, G, k + 3)
spruce(10.3, -11.6, 4.6, 1.5, G, 21, lights=True, snow=0.75)
spruce(-7.6, -11.4, 2.6, 0.95, G, 22, lights=True, snow=0.6)
drift(-7.3, -12.6, 0.8, 0.22, G, seed=3)
drift(9.0, -14.9, 0.9, 0.3, G, seed=6)
footprints([(-9.1, -16.6), (-8.8, -15.3), (-6.0, -14.9), (0.5, -15.1), (5.5, -15.0), (8.6, -14.3)], G + 0.028, 0.35, 0.09, 11)
with place(-0.6, G, -15.3, math.pi):  # скамейка в палисаднике
    for k in range(3):
        bx(1.5, 0.035, 0.11, 0, 0.45, 0.02 + k * 0.125, mat("bench_wood", 0x4a2f22), 0.006, cut=0.6)
    for x in (-0.6, 0.6):
        bx(0.06, 0.45, 0.36, x, 0.225, 0.15, iron, 0.01, cut=0)
    sheet_up(8, 4, lambda i, j: (-0.75 + 1.5 * i, 0.465 + 0.09 * math.sin(i * math.pi) ** 0.4 * math.sin(j * math.pi) ** 0.5, -0.04 + 0.4 * j))
    solid(1.5, 0.45, 0, 0.15)
FAR.append(flat_to("WALLS", "fence", [P(13.2, G, Z_GATE), P(13.2, G, -4), P(13.2, G + 1.9, -4), P(13.2, G + 1.9, Z_GATE)], fence, P(0, 1, -12)))
FAR.append(flat_to("WALLS", "fence", [P(13.44, G, Z_GATE), P(13.44, G, -4), P(13.44, G + 1.9, -4), P(13.44, G + 1.9, Z_GATE)], fence, P(40, 1, -12)))
sheet_up(18, 4, lambda i, j: (13.12 + 0.4 * j, G + 1.88 + 0.13 * math.sin(j * math.pi) ** 0.6 * (0.8 + 0.4 * wave(2, i * 13)), Z_GATE + 13 * i))
flat([(-FX, G, -8.6), (13.2, G, -8.6), (13.2, G + 1.9, -8.6), (-FX, G + 1.9, -8.6)], fence, (10, 1, -20), FAR)
light("SPOT", "gable_light", P(-5.2, 0.5, -11.9), 520, 0xffdcae, P(-1.0, 5.4, Z_FRONT), spot_size=1.7, spot_blend=1, shadow_soft_size=0.3)
light("SPOT", "gable_light", P(6.6, 4.4, -16.4), 300, 0xffdcae, P(2.5, 5.6, Z_FRONT), spot_size=1.9, spot_blend=1, shadow_soft_size=0.3)
with place(-5.2, G, -12.0, 0.6):  # прожектор на фасад
    bx(0.3, 0.2, 0.12, 0, 0.42, 0, iron, 0.02, cut=0)
    bx(0.24, 0.15, 0.01, 0, 0.42, 0.064, lamp_lit, cut=0)
    pipe([(0, 0, 0), (0, 0.33, 0)], 0.02, iron, 5)

# ---------- улица ----------
zone(-15.9, -10.0, Z_GATE - 1.0, Z_GATE + 1.2, G, 9.0)
zone(-9.6, -8.62, Z_GATE - 1.0, Z_GATE + 1.2, G, 9.0)
zone(-42.0, 27.5, ZK, Z_GATE - 0.42, G, 9.0)
zone(-42.0, 27.5, ZF + 0.55, ZK + 0.6, G - 0.1, 9.0, G)
step(-42.0, 27.5, ZK - 0.15, Z_GATE, G)
step(-42.0, 27.5, ZF, ZR, G)
bank(-42, -17.2, ZK + 0.75, 1.15, 0.42, G, side=1)
bank(-7.4, 36, ZK + 0.75, 1.15, 0.46, G, gaps=((-5.6, -4.0), (15.5, 17), (20.6, 25.2)), side=1)
bank(-60, 40, ZR - 0.75, 1.1, 0.4, G, gaps=((-34.2, -31.2), (-19.5, -16.2), (-3.8, -0.8), (12.2, 15.2)), side=-1)
sheet_up(24, 4, lambda i, j: (-26 + 9.6 * i, G - 0.02 + (0.3 + 0.08 * wave(i * 9, 1)) * (1 - j) ** 1.3 * min(1, 8 * i, 8 * (1 - i)), Z_GATE - 0.13 - 0.8 * j))
sheet_up(48, 4, lambda i, j: (-8.2 + 21.4 * i, G - 0.02 + (0.3 + 0.08 * wave(i * 21, 1)) * (1 - j) ** 1.3 * min(1, 9 * i, 9 * (1 - i)), Z_GATE - 0.16 - 0.8 * j))
for x, z in ((-22.5, -25.0), (3.5, -27.4), (-10.2, -20.4)):  # люки: снег на них подтаял
    y_ = G - 0.096 if z < ZK else G + 0.004
    cyl(x, z, y_ - 0.01, y_ + 0.004, 0.42, mat("asphalt_wet", 0x2b2e33), sides=20)
    cyl(x, z, y_, y_ + 0.012, 0.31, mat("manhole", 0x4a4540), sides=20)
    for k in range(-2, 3):
        bx(0.5 - abs(k) * 0.08, 0.006, 0.03, x, y_ + 0.015, z + k * 0.09, C.dark, cut=0)
for x in (-28.0, -5.8, 11.0):  # решётки ливнёвки
    bx(0.7, 0.02, 0.3, x, G - 0.095, ZK - 0.32, C.dark, cut=0)
    for k in range(8):
        bx(0.03, 0.026, 0.26, x - 0.3 + k * 0.086, G - 0.092, ZK - 0.32, C.grey, cut=0)
footprints([(-40, -19.6), (-30, -19.1), (-20, -19.8), (-13, -19.2), (-4, -19.7), (6, -19.2), (20, -19.8)], G + 0.006, 0.38, 0.1, 21)
footprints([(20, -20.9), (9, -20.4), (-2, -20.8), (-9.1, -18.6), (-9.1, -17.4)], G + 0.006, 0.37, 0.1, 22)
footprints([(-13.2, -17.6), (-13.8, -21.8)], G + 0.006, 0.37, 0.1, 23)
footprints([(-33, -31.5), (-18, -31.1), (-2, -31.6), (14, -31.2)], G + 0.006, 0.38, 0.1, 24)
# столбы, фонари, провода
PX = [(-41.0, True), (-17.4, True), (6.4, True), (29.5, True)]
for x, on in PX:
    pole(x, ZK + 0.45, G, 8.2, (0, -1.9), 3300)
for (xa, _), (xb, _) in zip([(-64, 0)] + PX, PX + [(52, 0)]):
    for y, dz in ((8.02, -0.57), (8.02, 0), (8.02, 0.57), (7.4, -0.42), (7.4, 0.42)):
        cable((xa + 0.05, G + y, ZK + 0.45 + dz), (xb + 0.05, G + y, ZK + 0.45 + dz), 0.55 + 0.1 * dz)
cable((6.4, G + 7.3, ZK + 0.45), (1.0, 5.6, Z_FRONT - 0.1), 0.5)  # ввод к церкви
light("POINT", "gate_lamp", P(-12.9, 3.4, -18.6), 95, 0xffcf96, shadow_soft_size=0.25)
# машины у обочины
for x, z, c_, kind, yaw in ((-26.5, ZK + 2.05, 0x7d1f22, "sedan", 0.02), (10.6, ZK + 2.1, 0x2d4a66, "hatch", math.pi - 0.03), (-24.4, ZR - 1.95, 0xb9bdc0, "van", math.pi + 0.02), (4.6, ZR - 1.9, 0x3a5540, "sedan", 0.0)):
    with place(x, G, z, yaw):
        car(c_, kind, 1.0)
        solid(4.4, 1.9)
        sheet_up(12, 3, lambda i, j: (-2.3 + 4.6 * i, 0.12 * math.sin(i * math.pi) ** 0.5 * math.sin(j * math.pi) ** 0.7, 0.7 + 0.45 * j))
passing_car("CAR_a", 0x8c9298, "sedan", -34.0, G - 0.1, -24.5)
passing_car("CAR_b", 0x6d2326, "hatch", 24.0, G - 0.1, -27.4)

# дома напротив: у каждого свой забор, окна, дым из трубы
planks_a, planks_b, planks_c, metal = mat("planks_a", 0x8a5f3c), mat("planks_b", 0x6f4a30), mat("planks_c", 0x9a7350), mat("metal_fence", 0x5a2f2b)
wall_a, wall_b, wall_c, wall_d, old_roof, slate = surf("house_a", 0xd9cdb4, "BARK"), surf("house_b", 0x9fb0a6, "BARK"), surf("house_c", 0xc7b49a, "BARK"), surf("house_d", 0xb8b2a8, "BRICK"), surf("roof_old", 0x6b2f2a, "PAINT"), surf("roof_slate", 0x5a5d63, "PAINT")


def home(x, w, d, h, rise, wall_m, roof_m, wins, door_u=None, frame_m=None, set_back=3.4, smoke=True, shutters=None, seed=1, porch_lamp=True, garland_=False):
    """Дом через дорогу лицом к церкви."""
    z1_ = ZF - set_back
    z0_ = z1_ - d
    walls(x - w / 2, x + w / 2, z0_, z1_, G, h - G, wall_m, FAR, mat("house_plinth", 0x5f5a55), 0.45)
    hip_roof(x - w / 2, x + w / 2, z0_, z1_, h, rise, roof_m, 0.5, 1.0, 0.13, gutter=C.white if seed % 2 else None, seed=seed, far=FAR)
    chimney(x + w * 0.2, h + rise * 0.55, (z0_ + z1_) / 2 - d * 0.1, 1.2, smoke)
    for u, on, ww in wins:
        with place(x + u, G + 1.0, z1_):
            lit_window(ww, 1.35, on, frame_m, 2 if ww < 1.4 else 3, rows=1)
            if shutters:
                for s in (-1, 1):
                    bx(0.4, 1.4, 0.035, s * (ww / 2 + 0.25), 0.67, 0.02, shutters, 0.006, cut=0.7)
                    for k in range(8):
                        bx(0.32, 0.02, 0.012, s * (ww / 2 + 0.25), 0.16 + k * 0.145, 0.045, shutters, cut=0)
            if on:
                light("AREA", "home_window", STACK[-1] @ P(0, 0.7, 0.25), 13, 0xffb468, STACK[-1] @ P(0, -0.4, 4), size=1.0)
    if door_u is not None:
        with place(x + door_u, G, z1_):
            bx(1.05, 2.15, 0.09, 0, 1.25, 0.04, mat("home_door", 0x4a2c20), 0.01, cut=0.7)
            for a_ in (-1, 1):
                bx(0.32, 0.75, 0.02, a_ * 0.22, 0.75, 0.09, mat("home_door_in", 0x5c3929), 0.01, cut=0)
            bx(0.6, 0.5, 0.02, 0, 1.8, 0.09, warm_c, cut=0)
            bx(1.5, 0.18, 1.0, 0, 0.09, 0.55, C.grey, 0.01, cut=0.7)
            sheet_up(6, 4, lambda i, j: (-0.95 + 1.9 * i, 2.62 - 0.22 * j + 0.12 * math.sin(i * math.pi) ** 0.5, 0.02 + 1.05 * j))
            bx(1.86, 0.04, 1.06, 0, 2.5, 0.53, roof_m, cut=0.6)
            for a_ in (-1, 1):
                bx(0.07, 2.3, 0.07, a_ * 0.86, 1.33, 0.98, C.white, 0.006, cut=0.7)
            # венок на двери
            for k in range(26):
                a_ = 2 * math.pi * k / 26
                bx(0.07, 0.05, 0.05, 0.17 * math.cos(a_), 1.45 + 0.17 * math.sin(a_), 0.12, mat("fir_284c33", 0x284c33), 0.01, yaw=a_, cut=0)
            bulb((0, 1.28, 0.16), 0.035, C.red)
            if porch_lamp:
                bulb((0.62, 2.1, 0.12), 0.07, lamp_lit)
                light("POINT", "home_lamp", STACK[-1] @ P(0.5, 2.05, 0.5), 30, 0xffc27a, shadow_soft_size=0.1)
    if garland_:
        lights_along([(x - w / 2 - 0.5, h - 0.05, z1_ + 0.52), (x + w / 2 + 0.5, h - 0.05, z1_ + 0.52)], 3.5, 0.1)
    return z1_



home(-34.5, 9.0, 7.5, 2.75, 2.3, wall_c, slate, ((-2.6, True, 1.2), (0.6, True, 1.2)), 2.9, seed=2, shutters=mat("shutter_green", 0x3f5f4c), garland_=True)
home(-19.0, 10.5, 8.0, 3.0, 2.6, wall_a, old_roof, ((-3.4, True, 1.6), (-0.6, True, 1.2), (3.4, True, 1.6)), 1.5, seed=3, garland_=True)
home(-4.5, 8.5, 7.0, 2.7, 2.2, wall_b, slate, ((-2.4, True, 1.3), (2.6, True, 1.3)), 0.2, seed=4, set_back=4.4, shutters=C.white, garland_=True)
home(10.5, 11.0, 8.5, 5.4, 2.4, wall_d, old_roof, ((-3.6, True, 1.7), (0.0, True, 1.3), (3.6, False, 1.7)), None, C.dark, seed=5, set_back=5.0)
for u, on in ((-3.6, True), (0, False), (3.6, True)):  # второй этаж
    with place(10.5 + u, 3.2, ZF - 5.0):
        lit_window(1.5, 1.4, on, C.dark, 2, rows=1)
home(28.0, 9.0, 7.5, 2.8, 2.2, wall_a, slate, ((-2.4, True, 1.2), (1.6, True, 1.2)), None, seed=6)
home(-52.0, 9.0, 7.5, 2.8, 2.3, wall_b, old_roof, ((-2.4, True, 1.2), (1.6, False, 1.2)), None, seed=7)
picket_fence(-46.0, -34.2, ZF, G, planks_b, 1.35, m2=planks_a)
picket_fence(-31.2, -27.0, ZF, G, planks_b, 1.35, m2=planks_a)
picket_fence(-26.6, -19.5, ZF, G, planks_a, 1.4, wavy=0.09, m2=planks_c)
picket_fence(-16.2, -11.9, ZF, G, planks_a, 1.4, wavy=0.09, m2=planks_c)
picket_fence(-11.4, -3.8, ZF, G, mat("planks_white", 0xd8d5cc), 1.15, 0.17)
picket_fence(-0.8, 3.4, ZF, G, mat("planks_white", 0xd8d5cc), 1.15, 0.17)
sheet_fence(4.0, 12.0, ZF, G, metal)
sheet_fence(15.4, 23.0, ZF, G, metal)
for x0, x1, m in ((-34.1, -31.3, planks_b), (-19.4, -16.3, planks_a), (-3.7, -0.9, mat("planks_white", 0xd8d5cc)), (12.2, 15.2, metal)):  # их ворота закрыты
    for k in range(2):
        w_ = (x1 - x0) / 2
        cx = x0 + w_ * (k + 0.5)
        bx(w_ - 0.03, 1.5, 0.04, cx, G + 0.86, ZF, m, cut=0.5)
        for y in (0.4, 1.35):
            bx(w_ - 0.08, 0.09, 0.03, cx, G + y, ZF + 0.035, m, cut=0.6)
        bx(w_ - 0.05, 0.035, 0.07, cx, G + 1.63, ZF, lump, 0.012, cut=0)
sheet_up(90, 4, lambda i, j: (-46 + 69 * i, G - 0.02 + (0.26 + 0.1 * wave(i * 69, 4)) * (1 - j) ** 1.3 * (0.25 if any(a_ < -46 + 69 * i < b_ for a_, b_ in ((-34.2, -31.2), (-19.5, -16.2), (-3.8, -0.8), (12.2, 15.2))) else 1), ZF + 0.04 + 0.75 * j))
spruce(-26.0, -35.4, 6.8, 2.0, G, 31, snow=0.8, dense=0.8)
spruce(3.2, -35.8, 5.2, 1.6, G, 32, lights=True, snow=0.6, dense=0.8)
spruce(21.0, -37.0, 7.6, 2.2, G, 33, snow=0.85, dense=0.75)
spruce(-43.0, -36.0, 6.0, 1.8, G, 34, snow=0.8, dense=0.8)
for x, z, h_, sd in ((-28.2, -39.5, 8.5, 41), (-11.6, -40.0, 9.0, 42), (4.4, -43.0, 9.5, 43), (-42.0, -44.0, 8.0, 44), (19.0, -44.0, 9.0, 45), (33.0, -6.0, 8.0, 46)):
    bare(x, z, h_, sd)
# концы улицы закрыты дальними домами и деревьями
for x, s in ((-61.5, 1), (41.5, -1)):
    with place(x, 0, -26.0, s * math.pi / 2):
        walls(-7, 7, -8, 0, G, 3.2, wall_c, FAR)
        hip_roof(-7, 7, -8, 0, 2.9, 2.4, slate, 0.5, 1.0, 0.1, hang=False, seed=9, far=FAR)
        for u in (-3.5, 0, 3.5):
            with place(u, G + 1.0, 0):
                lit_window(1.3, 1.3, u != 0)
for k, (x, z) in enumerate(((-57, -20.5), (-58, -31.5), (38, -20.2), (38.5, -31.0), (31.2, -13.6), (32.5, 6.0))):
    spruce(x, z, 5.5 + (k % 3), 1.8, G, 50 + k, snow=0.8, dense=0.6)

# газ по улице, номера домов, тарелки
gas_pipe(-46.0, 23.0, ZF - 0.32, G, ((-34.3, -31.1), (-19.6, -16.1), (-3.9, -0.7), (12.0, 15.4)))
for x, u, sb, n_ in ((-34.5, 3.9, 3.4, "18"), (-19.0, 0.5, 3.4, "20"), (-4.5, 1.3, 4.4, "22"), (10.5, 1.8, 5.0, "24")):
    house_number(x + u, 1.75, ZF - sb, n_)
dish(-15.0, 2.0, ZF - 3.4, 0.34, 0.35)
dish(6.4, 4.2, ZF - 5.0, 0.38, 0.35)
dish(8.6, 1.9, ZF - 5.0, 0.3, 0.35)
# переход напротив ворот и остановка
for k in range(9):
    ROAD_MARKS.append(flat_to("WALLS", "zebra", [P(-15.6 + a_, G - 0.09, ZR + 0.35 + k * 0.78 + b_) for a_, b_ in ((0, 0), (2.6, 0), (2.6, 0.42), (0, 0.42))], zebra, P(0, 30, -25)))
road_sign(-16.1, ZK + 0.38, G, -math.pi / 2, "cross")
road_sign(-12.4, ZR - 0.4, G, math.pi / 2, "cross")
bus_stop(-36.0, Z_GATE - 1.25, G, math.pi)
road_sign(-33.4, ZK + 0.38, G, -math.pi / 2, "bus")
bin_(-33.9, Z_GATE - 1.4, G, mat("bin_blue", 0x2b4a6a))
# живность: вороны на проводах, кот на снежном заборе, ещё один у калитки
for x, y_, z in ((-9.3, 7.47, 0.45), (-8.7, 7.47, 0.45), (-7.6, 7.47, 0.45), (-12.2, 7.5, 0.45), (-30.0, 7.47, 0.45), (-29.5, 7.47, 0.45)):
    crow(x, G + y_, ZK + z, 0.3 if int(x * 10) % 2 else 2.8)
cat(13.32, G + 2.0, -13.4, 2.2)
cat(-7.9, G + 0.02, -15.6, 1.9, 0x3b3a3d)
sledge(-15.7, -9.6, G + 0.03, 2.5)
woodpile(-23.2, ZF - 3.0, G, 1.5, 1.0)
woodpile(-8.0, ZF - 4.1, G, 1.3, 0.9, seed=5)

# соседние участки по обе стороны церкви: забор, дом лицом к улице
sheet_fence(-34.0, -26.3, Z_GATE, G, metal)
picket_fence(-60.0, -34.4, Z_GATE, G, planks_c, 1.45, 0.17, face=-1, wavy=0.07, m2=planks_b)
picket_fence(LOT + 0.5, 40.0, Z_GATE, G, planks_a, 1.4, 0.17, face=-1, m2=planks_c)
far_home(-42.5, -12.6, 10, 7.5, 2.9, 2.3, wall_c, old_roof, math.pi, (1, 1, 0), G, FAR, 11)
far_home(36.5, -11.4, 9.5, 7.5, 2.9, 2.3, wall_b, slate, math.pi, (1, 0, 1), G, FAR, 12)
# второй ряд домов; дальше город, его рисует приложение (venue-city.ts)
for x, z, w_, lit, m, r_, sd in ((-46, -47, 9, (1, 0), wall_a, slate, 13), (-27, -49, 10, (0, 1, 1), wall_b, old_roof, 14), (-12.5, -50, 9, (1, 1), wall_c, slate, 15), (2.5, -51, 9.5, (1, 0, 1), wall_a, old_roof, 16), (20, -52, 10, (0, 1), wall_b, slate, 17), (35, -47, 9, (1, 1), wall_c, old_roof, 18)):
    far_home(x, z, w_, 7, 2.9, 2.3, m, r_, 0.0, lit, G, FAR, sd)
# украшено к празднику: гирлянды через дорогу, снежинки на столбах
for x, x2, sd in ((-41.0, -41.0, 1), (-17.4, -20.2, 2), (6.4, 6.4, 3)):
    cyl(x2, ZR - 0.5, G, G + 6.3, 0.09, mat("concrete", 0x85837d), 0.065, 8)
    bx(0.24, 0.06, 0.24, x2, G + 6.32, ZR - 0.5, lump, 0.02, cut=0)
    solid_at(x2, ZR - 0.5, 0.24, 0.24)
    across((x, G + 6.35, ZK + 0.45), (x2, G + 6.1, ZR - 0.5), sd)
    snowflake(x, G + 4.6, ZK - 0.12, 0.42, math.pi / 2)
    pipe([(x, G + 4.6, ZK + 0.35), (x, G + 4.6, ZK - 0.12)], 0.02, C.steel, 5)
well(17.0, -19.2, G, 0.0)
# деревья и кусты вдоль улицы
for x, z, h, sd in ((-24.6, -18.2, 7.2, 61), (-2.6, -18.3, 7.6, 62), (12.4, -18.4, 6.8, 63), (-31.0, -31.3, 7.4, 64), (-13.9, -31.2, 6.6, 65), (9.0, -31.3, 7.8, 66)):
    bare(x, z, h, sd)
    solid_at(x, z, 0.4, 0.4)
    drift(x, z, 0.8, 0.2, G, seed=sd)
for k, x in enumerate((-29.6, -28.4, 1.2, 2.5, 3.7, 9.6)):
    bush(x, Z_GATE - 0.95, 0.7 + 0.12 * (k % 3), G, 70 + k)
    solid_at(x, Z_GATE - 0.95, 0.8, 0.7)


for x, z in ((-29.0, -20.9), (-7.4, -20.6), (13.6, -20.6), (-17.0, 9.6), (-16.9, -4.6)):
    park_lamp(x, z)
notice_board(-20.6, Z_GATE - 0.55, G, math.pi)

light("SUN", "dusk", P(-20, 30, -10), 0.7, 0x9db8e8, P(-10, 0, 5), angle=0.6)
finish("yard", 2048, 1.28, world=(0.115, 0.15, 0.235), rays=0.8, split=lambda p: p.y > 12.7, tints=TINTS)
