"""
Модель зала для приложения. Запуск: npm run venue:build (нужен Blender 5.x или pip-пакет bpy).

Расстановка (столы, стулья, сцена, колонны) — из assets/venue/venue-layout.json, то есть из src/lib/hall-layout.ts.
Вид зала, сцены и оформления — по фотографии организатора (21.12.2026); размеры по ней оценены, не измерены.
Боковые и ближняя стены зала на фото не видны — условные. Здание и двор — по фотографиям с улицы и со двора (22.12.2026);
окрестности — по спутниковому снимку. Зимний кадр рисует winter.py.
Как зал расположен внутри здания, неизвестно, поэтому окон в стенах зала нет. Уточнять в CONFIG.

Результат:
  public/models/venue.glb           запечённый зал + стул для расстановки в приложении (сжимается compress.mts)
  public/hall.webp                  картинка для главного экрана
  assets/venue/venue-preview.webp   общий вид
  assets/venue/venue-facade.webp    здание снаружи
  assets/venue/venue.blend          исходная сцена (в Git не хранится)
"""
import json, math, os, random, sys
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector, geometry

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *  # noqa: E402,F403

WHITE[:] = 0.98, 1.075, 1.21  # отсвет пола желтит потолок и стены, на фотографиях зала они почти нейтральные

OUT = os.path.join(ROOT, "assets", "venue")
NO_PICTURES = "--model" in sys.argv  # только модель, без картинок
L = json.load(open(os.path.join(OUT, "venue-layout.json"), encoding="utf-8"))

CONFIG = {
    "floor": 0xb48a5c, "wall_back": 0x55565e, "wall": 0xebe9e4, "ceiling": 0xf2f1ee, "pillar": 0xf1efeb, "room": 0xd8d2c6,
    "carpet": 0x9c9a97, "carpet_edge": 0x5f5e5f, "tulle": 0xfaf3e6,
    "cloth": 0xf4efe3, "beam": (0.56, 0.3),  # ширина и высота балок над колоннами
    # x от центра сцены, расстояние от задней стены, высота (м)
    "trees": [(-2.05, 1.25, 1.65), (1.85, 1.2, 2.3), (2.95, 1.35, 1.25)],
    "building": {"w": 17.8, "l": 25.0, "front": 8.6, "eaves": 3.5, "rise": 4.1},
}
rng = random.Random(26122026)

# ---------- помещение ----------
W, D, H = L["hall"]["w"], L["hall"]["d"], L["hall"]["h"]
w2, d2 = W / 2, D / 2


def floor_material():
    """Дубовые доски идут к сцене. В модель пол попадает как карта света, доски рисует приложение: вблизи они чёткие."""
    return image_material("floor", ("public", "models", "wood.webp"), CONFIG["floor"], (1.2, 2.4))[0]


floor = plane("FLOOR", "floor", [P(-w2, 0, d2), P(w2, 0, d2), P(w2, 0, -d2), P(-w2, 0, -d2)], floor_material())
uv = floor.data.uv_layers.new(name="bake")
for i, c in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
    uv.data[i].uv = c

wall_m, ceil_m = mat("wall", CONFIG["wall"]), mat("ceiling", CONFIG["ceiling"])
black, white = mat("black", 0x17181a), mat("white", 0xf3f1ec)
DOOR, PASSAGE = L["corridor"]["door"], (4.62, 5.4)
# Снаружи стены не видны камере: в кадре «общий вид» ближняя стена не загораживает зал
for m in (wall_m, mat("wall_back", CONFIG["wall_back"])):
    nt = m.node_tree
    geo, lp, tr, mix, mul = (nt.nodes.new(f"ShaderNode{k}") for k in ("NewGeometry", "LightPath", "BsdfTransparent", "MixShader", "Math"))
    mul.operation = "MULTIPLY"
    nt.links.new(geo.outputs["Backfacing"], mul.inputs[0])
    nt.links.new(lp.outputs["Is Camera Ray"], mul.inputs[1])
    nt.links.new(mul.outputs[0], mix.inputs[0])
    nt.links.new(nt.nodes["Principled BSDF"].outputs[0], mix.inputs[1])
    nt.links.new(tr.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], nt.nodes["Material Output"].inputs[0])
room = [  # стены смотрят внутрь
    # за сценой проём серой двери в проходную братской
    holed_wall("WALLS", "wall_back", lambda u, y: P(u, y, -d2), (-w2, w2, 0, H), [(4.19, 5.05, L["stage"]["h"], L["stage"]["h"] + 2.02)], MATS["wall_back"], P(0, 1, 0)),
    # в задней стене проёмы: двустворчатая дверь в коридор и проход между пультом и комнатой матери и ребёнка
    holed_wall("WALLS", "wall_front", lambda u, y: P(u, y, d2), (-w2, w2, 0, H), [(DOOR["x"] - DOOR["w"] / 2, DOOR["x"] + DOOR["w"] / 2, 0, DOOR["h"]), (*PASSAGE, 0, 2.06)], wall_m, P(0, 1, 0)),
]


def windowed_wall(side, centers, panes_of):
    """Боковая стена с арочными окнами в глубоких нишах. side = -1 — левая (окна во двор), 1 — правая.
    Слева окна те же, что снаружи: фасад стоит за сценой, поэтому с улицы они справа, а из зала слева."""
    x, depth, sill, wh, r = side * w2, 0.2, 0.9, 1.95, 0.85
    ring_n, spring = 16, sill + wh - r
    frame_i = mat("window_frame_in", 0x6b3a22)
    walls, reveals, panes = [], [], [[] for _ in panes_of]
    out = x + side * depth
    quad = lambda y0, z0, y1, z1: walls.append([P(x, y0, z0), P(x, y0, z1), P(x, y1, z1), P(x, y1, z0)])
    # простенок с точками на высоте подоконника и начала арки: вся стена — одна поверхность, без швов в запечённом свете
    levels = (0, sill, spring, H)
    post = lambda z0, z1: walls.append([P(x, y, z0) for y in levels] + [P(x, y, z1) for y in levels[::-1]])
    edge = -d2
    for zc in centers:
        post(edge, zc - r)
        quad(0, zc - r, sill, zc + r)
        arch = [(zc - r * math.cos(math.pi * k / ring_n), spring + r * math.sin(math.pi * k / ring_n)) for k in range(ring_n + 1)]
        for (za, ya), (zb, yb) in zip(arch, arch[1:]):
            walls.append([P(x, ya, za), P(x, yb, zb), P(x, H, zb), P(x, H, za)])
        rim = [(zc - r, sill)] + arch + [(zc + r, sill)]
        for (za, ya), (zb, yb) in zip(rim, rim[1:] + rim[:1]):
            reveals.append(([P(x, ya, za), P(x, yb, zb), P(out, yb, zb), P(out, ya, za)], P(x + side * depth / 2, sill + 0.95, zc)))
        if len(panes) == 1:
            panes[0].append([P(out, y, z) for z, y in rim])
        else:  # вверху тёмное стекло, внизу матовое
            panes[0].append([P(out, y, z) for z, y in arch])
            panes[1].append([P(out, y, z) for z, y in (rim[0], rim[1], rim[-2], rim[-1])])
        xf = out - side * 0.03
        room.append(tube("WINDOWS", "frame_in", [P(xf, y, z) for z, y in rim], 0.035, 4, frame_i, closed=True))
        for k in (-1, 0, 1):
            dz = k * r / 2
            room.append(tube("WINDOWS", "bar_in", [P(xf, sill, zc + dz), P(xf, spring + math.sqrt(r * r - dz * dz), zc + dz)], 0.018, 4, frame_i))
        room.append(tube("WINDOWS", "bar_in", [P(xf, spring, zc - r), P(xf, spring, zc + r)], 0.024, 4, frame_i))
        edge = zc + r
    post(edge, d2)

    def facing(name, polys, m, target=None):
        v, f = [], []
        for n_, q in enumerate(polys):
            q, to = q if target else (q, None)
            nrm = geometry.normal(q)
            want = (to - sum(q, Vector()) / len(q)) if to else Vector((-side, 0, 0))
            if nrm.dot(want) < 0:
                q = q[::-1]
            f.append(tuple(range(len(v), len(v) + len(q))))
            v += q
        o = add("WALLS", name, v, f, m)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bm.to_mesh(o.data)
        bm.free()
        room.append(o)

    facing("wall_side", walls, wall_m)
    facing("window_reveal", reveals, wall_m, True)
    for polys, m in zip(panes, panes_of):
        facing("window_pane", polys, m)


YARD_Z = [-(CONFIG["building"]["front"] - 4.2 - i * 2.35) for i in range(5)]
windowed_wall(-1, YARD_Z, [mat("window_dusk", 0x31466e, emit=0.55)])
windowed_wall(1, L["windowsRight"], [mat("glass_dark", 0x161b24), mat("glass_frosted", 0x5c6670)])
door_in, trim_m, steel = mat("door_in", 0x70757a), mat("trim", 0x565a5f), mat("steel", 0xa9a79f)
DX, DY = 4.62, L["stage"]["h"]  # серая дверь правее экрана, порог на уровне сцены
shut_annex = []  # створки закрыты, пока приложение не загрузило комнаты за ними
door_at = lambda nm, w, h_, d, x, y, z, m, b=0.01: (room if nm == "door_trim" else shut_annex).append(box("WALLS", nm, w, h_, d, DX + x, DY + y, -d2 + z, m, b))
door_at("door_in", 0.86, 2.02, 0.05, 0, 1.01, 0.03, door_in)
for k_ in (-1, 1):  # наличник
    door_at("door_trim", 0.08, 2.04, 0.075, k_ * 0.475, 1.02, 0.038, trim_m, 0.008)
door_at("door_trim", 1.03, 0.08, 0.075, 0, 2.08, 0.038, trim_m, 0.008)
for y_, h_ in ((0.36, 0.5), (1.0, 0.56), (1.65, 0.54)):  # три филёнки: рамка и вставка
    door_at("door_panel", 0.66, h_, 0.02, 0, y_, 0.058, trim_m, 0.008)
    door_at("door_panel", 0.59, h_ - 0.07, 0.022, 0, y_, 0.062, door_in)
door_at("door_plate", 0.045, 0.2, 0.012, -0.37, 1.0, 0.062, steel, 0.004)
door_at("door_handle", 0.13, 0.02, 0.02, -0.33, 1.03, 0.1, steel, 0.006)

# проход между пультом и комнатой: за ним лестничная площадка
pa, pb = PASSAGE
oak_door, frosted = mat("oak_door", 0x9a5a2c), mat("glass_door", 0x9fb0b2)
door_wood = mat("door_wood", 0x6e3519)
shut_passage = [box("DOORS", "passage_door", pb - pa - 0.01, 2.04, 0.045, (pa + pb) / 2, 1.03, d2 + 0.03, door_wood, 0.006)]
for y_, h_ in ((0.24, 0.3), (0.66, 0.46), (1.02, 0.14), (1.42, 0.58), (1.88, 0.2)):
    for k_ in (-1, 0, 1):
        shut_passage.append(box("DOORS", "passage_panel", 0.18, h_ - 0.05, 0.062, (pa + pb) / 2 + k_ * 0.225, y_, d2 + 0.03, door_wood, 0.01))
shut_passage.append(box("DOORS", "passage_handle", 0.12, 0.02, 0.05, pb - 0.12, 1.02, d2 - 0.01, steel, 0.005))
for a_, b_, top_ in ((*PASSAGE, 2.06), (DOOR["x"] - DOOR["w"] / 2, DOOR["x"] + DOOR["w"] / 2, DOOR["h"])):  # косяки
    for k_, x_ in ((-1, a_), (1, b_)):
        room.append(box("DOORS", "jamb", 0.05, top_ + 0.05, 0.07, x_ + k_ * 0.024, (top_ + 0.05) / 2, d2 - 0.02, door_wood if a_ < 0 else oak_door, 0.006))
    room.append(box("DOORS", "jamb", b_ - a_ + 0.1, 0.05, 0.072, (a_ + b_) / 2, top_ + 0.026, d2 - 0.021, door_wood if a_ < 0 else oak_door, 0.006))
# створки в коридор закрыты; когда коридор загружен, приложение прячет их и показывает открытые
shut = leaf("DOORS", (DOOR["x"] - DOOR["w"] / 2, 0.01, d2 + 0.03), DOOR["w"] / 2 - 0.003, DOOR["h"] - 0.015, 0, door_wood, frosted, 1)
shut += leaf("DOORS", (DOOR["x"] + DOOR["w"] / 2, 0.01, d2 + 0.03), DOOR["w"] / 2 - 0.003, DOOR["h"] - 0.015, 0, door_wood, frosted, -1)
exit_m, exit_t = mat("exit_sign", 0x14402c), mat("exit_text", 0xf1fff4, emit=1.6)
for x_ in (DOOR["x"], (pa + pb) / 2):
    room.append(box("WALLS", "exit_sign", 0.36, 0.14, 0.035, x_, 2.46, d2 - 0.02, exit_m, 0.006))
    t_ = lettering("WALLS", "exit_text", "ВЫХОД", 0.075, exit_t, P(x_, 2.435, d2 - 0.0395), math.pi, SANS)
    if t_:
        room.append(t_)
# телевизор с наклоном к залу и часы над ним
tilt_ = Matrix.Rotation(-0.2, 4, "X")
for nm, w_, h_, d_, off, m in (("back_tv", 1.5, 0.86, 0.045, 0, mat("tv_frame", 0x2c2e31)), ("back_tv_screen", 1.46, 0.8, 0.004, 0.025, mat("tv_screen", 0x0e1114))):
    o = box("WALLS", nm, w_, h_, d_, 0, 0, 0, m, 0.012 if off == 0 else 0)
    o.matrix_world = Matrix.Translation(P(0, 2.28, d2 - 0.3)) @ tilt_ @ Matrix.Translation(P(0, 0, -off))
    room.append(o)
room.append(box("WALLS", "back_tv_arm", 0.09, 0.09, 0.26, 0, 2.3, d2 - 0.14, black, 0.008))
room.append(box("WALLS", "back_tv_arm", 0.42, 0.36, 0.03, 0, 2.3, d2 - 0.016, black, 0.008))
room.append(box("WALLS", "clock", 0.46, 0.17, 0.05, 0.06, 2.98, d2 - 0.026, black, 0.008))
for txt_, x_, size_, m in (("16:30", 0.125, 0.13, mat("clock_digits", 0xfdf6ee, emit=1.8)), ("26", -0.1, 0.06, mat("clock_red", 0xff6a4a, emit=1.8))):
    t_ = lettering("WALLS", "clock_text", txt_, size_, m, P(x_, 2.94, d2 - 0.0525), math.pi, SANS)
    if t_:
        room.append(t_)

# белые рейки вдоль стен: спинки стульев не царапают штукатурку
def rail_wall(a, b, at_, across):
    for y_ in (0.7, 0.84):
        c_, ln = (a + b) / 2, b - a
        room.append(box("WALLS", "wall_rail", 0.03 if across else ln, 0.085, ln if across else 0.03, at_ if across else c_, y_, c_ if across else at_, white, 0.004))
    for q in range(max(2, round((b - a) / 1.1))):
        t_ = a + 0.12 + (b - a - 0.24) * q / max(1, round((b - a) / 1.1) - 1)
        room.append(box("WALLS", "wall_rail_block", 0.018 if across else 0.1, 0.24, 0.1 if across else 0.018, at_ if across else t_, 0.77, t_ if across else at_, white, 0.003))


BACK_RAILS = ((-w2 + 0.2, DOOR["x"] - DOOR["w"] / 2 - 0.12), (DOOR["x"] + DOOR["w"] / 2 + 0.12, 0.6))
rail_wall(-d2 + 0.1, d2 - 0.1, -w2 + 0.016, True)
rail_wall(-d2 + 0.1, L["rooms"][1]["z"] - L["rooms"][1]["d"] / 2 - 0.05, w2 - 0.016, True)
for a_, b_ in BACK_RAILS:
    rail_wall(a_, b_, d2 - 0.016, False)

s_parts = [(-w2, DOOR["x"] - DOOR["w"] / 2 - 0.05), (DOOR["x"] + DOOR["w"] / 2 + 0.05, PASSAGE[0] - 0.05), (PASSAGE[1] + 0.05, w2)]
for name_, w_, d_, x_, z_ in (("n", W, 0.018, 0, -d2 + 0.009), *((f"s{i}", b - a, 0.018, (a + b) / 2, d2 - 0.009) for i, (a, b) in enumerate(s_parts)), ("e", 0.018, D, w2 - 0.009, 0), ("w", 0.018, D, -w2 + 0.009, 0)):
    room.append(box("WALLS", "skirting_" + name_, w_, 0.09, d_, x_, 0.045, z_, white, 0.004))
# Всё, что под потолком, — отдельный объект: приложение показывает его, только когда камера внутри зала
top = [plane("ROOF", "ceiling", [P(-w2, H, -d2), P(w2, H, -d2), P(w2, H, d2), P(-w2, H, d2)], ceil_m)]
inner = []  # колонны и комнаты: при виде сверху приложение срезает их, чтобы они не закрывали столы
pillar_m = mat("pillar", CONFIG["pillar"])
beam_w, beam_h = CONFIG["beam"]
for i, p in enumerate(L["pillars"]):
    inner.append(box("WALLS", f"pillar_{i}", p["w"], H, p["d"], p["x"], H / 2, p["z"], pillar_m, 0.012))
    # внизу два пояса из гладких досок: на соседних гранях они чуть сдвинуты по высоте (фото 27.12.2026)
    for y in (0.66, 0.9):
        for k in (-1, 1):
            inner.append(box("WALLS", "band", p["w"] + 0.07, 0.135, 0.032, p["x"], y, p["z"] + k * (p["d"] / 2 + 0.016), white, 0.005))
            inner.append(box("WALLS", "band", 0.032, 0.135, p["d"] - 0.05, p["x"] + k * (p["w"] / 2 + 0.016), y + 0.035, p["z"], white, 0.005))
    inner.append(box("WALLS", "pillar_skirting", p["w"] + 0.03, 0.1, p["d"] + 0.03, p["x"], 0.05 + (L["stage"]["h"] if p["z"] < 0 else 0), p["z"], mat("pillar_skirting", 0x6c6d6f), 0.004))
    for dy, grow, h_ in ((0.016, 0.07, 0.032), (0.05, 0.03, 0.036)):  # капитель под балкой
        inner.append(box("WALLS", "capital", p["w"] + grow, h_, p["d"] + grow, p["x"], H - beam_h - dy, p["z"], white, 0.004))
for x in sorted({round(p["x"], 3) for p in L["pillars"]}):
    top.append(box("ROOF", "beam", beam_w, beam_h, D, x, H - beam_h / 2, 0, ceil_m, 0.02))
    for s_ in (-1, 1):  # тонкий карниз вдоль балки и люк
        top.append(box("ROOF", "beam_trim", 0.03, 0.05, D - 0.2, x + s_ * (beam_w / 2 + 0.014), H - 0.026, 0, white, 0.006))
        top.append(box("ROOF", "beam_hatch", 0.012, 0.2, 0.13, x + s_ * (beam_w / 2 + 0.006), H - beam_h * 0.55, 1.1, mat("hatch", 0xd8d4ca), 0.003))
    # у сцены балка опирается на серую пилястру, у задней стены — на белый кронштейн
    room.append(box("WALLS", "pilaster", 0.42, H - beam_h - 0.06, 0.16, x, (H - beam_h - 0.06) / 2, -d2 + 0.08, mat("pilaster", 0x4e4f57), 0.008))
    top.append(box("WALLS", "pilaster_cap", 0.5, 0.06, 0.22, x, H - beam_h - 0.03, -d2 + 0.11, white, 0.01))
    prof = [(0, 0), (0.3, 0), (0.3, 0.5), (0.06, 0.72), (0, 0.72)]  # кронштейн сбоку: (от стены, вниз)
    vs_ = [P(x + s_ * 0.18, H - beam_h - b, d2 - a) for s_ in (-1, 1) for a, b in prof]
    top.append(recalc(add("WALLS", "bracket", vs_, [(0, 1, 2, 3, 4), (9, 8, 7, 6, 5)] + [(i, (i + 1) % 5, 5 + (i + 1) % 5, 5 + i) for i in range(5)], pillar_m)))
