import type * as THREE from "three";
import { HALL } from "@/lib/hall-layout";
import { LIGHTS, PARTS, PLACES, type Part } from "@/lib/rooms";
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

/**
 * Комнаты одной части церкви: середины, полуразмеры и свет. Это данные, а не текст шейдера, поэтому один и тот же материал
 * собирается для всех частей один раз: сборка шейдера на телефоне — заметный рывок.
 */
const MOST = Math.max(...PARTS.map((part) => PLACES.filter((r) => r.part === part).length));
type Boxes = { roomMid: { value: Float32Array }; roomHalf: { value: Float32Array }; roomOn: { value: Float32Array }; roomCount: { value: number } };
const boxes = new Map<Part, Boxes>();
const lampOf = (part: Part) => PLACES.filter((r) => r.part === part).map((r) => LIGHTS.indexOf(r.name));
function boxesOf(part: Part): Boxes {
  let has = boxes.get(part);
  if (has) return has;
  const rooms = PLACES.filter((r) => r.part === part);
  has = { roomMid: { value: new Float32Array(MOST * 3) }, roomHalf: { value: new Float32Array(MOST * 3) }, roomOn: { value: new Float32Array(MOST) }, roomCount: { value: rooms.length } };
  rooms.forEach((r, i) => {
    has!.roomMid.value.set([(r.x0 + r.x1) / 2, r.y + r.h / 2, (r.z0 + r.z1) / 2], i * 3);
    has!.roomHalf.value.set([(r.x1 - r.x0) / 2, r.h / 2, (r.z1 - r.z0) / 2], i * 3);
  });
  boxes.set(part, has);
  spread();
  return has;
}
let settled = true;
/** разнести свет комнат по частям церкви */
function spread() {
  for (const [part, b] of boxes) lampOf(part).forEach((lamp, i) => void (b.roomOn.value[i] = lit.value[lamp]));
}
const ROOM_LIGHT = `
uniform vec3 roomMid[${MOST}];
uniform vec3 roomHalf[${MOST}];
uniform float roomOn[${MOST}];
uniform int roomCount;
vec3 roomLight(vec3 p) {
  float best = 1e9, on = 1.;
  for (int i = 0; i < ${MOST}; i++) {
    if (i >= roomCount || best <= 0.) break;
    vec3 d = max(abs(p - roomMid[i]) - roomHalf[i], 0.);
    float q = dot(d, d);
    if (q < best) { best = q; on = roomOn[i]; }
  }
  return mix(vec3(${NIGHT.map((n) => n.toFixed(3))}), vec3(1.), on);
}`;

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
    spread();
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
    if (moving || !settled) spread();
    settled = !moving;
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
  m.customProgramCacheKey = () => `${key}+room`;
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer);
    Object.assign(sh.uniforms, boxesOf(part));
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
      .replace("#include <common>", `#include <common>\nvarying vec3 litAt;${ROOM_LIGHT}`)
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
