"""
Материалы зала: дубовые доски, ткань и ковролин, еловая ветка. Рисуется кодом то, для чего нет хороших фотосканов;
потом scans.py заменяет доски, лён, обивку, дерево и ветку настоящими.
Запуск: npm run venue:textures (нужны numpy и Pillow). Результат лежит в Git, для сборки модели запускать не нужно.

  public/models/wood.webp    доски, 1,2 × 2,4 м, повторяется без шва
  public/models/weave.webp   R — лён скатерти, G — обивка, B — ковролин; среднее каждого канала 0,5
  public/models/grain.webp   дерево без стыков: крест, ясли, стол
  public/models/marble.webp  пол коридора
  assets/venue/sprig.png     еловая ветка с прозрачностью: гирлянды на столах и ёлки (для сборки)
  public/models/sprig.webp   она же для приложения
"""
import math, os, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
g = np.random.default_rng(26122026)


def noise(h, w, sy, sx):
    """Гладкий шум без шва: размытие делается по кругу, среднее 0, разброс 1."""
    fy, fx = np.fft.fftfreq(h)[:, None], np.fft.fftfreq(w)[None]
    k = np.exp(-2 * (math.pi ** 2) * ((fy * sy) ** 2 + (fx * sx) ** 2))
    n = np.fft.ifft2(np.fft.fft2(g.standard_normal((h, w))) * k).real
    return (n - n.mean()) / n.std()


def wood(n=1024, planks=16):
    pw = n // planks
    light, dark = np.array([0.80, 0.62, 0.41]), np.array([0.50, 0.33, 0.18])
    fine, mid, pores = noise(n, n, 46, 0.9), noise(n, n, 90, 4), noise(n, n, 9, 0.6)
    warp = noise(n, n, 70, 14)
    y, x = np.mgrid[0:n, 0:n]
    out = np.zeros((n, n, 3))
    gap = np.ones((n, n))
    for i in range(planks):
        sl = slice(i * pw, (i + 1) * pw)
        cuts = np.sort((g.random() + np.array([0, 0.36 + 0.2 * g.random()])) % 1) * n
        seg = (np.digitize(y[:, sl], cuts) % 2)
        tone = np.where(seg == 0, g.normal(0, 0.055), g.normal(0, 0.055))
        hue = np.where(seg == 0, g.normal(0, 0.007), g.normal(0, 0.007))
        u = (x[:, sl] - i * pw - pw * g.uniform(0.2, 0.8)) / pw
        rings = np.sin((u * g.uniform(9, 17) + warp[:, sl] * 1.1) * 2.2)  # годовые кольца, вытянутые вдоль доски
        t = 0.30 + tone + 0.055 * rings + 0.06 * fine[:, sl] + 0.05 * mid[:, sl] + 0.09 * np.clip(pores[:, sl] - 1.3, 0, 2)
        c = light + (dark - light) * np.clip(t, 0, 1)[..., None]
        c[..., 0] += hue
        c[..., 2] -= hue * 0.5
        out[:, sl] = c
        e = np.minimum(x[:, sl] - i * pw, (i + 1) * pw - 1 - x[:, sl])
        gap[:, sl] *= np.where(e < 1, 0.58, np.where(e < 2, 0.88, 1))
        for q in cuts:
            d = np.abs((y[:, sl] - q + n / 2) % n - n / 2)
            gap[:, sl] *= np.where(d < 1, 0.62, 1)
    Image.fromarray((np.clip(out * gap[..., None], 0, 1) * 255).astype(np.uint8)).save(os.path.join(ROOT, "public", "models", "wood.webp"), quality=84, method=6)


