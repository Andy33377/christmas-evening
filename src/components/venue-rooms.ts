import * as THREE from "three";
import { LOOSE, DOORS, type Loose } from "@/lib/walk";
import { PLANS, type Part } from "@/lib/rooms";
import { chairMatrix } from "./loose-chair";
import { roomLit } from "./room-light";
import { detail, flatten, load, loadTile, reliefBody, type Tiles } from "./venue-model";

/**
 * Остальные помещения церкви (scripts/blender/rooms_*.py): столовая, братская, классы, молодёжный зал, двор.
 * Свет запечён, швы плитки, доски и рельеф стен дорисовываются здесь. Двери и стулья — отдельные предметы:
 * их двигает lib/walk.ts, а здесь они только показываются.
 */
export type Extra = { marble: THREE.Texture; brick: THREE.Texture; art: THREE.Texture };
export type PartModel = { part: Part; root: THREE.Object3D; fit: Fittings; screen: THREE.Mesh | null };

const f = (n: number) => n.toFixed(3);

/** Плитка на стенах и полу: шаг в метрах, шов, на сколько он темнее, сдвиг рядов. Издали швы растворяются, а не рябят */
const tiled = (w: number, h: number, joint: number, dark: number, { shift = 0, tone = 0.05, gloss = 0.16 } = {}) => `
vec3 tn = normalize(cross(dFdx(wp), dFdy(wp))), te = normalize(cameraPosition - wp);
if (dot(tn, te) < 0.) tn = -tn;
vec2 cell = vec2(${f(w)}, ${f(h)}), q = flatUv / cell;
q.x += ${f(shift)} * mod(floor(q.y), 2.);
vec2 inner = (.5 - abs(fract(q) - .5)) * cell;
float px = max(length(fwidth(wp)), 1e-4), near = 1. - smoothstep(${f(h * 0.12)}, ${f(h * 0.4)}, px);
float body = smoothstep(${f(joint * 0.5)} - px * .5, ${f(joint * 0.5)} + px, min(inner.x, inner.y));
float shade = fract(sin(dot(floor(q), vec2(12.99, 78.23))) * 43758.5) - .5;
diffuseColor.rgb *= mix(${f(1 - (1 - dark) * joint * (1 / w + 1 / h))}, mix(${f(dark)}, 1. + shade * ${f(tone)}, body), near);
diffuseColor.rgb += diffuseColor.rgb * ${f(gloss * 3)} * pow(1. - max(dot(tn, te), 0.), 4.) * body;`;

/** Доски и ламинат: волокна дерева, щели между досками, лёгкий блеск вдоль взгляда */
const planks = (wide: number, long: number, tint: number) => `
float lane = floor(wp.x / ${f(wide)}), seam = abs(fract(wp.x / ${f(wide)}) - .5) * ${f(wide)};
float along = wp.z / ${f(long)} + fract(sin(lane * 91.7) * 437.5), tail = abs(fract(along) - .5) * ${f(long)};
float px = max(length(fwidth(wp)), 1e-4), near = 1. - smoothstep(.012, .05, px);
float own = fract(sin(dot(vec2(lane, floor(along)), vec2(12.99, 78.23))) * 43758.5);
float grain = texture2D(tile, vec2(wp.x / .5 + own, wp.z / 1.6 + own * 7.)).r / .8;
if (wn.y > .6) {
  diffuseColor.rgb *= pow(grain, ${f(tint)}) * (1. + (own - .5) * .14);
  diffuseColor.rgb *= 1. - near * .55 * (1. - smoothstep(.0012, .0025 + px, min(${f(wide / 2)} - seam, ${f(long / 2)} - tail)));
}
diffuseColor.rgb *= 1. + .5 * pow(1. - abs(dot(normalize(cross(dFdx(wp), dFdy(wp))), normalize(cameraPosition - wp))), 4.);`;

/** Прожилки камня из картинки мрамора: strength — насколько они заметны */
const veins = (size: number, strength: number) => `diffuseColor.rgb *= pow(texture2D(tile, flatUv / ${f(size)}).rgb / .9, vec3(${f(strength)}));`;

