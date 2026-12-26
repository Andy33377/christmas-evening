"""
Студия Эдика за бурой дверью у входа в молодёжный зал: сосновая вагонка, зелёный экран, монтажный стол, камеры, инструменты.
Собирается вместе с нулевым этажом (rooms_cellar.py). Три камеры на белом столе рисует приложение: их можно взять с собой.
"""
from rooms_kit import *  # noqa: F401,F403

pine = surf("pine_studio", 0xeed9b0, "PINE")
dark_floor = surf("laminate_studio", 0x55402f, "LAMINATE")
desk_top = mat("studio_desk", 0xeeeae0)
gear = mat("studio_gear", 0x1b1c1f)
glow_white = mat("studio_led", 0xf4f8ff, emit=2.2)
glow_warm = mat("studio_warm", 0xffb869, emit=2.4)
glow_ring = mat("studio_ring", 0xffc93a, emit=1.7)
X0, X1, Z0, Z1 = -4.25, -0.9, 9.54, 14.1


def plate(pts, d, m, name="plate"):
    """Плоская фигура толщиной d: спиной к z=0."""
    n = len(pts)
    put(recalc(add("DECOR", name, [P(x, y, z) for z in (0, d) for x, y in pts], [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(k, k + n, (k + 1) % n + n, (k + 1) % n) for k in range(n)], m)))


def camera(big=False):
    """Фотоаппарат на столе, объектив в +z."""
    bx(0.135, 0.09, 0.055, 0, 0.047, 0, gear, 0.012, cut=0)
    bx(0.05, 0.03, 0.045, 0, 0.105, 0, gear, 0.008, cut=0)
    ln = 0.17 if big else 0.07
    disc(0, 0.047, 0.027, 0.036, ln, gear, 14)
    disc(0, 0.047, 0.027 + ln, 0.029, 0.002, mat("studio_lens", 0x33405e), 14)


def laptop(picture, light_=False):
    m = C.steel if light_ else gear
    bx(0.35, 0.018, 0.24, 0, 0.01, 0, m, 0.004, cut=0)
    bx(0.3, 0.003, 0.11, 0, 0.0205, -0.03, C.dark, cut=0)
    bx(0.35, 0.23, 0.01, 0, 0.13, -0.125, m, 0.004, cut=0)
    with place(0, 0.132, -0.1185):
        art(picture, 0.32)


def strings(body, neck, y0):
    for k in (-1, 0, 1):
        bx(0.002, neck, 0.002, k * 0.008, y0 + neck / 2, body + 0.012, C.steel, cut=0)


def balalaika():
    wood_, dark_ = mat("studio_balalaika", 0xc9803a), mat("studio_neck", 0x3a2418)
    plate([(-0.2, -0.2), (0.2, -0.2), (0.025, 0.13), (-0.025, 0.13)], 0.06, wood_)
    disc(0, -0.07, 0.06, 0.02, 0.002, dark_, 14)
    bx(0.11, 0.012, 0.012, 0, -0.14, 0.066, dark_, cut=0)
    bx(0.032, 0.42, 0.024, 0, 0.32, 0.045, dark_, 0.004, cut=0)
    bx(0.055, 0.1, 0.02, 0, 0.57, 0.042, wood_, 0.006, cut=0)
    strings(0.052, 0.66, -0.14)


def lute(r, color, neck, waist=False):
    wood_, dark_ = mat(f"studio_lute_{color:x}", color), mat("studio_neck", 0x3a2418)
    disc(0, 0, 0, r, 0.06, wood_, 22)
    if waist:
        disc(0, r * 1.25, 0, r * 0.76, 0.06, wood_, 20)
    disc(0, r * 0.35, 0.06, r * 0.26, 0.002, dark_, 14)
    bx(0.03, neck, 0.02, 0, r + neck / 2, 0.055, dark_, 0.004, cut=0)
    bx(0.05, 0.09, 0.02, 0, r + neck + 0.04, 0.05, wood_, 0.006, cut=0)
    strings(0.058, neck + r, 0)


def ring(x, y, z, r, tube_, m, n=18):
    pipe([(x + r * math.cos(a), y + r * math.sin(a), z) for a in (math.tau * k / n for k in range(n))], tube_, m, 5, True)


