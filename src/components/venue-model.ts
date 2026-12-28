import * as THREE from "three";
import { loadPicture } from "./picture";
import { fitTexture, fitTextures } from "./texture-budget";
import { mergeVertices, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { STAGE } from "@/lib/hall-layout";
import { dimmable } from "./lamps";
import { createFittings, type Fittings } from "./venue-rooms";
import { HALL_GLSL, hallLight } from "./shaders";
import { layoutHash, toWorld, VENUE } from "@/lib/venue";

/**
 * Модель из Blender (scripts/blender/build_venue.py). Свет уже запечён, поэтому материалы без освещения
 * и без тонмаппинга: на телефоне это дешевле всего. Мелкую фактуру (доски, ткань, хвоя) добавляют
 * маленькие повторяющиеся картинки из scripts/blender/textures.py: вблизи они остаются чёткими.
 */
export type VenueModel = {
  /** что стоит в зале, когда накрыты столы, и что вместо этого на прогулке: у каждой расстановки свой пол с тенями */
  banquet: THREE.Object3D[];
  rows: THREE.Object3D[];
  root: THREE.Object3D;
  /** колонны и комнаты: сверху показываются в разрезе */
  inner: THREE.Material[];
  top: THREE.Object3D[];
  /** хвоя на стене и колоннах: сверху видна только та, что на стене */
  garlands: THREE.Material[];
  /** двери и стулья, которые можно двигать */
  fit: Fittings;
  tiles: Tiles;
  chair: THREE.BufferGeometry;
  /** облегчённый стул для дальнего плана */
  chairFar: THREE.BufferGeometry;
  /** плетение обивки для стульев */
  weave: THREE.Texture;
  /** прибор и бокал: приложение ставит их перед каждым стулом */
  setting: THREE.BufferGeometry | null;
  settingFar: THREE.BufferGeometry | null;
  glass: THREE.BufferGeometry | null;
  /** площадь за окнами; null — картинка не загрузилась, остаются простые стёкла из модели */
  /** что видно из окон зала: двор и стоянка */
  views: { west: THREE.Texture | null; east: THREE.Texture | null };
};

const HASH = layoutHash();
/** Карта света пола хранит свет с запасом сверху, приложение возвращает яркость. */
const FLOOR_GAIN = 1.5;
/** Адрес файла из public/models с отпечатком содержимого (next.config.ts) */
const VERSIONS: Record<string, string> = JSON.parse(process.env.NEXT_PUBLIC_MODELS ?? "{}");
export const modelUrl = (file: string) => `/models/${file}?v=${VERSIONS[file]}`;
/** адреса всех файлов графики */
export const modelFiles = () => Object.keys(VERSIONS).map(modelUrl);
export const load = async (name: string) => fitTextures((await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(modelUrl(`${name}.glb`))).scene);

export function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,240,205,1)");
  g.addColorStop(0.25, "rgba(255,214,140,.55)");
  g.addColorStop(1, "rgba(255,200,120,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Время для мерцания огоньков, с */
export const twinkle = { value: 0 };
/** Праздничные огоньки на ёлках: 0 — тёплые, как всегда, 1 — цветные и бегут по ёлке */
export const party = { value: 0 };

/** Листья, ткань, балдахин — тонкие поверхности: их видно с обеих сторон. Стены — только изнутри. */
const THIN = /^(DECOR|TOP|DETAILS|FOLIAGE|CLOTH|SNOW)/;

export type Tiles = { wood: THREE.Texture; weave: THREE.Texture; sprig: THREE.Texture; grain: THREE.Texture; plaster: THREE.Texture };

const tilesAt = new Map<string, Promise<THREE.Texture>>();
/** Одна и та же фактура нужна разным помещениям: в памяти видеокарты она одна */
export function loadTile(name: string, color = false, upright = false): Promise<THREE.Texture> {
  const has = tilesAt.get(name);
  if (has) return has;
  const coming = loadPicture(modelUrl(`${name}.webp`), upright).then((picture) => {
    const t = fitTexture(picture);
    t.anisotropy = 8;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
  coming.catch(() => tilesAt.delete(name)); // сеть подвела — в следующий раз попробуем снова
  tilesAt.set(name, coming);
  return coming;
}

export async function loadTiles(): Promise<Tiles> {
  const [wood, weave, sprig, grain, plaster] = await Promise.all([loadTile("wood", true), loadTile("weave"), loadTile("sprig", true), loadTile("grain"), loadTile("plaster")]);
  for (const t of [wood, weave, grain, plaster]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return { wood, weave, sprig, grain, plaster };
}

/** Дописать материалу фактуру по мировым координатам. body меняет diffuseColor; wp — точка, wn — нормаль грани. */
export function detail(m: THREE.Material, key: string, tile: THREE.Texture, body: string) {
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, hallLight, { tile: { value: tile } });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 wp;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nwp = (modelMatrix * vec4(transformed, 1.)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 wp;\nuniform sampler2D tile;" + (body.includes("seenFrom") ? HALL_GLSL : ""))
      .replace("#include <color_fragment>", `#include <color_fragment>\n{\nvec3 wn = abs(normalize(cross(dFdx(wp), dFdy(wp))));\nvec2 flatUv = wn.y > .6 ? wp.xz : vec2(wp.x + wp.z, wp.y);\n${body}\n}`);
  };
}

const stage = toWorld(STAGE.x + STAGE.width / 2, STAGE.y + STAGE.height / 2);
const f = (n: number) => n.toFixed(3);
/** Лак: доски отражают освещённую сцену. Луч от глаза отражается от пола и попадает (или нет) в задник. */
const FLOOR_BODY = `
vec3 plank = texture2D(tile, vec2(wp.x / 1.5, -wp.z / 2.)).rgb;
diffuseColor.rgb *= plank * ${f(FLOOR_GAIN)};
vec3 eye = normalize(wp - cameraPosition);
vec3 r = reflect(eye, vec3(0., 1., 0.));
float t = (${f(stage.z - STAGE.height / 200)} - wp.z) / min(r.z, -1e-3);
vec3 hit = wp + r * t;
float soft = .25 + t * .09;
float lit = (1. - smoothstep(3.4 - soft, 3.4 + soft, abs(hit.x - ${f(stage.x)}))) * smoothstep(.7 - soft, .7 + soft, hit.y) * (1. - smoothstep(3.2 - soft, 3.2 + soft, hit.y));
float fres = .03 + .5 * pow(1. - r.y, 4.);
vec3 glow = vec3(1., .74, .42) * lit * fres * step(r.z, 0.) * (.55 + plank.g);
// снимок зала в лаке: рядом с предметом чётче, вдали мягче; волокна дерева чуть ломают луч
if (ready > .5) {
  r = normalize(r + vec3(plank.g - plank.r * .72, 0., plank.b - plank.r * .45) * .12);
  // под ногами лак почти матовый: иначе по полу ползут пятна от ламп и мебели
  glow = seenFrom(wp, r, 2.6 + 2. * r.y) * (.012 + .5 * pow(1. - r.y, 3.5)) * (.5 + plank.g);
}
diffuseColor.rgb += glow;`;

const weaveBody = (channel: "r" | "g" | "b", size: number, k: number) => `diffuseColor.rgb *= 1. + (texture2D(tile, flatUv / ${f(size)}).${channel} - .5) * ${f(k)};`;

/** Снег: мелкие искры и бугорки, иначе вблизи он гладкий, как пластик */
const SNOW_BODY = `
float n1 = texture2D(tile, wp.xz / .21).b - .5, n2 = texture2D(tile, wp.zx / .067 + wp.y).b - .5;
diffuseColor.rgb *= 1. + n1 * .5 + n2 * .35;
diffuseColor.rgb += vec3(1., .95, .85) * smoothstep(.3, .42, n1 + n2 * .6) * .35;`;
/** Золото: полосы света и тени по направлению поверхности, как на полированном металле */
const GOLD_BODY = `
vec3 gn = normalize(cross(dFdx(wp), dFdy(wp)));
vec3 gr = reflect(normalize(wp - cameraPosition), gn);
float band = smoothstep(-.2, .9, gr.y) * .75 + pow(max(gr.y, 0.), 8.) * .9 + pow(max(gr.z, 0.), 6.) * .5;
diffuseColor.rgb = diffuseColor.rgb * (.5 + band) + vec3(1., .86, .55) * pow(max(gr.y, 0.), 24.) * .6 + seenFrom(wp, gr, 1.5) * vec3(1., .76, .4) * .7;`;

/**
 * Рельеф с фотоскана (scripts/blender/scans.py): R и G — наклон поверхности, B — тень в углублениях.
 * Запечённый свет не знает о мелких неровностях, поэтому досчитываем их: свет в помещении идёт сверху,
 * а блик двигается вместе со взглядом. size — ширина и высота картинки в метрах.
 */
export const reliefBody = (size: [number, number], depth: number, cavity: number, shine: number) => `
if (wn.y < .6) {
  vec3 s = texture2D(tile, flatUv / vec2(${f(size[0])}, ${f(size[1])})).rgb;
  vec3 e = normalize(cameraPosition - wp), n0 = normalize(cross(dFdx(wp), dFdy(wp)));
  if (dot(n0, e) < 0.) n0 = -n0;
  vec3 along = vec3(1., 0., 1.) - n0 * (n0.x + n0.z);
  along /= max(length(along), .2);
  vec2 d = (s.rg * 2. - 1.) * ${f(depth)};
  vec3 n = normalize(n0 + along * d.x + vec3(0., d.y, 0.));
  vec3 l = normalize(n0 + vec3(0., 1.15, 0.) + along * .35);
  float lift = max(dot(n, l), 0.) / max(dot(n0, l), .25);
  float gloss = pow(max(dot(n, normalize(l + e)), 0.), 26.) * ${f(shine)};
  diffuseColor.rgb *= lift * mix(1., s.b, ${f(cavity)}) + gloss;
}`;

/** Меланж ковра на сцене: светлые и тёмные нити штрихами вдоль сцены */
const CARPET_STREAKS = `
if (wn.y > .6) {
  vec2 q = wp.xz * vec2(9., 62.), c = floor(q), k = smoothstep(0., 1., fract(q));
  vec4 r = fract(sin(vec4(dot(c, vec2(12.99, 78.23)), dot(c + vec2(1., 0.), vec2(12.99, 78.23)), dot(c + vec2(0., 1.), vec2(12.99, 78.23)), dot(c + 1., vec2(12.99, 78.23)))) * 43758.5);
  float streak = mix(mix(r.x, r.y, k.x), mix(r.z, r.w, k.x), k.y) - .5;
  diffuseColor.rgb *= 1. + .42 * streak * clamp(1.4 - distance(cameraPosition, wp) * .11, .15, 1.);
}`;

/** Стволы ёлок на сцене: огоньки не дальше метра от них — на ёлке (места — CONFIG["trees"] в build_venue.py) */
const PARTY = `
vec3 lamp = (modelMatrix * vec4(position, 1.)).xyz;
float gala = party * step(min(distance(lamp.xz, vec2(-2.05, -6.25)), min(distance(lamp.xz, vec2(1.85, -6.3)), distance(lamp.xz, vec2(2.95, -6.15)))), 1.);
tint = mix(vec3(1.), 1.9 * pow(.5 + .5 * cos(6.283 * (vec3(0., .33, .67) + floor(phase * 1.6) * .2 + .05 * time)), vec3(1.6)), gala);
glow = mix(glow, .25 + .95 * pow(.5 + .5 * sin(time * 3.2 - lamp.y * 5. + phase * .6), 2.), gala);
`;

/** Заменить материалы экспорта на «цвет как есть»; точки превратить в огоньки. special — фактура для своих предметов. */
export function flatten(root: THREE.Object3D, tiles: Tiles, special?: (m: THREE.Material, name: string) => boolean): THREE.MeshBasicMaterial[] {
  const made: THREE.MeshBasicMaterial[] = [];
  const outdoors = ["yard", "back", "garden", "city"].some((p) => root.getObjectByName(`LIGHTS_${p}`));
  // на улице огни видно издалека: они крупнее и не мельче нескольких точек экрана
  const points = new THREE.PointsMaterial({ map: glowTexture(), size: outdoors ? 0.21 : 0.085, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffdf9e, toneMapped: false });
  points.onBeforeCompile = (sh) => {
    sh.uniforms.time = twinkle;
    sh.uniforms.party = party;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float time, party;\nvarying float glow;\nvarying vec3 tint;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat phase = fract(sin(dot(position, vec3(12.99, 78.23, 37.72))) * 43758.5) * 6.283;\nglow = .84 + .16 * sin(time * (1.1 + phase * .35) + phase);\n" + PARTY)
      .replace("gl_PointSize = size;", "gl_PointSize = size * (1. + 1.5 * gala);")
      .replace("#include <worldpos_vertex>", outdoors ? "gl_PointSize = max(gl_PointSize, 5.);\n#include <worldpos_vertex>" : "#include <worldpos_vertex>");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float glow;\nvarying vec3 tint;").replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= tint;\ndiffuseColor.a *= glow;");
  };
  const stray: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Points) {
      if (o.name.startsWith("LIGHTS")) o.material = points;
      else stray.push(o); // одиночные вершины, оставшиеся после экспорта
    } else if (o instanceof THREE.Mesh) {
      const old = o.material as THREE.MeshStandardMaterial;
      const m = new THREE.MeshBasicMaterial({ map: old.map, vertexColors: !!o.geometry.attributes.color, side: THIN.test(o.name) ? THREE.DoubleSide : old.side, toneMapped: false });
      if (m.map) m.map.anisotropy = 8;
      const name = [o.name, o.parent?.name ?? ""].join(" ");
      if (special?.(m, name)) {
        // фактура уже назначена
      } else if (/FLOOR/.test(name)) detail(m, "floor", tiles.wood, FLOOR_BODY);
      else if (/TABLES/.test(name)) detail(m, "cloth", tiles.weave, `if (wp.y < ${f(VENUE.tableHeight + 0.032)}) { ${weaveBody("r", 0.54, 0.5)} }`); // свечи и шарики выше скатерти, плетения на них нет
      else if (/STAGE/.test(name)) detail(m, "carpet", tiles.weave, weaveBody("b", 0.7, 0.9) + CARPET_STREAKS);
      else if (/INNER/.test(name) && !/TRIM/.test(name)) detail(m, "column", tiles.plaster, reliefBody([0.55, 1.5], 0.24, 0.12, 0.05)); // колонны почти гладкие
      else if (/ROOM/.test(name) && !/TRIM/.test(name)) detail(m, "plaster", tiles.plaster, reliefBody([0.8, 2], 0.45, 0.2, 0.06));
      else if (/CLOTH/.test(name)) detail(m, "linen", tiles.weave, weaveBody("r", 0.3, 0.42));
      else if (/SNOW/.test(name)) detail(m, "snow", tiles.weave, SNOW_BODY);
      else if (/GOLD/.test(name)) detail(m, "gold", tiles.weave, GOLD_BODY);
      else if (/WOOD/.test(name)) m.map = tiles.grain;
      else if (/FOLIAGE/.test(name)) {
        m.map = tiles.sprig;
        m.alphaTest = 0.4;
      }
      o.material = special ? m : dimmable(m); // у коридора свой свет
      old.dispose();
      made.push(m);
    }
  });
  stray.forEach((o) => o.removeFromParent());
  return made;
}

