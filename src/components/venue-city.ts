import * as THREE from "three";
import { glowTexture, twinkle } from "./venue-model";

/**
 * Город вокруг церкви: частные дома с заборами и садами, как на фото, а за ними, вдали, многоэтажки; улицы с фонарями и машинами.
 * Это фон, а не настоящая карта района. Всё считают шейдеры, качать ничего не нужно: девять вызовов отрисовки на весь город.
 * Модель двора занимает x −62…42 и z −58…56, город начинается за ней.
 */
const GROUND = -0.5;
/** Цвет дымки у горизонта: такой же, как низ неба */
const HAZE = `vec3 hazed(vec3 c, vec3 p) {
  vec3 to = p - cameraPosition;
  float west = smoothstep(.1, 1., -normalize(to).x);
  return mix(c, vec3(.27, .26, .37) + vec3(.22, .12, .04) * west, 1. - exp(-max(length(to) - 38., 0.) * .0042));
}`;
const HASH = `float hash(vec2 p) { p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 57.31); }`;

/** Середина x, z, размеры вдоль x и z, этажей */
type Block = [x: number, z: number, w: number, d: number, floors: number];
const BLOCKS: Block[] = [
  [-150, -128, 56, 12, 5], [-82, -132, 60, 12, 9], [-6, -130, 15, 15, 12], [52, -134, 60, 12, 9], // север
  [-142, -44, 12, 60, 9], [-146, 36, 12, 56, 9], // запад
  [124, -30, 12, 60, 9], [128, 52, 12, 52, 12], // восток
  [-52, 128, 60, 12, 5], [30, 134, 50, 12, 9], // юг, за садом
];
type House = [x: number, z: number, w: number, d: number];
/** Ряд домов вдоль улицы: шаг, размеры и отступ у каждого свои */
function row(along: "x" | "z", at: number, from: number, to: number, seed: number): House[] {
  const q = random(seed);
  const list: House[] = [];
  for (let v = from + q() * 5; v < to; v += 13.5 + q() * 6) {
    const [front, deep, off] = [7.5 + q() * 3.5, 7 + q() * 3, at + (q() - 0.5) * 3];
    list.push(along === "x" ? [v, off, front, deep] : [off, v, deep, front]);
  }
  return list;
}
const HOUSES: House[] = [
  ...[-49, -35, -10, 5, 20, 36].map((z): House => [-69, z, 8, 9]),
  ...[-47, -34, -8, 7, 22, 38].map((z): House => [49, z, 8, 9.5]),
  ...[-52, -40, 42].map((x): House => [x, 58.5, 9.5, 8]),
  ...row("x", -82, -125, 110, 3), ...row("x", -97, -125, 110, 4), ...row("x", -111, -120, 100, 5),
  ...row("z", -90, -62, 70, 6), ...row("z", -105, -62, 70, 7), ...row("z", -120, -60, 70, 8),
  ...row("z", 69.5, -62, 70, 9), ...row("z", 84, -62, 70, 10), ...row("z", 99, -60, 70, 11),
  ...row("x", 90, -125, 110, 12), ...row("x", 104, -120, 100, 13),
];
/** Улицы: вдоль x на глубине at или вдоль z */
const STREETS: { along: "x" | "z"; at: number; from: number; to: number }[] = [
  { along: "x", at: -70, from: -150, to: 125 },
  { along: "x", at: 79, from: -150, to: 125 },
  { along: "z", at: -78, from: -140, to: 125 },
  { along: "z", at: 57.5, from: -140, to: 125 },
];
const ROAD = 7;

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