room_m, sash_m, door_m = mat("room", CONFIG["room"]), mat("sash", 0x4a3a2e), mat("door_room", 0xb59a78)
WT, SILL, LINTEL = 0.1, 1.1, 2.1  # толщина стен; проёмы выше линии разреза (CUT в hall-scene.ts)
room_props, room_lights = [], []
rb = lambda name, w, h, d, x, y, z, m, bev=0.0, yaw=0.0: room_props.append(box("WALLS", name, w, h, d, x, y, z, m, bev, yaw=yaw))


def room_shell(r, windows, door, side_window):
    """Стены комнаты до потолка: окна в зал — (центр по X, ширина), дверь и окно в боковой стене — (центр по Z, ширина)."""
    x0, x1, z0, z1 = r["x"] - r["w"] / 2, r["x"] + r["w"] / 2, r["z"] - r["d"] / 2, r["z"] + r["d"] / 2
    (dc, dw), (sc, sw_) = door, side_window
    holes = [(wc - ww / 2, wc + ww / 2, SILL, LINTEL) for wc, ww in windows]
    # Стены — одна цельная поверхность: у приставленных друг к другу коробок грани в углах совпадают и рябят
    sides = [x0] + ([x1] if x1 < w2 - 0.05 else [])
    xs = sorted({x0, x0 + WT, x1 - WT, x1} | {e for h_ in holes for e in h_[:2]})
    ys, zs = [0, SILL, LINTEL, H], [z0, z0 + WT, dc - dw / 2, dc + dw / 2, sc - sw_ / 2, sc + sw_ / 2, z1]
    mid = lambda q, i: (q[i] + q[i + 1]) / 2

    def solid(i, j, k):
        if not (0 <= i < len(xs) - 1 and 0 <= j < len(ys) - 1 and 0 <= k < len(zs) - 1):
            return False
        x, y, z = mid(xs, i), mid(ys, j), mid(zs, k)
        if z < z0 + WT:
            return not any(a < x < b and lo < y < hi for a, b, lo, hi in holes)
        if x < x0 + WT and abs(z - dc) < dw / 2 and y < LINTEL:
            return False
        if x < x0 + WT and abs(z - sc) < sw_ / 2 and SILL < y < LINTEL:
            return False
        return any(abs(x - q) < WT for q in sides)

    corner, vs, fs = {}, [], []
    at_ = lambda i, j, k: corner.setdefault((i, j, k), len(corner))
    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            for k in range(len(zs) - 1):
                if not solid(i, j, k):
                    continue
                for ax, d_ in ((0, -1), (0, 1), (1, -1), (1, 1), (2, -1), (2, 1)):
                    n_ = [i, j, k]
                    n_[ax] += d_
                    if solid(*n_) or (ax == 1 and n_[1] in (-1, len(ys) - 1)) or (ax == 2 and n_[2] == len(zs) - 1):
                        continue
                    base = [i, j, k]
                    base[ax] += d_ > 0
                    u, v = [q for q in range(3) if q != ax]
                    ring = []
                    for du, dv in ((0, 0), (1, 0), (1, 1), (0, 1)):
                        c = list(base)
                        c[u] += du
                        c[v] += dv
                        ring.append(at_(*c))
                    # обход грани: наружу от стены (ось Y приложения при переводе в Blender меняет знак поворота)
                    fs.append(ring if (d_ > 0) == (ax != 1) else ring[::-1])
    for (i, j, k), n_ in sorted(corner.items(), key=lambda q: q[1]):
        vs.append(P(xs[i], ys[j], zs[k]))
    inner.append(add("WALLS", "room_walls", vs, fs, room_m))
    # наличник двери и рамы окон; саму створку двигает приложение
    for k in (-1, 1):
        inner.append(box("WALLS", "room_trim", 0.03, LINTEL + 0.07, 0.07, x0 - 0.014, (LINTEL + 0.07) / 2, dc + k * (dw / 2 + 0.034), white, 0.006))
    inner.append(box("WALLS", "room_trim", 0.03, 0.07, dw, x0 - 0.014, LINTEL + 0.035, dc, white, 0.006))
    for wc, ww in windows:
        for y in (SILL, LINTEL):
            inner.append(box("WALLS", "sash", ww + 0.1, 0.05, WT + 0.05, wc, y, z0 + WT / 2, white))
        for k in (-1, 1):
            inner.append(box("WALLS", "sash", 0.05, LINTEL - SILL, WT + 0.03, wc + k * ww / 2, (SILL + LINTEL) / 2, z0 + WT / 2, white))
    for y in (SILL, LINTEL):
        inner.append(box("WALLS", "sash", WT + 0.05, 0.05, sw_ + 0.05, x0 + WT / 2, y, sc, white))
    for k in (-1, 0, 1):
        inner.append(box("WALLS", "sash", WT + 0.03, LINTEL - SILL - 0.05, 0.05, x0 + WT / 2, (SILL + LINTEL) / 2, sc + k * sw_ / 2, white))
    room_lights.append((r["x"], r["z"]))
    return x0, x1, z0, z1


import rooms_kit as R  # noqa: E402  мебель и то, что двигается: как в остальных комнатах церкви
for k_ in ("chrome", "paper", "glass"):  # у зала под этими именами свои материалы
    MATS.pop(k_, None)

booth, nursery = sorted(L["rooms"], key=lambda r: r["x"])  # аппаратная ближе к середине, комната матери и ребёнка в углу
# --- аппаратная: длинный белый стол за низкой стенкой (фото 5–7) ---
x0, x1, z0, z1 = booth["x"] - booth["w"] / 2, booth["x"] + booth["w"] / 2, booth["z"] - booth["d"] / 2, d2
BH, grey_wall, inset_m = 1.06, mat("booth_wall", 0x6d6e72), mat("booth_inset", 0xe6e3da)
GATE = (z0 + 0.72, z0 + 1.46)  # калитка в белой боковине, со стороны прохода
room.append(box("WALLS", "booth_front", x1 - x0 - 0.3, BH, WT, (x0 + x1) / 2 + 0.15, BH / 2, z0 + WT / 2, grey_wall))
room.append(box("WALLS", "booth_corner", 0.42, BH, WT, x0 + 0.17, BH / 2, z0 + 0.16, white, 0, yaw=0.72))  # скошенный угол
for za, zb in ((z0 + WT, GATE[0]), (GATE[1], z1)):
    room.append(box("WALLS", "booth_side", 0.05, BH, zb - za, x1 - 0.03, BH / 2, (za + zb) / 2, white))
room.append(box("WALLS", "booth_wing", 0.05, BH - 0.06, z1 - z0 - 0.42, x0 + 0.05, BH / 2 - 0.03, (z0 + 0.36 + z1) / 2, white))
ln = z1 - z0 - 0.5
for k in (0, 1):
    room.append(box("WALLS", "booth_panel", 0.014, 0.8, ln / 2 - 0.08, x0 + 0.018, 0.52, z0 + 0.4 + ln * (0.25 + 0.5 * k), inset_m, 0.006))
room.append(box("WALLS", "booth_cap", x1 - x0 - 0.22, 0.04, 0.24, (x0 + x1) / 2 + 0.13, BH + 0.021, z0 + 0.08, white, 0.008))
room.append(box("WALLS", "booth_cap", 0.5, 0.05, 0.22, x0 + 0.17, BH + 0.027, z0 + 0.17, white, 0.008, yaw=0.72))
dark_m, screen_m = mat("gear", 0x1d1f22), mat("screen", 0x86b8d8, emit=0.55)
carpet_b = flat_to("FLOOR", "booth_carpet", [P(x0 + 0.08, 0.006, z0 + WT), P(x1 - 0.01, 0.006, z0 + WT), P(x1 - 0.01, 0.006, z1 - 0.018), P(x0 + 0.08, 0.006, z1 - 0.018)], mat("booth_carpet", 0x3b2c28), P(2.4, 1, 6.7))
for w_, d_, x_, z_, yaw_ in ((x1 - x0 - 0.3, WT, (x0 + x1) / 2 + 0.15, z0 + WT / 2, 0), (0.42, WT, x0 + 0.17, z0 + 0.16, 0.72), (0.06, GATE[0] - z0, x1 - 0.03, (z0 + GATE[0]) / 2, 0), (0.06, z1 - GATE[1], x1 - 0.03, (z1 + GATE[1]) / 2, 0), (0.06, z1 - z0 - 0.4, x0 + 0.05, (z0 + 0.4 + z1) / 2, 0)):
    R.solid(w_, d_, x_, z_, yaw=yaw_)


def gate(w, h):
    R.bx(w, h - 0.05, 0.04, w / 2, h / 2 + 0.02, 0, R.C.white, 0.004)
    for s_ in (-1, 1):
        R.bx(w - 0.14, h - 0.24, 0.012, w / 2, h / 2 + 0.02, s_ * 0.022, inset_m, 0.005)
    R.bx(0.03, 0.02, 0.09, w - 0.06, h - 0.2, 0, R.C.steel, 0.004, cut=0)
    R.solid(w, 0.08, w / 2, 0)


R.door("booth", (x1 - 0.03, GATE[0] + 0.01), (x1 - 0.03, GATE[1] - 0.01), 1.0, -92, gate, opened=False)

white_top, felt = mat("desk_white", 0xf4f4f2), mat("mixer_cover", 0x202226)
dz = z0 + WT + 0.36
with R.place((x0 + x1) / 2 + 0.14, 0, dz):
    lw = x1 - x0 - 0.44
    R.bx(lw, 0.045, 0.66, 0, 0.765, 0, white_top, 0.004)
    for k in (-0.98, -0.2, 0.42, 0.98):
        for q in (-0.28, 0.28):
            R.bx(0.035, 0.74, 0.035, k * lw / 2, 0.37, q, R.C.dark, cut=0)
    R.bx(lw - 0.06, 0.035, 0.03, 0, 0.725, 0.28, R.C.dark)
    R.solid(lw, 0.66)
    # пульт под чёрным чехлом с золотой надписью
    R.bx(1.16, 0.15, 0.5, -0.72, 0.865, 0.04, felt, 0.03)
    R.bx(1.16, 0.2, 0.16, -0.72, 0.93, -0.2, felt, 0.03)
    R.STACK.append(R.STACK[-1] @ Matrix.Translation(P(-0.72, 0.945, -0.111)))
    R.words("MIDAS", 0.13, mat("midas_gold", 0xc99a55), 0.07, 0, 0.004)
    R.disc(-0.33, 0.045, 0.002, 0.052, 0.003, mat("midas_gold", 0xc99a55), 20)
    R.disc(-0.33, 0.045, 0.005, 0.03, 0.002, felt, 6)
    R.STACK.pop()
    with R.place(-0.4, 0.943, 0.16, 0.2):  # лоток с мелочью на чехле
        R.bx(0.28, 0.035, 0.12, 0, 0.018, 0, R.C.dark, 0.006, cut=0)
    for x_, a_ in ((0.24, 0.32), (0.76, 0.18)):  # мониторы повёрнуты к операторам
        with R.place(x_, 0.79, -0.14, a_):
            R.bx(0.54, 0.33, 0.03, 0, 0.27, 0, dark_m, 0.006)
            R.bx(0.515, 0.3, 0.004, 0, 0.274, 0.0165, screen_m if x_ < 0.5 else mat("tv_screen", 0x0e1114), cut=0)
            R.bx(0.05, 0.16, 0.03, 0, 0.08, -0.02, dark_m, cut=0)
            R.bx(0.22, 0.012, 0.18, 0, 0.007, 0, dark_m, 0.004, cut=0)
    with R.place(0.2, 0.79, 0.16, 0.06):  # клавиатура, коврик, синяя мышь
        R.bx(0.44, 0.02, 0.14, 0, 0.01, 0, R.C.dark, 0.004, cut=0)
        for q in range(4):
            for k in range(14):
                R.bx(0.024, 0.007, 0.022, -0.195 + k * 0.03, 0.0235, -0.045 + q * 0.03, mat("key_cap", 0x35383d), cut=0)
    R.bx(0.24, 0.003, 0.2, 0.56, 0.7895, 0.19, mat("mouse_pad", 0xcfe0ec), cut=0, yaw=-0.1)
    R.bx(0.06, 0.03, 0.1, 0.55, 0.806, 0.18, mat("mouse_blue", 0x2a6cb0), 0.014, cut=0, yaw=0.2)
    with R.place(0.98, 0.788, 0.14, -0.35):  # раскрытый чехол с микрофоном, полотенце, карандаши
        for k in (-1, 1):
            R.bx(0.1, 0.035, 0.24, k * 0.055, 0.018, 0, mat("case_red", 0x6d1a1f), 0.012, cut=0)
            R.bx(0.082, 0.006, 0.22, k * 0.055, 0.036, 0, R.C.dark, cut=0)
        R.pipe([(0.055, 0.048, -0.09), (0.055, 0.048, 0.05)], 0.013, R.C.black, 8)
        R.bulb((0.055, 0.05, 0.075), 0.022, R.C.steel, 2)
    R.bx(0.26, 0.05, 0.16, 1.02, 0.815, -0.14, mat("towel", 0xb9b295), 0.02, cut=0, yaw=0.5)
    R.cyl(1.3, -0.12, 0.788, 0.89, 0.038, R.C.dark, sides=12)
    for k, c_ in enumerate((R.C.blue, R.C.red, R.C.yellow, R.C.white)):
        R.pipe([(1.3 + 0.012 * (k - 1.5), 0.85, -0.12), (1.3 + 0.03 * (k - 1.5), 0.98, -0.13 + 0.01 * k)], 0.004, c_, 4)
    for k in range(3):  # листы
        R.bx(0.21, 0.002, 0.297, 1.2 - 0.03 * k, 0.789 + 0.0022 * k, 0.12, R.C.paper, cut=0, yaw=0.3 * k - 0.2)
    # под столом: системный блок, бесперебойник, коробка, тумба из бука
    R.bx(0.2, 0.44, 0.46, 0.36, 0.33, -0.04, dark_m, 0.01)
    R.bx(0.26, 0.02, 0.4, 0.36, 0.1, -0.04, R.C.dark, cut=0)
    R.bx(0.13, 0.17, 0.3, 0.58, 0.09, 0.0, dark_m, 0.006, cut=0)
    R.bx(0.05, 0.03, 0.003, 0.58, 0.14, 0.1515, mat("ups_led", 0x4a7dff, emit=0.8), cut=0)
    R.boxes(-1.05, 0.08, [(0.34, 0.42, 0.34, 0xb68a5a, 0)])
    for a_, w_ in ((0.74, 0.02), (1.14, 0.02)):
        R.bx(w_, 0.7, 0.46, a_, 0.355, 0, R.C.beech)
    for y_ in (0.03, 0.36, 0.52, 0.69):
        R.bx(0.38, 0.018, 0.44, 0.94, y_, 0, R.C.beech, cut=0)
    R.bx(0.38, 0.3, 0.018, 0.94, 0.19, 0.222, R.C.beech, 0.003, cut=0)
    R.bx(0.12, 0.012, 0.02, 0.94, 0.26, 0.243, R.C.steel, cut=0)
    for k in range(9):  # провода
        g_ = random.Random(k)
        R.pipe([(-0.9 + k * 0.13, 0.7, -0.29), (-0.9 + k * 0.13 + g_.uniform(-0.1, 0.1), 0.3, -0.28), (-0.7 + k * 0.13, 0.04 + 0.01 * (k % 3), -0.24), (0.2, 0.05, -0.27 + 0.02 * (k % 2))], 0.007, R.C.black, 4)


def stool():
    """Чёрный круглый табурет из пультовой."""
    R.disc_y(0, 0.44, 0, 0.17, 0.045, mat("stool_seat", 0x2a2624), 18)
    for a_ in (0.785, 2.356, 3.927, 5.498):
        R.pipe([(0.1 * math.cos(a_), 0.435, 0.1 * math.sin(a_)), (0.15 * math.cos(a_), 0.4, 0.15 * math.sin(a_)), (0.19 * math.cos(a_), 0.01, 0.19 * math.sin(a_))], 0.011, R.C.black, 5)
    R.solid(0.36, 0.36)


for x_, z_ in ((2.05, z0 + 1.16), (2.95, z0 + 1.2), (1.35, z0 + 1.3)):
    with R.place(x_, 0, z_, math.pi):
        R.seat("stool", stool)
# камера на штанге у края пульта
cam_x, cam_z = x0 + 0.42, z0 + 0.92
room_props.append(tube("WALLS", "cam_pole", [P(cam_x, 0.02, cam_z), P(cam_x, 1.86, cam_z)], 0.016, 8, dark_m))
rb("cam_foot", 0.4, 0.03, 0.4, cam_x, 0.03, cam_z, dark_m, 0.01, 0.6)
rb("cam_body", 0.11, 0.1, 0.2, cam_x, 1.92, cam_z - 0.02, dark_m, 0.012)
room_props.append(tube("WALLS", "cam_lens", [P(cam_x, 1.92, cam_z - 0.12), P(cam_x, 1.92, cam_z - 0.19)], 0.036, 14, mat("cone", 0x222427)))
R.solid(0.3, 0.3, cam_x, cam_z)

# --- комната матери и ребёнка (фото 22, 23): белая дверь с надписью, стулья в ряд, раковина, картина ---
NU = L["nursery"]
zn = nursery["z"] - nursery["d"] / 2
span_ = lambda q: (zn + (q["from"] + q["to"]) / 2, q["to"] - q["from"])
x0, x1, z0, z1 = room_shell(nursery, [(nursery["x"] - 0.66, 1.2), (nursery["x"] + 0.66, 1.2)], span_(NU["door"]), span_(NU["window"]))
tiles_n = flat_to("FLOOR", "nursery_tile", [P(x0 + 0.02, 0.006, z0 + WT), P(x1, 0.006, z0 + WT), P(x1, 0.006, z1), P(x0 + 0.02, 0.006, z1)], mat("nursery_tile", 0xd9bf9c), P(7, 1, 6.7))
NR = R.Room("Комната матери и ребёнка", x0 + WT, x1, z0 + WT, z1, 0, H, ("hall",), walk=False)
da_, db_ = zn + NU["door"]["from"], zn + NU["door"]["to"]
for w_, d_, x_, z_ in ((x1 - x0, WT, (x0 + x1) / 2, z0 + WT / 2), (WT, da_ - z0, x0 + WT / 2, (z0 + da_) / 2), (WT, z1 - db_, x0 + WT / 2, (z1 + db_) / 2)):
    R.solid(w_, d_, x_, z_, True)
red_t, ink_t = mat("sign_red", 0xa02622), mat("sign_ink", 0x1c1c1e)


def feeding_door(w, h):
    R.pvc_door(w, h, glass=R.C.plastic, solid_low=True)
    for k, (t_, m) in enumerate((("КОМНАТА", ink_t), ("ДЛЯ", ink_t), ("КОРМЛЕНИЯ", ink_t), ("ГРУДНЫХ ДЕТЕЙ", ink_t), (None, red_t), ("ПОСТОРОННИМ", red_t), ("ВХОД", red_t), ("ЗАПРЕЩЁН", red_t))):
        y_ = 1.71 - k * 0.062
        if t_:
            R.words(t_, 0.05, m, w / 2, y_, 0.0125)
        else:
            R.bx(0.3, 0.004, 0.002, w / 2, y_ + 0.018, 0.012, m, cut=0)


