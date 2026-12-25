"""
Коридор между залом и площадкой у туалета: свет запечён, как в зале.
Запуск: npm run corridor:build (--quick — быстрая проверка, --check — только совпавшие плоскости).
Размеры — CORRIDOR в src/lib/venue.ts, сняты на глаз с фотографий 22.12.2026. Кирпич и мрамор рисует приложение,
чтобы вблизи они были чёткими. Зеркало в еловой раме тоже настоящее: отражение считает приложение.
"""
import json, os, random, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *  # noqa: E402,F403
import rooms_kit as R  # noqa: E402  створки, выключатели и план для прогулки

L = json.load(open(os.path.join(ROOT, "assets", "venue", "venue-layout.json"), encoding="utf-8"))
C, D2 = L["corridor"], L["hall"]["d"] / 2
DOOR, ARCH, LOBBY, MIRROR = C["door"], C["arch"], C["lobby"], C["mirror"]
X0, X1, H = C["x0"], C["x1"], C["height"]
Z0 = D2 + C["wall"]
Z1 = Z0 + C["length"]
Z2 = Z1 + ARCH["wall"]
Z3 = Z2 + LOBBY["length"]
rng = random.Random(1226)

paint, brick_m, white = mat("paint", 0x77787b), mat("brick_white", 0xeeece7), mat("white", 0xf3f1ec)
ceil_m, metro, stone = mat("ceiling", 0xf0eee9), mat("metro", 0xf1f1ee), mat("stone", 0xd6d3cd)
black, steel = mat("black", 0x1a1b1d), mat("steel", 0xa9a79f)
door_wood, frosted = mat("door_wood", 0x6e3519), mat("glass_door", 0x9fb0b2)
plastic, dark_glass = mat("plastic", 0xf6f6f3), mat("glass_dark", 0x565f68)
plain, brick, tiles, small = [], [], [], []
mid = P((X0 + X1) / 2, 1.4, (Z0 + Z1) / 2)

floor = plane("FLOOR", "floor", [P(X0, 0, Z3), P(X1, 0, Z3), P(X1, 0, Z0), P(X0, 0, Z0)], mat("marble", 0xe4e2de))
uv = floor.data.uv_layers.new(name="bake")
for i, c in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
    uv.data[i].uv = c


# Стена — это функция (вдоль, вверх, от стены): так рейки, кирпич и двери кладутся одинаково на любую
class Wall:
    def __init__(self, at, along_z):
        self.at, self.along_z = at, along_z

    def slab(self, to, name, u0, u1, y0, y1, q0, q1, m, bevel=0.0):
        a, b = self.at(u0, y0, q0), self.at(u1, y1, q1)
        c, s = (a + b) / 2, [abs(v) for v in (b - a)]
        o = box("WALLS", name, s[0], s[2], s[1], c.x, c.z, -c.y, m, bevel)
        if q0 <= 0:  # сторона у стены не видна: без неё светлее края и больше места в развёртке
            bm = bmesh.new()
            bm.from_mesh(o.data)
            hid = [f for f in bm.faces if all(((o.matrix_world @ v_.co) - self.at(u0, y0, q0)).dot(self.at(0, 0, 1) - self.at(0, 0, 0)) < 1e-4 for v_ in f.verts)]
            bmesh.ops.delete(bm, geom=hid, context="FACES")
            bm.to_mesh(o.data)
            bm.free()
        to.append(o)
        return o


left = Wall(lambda u, y, q=0.0: P(X0 + q, y, Z0 + u), True)  # левая по фото от арки: двери и вешалки
right = Wall(lambda u, y, q=0.0: P(X1 - q, y, Z0 + u), True)  # кирпичная стена с надписью
near = Wall(lambda u, y, q=0.0: P(u, y, Z0 + q), False)  # стена зала
far = Wall(lambda u, y, q=0.0: P(u, y, Z1 - q), False)  # стена с аркой
LEN = Z1 - Z0
WOOD_DOOR, WHITE_DOOR, SIDE_DOOR = (C["entry"]["from"], C["entry"]["to"]), (3.7, 4.54), (C["side"]["from"], C["side"]["to"])
DH, SUR = 2.12, 0.2  # высота дверей, ширина кирпичного обрамления
SOFFIT, WAIN, B = 0.16, 0.98, 0.018  # карниз, низ стены, толщина кирпича
da, db = DOOR["x"] - DOOR["w"] / 2, DOOR["x"] + DOOR["w"] / 2
aa, ab = DOOR["x"] - ARCH["w"] / 2, DOOR["x"] + ARCH["w"] / 2
ar = ARCH["w"] / 2
spring = ARCH["h"] - ar

