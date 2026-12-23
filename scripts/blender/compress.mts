import { statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Accessor, NodeIO, PropertyType, type Document, type Primitive } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { compactPrimitive, meshopt, prune, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

/**
 * Сжатие моделей: одинаковые вершины объединяются, координаты квантуются, буферы жмутся meshopt. Имена моделей — в аргументах.
 * Заодно делаются облегчённые копии для дальнего плана: телефон не рисует тысячи треугольников там, где видно несколько точек.
 * --lod — только обновить облегчённые копии в уже сжатых файлах (Blender не нужен).
 */
/** имя предмета → имя облегчённой копии и сколько в ней оставить треугольников */
const LODS: [RegExp, (name: string) => string, number][] = [
  [/^chair$/, () => "chair_far", 260],
  [/^walk_[a-f]$/, (n) => `${n}_far`, 5200],
  [/^sit_[a-f]_far$/, (n) => n.replace("_far", "_low"), 900],
];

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
    const total = solid.reduce((n, p) => n + p.getIndices()!.getCount() / 3, 0);
    const mesh = doc.createMesh(name);
    for (const p of solid) {
      const light = p.clone();
      light.setIndices(p.getIndices()!.clone());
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

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
const args = process.argv.slice(2);
for (const name of args.filter((a) => a !== "--lod")) {
  const file = fileURLToPath(new URL(`../../public/models/${name}.glb`, import.meta.url));
  const doc = await io.read(file);
  if (args.includes("--lod")) {
    addLods(doc);
    // развёртку не выбрасывать, даже если материал в файле без картинки: хвою, дерево и украшения приложение красит само
    await doc.transform(prune({ keepAttributes: true, propertyTypes: [PropertyType.MESH, PropertyType.PRIMITIVE, PropertyType.ACCESSOR] }));
  } else {
    await doc.transform(weld());
    addLods(doc);
    await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium", quantizePosition: 14, quantizeColor: 8 }));
  }
  await io.write(file, doc);
  console.log(`${name}.glb: ${(statSync(file).size / 1e6).toFixed(2)} МБ`);
}