R.door("nursery", (x0 + WT / 2, da_ + 0.012), (x0 + WT / 2, db_ - 0.012), LINTEL - 0.03, 86, feeding_door)
for k in range(4):
    with R.place(8.0 - k * 0.52, 0, z1 - 0.32, math.pi):
        R.seat("nursery", lambda: R.chair(R.C.green, R.C.black))
with NR.E.on(z0 + 0.62):
    R.radiator(0.8, 0.5, mat("rad_cream", 0xe9dfc4), 10)
with NR.E.on(z0 + 0.62, 1.7):
    R.canvas("mother", 0.78)
with NR.S.on(x0 + 0.42):  # раковина на белой тумбе
    R.cabinet(0.46, 0.74, 0.34, R.C.plastic, 2, base=0.04)
    sink = mat("sink", 0xfdfdfb)
    R.bx(0.5, 0.1, 0.42, 0, 0.8, 0.23, sink, 0.035, cut=0)
    R.bx(0.36, 0.004, 0.26, 0, 0.8515, 0.27, mat("sink_in", 0xdfe3e2), 0, cut=0)
    R.pipe([(0, 0.85, 0.07), (0, 0.98, 0.08), (0, 0.99, 0.17), (0, 0.95, 0.19)], 0.011, R.C.steel, 7)
    R.bx(0.36, 0.5, 0.012, 0, 1.34, 0.008, mat("splash", 0xe8ebea), 0.003)
with R.place(8.0, 0.5, z1 - 0.32, math.pi - 0.2):  # плюшевый медведь
    fur, snout = mat("bear", 0x9a5e34), mat("bear_light", 0xc89663)
    R.bulb((0, 0.14, 0), 0.13, fur, 2)
    R.bulb((0, 0.33, 0.02), 0.095, fur, 2)
    R.bulb((0, 0.31, 0.1), 0.042, snout, 2)
    for k in (-1, 1):
        R.bulb((k * 0.07, 0.41, 0), 0.034, fur, 1)
        R.bulb((k * 0.13, 0.18, 0.07), 0.045, fur, 1)
        R.bulb((k * 0.09, 0.05, 0.14), 0.055, fur, 1)
        R.bulb((k * 0.035, 0.35, 0.1), 0.009, R.C.black, 1)
R.switch(NR.N, x0 + WT + 0.18, "Комната матери и ребёнка")
panels = [(x, z) for x in (-6.9, -4.3, 0.0, 4.3, 6.9) for z in (-5.7, -2.95, -0.2, 2.55, 5.3)]
for x, z in ((0.0, -4.3), (0.0, 1.15), (0.0, 3.9), (-5.6, -1.6), (-5.6, 3.9), (5.6, -1.6), (5.6, 3.9)):  # круглая вентиляция
    for r_, y_, m in ((0.17, 0.012, white), (0.125, 0.018, mat("vent_dark", 0x8c8a84)), (0.095, 0.024, white), (0.05, 0.03, mat("vent_dark", 0x8c8a84))):
        top.append(tube("LIGHTING", "vent", [P(x, H, z), P(x, H - y_, z)], r_, 24, m))
for x, z in panels:
    top.append(box("LIGHTING", "panel", 0.6, 0.03, 0.6, x, H - 0.015, z, mat("panel", 0xfffaf2, emit=2.2)))
    top.append(panel_frame("LIGHTING", x, z, H, white))
for w_, d_, x_, z_ in ((W, 0.07, 0, -d2 + 0.035), (W, 0.07, 0, d2 - 0.035), (0.07, D - 0.142, w2 - 0.035, 0), (0.07, D - 0.142, -w2 + 0.035, 0)):  # потолочный плинтус
    top.append(box("ROOF", "cornice", w_, 0.07, d_, x_, H - 0.035, z_, white, 0.02))

# ---------- сцена ----------
S = L["stage"]
sx, sz, sw, sd, low = S["x"], S["z"], S["w"], S["d"], S["h"]
back = sz - sd / 2
UP = S["upper"]
sh = low + UP["h"]  # пол верхней ступени
carpet, edge = mat("carpet", CONFIG["carpet"]), mat("carpet_edge", CONFIG["carpet_edge"])
stage = [
    box("STAGE", "platform", sw, low - 0.03, sd, sx, (low - 0.03) / 2, sz, edge),
    box("STAGE", "stage_floor", sw + 0.03, 0.03, sd + 0.02, sx, low - 0.015, sz + 0.01, carpet, 0.008),
    box("STAGE", "step", 5.57, low / 2, 0.33, sx, low / 4, sz + sd / 2 + 0.165, edge, 0.01),
    box("STAGE", "middle", UP["w"] + 0.5, UP["h"] / 2, 0.3, sx, low + UP["h"] / 4, back + UP["d"] + 0.16, carpet, 0.008),
    box("STAGE", "upper", UP["w"], UP["h"] - 0.03, UP["d"], sx, low + (UP["h"] - 0.03) / 2, back + UP["d"] / 2, edge),
    box("STAGE", "upper_floor", UP["w"] + 0.03, 0.03, UP["d"] + 0.02, sx, sh - 0.015, back + UP["d"] / 2, carpet, 0.008),
]
wood, wood2 = mat("wood", 0x6b4426), mat("wood_light", 0x8f6a45)
for s in (-1, 1):  # телевизоры на задней стене
    tx_ = sx + s * 6.15
    room.append(box("WALLS", "tv_mount", 0.5, 0.36, 0.05, tx_, 2.35, back + 0.025, black))
    room.append(box("WALLS", "tv", 1.5, 0.86, 0.045, tx_, 2.35, back + 0.075, mat("tv_frame", 0x2c2e31), 0.012))
    room.append(box("WALLS", "tv_screen", 1.46, 0.8, 0.004, tx_, 2.36, back + 0.099, mat("tv_screen", 0x0e1114)))
    room.append(box("WALLS", "tv_led", 0.03, 0.006, 0.004, tx_, 1.94, back + 0.1, mat("tv_led", 0xc7584d, emit=1.0)))

# экран проектора: на вечере его закрывает тюль
room.append(box("WALLS", "screen_frame", 3.6, 2.2, 0.03, sx, sh + 1.32, back + 0.05, black, 0.004))
room.append(box("WALLS", "screen", 3.4, 2.0, 0.004, sx, sh + 1.34, back + 0.068, mat("screen_cloth", 0xe9eaea)))

# радиаторы под окнами и кондиционеры
def radiator(side, z):
    x_, n_ = side * (w2 - 0.075), 11
    for k in range(n_):
        rb("rad_rib", 0.08, 0.46, 0.062, x_, 0.37, z + (k - (n_ - 1) / 2) * 0.078, mat("radiator", 0xf2f1ee), 0.012)
    for y_ in (0.17, 0.57):
        rb("rad_pipe", 0.035, 0.035, n_ * 0.078 + 0.12, x_, y_, z, mat("radiator", 0xf2f1ee), 0.008)
    for q in (-1, 1):
        rb("rad_foot", 0.03, 0.14, 0.03, x_, 0.07, z + q * 0.3, mat("radiator", 0xf2f1ee))


for z_ in YARD_Z:
    radiator(-1, z_)
for z_ in L["windowsRight"]:
    radiator(1, z_)


def conditioner(side, z):
    """Сплит-система с прозрачным экраном, который отводит струю воздуха от людей."""
    ac, x_ = mat("ac", 0xf4f4f1), side * (w2 - 0.12)
    top.append(box("WALLS", "ac", 0.23, 0.3, 0.98, x_, 2.9, z, ac, 0.03))
    top.append(box("WALLS", "ac_slot", 0.12, 0.012, 0.86, x_ - side * 0.05, 2.753, z, mat("ac_slot", 0x3b3d40)))
    top.append(box("WALLS", "ac_led", 0.004, 0.03, 0.07, x_ - side * 0.117, 2.86, z + 0.33, mat("ac_led", 0x9fd8c4, emit=0.8)))
    bend = lambda t: (side * (w2 - 0.03 - 0.62 * t), 2.66 + 0.02 * t + 0.16 * t ** 3)
    for q in (-0.5, -0.17, 0.17, 0.5):
        top.append(tube("WALLS", "ac_rib", [P(*bend(t / 8), z + q) for t in range(9)], 0.008, 5, ac))
    for t in (0.35, 0.72):
        top.append(tube("WALLS", "ac_rib", [P(*bend(t), z - 0.52), P(*bend(t), z + 0.52)], 0.007, 5, ac))


for side_, z_ in ((1, -6.85), (1, 2.95), (-1, 6.1)):
    conditioner(side_, z_)

glow_points = []
props = []
# алюминиевый уголок по краю ступеней: видно, где заканчивается сцена
nosing = mat("nosing", 0xb3aea2)
for w_, x_, y_, z_ in ((sw + 0.04, sx, low, sz + sd / 2 + 0.02), (5.6, sx, low / 2, sz + sd / 2 + 0.3315), (UP["w"] + 0.04, sx, sh, back + UP["d"] + 0.02)):
    props.append(box("STAGE", "nosing", w_, 0.006, 0.035, x_, y_ + 0.002, z_ - 0.014, nosing))
    props.append(box("STAGE", "nosing", w_, 0.03, 0.006, x_, y_ - 0.012, z_ + 0.004, nosing))
for x_ in (-3.6, 3.6):  # лючки с розетками в переднем крае
    props.append(box("STAGE", "stage_box", 0.22, 0.12, 0.012, sx + x_, low * 0.5, sz + sd / 2 + 0.006, black, 0.004))
    for k_ in (-1, 0, 1):
        props.append(tube("STAGE", "stage_jack", [P(sx + x_ + k_ * 0.06, low * 0.5, sz + sd / 2 + 0.01), P(sx + x_ + k_ * 0.06, low * 0.5, sz + sd / 2 + 0.02)], 0.018, 10, steel))


def cable(a, b, sway, y, m=None):
    """Провод лежит на полу сцены мягкой волной."""
    pts = [P(a[0] + (b[0] - a[0]) * t + sway * math.sin(t * math.pi * 2) * 0.5, y + 0.007, a[1] + (b[1] - a[1]) * t + sway * math.sin(t * math.pi)) for t in (k / 14 for k in range(15))]
    props.append(tube("STAGE", "cable", pts, 0.007, 4, m or black))


# белый рояль слева
px, pz = sx - 3.85, sz + 0.35
n = 40


def piano_edge(t):
    """Контур корпуса рояля: прямой левый бок, изогнутый правый; клавиатура — к зрителям слева."""
    pts = [(-0.72, 0.8), (0.72, 0.8), (0.72, 0.2), (0.55, -0.25), (0.2, -0.6), (-0.1, -0.95), (-0.45, -1.05), (-0.72, -0.85)]
    k = t * len(pts)
    i = int(k) % len(pts)
    a, b = Vector(pts[i]), Vector(pts[(i + 1) % len(pts)])
    return a.lerp(b, k - int(k))


def slab(name, y0, y1, lift=0.0):
    ring = [piano_edge(i / n) for i in range(n)]
    f = lambda q, y: P(px + q.x, y + (max(0, q.x + 0.72) * lift), pz + q.y)
    v = [f(q, y0) for q in ring] + [f(q, y1) for q in ring]
    fs = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return recalc(add("STAGE", name, v, fs, white))


props += [slab("piano_body", low + 0.68, low + 0.98), slab("piano_lid", low + 1.0, low + 1.03, 0.62)]
props.append(box("STAGE", "keys_shelf", 1.36, 0.1, 0.26, px, low + 0.7, pz + 0.9, white, 0.01))
props.append(box("STAGE", "keys", 1.2, 0.02, 0.14, px, low + 0.76, pz + 0.92, mat("keys", 0xdedad0)))
for k in range(1, 40):  # щели между белыми клавишами
    props.append(box("STAGE", "key_gap", 0.003, 0.0215, 0.14, px - 0.6 + k * 0.03, low + 0.76, pz + 0.92, mat("key_gap", 0x77736a)))
for k in range(39):  # чёрные клавиши группами по две и три
    if k % 7 not in (2, 6):
        props.append(box("STAGE", "keys_black", 0.017, 0.022, 0.085, px - 0.57 + k * 0.03, low + 0.776, pz + 0.89, black, 0.003))
props.append(box("STAGE", "key_felt", 1.2, 0.012, 0.02, px, low + 0.772, pz + 0.842, mat("velvet", 0x7c2230)))
props.append(box("STAGE", "lyre", 0.14, 0.5, 0.05, px, low + 0.42, pz + 0.55, white, 0.01))
for k in (-1, 0, 1):
    props.append(box("STAGE", "pedal", 0.025, 0.012, 0.14, px + k * 0.05, low + 0.1, pz + 0.64, mat("gold", 0xe0b65a), 0.005))
for x, z in ((-0.6, 0.65), (0.6, 0.65), (-0.35, -0.75)):
    props.append(tube("STAGE", "piano_wheel", [P(px + x - 0.02, low + 0.03, pz + z), P(px + x + 0.02, low + 0.03, pz + z)], 0.03, 10, mat("gold", 0xe0b65a)))
    props.append(tube("STAGE", "piano_leg", [P(px + x, low, pz + z), P(px + x, low + 0.7, pz + z)], lambda t: 0.04 + 0.035 * t, 8, white))
props.append(tube("STAGE", "lid_prop", [P(px + 0.55, low + 0.98, pz + 0.1), P(px + 0.62, low + 1.8, pz + 0.05)], 0.012, 5, wood))
props.append(box("STAGE", "bench", 0.75, 0.09, 0.34, px - 0.1, low + 0.47, pz + 1.45, white, 0.02))
for x in (-0.42, 0.22):
    for z in (1.32, 1.58):
        props.append(box("STAGE", "bench_leg", 0.045, 0.43, 0.045, px + x, low + 0.215, pz + z, white))
# напольные мониторы у края сцены
for x in (-4.3, -1.75, 1.75, 4.1):
    v = [P(sx + x + s * 0.3, low + y, sz + sd / 2 - 0.42 + z) for s in (-1, 1) for y, z in ((0, -0.22), (0, 0.2), (0.12, 0.2), (0.4, -0.12), (0.4, -0.22))]
    props.append(recalc(add("STAGE", "monitor", v, [(0, 1, 2, 3, 4), (9, 8, 7, 6, 5)] + [(i, (i + 1) % 5, 5 + (i + 1) % 5, 5 + i) for i in range(5)], black)))
    # решётка на наклонной стороне и ручка сбоку
    slope = lambda u, k_: P(sx + x + u * 0.26, low + 0.12 + 0.28 * k_ + 0.006, sz + sd / 2 - 0.42 + 0.2 - 0.32 * k_ + 0.008)
    props.append(recalc(add("STAGE", "monitor_grille", [slope(-1, 0.1), slope(1, 0.1), slope(1, 0.92), slope(-1, 0.92)], [(0, 1, 2, 3)], mat("grille_floor", 0x34373b))))
    for s_ in (-1, 1):  # ручка-ниша, значок и ножки
        props.append(box("STAGE", "monitor_grip", 0.012, 0.05, 0.13, sx + x + s_ * 0.303, low + 0.2, sz + sd / 2 - 0.5, mat("grille", 0x141517), 0.004))
        props.append(box("STAGE", "monitor_foot", 0.04, 0.012, 0.3, sx + x + s_ * 0.24, low + 0.006, sz + sd / 2 - 0.42, mat("rubber", 0x0c0d0e)))
    badge = slope(0.72, 0.17)
    props.append(tube("STAGE", "monitor_badge", [badge, badge + P(0, 0.004, 0.004)], 0.016, 10, steel))
    props.append(tube("STAGE", "monitor_cone", [slope(-0.25, 0.5), slope(-0.25, 0.5) + P(0, 0.006, 0.006)], 0.115, 20, mat("cone", 0x222427)))

# чугунная рама и струны под открытой крышкой, петля крышки, клап, пуговицы на банкетке
iron = mat("piano_iron", 0xb8934e)
ring = [piano_edge(i / n) * 0.9 for i in range(n)]
props.append(recalc(add("STAGE", "piano_iron", [P(px + q.x, low + 0.984, pz + min(q.y, 0.5)) for q in ring], [tuple(range(n))], iron)))
for k in range(16):
    x_ = px - 0.58 + k * 0.066
    far = -0.86 + max(0.0, k - 5) * 0.085
    props.append(tube("STAGE", "piano_string", [P(x_, low + 0.992, pz + 0.42), P(x_ - 0.03, low + 0.992, pz + far)], 0.0022, 3, steel))
for k in range(3):
    props.append(tube("STAGE", "piano_rib", [P(px - 0.4 + k * 0.36, low + 0.995, pz + 0.44), P(px - 0.44 + k * 0.33, low + 0.995, pz - 0.78 + k * 0.3)], 0.014, 5, iron))
for z_ in (-0.55, 0.0, 0.5):
    props.append(box("STAGE", "piano_hinge", 0.012, 0.05, 0.09, px - 0.727, low + 0.99, pz + z_, mat("gold", 0xe0b65a), 0.003))
props.append(box("STAGE", "piano_fall", 1.24, 0.1, 0.014, px, low + 0.84, pz + 0.822, black, 0.004))
props.append(box("STAGE", "piano_name", 0.2, 0.018, 0.003, px, low + 0.85, pz + 0.8305, mat("gold", 0xe0b65a)))
for x_ in (-0.21, 0.0, 0.21):
    for z_ in (-0.09, 0.09):
        ball("bench_button", P(px - 0.1 + x_, low + 0.516, pz + 1.45 + z_), 0.011, mat("bench_button", 0xcfcabd), 1, props)

# ноты на пюпитре рояля
props.append(box("STAGE", "sheet", 0.2, 0.2, 0.004, px - 0.103, low + 1.15, pz + 0.563, mat("paper", 0xf6f2e6)))
props.append(box("STAGE", "sheet", 0.2, 0.2, 0.004, px + 0.103, low + 1.15, pz + 0.563, mat("paper", 0xf6f2e6)))
for side_ in (-1, 1):
    for k in range(5):
        props.append(box("STAGE", "staff", 0.17, 0.009, 0.002, px + side_ * 0.103, low + 1.08 + k * 0.035, pz + 0.566, mat("ink", 0x6f6a62)))
props.append(box("STAGE", "music", 0.42, 0.26, 0.012, px, low + 1.14, pz + 0.55, white, 0.003))
chrome = mat("chrome", 0x6d7174)


def mic_stand(x, z, y0, h_, lean):
    """Микрофонная стойка: тренога, штанга и наклонный «журавль», как на фотографии."""
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.4
        props.append(tube("STAGE", "mic_foot", [P(x, y0 + 0.1, z), P(x + 0.26 * math.cos(a), y0 + 0.01, z + 0.26 * math.sin(a))], 0.008, 5, black))
    props.append(tube("STAGE", "mic_pole", [P(x, y0 + 0.05, z), P(x, y0 + h_, z)], 0.0095, 6, black))
    props.append(tube("STAGE", "mic_boom", [P(x - lean * 0.35, y0 + h_ - 0.05, z - 0.04), P(x + lean, y0 + h_ + 0.16, z + 0.1)], 0.0075, 5, black))
    props.append(tube("STAGE", "mic_collar", [P(x, y0 + h_ * 0.52, z), P(x, y0 + h_ * 0.52 + 0.06, z)], 0.017, 8, black))
    props.append(tube("STAGE", "mic_knob", [P(x - 0.03, y0 + h_ - 0.005, z), P(x + 0.03, y0 + h_ - 0.005, z)], 0.017, 8, black))
    props.append(tube("STAGE", "mic_lead", [P(x + lean * 0.95, y0 + h_ + 0.14, z + 0.09), P(x + lean * 0.5, y0 + h_ + 0.02, z + 0.06), P(x + 0.014, y0 + h_ * 0.8, z + 0.012), P(x - 0.013, y0 + h_ * 0.45, z + 0.012), P(x + 0.014, y0 + 0.16, z + 0.012), P(x + 0.06, y0 + 0.01, z + 0.12)], 0.0045, 4, black))
    ball("mic_head", P(x + lean * 1.29, y0 + h_ + 0.206, z + 0.134), 0.029, mat("mic_mesh", 0x8a8e91), 2, props)
    props.append(tube("STAGE", "mic", [P(x + lean, y0 + h_ + 0.16, z + 0.1), P(x + lean * 1.25, y0 + h_ + 0.2, z + 0.13)], lambda t: 0.013 + 0.014 * t, 8, chrome))