/** Снег до горизонта и накатанные улицы */
function createGround(): THREE.Mesh {
  const lines = STREETS.map((s) => `street(${s.along === "x" ? "wp.z" : "wp.x"} - (${s.at.toFixed(1)}), ${s.along === "x" ? "wp.x" : "wp.z"})`).reduce((a, b) => `max(${a}, ${b})`);
  const m = new THREE.ShaderMaterial({
    toneMapped: false,
    vertexShader: "varying vec3 wp; void main() { wp = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.); }",
    fragmentShader: `varying vec3 wp;
${HAZE}
float street(float off, float along) { return smoothstep(${(ROAD / 2).toFixed(1)} + .6, ${(ROAD / 2).toFixed(1)} - .3, abs(off)) * (.75 + .25 * smoothstep(.2, .9, abs(sin(off * 1.75)))); }
void main() {
  float soft = sin(wp.x * .21 + sin(wp.z * .13) * 2.) * sin(wp.z * .17 + wp.x * .05);
  vec3 c = vec3(.27, .32, .45) * (1. + soft * .07);
  c = mix(c, vec3(.13, .14, .19), ${lines} * .75);
  gl_FragColor = vec4(hazed(c, wp), 1.);
  #include <colorspace_fragment>
}`,
  });
  // мелкими кусками и с дырой под двором: огромный треугольник под самыми ногами теряет точность и ложится поверх плитки
  const mesh = new THREE.Mesh(new THREE.RingGeometry(5, 230, 48, 6).rotateX(-Math.PI / 2), m);
  mesh.position.set(-10, GROUND - 0.12, 0);
  return shown(mesh);
}