plain.append(holed_wall("WALLS", "paint_left", left.at, (0, LEN, 0, H), [(*WOOD_DOOR, 0, DH), (*WHITE_DOOR, 0, 2.1)], paint, mid))
brick.append(holed_wall("WALLS", "brick_right", right.at, (0, LEN, 0, H), [(*SIDE_DOOR, 0, DH)], brick_m, mid))
plain.append(holed_wall("WALLS", "paint_near", near.at, (X0, X1, 0, H), [(da, db, 0, DOOR["h"])], paint, mid))
plain.append(flat_to("ROOF", "ceiling", [P(X0, H, Z0), P(X1, H, Z0), P(X1, H, Z1), P(X0, H, Z1)], ceil_m, mid))


def arched(u0, u1, z, m, toward, to, top_, name):
    """Стена с аркой по оси двери: простенки и части над дугой — одна поверхность."""
    n = 28
    arc = [(DOOR["x"] - ar * math.cos(math.pi * k / n), spring + ar * math.sin(math.pi * k / n)) for k in range(n + 1)]
    v, f = [], []

    def quad(*q):
        f.append(tuple(range(len(v), len(v) + len(q))))
        v.extend(P(x, y, z) for x, y in q)

    quad((u0, 0), (aa, 0), (aa, spring), (aa, top_), (u0, top_))
    quad((ab, 0), (u1, 0), (u1, top_), (ab, top_), (ab, spring))
    for (xa, ya), (xb, yb) in zip(arc, arc[1:]):
        quad((xa, ya), (xb, yb), (xb, top_), (xa, top_))
    o = add("WALLS", name, v, f, m)
    if o.data.polygons[0].normal.dot(Vector(toward) - o.data.vertices[0].co) < 0:
        o.data.flip_normals()
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bm.to_mesh(o.data)
    bm.free()
    to.append(o)
    return arc


arc = arched(X0, X1, Z1, paint, mid, plain, H, "paint_far")
LH, lm = 2.85, P(DOOR["x"], 1.4, (Z2 + Z3) / 2)
arched(LOBBY["x0"], LOBBY["x1"], Z2, metro, lm, tiles, LH, "metro_arch")
rim = [(aa, 0)] + arc + [(ab, 0)]
o = add("WALLS", "arch_reveal", [P(x, y, z) for x, y in rim for z in (Z1, Z2)], [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(rim) - 1)], white)
if o.data.polygons[0].normal.x < 0:
    o.data.flip_normals()
plain.append(o)
# площадка за аркой: белая плитка с тёмным швом, в двух стенах двери туалетов
WC, WZ = DOOR["x"] - 0.32, Z2 + 1.12  # середины дверей: x у дальней, z у боковой
WCW, WCH = 0.4, 2.06
for at_, u0, u1, holes in ((lambda u, y: P(LOBBY["x0"], y, u), Z2, Z3, []), (lambda u, y: P(LOBBY["x1"], y, u), Z2, Z3, [(WZ - WCW, WZ + WCW, 0, WCH)]), (lambda u, y: P(u, y, Z3), LOBBY["x0"], LOBBY["x1"], [(WC - WCW, WC + WCW, 0, WCH)])):
    tiles.append(holed_wall("WALLS", "metro", at_, (u0, u1, 0, LH), holes, metro, lm))
plain.append(flat_to("ROOF", "lobby_ceiling", [P(LOBBY["x0"], LH, Z2), P(LOBBY["x1"], LH, Z2), P(LOBBY["x1"], LH, Z3), P(LOBBY["x0"], LH, Z3)], ceil_m, lm))
# толща стены в дверях зала
dm = P(DOOR["x"], 1, (D2 + Z0) / 2)
for pts, m in (([(da, 0, D2), (da, 0, Z0), (da, DOOR["h"], Z0), (da, DOOR["h"], D2)], white), ([(db, 0, D2), (db, 0, Z0), (db, DOOR["h"], Z0), (db, DOOR["h"], D2)], white),
               ([(da, DOOR["h"], D2), (db, DOOR["h"], D2), (db, DOOR["h"], Z0), (da, DOOR["h"], Z0)], white), ([(da, 0.002, D2), (db, 0.002, D2), (db, 0.002, Z0 + 0.02), (da, 0.002, Z0 + 0.02)], mat("threshold", 0x9a6a3c))):
    plain.append(flat_to("WALLS", "door_reveal", [P(*q) for q in pts], m, dm))