/** Крашеные двери остаются гладкими, у деревянных видны волокна: дерево узнаётся по тёплому цвету. В осях створки, поэтому рисунок не плывёт */
const GRAIN = `
float brown = smoothstep(.22, .5, (diffuseColor.r - diffuseColor.b) / max(diffuseColor.r, .02));
float fibre = texture2D(tile, vec2(wp.x + wp.z, wp.y) / vec2(.5, .9)).r / .8;
diffuseColor.rgb *= mix(1., pow(fibre, 2.2), brown);`;
/** Ткань и дерево стульев: еле заметная фактура, чтобы вблизи они не были пластиком */
const SOFT = "diffuseColor.rgb *= 1. + (texture2D(tile, vec2(wp.x + wp.z * .7, wp.y + wp.z * .7) / .35).g - .5) * .5;";
const SNOW = `
float n1 = texture2D(tile, wp.xz / .21).b - .5, n2 = texture2D(tile, wp.zx / .067 + wp.y).b - .5, n3 = texture2D(tile, wp.xz / 2.3).b - .5;
diffuseColor.rgb *= 1. + n1 * .22 + n2 * .2 + n3 * .3;
diffuseColor.rgb += vec3(.85, .92, 1.) * smoothstep(.3, .42, n1 + n2 * .6) * .22 * step(.35, diffuseColor.g);`;

/** Имена предметов начинаются с фактуры: PAINT_ground, TILE30_ground… (KIND в rooms_kit.py) */
function finish(m: THREE.MeshBasicMaterial, name: string, t: Tiles, x: Extra): boolean {
  const kind = /\b([A-Z0-9]+)_/.exec(name)?.[1];
  const plaster = (key: string, depth: number, cavity: number, size: [number, number]) => detail(m, key, t.plaster, reliefBody(size, depth, cavity, 0.03));
  if (kind === "PAINT") plaster("r-paint", 0.28, 0.12, [0.7, 1.75]);
  else if (kind === "BARK") plaster("r-bark", 1.15, 0.7, [0.42, 1.05]);
  else if (kind === "TILE30") detail(m, "r-tile30", x.marble, veins(1.7, 1.1) + tiled(0.3, 0.3, 0.004, 0.62));
  else if (kind === "WTILE") detail(m, "r-wtile", x.marble, veins(1.3, 0.9) + tiled(0.3, 0.2, 0.0035, 0.66));
  else if (kind === "TILE33") detail(m, "r-tile33", x.marble, veins(0.9, 1.6) + tiled(0.33, 0.33, 0.006, 0.55, { tone: 0.12 }));
  else if (kind === "TILE60") detail(m, "r-tile60", x.marble, veins(1.4, 1.2) + tiled(0.6, 0.3, 0.004, 0.6, { tone: 0.09 }));
  else if (kind === "METRO") detail(m, "r-metro", t.weave, tiled(0.2, 0.1, 0.004, 0.55, { shift: 0.5, gloss: 0.3 }));
  else if (kind === "MARBLE") detail(m, "r-marble", x.marble, veins(2.4, 1.6) + tiled(0.6, 0.6, 0.003, 0.6, { tone: 0.04, gloss: 0.4 }));
  else if (kind === "VEINED") detail(m, "r-veined", x.marble, veins(1.6, 2.6) + tiled(0.6, 0.6, 0.004, 0.6, { tone: 0.05, gloss: 0.3 }));
  else if (kind === "PAVE") detail(m, "r-pave", x.brick, `diffuseColor.rgb *= .75 + .28 * texture2D(tile, flatUv / .9).b;` + tiled(0.2, 0.1, 0.008, 0.5, { shift: 0.5, tone: 0.24, gloss: 0 }));
  else if (kind === "BRICK") detail(m, "r-brick", x.brick, reliefBody([1.8, 1.8], 1.1, 0.75, 0.06));
  else if (kind === "LAMINATE") detail(m, "r-laminate", t.grain, planks(0.19, 1.28, 1.7));
  else if (kind === "BOARDS") detail(m, "r-boards", t.grain, planks(0.12, 3.2, 1.9));
  else if (kind === "CARPET") detail(m, "r-carpet", t.weave, "diffuseColor.rgb *= 1. + (texture2D(tile, flatUv / .7).b - .5) * .9;");
  else if (kind === "SNOW") detail(m, "r-snow", t.weave, SNOW);
  else if (kind === "WOOD") detail(m, "r-wood", t.grain, GRAIN);
  else if (kind === "ART") {
    m.map = x.art;
    m.transparent = true;
    m.polygonOffset = true;
    m.polygonOffsetFactor = -1;
  } else return false;
  return true;
}

