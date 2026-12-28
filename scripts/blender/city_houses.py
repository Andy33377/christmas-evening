"""
Дома для города по карте: шесть домов и секция пятиэтажки с отделкой, снегом, гирляндами и запечённым светом.
Приложение ставит их вместо простых коробок рядом с игроком (src/components/city-houses.ts).
Запуск: BLENDER_PYTHON scripts/blender/city_houses.py, затем npx tsx scripts/blender/compress.mts rooms_city.
Дома стоят в ряд через 40 м, фасадом к +z: приложение различает их по x.
"""
import math, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from street_kit import *  # noqa: E402,F403

wall = [surf("house_a", 0xd9cdb4, "BARK"), surf("house_b", 0x9fb0a6, "BARK"), surf("house_c", 0xc9a27a, "BARK"),
        surf("house_d", 0xb06a45, "BRICK"), surf("house_e", 0xe9e6de, "BARK"), surf("house_f", 0xd9b56a, "PAINT")]
roofs = [surf("roof_slate", 0x5a5d63, "PAINT"), surf("roof_old", 0x6b2f2a, "PAINT"), surf("roof_green", 0x2f4a3f, "PAINT")]
plinth = mat("house_plinth", 0x5f5a55)
door_m, door_in, warm = mat("home_door", 0x4a2c20), mat("home_door_in", 0x5c3929), mat("window_warm", 0xffb068, emit=0.8)
green, frame_dark = mat("shutter_green", 0x3f5f4c), mat("window_frame", 0x2a2422)

#        w,    d,   стены, скат, стена, крыша, окон, ставни,  рама,       этажей
TYPES = [(9.0, 7.5, 3.0, 2.3, 0, 0, 2, green, None, 1),
         (10.5, 8.0, 3.2, 2.6, 1, 1, 3, C.white, None, 1),
         (8.0, 7.0, 2.9, 2.2, 2, 0, 2, None, frame_dark, 1),
         (11.0, 8.5, 5.6, 2.4, 3, 1, 3, None, frame_dark, 2),
         (9.5, 9.0, 3.1, 2.8, 4, 2, 2, mat("shutter_blue", 0x2b4a6a), None, 1),
         (12.0, 9.0, 5.8, 2.2, 5, 0, 4, None, None, 2)]


def windows(width, count, y, seed, frame_m, shutters, lamps, door=False, sill=True):
    """Ряд окон на стене z = 0 (местные оси), лицом к +z."""
    slots = count + (1 if door else 0)
    step_ = width / slots
    for k in range(slots):
        u = -width / 2 + step_ * (k + 0.5)
        if door and k == slots // 2:
            continue
        on = (seed * 7 + k * 3) % 5 > 1
        ww = min(1.35, step_ - 0.9)
        if ww < 0.8:
            continue
        with place(u, y, 0):
            lit_window(ww, 1.3, on, frame_m, 2, rows=1)
            if sill:
                bx(ww + 0.24, 0.07, 0.14, 0, -0.04, 0.06, lump, 0.02, cut=0)  # снег на подоконнике
            if shutters:
                for s in (-1, 1):
                    bx(0.36, 1.36, 0.035, s * (ww / 2 + 0.23), 0.66, 0.02, shutters, cut=0.7)
            if on and lamps:
                light("AREA", "home_window", STACK[-1] @ P(0, 0.7, 0.25), 12, 0xffb468, STACK[-1] @ P(0, -0.4, 4), size=1.0)