# --- кирпич: низ стен, карниз, зубчатые углы, обрамление дверей ---


def lay(wall, spans, u0, u1, name="brick"):
    """Низ стены между проёмами spans и карниз под потолком."""
    at_ = u0
    for a, b in [*spans, (u1, u1)]:
        if a - at_ > 0.02:
            wall.slab(brick, name, at_, a, 0.1, WAIN, 0, B, brick_m)
            wall.slab(small, "skirting", at_, a, 0, 0.1, 0, B + 0.004, stone)
        at_ = b
    wall.slab(brick, name + "_top", u0, u1, H - SOFFIT, H, 0, B, brick_m)


def quoin(wall, u, direction):
    """Зубчатый кирпичный угол."""
    y, k = WAIN, 0
    while y < H - SOFFIT - 1e-6:
        y1 = min(y + 0.144, H - SOFFIT)
        w = 0.33 if k % 2 else 0.22
        wall.slab(brick, "quoin", min(u, u + direction * w), max(u, u + direction * w), y, y1, 0, B, brick_m)
        y, k = y1, k + 1


def surround(wall, a, b, h_, to=brick):
    for u0, u1, y0, y1 in ((a - SUR, a, 0, h_), (b, b + SUR, 0, h_), (a - SUR, b + SUR, h_, h_ + SUR)):
        wall.slab(to, "surround", u0, u1, y0, y1, 0, B + 0.012, brick_m)


lay(left, [(WOOD_DOOR[0] - SUR, WOOD_DOOR[1] + SUR), (WHITE_DOOR[0] - SUR, WHITE_DOOR[1] + SUR)], B, LEN - B)
lay(near, [(da - SUR, db + SUR)], X0, X1)
lay(far, [(aa - 0.27, ab + 0.27)], X0, X1)
for w_, u, d in ((left, B, 1), (left, LEN - B, -1), (near, X0, 1), (near, X1, -1), (far, X0, 1), (far, X1, -1)):
    quoin(w_, u, d)
surround(left, *WOOD_DOOR, DH)
surround(left, *WHITE_DOOR, DH)
surround(near, da, db, DOOR["h"])
right.slab(small, "skirting", SIDE_DOOR[1] + 0.06, LEN - B, 0, 0.1, 0, 0.02, stone)
for k in range(34):  # клинчатые кирпичи вокруг арки
    edges = [math.pi * k / 34 + 0.0015, math.pi * (k + 1) / 34 - 0.0015]
    ring = [(edges[0], ar + 0.01), (edges[1], ar + 0.01), (edges[1], ar + 0.26), (edges[0], ar + 0.26)]
    o = add("WALLS", "voussoir", [P(DOOR["x"] - r_ * math.cos(a), spring + r_ * math.sin(a), z) for z in (Z1 - 0.029, Z1 + 0.005) for a, r_ in ring],
            [(0, 1, 2, 3), (7, 6, 5, 4), *((q, q + 4, (q + 1) % 4 + 4, (q + 1) % 4) for q in range(4))], brick_m)
    recalc(o)
    brick.append(o)
for k in range(round(spring / 0.075)):
    y = (k + 0.5) * spring / round(spring / 0.075)
    for s_ in (-1, 1):
        brick.append(box("WALLS", "voussoir", 0.25, spring / round(spring / 0.075) - 0.002, 0.034, DOOR["x"] + s_ * (ar + 0.135), y, Z1 - 0.012, brick_m, 0.004))

# --- двери ---
# Створки в зал двигает приложение. Двери в тамбур и столовую закрыты, пока не загрузилась модель за ними (SHUT_*)
for id_, hinge, latch, turn_ in (("hall_a", da + 0.01, DOOR["x"] - 0.002, -100), ("hall_b", db - 0.01, DOOR["x"] + 0.002, 100)):
    R.door(id_, (hinge, Z0 + 0.04), (latch, Z0 + 0.04), DOOR["h"] - 0.02, turn_, lambda w, h_: [R.put(o) for o in leaf("DOORS", (0, 0.012, 0), w, h_, 0, door_wood, frosted, 1)] and R.solid(w, 0.1, w / 2, 0, True), pair="hall")


