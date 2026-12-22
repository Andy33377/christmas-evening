import { statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { meshopt, weld } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";

/** Сжатие моделей: одинаковые вершины объединяются, координаты квантуются, буферы жмутся meshopt. Имена моделей — в аргументах. */
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
for (const name of process.argv.slice(2)) {
  const file = fileURLToPath(new URL(`../../public/models/${name}.glb`, import.meta.url));
  const doc = await io.read(file);
  await doc.transform(weld(), meshopt({ encoder: MeshoptEncoder, level: "medium", quantizePosition: 14, quantizeColor: 8 }));
  await io.write(file, doc);
  console.log(`${name}.glb: ${(statSync(file).size / 1e6).toFixed(2)} МБ`);
}
