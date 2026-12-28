import type { Stop } from "@/lib/traffic";
import { carMaterial, carShadow, type CarKind, type CarKit } from "./cars";
import * as THREE from "three";
import { HOUSES, ROADS, type CityHouse } from "@/lib/city";

/**
 * Настоящие дома вместо коробок рядом с игроком. Шесть домов и секция пятиэтажки из Blender (scripts/blender/city_houses.py) с отделкой,
 * гирляндами и запечённым светом; растягиваются по участку дома с карты и поворачивается фасадом к улице.
 * Дальние дома остаются простыми (venue-city.ts): телефону этого достаточно.
 */
const NEAR = 75; // м
const MOST = 40; // домов и секций сразу
const BUDGET = 220_000; // треугольников на всех: больше телефону тяжело
const SPACING = 40; // так дома расставлены в модели
/** ширина, глубина, этажей — как TYPES в city_houses.py */
const TYPES = [[9, 7.5, 1], [10.5, 8, 1], [8, 7, 1], [11, 8.5, 2], [9.5, 9, 1], [12, 9, 2], [12, 12, 5]] as const;
/** секция многоэтажки: повторяется по длине дома и тянется по высоте */
const BLOCK = 6;
/** после домов в модели стоят машины */
const SLOTS = TYPES.length + 5; // после домов в файле стоят старые машины: их не берём

export type HouseKit = { parts: { type: number; geometry: THREE.BufferGeometry; material: THREE.Material }[]; lights: Float32Array[]; glow: THREE.Material };

/** Разобрать модель по типам: у каждого своя геометрия вокруг начала координат */
export function splitKit(root: THREE.Object3D, glow: THREE.Material): HouseKit {
  root.updateMatrixWorld(true);
  const kit: HouseKit = { parts: [], lights: [], glow };
  const lights: number[][] = Array.from({ length: SLOTS }, () => []);
  const v = new THREE.Vector3();
  const typeAt = (x: number) => Math.max(0, Math.min(SLOTS - 1, Math.round(x / SPACING)));
  root.traverse((o) => {
    if (o instanceof THREE.Points) {
      const at = o.geometry.attributes.position;
      for (let i = 0; i < at.count; i++) {
        v.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld);
        const t = typeAt(v.x);
        lights[t].push(v.x - t * SPACING, v.y, v.z);
      }
    } else if (o instanceof THREE.Mesh) {
      const g = o.geometry as THREE.BufferGeometry;
      const pos = g.attributes.position;
      const index = g.index;
      const used = Array.from({ length: SLOTS }, () => ({ remap: new Map<number, number>(), from: [] as number[], tris: [] as number[] }));
      const n = index ? index.count : pos.count;
      for (let i = 0; i < n; i += 3) {
        const tri = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
        const t = typeAt(tri.reduce((s, j) => s + v.fromBufferAttribute(pos, j).applyMatrix4(o.matrixWorld).x, 0) / 3);
        const u = used[t];
        for (const j of tri) {
          let k = u.remap.get(j);
          if (k === undefined) {
            u.remap.set(j, (k = u.from.length));
            u.from.push(j);
          }
          u.tris.push(k);
        }
      }
      used.forEach((u, type) => {
        if (!u.tris.length) return;
        const part = new THREE.BufferGeometry().setIndex(u.tris);
        for (const [name, a] of Object.entries(g.attributes)) {
          const list = new Float32Array(u.from.length * a.itemSize);
          u.from.forEach((j, i) => {
            if (name === "position") v.fromBufferAttribute(a, j).applyMatrix4(o.matrixWorld).setX(v.x - type * SPACING).toArray(list, i * 3);
            else for (let c = 0; c < a.itemSize; c++) list[i * a.itemSize + c] = a.getComponent(j, c);
          });
          part.setAttribute(name, new THREE.BufferAttribute(list, a.itemSize));
        }
        kit.parts.push({ type, geometry: part, material: o.material as THREE.Material });
      });
    }
  });
  kit.lights = lights.map((l) => new Float32Array(l));
  return kit;
}

/** Куда смотрит улица от дома: на ближайшую точку дороги */
function toRoad(h: CityHouse): [number, number] {
  let [best, out]: [number, [number, number]] = [Infinity, [0, 1]];
  for (const r of ROADS)
    for (let i = 1; i < r.pts.length; i++) {
      const [[ax, az], [bx, bz]] = [r.pts[i - 1], r.pts[i]];
      const [dx, dz] = [bx - ax, bz - az];
      const k = Math.max(0, Math.min(1, ((h.x - ax) * dx + (h.z - az) * dz) / (dx * dx + dz * dz || 1)));
      const [x, z] = [ax + dx * k - h.x, az + dz * k - h.z];
      if (x * x + z * z < best) [best, out] = [x * x + z * z, [x, z]];
    }
  return out;
}

