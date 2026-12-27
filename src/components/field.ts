import * as THREE from "three";

/** Подробность: одна или несколько сеток, которые стоят на одних и тех же местах */
export type Level = { meshes: THREE.InstancedMesh[]; ids: Int32Array; shown: number };

/** Сетки одной подробности; места в них раздаёт Field. colors — у каждого места свой цвет */
export function createLevel(parts: { geometry: THREE.BufferGeometry; material: THREE.Material }[], room: number, colors = false): Level {
  const places = new THREE.InstancedBufferAttribute(new Float32Array(room * 16), 16).setUsage(THREE.DynamicDrawUsage);
  const meshes = parts.map(({ geometry, material }) => {
    const o = new THREE.InstancedMesh(geometry, material, 0);
    o.instanceMatrix = places;
    if (colors) o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3);
    o.frustumCulled = false; // что в кадре, решает Field
    return o;
  });
  return { meshes, ids: new Int32Array(room).fill(-1), shown: 0 };
}

const ball = new THREE.Sphere();

/**
 * Одинаковые предметы на своих местах: стулья, приборы, гости. Видеокарта получает только те, что попали в кадр,
 * ближние подробно, дальние облегчённо. Пока набор не меняется, в видеопамять ничего не пишется.
 */
export class Field {
  readonly matrices: Float32Array;
  readonly colors: Float32Array;
  private order: number[];
  private rank: Uint8Array;

  /** height и radius — шар вокруг предмета, по нему проверяется, виден ли он */
  constructor(private spots: { x: number; z: number; y?: number }[], private height: number, private radius: number, private levels: (i: number) => Level[]) {
    this.matrices = new Float32Array(spots.length * 16);
    this.colors = new Float32Array(spots.length * 3).fill(1);
    this.order = spots.map((_, i) => i);
    this.rank = new Uint8Array(spots.length);
  }

  /** Раздать подробность по расстоянию от точки внимания; null — всё издали. limits — [до скольких метров, не больше скольких] для каждой ступени, кроме последней */
  sort(at: { x: number; z: number } | null, limits: [number, number][], here?: (i: number) => boolean) {
    const far = this.spots.map((s) => (at ? Math.hypot(s.x - at.x, s.z - at.z) : Infinity));
    this.order = this.spots.map((_, i) => i).filter((i) => !here || here(i));
    if (at) this.order.sort((a, b) => far[a] - far[b]);
    const used = limits.map(() => 0);
    for (const i of this.order) {
      let k = limits.findIndex(([m, most], l) => far[i] < m && used[l] < most);
      if (k < 0) k = limits.length;
      else used[k]++;
      this.rank[i] = k;
    }
  }

  /** Предмет переехал: в кадре ли он, решает новое место, а не то, где он стоял */
  move(i: number, x: number, z: number, y: number) {
    this.spots[i] = { x, z, y };
    this.touch();
  }

  /** Место или цвет предметов изменились: записать заново */
  touch() {
    for (let i = 0; i < this.spots.length; i++) for (const l of this.levels(i) ?? []) l.ids.fill(-1); // людей в зале ещё могут не загрузить
  }

  /** frustum null — показать всё */
  draw(frustum: THREE.Frustum | null, all: Level[]) {
    const dirty = new Set<Level>();
    for (const l of all) l.shown = 0;
    for (const i of this.order) {
      const { x, z, y = 0 } = this.spots[i];
      if (frustum && !frustum.intersectsSphere(ball.set(ball.center.set(x, y + this.height, z), this.radius))) continue;
      const l = this.levels(i)[this.rank[i]];
      const k = l.shown++;
      if (l.ids[k] === i) continue;
      l.ids[k] = i;
      dirty.add(l);
      l.meshes[0].instanceMatrix.array.set(this.matrices.subarray(i * 16, i * 16 + 16), k * 16);
      for (const o of l.meshes) o.instanceColor?.array.set(this.colors.subarray(i * 3, i * 3 + 3), k * 3);
    }
    for (const l of all)
      for (const o of l.meshes) {
        o.count = l.shown;
        if (!dirty.has(l)) continue;
        for (const a of [o.instanceMatrix, o.instanceColor]) {
          if (!a) continue;
          a.clearUpdateRanges();
          a.addUpdateRange(0, l.shown * a.itemSize);
          a.needsUpdate = true;
        }
      }
  }
}
