"""
Таблички, доски, картины и экраны для комнат: public/models/rooms-art.webp и раскладка assets/rooms/art.json.
Всё нарисовано скриптом. На фотографиях есть имена и лица — сюда они не попадают. Запуск: npm run rooms:art (Python с Pillow).
"""
import json, math, os, random
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
F = lambda size, bold=True: ImageFont.truetype(os.path.join(ROOT, "assets", "fonts", "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"), size)
R = random.Random(7)
ARTS = {}
PAL = ["#7e6aa8", "#e6a3b6", "#5fa79a", "#e3cf8a", "#8fc0d8", "#d98a6a"]


def art(w, h, back=None):
    def wrap(f):
        im = Image.new("RGBA", (w * 2, h * 2), back or (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        d._image = im
        f(d, w * 2, h * 2)
        ARTS[f.__name__] = im.resize((w, h), Image.LANCZOS)
        return f
    return wrap


def text(d, x, y, s, size, fill="#222", bold=True, anchor="mm", spacing=6):
    d.multiline_text((x, y), s, font=F(int(size), bold), fill=fill, anchor=anchor, align="center", spacing=spacing)


def lines(d, x0, y0, x1, n, step, color="#8a8f99", wide=4):
    for k in range(n):
        d.line([(x0, y0 + k * step), (x0 + (x1 - x0) * R.uniform(0.5, 1), y0 + k * step)], fill=color, width=wide)


def flower(d, x, y, r, c, mid="#ffe38a"):
    for k in range(5):
        a = k * math.tau / 5
        d.ellipse([x + r * math.cos(a) - r * 0.7, y + r * math.sin(a) - r * 0.7, x + r * math.cos(a) + r * 0.7, y + r * math.sin(a) + r * 0.7], fill=c)
    d.ellipse([x - r * 0.45, y - r * 0.45, x + r * 0.45, y + r * 0.45], fill=mid)


def cross(d, x, y, s, c):
    d.rectangle([x - s * 0.09, y - s * 0.6, x + s * 0.09, y + s * 0.6], fill=c)
    d.rectangle([x - s * 0.36, y - s * 0.3, x + s * 0.36, y - s * 0.12], fill=c)


def heart(d, x, y, s, c):
    d.polygon([(x + s * 0.062 * (16 * math.sin(t) ** 3), y - s * 0.062 * (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t))) for t in (math.tau * k / 40 for k in range(40))], fill=c)


def fluid(tones, seed, k=5.0):
    """Разводы краски, как на картинах в коридорах."""
    def draw(d, w, h):
        img = d._image
        px = img.load()
        for j in range(0, h, 2):
            for i in range(0, w, 2):
                u, v = i / w, j / h
                a = math.sin(k * (u + 0.3 * math.sin(4.4 * v + seed)) + 2.4 * math.cos(3.1 * u * v + seed * 2)) + 0.6 * math.sin(9 * v + 5 * u + seed) + 0.35 * math.sin(23 * (u - v) + 6 * math.sin(5 * v))
                t = (a + 1.95) / 3.9 * (len(tones) - 1)
                n = min(len(tones) - 2, max(0, int(t)))
                f = min(1, max(0, t - n)) ** 2
                c = tuple(int(p + (q - p) * f) for p, q in zip(tones[n], tones[n + 1])) + (255,)
                for q in range(4):
                    px[min(w - 1, i + q % 2), min(h - 1, j + q // 2)] = c
    return draw


def paint(name, w, h, f):
    im = Image.new("RGBA", (w * 2, h * 2), "white")
    d = ImageDraw.Draw(im)
    d._image = im
    f(d, w * 2, h * 2)
    ARTS[name] = im.resize((w, h), Image.LANCZOS)


TEAL = [(14, 70, 86), (47, 139, 150), (150, 205, 205), (238, 232, 214), (201, 164, 92), (58, 120, 140), (24, 92, 110)]
BLUE = [(247, 247, 245), (222, 230, 239), (120, 158, 200), (28, 72, 136), (20, 48, 96), (150, 180, 212), (244, 245, 246)]
for i in range(3):
    paint(f"teal{i}", 150, 190, fluid(TEAL, 1.7 + i * 2.3))
paint("landing", 256, 256, fluid(BLUE, 4.1, 3.4))


def quatrefoil(d, w, h):
    d.rectangle([0, 0, w, h], fill="#173a7c")
    for _ in range(700):
        x, y = R.uniform(0, w), R.uniform(0, h)
        d.line([(x, y), (x + R.uniform(-30, 30), y + R.uniform(-8, 8))], fill=R.choice(["#12306a", "#1e4a96", "#0f2654", "#2a5aa8"]), width=3)
    s = w / 2
    for j in range(-1, int(h / s) + 2):
        for i in range(-1, 4):
            x, y = i * s + (s / 2 if j % 2 else 0), j * s * 0.86
            r = s * 0.3
            for dx, dy in ((r * 0.62, 0), (-r * 0.62, 0), (0, r * 0.9), (0, -r * 0.9)):
                a = math.degrees(math.atan2(dy, dx))
                d.arc([x + dx - r, y + dy - r, x + dx + r, y + dy + r], a - 118, a + 118, fill="#eef2f7", width=11)


paint("ornament", 110, 330, quatrefoil)


@art(300, 200)
def group36(d, w, h):  # облачко на двери младшей группы
    for x, y, r in ((130, 190, 105), (240, 130, 115), (370, 130, 115), (470, 200, 105), (380, 280, 110), (230, 285, 110)):
        d.ellipse([x - r - 7, y - r - 7, x + r + 7, y + r + 7], fill="#cfe2f4")
    for x, y, r in ((130, 190, 105), (240, 130, 115), (370, 130, 115), (470, 200, 105), (380, 280, 110), (230, 285, 110)):
        d.ellipse([x - r, y - r, x + r, y + r], fill="#fdfcf7")
    for k, c in enumerate(("#e98d8d", "#f1c27a", "#f3e58e", "#9fcf9a", "#8fbfe0")):
        d.arc([60 + k * 9, 60 + k * 9, 220 - k * 9, 220 - k * 9], 180, 300, fill=c, width=9)
    cross(d, 300, 62, 52, "#d9a441")
    text(d, 300, 160, "Младшая", 58, "#2f6fb8")
    text(d, 300, 226, "группа", 58, "#2f6fb8")
    text(d, 300, 300, "3-6 лет", 46, "#d9782c")
    for x in (200, 400):
        heart(d, x, 350, 18, "#e07a7a")


@art(200, 260, "#fffdf6")
def ourclass(d, w, h):
    d.rectangle([10, 10, w - 10, h - 10], outline="#caa765", width=5)
    cross(d, w / 2, 80, 80, "#6b4a2b")
    for x in (120, 280):
        flower(d, x, 84, 18, "#dfe8d4", "#f0c95a")
    text(d, w / 2, 220, "Добро\nпожаловать\nв наш класс!", 46, "#3a2c22")
    heart(d, w / 2, 345, 30, "#c94a4a")
    d.polygon([(110, 400), (200, 380), (290, 400), (290, 470), (200, 450), (110, 470)], fill="#e8d9b2", outline="#8a6a3a")
    text(d, w / 2, 425, "8-9 лет", 32, "#6b4a2b")


@art(260, 150, "#fbf6e6")
def class1011(d, w, h):
    d.rectangle([12, 12, w - 12, h - 12], outline="#b98d4a", width=8)
    text(d, w / 2, 100, "Добро пожаловать", 38, "#3a2c22")
    text(d, w / 2, 180, "10-11 лет", 50, "#8a5a2a")
    for x in (60, w - 60):
        d.polygon([(x - 26, 230), (x, 216), (x + 26, 230), (x + 26, 270), (x, 256), (x - 26, 270)], fill="#e9dcb4", outline="#8a6a3a")


@art(220, 200, "#ffffff")
def feeding(d, w, h):
    text(d, w / 2, 110, "КОМНАТА\nДЛЯ КОРМЛЕНИЯ\nГРУДНЫХ ДЕТЕЙ", 40, "#1e1e22")
    d.ellipse([w / 2 - 44, 200, w / 2 + 44, 288], outline="#c22f2f", width=12)
    d.rectangle([w / 2 - 26, 238, w / 2 + 26, 250], fill="#c22f2f")
    text(d, w / 2, 344, "ПОСТОРОННИМ\nВХОД ЗАПРЕЩЕН", 34, "#c22f2f")


@art(360, 280)
def mother(d, w, h):  # своя картина: мать с ребёнком со спины, без узнаваемых лиц
    for _ in range(5200):
        x, y = R.uniform(0, w), R.uniform(0, h)
        base = (86, 92, 48) if x > w * 0.45 else (150, 128, 88)
        c = tuple(max(0, min(255, q + R.randint(-26, 26))) for q in base)
        d.ellipse([x - 16, y - 9, x + 16, y + 9], fill=c)
    d.ellipse([190, 250, 520, 700], fill="#b06a52")
    d.ellipse([270, 100, 420, 260], fill="#d9a987")
    d.pieslice([254, 80, 440, 260], 165, 375, fill="#2f1f18")
    d.ellipse([400, 70, 460, 130], fill="#2f1f18")
    d.ellipse([400, 330, 640, 700], fill="#efe4cf")
    d.ellipse([440, 236, 560, 356], fill="#e2b592")
    d.pieslice([430, 222, 574, 356], 170, 380, fill="#a85a2c")
    d.line([(300, 420), (420, 470), (500, 440)], fill="#b06a52", width=64)
    d.ellipse([478, 414, 524, 460], fill="#d9a987")
    d.rectangle([0, 500, w, h], fill="#7a5a34")
    for x in (180, 260, 330):
        d.rounded_rectangle([x, 480, x + 44, 510], 10, fill="#e9dfca")


@art(420, 300, "#f7f8f7")
def plan2026(d, w, h):
    d.rectangle([90, 30, w - 60, h - 30], fill="#ffffff", outline="#d5dadd", width=3)
    text(d, w / 2 + 10, 78, "ПЛАНИРОВАНИЕ 2026", 44, "#37475a")
    x0, y0, x1, y1 = 130, 130, w - 90, h - 60
    for i in range(8):
        for j in range(12):
            a, b = x0 + (x1 - x0) * i / 8, y0 + (y1 - y0) * j / 12
            d.rectangle([a, b, a + (x1 - x0) / 8, b + (y1 - y0) / 12], outline="#c9d2d8", width=2, fill=["#eaf1f6", "#fbfcfc"][j % 2] if i else "#dfe9ee")
            if i and R.random() < 0.3:
                d.line([(a + 8, b + 17), (a + R.uniform(30, 66), b + 17)], fill=R.choice(["#d23f6b", "#e07a3a", "#3f7ab8", "#58595b"]), width=7)


@art(360, 140)
def hitherto(d, w, h):
    for j in range(h):
        d.line([(0, j), (w, j)], fill=(60 + j // 6, 92 + j // 5, 120 - j // 8))
    d.polygon([(0, h), (0, 170), (160, 90), (300, 200), (460, 120), (w, 210), (w, h)], fill="#33513a")
    text(d, w / 2, 90, "До сего места помог нам", 42, "#f6ecd0")
    text(d, w / 2, 160, "Господь", 54, "#ffffff")
    text(d, w / 2, 226, "1 Цар. 7:12", 28, "#f6ecd0", False)


@art(300, 60, "#e8dcc0")
def great(d, w, h):
    text(d, w / 2, h / 2, "Велики дела Господни!", 38, "#4a2d18")


@art(300, 200, "#fbfcfb")
def gift(d, w, h):  # доска в классе 8–9
    d.rounded_rectangle([130, 110, 470, 300], 14, fill="#f6e3b0")
    d.polygon([(130, 110), (470, 110), (430, 60), (170, 60)], fill="#c94a4a")
    text(d, w / 2, 86, "Самый дорогой подарок", 21, "#fff")
    text(d, w / 2, 215, "Иисус", 78, "#2f5fa8")
    lines(d, 90, 330, 520, 3, 24, "#3f6fc0", 5)


@art(300, 200, "#fbfcfb")
def scribble(d, w, h):
    d.arc([60, 50, 170, 160], 0, 360, fill="#2f6fd0", width=7)
    d.arc([85, 80, 145, 135], 20, 160, fill="#c0392b", width=7)
    d.ellipse([92, 84, 102, 94], fill="#2f6fd0")
    d.ellipse([128, 84, 138, 94], fill="#2f6fd0")
    text(d, 300, 110, "Привет!", 52, "#3a74c9")
    lines(d, 250, 180, 540, 4, 34, "#9ab4dd", 5)
    d.rectangle([220, 350, 290, 372], fill="#2f9a68")


@art(440, 260)
def grapes(d, w, h):  # стенд с виноградом
    d.polygon([(40, 90), (w - 60, 20), (w - 20, h - 60), (70, h - 20)], fill="#ffffff", outline="#cdd6cc")
    for k in range(3):
        for j in range(2):
            x, y = 230 + k * 190, 90 + j * 190
            d.rectangle([x, y, x + 170, y + 170], fill=["#fdf6df", "#e6f1f8", "#f3ecf8", "#eaf5e6"][(k + j) % 4], outline="#b8c0b8", width=3)
            d.rectangle([x, y, x + 170, y + 30], fill=PAL[(k * 2 + j) % 6])
            lines(d, x + 14, y + 54, x + 156, 5, 22)
    for j, n in enumerate((4, 5, 4, 3, 2, 1)):
        for i in range(n):
            x, y = 140 - n * 17 + i * 34, 250 + j * 30
            d.ellipse([x - 18, y - 18, x + 18, y + 18], fill=["#6a3f8e", "#7d4fa6", "#583377"][(i + j) % 3])
    d.polygon([(90, 200), (140, 160), (200, 190), (180, 236), (110, 240)], fill="#5e9a48")


@art(440, 300)
def creativity(d, w, h):  # «Нити творчества»: флажки и работы на верёвках
    d.rectangle([20, 20, w - 20, h - 20], fill="#ffffff", outline="#e3e6ea", width=4)
    word = "НИТИ ТВОРЧЕСТВА"
    for k, c in enumerate(word):
        x, y = 60 + k * 54, 70 + 26 * math.sin(math.pi * k / 14)
        if c != " ":
            d.polygon([(x - 24, y - 34), (x + 24, y - 34), (x + 24, y + 28), (x, y + 44), (x - 24, y + 28)], fill=["#8c4a3c", "#d9a441", "#51708a", "#c97b63"][k % 4])
            text(d, x, y - 4, c, 34, "#fff")
    for row, y in enumerate((210, 390)):
        d.line([(50, y), (w / 2, y + 24), (w - 50, y)], fill="#c8b48a", width=4)
        for k in range(6):
            x = 80 + k * 128
            c = R.choice(PAL)
            d.rectangle([x, y + 18, x + 96, y + 138], fill=R.choice(["#fdf6df", "#eef4fa", "#fff"]), outline="#cfcfc8", width=3)
            [lambda: flower(d, x + 48, y + 76, 17, c), lambda: heart(d, x + 48, y + 80, 46, c), lambda: d.polygon([(x + 48, y + 34), (x + 80, y + 118), (x + 16, y + 118)], fill=c), lambda: d.ellipse([x + 20, y + 44, x + 76, y + 110], fill=c)][k % 4 if row else (k + 2) % 4]()


@art(360, 330)
def birthdays(d, w, h):  # дни рождения: месяцы без имён
    d.rectangle([20, 90, w - 20, h - 10], fill="#fdf3c4", outline="#8fb86a", width=14)
    for k in range(11):
        x = 60 + k * 60
        d.polygon([(x - 24, 16), (x + 24, 16), (x, 70)], fill=PAL[k % 6])
    text(d, w / 2, 140, "С днём рождения!", 48, "#c0563a")
    for k, m in enumerate(("Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь")):
        x, y = 66 + (k % 3) * 200, 190 + (k // 3) * 108
        d.rounded_rectangle([x, y, x + 186, y + 94], 14, fill="#ffffff", outline=PAL[k % 6], width=5)
        text(d, x + 93, y + 26, m, 26, "#51708a")
        flower(d, x + 93, y + 66, 9, PAL[k % 6])


@art(180, 220)
def welcome(d, w, h):
    d.line([(w / 2, 10), (90, 130)], fill="#b59a6a", width=5)
    d.line([(w / 2, 10), (270, 130)], fill="#b59a6a", width=5)
    d.ellipse([40, 110, 320, 390], fill="#f4ede0", outline="#b98d5a", width=14)
    text(d, 180, 260, "Welcome", 42, "#4a3a2a")
    for k in range(9):
        a = math.pi * (0.95 + k * 0.13)
        x, y = 180 + 134 * math.cos(a), 250 + 134 * math.sin(a)
        d.ellipse([x - 26, y - 14, x + 26, y + 14], fill="#6d9a5a")
        if k % 2:
            flower(d, x, y, 13, R.choice(["#f2d9d9", "#fff", "#e9b7a0"]))


@art(480, 300, "#fdfaf0")
def journey(d, w, h):  # стенд «В путь за Иисусом»
    d.polygon([(180, 60), (780, 60), (745, 100), (780, 140), (180, 140), (215, 100)], fill="#e98f8f")
    text(d, 480, 98, "В путь за Иисусом", 46, "#ffffff")
    for x, y, s in ((120, 100, 1), (850, 110, 1), (850, 330, 0.8)):
        for q, r in ((-40, 34), (0, 46), (42, 32)):
            d.ellipse([x + q * s - r * s, y - r * s, x + q * s + r * s, y + r * s], fill="#cfe4f4")
    for k, c in enumerate(("#e98d8d", "#f1c27a", "#f3e58e", "#9fcf9a", "#8fbfe0")):
        d.arc([40 + k * 12, 170 + k * 12, 220 - k * 12, 350 - k * 12], 180, 360, fill=c, width=12)
    d.ellipse([90, 420, 170, 500], fill="#7ab0d8")
    d.line([(170, 500), (340, 420), (520, 510), (740, 430)], fill="#d8c79a", width=14)


@art(150, 90)
def scroll(d, w, h):
    d.polygon([(20, 40), (w - 20, 20), (w - 34, h - 34), (34, h - 16)], fill="#ecd9ac", outline="#a88648")
    lines(d, 60, 64, w - 60, 4, 24, "#7a5a34", 5)


@art(330, 250)
def corkpapers(d, w, h):  # бумаги на пробковой доске кабинета
    d.rectangle([90, 110, 400, 400], fill="#ffffff")
    lines(d, 120, 160, 380, 7, 32)
    for k, c in enumerate(("#e0417a", "#e0417a", "#f07aa8")):
        d.polygon([(60 + k * 110, 30), (150 + k * 110, 30), (150 + k * 110, 110), (105 + k * 110, 84), (60 + k * 110, 110)], fill=c)
    text(d, 105, 58, "2026", 30, "#fff")
    flower(d, 40, 60, 15, "#f07aa8")
    d.rectangle([440, 90, 620, 230], fill="#8fb2c9")
    d.rectangle([448, 98, 612, 222], fill="#5e8a6a")
    d.rectangle([440, 270, 600, 430], fill="#fdf6df")
    lines(d, 460, 300, 580, 4, 28)


@art(200, 200)
def darts(d, w, h):
    d.ellipse([4, 4, w - 4, h - 4], fill="#17181a")
    for r0, r1, cs in ((160, 150, ("#2f8a4a", "#c0392b")), (150, 100, ("#efe6cc", "#1c1c1e")), (100, 90, ("#2f8a4a", "#c0392b")), (90, 24, ("#efe6cc", "#1c1c1e"))):
        for k in range(20):
            d.pieslice([200 - r0, 200 - r0, 200 + r0, 200 + r0], k * 18 - 9, k * 18 + 9, fill=cs[k % 2])
    d.ellipse([178, 178, 222, 222], fill="#2f8a4a")
    d.ellipse([189, 189, 211, 211], fill="#c0392b")
    for k, n in enumerate((6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5, 20, 1, 18, 4, 13)):
        a = math.radians(k * 18)
        text(d, 200 + 178 * math.cos(a), 200 + 178 * math.sin(a), str(n), 21, "#e8e8e8")


def dial(rim, face, ink):
    def f(d, w, h):
        d.ellipse([2, 2, w - 2, h - 2], fill=rim)
        d.ellipse([26, 26, w - 26, h - 26], fill=face)
        for k in range(12):
            a = math.radians(k * 30 - 90)
            text(d, w / 2 + (w / 2 - 58) * math.cos(a), h / 2 + (w / 2 - 58) * math.sin(a), str(k or 12), 34, ink)
    return f


paint("clock", 160, 160, dial("#4a1f16", "#f7f3e6", "#2a2018"))
paint("clock2", 160, 160, dial("#9a9da1", "#f2f3f4", "#3a3d42"))
for _n in ("clock", "clock2"):
    m = Image.new("L", (640, 640), 0)
    ImageDraw.Draw(m).ellipse([8, 8, 632, 632], fill=255)
    ARTS[_n].putalpha(m.resize((160, 160), Image.LANCZOS))


@art(230, 300, "#ffffff")
def schedule(d, w, h):
    d.rectangle([0, 0, w, 64], fill="#2f5fa8")
    text(d, w / 2, 32, "РАСПИСАНИЕ", 34, "#fff")  # без времени: настоящего на фото не разобрать
    for k in range(5):
        y = 90 + k * 98
        d.rectangle([30, y, w - 30, y + 84], fill=["#eef3f8", "#fbfbf8"][k % 2])
        d.rectangle([30, y, 120, y + 84], fill=PAL[k])
        lines(d, 140, y + 22, w - 50, 3, 22)


@art(150, 210, "#f6df6a")
def notice(d, w, h):
    text(d, w / 2, 50, "СПИСОК", 40, "#3a3320")
    lines(d, 30, 110, w - 30, 11, 28, "#6b5f30")


@art(150, 210, "#ffffff")
def poster(d, w, h):
    d.rectangle([0, 0, w, 110], fill="#1f4f8c")
    text(d, w / 2, 55, "МОЛОДЁЖЬ", 34, "#fff")
    d.rectangle([60, 150, 240, 330], outline="#111", width=8)
    lines(d, 50, 360, w - 50, 2, 26)


@art(180, 250, "#1b1c20")
def calendar(d, w, h):
    text(d, w / 2, 60, "2026", 84, "#e8c46a")
    for m in range(12):
        x, y = 30 + (m % 3) * 104, 120 + (m // 3) * 92
        for q in range(28):
            d.rectangle([x + (q % 7) * 12, y + (q // 7) * 14, x + (q % 7) * 12 + 7, y + (q // 7) * 14 + 7], fill="#d8d8d8" if q % 7 < 5 else "#d06a5a")


@art(200, 300, "#dfeaf0")
def moldova(d, w, h):
    # условная карта: очертания без подписей мест
    pts = [(70, 40), (190, 70), (260, 150), (300, 250), (350, 330), (330, 420), (270, 440), (250, 540), (190, 560), (190, 420), (130, 300), (80, 180)]
    d.polygon(pts, fill="#f3e2a6", outline="#a87a3a")
    d.line([(250, 120), (290, 250), (345, 350)], fill="#4f8fc0", width=9)
    d.line([(80, 60), (120, 240), (185, 420)], fill="#4f8fc0", width=9)
    for _ in range(26):
        x, y = R.uniform(140, 270), R.uniform(110, 420)
        d.ellipse([x - 4, y - 4, x + 4, y + 4], fill="#b03a2e")
    text(d, w / 2, 24, "МОЛДОВА", 32, "#51708a")


@art(180, 240, "#fff7f2")
def rules(d, w, h):
    text(d, w / 2, 40, "ПРАВИЛА", 40, "#e0415f")
    for k in range(6):
        x, y = 30 + (k % 2) * 160, 80 + (k // 2) * 130
        d.rounded_rectangle([x, y, x + 140, y + 112], 16, fill=["#ffe1e6", "#e3f1fb", "#fdf1c8", "#e4f4df", "#efe6f8", "#fde4d2"][k])
        flower(d, x + 70, y + 44, 14, PAL[k])
        d.line([(x + 24, y + 92), (x + 116, y + 92)], fill="#8a8f99", width=5)


@art(150, 150)
def snowflake(d, w, h):
    for k in range(6):
        a = k * math.pi / 3
        x, y = 150 + 130 * math.cos(a), 150 + 130 * math.sin(a)
        d.line([(150, 150), (x, y)], fill="#5f9fd8", width=16)
        for q in (0.5, 0.75):
            for s in (-1, 1):
                p = (150 + 130 * q * math.cos(a), 150 + 130 * q * math.sin(a))
                d.line([p, (p[0] + 36 * math.cos(a + s * 0.8), p[1] + 36 * math.sin(a + s * 0.8))], fill="#5f9fd8", width=11)
    d.ellipse([110, 110, 190, 190], fill="#bfe0f6", outline="#5f9fd8", width=6)


@art(150, 190)
def ginger(d, w, h):  # простой пряник, без лица ребёнка
    c, e = "#a8642f", "#fff6e6"
    d.ellipse([92, 20, 208, 136], fill=c)
    d.rounded_rectangle([90, 120, 210, 270], 40, fill=c)
    d.line([(110, 160), (40, 140)], fill=c, width=50)
    d.line([(190, 160), (260, 140)], fill=c, width=50)
    for x, x1 in ((115, 85), (185, 215)):
        d.line([(x, 250), (x1, 340)], fill=c, width=56)
        d.ellipse([x1 - 28, 312, x1 + 28, 368], fill=c)
    for x in (22, 252):
        d.ellipse([x - 4, 114, x + 46, 164], fill=c)
    for x in (128, 164):
        d.ellipse([x, 66, x + 11, 77], fill=e)
    d.arc([122, 70, 178, 112], 20, 160, fill=e, width=6)
    for y in (160, 195, 230):
        d.ellipse([143, y, 157, y + 14], fill="#c0392b")


def mitten(name, base, bits):
    def f(d, w, h):
        d.rounded_rectangle([60, 30, 210, 250], 74, fill=base)
        d.ellipse([18, 130, 112, 224], fill=base)
        d.rectangle([66, 236, 204, 300], fill=bits[0])
        for k in range(7):
            x, y = R.uniform(90, 180), R.uniform(60, 210)
            [lambda: d.rectangle([x - 16, y - 16, x + 16, y + 16], fill=bits[k % 3]), lambda: flower(d, x, y, 10, bits[k % 3]), lambda: heart(d, x, y, 24, bits[k % 3])][k % 3]()
    im = Image.new("RGBA", (260, 320), (0, 0, 0, 0))
    f(ImageDraw.Draw(im), 260, 320)
    ARTS[name] = im.resize((104, 128), Image.LANCZOS)


for n_, b_, t_ in (("mit0", "#f2d53c", ("#e58fb4", "#c23a6a", "#8fc0d8")), ("mit1", "#2f5fc0", ("#d23a3a", "#f2d53c", "#4faa6a")), ("mit2", "#d2303f", ("#f2d53c", "#fff", "#f0a0b8")), ("mit3", "#2f8a4a", ("#f2d53c", "#c02f3f", "#fff")), ("mit4", "#3a3078", ("#c04f9a", "#7ab0d8", "#f2d53c"))):
    mitten(n_, b_, t_)


@art(90, 80)
def butterfly(d, w, h):
    for s in (-1, 1):
        d.ellipse([90 + s * 40 - 38, 14, 90 + s * 40 + 38, 86], fill="#d94fa0" if s < 0 else "#e06ab0")
        d.ellipse([90 + s * 30 - 26, 74, 90 + s * 30 + 26, 136], fill="#f08fc8")
    d.rectangle([86, 22, 94, 132], fill="#4a2a3a")


@art(180, 180)
def worlds(d, w, h):  # кружок-аппликация с днями творения
    d.ellipse([6, 6, w - 6, h - 6], fill="#2f7ab8")
    for _ in range(60):
        x, y = R.uniform(70, 290), R.uniform(70, 290)
        d.ellipse([x - 16, y - 10, x + 16, y + 10], fill=R.choice(["#4fae5a", "#e0a83a", "#d85a4a", "#8fd0e8", "#7a4fa6"]))


@art(180, 180)
def sun(d, w, h):
    for k in range(12):
        a = k * math.tau / 12
        d.polygon([(180 + 90 * math.cos(a - 0.2), 180 + 90 * math.sin(a - 0.2)), (180 + 172 * math.cos(a), 180 + 172 * math.sin(a)), (180 + 90 * math.cos(a + 0.2), 180 + 90 * math.sin(a + 0.2))], fill="#f0912c")
    d.ellipse([84, 84, 276, 276], fill="#f8c83a")


@art(320, 190)
def field(d, w, h):  # пейзаж в кабинете
    for j in range(h):
        d.line([(0, j), (w, j)], fill=(150 + j // 6, 190 - j // 8, 205 - j // 3))
    for k in range(90):
        x = R.uniform(0, w)
        r = R.uniform(24, 58)
        d.ellipse([x - r, 110 - r, x + r, 170 + r], fill=R.choice(["#3f6a34", "#557f3a", "#2f5530", "#7a8f3a"]))
    d.rectangle([0, 210, w, h], fill="#6f9a48")
    for _ in range(500):
        x, y = R.uniform(0, w), R.uniform(214, h)
        d.line([(x, y), (x + 3, y - 14)], fill=R.choice(["#86b058", "#5a8238", "#94bc66"]), width=3)


@art(260, 170, "#0f1a2e")
def desktop(d, w, h):
    for j in range(h):
        d.line([(0, j), (w, j)], fill=(18 + j // 12, 38 + j // 6, 74 + j // 4))
    for k in range(8):
        d.rounded_rectangle([20 + (k // 4) * 60, 20 + (k % 4) * 70, 56 + (k // 4) * 60, 56 + (k % 4) * 70], 8, fill=PAL[k % 6])
    d.rectangle([0, h - 26, w, h], fill="#0b1220")
    d.rectangle([170, 40, 480, 250], fill="#f2f4f7")
    d.rectangle([170, 40, 480, 64], fill="#3a74c9")
    lines(d, 190, 90, 460, 7, 22)


@art(300, 170, "#17191d")
def mixer(d, w, h):  # программа пульта: полоски уровней
    for k in range(24):
        x, v = 16 + k * 24, R.uniform(0.2, 0.9)
        for q in range(20):
            on = q / 20 < v
            d.rectangle([x, 300 - q * 13, x + 16, 309 - q * 13], fill=("#e04a3a" if q > 17 else "#e8c23a" if q > 13 else "#3fc06a") if on else "#2a2d33")
    d.rectangle([0, 0, w, 26], fill="#2c313a")


@art(220, 70)
def upsign(d, w, h):
    text(d, w / 2, h / 2, "MIDAS", 72, "#d8b45a")


@art(120, 130, "#fdfdfb")
def paper(d, w, h):
    text(d, w / 2, 36, "ВНИМАНИЕ", 30, "#b03030")
    lines(d, 26, 80, w - 26, 6, 26)


@art(200, 110)
def houses(d, w, h):  # бумажные домики на пианино
    for x, c, hh in ((20, "#b98048", 120), (130, "#e8d9b8", 150), (250, "#c98f54", 110)):
        d.rectangle([x, h - hh, x + 100, h], fill=c)
        d.polygon([(x - 8, h - hh), (x + 50, h - hh - 60), (x + 108, h - hh)], fill="#8a5a34")
        for q in (16, 58):
            d.rectangle([x + q, h - hh + 24, x + q + 26, h - hh + 56], fill="#f7e39a")


def pack(width=2048, gap=6):
    x = y = row = 0
    spots = {}
    for name, im in sorted(ARTS.items(), key=lambda q: (-q[1].height, q[0])):
        w, h = im.size
        if x + w + gap > width:
            x, y, row = 0, y + row + gap, 0
        spots[name] = (x, y, w, h)
        x, row = x + w + gap, max(row, h)
    return spots, y + row


if __name__ == "__main__":
    spots, height = pack()
    H = 1024 if height <= 1024 else 2048
    sheet = Image.new("RGBA", (2048, H), (255, 255, 255, 0))
    for n, (x, y, w, h) in spots.items():
        im = ARTS[n].copy()
        sheet.paste(im, (x, y))
    sheet.save(os.path.join(ROOT, "public", "models", "rooms-art.webp"), quality=88, method=6)
    with open(os.path.join(ROOT, "assets", "rooms", "art.json"), "w", encoding="utf-8") as f:
        json.dump({n: [round(x / 2048, 5), round(y / H, 5), round(w / 2048, 5), round(h / H, 5), int(ARTS[n].getextrema()[3][0] < 250)] for n, (x, y, w, h) in sorted(spots.items())}, f, ensure_ascii=False, indent=0)
    print(f"картинок {len(spots)}, лист 2048×{H}, занято {height}")
