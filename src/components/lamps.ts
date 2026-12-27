import { graded } from "./grade";
import * as THREE from "three";
import { HALL, ROOMS, STAGE, TABLES } from "@/lib/hall-layout";
import { CORRIDOR, LAMPS, SWITCHES, toWorld, VENUE } from "@/lib/venue";

/** Середина второй таблички «ВЫХОД», над боковой дверью (первая — над дверью в коридор) */
export const SIDE_EXIT_X = 5.01;

/**
 * Свет зала по рядам светильников. Свет в модели запечён при всех включённых лампах, поэтому шейдер считает для каждой
 * точки, какая доля её света пришла от каждого ряда, а какая — от сцены и свечей, и убирает долю выключенных рядов.
 * Пока горит всё, множитель равен единице и ничего не считается.
 */
const f = (n: number) => n.toFixed(3);
const H = VENUE.wallHeight;
const D2 = HALL.height / 200;
const stage = toWorld(STAGE.x + STAGE.width / 2, STAGE.y + STAGE.height / 2);
const [SW, SD] = [STAGE.width / 200, STAGE.height / 200];
/** комната матери и ребёнка: внутри своя лампа */
const nursery = ROOMS.filter((r) => !r.open).map((r) => ({ a: toWorld(r.x, r.y), b: toWorld(r.x + r.width, r.y + r.height) }))[0];
const booth = ROOMS.filter((r) => r.open).map((r) => ({ a: toWorld(r.x, r.y), b: toWorld(r.x + r.width, r.y + r.height) }))[0];
const { first, step, count } = LAMPS.rows;
const COLUMNS = LAMPS.groups.flatMap((g, i) => g.columns.map((x) => ({ x, on: `lamps[${i}]` })));