mic_stand(sx - 4.55, sz + 1.75, low, 1.25, 0.3)
mic_stand(sx - 2.05, sz + 1.55, low, 1.2, -0.28)
mic_stand(sx + 2.0, sz + 1.5, low, 1.2, 0.28)
front_z = sz + sd / 2
for (ax, az), (bx_, bz2), k in (((-4.55, 1.75), (-4.3, 2.0), 0.12), ((-2.05, 1.55), (-3.6, 2.5), 0.22), ((2.0, 1.5), (3.6, 2.5), -0.2), ((-1.75, 2.05), (-3.5, 2.52), 0.07), ((1.75, 2.05), (3.5, 2.52), -0.07)):
    cable((sx + ax, sz + az), (sx + bx_, sz + bz2), k, low)
# деревянный стол с книгами справа
oak = mat("oak_table", 0xb5702f)
qx, qz = sx + 4.35, sz + 0.55
props.append(box("STAGE", "side_table", 1.0, 0.045, 0.62, qx, low + 0.74, qz, oak, 0.008))
props.append(box("STAGE", "side_apron", 0.9, 0.08, 0.52, qx, low + 0.68, qz, oak))
for x in (-0.45, 0.45):
    for z in (-0.26, 0.26):
        props.append(box("STAGE", "side_leg", 0.06, 0.72, 0.06, qx + x, low + 0.36, qz + z, oak, 0.005))
props.append(box("STAGE", "book_pages", 0.29, 0.024, 0.214, qx - 0.117, low + 0.7805, qz + 0.043, mat("paper", 0xf6f2e6), 0.0, 0.15))
props.append(box("STAGE", "book", 0.3, 0.035, 0.22, qx - 0.12, low + 0.78, qz + 0.04, white, 0.006, 0.15))
props.append(box("STAGE", "book", 0.25, 0.03, 0.19, qx + 0.24, low + 0.778, qz + 0.02, mat("book_red", 0x9c2738), 0.006, -0.2))
# прозрачная кафедра: в приложении рисуется тем же стеклом, что и бокалы
lx, lz, acrylic = sx, sz + sd / 2 - 0.42, []
acr_m = mat("acrylic", 0xdfe8ea)
post_m = mat("lectern_steel", 0xc4c2bb)
for s_ in (-1, 1):
    for z_, h_ in ((0.17, 1.02), (-0.15, 1.12)):  # плоские стойки: передние ниже, задние выше
        props.append(box("STAGE", "lectern_post", 0.05, h_, 0.014, lx + s_ * 0.24, low + h_ / 2, lz + z_, post_m, 0.003))
        for y_ in (0.2, 0.55, 0.88):
            props.append(tube("STAGE", "lectern_bolt", [P(lx + s_ * 0.24, low + y_, lz + z_ + 0.007), P(lx + s_ * 0.24, low + y_, lz + z_ + 0.016)], 0.012, 10, steel))
acrylic.append(box("STAGE", "lectern_front", 0.6, 0.34, 0.008, lx, low + 0.87, lz + 0.186, acr_m))
o = box("STAGE", "lectern_top", 0.66, 0.012, 0.44, 0, 0, 0, acr_m, 0.004)
o.matrix_world = Matrix.Translation(P(lx, low + 1.09, lz)) @ Matrix.Rotation(-0.28, 4, "X")
acrylic.append(o)
o = box("STAGE", "lectern_paper", 0.3, 0.003, 0.21, 0, 0, 0, mat("paper", 0xf6f2e6))
o.matrix_world = Matrix.Translation(P(lx, low + 1.1, lz)) @ Matrix.Rotation(-0.28, 4, "X")
props.append(o)
t_ = lettering("STAGE", "lectern_logo", "Спасение", 0.062, mat("logo_dark", 0x2c2f36), P(lx + 0.02, low + 0.83, lz + 0.193), 0, SANS)
if t_:
    props.append(t_)
    props.append(tube("STAGE", "lectern_roof", [P(lx + 0.14 * a, low + 0.93 + b, lz + 0.194) for a, b in ((-1, 0), (-0.55, 0.045), (-0.3, 0.03), (0.1, 0.075), (0.5, 0.045), (1, 0))], 0.007, 5, mat("logo_red", 0x9b2a2c)))


def music_stand(x, z, yaw):
    """Чёрный пюпитр."""
    for k in range(3):
        a_ = 2 * math.pi * k / 3 + yaw
        props.append(tube("STAGE", "mic_foot", [P(x, low + 0.18, z), P(x + 0.25 * math.cos(a_), low + 0.01, z + 0.25 * math.sin(a_))], 0.008, 5, black))
    props.append(tube("STAGE", "mic_pole", [P(x, low + 0.1, z), P(x, low + 1.16, z)], 0.011, 6, black))
    o = box("STAGE", "music_tray", 0.5, 0.34, 0.012, 0, 0, 0, black, 0.004)
    o.matrix_world = Matrix.Translation(P(x, low + 1.26, z)) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(-0.5, 4, "X")
    props.append(o)


# синтезатор на стойке «крестом» рядом с роялем (фото 27.12.2026), без марки
kx, kz, silver = sx - 2.35, sz + 0.8, mat("synth", 0xa9b4bd)
props.append(box("STAGE", "synth", 1.24, 0.09, 0.36, kx, low + 0.86, kz, mat("synth_dark", 0x24272b), 0.01))
props.append(box("STAGE", "synth_top", 1.2, 0.012, 0.2, kx, low + 0.909, kz + 0.07, silver, 0.003))
props.append(box("STAGE", "synth_face", 1.22, 0.07, 0.006, kx, low + 0.862, kz + 0.182, silver, 0.002))
props.append(box("STAGE", "synth_screen", 0.16, 0.004, 0.07, kx, low + 0.917, kz + 0.09, mat("synth_screen", 0x3f6d8c, emit=0.5)))
props.append(box("STAGE", "synth_keys", 1.12, 0.012, 0.14, kx, low + 0.909, kz - 0.1, mat("keys", 0xdedad0)))
for k in range(36):
    if k % 7 not in (2, 6):
        props.append(box("STAGE", "keys_black", 0.014, 0.014, 0.085, kx - 0.54 + k * 0.031, low + 0.92, kz - 0.072, black, 0.002))
for k in range(7):
    ball("synth_knob", P(kx - 0.5 + k * 0.055, low + 0.918, kz + 0.1), 0.011, black, 1, props)
for x_ in (-0.36, 0.36):
    for q in (-1, 1):
        props.append(tube("STAGE", "synth_leg", [P(kx + x_, low + 0.03, kz - q * 0.21), P(kx + x_, low + 0.81, kz + q * 0.17)], 0.015, 6, black))
    for z_ in (-0.21, 0.21):
        props.append(tube("STAGE", "synth_foot", [P(kx + x_ - 0.12, low + 0.02, kz + z_), P(kx + x_ + 0.12, low + 0.02, kz + z_)], 0.015, 6, black))
props.append(tube("STAGE", "synth_bar", [P(kx - 0.36, low + 0.42, kz), P(kx + 0.36, low + 0.42, kz)], 0.013, 6, black))
# круглая деревянная подставка с микрофонами: они торчат вниз сквозь столешницу
mx_, mz_ = sx - 3.0, sz + 2.02
props.append(tube("STAGE", "mic_table", [P(mx_, low + 0.86, mz_), P(mx_, low + 0.885, mz_)], 0.19, 28, mat("mic_wood", 0x4a2c20)))
props.append(tube("STAGE", "mic_pole", [P(mx_, low + 0.12, mz_), P(mx_, low + 0.86, mz_)], 0.013, 6, black))
for k in range(3):
    a = 2 * math.pi * k / 3 + 0.9
    props.append(tube("STAGE", "mic_foot", [P(mx_, low + 0.26, mz_), P(mx_ + 0.2 * math.cos(a), low + 0.01, mz_ + 0.2 * math.sin(a))], 0.01, 5, black))
WIRES = [mat(f"wire_{n_}", c) for n_, c in (("red", 0xb4303a), ("yellow", 0xc9a83a), ("green", 0x2f7a4a), ("white", 0xd8d6d0))]
for k in range(5):
    a = 2 * math.pi * k / 5 + 0.3
    x_, z_ = mx_ + 0.12 * math.cos(a), mz_ + 0.12 * math.sin(a)
    ball("mic_head", P(x_, low + 0.915, z_), 0.028, mat("mic_mesh", 0x8a8e91), 2, props)
    props.append(tube("STAGE", "mic", [P(x_, low + 0.74, z_), P(x_, low + 0.9, z_)], lambda t: 0.012 + 0.01 * t, 8, black))
    props.append(tube("STAGE", "mic_lead", [P(x_, low + 0.74, z_), P(x_ + 0.03 * math.cos(a), low + 0.4, z_ + 0.03 * math.sin(a)), P(x_ + 0.08 * math.cos(a), low + 0.012, z_ + 0.08 * math.sin(a))], 0.0045, 4, WIRES[k % 4]))
# телевизор и колонка на потолочном кронштейне у окон: их видно со сцены
bx_, bz_ = L["pillars"][0]["x"] - 1.35, L["pillars"][0]["z"] + 0.25
top.append(tube("LIGHTING", "tv_pole", [P(bx_, H, bz_), P(bx_, H - 0.52, bz_)], 0.022, 8, black))
top.append(box("LIGHTING", "tv_plate", 0.2, 0.02, 0.2, bx_, H - 0.01, bz_, black, 0.004))
top.append(box("LIGHTING", "stage_tv", 1.02, 0.6, 0.045, bx_, H - 0.62, bz_ - 0.07, mat("tv_frame", 0x2c2e31), 0.008))
top.append(box("LIGHTING", "stage_tv_screen", 0.98, 0.56, 0.004, bx_, H - 0.62, bz_ - 0.095, mat("tv_screen", 0x0e1114)))
top.append(box("LIGHTING", "stage_speaker", 0.42, 0.28, 0.26, bx_ + 0.05, H - 0.56, bz_ + 0.17, black, 0.03))
top.append(box("LIGHTING", "stage_speaker_grille", 0.37, 0.23, 0.008, bx_ + 0.05, H - 0.56, bz_ + 0.303, mat("grille_floor", 0x34373b), 0.003))
top.append(tube("LIGHTING", "tv_cable", [P(bx_ + 0.12, H - 0.36, bz_), P(bx_ + 0.22, H - 0.2, bz_ + 0.02), P(bx_ + 0.3, H - 0.02, bz_)], 0.007, 5, black))
for i in range(9):  # цветные провода по ковру между пультом, синтезатором и мониторами
    ends = ((-2.9, 2.05), (-2.35, 1.1), (-2.45, 2.4))[i % 3]
    cable((sx + ends[0] + 0.05 * (i % 4), sz + ends[1]), (sx + (-3.75, -1.35, -3.3, -1.0)[i % 4], sz + (2.3, 1.7, 1.15, 2.45)[(i * 3) % 4]), 0.16 + 0.05 * (i % 5) * (-1) ** i, low + 0.002 * (i % 3), WIRES[i % 4])
for s_ in (-1, 1):  # розетки на передних колоннах со стороны сцены, провода уходят к мониторам
    q_ = L["pillars"][0 if s_ < 0 else 1]
    zf = q_["z"] - q_["d"] / 2
    props.append(box("STAGE", "socket", 0.16, 0.085, 0.012, q_["x"], low + 0.28, zf - 0.006, white, 0.004))
    for k in (-1, 1):
        props.append(tube("STAGE", "plug", [P(q_["x"] + k * 0.037, low + 0.28, zf - 0.012), P(q_["x"] + k * 0.037, low + 0.28, zf - 0.05)], 0.019, 10, black))
        props.append(tube("STAGE", "cable", [P(q_["x"] + k * 0.037, low + 0.28, zf - 0.05), P(q_["x"] + k * 0.06, low + 0.12, zf - 0.08), P(q_["x"] + k * 0.1, low + 0.008, zf - 0.13), P(q_["x"] - s_ * 0.3, low + 0.008, zf - 0.2 - 0.08 * k)], 0.006, 4, black))
# напольная колонка справа
spx, spz = sx + 2.9, sz + 1.25
props.append(box("STAGE", "floor_speaker", 0.36, 0.62, 0.34, spx, low + 0.31, spz, black, 0.025, -0.25))
props.append(box("STAGE", "floor_grille", 0.31, 0.5, 0.012, spx - 0.172 * math.sin(0.25), low + 0.3, spz + 0.172 * math.cos(0.25), mat("grille_floor", 0x34373b), 0.004, -0.25))


def truss(x0, x1, y, z, depth=0.28):
    """Чёрная плоская ферма, как на фото: две трубы, зигзаг между ними и подвесы к потолку."""
    for dy in (0, -depth):
        top.append(tube("LIGHTING", "truss", [P(x0, y + dy, z), P(x1, y + dy, z)], 0.025, 8, black))
    k = max(2, round((x1 - x0) / 0.3))
    for i in range(k):
        a, b = x0 + (x1 - x0) * i / k, x0 + (x1 - x0) * (i + 1) / k
        top.append(tube("LIGHTING", "brace", [P(a, y - (i % 2) * depth, z), P(b, y - (1 - i % 2) * depth, z)], 0.011, 5, black))
    for x in (x0 + 0.02, x1 - 0.02):
        top.append(tube("LIGHTING", "truss_end", [P(x, y, z), P(x, y - depth, z)], 0.02, 6, black))
    for x in (x0 + 0.3, x1 - 0.3):
        top.append(tube("LIGHTING", "truss_rod", [P(x, y, z), P(x, H, z)], 0.008, 5, steel))


def par(x, y, z, aim=0.35):
    """Прожектор под фермой, смотрит на сцену."""
    a, b = Vector(P(x, y - 0.1, z + 0.13)), Vector(P(x, y - 0.12 - 0.3 * aim, z - 0.2))
    d = (b - a).normalized()
    top.append(tube("LIGHTING", "par", [a, a + d * 0.04, a + d * 0.24], lambda t: 0.055 + 0.055 * min(1, t * 2), 18, black))
    top.append(tube("LIGHTING", "par_ring", [b - d * 0.1, b - d * 0.02], 0.122, 18, mat("speaker", 0x2b2d30)))
    top.append(tube("LIGHTING", "par_lens", [b - d * 0.025, b - d * 0.015], 0.102, 18, mat("lens", 0xdde5ff, emit=5)))
    mid = a.lerp(b, 0.5)
    for s_ in (-1, 1):
        top.append(tube("LIGHTING", "yoke", [mid + Vector((s_ * 0.13, 0, 0)), P(x + s_ * 0.13, y + 0.02, z), P(x, y + 0.03, z)], 0.01, 5, black))
    for k in range(5):  # рёбра охлаждения
        c0 = a + d * (0.045 + k * 0.022)
        top.append(tube("LIGHTING", "par_fin", [c0, c0 + d * 0.006], 0.108, 14, mat("speaker", 0x2b2d30)))
    top.append(tube("LIGHTING", "par_lead", [a, a + Vector(P(0.05, 0.02, 0.06)), P(x + 0.1, y + 0.18, z + 0.1), P(x + 0.16, y + 0.27, z + 0.12)], 0.006, 4, black))
    top.append(tube("LIGHTING", "clamp", [P(x, y + 0.02, z), P(x, y + 0.28, z)], 0.016, 6, black))


front = sz + sd / 2
truss(sx - 3.1, sx + 3.1, H - 0.34, front + 2.6)
for x in (-1.75, 0.0, 1.75):
    par(sx + x, H - 0.62, front + 2.6)
par(sx - 2.95, H - 0.92, front + 2.6)  # крайний слева висит ниже остальных
top.append(tube("LIGHTING", "clamp", [P(sx - 2.95, H - 0.64, front + 2.6), P(sx - 2.95, H - 0.9, front + 2.6)], 0.012, 6, black))
truss(sx - 2.55, sx + 2.55, H - 0.34, back + UP["d"] + 0.75)
for x in (-1.75, 0, 1.75):
    par(sx + x, H - 0.62, back + UP["d"] + 0.75)


def speaker(x, y, z):
    top.append(box("LIGHTING", "speaker", 0.85, 0.46, 0.42, x, y, z, mat("speaker", 0x2b2d30), 0.02))
    top.append(box("LIGHTING", "grille", 0.77, 0.38, 0.02, x, y, z + 0.215, mat("grille", 0x141517)))
    for q_ in (-1, 1):  # подвес к ферме
        top.append(box("LIGHTING", "speaker_arm", 0.03, 0.05, 0.3, x + q_ * 0.3, y + 0.25, z - 0.14, black))
    top.append(box("LIGHTING", "speaker_badge", 0.07, 0.022, 0.004, x - 0.3, y - 0.15, z + 0.2265, steel))
    top.append(box("LIGHTING", "horn", 0.2, 0.3, 0.034, x + 0.24, y, z + 0.217, mat("horn", 0x232527), 0.01))


speaker(sx - 1.2, H - 0.55, back + UP["d"] + 1.0)  # на второй ферме одна колонка, слева
truss(sx - 7.6, sx - 4.5, H - 0.55, front + 0.6, 0.26)
truss(sx + 4.5, sx + 7.6, H - 0.55, front + 0.6, 0.26)
speaker(sx + 6.0, H - 0.68, front + 0.85)

# ---------- рождественское оформление (по фотографии) ----------


def cloth_material(name, color, through):
    """Тюль: часть света проходит насквозь."""
    m = mat(name, color)
    nt = m.node_tree
    t, x = nt.nodes.new("ShaderNodeBsdfTranslucent"), nt.nodes.new("ShaderNodeMixShader")
    t.inputs[0].default_value = lin(color)
    x.inputs[0].default_value = through
    nt.links.new(nt.nodes["Principled BSDF"].outputs[0], x.inputs[1])
    nt.links.new(t.outputs[0], x.inputs[2])
    nt.links.new(x.outputs[0], nt.nodes["Material Output"].inputs[0])
    return m


tulle, linen = cloth_material("tulle", CONFIG["tulle"], 0.45), cloth_material("linen", 0xfdf8ee, 0.3)
gold, thorn = mat("gold", 0xe0b65a), mat("thorn", 0x55391f)
straw, velvet, snow = mat("straw", 0xdcbb6b), mat("velvet", 0x7c2230), mat("snow", 0xfbfaf7)
cx, cz = sx, back + 0.95
decor = []
dw = 7.0
curtain_top = H - 0.12
pleat = lambda u: 0.05 * math.sin(u * 2 * math.pi * 46 + 1.3 * math.sin(u * 37)) + 0.02 * math.sin(u * 311)
decor.append(grid("DECOR", "curtain", 460, 14, lambda u, v: P(cx + (u - 0.5) * dw, sh + v * (curtain_top - sh), back + 0.3 + pleat(u) * (1.15 - 0.35 * v)), tulle))
STRANDS = 15
for i in range(STRANDS):  # вертикальные нити огоньков
    u = (i + 0.5) / STRANDS
    if abs(u - 0.5) < 0.03:
        continue
    decor.append(tube("DECOR", "strand", [P(cx + (u - 0.5) * dw * 0.94 + 0.012 * math.sin(k * 1.9 + i), sh + 0.1 + k * 0.33, back + 0.412) for k in range(9)], 0.0022, 3, mat("strand", 0xcdbb94)))
    for k in range(24):
        glow_points.append(P(cx + (u - 0.5) * dw * 0.94 + rng.uniform(-0.03, 0.03), sh + 0.18 + k * 0.105, back + 0.42))
