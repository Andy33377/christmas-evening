/**
 * Карта для камеры прогулки: npm run solid:build → public/models/solid.bin. Запускать после любой пересборки моделей
 * (venue, corridor, rooms): по карте камера не заходит в стены и вещи. Нужен Chromium из Playwright, меньше минуты.
 */
import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { deflateSync } from "node:zlib";
import { build } from "esbuild";
import { chromium } from "playwright";
import { modelsHash } from "./hash";

const ROOT = path.resolve(import.meta.dirname, "../..");
const { outputFiles } = await build({ entryPoints: [path.join(ROOT, "scripts/solid/scene.ts")], bundle: true, write: false, format: "iife", platform: "browser", tsconfig: path.join(ROOT, "tsconfig.json"), define: { "process.env": "{}" } });
const server = createServer(async (req, res) => {
  if (req.url === "/") return res.setHeader("content-type", "text/html").end(`<!doctype html><body><script src="/scene.js"></script>`);
  if (req.url === "/scene.js") return res.setHeader("content-type", "text/javascript").end(outputFiles[0].text);
  const file = path.join(ROOT, "public", path.normalize(new URL(req.url!, "http://x").pathname));
  await readFile(file).then((b) => res.end(b), () => res.writeHead(404).end());
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const { port } = server.address() as { port: number };
const browser = await chromium.launch();
const page = await browser.newPage();
page.on("pageerror", (e) => console.error(e));
await page.goto(`http://127.0.0.1:${port}/`);
const { head, cells } = await page.evaluate(() => (window as unknown as { solid: () => Promise<{ head: object; cells: string }> }).solid());
await browser.close();
server.close();
const file = Buffer.concat([Buffer.from(JSON.stringify({ ...head, hash: modelsHash(ROOT) }) + "\n"), deflateSync(Buffer.from(cells, "base64"), { level: 9 })]);
await writeFile(path.join(ROOT, "public/models/solid.bin"), file);
console.log("solid.bin", head, `${Math.round(file.length / 1024)} КБ`);
