"""
Вид из окон зала: вечерняя площадь со снегом. Запуск: npm run square:build (Python с numpy и Pillow, сеть)

Фотопанорама Poly Haven «Blaubeuren Church Square» (CC0). Берётся половина круга с церковью и ёлкой, от нижней точки
под ногами до ELEV градусов над горизонтом. Границы повторены в src/components/venue-windows.ts.
Это картинка для настроения, а не вид с места.
"""
import os, urllib.request
import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
URL = "https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/blaubeuren_church_square.jpg"
CENTER, HALF, ELEV = 0.715, 95, 55  # куда смотрят окна (доля круга), градусы в стороны и вверх
OUT = (2560, 1954)

src = os.path.join(ROOT, ".cache", "blaubeuren_church_square.jpg")
if not os.path.exists(src):
    os.makedirs(os.path.dirname(src), exist_ok=True)
    urllib.request.urlretrieve(URL, src)
im = Image.open(src).convert("RGB")
W, H = im.size
a = np.roll(np.asarray(im), W // 2 - int(CENTER * W), 1)
a = a[int(H * (90 - ELEV) / 180) :, int(W * (0.5 - HALF / 360)) : int(W * (0.5 + HALF / 360))]
q = np.asarray(Image.fromarray(a).resize(OUT, Image.LANCZOS)).astype(np.float32) / 255
# поздний вечер: темнее и чуть синее в тенях, огни остаются тёплыми
# рекламный экран на стене и его голубой отсвет на снегу отвлекают: гасим
cyan = np.clip((np.minimum(q[..., 1], q[..., 2]) - q[..., 0] - 0.06) / 0.12, 0, 1)[..., None]
q = q * (1 - cyan) + q[..., :1] * np.array([1.0, 1.0, 1.04]) * cyan
light = q.mean(-1, keepdims=True)
q = q * (0.5 + 0.34 * light) * np.array([0.93, 0.97, 1.1]) + np.array([0.012, 0.02, 0.045]) * (1 - light)
out = os.path.join(ROOT, "public", "models", "square.webp")
Image.fromarray((np.clip(q, 0, 1) * 255).astype(np.uint8)).save(out, "WEBP", quality=80, method=6)
print(out, os.path.getsize(out) // 1024, "КБ")
