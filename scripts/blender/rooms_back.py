"""
За церковью: пристройка с красной крышей, железная лестница на чердак, чердак, фура, сад с беседкой, сарай у каменной стены
и стоянка с навесом. Собрано по фото и видео организатора 26.12.2026; размеры прикинуты по ним на глаз.
Запуск: npm run rooms:build -- back (--quick, --check). Фронтон с проёмом двери и ворота стоянки — в rooms_yard.py.
Снег и гирлянды — как во всём дворе: на фото их нет.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from street_kit import *  # noqa: E402,F403

FX, LOT, Z_FRONT, Z_BACK, Z_GATE, Z_END = -8.9, 28.8, -8.4, 16.9, -17.0, 38.0
VIEW = ("yard", "back")
EAVE, RISE = 3.75, 3.95
TOP = 3.6  # пол чердака
rust, chips = mat("rust", 0x6b4334), mat("old_yellow", 0xc79a2c)
red_roof, wine, turq = mat("roof_corr", 0xa62c35), mat("wine_sheet", 0x6b1f33), mat("turquoise", 0x2f9aa6)
plaster, plaster_f = surf("wall_back", 0xe9e6de, "BARK"), surf("wall_back_far", 0xe9e6de, "BARK")
brick_p, pink = surf("plinth_back", 0x7a3227, "BRICK"), mat("plinth_pink", 0x9a6d60)
pave, pave_far = surf("paving_back", 0x8d8279, "PAVE"), surf("paving_lot", 0x94897f, "PAVE")
snow, snow_far = surf("snow_back", 0xe8eef6, "SNOW"), surf("snow_garden", 0xe8eef6, "SNOW")
stone, concrete = surf("shell_stone", 0xb9ab93, "BRICK"), surf("concrete_fence", 0xb4b0a6, "BARK")

for name, x0, x1, z0, z1 in (("Задний двор", -22.0, LOT, Z_BACK + 1.6, Z_END), ("Задний двор", 0.05, -FX, Z_BACK, Z_BACK + 1.6), ("Задний двор", -17.6, FX, Z_BACK + 1.6, 22.0), ("Стоянка", 13.2, LOT, Z_GATE, Z_FRONT), ("Стоянка", -FX, LOT, Z_FRONT, Z_BACK + 1.6)):
    WALK["rooms"].append({"name": name, "x0": x0, "x1": x1, "z0": z0, "z1": z1, "y": G, "h": 9.0, "sees": list(VIEW)})
# пристройка — не препятствие, а дыра в полу: внутри неё туалет из модели коридора
zone(-17.2, 9.4, 22.05, Z_END - 0.3, G, 9.0)
zone(0.07, 9.4, Z_BACK + 0.12, 23.0, G, 9.0)  # под лестницей тоже туалет
zone(-1.38, 1.0, 21.0, 23.0, G, 9.0)
zone(-17.6, FX + 0.02, Z_BACK - 0.6, 23.0, G, 9.0)  # сюда выходит двор у входа
zone(-10.0, -6.75, 19.75, 23.0, G, 9.0)
zone(9.05, LOT - 0.25, Z_FRONT + 0.1, Z_END - 0.3, G, 9.0)
zone(13.5, LOT - 0.25, Z_GATE + 0.3, Z_FRONT + 0.6, G, 9.0)


def face(pts, m, toward, to=None):
    (SURF if to is None else to).append(flat_to("WALLS", m.name, [P(*q) for q in pts], m, P(*toward)))


def floor_(x0, x1, z0, z1, m, y=G, to=None):
    face([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], m, ((x0 + x1) / 2, 30, (z0 + z1) / 2), to)


def corr(x0, x1, z0, y0, z1, y1, m, pitch=0.2, h=0.035, under=True, snow_=None):
    """Профнастил: волны идут от (z0, y0) к (z1, y1). snow_ — доля ската под снегом, от верхнего края."""
    n = max(4, round((x1 - x0) / pitch) * 4)
    prof = (0.0, 0.0, 1.0, 1.0)
    f = lambda i, j: (x0 + (x1 - x0) * i, y0 + (y1 - y0) * j + h * prof[round(i * n) % 4], z0 + (z1 - z0) * j)
    sheet_up(n, 3, f, m)
    if under:
        flat([(x0, y0 - 0.012, z0), (x1, y0 - 0.012, z0), (x1, y1 - 0.012, z1), (x0, y1 - 0.012, z1)], m, ((x0 + x1) / 2, -60, (z0 + z1) / 2))
    if snow_:
        sheet_up(max(6, round((x1 - x0) / 0.35)), 4, lambda i, j: (lambda t: (x0 + (x1 - x0) * i, y0 + (y1 - y0) * t + h * 0.5 + 0.11 * math.sin(min(1, j * 1.6 + 0.12) * math.pi) ** 0.5 * min(1, 9 * i + 0.2, 9 * (1 - i) + 0.2), z0 + (z1 - z0) * t))(j * snow_ * (1 + 0.28 * wave(i * (x1 - x0) * 1.3, z0))))


def rails(pts, m=rust, h=1.0, per=0.2, r=0.03, y_solid=True):
    """Перила из труб вдоль ломаной (x, y, z): поручень, прутья, стойки; человека держат на высоте ступеней."""
    for a, b in zip(pts, pts[1:]):
        a, b = Vector(a), Vector(b)
        ln, up = math.hypot(b.x - a.x, b.z - a.z), Vector((0, 1, 0))
        for lift_, rr in ((h, r), (0.08, 0.018)):
            pipe([tuple(a + up * lift_), tuple(b + up * lift_)], rr, m, 6)
        n = max(1, round(ln / per))
        for k in range(1, n):
            c = a.lerp(b, k / n)
            pipe([tuple(c + up * 0.08), tuple(c + up * h)], 0.009, m, 4)
        parts = max(1, math.ceil(abs(b.y - a.y) / 0.9))
        for k in range(parts if y_solid else 0):
            c = a.lerp(b, (k + 0.5) / parts)
            with place(c.x, c.y, c.z, math.atan2(-(b.z - a.z), b.x - a.x)):
                solid(ln / parts, 0.05)
    for p in pts:
        pipe([(p[0], p[1] - 0.05, p[2]), (p[0], p[1] + h, p[2])], r, m, 6)


def fence_low(pts, h=0.85):
    """Низкая оградка сада из прута."""
    for a, b in zip(pts, pts[1:]):
        ln = math.dist(a, b)
        at = lambda t, y: (a[0] + (b[0] - a[0]) * t, G + y, a[1] + (b[1] - a[1]) * t)
        for y in (0.2, h):
            pipe([at(0, y), at(1, y)], 0.014, iron, 4)
        n = max(1, round(ln / 0.22))
        for k in range(n + 1):
            pipe([at(k / n, 0.05), at(k / n, h + (0.08 if k % 4 == 0 else 0))], 0.008 if k % 8 else 0.018, iron, 3)
        with place((a[0] + b[0]) / 2, G, (a[1] + b[1]) / 2, math.atan2(-(b[1] - a[1]), b[0] - a[0])):
            solid(ln, 0.12)


def kerb_line(pts):
    """Белый волнистый бордюр под снегом."""
    for a, b in zip(pts, pts[1:]):
        ln = math.dist(a, b)
        with place((a[0] + b[0]) / 2, G, (a[1] + b[1]) / 2, math.atan2(-(b[1] - a[1]), b[0] - a[0])):
            bx(ln + 0.08, 0.17, 0.16, 0, 0.085, 0, C.white, 0.02, cut=0.8)
            bx(ln + 0.02, 0.035, 0.15, 0, 0.183, 0, lump, 0.014, cut=0.8)


# ---------- тела, которые бросают тень, но живут в других моделях ----------
def ghost(x0, x1, z0, z1, y0, y1):
    add("DECOR", "ghost", [P(x, y, z) for y in (y0, y1) for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))], [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], C.white)


ghost(FX + 0.02, -FX - 0.02, Z_FRONT + 0.02, Z_BACK - 0.7, G, 3.4)

# ---------- фронтон: окна, приямки, трубы ----------
glow, bar = mat("window_warm", 0xffb068, emit=0.8), mat("window_brown", 0x4a2c20)


def arch_lit(w, h, spill=26):
    """Арочное окно накладкой на стену: светлая занавеска за коричневой рамой. Низ в начале координат, лицом в +z."""
    r = w / 2
    rim = [(-r, 0), (r, 0)] + [(r * math.cos(a), h - r + r * math.sin(a)) for a in (math.pi * k / 14 for k in range(15))]
    for k in range(10):  # складки занавески
        a, b = -r + w * k / 10, -r + w * (k + 1) / 10
        top = lambda x: h - r + math.sqrt(max(0, r * r - x * x))
        flat([(a, 0, 0.03), (b, 0, 0.03), (b, top(b), 0.03), (a, top(a), 0.03)], warm_b if k % 3 else warm_c if k in (0, 9) else glow, (0, h / 2, 9))
    pipe([(x, y, 0.05) for x, y in rim], 0.045, bar, 5, True)
    for x in (-r * 0.36, r * 0.36):
        bx(0.045, h - r * 0.12, 0.05, x, (h - r * 0.12) / 2, 0.055, bar, cut=0.6)
    bx(w, 0.05, 0.05, 0, h - r, 0.055, bar, cut=0.5)
    bx(w + 0.24, 0.05, 0.16, 0, -0.05, 0.08, C.white, 0.008, cut=0.5)
    sheet_up(8, 3, lambda i, j: (-w / 2 - 0.1 + (w + 0.2) * i, -0.024 + 0.055 * math.sin(j * math.pi) ** 0.6 * math.sin(min(1, 8 * i, 8 * (1 - i)) * math.pi / 2), 0.01 + 0.15 * j))
    if spill:
        light("AREA", "window_spill", STACK[-1] @ P(0, h * 0.5, 0.15), spill, 0xffc98a, STACK[-1] @ P(0, -0.8, 3), size=1.2)


for x in (2.3, 5.6):
    with place(x, G + 0.95, Z_BACK):
        arch_lit(1.55, 1.95)
        BULBS.extend(STACK[-1] @ P(0.86 * math.cos(a), 1.18 + 0.86 * math.sin(a), 0.1) for a in (math.pi * k / 9 for k in range(10)))
for x in (2.3, 5.6):  # приямки подвала под бордовыми козырьками
    corr(x - 0.95, x + 0.95, Z_BACK + 0.02, G + 0.86, Z_BACK + 1.15, G + 0.52, wine, 0.16, 0.022, snow_=0.5)
    pts = [(x - 0.95, Z_BACK + 0.05), (x - 0.95, Z_BACK + 1.15), (x + 0.95, Z_BACK + 1.15), (x + 0.95, Z_BACK + 0.05)]
    for a, b in zip(pts, pts[1:]):
        n = round(math.dist(a, b) / 0.16)
        for k in range(n + 1):
            q = (a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)
            pipe([(q[0], G, q[1]), (q[0], G + 0.86 - 0.34 * (q[1] - Z_BACK) / 1.15, q[1])], 0.009, iron, 3)
    solid_at(x, Z_BACK + 0.58, 1.95, 1.2)
for x, y in ((3.95, 2.45), (7.35, 1.9), (7.35, 2.85), (0.75, 1.15)):
    with place(x, y, Z_BACK):
        outdoor_unit()
        bx(0.86, 0.06, 0.34, 0, 0.32, 0.17, lump, 0.02, cut=0)
with place(7.9, G, Z_BACK):  # заложенная дверь: виден только шов
    for a, b, w_, h_ in ((-0.45, 1.0, 0.03, 2.0), (0.45, 1.0, 0.03, 2.0), (0, 2.0, 0.93, 0.03)):
        bx(w_, h_, 0.02, a, b, 0.008, C.grey, cut=0.6)
pipe([(6.4, 3.4, Z_BACK + 0.16), (6.4, 6.9, Z_BACK + 0.16)], 0.09, C.steel, 9)  # вытяжка с грибком
cyl(6.4, Z_BACK + 0.16, 6.95, 7.12, 0.2, C.steel, 0.03, 10)
WALK["spots"].append({"kind": "smoke", "x": 6.4, "y": 7.1, "z": Z_BACK + 0.2, "yaw": 0.0})
gas = mat("gas_yellow", 0xd9a92a)
pipe([(8.7, 3.05, Z_BACK + 0.1), (0.6, 3.05, Z_BACK + 0.1), (0.6, 3.05, Z_BACK + 3.6), (9.6, 3.3, 20.9)], 0.032, gas, 6)
for x, z in ((0.6, 20.5), (5.1, 20.7), (9.6, 20.9)):
    pipe([(x, G, z), (x, 3.05 + (0.25 if x > 9 else 0.12 if x > 5 else 0), z)], 0.03, gas, 6)
    solid_at(x, z, 0.1, 0.1)
bx(17.8, 0.35, 0.05, 0, G + 0.17, Z_BACK + 0.025, pink, cut=0.8)
for a, b in ((0.1, 1.2), (3.4, 4.5), (6.7, 8.8)):  # снег, сметённый к стене
    sheet_up(max(4, round((b - a) / 0.35)), 4, lambda i, j: (a + (b - a) * i, G - 0.02 + (0.26 + 0.08 * wave(i * 5, a)) * (1 - j) ** 1.4 * min(1, 5 * i, 5 * (1 - i)), Z_BACK + 0.03 + 0.7 * j))

# ---------- пристройка под красной крышей ----------
AX0, AX1, AZ = -6.7, -1.42, 22.0


def annex(x0, x1, z1, y_wall, y_low, y_top, sides):
    face([(x0, G, z1), (x1, G, z1), (x1, y_wall, z1), (x0, y_wall, z1)], plaster, (x0, 1, z1 + 30))
    face([(x0, G, z1 + 0.03), (x1, G, z1 + 0.03), (x1, G + 0.5, z1 + 0.03), (x0, G + 0.5, z1 + 0.03)], brick_p, (x0, 1, z1 + 30))
    bx(x1 - x0 + 0.06, 0.03, 0.06, (x0 + x1) / 2, G + 0.51, z1 + 0.02, C.grey, cut=0.9)
    for x, s in sides:
        face([(x, G, Z_BACK), (x, G, z1), (x, y_wall, z1), (x, y_top - 0.06, Z_BACK)], plaster, (x + s * 30, 1, z1))
        face([(x + s * 0.03, G, Z_BACK), (x + s * 0.03, G, z1 + 0.03), (x + s * 0.03, G + 0.5, z1 + 0.03), (x + s * 0.03, G + 0.5, Z_BACK)], brick_p, (x + s * 30, 1, z1))
    corr(x0 - 0.12, x1 + 0.1, Z_BACK + 0.02, y_top, z1 + 0.5, y_low, red_roof, 0.24, 0.04, snow_=0.42)
    bx(x1 - x0 + 0.24, 0.3, 0.03, (x0 + x1) / 2, y_top + 0.12, Z_BACK + 0.03, red_roof, cut=0.8)
    flat([(x0 - 0.1, y_low - 0.05, z1), (x1 + 0.1, y_low - 0.05, z1), (x1 + 0.1, y_low - 0.05, z1 + 0.48), (x0 - 0.1, y_low - 0.05, z1 + 0.48)], C.white, (x0, -50, z1))
    pipe([(x0 - 0.14, y_low - 0.02, z1 + 0.54), (x1 + 0.12, y_low - 0.02, z1 + 0.54)], 0.07, C.white, 7)
    icicles((x0, y_low - 0.09, z1 + 0.55), (x1, y_low - 0.09, z1 + 0.55), round((x1 - x0) * 3), 0.3, int(z1))
    lights_along([(x0 - 0.1, y_low - 0.06, z1 + 0.62), (x1 + 0.1, y_low - 0.06, z1 + 0.62)], 3.4, 0.07)


annex(AX0, AX1, AZ, 2.2, 2.25, 3.25, ((AX0, -1), (AX1, 1)))
annex(-8.84, AX0, 19.7, 1.95, 1.98, 2.5, ((-8.84, -1),))
pipe([(AX0 + 0.1, 2.2, AZ + 0.5), (AX0 + 0.1, 1.9, AZ + 0.09), (AX0 + 0.1, G + 0.15, AZ + 0.09), (AX0 + 0.1, G + 0.05, AZ + 0.3)], 0.045, C.white, 7)
with place(-4.0, 2.0, AZ + 0.03):  # фонарь на задней стене
    bx(0.12, 0.2, 0.12, 0, -0.1, 0.12, lamp_lit, 0.01, cut=0)
    bx(0.18, 0.03, 0.2, 0, 0.02, 0.1, iron, 0.01, cut=0)
    light("POINT", "wall_lantern", STACK[-1] @ P(0, -0.12, 0.35), 34, 0xffc27a, shadow_soft_size=0.1)

# ---------- лестница на чердак ----------
SX0, SX1, SZ, N_ST = -1.25, -0.05, 18.35, 20
rise, run = (TOP - G) / N_ST, 0.268
FOOT = SZ + run * N_ST
tread_m = mat("tread_steel", 0x59463d)
for k in range(N_ST):  # рифлёные ступени без подступёнков
    y, z = TOP - rise * (k + 1), SZ + run * (k + 0.5)
    if k == N_ST - 1:
        break
    bx(SX1 - SX0 - 0.06, 0.03, run + 0.03, (SX0 + SX1) / 2, y - 0.015, z, tread_m, 0.004, cut=0.4)
    bx(SX1 - SX0 - 0.06, 0.05, 0.02, (SX0 + SX1) / 2, y - 0.04, z + run / 2 + 0.01, rust, cut=0)
    for q in range(5):
        for s in (-1, 1):  # рифление
            bx(0.09, 0.005, 0.014, (SX0 + SX1) / 2 + (q - 2) * 0.2 + s * 0.04, y + 0.003, z + s * 0.05, tin, cut=0, yaw=s * 0.7)
    if k % 3 == 1:
        sheet_up(5, 3, lambda i, j: (SX0 + 0.06 + (SX1 - SX0 - 0.12) * i, y + 0.045 * math.sin(i * math.pi) ** 0.5 * math.sin(j * math.pi) ** 0.6 * (1 + 0.4 * wave(i * 6, k)), z - 0.02 + (run / 2) * j))
    step(SX0, SX1, z - run / 2, z + run / 2, y)
zone(SX0, SX1, 20.2, FOOT + 0.3, G, 9.0, TOP)  # выше — отдельно: под верхними ступенями туалет
zone(SX0, SX1, SZ - 0.5, 20.9, 1.6, 9.0, TOP)
for x in (SX0 + 0.02, SX1 - 0.02):  # косоуры
    a, b = (x, TOP - 0.12, SZ), (x, G + 0.02, FOOT)
    put(recalc(add("DECOR", "rust", [P(x + e, y + d, z) for e in (-0.03, 0.03) for (_, y, z) in (a, b) for d in (0, -0.18)], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 2, 6, 4), (1, 5, 7, 3), (0, 4, 5, 1), (2, 3, 7, 6)], rust)))
for x in (SX0, SX1):
    rails([(x, TOP, SZ), (x, G + rise, FOOT - run * 0.4)])
    for k, t in enumerate((0.12, 0.33, 0.7)):  # облезлая жёлтая краска
        y = TOP + (G + rise - TOP) * t + 1.0
        pipe([(x, y + 0.004, SZ + (FOOT - SZ) * t), (x, y - 0.075, SZ + (FOOT - SZ) * t + 0.11)], 0.0315, chips, 6)
with place((SX0 + SX1) / 2, G - 1.1, (Z_BACK + 21.95) / 2):  # под лестницу со двора не зайти, а туалету за стеной не мешает
    solid(SX1 - SX0, 21.95 - Z_BACK, tall=False)
# площадка из аэродромных плит: ряды круглых отверстий
LX1 = 0.05
bx(LX1 - SX0, 0.05, SZ - Z_BACK, (SX0 + LX1) / 2, TOP - 0.03, (Z_BACK + SZ) / 2, mat("plank_steel", 0x8d8379), 0.004, cut=0.3)
for i in range(6):
    for j in range(7):
        cyl(SX0 + 0.14 + i * 0.205, Z_BACK + 0.14 + j * 0.2, TOP - 0.004, TOP - 0.003, 0.045, C.black, sides=8)
step(SX0, LX1, Z_BACK, SZ, TOP)
zone(SX0, LX1, Z_BACK - 0.1, SZ + 0.6, TOP, 2.6)
rails([(SX0, TOP, SZ), (SX0, TOP, Z_BACK + 0.06)])
rails([(LX1, TOP, Z_BACK + 0.06), (LX1, TOP, SZ), (SX1, TOP, SZ)])
for x in (SX0, LX1):
    pipe([(x, G, SZ), (x, TOP + 2.2, SZ)], 0.045, rust, 7)
    pipe([(x, TOP + 1.0, Z_BACK), (x, TOP + 2.35, Z_BACK + 0.02), (x, TOP + 2.2, SZ + 0.2)], 0.025, rust, 5)
    pipe([(x, TOP - 0.1, SZ), (x, TOP - 1.2, Z_BACK + 0.03)], 0.03, rust, 5)
corr(SX0 - 0.2, LX1 + 0.2, Z_BACK + 0.02, TOP + 2.45, SZ + 0.35, TOP + 2.25, red_roof, 0.16, 0.025, snow_=0.95)
lights_along([(SX0 - 0.03, TOP + 1.04, Z_BACK + 0.1), (SX0 - 0.03, TOP + 1.04, SZ), (SX0 - 0.03, G + rise + 1.04, FOOT - 0.1)], 4.0, 0.06)
lights_along([(SX0 - 0.2, TOP + 2.24, SZ + 0.38), (LX1 + 0.2, TOP + 2.24, SZ + 0.38)], 7.0, 0.05)
light("POINT", "stair_lamp", P(-0.6, TOP + 2.0, SZ - 0.2), 34, 0xffc27a, shadow_soft_size=0.12)
bulb((-0.6, TOP + 2.14, SZ - 0.2), 0.055, lamp_lit)
cyl(0.55, FOOT + 0.7, G + 0.002, G + 0.014, 0.36, mat("manhole", 0x4a4540), sides=18)  # люк у подножия
cyl(0.55, FOOT + 0.7, G + 0.001, G + 0.008, 0.45, mat("asphalt_wet", 0x2b2e33), sides=18)

# ---------- чердак ----------
shell, planks_, tin_roof = surf("attic_stone", 0xa08c70, "BRICK"), surf("attic_floor", 0x6d6258, "BOARDS"), mat("roof_inside", 0x4d5563)
A = Room("Чердак", -7.3, 7.3, 8.4, 16.6, TOP, 2.45, VIEW)
ins = P(0, TOP + 1.2, 12.5)
opening(A.S, -1.1, -0.25, 1.97, Z_BACK, shell, floor=planks_)
shoulder = lambda t: 0.84 * (1 - (1 - t) ** 2.1) ** 0.6
half = [(0, 0), (0.012, 0.13)] + [(t, shoulder(t)) for t in (0.04, 0.08, 0.14, 0.22, 0.32, 0.44, 0.56, 0.68, 0.78)] + [(0.84, 0.86), (1, 0.93)]


def under(x):
    """Высота кровли изнутри."""
    t = (8.9 - abs(x)) / 8.9
    for (a, p), (b, q) in zip(half, half[1:]):
        if a <= t <= b:
            return EAVE + RISE * (p + (q - p) * (t - a) / (b - a)) - 0.22
    return EAVE


xs = [-7.3 + 14.6 * k / 20 for k in range(21)]
floor_(-7.31, 7.31, 8.39, 16.61, planks_, TOP)
for z, hole in ((8.4, []), (16.6, [(-1.1, -0.25, TOP, TOP + 1.97)])):
    for a, b in zip(xs, xs[1:]):  # торцы: ракушечник до самой кровли
        rects = [h for h in hole if h[0] < b and h[1] > a]
        cut_poly(lambda x, y: P(x, y, z), [(a, TOP), (b, TOP), (b, under(b)), (a, under(a))], rects, shell, ins)
for x in (-7.3, 7.3):
    face([(x, TOP, 8.4), (x, TOP, 16.6), (x, under(x) - 0.1, 16.6), (x, under(x) - 0.1, 8.4)], shell, (0, TOP + 1, 12.5))
    flat([(x, under(x) - 0.1, 8.4), (x, under(x) - 0.1, 16.6), (x, under(x), 16.6), (x, under(x), 8.4)], mat("eave_slit", 0xaac4ea, emit=1.1), (0, TOP + 1, 12.5))
sheet_up(140, 4, lambda i, j: (-7.3 + 14.6 * i, under(-7.3 + 14.6 * i) + 0.03 * (round(i * 140) % 4 > 1), 8.4 + 8.2 * j), tin_roof, up=(0, -1, 0))
truss = mat("truss_red", 0x7a2622)
for z in (9.4, 11.4, 13.4, 15.4):  # красные фермы
    chord = [(x, under(x) - 0.1, z) for x in xs[::2]]
    pipe(chord, 0.04, truss, 4)
    pipe([(-6.4, TOP + 2.42, z), (6.4, TOP + 2.42, z)], 0.04, truss, 4)
    for k in range(-4, 5):
        x = k * 1.45
        if under(x) - 0.1 > TOP + 2.5:
            pipe([(x, TOP + 2.42, z), (x + (0.72 if k < 0 else -0.72 if k > 0 else 0), under(x + (0.72 if k < 0 else -0.72 if k > 0 else 0)) - 0.1, z)], 0.025, truss, 4)
for x in xs[1::2]:  # прогоны
    pipe([(x, under(x) - 0.05, 8.4), (x, under(x) - 0.05, 16.6)], 0.028, truss, 4)
foil = mat("duct_foil", 0xb9a878, 0.5)
put(tube("DECOR", "duct_foil", [P(3.0 + 0.05 * math.sin(k * 1.7), TOP + 2.78 + 0.03 * math.sin(k * 2.3), 8.5 + k * 0.42) for k in range(20)], lambda t: 0.25 + 0.02 * math.sin(t * 60), 9, foil))
for z in (9.5, 12.0, 14.6):
    pipe([(3.0, TOP + 3.05, z), (3.0, under(3.0) - 0.1, z)], 0.006, C.dark, 3)
for x, z, p in ((-0.7, 14.2, 85), (-0.4, 10.4, 70)):  # голые лампочки
    pipe([(x, under(x) - 0.1, z), (x, TOP + 2.36, z)], 0.006, C.black, 3)
    cyl(x, z, TOP + 2.28, TOP + 2.36, 0.022, C.black, sides=7)
    bulb((x, TOP + 2.23, z), 0.045, lamp_lit, 2)
    light("POINT", "attic_bulb", P(x, TOP + 2.12, z), p, 0xffd9a4, shadow_soft_size=0.06)
switch(A.S, -1.42, y=1.1)
card, card_b, ply, pal = mat("card", 0xb68a5a), mat("card_b", 0x9c7348), mat("plywood", 0xb59a72), mat("pallet", 0x9d7f58)


def pallet(x, y, z, yaw=0.0, lean=0.0):
    """Поддон: доски сверху и бруски снизу; lean — прислонён к стене."""
    with place(x, y, z, yaw):
        STACK.append(STACK[-1] @ Matrix.Rotation(lean, 4, "X"))
        for k in range(6):
            bx(1.15, 0.02, 0.1, 0, 0.13, -0.36 + k * 0.144, pal, cut=0)
        for q in (-0.53, 0, 0.53):
            bx(0.09, 0.1, 0.8, q, 0.07, 0, pal, cut=0)
        for q in (-0.36, 0.36):
            bx(1.15, 0.02, 0.1, 0, 0.01, q, pal, cut=0)
        STACK.pop()


rq = random.Random(31)
for x, z, yaw, n in ((1.4, 14.9, 0.2, 5), (2.2, 12.9, -0.1, 7), (1.7, 10.9, 0.1, 3), (3.8, 15.4, 0.0, 6), (4.4, 13.4, 0.15, 5), (4.0, 10.6, -0.2, 6), (6.0, 14.2, 0.0, 4), (6.2, 11.4, 0.1, 4), (-5.6, 9.0, 0.1, 5), (-6.3, 13.4, 0.0, 6), (2.7, 14.2, 0.3, 8), (3.2, 11.8, -0.2, 7), (5.4, 15.7, 0.1, 6), (5.3, 12.4, 0.2, 7), (2.9, 9.2, 0.1, 6), (5.0, 9.3, -0.1, 5), (-4.9, 13.4, 0.2, 5), (-5.7, 15.6, 0.0, 6)):
    for k in range(n):  # коробки горой
        w, h, d = rq.uniform(0.34, 0.6), rq.uniform(0.24, 0.42), rq.uniform(0.32, 0.5)
        lvl = k // 2
        with place(x + (k % 2 - 0.5) * 0.62, TOP + lvl * 0.36, z + rq.uniform(-0.1, 0.1), yaw + rq.uniform(-0.18, 0.18)):
            m = (card, card_b, card, mat("box_blue", 0x3f6f9c), mat("box_green", 0x4e8a55))[rq.randrange(5)]
            bx(w, h, d, 0, h / 2 + 0.002 * k, 0, m, 0.006, cut=0)
            bx(0.05, 0.004, d + 0.006, 0, h + 0.003, 0, mat("tape", 0xcaa87a), cut=0)
    with place(x, TOP, z, yaw):
        solid(1.3, 0.7)
pallet(0.95, TOP + 0.02, 13.6, 1.35, -1.12)
pallet(1.1, TOP + 0.02, 13.1, 1.5, -1.05)
pallet(1.5, TOP, 9.4)
pallet(1.5, TOP + 0.15, 9.4, 0.05)
with place(1.1, TOP, 13.3):
    solid(0.7, 1.5)
with place(1.5, TOP, 9.4):
    solid(1.2, 0.85)
with place(-2.6, TOP, 15.2, 0.12):  # наклонённые листы фанеры и белая доска
    for k, (w, h, m) in enumerate(((2.2, 1.15, ply), (1.9, 1.3, mat("board_dark", 0x3b3f45)), (2.3, 0.35, C.white))):
        STACK.append(STACK[-1] @ Matrix.Translation(P(0, 0, 0.1 * k)) @ Matrix.Rotation(0.42, 4, "X"))
        bx(w, h, 0.02, 0, h / 2, 0, m, cut=0.6)
        STACK.pop()
    solid(2.3, 0.75, 0, -0.05)
for k in range(6):  # серые трубы на полу
    pipe([(-2.05 - 0.09 * (k % 3), TOP + 0.05 + 0.085 * (k // 3), 11.0), (-2.0 - 0.09 * (k % 3), TOP + 0.05 + 0.085 * (k // 3), 13.9)], 0.045, C.grey, 8)
with place(-2.12, TOP, 12.4):
    solid(0.4, 2.9)
with place(-3.4, TOP, 12.6, 0.4):  # белая мишурная ёлка
    cyl(0, 0, 0, 1.6, 0.02, C.steel, 0.01, 6)
    tin_w = mat("tinsel", 0xe9eef5, 0.3)
    for k in range(15):
        t = k / 15
        r = 0.55 * (1 - t) + 0.06
        put(tube("DECOR", "tinsel", [P(r * math.cos(a), 0.25 + 1.35 * t + 0.03 * math.sin(a * 5), r * math.sin(a)) for a in (2 * math.pi * q / 18 for q in range(18))], lambda u: 0.032, 4, tin_w, True))
        put(tube("DECOR", "tinsel", [P(r * 0.5 * math.cos(a), 0.3 + 1.35 * t, r * 0.5 * math.sin(a)) for a in (2 * math.pi * q / 10 for q in range(10))], lambda u: 0.04, 4, tin_w, True))
    BULBS.extend(STACK[-1] @ P((0.6 * (1 - k / 40) + 0.05) * math.cos(k * 0.9), 0.25 + 1.4 * k / 40, (0.6 * (1 - k / 40) + 0.05) * math.sin(k * 0.9)) for k in range(40))
    solid(0.9, 0.9)
wreath = mat("wreath", 0x2f6a3a)
with place(-3.6, TOP + 0.95, 14.35, 0.15):  # венок на коробке
    for k in range(40):
        a = 2 * math.pi * k / 40
        bx(0.13, 0.05, 0.05, 0.27 * math.cos(a), 0.27 * math.sin(a), rq.uniform(-0.03, 0.03), wreath, 0.01, yaw=a * 2, cut=0)
    bulb((0, -0.27, 0.05), 0.05, C.red)
with place(-4.3, TOP, 14.6):
    bx(1.6, 0.62, 0.7, 0, 0.31, 0, mat("crate_green", 0x2c7a4c), 0.01, cut=0.5)
    solid(1.6, 0.7)
for x, z in ((-4.7, 11.5), (-5.4, 11.7)):  # стопки пластиковых стульев
    with place(x, TOP, z, 1.2):
        for k in range(6):
            bx(0.42, 0.03, 0.42, 0, 0.42 + k * 0.08, 0, C.white, 0.012, cut=0)
            bx(0.42, 0.36, 0.03, 0, 0.62 + k * 0.08, -0.2 - k * 0.012, C.white, 0.012, cut=0)
        for a in (-0.18, 0.18):
            for b in (-0.18, 0.18):
                pipe([(a, 0.42, b), (a * 1.15, 0, b * 1.15)], 0.02, C.white, 5)
        solid(0.5, 0.5)
with place(-3.0, TOP, 9.5, 0.2):  # швейный столик
    bx(1.0, 0.03, 0.5, 0, 0.74, 0, C.oak, 0.006, cut=0.4)
    for a in (-0.42, 0.42):
        bx(0.05, 0.72, 0.4, a, 0.36, 0, iron, cut=0)
    bx(0.42, 0.06, 0.16, 0.05, 0.79, 0, C.black, 0.01, cut=0)
    bx(0.36, 0.08, 0.1, 0.05, 0.99, 0, C.black, 0.02, cut=0)
    bx(0.09, 0.22, 0.1, 0.21, 0.9, 0, C.black, 0.02, cut=0)
    disc(0.27, 0.93, -0.0, 0.06, 0.02, C.steel, 12, "x")
    solid(1.05, 0.55)
pipe([(-6.6, TOP + 1.45, 9.0), (-6.6, TOP + 1.45, 12.0)], 0.015, C.steel, 5)  # одежда на перекладине
for k in range(9):
    with place(-6.6, TOP + 1.4, 9.2 + k * 0.32, math.pi / 2):
        garment(mat(f"cloth{k % 4}", (0x7a2f3a, 0x2f4a6b, 0xd8cfb8, 0x4f6b4a)[k % 4]), 0.85, 0.42, 0.08)
with place(-6.6, TOP, 10.5):
    solid(0.6, 3.1)
for x, z, c in ((-0.05, 11.6, 0x6d2f52), (-1.75, 14.6, 0x7c8a94)):  # тюки
    with place(x, TOP, z):
        put(grid("DECOR", "bundle", 10, 5, lambda i, j: P((0.27 * math.sin(j * math.pi)) * math.cos(i * 6.2832) * (1 + 0.15 * wave(i * 6, j * 4)), 0.17 - 0.17 * math.cos(j * math.pi), 0.24 * math.sin(j * math.pi) * math.sin(i * 6.2832)), mat(f"bundle_{c:x}", c)))
    if x > -1:
        with place(x, TOP, z):
            solid(0.4, 0.4)


def attic_door(w, h):
    """Обитая дерматином дверь с высоким стеклом."""
    skin = mat("leatherette", 0x4a2a22, 0.5)
    bx(w, h, 0.05, w / 2, h / 2 + 0.01, 0, skin, 0.006, cut=0.5)
    for s in (-1, 1):
        bx(w * 0.42, h * 0.38, 0.012, w * 0.55, h * 0.66, s * 0.027, mat("door_glass", 0xa9bccb, 0.2), cut=0)
        for a, b, ww, hh in ((-0.23, 0, 0.03, 0.42), (0.23, 0, 0.03, 0.42), (0, 0.2, 0.49, 0.025), (0, -0.2, 0.49, 0.025)):
            bx(w * ww if ww > 0.1 else ww, h * hh if hh > 0.1 else hh, 0.02, w * (0.55 + a), h * (0.66 + b), s * 0.03, bar, cut=0)
        bx(0.05, 0.16, 0.01, w - 0.07, 0.98, s * 0.03, C.steel, cut=0)
        bx(0.11, 0.02, 0.02, w - 0.11, 1.0, s * 0.055, C.steel, 0.005, cut=0)
        for k in range(12):
            bulb((0.03, 0.12 + k * 0.155, s * 0.027), 0.009, C.steel)


door("attic", (-0.258, Z_BACK - 0.02), (-1.092, Z_BACK - 0.02), 1.93, 96, attic_door, y=TOP, opened=False)
foam = mat("foam", 0xd8a53a)
for x, s in ((-1.1, 1), (-0.25, -1)):  # монтажная пена по косякам и железная рама
    bx(0.035, 1.97, 0.05, x + s * 0.0, TOP + 0.985, Z_BACK - 0.06, iron, cut=0.5)
    for k in range(9):
        bulb((x - s * 0.004, TOP + 0.12 + k * 0.215, Z_BACK - 0.13), 0.028 + 0.012 * (k % 3), foam)

# ---------- земля, бордюр, оградка ----------
KERB = [(-17.5, 24.0), (-13.0, 23.7), (-9.0, 24.1), (-5.0, 23.8), (-1.9, 24.0), (-1.9, 25.6), (-1.1, 26.0)]
KERB2 = [(0.3, 26.0), (1.3, 25.4), (1.5, 22.2), (2.6, 21.0), (5.0, 20.9), (7.4, 20.8), (9.5, 21.4), (12.2, 22.8), (15.6, 22.8)]
floor_(FX, 9.5, Z_BACK, 26.2, pave)
floor_(9.5, LOT, Z_GATE, 23.0, pave_far, to=FAR)
floor_(-FX, 9.5, Z_FRONT, Z_BACK, pave_far, to=FAR)


def garden(pts, to, m):
    n = len(pts)
    SNOW_Y = G + 0.05
    o = add("FLOOR", m.name, [P(x, SNOW_Y, z) for x, z in pts], [tuple(range(n))], m)
    if o.data.polygons[0].normal.z < 0:
        o.data.polygons[0].flip()
    to.append(o)


for a, b in zip(KERB + KERB2, (KERB + KERB2)[1:]):  # снег за бордюром полосами до стены
    if b[0] - a[0] > 0.01:
        garden([a, b, (b[0], Z_END), (a[0], Z_END)], FAR, snow_far)
floor_(-22.6, -17.5, 24.2, Z_END, snow_far, G + 0.05, FAR)
floor_(15.6, LOT, 22.8, Z_END, snow_far, G + 0.05, FAR)
kerb_line(KERB)
kerb_line(KERB2)
kerb_line([(18.6, 22.8), (LOT - 0.2, 22.8)])
fence_low([(-17.3, 24.15), (-13.0, 23.85), (-9.0, 24.25), (-5.0, 23.95), (-2.05, 24.15)])
fence_low([(1.65, 25.3), (1.65, 22.3), (2.7, 21.15), (5.0, 21.05), (7.4, 20.95), (9.4, 21.5)])
for k in range(26):  # бархатцы за оградкой: сухие, под снегом
    t = k / 26
    x = -16.5 + 14 * t if k < 14 else 2.4 + 6.6 * (k - 14) / 12
    bush(x, (24.75 if k < 14 else 21.75) + 0.2 * (k % 3), 0.42 + 0.1 * (k % 3), G, 200 + k, 5)
# сугробы и тропинки
for x, z, r, h in ((-15.0, 29.0, 1.8, 0.35), (-9.5, 31.5, 2.2, 0.4), (-3.5, 30.5, 1.6, 0.3), (12.5, 31.5, 2.0, 0.38), (9.8, 25.4, 1.5, 0.3), (-19.5, 33.0, 2.5, 0.5), (21.5, 35.6, 1.6, 0.4), (27.6, 26.2, 1.1, 0.35), (10.2, -7.6, 1.0, 0.35), (27.7, -15.4, 1.1, 0.5), (27.6, 16.5, 1.0, 0.4)):
    drift(x, z, r, h, G, seed=x)
footprints([(-12.5, 17.4), (-10.4, 21.0), (-8.0, 23.0), (-3.0, 23.0), (-0.6, 24.6)], G + 0.006, 0.36, 0.1, 31)
footprints([(-0.5, 26.4), (0.8, 30.0), (6.0, 32.3), (12.0, 30.2), (15.0, 28.2)], G + 0.056, 0.37, 0.1, 32)
footprints([(19.6, 28.8), (21.2, 31.0), (22.2, 31.1)], G + 0.056, 0.36, 0.1, 33)
footprints([(0.4, 19.6), (6.0, 19.4), (10.5, 19.9), (16.9, 21.8), (17.2, 24.8)], G + 0.006, 0.37, 0.1, 34)
footprints([(22.8, -15.5), (22.4, -6.0), (20.8, 4.0), (17.3, 15.0), (17.0, 21.0)], G + 0.006, 0.38, 0.1, 35)

# ---------- фура ----------
grey_box, frame_k = mat("truck_box", 0xaeb4b8, 0.5), mat("truck_frame", 0x24262a)
TX, T0, T1 = 4.9, 22.3, 29.0
bx(2.45, 2.45, T1 - T0, TX, 2.0, (T0 + T1) / 2, grey_box, 0.02, cut=0.6)
bx(2.49, 0.24, T1 - T0 + 0.02, TX, 0.72, (T0 + T1) / 2, turq, 0.01, cut=0.8)
for s in (-1, 1):  # двери кузова со штангами смотрят на церковь
    bx(1.17, 2.32, 0.03, TX + s * 0.6, 2.0, T0 - 0.015, grey_box, 0.008, cut=0.6)
    for q in (0.2, 0.85):
        pipe([(TX + s * q, 0.86, T0 - 0.05), (TX + s * q, 3.15, T0 - 0.05)], 0.018, C.steel, 6)
        bx(0.09, 0.05, 0.05, TX + s * q, 1.5, T0 - 0.06, C.steel, cut=0)
    for k in range(4):
        bx(0.12, 0.09, 0.04, TX + s * 1.2, 1.05 + k * 0.62, T0 - 0.03, C.steel, cut=0)
    bx(0.3, 0.12, 0.04, TX + s * 1.0, 0.42, T0 + 0.1, mat("tail", 0x8a1d18), 0.01, cut=0)
bx(2.3, 0.14, 0.12, TX, 0.3, T0 + 0.12, frame_k, cut=0.8)
bx(0.9, 0.24, T1 - T0 + 1.9, TX, 0.42, (T0 + T1) / 2 + 0.9, frame_k, cut=1.2)
bx(2.3, 1.95, 1.75, TX, 1.42, T1 + 1.1, turq, 0.12, cut=0.5)  # кабина
for a, b, c, w_, h_, d_ in ((0, 1.85, 1.985, 2.0, 0.75, 0.02), (-1.155, 1.85, 1.2, 0.02, 0.62, 1.0), (1.155, 1.85, 1.2, 0.02, 0.62, 1.0)):
    bx(w_, h_, d_, TX + a, b, T1 + c, mat("car_glass", 0x18222e), cut=0)
bx(2.32, 0.3, 0.2, TX, 0.45, T1 + 2.0, frame_k, 0.03, cut=0.6)
for s in (-1, 1):
    bx(0.3, 0.16, 0.05, TX + s * 0.85, 0.78, T1 + 1.98, C.glass, 0.02, cut=0)
    for z in (T0 + 1.5, T0 + 2.7, T1 + 1.0):
        put(tube("DECOR", "rubber", [P(TX + s * 0.78, G + 0.5, z), P(TX + s * 1.08, G + 0.5, z), P(TX + s * 1.13, G + 0.5, z)], lambda t: 0.5 if t < 0.9 else 0.45, 18, rubber))
        put(tube("DECOR", "tin", [P(TX + s * 1.1, G + 0.5, z), P(TX + s * 1.14, G + 0.5, z)], 0.24, 12, tin))
sheet_up(10, 16, lambda i, j: (TX - 1.2 + 2.4 * i, 3.21 + 0.2 * math.sin(i * math.pi) ** 0.35 * math.sin(j * math.pi) ** 0.3 * (1 + 0.2 * wave(i * 4, j * 9)), T0 + 0.03 + (T1 - T0 - 0.06) * j))
sheet_up(6, 6, lambda i, j: (TX - 1.05 + 2.1 * i, 2.38 + 0.14 * math.sin(i * math.pi) ** 0.4 * math.sin(j * math.pi) ** 0.4, T1 + 0.3 + 1.6 * j))
for z in (T0 + 0.8, T0 + 2.1):  # два баскетбольных щита на крыше
    with place(TX + 0.35, 3.44, z, 0.25):
        bx(1.2, 0.04, 0.85, 0, 0, 0, C.white, 0.01, cut=0)
        for a, b, w_, d_ in ((0, -0.41, 1.2, 0.03), (0, 0.41, 1.2, 0.03), (-0.59, 0, 0.03, 0.85), (0.59, 0, 0.03, 0.85), (0, 0.02, 0.45, 0.03), (0, 0.3, 0.45, 0.03)):
            bx(w_, 0.008, d_, a, 0.024, b, C.dark, cut=0)
        pipe([(0.23 * math.cos(a), 0.2 + 0.23 * math.sin(a), 0.1) for a in (2 * math.pi * k / 14 for k in range(14))], 0.012, C.red, 5, True)
        for a in (0.4, 2.7, 4.7):
            pipe([(0.23 * math.cos(a), 0.2 + 0.23 * math.sin(a), 0.1), (0.05 * math.cos(a), 0.02, 0.05)], 0.008, C.red, 4)
solid_at(TX, (T0 + T1) / 2 + 0.95, 2.5, T1 - T0 + 2.0, True)

# ---------- деревья ----------
white_bark = mat("fig_bark", 0xb7b0a8)


def fig(x, z, h, seed):
    """Инжир: светлые кривые ветви от самой земли."""
    q = random.Random(seed)

    def grow(p, d, ln, r, depth):
        mid = p + d * ln * 0.5 + Vector((q.uniform(-1, 1), q.uniform(-1, 1), q.uniform(-0.6, 0.6))) * ln * 0.1
        end = p + d * ln
        put(tube("DECOR", "branch", [p, mid, end], lambda t: r * (1 - 0.35 * t), 5 if depth < 2 else 3, white_bark))
        if depth < 4:
            for k in range(2):
                grow(end, (d + Vector((q.uniform(-1, 1), q.uniform(-1, 1), q.uniform(0, 0.9))) * 0.6).normalized(), ln * q.uniform(0.62, 0.85), r * 0.62, depth + 1)

    for k in range(6):
        a = 2 * math.pi * k / 6 + q.uniform(-0.3, 0.3)
        grow(Vector(P(x + 0.1 * math.cos(a), G, z + 0.1 * math.sin(a))), Vector((math.cos(a) * 0.75, math.sin(a) * 0.75, 1)).normalized(), h * 0.3, 0.05, 1)
    drift(x, z, 0.8, 0.2, G, seed=seed)
    solid_at(x, z, 0.7, 0.7)


for x, z, h, s in ((-5.6, 26.1, 3.3, 3), (2.9, 23.2, 2.9, 5), (-11.2, 27.0, 3.5, 7), (9.6, 23.4, 3.0, 9)):
    fig(x, z, h, s)
for x, z, h, s in ((-15.8, 32.0, 7.5, 71), (12.6, 27.0, 6.0, 72), (26.4, 27.2, 6.8, 73)):
    bare(x, z, h, s)
    solid_at(x, z, 0.4, 0.4)
    drift(x, z, 0.8, 0.2, G, seed=s)
cyl(-7.8, 27.6, G, G + 0.42, 0.3, mat("bark_dark", 0x2a211d), 0.25, 11)  # пень
cyl(-7.8, 27.6, G + 0.42, G + 0.43, 0.24, mat("log_cut", 0xc49a62), 0.24, 11)
drift(-7.8, 27.6, 0.2, 0.08, G + 0.45, seed=5)
solid_at(-7.8, 27.6, 0.55, 0.55)
gj = random.Random(77)
for k in range(15):  # густые можжевельники вдоль каменной стены
    x = -20.5 + k * 2.95 + gj.uniform(-0.5, 0.5)
    z, h, r = 35.6 + gj.uniform(-0.7, 0.5), gj.uniform(4.6, 7.4), gj.uniform(1.25, 1.7)
    if x < 22.4:
        thuja(x, z, h, r, 300 + k, lights=k in (5, 9), fine=False)
        solid_at(x, z, 1.7, 1.7)
for x, z, h, r, s in ((28.0, 29.6, 5.0, 0.95, 331), (24.2, 36.4, 5.6, 1.35, 332)):
    thuja(x, z, h, r, s, fine=False)
    solid_at(x, z, 1.5, 1.4)

# ---------- каменная стена, вышка ----------
WH = 3.1
face([(-22.6, G, Z_END), (LOT, G, Z_END), (LOT, G + WH, Z_END), (-22.6, G + WH, Z_END)], stone, (0, 1, 0), FAR)
face([(LOT, G, 22.8), (LOT, G, Z_END), (LOT, G + WH, Z_END), (LOT, G + WH, 22.8)], stone, (0, 1, 30), FAR)
face([(LOT, G, Z_GATE), (LOT, G, 22.8), (LOT, G + 2.1, 22.8), (LOT, G + 2.1, Z_GATE)], concrete, (0, 1, 0), FAR)
face([(LOT + 0.15, G, Z_GATE), (LOT + 0.15, G, Z_END), (LOT + 0.15, G + 2.1, Z_END), (LOT + 0.15, G + 2.1, Z_GATE)], concrete, (90, 1, 0), FAR)
sheet_up(70, 3, lambda i, j: (-22.6 + 51.4 * i, G + WH + 0.13 * math.sin(j * math.pi) ** 0.6 * (0.8 + 0.4 * wave(i * 50, 3)), Z_END - 0.12 + 0.34 * j))
sheet_up(54, 3, lambda i, j: (LOT - 0.1 + 0.34 * j, G + (2.1 if Z_GATE + 55 * i < 22.8 else WH) + 0.13 * math.sin(j * math.pi) ** 0.6 * (0.8 + 0.4 * wave(i * 50, 7)), Z_GATE + 55 * i))
for k in range(20):  # столбы бетонной ограды
    bx(0.12, 2.16, 0.16, LOT - 0.04, G + 1.08, Z_GATE + 0.6 + k * 2.05, mat("concrete", 0x85837d), cut=0.8)
mesh_m = mat("chain_mesh", 0x8f979c)
for k in range(27):  # сетка над стеной
    x = -22.5 + k * 1.97
    pipe([(x, G + WH, Z_END + 0.08), (x, G + WH + 1.0, Z_END + 0.08)], 0.02, C.steel, 4)
    for s in (0, 1):
        for q in range(4):
            a = x + q * 0.4925
            pipe([(a, G + WH + s, Z_END + 0.08), (min(a + 0.985, LOT), G + WH + 1 - s, Z_END + 0.08)], 0.006, mesh_m, 3)
pipe([(-22.6, G + WH + 1.0, Z_END + 0.08), (LOT, G + WH + 1.0, Z_END + 0.08)], 0.014, C.steel, 4)
pipe([(LOT - 0.12, G + 1.75, 24.0), (LOT - 0.12, G + 1.75, Z_END - 0.15), (12.0, G + 1.75, Z_END - 0.15)], 0.034, gas, 6)
cable((LOT - 0.1, G + 2.3, 23), (LOT - 0.1, G + 2.2, 37.8), 0.25)
with place(9.5, G, 43.5):  # зелёная вышка за стеной
    for a in (-0.7, 0.7):
        for b in (-0.7, 0.7):
            pipe([(a * 1.5, 0, b * 1.5), (a, 4.6, b)], 0.06, C.dark, 5)
    for y in (1.6, 3.2):
        for s in (-1, 1):
            pipe([(-1.0, y, s * 0.95), (1.0, y + 0.9, s * 0.9)], 0.03, C.dark, 4)
    green = mat("tower_green", 0x3c6b58)
    bx(1.7, 1.0, 1.7, 0, 5.1, 0, green, 0.02, cut=0.7)
    for a in (-0.8, 0.8):
        for b in (-0.8, 0.8):
            bx(0.1, 0.9, 0.1, a, 6.0, b, green, cut=0)
    bx(1.5, 0.75, 1.5, 0, 6.0, 0, unlit, cut=0)
    bx(2.1, 0.12, 2.1, 0, 6.5, 0, green, 0.02, cut=0)
    sheet_up(6, 6, lambda i, j: (-1.05 + 2.1 * i, 6.56 + 0.22 * math.sin(i * math.pi) ** 0.5 * math.sin(j * math.pi) ** 0.5, -1.05 + 2.1 * j))

# ---------- беседка ----------
BX, BZ, BR = 17.0, 28.0, 2.35
shingle, lath, orange_w = mat("shingle", 0x5b4031), mat("lattice", 0xe9e6de), mat("rail_orange", 0xb5713a)
oct_ = [math.pi / 8 + math.pi / 4 * k for k in range(8)]
at8 = lambda k, r, y: (BX + r * math.cos(oct_[k % 8]), y, BZ + r * math.sin(oct_[k % 8]))
put(tube("DECOR", "gazebo_floor", [P(BX, G - 0.05, BZ), P(BX, G + 0.13, BZ)], BR + 0.12, 16, mat("gazebo_base", 0x9c9288)))
put(tube("DECOR", "gazebo_deck", [P(BX, G + 0.13, BZ), P(BX, G + 0.15, BZ)], BR + 0.02, 16, C.oak))
step(BX - 1.75, BX + 1.75, BZ - 2.2, BZ + 2.2, G + 0.15)
step(BX - 2.2, BX + 2.2, BZ - 1.4, BZ + 1.4, G + 0.15)
for k in range(8):
    a, b = at8(k, BR, 0), at8(k + 1, BR, 0)
    cyl(a[0], a[2], G + 0.1, G + 2.45, 0.06, C.white, 0.055, 8)
    pipe([(a[0], G + 2.42, a[2]), (b[0], G + 2.42, b[2])], 0.05, C.white, 5)
    lerp = lambda t, y: (a[0] + (b[0] - a[0]) * t, G + y, a[2] + (b[2] - a[2]) * t)
    for y0, y1, n in ((2.05, 2.4, 7),):  # решётка под крышей
        for q in range(n):
            for s in (0, 1):
                pipe([lerp(q / n, y0 if s else y1), lerp((q + 1) / n, y1 if s else y0)], 0.01, lath, 3)
        pipe([lerp(0, y0), lerp(1, y0)], 0.022, C.white, 4)
    entry_ = k == 5  # вход со стороны церкви
    if not entry_:
        for y in (0.95, 0.3):
            pipe([lerp(0, y), lerp(1, y)], 0.032, orange_w, 5)
        for q in range(1, 9):
            pipe([lerp(q / 9, 0.3), lerp(q / 9, 0.95)], 0.017, orange_w, 4)
        with place((a[0] + b[0]) / 2, G, (a[2] + b[2]) / 2, math.atan2(-(b[2] - a[2]), b[0] - a[0])):
            solid(1.85, 0.08)
        if k not in (4, 6):  # лавка по кругу
            c, d = at8(k, BR - 0.12, 0), at8(k + 1, BR - 0.12, 0)
            e, f_ = at8(k, BR - 0.55, 0), at8(k + 1, BR - 0.55, 0)
            put(recalc(add("DECOR", "bench_wood", [P(q[0], G + 0.6 - y, q[2]) for y in (0, 0.05) for q in (c, d, f_, e)], [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], mat("bench_wood", 0x4a2f22))))
            m_ = at8(k, BR - 0.34, 0), at8(k + 1, BR - 0.34, 0)
            cx, cz = (m_[0][0] + m_[1][0]) / 2, (m_[0][2] + m_[1][2]) / 2
            with place(cx, G, cz, math.atan2(-(b[2] - a[2]), b[0] - a[0])):
                solid(1.45, 0.4)
            WALK["spots"].append({"kind": "seat", "x": cx, "y": G + 0.15, "z": cz, "yaw": math.atan2(BX - cx, BZ - cz)})
    p, q = at8(k, BR + 0.45, G + 2.38), at8(k + 1, BR + 0.45, G + 2.38)
    apex = (BX, G + 3.75, BZ)
    up_ = (BX + (p[0] + q[0] - 2 * BX) * 9, 60, BZ + (p[2] + q[2] - 2 * BZ) * 9)
    flat([p, q, apex], shingle, up_)
    flat([p, q, apex], C.oak, (BX, -60, BZ))
    mix = lambda i, j: tuple((p[c_] + (q[c_] - p[c_]) * i) * (1 - j) + apex[c_] * j for c_ in range(3))
    sheet_up(6, 4, lambda i, j: (lambda s_: (s_[0], s_[1] + 0.03 + 0.12 * math.sin(min(1, 0.15 + j) * math.pi) ** 0.5 * math.sin(max(0.04, min(0.96, i)) * math.pi) ** 0.3, s_[2]))(mix(i, 0.1 + 0.07 * wave(i * 5 + k, 2) + 0.88 * j * 0.98)))
    lights_along([(p[0], p[1] - 0.04, p[2]), (q[0], q[1] - 0.04, q[2])], 4.2, 0.07)
bulb((BX, G + 3.86, BZ), 0.09, C.white)
bulb((BX, G + 2.35, BZ), 0.1, lamp_lit, 2)
pipe([(BX, G + 3.6, BZ), (BX, G + 2.42, BZ)], 0.008, C.black, 3)
light("POINT", "gazebo_lamp", P(BX, G + 2.15, BZ), 95, 0xffc27a, shadow_soft_size=0.12)
WALK["spots"].append({"kind": "lamp", "x": BX, "y": G + 2.35, "z": BZ, "yaw": 0.0})
cyl(BX, BZ, G + 0.15, G + 0.85, 0.05, C.white, 0.05, 8)  # столик
cyl(BX, BZ, G + 0.85, G + 0.89, 0.45, orange_w, 0.45, 18)
cyl(BX + 0.12, BZ, G + 0.89, G + 1.05, 0.05, C.red, 0.055, 9)  # термос и кружки
cyl(BX - 0.15, BZ + 0.1, G + 0.89, G + 0.98, 0.035, C.white, 0.04, 9)
solid_at(BX, BZ, 0.7, 0.7)

# ---------- сарай ----------
QX0, QX1, QZ0, QZ1, QH = 22.6, 27.2, 30.6, 35.0, 2.65
tile_b, tile_w = surf("shed_tile", 0xb99b83, "TILE33"), surf("shed_wall", 0xb8a08c, "WTILE")
S = Room("Сарай", QX0 + 0.2, QX1 - 0.2, QZ0 + 0.2, QZ1 - 0.2, G + 0.1, 2.3, VIEW)
opening(S.W, 31.4, 32.35, 2.02, QX0, plaster, floor=tile_b)
S.finish(tile_b, surf("shed_ceiling", 0x9b938a, "PAINT"), [(2.3, tile_w)])
SURF.append(holed_wall("WALLS", "shed_w", lambda u, y: P(QX0, y, u), (QZ0, QZ1, G, G + QH + 0.35), [(31.4, 32.35, G + 0.1, G + 2.12)], plaster, P(0, 1, 33)))
face([(QX0, G, QZ0), (QX1, G, QZ0), (QX1, G + QH, QZ0), (QX0, G + QH + 0.35, QZ0)], plaster, (25, 1, 0))
face([(QX0, G, QZ1), (QX1, G, QZ1), (QX1, G + QH, QZ1), (QX0, G + QH + 0.35, QZ1)], plaster, (25, 1, 90))
face([(QX1, G, QZ0), (QX1, G, QZ1), (QX1, G + QH, QZ1), (QX1, G + QH, QZ0)], plaster, (90, 1, 33))
for a, b in ((QZ0 - 0.03, 31.36), (32.39, QZ1 + 0.03)):
    bx(0.04, 0.42, b - a, QX0 - 0.015, G + 0.21, (a + b) / 2, pink, cut=0.7)
for z in (QZ0 - 0.015, QZ1 + 0.015):
    bx(QX1 - QX0 + 0.06, 0.42, 0.04, (QX0 + QX1) / 2, G + 0.21, z, pink, cut=0.7)
sheet_up(12, 8, lambda i, j: (QX0 - 0.14 + (QX1 - QX0 + 0.28) * i, G + QH + 0.38 - 0.35 * i + 0.17 * math.sin(i * math.pi) ** 0.35 * math.sin(j * math.pi) ** 0.35 * (1 + 0.2 * wave(i * 5, j * 5)), QZ0 - 0.14 + (QZ1 - QZ0 + 0.28) * j))
for z in (QZ0 - 0.1, QZ1 + 0.1):
    flat([(QX0 - 0.12, G + QH + 0.33, z), (QX1 + 0.12, G + QH - 0.02, z), (QX1 + 0.12, G + QH + 0.05, z), (QX0 - 0.12, G + QH + 0.4, z)], C.brown, (25, 1, 33 + (z - 33) * 30))
bx(0.03, 0.09, QZ1 - QZ0 + 0.24, QX0 - 0.12, G + QH + 0.36, (QZ0 + QZ1) / 2, C.brown, cut=0.8)
with place((QX0 + QX1) / 2, G, (QZ0 + 0.1)):
    solid(QX1 - QX0, 0.2, tall=True)
with place((QX0 + QX1) / 2, G, (QZ1 - 0.1)):
    solid(QX1 - QX0, 0.2, tall=True)
with place(QX1 - 0.1, G, (QZ0 + QZ1) / 2):
    solid(0.2, QZ1 - QZ0, tall=True)
for a, b in ((QZ0, 31.4), (32.35, QZ1)):
    with place(QX0 + 0.1, G, (a + b) / 2):
        solid(0.2, b - a, tall=True)
door("shed", (QX0 - 0.01, 32.342), (QX0 - 0.01, 31.408), 1.98, 104, lambda w, h: steel_door(w, h, 0x5a1f22), y=G + 0.1, opened=False)
dred = mat("frame_red", 0x5a1f22)
for z in (31.37, 32.38):
    bx(0.07, 2.05, 0.06, QX0 - 0.02, G + 1.12, z, dred, cut=0.6)
bx(0.07, 0.06, 1.07, QX0 - 0.02, G + 2.15, 31.875, dred, cut=0)
with place(QX0, G, 31.9, -math.pi / 2):  # рваный навес над дверью
    STACK.append(STACK[-1] @ Matrix.Rotation(0.0, 4, "X"))
    corr(-1.0, 0.9, 0.02, 2.5, 1.0, 2.28, mat("old_tin", 0x6b6660), 0.13, 0.02, snow_=0.8)
    for x in (-0.95, 0.85):
        pipe([(x, 2.0, 0.02), (x, 2.28, 0.9)], 0.014, iron, 4)
    STACK.pop()
    icicles((-0.9, 2.27, 1.0), (0.85, 2.27, 1.0), 9, 0.25, 4)
    bx(0.12, 0.17, 0.1, 0.98, 2.1, 0.09, lamp_lit, 0.01, cut=0)
    light("POINT", "shed_lamp", STACK[-1] @ P(1.0, 2.0, 0.45), 36, 0xffc27a, shadow_soft_size=0.1)
lamp(S, 24.9, 32.8, 40)
switch(S.W, 32.6)
with S.at(26.5, 33.2, -math.pi / 2 + 0.06):  # жёлтая дверь прислонена к стене
    STACK.append(STACK[-1] @ Matrix.Rotation(0.16, 4, "X"))
    yel = mat("door_yellow", 0xc79436)
    bx(0.85, 1.7, 0.05, 0, 0.86, 0, yel, 0.006, cut=0.5)
    for a, b, w_, h_ in ((0, 1.66, 0.85, 0.08), (0, 0.06, 0.85, 0.08), (-0.39, 0.86, 0.07, 1.6), (0.39, 0.86, 0.07, 1.6)):
        bx(w_, h_, 0.02, a, b, 0.03, mat("door_yellow_d", 0xa87625), cut=0)
    STACK.pop()
    solid(0.9, 0.45)
with S.at(26.3, 31.4):
    boxes(0, 0, ((0.6, 0.42, 0.45, 0xb68a5a, 0), (0.45, 0.3, 0.4, 0xd9d6cc, 0.05)))
    solid(0.65, 0.5)
leaf_m = mat("dry_leaf", 0x5b4230)
for k in range(60):  # листья намело через порог
    a, r = rq.uniform(-1.2, 1.2), rq.random() ** 0.6 * 2.4
    with place(QX0 + 0.25 + r * math.cos(a), G + 0.104, 31.9 + r * 0.6 * math.sin(a), rq.uniform(0, 6)):
        if 0.3 < r * math.cos(a) < 4:
            bx(0.07, 0.006, 0.045, 0, 0.003, 0, leaf_m, cut=0)
with place(21.9, G, 33.3, math.pi / 2 + 0.2):  # школьный стул у стены
    for s in (-1, 1):
        pipe([(s * 0.17, 0, 0.18), (s * 0.17, 0.42, 0.17), (s * 0.17, 0.44, -0.17), (s * 0.17, 0.82, -0.24)], 0.012, C.dark, 5)
        pipe([(s * 0.17, 0, -0.22), (s * 0.17, 0.44, -0.15)], 0.012, C.dark, 5)
    bx(0.4, 0.02, 0.38, 0, 0.45, 0.0, mat("school_ply", 0xb98a3f), 0.008, cut=0)
    bx(0.4, 0.18, 0.02, 0, 0.74, -0.215, mat("school_ply", 0xb98a3f), 0.008, cut=0)
    solid(0.45, 0.45)
# проход между сараем и стеной с калиткой из прутьев
for k in range(8):
    pipe([(QX0 - 0.0, G + 0.08, QZ1 + 0.2 + k * 0.14), (QX0, G + 1.75, QZ1 + 0.2 + k * 0.14)], 0.013, rust, 4)
for y in (0.1, 0.9, 1.75):
    pipe([(QX0, G + y, QZ1 + 0.12), (QX0, G + y, QZ1 + 1.28)], 0.022, rust, 5)
with place(QX0, G, QZ1 + 0.7):
    solid(0.08, 1.3)
pipe([(24.0, G + 0.5, 37.6), (27.5, G + 0.7, 37.6), (27.5, G + 2.6, 37.6)], 0.055, C.grey, 8)

# ---------- что сложено у стены ----------
with place(28.2, G, 31.6, -math.pi / 2):
    for k in range(3):  # чугунные батареи
        with place(-0.9, 0.0, 0.05 + k * 0.16):
            radiator(0.9, 0.55, C.white, y=0.05)
    for x in (0.35, 0.6):  # ржавые решётки
        for q in range(7):
            pipe([(x + q * 0.12, 0.05, 0.1 + 0.2 * (x > 0.5)), (x + q * 0.12, 1.25, -0.12 + 0.2 * (x > 0.5))], 0.009, rust, 4)
        for y in (0.1, 0.65, 1.2):
            pipe([(x - 0.05, y, 0.1 - y * 0.18 + 0.2 * (x > 0.5)), (x + 0.77, y, 0.1 - y * 0.18 + 0.2 * (x > 0.5))], 0.013, rust, 4)
    sheet_up(8, 3, lambda i, j: (-1.35 + 0.9 * i, 0.6 + 0.09 * math.sin(i * math.pi) ** 0.4 * math.sin(j * math.pi) ** 0.5, 0.05 + 0.48 * j))
    solid(2.7, 0.7, 0, 0.2)
tarp, tarp_w = mat("tarp_red", 0xb8262c), mat("tarp_white", 0xd9dadb)
with place(21.2, G, 27.0, 0.3):  # вещи под красно-белым тентом, на нём таз
    sheet_up(14, 9, lambda i, j: (-0.75 + 1.5 * i, 0.05 + 0.85 * min(1, 5 * i, 5 * (1 - i), 4 * j, 4 * (1 - j)) * (1 + 0.12 * wave(i * 7, j * 7)), -0.5 + 1.0 * j), tarp)
    sheet_up(8, 7, lambda i, j: (-0.8 + 0.85 * i, 0.07 + 0.87 * min(1, 5 * i + 0.05, 4 * j, 4 * (1 - j)) * (1 + 0.12 * wave(i * 4, j * 7)), -0.52 + 1.04 * j), tarp_w)
    put(tube("DECOR", "basin", [P(0.1, 0.95, 0), P(0.1, 1.09, 0)], lambda t: 0.2 + 0.08 * t, 14, C.white))
    drift(0.1, 0, 0.24, 0.07, 1.09, seed=3)
    with place(1.25, 0, 0.05):  # белая плита и мебель под плёнкой
        bx(0.55, 0.8, 0.55, 0, 0.4, 0, C.plastic, 0.02, cut=0.4)
        bx(0.5, 0.05, 0.5, 0, 0.83, 0, lump, 0.02, cut=0)
    with place(2.35, 0, 0):
        film = mat("film", 0xb9c0c6, 0.3)
        sheet_up(12, 8, lambda i, j: (-0.7 + 1.4 * i, 0.04 + (0.55 + 0.35 * math.sin(i * 2.6)) * min(1, 4 * i, 4 * (1 - i), 4 * j, 4 * (1 - j)) * (1 + 0.16 * wave(i * 9, j * 9)), -0.5 + 1.0 * j), film)
    solid(4.0, 1.05, 1.05, 0)
with place(27.9, G, 24.6, math.pi / 2 + 0.05):  # велосипед у ограды
    for x in (-0.52, 0.52):
        pipe([(x + 0.33 * math.cos(a), 0.34 + 0.33 * math.sin(a), 0) for a in (2 * math.pi * k / 18 for k in range(18))], 0.018, rubber, 5, True)
        for k in range(6):
            a = math.pi * k / 6
            pipe([(x + 0.32 * math.cos(a), 0.34 + 0.32 * math.sin(a), 0), (x - 0.32 * math.cos(a), 0.34 - 0.32 * math.sin(a), 0)], 0.003, C.steel, 3)
    blue_ = mat("bike_blue", 0x2a5d8f)
    for a, b in (((-0.52, 0.34), (-0.15, 0.8)), ((-0.15, 0.8), (0.38, 0.82)), ((0.38, 0.82), (-0.05, 0.32)), ((-0.05, 0.32), (-0.15, 0.84)), ((-0.05, 0.32), (-0.52, 0.34)), ((0.36, 0.95), (0.52, 0.34))):
        pipe([(*a, 0), (*b, 0)], 0.016, blue_, 6)
    bx(0.24, 0.05, 0.13, -0.16, 0.9, 0, C.black, 0.02, cut=0)
    pipe([(0.34, 0.97, -0.26), (0.38, 1.0, 0), (0.34, 0.97, 0.26)], 0.012, C.dark, 5)
    solid(1.6, 0.3)

# ---------- стоянка: стена церкви, навес, микроавтобус, машины ----------
E_ = -FX
for lo, hi, m in ((G, G + 0.62, brick_p), (G + 0.62, EAVE, plaster_f)):
    x = E_ + (0.05 if m is brick_p else 0.02)
    cut = [(a, b, max(lo, c), min(hi, d)) for a, b, c, d in ((8.36, 9.28, G, 2.08),) if d > lo and c < hi]  # дверь с площадки (rooms_ground.py)
    (SURF if m is brick_p else FAR).append(holed_wall("WALLS", m.name, lambda z, y, x=x: P(x, y, z), (Z_FRONT, Z_BACK, lo, hi), cut, m, P(90, 1, 4)))
bx(0.5, 0.06, Z_BACK - Z_FRONT, E_ + 0.24, EAVE + 0.02, (Z_BACK + Z_FRONT) / 2, C.white, cut=1.2)
pipe([(E_ + 0.52, EAVE + 0.02, Z_FRONT), (E_ + 0.52, EAVE + 0.02, Z_BACK)], 0.06, C.plastic, 6)
sheet_up(44, 4, lambda i, j: (E_ + 0.46 - 0.75 * j, EAVE + 0.13 + (0.0 if j == 0 else (0.16 + 0.05 * wave(i * 25, 2)) * (0.8 if j < 0.3 else 1)) + 0.75 * j * 1.15 * (1 - 0.35 * j), Z_FRONT + (Z_BACK - Z_FRONT) * i))
icicles((E_ + 0.54, EAVE - 0.04, Z_FRONT + 0.2), (E_ + 0.54, EAVE - 0.04, Z_BACK - 0.2), 60, 0.32, 13)
lights_along([(E_ + 0.57, EAVE - 0.02, Z_FRONT + 0.1), (E_ + 0.57, EAVE - 0.02, Z_BACK - 0.1)], 2.6, 0.07)
for z in (-5.8, -2.3, 1.2, 4.7, 11.6, 14.6):
    with place(E_ + 0.02, G + 1.45, z, math.pi / 2):
        arch_lit(1.5, 1.95, 30)
for z in (Z_FRONT + 0.3, 7.2, Z_BACK - 0.3):
    pipe([(E_ + 0.5, EAVE - 0.02, z), (E_ + 0.1, EAVE - 0.4, z), (E_ + 0.1, G + 0.15, z), (E_ + 0.28, G + 0.05, z)], 0.05, C.plastic, 7)
for z in (3.0, 10.28):
    with place(E_ + 0.02, 2.5, z, math.pi / 2):
        outdoor_unit()
for z0_, z1_ in ((Z_FRONT + 0.1, 7.95), (9.7, Z_BACK - 0.2)):  # сугроб под стеной, у двери разметено
    sheet_up(round((z1_ - z0_) * 1.5), 5, lambda i, j: (E_ + 0.05 + (0.8 + 0.2 * wave(3, z0_ + (z1_ - z0_) * i)) * j * min(1, 0.4 + 5 * i, 0.4 + 5 * (1 - i)), G - 0.02 + (0.28 + 0.1 * wave(1, z0_ + (z1_ - z0_) * i)) * (1 - j) ** 1.4 * min(1, 9 * i, 9 * (1 - i)), z0_ + (z1_ - z0_) * i))
# дверь с площадки на стоянку: крыльцо, наличник, козырёк, фонарь
DY = -0.14
with place(E_, 0, 8.82, math.pi / 2):  # x — вдоль стены, z — от неё
    bx(1.5, DY - G, 1.15, 0, (DY + G) / 2, 0.575, C.grey, 0.012)
    bx(0.94, -DY, 0.07, 0, DY / 2 - 0.004, 0.035, C.grey)  # порог
    bx(0.8, 0.014, 0.5, 0, DY + 0.008, 0.42, C.black, 0.004, cut=0.4)
    for s in (-1, 1):
        bx(0.08, 2.08 - DY, 0.05, s * 0.5, (2.08 + DY) / 2, 0.055, C.plastic, 0.004)
        pipe([(s * 0.66, 1.95, 0.05), (s * 0.66, 2.12, 0.5), (s * 0.66, 2.36, 0.85)], 0.013, C.dark, 5)
    bx(1.08, 0.08, 0.05, 0, 2.12, 0.055, C.plastic, 0.004)
    bx(1.5, 0.04, 0.95, 0, 2.4, 0.5, wine, 0.008)
    bx(1.46, 0.07, 0.9, 0, 2.455, 0.5, lump, 0.03)
    bx(0.14, 0.1, 0.12, 0, 2.31, 0.12, C.dark, 0.01, cut=0)
    bulb((0, 2.24, 0.14), 0.045, lamp_lit)
    with place(1.0, G, 0.16, 0.1):  # лопата для снега
        pipe([(0, 0.3, 0.0), (0.03, 1.4, -0.1)], 0.014, C.oak, 5)
        bx(0.36, 0.34, 0.02, 0, 0.17, 0.02, C.blue, 0.01, cut=0)
step(E_, E_ + 1.15, 8.07, 9.57, DY)
lights_along([(E_ + 0.98, 2.37, 8.07), (E_ + 0.98, 2.37, 9.57)], 6.0, 0.04)
light("POINT", "side_door_lamp", P(E_ + 0.3, 2.15, 8.82), 45, 0xffd9a8, shadow_soft_size=0.07)
face([(E_, G, -8.55), (13.2, G, -8.55), (13.2, G + 1.9, -8.55), (E_, G + 1.9, -8.55)], concrete, (11, 1, 30), FAR)
bx(13.2 - E_, 0.08, 0.34, (E_ + 13.2) / 2, G + 1.93, -8.58, lump, 0.03, cut=0.7)
solid_at(13.32, -10.5, 0.3, 13.0, True)
solid_at(14.85, -15.9, 2.5, 2.6, True)

KX0, KX1, KZ0, KZ1 = 16.3, 20.2, -15.6, -8.6  # навес
for x in (KX0 + 0.08, KX1 - 0.08):
    for z in (KZ0 + 0.1, (KZ0 + KZ1) / 2, KZ1 - 0.1):
        bx(0.09, 2.75, 0.09, x, G + 1.375, z, C.brown, cut=0.7)
        solid_at(x, z, 0.14, 0.14)
corr(KX0, KX1, KZ0, G + 3.3, KZ1, G + 3.05, wine, 0.2, 0.03, snow_=None)
sheet_up(12, 14, lambda i, j: (KX0 + 0.05 + (KX1 - KX0 - 0.1) * i, G + 3.32 - 0.25 * j + 0.17 * math.sin(i * math.pi) ** 0.3 * math.sin(j * math.pi) ** 0.3 * (1 + 0.2 * wave(i * 4, j * 7)), KZ0 + 0.05 + (KZ1 - KZ0 - 0.1) * j))
for (xa, za), (xb, zb) in (((KX0, KZ0), (KX1, KZ0)), ((KX1, KZ0), (KX1, KZ1)), ((KX1, KZ1), (KX0, KZ1)), ((KX0, KZ1), (KX0, KZ0))):  # бордовый профлист по краю
    ln = math.hypot(xb - xa, zb - za)
    n = round(ln / 0.18) * 4
    ox, oz = (zb - za) / ln, -(xb - xa) / ln
    prof = lambda i: 0.03 * (round(i * n) % 4 > 1)
    for s in (1, -1):
        sheet_up(n, 1, lambda i, j: (xa + (xb - xa) * i + ox * (prof(i) + s * 0.004), G + 2.55 + 0.85 * j, za + (zb - za) * i + oz * (prof(i) + s * 0.004)), wine, up=(ox * s, 0, oz * s))
lights_along([(KX0 - 0.06, G + 2.52, KZ1 + 0.06), (KX1 + 0.06, G + 2.52, KZ1 + 0.06), (KX1 + 0.06, G + 2.52, KZ0 - 0.06)], 3.4, 0.07)
for z in (-14.0, -10.2):
    bx(0.7, 0.05, 0.12, 18.2, G + 2.92, z, lamp_lit, 0.01, cut=0)
    light("AREA", "carport_lamp", P(18.2, G + 2.8, z), 34, 0xffe0b4, P(18.2, G, z), size=0.8)
rails([(KX1 + 0.25, G, KZ0 + 0.3), (KX1 + 0.25, G, KZ1 - 1.6)], C.brown, 0.85, 0.16, 0.02)
floor_(KX0 - 0.1, KX1 + 0.35, KZ0 - 0.2, KZ1 + 0.1, surf("carport_slab", 0x8e8a83, "PAINT"), G + 0.012, FAR)
with place(18.1, G, -12.2, -math.pi / 2):  # белый микроавтобус носом в глубину двора
    STACK.append(STACK[-1] @ Matrix.Diagonal((1.24, 1.12, 1.27, 1.0)))
    car(0xd9dcdd, "van", 0)
    STACK.pop()
    solid(5.9, 2.05, tall=True)
for x, z, c, kind, yaw in ((11.6, 19.0, 0x2f63a0, "hatch", math.pi / 2 + 0.03), (14.6, 19.6, 0x2f7f9c, "hatch", math.pi / 2 - 0.02), (21.4, 19.9, 0xc9bfa6, "sedan", math.pi / 2), (26.4, 6.5, 0x4a4e55, "sedan", math.pi + 0.03), (26.3, 1.4, 0x7a2326, "hatch", math.pi - 0.02)):
    with place(x, G, z, yaw):
        car(c, kind, 1.0)
        solid(4.4, 1.9)
for x, z in ((22.6, 12.0), (11.0, -5.6), (25.2, -6.0), (-13.8, 23.0), (0.9, 24.9), (12.6, 23.9), (20.6, 30.0)):
    park_lamp(x, z)
for z in (5.0, 13.2):  # гирлянды через стоянку
    cyl(25.2, z, G, G + 4.2, 0.05, iron, 0.04, 7)
    solid_at(25.2, z, 0.14, 0.14)
    lights_along([(E_ + 0.55 + (25.2 - E_ - 0.55) * t, 3.55 + 0.2 * t - 5.0 * t * (1 - t) * 0.6, z) for t in (q / 16 for q in range(17))], 1.8, 0.0, -0.05)
snowman(21.0, 24.6, G, -2.6)
sledge(8.2, 30.6, G + 0.05, 1.1)
cat(-3.0, 2.42, 21.6, 2.2)
bin_(10.0, 17.9, G)
crow(TX - 0.6, 3.42, T1 - 0.7, 1.0)
crow(6.0, G + WH + 1.02, Z_END + 0.08, 2.6)

light("SUN", "dusk", P(-20, 30, -10), 0.7, 0x9db8e8, P(-10, 0, 5), angle=0.6)
finish("back", 2048, 1.28, world=(0.115, 0.15, 0.235), rays=0.8, split=lambda p: p.x > 9.2 and p.y > -23.5, tints=TINTS)
