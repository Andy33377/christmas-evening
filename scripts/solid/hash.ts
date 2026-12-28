import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/** Отпечаток моделей, из которых построена карта для камеры */
export function modelsHash(root: string): string {
  const dir = path.join(root, "public/models");
  const sum = createHash("sha256");
  for (const name of readdirSync(dir).filter((n) => /^(venue|corridor|rooms_(?!city)\w+)\.glb$/.test(n)).sort()) sum.update(name).update(readFileSync(path.join(dir, name)));
  return sum.digest("hex").slice(0, 16);
}
