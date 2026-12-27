"""
Люди для зала: персонаж для прогулки (со скелетом) и гости за столами (уже сидят). Запуск: npm run people:build

Основа — открытые данные MakeHuman (CC0): тело, лица, одежда, причёски, кожа. Скачать их: npm pack ara3d-data (версия 0.32; для --hands подходит и 1.0.0),
распаковать и указать папку package/assets в MAKEHUMAN_ASSETS. В Git их нет, лежит только результат.
Персонажи собирательные и не изображают участников; кто как сидит, от данных гостя не зависит.

Результат: public/models/person_<имя>.glb, внутри:
  walk_<имя>       фигура со скелетом в спокойной стойке, ступни на полу, смотрит в −Z
  sit_<имя>        сидит на стуле из модели зала, подробная
  sit_<имя>_far    то же издалека
Формы для прогулки (ладони вместе, указательный палец, закрытые глаза) пишутся в .cache/hands_<имя>.json, в модель их
добавляет compress.mts. Обновить только их: npm run people:hands.
"""
import gzip, io, json, math, os, struct, sys, time
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SRC = os.environ["MAKEHUMAN_ASSETS"]
ONLY = [a for a in sys.argv[1:] if not a.startswith("-")]
t0 = time.time()
log = lambda m: print(f"[{time.time() - t0:5.1f}s] {m}", flush=True)

# пол фигуры, доля роста (0…1), кожа и её тон, причёска и цвет волос, одежда, обувь, брови, глаза, поворот головы, борода
PEOPLE = {
    "a": dict(sex="male", tall=0.48, skin="young_caucasian_male", tone=(226, 178, 150), hair="short01", color=(62, 46, 36), outfit="male_casualsuit02", knit="wine", trousers=(40, 46, 62), shoes="shoes04", brow="008", face={"head/head-oval": 0.5, "nose/nose-scale-horiz-decr": 0.4, "chin/chin-width-decr": 0.2}, eyes="brown", look=20, hands="clasp", beard=0.16, walk=True),
    "b": dict(sex="female", tall=0.5, skin="young_caucasian_female", tone=(238, 197, 174), hair="long01", color=(66, 45, 35), outfit="male_casualsuit02", knit="cream", skirt=(104, 34, 42), shoes="shoes03", brow="011", face={"head/head-oval": 0.7, "chin/chin-width-decr": 0.5, "nose/nose-scale-horiz-decr": 0.5, "nose/nose-point-up": 0.3, "mouth/mouth-lowerlip-volume-incr": 0.2}, eyes="brown", look=-22, hands="knees", walk=True),
    "c": dict(sex="male", tall=0.5, skin="young_caucasian_male2", tone=(230, 184, 158), hair="short04", color=(104, 78, 56), outfit="male_casualsuit02", knit="grey", trousers=(46, 48, 58), shoes="shoes04", brow="012", face={"head/head-oval": 0.4, "nose/nose-hump-decr": 0.4, "nose/nose-scale-horiz-decr": 0.3}, eyes="grey", look=-30, hands="one", beard=0.08, walk=True, apart=True),
    "d": dict(sex="female", tall=0.55, skin="young_caucasian_female2", tone=(236, 192, 168), hair="toigo_curled_under_bob", color=(96, 66, 46), outfit="male_casualsuit02", knit="fir", skirt=(60, 56, 60), shoes="shoes03", brow="010", face={"head/head-oval": 0.4, "chin/chin-width-decr": 0.5, "nose/nose-scale-horiz-decr": 0.5, "nose/nose-scale-vert-decr": 0.3}, eyes="brownlight", look=26, hands="clasp", walk=True, apart=True),
    "e": dict(sex="male", tall=0.52, skin="young_caucasian_male", tone=(226, 180, 152), hair="short02", color=(38, 31, 28), outfit="male_casualsuit05", shoes="shoes01", brow="004", face={"head/head-oval": 0.3, "nose/nose-scale-horiz-decr": 0.2}, eyes="darkbrown", look=10, hands="one", beard=0.85, walk=True, apart=True),
    "f": dict(sex="female", tall=0.56, skin="young_caucasian_female", tone=(240, 200, 178), hair="ponytail01", color=(134, 98, 66), outfit="male_casualsuit02", knit="blue", skirt=(44, 54, 78), shoes="shoes03", brow="011", face={"head/head-oval": 0.6, "chin/chin-width-decr": 0.4, "nose/nose-point-up": 0.4, "nose/nose-scale-horiz-decr": 0.5}, eyes="blue", look=-12, hands="knees", walk=True, apart=True),
    # дядя Коля, который прибирает в церкви: серая жилетка поверх тёмной толстовки, чёрные спортивные брюки, короткая седая стрижка и борода.
    # Одежда и стрижка — с фото организатора, лицо собирательное, как и у всех
    "k": dict(sex="male", old=0.42, tall=0.62, skin="middleage_caucasian_male", tone=(222, 176, 150), hair=None, crop=0.86, color=(88, 81, 76), outfit="male_casualsuit02", vest=(80, 89, 94), lining=(136, 148, 140), hoodie=(50, 46, 48), trousers=(26, 26, 29), piping=(150, 152, 156), boots=(34, 32, 34), shoes="shoes01", brow="008", face={"head/head-oval": 0.3, "nose/nose-scale-horiz-incr": 0.15, "head/head-age-decr": 0.2}, eyes="grey", look=0, hands="one", beard=0.66, tache=0.56, walk=True, apart=True, seated=False),
    # Брат Анатолий: чёрная кожаная куртка, джинсы. Лицо тоже собирательное
    "j": dict(sex="male", tall=0.56, skin="young_caucasian_male2", tone=(222, 176, 148), hair="short02", color=(34, 27, 24), outfit="male_casualsuit02", leather=(30, 29, 31), shirt=(206, 202, 194), trousers=(40, 48, 66), boots=(34, 30, 30), shoes="shoes01", brow="004", face={"head/head-oval": 0.4, "chin/chin-width-incr": 0.25, "nose/nose-scale-horiz-decr": 0.15}, eyes="brown", look=0, hands="one", beard=0.42, walk=True, apart=True, seated=False),
    # Эдик из студии: чёрный пуховик, тёмные волосы. Он сам попросил добавить его; лицо при этом собирательное, с фотографий ничего не взято
    "m": dict(sex="male", tall=0.55, skin="young_caucasian_male", tone=(224, 178, 150), hair="short02", color=(40, 30, 26), outfit="male_casualsuit02", puffer=(30, 31, 35), shirt=(58, 60, 66), trousers=(36, 38, 44), boots=(26, 26, 28), shoes="shoes01", brow="004", face={"head/head-oval": 0.55, "nose/nose-scale-horiz-decr": 0.25, "chin/chin-width-decr": 0.15}, eyes="darkbrown", look=0, hands="one", beard=0.42, tache=0.5, walk=True, apart=True, seated=False),
    # Брат Александр: оливковая суконная рубашка-куртка с отложным воротником и карманами, серая водолазка, светлые брюки. Лицо собирательное
    "s": dict(sex="male", old=0.12, tall=0.54, skin="young_caucasian_male2", tone=(228, 180, 154), hair="short02", trim=0.5, color=(98, 84, 70), outfit="male_casualsuit02", overshirt=(90, 92, 72), shirt=(158, 157, 158), trousers=(168, 152, 134), boots=(66, 52, 42), shoes="shoes01", brow="012", face={"head/head-oval": 0.25, "nose/nose-scale-horiz-decr": 0.1}, eyes="grey", look=0, hands="one", beard=0.36, tache=0.3, walk=True, apart=True, seated=False),
}
# одежда скромная: у девушек свитер и юбка почти до пола, у парней рубашка или свитер и брюки; коротких и открытых вещей нет
# у всех чуть полнее щёки и крупнее глаза: у заготовок впалые лица
SOFT = {"head/head-fat-incr": 0.1, "eyes/l-eye-scale-incr": 0.25, "eyes/r-eye-scale-incr": 0.25, "chin/chin-bones-decr": 0.35, "chin/chin-jaw-drop-decr": 0.3}
# свитера с узором: основа, узор, вторая нитка
YARN = {"grey": ((92, 94, 98), (240, 236, 226), (166, 44, 50)), "wine": ((126, 34, 42), (240, 230, 210), (214, 178, 120)), "cream": ((232, 222, 200), (150, 44, 48), (52, 92, 68)), "fir": ((36, 82, 60), (238, 230, 212), (190, 60, 56)), "blue": ((62, 92, 124), (240, 236, 226), (196, 214, 226))}
# лёгкая улыбка и спокойные брови: без них лица у заготовок хмурые
MIMIC = "expression/units/caucasian/"
SMILE = {MIMIC + "mouth-corner-puller": 0.24, "mouth/mouth-angles-up": 0.25, MIMIC + "eye-left-slit": 0.08, MIMIC + "eye-right-slit": 0.08}
YOUTH = dict(female=0.34, male=0.24)  # доля юношеских черт: у заготовки «young» лицо тридцатилетних
TYPES = dict(Uint32Array="<u4", Uint8Array="u1", Float32Array="<f4", Uint16Array="<u2")


class Pack:
    def __init__(self, path):
        raw = gzip.open(os.path.join(SRC, path)).read()
        n = struct.unpack("<I", raw[4:8])[0]
        head = json.loads(raw[8 : 8 + n].rstrip(b"\0 "))
        self.meta = head["meta"]
        self.a = {q["name"]: np.frombuffer(raw, TYPES[q["type"]], q["length"], 8 + n + q["offset"]) for q in head["arrays"]}


BASE, TARGETS = Pack("base.pack"), Pack("targets.pack")
BONES = {b["name"]: b for b in BASE.meta["bones"]}
ORDER = [b["name"] for b in BASE.meta["bones"]]
NV = BASE.meta["vertexCount"]


def shaped(p):
    v = BASE.a["positions"].reshape(-1, 3).astype(np.float64).copy()
    young = v.copy()
    T = TARGETS.a

    def add(name, k, v=v):
        start, count, scale = TARGETS.meta["targets"][name][:3]
        s = slice(start, start + count)
        # и номера вершин, и сдвиги записаны разностями с предыдущим
        pull = lambda c: np.cumsum((T[c + "hi"][s].astype(np.int32) << 8 | T[c + "lo"][s]).astype(np.uint16).astype(np.int16).astype(np.int64)).astype(np.uint16).astype(np.int16)
        np.add.at(v, np.cumsum(T["idx"][s].astype(np.int64)), np.stack([pull(c) for c in "xyz"], 1) * scale * k)

    sex, tall = p["sex"], p["tall"]
    k = tall * 2 - 1
    old = p.get("old", 0)
    for age, share in (("young", 1 - old), ("old", old)):
        if share:
            body = f"{sex}-{age}-averagemuscle-averageweight"
            add(f"macrodetails/caucasian-{sex}-{age}", share)
            add(f"macrodetails/universal-{body}", share)
            add(f"macrodetails/height/{body}-{'max' if k > 0 else 'min'}height", abs(k) * share)
    # голова подростка, подогнанная по размеру и месту, подмешивается к взрослой: крупнее глаза, легче челюсть и нос
    add(f"macrodetails/caucasian-{sex}-child", 1, young)
    add(f"macrodetails/universal-{sex}-child-averagemuscle-averageweight", 1, young)
    J = BASE.meta["joints"]
    low, high = v[J["neck02____head"]].mean(0)[1], v[J["jaw____tail"]].mean(0)[1]
    m = np.clip((v[:, 1] - low) / (high - low), 0, 1)
    skull = m[:13380] == 1
    a, b = young[:13380][skull], v[:13380][skull]
    size = np.sqrt(((b - b.mean(0)) ** 2).sum() / ((a - a.mean(0)) ** 2).sum())
    v += ((young - a.mean(0)) * size + b.mean(0) - v) * (m * m * (3 - 2 * m) * YOUTH[sex] * (1 - old))[:, None]
    calm = {"eyebrows/eyebrows-angle-up": 0.85 if sex == "female" else 0.35}  # без нахмуренных бровей
    for name, q in {**SMILE, **SOFT, **calm, **p.get("face", {})}.items():
        add(name, q)
    return cosy(v)


