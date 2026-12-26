/**
 * Портреты персонажей для меню входа: npm run heroes:shots → public/heroes/*.webp.
 * Снимаются с настоящих фигур прогулки, поэтому после npm run people:build или правки одежды запустить снова.
 */
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import sharp from "sharp";
import { NPC_IDS } from "../../src/lib/game/npc";
import { GOLD, HEROES } from "../../src/lib/heroes";

const ROOT = path.resolve(import.meta.dirname, "../..");
const OUT = path.join(ROOT, "public/heroes");
const [W, H] = [300, 400];

const scene = `
import * as THREE from "three";
import { avatarOf } from "@/components/npc-look";
window.shoot = async (hero) => {
  const a = await avatarOf(hero);
  const scene = new THREE.Scene();
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setPixelRatio(3);
  r.setSize(${W}, ${H});
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.05;
  document.body.replaceChildren(r.domElement);
  scene.add(new THREE.HemisphereLight(0xfff7ec, 0x4a4238, 1.9));
  const key = new THREE.DirectionalLight(0xfff0d8, 2.1);
  key.position.set(-1.6, 2.6, -2.4);
  const rim = new THREE.DirectionalLight(0xffd9a0, 1.2);
  rim.position.set(2, 2, 1.6);
  scene.add(key, rim, a.root);
  a.root.rotation.y = -0.3;
  a.pose(0, 0, 0.6);
  const camera = new THREE.PerspectiveCamera(22, ${W / H}, 0.1, 20);
  // голова у всех на одной высоте кадра: девушки ниже ростом
  a.root.updateMatrixWorld(true);
  const cap = ["passer", "ded", "neighbour"].includes(hero) ? 0.06 : 0; // место под шапку
  const top = a.root.getObjectByName("head").getWorldPosition(new THREE.Vector3()).y + cap;
  camera.position.set(0, top - 0.08, -2.3);
  camera.lookAt(0, top - 0.24, 0);
  r.render(scene, camera);
  r.render(scene, camera);
  return r.domElement.toDataURL("image/png");
};
window.ready = true;
`;
const { outputFiles } = await build({ stdin: { contents: scene, resolveDir: ROOT, loader: "ts" }, bundle: true, write: false, format: "iife", platform: "browser", tsconfig: path.join(ROOT, "tsconfig.json"), define: { "process.env": "{}" } });

const server = createServer(async (req, res) => {
  if (req.url === "/") return res.setHeader("content-type", "text/html").end(`<!doctype html><body><script src="/scene.js"></script>`);
  if (req.url === "/scene.js") return res.setHeader("content-type", "text/javascript").end(outputFiles[0].text);
  const file = path.join(ROOT, "public", path.normalize(new URL(req.url!, "http://x").pathname));
  await readFile(file).then((b) => res.end(b), () => res.writeHead(404).end());
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const { port } = server.address() as { port: number };

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
page.on("pageerror", (e) => console.error(String(e)));
await page.goto(`http://127.0.0.1:${port}/`);
// с именами — только их: npm run heroes:shots -- edik k
const names = process.argv.slice(2);
for (const hero of names.length ? names : [...HEROES, GOLD, ...NPC_IDS]) {
  const png = await page.evaluate((h) => (window as unknown as { shoot(h: string): Promise<string> }).shoot(h), hero);
  const { size } = await sharp(Buffer.from(png.split(",")[1], "base64")).resize(W * 2, H * 2).webp({ quality: 82 }).toFile(path.join(OUT, `${hero}.webp`));
  console.log(hero, Math.round(size / 1024), "КБ");
}
await browser.close();
server.close();
