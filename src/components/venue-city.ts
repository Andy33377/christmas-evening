import { ARM, createCurbs, createLampPosts, createTrafficLights } from "./city-street";
import { held, junctions, stopsOn } from "@/lib/traffic";
import { loadTile } from "./venue-model";
import * as THREE from "three";
import { CITY, HOUSES, ROADS } from "@/lib/city";
import { addPosts } from "@/lib/walk";
import { citySigns, createSigns } from "./city-signs";
import type { CarKit } from "./cars";
import { carAt, createCars, createNearHouses, ringRoad, type HouseKit, type Lane } from "./city-houses";
import { glowTexture, twinkle } from "./venue-model";

/**
 * Город вокруг церкви по настоящей карте (src/lib/city.ts): дома на своих местах, улицы, фонари, деревья и машины.
 * Всё считают шейдеры, картинок качать не нужно: девять вызовов отрисовки на весь город.
 */
const GROUND = -0.5;
/** Цвет дымки у горизонта: такой же, как низ неба */
const HAZE = `vec3 hazed(vec3 c, vec3 p) {
  vec3 to = p - cameraPosition;
  float west = smoothstep(.1, 1., -normalize(to).x);
  return mix(c, vec3(.12, .09, .21) + vec3(.14, .06, .04) * west, 1. - exp(-max(length(to) - 45., 0.) * .0068));
}`;
const HASH = `float hash(vec2 p) { p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 57.31); }`;

function random(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

const instanced = (base: THREE.BufferGeometry, data: Record<string, [number[], number]>) => {
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  for (const [k, a] of Object.entries(base.attributes)) g.setAttribute(k, a);
  for (const [k, [list, n]] of Object.entries(data)) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(list), n));
  return g;
};
const shown = <T extends THREE.Object3D>(o: T, order = 0) => {
  o.frustumCulled = false; // город стоит кругом, что-нибудь из него в кадре всегда
  o.renderOrder = order;
  return o;
};

/** Точка не в модели двора и сада: там всё своё */
const outside = (x: number, z: number, gap = 0) => x < CITY.model.x0 - gap || x > CITY.model.x1 + gap || z < CITY.model.z0 - gap || z > CITY.model.z1 + gap;
/** Точки вдоль улиц через step метров: место и направление */
function along(step: number, wide: number, q: () => number): { x: number; z: number; dx: number; dz: number; w: number }[] {
  const out: { x: number; z: number; dx: number; dz: number; w: number }[] = [];
  for (const r of ROADS) {
    if (r.w < wide) continue;
    let rest = step * q();
    for (let i = 1; i < r.pts.length; i++) {
      const [[ax, az], [bx, bz]] = [r.pts[i - 1], r.pts[i]];
      const len = Math.hypot(bx - ax, bz - az);
      while (rest < len) {
        const [dx, dz] = [(bx - ax) / len, (bz - az) / len];
        out.push({ x: ax + dx * rest, z: az + dz * rest, dx, dz, w: r.w });
        rest += step;
      }
      rest -= len;
    }
  }
  return out;
}

/** Фактура из фотосканов: пока картинка грузится, ровный серый — он ничего не меняет */
function grainOf(name: "asphalt" | "snow" | "roof" | "brick") {
  const flat = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  flat.needsUpdate = true;
  const uniform: { value: THREE.Texture } = { value: flat };
  loadTile(name).then(
    (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      uniform.value = t;
    },
    () => {}, // без сети город останется гладким
  );
  return uniform;
}

