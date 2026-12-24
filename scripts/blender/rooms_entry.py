"""
Входной тамбур между двором и коридором. Запуск: npm run rooms:build -- entry (--quick, --check). Фото 10, 11, 17.
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rooms_kit import *  # noqa: E402,F403

white = surf("wall_white", 0xf4f3ef, "PAINT")
brick = surf("brick_white", 0xf0efeb, "BRICK")
ceil = surf("ceil_white", 0xf5f4f0, "PAINT")
marble = surf("marble", 0xe4e2de, "MARBLE")
VIEW = ("entry", "yard", "corridor")
R = Room("Тамбур", -8.55, -6.85, 8.75, 11.45, 0.0, 3.05, VIEW)
IN = (9.35, 10.75)  # как WOOD_DOOR в build_corridor.py
OUT_ = (9.3, 10.7)
frosted = mat("pane_frosted", 0x9fb0b2)
R.E.holes.append((*IN, 0, 2.12))
opening(R.E, *IN, 2.12, -6.55, white, marble)
opening(R.W, *OUT_, 2.42, -8.9, white, marble)
R.finish(marble, ceil, [(3.05, brick)])


def glazed(flip):
    """Створка в коридор: внизу филёнка, выше шесть матовых стёкол, верх скруглён."""
    def build(w, h):
        g = [(w * (0.31 + 0.38 * a), h * y, w * 0.32, h * hh) for a in (0, 1) for y, hh in ((0.42, 0.15), (0.6, 0.17), (0.79, 0.17))]
        panel_door(w, h, door_wood, rows=((0.05, 0.29, 1),), glass=[(*q, frosted) for q in g])
        for s in (-1, 1):  # дуга верхней обвязки
            for k in range(12):
                x = 0.12 + (w - 0.24) * (k + 0.5) / 12
                drop = 0.09 * ((x - (w if flip else 0)) / w) ** 2 if flip else 0.09 * (1 - x / w) ** 2
                bx((w - 0.24) / 12, 0.03 + drop, 0.012, x, h * 0.885 - drop / 2, s * 0.031, door_wood, cut=0)
    return build


frame(R.E, *IN, 2.12, door_wood, 0.09, 0.035)
door("corridor_a", (-6.9, IN[0] + 0.01), (-6.9, sum(IN) / 2), 2.1, 6, glazed(False), opened=False, pair="corridor")
door("corridor_b", (-6.9, IN[1] - 0.01), (-6.9, sum(IN) / 2), 2.1, -96, glazed(True), pair="corridor")
WALK["doors"][-2]["open"] = WALK["doors"][-2]["shut"] + math.radians(96)

# ---------- входные двери ----------
red_d, amber = mat("wood_door_red", 0x5a2418, 0.6), mat("amber_lit", 0xe8a21c, emit=0.8)
wood_kinds.add("wood_door_red")


def entrance(w, h):
    panel_door(w, h, red_d, mat("wood_door_deep", 0x42180f), rows=tuple((0.05 + 0.186 * k, 0.05 + 0.186 * k + 0.17, 2) for k in range(5)), d=0.05)
    with place(w / 2, 1.62, 0.036):
        art("paper", 0.18)


xd = -8.72
door("entry_a", (xd, OUT_[1] - 0.01), (xd, sum(OUT_) / 2), 2.08, 105, entrance, pair="entry")
door("entry_b", (xd, OUT_[0] + 0.01), (xd, sum(OUT_) / 2), 2.08, 0.01, entrance, opened=False, pair="entry")
WALK["doors"][-1]["open"] = WALK["doors"][-1]["shut"] - math.radians(105)
with place(xd, 0, sum(OUT_) / 2, math.pi / 2):  # фрамуга с янтарными стёклами
    bx(1.4, 0.06, 0.07, 0, 2.12, 0, red_d, cut=0)
    bx(1.4, 0.05, 0.07, 0, 2.395, 0, red_d, cut=0)
    for x in (-0.68, -0.23, 0.23, 0.68):
        bx(0.05, 0.24, 0.07, x, 2.26, 0, red_d, cut=0)
    for x in (-0.455, 0, 0.455):
        bx(0.4, 0.22, 0.012, x, 2.26, 0, amber, cut=0)

# ---------- обстановка ----------
with R.N.on(-7.75, 1.68):
    whiteboard(1.5, 0.95)
    for n, x, y, w in (("schedule", -0.52, 0.2, 0.26), ("notice", -0.5, -0.2, 0.22), ("poster", -0.18, -0.12, 0.24), ("calendar", 0.13, -0.05, 0.28), ("moldova", 0.52, -0.02, 0.36)):
        with place(x, y, 0.0245):
            art(n, w)
with place(-7.72, 0, 9.18):  # сложенные столы
    for k in range(4):
        bx(1.2, 0.03, 0.62, 0.01 * k, 0.64 + k * 0.052, 0, C.orange, 0.004, cut=0.4)
        for a in (-1, 1):
            for b in (-1, 1):
                bx(0.035, 0.62, 0.035, a * (0.5 - k * 0.045), 0.31, b * (0.26 - k * 0.04), C.black, cut=0)
    solid(1.24, 0.66)
pot(-7.02, 9.02, 0.14, 0.3, mat("pot_dark", 0x2a2624))
leafy(-7.02, 0.3, 9.02, 0.42, 1.0, n=20, long=0.24, wide=0.035, stems=7, seed=5, droop=0.7)
with place(-7.02, 0, 9.02):
    solid(0.36, 0.36)
with R.W.on(8.98):
    radiator(0.42, 0.62, ribs=6)
silver = mat("mirror_glass", 0xa9b6bb)
with R.S.on(-7.7):  # волнистое зеркало из двух частей
    n = 24
    wave = lambda t: 0.055 * math.sin(t * 2 * math.pi * 1.25)
    for s in (-1, 1):
        rim = [(s * 0.02 + wave(k / n), 0.35 + 1.6 * k / n) for k in range(n + 1)]
        outer = [(s * 0.38 + s * 0.05 * math.sin(k / n * math.pi * 3), 0.35 + 1.6 * k / n) for k in range(n + 1)]
        for k in range(n):
            flat([(*rim[k], 0.02), (*outer[k], 0.02), (*outer[k + 1], 0.02), (*rim[k + 1], 0.02)], silver, (0, 1, 3))
        pipe([(x, y, 0.016) for x, y in rim + outer[::-1]], 0.012, C.black, 4, True)
bx(1.0, 0.014, 1.25, -8.0, 0.008, 10.02, mat("mat_dark", 0x241d1b), 0.004, cut=0.3)
bx(0.6, 0.012, 0.9, -7.25, 0.007, 10.02, mat("mat_beige", 0x9a8a70), 0.004, cut=0.3)
panel(R, -7.7, 9.55, 26, 0.5)
panel(R, -7.7, 10.75, 26, 0.5)
switch(R.E, 11.1, "Тамбур")
finish("entry", 1024, 1.0)