/** Стёкла окон: чуть видная плёнка с небесным отблеском */
const pane = () => new THREE.MeshBasicMaterial({ color: 0xb7cbe0, side: THREE.DoubleSide, transparent: true, opacity: 0.12, depthWrite: false, toneMapped: false });

let extra: Promise<Extra> | null = null;
export const loadExtra = () =>
  (extra ??= Promise.all([loadTile("marble", true), loadTile("brick"), loadTile("rooms-art", true)]).then(
    ([marble, brick, art]) => {
      for (const t of [marble, brick]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      // координаты картинок в модели считаются сверху
      art.flipY = false;
      art.needsUpdate = true;
      return { marble, brick, art };
    },
    (e) => {
      extra = null; // сеть подвела — попробуем ещё раз при следующей прогулке
      throw e;
    },
  ));

/** Сетка в метрах вокруг своего начала: в файле координаты сжаты, а створка крутится вокруг петли */
function meters(o: THREE.Object3D): THREE.Mesh | null {
  let mesh: THREE.Mesh | null = null;
  o.updateMatrix();
  o.traverse((c) => {
    if (!(c instanceof THREE.Mesh) || mesh) return;
    const src = c.geometry as THREE.BufferGeometry;
    const at = c === o ? o.matrix : new THREE.Matrix4().multiplyMatrices(o.matrix, c.matrix);
    const n = src.attributes.position.count;
    const pos = new Float32Array(n * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) v.fromBufferAttribute(src.attributes.position, i).applyMatrix4(at).toArray(pos, i * 3);
    const g = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(pos, 3));
    if (src.attributes.color) g.setAttribute("color", src.attributes.color);
    g.setIndex(src.index);
    mesh = new THREE.Mesh(g, c.material);
    mesh.name = o.name;
  });
  return mesh;
}

/** wp из detail — точка в мире, а рисунок подвижного предмета должен держаться за него самого */
function carried(m: THREE.MeshBasicMaterial, key: string, tile: THREE.Texture, body: string) {
  detail(m, key, tile, body);
  const world = m.onBeforeCompile;
  m.onBeforeCompile = (sh, renderer) => {
    world.call(m, sh, renderer);
    sh.vertexShader = sh.vertexShader.replace("wp = (modelMatrix * vec4(transformed, 1.)).xyz;", "wp = transformed;");
  };
}

/** Двери и стулья одной части церкви */
export type Fittings = {
  /** подвинуть створки и стулья к их нынешним местам; true — ещё двигаются. chairs — сдвинувшиеся стулья */
  step(ms: number, chairs: Iterable<Loose>): boolean;
  /** створки: по нажатию на них дверь открывается и закрывается */
  hits: { key: string; mesh: THREE.Object3D }[];
};