def wooden(to, wall_x, sign, u0, u1, double):
    w = (u1 - u0) / (2 if double else 1) - 0.002
    x = wall_x + sign * 0.03
    to.extend(leaf("DOORS", (x, 0.012, Z0 + u0), w, DH - 0.02, math.pi / 2, door_wood, frosted, -1))
    if double:
        to.extend(leaf("DOORS", (x, 0.012, Z0 + u1), w, DH - 0.02, math.pi / 2, door_wood, frosted, 1))


shut_entry, shut_side = [], []
wooden(shut_entry, X0, 1, *WOOD_DOOR, True)
wooden(shut_side, X1, -1, *SIDE_DOOR, False)
for a, b, y0, y1 in ((SIDE_DOOR[0] - 0.05, SIDE_DOOR[0], 0, DH + 0.05), (SIDE_DOOR[1], SIDE_DOOR[1] + 0.05, 0, DH + 0.05), (SIDE_DOOR[0], SIDE_DOOR[1], DH, DH + 0.05)):
    right.slab(small, "jamb", a, b, y0, y1, 0, 0.035, door_wood, 0.004)
for u in (3.17, 3.29):  # розетки
    left.slab(small, "socket", u - 0.041, u + 0.041, 0.8, 0.882, B, B + 0.012, plastic, 0.004)
for u in (3.3, 4.85):  # вентиляция под карнизом
    left.slab(small, "vent", u - 0.07, u + 0.07, 2.6, 2.84, 0, 0.012, plastic, 0.003)
    for k in range(6):
        left.slab(small, "vent_slot", u - 0.055, u + 0.055, 2.625 + k * 0.034, 2.633 + k * 0.034, 0.012, 0.014, mat("vent_dark", 0x9a988f))

# --- площадка: радиатор, осколок зеркала ---
shard = [(-3.75, 0.4), (-3.98, 0.42), (-4.1, 0.95), (-4.02, 1.5), (-4.06, 1.92), (-3.82, 1.95), (-3.72, 1.3)]
small.append(flat_to("WALLS", "shard", [P(x, y, Z3 - 0.012) for x, y in shard], mat("shard", 0xb9c2c6), lm))
for k in range(8):
    small.append(box("WALLS", "rad_rib", 0.08, 0.5, 0.06, LOBBY["x0"] + 0.07, 0.4, Z2 + 0.75 + k * 0.078, mat("radiator_dark", 0x3c3f43), 0.01))

# --- вешалки в углах ---


def rack(cx_, cz_, sx_, sz_, lx, lz):
    """Угловая вешалка из чёрного профиля: два яруса перекладин с крючками."""
    p = lambda a, y, b_: P(cx_ + sx_ * a, y, cz_ + sz_ * b_)
    for a, b_ in ((0.09, 0.09), (lx, 0.09), (0.09, lz)):
        small.append(tube("DECOR", "rack_post", [p(a, 0.0, b_), p(a, 1.72, b_)], 0.014, 6, black))
        small.append(box("DECOR", "rack_foot", 0.04, 0.03, 0.04, cx_ + sx_ * a, 0.015, cz_ + sz_ * b_, mat("rack_foot", 0xc9b43a), 0.004))
    for y in (0.98, 1.68):
        small.append(tube("DECOR", "rack_rail", [p(lx, y, 0.09), p(0.09, y, 0.09), p(0.09, y, lz)], 0.012, 6, black))
        for q in range(5):
            for along_x, reach in ((True, lx), (False, lz)):
                t = 0.2 + (reach - 0.26) * q / 4
                a, b_, oa, ob = (t, 0.09, 0, 1) if along_x else (0.09, t, 1, 0)
                small.append(tube("DECOR", "hook", [p(a, y, b_), p(a + oa * 0.05, y - 0.03, b_ + ob * 0.05), p(a + oa * 0.085, y - 0.01, b_ + ob * 0.085), p(a + oa * 0.09, y + 0.04, b_ + ob * 0.09)], 0.005, 4, black))


rack(X0, Z0, 1, 1, 0.95, 1.05)
rack(X0, Z1, 1, -1, 0.68, 0.95)

# --- скамья, пальма, тумба, кулер ---
bench = mat("bench", 0x5d626b)
bz0, bz1, bx = Z0 + 1.2, Z0 + 2.55, X1
for k in range(4):
    small.append(box("DECOR", "bench_slat", 0.1, 0.022, bz1 - bz0, bx - 0.14 - k * 0.112, 0.45, (bz0 + bz1) / 2, bench, 0.004))