/** Снег до горизонта */
function createGround(): THREE.Mesh {
  const m = new THREE.ShaderMaterial({
    toneMapped: false,
    uniforms: { flakes: grainOf("snow") },
    vertexShader: "varying vec3 wp; void main() { wp = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.); }",
    fragmentShader: `varying vec3 wp;
uniform sampler2D flakes;
${HAZE}
void main() {
  float soft = sin(wp.x * .21 + sin(wp.z * .13) * 2.) * sin(wp.z * .17 + wp.x * .05);
  // комки и следы ветра: две крупности, чтобы не было видно повтора
  float grain = texture2D(flakes, wp.xz / 3.7).r * .65 + texture2D(flakes, wp.zx / 19.).r * .35;
  gl_FragColor = vec4(hazed(vec3(.18, .21, .34) * (1. + soft * .07) * (.1 + 1.8 * grain), wp), 1.);
  #include <colorspace_fragment>
}`,
  });
  // мелкими кусками и с дырой под двором: огромный треугольник под самыми ногами теряет точность и ложится поверх плитки
  const mesh = new THREE.Mesh(new THREE.RingGeometry(5, CITY.reach + 500, 64, 48).rotateX(-Math.PI / 2), m);
  mesh.position.set(-10, GROUND - 0.12, 0);
  return shown(mesh);
}