/** Снять с модели створки и стулья и поставить их по плану. lamp — чем гаснет их цвет: лампами зала или светом комнаты */
export function createFittings(part: Part, root: THREE.Object3D, tiles: Tiles, lamp: (m: THREE.MeshBasicMaterial) => THREE.MeshBasicMaterial): Fittings {
  const make = (o: THREE.Object3D, key: string, tile: THREE.Texture, body: string) => {
    const mesh = meters(o);
    o.removeFromParent();
    if (!mesh) return null;
    const m = new THREE.MeshBasicMaterial({ vertexColors: !!mesh.geometry.attributes.color, side: THREE.DoubleSide, toneMapped: false });
    carried(m, key, tile, body);
    mesh.material = lamp(m);
    return mesh;
  };
  const leaves: { door: (typeof DOORS)[number]; pivot: THREE.Group }[] = [];
  const hits: Fittings["hits"] = [];
  for (const door of DOORS.filter((d) => d.part === part)) {
    const node = root.getObjectByName(`DOOR_${door.id}`);
    const mesh = node && make(node, "door", tiles.grain, GRAIN);
    if (!mesh) continue;
    const pivot = new THREE.Group();
    pivot.position.set(door.hinge.x, door.y, door.hinge.z);
    pivot.rotation.y = door.open ? door.ajar : door.shut;
    pivot.add(mesh);
    root.add(pivot);
    leaves.push({ door, pivot });
    hits.push({ key: door.key, mesh });
  }

  const sets = new Map<Loose, { set: THREE.InstancedMesh; i: number; lean: number }>();
  const mine = LOOSE.filter((c) => c.part === part && c.kind !== "hall");
  const flip = new THREE.Matrix4().makeRotationY(Math.PI); // в модели стул смотрит в +z, в lib/walk.ts — в −z
  const at = new THREE.Matrix4();
  const put = (c: Loose) => {
    const s = sets.get(c)!;
    s.set.setMatrixAt(s.i, chairMatrix(at, c, s.lean).multiply(flip));
    s.set.instanceMatrix.needsUpdate = true;
  };
  for (const kind of new Set(mine.map((c) => c.kind))) {
    const node = root.getObjectByName(`CHAIR_${kind}`);
    const light = (node?.userData.light ?? []) as number[];
    const mesh = node && make(node, "seat", tiles.weave, SOFT);
    if (!mesh) continue;
    const same = mine.filter((c) => c.kind === kind);
    const set = new THREE.InstancedMesh(mesh.geometry, mesh.material, same.length);
    const color = new THREE.Color();
    same.forEach((c, i) => {
      sets.set(c, { set, i, lean: c.tip ? 1 : 0 });
      // в модели один стул каждого вида, а светло на их местах по-разному
      set.setColorAt(i, color.setRGB(light[i * 3] ?? 1, light[i * 3 + 1] ?? 1, light[i * 3 + 2] ?? 1, THREE.LinearSRGBColorSpace));
      put(c);
    });
    set.frustumCulled = false; // стулья разъезжаются, рамка устарела бы
    root.add(set);
  }
  const falling = new Set<Loose>();

  return {
    hits,
    step(ms, chairs) {
      let moving = false;
      for (const { door, pivot } of leaves) {
        const to = door.open ? door.ajar : door.shut;
        const left = to - pivot.rotation.y;
        if (!left) continue;
        // створка трогается сразу и мягко доходит до упора
        const next = pivot.rotation.y + left * (1 - Math.exp(-ms / 130));
        pivot.rotation.y = Math.abs(to - next) < 0.004 ? to : next;
        moving ||= pivot.rotation.y !== to;
      }
      for (const c of chairs) {
        const s = sets.get(c);
        if (!s) continue;
        if (c.tip ? s.lean < 1 : s.lean > 0) falling.add(c);
        put(c);
      }
      for (const c of falling) {
        const s = sets.get(c)!;
        s.lean = c.tip ? Math.min(1, s.lean + (ms / 330) * (0.35 + s.lean * 1.6)) : 0;
        put(c);
        if (s.lean === (c.tip ? 1 : 0)) falling.delete(c);
        else moving = true;
      }
      return moving;
    },
  };
}

/** null — модель построена по другому плану: ходить по ней нельзя */
export async function loadPart(part: Exclude<Part, "hall" | "corridor">, tiles: Tiles): Promise<PartModel | null> {
  const [root, x] = await Promise.all([load(`rooms_${part}`), loadExtra()]);
  root.updateMatrixWorld(true);
  let hash = "";
  root.traverse((o) => void (hash ||= o.userData.plan ?? ""));
  if (hash !== PLANS[part].hash) return null;
  const screen = root.getObjectByName("SCREEN_pc") as THREE.Mesh | undefined;
  const fit = createFittings(part, root, tiles, (m) => roomLit(m, part));
  for (const m of flatten(root, tiles, (m, name) => finish(m as THREE.MeshBasicMaterial, name, tiles, x) || !/FOLIAGE/.test(name))) roomLit(m, part);
  for (const o of [...root.children]) if (o.name.startsWith("PANES")) o.traverse((c) => c instanceof THREE.Mesh && (c.material = pane()));
  return { part, root, fit, screen: screen ?? null };
}

/** Картинки и камень в главном зале: их фактуры приходят вместе с остальными помещениями */
export function dressHall(root: THREE.Object3D, tiles: Tiles, x: Extra, lamp: (m: THREE.MeshBasicMaterial) => THREE.MeshBasicMaterial) {
  for (const o of root.children)
    if (/^(ART|VEINED|CARPET)_/.test(o.name))
      o.traverse((c) => {
        if (!(c instanceof THREE.Mesh)) return;
        const old = c.material as THREE.MeshBasicMaterial;
        const m = new THREE.MeshBasicMaterial({ map: old.map, vertexColors: old.vertexColors, side: old.side, toneMapped: false });
        finish(m, o.name, tiles, x);
        old.dispose();
        c.material = lamp(m);
        o.visible = true;
      });
}