/** Образец из модели: координаты в метрах, цвет вершин, нормали с жёсткими рёбрами. */
function sample(root: THREE.Object3D, name: string, crease: number): THREE.BufferGeometry | null {
  const o = root.getObjectByName(name);
  const mesh = (o instanceof THREE.Mesh ? o : o?.children.find((c) => c instanceof THREE.Mesh)) as THREE.Mesh | undefined;
  if (!o || !mesh) return null;
  // координаты сжаты целыми числами, поэтому переводим их обратно
  const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  const n = src.attributes.position.count;
  const pos = new Float32Array(n * 3);
  const colors = new Float32Array(n * 3).fill(1);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(src.attributes.position, i).applyMatrix4(mesh.matrixWorld).toArray(pos, i * 3);
    if (src.attributes.color) for (let k = 0; k < 3; k++) colors[i * 3 + k] = src.attributes.color.getComponent(i, k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  o.removeFromParent();
  // одинаковые вершины — общие: видеокарте втрое меньше работы на 180 копиях
  return mergeVertices(toCreasedNormals(g, crease), 1e-5);
}

/** Стекло без преломления: прозрачное в лоб, светлое по краям, с тёплым бликом. */
export function glassMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...hallLight },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `varying vec3 n; varying vec3 e; varying vec3 wp;
void main() {
  mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
  m = m * instanceMatrix;
  #endif
  vec4 w = m * vec4(position, 1.);
  n = mat3(m) * normal; e = cameraPosition - w.xyz; wp = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: `varying vec3 n; varying vec3 e; varying vec3 wp;
