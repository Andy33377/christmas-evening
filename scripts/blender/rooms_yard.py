"""
Двор у входа: стена зала с арочными окнами, козырёк, мостовая, скамейки, туи, ограда, ворота и соседний дом.
Запуск: npm run rooms:build -- yard (--quick, --check). Фото 12–16. Небо и падающий снег рисует приложение.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rooms_kit import *  # noqa: E402,F403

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
asphalt = surf("road", 0x3a3c40, "SNOW")
G, FX = -0.3, -8.9  # уровень двора и плоскость стены
Z_BACK, Z_FRONT, X_FAR, Z_GATE = 16.9, -8.4, -18.0, -17.0
EAVE = 3.75
VIEW = ("entry", "yard")
WALK["rooms"].append({"name": "Двор", "x0": X_FAR - 4, "x1": FX, "z0": Z_GATE - 4, "z1": Z_BACK + 4, "y": G, "h": 9.0, "sees": list(VIEW)})
zone(X_FAR, FX, Z_GATE + 0.4, Z_BACK + 1.6, G, 9.0)
eye = P(-14, 1.4, 2)
W = Side(type("R", (), dict(x0=FX - 9, x1=FX, z0=Z_FRONT, z1=Z_BACK, y=G, h=9.0, mid=eye)), "E")

# ---------- стена церкви ----------
YARD_Z = [-(8.6 - 4.2 - i * 2.35) for i in range(5)]  # те же окна, что в build_venue.py
glow, bar = mat("window_warm", 0xffb068, emit=0.8), mat("window_frame", 0x2a2422)
PL = 0.75
DOOR = (9.3, 10.7)
W.holes.append((*DOOR, 0.3, 2.72))
for zc in YARD_Z:
    arch_window(W, zc - 0.85, zc + 0.85, 1.2, 3.15, plaster, 0.18, glow, bar)
    light("AREA", "window_spill", W.at(zc, 2.1, 0.12), 30, 0xffc98a, W.at(zc, 0, 3), size=1.3)
for lo, hi, m in ((0, PL, plinth), (PL, EAVE - G, plaster)):
    holes = [(a, b, max(lo, c), min(hi, d)) for a, b, c, d in W.holes if d > lo and c < hi]
    SURF.append(holed_wall("WALLS", "wall_yard", lambda u, y: W.at(u, y), (*W.span, lo, hi), holes, m, eye))
for a, b in ((Z_FRONT, DOOR[0] - 0.5), (DOOR[1] + 0.5, Z_BACK)):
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
# фронтон со стороны улицы и торец
for z, s in ((Z_FRONT, -1), (Z_BACK, 1)):
    pts = [P(FX, G, z), P(0.4, G, z)] + [P(x, y, z) for x, y in list(zip(arc_x, arc_y))[::-1]]
    SURF.append(flat_to("WALLS", "gable", pts, plaster, P(-10, 2, z + s * 20)))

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
    with place(-0.42, 0.17, 0.05):
        pvc_door(0.84, 2.05, solid_low=True)
    for s in (-1, 1):
        bx(0.07, 2.2, 0.09, s * 0.46, 1.2, 0.045, C.plastic, 0.004)
        pipe([(s * 0.55, 1.9, 0.02), (s * 0.55, 2.1, 0.4), (s * 0.55, 2.42, 0.62)], 0.012, arm, 5)
    put(grid("DECOR", "canopy_small", 8, 3, lambda i, j: P(-0.62 + 1.24 * i, 2.42 + 0.16 * math.sin(math.pi * i), 0.02 + 0.66 * j), mat("canopy_grey", 0xb9c0c4)))
    solid(1.0, 0.8, 0, 0.4)
locked(W, 14.6, 0.17)

# ---------- пристройка со стороны улицы ----------
az0, ax0, ax1 = -12.6, -3.0, 7.8
for pts, m, to in (([(ax0, G, Z_FRONT), (ax0, G, az0), (ax0, 2.95, az0), (ax0, 2.95, Z_FRONT)], annex_w, (-12, 1, -10)), ([(ax0, G, az0), (ax1, G, az0), (ax1, 2.95, az0), (ax0, 2.95, az0)], annex_w, (0, 1, -25))):
    SURF.append(flat_to("WALLS", "annex", [P(*q) for q in pts], m, P(*to)))
for pts, to in (([(ax0 - 0.35, 2.9, Z_FRONT), (ax0 - 0.35, 2.9, az0 - 0.35), (ax0 + 1.9, 4.6, Z_FRONT)], (-20, 20, -10)), ([(ax0 - 0.35, 2.9, az0 - 0.35), (ax1, 2.9, az0 - 0.35), (ax1, 4.6, Z_FRONT), (ax0 + 1.9, 4.6, Z_FRONT)], (0, 30, -30))):
    SURF.append(flat_to("ROOF", "annex_roof", [P(*q) for q in pts], snow, P(*to)))

# ---------- земля ----------


def ground(x0, x1, z0, z1, m, y=G):
    SURF.append(flat_to("FLOOR", "ground", [P(x0, y, z0), P(x1, y, z0), P(x1, y, z1), P(x0, y, z1)], m, P((x0 + x1) / 2, 9, (z0 + z1) / 2)))


BED = [(X_FAR + 0.4, 18.5), (X_FAR + 1.5, 12.0), (X_FAR + 0.4, 8.0), (X_FAR + 0.7, 1.5), (X_FAR + 1.9, -2.6), (X_FAR + 0.3, -7.5), (X_FAR + 0.8, Z_GATE)]  # белый бордюр зигзагом
ground(-26, FX, Z_GATE - 0.2, 24, pave)
ground(FX, 9, Z_GATE - 0.2, Z_FRONT, snow, G + 0.02)
for z0, z1, y in ((-60, Z_GATE - 0.2, G - 0.02),):
    ground(-60, 40, z0, z1, asphalt, y)
ground(-60, 40, 24, 60, snow, G - 0.02)
ground(-60, -26, Z_GATE - 0.2, 24, snow, G - 0.02)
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
lump = mat("snow_lump", 0xeef3fa)
for k in range(26):
    t = k / 25
    z = 17 - 33 * t
    x = next(xa + (xb - xa) * (z - za) / (zb - za) for (xa, za), (xb, zb) in zip(BED, BED[1:]) if zb <= z <= za) - g.uniform(0.7, 1.6)
    r = g.uniform(0.5, 1.1)
    put(grid("DECOR", "drift", 8, 4, lambda i, j, x=x, z=z, r=r: P(x + r * j * math.cos(i * 2 * math.pi), G + 0.1 + 0.26 * r * math.cos(j * math.pi / 2), z + r * 1.5 * j * math.sin(i * 2 * math.pi)), lump))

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
def thuja(x, z, h, r, seed, lights=False):
    """Туя свечкой: чешуйчатые ветки вокруг тёмной сердцевины, снег на верхних."""
    q = random.Random(seed)
    dark = [mat(f"leaf_{c:x}", c) for c in (0x22402a, 0x2c5136, 0x376042)]
    white = mat("leaf_snow", 0xdfe8f0)
    prof = lambda t: r * min(1, 0.55 + t * 3) * (1 - max(0, t - 0.25) / 0.75) ** 0.62
    put(tube("DECOR", "thuja_core", [P(x, G + 0.1 + h * k / 8, z) for k in range(9)], lambda t: max(0.01, prof(t) * 0.86), 9, dark[0]), LEAFY)
    count = int(150 * h * r)
    by = {}
    for k in range(count):
        t = (k + 0.5) / count
        a = k * 2.39996 + q.uniform(-0.3, 0.3)
        rr = prof(t) * q.uniform(0.86, 1.08)
        c = Vector(P(x + rr * math.cos(a), G + 0.1 + t * h, z + rr * math.sin(a)))
        out, side = Vector(P(math.cos(a), 0, math.sin(a))), Vector(P(-math.sin(a), 0, math.cos(a)))
        w, ln = q.uniform(0.09, 0.17), q.uniform(0.28, 0.5)
        tip = c + out * 0.09 + Vector((0, 0, ln * 0.6))
        by.setdefault(white if q.random() < 0.06 + 0.1 * t else q.choice(dark), []).append([c + side * w - out * 0.05, c + out * 0.05 - Vector((0, 0, ln * 0.4)), c - side * w - out * 0.05, tip])
    for m, quads in by.items():
        v = [p for f in quads for p in f]
        put(add("DECOR", "thuja", v, [tuple(range(i, i + 4)) for i in range(0, len(v), 4)], m), LEAFY)
    if lights:
        turns, n_ = 7, int(26 * h)
        for k in range(n_):
            t = k / n_
            a = t * turns * 2 * math.pi
            rr = prof(t) * 1.1 + 0.02
            BULBS.append(P(x + rr * math.cos(a), G + 0.25 + t * (h - 0.2), z + rr * math.sin(a)))


for x, z, h, r, s, li in ((-19.2, 14.2, 5.2, 0.75, 1, False), (-18.7, 7.6, 6.6, 0.85, 2, True), (-19.3, 5.9, 5.0, 0.7, 3, False), (-19.0, 1.6, 6.4, 0.85, 4, True), (-19.6, -0.4, 4.6, 0.65, 5, False), (-19.0, -4.4, 5.8, 0.8, 6, True), (-19.4, -6.1, 5.2, 0.7, 7, False), (-19.0, -10.2, 4.0, 0.6, 8, False), (-7.6, -10.6, 3.2, 0.6, 9, True), (-5.0, -14.8, 3.6, 0.6, 10, False)):
    thuja(x, z, h, r, s, li)


def bare(x, z, h, seed):
    """Голое дерево: ветви делятся надвое и утончаются."""
    q, bark_m = random.Random(seed), mat("bark_dark", 0x2a211d)

    def grow(p, d, ln, r, depth):
        mid = p + d * ln * 0.5 + Vector([q.uniform(-1, 1) for _ in range(3)]) * ln * 0.06
        end = p + d * ln
        put(tube("DECOR", "branch", [p, mid, end], lambda t: r * (1 - 0.35 * t), 5 if depth < 2 else 3, bark_m))
        if depth == 5:
            return
        for k in range(3 if depth in (0, 2) else 2):
            nd = (d + Vector([q.uniform(-1, 1), q.uniform(-1, 1), q.uniform(-0.25, 0.7)]) * 0.72).normalized()
            grow(end, nd, ln * q.uniform(0.62, 0.82), r * 0.62, depth + 1)

    grow(Vector(P(x, G, z)), Vector((q.uniform(-0.05, 0.05), q.uniform(-0.05, 0.05), 1)).normalized(), h * 0.27, 0.16, 0)


for x, z, h, s in ((-20.8, 3.6, 8.5, 3), (-21.6, 10.5, 7.5, 8), (-13.5, 21.5, 7.0, 12), (-20.5, -13.0, 7.0, 21)):
    bare(x, z, h, s)

# ---------- ограда, соседний дом, ворота ----------
FXX = -22.6
SURF.append(flat_to("WALLS", "fence", [P(FXX, G, Z_GATE), P(FXX, G, 24), P(FXX, G + 2.0, 24), P(FXX, G + 2.0, Z_GATE)], fence, eye))
bx(0.3, 0.06, 24 - Z_GATE, FXX, G + 2.03, (24 + Z_GATE) / 2, lump, 0.02, cut=1.5)
for k in range(9):  # косые подпорки и колючая проволока
    z = -15 + k * 4.6
    pipe([(FXX + 0.05, G + 1.6, z), (FXX + 0.95, G + 0.1, z)], 0.035, C.dark, 5)
    pipe([(FXX, G + 2.0, z), (FXX, G + 2.5, z)], 0.02, C.dark, 4)
for y in (2.2, 2.45):
    pipe([(FXX, G + y, Z_GATE), (FXX, G + y, 24)], 0.007, C.dark, 3)
hx0, hx1, hz0, hz1, hh = -33, -25.2, 2.5, 13.5, 5.6
for pts, to in (([(hx1, G, hz0), (hx1, G, hz1), (hx1, hh, hz1), (hx1, hh, hz0)], eye), ([(hx0, G, hz0), (hx1, G, hz0), (hx1, hh, hz0), (hx0, hh, hz0)], P(-29, 1, -20))):
    SURF.append(flat_to("WALLS", "house", [P(*q) for q in pts], house, to))
rx, rz = (hx0 + hx1) / 2, (hz0 + hz1) / 2
for pts, to in (([(hx1 + 0.5, hh, hz0 - 0.5), (hx1 + 0.5, hh, hz1 + 0.5), (rx, hh + 2, hz1 - 3), (rx, hh + 2, hz0 + 3)], (0, 30, rz)), ([(hx0 - 0.5, hh, hz0 - 0.5), (hx1 + 0.5, hh, hz0 - 0.5), (rx, hh + 2, hz0 + 3)], (rx, 30, -40))):
    SURF.append(flat_to("ROOF", "house_roof", [P(*q) for q in pts], snow, P(*to)))
for z, y, on in ((5.0, 3.6, True), (8.2, 3.6, False), (11.2, 3.6, False), (5.0, 0.9, False), (11.2, 0.9, False)):
    bx(0.06, 1.35, 1.25, hx1 + 0.02, y + 0.67, z, glow if on else mat("window_off", 0x1d2836), cut=0)
    for k in (-0.62, 0, 0.62):
        bx(0.05, 1.4, 0.06, hx1 + 0.06, y + 0.67, z + k, C.white, cut=0)
iron = mat("iron", 0x2a201d)
for a, b in ((-26, -16.2), (-9.7, 9)):  # белый низ и штакетник вдоль улицы
    SURF.append(flat_to("WALLS", "fence", [P(a, G, Z_GATE), P(b, G, Z_GATE), P(b, G + 0.55, Z_GATE), P(a, G + 0.55, Z_GATE)], fence, P(-13, 1, 0)))
    bx(b - a, 0.05, 0.3, (a + b) / 2, G + 0.575, Z_GATE - 0.05, lump, 0.02, cut=1.5)
    for y in (0.75, 1.45):
        pipe([(a, G + y, Z_GATE - 0.05), (b, G + y, Z_GATE - 0.05)], 0.018, iron, 4)
    for k in range(round((b - a) / 0.2)):
        bx(0.02, 1.0, 0.02, a + 0.1 + k * 0.2, G + 1.05, Z_GATE - 0.05, iron, cut=0)
for x in (-16.2, -9.7):
    bx(0.4, 2.2, 0.4, x, G + 1.1, Z_GATE, fence, 0.01)
    bx(0.5, 0.1, 0.5, x, G + 2.25, Z_GATE, lump, 0.03, cut=0)
for s in (0, 1):  # тёмные створки ворот
    x0, x1 = -15.98 + s * 3.02, -12.98 + s * 3.02
    bx(x1 - x0, 1.0, 0.04, (x0 + x1) / 2, G + 0.62, Z_GATE, iron, cut=0.8)
    for k in range(18):
        x = x0 + (x1 - x0) * (k + 0.5) / 18
        bx(0.02, 0.75 + 0.35 * math.sin((x + 16) / 6.1 * math.pi), 0.02, x, G + 1.1 + (0.75 + 0.35 * math.sin((x + 16) / 6.1 * math.pi)) / 2, Z_GATE, iron, cut=0)
locked(type("S", (), dict(xyz=lambda self, u, y, q: (-12.95, G, Z_GATE + 0.2), yaw=0.0))(), 0)
# столб с фонарём и провода
pipe([(-17.0, G, -19.5), (-17.0, 7.4, -19.5)], 0.09, C.grey, 7)
pipe([(-17.0, 7.2, -19.5), (-16.2, 7.45, -18.9)], 0.035, C.grey, 5)
bx(0.4, 0.09, 0.2, -16.0, 7.4, -18.75, lamp_on, 0.02, 0.6, cut=0)
light("SPOT", "street", P(-16.0, 7.2, -18.6), 700, 0xffc98a, P(-14.5, G, -11), spot_size=2.0, spot_blend=1, shadow_soft_size=0.2)
for y, d in ((7.1, 0), (6.8, 0.3), (6.5, -0.3)):
    for xa, xb in ((-60, -17.0), (-17.0, 30)):
        pipe([(xa + (xb - xa) * t, y - 2.6 * t * (1 - t), -19.5 + d) for t in (k / 12 for k in range(13))], 0.012, C.black, 3)
# дома через улицу и сад позади — тёмные силуэты
far = surf("far", 0x3a4150, "PAINT")
for x, w, h in ((-34, 12, 3.6), (-19, 10, 4.2), (-6, 12, 3.4), (10, 13, 4.4)):
    SURF.append(flat_to("WALLS", "far", [P(x - w / 2, G, -33), P(x + w / 2, G, -33), P(x + w / 2, h, -33), P(x - w / 2, h, -33)], far, eye))
    SURF.append(flat_to("ROOF", "far_roof", [P(x - w / 2 - 0.5, h, -32.6), P(x + w / 2 + 0.5, h, -32.6), P(x + w / 4, h + 2.2, -36), P(x - w / 4, h + 2.2, -36)], snow, P(x, 40, 0)))
    bx(1.0, 1.1, 0.05, x - 2, 1.4, -32.95, glow, cut=0)
for a, b in (((-26, 19.8), (-6, 19.8)),):  # низкая ограда сада
    pipe([(a[0], G + 0.9, a[1]), (b[0], G + 0.9, b[1])], 0.018, iron, 4)
    for k in range(80):
        bx(0.016, 0.85, 0.016, a[0] + 0.25 * k, G + 0.45, a[1], iron, cut=0)
for k in range(12):
    thuja(-25 + k * 1.9 + g.uniform(-0.5, 0.5), 24 + g.uniform(0, 3), g.uniform(3.4, 5.6), g.uniform(0.9, 1.3), 40 + k)

light("SUN", "dusk", P(-20, 30, -10), 0.7, 0x9db8e8, P(-10, 0, 5), angle=0.6)
finish("yard", 2048, 1.35, world=(0.055, 0.085, 0.16), rays=0.8)