/** Свечи на столах: пятна тёплого света, видны в темноте. Одна маленькая карта вместо 13 ламп. */
function candleMap(): THREE.DataTexture {
  const n = 64;
  const data = new Uint8Array(n * n);
  const at = TABLES.map((t) => toWorld(t.x, t.y));
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const [x, z] = [((i + 0.5) / n - 0.5) * (HALL.width / 100), ((j + 0.5) / n - 0.5) * 2 * D2];
      const sum = at.reduce((s, c) => s + 1 / (1 + ((x - c.x) ** 2 + (z - c.z) ** 2) / 0.4) ** 1.6, 0);
      data[j * n + i] = Math.min(255, sum * 255);
    }
  const t = new THREE.DataTexture(data, n, n, THREE.RedFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** lamps — яркость рядов от 0 до 1 */
export const lampUniforms = { lamps: { value: new THREE.Vector3(1, 1, 1) }, candles: { value: candleMap() }, /** стоят ли столы: на прогулке вместо них ряды стульев */ tables: { value: 1 }, /** свет в комнате матери и ребёнка */ nurseryLit: { value: 1 } };

/** lampLight — во сколько раз изменился свет в точке p на поверхности с нормалью n */
export const LAMP_GLSL = `
#ifndef LAMP_LIGHT
#define LAMP_LIGHT
uniform vec3 lamps; uniform sampler2D candles; uniform float nurseryLit, tables;
void lampRow(vec3 p, vec3 n, float x, float on, inout float all, inout float lit) {
  vec3 l = vec3(x - p.x, ${f(H + 0.1)} - p.y, clamp(p.z, ${f(first)}, ${f(first + step * (count - 1))}) - p.z);
  float q = length(l);
  float e = max(dot(n, l), 0.) * l.y / (q * q * q) + .09 * exp(-abs(l.x) / 5.);
  all += e; lit += e * on;
}
/** soft — отражение: у снимка зала нет резких краёв, поэтому и границы светильников размыты (м), а комнат и табличек в нём не различить */
vec3 lampLight(vec3 p, vec3 n, float soft) {
  // за стенами зала и на нижнем этаже свой свет (room-light.ts)
  if (abs(p.z) > ${f(D2 + 0.01)} || p.y < -.35) return vec3(1.);
  if (soft == 0. && p.x > ${f(nursery.a.x + 0.09)} && p.z > ${f(nursery.a.z + 0.09)}) return mix(vec3(.13, .15, .2), vec3(1.), nurseryLit);
  if (min(lamps.x, min(lamps.y, lamps.z)) > .999) return vec3(1.);
  if (soft == 0.) {
  // светятся сами: таблички «ВЫХОД», часы, мониторы пульта (места — как в build_venue.py)
  if (p.z > ${f(D2 - 0.06)} && (abs(p.y - 2.46) < .08 && min(abs(p.x - ${f(CORRIDOR.door.x)}), abs(p.x - ${f(SIDE_EXIT_X)})) < .19 || abs(p.y - 2.98) < .09 && abs(p.x - .06) < .24)) return vec3(1.);
  if (abs(p.y - 1.24) < .145 && abs(p.z - ${f(booth.a.z + 0.32)}) < .09 && p.x > ${f(booth.a.x)} && p.x < ${f(booth.b.x)}) return vec3(1.);
  }
  // сам светильник гаснет целиком
  float panel = 0., panelOn = 1.;
  if (p.y > ${f(H - 0.045)} - soft * .1) {
    float dz = abs(mod(p.z - ${f(first - step / 2)}, ${f(step)}) - ${f(step / 2)});
    float row = 1. - smoothstep(.302 - soft, .303 + soft, dz);
${COLUMNS.map((c) => `    { float k = row * (1. - smoothstep(.302 - soft, .303 + soft, abs(p.x - ${f(c.x)}))); if (k > panel) { panel = k; panelOn = ${c.on}; } }`).join("\n")}
    if (soft == 0. && panel > .5) return mix(vec3(.11, .1, .085), vec3(1.), panelOn);
  }
  float all = 0., lit = 0.;
${COLUMNS.map((c) => `  lampRow(p, n, ${f(c.x)}, ${c.on}, all, lit);`).join("\n")}
  // сцена светит всей шириной: вблизи ярко, к задней стене слабее, обращённое к ней светлее
  vec3 s = vec3(clamp(p.x, ${f(stage.x - 3.5)}, ${f(stage.x + 3.5)}), 1.9, ${f(stage.z - SD + 1)}) - p;
  float q = max(length(s), .4);
  float show = 1.1 * max(dot(n, s) / q * .8 + .2, 0.) / (1. + q * q * .1) + .07 * exp(-q / 9.);
  show += 2. * (1. - smoothstep(${f(SW - 1.6)}, ${f(SW)}, abs(p.x - ${f(stage.x)}))) * (1. - smoothstep(${f(stage.z)}, ${f(stage.z + SD + 0.3)}, p.z));
  show += .55 * tables * texture2D(candles, p.xz / vec2(${f(HALL.width / 100)}, ${f(2 * D2)}) + .5).r * exp(-abs(p.y - .9) / .5);
  // глаз привыкает к темноте, а свет прожекторов теплее ламп
  float dark = 1. - dot(lamps, vec3(1. / 3.));
  vec3 rest = show * mix(vec3(1.), vec3(1.7, 1.42, 1.08), dark);
  return mix(min((lit + rest) / (all + show), vec3(1.08, 1.02, 1.)), mix(vec3(.11, .1, .085), vec3(1.), panelOn), panel);
}
vec3 lampLight(vec3 p, vec3 n) { return lampLight(p, n, 0.); }
#endif`;

/** Научить материал гаснуть вместе с лампами. Вызывать после остальных правок шейдера. */
export function dimmable<M extends THREE.Material>(m: M): M {
  const before = m.onBeforeCompile;
  const key = Object.hasOwn(m, "customProgramCacheKey") ? m.customProgramCacheKey() : "plain";
  const flat = m instanceof THREE.MeshBasicMaterial;
  graded(m);
  m.customProgramCacheKey = () => `${key}+lamps`;
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer);
    Object.assign(sh.uniforms, lampUniforms);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 lampAt;").replace(
      "#include <project_vertex>",
      `#include <project_vertex>
vec4 lampPoint = vec4(transformed, 1.);
#ifdef USE_INSTANCING
lampPoint = instanceMatrix * lampPoint;
#endif
lampAt = (modelMatrix * lampPoint).xyz;`,
    );
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 lampAt;${LAMP_GLSL}`);
    // у запечённых поверхностей гаснет только их цвет: отражения, добавленные после, считают свет сами
    sh.fragmentShader = flat
      ? sh.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n{\nvec3 lampN = normalize(cross(dFdx(lampAt), dFdy(lampAt)));\ndiffuseColor.rgb *= lampLight(lampAt, dot(lampN, cameraPosition - lampAt) < 0. ? -lampN : lampN);\n}")
      : sh.fragmentShader.replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.rgb *= lampLight(lampAt, normalize((vec4(normal, 0.) * viewMatrix).xyz));");
  };
  return m;
}

export type Switches = {
  group: THREE.Group;
  /** увеличенные области нажатия, по порядку LAMPS.groups */
  hits: THREE.Mesh[];
  /** где на стене клавиша: сюда тянется палец */
  keyAt(i: number): THREE.Vector3;
  toggle(i: number): void;
  /** какие ряды горят: так решил кто-то другой в зале */
  set(next: boolean[]): void;
  /** включить всё сразу, без перехода */
  reset(): void;
  state(): boolean[];
  /** плавно довести свет; true — ещё меняется */
  fade(ms: number): boolean;
};

/** Блок из трёх клавиш на стене у операторской. Огонёк на клавише горит, когда свет выключен, — его видно в темноте. */
export function createSwitches(): Switches {
  const group = new THREE.Group();
  group.position.set(SWITCHES.x, SWITCHES.y, SWITCHES.z);
  group.rotation.y = Math.PI; // лицом в зал
  const plastic = dimmable(new THREE.MeshStandardMaterial({ color: 0xf6f3ec, emissive: 0x4a4844, roughness: 0.5 }));
  const seam = dimmable(new THREE.MeshStandardMaterial({ color: 0x77736b, roughness: 0.9 }));
  const { gap } = SWITCHES;
  const slab = (w: number, h: number, d: number, z: number, m: THREE.Material) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    o.position.z = z;
    return o;
  };
  group.add(slab(gap * 3 + 0.03, 0.125, 0.01, 0.005, plastic), slab(gap * 3 + 0.004, 0.099, 0.002, 0.0105, seam));
  const on = LAMPS.groups.map(() => true);
  const hits: THREE.Mesh[] = [];
  const keys = LAMPS.groups.map((_, i) => {
    const pivot = new THREE.Group();
    // группа развёрнута к залу, поэтому первая клавиша оказывается слева от смотрящего
    pivot.position.set((i - 1) * gap, 0, 0.012);
    const led = new THREE.Mesh(new THREE.CircleGeometry(0.0045, 14), new THREE.MeshBasicMaterial({ color: 0xff8a3c, toneMapped: false }));
    led.position.set(0, 0.032, 0.0066);
    pivot.add(slab(gap - 0.005, 0.094, 0.012, 0, plastic), led);
    const hit = slab(gap, 0.24, 0.06, 0.02, plastic);
    hit.visible = false; // луч его всё равно находит
    hit.position.x = pivot.position.x;
    hits.push(hit);
    group.add(pivot, hit);
    return { pivot, led };
  });
  const show = () =>
    keys.forEach(({ pivot, led }, i) => {
      pivot.rotation.x = on[i] ? 0.09 : -0.09;
      led.visible = !on[i];
    });
  const { lamps } = lampUniforms;
  const reset = () => {
    on.fill(true);
    lamps.value.set(1, 1, 1);
    show();
  };
  reset();
  return {
    group,
    hits,
    keyAt: (i) => new THREE.Vector3(SWITCHES.x - (i - 1) * gap, SWITCHES.y - 0.01, SWITCHES.z - 0.02),
    reset,
    state: () => [...on],
    set(next) {
      on.forEach((_, i) => (on[i] = next[i] ?? on[i]));
      show();
    },
    toggle(i) {
      on[i] = !on[i];
      show();
    },
    fade(ms) {
      let moving = false;
      on.forEach((yes, i) => {
        const [now, goal] = [lamps.value.getComponent(i), yes ? 1 : 0];
        if (now === goal) return;
        const next = THREE.MathUtils.clamp(now + (Math.sign(goal - now) * ms) / 260, 0, 1);
        lamps.value.setComponent(i, next);
        moving ||= next !== goal;
      });
      return moving;
    },
  };
}
