#!/usr/bin/env python3
"""Город вокруг церкви по карте OpenStreetMap: дома и улицы в осях сцены → src/lib/city.json.

Запуск: python3 scripts/city/build_city.py (нужна сеть, скачанное остаётся в .cache/osm).
Данные © участники OpenStreetMap, лицензия ODbL.
"""
import json, math, pathlib, subprocess, xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parents[2]
CACHE = ROOT / ".cache" / "osm"
# точка привязки у здания церкви и направление сцены +x (улица перед входом, градусы от севера)
LAT, LON, HEAD = 46.835231, 29.469663, 26.0
REACH = 1400  # м от церкви: до Борисовки и Хомутяновки
# что уже есть в моделях двора и сада: там свои дома и дорога
MODEL = (-64.0, 44.0, -60.0, 58.0)
ROADS = {"trunk": 11, "primary": 10, "secondary": 9, "tertiary": 8, "unclassified": 7, "residential": 6.5, "living_street": 5.5, "service": 3.5}

e, n = math.sin(math.radians(HEAD)), math.cos(math.radians(HEAD))


def scene(lon, lat):
    east = (lon - LON) * 111320 * math.cos(math.radians(LAT))
    north = (lat - LAT) * 111132
    # +x вдоль улицы, +z — от улицы к церкви; сдвиг ставит здание и дорогу на их места в сцене
    return (east * e + north * n + 10.2, east * n - north * e + 7.5)


def fetch():
    CACHE.mkdir(parents=True, exist_ok=True)
    dlat, dlon = 0.0066, 0.0096
    files = []
    for i in range(-2, 2):
        for j in range(-2, 2):
            box = f"{LON + i * dlon:.4f},{LAT + j * dlat:.4f},{LON + (i + 1) * dlon:.4f},{LAT + (j + 1) * dlat:.4f}"
            f = CACHE / f"{box}.osm"
            if not f.exists():
                subprocess.run(["curl", "-sf", "-m", "90", "-A", "christmas-scene-builder", "-o", str(f), f"https://api.openstreetmap.org/api/0.6/map?bbox={box}"], check=True)
            files.append(f)
    return files


def read(files):
    nodes, ways = {}, {}
    for f in files:
        for el in ET.parse(f).getroot():
            if el.tag == "node":
                nodes[el.get("id")] = (float(el.get("lon")), float(el.get("lat")))
            elif el.tag == "way":
                ways[el.get("id")] = ([r.get("ref") for r in el.findall("nd")], {t.get("k"): t.get("v") for t in el.findall("tag")})
    return nodes, ways


def rectangle(pts):
    """Наименьший прямоугольник вокруг дома: середина, стороны, поворот."""
    best = None
    for (ax, az), (bx, bz) in zip(pts, pts[1:]):
        length = math.hypot(bx - ax, bz - az)
        if length < 0.5:
            continue
        c, s = (bx - ax) / length, (bz - az) / length
        u = [x * c + z * s for x, z in pts]
        v = [z * c - x * s for x, z in pts]
        w, d = max(u) - min(u), max(v) - min(v)
        if best is None or w * d < best[0]:
            mu, mv = (max(u) + min(u)) / 2, (max(v) + min(v)) / 2
            best = (w * d, mu * c - mv * s, mu * s + mv * c, w, d, math.atan2(s, c))
    return best


def floors(tags, area, k):
    try:
        return max(1, min(16, round(float(tags["building:levels"]))))
    except (KeyError, ValueError):
        pass
    if tags.get("building") == "apartments":
        return 5
    if area < 130:
        return 1
    return 2 if area < 500 or k % 3 else 3


def main():
    nodes, ways = read(fetch())
    houses, roads = [], []
    x0, x1, z0, z1 = MODEL
    for key in sorted(ways, key=int):
        refs, tags = ways[key]
        pts = [scene(*nodes[r]) for r in refs if r in nodes]
        if len(pts) < 2:
            continue
        if "building" in tags and len(pts) > 3:
            r = rectangle(pts)
            if not r:
                continue
            _, x, z, w, d, a = r
            reach = math.hypot(w, d) / 2
            if math.hypot(x, z) > REACH or w < 2.5 or d < 2.5 or (x + reach > x0 and x - reach < x1 and z + reach > z0 and z - reach < z1):
                continue
            # дециметры и сотые радиана: файл вдвое меньше
            houses.append([round(x * 10), round(z * 10), round(w * 10), round(d * 10), round(a * 100), floors(tags, w * d, int(key))])
        elif tags.get("highway") in ROADS:
            line = [(x, z) for x, z in pts if math.hypot(x, z) <= REACH + 100]
            if len(line) > 1:
                roads.append([round(ROADS[tags["highway"]] * 10), [round(v * 10) for p in line for v in p]])
    out = ROOT / "src" / "lib" / "city.json"
    out.write_text(json.dumps({"source": "© участники OpenStreetMap, ODbL", "reach": REACH, "model": MODEL, "houses": houses, "roads": roads}, separators=(",", ":"), ensure_ascii=False) + "\n")
    print(f"домов {len(houses)}, улиц {len(roads)}, {out.stat().st_size // 1024} КБ")


main()