/** Накатанные улицы: полосы по линиям карты */
function createRoads(): THREE.Mesh {
  const [pos, off]: number[][] = [[], []];
  const index: number[] = [];
  ROADS.forEach((r, k) => {
    const half = r.w / 2 + 0.6;
    for (let i = 1; i < r.pts.length; i++) {
      const [[ax, az], [bx, bz]] = [r.pts[i - 1], r.pts[i]];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.1) continue;
      const [dx, dz] = [(bx - ax) / len, (bz - az) / len];
      // куски по четыре метра: под двором дорогу рисует модель
      const n = Math.ceil(len / 4);
      for (let j = 0; j < n; j++) {
        const [s0, s1] = [(len * j) / n - (j ? 0 : half * 0.5), (len * (j + 1)) / n + (j < n - 1 ? 0 : half * 0.5)];
        const [mx, mz] = [ax + (dx * (s0 + s1)) / 2, az + (dz * (s0 + s1)) / 2];
        if (!outside(mx, mz)) continue;
        const at = pos.length / 3;
        for (const [s, side] of [[s0, -1], [s0, 1], [s1, -1], [s1, 1]]) {
          pos.push(ax + dx * s - dz * half * side, GROUND - 0.02 + (k % 5) * 0.006, az + dz * s + dx * half * side);
          off.push(side * half, half - 0.6, s);
        }
        index.push(at, at + 1, at + 2, at + 2, at + 1, at + 3);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("off", new THREE.Float32BufferAttribute(off, 3));
  g.setIndex(index);
  const m = new THREE.ShaderMaterial({
    toneMapped: false,
    side: THREE.DoubleSide,
    uniforms: { gravel: grainOf("asphalt"), flakes: grainOf("snow") },
    vertexShader: "attribute vec3 off; varying vec3 wp, at; void main() { at = off; wp = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }",
    fragmentShader: `varying vec3 wp, at;
uniform sampler2D gravel, flakes;
${HAZE}
void main() {
  float asphalt = smoothstep(at.y + .5, at.y - .3, abs(at.x));
  // две накатанные колеи на каждой полосе, между ними снег
  float rut = .6 + .4 * smoothstep(.25, .85, abs(sin(at.x * 1.75)));
  float stone = texture2D(gravel, wp.xz / 2.6).r, flake = texture2D(flakes, wp.xz / 3.7).r;
  vec3 c = mix(vec3(.17, .19, .33), vec3(.055, .06, .11), asphalt * rut * .92);
  // в колеях зерно асфальта, между ними и по краям комки снега
  c *= mix(.1 + 1.8 * flake, -.3 + 2.6 * stone, asphalt * rut);
  // осевая на широких улицах
  c = mix(c, vec3(.45, .46, .52), step(3., at.y) * step(abs(at.x), .07) * step(fract(at.z / 6.), .5) * .7);
  c = mix(c, vec3(.4, .42, .5), step(3., at.y) * step(abs(abs(at.x) - at.y + .35), .06) * .6 * flake);
  // мокрый асфальт: под острым углом в нём видно небо
  float graze = pow(1. - abs(normalize(cameraPosition - wp).y), 5.);
  c = mix(c, vec3(.22, .16, .38), graze * asphalt * (.95 - .6 * stone));
  gl_FragColor = vec4(hazed(c, wp), 1.);
  #include <colorspace_fragment>
}`,
  });
  return shown(new THREE.Mesh(g, m));
}

/** Коробки: дома, надстройки на крышах, столбы и вышка. look: этажей (0 — без окон), зерно, оттенок */
function createBlocks(posts: { x: number; z: number }[], mine: number[][]): THREE.Mesh {
  const [at, size, look, turn]: number[][] = [[], [], [], []];
  const add = (x: number, y: number, z: number, w: number, h: number, d: number, a: number, floors: number, seed: number, tint: number) => {
    at.push(x, y, z);
    size.push(w, h, d);
    look.push(floors, seed, tint);
    turn.push(Math.cos(a), Math.sin(a));
  };
  const q = random(77);
  HOUSES.forEach((b, i) => {
    mine.push([at.length / 3]);
    add(b.x, GROUND, b.z, b.w, b.floors * 2.8 + 0.3, b.d, b.a, b.floors, (i % 200) + 1, q());
    // печная труба у частного дома
    if (b.floors < 3 && b.w > 5) {
      mine[i].push(at.length / 3);
      add(b.x + Math.cos(b.a) * b.w * 0.22, GROUND + b.floors * 2.8 + 0.5, b.z + Math.sin(b.a) * b.w * 0.22, 0.45, 1.9, 0.45, b.a, 0, i, 0.4);
    }
  });
  for (const p of posts) add(p.x, GROUND, p.z, 0.16, 7.2, 0.16, 0, 0, 1, 0);
  const g = instanced(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), { at: [at, 3], size: [size, 3], look: [look, 3], turn: [turn, 2] });
  const m = new THREE.ShaderMaterial({
    toneMapped: false,
    uniforms: { bricks: grainOf("brick"), flakes: grainOf("snow") },
    vertexShader: `attribute vec3 at, size, look; attribute vec2 turn;
varying vec3 wp, n; varying vec2 face; varying float wide; flat varying vec3 kind;
vec3 spun(vec3 v) { return vec3(v.x * turn.x - v.z * turn.y, v.y, v.x * turn.y + v.z * turn.x); }
void main() {
  vec3 p = position * size;
  wp = spun(p) + at;
  n = spun(normal);
  kind = look;
  wide = abs(normal.x) > .5 ? size.z : size.x;
  face = vec2((abs(normal.x) > .5 ? p.z : p.x) + wide * .5, p.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.);
}`,
    fragmentShader: `varying vec3 wp, n; varying vec2 face; varying float wide; flat varying vec3 kind;
uniform sampler2D bricks, flakes;
${HAZE}
${HASH}
// прямоугольник с краем толщиной в точку экрана: вдали окна не рябят
float box(vec2 p, vec2 c, vec2 h, vec2 w) { vec2 d = smoothstep(h + w, h - w, abs(p - c)); return d.x * d.y; }
void main() {
  float floors = kind.x, seed = kind.y, tint = kind.z;
  vec3 wall = mix(mix(vec3(.60, .57, .54), vec3(.66, .58, .47), step(.33, tint)), vec3(.52, .56, .60), step(.66, tint));
  // вечер: с запада ещё тёплый свет, с остальных сторон синева, внизу фонари
  vec3 sky = mix(vec3(.17, .195, .275), vec3(.34, .255, .235), max(-n.x, 0.));
  // кирпич или штукатурка под краской
  vec3 c = wall * sky * (.35 + 1.3 * texture2D(bricks, face / 2.4).r);
  if (n.y > .5) c = vec3(.30, .35, .47) * (.2 + 1.6 * texture2D(flakes, wp.xz / 3.7).r);
  else if (floors > .5) {
    float storey = 2.8, base = floors > 2.5 ? 1.0 : .1;
    float cols = max(1., floor(wide / 3.1)), cell = wide / cols;
    vec2 id = vec2(floor(face.x / cell), floor((face.y - base) / storey));
    vec2 p = vec2(mod(face.x, cell) - cell * .5, mod(face.y - base, storey));
    vec2 w = max(fwidth(face), vec2(.001)) * .7;
    bool end = floors > 2.5 && wide < 14.;
    bool inside = id.y > -.5 && id.y < floors - .5;
    // швы панелей и цоколь
    float seam = max(smoothstep(.05 + w.x, .05, cell * .5 - abs(p.x)), smoothstep(.05 + w.y, .05, min(p.y, storey - p.y)));
    if (floors > 2.5) c *= 1. - .22 * seam;
    c *= .93 + .1 * hash(id + seed * 7.);
    c = mix(c, c * .62, step(face.y, base) * step(2.5, floors));
    if (inside) {
      float col = mod(id.x + floor(seed), 4.);
      bool stairs = floors > 2.5 && !end && col < .5, balcony = floors > 2.5 && !end && col > 1.5 && col < 2.5;
      float h = hash(id * 1.7 + seed * 13.1), h2 = hash(id.yx * 2.3 + seed * 5.7);
      if (!end || mod(id.x, 2.) > .5) {
        vec2 mid = stairs ? vec2(0., 2.3) : vec2(0., 1.55), half_ = stairs ? vec2(.55, .42) : balcony ? vec2(1.05, .72) : vec2(.78, .72);
        float glass = box(p, mid, half_, w), rim = box(p, mid, half_ + .09, w);
        vec3 dark = mix(vec3(.03, .045, .08), vec3(.10, .12, .18), smoothstep(-.7, .7, p.y - mid.y));
        vec3 warm = mix(vec3(1., .47, .13), vec3(1., .68, .33), h2);
        if (h2 > .9) warm = vec3(.38, .55, .95); // телевизор
        else if (h2 > .82) warm = vec3(.95, .30, .16); // цветная занавеска
        float curtain = .72 + .28 * smoothstep(.1, .6, abs(p.x) / half_.x) * step(.4, h2) + .12 * sin(p.x * 21.) * step(h2, .5);
        vec3 lamp = warm * curtain * (.72 + .3 * smoothstep(-.8, .7, p.y - mid.y));
        float on = stairs ? 1. : step(h, floors < 2.5 ? .78 : .62);
        if (stairs) lamp = vec3(.80, .55, .24) * .75;
        float mullion = max(box(p, mid, vec2(.035, half_.y), w), box(p, mid + vec2(0., .3), vec2(half_.x, .025), w)) * (stairs ? 0. : 1.);
        c = mix(c, vec3(.27, .29, .36), rim * .7);
        c = mix(c, mix(dark, lamp, on), glass);
        c = mix(c, vec3(.36, .28, .2) * mix(.5, 1.3, on), glass * mullion * .8);
        // свет из окна ложится на стену рядом
        c += warm * on * .05 * exp(-length((p - mid) / half_) * 1.3);
        if (balcony) {
          float rail = box(p, vec2(0., .52), vec2(1.3, .5), w);
          c = mix(c, mix(vec3(.22, .21, .24), vec3(.15, .19, .27), step(.5, h2)) * (.8 + .4 * on), rail);
          c = mix(c, vec3(.40, .45, .58), box(p, vec2(0., 1.05), vec2(1.32, .05), w));
        }
        if (id.y < .5 && stairs) c = mix(c, vec3(.95, .60, .22), box(p, vec2(0., .8), vec2(.6, .8), w)); // подъезд
      }
    }
    c += vec3(.55, .29, .10) * exp(-face.y * .24) * wall;
  } else c = mix(vec3(.05, .055, .075), wall * sky * .8, step(.2, tint));
  gl_FragColor = vec4(hazed(c, wp), 1.);
  #include <colorspace_fragment>
}`,
  });
  return shown(new THREE.Mesh(g, m));
}

/** Заснеженные скатные крыши невысоких домов и плоские — многоэтажек */
function createRoofs(): THREE.Mesh {
  const base = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1, false).rotateY(Math.PI / 4).translate(0, 0.5, 0).toNonIndexed();
  base.computeVertexNormals();
  const g = instanced(base, {
    at: [HOUSES.flatMap((b) => [b.x, GROUND + b.floors * 2.8 + 0.25, b.z]), 3],
    size: [HOUSES.flatMap((b, i) => (b.floors < 3 ? [b.w + 0.9, 1.4 + ((i * 7) % 5) * 0.3, b.d + 0.9] : [b.w + 0.3, 0.45, b.d + 0.3])), 3],
    turn: [HOUSES.flatMap((b) => [Math.cos(b.a), Math.sin(b.a)]), 2],
  });
  const m = new THREE.ShaderMaterial({
    toneMapped: false,
    uniforms: { tiles: grainOf("roof"), flakes: grainOf("snow") },
    vertexShader: `attribute vec3 at, size; attribute vec2 turn; varying vec3 wp, n; varying float h; flat varying float kind;
vec3 spun(vec3 v) { return vec3(v.x * turn.x - v.z * turn.y, v.y, v.x * turn.y + v.z * turn.x); }
void main() { kind = fract(at.x * .37 + at.z * .713); h = position.y; n = normalize(spun(normal / size)); wp = spun(position * size) + at; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.); }`,
    fragmentShader: `varying vec3 wp, n; varying float h; flat varying float kind;
uniform sampler2D tiles, flakes;
${HAZE}
void main() {
  vec3 c = mix(vec3(.28, .33, .46), vec3(.50, .42, .44), max(-n.x, 0.)) * (.86 + .2 * n.y);
  // шифер, красный или зелёный профлист: снег местами сполз
  vec3 tile = kind < .4 ? vec3(.11, .115, .13) : kind < .75 ? vec3(.16, .055, .05) : vec3(.05, .09, .075);
  float slid = .06 + .3 * fract(kind * 7.) + .07 * sin(wp.x * 1.1 + wp.z * 1.7) + .03 * sin(wp.x * 3. + wp.z * 2.);
  // скат разворачиваем по той стороне, куда он смотрит
  vec2 uv = vec2(abs(n.x) > abs(n.z) ? wp.z : wp.x, wp.y * 2.) / 2.2;
  c *= .3 + 1.4 * texture2D(flakes, wp.xz / 3.7).r;
  c = mix(tile * (.8 + .5 * max(-n.x, 0.)) * (.1 + 1.8 * texture2D(tiles, uv).r), c, smoothstep(slid, slid + .05, h));
  gl_FragColor = vec4(hazed(c, wp), 1.);
  #include <colorspace_fragment>
}`,
  });
  return shown(new THREE.Mesh(g, m));
}

const KINDS = 4;
/** Четыре дерева на одной картинке: три голых со снегом на ветках и ель */
function treeTexture(): THREE.CanvasTexture {
  const S = 256;
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [S * KINDS, S];
  const x = canvas.getContext("2d")!;
  x.lineCap = "round";
  for (let k = 0; k < 3; k++) {
    const q = random(91 + k * 17);
    const limb = (px: number, py: number, a: number, len: number, w: number, deep: number) => {
      const bend = a + (q() - 0.5) * 0.3;
      const [ex, ey] = [px + Math.sin(bend) * len, py - Math.cos(bend) * len];
      x.strokeStyle = "rgb(52,46,52)";
      x.lineWidth = w;
      x.beginPath();
      x.moveTo(px, py);
      x.lineTo(ex, ey);
      x.stroke();
      if (Math.abs(bend) > 0.35 && w > 0.9) {
        x.strokeStyle = "rgba(205,214,235,.85)";
        x.lineWidth = w * 0.45;
        x.beginPath();
        x.moveTo(px, py - w * 0.4);
        x.lineTo(ex, ey - w * 0.4);
        x.stroke();
      }
      if (!deep) return;
      const n = deep > 4 ? 3 : 2 + (q() > 0.55 ? 1 : 0);
      for (let i = 0; i < n; i++) limb(ex, ey, a * 0.8 + ((i + 0.5) / n - 0.5) * (1.25 + q() * 0.5), len * (0.68 + q() * 0.16), Math.max(0.75, w * 0.62), deep - 1);
    };
    x.save();
    x.beginPath();
    x.rect(S * k, 0, S, S);
    x.clip();
    limb(S * (k + 0.5), S, 0, S * (0.2 + k * 0.025), 9, 6);
    x.restore();
  }
  const q = random(5);
  for (let i = 0; i < 26; i++) {
    const t = i / 26;
    const [cx, y, r] = [S * 3.5, S * (0.97 - 0.92 * t), S * 0.27 * (1 - t) + 3];
    for (let j = 0; j < 22; j++) {
      const u = (q() - 0.5) * 2;
      const snow = q() > 0.72;
      x.strokeStyle = snow ? "rgb(188,200,224)" : `rgb(${26 + q() * 20},${44 + q() * 24},${42 + q() * 18})`;
      x.lineWidth = snow ? 2 : 4;
      x.beginPath();
      x.moveTo(cx + u * r * 0.4, y - 4);
      x.lineTo(cx + u * r, y + 8 + q() * 7);
      x.stroke();
    }
  }
  const t = new THREE.CanvasTexture(canvas);
  t.anisotropy = 4;
  return t;
}

function createTrees(): THREE.Mesh {
  const trunks: { x: number; z: number }[] = [];
  const q = random(2026);
  const [at, look]: number[][] = [[], []];
  const taken = new Set<number>();
  const key = (x: number, z: number) => Math.round(x / 6) * 10000 + Math.round(z / 6);
  for (const b of HOUSES)
    for (let x = -b.w / 2; x <= b.w / 2; x += 4) for (let z = -b.d / 2; z <= b.d / 2; z += 4) taken.add(key(b.x + x * Math.cos(b.a) - z * Math.sin(b.a), b.z + x * Math.sin(b.a) + z * Math.cos(b.a)));
  const plant = (x: number, z: number, h: number) => {
    if (!outside(x, z, 1) || taken.has(key(x, z))) return;
    at.push(x, GROUND - 0.1, z);
    trunks.push({ x, z });
    look.push(h, Math.floor(q() * (q() > 0.4 ? 3 : 4)), q());
  };
  // вдоль улиц и во дворах за домами
  for (const p of along(11, 5, q)) {
    const off = (q() > 0.5 ? 1 : -1) * (p.w / 2 + 1.6 + q());
    plant(p.x - p.dz * off, p.z + p.dx * off, 5 + q() * 4);
  }
  for (const b of HOUSES) if (q() > 0.55) plant(b.x + (q() - 0.5) * 26, b.z + (q() - 0.5) * 26, 4 + q() * 4);
  addPosts(trunks, 0.18);
  const g = instanced(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), { at: [at, 3], look: [look, 3] });
  const m = new THREE.ShaderMaterial({
    uniforms: { map: { value: treeTexture() } },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
    vertexShader: `attribute vec3 at, look; varying vec3 wp; varying vec2 pic; varying float up;
void main() {
  // карточка поворачивается к глазам только вокруг своей оси
  vec2 to = normalize(cameraPosition.xz - at.xz);
  wp = at + vec3(-to.y, 0., to.x) * position.x * look.x * (look.z > .5 ? 1. : -1.) + vec3(0., position.y * look.x, 0.);
  pic = vec2((uv.x * .98 + .01 + look.y) / ${KINDS}., uv.y);
  up = uv.y * look.x;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.);
}`,
    fragmentShader: `uniform sampler2D map; varying vec3 wp; varying vec2 pic; varying float up;
${HAZE}
void main() {
  vec4 t = texture2D(map, pic);
  float a = min(1., t.a * 1.5);
  if (a < .03) discard;
  vec3 c = pow(t.rgb / max(t.a, .3) * min(1., t.a / .3), vec3(1.6)) * .8 + vec3(.26, .13, .045) * exp(-up * .3);
  gl_FragColor = vec4(hazed(c, wp), a);
  #include <colorspace_fragment>
}`,
  });
  return shown(new THREE.Mesh(g, m), 1);
}

