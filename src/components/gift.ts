import * as THREE from "three";
import { type Deal, PASS_MS, RING_MS } from "@/lib/online/deal";
import { GEAR, PROPOSE } from "@/lib/shop/items";
import { shakePoints } from "./others";
import type { Act } from "./people";
import { twinkle } from "./venue-model";

/**
 * Подарок и предложение: кто что протягивает, когда вещь переходит из рук в руки, как встают на колено.
 * Всё считается от времени, поэтому двое и все вокруг видят одно и то же.
 */
/** На каком расстоянии стоят, м */
export const GIFT_GAP = 0.86;
const { smoothstep } = THREE.MathUtils;
type Stand = { x: number; z: number; feet: number };

/** Коробочка с кольцом: k — видна ли, open — откинута ли крышка, ring — кольцо ещё в ней */
export type Box = { hand: "L" | "R"; open: number; ring: boolean };
export type DealPose = Pick<Act, "kneel" | "knee" | "grasp" | "shake" | "box" | "bare" | "gaze">;

/** Поза одного из двоих. me и pal — где стоят, yaw — куда смотрит фигура */
export function dealPose(d: Deal, role: "give" | "take", now: number, me: Stand, yaw: number, pal: Stand): DealPose {
  const [since, asked] = [now - d.at, now - d.asked];
  const propose = d.item === PROPOSE;
  const rest = d.state === "no" ? 1 - smoothstep(since, 150, 900) : 1;
  const yes = d.state === "yes" ? since : -1;
  const { at, pal: shoulder, near } = shakePoints(me, yaw, pal, propose ? -0.02 : 0.1);

  if (propose) {
    // ладонь в ладони, пока кольцо надевают
    const clasp = yes < 0 ? 0 : smoothstep(yes, 150, 850) * (1 - smoothstep(yes, 2250, 2800)) * near;
    // кольцо скользит на палец: руки чуть движутся
    const slide = clasp * Math.sin(smoothstep(yes, 950, RING_MS) * Math.PI) * 0.018;
    const shake = clasp ? { at: at.clone().add(new THREE.Vector3(0, 0, role === "give" ? -slide : slide)), pal: shoulder, k: clasp, pat: 0, lean: 0.35 * clasp } : undefined;
    const down = d.state === "no" ? 1 - smoothstep(since, 350, 1150) : 1 - smoothstep(yes, 2500, 3300);
    const kneel = smoothstep(asked, 250, 1250) * down;
    // смотрят друг другу в глаза: один снизу вверх, другой сверху вниз
    if (role === "take") return { shake, gaze: -0.42 * kneel * near };
    const out = smoothstep(asked, 900, 1700) * rest * (1 - smoothstep(yes, 2150, 2700));
    // коробочка в левой, правая придерживает крышку, а потом берёт руку
    const held = new THREE.Vector3(-0.03, 0.98, -0.46).lerp(new THREE.Vector3(-0.17, 0.86, -0.36), clasp);
    return {
      kneel, knee: 1, shake, bare: true, gaze: 0.3 * kneel * near,
      grasp: { L: held, R: held.clone().add(new THREE.Vector3(0.075, 0.015, 0.03)), k: { L: out, R: out * (1 - smoothstep(yes, 0, 400)) } },
      box: out > 0.12 ? { hand: "L", open: smoothstep(asked, 1500, 2100), ring: yes < 900 } : undefined,
    };
  }

  const hand = d.item === GEAR.bouquet ? "L" : "R";
  const own = role === "give" ? yes < PASS_MS : yes >= PASS_MS;
  const k = near * (role === "give" ? smoothstep(asked, 350, 1000) * rest * (1 - smoothstep(yes, PASS_MS, 1450)) : yes < 0 ? 0 : smoothstep(yes, 60, 700) * (1 - smoothstep(yes, 1050, 1750)));
  const to = at.clone().add(new THREE.Vector3(hand === "L" ? -0.02 : 0.02, role === "give" ? 0.02 : -0.05, role === "give" ? 0.02 : 0.05));
  return {
    grasp: { L: to, R: to, k: { L: hand === "L" ? k : 0, R: hand === "R" ? k : 0 } },
    box: d.item === GEAR.ring && own && k > 0.12 ? { hand, open: 0, ring: false } : undefined,
  };
}

/** Золотые искры вокруг двоих после «да» */
export type Cheer = { at(x: number, y: number, z: number, now: number): void; step(now: number): boolean; dispose(): void };
const CHEER_MS = 5200;
export function createCheer(scene: THREE.Scene): Cheer {
  const COUNT = 170;
  const seed = new Float32Array(COUNT * 3);
  const rand = (i: number) => (((Math.sin(i * 127.1) * 43758.5453) % 1) + 1) % 1;
  for (let i = 0; i < seed.length; i++) seed[i] = rand(i + 1);
  const geo = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(seed, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: { age: { value: 0 }, time: twinkle },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: `uniform float age, time; varying float a; varying float warm;
void main() {
  float born = position.z * 1.6, t = max(0., age - born), life = 2.2 + position.x * 1.2;
  float turn = position.x * 6.2832 + t * (.5 + position.y), r = .55 + position.y * .8 + t * .12;
  vec3 p = vec3(cos(turn) * r, position.y * .7 + t * (.75 - t * .12), sin(turn) * r);
  a = smoothstep(0., .25, t) * (1. - smoothstep(life - .9, life, t)) * (.55 + .45 * sin(time * 9. + position.x * 90.));
  warm = position.y;
  vec4 m = modelViewMatrix * vec4(p, 1.);
  gl_PointSize = clamp((6. + position.x * 9.) / max(-m.z, 1.) * projectionMatrix[1][1], 1.5, 13.);
  gl_Position = projectionMatrix * m;
}`,
    fragmentShader: `varying float a; varying float warm;
void main() {
  float d = length(gl_PointCoord - .5) * 2.;
  gl_FragColor = vec4(mix(vec3(1., .62, .2), vec3(1., .9, .62), warm) * a * pow(max(1. - d, 0.), 1.7) * 1.4, 1.);
  #include <colorspace_fragment>
}`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 5;
  points.visible = false;
  scene.add(points);
  let from = -Infinity;
  return {
    at(x, y, z, now) {
      points.position.set(x, y, z);
      from = now;
    },
    step(now) {
      const t = now - from;
      points.visible = t >= 0 && t < CHEER_MS;
      mat.uniforms.age.value = t / 1000;
      return points.visible;
    },
    dispose() {
      points.removeFromParent();
      geo.dispose();
      mat.dispose();
    },
  };
}