${HALL_GLSL}
void main() {
  vec3 N = normalize(n), E = normalize(e);
  if (dot(N, E) < 0.) N = -N;
  float rim = pow(1. - dot(N, E), 2.4);
  float spark = pow(max(dot(N, normalize(E + normalize(vec3(.25, .8, -.55)))), 0.), 60.);
  vec3 seen = seenFrom(wp, reflect(-E, N), 1.);
  float shine = clamp(dot(seen, vec3(.33)) * (.12 + rim), 0., .7);
  vec3 base = mix(vec3(.86, .9, .88), vec3(1., .93, .78), spark);
  gl_FragColor = vec4(mix(base * lampLight(wp, N), min(seen * 1.4, vec3(1.)), ready * .45), .05 + .4 * rim + .8 * spark + shine);
  #include <colorspace_fragment>
}`,
  });
}

export const loadView = (name: string) => loadPicture(modelUrl(`view-${name}.webp`)).then((t) => fitTexture(t), () => null);

/** null — модель запечена под другую расстановку столов: показывать её нельзя. */
export async function loadVenue(): Promise<VenueModel | null> {
  const [root, tiles, west, east] = await Promise.all([load("venue"), loadTiles(), loadView("west"), loadView("east")]);
  root.updateMatrixWorld(true);
  const chair = sample(root, "chair", 0.9);
  const chairFar = sample(root, "chair_far", 0.9);
  if (root.getObjectByName("FLOOR")?.userData.layout !== HASH || !chair) return null;
  // мягкая тень книзу: стулья не выглядят плоскими, хотя свет в сцене без теней
  for (const { attributes } of chairFar ? [chair, chairFar] : [chair]) {
    const { position, color } = attributes;
    for (let i = 0; i < position.count; i++) {
      const shade = 0.42 + 0.58 * THREE.MathUtils.smoothstep(position.getY(i), 0.38, 0.86);
      color.setXYZ(i, color.getX(i) * shade, color.getY(i) * shade, color.getZ(i) * shade);
    }
  }
  const setting = sample(root, "setting", 0.7);
  const settingFar = sample(root, "setting_far", 0.7);
  const glass = sample(root, "glass", 1.2);
  const lectern = root.getObjectByName("GLASS_LECTERN");
  flatten(root, tiles);
  const fit = createFittings("hall", root, tiles, dimmable);
  // картинкам нужен общий лист, он приходит с остальными помещениями (dressHall)
  for (const o of root.children) if (o.name.startsWith("ART")) o.visible = false;
  lectern?.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.computeVertexNormals();
    (o.material as THREE.Material).dispose();
    o.material = glassMaterial();
  });
  // экспорт может разбить объект на несколько сеток, поэтому собираем материалы со всей ветки
  const inner: THREE.Material[] = [];
  for (const n of ["INNER", "TRIM_INNER"]) root.getObjectByName(n)?.traverse((o) => o instanceof THREE.Mesh && inner.push(o.material));
  const garlands: THREE.Material[] = [];
  root.getObjectByName("FOLIAGE_TOP")?.traverse((o) => o instanceof THREE.Mesh && garlands.push(o.material));
  const named = (...names: string[]) => names.flatMap((n) => root.getObjectByName(n) ?? []);
  return { banquet: named("FLOOR", "TABLES", "FOLIAGE_TABLES", "LIGHTS_TABLES"), rows: named("FLOOR_ROWS"), root, tiles, fit, chair, chairFar: chairFar ?? chair, setting, settingFar, glass, views: { west, east }, weave: tiles.weave, inner, top: root.children.filter((o) => ["TOP", "LIGHTS_TOP"].includes(o.name)), garlands };
}