for i, (w, d, h, rise, wm, rm, count, shutters, frame_m, floors) in enumerate(TYPES):
    cx = i * 40.0
    # начало координат — середина дома на земле
    with place(cx, 0, 0):
        walls(-w / 2, w / 2, -d / 2, d / 2, 0, h, wall[wm], FAR, plinth, 0.45)
        hip_roof(-w / 2, w / 2, -d / 2, d / 2, h, rise, roofs[rm], 0.5, 1.0, 0.12, gutter=C.white if i % 2 else None, seed=i + 1, far=FAR)
        chimney(w * 0.2, h + rise * 0.55, -d * 0.1, 1.2, False)
        if floors == 2:
            for y in (2.85, 0):
                bx(w + 0.1, 0.12, d + 0.1, 0, 2.75, 0, C.white, cut=0.8) if y else None
        for f in range(floors):
            y = 0.95 + f * 2.75
            with place(0, y, d / 2):
                windows(w, count, 0, i + f, frame_m, shutters, True, door=f == 0)
            with place(0, y, -d / 2, math.pi):
                windows(w, max(1, count - 1), 0, i + f + 2, frame_m, shutters, False)
            for side in (-1, 1):
                with place(side * w / 2, y, 0, side * math.pi / 2):
                    windows(d, 2, 0, i + f + side, frame_m, None, False)
        # крыльцо: дверь с венком, козырёк со снегом, фонарь
        with place(0, 0, d / 2):
            bx(1.05, 2.15, 0.09, 0, 1.25, 0.04, door_m, 0.01, cut=0.7)
            for a_ in (-1, 1):
                bx(0.32, 0.75, 0.02, a_ * 0.22, 0.75, 0.09, door_in, cut=0)
            bx(0.6, 0.5, 0.02, 0, 1.8, 0.09, warm, cut=0)
            bx(1.6, 0.2, 1.0, 0, 0.1, 0.55, C.grey, 0.01, cut=0.7)
            sheet_up(5, 3, lambda u, v: (-0.95 + 1.9 * u, 2.62 - 0.22 * v + 0.12 * math.sin(u * math.pi) ** 0.5, 0.02 + 1.05 * v))
            bx(1.86, 0.05, 1.06, 0, 2.5, 0.53, roofs[rm], cut=0.6)
            for a_ in (-1, 1):
                bx(0.07, 2.3, 0.07, a_ * 0.86, 1.33, 0.98, C.white, cut=0.7)
            for k in range(18):
                a_ = 2 * math.pi * k / 18
                bx(0.08, 0.06, 0.05, 0.17 * math.cos(a_), 1.45 + 0.17 * math.sin(a_), 0.12, mat("fir_284c33", 0x284c33), yaw=a_, cut=0)
            bulb((0, 1.28, 0.16), 0.035, C.red)
            bulb((0.62, 2.1, 0.12), 0.07, lamp_lit)
            light("POINT", "home_lamp", STACK[-1] @ P(0.5, 2.05, 0.6), 26, 0xffc27a, shadow_soft_size=0.1)
        lights_along([(-w / 2 - 0.5, h - 0.05, d / 2 + 0.52), (w / 2 + 0.5, h - 0.05, d / 2 + 0.52)], 3.5, 0.1)
        # сугробы у стен и ёлочка у угла
        for k, (x, z) in enumerate(((-w / 2, d / 2), (w / 2, d / 2), (-w / 2, -d / 2), (w / 2, -d / 2), (w * 0.25, -d / 2))):
            drift(x, z, 0.9, 0.3, 0, seed=i * 5 + k)
    spruce(cx + (w / 2 - 0.3) * (1 if i % 2 else -1), d / 2 + 1.0, 2.6 + (i % 3) * 0.5, 0.85, 0, 90 + i, lights=i % 3 != 2, snow=0.7, dense=0.55)

# секция пятиэтажки: приложение повторяет её по длине дома. Стоит седьмой в ряду
panel = surf("house_panel", 0xbdb8ae, "BARK")
slab = mat("slab", 0x8d8a84)
W_, D_, H_ = 12.0, 12.0, 15.0
with place(6 * 40.0, 0, 0):
    walls(-W_ / 2, W_ / 2, -D_ / 2, D_ / 2, 0, H_, panel, FAR, plinth, 0.6)
    bx(W_ + 0.1, 0.5, D_ + 0.1, 0, H_ + 0.25, 0, slab, cut=0.8)
    bx(W_ - 0.2, 0.14, D_ - 0.2, 0, H_ + 0.56, 0, lump, 0.04, cut=0)  # снег на крыше
    bx(1.4, 1.2, 1.4, 2.5, H_ + 1.2, -1.0, slab, cut=0.7)
    for f in range(5):
        y = 0.95 + f * 2.9
        bx(W_ + 0.04, 0.06, D_ + 0.04, 0, f * 2.9 + 2.9, 0, slab, cut=0.8)
        for face, turn_ in ((1, 0.0), (-1, math.pi)):
            with place(0, y, face * D_ / 2, turn_):
                windows(W_, 4, 0, f * 2 + face, None if f % 2 else frame_dark, None, face > 0 and f < 3, door=face > 0 and f == 0, sill=False)
                if f:  # балконы через окно: плита, ограждение, снег
                    for u in (-4.5, 4.5):
                        bx(2.0, 0.12, 0.8, u, -0.18, 0.4, slab, cut=0.8)
                        bx(2.0, 0.8, 0.05, u, 0.28, 0.78, slab if (f + int(u > 0)) % 2 else C.white, cut=0.7)
                        bx(2.04, 0.07, 0.12, u, 0.71, 0.78, C.white, cut=0)
        for side in (-1, 1):
            with place(side * W_ / 2, y, 0, side * math.pi / 2):
                windows(D_, 2, 0, f + side, None, None, False, sill=False)
    with place(0, 0, D_ / 2):  # подъезд
        bx(1.5, 2.3, 0.1, 0, 1.25, 0.05, door_m, 0.01, cut=0.7)
        bx(2.6, 0.14, 1.3, 0, 2.6, 0.65, slab, cut=0.7)
        bx(2.5, 0.1, 1.2, 0, 2.72, 0.65, lump, 0.04, cut=0)
        bulb((0, 2.42, 0.6), 0.09, lamp_lit)
        light("POINT", "home_lamp", STACK[-1] @ P(0, 2.35, 0.8), 40, 0xffc27a, shadow_soft_size=0.1)

# машины для дорог города: после домов, в том же ряду через 40 м, передом к +x
for i, (color, kind) in enumerate(((0x8c9298, "sedan"), (0x6d2326, "hatch"), (0x2b3a55, "suv"), (0xd9d6cc, "van"), (0x23272b, "sedan"))):
    with place((7 + i) * 40.0, 0, 0):
        car(color, kind, 0.55, True)

zone(-10, 460, -10, 10, 0, 16.0)
light("SUN", "dusk", P(-20, 30, 20), 0.7, 0x9db8e8, P(220, 0, 0), angle=0.6)
finish("city", 2048, 1.28, world=(0.115, 0.15, 0.235), rays=0.8, tints=TINTS)
