"""
Заготовки для улицы: дома, машины, фонари, ограда, ели, сугробы. Из них собран двор и улица (rooms_yard.py).
Мелочи запекаются цветом в вершинах, крупные плоскости улицы — в свою картинку (FAR).
"""
from rooms_kit import *  # noqa: F401,F403

lump, ice = mat("snow_lump", 0xeef3fa), mat("ice", 0xc4dcf0)
iron = mat("iron", 0x2a201d)
warm_a, warm_b, warm_c = mat("window_warm", 0xffb068, emit=0.8), mat("curtain_a", 0xffc88c, emit=0.72), mat("curtain_b", 0xe08f4c, emit=0.62)
unlit = mat("window_off", 0x33455f, emit=0.55)
rubber, tin = mat("rubber", 0x15161a), mat("tin", 0x9aa1a8)
lamp_lit = mat("street_lit", 0xffd9a0, emit=2.4)


TINTS = []  # оттенки веток: по числу на вершину SPRIGS


def wave(x, z, s=1.0):
    """Плавная неровность −1…1: одна и та же в любой точке, поэтому соседние куски сходятся."""
    return (math.sin(x * 1.7 / s + 1.3 * math.sin(z * 0.9 / s)) + math.sin(z * 2.3 / s + x * 0.6 / s + 2.1) + math.sin((x - z) * 3.1 / s) * 0.6) / 2.6


def sheet_up(nu, nv, f, m=lump, to=None, up=(0, 1, 0)):
    """Сетка f(i, j) → (x, y, z), лицом туда, куда смотрит up."""
    o = grid("DECOR", m.name, nu, nv, lambda i, j: P(*f(i, j)), m)
    o.data.update()
    if sum((q.normal * q.area for q in o.data.polygons), Vector()).dot(P(*up)) < 0:
        o.data.flip_normals()
    return put(o, to)


def drift(x, z, r, h, y=0.0, k=1.0, seed=0.0):
    """Сугроб: k — вытянутость вдоль z."""
    def f(i, j):
        a = i * 2 * math.pi
        q = r * (1 + 0.18 * math.sin(a * 2 + seed) + 0.1 * math.sin(a * 3 + seed * 2))
        return x + q * j * math.cos(a), y - 0.03 + h * math.cos(j * math.pi / 2) ** 1.3 * (1 + 0.12 * wave(x + j * math.cos(a) * 3, z + j * math.sin(a) * 3)), z + q * k * j * math.sin(a)
    return sheet_up(14, 5, f)


def bank(x0, x1, z, w, h, y, gaps=(), side=0):
    """Снежный вал вдоль дороги; gaps — где его прокопали."""
    n = int(abs(x1 - x0) / 0.75)

    def f(i, j):
        x = x0 + (x1 - x0) * i
        open_ = min([1.0] + [max(0.0, min(1.0, (abs(x - (a + b) / 2) - (b - a) / 2) / 0.9)) for a, b in gaps])
        open_ = min(open_, 1.0, min(abs(x - x0), abs(x1 - x)) / 1.6 + 0.02)  # концы сходят на нет
        q = math.sin(j * math.pi) ** 0.8
        t = h * (0.72 + 0.38 * wave(x, z, 1.4)) * open_
        return x, y - 0.02 - 0.05 * (1 - open_) + t * q * (1 + 0.16 * wave(x * 3, j * 6)), z + (j - 0.5) * w * (0.85 + 0.2 * wave(x, 3, 2.0)) + side * 0.2 * q
    return sheet_up(n, 6, f)


def icicles(a, b, n, long=0.22, seed=1):
    """Сосульки под краем крыши между точками a и b."""
    q = random.Random(seed)
    v, f = [], []
    for k in range(n):
        t = (k + q.uniform(0.1, 0.9)) / n
        c = Vector(P(*a)).lerp(Vector(P(*b)), t)
        ln, r = long * q.uniform(0.25, 1) ** 1.5, q.uniform(0.008, 0.017)
        i = len(v)
        v += [c + Vector((r * math.cos(s * 2.094), r * math.sin(s * 2.094), 0.01)) for s in range(3)] + [c - Vector((0, 0, ln))]
        f += [(i, i + 1, i + 3), (i + 1, i + 2, i + 3), (i + 2, i, i + 3)]
    return put(recalc(add("DECOR", "ice", v, f, ice)))


def lights_along(pts, per=5.0, drop=0.0, lift_=0.0, wire=True):
    """Гирлянда по ломаной: провод и огоньки."""
    if wire:
        pipe(pts, 0.006, C.black, 3)
    for a, b in zip(pts, pts[1:]):
        ln = math.dist(a, b)
        n = max(1, round(ln * per))
        for k in range(n):
            t = (k + 0.5) / n
            p = STACK[-1] @ P(*(a[i] + (b[i] - a[i]) * t for i in range(3)))
            BULBS.append(p + Vector((0, 0, lift_ - drop * abs(math.sin(k * 1.9)))))


def lit_window(w, h, on=True, frame_m=None, panes=2, sill=True, curtain=0, skew=None, rows=0):
    """Окно лицом в +z, середина низа в начале координат. skew — на сколько поднят левый нижний угол."""
    f = frame_m or C.white
    s = skew or 0.0
    low = lambda x: s * max(0.0, min(1.0, (-x - w * 0.02) / (w * 0.48))) if s else 0.0
    n = 12 if on else 2
    for k in range(n):  # складки занавесок: полосы разной яркости
        a, b = -w / 2 + w * k / n, -w / 2 + w * (k + 1) / n
        edge = min(k, n - 1 - k)
        m = unlit if not on else (warm_c if edge < 2 + curtain and k % 2 else warm_b if edge < 3 + curtain else warm_a)
        flat([(a, low(a), 0.012), (b, low(b), 0.012), (b, h, 0.012), (a, h, 0.012)], m, (0, h / 2, 5))
    rim = [(-w / 2, low(-w / 2)), (-w * 0.02, 0), (w / 2, 0), (w / 2, h), (-w / 2, h)] if s else [(-w / 2, 0), (w / 2, 0), (w / 2, h), (-w / 2, h)]
    for (xa, ya), (xb, yb) in zip(rim, rim[1:] + rim[:1]):
        ln = math.hypot(xb - xa, yb - ya)
        a = math.atan2(yb - ya, xb - xa)
        o = bx(ln + 0.06, 0.07, 0.07, 0, 0, 0, f, 0.006, cut=0)
        o.matrix_world = STACK[-1] @ Matrix.Translation(P((xa + xb) / 2, (ya + yb) / 2, 0.04)) @ Matrix.Rotation(a, 4, P(0, 0, 1))
    for k in range(1, panes):
        x = -w / 2 + w * k / panes
        bx(0.045, h - low(x), 0.05, x, (h + low(x)) / 2, 0.04, f, cut=0)
    for k in range(1, rows + 1):
        bx(w, 0.035, 0.045, 0, h * (1 - k * 0.32), 0.04, f, cut=0)
    if sill and not s:
        bx(w + 0.16, 0.035, 0.17, 0, -0.045, 0.085, f, 0.005, cut=0)
        sheet_up(6, 3, lambda i, j: (-w / 2 - 0.06 + (w + 0.12) * i, -0.027 + 0.05 * math.sin(j * math.pi) ** 0.6 * math.sin(min(1, 8 * i, 8 * (1 - i)) * math.pi / 2) * (1 + 0.3 * wave(i * 5, j)), 0.01 + 0.155 * j))


def hip_roof(x0, x1, z0, z1, y, rise, m, over=0.45, snow=1.0, bare=0.16, ridge=None, gutter=None, hang=True, seed=1, far=None):
    """Вальмовая крыша с черепичными рядами и снежной шапкой: снизу видна полоса кровли, снег свешивается неровным краем."""
    a0, a1, b0, b1 = x0 - over, x1 + over, z0 - over, z1 + over
    mx, mz = (a0 + a1) / 2, (b0 + b1) / 2
    long_x = a1 - a0 >= b1 - b0
    r = (max(a1 - a0, b1 - b0) - min(a1 - a0, b1 - b0)) / 2 if ridge is None else ridge
    ra, rb = ((mx - r, y + rise, mz), (mx + r, y + rise, mz)) if long_x else ((mx, y + rise, mz - r), (mx, y + rise, mz + r))
    c = [(a0, y, b0), (a1, y, b0), (a1, y, b1), (a0, y, b1)]
    faces = [(c[0], c[1], rb, ra), (c[1], c[2], rb, rb), (c[2], c[3], ra, rb), (c[3], c[0], ra, ra)] if long_x else [(c[0], c[1], ra, ra), (c[1], c[2], rb, ra), (c[2], c[3], rb, rb), (c[3], c[0], ra, rb)]
    lerp = lambda p, q, t: tuple(p[i] + (q[i] - p[i]) * t for i in range(3))
    for k, (p, q, tq, tp) in enumerate(faces):
        at = lambda u, v: lerp(lerp(p, q, u), lerp(tp, tq, u), v)
        ln = math.dist(p, q)
        out = (at(0.5, 0)[0] - mx, 0, at(0.5, 0)[2] - mz)
        e = math.hypot(out[0], out[2])
        out = (out[0] / e, 0, out[2] / e)
        slope = math.dist(at(0.5, 0), at(0.5, 1))
        put(flat_to("ROOF", "roof_face", [P(*p), P(*q), P(*tq)] + ([P(*tp)] if math.dist(tp, tq) > 0.01 else []), m, P(mx + out[0] * 90, y + 90, mz + out[2] * 90)), far)
        rows = max(1, int(slope * bare / 0.3))
        for j in range(rows + 1):  # ряды черепицы на голой полосе
            v = j * 0.3 / slope
            n = max(2, int(ln / 0.55))
            pipe([(lambda s: (s[0], s[1] + 0.018 + 0.012 * (i % 2), s[2]))(at(i / n, v)) for i in range(n + 1)], 0.019, m, 3)
        if snow:
            nu = max(6, int(ln / 0.6))

            def blanket(i, j):
                edge = bare * (1 + 0.55 * wave(i * ln + seed * 7, k * 3, 0.8))
                v = edge + (1.0 - edge) * max(0.0, (j - 0.2) / 0.8) ** 0.9
                lift_ = 0.0 if j == 0 else snow * (0.13 + 0.04 * wave(i * ln * 0.9, v * 6 + seed)) * (0.75 if j < 0.21 else 1)
                s = at(i, max(edge - 0.02, v - (0.06 if 0 < j < 0.21 else 0)))
                return s[0], s[1] + lift_ * (0.35 if i in (0.0, 1.0) and j < 0.9 else 1), s[2]
            sheet_up(nu, 5, blanket)
        gx = [(s[0] + out[0] * 0.05, s[1] - 0.05, s[2] + out[2] * 0.05) for s in (p, q)]
        if gutter:
            pipe(gx, 0.05, gutter, 6)
        if hang:
            icicles((gx[0][0], y - 0.08, gx[0][2]), (gx[1][0], y - 0.08, gx[1][2]), int(ln * 2.6), 0.3, seed + k)
    # подшивка свеса
    flat([(a0, y - 0.02, b0), (a1, y - 0.02, b0), (a1, y - 0.02, b1), (a0, y - 0.02, b1)], C.brown if not gutter else C.white, (mx, y - 50, mz))
    return ra, rb