def weave(n=512):
    y, x = np.mgrid[0:n, 0:n]
    th = 8  # толщина нити, px
    over = ((x // th + y // th) % 2).astype(bool)
    round_ = lambda q: np.sin((q % th + 0.5) / th * math.pi)
    slub_x, slub_y = noise(n, n, 1.5, 40), noise(n, n, 40, 1.5)
    linen = np.where(over, round_(y) * (1 + 0.16 * slub_x), round_(x) * (1 + 0.16 * slub_y))
    ribs = np.sin((x + y) / 4 * math.pi / 2) * 0.5 + np.sin((x - y) / 8 * math.pi / 2) * 0.35  # диагональное плетение обивки
    fabric = ribs + 0.55 * noise(n, n, 1.2, 1.2) + 0.25 * noise(n, n, 14, 14)
    pile = noise(n, n, 1.1, 1.1) + 0.6 * noise(n, n, 3, 3) + 0.35 * noise(n, n, 20, 20)
    ch = [np.clip(0.5 + (c - c.mean()) / c.std() * k, 0, 1) for c, k in ((linen, 0.13), (fabric, 0.15), (pile, 0.16))]
    Image.fromarray((np.stack(ch, -1) * 255).astype(np.uint8)).save(os.path.join(ROOT, "public", "models", "weave.webp"), quality=80, method=6)


def sprig(w=512, h=1024, ss=3):
    r = random.Random(7)
    im = Image.new("RGBA", (w * ss, h * ss), (40, 78, 50, 0))
    d = ImageDraw.Draw(im)
    needles = []

    def twig(x, y, a, length, nl):
        n = int(length / 5.2)
        bend = r.uniform(-0.25, 0.25)
        for i in range(n):
            t = i / n
            aa = a + bend * t
            x += math.sin(aa) * length / n
            y -= math.cos(aa) * length / n
            for s in (-1, 1):
                na = aa + s * (1.05 - 0.45 * t) + r.uniform(-0.14, 0.14)
                l = nl * (1 - 0.35 * t) * r.uniform(0.8, 1.1)
                needles.append((r.random() * 0.6 + t * 0.4, x, y, x + math.sin(na) * l, y - math.cos(na) * l))
            if i % 3 == 0:
                needles.append((1.05, x, y, x + math.sin(aa + r.uniform(-0.3, 0.3)) * nl * 0.8, y - math.cos(aa) * nl * 0.8))
        return x, y

    path = [(w / 2 + 10 * math.sin(i / 100 * 3), h - 14 - i / 100 * (h - 70)) for i in range(101)]
    d.line([(x * ss, y * ss) for x, y in path], fill=(92, 66, 42, 255), width=9 * ss)
    for i in range(6, 97, 6):
        x, y = path[i]
        t = i / 100
        for s in (-1, 1):
            L_ = (w * 0.47) * (1 - t) ** 0.75 * (0.55 + 0.45 * min(1, t / 0.18)) * r.uniform(0.88, 1.06)
            a = s * (0.98 - 0.35 * t) + r.uniform(-0.07, 0.07)
            d.line([(x * ss, y * ss), ((x + math.sin(a) * L_ * 0.9) * ss, (y - math.cos(a) * L_ * 0.9) * ss)], fill=(84, 66, 40, 255), width=4 * ss)
            twig(x, y, a, L_, 40)
    twig(w / 2, h - 30, 0, h - 90, 38)
    lo, hi = np.array([22, 58, 38]), np.array([112, 156, 98])
    for k, x0, y0, x1, y1 in sorted(needles):
        c = tuple(int(v) for v in lo + (hi - lo) * min(1, max(0, k * 0.85 + r.uniform(-0.1, 0.1))))
        d.line([(x0 * ss, y0 * ss), (x1 * ss, y1 * ss)], fill=c + (255,), width=int(3.4 * ss))
    im = im.resize((w // 1, h // 1), Image.LANCZOS)
    a = np.asarray(im).astype(np.float32)
    # цвет под прозрачностью — тёмная хвоя: у краёв не появится светлой каймы
    rgb, al = a[..., :3], a[..., 3:] / 255
    fill = np.asarray(Image.fromarray((rgb * al).astype(np.uint8)).filter(ImageFilter.GaussianBlur(10))).astype(np.float32)
    cover = np.asarray(Image.fromarray((al[..., 0] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(10))).astype(np.float32)[..., None] / 255
    base = np.where(cover > 0.02, fill / np.maximum(cover, 0.02), [40, 78, 50])
    rgb = np.where(al > 0.98, rgb, base)
    done = Image.fromarray(np.concatenate([np.clip(rgb, 0, 255), al * 255], -1).astype(np.uint8))
    done.save(os.path.join(ROOT, "assets", "venue", "sprig.png"), optimize=True)
    done.resize((w // 2, h // 2), Image.LANCZOS).save(os.path.join(ROOT, "public", "models", "sprig.webp"), quality=82, exact=True, method=6)



def grain(n=512):
    """Дерево без стыков досок: крест, ясли, стол. Рисунок вытянут вдоль картинки, повторяется без шва."""
    warp, fine, pores = noise(n, n, 90, 22), noise(n, n, 60, 1.1), noise(n, n, 14, 0.7)
    x = np.mgrid[0:n, 0:n][1] / n
    rings = np.sin((x * 9 + warp * 0.42) * 2 * math.pi)
    t = 0.80 + 0.07 * rings + 0.055 * fine - 0.1 * np.clip(pores - 1.2, 0, 2)
    Image.fromarray((np.clip(t, 0, 1) * 255).astype(np.uint8)).convert("RGB").save(os.path.join(ROOT, "public", "models", "grain.webp"), quality=80, method=6)


def marble(n=1024, tiles=4):
    """Пол коридора: белый глянцевый керамогранит 60 × 60 см с серыми прожилками и тёмным швом. Картинка — 2,4 × 2,4 м."""
    m = n // tiles
    out = np.zeros((n, n, 3))
    y, x = np.mgrid[0:m, 0:m] / m
    for i in range(tiles):
        for j in range(tiles):
            cloud, wx, wy = noise(m, m, 34, 34), noise(m, m, 52, 52), noise(m, m, 13, 13)
            v = 0.93 + 0.012 * cloud
            for k in range(2):  # широкая прожилка наискосок и тонкая рядом
                a = g.uniform(0.5, 1.1) + (math.pi / 2 if g.random() < 0.3 else 0)
                d = np.abs((x - 0.5) * math.sin(a) - (y - 0.5) * math.cos(a) + g.uniform(-0.3, 0.3) + 0.07 * wx + 0.02 * wy)
                w = (0.036 if k == 0 else 0.007) * np.clip(1 + 0.8 * noise(m, m, 40, 40), 0.15, 2.4)
                v -= (0.24 if k == 0 else 0.17) * np.exp(-(d / w) ** 2) * np.clip(0.75 + 0.35 * cloud, 0.2, 1)
            c = np.stack([v, v * 0.995, v * 0.985], -1)
            e = np.minimum(np.minimum(x, 1 - x), np.minimum(y, 1 - y)) * m
            c *= np.where(e < 1.1, 0.42, np.where(e < 2, 0.8, 1))[..., None]
            out[i * m:(i + 1) * m, j * m:(j + 1) * m] = c
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(os.path.join(ROOT, "public", "models", "marble.webp"), quality=80, method=6)


wood()
weave()
sprig()
grain()
marble()  # последним: порядок случайных чисел у остальных картинок не меняется


def ground():
    """Асфальт, снег и крыши города — фотосканы Poly Haven (CC0), серые: цвет даёт приложение, картинка — только фактуру."""
    import io, urllib.request
    cache = os.path.join(ROOT, ".cache", "polyhaven")
    os.makedirs(cache, exist_ok=True)
    for name, asset, spread in (("asphalt", "asphalt_02", 0.17), ("snow", "snow_02", 0.11), ("roof", "roof_09", 0.2)):
        file = os.path.join(cache, f"{asset}_diff_1k.jpg")
        if not os.path.exists(file):
            url = f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{asset}/{asset}_diff_1k.jpg"
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "texture-fetch"}), timeout=60) as r:
                open(file, "wb").write(r.read())
        v = np.asarray(Image.open(file).convert("L"), np.float32) / 255
        # крупные пятна убираем: на повторе они выдают плитку
        v = v - np.asarray(Image.fromarray((v * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(90)), np.float32) / 255 * 0.7
        v = np.clip((v - v.mean()) / v.std() * spread + 0.5, 0, 1)
        Image.fromarray((v * 255).astype(np.uint8)).convert("RGB").save(os.path.join(ROOT, "public", "models", f"{name}.webp"), quality=78, method=6)


ground()