def tripod(h, spread_=0.28):
    for k in range(3):
        a = math.tau * k / 3 + 0.5
        pipe([(0, 0.55, 0), (spread_ * math.cos(a), 0.01, spread_ * math.sin(a))], 0.009, gear, 5)
    cyl(0, 0, 0.3, h, 0.011, gear, sides=7)


def studio(V, white, office):
    r = Room("Студия", X0, X1, Z0, Z1, V.y, V.h, ("cellar",))
    u0, u1 = -3.0, -2.1
    frame(V.S, u0, u1, 2.05, mat("steel_3d332f", 0x3d332f), 0.05)
    opening(V.S, u0, u1, 2.06, Z0, white, dark_floor, r.N)
    r.finish(dark_floor, pine, [(V.h, pine)])
    p, q = V.S.xyz(u1 - 0.008, 0), V.S.xyz(u0 + 0.008, 0)
    face = 1 if q[0] > p[0] else -1
    # распахивается до самой стены: иначе створка перегораживает проход в молодёжный зал
    door("studio", (p[0], p[2]), (q[0], q[2]), 2.02, -168, lambda w, h: steel_door(w, h, 0x3d332f, -face, trim=False), y=r.y, opened=False)
    with V.S.on(-2.55, 2.17):
        bx(0.46, 0.13, 0.02, 0, 0, 0.012, gear, 0.004, cut=0)
        words("СТУДИЯ", 0.075, C.paper, 0, -0.027, 0.024)
    switch(r.N, -1.85, "Студия")

    # зелёный экран во всю дальнюю стену, с мягкими складками
    green = mat("studio_green", 0x1c9a45)
    put(grid("DECOR", "green", 46, 6, lambda i, j: P(X1 - 0.04 - i * (X1 - X0 - 0.08), r.y + 0.02 + j * 2.04, Z1 - 0.07 - 0.022 * math.sin(i * 55 + math.sin(i * 17)) - 0.02 * (1 - j) ** 3), green))
    pipe([(X0 + 0.02, r.y + 2.08, Z1 - 0.07), (X1 - 0.02, r.y + 2.08, Z1 - 0.07)], 0.014, C.black, 6)

    # слева — длинный светлый стол со скруглённым углом
    with r.at(X1 - 0.38, 11.55, -math.pi / 2):
        L, D = 3.0, 0.76
        arc = [(-L / 2 + 0.3 - 0.3 * math.cos(a), D / 2 - 0.3 + 0.3 * math.sin(a)) for a in (math.pi / 2 * k / 7 for k in range(8))]
        rim = [(-L / 2, -D / 2)] + arc + [(L / 2, D / 2), (L / 2, -D / 2)]
        n = len(rim)
        put(recalc(add("DECOR", "desk", [P(x, y, z) for y in (0.72, 0.75) for x, z in rim], [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(k, k + n, (k + 1) % n + n, (k + 1) % n) for k in range(n)], desk_top)))
        for x in (-1.1, 0.0, 1.42):
            bx(0.04, 0.72, 0.56, x, 0.36, -0.06, C.white, cut=0.3)
        solid(L, D)
    on_desk = lambda x, z, yaw=0.0: r.at(x, z, -math.pi / 2 + yaw, 0.752)
    with on_desk(-1.25, 10.72, 0.15):
        laptop("desktop", True)
    with on_desk(-1.3, 11.3, -0.1):
        laptop("mixer")
    for z, pic in ((11.95, None), (12.55, "mixer")):  # мониторы: на первом дорожка монтажа
        with on_desk(-1.12, z):
            bx(0.2, 0.012, 0.16, 0, 0.007, 0, gear, cut=0)
            bx(0.04, 0.2, 0.03, 0, 0.1, -0.03, gear, cut=0)
            bx(0.56, 0.34, 0.03, 0, 0.32, 0, gear, 0.006, cut=0)
            if pic:
                with place(0, 0.32, 0.017):
                    art(pic, 0.52)
                continue
            bx(0.53, 0.31, 0.002, 0, 0.32, 0.018, mat("studio_screen", 0x1d2430, emit=0.5), cut=0)
            bx(0.24, 0.135, 0.002, -0.1, 0.4, 0.021, mat("studio_shot", 0x5f8fb8, emit=0.7), cut=0)
            bx(0.24, 0.045, 0.002, -0.1, 0.357, 0.0235, mat("studio_shot2", 0xe9eef2, emit=0.7), cut=0)
            for j, row in enumerate(((0.12, 0.09, 0.16, 0.07), (0.2, 0.06, 0.17), (0.3, 0.14))):
                x = -0.25
                for k, w in enumerate(row):
                    c = (0x4aa3d8, 0xd8a13a, 0x57b56a, 0xb5679a)[(j + k) % 4]
                    bx(w - 0.006, 0.026, 0.002, x + w / 2, 0.285 - j * 0.034, 0.021, mat(f"studio_clip_{c:x}", c, emit=0.7), cut=0)
                    x += w
            bx(0.003, 0.11, 0.003, 0.04, 0.25, 0.024, mat("studio_head", 0xff5040, emit=1), cut=0)
    with on_desk(-1.42, 11.95):
        bx(0.42, 0.016, 0.13, 0, 0.009, 0, gear, 0.004, cut=0)
    for x, z in ((-1.5, 10.98), (-1.48, 11.62)):
        with on_desk(x, z):
            put(grid("DECOR", "mouse", 12, 5, lambda i, j: P(0.032 * math.cos(i * math.tau) * math.cos(j * 1.57), 0.034 * math.sin(j * 1.57), 0.052 * math.sin(i * math.tau) * math.cos(j * 1.57)), gear))
    with on_desk(-1.5, 11.28):
        bx(0.075, 0.009, 0.15, 0, 0.006, 0, gear, 0.003, cut=0)
    with on_desk(-1.2, 12.88, 0.25):  # колонка с горящими кольцами
        bx(0.2, 0.36, 0.2, 0, 0.18, 0, gear, 0.02, cut=0)
        for y, q in ((0.25, 0.06), (0.11, 0.07)):
            disc(0, y, 0.101, q * 0.72, 0.004, C.dark, 16)
            ring(0, y, 0.106, q, 0.007, glow_ring)
    with r.E.on(10.12, 0.75, 0.0):  # большой телевизор прислонён к стене
        with place(0, 0.34, 0.03):
            tv(0.62, 0.56)
    with r.E.on(11.75, 1.52):  # полка с техникой, под ней лента света
        bx(2.3, 0.03, 0.26, 0, 0, 0.13, C.white, 0.004)
        bx(0.9, 0.02, 0.05, 0.5, -0.03, 0.2, glow_white, cut=0)
        for x, w, big in ((-0.95, 1.25, 1), (-0.62, 1.1, 0), (-0.25, 1.5, 1), (0.55, 1.2, 0), (0.9, 1.35, 1)):
            with place(x, 0.016, 0.1, 0.5 * math.sin(x * 9)):
                camera(bool(big))
                if big:
                    bx(0.05, 0.08, 0.13, 0, 0.16, -0.01, gear, 0.01, cut=0)
        boxes(0.15, 0.13, [(0.22, 0.14, 0.18, 0x3a3d45, 0)], 0.016)
        cyl(0.34, 0.12, 0.016, 0.16, 0.035, C.steel, sides=12)
    with r.E.on(12.35, 1.38, 0.04):  # наушники на крючке
        pipe([(0.075 * math.cos(a), 0.09 * math.sin(a), 0) for a in (math.pi * k / 9 for k in range(10))], 0.009, gear, 5)
        for s in (-1, 1):
            disc(s * 0.078 - 0.014, -0.02, 0, 0.036, 0.028, gear, 12, axis="x")
    with r.E.on(13.2, 1.5, 0.05):
        garment(mat("studio_purple", 0x7a35b5), 0.62, 0.3, 0.07, sleeves=False)
    for z in (10.0, 11.0, 13.3):  # тёплые споты под потолком
        with r.E.on(z, 2.12):
            cyl(0, 0.07, -0.05, 0.05, 0.03, C.steel, 0.042, 10)
            bulb((0, -0.06, 0.07), 0.026, glow_warm)
        light("AREA", "studio_warm", P(*r.E.xyz(z, 2.02, 0.12)), 3.5, 0xffb878, P(*r.E.xyz(z, 0.9, 0.05)), size=0.12)
    with r.at(-1.95, 11.45, math.pi / 2):
        seat("office", office)

    # дальний левый угол — клавиши
    with r.at(-1.5, 13.62, math.pi):
        for s in (-1, 1):
            pipe([(s * 0.36, 0.01, 0.14), (-s * 0.36, 0.7, 0.0)], 0.014, gear, 5)
        bx(1.06, 0.07, 0.28, 0, 0.74, 0, gear, 0.01)
        bx(0.98, 0.014, 0.14, 0, 0.779, 0.06, C.white, cut=0)
        for k in range(28):
            if k % 7 not in (2, 6):
                bx(0.017, 0.016, 0.085, -0.455 + k * 0.035, 0.79, 0.032, gear, cut=0)
        solid(1.06, 0.34)

    # справа — белый стол на козлах с камерами
    with r.at(X0 + 0.36, 10.8, math.pi / 2):
        bx(2.1, 0.03, 0.7, 0, 0.735, 0, desk_top, 0.006)
        for x in (-0.78, 0.78):
            for s in (-1, 1):
                pipe([(x - 0.12, 0.0, s * 0.27), (x, 0.7, s * 0.16), (x + 0.12, 0.0, s * 0.27)], 0.016, C.steel, 5)
            pipe([(x, 0.7, -0.24), (x, 0.7, 0.24)], 0.016, C.steel, 5)
        solid(2.1, 0.72)
    on_table = lambda x, z, yaw=0.0: r.at(x, z, math.pi / 2 + yaw, 0.752)
    with on_table(-4.0, 11.35, -0.2):
        laptop("desktop")
    for x, z in ((-4.05, 10.05), (-3.78, 11.72)):
        with on_table(x, z):
            for k, (c, q) in enumerate(((0x2b2d32, 0), (0xb9b4a8, 0.09))):
                cyl(0.02 + q, 0.05 * k, 0, 0.09 - 0.02 * k, 0.034, mat(f"studio_can_{c:x}", c), sides=12)
    with on_table(-4.02, 10.72):  # стабилизатор для съёмки
        for s in (-1, 1):
            pipe([(s * 0.1, 0.0, 0), (s * 0.1, 0.22, 0)], 0.013, C.steel, 6)
        pipe([(-0.1, 0.22, 0), (0.1, 0.22, 0), (0.1, 0.34, 0.02), (0, 0.36, 0.05)], 0.012, gear, 6)
        bx(0.12, 0.07, 0.05, 0, 0.29, 0.06, gear, 0.008, cut=0)
    with on_table(-4.08, 11.78):  # кольцевая лампа
        cyl(0, 0, 0, 0.36, 0.008, C.white, sides=6)
        put(tube("DECOR", "ring", [P(0, 0.34, 0.06), P(0, 0.4, 0.06)], 0.11, 20, C.white))
        put(tube("DECOR", "ring", [P(0, 0.334, 0.06), P(0, 0.34, 0.06)], 0.1, 20, glow_white))
    light("AREA", "studio_table", P(-3.7, r.y + 1.35, 10.8), 11, 0xeaf1ff, P(-3.85, r.y + 0.75, 10.8), size=0.5)
    pipe([(-3.75, r.y + 0.756, 10.05), (-3.66, r.y + 0.756, 10.2), (-3.8, r.y + 0.756, 10.32), (-3.95, r.y + 0.756, 10.25), (-3.98, r.y + 0.756, 10.4)], 0.004, C.white, 4)
    # инструменты на стене
    with r.W.on(11.1, 1.5):
        with place(0, 0, 0.012, 0):
            balalaika()
    with r.W.on(10.62, 1.52, 0.012):
        lute(0.135, 0xc77a35, 0.3)
    with r.W.on(10.2, 1.5, 0.012):
        lute(0.1, 0x9a4f2b, 0.24, True)
    with r.W.on(9.85, 1.32, 0.012):  # тарелка от барабанов
        put(tube("DECOR", "cymbal", [P(0, 0, 0), P(0, 0, 0.03)], lambda t: 0.17 - 0.12 * t, 24, mat("studio_cymbal", 0xb59a55)))
    with r.W.on(10.85, 2.02, 0.03):  # бубны
        ring(0, 0, 0, 0.085, 0.012, C.steel)
    with r.W.on(9.86, 1.72, 0.03):
        ring(0, 0, 0, 0.09, 0.014, C.red)
    # плакат: ночной город под лиловым закатом
    with r.W.on(11.73, 1.52, 0.004):
        for k, c in enumerate((0x2b2a55, 0x3a3470, 0x5b3f86, 0x7d4a8c, 0xa8597f, 0xc9706a)):
            bx(0.62, 0.111, 0.006, 0, -0.36 + 0.055 + k * 0.11 + 0.06, 0.004, mat(f"studio_sky_{c:x}", c), cut=0)
        g = random.Random(8)
        for k in range(15):
            h, x = g.uniform(0.14, 0.46), -0.29 + k * 0.0415
            bx(0.04, h, 0.004, x, -0.3 + h / 2, 0.009, mat("studio_city", 0x171a33), cut=0)
            for _ in range(5):
                bx(0.007, 0.01, 0.002, x + g.uniform(-0.013, 0.013), -0.3 + g.uniform(0.04, h - 0.02), 0.012, mat("studio_window", 0xffc766, emit=1.1), cut=0)
    with r.W.on(12.5):
        cabinet(0.86, 1.72, 0.5, mat("studio_wardrobe", 0xd2a878), 2, C.steel)
    # софтбокс на стойке
    with r.at(-3.5, 13.12, 2.5):
        tripod(1.78)
        with place(0, 1.78, 0):
            bx(0.1, 0.1, 0.12, 0, 0, -0.08, gear, 0.01, cut=0)
            put(recalc(add("DECOR", "softbox", [P(x * w, y * w, z) for w, z in ((0.07, -0.03), (0.27, 0.2)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(0, 1, 2, 3), (7, 6, 5, 4)] + [(k, k + 4, (k + 1) % 4 + 4, (k + 1) % 4) for k in range(4)], gear)))
            bx(0.51, 0.51, 0.008, 0, 0, 0.206, mat("studio_soft", 0xfffaf0, emit=1.5), cut=0)
        solid(0.4, 0.4)
    # кресло
    leather = mat("studio_leather", 0x2b201c)
    with r.at(-3.72, 13.68, 2.45):
        bx(0.5, 0.17, 0.5, 0, 0.36, 0.04, leather, 0.05)
        bx(0.52, 0.72, 0.17, 0, 0.72, -0.24, leather, 0.06)
        for s in (-1, 1):
            bx(0.13, 0.42, 0.56, s * 0.31, 0.4, 0.02, leather, 0.05)
        cyl(0, 0, 0.04, 0.28, 0.035, C.dark, sides=8)
        disc_y(0, 0.0, 0, 0.27, 0.045, C.dark, 14)
        solid(0.76, 0.66)
    # микрофон на стойке перед зелёным экраном
    with r.at(-2.3, 13.0, math.pi):
        cyl(0, 0, 0, 0.02, 0.13, gear, sides=16)
        cyl(0, 0, 0.02, 1.36, 0.009, C.steel, sides=7)
        ring(0, 1.43, 0, 0.075, 0.006, gear)
        cyl(0, 0, 1.36, 1.43, 0.024, C.steel, sides=12)
        cyl(0, 0, 1.43, 1.51, 0.026, C.chrome, 0.022, 12)
        solid(0.28, 0.28)
    # хромированная труба под потолком и гроздь спотов
    y = r.y + 2.13
    pipe([(-3.2, r.y + V.h - 0.01, 9.9), (-3.2, y, 9.9), (-3.2, y, 12.3), (X0 + 0.03, y, 12.3)], 0.02, C.chrome, 7)
    for k in range(6):
        with place(-3.2, y, 10.2 + k * 0.32):
            ring(0, 0, 0, 0.032, 0.003, C.chrome, 10)
    with place(-2.45, r.y + V.h, 11.9):
        cyl(0, 0, -0.03, 0, 0.06, C.chrome, sides=14)
        for k in range(3):
            a = math.tau * k / 3
            pipe([(0, -0.03, 0), (0.09 * math.cos(a), -0.1, 0.09 * math.sin(a))], 0.016, C.chrome, 6)
            bulb((0.1 * math.cos(a), -0.115, 0.1 * math.sin(a)), 0.024, glow_white)
    light("AREA", "studio_top", P(-2.45, r.y + V.h - 0.16, 11.9), 36, 0xfff4e6, P(-2.45, r.y, 11.9), size=0.4)
    # меховая штора у двери
    fur = mat("studio_fur", 0x2c211c)
    put(grid("DECOR", "fur", 18, 10, lambda i, j: P(-3.32 + 0.24 * i, r.y + 0.06 + 2.02 * j, Z0 + 0.075 + 0.035 * math.sin(i * 19) + 0.008 * math.sin(i * 90 + j * 70)), fur))
    return r