for k in range(2):
    small.append(box("DECOR", "bench_back", 0.022, 0.11, bz1 - bz0, bx - 0.07, 0.66 + k * 0.15, (bz0 + bz1) / 2, bench, 0.004))
for z in (bz0 + 0.02, bz1 - 0.02):
    small.append(tube("DECOR", "bench_frame", [P(bx - 0.05, 0, z), P(bx - 0.05, 0.9, z)], 0.016, 6, bench))
    small.append(tube("DECOR", "bench_frame", [P(bx - 0.56, 0, z), P(bx - 0.55, 0.64, z), P(bx - 0.05, 0.66, z)], 0.016, 6, bench))
    small.append(tube("DECOR", "bench_frame", [P(bx - 0.05, 0.43, z), P(bx - 0.55, 0.43, z)], 0.014, 6, bench))
    small.append(tube("DECOR", "bench_frame", [P(bx - 0.05, 0.12, z), P(bx - 0.55, 0.12, z)], 0.011, 6, bench))
tx, tz = X1 - 0.3, Z0 + 2.98
pot = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
v = [P(tx + a * r_, y, tz + b_ * r_) for r_, y in ((0.15, 0), (0.19, 0.72), (0.16, 0.72), (0.15, 0.66)) for a, b_ in pot]
small.append(recalc(add("DECOR", "planter", v, [(3, 2, 1, 0)] + [(r_ * 4 + k, r_ * 4 + (k + 1) % 4, r_ * 4 + 4 + (k + 1) % 4, r_ * 4 + 4 + k) for r_ in range(3) for k in range(4)] + [(12, 13, 14, 15)], mat("wicker", 0x1d1c1c))))
for k in range(1, 12):
    r_ = 0.15 + 0.04 * k / 12 + 0.002
    small.append(tube("DECOR", "wicker_row", [P(tx + a * r_, 0.06 * k, tz + b_ * r_) for a, b_ in pot], 0.006, 4, mat("wicker", 0x1d1c1c), closed=True))
palm_a, palm_b, stem = mat("palm_a", 0x2f6a33), mat("palm_b", 0x3f8040), mat("palm_stem", 0x4a4a2a)
for i in range(13):  # листья пальмы: черешок дугой и узкие листочки по бокам; к стене и в стену не лезут
    an = math.pi * (0.5 + 1.0 * (i + 0.5) / 13) + rng.uniform(-0.1, 0.1) + (math.pi if i % 5 == 4 else 0) * 0.12
    ln_, up = rng.uniform(0.55, 0.85), rng.uniform(0.55, 1.05)
    d = Vector(P(math.cos(an), 0, math.sin(an)))
    path = [P(tx, 0.68, tz) + d * ln_ * (t ** 1.4) + Vector((0, 0, up * (1.5 * t - 0.95 * t * t))) for t in (q / 9 for q in range(10))]
    small.append(tube("DECOR", "palm_stem", path, lambda t: 0.009 * (1 - 0.8 * t), 4, stem))
    vs, fs, mi = [], [], []
    for q in range(26):
        t = 0.28 + 0.72 * q / 25
        j = min(8, int(t * 9))
        c = path[j].lerp(path[j + 1], t * 9 - j)
        fw = (path[j + 1] - path[j]).normalized()
        sd = fw.cross(Vector((0, 0, 1))).normalized()
        for s_ in (-1, 1):
            tip = c + (sd * s_ * 0.8 + fw * 0.7 + Vector((0, 0, -0.25))).normalized() * 0.26 * math.sin(math.pi * (0.12 + 0.8 * t)) ** 0.6
            if tip.x > X1 - 0.02:
                tip.x = X1 - 0.02
            w = fw * 0.018
            i0 = len(vs)
            m_ = c.lerp(tip, 0.45) + Vector((0, 0, 0.012))
            vs += [c, m_ - w, tip, m_ + w]
            fs.append((i0, i0 + 1, i0 + 2, i0 + 3))
    o = add("DECOR", "palm_leaf", vs, fs, palm_a if i % 2 else palm_b)
    small.append(o)
