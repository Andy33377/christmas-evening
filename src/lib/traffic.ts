/** Перекрёстки и светофоры города: где стоят и какой горит свет. Без графики — это же проверяют тесты */
export type Road = { pts: readonly (readonly [number, number])[]; w: number };
/** ax, az — направление первой улицы; вторая — поперёк */
export type Junction = { x: number; z: number; ax: number; az: number; wa: number; wb: number };
export type Light = "green" | "yellow" | "red";

export const CYCLE = 18;
/** Какой свет на улице 0 или 1: пока одной зелёный и жёлтый, другой красный */
export function lightAt(time: number, axis: 0 | 1): Light {
  const t = (time + axis * (CYCLE / 2)) % CYCLE;
  return t < 7 ? "green" : t < 9 ? "yellow" : "red";
}

/** Где пересекаются две широкие улицы. Ближние к церкви — первыми */
export function junctions(roads: readonly Road[], keep: (x: number, z: number) => boolean, most = 30): Junction[] {
  const parts = roads.flatMap((r, road) => (r.w < 6 ? [] : r.pts.slice(1).map((b, i) => ({ road, w: r.w, a: r.pts[i], b }))));
  const found: Junction[] = [];
  for (let i = 0; i < parts.length; i++)
    for (let j = i + 1; j < parts.length; j++) {
      const [p, q] = [parts[i], parts[j]];
      if (p.road === q.road) continue;
      const [rx, rz, sx, sz] = [p.b[0] - p.a[0], p.b[1] - p.a[1], q.b[0] - q.a[0], q.b[1] - q.a[1]];
      const cross = rx * sz - rz * sx;
      const [lr, ls] = [Math.hypot(rx, rz), Math.hypot(sx, sz)];
      if (lr < 1 || ls < 1 || Math.abs(cross) / (lr * ls) < 0.5) continue; // почти вдоль — это не перекрёсток
      const t = ((q.a[0] - p.a[0]) * sz - (q.a[1] - p.a[1]) * sx) / cross;
      const u = ((q.a[0] - p.a[0]) * rz - (q.a[1] - p.a[1]) * rx) / cross;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      found.push({ x: p.a[0] + rx * t, z: p.a[1] + rz * t, ax: rx / lr, az: rz / lr, wa: p.w, wb: q.w });
    }
  found.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
  const out: Junction[] = [];
  for (const j of found) if (out.length < most && keep(j.x, j.z) && out.every((o) => Math.hypot(o.x - j.x, o.z - j.z) > 30)) out.push(j);
  return out;
}

/** Стоп-линии на пути машины: расстояние от начала кольца и чей свет смотреть */
export type Stop = { at: number; axis: 0 | 1 };
export function stopsOn(pts: readonly (readonly [number, number])[], len: number, list: readonly Junction[]): Stop[] {
  const out: Stop[] = [];
  let walked = 0;
  for (let i = 1; i < pts.length; i++) {
    const [[ax, az], [bx, bz]] = [pts[i - 1], pts[i]];
    const d = Math.hypot(bx - ax, bz - az);
    if (d < 0.1) continue;
    const [dx, dz] = [(bx - ax) / d, (bz - az) / d];
    for (const j of list) {
      const k = (j.x - ax) * dx + (j.z - az) * dz;
      if (k < 0 || k >= d || Math.abs((j.x - ax) * dz - (j.z - az) * dx) > 3) continue;
      out.push({ at: (walked + k - 8 + len) % len, axis: Math.abs(dx * j.ax + dz * j.az) > 0.7 ? 0 : 1 });
    }
    walked += d;
  }
  return out;
}

/** Придержать машину перед красным: тормозит плавно и встаёт на линии. Возвращает, на сколько сдвинуть phase */
export function held(l: { len: number; phase: number; speed: number; stops?: Stop[] }, time: number, dt: number): number {
  const s = ((l.phase + (time * l.speed) / l.len) % 1) * l.len;
  for (const stop of l.stops ?? []) {
    const gap = (stop.at - s + l.len) % l.len;
    if (gap < 9 && lightAt(time, stop.axis) === "red") return -(dt * l.speed * (1 - gap / 9)) / l.len;
  }
  return 0;
}