/** Фонари вдоль улиц: ореол, пятно света на снегу и огни вышки */
function createGlow(lamps: number[][]): THREE.Object3D[] {
  const halo = shown(
    new THREE.Points(
      new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(lamps.flatMap(([x, z, ax, az]) => [x + ax * ARM, GROUND + 7.2, z + az * ARM]), 3)),
      new THREE.PointsMaterial({ map: glowTexture(), size: 4.6, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffc27a, toneMapped: false }),
    ),
    2,
  );
  const pools = shown(
    new THREE.Mesh(
      instanced(new THREE.PlaneGeometry(17, 17).rotateX(-Math.PI / 2), { at: [lamps.flatMap(([x, z, ax, az]) => [x + ax * ARM, GROUND + 0.03, z + az * ARM]), 3] }),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.AdditiveBlending,
        vertexShader: "attribute vec3 at; varying vec2 q; void main() { q = uv * 2. - 1.; gl_Position = projectionMatrix * viewMatrix * vec4(position + at, 1.); }",
        fragmentShader: `varying vec2 q;
void main() {
  float r = dot(q, q);
  gl_FragColor = vec4(vec3(1., .66, .34) * .42 * pow(max(0., 1. - r), 2.), 1.);
  #include <colorspace_fragment>
}`,
      }),
    ),
    1,
  );
  return [halo, pools];
}