cz = Z0 + 5.05
small.append(box("DECOR", "cabinet", 0.4, 0.86, 0.5, X1 - 0.22, 0.45, cz, plastic, 0.008))
for k in range(3):
    small.append(box("DECOR", "cabinet_drawer", 0.012, 0.25, 0.46, X1 - 0.424, 0.17 + k * 0.275, cz, white, 0.004))
    small.append(tube("DECOR", "cabinet_knob", [P(X1 - 0.43, 0.22 + k * 0.275, cz), P(X1 - 0.45, 0.22 + k * 0.275, cz)], 0.012, 8, steel))
wz = Z0 + 5.72
small.append(box("DECOR", "cooler", 0.32, 0.98, 0.32, X1 - 0.2, 0.49, wz, plastic, 0.02))
small.append(box("DECOR", "cooler_niche", 0.02, 0.26, 0.22, X1 - 0.361, 0.72, wz, mat("cooler_dark", 0x4a5058), 0.006))
for q, c_ in ((-0.05, 0xc7584d), (0.05, 0x4a86c0)):
    small.append(box("DECOR", "cooler_tap", 0.04, 0.03, 0.03, X1 - 0.38, 0.82, wz + q, mat(f"tap_{c_}", c_), 0.006))
small.append(tube("DECOR", "bottle", [P(X1 - 0.2, 0.98, wz), P(X1 - 0.2, 1.03, wz), P(X1 - 0.2, 1.08, wz), P(X1 - 0.2, 1.36, wz), P(X1 - 0.2, 1.4, wz)], lambda t: (0.06, 0.07, 0.135, 0.135, 0.11)[round(t * 4)], 20, mat("bottle", 0x7fb3d6)))
small.append(tube("WALLS", "camera_dot", [P(X1 - 0.16, H, Z1 - 0.16), P(X1 - 0.16, H - 0.05, Z1 - 0.16)], 0.04, 12, black))

# --- выключатели ---
hallway, toilets = R.Room("Коридор", X0, X1, Z0, Z1, 0, H, ("corridor", "hall", "ground", "entry"), walk=False), R.Room("Площадка у туалета", LOBBY["x0"], LOBBY["x1"], Z2, Z3, 0, 2.85, ("corridor",), walk=False)
icon = mat("icon", 0x33363b)


def wc_leaf(dress):
    """Белая филёнчатая дверь с фигуркой: на дальней стене площадки человечек, на боковой — фигурка в платье."""
    def build(w, h, s):
        R.panel_door(w, h, mat("wc_leaf", 0xe9ebe8), plastic, rows=((0.06, 0.36, 1), (0.4, 0.66, 1), (0.7, 0.95, 1)), handle=steel)
        with R.place(w / 2, 0, s * 0.036, 0 if s > 0 else math.pi):
            R.disc(0, 1.83 if not dress else 1.835, 0, 0.022, 0.003, icon, 14)
            if not dress:
                for x_, y_, w_, h_ in ((0, 1.745, 0.07, 0.1), (-0.046, 1.735, 0.014, 0.1), (0.046, 1.735, 0.014, 0.1), (-0.017, 1.645, 0.026, 0.1), (0.017, 1.645, 0.026, 0.1)):
                    R.bx(w_, h_, 0.003, x_, y_, 0.0015, icon, cut=0)
                return
            flat_ = lambda *pts: R.flat([(u, y, 0.002) for u, y in pts], icon, (0, 1.7, 2))
            flat_((-0.024, 1.8), (0.024, 1.8), (0.066, 1.675), (-0.066, 1.675))
            for k in (-1, 1):  # руки в стороны от платья и ноги из-под подола
                flat_((k * 0.032, 1.798), (k * 0.046, 1.798), (k * 0.074, 1.705), (k * 0.06, 1.7))
                flat_((k * 0.008, 1.674), (k * 0.03, 1.674), (k * 0.03, 1.595), (k * 0.008, 1.595))
    return build