export type Placed = { type: number; matrix: THREE.Matrix4 };
/**
 * Из чего собрать дом на участке. Длинный дом — несколько секций в ряд вдоль длинной стороны.
 * Пусто — ничего не подходит (сарай, ангар), остаётся коробка.
 */
export function fitHouse(h: CityHouse, seed: number): Placed[] {
  const [rx, rz] = toRoad(h);
  const [c, s] = [Math.cos(h.a), Math.sin(h.a)];
  // фасадом — к той из длинных сторон участка, что смотрит на улицу; у почти квадратного — к любой из четырёх
  const sides: [number, number, number, number][] = [[-s, c, h.w, h.d], [s, -c, h.w, h.d], [c, s, h.d, h.w], [-c, -s, h.d, h.w]];
  const long = Math.max(h.w, h.d);
  const open = long > Math.min(h.w, h.d) * 1.4 ? sides.filter((q) => q[2] === long) : sides;
  const [fx, fz, w, d] = open.reduce((a, b) => (b[0] * rx + b[1] * rz > a[0] * rx + a[1] * rz ? b : a));
  const flats = h.floors > 2;
  const parts = Math.max(1, Math.round(w / 11));
  const each = w / parts;
  const fits = TYPES.map(([tw, td, floors], type) => ({ type, sx: each / tw, sz: d / td, off: Math.abs(Math.log(each / tw)) + Math.abs(Math.log(d / td)), floors }))
    .filter((t) => (flats ? t.type === BLOCK : t.type !== BLOCK && t.floors === h.floors) && t.sx > 0.65 && t.sx < 1.5 && t.sz > 0.65 && t.sz < 1.5)
    .sort((a, b) => a.off - b.off);
  if (!fits.length || parts > 9) return [];
  return Array.from({ length: parts }, (_, k) => {
    // не все соседи и секции одинаковые: из двух подходящих — по очереди
    const t = fits[(seed + k) % Math.min(2, fits.length)];
    const along = (k - (parts - 1) / 2) * each;
    const matrix = new THREE.Matrix4().makeBasis(new THREE.Vector3(fz, 0, -fx), new THREE.Vector3(0, 1, 0), new THREE.Vector3(fx, 0, fz));
    matrix.scale(new THREE.Vector3(t.sx, flats ? h.floors / 5 : 1, t.sz)).setPosition(h.x + fz * along, -0.4, h.z - fx * along);
    return { type: t.type, matrix };
  });
}

/** hide — убрать коробку дома с этим номером или вернуть её */
export function createNearHouses(kit: HouseKit, hide: (house: number, gone: boolean) => void) {
  const group = new THREE.Group();
  const meshes = kit.parts.map((p) => {
    const mesh = new THREE.InstancedMesh(p.geometry, p.material, MOST);
    mesh.count = 0;
    mesh.frustumCulled = false;
    group.add(mesh);
    return { mesh, type: p.type };
  });
  const bulbs = new THREE.Points(new THREE.BufferGeometry(), kit.glow);
  bulbs.frustumCulled = false;
  group.add(bulbs);
  const cost = TYPES.map((_, type) => kit.parts.reduce((n, p) => n + (p.type === type ? p.geometry.index!.count / 3 : 0), 0));
  const fitted = new Map<number, Placed[]>();
  let shown = new Set<number>();
  let [lastX, lastZ] = [Infinity, Infinity];
  return {
    group,
    update(x: number, z: number) {
      if (Math.hypot(x - lastX, z - lastZ) < 8) return;
      [lastX, lastZ] = [x, z];
      const near: [number, number, Placed[]][] = [];
      HOUSES.forEach((h, i) => {
        const far = Math.max(0, Math.hypot(h.x - x, h.z - z) - Math.max(h.w, h.d) / 2);
        if (far > NEAR) return;
        if (!fitted.has(i)) fitted.set(i, fitHouse(h, i));
        const p = fitted.get(i)!;
        if (p.length) near.push([far, i, p]);
      });
      const chosen: typeof near = [];
      let [used, spent] = [0, 0];
      for (const q of near.sort((a, b) => a[0] - b[0])) {
        const price = q[2].reduce((n, p) => n + cost[p.type], 0);
        if (used + q[2].length > MOST || spent + price > BUDGET) break;
        used += q[2].length;
        spent += price;
        chosen.push(q);
      }
      const next = new Set(chosen.map(([, i]) => i));
      for (const i of shown) if (!next.has(i)) hide(i, false);
      for (const i of next) if (!shown.has(i)) hide(i, true);
      shown = next;
      for (const { mesh, type } of meshes) {
        let n = 0;
        for (const [, , list] of chosen) for (const p of list) if (p.type === type) mesh.setMatrixAt(n++, p.matrix);
        mesh.count = n;
        mesh.instanceMatrix.needsUpdate = true;
      }
      const at: number[] = [];
      const v = new THREE.Vector3();
      for (const p of chosen.flatMap(([, , list]) => list)) {
        const l = kit.lights[p.type];
        for (let i = 0; i < l.length; i += 3) at.push(...v.set(l[i], l[i + 1], l[i + 2]).applyMatrix4(p.matrix).toArray());
      }
      bulbs.geometry.dispose();
      bulbs.geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    },
  };
}

