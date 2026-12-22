"""
Настоящие материалы вместо нарисованных: фотосканы Poly Haven (https://polyhaven.com, лицензия CC0 — можно всё и без подписи).
Запуск: npm run venue:textures (нужны сеть, numpy и Pillow). Исходники складываются в .cache, результат лежит в Git.

  brick.webp    крашеный кирпич: R и G — наклон поверхности, B — тень в швах; 1,8 × 1,8 м
  plaster.webp  штукатурка зала с потёками сверху вниз, те же каналы; 0,8 × 2 м
  wood.webp     сосновые доски с сучками, 1,5 × 2 м
  weave.webp    R — лён скатерти, G — обивка стульев (0,27 м), B — ковролин и снег (рисует textures.py)
  grain.webp    дерево без стыков, волокна вдоль картинки
  sprig         ветка, собранная из снятых веточек пихты
Запускать после textures.py: он рисует ковролин и мрамор, для которых сканов нет.
"""
import json, os, sys, urllib.request
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CACHE, OUT = os.path.join(ROOT, ".cache", "polyhaven"), os.path.join(ROOT, "public", "models")
os.makedirs(CACHE, exist_ok=True)


def fetch(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "asset-fetch"}), timeout=60).read()


def scan(asset, kind, res="1k", mode="RGB"):
    """Картинка скана числами 0…1."""
    path = os.path.join(CACHE, f"{asset}_{kind}_{res}.jpg")
    if not os.path.exists(path):
        data = fetch(json.loads(fetch(f"https://api.polyhaven.com/files/{asset}"))[kind][res]["jpg"]["url"])
        with open(path, "wb") as f:
            f.write(data)
    return np.asarray(Image.open(path).convert(mode)).astype(np.float32) / 255


def save(name, a, **k):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))
    im.save(os.path.join(OUT, name), method=6, **k)
    print(name, im.size, os.path.getsize(os.path.join(OUT, name)) // 1024, "КБ")


def relief(name, asset, depth, dirt, turn=False):
    """Наклон поверхности и тень в углублениях. dirt — сколько неровности краски оставить."""
    n, ao, lum = scan(asset, "nor_gl"), scan(asset, "AO", mode="L"), scan(asset, "Diffuse", mode="L")
    xy = (n[..., :2] - 0.5) * depth + 0.5
    xy += 0.5 - xy.mean((0, 1))
    shade = ao / np.percentile(ao, 90) * (1 + dirt * (lum / lum.mean() - 1))
    a = np.dstack([xy, np.clip(shade, 0, 1)])
    if turn:  # потёки сверху вниз: картинка повёрнута на четверть, вместе с ней и наклоны
        a = np.rot90(np.dstack([1 - a[..., 1], a[..., 0], a[..., 2]]))
    save(name, a, quality=86)


def lit(asset, k):
    """Ткань при свете сверху-сбоку: среднее 0,5, разброс k."""
    n, lum = scan(asset, "nor_gl"), scan(asset, "Diffuse", mode="L")
    v = (n[..., 1] - 0.5) * 1.0 + (n[..., 0] - 0.5) * 0.7
    v = v / v.std() + 0.5 * (lum - lum.mean()) / lum.std()
    a = np.asarray(Image.fromarray(v.astype(np.float32)).resize((768, 768), Image.LANCZOS))
    return 0.5 + np.clip((a - a.mean()) / a.std(), -3, 3) * k


def floor():
    a = np.rot90(scan("wood_floor_worn", "Diffuse", "2k"))  # доски вдоль зала
    a = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS)).astype(np.float32) / 255
    save("wood.webp", a * (np.array([0.74, 0.585, 0.39]) / a.mean((0, 1))), quality=84)


def grain():
    a = np.rot90(scan("american_walnut_veneer", "Diffuse", mode="L"))
    a = np.asarray(Image.fromarray(a.astype(np.float32)).resize((512, 512), Image.LANCZOS))
    a = 0.8 + np.clip((a - a.mean()) / a.std(), -3, 2.4) * 0.075
    save("grain.webp", np.dstack([a] * 3), quality=80)