wc_wall, wc_floor, closet_wall = R.surf("wc_metro", 0xf0f1ef, "METRO"), mat("wc_floor", 0xcfcdc8), R.surf("closet_white", 0xf4f3ef, "PAINT")
R.closet(hallway.W, Z0 + sum(WHITE_DOOR) / 2, lambda w, h, s: R.pvc_door(w, h, glass=dark_glass, split=0.48), "coats", R.coats, WHITE_DOOR[1] - WHITE_DOOR[0], 2.08, (1.5, 1.25, 2.5), shift=0.33, wall=closet_wall, floor=wc_floor, ceil_=closet_wall, turn_=100, flip=True)
R.closet(toilets.S, WC, wc_leaf(False), "wc_a", R.toilet, WCW * 2, WCH - 0.02, (1.25, 1.5, 2.5), wall=wc_wall, floor=wc_floor, ceil_=closet_wall, turn_=94, flip=False)
R.closet(toilets.E, WZ, wc_leaf(True), "wc_b", R.toilet, WCW * 2, WCH - 0.02, (1.25, 1.5, 2.5), wall=wc_wall, floor=wc_floor, ceil_=closet_wall, turn_=94, flip=True)
for s_, u in ((toilets.S, WC), (toilets.E, WZ)):
    R.frame(s_, u - WCW, u + WCW, WCH, plastic, 0.075, 0.03)
R.frame(hallway.W, Z0 + WHITE_DOOR[0], Z0 + WHITE_DOOR[1], 2.1, plastic, 0.04, 0.05)
for q in R.ROOMS:
    if q.look:
        q.build(*q.look[0], **q.look[1])
for o in R.SURF:
    (tiles if o.data.materials[0] == wc_wall else plain).append(o)
R.switch(hallway.N, db + 0.32, "Коридор")
R.switch(hallway.S, ab + 0.36, "Коридор", "Площадка у туалета")
R.switch(hallway.W, Z0 + WOOD_DOOR[1] + 0.28, "Коридор")
R.switch(toilets.W, Z2 + 0.3, "Площадка у туалета")

# --- надпись и логотип на кирпичной стене. На фото видно начало строк; окончание — по тексту Деяний 16:31 ---
dark = mat("letters", 0x2b2f38)
face = -math.pi / 2
for txt, u, y, size_ in (("Веруй в Господа", 2.3, 2.79, 0.19), ("Иисуса Христа,", 2.56, 2.56, 0.19), ("и спасёшься", 2.9, 2.34, 0.19), ("Церковь", 1.5, 2.16, 0.11), ("Спасение", 1.2, 1.98, 0.18)):
    t_ = lettering("WALLS", "letters", txt, size_, dark, right.at(u, y, 0.03), face, SANS, "LEFT", 0.012)
    if t_:
        small.append(t_)
roof_red = mat("logo_red", 0x9b2a2c)
for pts in ([(1.18, 2.3), (1.32, 2.46), (1.48, 2.4), (1.64, 2.62), (1.84, 2.42), (2.05, 2.32)],):
    small.append(tube("WALLS", "logo_roof", [right.at(u, y, 0.03) for u, y in pts], 0.02, 6, roof_red))
right.slab(small, "logo_cross", 1.4, 1.43, 2.12, 2.4, 0.02, 0.04, dark)
right.slab(small, "logo_cross", 1.345, 1.485, 2.29, 2.32, 0.02, 0.04, dark)

# --- зеркало в еловой раме, как на втором фото организатора ---
mz, mw, mh, my = Z0 + MIRROR["z"], MIRROR["w"], MIRROR["h"], 0.06
wood = mat("frame_wood", 0x6b4426)
for z, y, w, h_ in ((mz - mw / 2 - 0.03, my + mh / 2, 0.06, mh + 0.12), (mz + mw / 2 + 0.03, my + mh / 2, 0.06, mh + 0.12), (mz, my - 0.03, mw, 0.06), (mz, my + mh + 0.03, mw, 0.06)):
    small.append(box("DECOR", "mirror_frame", 0.05, h_, w, X1 - 0.05, y, z, wood, 0.006))
small.append(box("DECOR", "mirror_glass", 0.01, mh, mw, X1 - 0.035, my + mh / 2, mz, mat("mirror_base", 0x8c9496)))
sprigs, bulbs = Sprigs(), []
q0, q1, y0, y1 = mz - mw / 2 - 0.08, mz + mw / 2 + 0.08, 0.04, my + mh + 0.08  # хвоя не должна закрывать лицо в отражении
xf = X1 - 0.075
for _ in range(2):
    garland(sprigs, bulbs, rng, [P(xf, y0, q0), P(xf, y1, q0), P(xf, y1, q1), P(xf, y0, q1)], lambda t: P(-1, 0, 0), 95, 0.05, 0.2)