/** Коробки: дома, надстройки на крышах, столбы и вышка. look: этажей (0 — без окон), зерно, оттенок */
function createBlocks(posts: number[][]): THREE.Mesh {
  const [at, size, look]: number[][] = [[], [], []];
  const add = (x: number, y: number, z: number, w: number, h: number, d: number, floors: number, seed: number, tint: number) => {
    at.push(x, y, z);
    size.push(w, h, d);
    look.push(floors, seed, tint);
  };
  const q = random(77);
  BLOCKS.forEach(([x, z, w, d, floors], i) => {
    const h = floors * 2.8 + 1.4;
    add(x, GROUND, z, w, h, d, floors, i + 1, q());
    // парапет со снегом и лифтовые будки
    const long = Math.max(w, d);
    for (let k = 0; k < Math.max(1, Math.round(long / 18)); k++) {
      const off = (k + 0.5) * (long / Math.max(1, Math.round(long / 18))) - long / 2;
      if (floors > 5) add(x + (w > d ? off : 0), GROUND + h, z + (w > d ? 0 : off), 3.6, 2.4, 3.6, 0, i + 40, 0.4);
    }
  });
  HOUSES.forEach(([x, z, w, d], i) => {
    add(x, GROUND, z, w, 3.1, d, 1, i + 60, q());
    add(x + w * 0.2, GROUND + 3.6, z + d * 0.12, 0.5, 2.1, 0.5, 0, i, 0.4); // печная труба
    // забор перед домом и по границе с соседями
    const side = Math.abs(x) * 0.9 > Math.abs(z);
    const front = side ? x - Math.sign(x) * (w / 2 + 2.2) : z - Math.sign(z) * (d / 2 + 2.2);
    add(side ? front : x, GROUND, side ? z : front, side ? 0.14 : w + 4.5, 1.5 + q() * 0.4, side ? d + 4.5 : 0.14, 0, i, 0.3 + q() * 0.6);
  });
  for (const [x, z] of posts) add(x, GROUND, z, 0.16, 7.2, 0.16, 0, 1, 0);
  add(-104, GROUND, -66, 0.9, 46, 0.9, 0, 1, 0); // вышка связи
  const g = instanced(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), { at: [at, 3], size: [size, 3], look: [look, 3] });
  const m = new THREE.ShaderMaterial({
    toneMapped: false,
    vertexShader: `attribute vec3 at, size, look;
varying vec3 wp, n; varying vec2 face; varying float wide; flat varying vec3 kind;
void main() {
  vec3 p = position * size;
  wp = p + at;
  n = normal;
  kind = look;
  wide = abs(normal.x) > .5 ? size.z : size.x;
  face = vec2((abs(normal.x) > .5 ? p.z : p.x) + wide * .5, p.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.);
}`,
    fragmentShader: `varying vec3 wp, n; varying vec2 face; varying float wide; flat varying vec3 kind;
${HAZE}
${HASH}
// прямоугольник с краем толщиной в точку экрана: вдали окна не рябят
float box(vec2 p, vec2 c, vec2 h, vec2 w) { vec2 d = smoothstep(h + w, h - w, abs(p - c)); return d.x * d.y; }
void main() {
  float floors = kind.x, seed = kind.y, tint = kind.z;
  vec3 wall = mix(mix(vec3(.60, .57, .54), vec3(.66, .58, .47), step(.33, tint)), vec3(.52, .56, .60), step(.66, tint));
  // вечер: с запада ещё тёплый свет, с остальных сторон синева, внизу фонари
  vec3 sky = mix(vec3(.15, .175, .255), vec3(.34, .255, .235), max(-n.x, 0.));
  vec3 c = wall * sky;
  if (n.y > .5) c = vec3(.30, .35, .47);
  else if (floors > .5) {
    float storey = 2.8, base = floors > 1.5 ? 1.0 : .1;
    float cols = max(1., floor(wide / 3.1)), cell = wide / cols;
    vec2 id = vec2(floor(face.x / cell), floor((face.y - base) / storey));
    vec2 p = vec2(mod(face.x, cell) - cell * .5, mod(face.y - base, storey));
    vec2 w = max(fwidth(face), vec2(.001)) * .7;
    bool end = floors > 1.5 && wide < 14.;
    bool inside = id.y > -.5 && id.y < floors - .5;
    // швы панелей и цоколь
    float seam = max(smoothstep(.05 + w.x, .05, cell * .5 - abs(p.x)), smoothstep(.05 + w.y, .05, min(p.y, storey - p.y)));
    if (floors > 1.5) c *= 1. - .22 * seam;
    c *= .93 + .1 * hash(id + seed * 7.);
    c = mix(c, c * .62, step(face.y, base) * step(1.5, floors));
    if (inside) {
      float col = mod(id.x + floor(seed), 4.);
      bool stairs = floors > 1.5 && !end && col < .5, balcony = floors > 1.5 && !end && col > 1.5 && col < 2.5;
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
        float on = stairs ? 1. : step(h, floors < 1.5 ? .78 : .62);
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

/** Заснеженные крыши частных домов */
function createRoofs(): THREE.Mesh {
  const base = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1, true).rotateY(Math.PI / 4).translate(0, 0.5, 0).toNonIndexed();
  base.computeVertexNormals();
  const g = instanced(base, { at: [HOUSES.flatMap(([x, z]) => [x, GROUND + 3.05, z]), 3], size: [HOUSES.flatMap(([, , w, d], i) => [w + 1.1, 2.1 + ((i * 7) % 5) * 0.32, d + 1.1]), 3] });
  const m = new THREE.ShaderMaterial({
    toneMapped: false,
    side: THREE.DoubleSide,
    vertexShader: `attribute vec3 at, size; varying vec3 wp, n; varying float h; flat varying float kind;
void main() { kind = fract(at.x * .37 + at.z * .713); h = position.y; n = normalize(normal / size); wp = position * size + at; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.); }`,
    fragmentShader: `varying vec3 wp, n; varying float h; flat varying float kind;
${HAZE}
void main() {
  vec3 c = mix(vec3(.28, .33, .46), vec3(.50, .42, .44), max(-n.x, 0.)) * (.86 + .2 * n.y);
  // шифер, красный или зелёный профлист: снег местами сполз
  vec3 tile = kind < .4 ? vec3(.11, .115, .13) : kind < .75 ? vec3(.16, .055, .05) : vec3(.05, .09, .075);
  float slid = .06 + .3 * fract(kind * 7.) + .07 * sin(wp.x * 1.1 + wp.z * 1.7) + .03 * sin(wp.x * 3. + wp.z * 2.);
  c = mix(tile * (.8 + .5 * max(-n.x, 0.)), c, smoothstep(slid, slid + .05, h));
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
  const q = random(2026);
  const [at, look]: number[][] = [[], []];
  const taken = [...BLOCKS.map(([x, z, w, d]) => [x, z, w / 2 + 1.5, d / 2 + 1.5]), ...HOUSES.map(([x, z, w, d]) => [x, z, w / 2 + 1, d / 2 + 1])];
  const onRoad = (x: number, z: number) => STREETS.some((s) => Math.abs((s.along === "x" ? z : x) - s.at) < ROAD / 2 + 1);
  const plant = (x: number, z: number, h: number) => {
    if (onRoad(x, z) || taken.some(([cx, cz, w, d]) => Math.abs(x - cx) < w && Math.abs(z - cz) < d)) return;
    at.push(x, GROUND - 0.1, z);
    look.push(h, Math.floor(q() * (q() > 0.4 ? 3 : 4)), q());
  };
  // аллеи вдоль улиц
  for (const s of STREETS)
    for (let v = s.from; v < s.to; v += 6 + q() * 4)
      for (const side of [-1, 1]) {
        const off = s.at + side * (ROAD / 2 + 2 + q());
        plant(s.along === "x" ? v : off, s.along === "x" ? off : v, 6 + q() * 4);
      }
  const strew = (n: number, x0: number, x1: number, z0: number, z1: number, h = 5) => {
    for (let i = 0; i < n; i++) plant(x0 + (x1 - x0) * q(), z0 + (z1 - z0) * q(), h + q() * 4);
  };
  strew(14, -60, -36, 40, 72); // по сторонам сада за церковью
  strew(12, 34, 44, 40, 72);
  strew(34, -62, 42, -64, -55);
  strew(22, -60, 40, -46, -42, 6);
  strew(22, -66, -44, -14, 26);
  strew(18, 24, 44, 0, 28);
  strew(70, -130, -84, -66, 74);
  strew(70, 63, 108, -66, 74);
  strew(80, -125, 110, -118, -76);
  strew(60, -120, 105, 84, 112);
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
      new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(lamps.flatMap(([x, z]) => [x, GROUND + 7.2, z]), 3)),
      new THREE.PointsMaterial({ map: glowTexture(), size: 4.6, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffc27a, toneMapped: false }),
    ),
    2,
  );
  const pools = shown(
    new THREE.Mesh(
      instanced(new THREE.PlaneGeometry(17, 17).rotateX(-Math.PI / 2), { at: [lamps.flatMap(([x, z]) => [x, GROUND - 0.02, z]), 3] }),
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
  const mast = shown(
    new THREE.Points(
      new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([-104, 45.8, -66, -104, 30, -66, -6, 35.4, -130, 128, 35.4, 52], 3)),
      new THREE.PointsMaterial({ map: glowTexture(), size: 2.4, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xff3a2a, toneMapped: false }),
    ),
    2,
  );
  return [halo, pools, mast];
}

