/**
 * Виды из окон зала, столовой и кухни: npm run views:build → public/models/view-{west,east,south}.webp.
 * Снимаются с тех же моделей двора и стоянки, по которым гуляют, поэтому после npm run rooms:build -- yard back запустить снова.
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "../..");

const scene = `
import * as THREE from "three";
import { loadPart } from "@/components/venue-rooms";
import { loadTiles } from "@/components/venue-model";
import { createYardLife } from "@/components/venue-yard";
import { SPREAD, VIEWS } from "@/components/venue-windows";
let ready;
window.widths = Object.fromEntries(Object.entries(VIEWS).map(([k, v]) => [k, v.width]));
window.shoot = async (name) => {
  const { to, left, from, out, width } = VIEWS[name];
  const { scene, r, cube, eyes } = await (ready ??= (async () => {
    const tiles = await loadTiles();
    const scene = new THREE.Scene();
    for (const part of ["yard", "back"]) {
      const m = await loadPart(part, tiles);
      if (!m) throw new Error("модель " + part + " от другого плана");
      scene.add(m.root);
      if (part === "yard") {
        const { group } = createYardLife(null, null);
        // снег за стеклом рисует само окно, здесь остаются только небо, город и фонари
        group.traverse((o) => { if (o.isPoints && o.material.fragmentShader && !o.material.uniforms.map) o.visible = false; });
        scene.add(group);
      }
    }
    const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    document.body.replaceChildren(r.domElement);
    const cube = new THREE.WebGLCubeRenderTarget(3072, { type: THREE.HalfFloatType });
    return { scene, r, cube, eyes: new THREE.CubeCamera(0.1, 200, cube) };
  })());
  eyes.position.set(from[0] + to[0] * out, from[1], from[2] + to[2] * out);
  r.setPixelRatio(1);
  r.setSize(3072, 3072); // от высоты кадра зависит величина огоньков
  // первый проход собирает шейдеры и грузит картинки, огоньки появляются со второго
  eyes.update(r, scene);
  await new Promise((ok) => setTimeout(ok, 1500));
  eyes.update(r, scene);
  const tall = Math.round((width * (90 + SPREAD.up)) / (2 * SPREAD.half));
  r.setPixelRatio(2); // уменьшится при записи и сгладится
  r.setSize(width, tall);
  const vec = (v) => new THREE.Vector3(...v);
  const flat = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { cube: { value: cube.texture }, to: { value: vec(to) }, left: { value: vec(left) } },
    toneMapped: false,
    vertexShader: "varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: \`varying vec2 at; uniform samplerCube cube; uniform vec3 to, left;
void main() {
  float a = (.5 - at.x) * 2. * radians(\${SPREAD.half.toFixed(1)}), e = at.y * radians(\${(90 + SPREAD.up).toFixed(1)}) - radians(90.);
  gl_FragColor = vec4(textureCube(cube, cos(e) * (to * cos(a) + left * sin(a)) + vec3(0., sin(e), 0.)).rgb, 1.);
  #include <colorspace_fragment>
}\` }));
  flat.frustumCulled = false;
  r.render(flat, new THREE.Camera());
  return r.domElement.toDataURL("image/png");
};
`;
const { outputFiles } = await build({ stdin: { contents: scene, resolveDir: ROOT, loader: "ts" }, bundle: true, write: false, format: "iife", platform: "browser", tsconfig: path.join(ROOT, "tsconfig.json"), define: { "process.env": "{}" } });

const server = createServer(async (req, res) => {
  if (req.url === "/") return res.setHeader("content-type", "text/html").end(`<!doctype html><body><script src="/scene.js"></script>`);
  if (req.url === "/scene.js") return res.setHeader("content-type", "text/javascript").end(outputFiles[0].text);
  const file = path.join(ROOT, "public", path.normalize(new URL(req.url!, "http://x").pathname));
  await readFile(file).then((b) => res.setHeader("content-type", file.endsWith(".js") ? "text/javascript" : file.endsWith(".wasm") ? "application/wasm" : "application/octet-stream").end(b), () => res.writeHead(404).end());
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const { port } = server.address() as { port: number };
const browser = await chromium.launch();
const page = await browser.newPage();
page.setDefaultTimeout(0);
page.on("pageerror", (e) => console.error(String(e)));
page.on("console", (m) => m.type() === "error" && console.error(m.text()));
await page.goto(`http://127.0.0.1:${port}/`);
const WIDTH: Record<string, number> = await page.evaluate(() => (window as unknown as { widths: Record<string, number> }).widths);
const names = process.argv.slice(2);
for (const name of names.length ? names : ["west", "east", "south"]) {
  const png = await page.evaluate((n) => (window as unknown as { shoot(n: string): Promise<string> }).shoot(n), name);
  const { size } = await sharp(Buffer.from(png.split(",")[1], "base64")).resize({ width: Math.round(WIDTH[name]) }).webp({ quality: 78 }).toFile(path.join(ROOT, `public/models/view-${name}.webp`));
  console.log(name, Math.round(size / 1024), "КБ");
}
await browser.close();
server.close();