# балдахин: три провисающих полотна от фермы к задней стене
z0, z1 = back + UP["d"] + 0.6, back + 0.35
for i in range(3):
    x0, x1 = cx - 3.45 + i * 2.3, cx - 3.45 + (i + 1) * 2.3
    sag = 0.26 if i == 1 else 0.6

    def canopy(u, v, x0=x0, x1=x1, sag=sag):
        belly = math.sin(u * math.pi)
        return P(x0 + (x1 - x0) * u, H - 0.36 - sag * belly * math.sin(math.pi * (0.12 + 0.6 * v)) * 0.95 + 0.03 * math.sin(v * 60 + u * 5), z0 + (z1 - z0) * v + 0.02 * math.sin(u * 50))

    top.append(grid("DECOR", "canopy", 44, 60, canopy, tulle))
    for k in range(34):
        u, v = rng.uniform(0.08, 0.92), rng.uniform(0.05, 0.8)
        glow_points.append(canopy(u, v) + Vector((0, 0, 0.05)))
# такая же ткань между балками до передней фермы (фото 27.12.2026): посередине её держит чёрная труба
bar_z, hang = -2.62, (L["pillars"][1]["x"] - L["pillars"][0]["x"]) / 2 - beam_w / 2 - 0.02
for i, (za, zb, ya, yb) in enumerate(((z0 + 0.12, bar_z, H - 0.2, H - 0.17), (bar_z, sz + sd / 2 + 2.6, H - 0.17, H - 0.3))):
    def drape(u, v, za=za, zb=zb, ya=ya, yb=yb, i=i):
        fold = 0.036 * math.sin(u * 61 + 2.1 * math.sin(u * 13 + i)) + 0.018 * math.sin(u * 143 + i)
        belly = math.sin(math.pi * v) ** 0.8
        return P(-hang + 2 * hang * u, ya + (yb - ya) * v - (0.05 + 0.24 * math.sin(math.pi * u)) * belly + fold * (0.35 + 0.65 * belly), za + (zb - za) * v)

    top.append(grid("DECOR", "drape", 150, 22, drape, tulle))
    for k in range(48 if i == 0 else 30):
        glow_points.append(drape(rng.uniform(0.05, 0.95), rng.uniform(0.05, 0.95 if i == 0 else 0.6)) - Vector((0, 0, 0.02)))
top.append(tube("LIGHTING", "drape_bar", [P(-hang - 0.05, H - 0.15, bar_z), P(hang + 0.05, H - 0.15, bar_z)], 0.024, 8, black))
for s_ in (-1, 1):
    top.append(box("LIGHTING", "drape_clamp", 0.09, 0.07, 0.07, s_ * (hang - 0.02), H - 0.15, bar_z, black, 0.01))
    top.append(tube("LIGHTING", "drape_wire", [P(s_ * hang, H - 0.12, bar_z), P(s_ * (hang + 0.01), H - 0.1, z0)], 0.004, 4, steel))
CANOPY_POINTS = 180
glow_canopy, glow_points = glow_points[-CANOPY_POINTS:], glow_points[:-CANOPY_POINTS]

arm = sh + 2.02
decor += [box("DECOR", "cross_v", 0.16, 2.62, 0.13, cx, sh + 1.31, cz, wood, 0.01), box("DECOR", "cross_h", 1.62, 0.16, 0.138, cx, arm, cz, wood, 0.01)]
# полотно: провис в середине и два длинных крыла до пола, расходящихся в стороны
decor.append(grid("DECOR", "swag", 64, 24, lambda u, v: P(
    cx + (u - 0.5) * 1.1, arm + 0.1 - (1 - (2 * u - 1) ** 2) * (0.14 + 0.24 * v) - 0.02 * v, cz + 0.09 + 0.05 * math.sin(u * math.pi) + 0.02 * math.sin(v * math.pi * 6)), linen))
for s in (-1, 1):
    def wing(u, v, s=s):
        w = 0.2 + 0.5 * v ** 1.6
        x = 0.55 + 0.75 * v ** 2.1 + (u - 0.5) * w
        lying = max(0.0, v - 0.9) / 0.1
        return P(cx + s * x, max(sh + 0.035, arm + 0.1 - (arm + 0.06 - sh) * min(1, v / 0.9)), cz + 0.1 + 0.35 * v ** 2 + 0.3 * lying + (0.018 + 0.035 * v) * math.sin(u * math.pi * 9))
    decor.append(grid("DECOR", "wing", 54, 72, wing, linen))
    decor.append(grid("DECOR", "over", 12, 6, lambda u, v, s=s: P(cx + s * (0.55 + (u - 0.5) * 0.24), arm + 0.095 + 0.012 * math.sin(v * math.pi), cz + 0.1 - v * 0.2), linen))
# терновый венец на пересечении
hy = arm + 0.02
for k in range(3):
    path = [P(cx + (0.17 + 0.016 * math.sin(3 * a + k * 2.1)) * math.cos(a), hy + (0.17 + 0.016 * math.sin(3 * a + k * 2.1)) * math.sin(a), cz + 0.17 + 0.02 * math.cos(4 * a + k * 2.1)) for a in (2 * math.pi * i / 32 for i in range(32))]
    decor.append(tube("DECOR", "thorns", path, 0.012, 5, thorn, closed=True))
for i in range(30):
    a, tilt = rng.uniform(0, 2 * math.pi), rng.uniform(-0.9, 0.9)
    r1 = 0.17 + rng.choice((-1, 1)) * 0.07
    decor.append(tube("DECOR", "thorn", [P(cx + 0.17 * math.cos(a), hy + 0.17 * math.sin(a), cz + 0.17), P(cx + r1 * math.cos(a + tilt * 0.25), hy + r1 * math.sin(a + tilt * 0.25), cz + 0.17 + tilt * 0.05)], lambda t: 0.007 * (1 - t) + 0.0008, 4, thorn))

# ясли перед крестом: скрещённые ножки, доски, пышная солома
mx, mz = cx, cz + 0.72
for z in (-0.24, 0.24):
    for a in (-1, 1):
        o = box("DECOR", "manger_x", 0.98, 0.1, 0.05, mx, sh + 0.28, mz + z + a * 0.027, wood2, 0.006)
        o.matrix_world = o.matrix_world @ Matrix.Rotation(a * 0.55, 4, "Y")
        decor.append(o)
for s in (-1, 1):
    for k in range(3):
        o = box("DECOR", "manger_slat", 1.08, 0.1, 0.03, mx, sh + 0.36 + k * 0.085, mz + s * (0.14 + k * 0.05), wood2, 0.005)
        decor.append(o)
    decor.append(box("DECOR", "manger_end", 0.03, 0.26, 0.42, mx + s * 0.52, sh + 0.44, mz, wood2, 0.005))
decor.append(grid("DECOR", "straw_bed", 16, 10, lambda u, v: P(mx + (u - 0.5) * 1.1, sh + 0.53 + 0.1 * math.sin(v * math.pi) + 0.02 * math.sin(u * 19), mz + (v - 0.5) * 0.52), straw))
for i in range(520):
    x, z = mx + rng.uniform(-0.56, 0.56), mz + rng.gauss(0, 0.13)
    a, l = rng.uniform(0, math.pi), rng.uniform(0.12, 0.26)
    y = sh + 0.6 + 0.07 * math.cos((z - mz) * 6) + rng.uniform(-0.04, 0.06)
    dx, dz, k = math.cos(a) * l / 2, math.sin(a) * l / 2, 0.0065
    e0, e1 = rng.uniform(-0.08, 0.05), rng.uniform(-0.08, 0.05)
    nx, nz = -math.sin(a) * k, math.cos(a) * k
    decor.append(add("DECOR", "straw", [P(x - dx + nx, y + e0, z - dz + nz), P(x + dx + nx, y + e1, z + dz + nz), P(x + dx - nx, y + e1, z + dz - nz), P(x - dx - nx, y + e0, z - dz - nz)], [(0, 1, 2, 3)], straw))

# корона на подушке слева от яслей
kx, kz = cx - 1.05, mz + 0.18
decor += [box("DECOR", "pedestal", 0.4, 0.4, 0.4, kx, sh + 0.2, kz, white, 0.015), box("DECOR", "cushion", 0.36, 0.09, 0.36, kx, sh + 0.445, kz, velvet, 0.04)]
CR, cy = 0.14, sh + 0.49


def crown(u, v):
    a = 2 * math.pi * u
    spike = abs(((u * 8) % 1) * 2 - 1)
    return P(kx + (CR + 0.025 * v) * math.cos(a), cy + v * (0.06 + 0.13 * spike), kz + (CR + 0.025 * v) * math.sin(a))


decor.append(grid("DECOR", "crown", 128, 8, crown, gold))
decor.append(tube("DECOR", "crown_ring", [P(kx + CR * math.cos(a), cy + 0.012, kz + CR * math.sin(a)) for a in (2 * math.pi * i / 32 for i in range(32))], 0.014, 6, gold, closed=True))


for i in range(8):
    a = 2 * math.pi * i / 8
    ball("crown_ball", P(kx + (CR + 0.025) * math.cos(a), cy + 0.2, kz + (CR + 0.025) * math.sin(a)), 0.018, gold, 2)

for i in range(16):  # камни на ободе короны
    a = 2 * math.pi * (i + 0.5) / 16
    ball("gem", P(kx + (CR + 0.016) * math.cos(a), cy + 0.03, kz + (CR + 0.016) * math.sin(a)), 0.0085, mat("gem_red", 0xa8303c) if i % 2 else mat("gem_green", 0x2f7a57), 1)
for q in (-1, 1):  # кант и кисти подушки
    for k in (-1, 1):
        ball("tassel", P(kx + q * 0.175, sh + 0.435, kz + k * 0.175), 0.016, gold, 2)

# «снег» из белого меха вдоль верхней ступени
hill = lambda u: 0.075 + 0.035 * math.sin(u * 31) + 0.025 * math.sin(u * 77 + 1)
decor.append(grid("DECOR", "snow", 300, 24, lambda u, v: P(
    cx + (u - 0.5) * (UP["w"] - 0.25), sh + 0.004 + hill(u) * math.sin(math.pi * v) ** 0.7 * (0.86 + 0.14 * math.sin(u * 190 + v * 23)) + (0.006 * math.sin(u * 610 + v * 41) * math.sin(v * 57 + u * 90) if 0 < v < 1 else 0), back + UP["d"] - 0.1 - v * (0.62 + 0.14 * math.sin(u * 23))), snow))

def tree(x, z, total):
    k = total / 2.75
    height, base = 2.4 * k, 0.24 * k
    decor.append(tube("DECOR", "trunk", [P(x, sh, z), P(x, sh + base + height * 0.92, z)], lambda t: 0.05 * k * (1 - 0.8 * t), 8, wood))
    core = grid("DECOR", "tree_core", 20, 6, lambda u, v: P(x + math.cos(2 * math.pi * u) * 0.4 * k * (1 - v), sh + base + height * 0.94 * v, z + math.sin(2 * math.pi * u) * 0.4 * k * (1 - v)), mat("tree_core", 0x35694a, emit=0.1))
    decor.append(core)
    tiers = max(14, round(24 * k ** 0.5))
    sp = Sprigs()
    for t in range(tiers):
        f = t / (tiers - 1)
        y = sh + base + height * (0.02 + 0.93 * f)
        reach = (0.86 * (1 - f) ** 0.9 + 0.09) * k
        n = round(13 * (1 - f) + 12)
        for b in range(n):
            a = 2 * math.pi * (b + 0.5 * (t % 2)) / n + rng.uniform(-0.2, 0.2)
            r_ = reach * rng.uniform(0.82, 1.14)
            rise = 0.55 * f - 0.12 + rng.uniform(-0.08, 0.08)  # внизу лапы опущены, у верхушки тянутся вверх
            out = P(math.cos(a), rise, math.sin(a)).normalized()
            flat = P(-math.sin(a), 0, math.cos(a))
            lift = out.cross(flat).normalized()
            for roll in (rng.uniform(0.35, 0.6), -rng.uniform(0.35, 0.6)):
                sp.add(P(x, y, z) + out * r_ * 0.06, out, (flat * math.cos(roll) + lift * math.sin(roll)).normalized(), r_, r_ * 0.62, r_ * rng.uniform(0.1, 0.24))
            if rng.random() < 0.6 and f < 0.98:
                u = rng.uniform(0.6, 0.98)
                glow_points.append(P(x, y, z) + out * r_ * u + Vector((0, 0, 0.03 * k - r_ * 0.16 * u * u)))
            if rng.random() < 0.14 and f < 0.9:
                ball("bauble", P(x, y - 0.05 * k, z) + out * r_ * 0.86 - Vector((0, 0, r_ * 0.13)), 0.034 * k ** 0.5, rng.choice((gold, mat("bauble_ivory", 0xf2e7cf), mat("bauble_red", 0x9c3234))), 2)
    for a in (0, 1.05, 2.1):
        sp.add(P(x, sh + base + height * 0.9, z), Vector((0, 0, 1)), P(math.cos(a), 0, math.sin(a)), 0.16 * total, 0.08 * total)
    sp.build("DECOR", "tree")


for tx, tz, k in CONFIG["trees"]:
    tree(cx + tx, back + tz, k)
    # прозрачная ткань, спадающая с ёлки к полу
    s = -1 if tx < 0 else 1

    def veil(u, v, x=cx + tx, z=back + tz, k=k, s=s):
        w = 0.1 + 0.3 * v
        return P(x + s * (-0.16 * k + 0.62 * k * v) + (u - 0.5) * w * 0.5, max(sh + 0.05, sh + 0.62 * k * (1 - v) ** 1.25 + 0.05 * math.sin(v * 9)), z + 0.36 * k * (0.35 + 0.65 * v) + 0.12 + (u - 0.5) * w * 0.6 + 0.02 * math.sin(u * 22))

    decor.append(grid("DECOR", "veil", 20, 40, veil, linen))

# подарки под ёлками
def gift(x, z, w, h, d, paper, ribbon, yaw):
    y = sh + 0.05
    for a, b, c, m in ((w, h, d, paper), (w + 0.006, h + 0.004, 0.035, ribbon), (0.035, h + 0.009, d + 0.009, ribbon)):
        decor.append(box("DECOR", "gift", a, b, c, x, y + h / 2, z, m, 0.006 if m is paper else 0, yaw))
    for k in range(4):  # бант
        a = yaw + math.pi / 4 + k * math.pi / 2
        pt = lambda r_, y_, o: P(x + r_ * math.cos(a + o), y + h + y_, z + r_ * math.sin(a + o))
        decor.append(add("DECOR", "bow", [pt(0, 0.004, 0), pt(0.055, 0.045, 0.45), pt(0.085, 0.03, 0), pt(0.055, 0.045, -0.45)], [(0, 1, 2, 3)], ribbon))


papers = [mat("paper_ivory", 0xf1e6cf), mat("paper_green", 0x3f6b52), mat("paper_red", 0x93303a), mat("paper_kraft", 0xb98a58)]
for i, (gx, gz, w_, h_, d_) in enumerate(((-2.35, 1.5, 0.34, 0.22, 0.26), (-1.98, 1.62, 0.2, 0.28, 0.2), (-2.72, 1.66, 0.24, 0.14, 0.3), (1.5, 1.66, 0.28, 0.18, 0.22), (1.86, 1.78, 0.36, 0.24, 0.26), (2.28, 1.82, 0.2, 0.2, 0.2), (2.62, 1.74, 0.3, 0.13, 0.24))):
    gift(cx + gx, back + gz, w_, h_, d_, papers[(i * 3) % 4], gold if (i * 3) % 4 else mat("ribbon_red", 0x93303a), -0.5 + 0.37 * i)

# --- еловые гирлянды в духе второго фото организатора. Само зеркало в еловой раме будет в коридоре, в зале его нет ---
# Они на стенах и колоннах, которые сверху срезаны, поэтому показываются вместе с потолком
wall_sprigs, wall_lights = Sprigs(), []


wreath = lambda *a, **k: garland(wall_sprigs, wall_lights, rng, *a, **k)




for side_, zc in [(-1, z_) for z_ in YARD_Z] + [(1, z_) for z_ in L["windowsRight"]]:  # гирлянда по арке каждого окна и подоконник
    # по арке — только нить огоньков, лапник с шишками лежит на подоконнике (фото 27.12.2026)
    arch_ = [P(side_ * (w2 + 0.13), 2.0 + 0.79 * math.sin(math.pi * k / 40), zc - 0.79 * math.cos(math.pi * k / 40)) for k in range(41)]
    arch_ = [P(side_ * (w2 + 0.13), 1.0 + k * 0.1, zc - 0.79) for k in range(10)] + arch_ + [P(side_ * (w2 + 0.13), 1.9 - k * 0.1, zc + 0.79) for k in range(10)]
    wall_lights += arch_
    wreath([P(side_ * (w2 + 0.02), 0.95, zc - 0.78), P(side_ * (w2 + 0.02), 0.95, zc + 0.78)], lambda t: P(-side_ * 0.4, 1, 0).normalized(), 120, 0.05, 0.21)
    room.append(box("WALLS", "sill_in", 0.17, 0.035, 1.84, side_ * (w2 - 0.035), 0.885, zc, white, 0.008))

# ---------- столы ----------
runner_m = mat("runner", 0xd9cdb4)
cloth_m, candle_m = mat("cloth", CONFIG["cloth"]), mat("candle", 0xfbf5e4)
TW, TD, TH = L["table"]["w"], L["table"]["d"], L["table"]["h"]
tables, flames, table_glow, table_fir = [], [], [], []


def outline(n, grow, corner=0.07):
    """Точки прямоугольника со скруглёнными углами, равномерно по периметру."""
    hw, hd = TW / 2 + grow, TD / 2 + grow
    r = corner + max(grow, 0)
    pts = []
    for (qx, qy, a0) in ((hw - r, hd - r, 0), (-hw + r, hd - r, 90), (-hw + r, -hd + r, 180), (hw - r, -hd + r, 270)):
        pts += [Vector((qx + r * math.cos(math.radians(a0 + g)), qy + r * math.sin(math.radians(a0 + g)))) for g in range(0, 91, 15)]
    seg = [(pts[i], pts[(i + 1) % len(pts)]) for i in range(len(pts))]
    total = sum((b - a).length for a, b in seg)
    res, k, acc = [], 0, 0.0
    for i in range(n):
        want = total * i / n
        while acc + (seg[k][1] - seg[k][0]).length < want:
            acc += (seg[k][1] - seg[k][0]).length
            k += 1
        a, b = seg[k]
        res.append(a.lerp(b, (want - acc) / max(1e-9, (b - a).length)))
    return res