def cosy(v):
    """Тёплые пропорции: у заготовки мелкая голова и длинные руки и ноги, в игре такой человек кажется тощим и чужим."""
    J = BASE.meta["joints"]
    at = lambda b: v[J[f"{b}____head"]].mean(0)
    ease = lambda t: (lambda q: q * q * (3 - 2 * q))(np.clip(t, 0, 1))
    neck, head, hip, floor = at("neck01"), at("head"), at("upperleg01.L"), v[:13380, 1].min()
    arms = {s: (at(f"upperarm01.{s}"), at(f"wrist.{s}")) for s in "LR"}
    out = v.copy()
    # голова крупнее, шея переходит плавно
    k = ease((v[:, 1] - neck[1]) / (head[1] - neck[1]))[:, None]
    out += (v - np.array([0, neck[1] + (head[1] - neck[1]) * 0.55, head[2]])) * 0.15 * k
    # ноги короче на 7 %
    legs = (v[:, 1] < hip[1]) & (np.abs(v[:, 0]) < 2.6)
    out[legs, 1] = hip[1] - (hip[1] - v[legs, 1]) * 0.93
    # руки короче на 9 %: сдвиг вдоль руки, кисть остаётся своего размера
    for a, b in arms.values():
        long = np.linalg.norm(b - a)
        d = (b - a) / long
        t = (v - a) @ d
        mine = (np.abs(v[:, 0]) > abs(a[0]) * 0.98) & (v[:, 0] * a[0] > 0) & (v[:, 1] > floor + 4) & (v[:, 1] < neck[1])
        out[mine] -= (np.clip(t[mine], 0, long) * 0.09)[:, None] * d
    return out