def chimney(x, y, z, h=1.1, smoke=True, m=None):
    m = m or mat("chimney_brick", 0x7a4436)
    bx(0.5, h, 0.5, x, y + h / 2, z, m, 0.01)
    bx(0.6, 0.09, 0.6, x, y + h, z, m, 0.01, cut=0)
    sheet_up(4, 4, lambda i, j: (x + (i - 0.5) * 0.58, y + h + 0.05 + 0.09 * math.sin(i * math.pi) * math.sin(j * math.pi), z + (j - 0.5) * 0.58))
    if smoke:
        p = STACK[-1] @ P(x, y + h + 0.1, z)
        WALK["spots"].append({"kind": "smoke", "x": p.x, "y": p.z, "z": -p.y, "yaw": 0.0})


def walls(x0, x1, z0, z1, y, h, m, far, plinth=None, ph=0.5):
    """Коробка дома снаружи: четыре стены и цоколь."""
    for a, b, to in (((x0, z0), (x1, z0), (0, -1)), ((x1, z0), (x1, z1), (1, 0)), ((x1, z1), (x0, z1), (0, 1)), ((x0, z1), (x0, z0), (-1, 0))):
        mid = ((a[0] + b[0]) / 2 + to[0] * 40, h / 2, (a[1] + b[1]) / 2 + to[1] * 40)
        put(flat_to("WALLS", "house_wall", [P(a[0], y, a[1]), P(b[0], y, b[1]), P(b[0], y + h, b[1]), P(a[0], y + h, a[1])], m, P(*mid)), far)
    if plinth:
        bx(x1 - x0 + 0.1, ph, z1 - z0 + 0.1, (x0 + x1) / 2, y + ph / 2, (z0 + z1) / 2, plinth, cut=1.2)


def picket_fence(x0, x1, z, y, m, h=1.5, step_=0.15, face=1, wavy=0.0, m2=None):
    """Деревянный забор: доски, две слеги сзади, столбы и снег по верху."""
    n = round((x1 - x0) / step_)
    q = random.Random(int(x0 * 10))
    for k in range(n):
        x = x0 + (x1 - x0) * (k + 0.5) / n
        hh = h + wavy * math.sin(k / n * math.pi * round((x1 - x0) / 2.2)) + q.uniform(-0.02, 0.02)
        i = q.random()
        bx(step_ * 0.78, hh, 0.022, x, y + hh / 2 + 0.05, z, m if i > 0.3 or not m2 else m2, cut=0.8)
        bx(step_ * 0.74, 0.022, 0.034, x, y + hh + 0.06, z, lump, 0.008, cut=0)
    for v in (0.35, h - 0.3):
        bx(x1 - x0, 0.07, 0.04, (x0 + x1) / 2, y + v, z - face * 0.035, m, cut=1.0)
    for k in range(round((x1 - x0) / 2.4) + 1):
        x = x0 + (x1 - x0) * k / round((x1 - x0) / 2.4)
        bx(0.1, h + 0.12, 0.1, x, y + (h + 0.12) / 2, z - face * 0.07, m, cut=0.8)
        bx(0.13, 0.05, 0.13, x, y + h + 0.14, z - face * 0.07, lump, 0.02, cut=0)


def sheet_fence(x0, x1, z, y, m, h=1.7, post=None):
    """Забор из профлиста между кирпичными столбами."""
    n = round((x1 - x0) / 0.11)
    pts = [(x0 + (x1 - x0) * k / n, (0.03 if k % 4 in (1, 2) else 0.0)) for k in range(n + 1)]
    sheet_up(n, 3, lambda i, j: (pts[round(i * n)][0], y + 0.12 + (h - 0.12) * j, z + pts[round(i * n)][1]), m, up=(0, 0, 1))
    bx(x1 - x0, 0.045, 0.09, (x0 + x1) / 2, y + h + 0.02, z + 0.015, lump, 0.015, cut=0.8)
    for x in (x0, x1):
        bx(0.36, h + 0.18, 0.36, x, y + (h + 0.18) / 2, z, post or mat("chimney_brick", 0x7a4436), 0.01)
        bx(0.46, 0.06, 0.46, x, y + h + 0.21, z, C.grey, 0.01, cut=0)
        sheet_up(4, 4, lambda i, j: (x + (i - 0.5) * 0.46, y + h + 0.24 + 0.13 * math.sin(i * math.pi) ** 0.7 * math.sin(j * math.pi) ** 0.7, z + (j - 0.5) * 0.46))


def block_fence(x0, x1, z, y, h=1.5, seed=1):
    """Забор из серых бетонных блоков: ряды вразбежку, столбики потолще, сверху снег. С фотографий улицы."""
    q = random.Random(seed)
    grey_ = [mat(f"block_grey{k}", c) for k, c in enumerate((0x9a968c, 0x8b877e, 0xa6a195, 0x807c74))]
    bx(x1 - x0, h, 0.13, (x0 + x1) / 2, y + h / 2, z, mat("block_seam", 0x6c6962), cut=0.9)
    n = round(h / 0.25)
    for r in range(n):
        x = x0 - (0.26 if r % 2 else 0)
        while x < x1:
            a, b = max(x, x0), min(x + 0.52, x1)
            if b - a > 0.05:
                bx(b - a - 0.02, 0.232, 0.17, (a + b) / 2, y + 0.125 + r * 0.25, z, grey_[q.randrange(4)], cut=0)
            x += 0.52
    k = max(1, round((x1 - x0) / 3.6))
    for i in range(k + 1):
        x = x0 + (x1 - x0) * i / k
        bx(0.3, h + 0.16, 0.3, x, y + (h + 0.16) / 2, z, grey_[i % 4], 0.012, cut=0.6)
        bx(0.36, 0.09, 0.36, x, y + h + 0.2, z, lump, 0.03, cut=0)
    bx(x1 - x0, 0.06, 0.2, (x0 + x1) / 2, y + h + 0.03, z, lump, 0.02, cut=0.9)


def arc_fence(x0, x1, z, y, base=0.55, top_=1.5, white=None, red=None, far=None):
    """Ограда церкви: белый низ с красным кантом, прутья — дуга на два, затем три с навершиями, средний выше."""
    ln = x1 - x0
    bx(ln, base, 0.26, (x0 + x1) / 2, y + base / 2, z, white, cut=0.7)
    bx(ln, 0.2, 0.32, (x0 + x1) / 2, y + 0.1, z, red, cut=0.9)
    n0 = max(2, int(ln / 0.4))
    sheet_up(n0, 4, lambda i, j: (x0 + ln * i, y + base + 0.095 * math.sin(j * math.pi) ** 0.55 * (0.8 + 0.35 * wave(x0 + ln * i, z)), z + (j - 0.5) * 0.31))
    for v in (base + 0.12, top_ - 0.14):
        pipe([(x0, y + v, z), (x1, y + v, z)], 0.018, iron, 4)
    n = max(5, round(ln / 0.17))
    n -= n % 5 - 1 if n % 5 != 1 else 0
    for i in range(n + 1):
        x, k = x0 + ln * i / n, i % 5
        t = top_ + (0, 0, 0.02, 0.12, 0.02)[k]
        bx(0.02, t - base, 0.02, x, y + (t + base) / 2, z, iron, cut=0.35)
        if k == 0 and i < n:
            w = ln / n
            pipe([(x + w * (0.5 - 0.5 * math.cos(a)), y + top_ + 0.09 * math.sin(a), z) for a in (math.pi * q / 5 for q in range(6))], 0.011, iron, 4)
        elif k > 1:
            bx(0.045, 0.035, 0.045, x, y + t + 0.012, z, iron, cut=0)
            bx(0.05, 0.02, 0.05, x, y + t + 0.04, z, lump, cut=0)
    m = max(1, round(ln / 3.0))
    for k in range(m + 1):
        x = x0 + ln * k / m
        bx(0.07, top_ - base + 0.22, 0.07, x, y + (top_ + 0.22 + base) / 2, z, iron, cut=0.4)
        bulb((x, y + top_ + 0.26, z), 0.055, iron)
        bx(0.08, 0.04, 0.08, x, y + top_ + 0.315, z, lump, 0.015, cut=0)