def cone(p, r_, h_, turn, into=None):
    """Еловая шишка лежит на боку: чешуйки по спирали."""
    axis, up = Vector((math.cos(turn), math.sin(turn), 0.12)).normalized(), Vector((0, 0, 1))
    u = axis.cross(up).normalized()
    v = u.cross(axis)
    vs, fs = [], []
    for k in range(46):
        t, a = k / 45, k * 2.39996
        rr = r_ * math.sin(math.pi * (0.16 + 0.8 * t)) ** 0.8
        d = u * math.cos(a) + v * math.sin(a)
        side = axis.cross(d)
        c = p + axis * (h_ * (t - 0.5))
        i0 = len(vs)
        vs += [c + d * rr * 0.35 - side * rr * 0.3, c + d * rr * 0.35 + side * rr * 0.3, c + d * rr * 1.05 + side * rr * 0.26 + axis * h_ * 0.11, c + d * rr * 1.12 + axis * h_ * 0.15, c + d * rr * 1.05 - side * rr * 0.26 + axis * h_ * 0.11]
        fs.append((i0, i0 + 1, i0 + 2, i0 + 3, i0 + 4))
    (decor if into is None else into).append(add("TABLES", "pine_cone", vs, fs, mat("pine_cone", 0x7a5236)))


for side_, zc in [(-1, z_) for z_ in YARD_Z] + [(1, z_) for z_ in L["windowsRight"]]:  # шишки в лапнике
    for k in range(5):
        cone(P(side_ * (w2 + 0.01), 0.97, zc - 0.62 + k * 0.31 + rng.uniform(-0.05, 0.05)), 0.03, 0.07, rng.uniform(0, 6.28))
for zc in YARD_Z:  # свечи на подоконниках
    for dz_, ch in ((-0.6, 0.17), (-0.47, 0.1), (0.55, 0.13)):
        c = P(-w2 - 0.05, 0.903, zc + dz_)
        decor.append(tube("DECOR", "candle", [c, c + Vector((0, 0, ch - 0.004)), c + Vector((0, 0, ch))], lambda t: 0.034 - 0.004 * max(0, t - 0.9) * 10, 12, candle_m))
        decor.append(tube("DECOR", "wick", [c + Vector((0, 0, ch)), c + Vector((0.002, 0, ch + 0.016))], 0.0022, 4, black))
        flames.append(c + Vector((0, 0, ch + 0.03)))
        glow_points.append(flames[-1])

WINDOW_FLAMES = len(flames)
for t in L["tables"]:
    M = Matrix.Translation(P(t["x"], 0, t["z"])) @ Matrix.Rotation(t["yaw"], 4, "Z")
    n, drop = 160, 0.42
    verts, faces = [], []
    rings = [(-0.02, TH + 0.025, 0), (-0.002, TH + 0.018, 0), (0.004, TH - 0.02, 0.1), (0.01, TH - drop * 0.3, 0.45), (0.02, TH - drop * 0.65, 0.9), (0.034, TH - drop, 1.25)]
    for g, z, wave in rings:
        for i, q in enumerate(outline(n, g)):
            out = q.normalized() * wave * (0.013 * math.sin(i / n * 2 * math.pi * 26 + t["number"]) + 0.007 * math.sin(i / n * 2 * math.pi * 11 + 2 * t["number"]))
            verts.append(M @ Vector((q.x + out.x, q.y + out.y, z)))
    faces.append(tuple(range(n)))
    faces += [(r * n + i, (r + 1) * n + i, (r + 1) * n + (i + 1) % n, r * n + (i + 1) % n) for r in range(len(rings) - 1) for i in range(n)]
    tables.append(add("TABLES", f"T{t['number']:02d}", verts, faces, cloth_m))
    at = lambda name, w, h, d, x, y, z, m, bev=0.0: (lambda o: (setattr(o, "matrix_world", M @ Matrix.Translation(Vector((x, -z, y)))), tables.append(o)))(box("TABLES", name, w, h, d, 0, 0, 0, m, bev))
    at("leg", 0.12, TH - 0.05, 0.12, 0, (TH - 0.05) / 2, 0, wood)
    at("foot", 0.6, 0.04, 0.6, 0, 0.02, 0, wood, 0.01)
    at("runner", TW - 0.62, 0.006, 0.3, 0, TH + 0.027, 0, runner_m)
    for k_ in (-1, 1):  # золотистая кромка дорожки
        at("runner_edge", TW - 0.616, 0.011, 0.008, 0, TH + 0.0275, k_ * 0.142, gold)
    for dx_, ch in ((-0.34, 0.12), (0.0, 0.19), (0.34, 0.14)):
        c = M @ Vector((dx_, 0, TH + 0.03))
        tables.append(tube("TABLES", "candle_plate", [c, c + Vector((0, 0, 0.008))], 0.052, 18, gold))
        tables.append(tube("TABLES", "candle", [c + Vector((0, 0, 0.008)), c + Vector((0, 0, ch - 0.004)), c + Vector((0, 0, ch))], lambda t: 0.033 - 0.004 * max(0, t - 0.9) * 10, 16, candle_m))
        tables.append(tube("TABLES", "wick", [c + Vector((0, 0, ch)), c + Vector((0.002, 0, ch + 0.016))], 0.0022, 4, black))
        fl = c + Vector((0, 0, ch + 0.03))
        flames.append(fl)
        table_glow.append(fl)
    # еловая гирлянда с огоньками вдоль стола — в духе второго фото организатора
    sp = Sprigs()
    axis_, across = (M.to_3x3() @ Vector((1, 0, 0))), (M.to_3x3() @ Vector((0, 1, 0)))
    for i in range(58):
        along = -0.52 + 1.04 * (i + rng.random()) / 58
        a = rng.choice((0, math.pi)) + rng.gauss(0, 0.75)
        d = (axis_ * math.cos(a) + across * math.sin(a) + Vector((0, 0, rng.uniform(0.02, 0.42)))).normalized()
        side = d.cross(Vector((0, 0, 1))).normalized()
        side = (side + Vector((0, 0, rng.uniform(-0.5, 0.5)))).normalized()
        o = M @ Vector((along, 0.02 * math.sin(along * 9) + rng.gauss(0, 0.02), TH + 0.034 + rng.uniform(0, 0.018)))
        ln = rng.uniform(0.11, 0.19) * (1 if abs(along) < 0.42 else 0.8)
        sp.add(o - d * ln * 0.25, d, side, ln, ln * 0.6, ln * 0.18, 2)
        if i % 4 == 0:
            table_glow.append(o + d * ln * 0.5 + Vector((0, 0, 0.02)))
    table_fir.append(sp.build("TABLES", "garland"))
    foliage.remove(table_fir[-1])
    for i in range(9):  # шарики и ягоды в хвое
        along = -0.46 + 0.92 * (i + 0.5) / 9
        big = i % 3 == 1
        ball("bauble", M @ Vector((along, (-1) ** i * rng.uniform(0.035, 0.07), TH + (0.05 if big else 0.042))), 0.021 if big else 0.0095, (gold if i % 2 else mat("bauble_ivory", 0xf2e7cf)) if big else mat("bauble_red", 0x9c3234), 2 if big else 1, tables)

    for i in range(4):
        cone(M @ Vector((-0.42 + 0.28 * i, (-1) ** i * 0.075, TH + 0.045)), 0.022, 0.05, rng.uniform(0, 6.28), tables)

# ---------- стул (образец + расстановка для теней) ----------
# в приложении мягкая часть красится по статусу места, каркас остаётся тёмным
pad_m, frame_m = mat("pad", 0x3f4c47), mat("frame", 0x1c1d1f)


def cushion(w, h, d, r, bend):
    """Мягкая подушка: скруглённый параллелепипед, bend(x, y, z) доводит форму. Координаты приложения."""
    half = (w / 2, h / 2, d / 2)
    lines = [[-q, -q + r, 0, q - r, q] for q in half]
    q = half[0]
    lines[0] = [-q, -q + r * 0.45, -q + r, -q * 0.55, 0, q * 0.55, q - r, q - r * 0.45, q]
    verts, faces, index = [], [], {}

    def vert(p):
        key = tuple(round(c, 5) for c in p)
        if key not in index:
            core = [max(-q + r, min(q - r, c)) for c, q in zip(p, half)]
            off = Vector([a - b for a, b in zip(p, core)])
            if off.length > 1e-6:
                off = off.normalized() * r
            index[key] = len(verts)
            verts.append(P(*bend(*(b + o for b, o in zip(core, off)))))
        return index[key]

    for ax in range(3):
        u, v = [k for k in range(3) if k != ax]
        for sgn in (-1, 1):
            for i in range(len(lines[u]) - 1):
                for j in range(len(lines[v]) - 1):
                    q = []
                    for a, b in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)):
                        p = [0, 0, 0]
                        p[ax], p[u], p[v] = sgn * half[ax], lines[u][a], lines[v][b]
                        q.append(vert(p))
                    faces.append(q)
    return recalc(add("SEATS", "c", verts, faces, pad_m, True))


bow = lambda x, z, k: max(0, 1 - (x / 0.24) ** 2) * k
seat_at = lambda x, y, z: (x * (1 - 0.05 * (z + 0.23)), 0.45 + y + (0.018 * max(0, 1 - (x / 0.22) ** 2) * max(0, 1 - (z / 0.22) ** 2) if y > 0 else 0) - (0.012 * max(0, -z - 0.12) * 8 if y > 0 else 0), z - 0.01)
# спинка охватывает сидящего и чуть отклонена назад, верхние углы скруглены
back_at = lambda x, y, z: (x * (1 - 0.09 * max(0, (y - 0.08) / 0.13)), 0.745 + y - 0.028 * (x / 0.235) ** 4 * (1 if y > 0.1 else 0), 0.222 + z + 0.12 * y - 0.035 * (x / 0.235) ** 2)
pipe_m, shell_m, foot_m = mat("piping", 0x27302c), mat("shell", 0x36423d), mat("chair_foot", 0x101112)


def piping(at_, w, h, r, z, radius, per=4):
    """Кант по шву подушки: труба по скруглённому контуру."""
    pts = []
    for sx_, sy_, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for k in range(per):
            a_ = math.radians(a0 + 90 * k / (per - 1))
            pts.append((sx_ * (w / 2 - r) + r * math.cos(a_), sy_ * (h / 2 - r) + r * math.sin(a_)))
    return tube("SEATS", "c", [P(*at_(x_, y_, z)) for x_, y_ in pts], radius, 4, pipe_m, closed=True)


cp = [
    cushion(0.47, 0.085, 0.46, 0.038, seat_at),
    cushion(0.47, 0.42, 0.062, 0.03, back_at),
    piping(back_at, 0.462, 0.412, 0.05, 0.024, 0.0055),
    piping(lambda x, z, y: seat_at(x, y, z), 0.462, 0.45, 0.05, 0.028, 0.0045),
    grid("SEATS", "c", 6, 3, lambda u, v: P(*back_at((u - 0.5) * 0.36, 0.06 - v * 0.24, 0.0335)), shell_m),
    # по фото: сзади чёрная труба огибает спинку дугой и переходит в задние ножки
    tube("SEATS", "c", [P(x, y, z) for x, y, z in ((-0.205, 0, 0.215), (-0.205, 0.36, 0.19), (-0.205, 0.46, 0.2), (-0.2, 0.56, 0.252))]
         + [P(*back_at(x, y, 0.046)) for x, y in ((-0.198, -0.1), (-0.196, 0.02), (-0.178, 0.075), (-0.135, 0.1), (0.135, 0.1), (0.178, 0.075), (0.196, 0.02), (0.198, -0.1))]
         + [P(x, y, z) for x, y, z in ((0.2, 0.56, 0.252), (0.205, 0.46, 0.2), (0.205, 0.36, 0.19), (0.205, 0, 0.215))], 0.0135, 6, frame_m),
    tube("SEATS", "c", [P(-0.2, 0.535, 0.245), P(0.2, 0.535, 0.245)], 0.009, 5, frame_m),
]
for x in (-0.205, 0.205):  # подпятники и планка сцепки рядов
    for z in (-0.2, 0.215):
        cp.append(tube("SEATS", "c", [P(x, 0, z), P(x, 0.022, z)], 0.018, 7, foot_m))
    cp.append(box("SEATS", "c", 0.022, 0.03, 0.07, x * 1.05, 0.33, -0.12, frame_m))
for x in (-0.205, 0.205):
    cp.append(tube("SEATS", "c", [P(x, 0.42, -0.19), P(x, 0, -0.2)], 0.013, 6, frame_m))
    cp.append(tube("SEATS", "c", [P(x, 0.13, -0.197), P(x, 0.13, 0.205)], 0.009, 5, frame_m))
for z in (-0.19, 0.19):  # рама под сиденьем
    cp.append(tube("SEATS", "c", [P(-0.205, 0.4, z), P(0.205, 0.4, z)], 0.011, 5, frame_m))
chair = join(cp, "chair")
SHADE = dict(frame=0.12, piping=0.5, shell=0.78, chair_foot=0.05)
tint = chair.data.color_attributes.new("bake", "FLOAT_COLOR", "CORNER")
for p in chair.data.polygons:
    for i in p.loop_indices:
        k = SHADE.get(chair.data.materials[p.material_index].name.split(".")[0], 1)
        tint.data[i].color = (k, k, k, 1)
seats = []


# --- прибор: тарелки, салфетка в золотом кольце, вилка, нож, бокал. Образец, приложение расставляет его само ---
def lathe(name, profile, material, seg=20, at_=(0, 0)):
    """Тело вращения: (радиус, высота над столом)."""
    vs = [P(at_[0] + r_ * math.cos(2 * math.pi * k / seg), y, at_[1] + r_ * math.sin(2 * math.pi * k / seg)) for r_, y in profile for k in range(seg)]
    fs = [(i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k) for i in range(len(profile) - 1) for k in range(seg)]
    return recalc(add("TABLES", name, vs, fs, material, True))


plate_m, rim_m, napkin_m, brass = mat("plate", 0xfaf6ec), mat("plate_rim", 0xcda35c), mat("napkin", 0x5d7f6a), mat("brass", 0xc79a4e)
bit = lambda w, h, d, x, y, z, m, bev=0.0: sp_.append(box("TABLES", "bit", w, h, d, x, y, z, m, bev))
sp_ = [
    lathe("plate", [(0.112, 0.013), (0.106, 0.0145), (0.074, 0.006), (0.0005, 0.005)], plate_m, 36),
    lathe("plate_rim", [(0.1145, 0.0125), (0.1135, 0.0148), (0.109, 0.0152)], rim_m, 36),
    lathe("plate2", [(0.076, 0.012), (0.08, 0.019), (0.074, 0.0205), (0.05, 0.0125), (0.0005, 0.0115)], plate_m, 30),
    lathe("plate2_rim", [(0.0805, 0.0185), (0.0785, 0.0215), (0.0755, 0.021)], rim_m, 30),
]
sp_.append(grid("TABLES", "napkin", 12, 8, lambda u, v: P((u - 0.5) * (0.034 + 0.05 * abs(2 * v - 1) ** 1.3), 0.026 + 0.007 * math.sin(math.pi * u) + 0.0025 * math.cos(u * math.pi * 6), (v - 0.5) * 0.165), napkin_m))
sp_.append(tube("TABLES", "ring", [P(0.021 * math.cos(a), 0.031 + 0.011 * math.sin(a), 0) for a in (2 * math.pi * k / 12 for k in range(12))], 0.0035, 5, brass, closed=True))
fx = -0.138
bit(0.008, 0.003, 0.11, fx, 0.003, 0.045, brass, 0.001)
bit(0.021, 0.003, 0.026, fx, 0.0035, -0.02, brass, 0.001)
for k in (-1.5, -0.5, 0.5, 1.5):
    bit(0.003, 0.0025, 0.042, fx + k * 0.0055, 0.004, -0.052, brass)
bit(0.009, 0.004, 0.09, -fx, 0.003, 0.055, brass, 0.001)
bit(0.017, 0.002, 0.11, -fx, 0.003, -0.043, brass, 0.0008)
setting = join(sp_, "setting")
# издалека хватает тарелки с каймой и салфетки
setting_far = join([
    lathe("plate", [(0.108, 0.013), (0.0005, 0.013)], plate_m, 14),
    lathe("rim", [(0.1145, 0.0125), (0.107, 0.0152)], rim_m, 14),
    add("TABLES", "napkin", [P(x_, 0.028, z_) for x_, z_ in ((-0.026, 0.08), (0.026, 0.08), (0.026, -0.08), (-0.026, -0.08))], [(0, 1, 2, 3)], napkin_m),
], "setting_far")
setting_far.hide_render = True
for o in (setting, setting_far):
    tint = o.data.color_attributes.new("bake", "FLOAT_COLOR", "CORNER")
    for p in o.data.polygons:
        c = o.data.materials[p.material_index].node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value
        for i in p.loop_indices:
            tint.data[i].color = c
glass_m = mat("glass", 0xf4f6f2)
goblet = lathe("glass", [(0.0005, 0.002), (0.031, 0.0015), (0.03, 0.004), (0.0045, 0.009), (0.0038, 0.075), (0.012, 0.083), (0.031, 0.108), (0.0345, 0.135), (0.0305, 0.178), (0.0292, 0.178), (0.033, 0.135), (0.0295, 0.11), (0.008, 0.087)], glass_m, 26, (0.112, -0.128))
goblet.name = goblet.data.name = "glass"
laid = []
for q in L["settings"]:
    o = bpy.data.objects.new("laid", setting.data)
    o.matrix_world = Matrix.Translation(P(q["x"], TH + 0.026, q["z"])) @ Matrix.Rotation(q["yaw"], 4, "Z")
    COL["TABLES"].objects.link(o)
    laid.append(o)
setting.hide_render = goblet.hide_render = True
for x_, z_, yaw_ in ((qx + 0.2, qz - 0.62, math.pi + 0.15), (qx - 0.42, qz - 0.66, math.pi - 0.2)):  # два стула у стола на сцене
    o = chair.copy()
    o.data = chair.data.copy()
    o.matrix_world = Matrix.Translation(P(x_, low, z_)) @ Matrix.Rotation(yaw_, 4, "Z")
    COL["STAGE"].objects.link(o)
    o.data.color_attributes.remove(o.data.color_attributes["bake"])
    props.append(o)
for s in L["seats"]:
    o = bpy.data.objects.new(s["id"], chair.data)
    o.matrix_world = Matrix.Translation(P(s["x"], 0, s["z"])) @ Matrix.Rotation(s["yaw"], 4, "Z")
    COL["SEATS"].objects.link(o)
    seats.append(o)
    c = bpy.data.objects.new(f"hit_{s['id']}", None)
    c.empty_display_type, c.empty_display_size = "CUBE", 0.3
    c.matrix_world = Matrix.Translation(P(s["x"], 0.6, s["z"])) @ Matrix.Rotation(s["yaw"], 4, "Z")
    COL["COLLIDERS"].objects.link(c)
row_chairs = []
for q in L["rows"]:  # те же стулья рядами: так они стоят на прогулке
    o = bpy.data.objects.new("row_chair", chair.data)
    o.matrix_world = Matrix.Translation(P(q["x"], 0, q["z"]))
    COL["SEATS"].objects.link(o)
    row_chairs.append(o)
for x_, count_ in ((0.35, 5), (-0.35, 3)):  # лишние стулья стопками у задней стены
    for k in range(count_):
        o = chair.copy()
        o.data = chair.data.copy()
        o.matrix_world = Matrix.Translation(P(x_, 0.002 + k * 0.115, d2 - 0.42 - k * 0.012)) @ Matrix.Rotation(0.03 * (k % 2), 4, "Z")
        COL["STAGE"].objects.link(o)
        o.data.color_attributes.remove(o.data.color_attributes["bake"])
        props.append(o)
chair.hide_render = True

# ---------- свет ----------


for x, z in panels:
    light("AREA", "panel_light", P(x, H - 0.04, z), 33, 0xfffcf6, P(x, 0, z), size=0.6)