gold = mat("gold", 0xe0b65a)
for k in range(16):
    t = (k + 0.5) / 16 * (2 * (y1 - y0) + (q1 - q0))
    c = (q0, y0 + t) if t < y1 - y0 else (q0 + t - (y1 - y0), y1) if t < y1 - y0 + q1 - q0 else (q1, y1 - (t - (y1 - y0) - (q1 - q0)))
    ball("bauble", P(xf - 0.09, c[1], c[0]), 0.032 if k % 3 else 0.042, gold if k % 2 else mat("bauble_ivory", 0xf2e7cf), 2, small)
FOL = sprigs.build("DECOR", "FOLIAGE_HALLWAY")

# --- свет ---
PANELS = (Z0 + 1.75, Z0 + 4.55)
for z in PANELS:
    small.append(box("LIGHTING", "panel", 0.6, 0.03, 0.6, DOOR["x"] + 0.0, H - 0.014, z, mat("panel", 0xfffaf0, emit=2.4)))
    small.append(panel_frame("LIGHTING", DOOR["x"], z, H, white))
    light("AREA", "panel_light", P(DOOR["x"], H - 0.05, z), 36, 0xfffaf4, P(DOOR["x"], 0, z), size=0.6)
small.append(tube("LIGHTING", "lobby_lamp", [P(DOOR["x"], LH, Z2 + 1.0), P(DOOR["x"], LH - 0.03, Z2 + 1.0)], 0.14, 24, mat("panel", 0xfffaf0, emit=2.4)))
light("AREA", "lobby_light", P(DOOR["x"], LH - 0.06, Z2 + 1.0), 26, 0xfffaf2, P(DOOR["x"], 0, Z2 + 1.0), size=0.4)
light("AREA", "hall_light", P(DOOR["x"], 1.4, D2 + 0.05), 12, 0xffd9a8, P(DOOR["x"], 0.9, Z0 + 4), size=1.2)
for t in (0.2, 0.5, 0.8):
    light("POINT", "mirror_glow", P(X1 - 0.3, y0 + (y1 - y0) * t, mz), 1.6, 0xffbf74, shadow_soft_size=0.3)
scene.world = bpy.data.worlds.new("w")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.004, 0.005, 0.005, 1)
small += R.SMALL + R.LUMPS + R.WOODS + R.LEAFY
clashes(plain + brick + tiles + small + shut_entry + shut_side)
PLAN = R.write_plan("corridor")
if "--check" in sys.argv:
    sys.exit()
if any(a.startswith("--shot=") for a in sys.argv):
    R.shots("corridor")
    sys.exit()

# ---------- запекание ----------
log("геометрия готова")
FLOOR = join([floor], "STONE_HALLWAY")
woods = [o for o in small if o.data.materials[0] == door_wood]
small = [o for o in small if o not in woods]
PLAIN, BRICK, METRO, SMALL = join(plain, "PLAIN_HALLWAY"), join(brick, "BRICK_HALLWAY"), join(tiles, "METRO_HALLWAY"), join(small, "DECOR_HALLWAY")
WOODS = join(woods, "WOOD_HALLWAY")
SHUT = [join(shut_entry, "SHUT_ENTRY"), join(shut_side, "SHUT_SIDE")]
points = bpy.data.meshes.new("LIGHTS_HALLWAY")
points.from_pydata([tuple(p) for p in bulbs], [], [])
LAMPS = bpy.data.objects.new("LIGHTS_HALLWAY", points)
COL["LIGHTING"].objects.link(LAMPS)
bake_texture(FLOOR, BIG // 4, True)  # только свет, рисунок камня добавит приложение
for o in (PLAIN, BRICK, METRO):
    unwrap(o, 0.003)
    bake_texture(o, {BRICK: BIG * 5 // 8, PLAIN: BIG // 2, METRO: BIG * 3 // 8}[o])
for o, only in ((SMALL, False), (WOODS, False), *((o, False) for o in SHUT), (FOL, True)):
    o.data.color_attributes.active_color = o.data.color_attributes.new("bake", "FLOAT_COLOR", "POINT" if only else "CORNER")
    bake_vertices(o, only)
ART = [R.art_mesh("ART_HALLWAY")] if R.ARTS else []
GLASSES = R.mirrors("HALLWAY")
LEAVES = R.split_loose()
use_baked()
FLOOR["corridor"], FLOOR["plan"] = L["corridorHash"], PLAN["hash"]
export("corridor.glb", (FLOOR, PLAIN, BRICK, METRO, SMALL, WOODS, *ART, *GLASSES, *SHUT, *LEAVES, FOL, LAMPS))
log("ГОТОВО")
