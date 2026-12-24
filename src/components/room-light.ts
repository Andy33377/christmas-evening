import type * as THREE from "three";
import { HALL } from "@/lib/hall-layout";
import { LIGHTS, PLACES, type Part } from "@/lib/rooms";
import { graded } from "./grade";
import { lampUniforms } from "./lamps";
import { glossy } from "./room-gloss";

/**
 * Свет в комнатах. Он запечён при включённых лампах, поэтому шейдер находит комнату, в которой лежит точка,
 * и гасит её цвет, когда свет выключен. Ряды светильников зала считает lamps.ts.
 */
const lit = { value: new Float32Array(LIGHTS.length).fill(1) };
const goal: boolean[] = LIGHTS.map(() => true);
/** Во сколько раз темнее без ламп: остаётся синеватый свет из окон и от соседних комнат */
export const NIGHT = [0.13, 0.15, 0.2] as const;
/** На улице выключателя нет */
const NURSERY = LIGHTS.indexOf("Комната матери и ребёнка");
const show = () => void (lampUniforms.nurseryLit.value = lit.value[NURSERY]);

export const roomLights = {
  on: (name: string) => goal[LIGHTS.indexOf(name)] ?? true,
  set(name: string, yes: boolean) {
    const i = LIGHTS.indexOf(name);
    if (i >= 0) goal[i] = yes;
  },
  reset() {
    goal.fill(true);
    lit.value.fill(1);
    show();
  },
  /** плавно довести свет; true — ещё меняется */
  step(ms: number): boolean {
    let moving = false;
    goal.forEach((yes, i) => {
      const to = yes ? 1 : 0;
      if (lit.value[i] === to) return;
      lit.value[i] = Math.min(1, Math.max(0, lit.value[i] + (Math.sign(to - lit.value[i]) * ms) / 240));
      moving ||= lit.value[i] !== to;
    });
    show();
    return moving;
  },
};

const f = (n: number) => n.toFixed(3);
/** Ближайшая комната из списка: точки стен и проёмов лежат чуть снаружи неё */
const nearest = (rooms: typeof PLACES) =>
  rooms
    .map((r) => {
      const c = [(r.x0 + r.x1) / 2, r.y + r.h / 2, (r.z0 + r.z1) / 2];
      const h = [(r.x1 - r.x0) / 2, r.h / 2, (r.z1 - r.z0) / 2];
      return `d = max(abs(p - vec3(${c.map(f)})) - vec3(${h.map(f)}), 0.); q = dot(d, d); if (q < best) { best = q; on = lit[${LIGHTS.indexOf(r.name)}]; }`;
    })
    .join("\n");
const fn = (rooms: typeof PLACES, first = "") => `
uniform float lit[${LIGHTS.length}];
vec3 roomLight(vec3 p) {
  ${first}
  float best = 1e9, on = 1., q; vec3 d;
  ${nearest(rooms)}
  return mix(vec3(${NIGHT.map(f)}), vec3(1.), on);
}`;

/** Поверхности помещения гаснут вместе со своей комнатой. Вызывать после остальных правок шейдера */
export function roomLit<M extends THREE.Material>(m: M, part: Part): M {
  const before = m.onBeforeCompile;
  const key = Object.hasOwn(m, "customProgramCacheKey") ? m.customProgramCacheKey() : "plain";
  graded(m);
  m.customProgramCacheKey = () => `${key}+${part}`;
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer);
    sh.uniforms.lit = lit;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 litAt;").replace(
      "#include <project_vertex>",
      `#include <project_vertex>
vec4 litPoint = vec4(transformed, 1.);
#ifdef USE_INSTANCING
litPoint = instanceMatrix * litPoint;
#endif
litAt = (modelMatrix * litPoint).xyz;`,
    );
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 litAt;${fn(PLACES.filter((r) => r.part === part))}`)
      .replace("#include <color_fragment>", "#include <color_fragment>\n{\nvec3 ln = normalize(cross(dFdx(litAt), dFdy(litAt)));\ndiffuseColor.rgb *= roomLight(litAt + (dot(ln, cameraPosition - litAt) < 0. ? -ln : ln) * .12);\n}");
    glossy(sh, key, "litAt");
  };
  return m;
}

const [W, D] = [HALL.width / 200, HALL.height / 200];
/** Человек темнеет вместе с комнатой, где стоит; в зале его свет считает lamps.ts */
export function roomTinted<M extends THREE.Material>(m: M): M {
  const before = m.onBeforeCompile;
  const key = Object.hasOwn(m, "customProgramCacheKey") ? m.customProgramCacheKey() : "plain";
  graded(m);
  m.customProgramCacheKey = () => `${key}+rooms`;
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer);
    sh.uniforms.lit = lit;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 roomTint;${fn(PLACES.filter((r) => r.part !== "hall"), `if (abs(p.x) < ${f(W)} && abs(p.z) < ${f(D)} && p.y > -.35) return vec3(1.);`)}`)
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
vec4 tintPoint = vec4(transformed, 1.);
#ifdef USE_INSTANCING
tintPoint = instanceMatrix * tintPoint;
#endif
roomTint = roomLight((modelMatrix * tintPoint).xyz);`,
      );
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 roomTint;").replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.rgb *= roomTint;");
  };
  return m;
}