/** Машины на дальних улицах: видны только фары и красные огни */
function createTraffic(): THREE.Points {
  const q = random(12);
  const [path, look]: number[][] = [[], []];
  for (const s of STREETS)
    for (let i = 0; i < 9; i++) {
      const [phase, speed, dir] = [q(), 7 + q() * 5, i % 2 ? 1 : -1];
      for (const side of [-0.6, 0.6]) {
        path.push(s.along === "x" ? 0 : 1, s.at + dir * 1.8 + side, s.from, s.to);
        look.push(phase, speed, dir);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array((path.length / 4) * 3), 3));
  g.setAttribute("path", new THREE.Float32BufferAttribute(path, 4));
  g.setAttribute("look", new THREE.Float32BufferAttribute(look, 3));
  const m = new THREE.ShaderMaterial({
    uniforms: { time: twinkle, map: { value: glowTexture() } },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `uniform float time; attribute vec4 path; attribute vec3 look; varying vec3 tone;
void main() {
  float len = path.w - path.z, v = path.z + mod(look.x * len + time * look.y * look.z, len);
  vec3 p = path.x < .5 ? vec3(v, ${(GROUND + 0.7).toFixed(2)}, path.y) : vec3(path.y, ${(GROUND + 0.7).toFixed(2)}, v);
  vec3 go = path.x < .5 ? vec3(look.z, 0., 0.) : vec3(0., 0., look.z);
  float front = dot(normalize(cameraPosition - p), go);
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
  return shown(new THREE.Points(g, m), 2);
}

/** Где стоят фонари дальних улиц */
export function cityLamps(): number[][] {
  return STREETS.flatMap((s) => {
    const list: number[][] = [];
    for (let v = s.from + 8, i = 0; v < s.to; v += 15, i++) {
      const off = s.at + (i % 2 ? 1 : -1) * (ROAD / 2 + 0.8);
      list.push(s.along === "x" ? [v, off] : [off, v]);
    }
    return list;
  });
}

export function createCity(): THREE.Group {
  const lamps = cityLamps();
  const group = new THREE.Group();
  group.add(createGround(), createBlocks(lamps), createRoofs(), createTrees(), ...createGlow(lamps), createTraffic());
  return group;
}