def church_gate(w, h, cross=False):
    """Створка ворот церкви: лист внизу, прутья под поднимающейся к середине дугой, два толстых столбика, завитки."""
    top = lambda x: 1.5 + 0.72 * math.sin(max(0.0, min(1.0, x / w)) * math.pi / 2) ** 1.5
    bx(w - 0.02, 0.62, 0.035, w / 2, 0.42, 0, iron, cut=0.7)
    for x in (0.03, w - 0.03):
        t = top(x)
        bx(0.055, t - 0.06, 0.055, x, 0.06 + (t - 0.06) / 2, 0, iron, cut=0.6)
    bx(w - 0.08, 0.05, 0.06, w / 2, 0.74, 0, iron, cut=0.9)
    bx(w - 0.08, 0.05, 0.06, w / 2, 0.11, 0, iron, cut=0.9)
    for off, r in ((0, 0.026), (-0.17, 0.015)):
        pipe([(x, top(x) + off, 0) for x in (0.03 + (w - 0.06) * k / 14 for k in range(15))], r, iron, 5)
    n = round(w / 0.145)
    for i in range(1, n):
        x = w * i / n
        thick = i in (n // 3, 2 * n // 3)
        t = top(x) - (0 if thick else 0.02) + (0.12 if thick else 0)
        bx(0.045 if thick else 0.018, t - 0.74, 0.045 if thick else 0.018, x, (t + 0.74) / 2, 0, iron, cut=0.45)
        if thick:
            bulb((x, t + 0.03, 0), 0.04, iron)
        elif i % 2:
            pipe([(x + 0.045 * math.cos(a), top(x) - 0.085 + 0.045 * math.sin(a), 0) for a in (2 * math.pi * k / 7 for k in range(7))], 0.007, iron, 3, True)
    sheet_up(10, 2, lambda i, j: (0.05 + (w - 0.1) * i, 0.765 + 0.03 * math.sin(j * math.pi), (j - 0.5) * 0.07))
    sheet_up(12, 2, lambda i, j: (0.04 + (w - 0.08) * i, top(0.04 + (w - 0.08) * i) + 0.02 + 0.025 * math.sin(j * math.pi), (j - 0.5) * 0.05))
    for s in (-1, 1):
        bx(0.03, 0.2, 0.012, w - 0.1, 1.05, s * 0.03, C.steel, cut=0)
        bx(0.13, 0.022, 0.022, w - 0.15, 1.08, s * 0.06, C.steel, 0.005, cut=0)
    if cross:
        bx(0.045, 0.62, 0.035, w - 0.03, top(w) + 0.3, 0, iron, cut=0)
        bx(0.32, 0.045, 0.035, w - 0.03, top(w) + 0.4, 0, iron, cut=0)


def pole(x, z, y, h=8.2, lamp_to=None, power=900, wires=True):
    """Бетонный столб с траверсами, изоляторами и фонарём; lamp_to — вынос фонаря (dx, dz)."""
    m = mat("concrete", 0x85837d)
    cyl(x, z, y, y + h, 0.13, m, 0.085, 8)
    bx(0.3, 0.24, 0.3, x, y + 0.12, z, lump, 0.05, cut=0)
    solid_at(x, z, 0.3, 0.3)
    for v, w in ((h - 0.35, 1.3), (h - 0.95, 1.0)):
        bx(0.07, 0.07, w, x, y + v, z, C.dark, cut=0)
        bx(0.08, 0.025, w - 0.04, x, y + v + 0.045, z, lump, cut=0)
        for s in (-1, 0, 1):
            cyl(x + 0.05, z + s * (w / 2 - 0.08), y + v + 0.03, y + v + 0.15, 0.03, C.white, 0.022, 6)
    bx(0.22, 0.34, 0.03, x, y + 1.7, z + 0.13, C.steel, 0.005, cut=0)
    if lamp_to:
        dx, dz = lamp_to
        e = (x + dx, y + h - 1.15, z + dz)
        pipe([(x, y + h - 1.75, z), (x + dx * 0.35, y + h - 1.25, z + dz * 0.35), (e[0], e[1] + 0.04, e[2])], 0.03, C.steel, 6)
        yaw = math.atan2(-dz, dx)
        bx(0.62, 0.11, 0.24, e[0], e[1], e[2], tin, 0.035, yaw=yaw, cut=0)
        bx(0.42, 0.03, 0.17, e[0], e[1] - 0.06, e[2], lamp_lit, 0.01, yaw=yaw, cut=0)
        sheet_up(5, 3, lambda i, j: (e[0] + (i - 0.5) * 0.6 * math.cos(yaw) + (j - 0.5) * 0.22 * math.sin(yaw), e[1] + 0.055 + 0.06 * math.sin(i * math.pi) ** 0.6 * math.sin(j * math.pi) ** 0.6, e[2] - (i - 0.5) * 0.6 * math.sin(yaw) + (j - 0.5) * 0.22 * math.cos(yaw)))
        p = STACK[-1] @ P(e[0], e[1] - 0.12, e[2])
        light("SPOT", "street", p, power, 0xffc98a, p + Vector((dx * 0.25, -dz * 0.25, -5)), spot_size=2.35, spot_blend=1, shadow_soft_size=0.12)
        WALK["spots"].append({"kind": "lamp", "x": p.x, "y": p.z, "z": -p.y, "yaw": 0.0})


def auto(color, kind, snow=1.0):
    """Припаркованная машина: в модель не идёт, приложение ставит настоящую из cars.glb. Фургоны с будкой остаются в модели."""
    if kind == "box":
        return car(color, kind, snow)
    m = STACK[-1]
    p, ahead = m @ P(0, 0, 0), m.to_3x3() @ P(1, 0, 0)
    WALK.setdefault("autos", []).append({"kind": kind, "color": color, "x": round(p.x, 3), "y": round(p.z, 3), "z": round(-p.y, 3), "yaw": round(math.atan2(ahead.y, ahead.x), 3)})


def passing_car(name, color, kind, x, y, z):
    """Машина, которая ездит: в модели стоит на дороге, двигает её приложение."""
    with place(x, y, z):
        objs, _ = lift(lambda: car(color, kind, 0.55, True))
        for o in objs:  # на дороге от неё не должно остаться тени: она уедет
            o.visible_shadow = o.visible_diffuse = o.visible_glossy = False
        LOOSE.append((name, STACK[-1].copy(), objs))


def solid_at(x, z, w, d, tall=False, yaw=0.0):
    with place(x, 0, z, yaw):
        solid(w, d, tall=tall)


def cable(a, b, sag=0.5, r=0.011, n=12):
    pipe([(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t) for t in (k / n for k in range(n + 1))], r, C.black, 3)


def extruded(pts, w, m, inset=0.05, soft=0.09, name=None):
    """Силуэт (x, y), выдавленный поперёк на ширину w; у краёв он чуть меньше, чтобы бока были округлыми."""
    n = len(pts)
    cx, cy = sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n
    v, f = [], []
    for z, k in ((-w / 2, inset), (-w / 2 + soft, 0), (w / 2 - soft, 0), (w / 2, inset)):
        for x, y in pts:
            d = math.hypot(x - cx, y - cy) or 1
            v.append(P(x - (x - cx) / d * k, y - (y - cy) / d * k, z))
    for s in range(3):
        for i in range(n):
            j = (i + 1) % n
            f.append((s * n + i, s * n + j, (s + 1) * n + j, (s + 1) * n + i))
    f += [tuple(range(n))[::-1], tuple(3 * n + i for i in range(n))]
    return put(recalc(add("DECOR", name or m.name, v, f, m)))


# сечения кузова от кормы к носу: x, низ, плечо, верх, полуширина, полуширина крыши; дальше — где начинается и кончается салон
BODIES = {
    "sedan": ([(-2.28, .42, .74, .79, .74, .60), (-2.22, .30, .86, .94, .83, .68), (-1.92, .23, .92, 1.0, .88, .72), (-1.5, .21, .94, 1.03, .89, .74), (-.8, .2, .95, 1.4, .9, .60), (-.15, .2, .94, 1.44, .9, .62),
               (.35, .2, .92, 1.41, .9, .60), (1.12, .21, .88, .96, .89, .72), (1.72, .23, .80, .87, .87, .66), (2.08, .27, .70, .76, .80, .58), (2.26, .38, .58, .62, .66, .48)], 3, 7),
    "hatch": ([(-2.08, .44, .78, .85, .76, .62), (-2.02, .30, .96, 1.04, .85, .70), (-1.72, .22, .99, 1.43, .88, .60), (-1.1, .2, .98, 1.53, .88, .63), (-.2, .2, .96, 1.55, .88, .64),
               (.3, .2, .94, 1.5, .88, .61), (1.12, .21, .92, 1.0, .88, .72), (1.62, .23, .85, .92, .86, .66), (1.94, .27, .74, .8, .79, .58), (2.1, .38, .6, .64, .64, .46)], 1, 6),
    "suv": ([(-2.28, .5, .9, .98, .8, .66), (-2.22, .36, 1.08, 1.16, .9, .74), (-1.9, .27, 1.11, 1.58, .93, .64), (-1.2, .26, 1.1, 1.68, .93, .67), (-.2, .26, 1.08, 1.7, .93, .68),
             (.4, .26, 1.06, 1.64, .93, .65), (1.18, .27, 1.03, 1.12, .93, .77), (1.75, .29, .97, 1.05, .91, .72), (2.12, .33, .85, .92, .84, .64), (2.3, .44, .7, .75, .7, .52)], 1, 6),
    "van": ([(-2.4, .42, 1.0, 1.08, .84, .7), (-2.34, .3, 1.1, 1.18, .93, .79), (-2.2, .24, 1.12, 1.82, .95, .74), (-1.2, .22, 1.12, 1.92, .95, .76), (0, .22, 1.1, 1.92, .95, .76),
             (.75, .22, 1.07, 1.84, .95, .73), (1.6, .23, 1.03, 1.12, .95, .77), (2.05, .26, .94, 1.0, .91, .7), (2.3, .3, .8, .85, .82, .6), (2.4, .42, .62, .66, .68, .5)], 1, 6),
    "box": ([(-2.62, .46, 1.1, 2.16, .92, .78), (-2.56, .34, 1.2, 2.26, .98, .84), (-1.3, .3, 1.22, 2.31, .99, .85), (.25, .3, 1.2, 2.31, .99, .85),
             (1.0, .3, 1.17, 2.2, .99, .81), (1.72, .3, 1.1, 1.22, .98, .8), (2.2, .32, .98, 1.06, .94, .74), (2.5, .36, .8, .86, .86, .64), (2.62, .48, .6, .64, .74, .54)], 3, 5),
}


def car(color, kind="sedan", snow=1.0, lights=False):
    """Машина вдоль оси x, передом к +x: кузов — плавная оболочка по сечениям, стёкла и фары — её же грани. snow — толщина снега на крыше и капоте."""
    m, glass_m, trim = mat(f"car_{color:x}", color, 0.4), mat("car_glass", 0x1b2733), mat("car_trim", 0x24262a)
    S, c0, c1 = BODIES[kind]
    tail, nose = S[0][0], S[-1][0]
    W_ = 2 * max(q[4] for q in S)
    cabin = lambda k: S[k][3] - S[k][2] > 0.25

    def ring(k):
        x, y0, b, t, w, tw = S[k]
        half = [(w * 0.8, y0), (w * 0.97, y0 + 0.1), (w, y0 + (b - y0) * 0.55), (w * 0.975, b), (w * 0.93, b + 0.025), (tw, max(b + 0.04, t - 0.07) if cabin(k) else t - 0.02), (tw * 0.8, t - 0.012), (0, t)]
        return [(x, y, z) for z, y in half] + [(x, y, -z) for z, y in half[-2::-1]]
    R_ = [ring(k) for k in range(len(S))]
    n = len(R_[0])
    lens = (lamp_lit if lights else mat("car_lens", 0x929da5), mat("tail_lit", 0xff3322, emit=1.2) if lights else mat("tail", 0x8a1d18))
    parts = {}
    for k in range(len(S) - 1):
        for i in range(n - 1):
            side_, top_ = i in (4, n - 6), 5 <= i <= n - 7
            what = m
            if side_ and c0 <= k < c1:
                what = glass_m
            elif top_ and k in (c0, c1 - 1) and kind != "box" or top_ and k == c1 - 1:
                what = glass_m
            elif i in (2, n - 4) and k in (len(S) - 3, len(S) - 2):
                what = lens[0]
            elif i in (2, n - 4) and k == 1 and kind != "box" or i in (2, 3, n - 4, n - 5) and k == 0 and kind == "box":
                what = lens[1]
            elif i in (0, n - 2):
                what = trim
            parts.setdefault(what.name, (what, []))[1].append((R_[k][i], R_[k][i + 1], R_[k + 1][i + 1], R_[k + 1][i]))
    at, verts, faces, kinds = {}, [], [], []  # общая сетка: сгладить её целиком, потом разнести по материалам
    mats = [what for what, _ in parts.values()]

    def pid(p):
        if p not in at:
            at[p] = len(verts)
            verts.append(P(*p))
        return at[p]
    for q_, (what, quads) in enumerate(parts.values()):
        for q in quads:
            faces.append(tuple(pid(p) for p in q))
            kinds.append(q_)
    for k in (0, len(S) - 1):
        faces.append(tuple(pid(p) for p in R_[k]))
        kinds.append(mats.index(m))
    shell = recalc(add("DECOR", "car_shell", verts, faces, m))
    mod = shell.modifiers.new("soft", "SUBSURF")
    mod.levels = mod.render_levels = 1
    bpy.context.view_layer.update()
    soft = bpy.data.meshes.new_from_object(shell.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    owner = []
    for f_, kind_ in zip(faces, kinds):  # каждая грань делится на столько четырёхугольников, сколько у неё углов
        owner += [kind_] * len(f_)
    pts = [tuple(v.co) for v in soft.vertices]
    for q_, what in enumerate(mats):
        own = [tuple(p.vertices) for p, o_ in zip(soft.polygons, owner) if o_ == q_]
        used = {v: i for i, v in enumerate(sorted({v for p in own for v in p}))}
        put(add("DECOR", what.name, [pts[v] for v in used], [tuple(used[v] for v in p) for p in own], what, True))
    bpy.data.objects.remove(shell)
    # стойки: по углам салона и посередине
    sill = lambda k, s: (S[k][0], R_[k][4][1], s * R_[k][4][2])
    roof_ = lambda k, s: (S[k][0], R_[k][5][1], s * R_[k][5][2])
    for s in (-1, 1):
        for k in range(c0, c1 + 1):
            if k not in (c0, c1):
                pipe([sill(k, s), roof_(k, s)], 0.032 if kind != "box" else 0.045, m, 4)
        for a_, b_ in ((c1, c1 - 1), (c0, c0 + 1)):
            if cabin(a_) != cabin(b_):
                pipe([roof_(a_, s), roof_(b_, s)], 0.034, m, 4)
        pipe([roof_(k, s) for k in range(c0 if cabin(c0) else c0 + 1, c1)], 0.022, m, 4)
        seam = mat("car_seam", 0x101114)
        for k in range(c0 + (kind not in ("box", "sedan")), c1 + (kind == "box")):  # щели дверей идут по выпуклости борта
            if 0 < k < len(S) - 3:
                pipe([(R_[k][i][0], R_[k][i][1], s * (R_[k][i][2] + 0.001)) for i in (1, 2, 3)], 0.005, seam, 3)
        for k in range(max(1, c0 + 1), c1 - 1):
            y_ = S[k][2] - 0.1
            bx(0.16, 0.022, 0.03, S[k][0] + 0.16, y_, s * (S[k][4] * 0.985 + 0.006), C.chrome, cut=0)
        x_ = S[c1][0] - 0.22
        bx(0.09, 0.13 if kind != "box" else 0.26, 0.17, x_, S[c1][2] + 0.13, s * (W_ / 2 + 0.06), C.black if kind == "box" else m, 0.03, cut=0)
        pipe([(tail + 0.75, S[2][1] + 0.12, s * W_ * 0.496), (nose - 0.8, S[2][1] + 0.12, s * W_ * 0.496)], 0.03, trim, 4)
    wheel = {"box": 0.345, "suv": 0.36, "van": 0.33}.get(kind, 0.315)
    for x in (tail + (0.95 if kind == "box" else 0.8), nose - (0.98 if kind == "box" else 0.86)):
        w_ = next(p[4] + (q[4] - p[4]) * (x - p[0]) / (q[0] - p[0]) for p, q in zip(S, S[1:]) if p[0] <= x <= q[0])
        for s in (-1, 1):
            fan = lambda r, d, a1=2 * math.pi, y=wheel, c=18: [P(x + r * math.cos(a), y + r * math.sin(a), s * (w_ + d)) for a in (a1 * k / c for k in range(c + (a1 < 6)))]
            put(flat_to("DECOR", "arch_dark", fan(wheel + 0.075, 0.004, math.pi, wheel, 12), mat("arch_dark", 0x0c0d0f), P(x, 0.4, s * 9)))
            rim_ = [P(x + (wheel + 0.078) * math.cos(a), wheel + (wheel + 0.078) * math.sin(a), s * (w_ + 0.004)) for a in (math.pi * k / 10 for k in range(11))]
            put(tube("DECOR", m.name, rim_, 0.013, 4, m))
            put(tube("DECOR", "rubber", [P(x, wheel, s * (w_ - 0.18)), P(x, wheel, s * (w_ - 0.01)), P(x, wheel, s * (w_ + 0.018))], lambda t: wheel if t < 0.9 else wheel * 0.93, 20, rubber))
            put(flat_to("DECOR", "alloy", fan(wheel * 0.68, 0.021), mat("alloy", 0x9ea3a8), P(x, 0.3, s * 9)))
            for k in range(5):  # прорези между спицами
                a = 2 * math.pi * k / 5 + 0.3
                put(flat_to("DECOR", "car_trim", [P(x + wheel * r * math.cos(a + e), wheel + wheel * r * math.sin(a + e), s * (w_ + 0.024)) for r, e in ((0.22, -0.3), (0.58, -0.42), (0.62, 0.0), (0.58, 0.42), (0.22, 0.3))], trim, P(x, 0.3, s * 9)))
            put(flat_to("DECOR", "chrome", fan(wheel * 0.13, 0.026, c=8), C.chrome, P(x, 0.3, s * 9)))
    for k, s in ((len(S) - 1, 1), (0, -1)):  # решётка, бампер, пустая рамка номера
        x, y0, b, t, w, tw = S[k]
        bx(0.05, 0.1, w * 1.5, x - s * 0.005, y0 + 0.02, 0, trim, 0.015, cut=0)
        if s > 0:
            bx(0.03, (t - y0) * 0.42, w * 0.95, x + 0.002, y0 + (t - y0) * 0.72, 0, C.black, 0.008, cut=0)
            pipe([(x + 0.02, y0 + (t - y0) * 0.72, -w * 0.45), (x + 0.02, y0 + (t - y0) * 0.72, w * 0.45)], 0.009, C.chrome, 4)
        bx(0.012, 0.11, 0.5, x + s * 0.026, y0 + (0.06 if s > 0 else 0.2), 0, C.white, cut=0)
    if snow:
        t_ = 0.085 * snow
        rim = lambda i, j: (math.sin(i * math.pi) ** 0.35) * (math.sin(j * math.pi) ** 0.35)
        def skin(x, z):  # высота кузова над точкой
            k = max(i for i in range(len(S) - 1) if S[i][0] <= x or i == 0)
            u = (x - S[k][0]) / (S[k + 1][0] - S[k][0])
            top, tw = S[k][3] + (S[k + 1][3] - S[k][3]) * u, S[k][5] + (S[k + 1][5] - S[k][5]) * u
            return top - 0.012 * min(1, abs(z) / (tw * 0.8)) - 0.05 * max(0.0, abs(z) / tw - 0.8) / 0.2, tw
        ra, rb = S[c0 if cabin(c0) else c0 + 1][0], S[c1 - 1][0]
        for xa, xb, thick in ((ra + 0.02, rb - 0.04, 1.0), (S[c1][0] + 0.03, S[-2][0] - 0.08, 0.7), *(((S[1][0] + 0.05, S[c0][0] - 0.05, 0.8),) if kind == "sedan" else ())):
            def f(i, j):
                x = xa + (xb - xa) * i
                tw = skin(x, 0)[1] * 0.93
                z = (j - 0.5) * 2 * tw * (0.97 + 0.03 * wave(x * 5, j * 5))
                return x, skin(x, z)[0] - 0.012 + t_ * thick * rim(i, j) * (1 + 0.2 * wave(x * 3, z * 4)) + 0.012 * rim(i, j), z
            sheet_up(9, 7, f)


def spray(base, d, side, ln, width, droop, tint, parts=2):
    """Ветка-карточка с хвоей. tint — оттенок: его несёт цвет вершин."""
    n = len(SPRIGS.v)
    SPRIGS.add(base, d, side, ln, width, droop, parts)
    TINTS.extend([tint] * (len(SPRIGS.v) - n))


def spruce(x, z, h, r, y=0.0, seed=1, lights=False, toys=False, snow=0.5, dense=1.0):
    """Ель: ярусы поникших лап из веток с хвоей вокруг тёмной сердцевины. Снег на них кладёт приложение, dense < 1 — далёкая."""
    q = random.Random(seed)
    cyl(x, z, y, y + h * 0.96, 0.035 * h ** 0.6 + 0.03, mat("bark_dark", 0x2a211d), 0.012, 7)
    solid_at(x, z, min(1.2, r * 0.9), min(1.2, r * 0.9))
    near_ = dense >= 1
    for k in range(3):  # сердцевина ступенями: снизу сквозь лапы не видно неба, у макушки он и должен сквозить
        t0, t1 = 0.1 + k * 0.17, 0.1 + (k + 1.25) * 0.17
        ra = r * (1 - t0) ** 0.88 * (0.3 - 0.1 * t0)
        put(tube("DECOR", "fir_core", [P(x, y + h * t0, z), P(x, y + h * min(0.97, t1), z)], lambda t: ra * (1 - 0.8 * t) + 0.01, 9, mat("fir_core", 0x1f3b27)), LEAFY)
    tiers = int(h * (4.0 if near_ else 3.4 * dense)) + 3
    up = Vector((0, 0, 1))
    for k in range(tiers):
        t = (k / tiers) ** 0.86  # к макушке ярусы чаще
        yy = y + h * (0.08 + 0.89 * t)
        rr = r * (1 - t) ** 0.88 + 0.08
        n = max(5, int((7 + rr * 7.5) * (1 if near_ else 0.72)))
        for i in range(n):
            a = 2 * math.pi * (i + (k % 2) * 0.5) / n + q.uniform(-0.18, 0.18)
            ln = rr * q.uniform(0.84, 1.1)
            d, s = Vector(P(math.cos(a), 0, math.sin(a))), Vector(P(-math.sin(a), 0, math.cos(a)))
            c = Vector(P(x, yy, z))
            sag = (0.62 + 0.14 * t) * ln  # лапы свисают: сбоку видна их верхняя сторона
            at = lambda u: c + d * ln * u - up * sag * u ** 1.3 * 0.72 + up * 0.05 * u * u
            tint = q.uniform(0.62, 0.95)
            flat_ = lambda w: (s + up * w).normalized()
            if near_ and ln > 0.55:  # лапа: конец и по две-три боковые ветки
                spray(at(0.45), (at(1.04) - at(0.45)).normalized(), flat_(q.uniform(-0.2, 0.2)), ln * 0.62, max(0.26, ln * 0.4), ln * 0.05, tint)
                for u in ((0.28, 0.55) if ln < 1.1 else (0.22, 0.42, 0.62)):
                    for e in (-1, 1):
                        dd = (d + s * e * q.uniform(0.75, 1.05) - up * 0.42).normalized()
                        l2 = min(0.62, ln * 0.46) * q.uniform(0.85, 1.1)
                        spray(at(u), dd, dd.cross(up).normalized() + up * q.uniform(-0.15, 0.15), l2, l2 * 0.52, l2 * 0.12, tint * q.uniform(0.85, 1.05), 1)
            else:
                spray(at(0.08), (at(1.05) - at(0.08)).normalized(), flat_(q.uniform(-0.3, 0.3)), ln * 1.02, max(0.2, ln * 0.62), ln * 0.08, tint, 2 if near_ else 1)
            if lights and i % 2 == k % 2:
                BULBS.append(STACK[-1] @ (at(1.0) + up * 0.05))
            if toys and q.random() < 0.3 and t < 0.92:
                w = at(0.97) - up * 0.11
                ball_ = bulb((w.x, w.z, -w.y), 0.055 + 0.02 * q.random(), q.choice([mat("toy_red", 0xb3202a, 0.3), mat("toy_gold", 0xe0ab3e, 0.3), mat("toy_white", 0xeef0f2, 0.3)]), 2 if t < 0.45 else 1)
                for f in ball_.data.polygons:
                    f.use_smooth = True
    spray(Vector(P(x, y + h * 0.9, z)), up, Vector((1, 0, 0)), h * 0.12, h * 0.05, 0, 0.8, 1)
    spray(Vector(P(x, y + h * 0.9, z)), up, Vector((0, 1, 0)), h * 0.12, h * 0.05, 0, 0.8, 1)
    if toys:  # звезда
        gold = mat("star_gold", 0xffd873, emit=1.6)
        top = y + h * 1.0
        pts = [(0.27 * (1 if k % 2 == 0 else 0.42) * math.sin(k * math.pi / 5), 0.27 * (1 if k % 2 == 0 else 0.42) * math.cos(k * math.pi / 5)) for k in range(10)]
        for s in (-1, 1):
            put(recalc(add("DECOR", "star_gold", [P(x, top + 0.16, z + s * 0.06)] + [P(x + a, top + 0.16 + b, z) for a, b in pts], [(0, 1 + i, 1 + (i + 1) % 10) for i in range(10)], gold)))


def bush(x, z, h, y=0.0, seed=1, n=9, leaves=True):
    """Куст розы зимой: колючие ветки, редкие листья, снег в развилках."""
    q = random.Random(seed)
    m = mat("twig", 0x4a3426)
    for k in range(n):
        a, ln = q.uniform(0, 6.28), h * q.uniform(0.6, 1)
        dx, dz = math.cos(a) * 0.35 * ln, math.sin(a) * 0.35 * ln
        pts = [(x, y, z), (x + dx * 0.4, y + ln * 0.55, z + dz * 0.4), (x + dx, y + ln, z + dz)]
        pipe(pts, 0.008, m, 3)
        for t in (0.5, 0.75):
            b = q.uniform(0, 6.28)
            s = [pts[1][i] + (pts[2][i] - pts[1][i]) * (t - 0.4) for i in range(3)]
            pipe([s, (s[0] + 0.14 * math.cos(b), s[1] + 0.12, s[2] + 0.14 * math.sin(b))], 0.005, m, 3)
        if k % 2:
            bx(0.05, 0.03, 0.05, pts[1][0], pts[1][1] + 0.02, pts[1][2], lump, cut=0)
    drift(x, z, 0.32, 0.12, y, seed=seed)


def footprints(path, y, step_=0.36, wide=0.1, seed=1):
    """Следы на снегу по ломаной: подошва и каблук."""
    m = mat("snow_print", 0x93a4bd)
    q = random.Random(seed)
    v, f = [], []
    k = 0
    for (xa, za), (xb, zb) in zip(path, path[1:]):
        ln = math.hypot(xb - xa, zb - za)
        ux, uz = (xb - xa) / ln, (zb - za) / ln
        for i in range(int(ln / step_)):
            s = 1 if k % 2 else -1
            k += 1
            cx, cz = xa + ux * step_ * i - uz * s * wide + q.uniform(-0.03, 0.03), za + uz * step_ * i + ux * s * wide + q.uniform(-0.03, 0.03)
            for off, a, b in ((0.05, 0.085, 0.045), (-0.09, 0.045, 0.036)):
                i0 = len(v)
                for t in range(7):
                    an = 2 * math.pi * t / 7
                    lx, lz = off + a * math.cos(an), b * math.sin(an)
                    v.append(P(cx + ux * lx - uz * lz, y, cz + uz * lx + ux * lz))
                f.append(tuple(range(i0, i0 + 7)))
    o = add("DECOR", "snow_print", v, f, m)
    for p in o.data.polygons:
        if p.normal.z < 0:
            p.flip()
    return put(o)


def snowman(x, z, y, yaw=0.0):
    """Снеговик лицом в +z."""
    with place(x, y, z, yaw):
        for h, r in ((0.36, 0.44), (0.98, 0.32), (1.45, 0.215)):
            bulb((0, h, 0), r, lump, 3)
        o = put(tube("DECOR", "carrot", [P(0, 1.45, 0.19), P(0.01, 1.44, 0.42)], lambda t: 0.032 * (1 - t) + 0.004, 7, mat("carrot", 0xd9702a)))
        for a, b in ((-0.08, 1.53), (0.08, 1.53)):
            bulb((a, b, 0.19), 0.022, C.black)
        for k in range(5):
            t = (k - 2) / 2
            bulb((t * 0.09, 1.355 + 0.02 * t * t, 0.185 - 0.02 * abs(t)), 0.012, C.black)
        for k in range(3):
            bulb((0, 1.15 - k * 0.13, 0.285 + k * 0.02), 0.022, C.black)
        for s in (-1, 1):
            pipe([(s * 0.27, 1.05, 0), (s * 0.55, 1.22, 0.05), (s * 0.72, 1.42, 0.06)], 0.013, C.brown, 4)
            pipe([(s * 0.6, 1.28, 0.05), (s * 0.74, 1.27, 0.1)], 0.008, C.brown, 3)
        put(tube("DECOR", "scarf", [P(0.2 * math.cos(a), 1.25 + 0.012 * math.sin(3 * a), 0.2 * math.sin(a)) for a in (2 * math.pi * k / 14 for k in range(14))], 0.045, 6, C.red, True))
        bx(0.11, 0.36, 0.035, 0.12, 1.06, 0.29, C.red, 0.012, cut=0)
        cyl(0, 0, 1.6, 1.625, 0.23, C.black, sides=16)
        cyl(0, 0, 1.62, 1.88, 0.15, C.black, 0.16, 16)
        cyl(0, 0, 1.625, 1.67, 0.156, C.red, sides=16)
        sheet_up(8, 3, lambda i, j: (0.15 * j * math.cos(i * 6.2832), 1.88 + 0.045 * math.cos(j * 1.57), 0.15 * j * math.sin(i * 6.2832)))
        solid(0.8, 0.8)


def bin_(x, z, y, m=None):
    """Урна со снежной шапкой."""
    m = m or mat("bin_green", 0x2f4a3a)
    cyl(x, z, y + 0.12, y + 0.72, 0.16, m, 0.21, 12)
    cyl(x, z, y, y + 0.12, 0.05, C.dark, 0.05, 8)
    cyl(x, z, y + 0.7, y + 0.735, 0.225, C.dark, 0.225, 12)
    sheet_up(10, 3, lambda i, j: (x + 0.2 * j * math.cos(i * 6.2832), y + 0.72 + 0.1 * math.cos(j * 1.57), z + 0.2 * j * math.sin(i * 6.2832)))
    solid_at(x, z, 0.42, 0.42)


def crow(x, y, z, yaw=0.0):
    """Ворона на проводе."""
    m = mat("crow", 0x14161b)
    with place(x, y, z, yaw):
        for (cx, cy, r) in ((0, 0.075, 0.062), (0.05, 0.1, 0.05), (0.095, 0.155, 0.036)):
            bulb((cx, cy, 0), r, m, 2)
        put(flat_to("DECOR", "crow", [P(-0.04, 0.09, -0.035), P(-0.2, 0.03, -0.022), P(-0.2, 0.03, 0.022), P(-0.04, 0.09, 0.035)], m, P(0, 9, 0)))
        pipe([(0.12, 0.155, 0), (0.17, 0.147, 0)], 0.009, C.dark, 4)


def cat(x, y, z, yaw=0.0, color=0xb8703a):
    """Кот сидит, хвост вокруг лап."""
    m, w = mat(f"cat_{color:x}", color), mat("cat_white", 0xe6ddd0)
    with place(x, y, z, yaw):
        put(tube("DECOR", m.name, [P(-0.05, 0.0, 0), P(-0.045, 0.08, 0), P(-0.01, 0.17, 0), P(0.03, 0.25, 0), P(0.045, 0.29, 0)], lambda t: (0.085, 0.092, 0.07, 0.048, 0.03)[round(t * 4)], 10, m))
        bulb((0.06, 0.305, 0), 0.05, m, 2)
        bulb((0.098, 0.29, 0), 0.022, w, 2)
        bulb((0.045, 0.16, 0), 0.045, w, 2)
        for s in (-1, 1):
            put(tube("DECOR", m.name, [P(0.045, 0.34, s * 0.028), P(0.04, 0.385, s * 0.034)], lambda t: 0.018 * (1 - t) + 0.001, 5, m))
            pipe([(0.05, 0.14, s * 0.03), (0.07, 0.01, s * 0.034)], 0.017, m, 6)
            bulb((0.103, 0.315, s * 0.018), 0.007, mat("cat_eye", 0xc8d060), 1)
        pipe([(-0.1, 0.02, 0), (-0.09, 0.022, 0.08), (0.0, 0.022, 0.115), (0.08, 0.02, 0.09)], 0.017, m, 6)


def dish(x, y, z, r=0.34, yaw=0.0):
    """Спутниковая тарелка на стене."""
    with place(x, y, z, yaw):
        pipe([(0, 0, 0), (0, 0, 0.2)], 0.016, C.steel, 5)
        o = grid("DECOR", "dish", 14, 3, lambda i, j: P(r * j * math.cos(i * 6.2832), 0.05 + r * 1.06 * j * math.sin(i * 6.2832), 0.2 + 0.1 * j * j + 0.1 * j * math.sin(i * 6.2832) * -0.6), C.white)
        put(o)
        pipe([(0, 0.05 - r, 0.32), (0, 0.0, 0.52)], 0.009, C.steel, 4)
        bx(0.05, 0.05, 0.08, 0, 0.01, 0.52, C.grey, 0.008, cut=0)


def gas_pipe(x0, x1, z, y, gates=()):
    """Жёлтая газовая труба вдоль заборов: на стойках, над воротами поднимается буквой П."""
    m = mat("gas_yellow", 0xd9a92a)
    low, high = y + 1.95, y + 3.3
    pts = [(x0, low, z)]
    for a, b in gates:
        pts += [(a, low, z), (a, high, z), (b, high, z), (b, low, z)]
    pts.append((x1, low, z))
    for a, b in zip(pts, pts[1:]):
        pipe([a, b], 0.034, m, 7)
        if a[1] == b[1]:
            bx(abs(b[0] - a[0]), 0.03, 0.05, (a[0] + b[0]) / 2, a[1] + 0.045, z, lump, 0.01, cut=0)
            for k in range(int(abs(b[0] - a[0]) / 3.2) + 1):
                xx = a[0] + 0.12 + k * 3.2
                if a[1] == low and xx < b[0]:
                    pipe([(xx, y, z), (xx, low, z)], 0.025, m, 5)


def road_sign(x, z, y, yaw, kind):
    """Дорожный знак: cross — «Пешеходный переход», bus — «Автобусная остановка»."""
    blue = mat("sign_blue", 0x1c4f9c)
    with place(x, y, z, yaw):
        cyl(0, 0, 0, 2.75, 0.032, C.steel, 0.032, 8)
        solid_at(0, 0, 0.12, 0.12)
        h = 0.62 if kind == "cross" else 0.86
        bx(0.62, h, 0.02, 0, 2.75 - h / 2, 0.045, blue, 0.01, cut=0)
        bx(0.6, h - 0.02, 0.012, 0, 2.75 - h / 2, 0.032, C.steel, cut=0)  # изнанка
        bx(0.66, 0.05, 0.05, 0, 2.775, 0.045, lump, 0.012, cut=0)
        fig = lambda pts, m, d=0.06: put(flat_to("DECOR", m.name, [P(px, 2.75 - h / 2 + py, d) for px, py in pts], m, P(0, 2.5, 9)))
        if kind == "cross":
            fig([(-0.25, -0.22), (0.25, -0.22), (0.0, 0.25)], C.white)
            bulb((0.01, 2.75 - h / 2 + 0.085, 0.058), 0.026, C.dark)
            for a, b, w in (((0.0, 0.055), (-0.01, -0.06), 0.028), ((-0.01, -0.06), (-0.075, -0.17), 0.018), ((-0.01, -0.06), (0.06, -0.16), 0.018), ((0.0, 0.04), (-0.065, -0.03), 0.013), ((0.0, 0.04), (0.06, -0.025), 0.013)):
                dx, dy = b[0] - a[0], b[1] - a[1]
                ln = math.hypot(dx, dy)
                ox, oy = -dy / ln * w, dx / ln * w
                fig([(a[0] + ox, a[1] + oy), (b[0] + ox, b[1] + oy), (b[0] - ox, b[1] - oy), (a[0] - ox, a[1] - oy)], C.dark, 0.066)
        else:
            fig([(-0.24, -0.3), (0.24, -0.3), (0.24, 0.3), (-0.24, 0.3)], C.white)
            fig([(-0.17, -0.13), (0.17, -0.13), (0.17, 0.15), (-0.17, 0.15)], C.dark, 0.064)
            fig([(-0.14, 0.0), (0.14, 0.0), (0.14, 0.11), (-0.14, 0.11)], C.white, 0.068)
            for s in (-1, 1):
                fig([(s * 0.1 - 0.03, -0.18), (s * 0.1 + 0.03, -0.18), (s * 0.1 + 0.03, -0.13), (s * 0.1 - 0.03, -0.13)], C.dark, 0.064)


def bus_stop(x, z, y, yaw=0.0):
    """Остановка: навес со стеклянными стенками, лавка, расписание, снег на крыше. Лицом в +z."""
    frame_, glass_ = mat("stop_frame", 0x2f4d63, 0.4), mat("stop_glass", 0x6f8797)
    with place(x, y, z, yaw):
        for px in (-1.5, 1.5):
            for pz in (-0.6, 0.55):
                bx(0.07, 2.35, 0.07, px, 1.175, pz, frame_, 0.006, cut=0.7)
        bx(3.4, 0.08, 1.6, 0, 2.4, 0.02, frame_, 0.012, cut=0.8)
        sheet_up(16, 6, lambda i, j: (-1.72 + 3.44 * i, 2.43 + 0.17 * math.sin(i * math.pi) ** 0.35 * math.sin(j * math.pi) ** 0.35 * (1 + 0.2 * wave(i * 5, j * 3)), -0.8 + 1.64 * j))
        icicles((-1.6, 2.36, 0.83), (1.6, 2.36, 0.83), 13, 0.26, 5)
        for k in range(3):  # задняя стенка: рама и матовое стекло до пояса
            bx(0.94, 0.95, 0.02, -1.0 + k * 1.0, 0.75, -0.6, glass_, cut=0)
            bx(0.04, 1.75, 0.04, -1.0 + k * 1.0 + 0.5, 1.2, -0.6, frame_, cut=0.8)
        for yy in (0.25, 1.24, 2.1):
            bx(3.0, 0.045, 0.045, 0, yy, -0.6, frame_, cut=0.8)
        for k in range(3):
            bx(2.3, 0.035, 0.11, 0, 0.46, -0.42 + k * 0.125, mat("bench_wood", 0x4a2f22), 0.006, cut=0.6)
        for px in (-0.95, 0.95):
            bx(0.05, 0.44, 0.34, px, 0.22, -0.3, frame_, cut=0)
        bx(0.5, 0.72, 0.03, 1.15, 1.62, -0.555, C.white, 0.006, cut=0)  # расписание
        for k in range(9):
            bx(0.4 - 0.05 * (k % 3), 0.02, 0.004, 1.13, 1.88 - k * 0.062, -0.537, C.dark if k else C.red, cut=0)
        bx(1.1, 0.05, 0.12, 0, 2.31, 0.3, lamp_lit, 0.01, cut=0)
        light("AREA", "stop_lamp", STACK[-1] @ P(0, 2.25, 0.3), 26, 0xffe0b4, STACK[-1] @ P(0, 0, 0.35), size=0.9)
        solid(3.1, 0.12, 0, -0.6, tall=True)
        solid(2.4, 0.4, 0, -0.3)
        for px in (-1.5, 1.5):
            solid(0.12, 0.12, px, 0.55)
        for px in (-0.7, 0.0, 0.7):
            p = STACK[-1] @ P(px, 0, -0.24)
            WALK["spots"].append({"kind": "seat", "x": p.x, "y": p.z, "z": -p.y, "yaw": yaw})


def sledge(x, z, y, yaw=0.0):
    """Детские санки с верёвкой."""
    red_ = mat("sledge_red", 0xa8322c)
    with place(x, y, z, yaw):
        for s in (-1, 1):
            pipe([(-0.42, 0.02, s * 0.15), (0.32, 0.02, s * 0.15), (0.45, 0.08, s * 0.15), (0.47, 0.2, s * 0.15)], 0.011, red_, 5)
            for px in (-0.3, 0.2):
                pipe([(px, 0.02, s * 0.15), (px, 0.21, s * 0.15)], 0.01, red_, 5)
        for k in range(4):
            bx(0.78, 0.016, 0.06, -0.04, 0.22, -0.12 + k * 0.08, C.oak, 0.003, cut=0)
        pipe([(0.47, 0.18, -0.15), (0.75, 0.05, -0.05), (0.95, 0.03, 0.12), (0.72, 0.04, 0.2), (0.47, 0.18, 0.15)], 0.005, C.dark, 4)


def woodpile(x, z, y, w=2.4, h=1.1, yaw=0.0, seed=3):
    """Поленница под снегом."""
    q = random.Random(seed)
    cuts, barks = [mat("log_cut", 0xc49a62), mat("log_cut_b", 0xb0834f)], mat("bark_dark", 0x2a211d)
    with place(x, y, z, yaw):
        yy, row = 0.08, 0
        while yy < h:
            xx = -w / 2 + (row % 2) * 0.08
            while xx < w / 2:
                r = q.uniform(0.06, 0.095)
                put(tube("DECOR", "log", [P(xx, yy, -0.2), P(xx, yy, 0.2)], r, 7, barks))
                put(flat_to("DECOR", "log_cut", [P(xx + r * 0.88 * math.cos(a), yy + r * 0.88 * math.sin(a), 0.203) for a in (6.2832 * k / 7 for k in range(7))], q.choice(cuts), P(xx, yy, 9)))
                xx += r * 2.02
            yy += 0.145
            row += 1
        sheet_up(12, 4, lambda i, j: (-w / 2 - 0.08 + (w + 0.16) * i, h - 0.0 + 0.16 * math.sin(i * math.pi) ** 0.4 * math.sin(j * math.pi) ** 0.5 * (1 + 0.2 * wave(i * 4, j)), -0.24 + 0.5 * j))


def house_number(x, y, z, n):
    """Табличка с номером дома: цифры из сегментов."""
    seg = {"0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc", "5": "afgcd", "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abcdfg"}
    box = {"a": (0, 0.09, 1), "g": (0, 0, 1), "d": (0, -0.09, 1), "f": (-0.035, 0.045, 0), "b": (0.035, 0.045, 0), "e": (-0.035, -0.045, 0), "c": (0.035, -0.045, 0)}
    with place(x, y, z):
        w = 0.13 * len(n) + 0.12
        bx(w, 0.3, 0.02, 0, 0, 0.012, mat("sign_blue", 0x1c4f9c), 0.006, cut=0)
        for k, c in enumerate(n):
            for s_ in seg[c]:
                cx, cy, flat_ = box[s_]
                bx(0.085 if flat_ else 0.018, 0.018 if flat_ else 0.1, 0.006, cx + 0.13 * (k - (len(n) - 1) / 2), cy, 0.026, C.white, cut=0)


def snowflake(x, y, z, r=0.55, yaw=0.0):
    """Светящаяся снежинка в плоскости xy: шесть лучей с веточками."""
    glow_ = mat("flake_glow", 0xffe2ad, emit=1.5)
    with place(x, y, z, yaw):
        for k in range(6):
            a = math.pi / 6 + k * math.pi / 3
            at = lambda u, v=0.0: (u * math.cos(a) - v * math.sin(a), u * math.sin(a) + v * math.cos(a), 0)
            pipe([at(0.06 * r), at(r)], 0.018, glow_, 4)
            for u, w in ((0.42, 0.24), (0.68, 0.2)):
                for s in (-1, 1):
                    pipe([at(u * r), at((u + w * 0.8) * r, s * w * r)], 0.012, glow_, 3)
            BULBS.append(STACK[-1] @ P(*at(r)))


def across(a, b, seed=1, sag=0.7):
    """Гирлянда через дорогу: провод, свисающие нити огней и снежинка посередине."""
    q = random.Random(seed)
    n = round(math.dist(a, b) / 0.55)
    pts = [(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t) for t in (k / n for k in range(n + 1))]
    pipe(pts, 0.012, C.black, 3)
    for k, (x, y, z) in enumerate(pts[1:-1], 1):
        ln = 0.0 if abs(k - n / 2) < 1.5 else q.choice((0.35, 0.6, 0.85))
        if ln:
            pipe([(x, y, z), (x, y - ln, z)], 0.006, C.black, 3)
        for j in range(round(ln / 0.17) + 1):
            BULBS.append(STACK[-1] @ P(x, y - 0.04 - j * 0.17, z))
    x, y, z = pts[n // 2]
    snowflake(x, y - 0.6, z, 0.5, math.atan2(-(b[2] - a[2]), b[0] - a[0]))


def well(x, z, y, yaw=0.0):
    """Уличный колодец под двускатной крышей: кольцо, ворот с цепью, ведро."""
    stone, wood_ = mat("well_stone", 0x9a958b), mat("well_wood", 0x6a4630)
    with place(x, y, z, yaw):
        cyl(0, 0, 0, 0.85, 0.62, stone, 0.6, 18)
        cyl(0, 0, 0.85, 0.93, 0.68, mat("well_rim", 0xb7b2a7), 0.68, 18)
        cyl(0, 0, 0.925, 0.94, 0.5, wood_, 0.5, 18)
        put(grid("DECOR", "drift", 18, 4, lambda i, j: P((0.7 - 0.24 * j) * math.cos(i * 2 * math.pi), 0.93 + 0.07 * math.sin(j * math.pi) ** 0.6, (0.7 - 0.24 * j) * math.sin(i * 2 * math.pi)), lump))
        for s in (-1, 1):
            bx(0.1, 2.05, 0.1, s * 0.76, 1.02, 0, wood_, 0.01, cut=0.6)
            bx(0.07, 0.07, 1.3, s * 0.76, 2.0, 0, wood_, cut=0)
        pipe([(-0.86, 1.42, 0), (0.96, 1.42, 0)], 0.055, wood_, 8)
        pipe([(0.96, 1.42, 0), (0.96, 1.16, 0), (1.12, 1.16, 0)], 0.018, C.steel, 5)
        pipe([(0.05, 1.38, 0), (0.05, 1.2, 0)], 0.009, C.steel, 4)
        cyl(0.05, 0, 0.95, 1.18, 0.1, tin, 0.13, 12)
        for s in (-1, 1):  # скаты и снег на них
            put(flat_to("DECOR", "well_roof", [P(-1.05, 2.62, 0), P(1.05, 2.62, 0), P(1.05, 2.0, s * 0.82), P(-1.05, 2.0, s * 0.82)], wood_, P(0, 9, s * 9)))
            put(flat_to("DECOR", "well_under", [P(-1.05, 2.6, 0), P(1.05, 2.6, 0), P(1.05, 1.98, s * 0.82), P(-1.05, 1.98, s * 0.82)], wood_, P(0, -9, 0)))
            sheet_up(8, 5, lambda i, j: (-1.09 + 2.18 * i, 2.63 - 0.63 * j + 0.13 * min(1, 6 * i, 6 * (1 - i), 5 * (1 - j) + 0.15), s * 0.86 * j))
        for s in (-1, 1):
            put(flat_to("DECOR", "well_gable", [P(s * 1.0, 2.0, -0.78), P(s * 1.0, 2.0, 0.78), P(s * 1.0, 2.6, 0)], wood_, P(s * 9, 2, 0)))
        icicles((-1.0, 2.0, -0.84), (1.0, 2.0, -0.84), 11, 0.2, 5)
        solid(1.5, 1.4, tall=True)
    drift(x, z, 1.1, 0.16, y, seed=8)


def notice_board(x, z, y, yaw=0.0):
    """Доска объявлений под козырьком: листки без текста и имён, только строки."""
    q = random.Random(6)
    with place(x, y, z, yaw):
        for s in (-1, 1):
            cyl(s * 0.72, 0, 0, 1.95, 0.035, C.steel, 0.035, 8)
        bx(1.5, 0.95, 0.05, 0, 1.42, 0, mat("board_green", 0x2f4f40), 0.01, cut=0.7)
        bx(1.66, 0.04, 0.34, 0, 1.97, 0.06, C.steel, cut=0)
        sheet_up(8, 4, lambda i, j: (-0.85 + 1.7 * i, 1.99 + 0.09 * math.sin(i * math.pi) ** 0.4 * math.sin(j * math.pi) ** 0.6, -0.12 + 0.36 * j))
        for k, (px, py, w, h, c) in enumerate(((-0.52, 1.5, 0.3, 0.42, 0xf0ece0), (-0.14, 1.6, 0.26, 0.2, 0xf1dc8c), (-0.13, 1.27, 0.3, 0.3, 0xe9eef2), (0.24, 1.47, 0.34, 0.48, 0xf0ece0), (0.58, 1.58, 0.2, 0.26, 0xe8b9a8), (0.57, 1.24, 0.24, 0.3, 0xf0ece0))):
            bx(w, h, 0.006, px, py, 0.03, mat(f"note{k}", c), cut=0, yaw=0)
            for j in range(int(h / 0.055) - 1):
                bx(w * q.uniform(0.45, 0.8), 0.012, 0.003, px, py + h / 2 - 0.05 - j * 0.055, 0.0345, C.dark, cut=0)
        solid(1.6, 0.25)


def far_home(x, z, w, d, h, rise, m, roof_m, yaw=0.0, lit=(1, 0, 1), y=0.0, far=None, seed=1):
    """Дом вдали: стены, крыша под снегом, окна. Без мелочей — их оттуда не видно."""
    with place(x, y, z, yaw):
        walls(-w / 2, w / 2, -d, 0, 0, h, m, far)
        hip_roof(-w / 2, w / 2, -d, 0, h, rise, roof_m, 0.45, 1.0, 0.1, hang=False, seed=seed, far=far)
        chimney(w * 0.18, h + rise * 0.55, -d * 0.55, 1.1, bool(seed % 2))
        for k, on in enumerate(lit):
            with place(-w / 2 + w * (k + 0.5) / len(lit), 1.05, 0):
                lit_window(1.2, 1.25, bool(on), rows=1)


# ---------- общее для двора спереди (rooms_yard.py) и сзади (rooms_back.py) ----------
G = -0.3  # уровень двора


def fields(x0, x1, z0, z1, y, cell=2.4, rough=0.16):
    """Снежное поле вдали: свет в вершинах, картинку света на него не тратим."""
    nu, nv = max(2, int((x1 - x0) / cell)), max(2, int((z1 - z0) / cell))
    edge = lambda i, j: min(1.0, 6 * min(i, 1 - i, j, 1 - j))
    sheet_up(nu, nv, lambda i, j: (x0 + (x1 - x0) * i, y + rough * edge(i, j) * (0.4 + wave(x0 + (x1 - x0) * i, z0 + (z1 - z0) * j, 4.0)), z0 + (z1 - z0) * j))


def thuja(x, z, h, r, seed, lights=False, fine=True):
    """Туя свечкой: чешуйчатые ветки вокруг тёмной сердцевины, снег на верхних."""
    q = random.Random(seed)
    prof = lambda t: r * min(1, 0.55 + t * 3) * (1 - max(0, t - 0.25) / 0.75) ** 0.62
    put(tube("DECOR", "thuja_core", [P(x, G + 0.1 + h * k / 8, z) for k in range(9)], lambda t: max(0.01, prof(t) * 0.84), 9, mat("fir_core", 0x1f3b27)), LEAFY)
    count = int((125 if fine else 34) * h * r)
    for k in range(count):  # веточки вверх и наружу, внахлёст по спирали
        t = (k + 0.5) / count
        a = k * 2.39996 + q.uniform(-0.3, 0.3)
        rr = prof(t) * q.uniform(0.78, 0.98)
        c = Vector(P(x + rr * math.cos(a), G + 0.06 + t * h * 0.97, z + rr * math.sin(a)))
        out, side = Vector(P(math.cos(a), 0, math.sin(a))), Vector(P(-math.sin(a), 0, math.cos(a)))
        ln = q.uniform(0.3, 0.46) * (1 if fine else 1.9)
        d = (out * q.uniform(0.25, 0.6) + Vector((0, 0, 1)) + side * q.uniform(-0.35, 0.35)).normalized()
        spray(c, d, (side + out * q.uniform(-0.5, 0.5)).normalized(), ln, ln * 0.62, -0.02, q.uniform(0.6, 0.95), 1)
    if lights:
        turns, n_ = 7, int(26 * h)
        for k in range(n_):
            t = k / n_
            a = t * turns * 2 * math.pi
            rr = prof(t) * 1.1 + 0.02
            BULBS.append(P(x + rr * math.cos(a), G + 0.25 + t * (h - 0.2), z + rr * math.sin(a)))


def bare(x, z, h, seed, white=False):
    """Голое дерево: ветви делятся надвое и утончаются. white — ствол побелён, как на улице у церкви."""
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
    if white:
        put(tube("DECOR", "whitewash", [P(x, G, z), P(x, G + min(1.15, h * 0.2), z)], lambda t: 0.172 - 0.012 * t, 8, mat("whitewash", 0xe9e8e2)))


def park_lamp(x, z, face=0.0):
    """Парковый фонарь: тонкий столб, шар в кованом кольце, шапка снега."""
    cyl(x, z, G, G + 0.5, 0.075, iron, 0.055, 10)
    cyl(x, z, G + 0.5, G + 2.95, 0.035, iron, 0.03, 8)
    bulb((x, G + 3.12, z), 0.17, lamp_lit, 2)
    cyl(x, z, G + 3.24, G + 3.3, 0.2, iron, 0.05, 12)
    drift(x, z, 0.2, 0.09, G + 3.3, seed=2)
    solid_at(x, z, 0.2, 0.2)
    light("POINT", "park_lamp", P(x, G + 2.86, z), 42, 0xffc27a, shadow_soft_size=0.17)
    WALK["spots"].append({"kind": "lamp", "x": x, "y": G + 3.12, "z": z, "yaw": 0.0})


def fig(x, z, h, seed, ribbons=0):
    """Инжир зимой: от земли расходится пучок светлых стволов, концы веток загнуты вверх. ribbons — красные ленточки на ветках."""
    q, bark_m = random.Random(seed), mat("fig_bark", 0xa9a094)
    tips = []

    def grow(p, d, ln, r, depth):
        end = p + d * ln
        nd = (d + Vector((0, 0, 0.35))).normalized()
        put(tube("DECOR", "fig_branch", [p, p + d * ln * 0.55 - Vector((0, 0, ln * 0.03)), end + nd * ln * 0.12], lambda t: r * (1 - 0.4 * t), 5 if depth < 2 else 3, bark_m))
        if depth == 3:
            tips.append(end + nd * ln * 0.12)
            return
        for k in range(3 if depth else 2):
            a = Vector([q.uniform(-1, 1), q.uniform(-1, 1), q.uniform(0.0, 0.8)])
            grow(end + nd * ln * 0.1, (nd + a * 0.75).normalized(), ln * q.uniform(0.55, 0.8), r * 0.6, depth + 1)

    n = 5 + seed % 3
    for k in range(n):
        a = 2 * math.pi * (k + q.uniform(-0.3, 0.3)) / n
        grow(Vector(P(x + 0.12 * math.cos(a), G, z + 0.12 * math.sin(a))), Vector((math.cos(a) * 0.8, math.sin(a) * 0.8, q.uniform(0.75, 1.2))).normalized(), h * q.uniform(0.3, 0.38), 0.055, 0)
    red_ = mat("ribbon_red", 0xb3202a)
    for k in range(ribbons):
        t = tips[(k * 7) % len(tips)]
        put(tube("DECOR", "ribbon_red", [t - Vector((0, 0, 0.02)), t - Vector((0.02, 0.01, 0.2)), t - Vector((-0.02, 0, 0.36))], 0.012, 3, red_))
    solid_at(x, z, 0.7, 0.7)


def low_rail(pts, y=G, h=0.62, kerb=True, block=True, per=0.15, posts=1.9):
    """Белёный бордюр и низкая кованая оградка вдоль ломаной (x, z): так огорожены клумбы и сад."""
    white_ = mat("kerb_white", 0xdedcd4)
    for (xa, za), (xb, zb) in zip(pts, pts[1:]):
        ln, a = math.hypot(xb - xa, zb - za), math.atan2(-(zb - za), xb - xa)
        with place((xa + xb) / 2, y, (za + zb) / 2, a):
            if kerb:
                bx(ln + 0.06, 0.17, 0.16, 0, 0.085, 0, white_, 0.02, cut=0.8)
                sheet_up(max(2, int(ln / 0.5)), 3, lambda i, j: ((i - 0.5) * ln, 0.168 + 0.045 * math.sin(j * math.pi) ** 0.6 * (0.7 + 0.5 * wave(xa + i * ln, za)), (j - 0.5) * 0.15))
            for v in (0.27, h):
                pipe([(-ln / 2, v, 0), (ln / 2, v, 0)], 0.012, iron, 4)
            n = max(2, round(ln / per))
            for k in range(1, n):
                pipe([(ln * (k / n - 0.5), 0.27, 0), (ln * (k / n - 0.5), h, 0)], 0.007, iron, 3)
            for k in range(max(1, round(ln / posts)) + 1):
                u = ln * (k / max(1, round(ln / posts)) - 0.5)
                bx(0.03, h, 0.03, u, h / 2 + 0.03, 0, iron, cut=0)
            if block:
                solid(ln + 0.1, 0.16)


def smooth_line(pts, per=0.45):
    """Плавная кривая через точки (x, z), равномерно нарезанная."""
    q = [pts[0], *pts, pts[-1]]
    out = []
    for a, b, c, d in zip(q, q[1:], q[2:], q[3:]):
        n = max(1, round(math.dist(b, c) / per))
        for k in range(n):
            t = k / n
            out.append(tuple(0.5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t ** 3) for i in (0, 1)))
    return out + [pts[-1]]


def curb(pts, y=G, h=0.13, w=0.17, raw=False):
    """Белёный бордюр плавной кривой. Он низкий: через него перешагивают, препятствия и оградки здесь нет."""
    line = pts if raw else smooth_line(pts)
    m, n = mat("kerb_white", 0xdedcd4), len(line)

    def off(i, q):
        a, b = line[max(0, i - 1)], line[min(n - 1, i + 1)]
        d = math.dist(a, b) or 1
        return line[i][0] - (b[1] - a[1]) / d * q, line[i][1] + (b[0] - a[0]) / d * q
    prof = [(-w / 2, -0.02), (-w / 2 + 0.005, h - 0.025), (-w / 2 + 0.03, h), (w / 2 - 0.03, h), (w / 2 - 0.005, h - 0.025), (w / 2, -0.02)]
    sheet_up(n - 1, 5, lambda i, j: (lambda p, q: (p[0], y + q[1], p[1]))(off(round(i * (n - 1)), prof[round(j * 5)][0]), prof[round(j * 5)]), m)
    k = 3
    while k < n - 1:  # стыки камней
        a, b = off(k, -w / 2 - 0.001), off(k, w / 2 + 0.001)
        pipe([(a[0], y, a[1]), (a[0], y + h + 0.001, a[1]), (b[0], y + h + 0.001, b[1]), (b[0], y, b[1])], 0.004, mat("kerb_seam", 0x77746c), 3)
        k += 3
    return line