def sprig(w=1024, h=2048):
    """Снятые веточки пихты лежат на одном листе; складываем из них длинную ветку стеблем вниз."""
    rgb, al = scan("fir_sapling_medium", "twigs_diff", "4k"), scan("fir_sapling_medium", "twigs_alpha", "4k", "L")
    k = rgb.shape[0] / 460
    twigs = []
    for x0, x1, y0, y1 in ((140, 291, 184, 358), (293, 441, 206, 384), (298, 436, 16, 171), (86, 200, 18, 146)):
        box = tuple(slice(int(a * k), int(b * k)) for a, b in ((y0, y1), (x0, x1)))
        c, a = rgb[box], al[box].copy()
        yy, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]] / k
        if x0 == 293:
            a[xx + x0 > 428 - (yy + y0 - 332) * 0.81] = 0  # край соседнего корешка
        rows = np.where((a > 0.5).sum(1) > 3)[0]
        foot = np.where(a[rows[-1]] > 0.5)[0].mean()
        twigs.append((Image.fromarray((np.dstack([c, a]) * 255).astype(np.uint8)), foot, rows[-1], rows[-1] - rows[0]))
    done = Image.new("RGBA", (w, h))
    # какая веточка, длина, где растёт (доли картинки), наклон, яркость; от дальних к ближним
    plan = [(1, 0.36, 0.04, -42, 0.6), (0, 0.36, 0.06, 40, 0.6), (0, 0.44, 0.03, 0, 0.66), (2, 0.35, 0.18, 46, 0.7), (1, 0.36, 0.20, -44, 0.7), (1, 0.42, 0.20, 5, 0.76), (0, 0.34, 0.33, 42, 0.8), (2, 0.33, 0.36, -44, 0.8),
            (0, 0.40, 0.36, -4, 0.86), (3, 0.30, 0.50, 40, 0.92), (3, 0.30, 0.53, -40, 0.92), (0, 0.38, 0.52, 3, 1.0), (2, 0.27, 0.70, -3, 1.06)]
    for i, size, up, turn, tone in plan:
        im, fx, fy, tall = twigs[i]
        s = tall / (size * h)
        an = np.radians(turn)
        c, q = np.cos(an) * s, np.sin(an) * s
        bx, by = w / 2, h * (1 - up)
        layer = im.transform((w, h), Image.AFFINE, (c, q, fx - c * bx - q * by, -q, c, fy + q * bx - c * by), Image.BICUBIC)
        r = np.asarray(layer).astype(np.float32)
        r[..., :3] *= tone
        done.alpha_composite(Image.fromarray(np.clip(r, 0, 255).astype(np.uint8)))
    a = np.asarray(done).astype(np.float32) / 255
    solid = a[..., 3] > 0.9
    a[..., :3] *= np.array([0.37, 0.50, 0.30]) / a[..., :3][solid].mean(0)  # на листе хвоя суше и темнее, чем у живой ветки
    # под прозрачностью — цвет соседней хвои: у краёв не появится каймы
    blur = lambda v: np.asarray(Image.fromarray((np.clip(v, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(20))).astype(np.float32) / 255
    cover = blur(a[..., 3])[..., None]
    under = np.where(cover > 0.02, blur(a[..., :3] * a[..., 3:]) / np.maximum(cover, 0.02), [0.2, 0.32, 0.19])
    a[..., :3] = np.where(a[..., 3:] > 0.98, a[..., :3], under)
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
    im.resize((512, 1024), Image.LANCZOS).save(os.path.join(ROOT, "assets", "venue", "sprig.png"), optimize=True)
    small = im.resize((384, 768), Image.LANCZOS)
    small.save(os.path.join(OUT, "sprig.webp"), quality=80, exact=True, method=6)
    print("sprig", os.path.getsize(os.path.join(OUT, "sprig.webp")) // 1024, "КБ")


relief("brick.webp", "painted_brick", 0.9, 0.18)
relief("plaster.webp", "white_stucco_02", 1.0, 0.08, True)
pile = np.asarray(Image.open(os.path.join(OUT, "weave.webp")).convert("RGB").resize((768, 768), Image.LANCZOS)).astype(np.float32)[..., 2] / 255
save("weave.webp", np.dstack([lit("rough_linen", 0.13), lit("caban", 0.15), pile]), quality=78)
floor()
grain()
sprig()
