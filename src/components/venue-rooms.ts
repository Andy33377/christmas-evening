import { buildCar, loadCars, type CarKind, type CarKit } from "./cars";
import { splitKit, type HouseKit } from "./city-houses";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { DOORS, knocks, LOOSE, type Loose } from "@/lib/walk";
import { HALL } from "@/lib/hall-layout";
import { LINKS, PLACES, outdoors, PLANS, type Part } from "@/lib/rooms";
import { chairMatrix } from "./loose-chair";
import { roomLit } from "./room-light";
import { backWindows } from "./venue-windows";
import { detail, flatten, load, loadTile, loadView, reliefBody, type Tiles } from "./venue-model";

/**
 * Остальные помещения церкви (scripts/blender/rooms_*.py): столовая, братская, классы, молодёжный зал, двор с улицей.
 * Свет запечён, швы плитки, доски и рельеф стен дорисовываются здесь. Двери и стулья — отдельные предметы:
 * их двигает lib/walk.ts, а здесь они только показываются.
 */
export type Extra = { marble: THREE.Texture; brick: THREE.Texture; art: THREE.Texture };
export type PartModel = { part: Part; root: THREE.Object3D; fit: Fittings; screen: THREE.Mesh | null; cars: CarKit | null; houses: HouseKit | null };

const f = (n: number) => n.toFixed(3);