for s in (-1, 1):
    light("SPOT", "stage_spot", P(cx + s * 2.2, H - 0.75, front + 2.4), 330, 0xffdcab, P(cx, sh + 1.0, cz), spot_size=1.0, spot_blend=0.9, shadow_soft_size=0.2)
for i in range(7):  # общий свет нитей огоньков
    light("POINT", "strand", P(cx + (i - 3) * 1.0, sh + 1.3, back + 0.62), 13, 0xffb867, shadow_soft_size=0.3)
for i in range(3):
    light("POINT", "canopy_glow", P(cx + (i - 1) * 2.3, H - 0.42, back + 1.6), 15, 0xffc27a, shadow_soft_size=0.3)
# рассеиватели панелей выступают из потолка и светят на него сбоку: без этого он был бы цвета пола
# отсвет пола: от самых досок, иначе на колоннах видна ровная граница света
light("AREA", "ceiling_fill", P(0, 0.03, 0), 295, 0xf1f5ff, P(0, H, 0), size=13)
for x, z in room_lights:  # тёплый свет внутри комнаты
    light("AREA", "room_light", P(x, H - 0.05, z), 40, 0xffd9a8, P(x, 0, z), size=0.7)
def lights_now():
    return {o for o in bpy.data.objects if o.type == "LIGHT"}


steady = lights_now()
for i, f in enumerate(flames[WINDOW_FLAMES:]):
    light("POINT", f"table_candle_{i}", f + Vector((0, 0, 0.05)), 1.1, 0xffb35c, shadow_soft_size=0.1)
banquet_lights = list(lights_now() - steady)
for i, f in enumerate(flames[:WINDOW_FLAMES]):
    light("POINT", f"candle_{i}", f + Vector((0, 0, 0.05)), 1.1, 0xffb35c, shadow_soft_size=0.1)
for tx, tz, k in CONFIG["trees"]:
    light("POINT", "tree_glow", P(cx + tx, sh + 0.5 * k, back + tz + 0.42 * k), 7, 0xffc478, shadow_soft_size=0.35)
scene.world = bpy.data.worlds.new("w")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.004, 0.006, 0.005, 1)


def light_cloud(name, points):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in points], [], [])
    o = bpy.data.objects.new(name, me)
    COL["LIGHTING"].objects.link(o)
    return o


light("POINT", "par_glow", P(cx, H - 0.75, front + 2.2), 26, 0xcdd8ff, shadow_soft_size=0.3)
lights_obj, table_lights, canopy_lights = light_cloud("LIGHTS", glow_points), light_cloud("LIGHTS_TABLES", table_glow), light_cloud("LIGHTS_TOP", glow_canopy + wall_lights)


TBL_NOW = []
FOLT = join(table_fir, "FOLIAGE_TABLES")


def arrange(rows):
    """Столы, как их бронируют, или ряды стульев, как на прогулке"""
    for o in [*(TBL_NOW or tables), FOLT, *laid, *seats, *banquet_lights]:
        o.hide_render = rows
    for o in row_chairs:
        o.hide_render = not rows


arrange(True)

# ---------- запекание ----------
room_props += R.SMALL + R.WOODS
PLAN = R.write_plan("hall")
clashes(room + shut + shut_annex + shut_passage + [o for _, _, objs in R.LOOSE for o in objs] + stage + inner + tables + decor + props + room_props + top)
if "--check" in sys.argv:
    sys.exit()
if any(a.startswith("--shot=") for a in sys.argv):
    R.shots("venue")
    sys.exit()
for o in acrylic + [goblet]:
    o.hide_render = True  # стекло рисует приложение, в свете оно не участвует
def pick(*names):
    """Забрать из мелочей предметы по имени: у них в приложении свой материал."""
    res = [o for o in decor + props if o.name.split(".")[0] in names]
    for q in (decor, props):
        q[:] = [o for o in q if o not in res]
    return res


def lengthwise(objs):
    """Развёртка деревянных деталей в метрах: рисунок дерева идёт вдоль доски."""
    for o in objs:
        while o.data.uv_layers:
            o.data.uv_layers.remove(o.data.uv_layers[0])
        layer = o.data.uv_layers.new(name="grain")
        size = [max(v.co[q] for v in o.data.vertices) - min(v.co[q] for v in o.data.vertices) for q in range(3)]
        long = size.index(max(size))
        off = rng.random(), rng.random()
        for f in o.data.polygons:
            ax = max(range(3), key=lambda q: abs(f.normal[q]))
            cross = [q for q in range(3) if q != long and q != ax] or [q for q in range(3) if q != long]
            for l in f.loop_indices:
                c = o.data.vertices[o.data.loops[l].vertex_index].co
                layer.data[l].uv = (c[cross[0]] / 0.5 + off[0], c[long] / 1.4 + off[1])
    return objs


SPECIAL = [
    join(pick("curtain", "swag", "wing", "over", "veil"), "CLOTH"),
    join(pick("snow"), "SNOW"),
    join(lengthwise(pick("cross_v", "cross_h", "manger_x", "manger_slat", "manger_end", "side_table", "side_apron", "side_leg")), "WOOD"),
    join(pick("crown", "crown_ring", "crown_ball", "tassel", "pedal"), "GOLD"),
]
SHUTS = [join(shut, "DOOR_SHUT"), join(shut_passage, "SHUT_PASSAGE"), join(shut_annex, "SHUT_ANNEX")]
BOOTH_FLOOR, NURSERY_FLOOR = join([carpet_b], "CARPET_BOOTH"), join([tiles_n], "VEINED_NURSERY")
# штукатурка отдельно от гладкого (рамы, плинтус, телевизоры): фактуру стен приложение кладёт только на неё
rough = lambda o: o.data.materials[0].name in ("wall", "wall_back", "pillar", "room", "pilaster", "booth_wall")
smooth, smooth_in = [o for o in room if not rough(o)], [o for o in inner if not rough(o)]
room, inner = [o for o in room if rough(o)], [o for o in inner if rough(o)]
TRIM, TRIM_IN = join(smooth, "TRIM"), join(smooth_in, "TRIM_INNER")
ROOM, STG, INNER, TBL, DEC, TOP = join(room, "ROOM"), join(stage, "STAGE"), join(inner, "INNER"), join(tables, "TABLES"), join(decor + props + room_props, "DECOR"), join(top, "TOP")
WALLFOL = wall_sprigs.build("LIGHTING", "FOLIAGE_TOP")
foliage.remove(WALLFOL)
FOL, ACR = join(foliage, "FOLIAGE"), join(acrylic, "GLASS_LECTERN")
TBL_NOW.append(TBL)
FLOOR = join([floor], "FLOOR")
FLOOR_ROWS = FLOOR.copy()  # тот же пол, но с тенями от рядов
FLOOR_ROWS.data = FLOOR.data.copy()
FLOOR_ROWS.name = FLOOR_ROWS.data.name = "FLOOR_ROWS"
COL["FLOOR"].objects.link(FLOOR_ROWS)
FLOOR_ROWS.hide_render = True
log(f"геометрия: комната {len(ROOM.data.polygons)}, столы {len(TBL.data.polygons)}, декор {len(DEC.data.polygons)}, потолок {len(TOP.data.polygons)}, стул {len(chair.data.polygons)}")