# ---------- скелет ----------
def turn(a, b):
    """Кратчайший поворот направления a в b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    w, c = np.cross(a, b), a @ b
    K = np.array([[0, -w[2], w[1]], [w[2], 0, -w[0]], [-w[1], w[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


def spin(axis, deg):
    axis, a = np.asarray(axis, float) / np.linalg.norm(axis), math.radians(deg)
    K = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    return np.eye(3) + math.sin(a) * K + (1 - math.cos(a)) * K @ K


class Rig:
    def __init__(self, v):
        J = BASE.meta["joints"]
        self.head = {b: v[J[BONES[b]["head"]]].mean(0) for b in ORDER}
        self.tail = {b: v[J[BONES[b]["tail"]]].mean(0) for b in ORDER}

    def solve(self, aims, spins):
        """aims: кость → куда смотрит её хвост; spins: кость → поворот вокруг оси мира или вдоль кости («own»)."""
        self.R, self.o = {}, {}

        def visit(b):
            if b in self.R:
                return
            up = BONES[b]["parent"]
            if up:
                visit(up)
                Rp, op, hp = self.R[up], self.o[up], self.head[up]
            else:
                Rp, op, hp = np.eye(3), self.head[b], self.head[b]
            R = Rp
            d = Rp @ (self.tail[b] - self.head[b])
            if b in aims:
                R = turn(d, np.asarray(aims[b], float)) @ R
            for axis, deg in spins.get(b, ()):
                R = spin(R @ (self.tail[b] - self.head[b]) if isinstance(axis, str) else axis, deg) @ R
            self.R[b], self.o[b] = R, op + Rp @ (self.head[b] - hp)

        for b in ORDER:
            visit(b)
        Rs = np.stack([self.R[b] for b in ORDER])
        off = np.stack([self.o[b] - self.R[b] @ self.head[b] for b in ORDER])
        return Rs, off


def skin_matrix():
    """Веса основы плотной таблицей: вершина × кость."""
    w = np.zeros((NV, len(ORDER)), np.float32)
    off = BASE.a["wOff"]
    row = np.repeat(np.arange(NV), np.diff(off))
    np.add.at(w, (row, BASE.a["wBone"]), BASE.a["wVal"])
    s = w.sum(1, keepdims=True)
    w = np.where(s > 0, w / np.maximum(s, 1e-6), 0)
    w[s[:, 0] == 0, ORDER.index("root")] = 1
    return w


WEIGHTS = skin_matrix()

# упрощённый скелет приложения: сюда сливаются веса мелких костей
SLIM = ["root", "spine03", "spine01", "neck01", "head"] + [f"{b}.{s}" for s in "LR" for b in ("clavicle", "upperarm01", "lowerarm01", "wrist", "upperleg01", "lowerleg01", "foot", "toe1-1")]


def slim_of(b):
    side = b[-2:] if b[-2:] in (".L", ".R") else ""
    if b.startswith("toe"):
        return "toe1-1" + side
    while b not in SLIM:
        b = BONES[b]["parent"]
    return b


SLIM_OF = np.array([SLIM.index(slim_of(b)) for b in ORDER])


def fingers(spins, side, curl):
    """Пальцы чуть согнуты: в покое кисть не растопырена."""
    for f in range(2, 6):
        for k, q in ((1, 0.8), (2, 1.0), (3, 0.7)):
            spins[f"finger{f}-{k}.{side}"] = [("bend", curl * q * (0.85 + 0.1 * f))]


def pose(rig, kind, look=0.0, slope=0.17, hands="knees"):
    aims, spins = {}, {}
    for s, k in (("L", 1), ("R", -1)):
        if kind == "stand":
            aims[f"upperarm01.{s}"] = aims[f"upperarm02.{s}"] = (k * 0.2, -1, -0.03)
            aims[f"lowerarm01.{s}"] = aims[f"lowerarm02.{s}"] = (k * 0.1, -1, 0.17)
            aims[f"wrist.{s}"] = (k * 0.02, -1, 0.2)
            aims[f"upperleg01.{s}"] = aims[f"upperleg02.{s}"] = (k * 0.035, -1, 0.0)
            aims[f"lowerleg01.{s}"] = aims[f"lowerleg02.{s}"] = (k * 0.015, -1, -0.03)
        else:
            aims[f"upperarm01.{s}"] = aims[f"upperarm02.{s}"] = (k * 0.2, -1, 0.3)
            aims[f"lowerarm01.{s}"] = aims[f"lowerarm02.{s}"] = (-k * 0.3, -0.8, 1)
            aims[f"wrist.{s}"] = (-k * 0.25, -0.42, 1)
            spins[f"lowerarm02.{s}"] = [("own", k * 45)]
            spins[f"wrist.{s}"] = [("own", k * 40)]
            if hands == "clasp" or (hands == "one" and s == "R"):  # ладони сложены на коленях
                aims[f"upperarm01.{s}"] = aims[f"upperarm02.{s}"] = (k * 0.26, -1, 0.22)
                aims[f"lowerarm01.{s}"] = aims[f"lowerarm02.{s}"] = (-k * 0.52, -0.66 + (0.08 if k < 0 else 0), 0.82)
                aims[f"wrist.{s}"] = (-k * 0.6, -0.42, 0.72)
            aims[f"upperleg01.{s}"] = aims[f"upperleg02.{s}"] = (k * 0.13, -slope, 1)
            aims[f"lowerleg01.{s}"] = aims[f"lowerleg02.{s}"] = (k * 0.02, -1, 0.06 - (0.22 if hands != "knees" and k > 0 else 0))
            aims[f"foot.{s}"] = rig.tail[f"foot.{s}"] - rig.head[f"foot.{s}"]
        fingers(spins, s, 16 if kind == "stand" else 12)
    if kind != "stand":
        spins["spine04"] = [((1, 0, 0), 4), ((0, 1, 0), look * 0.25)]
        spins["neck01"] = [((1, 0, 0), 5), ((0, 1, 0), look * 0.4)]
        spins["head"] = [((1, 0, 0), 3), ((0, 1, 0), look * 0.6)]
    # сгиб пальца — вокруг оси, перпендикулярной пальцу и ладони
    for b, q in list(spins.items()):
        if q and q[0][0] == "bend":
            s = b[-1]
            across = rig.head[f"finger5-1.{s}"] - rig.head[f"finger2-1.{s}"]
            spins[b] = [(across, q[0][1] * (1 if s == "L" else -1), "local")]
    return aims, spins


def solve(rig, kind, look=0.0, slope=0.17, hands="knees"):
    aims, spins = pose(rig, kind, look, slope, hands)
    local = {b: q[0] for b, q in spins.items() if len(q) and len(q[0]) == 3}
    rest = {b: q for b, q in spins.items() if b not in local}
    rig.solve(aims, rest)
    # оси пальцев заданы в покое: переводим их поворотом кисти
    for b, (axis, deg, _) in local.items():
        rest[b] = [(rig.R[f"wrist.{b[-1]}"] @ axis, deg)]
    return rig.solve(aims, rest)


# ---------- части персонажа ----------
def proxy(path, v, hidden):
    p = Pack(f"proxies/{path}.pack")
    refs, w = p.a["refs"].reshape(-1, 3), p.a["weights"].reshape(-1, 3)
    scale = np.array([abs(v[q[0]][i] - v[q[1]][i]) / q[2] if q else 1.0 for i, q in enumerate(p.meta["scale"])])
    pos = (v[refs] * w[..., None]).sum(1) + p.a["offsets"].reshape(-1, 3) * scale
    skin = (WEIGHTS[refs] * np.clip(w, 0, 1)[..., None]).sum(1)
    skin /= np.maximum(skin.sum(1, keepdims=True), 1e-6)
    hidden[p.a["deleteVerts"]] = True
    fv, fu = p.a["faceVerts"].reshape(-1, 4).astype(np.int64), p.a["faceUVs"].reshape(-1, 4).astype(np.int64)
    return dict(pos=pos, skin=skin, fv=fv, fu=fu, size=p.a["faceSizes"], uv=p.a["uvs"].reshape(-1, 2).astype(np.float64), meta=p.meta)


def triangles(part):
    """Четырёхугольники → треугольники; размер грани 3 или 4."""
    if "tv" in part:
        return part["tv"], part["tu"]
    fv, fu, tri = part["fv"], part["fu"], part.get("size")
    quad = np.ones(len(fv), bool) if tri is None else tri == 4
    tv = np.concatenate([fv[:, :3], fv[quad][:, [0, 2, 3]]])
    tu = np.concatenate([fu[:, :3], fu[quad][:, [0, 2, 3]]])
    return tv, tu


ATLAS = (2048, 1024)
TILE = dict(skirt=(0, 704, 960, 320), outfit=(0, 0, 960, 1024), face=(960, 0, 704, 704), hair=(1664, 0, 384, 704), hands=(960, 704, 320, 320), shoes=(1280, 704, 256, 320), eyes=(1536, 704, 192, 192), brow=(1728, 704, 320, 192), lash=(1728, 896, 320, 128), extra=(0, 880, 960, 144))


def tile(atlas, name, uv, path, tint=None, focus=None):
    """Нужный кусок картинки — в свою клетку общего листа. Возвращает новую развёртку."""
    im = Image.open(os.path.join(SRC, "textures", path)).convert("RGBA")
    if isinstance(tint, dict):  # ровные брюки без потёртостей
        a = np.asarray(im).astype(np.float32)
        a[..., :3] = np.clip(a[..., :3].mean(-1, keepdims=True), 45, 85) / 65 * tint["plain"]
        im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    elif name == "hair":  # от картинки остаются только пряди, цвет — естественный
        a = np.asarray(im).astype(np.float32)
        g = a[..., :3] @ np.array([0.3, 0.59, 0.11])
        some = a[..., 3] > 128
        g = np.clip(g / max(g[some].mean(), 1), 0.35, 2.4) ** 0.62
        g = np.where(a[..., 3] < 150, np.minimum(g, 1.1), g)  # край прядей без светлой каймы
        a[..., :3] = np.clip(g[..., None] ** np.array([1.0, 1.08, 1.16]) * tint, 0, 255)
        im = Image.fromarray(a.astype(np.uint8))
    elif tint is not None and name == "outfit":
        a = np.asarray(im).astype(np.float32)
        k = np.clip((150 - a[..., :3].mean(-1, keepdims=True)) / 40, 0, 1)  # белая рубашка остаётся белой
        a[..., :3] = np.clip(a[..., :3] * (1 + (np.asarray(tint) - 1) * k), 0, 255)
        im = Image.fromarray(a.astype(np.uint8))
    uv = uv - np.floor(uv.min(0) + 1e-4)  # часть причёсок уходит в соседнюю клетку повторения
    lo, hi = np.clip(uv.min(0) - 0.004, 0, 1), np.clip(uv.max(0) + 0.004, 0, 1)
    x, y, w, h = TILE[name]
    pad = 3
    box = (lo[0] * im.width, (1 - hi[1]) * im.height, hi[0] * im.width, (1 - lo[1]) * im.height)
    if name in ("hair", "brow", "lash"):  # цвет под прозрачностью — свой, без светлой каймы
        a = np.asarray(im).astype(np.float32)
        solid = a[..., 3] > 128
        a[a[..., 3] < 40, :3] = a[solid][:, :3].mean(0) if solid.any() else 60
        if name != "hair":
            a[..., :3] = tint
            a[..., 3] = np.clip(a[..., 3] * (1.15 if name == "brow" else 0.7), 0, 255)
        im = Image.fromarray(a.astype(np.uint8))
    else:
        im.putalpha(255)
    pic = im.resize((w, h), Image.LANCZOS, box)
    k = (uv - lo) / (hi - lo)
    if focus is not None:  # лицу — большая часть клетки, затылку и шее — остальное; растяжение без разрывов
        a, b = np.clip((np.array(focus) - lo) / (hi - lo), 0.01, 0.99)
        knots = [(np.array([0, a[i], b[i], 1]), np.array([0, 0.11, 0.89, 1])) for i in range(2)]
        big = np.asarray(im.crop([round(q) for q in box])).astype(np.float32)
        for axis, n, (src, dst) in ((1, w, knots[0]), (0, h, knots[1])):
            t = (np.arange(n) + 0.5) / n
            t = np.interp(t, dst, src) if axis == 1 else 1 - np.interp(1 - t, dst, src)
            t = np.clip(t * big.shape[axis] - 0.5, 0, big.shape[axis] - 1.001)
            i = t.astype(int)
            f = (t - i)[(None, slice(None), None) if axis == 1 else (slice(None), None, None)]
            big = np.take(big, i, axis) * (1 - f) + np.take(big, i + 1, axis) * f
        pic = Image.fromarray(np.clip(big, 0, 255).astype(np.uint8))
        k = np.stack([np.interp(k[:, i], *knots[i]) for i in range(2)], 1)
    if name == "hair":  # запас по краю прядей: на стыках развёртки не видно щелей
        pic.putalpha(pic.getchannel("A").filter(ImageFilter.MaxFilter(5)))
    if name == "eyes":  # живой блик
        a = np.asarray(pic).astype(np.float32)
        yy, xx = np.mgrid[0:h, 0:w]
        a[..., :3] = (a[..., :3] * 0.62 + a[..., :3].mean(-1, keepdims=True) * 0.38) * (0.93, 0.9, 0.87)
        for cx, cy in ((0.71, 0.3), (0.29, 0.7)):  # тень от века сверху
            t = np.clip((cy * h + 0.02 * h - yy) / (w * 0.13), 0, 1) * (np.hypot(xx - cx * w, yy - cy * h) < w * 0.29)
            a[..., :3] *= (1 - 0.62 * t)[..., None]
        for cx, cy in ((0.71, 0.3), (0.29, 0.7)):
            d = np.hypot(xx - (cx - 0.03) * w, yy - (cy - 0.035) * h)
            a[..., :3] += 235 * np.clip(1.6 - d / (w * 0.011), 0, 1)[..., None]
        pic = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    atlas.paste(pic, (x, y))
    return np.stack([(x + pad + k[:, 0] * (w - 2 * pad)) / ATLAS[0], (y + pad + (1 - k[:, 1]) * (h - 2 * pad)) / ATLAS[1]], 1)


PEAKS = ["x...", "xx.x", "xxxx"]
DOTS = ["o.", ".o"]
FLAKE = ["......x......", "...x.xxx.x...", "...xx.x.xx...", ".x..x.x.x..x.", "..x..xxx..x..", ".xxxxx.xxxxx.", "..x..xxx..x..", ".x..x.x.x..x.", "...xx.x.xx...", "...x.xxx.x...", "......x......"]
BAND = [*PEAKS[::-1], ".", *DOTS, ".", *FLAKE, ".", *DOTS, ".", *PEAKS]


def upper(part, tv, tu, v):
    """Какие треугольники — верх одежды: куски развёртки, лежащие выше пояса."""
    root = np.arange(len(part["uv"]))
    for _ in range(300):
        new = root.copy()
        np.minimum.at(new, tu.ravel(), np.repeat(root[tu].min(1), 3))
        new = new[new]
        if (new == root).all():
            break
        root = new
    piece, cy = root[tu[:, 0]], part["pos"][tv].mean(1)[:, 1]
    waist = v[BASE.meta["joints"]["upperleg01.L____head"]].mean(0)[1] + 0.7
    top = np.zeros(len(tv), bool)
    for g in np.unique(piece):
        top[piece == g] = np.median(cy[piece == g]) > waist
    return top


def long_skirt(v, hidden, sweater):
    """Длинная юбка: ярусная юбка заготовки без верха, подол опущен почти до пола, пояс спрятан под свитер."""
    mine = np.zeros(NV, bool)
    q = proxy("outfit_toigo_dress_with_tiered_skirt", v, mine)
    tv, tu = triangles(q)
    hem = sweater["pos"][np.unique(sweater["fv"])][:, 1].min()
    keep = q["pos"][tv][:, :, 1].min(1) < hem + 0.7
    tv, tu = tv[keep], tu[keep]
    pos = q["pos"].copy()
    low, floor = pos[np.unique(tv)][:, 1].min(), v[:13380, 1].min()
    k = np.clip((hem - pos[:, 1]) / (hem - low), 0, 1)
    pos[:, 1] -= k * (low - floor - 0.95)
    tuck = np.clip((pos[:, 1] - hem + 0.5) / 0.7, 0, 1)[:, None]
    mid = v[BASE.meta["joints"]["root____head"]].mean(0)
    pos[:, [0, 2]] += (mid[[0, 2]] - pos[:, [0, 2]]) * 0.1 * tuck
    hidden[mine & (v[:NV, 1] < hem)] = True
    return dict(pos=pos, skin=q["skin"], tv=tv, tu=tu, uv=q["uv"])


def knit(atlas, part, tv, flat, index, v, yarn):
    """Связать свитер: узор считается по месту на теле, поэтому полосы сходятся на боках и рукавах."""
    J = BASE.meta["joints"]
    at = lambda b: v[J[f"{b}____head"]].mean(0)
    pos, skin = part["pos"], part["skin"]
    top = upper(dict(part, uv=flat), tv, index, v)
    arm = [np.array([b.startswith(("upperarm", "lowerarm", "wrist", "finger", "metacarpal")) and b.endswith(s) for b in ORDER]) for s in (".L", ".R")]
    sleeve = [skin[:, m].sum(1)[tv].mean(1) > 0.5 for m in arm]
    ST, RW = 0.115, 0.095  # петля: ширина и высота, дм
    base, one, two = (np.array(c, float) for c in YARN[yarn])
    lines = np.zeros((len(BAND), 52), int)  # 52 делится на ширину всех мотивов: 1, 2, 4, 13
    for i, q in enumerate(BAND):
        lines[i] = [".xo".index(q[c % len(q)]) for c in range(52)]
    hem = pos[np.unique(tv[top])][:, 1].min()

    def stitch(c, t, side):
        if side is None:
            mid = at("spine03")
            ang = np.arctan2(c[:, 0], c[:, 2] - mid[2] + 0.1)
            col = ang / (2 * math.pi) * 78 + 6.5
            row = (at("upperarm01.L")[1] - 0.35 - c[:, 1]) / RW
            rib = c[:, 1] < hem + 0.55
        else:
            along, ang, long = round_arm(at, side, c)
            col = ang / (2 * math.pi) * 39
            row = (along - 0.35) / RW
            rib = along > long - 0.5
        ri, ci = np.floor(row).astype(int), np.floor(col).astype(int)
        code = np.where((ri >= 0) & (ri < len(BAND)), lines[np.clip(ri, 0, len(BAND) - 1), ci % 52], 0)
        code = np.where((ri >= len(BAND) + 3) & (ri % 5 == 0) & ((ci + (ri // 5 % 2) * 3) % 6 == 0), 1, code)
        code = np.where(rib, 0, code)
        rgb = np.stack([base, one, two])[code]
        fx, fy = col - ci, row - ri
        light = 0.86 + 0.18 * np.sin(math.pi * fx) * (0.75 + 0.25 * np.cos(2 * math.pi * (fy - np.abs(fx - 0.5))))  # «косичка» петли
        light = np.where(rib, 0.74 + 0.3 * np.abs(np.sin(math.pi * col / 2)), light)
        return rgb * light[:, None]

    brush(atlas, pos, tv, flat, index, np.flatnonzero(top), sleeve, stitch)


def round_arm(at, side, c):
    """Где точка рукава: сколько от плеча вниз, угол вокруг руки и длина руки"""
    s = "LR"[side]
    A, B = at(f"upperarm01.{s}"), at(f"wrist.{s}")
    d = (B - A) / np.linalg.norm(B - A)
    e = np.cross(d, (0, 0, 1.0))
    e /= np.linalg.norm(e)
    m = c - A
    return m @ d, np.arctan2(m @ e, m @ np.cross(d, e)), np.linalg.norm(B - A)


def brush(atlas, pos, tv, flat, index, chosen, sleeve, colour):
    """Раскрасить верх одежды по месту на теле. colour(точки, треугольник, рукав) → цвета"""
    img = np.asarray(atlas).astype(np.float32).copy()
    done = np.zeros(img.shape[:2], bool)
    x, y, w, h = TILE["outfit"]
    for t in chosen:
        q = flat[index[t]] * ATLAS
        lo, hi = np.floor(q.min(0)).astype(int) - 1, np.ceil(q.max(0)).astype(int) + 2
        lo, hi = np.maximum(lo, (x, y)), np.minimum(hi, (x + w, y + h))
        if (hi <= lo).any():
            continue
        yy, xx = np.mgrid[lo[1] : hi[1], lo[0] : hi[0]]
        a, b = q[1] - q[0], q[2] - q[0]
        det = a[0] * b[1] - a[1] * b[0]
        if abs(det) < 1e-9:
            continue
        dx, dy = xx + 0.5 - q[0][0], yy + 0.5 - q[0][1]
        u, k = (dx * b[1] - dy * b[0]) / det, (a[0] * dy - a[1] * dx) / det
        slack = 1.2 / max(1.0, abs(det) ** 0.5)
        hit = (u >= -slack) & (k >= -slack) & (u + k <= 1 + slack)
        if not hit.any():
            continue
        P = pos[tv[t]]
        c = P[0] + u[hit][:, None] * (P[1] - P[0]) + k[hit][:, None] * (P[2] - P[0])
        px, py = xx[hit], yy[hit]
        img[py, px, :3] = colour(c, t, next((s for s in (0, 1) if sleeve[s][t]), None))
        done[py, px] = True
    for _ in range(4):  # запас вокруг кусков, чтобы на швах не было каймы
        for ax, d in ((0, 1), (0, -1), (1, 1), (1, -1)):
            near = np.roll(done, d, ax) & ~done
            near[:, x + w :] = False
            img[near] = np.roll(img, d, ax)[near]
            done |= near
    atlas.paste(Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)))


def leather(atlas, part, tv, flat, index, v, p):
    """Кожаная куртка поверх кроя свитера: отвороты, косая молния, карманы, погоны, строчка. Блики — от складок и формы тела"""
    J = BASE.meta["joints"]
    at = lambda b: v[J[f"{b}____head"]].mean(0)
    pos, skin = part["pos"], part["skin"]
    top = upper(dict(part, uv=flat), tv, index, v)
    arm = [np.array([b.startswith(("upperarm", "lowerarm", "wrist", "finger", "metacarpal")) and b.endswith(s) for b in ORDER]) for s in (".L", ".R")]
    sleeve = [skin[:, m].sum(1)[tv].mean(1) > 0.5 for m in arm]
    # сглаженные нормали: блеск идёт по форме, а не гранями
    nrm = np.zeros_like(pos)
    q = pos[tv]
    np.add.at(nrm, tv, np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])[:, None])
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
    hide, shirt = np.array(p["leather"], float), np.array(p["shirt"], float)
    steel, dark = np.array((176, 178, 184), float), np.array((12, 12, 13), float)
    hem = pos[np.unique(tv[top])][:, 1].min()
    neck, chest = at("neck01"), at("upperarm01.L")[1]
    rng = np.random.default_rng(4)
    waves = [(rng.normal(0, 1, 3) * f, rng.uniform(0, 6.28), g) for f, g in ((3.2, 1.0), (5.5, 0.8), (9.0, 0.55), (17.0, 0.35), (31.0, 0.22), (52.0, 0.16))]
    line = lambda d, wide: np.clip(1.5 - np.abs(d) / wide, 0, 1)[:, None]

    def colour(c, t, side):
        crease = sum(g * np.sin(c @ f + ph + 1.4 * np.sin(c @ f[[1, 2, 0]] * 0.6)) for f, ph, g in waves) / 3
        n = nrm[tv[t]].mean(0)
        sheen = max(0.0, float(n @ np.array([0.35, 0.72, 0.6]))) ** 5
        light = 1.0 + 0.42 * crease + 1.5 * sheen * np.clip(0.75 + crease, 0.2, 1.6) + 2.2 * np.clip(crease - 0.42, 0, 1)
        rgb = hide * light[:, None]
        put = lambda k, tint: rgb * (1 - k) + tint * k
        X, Y = c[:, 0], c[:, 1]
        if side is None:
            front = float(n[2]) > 0.05
            if front:
                open_ = chest - 1.35  # докуда расстёгнута
                gap = np.clip((Y - open_) / 1.9, 0, 1) * 0.62
                zip_ = 0.16 - np.clip((open_ - Y) / 3.2, 0, 1) * 0.34  # молния уходит наискось
                inside = np.clip((gap - np.abs(X - 0.1 * (Y < open_))) / 0.03, 0, 1)[:, None] * (Y > open_)[:, None]
                rib = 0.93 + 0.07 * np.sin(X * 60)
                rgb = put(inside, shirt * rib[:, None] * (0.72 + 0.28 * np.clip((gap - np.abs(X)) / 0.3, 0, 1))[:, None])
                lapel = gap + 0.12 + 0.5 * np.clip((Y - open_) / 1.4, 0, 1) * np.clip((chest + 0.55 - Y) / 0.5, 0, 1)
                on = (Y > open_) & (np.abs(X) > gap)
                rgb = put(line(np.abs(X) - lapel, 0.028) * on[:, None], dark)
                rgb = put(line(np.abs(X) - lapel + 0.05, 0.02) * on[:, None] * 0.35, steel * 0.5)
                rgb = put(line(np.abs(X) - gap, 0.022) * (Y > open_)[:, None], steel * (0.75 + 0.25 * np.sign(np.sin(Y * 130)))[:, None])
                low = (Y <= open_)[:, None]
                rgb = put(line(X - zip_, 0.075) * low, dark)
                rgb = put(line(X - zip_, 0.026) * low, steel * (0.72 + 0.28 * np.sign(np.sin(Y * 130)))[:, None])
                for s in (-1, 1):  # косые карманы на молниях
                    d = (Y - (hem + 1.35)) - s * (X - s * 0.95) * 0.9
                    near = (np.abs(X - s * 0.98) < 0.36)[:, None]
                    rgb = put(line(d, 0.06) * near, dark)
                    rgb = put(line(d, 0.022) * near, steel * (0.75 + 0.25 * np.sign(np.sin(X * 120)))[:, None])
            else:
                rgb = put(line(Y - (chest - 0.55), 0.022), dark)  # кокетка на спине
                rgb = put(line(X, 0.018) * (Y < chest - 0.55)[:, None] * 0.7, dark)
            band = Y < hem + 0.42
            rgb = np.where(band[:, None], rgb * 0.82, rgb)
            rgb = put(line(Y - hem - 0.42, 0.024), dark)
            rgb = put(line(np.abs(X) - 1.02, 0.016) * (Y > hem + 0.42)[:, None] * (0.7 if front else 0.4), dark)
            collar = Y > neck[1] - 0.35
            rgb = put(line(Y - neck[1] + 0.35, 0.03) * (np.abs(X) > 0.5)[:, None], dark) if front else np.where(collar[:, None], rgb * 1.12, rgb)
        else:
            along, ang, long = round_arm(at, side, c)
            rgb = put(line(along - 0.12, 0.024), dark)  # шов плеча
            rgb = put(line(along - long + 0.32, 0.022), dark)
            ridge = np.clip(1 - np.abs(along - long * 0.52) / 0.42, 0, 1) * (0.5 + 0.5 * np.sin(along * 24 + 0.8 * np.sin(ang)))  # складки на локте
            rgb = rgb * (1 + 0.55 * ridge * np.clip(crease + 0.7, 0, 1))[:, None]
            cuff = (along > long - 1.0) & (along < long - 0.02)
            rgb = put(line(ang - 1.9, 0.06) * cuff[:, None], steel * 0.8)
        return rgb

    brush(atlas, pos, tv, flat, index, np.flatnonzero(top), sleeve, colour)


def puffer(atlas, part, tv, flat, index, v, p):
    """Пуховик поверх кроя свитера: поперечные стёганые валики, молния, воротник. Валики ещё и слегка раздуты"""
    J = BASE.meta["joints"]
    at = lambda b: v[J[f"{b}____head"]].mean(0)
    pos, skin = part["pos"].copy(), part["skin"]
    top = upper(dict(part, uv=flat), tv, index, v)
    arm = [np.array([b.startswith(("upperarm", "lowerarm", "wrist", "finger", "metacarpal")) and b.endswith(s) for b in ORDER]) for s in (".L", ".R")]
    sleeve = [skin[:, m].sum(1)[tv].mean(1) > 0.5 for m in arm]
    nrm = np.zeros_like(pos)
    q = pos[tv]
    np.add.at(nrm, tv, np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])[:, None])
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
    cloth, shirt = np.array(p["puffer"], float), np.array(p["shirt"], float)
    steel, dark = np.array((150, 152, 158), float), np.array((8, 8, 10), float)
    hem, neck = pos[np.unique(tv[top])][:, 1].min(), at("neck01")
    roll = 0.62  # высота валика, дм
    line = lambda d, wide: np.clip(1.5 - np.abs(d) / wide, 0, 1)[:, None]
    fat = np.zeros(len(pos))
    for t in np.flatnonzero(top):
        side = next((s for s in (0, 1) if sleeve[s][t]), None)
        c = pos[tv[t]]
        fat[tv[t]] = (0.06 + 0.05 * np.abs(np.sin(np.pi * round_arm(at, side, c)[0] / roll))) if side is not None else 0.1 + 0.07 * np.abs(np.sin(np.pi * (c[:, 1] - hem) / roll))
    fat *= np.clip((neck[1] + 0.1 - pos[:, 1]) / 0.5, 0.25, 1)

    def colour(c, t, side):
        n = nrm[tv[t]].mean(0)
        sheen = max(0.0, float(n @ np.array([0.35, 0.72, 0.6]))) ** 3
        if side is None:
            along = c[:, 1] - hem
        else:
            along, ang, long = round_arm(at, side, c)
        k = np.abs(np.sin(np.pi * along / roll))
        wrinkle = 0.5 + 0.5 * np.sin((c[:, 0] + c[:, 2]) * 21 + 3 * np.sin(along * 5))
        rgb = cloth * (0.55 + 0.75 * k + 1.5 * sheen * k * k + 0.18 * wrinkle * (1 - k))[:, None]
        put = lambda m, tint: rgb * (1 - m) + tint * m
        if side is None and float(n[2]) > 0.05:
            X, Y = c[:, 0], c[:, 1]
            open_ = neck[1] - 1.0
            gap = np.clip((Y - open_) / 1.0, 0, 1) * 0.42
            inside = np.clip((gap - np.abs(X)) / 0.03, 0, 1)[:, None] * (Y > open_)[:, None]
            rgb = put(inside, shirt * (0.9 + 0.1 * np.sin(X * 60))[:, None])
            rgb = put(line(X, 0.075) * (Y <= open_)[:, None], dark)
            rgb = put(line(np.abs(X) - gap, 0.03), steel * (0.7 + 0.3 * np.sign(np.sin(Y * 130)))[:, None])
            for s in (-1, 1):
                rgb = put(line(np.abs(X - s * 1.0), 0.03) * (np.abs(Y - hem - 1.3) < 0.5)[:, None], dark)
        return rgb

    brush(atlas, pos, tv, flat, index, np.flatnonzero(top), sleeve, colour)
    part["pos"] = pos + nrm * fat[:, None]


def smooth_normals(pos, tv):
    nrm = np.zeros_like(pos)
    q = pos[tv]
    np.add.at(nrm, tv, np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])[:, None])
    return nrm / np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)


def felt(rgb, c, rough, seed=0):
    """Ворс и меланж: зерно привязано к месту на теле, поэтому на швах развёртки его не рвёт"""
    cell = np.floor(c / 0.035).astype(np.int64)
    k = (np.sin(cell[:, 0] * 12.9898 + cell[:, 1] * 78.233 + cell[:, 2] * 37.719 + seed) * 43758.5453) % 1
    return rgb * (1 + rough * (k - 0.5))[:, None]


line = lambda d, wide: np.clip(1.5 - np.abs(d) / wide, 0, 1)[:, None]


def layered(atlas, part, tv, flat, index, v, p):
    """Верхняя одежда поверх кроя свитера. vest — жилетка на толстовку: она толще рукавов и короче подола. overshirt — суконная рубашка с карманами"""
    J = BASE.meta["joints"]
    at = lambda b: v[J[f"{b}____head"]].mean(0)
    pos, skin = part["pos"].copy(), part["skin"]
    top = upper(dict(part, uv=flat), tv, index, v)
    arm = [np.array([b.startswith(("upperarm", "lowerarm", "wrist", "finger", "metacarpal")) and b.endswith(s) for b in ORDER]) for s in (".L", ".R")]
    armed = np.stack([skin[:, m].sum(1) for m in arm], 1)
    sleeve = [armed[:, s][tv].mean(1) > 0.5 for s in (0, 1)]
    hole = armed.max(1)  # край проймы: веса плеча, разглаженные по сетке, чтобы линия была ровной
    for _ in range(6):
        total, count = np.zeros(len(pos)), np.zeros(len(pos))
        np.add.at(total, tv, hole[tv].mean(1, keepdims=True).repeat(3, 1))
        np.add.at(count, tv, 1)
        hole = np.where(count > 0, total / np.maximum(count, 1), hole)

    def within(c, t):
        """Значение hole в точках треугольника"""
        a, b, d = pos[tv[t]]
        k = np.linalg.lstsq(np.stack([b - a, d - a], 1), (c - a).T, rcond=None)[0]
        f = hole[tv[t]]
        return f[0] + k[0] * (f[1] - f[0]) + k[1] * (f[2] - f[0])

    nrm = smooth_normals(pos, tv)
    hem, neck, chest = pos[np.unique(tv[top])][:, 1].min(), at("neck01"), at("upperarm01.L")[1]
    rng = np.random.default_rng(6)
    waves = [(rng.normal(0, 1, 3) * f * (1, 0.6, 1), rng.uniform(0, 6.28), g) for f, g in ((2.4, 1.0), (4.6, 0.7), (8.0, 0.4), (15.0, 0.2))]
    crease_at = lambda c: sum(g * np.sin(c @ f + ph + 1.2 * np.sin(c @ f[[1, 2, 0]] * 0.6)) for f, ph, g in waves) / 2.3
    vest = p.get("vest")
    mine = np.zeros(len(pos), bool)
    mine[np.unique(tv[top])] = True
    edge = hem + 0.42  # подол жилетки: ниже видна резинка толстовки
    if vest:
        fat = 0.17 * np.clip((0.47 - hole) / 0.07, 0, 1) * np.clip((pos[:, 1] - edge) / 0.12, 0, 1) * mine
    else:
        fat = 0.07 * mine * np.clip((neck[1] + 0.2 - pos[:, 1]) / 0.4, 0.2, 1)

    def cuffs(rgb, c, along, long, ang, side):
        """Складки на локте и манжета"""
        ridge = np.clip(1 - np.abs(along - long * 0.52) / 0.6, 0, 1) * (0.5 + 0.5 * np.sin(along * 17 + 0.9 * np.sin(ang + side)))
        return rgb * (1 - 0.24 * ridge)[:, None]

    def hood_cloth(c, t, side):
        rgb = np.array(p["hoodie"], float) * (1 + 0.2 * crease_at(c))[:, None]
        if side is None:
            rib, x = c[:, 1] < hem + 0.42, np.arctan2(c[:, 0], c[:, 2] - neck[2]) * 1.6
        else:
            along, ang, long = round_arm(at, side, c)
            rgb = cuffs(rgb, c, along, long, ang, side)
            rib, x = along > long - 0.45, ang * 0.5
        rgb = np.where(rib[:, None], rgb * (0.78 + 0.26 * np.abs(np.sin(x * 34)))[:, None], rgb)
        return felt(rgb, c, 0.16)

    def colour_vest(c, t, side):
        arm_ = within(c, t)
        cut = np.clip((arm_ - 0.45) / 0.012, 0, 1)[:, None]
        under = hood_cloth(c, t, side) * (0.55 + 0.45 * np.clip((arm_ - 0.45) / 0.3, 0, 1))[:, None]  # тень под проймой
        if cut.min() == 1:
            return under
        n, X, Y = nrm[tv[t]].mean(0), c[:, 0], c[:, 1]
        front = float(n[2]) > 0.02
        low = (Y < edge)[:, None]
        sheen = max(0.0, float(n @ np.array([0.35, 0.72, 0.6]))) ** 4
        rgb = np.array(vest, float) * (0.96 + 0.24 * crease_at(c) + 0.22 * sheen)[:, None]
        rgb = felt(rgb, c, 0.07, 3)
        put = lambda k, tint: rgb * (1 - k) + np.asarray(tint, float) * k
        dark, steel, seam = np.array((24, 27, 29.0)), np.array((186, 188, 190.0)), np.array(vest, float) * 0.55
        teeth = lambda q: steel * (0.72 + 0.28 * np.sign(np.sin(q * 120)))[:, None]
        if front:
            open_ = neck[1] - 0.95
            gap = np.clip((Y - open_) / 1.0, 0, 1) * 0.5
            rgb = put(line(np.abs(X) - 1.32, 0.02) * (Y < chest - 0.2)[:, None], seam)
            rgb = put(line(Y - (chest - 0.32), 0.02) * (np.abs(X) > gap)[:, None], seam)  # кокетка
            rgb = put(line(X, 0.12) * (Y <= open_)[:, None] * 0.75, dark)
            rgb = put(line(X, 0.028) * (Y <= open_)[:, None], teeth(Y))
            d = (Y - (chest - 0.78)) + (X - 0.82) * 0.3  # косой нагрудный карман на молнии
            near = (np.abs(X - 0.82) < 0.42)[:, None]
            rgb = put(line(d, 0.055) * near, dark)
            rgb = put(line(d, 0.022) * near, teeth(X))
            for s in (-1, 1):  # боковые карманы с листочкой
                w, h = X - s * (1.08 + (Y - hem - 1.35) * -0.12), Y - (hem + 1.35)
                box_ = (np.abs(w) < 0.13) & (np.abs(h) < 0.68)
                rgb = np.where(box_[:, None], rgb * 1.12, rgb)
                rim = np.maximum(np.abs(w) - 0.13, np.abs(h) - 0.68)
                rgb = put(line(rim, 0.03), dark)
            inside = np.clip((gap - np.abs(X)) / 0.03, 0, 1)[:, None] * (Y > open_)[:, None]
            rgb = rgb * (1 - inside) + hood_cloth(c, t, None) * inside
            rgb = put(line(np.abs(X) - gap, 0.025) * (Y > open_)[:, None], teeth(Y))
            for s in (-1, 1):  # белый шнурок толстовки
                rgb = put(line(X - s * (0.16 + 0.02 * np.sin(Y * 9)), 0.03) * ((Y > neck[1] - (1.5 if s > 0 else 1.15)) & (Y > open_ - 0.4))[:, None], (222, 222, 218))
        else:
            rgb = put(line(Y - (chest - 0.4), 0.02), seam)
            rgb = put(line(np.abs(X) - 1.05, 0.02) * (Y < chest - 0.4)[:, None], seam)
        rgb = put(line(arm_ - 0.4, 0.012)[:, :] * 0.8, seam)  # кант проймы
        rgb = rgb * (1 - cut) + under * cut
        rgb = put(line(Y - edge - 0.1, 0.02), seam)
        return np.where(low, hood_cloth(c, t, None) * (0.6 + 0.4 * np.clip((edge - Y) / 0.25, 0, 1))[:, None], rgb)

    def colour_shirt(c, t, side):
        n, X, Y = nrm[tv[t]].mean(0), c[:, 0], c[:, 1]
        wool = np.array(p["overshirt"], float)
        rgb = felt(felt(wool * (1 + 0.2 * crease_at(c))[:, None], c, 0.34), c * 0.55, 0.18, 9)
        put = lambda k, tint: rgb * (1 - k) + np.asarray(tint, float) * k
        seam, lit = wool * 0.5, wool * 1.28
        if side is not None:
            along, ang, long = round_arm(at, side, c)
            rgb = cuffs(rgb, c, along, long, ang, side)
            rgb = put(line(along - 0.22, 0.03), seam)
            rgb = put(line(along - long + 0.62, 0.026), seam)
            return put(line(along - long + 0.05, 0.03) * 0.6, seam)
        if float(n[2]) > 0.02:
            open_ = hem + 1.55  # ниже застёгнута на кнопки
            gap = np.clip((Y - open_) / (neck[1] - open_), 0, 1) ** 0.8 * 0.72
            for s in (-1, 1):  # большие накладные карманы, низ скошен к середине
                w, h = X * s - 1.02, Y - (chest - 1.35)
                floor_ = -0.72 + 0.16 * np.clip(np.abs(w) / 0.5, 0, 1)
                rim = np.maximum(np.abs(w) - 0.52, np.maximum(h - 0.62, floor_ - h))
                rgb = np.where((rim < 0)[:, None], rgb * 1.05, rgb)
                rgb = put(line(rim - 0.035, 0.05) * 0.75, seam * 0.7)
                rgb = put(line(rim + 0.05, 0.016) * 0.7, seam)
                rgb = put(line(h - 0.56, 0.02) * (rim < 0)[:, None], lit)
            band = np.abs(X) - gap
            rgb = put(line(band - 0.26, 0.018) * (band > 0)[:, None], seam)  # планка
            shirt = np.array(p["shirt"], float) * (0.9 + 0.1 * np.sin(X * 70))[:, None] * (0.55 + 0.45 * np.clip((gap - np.abs(X)) / 0.4, 0, 1))[:, None]
            inside = np.clip(-band / 0.03, 0, 1)[:, None] * (Y > open_)[:, None]
            rgb = put(inside, shirt)
            rgb = put(line(band, 0.03) * (Y > open_)[:, None], seam)
            rgb = put(line(X - 0.13, 0.022) * (Y <= open_)[:, None], seam * 0.6)
            for y_ in (hem + 0.3, hem + 0.95, open_ - 0.08):
                rgb = put(np.clip((0.075 - np.hypot(X + 0.02, Y - y_)) / 0.02, 0, 1)[:, None], (20, 19, 18))
            for s in (-1, 1):
                r_ = np.hypot(X - s * (0.72 * 0.88 + 0.13), Y - (neck[1] - 0.72))
                rgb = put(np.clip((0.07 - r_) / 0.02, 0, 1)[:, None], (24, 23, 22))
                rgb = put(np.clip((0.03 - r_) / 0.012, 0, 1)[:, None], (170, 168, 160))
        else:
            rgb = put(line(Y - (chest - 0.45), 0.024), seam)
        return put(line(Y - hem - 0.16, 0.02), seam)

    brush(atlas, pos, tv, flat, index, np.flatnonzero(top), sleeve, colour_vest if vest else colour_shirt)
    if p.get("piping"):  # молнии карманов на спортивных брюках
        thigh = at("upperleg01.L")
        cloth = np.array(p["trousers"], float)

        def pocket(c, t, side):
            rgb = felt(cloth * (1 + 0.22 * crease_at(c))[:, None], c, 0.12)
            k = np.zeros((len(c), 1))
            for s in (-1, 1):
                k = np.maximum(k, line(c[:, 0] * s - (1.02 + (thigh[1] - c[:, 1]) * 0.12), 0.02) * ((c[:, 1] < thigh[1] + 0.1) & (c[:, 1] > thigh[1] - 1.1) & (c[:, 2] > thigh[2]))[:, None])
            return rgb * (1 - k) + np.array(p["piping"], float) * k

        brush(atlas, pos, tv, flat, index, np.flatnonzero(~top), sleeve, pocket)
    part["pos"] = pos + nrm * fat[:, None]
    return BVHTree.FromPolygons(part["pos"].tolist(), tv[top].tolist())


def around_neck(v, cloth, p, atlas):
    """Воротники: полосы вокруг шеи. Ряд полосы — (высота над плечами, отступ от кожи) для угла a, 0 — спереди. На плечах край ложится на одежду"""
    J = BASE.meta["joints"]
    at = lambda b: v[J[f"{b}____head"]].mean(0)
    base, head = at("neck01"), at("head")
    faces = BASE.a["faceVerts"].reshape(-1, 4).astype(np.int64)
    body = BVHTree.FromPolygons(v[:13380].tolist(), faces[(faces < 13380).all(1)].tolist())
    skin_r = {}

    def neck_r(a, y):
        """Радиус шеи: у плеч и подбородка берётся с той высоты, где шея ещё шея"""
        y = float(np.clip(y, 0.1, 0.45))
        key = round(a, 3), round(y, 2)
        if key not in skin_r:
            o = base + (head - base) * y
            hit = body.ray_cast(Vector((0, base[1] + y, o[2])), Vector((math.sin(a), 0, math.cos(a))), 3)[0]
            skin_r[key] = min(0.78, math.hypot(hit[0], hit[2] - o[2])) if hit else 0.62
        return skin_r[key]

    def spot(a, y, off, lay=None, tilt=0.62):
        front = 0.5 + 0.5 * math.cos(a)
        o = base + (head - base) * min(max(y, 0), 1)
        r = sum(neck_r(a + d, y) for d in (-0.3, -0.15, 0, 0.15, 0.3)) / 5 + off
        y -= tilt * front ** 1.3  # спереди ворот ниже, чем сзади
        x, z = math.sin(a) * r, o[2] + math.cos(a) * r
        h = base[1] + y
        if lay is not None:  # край лежит на плечах
            hit = cloth.ray_cast(Vector((x, base[1] + 3, z)), Vector((0, -1, 0)), 6)[0]
            h = max(h, hit[1] + lay) if hit else h
        return x, h, z

    X0, Y0, WIDE, HIGH = TILE["extra"]
    strips = []
    if p.get("vest"):
        hoodie, vest = p["hoodie"], p["vest"]
        thick = lambda a: 0.5 - 0.5 * math.cos(a)  # капюшон лежит сзади, спереди только ворот
        roll = [lambda a, k=k: (0.12 + (0.32 + 0.22 * thick(a)) * (1 - math.cos(k)) / 1.0 * 0.62, 0.05 + (0.2 + 0.42 * thick(a)) * (0.5 + 0.5 * math.sin(k)), None) for k in np.linspace(-1.3, 4.2, 9)]
        strips.append((roll, 0.16, hoodie, 0.16))
        stand = [(0.0, 0.42, 0.0), (0.3, 0.42, None), (0.62, 0.5, None), (0.8, 0.62, None), (0.74, 0.68, None), (0.45, 0.6, None), (0.1, 0.56, 0.03)]
        strips.append(([lambda a, q=q: q for q in stand[:4]], 0.42, p["lining"], 0.1))
        strips.append(([lambda a, q=q: q for q in stand[3:]], 0.42, vest, 0.1))
    else:
        roll = [(-0.42, 0.02), (-0.1, 0.06), (0.2, 0.06), (0.62, 0.07), (0.74, 0.09), (0.76, 0.13), (0.68, 0.165), (0.36, 0.17), (0.3, 0.12)]
        strips.append(([lambda a, q=q: (*q, None, 0.42) for q in roll], 0, tuple(min(255, c * 1.12) for c in p["shirt"]), -0.2))
        point = lambda a: math.exp(-((a - 0.62) / 0.34) ** 2)  # спереди воротник сходится в острые концы
        strips.append(([lambda a: (0.05, 0.24, 0.0), lambda a: (0.34, 0.24, None), lambda a: (0.5 - 0.12 * point(a), 0.3, None), lambda a: (0.44 - 0.12 * point(a), 0.42, None),
                        lambda a: (0.1, 0.66 + 0.16 * point(a), 0.1), lambda a: (-0.3, 0.9 + 0.42 * point(a), 0.09), lambda a: (-0.4, 0.92 + 0.44 * point(a), 0.02)], 0.62, p["overshirt"], 0.32))
    out = []
    img = np.asarray(atlas).copy()
    slot = HIGH // len(strips)
    rng = np.random.default_rng(8)
    for i, (rows, gap, tint, rough) in enumerate(strips):
        n = 56
        angles = [gap + (2 * math.pi - 2 * gap) * k / n for k in range(n + 1)]
        mirror = lambda a: a if a <= math.pi else 2 * math.pi - a
        pos = np.array([spot(a, *row(mirror(a))) for row in rows for a in angles])
        quads = [(r * (n + 1) + k, r * (n + 1) + k + 1, (r + 1) * (n + 1) + k + 1, (r + 1) * (n + 1) + k) for r in range(len(rows) - 1) for k in range(n)]
        tv = np.array([t for q in quads for t in ((q[0], q[1], q[2]), (q[0], q[2], q[3]))])
        y0 = Y0 + i * slot
        noise = rng.normal(1, abs(rough) * 0.3, (slot, WIDE, 1))
        if rough < 0:  # резинка водолазки
            noise = noise * 0.3 + 0.7 * (0.86 + 0.16 * np.sin(np.arange(WIDE) * 0.9))[None, :, None]
        noise = noise * (0.86 + 0.14 * np.sin(np.linspace(0, math.pi, slot)))[:, None, None]
        img[y0 : y0 + slot, X0 : X0 + WIDE, :3] = np.clip(np.array(tint, float) * noise, 0, 255)
        k = np.arange(len(pos))
        uv = np.stack([(X0 + 6 + (k % (n + 1)) / n * (WIDE - 12)) / ATLAS[0], (y0 + 5 + (k // (n + 1)) / (len(rows) - 1) * (slot - 10)) / ATLAS[1]], 1)
        up = np.clip((pos[:, 1] - base[1]) / (head[1] - base[1]), 0, 1)
        w = np.zeros((len(pos), len(ORDER)), np.float32)
        w[:, ORDER.index("spine01")] = 1 - 0.55 * up
        w[:, ORDER.index("neck01")] = 0.55 * up
        out.append((f"collar{i}", pos, w, tv, uv, tv.copy()))
    atlas.paste(Image.fromarray(img))
    return out


def spots(flat, index, pos, box):
    """Каждый треугольник развёртки: точки картинки и их место на теле."""
    x, y, w, h = box
    for t in range(len(index)):
        q = flat[index[t]] * ATLAS
        lo, hi = np.floor(q.min(0)).astype(int) - 1, np.ceil(q.max(0)).astype(int) + 2
        lo, hi = np.maximum(lo, (x, y)), np.minimum(hi, (x + w, y + h))
        if (hi <= lo).any():
            continue
        yy, xx = np.mgrid[lo[1] : hi[1], lo[0] : hi[0]]
        a, b = q[1] - q[0], q[2] - q[0]
        det = a[0] * b[1] - a[1] * b[0]
        if abs(det) < 1e-9:
            continue
        dx, dy = xx + 0.5 - q[0][0], yy + 0.5 - q[0][1]
        u, k = (dx * b[1] - dy * b[0]) / det, (a[0] * dy - a[1] * dx) / det
        slack = 1.2 / max(1.0, abs(det) ** 0.5)
        hit = (u >= -slack) & (k >= -slack) & (u + k <= 1 + slack)
        if hit.any():
            yield yy[hit], xx[hit], np.stack([1 - u[hit] - k[hit], u[hit], k[hit]], 1) @ pos[t]


def blur(a, r):
    """Размытие по Гауссу для чисел с дробной частью."""
    n = int(r * 2.5) + 1
    k = np.exp(-(np.arange(-n, n + 1) ** 2) / (2 * r * r))
    k /= k.sum()
    for axis in (0, 1):
        pad = [(n, n) if i == axis else (0, 0) for i in range(3)]
        big = np.pad(a, pad, mode="edge")
        a = sum(q * np.take(big, np.arange(a.shape[axis]) + i, axis) for i, q in enumerate(k)).astype(np.float32)
    return a


def complexion(atlas, name, flat, index, tv, pos, v, p, under):
    """Живая кожа: ровный тёплый тон без пятен, поры и веки из картинки, румянец, губы, щетина, корни волос."""
    x, y, w, h = TILE[name]
    img = np.asarray(atlas).astype(np.float32).copy()
    old = img[y : y + h, x : x + w, :3]
    place = np.full((h, w, 4), np.nan, np.float32)
    corner = np.concatenate([pos, under[:, None]], 1)[tv]
    for py, px, c in spots(flat, index, corner, TILE[name]):
        place[py - y, px - x] = c
    have = ~np.isnan(place[..., 0])
    place = np.nan_to_num(place)
    full = have.astype(np.float32)[..., None]
    J = BASE.meta["joints"]
    at = lambda b, end="head": v[J[f"{b}____{end}"]].mean(0)
    X, Y, Z = np.abs(place[..., 0]), place[..., 1], place[..., 2]
    tone = np.array(p["tone"], np.float32)
    ball = lambda cx, cy, rx, ry: np.exp(-(((X - cx) / rx) ** 2) - ((Y - cy) / ry) ** 2)
    eye, mouth, chin, tip, cheek = at("eye.L"), at("oris05"), at("jaw", "tail"), at("levator06.L"), at("risorius02.L")
    front = np.clip((Z - (eye[2] - 0.5)) / 0.4, 0, 1)
    if name == "face":  # средний цвет кожи считается без губ и глаз, иначе вокруг них бледные круги
        full *= 1 - ((ball(0, mouth[1], 0.4, 0.2) + ball(eye[0], eye[1], 0.3, 0.17)) * front > 0.3)[..., None]
    wide = blur(old * full, 30) + old[have].mean(0) * 0.004
    wide /= blur(full, 30) + 0.004
    detail = old / np.maximum(wide, 1)
    detail = np.clip(detail * 0.35 + detail.mean(-1, keepdims=True) * 0.65, 0.45, 1.03)
    if name == "hands":
        img[y : y + h, x : x + w, :3] = np.where(have[..., None], tone * detail, tone)
        atlas.paste(Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)))
        return
    gap = eye[1] - mouth[1]
    girl = p["sex"] == "female"
    # веки и ноздри — помягче: у картинки они с синяками
    lids = ball(eye[0], eye[1], 0.3, 0.2) * front
    detail = detail ** (1 - 0.35 * lids)[..., None]
    red = np.ones((h, w, 3), np.float32)
    tint = lambda m, c: red.__imul__(1 + m[..., None] * (np.array(c, np.float32) - 1))
    tint(ball(cheek[0] * 0.78, eye[1] - gap * 0.52, 0.3, 0.26) * front, (1.0, 0.85, 0.83) if girl else (0.99, 0.89, 0.86))
    tint(ball(0, tip[1], 0.17, 0.15) * front, (1.0, 0.89, 0.87))
    tint(ball(0, chin[1], 0.25, 0.18) * front, (1.0, 0.94, 0.92))
    tint(ball(0, mouth[1] + 0.06, 0.42, 0.26) * front, (1.0, 0.92, 0.89))
    tint(ball(0, eye[1] + gap * 0.75, 0.6, 0.35) * front, (1.02, 1.01, 0.99))
    tint(ball(eye[0], eye[1] + 0.05, 0.27, 0.13) * front, (0.95, 0.88, 0.85))
    tint(np.clip((X - 0.72) / 0.12, 0, 1) * (np.abs(Y - tip[1] - 0.1) < 0.6), (1.0, 0.9, 0.88))  # уши
    skin = tone * red * detail
    # губы: там, где у картинки они краснее кожи
    ratio = old[..., 0] / np.maximum(old[..., 1], 1) / (wide[..., 0] / np.maximum(wide[..., 1], 1))
    lips = np.clip((ratio - 1.05) / 0.14, 0, 1) * (ball(0, mouth[1], 0.42, 0.24) > 0.25) * front
    lips = blur(lips[..., None].astype(np.float32), 1.6)
    colour = np.array((196, 112, 106) if girl else (186, 122, 108), np.float32)
    shine = np.clip(old.mean(-1, keepdims=True) / np.maximum(blur(old, 9).mean(-1, keepdims=True), 1), 0.6, 1.2)
    skin = skin * (1 - lips * 0.82) + colour * shine * lips * 0.82
    # волоски: щетина, борода с усами и корни под причёской
    rng = np.random.default_rng(11)
    cell = np.floor(place[..., :3] / 0.016).astype(np.int64)  # зерно по месту на лице, а не по картинке: развёртка его не тянет
    grain = rng.normal(0, 1, 1 << 16)[(cell[..., 0] * 73856093 ^ cell[..., 1] * 19349663 ^ cell[..., 2] * 83492791) & 0xFFFF]
    noise = blur(grain[..., None].astype(np.float32), 0.9)[..., 0] * 0.7
    ease = lambda t: (lambda q: q * q * (3 - 2 * q))(np.clip(t, 0, 1))
    root = np.array(p["color"], np.float32)
    beard = p.get("beard", 0)
    if beard:
        line = mouth[1] - 0.02 + np.clip(X - 0.3, 0, 1) * 0.95  # край бороды поднимается к вискам
        zone = ease((line - Y) / 0.16) * ease((Y - chin[1] + 0.2) / 0.2)
        tache = ease((0.36 - X) / 0.12) * ease((mouth[1] + 0.2 - Y) / 0.06) * ease((Y - mouth[1] + 0.08) / 0.08) * front
        bare = ball(0, mouth[1] - 0.17, 0.13, 0.045) * 0.55  # под нижней губой реже
        zone *= ease((0.86 - X) / 0.1) * ease((Z - eye[2] + 1.15) / 0.25)  # без ушей и шеи сзади
        zone = np.maximum(zone * (1 - bare) * beard, tache * p.get("tache", beard)) * (1 - np.clip(lips[..., 0] * 1.6, 0, 1))
        k = np.clip(zone * (0.86 + 0.3 * noise), 0, 0.94)[..., None]
        skin = skin * (1 - k) + (root * 0.92 + 6) * (1 + 0.25 * noise[..., None]) * k
    side = np.maximum(ease((X - 0.42) / 0.16), 1 - front)  # лоб остаётся чистым, корни видны только на висках и затылке
    side = side * ease((Y - mouth[1]) / 0.2)  # шея под стрижкой чистая
    k = (side * ease((place[..., 3] - 0.62) / 0.36) * np.clip(0.9 + 0.2 * noise, 0, 1))[..., None]
    skin = skin * (1 - k) + root * 0.8 * k
    if p.get("shaved"):  # бритая голова: по бокам и сзади тень от волосков, макушка чистая
        k = ease((Y - eye[1] + 0.25) / 0.6) * np.maximum(ease((X - 0.45) / 0.4), 1 - front) * ease((eye[1] + 1.35 - Y) / 0.8)
        k = (k * p["shaved"] * np.clip(0.9 + 0.3 * noise, 0, 1.2))[..., None]
        skin = skin * (1 - k) + root * k
    if p.get("crop"):  # совсем короткая стрижка: волосы по всей голове, у висков залысины
        brow_ = eye[1] + 0.8 + 0.3 * np.exp(-(((X - 0.44) / 0.17) ** 2)) - 0.9 * np.clip(X - 0.62, 0, 1)
        nape = tip[1] + 0.12 - 0.55 * np.clip((eye[2] - 1.0 - Z) / 0.7, 0, 1)
        back_ = ease((eye[2] - 0.2 - Z) / 0.85)  # от лба через висок к уху и шее
        k = ease((Y - brow_ * (1 - back_) - nape * back_) / 0.34)
        ear = np.exp(-(((Y - tip[1] - 0.15) / 0.42) ** 2) - ((Z - at("head")[2] - 0.05) / 0.3) ** 2) * (X > 0.7)
        thin = 1 - 0.18 * np.exp(-(((X / 0.45) ** 2) + ((Z - eye[2] + 0.75) / 0.5) ** 2)) * (Y > eye[1] + 0.7)  # на темени реже
        k = (np.clip(k, 0, 1) * (1 - np.clip(ear * 1.6, 0, 1)) * thin * p["crop"] * np.clip(0.9 + 0.32 * noise, 0, 1.2))[..., None]
        skin = skin * (1 - k) + root * (1 + 0.22 * noise[..., None]) * k
    img[y : y + h, x : x + w, :3] = np.where(have[..., None], skin, tone)
    done = have.copy()
    for _ in range(3):  # запас вокруг кусков
        for ax, d in ((0, 1), (0, -1), (1, 1), (1, -1)):
            near = np.roll(done, d, ax) & ~done
            img[y : y + h, x : x + w][near] = np.roll(img[y : y + h, x : x + w], d, ax)[near]
            done |= near
    atlas.paste(Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)))


def character(p):
    v = shaped(p)
    hidden = np.zeros(NV, bool)
    parts = {}
    for key, path in (("outfit", f"outfit_{p['outfit']}"), ("shoes", f"shoes_{p['shoes']}"), *([("hair", f"hair_{p['hair']}")] if p["hair"] else []), ("brow", f"eyebrows_eyebrow{p['brow']}"), ("lash", "eyelashes_eyelashes01"), ("eyes", "eyes_low-poly")):
        parts[key] = proxy(path, v, hidden)
    over = p.get("vest") or p.get("overshirt")
    if p.get("trim"):  # подстричь короче: пряди ближе к голове
        q = parts["hair"]
        head_ = BASE.a["faceVerts"].reshape(-1, 4).astype(np.int64)
        scalp = BVHTree.FromPolygons(v[:13380].tolist(), head_[(head_ < 13380).all(1)].tolist())
        for i, c in enumerate(q["pos"]):
            near = np.array(scalp.find_nearest(Vector(c))[0])
            q["pos"][i] = near + (c - near) * p["trim"]
    TILE["outfit"] = (0, 0, 960, 704 if p.get("skirt") else 880 if over else 1024)
    if p.get("skirt"):  # от джинсов ничего не остаётся
        q = parts["outfit"]
        q["tv"], q["tu"] = triangles(q)
        top = upper(q, q["tv"], q["tu"], v)
        q["tv"], q["tu"] = q["tv"][top], q["tu"][top]
        q["fv"] = q["tv"]
        parts["skirt"] = long_skirt(v, hidden, q)
        parts["skirt"]["fv"] = parts["skirt"]["tv"]
    fv, fu = BASE.a["faceVerts"].reshape(-1, 4).astype(np.int64), BASE.a["faceUVs"].reshape(-1, 4).astype(np.int64)
    keep = ~hidden[fv].all(1)
    fv, fu = fv[keep], fu[keep]
    neck = v[BASE.meta["joints"]["neck01____head"]].mean(0)[1] - 0.6
    uv = BASE.a["uvs"].reshape(-1, 2).astype(np.float64)
    top = v[fv].mean(1)[:, 1] > neck
    near_face = np.abs(v[fv].mean(1)[:, 0]) < 1.4
    for key, q in (("face", top & near_face), ("hands", ~(top & near_face))):
        parts[key] = dict(pos=v, skin=WEIGHTS, fv=fv[q], fu=fu[q], uv=uv)
    # кожа под волосами чуть утоплена: после упрощения сетки она не проступит пятнами
    face, hair = parts["face"], parts.get("hair")
    cover = hair and BVHTree.FromPolygons(hair["pos"].tolist(), triangles(hair)[0].tolist())
    ftri, _ = triangles(face)
    nrm = np.zeros_like(v)
    q = v[ftri]
    np.add.at(nrm, ftri, np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])[:, None])
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
    sunk, under = v.copy(), np.zeros(NV)
    for i in np.unique(ftri) if cover else ():
        if cover.ray_cast(Vector(v[i] - nrm[i] * 0.02), Vector(nrm[i]), 0.6)[0] is not None and cover.find_nearest(Vector(v[i]))[3] < 0.17:
            sunk[i] -= nrm[i] * 0.05
            under[i] = 1
    for _ in range(2):  # край роста волос плавный
        total, count = np.zeros(NV), np.zeros(NV)
        np.add.at(total, ftri, under[ftri].mean(1, keepdims=True).repeat(3, 1))
        np.add.at(count, ftri, 1)
        under = np.where(count > 0, total / np.maximum(count, 1), under)
    face["pos"] = sunk
    atlas = Image.new("RGBA", ATLAS, (90, 80, 70, 255))
    skin = f"skin_{p['skin']}_bare.jpg"  # без нарисованных на коже волос
    pics = dict(face=skin, hands=skin, eyes=f"eyes_{p['eyes']}.png", lash="eyelashes_eyelashes01.png")
    J = BASE.meta["joints"]
    eye = v[J["eye.L____head"]].mean(0)
    ftv, ftu = triangles(parts["face"])
    c, cu = v[ftv].mean(1), uv[ftu].mean(1)
    front = (c[:, 2] > eye[2] - 0.45) & (np.abs(c[:, 0]) < 0.72) & (c[:, 1] < eye[1] + 0.62) & (c[:, 1] > eye[1] - 1.25)
    front &= (cu[:, 0] > 0.6) & (cu[:, 1] > 0.2) & (cu[:, 1] < 0.8)  # без языка и нёба
    fuv = uv[ftu[front]].reshape(-1, 2)
    focus = np.percentile(fuv, 1, 0), np.percentile(fuv, 99, 0)
    res = []
    for key, q in parts.items():
        if not len(q["fv"]):
            continue
        tv, tu = triangles(q)
        used, index = np.unique(tu, return_inverse=True)
        if key == "skirt":  # однотонная шерсть с мелкой фактурой
            x, y, w, h = TILE["skirt"]
            wool = np.random.default_rng(5).normal(1, 0.05, (h, w, 1)) * (0.97 + 0.05 * np.sin(np.arange(w) * 1.6))[None, :, None]
            atlas.paste(Image.fromarray(np.clip(np.array(p["skirt"]) * wool, 0, 255).astype(np.uint8)), (x, y))
            k = q["uv"][used]
            k = (k - k.min(0)) / (k.max(0) - k.min(0))
            res.append((key, q["pos"], q["skin"], tv, np.stack([(x + 4 + k[:, 0] * (w - 8)) / ATLAS[0], (y + 4 + k[:, 1] * (h - 8)) / ATLAS[1]], 1), index.reshape(-1, 3)))
            continue
        path = pics.get(key) or (f"eyebrows_eyebrow{p['brow']}.png" if key == "brow" else q["meta"]["material"]["diffuse"])
        flat = tile(atlas, key, q["uv"][used], path, dict(hair=p["color"], brow=tuple(c * (0.95 if p["sex"] == "female" else 0.8) for c in p["color"]), lash=(30, 22, 18), shoes=p.get("boots") and dict(plain=p["boots"]), outfit=dict(plain=p["trousers"]) if p.get("trousers") else p.get("dye")).get(key), focus if key == "face" else None)
        if key in ("face", "hands"):
            complexion(atlas, key, flat, index.reshape(-1, 3), tv, q["pos"], v, p, under)
        if key == "outfit" and p.get("knit"):
            knit(atlas, q, tv, flat, index.reshape(-1, 3), v, p["knit"])
        if key == "outfit" and p.get("leather"):
            leather(atlas, q, tv, flat, index.reshape(-1, 3), v, p)
        if key == "outfit" and p.get("puffer"):
            puffer(atlas, q, tv, flat, index.reshape(-1, 3), v, p)
        if key == "outfit" and over:
            res += around_neck(v, layered(atlas, q, tv, flat, index.reshape(-1, 3), v, p), p, atlas)
        res.append((key, q["pos"], q["skin"], tv, flat, index.reshape(-1, 3)))
    return v, res, atlas


# ---------- сборка сетки ----------
LIMIT = {"walk": dict(outfit=11000, skirt=4000, hair=4500, shoes=1600, face=9000, hands=3000), "near": dict(outfit=4000, skirt=1500, hair=1700, shoes=450, face=4600, hands=1000), "far": dict(outfit=800, skirt=300, hair=420, shoes=90, face=1000, hands=110, eyes=60, brow=40)}


def mesh_of(res, transform, detail_):
    """Все части одной сеткой: упрощение Decimate сохраняет развёртку и веса."""
    out, names = [], []
    for key, pos, skin, tv, uv, tu in res:
        if detail_ == "far" and key == "lash":  # без глаз и бровей лица издали пугают
            continue
        used, index = np.unique(tv, return_inverse=True)
        co = transform(pos[used], skin[used])
        me = bpy.data.meshes.new(key)
        me.from_pydata(co.tolist(), [], index.reshape(-1, 3).tolist())
        if len(me.polygons) != len(tv):
            raise SystemExit("потерялись грани")
        layer = me.uv_layers.new(name="uv")
        layer.data.foreach_set("uv", uv[tu.reshape(-1)].astype(np.float32).ravel())
        o = bpy.data.objects.new(key, me)
        bpy.context.scene.collection.objects.link(o)
        slim = np.zeros((len(used), len(SLIM)), np.float32)
        np.add.at(slim.T, SLIM_OF, skin[used].T)
        for j, name in enumerate(SLIM):
            g = o.vertex_groups.new(name=name)
            for i in np.nonzero(slim[:, j] > 0.01)[0]:
                g.add([int(i)], float(slim[i, j]), "REPLACE")
        limit = LIMIT[detail_].get(key)
        if limit and len(tv) > limit:
            m = o.modifiers.new("d", "DECIMATE")
            m.ratio = limit / len(tv)
            m.use_collapse_triangulate = True
        dg = bpy.context.evaluated_depsgraph_get()
        e = o.evaluated_get(dg).to_mesh()
        e.calc_loop_triangles()
        n = len(e.vertices)
        c = np.empty(n * 3, np.float32)
        e.vertices.foreach_get("co", c)
        nr = np.empty(n * 3, np.float32)
        e.vertices.foreach_get("normal", nr)
        w = np.zeros((n, len(SLIM)), np.float32)
        for vert in e.vertices:
            for g in vert.groups:
                w[vert.index, g.group] = g.weight
        loops = np.array([t.loops[:] for t in e.loop_triangles]).reshape(-1)
        lv = np.empty(len(e.loops), np.int64)
        e.loops.foreach_get("vertex_index", lv)
        luv = np.empty(len(e.loops) * 2, np.float32)
        e.uv_layers[0].data.foreach_get("uv", luv)
        luv = luv.reshape(-1, 2)[loops]
        lv = lv[loops]
        # вершина приложения = точка + развёртка
        k = np.column_stack([lv, np.round(luv * 8192).astype(np.int64)])
        _, first, index = np.unique(k, axis=0, return_index=True, return_inverse=True)
        names.append(key)
        out.append((c.reshape(-1, 3)[lv[first]], nr.reshape(-1, 3)[lv[first]], luv[first], w[lv[first]], index.reshape(-1, 3)))
        o.evaluated_get(dg).to_mesh_clear()
        bpy.data.objects.remove(o)
        bpy.data.meshes.remove(me)
    base, tri = 0, []
    clear = np.concatenate([np.full(len(q[0]), k in ("eyes", "brow", "lash")) for q, k in zip(out, names)])
    for q in out:
        tri.append(q[4] + base)
        base += len(q[0])
    # волосы — ленты с прозрачностью: сплошной тени на лоб они не бросают
    solid = np.concatenate([t for t, k in zip(tri, names) if k != "hair"])
    return [np.concatenate([q[i] for q in out]) for i in range(4)] + [[np.concatenate([t for t, k in zip(tri, names) if (k in ("brow", "lash")) == soft] or [np.zeros((0, 3), int)]) for soft in (False, True)], solid, clear]


def shade(co, nr, tri, seated, clear):
    """Мягкие тени в складках и под подбородком: лучи по полусфере, цвет вершины."""
    tree = BVHTree.FromPolygons(co.tolist(), tri.tolist())
    rng = np.random.default_rng(3)
    d = rng.standard_normal((40, 3))
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    res = np.empty(len(co), np.float32)
    for i in range(len(co)):
        if clear[i]:  # глаза и ресницы сидят в глазницах: сплошная тень сделала бы взгляд чёрным
            res[i] = 0.93
            continue
        o = Vector(co[i] + nr[i] * 0.004)
        hit = free = 0.0
        for q in d:
            s = float(q @ nr[i])
            if s < 0:
                q, s = -q, -s
            k = s * (0.75 + 0.25 * q[1])
            free += k
            if tree.ray_cast(o, Vector(q), 0.35)[0] is not None:
                hit += k
        res[i] = 1 - 0.72 * hit / free
        if seated and co[i][1] < 0.45:
            res[i] *= 0.55 + 0.45 * max(0, co[i][1]) / 0.45  # под столом темнее
    return res


# ---------- запись glb ----------
class Glb:
    def __init__(self):
        self.bin = bytearray()
        self.j = dict(asset=dict(version="2.0", generator="build_people.py", copyright="CC0, MakeHuman"), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[], materials=[], textures=[], images=[], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071)], skins=[], extensionsUsed=["EXT_texture_webp"], extensionsRequired=["EXT_texture_webp"])

    def view(self, data, target=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        self.j["bufferViews"].append(dict(buffer=0, byteOffset=len(self.bin), byteLength=len(data), **({"target": target} if target else {})))
        self.bin += data
        return len(self.j["bufferViews"]) - 1

    def acc(self, a, kind, comp, target=None, bounds=False, norm=False):
        q = dict(bufferView=self.view(a.tobytes(), target), componentType=comp, count=len(a) if kind != "SCALAR" else a.size, type=kind)
        if bounds:
            q.update(min=a.min(0).tolist(), max=a.max(0).tolist())
        if norm:
            q["normalized"] = True
        self.j["accessors"].append(q)
        return len(self.j["accessors"]) - 1

    def node(self, **q):
        self.j["nodes"].append(q)
        return len(self.j["nodes"]) - 1

    def material(self, name, atlas):
        b = io.BytesIO()
        atlas.save(b, "WEBP", quality=82, method=6, exact=True)
        log(f"{name}: лист {len(b.getvalue()) // 1024} КБ")
        self.j["images"].append(dict(bufferView=self.view(b.getvalue()), mimeType="image/webp"))
        self.j["textures"].append(dict(sampler=0, extensions=dict(EXT_texture_webp=dict(source=len(self.j["images"]) - 1))))
        look = dict(doubleSided=True, pbrMetallicRoughness=dict(baseColorTexture=dict(index=len(self.j["textures"]) - 1), metallicFactor=0, roughnessFactor=0.8))
        # брови и ресницы полупрозрачные: у тонких волосков мягкий край
        self.j["materials"] += [dict(name=name, alphaMode="MASK", alphaCutoff=0.4, **look), dict(name=f"{name}_soft", alphaMode="BLEND", **look)]
        n = len(self.j["materials"])
        return n - 2, n - 1

    def mesh(self, name, co, nr, uv, ao, tri, material, skin=None, w=None):
        F, U = 5126, 5121
        px = uv * ATLAS  # в тени кожа теплеет, а не сереет
        skin_ = np.logical_or.reduce([(px[:, 0] > x) & (px[:, 0] < x + w_) & (px[:, 1] > y) & (px[:, 1] < y + h_) for x, y, w_, h_ in (TILE["face"], TILE["hands"])])
        shadow = np.where(skin_[:, None], np.clip(ao, 0.01, 1)[:, None] ** np.array([0.62, 1.0, 1.12]), np.clip(ao, 0, 1)[:, None])
        at = dict(POSITION=self.acc(co.astype("<f4"), "VEC3", F, 34962, True), NORMAL=self.acc(nr.astype("<f4"), "VEC3", F, 34962), TEXCOORD_0=self.acc(uv.astype("<f4"), "VEC2", F, 34962), COLOR_0=self.acc(np.column_stack([(shadow * 255).astype(np.uint8), np.full(len(co), 255, np.uint8)]), "VEC4", U, 34962, norm=True))
        if skin is not None:
            top = np.argsort(-w, 1)[:, :4]
            k = np.take_along_axis(w, top, 1)
            k /= np.maximum(k.sum(1, keepdims=True), 1e-6)
            at["JOINTS_0"] = self.acc(np.where(k > 0, top, 0).astype(np.uint8), "VEC4", U, 34962)
            at["WEIGHTS_0"] = self.acc(k.astype("<f4"), "VEC4", F, 34962)
        self.j["meshes"].append(dict(name=name, primitives=[dict(attributes=at, indices=self.acc(t.astype("<u4").ravel(), "SCALAR", 5125, 34963), material=m) for t, m in zip(tri, material) if len(t)]))
        n = self.node(name=name, mesh=len(self.j["meshes"]) - 1, **({"skin": skin} if skin is not None else {}))
        self.j["scenes"][0]["nodes"].append(n)
        log(f"{name}: {sum(map(len, tri))} треугольников, {len(co)} вершин")

    def skin(self, name, joints):
        """Кости без поворота в покое: приложение вращает их прямо по осям зала."""
        ids, mats = {}, []
        for b in SLIM:
            up = BONES[b]["parent"]
            while up and up not in SLIM:
                up = BONES[up]["parent"]
            t = joints[b] - (joints[up] if up else 0)
            ids[b] = self.node(name=b.replace(".", ""), translation=[float(c) for c in t])
            if up:
                self.j["nodes"][ids[up]].setdefault("children", []).append(ids[b])
            m = np.eye(4, dtype=np.float32)
            m[3, :3] = -joints[b]
            mats.append(m)
        self.j["scenes"][0]["nodes"].append(ids["root"])
        self.j["skins"].append(dict(name=name, joints=[ids[b] for b in SLIM], skeleton=ids["root"], inverseBindMatrices=self.acc(np.stack(mats).reshape(-1, 16).astype("<f4"), "MAT4", 5126)))
        return len(self.j["skins"]) - 1

    def save(self, path):
        while len(self.bin) % 4:
            self.bin.append(0)
        self.j["buffers"] = [dict(byteLength=len(self.bin))]
        if not self.j["skins"]:
            del self.j["skins"]
        h = json.dumps(self.j, separators=(",", ":")).encode()
        h += b" " * (-len(h) % 4)
        with open(path, "wb") as f:
            f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(h) + len(self.bin)) + struct.pack("<I4s", len(h), b"JSON") + h + struct.pack("<I4s", len(self.bin), b"BIN\0") + self.bin)


def hand_shapes(rig, v, shut):
    """shut — та же фигура с опущенными веками. Три формы кисти относительно спокойной: прямые сомкнутые пальцы, вытянутый указательный и хват, когда человек держит вещь. Точки — от запястья, в метрах."""
    body = np.arange(13380)
    faces = BASE.a["faceVerts"].reshape(-1, 4).astype(np.int64)
    aims, spins = pose(rig, "stand")
    calm = solve(rig, "stand")
    wrist = {s: rig.o[f"wrist.{s}"].copy() for s in "LR"}
    turned = {s: rig.R[f"wrist.{s}"].copy() for s in "LR"}
    head = rig.o["head"].copy()
    calm_R, calm_o = calm

    def bent(shape):
        a, q = dict(aims), {b: w for b, w in spins.items() if not b.startswith("finger")}
        for s, k in (("L", 1), ("R", -1)):
            long = rig.head[f"finger3-1.{s}"] - rig.head[f"wrist.{s}"]
            across = rig.head[f"finger5-1.{s}"] - rig.head[f"finger2-1.{s}"]
            long, across = turned[s] @ long / np.linalg.norm(long), turned[s] @ across / np.linalg.norm(across)
            for f in range(2, 6):
                straight = long + across * (0.05 * (3.4 - f))  # пальцы сходятся к кончикам
                for n in (1, 2, 3):
                    if shape == "palm" or (shape == "point" and f == 2):
                        a[f"finger{f}-{n}.{s}"] = straight
                    else:
                        q[f"finger{f}-{n}.{s}"] = [(across, k * (({1: 62, 2: 78, 3: 35}[n]) if shape == "grip" else 70 if n < 3 else 45))]
            if shape == "palm":  # большой палец лежит вдоль указательного
                a[f"finger1-2.{s}"] = a[f"finger1-3.{s}"] = long - across * 0.1
            if shape == "grip":  # большой ложится поверх согнутых
                inward = k * np.cross(across, long)
                a[f"finger1-2.{s}"], a[f"finger1-3.{s}"] = long * 0.8 + inward * 0.55, long * 0.55 + inward * 0.35 + across * 0.75
        return rig.solve(a, q)

    def placed(solved):
        Rs, off = solved
        w = WEIGHTS[body]
        return np.einsum("vb,bij,vj->vi", w, Rs, v[body], optimize=True) + w @ off

    def normals(c):
        f = faces[(faces < 13380).all(1)]
        n = np.zeros_like(c)
        g = np.cross(c[f[:, 2]] - c[f[:, 0]], c[f[:, 3]] - c[f[:, 1]])
        for j in range(4):
            np.add.at(n, f[:, j], g)
        return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)

    base = placed(calm)
    shapes = {q: placed(bent(q)) for q in ("palm", "point", "grip")}
    away, out = np.array([-0.1, 0.1, -0.1]), {}
    mine = SLIM_OF[WEIGHTS[body].argmax(1)]
    for s in "LR":
        at = np.flatnonzero(mine == SLIM.index(f"wrist.{s}"))
        n0 = normals(base)[at]
        out[s] = dict(at=((base[at] - wrist[s]) * away).round(5).ravel().tolist(), **{q: dict(move=((c[at] - base[at]) * away).round(5).ravel().tolist(), turn=((normals(c)[at] - n0) * np.sign(away)).round(3).ravel().tolist()) for q, c in shapes.items()})
    # веки: точки лица вокруг глаз, от кости головы
    closed = np.einsum("vb,bij,vj->vi", WEIGHTS[body], calm_R, shut[body], optimize=True) + WEIGHTS[body] @ calm_o
    pull = np.linalg.norm(closed - base, axis=1)
    lids = np.flatnonzero(pull > 0.002)
    near = np.flatnonzero((np.abs(base[:, None] - base[lids][None]).max(2).min(1) < 0.12))
    move = (closed[near] - base[near]) * away
    turn_ = (normals(closed)[near] - normals(base)[near]) * np.sign(away)
    out["head"] = dict(at=((base[near] - head) * away).round(5).ravel().tolist(), lids=dict(move=move.round(5).ravel().tolist(), turn=turn_.round(3).ravel().tolist()))
    # где надевают кольцо: на нижней фаланге безымянного пальца правой руки, ближе к суставу. Центр и толщина — по окружности,
    # вписанной в кожу пальца: сама кость идёт не по его середине. Место и направление — для каждой формы кисти
    skin = np.flatnonzero(WEIGHTS[body].argmax(1) == ORDER.index("finger4-1.R"))
    bone = ORDER.index("finger4-1.R")
    ring, belt = dict(at=[]), None
    for solved in (calm, *(bent(q) for q in ("palm", "point", "grip"))):
        low, high = (solved[0][bone] @ rig.head[f"finger4-{n}.R"] + solved[1][bone] for n in (1, 2))
        long = np.linalg.norm(high - low)
        along = (high - low) / long
        rel = placed(solved)[skin] - low
        t = rel @ along
        if belt is None:
            belt = (t > long * 0.5) & (t < long * 0.9)
        e1 = np.cross(along, [0, 0, 1.0])
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(along, e1)
        q = np.stack([rel[belt] @ e1, rel[belt] @ e2], 1)
        fit = np.linalg.lstsq(np.column_stack([2 * q, np.ones(len(q))]), (q * q).sum(1), rcond=None)[0]
        mid = low + along * t[belt].mean() + e1 * fit[0] + e2 * fit[1]
        ring["at"].append(np.concatenate([(mid - wrist["R"]) * away, along * np.sign(away)]).round(5).tolist())
        ring.setdefault("r", round(float(np.percentile(np.linalg.norm(q - fit[:2], axis=1), 85)) * 0.1, 5))
    log(f"  кольцо: радиус {ring['r'] * 1000:.1f} мм, точек в поясе {belt.sum()}")
    out["ring"] = ring
    return out


bpy.ops.wm.read_factory_settings(use_empty=True)
AWAY = np.array([-0.1, 0.1, -0.1])  # дециметры → метры, лицом в −Z
SEAT_TOP, SEAT_BACK = 0.468, 0.185  # верх примятой подушки и место перед спинкой стула из build_venue.py
for i, (name, p) in enumerate(PEOPLE.items()):
    if ONLY and name not in ONLY:
        continue
    if p.get("walk"):
        os.makedirs(os.path.join(ROOT, ".cache"), exist_ok=True)
        v = shaped(p)
        with open(os.path.join(ROOT, ".cache", f"hands_{name}.json"), "w") as f:
            shut = shaped({**p, "face": {**p.get("face", {}), MIMIC + "eye-left-closure": 1, MIMIC + "eye-right-closure": 1}})
            json.dump(hand_shapes(Rig(v), v, shut), f)
    if "--hands" in sys.argv:
        continue
    out = os.environ.get("PEOPLE_OUT") or os.path.join(ROOT, "public", "models")
    glb = Glb()
    v, res, atlas = character(p)
    material = glb.material(name, atlas)
    rig = Rig(v)

    def placed(kind, look, slope=0.17):
        Rs, off = solve(rig, kind, look, slope, p.get("hands", "knees"))

        def raw(pos, w):
            return (np.einsum("vb,bij,vj->vi", w, Rs, pos, optimize=True) + w @ off) * AWAY

        body = {key: raw(pos[np.unique(tv)], skin[np.unique(tv)]) for key, pos, skin, tv, _, _ in res}
        if kind == "stand":
            shift = np.array([0, -body["shoes"][:, 1].min(), 0])
        else:
            hips = raw(v[:13380], WEIGHTS[:13380])
            under = hips[(np.abs(hips[:, 0]) < 0.22) & (hips[:, 2] > -0.12) & (hips[:, 1] < rig.o["root"][1] * 0.1 + 0.05)]
            chest = body["outfit"][body["outfit"][:, 1] > rig.o["root"][1] * 0.1 + 0.15]
            shift = np.array([0, SEAT_TOP - np.percentile(under[:, 1], 3), SEAT_BACK - np.percentile(chest[:, 2], 99)])
            feet = body["shoes"][:, 1].min() + shift[1]
            if abs(feet) > 0.004 and -0.2 < slope + feet * 1.6 < 0.5 and abs(feet) < placed.best:  # колени выше или ниже — ступни встают на пол
                placed.best = abs(feet)
                return placed(kind, look, slope + feet * 1.6)
        return (lambda pos, w: raw(pos, w) + shift), {b: rig.o[b] * AWAY + shift for b in ORDER}

    placed.best = 9
    if p.get("walk"):
        # у гостей, ставших персонажами прогулки, фигура лежит в своём файле: тем, кто только смотрит зал, она не нужна
        file, mat = (Glb(), None) if p.get("apart") else (glb, material)
        mat = mat or file.material(name, atlas)
        put, joints = placed("stand", 0)
        co, nr, uv, w, tri, solid, clear = mesh_of(res, put, "walk")
        file.mesh(f"walk_{name}", co, nr, uv, shade(co, nr, solid, False, clear), tri, mat, file.skin(name, joints), w)
        if p.get("apart"):
            path = os.path.join(out, f"walk_{name}.glb")
            file.save(path)
            log(f"{path}: {os.path.getsize(path) / 1e6:.2f} МБ")
            if "--walk" in sys.argv or not p.get("seated", True):  # сидящих гостей не трогаем
                continue
    put, joints = placed("sit", p["look"])
    for detail_ in ("near", "far"):
        co, nr, uv, w, tri, solid, clear = mesh_of(res, put, detail_)
        glb.mesh(f"sit_{name}" + ("_far" if detail_ == "far" else ""), co, nr, uv, shade(co, nr, solid, True, clear), tri, material)
    log(f"{name}: рост {(v[:13380, 1].max() - v[:13380, 1].min()) / 10:.2f} м, ступни сидя на {put(res[1][1], res[1][2])[:, 1].min():.3f} м")
    path = os.path.join(out, f"person_{name}.glb")
    glb.save(path)
    log(f"{path}: {os.path.getsize(path) / 1e6:.2f} МБ")