/** Плитка на стенах и полу: шаг в метрах, шов, на сколько он темнее, сдвиг рядов. Издали швы растворяются, а не рябят */
export const tiled = (w: number, h: number, joint: number, dark: number, { shift = 0, tone = 0.05, gloss = 0.16 } = {}) => `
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

/** Сосновая вагонка: на стенах доски стоят, на потолке лежат поперёк. Фаска между досками, волокна и сучки */
const PINE = `
vec2 pu = abs(wn.y) > .6 ? vec2(wp.z, wp.x) : flatUv;
float lane = floor(pu.x / .095), side = (.5 - abs(fract(pu.x / .095) - .5)) * .095;
float px = max(length(fwidth(wp)), 1e-4), near = 1. - smoothstep(.012, .05, px);
float own = fract(sin(lane * 78.23) * 43758.5);
float fibre = texture2D(tile, vec2(pu.x / .5 + own, pu.y / 1.7 + own * 7.)).r / .8;
diffuseColor.rgb *= pow(fibre, 1.5) * (1. + (own - .5) * .16);
vec2 k = vec2(pu.x / .095, pu.y / .62 + own * 9.), kc = floor(k);
float kr = fract(sin(dot(kc, vec2(12.99, 78.23))) * 43758.5);
vec2 kd = (fract(k) - vec2(.3 + kr * .4, .2 + fract(kr * 17.) * .6)) * vec2(.095, .62) * vec2(1., .55);
float knot = (1. - smoothstep(.004, .012 + px, length(kd))) * step(.35, kr);
diffuseColor.rgb *= mix(vec3(1.), vec3(.5, .33, .22), knot * .8 * mix(.5, 1., near));
diffuseColor.rgb *= 1. - near * .5 * (1. - smoothstep(.0015, .006 + px, side));`;

/** Прожилки камня из картинки мрамора: strength — насколько они заметны */
export const veins = (size: number, strength: number) => `diffuseColor.rgb *= pow(texture2D(tile, flatUv / ${f(size)}).rgb / .9, vec3(${f(strength)}));`;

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

/** Фонари улицы и светильник над входом блестят на льду и мокрой плитке. n — наклон неровностей, wet — где мокро */
type Lamp = { x: number; y: number; z: number };
const lampsOf = (part: Part): Lamp[] => PLANS[part].spots.filter((s) => s.kind === "lamp");
const YARD: Lamp[] = [...lampsOf("yard"), { x: -9.4, y: 2.3, z: 10 }];
/** В саду на каждой площадке блестят только свои фонари: вокруг ёлки и вокруг катка */
const gardenLamps = (x: number, z: number, reach: number) => lampsOf("garden").filter((s) => Math.hypot(s.x - x, s.z - z) < reach);
const SQUARE_LAMPS = gardenLamps(-0.6, 47.5, 10);
const RINK_LAMPS = gardenLamps(21.6, 44.8, 12);
const shines = (lamps: Lamp[]) => lamps.map((s) => `vec3(${f(s.x)}, ${f(s.y)}, ${f(s.z)})`);
const glints = (n: string, wet: string, sharp: number, k: number, lamps = YARD) => `
{
  vec3 gr = reflect(normalize(wp - cameraPosition), normalize(vec3(${n}.x, 1., ${n}.y)));
  float shine = 0.;
${shines(lamps).map((s) => `  { vec3 l = ${s} - wp; float d2 = dot(l, l); shine += pow(max(dot(gr, l * inversesqrt(d2)), 0.), ${f(sharp)}) / (1. + d2 * .006); }`).join("\n")}
  diffuseColor.rgb += vec3(1., .72, .42) * shine * ${f(k)} * ${wet};
}`;
const ROAD_Z = -25.975;
/** Зимняя дорога: укатанный снег, две пары колей до асфальта, наледь в них блестит под фонарями */
const ROAD = `
float a1 = texture2D(tile, wp.xz / 1.9).b - .5, a2 = texture2D(tile, wp.zx / .43).b - .5, a3 = texture2D(tile, wp.xz / vec2(9.7, 3.1)).b - .5, a4 = texture2D(tile, wp.xz / .13).b - .5;
float off = wp.z - ${f(ROAD_Z)} + a3 * .5 + sin(wp.x * .11) * .12;
float track = abs(abs(abs(off) - 1.55) - .74);
float rut = 1. - smoothstep(.1, .33, track + a1 * .22 + a2 * .12);
float slush = 1. - smoothstep(.2, .62, track + a1 * .3);
float tread = .5 + .5 * sin(wp.x * 42. + a2 * 3.);
vec3 snowy = diffuseColor.rgb * (1. + a1 * .28 + a2 * .3 + a4 * .22);
snowy *= mix(vec3(1.), vec3(.68, .66, .65) * (1. - .12 * tread), slush);
diffuseColor.rgb = mix(snowy, diffuseColor.rgb * vec3(.2, .215, .25) * (1. + a4 * .7), rut);
${glints("(vec2(a1, a2) * .16 + a4 * .1)", "(.12 + rut * .9 + slush * .3)", 90, 0.85)}`;
/** Утоптанный снег тротуара: вмятины от ног и тропа посередине */
const TROD = `
float a1 = texture2D(tile, wp.xz / 2.7).b - .5, a2 = texture2D(tile, wp.xz / .47).b - .5, a3 = texture2D(tile, wp.xz / .47 + vec2(.045, .03)).b - .5, a4 = texture2D(tile, wp.zx / .12).b - .5;
float path = 1. - smoothstep(.5, 1.5, abs(wp.z + (wp.z < -28. ? 31.3 : 19.7) + a1 * .8));
diffuseColor.rgb *= (1. + a1 * .2 + (a2 - a3) * 1.5 + a4 * .16) * mix(vec3(1.), vec3(.8, .81, .84) * (1. + a2 * .5), path);
diffuseColor.rgb += vec3(.85, .92, 1.) * smoothstep(.3, .42, a4 + a2 * .6) * .16;`;
/** Мостовая под снегом: он держится в швах и лежит пятнами, а протоптанные камни влажно блестят */
const PAVE = `
float b1 = texture2D(tile, wp.xz / 3.7).b - .5, b2 = texture2D(tile, wp.zx / .61).b - .5, b3 = texture2D(tile, wp.xz / .17).b - .5;
diffuseColor.rgb *= .94 + b3 * .5 + b2 * .25;`;
/** Плитка «катушка»: волнистые края, кое-где красные камни */
const paved = (lamps: Lamp[]) => `${PAVE}
diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.3, .55, .15))), diffuseColor.rgb, .62); // плитка выгорела, красная полоса тоже
flatUv += vec2(.017 * sin(flatUv.y * 36.96), .013 * sin(flatUv.x * 29.92));
${tiled(0.21, 0.17, 0.011, 0.42, { shift: 0.5, tone: 0.3, gloss: 0 })}
diffuseColor.rgb *= mix(vec3(1.), vec3(1.02, .82, .77), step(.3, shade) * body * near * smoothstep(-.12, .1, b1));
float lies = smoothstep(-.02, .3, b1 * 1.5 + b2 * .45 + b3 * .1 - .02) * .85;
lies = max(lies, (1. - body) * near * .8 * smoothstep(-.3, .05, b1 + b2 * .5));
${glints("(vec2(b2, b3) * .2)", "(1. - lies) * body", 46, 0.34, lamps)}
diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb * vec3(2.6, 3.2, 4.1), vec3(.93, .95, 1.)) * (1. + b3 * .3), lies * smoothstep(.55, .75, wn.y));`;

/** Лёд катка: тёмный и гладкий, исчерчен коньками, местами припорошен; в нём отражаются фонари */
const ICE = `
float a1 = texture2D(tile, wp.xz / 2.9).b - .5, a2 = texture2D(tile, wp.zx / .37).b - .5, a3 = texture2D(tile, vec2(wp.x * .3 + wp.z * .9, wp.x * .9 - wp.z * .3) / vec2(3.1, .11)).b - .5, a4 = texture2D(tile, vec2(wp.x * .9 + wp.z * .2, wp.z * .9 - wp.x * .2) / vec2(2.7, .09)).b - .5;
float up2 = 1. - abs(normalize(cameraPosition - wp).y);
diffuseColor.rgb = mix(diffuseColor.rgb * vec3(.5, .62, .74), vec3(.3, .4, .56), up2 * up2 * .55);
diffuseColor.rgb += vec3(.5, .58, .66) * (smoothstep(.16, .3, a3) + smoothstep(.18, .32, a4)) * .16;
float dust = smoothstep(.1, .4, a1 + a2 * .5);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .7, .8), dust * .5);
${glints("(vec2(a2, a3) * .05)", "(1. - dust * .8)", 260, .7, RINK_LAMPS)}`;
/** Профнастил: гофра вдоль ската, на солнечной грани светлее; издали растворяется, чтобы не рябила */
const TIN = `
float tu = (wn.x > wn.z ? wp.z : wp.x) / .17, far = 1. - smoothstep(.18, .5, fwidth(tu));
float rib = sin(tu * 6.2832), lee = cos(tu * 6.2832);
diffuseColor.rgb *= 1. + far * (.24 * lee + .12 * smoothstep(.5, .95, rib) - .2 * smoothstep(.75, 1., -rib)) + (texture2D(tile, wp.xz / 1.3 + wp.y).b - .5) * .3;`;
/** Котелец: крупные блоки известняка, шершавые, со светлыми швами */
const STONE = `
float s1 = texture2D(tile, flatUv / .5).b - .5, s2 = texture2D(tile, flatUv / .13).b - .5, s3 = texture2D(tile, flatUv / 2.9).b - .5;
diffuseColor.rgb *= 1. + s1 * .3 + s2 * .3 + s3 * .3;
${tiled(0.49, 0.195, 0.014, 0.66, { shift: 0.5, tone: 0.26, gloss: 0 })}`;

/** Снег на хвое: лежит шапками на верхней стороне лап, у концов веток его меньше. Снизу ветка тёмная */
const FROST = `
vec3 fn = normalize(cross(dFdx(wp), dFdy(wp)));
float above = smoothstep(.0, .22, dot(normalize(cameraPosition - wp), fn * sign(fn.y + 1e-5)));
float cap = texture2D(tile, wp.xz / 1.7 + wp.y * .37).b + (texture2D(tile, wp.zx / .31).b - .5) * .4;
diffuseColor.rgb *= vec3(.4, .52, .56); // в сумерках хвоя холоднее и темнее, чем в зале
float held = smoothstep(.52, .66, cap) * smoothstep(.25, .6, abs(fn.y)) * above;
diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(dot(vColor.rgb, vec3(.34, .5, .16))), vColor.rgb, .45) * vec3(.9, .96, 1.06) * 1.1, held * .92);`;

/** Имена предметов начинаются с фактуры: PAINT_ground, TILE30_ground… (KIND в rooms_kit.py) */
function finish(m: THREE.MeshBasicMaterial, name: string, t: Tiles, x: Extra): boolean {
  const kind = /\b([A-Z0-9]+)_/.exec(name)?.[1];
  const plaster = (key: string, depth: number, cavity: number, size: [number, number]) => detail(m, key, t.plaster, reliefBody(size, depth, cavity, 0.03));
  if (kind === "PAINT") plaster("r-paint", 0.15, 0.06, [0.55, 1.5]);
  else if (kind === "BARK") plaster("r-bark", 0.42, 0.18, [0.3, 0.75]);
  else if (kind === "TILE30") detail(m, "r-tile30", x.marble, veins(1.7, 1.1) + tiled(0.3, 0.3, 0.004, 0.62));
  else if (kind === "WTILE") detail(m, "r-wtile", x.marble, veins(1.3, 0.9) + tiled(0.3, 0.2, 0.0035, 0.66));
  else if (kind === "TILE33") detail(m, "r-tile33", x.marble, veins(0.9, 1.6) + tiled(0.33, 0.33, 0.006, 0.55, { tone: 0.12 }));
  else if (kind === "TILE60") detail(m, "r-tile60", x.marble, veins(1.4, 1.2) + tiled(0.6, 0.3, 0.004, 0.6, { tone: 0.09 }));
  else if (kind === "METRO") detail(m, "r-metro", t.weave, tiled(0.2, 0.1, 0.004, 0.55, { shift: 0.5, gloss: 0.3 }));
  else if (kind === "MARBLE") detail(m, "r-marble", x.marble, veins(2.4, 1.6) + tiled(0.6, 0.6, 0.003, 0.6, { tone: 0.04, gloss: 0.4 }));
  else if (kind === "VEINED") detail(m, "r-veined", x.marble, veins(1.6, 2.6) + tiled(0.6, 0.6, 0.004, 0.6, { tone: 0.05, gloss: 0.3 }));
  else if (kind === "PAVE" && name.includes("garden")) detail(m, "r-square", t.weave, paved(SQUARE_LAMPS));
  else if (kind === "ICE") detail(m, "r-ice", t.weave, ICE);
  else if (kind === "PAVE") detail(m, name.includes("back") ? "r-pave-back" : "r-pave", t.weave, paved(name.includes("back") ? lampsOf("back") : YARD));
  else if (kind === "TIN") detail(m, "r-tin", t.weave, TIN);
  else if (kind === "STONE") detail(m, "r-stone", t.weave, STONE);
  else if (kind === "ROAD") detail(m, "r-road", t.weave, ROAD);
  else if (kind === "TROD") detail(m, "r-trod", t.weave, TROD);
  else if (kind === "BRICK") detail(m, "r-brick", x.brick, reliefBody([1.8, 1.8], 1.1, 0.75, 0.06));
  else if (kind === "LAMINATE") detail(m, "r-laminate", t.grain, planks(0.19, 1.28, 1.7));
  else if (kind === "BOARDS") detail(m, "r-boards", t.grain, planks(0.12, 3.2, 1.9));
  else if (kind === "PINE") detail(m, "r-pine", t.grain, PINE);
  else if (kind === "CARPET") detail(m, "r-carpet", t.weave, "diffuseColor.rgb *= 1. + (texture2D(tile, flatUv / .7).b - .5) * .9;");
  else if (kind === "FOLIAGE" && /yard|back|garden/.test(name)) {
    m.map = t.sprig;
    m.alphaTest = 0.4;
    detail(m, "r-frost", t.weave, FROST);
  } else if (kind === "SNOW") detail(m, "r-snow", t.weave, SNOW);
  else if (kind === "MIRROR") detail(m, "r-mirror", t.grain, "");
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
const pane = () => new THREE.MeshBasicMaterial({ color: 0xb7cbe0, side: THREE.DoubleSide, transparent: true, opacity: 0.12, forceSinglePass: true, depthWrite: false, toneMapped: false });

async function loadHouses(tiles: Tiles, x: Extra): Promise<HouseKit> {
  const root = await load("rooms_city");
  flatten(root, tiles, (m, name) => finish(m as THREE.MeshBasicMaterial, name, tiles, x) || !/FOLIAGE/.test(name));
  let glow: THREE.Material = new THREE.PointsMaterial();
  root.traverse((o) => void (o instanceof THREE.Points && o.name.startsWith("LIGHTS") && (glow = o.material as THREE.Material)));
  return splitKit(root, glow);
}

export type Dressing = { sample: THREE.Object3D; put(): void };

let extra: Promise<Extra> | null = null;
export const loadExtra = () =>
  (extra ??= Promise.all([loadTile("marble", true), loadTile("brick"), loadTile("rooms-art", true, true)]).then(
    ([marble, brick, art]) => {
      for (const t of [marble, brick]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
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
  /** дверь целиком: створка и притвор; tunnel — откосы на случай, когда комната двери спрятана */
  doors: { key: string; o: THREE.Object3D; tunnel: THREE.Object3D | null }[];
};

/** За сколько миллисекунд дверь распахивается */
const SWING = 620;
/** Калитки и дверца пульта: вокруг них нет косяков */
const OPEN_AIR = /^(yard\.(gate|wicket)|back\.gate|hall\.booth)$/;
/**
 * Притвор: планки за створкой закрывают щели у косяков. Иначе в закрытую дверь видно соседнюю комнату.
 * Оси — как у закрытой створки: x от петли, z — куда она не открывается.
 */
function stops(door: (typeof DOORS)[number], half: number, color: THREE.Color): THREE.BufferGeometry {
  const back = door.ajar > door.shut ? 1 : -1;
  const { w, h } = door;
  const bar = (x0: number, x1: number, y0: number, y1: number) => new THREE.BoxGeometry(x1 - x0, y1 - y0, 0.014).translate((x0 + x1) / 2, (y0 + y1) / 2, back * (half + 0.009));
  const pair = DOORS.some((d) => d !== door && d.key === door.key);
  const far = door.key === "entry.entry" ? 0.11 : 0.05; // у входной двери косяк дальше от створки
  return tinted([bar(-far, 0.022, 0, h + 0.06), bar(0.022, w + (pair ? 0.01 : 0.05), h - 0.016, h + 0.06), ...(pair ? [] : [bar(w - 0.022, w + 0.05, 0, h - 0.016)])], color);
}

function tinted(parts: THREE.BufferGeometry[], color: THREE.Color): THREE.BufferGeometry {
  const g = mergeGeometries(parts)!;
  const n = g.attributes.position.count;
  g.setAttribute("color", new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => color.toArray()[i % 3]), 3));
  g.deleteAttribute("uv");
  g.deleteAttribute("normal");
  return g;
}

/**
 * Откосы проёма между частями церкви. Свои откосы нарисованы в одной из комнат; когда она спрятана, вокруг закрытой двери зияла пустота.
 * Лежат в толще стены, от створки до соседней комнаты.
 */
function tunnel(door: (typeof DOORS)[number], color: THREE.Color): THREE.BufferGeometry | null {
  const other = LINKS.find((l) => l.door === door.key)?.parts.find((p) => p !== door.part);
  if (!other) return null;
  const [sin, cos] = [Math.sin(door.shut), Math.cos(door.shut)];
  /** сколько от створки до соседней комнаты в эту сторону; 0 — её там нет */
  const reach = (s: number) => {
    for (let q = 0; q < 0.7; q += 0.01) {
      const [x, z] = [door.at.x + sin * s * q, door.at.z + cos * s * q];
      const there = other === "hall" ? Math.abs(x) < HALL.width / 200 && Math.abs(z) < HALL.height / 200 : PLACES.some((r) => r.part === other && x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
      if (there) return q - 0.012;
    }
    return 0;
  };
  const [front, back] = [reach(1), reach(-1)];
  if (front + back < 0.04) return null;
  const twin = DOORS.find((d) => d !== door && d.key === door.key);
  const [x0, x1, y1] = [-0.045, twin ? door.w + 0.01 : door.w + 0.045, door.h + 0.05];
  const [z0, z1, mid] = [-back, front, (front - back) / 2];
  const side = (x: number) => new THREE.PlaneGeometry(z1 - z0, y1).rotateY(Math.PI / 2).translate(x, y1 / 2, mid);
  const flat = (y: number) => new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(Math.PI / 2).translate((x0 + x1) / 2, y, mid);
  const ring = (a: number, b: number, c: number, d: number) => new THREE.PlaneGeometry(b - a, d - c).translate((a + b) / 2, (c + d) / 2, 0);
  return tinted([side(x0), ...(twin ? [] : [side(x1), ring(x1, x1 + 0.3, 0, y1)]), flat(y1), flat(0.004), ring(x0 - 0.3, x0, 0, y1), ring(x0 - 0.3, x1 + (twin ? 0 : 0.3), y1, y1 + 0.3)], color);
}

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
  const leaves: { door: (typeof DOORS)[number]; pivot: THREE.Group; /** куда и откуда идёт створка, мс */ to: number; from: number; t: number; /** скорость, когда хлопают, рад/с */ v: number; /** уже стукнула о косяк */ rang: boolean }[] = [];
  const hits: Fittings["hits"] = [];
  const doors: Fittings["doors"] = [];
  for (const door of DOORS.filter((d) => d.part === part)) {
    const node = root.getObjectByName(`DOOR_${door.id}`);
    const mesh = node && make(node, "door", tiles.grain, GRAIN);
    if (!mesh) continue;
    const pivot = new THREE.Group();
    pivot.position.set(door.hinge.x, door.y, door.hinge.z);
    pivot.rotation.y = door.open ? door.ajar : door.shut;
    pivot.add(mesh);
    const whole = new THREE.Group();
    whole.add(pivot);
    root.add(whole);
    const fitted: Fittings["doors"][number] = { key: door.key, o: whole, tunnel: null };
    doors.push(fitted);
    const twin = DOORS.find((d) => d !== door && d.key === door.key);
    // створки двойной двери сходятся вплотную
    if (twin && !OPEN_AIR.test(door.key)) mesh.scale.x = (Math.hypot(twin.hinge.x - door.hinge.x, twin.hinge.z - door.hinge.z) / 2 - 0.0015) / door.w;
    const tint = mesh.geometry.attributes.color;
    if (!OPEN_AIR.test(door.key) && tint) {
      const color = new THREE.Color(0, 0, 0);
      for (let i = 0; i < tint.count; i++) color.add(new THREE.Color(tint.getX(i), tint.getY(i), tint.getZ(i)));
      color.multiplyScalar(0.85 / tint.count);
      const plain = lamp(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false }));
      const jamb = tunnel(door, color);
      if (jamb) fitted.tunnel = new THREE.Mesh(jamb, plain);
      for (const o of [new THREE.Mesh(stops(door, 0.03, color), plain), ...(fitted.tunnel ? [fitted.tunnel] : [])]) {
        o.position.copy(pivot.position);
        o.rotation.y = door.shut;
        whole.add(o);
      }
      if (fitted.tunnel) fitted.tunnel.visible = false;
    }
    // плакаты на двери в модели висят на своих местах — дальше они ходят вместе со створкой
    const hung = root.getObjectByName(`ART_door_${door.id}`);
    if (hung) {
      pivot.updateMatrixWorld(true);
      pivot.attach(hung);
    }
    leaves.push({ door, pivot, to: pivot.rotation.y, from: pivot.rotation.y, t: 0, v: 0, rang: false });
    hits.push({ key: door.key, mesh });
  }

  const sets = new Map<Loose, { set: THREE.InstancedMesh; i: number }>();
  const mine = LOOSE.filter((c) => c.part === part && c.kind !== "hall");
  const flip = new THREE.Matrix4().makeRotationY(Math.PI); // в модели стул смотрит в +z, в lib/walk.ts — в −z
  const at = new THREE.Matrix4();
  const put = (c: Loose) => {
    const s = sets.get(c)!;
    s.set.setMatrixAt(s.i, chairMatrix(at, c).multiply(flip));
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
      sets.set(c, { set, i });
      // в модели один стул каждого вида, а светло на их местах по-разному
      set.setColorAt(i, color.setRGB(light[i * 3] ?? 1, light[i * 3 + 1] ?? 1, light[i * 3 + 2] ?? 1, THREE.LinearSRGBColorSpace));
      put(c);
    });
    set.frustumCulled = false; // стулья разъезжаются, рамка устарела бы
    root.add(set);
  }

  return {
    hits,
    doors,
    step(ms, chairs) {
      let moving = false;
      for (const l of leaves) {
        const { door, pivot } = l;
        const to = door.open ? door.ajar : door.shut;
        door.now = pivot.rotation.y; // камера обходит створку там, где она сейчас
        const left = to - pivot.rotation.y;
        if (!left) continue;
        const knock = (kind: "slam" | "latch") => !door.open && ms < 1000 && knocks.push({ ...door.at, y: door.y + 1, kind });
        if (door.slam) {
          // толкнули с размаху: створка разгоняется до самого косяка и чуть отскакивает
          l.v += Math.sign(left) * 34 * (ms / 1000);
          const next = pivot.rotation.y + (l.v * ms) / 1000;
          if (Math.sign(to - next) === Math.sign(left) && Math.abs(to - next) > 0.004) pivot.rotation.y = next;
          else {
            pivot.rotation.y = to - Math.sign(left) * 0.045;
            Object.assign(l, { v: 0, rang: true, to: NaN });
            door.slam = false;
            knock("slam");
          }
          moving = true;
          continue;
        }
        l.v = 0;
        // створка трогается мягко, чтобы человек успел отойти, и мягко доходит до упора
        if (l.to !== to) Object.assign(l, { to, from: pivot.rotation.y, t: 0 });
        l.t += ms / (SWING * Math.max(0.45, Math.abs(to - l.from) / Math.abs(door.ajar - door.shut)));
        pivot.rotation.y = l.t >= 1 ? to : l.from + (to - l.from) * THREE.MathUtils.smoothstep(l.t, 0, 1);
        if (pivot.rotation.y !== to) moving = true;
        else {
          if (!l.rang) knock("latch");
          l.rang = false;
        }
      }
      for (const c of chairs) {
        const s = sets.get(c);
        if (!s) continue;
        put(c);
      }
      return moving;
    },
  };
}

/** null — модель построена по другому плану: ходить по ней нельзя */
/** Двор и стоянка велики, а смотрят всегда в одну сторону: крупные сетки режутся на клетки, и то, что за спиной, не рисуется. Вершины у клеток общие */
export function dice(mesh: THREE.Mesh, cell = 15, least = 5000): THREE.Mesh[] {
  const { geometry: g, matrixWorld } = mesh;
  if (!g.index || g.index.count < least * 3) return [mesh];
  const at = g.getAttribute("position");
  // каждая точка распаковывается один раз, а не для каждого треугольника: на телефоне это была заметная остановка
  const local = new Float32Array(at.count * 3);
  const near = new Int32Array(at.count);
  const p = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i).toArray(local, i * 3);
    p.applyMatrix4(matrixWorld);
    near[i] = Math.floor(p.x / cell) * 65536 + Math.floor(p.z / cell);
  }
  const cells = new Map<number, { index: number[]; box: THREE.Box3 }>();
  const order = g.index.array;
  for (let i = 0; i < order.length; i += 3) {
    const key = near[order[i]];
    let to = cells.get(key);
    if (!to) cells.set(key, (to = { index: [], box: new THREE.Box3() }));
    const { min, max } = to.box;
    for (let k = 0; k < 3; k++) {
      const v = order[i + k];
      to.index.push(v);
      const x = local[v * 3], y = local[v * 3 + 1], z = local[v * 3 + 2];
      if (x < min.x) min.x = x;
      if (y < min.y) min.y = y;
      if (z < min.z) min.z = z;
      if (x > max.x) max.x = x;
      if (y > max.y) max.y = y;
      if (z > max.z) max.z = z;
    }
  }
  const parts = [...cells.values()].map(({ index, box }) => {
    const piece = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(g.attributes)) piece.setAttribute(name, attribute);
    piece.setIndex(new THREE.BufferAttribute(at.count > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1));
    piece.boundingBox = box;
    piece.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const m = new THREE.Mesh(piece, mesh.material);
    m.name = mesh.name;
    m.renderOrder = mesh.renderOrder;
    mesh.updateMatrix();
    m.applyMatrix4(mesh.matrix);
    return m;
  });
  mesh.parent?.add(...parts);
  mesh.removeFromParent();
  return parts;
}

export async function loadPart(part: Exclude<Part, "hall" | "corridor">, tiles: Tiles): Promise<PartModel | null> {
  const [root, x, behind] = await Promise.all([load(`rooms_${part}`), loadExtra(), part === "ground" ? loadView("south") : null]);
  root.updateMatrixWorld(true);
  let hash = "";
  root.traverse((o) => void (hash ||= o.userData.plan ?? ""));
  if (hash !== PLANS[part].hash) return null;
  const screen = root.getObjectByName("SCREEN_pc") as THREE.Mesh | undefined;
  // машины в модели двора больше не нужны: ездящие берутся из cars.glb
  for (const name of ["CAR_a", "CAR_b"]) root.getObjectByName(name)?.removeFromParent();
  for (const m of flatten(root, tiles, (m, name) => finish(m as THREE.MeshBasicMaterial, name, tiles, x) || !/FOLIAGE/.test(name))) roomLit(m, part);
  if (outdoors(part)) {
    const big: THREE.Mesh[] = [];
    root.traverse((o) => void (o instanceof THREE.Mesh && !/^(DOOR|CAR)/.test(o.name) && big.push(o)));
    for (const m of big) {
      if (dice(m).length > 1) await new Promise((next) => setTimeout(next)); // между крупными сетками проходит кадр
    }
  }
  for (const o of [...root.children]) if (o.name.startsWith("PANES")) o.traverse((c) => c instanceof THREE.Mesh && (c.material = pane()));
  // после flatten: материалы створок и стульев свои, общий разбор их не трогает
  const fit = createFittings(part, root, tiles, (m) => roomLit(m, part));
  if (behind) root.add(backWindows(behind));
  // дома для города: без них город просто остаётся из коробок
  const houses = part === "yard" ? await loadHouses(tiles, x).catch(() => null) : null;
  const cars = part === "yard" ? await loadCars().catch(() => null) : null;
  // припаркованные машины: места из плана, сами модели — из cars.glb
  const autos = PLANS[part].autos;
  if (autos?.length) {
    const kit = cars ?? (await loadCars().catch(() => null));
    for (const a of kit ? autos : []) {
      const car = buildCar(kit!, a.kind as CarKind, a.color);
      car.position.set(a.x, a.y, a.z);
      car.rotation.y = a.yaw;
      root.add(car);
    }
  }
  return { part, root, fit, screen: screen ?? null, cars, houses };
}

/** Картинки и камень в главном зале: их фактуры приходят вместе с остальными помещениями. Сначала sample готовят к показу, потом put ставит на место */
export function dressHall(root: THREE.Object3D, tiles: Tiles, x: Extra, lamp: (m: THREE.MeshBasicMaterial) => THREE.MeshBasicMaterial): Dressing {
  const sample = new THREE.Group();
  const puts: (() => void)[] = [];
  for (const o of root.children)
    if (/^(ART|VEINED|CARPET)_/.test(o.name))
      o.traverse((c) => {
        if (!(c instanceof THREE.Mesh)) return;
        const old = c.material as THREE.MeshBasicMaterial;
        const m = new THREE.MeshBasicMaterial({ map: old.map, vertexColors: old.vertexColors, side: old.side, toneMapped: false });
        finish(m, o.name, tiles, x);
        const fresh = lamp(m);
        sample.add(new THREE.Mesh(c.geometry, fresh));
        puts.push(() => {
          old.dispose();
          c.material = fresh;
          o.visible = true;
        });
      });
  return { sample, put: () => puts.forEach((f) => f()) };
}