/** Машины на дальних улицах: видны только фары и красные огни */
/** Свет фар и стоп-сигналы: едут там же, где машины */
function createTraffic(lanes: Lane[]): THREE.Points {
  const q = random(12);
  for (const r of ROADS) {
    if (r.w < 6) continue;
    const length = r.pts.reduce((n, p, i) => n + (i ? Math.hypot(p[0] - r.pts[i - 1][0], p[1] - r.pts[i - 1][1]) : 0), 0);
    // только улицы целиком за пределами двора: внутри него свои машины
    if (length < 120 || q() > 0.6 || !r.pts.every(([x, z]) => outside(x, z))) continue;
    lanes.push(ringRoad(r.pts as [number, number][], q(), 7 + q() * 5));
  }
  const [at, way] = [new Float32Array(lanes.length * 6), new Float32Array(lanes.length * 4)];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(at, 3));
  g.setAttribute("way", new THREE.BufferAttribute(way, 2));
  const m = new THREE.ShaderMaterial({
    uniforms: { map: { value: glowTexture() } },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec2 way; varying vec3 tone;
void main() {
  vec3 go = vec3(way.x, 0., way.y);
  float front = dot(normalize(cameraPosition - position), go);
  vec3 p = position + go * (front > 0. ? 2.45 : -2.45);
  tone = mix(vec3(.9, .07, .04), vec3(1., .9, .7) * 1.2, smoothstep(-.1, .1, front)) * smoothstep(0., .25, abs(front) + .08);
  vec4 m = viewMatrix * vec4(p, 1.);
  gl_PointSize = clamp(projectionMatrix[1][1] * 520. / max(-m.z, 1.), 2., 40.);
  gl_Position = projectionMatrix * m;
}`,
    fragmentShader: `uniform sampler2D map; varying vec3 tone;
void main() {
  gl_FragColor = vec4(tone * texture2D(map, gl_PointCoord).a, 1.);
  #include <colorspace_fragment>
}`,
  });
  const points = shown(new THREE.Points(g, m), 2);
  const move = (time: number) => {
    lanes.forEach((l, i) => {
      const c = carAt(l, time);
      const [fx, fz] = [Math.cos(c.yaw), -Math.sin(c.yaw)];
      [-0.6, 0.6].forEach((side, k) => {
        at.set([c.x - fz * side, GROUND + 0.7, c.z + fx * side], (i * 2 + k) * 3);
        way.set([fx, fz], (i * 2 + k) * 2);
      });
    });
    g.attributes.position.needsUpdate = g.attributes.way.needsUpdate = true;
  };
  move(0);
  points.userData.move = move;
  return points;
}

/** Где стоят фонари дальних улиц */
export function cityLamps(): number[][] {
  return along(34, 6, random(9)).flatMap((p, i) => {
    const off = (i % 2 ? 1 : -1) * (p.w / 2 + 0.8);
    const [x, z] = [p.x - p.dz * off, p.z + p.dx * off];
    return outside(x, z, 2) ? [[x, z, p.dz * Math.sign(off), -p.dx * Math.sign(off)]] : [];
  });
}

export function createCity(kit: HouseKit | null = null, models: CarKit | null = null): THREE.Group {
  const lamps = cityLamps();
  const mine: number[][] = [];
  const blocks = createBlocks([], mine);
  const roofs = createRoofs();
  const lanes: Lane[] = [];
  const traffic = createTraffic(lanes);
  const group = new THREE.Group();
  group.add(createGround(), createRoads(), blocks, roofs, createTrees(), ...createGlow(lamps), traffic, createSigns(citySigns()));
  const cars = models && createCars(models, lanes);
  if (cars) group.add(cars.group);
  const crossings = junctions(ROADS, (x, z) => outside(x, z, 14) && Math.hypot(x, z) < CITY.reach);
  for (const l of lanes) l.stops = stopsOn(l.pts, l.len, crossings);
  const signals = createTrafficLights(crossings, HAZE);
  group.add(createCurbs(ROADS, (x, z) => outside(x, z, 1), HAZE), createLampPosts(lamps, HAZE), signals.group);
  addPosts(lamps.filter(([x, z]) => outside(x, z, 1)).map(([x, z]) => ({ x, z })), 0.14);
  addPosts(signals.posts.filter((p) => outside(p.x, p.z, 1)), 0.12);
  let before = twinkle.value;
  traffic.onBeforeRender = (_, __, camera) => {
    const now = twinkle.value;
    const dt = Math.max(0, Math.min(0.1, now - before));
    before = now;
    signals.update(now);
    for (const l of lanes) l.phase += held(l, now, dt);
    traffic.userData.move(twinkle.value);
    cars?.update(twinkle.value, camera.position.x, camera.position.z);
  };
  if (kit) {
    // вместо коробок рядом встают настоящие дома: у коробки и крыши на это время нулевой размер
    const [walls, tops] = [blocks, roofs].map((m) => m.geometry.getAttribute("size") as THREE.InstancedBufferAttribute);
    const was = [Float32Array.from(walls.array), Float32Array.from(tops.array)];
    const near = createNearHouses(kit, (house, gone) => {
      for (const [a, source, list] of [[walls, was[0], mine[house]], [tops, was[1], [house]]] as const)
        for (const i of list) {
          for (let c = 0; c < 3; c++) a.array[i * 3 + c] = gone ? 0 : source[i * 3 + c];
          a.needsUpdate = true;
        }
    });
    group.add(near.group);
    blocks.onBeforeRender = (_, __, camera) => near.update(camera.position.x, camera.position.z);
  }
  return group;
}