unwrap(ROOM, 0.002)
unwrap(TBL, 0.002)
unwrap(INNER, 0.003)
unwrap(STG, 0.003)
# зал со столами: пол и сами столы; всё остальное видно в основном на прогулке и запекается с рядами
arrange(False)
bake_texture(FLOOR, BIG * 3 // 4, True, 0.6)
bake_texture(TBL, BIG)
FOLT.data.color_attributes.active_color = FOLT.data.color_attributes.new("bake", "FLOAT_COLOR", "POINT")
bake_vertices(FOLT, True, 0)
arrange(True)
FLOOR.hide_render, FLOOR_ROWS.hide_render = True, False
bake_texture(FLOOR_ROWS, BIG, True, 0.6)
bake_texture(STG, BIG, rays=0.75)
bake_texture(ROOM, BIG * 3 // 4)
bake_texture(INNER, BIG * 3 // 4)
for o in (TRIM, TRIM_IN):
    unwrap(o, 0.003)
    bake_texture(o, BIG // 2)
unwrap(TOP, 0.002)
bake_texture(TOP, BIG * 3 // 4, rays=0.75)
for o in (BOOTH_FLOOR, NURSERY_FLOOR):
    unwrap(o, 0.01)
    bake_texture(o, BIG // 8)
scene.cycles.samples = SAMPLES

for o, only, passes in ((DEC, False, 0), *((q, False, 0) for q in SHUTS), *((q, False, {"CLOTH": 2, "SNOW": 3}.get(q.name, 0)) for q in SPECIAL), (FOL, True, 0), (WALLFOL, True, 0)):
    o.data.color_attributes.active_color = o.data.color_attributes.new("bake", "FLOAT_COLOR", "POINT" if only else "CORNER")
    bake_vertices(o, only, passes)

ART = R.art_mesh("ART_HALL")
LEAVES = R.split_loose()

# ---------- картинки ----------
if not NO_PICTURES:
    arrange(False)  # на картинках накрытые столы
    FLOOR.hide_render, FLOOR_ROWS.hide_render = False, True


def camera(name, p, target, lens):
    c = bpy.data.objects.new(name, bpy.data.cameras.new(name))
    c.location = p
    c.rotation_euler = (Vector(target) - Vector(p)).to_track_quat("-Z", "Y").to_euler()
    c.data.lens = lens
    COL["CAMERAS"].objects.link(c)
    return c


def render(cam, path, w, h, samples):
    if NO_PICTURES:
        return
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = (w // 3, h // 3) if QUICK else (w, h)
    scene.cycles.samples = 24 if QUICK else samples
    s = scene.render.image_settings
    s.file_format, s.quality = "WEBP", 82
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    log(f"кадр {os.path.basename(path)}")


# огоньки видны в кадре как маленькие светящиеся шарики
bm = bmesh.new()
for p in glow_points + glow_canopy + wall_lights:
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.011, matrix=Matrix.Translation(p))
me = bpy.data.meshes.new("bulbs")
bm.to_mesh(me)
bm.free()
me.materials.append(mat("bulb", 0xffcf87, emit=14))
bulbs = bpy.data.objects.new("bulbs", me)
COL["LIGHTING"].objects.link(bulbs)

# запекание закончено: на картинках ветки прозрачны и для камеры
show_leaf_shape()

hero = camera("hero", P(0.2, 1.74, 1.95), P(0, 1.2, back), 29)
hero.data.dof.use_dof = True
hero.data.dof.focus_distance = 1.95 - back - 1.2
hero.data.dof.aperture_fstop = 1.1  # свечи на переднем плане уходят в мягкое боке
render(hero, os.path.join(ROOT, "public", "hall.webp"), 1080, 1080, 160)
cut = camera("preview", P(0, 19.5, 16.5), P(0, 0, 0.3), 36)
TOP.visible_camera = WALLFOL.visible_camera = canopy_lights.visible_camera = False
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.0052, 0.0086, 0.0065, 1)
render(cut, os.path.join(OUT, "venue-preview.webp"), 1200, 1000, 96)

# ---------- здание и двор ----------
for o in bpy.data.objects:  # зал и его свет больше не нужны в кадре
    o.hide_render = True
B = CONFIG["building"]
bw, bl, bz, eav, rise = B["w"] / 2, B["l"], B["front"], B["eaves"], B["rise"]
plaster, red, iron = mat("plaster", 0xefe8d6), mat("plinth_red", 0xb23a2c), mat("iron", 0x2a201d)
solid_ext, thin_ext = [], []
# силуэт фронтона по фотографии: (доля полуширины от края, доля подъёма)
def shoulder(t):
    """Круглая дуга ската, t: 0 у карниза, 1 у конька."""
    return 0.84 * (1 - (1 - t) ** 2.1) ** 0.6


GABLE = [(0, 0), (0.012, 0.13)] + [(t, shoulder(t)) for t in (0.04, 0.08, 0.14, 0.22, 0.32, 0.44, 0.56, 0.68, 0.78)] + [(0.84, 0.86), (0.89, 0.905), (0.925, 0.96), (0.96, 0.99), (1, 1)]
half = [(-bw + a * bw, eav + q * rise) for a, q in GABLE]
profile = half + [(-x, y) for x, y in half[-2::-1]]


def curve(x):
    """Крыша: та же дуга, но чуть ниже фронтона — он закрывает её торец."""
    t = max(0.0, 1 - abs(x) / bw)
    return eav + rise * shoulder(t) - 0.32 * min(1, t / 0.05)


def gable(z, th, name):
    n = len(profile)
    v = [P(-bw, 0, z), P(bw, 0, z)] + [P(x, y, z) for x, y in profile[::-1]]
    v += [P(q.x, q.z, -q.y - th) for q in [Vector(k) for k in v]]
    m = n + 2
    solid_ext.append(recalc(add("EXTERIOR", name, v, [tuple(range(m)), tuple(range(2 * m - 1, m - 1, -1))] + [(i, (i + 1) % m, m + (i + 1) % m, m + i) for i in range(m)], plaster)))
    cap = [P(x, y + 0.03, zz) for x, y in profile for zz in (z + 0.07, z - th - 0.07)]
    o = add("ROOF", "cap", cap, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(n - 1)], red)
    thin_ext.append(o)


gable(bz, 0.3, "gable_front")
gable(bz - bl, 0.3, "gable_back")
for s in (-1, 1):
    solid_ext.append(recalc(add("WALLS", "side", [P(s * (bw - 0.02), 0, bz - 0.1), P(s * (bw - 0.02), 0, bz - bl), P(s * (bw - 0.02), eav, bz - bl), P(s * (bw - 0.02), eav, bz - 0.1)], [(0, 1, 2, 3) if s > 0 else (3, 2, 1, 0)], plaster)))
    solid_ext.append(box("WALLS", "plinth", 0.1, 0.55, bl, s * (bw + 0.03), 0.275, bz - bl / 2, red))
    thin_ext.append(tube("ROOF", "gutter", [P(s * (bw + 0.3), eav - 0.12, bz - 0.35), P(s * (bw + 0.3), eav - 0.12, bz - bl + 0.3)], 0.055, 6, plaster))
    thin_ext.append(tube("ROOF", "downpipe", [P(s * (bw + 0.28), eav - 0.14, bz - 0.5), P(s * (bw + 0.07), eav - 0.4, bz - 0.5), P(s * (bw + 0.07), 0.1, bz - 0.5)], 0.045, 6, plaster))
solid_ext.append(box("WALLS", "plinth_front", 2 * bw + 0.12, 0.55, 0.1, 0, 0.275, bz + 0.03, red))

# металлочерепица: волна поперёк ската и ступень через каждые 35 см
roof_m = mat("roof", 0xb8201c, rough=0.9)
nt = roof_m.node_tree
uvn, sep, wave, step_, mx_, hue = nt.nodes.new("ShaderNodeUVMap"), nt.nodes.new("ShaderNodeSeparateXYZ"), nt.nodes.new("ShaderNodeMath"), nt.nodes.new("ShaderNodeMath"), nt.nodes.new("ShaderNodeMath"), nt.nodes.new("ShaderNodeVectorMath")
uvn.uv_map = "tiles"
wave.operation, step_.operation, mx_.operation, hue.operation = "SINE", "FRACT", "MULTIPLY_ADD", "SCALE"
nt.links.new(uvn.outputs[0], sep.inputs[0])
nt.links.new(sep.outputs[0], wave.inputs[0])
nt.links.new(sep.outputs[1], step_.inputs[0])
sh_ = nt.nodes.new("ShaderNodeMapRange")  # тень под кромкой листа
sh_.inputs["From Max"].default_value, sh_.inputs["To Min"].default_value, sh_.inputs["To Max"].default_value = 0.35, 0.55, 1.0
nt.links.new(step_.outputs[0], sh_.inputs[0])
mx_.inputs[1].default_value, mx_.inputs[2].default_value = 0.2, 0.85
nt.links.new(wave.outputs[0], mx_.inputs[0])
both = nt.nodes.new("ShaderNodeMath")
both.operation = "MULTIPLY"
nt.links.new(mx_.outputs[0], both.inputs[0])
nt.links.new(sh_.outputs[0], both.inputs[1])
hue.inputs[0].default_value = lin(0xc4241f)[:3]
nt.links.new(both.outputs[0], hue.inputs["Scale"])
nt.links.new(hue.outputs[0], nt.nodes["Principled BSDF"].inputs["Base Color"])
NU = 48
roof = grid("ROOF", "roof", NU, 4, lambda u, v: P((u - 0.5) * 2 * (bw + 0.32), (curve((u - 0.5) * 2 * bw) if abs(u - 0.5) < 0.499 else eav - 0.1), bz - 0.28 - v * (bl - 0.56)), roof_m)
arc = [0.0]
for i in range(NU):
    arc.append(arc[-1] + (roof.data.vertices[(i + 1) * 5].co - roof.data.vertices[i * 5].co).length)
tl = roof.data.uv_layers.new(name="tiles")
for lp_ in roof.data.loops:
    i, j = divmod(lp_.vertex_index, 5)
    d = abs(arc[i] - arc[NU // 2])
    tl.data[lp_.index].uv = (j / 4 * bl / 0.19 * 2 * math.pi, -d / 0.35)
for q in roof.data.polygons:
    if q.normal.z < 0:
        q.flip()

glass, frame_e = mat("window_glow", 0xffc27c, emit=1.15), mat("window_frame", 0x2a2422)


def arch_window(z, y, w, h):
    x = bw + 0.012
    r = w / 2
    rim = [(z + r, y)] + [(z + r * math.cos(a), y + h - r + r * math.sin(a)) for a in (math.pi * i / 14 for i in range(15))] + [(z - r, y)]
    o = add("WINDOWS", "window", [P(x, yy, zz) for zz, yy in rim], [tuple(range(len(rim)))], glass)
    if o.data.polygons[0].normal.x < 0:
        o.data.polygons[0].flip()
    thin_ext.append(o)
    thin_ext.append(tube("WINDOWS", "frame", [P(x + 0.02, yy, zz) for zz, yy in rim], 0.035, 4, frame_e, closed=True))
    for k in (-1, 0, 1):
        zz = z + k * w / 4
        thin_ext.append(tube("WINDOWS", "bar", [P(x + 0.02, y, zz), P(x + 0.02, y + h - r + math.sqrt(r * r - (k * w / 4) ** 2), zz)], 0.016, 4, frame_e))
    for yy in (y + h * 0.3, y + h - r):
        thin_ext.append(tube("WINDOWS", "bar", [P(x + 0.02, yy, z - r), P(x + 0.02, yy, z + r)], 0.018, 4, frame_e))


for i in range(5):
    zc = bz - 4.2 - i * 2.35
    arch_window(zc, 0.9, 1.7, 1.95)
    light("AREA", "window_spill", P(bw + 0.15, 1.8, zc), 16, 0xffbe78, P(bw + 3, 0, zc), size=1.3)
# вход с красным козырьком
dz = bz - bl + 5.2
solid_ext.append(box("DOORS", "door", 0.1, 2.4, 1.5, bw + 0.03, 1.35, dz, mat("door", 0x6d2a20), 0.02))
solid_ext.append(box("DOORS", "porch", 1.7, 0.16, 2.4, bw + 0.85, 0.08, dz, mat("stone", 0xb9a08c)))
canopy_e = grid("DOORS", "awning", 14, 3, lambda u, v: P(bw + v * 1.35, 2.75 + 0.62 * math.sin(u * math.pi) - 0.1 * v, dz + (u - 0.5) * 2.5), red)
thin_ext.append(canopy_e)
for s in (-1, 1):
    thin_ext.append(tube("DOORS", "post", [P(bw + 1.3, 0, dz + s * 1.2), P(bw + 1.3, 2.7, dz + s * 1.2)], 0.035, 6, iron))
# крест от пристройки до самого верха фронтона (фото 22.12.2026)
wood_x = mat("cross_wood", 0x3b2a26)
thin_ext += [box("EXTERIOR", "cross", 0.24, 4.2, 0.12, 0, eav + rise - 1.95, bz + 0.12, wood_x), box("EXTERIOR", "cross", 1.75, 0.22, 0.12, 0, eav + rise - 1.35, bz + 0.13, wood_x)]

# пристройка перед фронтоном: белые стены, кирпичный цоколь, бордовая вальмовая крыша; одно окно со скошенным низом
AX0, AX1, AD, AH = -7.6, 2.7, 2.3, 2.75
tile_m, brick_m = mat("roof_annex", 0x5e2a30, 0.8), mat("brick", 0x6b2f28)
nt = brick_m.node_tree
br, tc = nt.nodes.new("ShaderNodeTexBrick"), nt.nodes.new("ShaderNodeTexCoord")
br.inputs["Scale"].default_value, br.inputs["Brick Width"].default_value, br.inputs["Row Height"].default_value, br.inputs["Mortar Size"].default_value = 1, 0.26, 0.08, 0.008
for k, h_ in (("Color1", 0x74342b), ("Color2", 0x5b2722), ("Mortar", 0x3a1f1c)):
    br.inputs[k].default_value = lin(h_)
rot = nt.nodes.new("ShaderNodeMapping")
rot.inputs["Rotation"].default_value = (math.pi / 2, 0, 0)  # ряды кирпича идут по высоте
nt.links.new(tc.outputs["Object"], rot.inputs[0])
nt.links.new(rot.outputs[0], br.inputs["Vector"])
nt.links.new(br.outputs[0], nt.nodes["Principled BSDF"].inputs["Base Color"])
acx, aw_ = (AX0 + AX1) / 2, AX1 - AX0
solid_ext.append(box("WALLS", "annex", aw_, AH, AD, acx, AH / 2, bz + AD / 2, plaster))
solid_ext.append(box("WALLS", "annex_plinth", aw_ + 0.08, 0.6, AD + 0.04, acx, 0.3, bz + AD / 2 + 0.02, brick_m))
OV, RT = 0.35, 1.35  # свес и подъём крыши
xa, xb, zf = AX0 - OV, AX1 + OV, bz + AD + OV
rv = [P(xa, AH, bz), P(xa, AH, zf), P(xb, AH, zf), P(xb, AH, bz), P(xa + 2.1, AH + RT, bz + 0.05), P(xb - 2.1, AH + RT, bz + 0.05)]
solid_ext.append(recalc(add("ROOF", "annex_roof", rv, [(0, 1, 4), (1, 2, 5, 4), (2, 3, 5), (0, 3, 2, 1), (0, 4, 5, 3)], tile_m)))
for p0, p1 in ((rv[1], rv[4]), (rv[2], rv[5]), (rv[4], rv[5])):
    thin_ext.append(tube("ROOF", "annex_ridge", [p0, p1], 0.07, 6, tile_m))
for k in range(1, 7):  # ступени черепицы
    t = k / 7
    thin_ext.append(tube("ROOF", "annex_step", [rv[1].lerp(rv[4], t), rv[2].lerp(rv[5], t)], 0.022, 4, tile_m))
thin_ext.append(tube("ROOF", "annex_gutter", [P(xa, AH - 0.03, zf + 0.03), P(xb, AH - 0.03, zf + 0.03)], 0.055, 6, plaster))
zw = bz + AD + 0.012
annex_glass = mat("window_annex", 0xffc27c, emit=0.6)
panes = [[(-6.9, 0.95), (-5.2, 0.95), (-5.2, 2.35), (-6.9, 2.35)], [(-4.5, 0.95), (-2.8, 0.95), (-2.8, 2.35), (-4.5, 2.35)], [(-2.0, 0.95), (-1.5, 0.95), (0.6, 1.75), (0.6, 2.35), (-2.0, 2.35)]]
for q in panes:
    thin_ext.append(add("WINDOWS", "annex_window", [P(x, y, zw) for x, y in q], [tuple(range(len(q)))], annex_glass))
    thin_ext.append(tube("WINDOWS", "annex_frame", [P(x, y, zw + 0.02) for x, y in q], 0.045, 4, frame_e, closed=True))
    mid = (q[0][0] + q[1][0]) / 2 if len(q) == 4 else -0.7
    thin_ext.append(tube("WINDOWS", "annex_bar", [P(mid, 0.95 if len(q) == 4 else 1.27, zw + 0.02), P(mid, 2.35, zw + 0.02)], 0.025, 4, frame_e))

# деревянная вывеска на двух белых столбах; надписи — с самой вывески
SX, SZ = 3.1, bz + 3.0
plank, letter = mat("sign_wood", 0x3a2a22, 0.8), mat("sign_text", 0xe9e2d2, emit=0.25)
for s in (-1.22, 1.22):
    thin_ext.append(tube("EXTERIOR", "sign_post", [P(SX + s, 0, SZ), P(SX + s, 2.95, SZ)], 0.075, 8, plaster))
top_board = [(-1.16, 2.05), (1.16, 2.05), (1.16, 2.72), (0, 2.92), (-1.16, 2.72)]
n5 = len(top_board)
thin_ext.append(recalc(add("EXTERIOR", "sign_board", [P(SX + x, y, SZ + d) for d in (0.04, -0.04) for x, y in top_board], [tuple(range(n5)), tuple(range(2 * n5 - 1, n5 - 1, -1))] + [(i, n5 + i, n5 + (i + 1) % n5, (i + 1) % n5) for i in range(n5)], plank)))
for y, h_ in ((1.84, 0.27), (1.5, 0.3), (1.17, 0.25)):
    thin_ext.append(box("EXTERIOR", "sign_board", 2.32, h_, 0.07, SX, y, SZ, plank))
for txt, y, size_ in (("христианская миссия", 2.66, 0.115), ("«СПАСЕНИЕ»", 2.51, 0.135), ("ДОМ МОЛИТВЫ", 2.2, 0.255), ("ПЯТНИЦА 18:00", 1.8, 0.135), ("СУББОТА 17:00", 1.52, 0.125), ("(молодежное)", 1.4, 0.095), ("ВОСКРЕСЕНИЕ 10:00", 1.13, 0.135)):
    t_ = lettering("EXTERIOR", "sign_text", txt, size_, letter, P(SX, y, SZ + 0.052))
    if t_:
        thin_ext.append(t_)

# ограда и ворота
FZ = bz + 3.6
GX0, GX1 = 7.6, 12.6


def rail(x0, z0, x1, z1, base=0.55, top_=1.5, arches=True):
    a, b = Vector((x0, z0)), Vector((x1, z1))
    ln, yaw = (b - a).length, -math.atan2(z1 - z0, x1 - x0)
    c = (a + b) / 2
    solid_ext.append(box("EXTERIOR", "fence_base", ln, base, 0.26, c.x, base / 2, c.y, plaster, yaw=yaw))
    if arches:
        solid_ext.append(box("EXTERIOR", "fence_foot", ln, 0.2, 0.32, c.x, 0.1, c.y, red, yaw=yaw))
    for y in (base + 0.1, top_ - 0.14):
        thin_ext.append(tube("EXTERIOR", "rail", [P(a.x, y, a.y), P(b.x, y, b.y)], 0.018, 4, iron))
    n = max(2, round(ln / 0.17))
    for i in range(n + 1):
        q = a.lerp(b, i / n)
        if not arches:
            thin_ext.append(tube("EXTERIOR", "picket", [P(q.x, base, q.y), P(q.x, top_ - 0.14, q.y)], 0.011, 4, iron))
            continue
        # рисунок ограды: дуга на два прута, затем три прута с навершиями, средний выше
        k = i % 5
        thin_ext.append(tube("EXTERIOR", "picket", [P(q.x, base, q.y), P(q.x, top_ + (0, 0, 0.02, 0.12, 0.02)[k], q.y)], 0.012, 4, iron))
        if k == 0 and i < n:
            w = a.lerp(b, (i + 1) / n) - q
            thin_ext.append(tube("EXTERIOR", "loop", [P(q.x + w.x * (0.5 - 0.5 * math.cos(t)), top_ + 0.09 * math.sin(t), q.y + w.y * (0.5 - 0.5 * math.cos(t))) for t in (math.pi * m / 6 for m in range(7))], 0.012, 4, iron))
        elif k > 1:
            thin_ext.append(box("EXTERIOR", "finial", 0.045, 0.035, 0.045, q.x, top_ + (0.03, 0.13, 0.03)[k - 2], q.y, iron))


rail(-10.5, FZ, 5.9, FZ)
rail(GX1 + 0.12, FZ, 21, FZ)
rail(21, FZ, 21, bz - bl + 2)
for x in (6.0, GX0, GX1):
    thin_ext.append(box("EXTERIOR", "gate_post", 0.2, 2.0, 0.2, x, 1.0, FZ, iron))
gc, gw = (GX0 + GX1) / 2, GX1 - GX0
thin_ext.append(box("EXTERIOR", "gate_plate", gw - 0.2, 0.62, 0.05, gc, 0.42, FZ, iron))
ga = lambda x: 1.65 + 0.72 * math.cos((x - gc) / gw * math.pi) ** 1.5
for off, r in ((0, 0.03), (-0.17, 0.018)):
    thin_ext.append(tube("EXTERIOR", "gate_arc", [P(gc + (t / 24 - 0.5) * (gw - 0.2), ga(gc + (t / 24 - 0.5) * (gw - 0.2) * 0.999) + off, FZ) for t in range(25)], r, 5, iron))
for i in range(27):
    x = GX0 + 0.2 + (gw - 0.4) * i / 26
    thin_ext.append(tube("EXTERIOR", "gate_bar", [P(x, 0.7, FZ), P(x, ga(x) - 0.05, FZ)], 0.03 if i in (6, 13, 20) else 0.012, 4, iron))
thin_ext += [box("EXTERIOR", "gate_cross", 0.04, 0.62, 0.03, gc, 2.68, FZ, iron), box("EXTERIOR", "gate_cross", 0.32, 0.04, 0.03, gc, 2.78, FZ, iron)]

# плитка, газон, деревья
pav = mat("pavers", 0xb99a86)
nt = pav.node_tree
br, tc = nt.nodes.new("ShaderNodeTexBrick"), nt.nodes.new("ShaderNodeTexCoord")
br.inputs["Scale"].default_value, br.inputs["Brick Width"].default_value, br.inputs["Row Height"].default_value, br.inputs["Mortar Size"].default_value = 1, 0.5, 0.25, 0.012
for k, h_ in (("Color1", 0xc9ab95), ("Color2", 0xb07f6c), ("Mortar", 0x7d6a5e)):
    br.inputs[k].default_value = lin(h_)
nt.links.new(tc.outputs["Object"], br.inputs["Vector"])
nt.links.new(br.outputs[0], nt.nodes["Principled BSDF"].inputs["Base Color"])
flat = lambda name, x0, z0, x1, z1, y, m: plane("EXTERIOR", name, [P(x0, y, z1), P(x1, y, z1), P(x1, y, z0), P(x0, y, z0)], m)
ground = [flat("yard", bw, bz - bl, 21, FZ, 0.02, pav), flat("walk", -10.5, bz, bw, FZ, 0.02, pav), flat("street", -22, FZ, 14.5, FZ + 5.9, 0.015, pav), flat("lawn", -30, -32, 40, 42, 0, mat("grass", 0x4a5f38))]
gm = MATS["grass"].node_tree
gn, gr = gm.nodes.new("ShaderNodeTexNoise"), gm.nodes.new("ShaderNodeValToRGB")
gn.inputs["Scale"].default_value, gn.inputs["Detail"].default_value = 90, 6
gr.color_ramp.elements[0].position, gr.color_ramp.elements[1].position = 0.35, 0.68
gr.color_ramp.elements[0].color, gr.color_ramp.elements[1].color = lin(0x35492a), lin(0x64784a)
gm.links.new(gn.outputs[0], gr.inputs[0])
gm.links.new(gr.outputs[0], gm.nodes["Principled BSDF"].inputs["Base Color"])
leaf = [mat("leaf_a", 0x243a26), mat("leaf_b", 0x2d4a2f)]
for x, z, h_ in ((-15, 4, 7), (-16, -6, 9), (14, -21, 11), (19.5, -20, 12.5), (6, -23, 9), (24.5, -14, 10), (25, 3, 6), (-15, -16, 10)):
    v, f, mi = [], [], []
    for i in range(3200):
        t = rng.random() ** 0.8
        rr = (1.6 if h_ > 9 else 2.6) * math.sin(math.pi * min(1, t * 0.86 + 0.1)) ** 0.7 * math.sqrt(rng.uniform(0.45, 1))
        a = rng.uniform(0, 2 * math.pi)
        c = P(x + rr * math.cos(a), 0.9 + t * h_, z + rr * math.sin(a))
        i0 = len(v)
        v += [c + Vector([rng.uniform(-0.27, 0.27) for _ in range(3)]) for _ in range(3)]
        f.append((i0, i0 + 1, i0 + 2))
        mi.append(rng.randrange(2))
    o = add("EXTERIOR", "tree_ext", v, f, leaf[0])
    o.data.materials.append(leaf[1])
    o.data.polygons.foreach_set("material_index", mi)
    thin_ext.append(o)
    thin_ext.append(tube("EXTERIOR", "trunk_ext", [P(x, 0, z), P(x, h_ * 0.7, z)], 0.14, 6, wood))

# окрестности — по спутниковому снимку Google Карт (22.12.2026): слева большой мощёный двор, справа
# соседский дом с красной крышей, позади сад с оградой и деревья. Место и размеры сняты на глаз, высоты условные.
# позади — площадка, белый бордюр, низкая ограда из прямых прутьев и сад (фото 22.12.2026)
rail(-20, bz - bl - 5, 21, bz - bl - 5, 0.2, 1.05, arches=False)
rail(21, bz - bl + 2, 21, bz - bl - 5, 0.2, 1.05, arches=False)
ground.append(flat("yard_back", -bw, bz - bl - 5, 21, bz - bl, 0.018, pav))
rail(-22, FZ, -10.5, FZ)
wall_out = [("yard_wall", 0.24, 1.9, 30, -22, -2.8), ("yard_wall", 2, 1.9, 0.24, -21, -17.8)]
for nm, w, h, d, x, z in wall_out:
    solid_ext.append(box("EXTERIOR", nm, w, h, d, x, h / 2, z, plaster))
ground.append(flat("yard_left", -22, bz - bl - 5, -bw, FZ, 0.02, pav))
# дорога перед церковью и тротуар с бордюром
asphalt = mat("asphalt", 0x4a4b4f)
ground.append(flat("road", -60, FZ + 6, 60, FZ + 12.5, 0.012, asphalt))
for z in (FZ + 5.9, FZ + 12.6):
    solid_ext.append(box("EXTERIOR", "curb", 120, 0.14, 0.16, 0, 0.07, z, mat("curb", 0xb9b6ae)))
roof_old = mat("roof_old", 0x8e2f2a)


def hut(x, z, w, d, h, rise_, windows):
    """Дом с вальмовой крышей."""
    solid_ext.append(box("EXTERIOR", "hut", w, h, d, x, h / 2, z, plaster))
    e, rg = 0.45, max(0.3, (max(w, d) - min(w, d)) / 2)
    X, Z = w / 2 + e, d / 2 + e
    ridge = [(-rg, 0), (rg, 0)] if w >= d else [(0, -rg), (0, rg)]
    v = [P(x + a, h, z + b) for a, b in ((-X, -Z), (X, -Z), (X, Z), (-X, Z))] + [P(x + a, h + rise_, z + b) for a, b in ridge]
    f = [(0, 1, 5, 4), (1, 2, 5), (2, 3, 4, 5), (3, 0, 4)] if w >= d else [(0, 1, 4), (1, 2, 5, 4), (2, 3, 5), (3, 0, 4, 5)]
    solid_ext.append(recalc(add("ROOF", "hut_roof", v, f + [(0, 3, 2, 1)], roof_old)))
    for wx, wz, along in windows:
        thin_ext.append(box("WINDOWS", "hut_window", 1.1 if along else 0.06, 1.2, 0.06 if along else 1.1, x + wx, 1.7, z + wz, glass))


hut(31, -5, 9.5, 11, 3.1, 2.5, [(-4.76, -2.4, False), (-4.76, 2.2, False), (-2, 5.51, True), (2, 5.51, True)])
solid_ext.append(box("EXTERIOR", "chimney", 0.6, 1.7, 0.6, 32.4, 5.4, -6, plaster))

# вечер: холодное небо, тёплые окна и подсветка
light("SUN", "dusk", P(0, 30, 30), 1.1, 0xb9cbe6, P(-9, 0, -4), angle=0.35)
light("SPOT", "gable_light", P(1.8, 5.0, bz + 5.5), 420, 0xffdcae, P(0, 5.4, bz), spot_size=2.2, spot_blend=1, shadow_soft_size=0.3)
light("POINT", "gate_lamp", P(gc, 3.6, FZ + 2.2), 170, 0xffcf96, shadow_soft_size=0.25)
light("POINT", "door_lamp", P(bw + 0.9, 2.55, dz), 90, 0xffc98a, shadow_soft_size=0.2)
bg = scene.world.node_tree.nodes["Background"]
wn = scene.world.node_tree
sky_c, sky_s, sky_r = wn.nodes.new("ShaderNodeTexCoord"), wn.nodes.new("ShaderNodeSeparateXYZ"), wn.nodes.new("ShaderNodeValToRGB")
wn.links.new(sky_c.outputs["Generated"], sky_s.inputs[0])
wn.links.new(sky_s.outputs[2], sky_r.inputs[0])
SKY = [(0.0, 0xc79a86), (0.07, 0xa98d92), (0.2, 0x66789a), (0.5, 0x2f4469), (1.0, 0x1a2947)]  # те же цвета — в hall-scene.ts
sky_r.color_ramp.elements[0].color, sky_r.color_ramp.elements[1].color = lin(SKY[0][1]), lin(SKY[-1][1])
for pos_, col_ in SKY[1:-1]:
    sky_r.color_ramp.elements.new(pos_).color = lin(col_)
wn.links.new(sky_r.outputs[0], bg.inputs[0])
bg.inputs[1].default_value = 0.85
EXT, ROOF, IRON = join(solid_ext + ground, "BUILDING"), join([roof], "ROOF"), join(thin_ext, "DETAILS")
render(camera("facade", P(20.5, 3.0, 27), P(6.2, 3.0, 0), 34), os.path.join(OUT, "venue-facade.webp"), 1200, 900, 96)

# ---------- выгрузка ----------
bpy.data.objects.remove(bulbs)
for o in bpy.data.objects:
    o.hide_render = False
chair.hide_render = setting.hide_render = setting_far.hide_render = True
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "venue.blend"), compress=True)
final["chair"], final["setting"], final["setting_far"] = (baked_material(n + "_tint") for n in ("chair", "setting", "setting_far"))
final["glass"] = final["GLASS_LECTERN"] = mat("clear", 0xffffff)
use_baked()
FLOOR["layout"], FLOOR["plan"] = L["hash"], PLAN["hash"]


export("venue.glb", (FLOOR, FLOOR_ROWS, ROOM, TRIM, TRIM_IN, *SHUTS, *LEAVES, ART, BOOTH_FLOOR, NURSERY_FLOOR, STG, INNER, TBL, FOLT, DEC, *SPECIAL, FOL, WALLFOL, TOP, ACR, chair, setting, setting_far, goblet, lights_obj, table_lights, canopy_lights))