/** Кольцо по дороге: туда по своей стороне, обратно по встречной. Машина не появляется из воздуха и не исчезает */
export type Lane = { pts: [number, number][]; len: number; phase: number; speed: number; stops?: Stop[] };
const DRIVE = 150; // м: дальше хватает одних фар
const SIDE = 1.6; // от осевой до середины полосы

export function ringRoad(road: [number, number][], phase: number, speed: number): Lane {
  // правая сторона по ходу; у обратного пути она сама оказывается встречной
  const side = (pts: [number, number][]) =>
    pts.map(([x, z], i): [number, number] => {
      const [[ax, az], [bx, bz]] = [pts[Math.max(0, i - 1)], pts[Math.min(pts.length - 1, i + 1)]];
      const d = Math.hypot(bx - ax, bz - az) || 1;
      return [x - ((bz - az) / d) * SIDE, z + ((bx - ax) / d) * SIDE];
    });
  const pts = [...side(road), ...side([...road].reverse())];
  pts.push(pts[0]);
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return { pts, len, phase, speed };
}

/** Где сейчас машина и куда смотрит */
export function carAt(l: Lane, time: number) {
  let left = ((l.phase + (time * l.speed) / l.len) % 1) * l.len;
  for (let i = 1; ; i++) {
    const [[ax, az], [bx, bz]] = [l.pts[i - 1], l.pts[i]];
    const d = Math.hypot(bx - ax, bz - az);
    if (left <= d || i === l.pts.length - 1) {
      const k = d ? Math.min(1, left / d) : 0;
      return { x: ax + (bx - ax) * k, z: az + (bz - az) * k, yaw: Math.atan2(az - bz, bx - ax) };
    }
    left -= d;
  }
}

/** краски машин на дорогах */
const TRAFFIC: [CarKind, number][] = [["sedan", 0x9aa1a9], ["hatch", 0x7a1f24], ["suv", 0x233760], ["van", 0xdedbd2], ["sedan", 0x16181d], ["suv", 0x2f5a44], ["hatch", 0xc7a33a]];
const MOST_CARS = 8; // одного вида в кадре: больше телефону незачем

/** Настоящие машины на дорогах рядом с игроком */
export function createCars(kit: CarKit, lanes: Lane[]) {
  const group = new THREE.Group();
  const under = carShadow();
  const kinds = TRAFFIC.map(([kind, paint]) =>
    [...kit[kind].map((p) => ({ geometry: p.geometry, material: carMaterial(p.material, paint) })), under].map((p) => {
      const mesh = new THREE.InstancedMesh(p.geometry, p.material, MOST_CARS);
      mesh.count = 0;
      mesh.frustumCulled = false;
      group.add(mesh);
      return mesh;
    }),
  );
  const m = new THREE.Matrix4();
  return {
    group,
    update(time: number, x: number, z: number) {
      for (const meshes of kinds) for (const mesh of meshes) mesh.count = 0;
      lanes.forEach((l, i) => {
        const at = carAt(l, time);
        const meshes = kinds[i % kinds.length];
        if (Math.hypot(at.x - x, at.z - z) > DRIVE || meshes[0].count >= MOST_CARS) return;
        m.makeRotationY(at.yaw).setPosition(at.x, -0.4, at.z);
        for (const mesh of meshes) mesh.setMatrixAt(mesh.count++, m);
      });
      for (const meshes of kinds) for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
