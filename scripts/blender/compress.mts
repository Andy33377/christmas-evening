import { FLAT } from "../../src/lib/hands";
import { existsSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Accessor, NodeIO, PropertyType, type Document, type Primitive } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { compactPrimitive, meshopt, prune, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

/**
 * Сжатие моделей: одинаковые вершины объединяются, координаты квантуются, буферы жмутся meshopt. Имена моделей — в аргументах.
 * Заодно делаются облегчённые копии для дальнего плана: телефон не рисует тысячи треугольников там, где видно несколько точек.
 * --lod — только обновить облегчённые копии и формы кистей в уже сжатых файлах.
 */
/** имя предмета → имя облегчённой копии и сколько в ней оставить треугольников */
const LODS: [RegExp, (name: string) => string, number][] = [
  [/^chair$/, () => "chair_far", 260],
  [/^walk_[a-fjkms]$/, (n) => `${n}_far`, 5200],
  [/^sit_[a-f]_far$/, (n) => n.replace("_far", "_low"), 900],
];

/** Где на общей картинке лежат глазные яблоки (TILE["eyes"] в build_people.py), доли: слева, справа, сверху, снизу */
const EYES = [1536 / 2048, 1728 / 2048, 704 / 1024, 896 / 1024];

const floats = (a: Accessor) => {
  const n = a.getElementSize();
  const out = new Float32Array(a.getCount() * n);
  const el: number[] = [];
  for (let i = 0; i < a.getCount(); i++) out.set(a.getElement(i, el), i * n);
  return out;
};

/** Меньше треугольников, но рисунок остаётся на месте: упрощение видит развёртку и нормали, иначе «плывут» лицо и волосы */
function simplify(p: Primitive, ratio: number) {
  const pos = floats(p.getAttribute("POSITION")!);
  const count = pos.length / 3;
  const extra = [["TEXCOORD_0", 2, 3], ["NORMAL", 3, 0.35], ["COLOR_0", 3, 0.3]] as const;
  const used = extra.filter(([s]) => p.getAttribute(s));
  const width = used.reduce((n, [, k]) => n + k, 0);
  const attrs = new Float32Array(count * width);
  let at = 0;
  for (const [s, k] of used) {
    const a = p.getAttribute(s)!;
    const [v, n] = [floats(a), a.getElementSize()];
    for (let i = 0; i < count; i++) for (let j = 0; j < k; j++) attrs[i * width + at + j] = v[i * n + j];
    at += k;
  }
  const index = new Uint32Array(p.getIndices()!.getArray()!);
  const target = Math.floor((index.length / 3) * ratio) * 3;
  const [light] = MeshoptSimplifier.simplifyWithAttributes(index, pos, 3, attrs, width, used.flatMap(([, k, w]) => Array(k).fill(w)), null, target, 1);
  p.getIndices()!.setArray(count > 65535 ? new Uint32Array(light) : new Uint16Array(light));
  compactPrimitive(p);
}

/** Дядя Коля и брат Александр: волосы и борода из отдельных полосок (fur в build_people.py). Издали хватает нарисованных на коже */
const FURRY = /^walk_[ks]$/;
const FUR = [1664 / 2048, 1, 0, 704 / 1024];
function withoutFur(p: Primitive) {
  const [index, uv] = [p.getIndices()!, floats(p.getAttribute("TEXCOORD_0")!)];
  const all = Array.from(index.getArray()!);
  const inFur = (v: number) => uv[v * 2] > FUR[0] && uv[v * 2] < FUR[1] && uv[v * 2 + 1] > FUR[2] && uv[v * 2 + 1] < FUR[3];
  return index.clone().setArray(new Uint32Array(all.filter((_, i) => !inFur(all[i - (i % 3)]))));
}

function addLods(doc: Document) {
  const nodes = doc.getRoot().listNodes();
  for (const node of nodes) {
    const rule = LODS.find(([test]) => test.test(node.getName()));
    const src = node.getMesh();
    if (!rule || !src) continue;
    const name = rule[1](node.getName());
    for (const old of nodes) if (old.getName() === name) old.dispose();
    // волоски бровей издали не видны
    const solid = src.listPrimitives().filter((p) => p.getMaterial()?.getAlphaMode() !== "BLEND");
    const total = solid.reduce((n, p) => n + (FURRY.test(node.getName()) ? withoutFur(p) : p.getIndices()!).getCount() / 3, 0);
    const mesh = doc.createMesh(name);
    for (const p of solid) {
      const light = p.clone();
      for (const t of light.listTargets()) light.removeTarget(t);
      light.setIndices(FURRY.test(node.getName()) ? withoutFur(p) : p.getIndices()!.clone());
      for (const s of p.listSemantics()) light.setAttribute(s, p.getAttribute(s)!.clone());
      simplify(light, rule[2] / total);
      mesh.addPrimitive(light);
    }
    const far = doc.createNode(name).setMesh(mesh).setSkin(node.getSkin()).setMatrix(node.getMatrix());
    const parent = node.getParentNode();
    if (parent) parent.addChild(far);
    else doc.getRoot().getDefaultScene()!.addChild(far);
    console.log(`  ${name}: ${total} → ${mesh.listPrimitives().reduce((n, p) => n + p.getIndices()!.getCount() / 3, 0)}`);
  }
}

/** Створку запекали на своём месте: сторона к чужой комнате или к стене осталась чёрной. Она берёт свет у лицевой стороны */
const TWO_TONE = ["DOOR_back"]; // снаружи и внутри разного цвета
function lightDoors(doc: Document) {
  for (const node of doc.getRoot().listNodes()) {
    if (!node.getName().startsWith("DOOR_") || TWO_TONE.includes(node.getName())) continue;
    const m = node.getMatrix();
    for (const p of node.getMesh()?.listPrimitives() ?? []) {
      const [pos, color] = [p.getAttribute("POSITION")!, p.getAttribute("COLOR_0")];
      if (!color) continue;
      const count = pos.getCount();
      const at = Array.from({ length: count }, (_, i) => {
        const v = pos.getElement(i, []);
        return [0, 1, 2].map((r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r]);
      });
      const was = Array.from({ length: count }, (_, i) => color.getElement(i, []));
      let lit = 0;
      for (let i = 0; i < count; i++) {
        const [x, y, z] = at[i];
        let [best, twin] = [0.05 ** 2, -1];
        for (let j = 0; j < count; j++) {
          if (at[j][2] * z > 0) continue;
          const d = (at[j][0] - x) ** 2 + (at[j][1] - y) ** 2 + (at[j][2] + z) ** 2;
          if (d < best) [best, twin] = [d, j];
        }
        if (twin < 0) continue;
        const c = was[i].map((v, k) => (k < 3 ? Math.max(v, was[twin][k] * 0.85) : v));
        if (c.some((v, k) => v !== was[i][k])) lit++;
        color.setElement(i, c);
      }
      if (lit) console.log(`  ${node.getName()}: посветлело вершин ${lit} из ${count}`);
    }
  }
}

type Shape = { move: number[]; turn: number[] };
type Hand = { at: number[]; palm: Shape; point: Shape; grip: Shape };
/** at — середина пальца и направление (x, y, z, ux, uy, uz) в спокойной, сомкнутой, указывающей и держащей кисти; r — толщина пальца */
type Ring = { at: number[][]; r: number };
type Shapes = Record<"L" | "R", Hand> & { head: { at: number[]; lids: Shape }; ring: Ring };
const NAMES = ["palm", "point", "lids", "grip"] as const;
/** Формы кисти и опущенные веки из build_people.py: сдвиг каждой вершины берётся у ближайших точек исходной фигуры */
function addHands(doc: Document, name: string) {
  const file = fileURLToPath(new URL(`../../.cache/hands_${name}.json`, import.meta.url));
  const node = doc.getRoot().listNodes().find((n) => n.getName() === `walk_${name}`);
  const skin = node?.getSkin();
  if (!node || !skin || !existsSync(file)) return;
  const hands = JSON.parse(readFileSync(file, "utf8")) as Shapes;
  const joints = skin.listJoints().map((j) => j.getName());
  const mesh = node.getMesh()!;
  const buffer = doc.getRoot().listBuffers()[0];
  for (const p of mesh.listPrimitives()) {
    for (const t of p.listTargets()) {
      p.removeTarget(t);
      t.dispose();
    }
    const [pos, ids, weights, uv] = ["POSITION", "JOINTS_0", "WEIGHTS_0", "TEXCOORD_0"].map((s) => p.getAttribute(s)!);
    const count = pos.getCount();
    const made = NAMES.map((shape) => ({ shape, move: new Int16Array(count * 3), turn: new Int8Array(count * 3) }));
    let touched = 0;
    for (const s of ["L", "R", "head"] as const) {
      const j = joints.indexOf(s === "head" ? s : `wrist${s}`);
      const bind = skin.getInverseBindMatrices()!.getElement(j, []); // из координат файла в метры от запястья
      const { at, ...shapes } = hands[s] as { at: number[] } & Partial<Record<(typeof NAMES)[number], Shape>>;
      for (let i = 0; i < count; i++) {
        const w = weights.getElement(i, []).reduce((sum, v, k) => sum + (ids.getElement(i, [])[k] === j ? v : 0), 0);
        if (w < 0.5) continue;
        if (s === "head") {
          const [u, t] = uv.getElement(i, [] as number[]);
          if (u > EYES[0] && u < EYES[1] && t > EYES[2] && t < EYES[3]) continue; // само глазное яблоко под веком не двигается
        }
        const v = pos.getElement(i, []);
        const [x, y, z] = [0, 1, 2].map((r) => bind[r] * v[0] + bind[4 + r] * v[1] + bind[8 + r] * v[2] + bind[12 + r]);
        const near: [number, number][] = [];
        for (let q = 0; q < at.length; q += 3) near.push([(at[q] - x) ** 2 + (at[q + 1] - y) ** 2 + (at[q + 2] - z) ** 2, q]);
        near.sort((a, b) => a[0] - b[0]);
        if (near[0][0] > 0.012 ** 2) continue; // манжета или щека
        const pull = near.slice(0, 3).map(([d, q]) => [1 / (d + 1e-8), q]);
        const all = pull.reduce((sum, [k]) => sum + k, 0);
        touched++;
        for (const m of made) {
          const shape = shapes[m.shape];
          if (!shape) continue;
          for (let r = 0; r < 3; r++) {
            const mix = (a: number[]) => pull.reduce((sum, [k, q]) => sum + (k / all) * a[q + r], 0);
            m.move[i * 3 + r] = Math.round((mix(shape.move) / bind[r * 5]) * 32767);
            m.turn[i * 3 + r] = Math.round(Math.max(-1, Math.min(1, mix(shape.turn))) * 127);
          }
        }
      }
    }
    if (!touched) continue;
    console.log(`  walk_${name}: формы кистей и век, вершин ${touched}`);
    for (const m of made)
      p.addTarget(
        doc.createPrimitiveTarget(m.shape)
          .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(m.move).setNormalized(true).setBuffer(buffer))
          .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(m.turn).setNormalized(true).setBuffer(buffer)),
      );
  }
  // сколько от запястья до плоскости, где сойдутся ладони: у каждого персонажа кисть своей толщины
  const { at, palm, point } = hands.R;
  const size = Math.hypot(...FLAT);
  const depth = [];
  for (let q = 0; q < at.length; q += 3) depth.push(-FLAT.reduce((sum, n, k) => sum + (n / size) * (at[q + k] + palm.move[q + k]), 0));
  depth.sort((a, b) => b - a);
  let tip = [0, 0, 0]; // кончик вытянутого указательного пальца
  for (let q = 0; q < at.length; q += 3) {
    const p = [0, 1, 2].map((k) => Math.round((at[q + k] + point.move[q + k]) * 1000) / 1000);
    if (p[1] < tip[1]) tip = p;
  }
  const gap = Math.round((depth[Math.floor(depth.length * 0.02)] - 0.001) * 1000) / 1000;
  console.log(`  walk_${name}: до сложенных ладоней ${gap} м`);
  mesh.setExtras({ ...mesh.getExtras(), targetNames: [...NAMES], palm: gap, tip, ring: hands.ring });
}

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
const args = process.argv.slice(2);
for (const name of args.filter((a) => a !== "--lod")) {
  const file = fileURLToPath(new URL(`../../public/models/${name}.glb`, import.meta.url));
  const doc = await io.read(file);
  if (args.includes("--lod")) {
    addLods(doc);
    addHands(doc, name.replace(/^(person|walk)_/, ""));
    // развёртку не выбрасывать, даже если материал в файле без картинки: хвою, дерево и украшения приложение красит само
    await doc.transform(prune({ keepAttributes: true, propertyTypes: [PropertyType.MESH, PropertyType.PRIMITIVE, PropertyType.ACCESSOR] }));
  } else {
    await doc.transform(weld());
    lightDoors(doc);
    addLods(doc);
    await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium", quantizePosition: 16, quantizeColor: 8 }));
    addHands(doc, name.replace(/^(person|walk)_/, ""));
  }
  await io.write(file, doc);
  console.log(`${name}.glb: ${(statSync(file).size / 1e6).toFixed(2)} МБ`);
}
