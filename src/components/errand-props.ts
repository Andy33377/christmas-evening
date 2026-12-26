import * as THREE from "three";
import type { PropId } from "@/lib/game/errands";
import { REGISTER } from "@/lib/venue";
import { glue, solid } from "./gear";
import { roomTinted } from "./room-light";

/** Вещи из поручений. Каждая собрана из простых форм с цветом по вершинам: одна сетка и один общий материал на все */
type Details = Parameters<typeof glue>[0];
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const tube = (top: number, bottom: number, h: number, n = 20, open = false) => new THREE.CylinderGeometry(top, bottom, h, n, 1, open);
const ball = (r: number, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 18, 12).scale(sx, sy, sz);
const ring = (r: number, t: number, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 6, 22, arc);
const rock = (r: number, sy: number, seed: number) => {
  const g = new THREE.IcosahedronGeometry(r, 3);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const k = 1 + 0.09 * Math.sin(x * 19 + seed) * Math.cos(z * 17 + seed * 2) + 0.05 * Math.sin(y * 31 + seed);
    p.setXYZ(i, x * k, y * k * sy, z * k);
  }
  g.computeVertexNormals();
  return g;
};
const SNOW = 0xaab6c9;
const flat = Math.PI / 2;

const pail = (fill: number): Details => [
  [tube(0.15, 0.115, 0.26, 22, true), 0x8d979f, [0, 0, 0]],
  [tube(0.116, 0.116, 0.01, 22), 0x6f787f, [0, -0.125, 0]],
  [ring(0.15, 0.007), 0xa9b2b9, [0, 0.13, 0], [flat, 0]],
  [tube(0.143, 0.14, 0.01, 22), fill, [0, 0.085, 0]],
  [ring(0.15, 0.005, Math.PI), 0x5a6167, [0, 0.13, 0]],
];
const log = (x: number, y: number, r: number): Details => [
  [tube(r, r, 0.5, 9).rotateZ(flat), 0x6b4a30, [0, y, x]],
  [tube(r * 0.86, r * 0.86, 0.506, 9).rotateZ(flat), 0xd0a56e, [0, y, x]],
];

const MAKE: Record<PropId | "desk", () => Details> = {
  // объективом от человека, экраном к нему
  camera: () => [
    [box(0.132, 0.088, 0.062), 0x1d1e21, [0, 0, 0]],
    [box(0.05, 0.026, 0.05), 0x232428, [0, 0.055, 0]],
    [box(0.03, 0.094, 0.078), 0x101113, [0.056, 0, -0.008]],
    [tube(0.036, 0.036, 0.05, 24).rotateX(flat), 0x2b2c30, [-0.012, 0, -0.054]],
    [tube(0.041, 0.041, 0.03, 24).rotateX(flat), 0x141517, [-0.012, 0, -0.092]],
    [tube(0.041, 0.041, 0.004, 24).rotateX(flat), 0xc0392f, [-0.012, 0, -0.082]],
    [tube(0.031, 0.031, 0.004, 24).rotateX(flat), 0x4a5d86, [-0.012, 0, -0.107]],
    [box(0.082, 0.056, 0.004), 0x5f86a8, [-0.012, -0.004, 0.033]],
    [tube(0.009, 0.009, 0.01, 12), 0xb8bcc2, [0.05, 0.05, -0.02]],
    [ball(0.005), 0xe0463a, [-0.05, 0.036, -0.032]],
  ],
  box: () => [
    [box(0.46, 0.34, 0.36), 0xb58a58, [0, 0, 0]],
    [box(0.075, 0.346, 0.366), 0xd8bd8c, [0, 0, 0]],
    [box(0.13, 0.09, 0.004), 0xf3ecdd, [0.13, 0.05, 0.182]],
  ],
  bags: () => [-0.15, 0.15].flatMap((x, i): Details => [
    [box(0.24, 0.3, 0.15), i ? 0x7f3b3f : 0x3f6a55, [x, 0, 0]],
    [ring(0.055, 0.008, Math.PI), 0x2b2b2e, [x, 0.15, 0.03]],
    [ball(0.05), 0xd98a2b, [x - 0.05, 0.15, 0]],
    [ball(0.045), 0xc7402f, [x + 0.05, 0.15, 0.01]],
    [tube(0.022, 0.026, 0.22, 10), 0xcfa268, [x, 0.17, -0.03], [0.25, 0.6]],
  ]),
  bucket: () => pail(0xb59a6c),
  water: () => pail(0x7fa6bd),
  logs: () => [...log(-0.11, -0.05, 0.058), ...log(0.01, -0.055, 0.062), ...log(0.12, -0.05, 0.055), ...log(-0.05, 0.05, 0.055), ...log(0.065, 0.048, 0.058), [box(0.03, 0.2, 0.36), 0xc9b48a, [0.12, 0, 0]], [box(0.03, 0.2, 0.36), 0xc9b48a, [-0.12, 0, 0]]],
  wallet: () => [[box(0.13, 0.022, 0.095), 0x5b3521, [0, 0, 0]], [box(0.028, 0.026, 0.03), 0x7a4a2f, [0.055, 0, 0]], [ball(0.007), 0xd9b36a, [0.055, 0.014, 0]]],
  bread: () => [[ball(0.1, 1.5, 0.75, 0.95), 0xb9793a, [0, 0, 0]], ...[-0.06, 0, 0.06].map((x): Details[number] => [ball(0.02, 0.6, 0.5, 2.6), 0xe0b277, [x, 0.066, 0], [0, 0.4]])],
  feeder: () => [
    [box(0.3, 0.02, 0.24), 0x8a6238, [0, -0.1, 0]],
    [box(0.23, 0.02, 0.2), 0x6d4a2a, [-0.09, 0.11, 0], [0, 0]],
    [box(0.23, 0.02, 0.2), 0x6d4a2a, [0.09, 0.11, 0], [0, 0]],
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]): Details[number] => [box(0.016, 0.2, 0.016), 0x8a6238, [x * 0.13, 0, z * 0.1]]),
    [box(0.036, 1.15, 0.036), 0x6d4a2a, [0, -0.68, 0]],
    [ball(0.07, 1.5, 0.25, 1.1), 0xe0b277, [0, -0.08, 0]],
    // синица и снегирь
    [ball(0.035, 1, 0.95, 1.3), 0xd9b73a, [0.1, -0.055, 0.08]], [ball(0.022), 0x23262b, [0.1, -0.022, 0.115]],
    [ball(0.037, 1, 0.95, 1.25), 0xbd3f35, [-0.1, -0.053, -0.06]], [ball(0.023), 0x23262b, [-0.1, -0.02, -0.095]],
  ],
  poster: () => [[box(0.42, 0.58, 0.012), 0x16382f, [0, 0, 0]], [box(0.37, 0.53, 0.014), 0xf4ead3, [0, 0, 0]], [box(0.26, 0.045, 0.017), 0x8d2f35, [0, 0.17, 0]], [new THREE.OctahedronGeometry(0.06).scale(1, 1.4, 0.15), 0xd6a440, [0, 0.05, 0]], ...[-0.08, -0.125, -0.17].map((y): Details[number] => [box(0.25, 0.014, 0.017), 0x40594e, [0, y, 0]])],
  sled: () => [
    ...[-0.16, 0.16].flatMap((z): Details => [[box(0.82, 0.022, 0.024), 0x9a5a2c, [0, -0.13, z]], [ring(0.1, 0.012, Math.PI * 0.62), 0x9a5a2c, [0.4, -0.03, z], [0, 0]], [box(0.02, 0.15, 0.02), 0x7d4722, [-0.24, -0.05, z]], [box(0.02, 0.15, 0.02), 0x7d4722, [0.2, -0.05, z]]]),
    ...[-0.13, -0.045, 0.04, 0.125].map((z): Details[number] => [box(0.72, 0.018, 0.062), 0xc4803f, [0, 0.03, z]]),
  ],
  lantern: () => [
    [box(0.19, 0.025, 0.19), 0x2a2c2e, [0, -0.17, 0]], [box(0.17, 0.02, 0.17), 0x2a2c2e, [0, 0.12, 0]], [new THREE.ConeGeometry(0.13, 0.1, 4).rotateY(Math.PI / 4), 0x2a2c2e, [0, 0.18, 0]], [ring(0.035, 0.006), 0x2a2c2e, [0, 0.25, 0]],
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]): Details[number] => [box(0.012, 0.28, 0.012), 0x2a2c2e, [x * 0.078, -0.02, z * 0.078]]),
    [tube(0.033, 0.035, 0.13, 14), 0xf3e6c8, [0, -0.09, 0]],
  ],
  heap: () => [[rock(0.62, 0.52, 1), SNOW, [0, -0.12, 0]], [rock(0.4, 0.6, 4), 0xb4bfd1, [0.42, -0.14, 0.2]], [rock(0.36, 0.55, 7), 0xa0adc1, [-0.4, -0.16, -0.24]]],
  sand: () => [[tube(0.5, 0.52, 0.012, 26), 0xa98d5f, [0, -0.08, 0]], ...Array.from({ length: 24 }, (_, i): Details[number] => [ball(0.02 + (i % 3) * 0.008, 1, 0.4, 1), i % 2 ? 0xc2a676 : 0x8f7549, [Math.cos(i * 2.4) * (0.2 + (i % 7) * 0.07), -0.073, Math.sin(i * 2.4) * (0.2 + (i % 5) * 0.09)]])],
  snowball: () => [[rock(0.27, 1, 3), 0xb0bccd, [0, 0, 0]]],
  snowman: () => [
    [rock(0.36, 0.94, 2), 0xb0bccd, [0, -0.4, 0]], [rock(0.26, 0.96, 5), 0xb6c1d2, [0, 0.08, 0]], [rock(0.18, 1, 8), 0xbcc7d6, [0, 0.44, 0]],
    [new THREE.ConeGeometry(0.026, 0.19, 10).rotateX(flat), 0xe07b2a, [0, 0.44, 0.25]],
    ...[-0.06, 0.06].map((x): Details[number] => [ball(0.019), 0x17181b, [x, 0.5, 0.165]]),
    ...[0.18, 0.08, -0.02].map((y): Details[number] => [ball(0.021), 0x17181b, [0, y, 0.255]]),
    [ring(0.165, 0.04), 0xb3303a, [0, 0.27, 0], [flat, 0]], [box(0.075, 0.26, 0.03), 0xb3303a, [0.1, 0.13, 0.24]],
    [tube(0.13, 0.15, 0.15, 18), 0x2f4a63, [0, 0.65, 0]], [ball(0.045), 0xf1eadb, [0, 0.75, 0]],
    [tube(0.012, 0.016, 0.42, 6), 0x5a3f28, [0.4, 0.17, 0], [0, 0]], [tube(0.012, 0.016, 0.42, 6), 0x5a3f28, [-0.4, 0.17, 0], [0, 0]],
  ],
  litter: () => [[rock(0.085, 0.75, 6), 0xf2efe6, [0, 0, 0]], [rock(0.05, 0.8, 2), 0xd9c08d, [0.09, -0.02, 0.05]]],
  cup: () => [
    [tube(0.042, 0.034, 0.095, 20, true), 0xa3262e, [0, 0, 0]], [tube(0.034, 0.034, 0.006, 20), 0xa3262e, [0, -0.045, 0]], [tube(0.0395, 0.039, 0.004, 20), 0x7a3f16, [0, 0.032, 0]],
    [ring(0.026, 0.006), 0xa3262e, [0.052, 0, 0]], [ring(0.042, 0.003), 0xf4ead3, [0, 0.047, 0], [flat, 0]],
  ],
  jar: () => [[tube(0.055, 0.058, 0.13, 20), 0x8f1f33, [0, -0.01, 0]], [tube(0.047, 0.047, 0.02, 20), 0xb7bdc2, [0, 0.062, 0]], [tube(0.07, 0.062, 0.012, 20), 0xf0e4cd, [0, 0.077, 0]], [box(0.06, 0.045, 0.004), 0xf6efe0, [0, -0.01, 0.058]]],
  coat: () => [[box(0.4, 0.5, 0.11), 0x3a4a5c, [0, -0.02, 0]], [box(0.43, 0.09, 0.13), 0x2e3c4b, [0, 0.2, 0]], [box(0.12, 0.42, 0.1), 0x33424f, [0.25, -0.03, 0]], [box(0.12, 0.42, 0.1), 0x33424f, [-0.25, -0.03, 0]], [box(0.008, 0.47, 0.116), 0xc9ced3, [0, -0.02, 0]], [ring(0.08, 0.016), 0x2e3c4b, [0, 0.25, 0], [flat, 0]]],
  candle: () => [[tube(0.045, 0.055, 0.02, 20), 0x9b7437, [0, -0.03, 0]], [tube(0.019, 0.021, 0.15, 14), 0xf5ecd8, [0, 0.05, 0]], [tube(0.002, 0.002, 0.016, 5), 0x222222, [0, 0.133, 0]]],
  songbook: () => [[box(0.16, 0.014, 0.22), 0x7a2430, [0, -0.026, 0]], [box(0.152, 0.012, 0.212), 0xf3ead6, [0.004, -0.02, 0]], [box(0.16, 0.004, 0.22), 0x7a2430, [0, -0.012, 0]], [box(0.07, 0.003, 0.012), 0xe0b659, [0, -0.0085, -0.04]], [box(0.012, 0.003, 0.08), 0xe0b659, [0, -0.0085, -0.03]]],
  toy: () => [
    // мишка
    [ball(0.075, 1, 1.1, 0.9), 0xa5713e, [0, 0, 0]], [ball(0.058), 0xa5713e, [0, 0.12, 0]], [ball(0.028, 1, 0.8, 0.9), 0xd9b183, [0, 0.105, 0.045]], [ball(0.008), 0x1c1512, [0, 0.113, 0.071]],
    ...[-1, 1].flatMap((s): Details => [[ball(0.022), 0x8c5c30, [s * 0.043, 0.167, 0]], [ball(0.006), 0x1c1512, [s * 0.021, 0.135, 0.053]], [ball(0.03, 0.9, 1.5, 0.9), 0x9a6737, [s * 0.082, 0.03, 0.01]], [ball(0.034, 1, 0.9, 1.5), 0x9a6737, [s * 0.045, -0.065, 0.055]]]),
    [ring(0.05, 0.01), 0xb3303a, [0, 0.07, 0], [flat, 0]],
  ],
  pie: () => [[tube(0.17, 0.17, 0.012, 30), 0xe9e6df, [0, -0.045, 0]], [tube(0.15, 0.135, 0.05, 30), 0xc07f3b, [0, -0.015, 0]], [tube(0.135, 0.135, 0.012, 30), 0x8c2433, [0, 0.008, 0]], ...[-0.08, -0.027, 0.027, 0.08].flatMap((v): Details => [[box(0.25, 0.012, 0.018), 0xd79a50, [0, 0.016, v]], [box(0.018, 0.012, 0.25), 0xe0a65c, [v, 0.02, 0]]]), [ring(0.143, 0.014), 0xcf8f45, [0, 0.012, 0], [flat, 0]]],
  frost: () => [[rock(0.4, 0.16, 9), 0xaab6c9, [0, 0, 0]], [rock(0.24, 0.2, 4), 0xb6c1d2, [0.24, -0.01, 0.12]]],
  desk: () => {
    const { w, d, h } = REGISTER;
    return [
      [box(w, 0.03, d), 0x7b5632, [0, h - 0.015, 0]],
      // скатерть до пола, список гостей, ручка, касса для баллов и веточка
      [box(w + 0.01, 0.012, d + 0.01), 0xf1e9d8, [0, h + 0.004, 0]], [box(w - 0.02, h - 0.05, d - 0.02), 0x1f4a3b, [0, h / 2 - 0.01, 0]], [box(w + 0.012, 0.13, d + 0.012), 0xf1e9d8, [0, h - 0.06, 0]],
      [box(0.2, 0.012, 0.28), 0x5d2230, [0.06, h + 0.016, 0.14], [0, 0.12]], [box(0.18, 0.004, 0.26), 0xfaf7ef, [0.06, h + 0.024, 0.14], [0, 0.12]], [tube(0.004, 0.004, 0.14, 6).rotateX(flat), 0x20324a, [0.17, h + 0.03, 0.12], [0, 0.5]],
      [box(0.16, 0.12, 0.2), 0x8e6a3a, [-0.06, h + 0.07, -0.2]], [box(0.05, 0.003, 0.09), 0x2b2016, [-0.06, h + 0.131, -0.2]],
      [tube(0.04, 0.03, 0.1, 16), 0xa3262e, [-0.14, h + 0.06, 0.02]], ...Array.from({ length: 9 }, (_, i): Details[number] => [new THREE.ConeGeometry(0.03, 0.17, 5), i % 2 ? 0x2c5c3f : 0x3a6f4c, [-0.14 + Math.cos(i * 0.7) * 0.035, h + 0.17, 0.02 + Math.sin(i * 0.7) * 0.035], [Math.sin(i * 0.7) * 0.5, 0]]),
    ];
  },
};

const shapes = new Map<string, THREE.BufferGeometry>();
let paint: THREE.Material | null = null;
let fire: THREE.MeshBasicMaterial | null = null;
const shape = (id: PropId | "desk") => {
  let g = shapes.get(id);
  if (!g) {
    shapes.set(id, (g = glue(MAKE[id]())));
    g.computeBoundingBox();
  }
  return g;
};
/** Новая вещь; сетка и материал общие на все такие же */
export function prop(id: PropId | "desk"): THREE.Object3D {
  paint ??= roomTinted(solid(0xffffff, { vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 }));
  const m = new THREE.Mesh(shape(id), paint);
  if (id !== "candle" && id !== "lantern") return m;
  fire ??= new THREE.MeshBasicMaterial({ color: 0xffd27a, toneMapped: false });
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8).scale(0.75, 1.9, 0.75), fire);
  flame.position.y = id === "candle" ? 0.155 : 0;
  m.add(flame);
  return m;
}
export function propSize(id: PropId) {
  const b = shape(id).boundingBox!;
  return { w: b.max.x - b.min.x, h: b.max.y - b.min.y, d: b.max.z - b.min.z };
}
const grips = { L: new THREE.Vector3(), R: new THREE.Vector3(), k: { L: 1, R: 1 } };
/** Где вещь в руках человека, в осях его фигуры, и куда при этом тянутся руки */
export function heldAt(id: PropId) {
  const { w, h, d } = propSize(id);
  const small = w < 0.2;
  const at: [number, number, number] = small ? [0.14, 1.12, -0.4] : [0, 0.98, -0.3 - d / 2];
  const [x, y, z] = at;
  grips.L.set(-w / 2, y - h * 0.15, z);
  grips.R.set(x + (small ? 0.03 : w / 2), y - (small ? 0.02 : h * 0.15), z);
  grips.k.L = small ? 0 : 1;
  return { at, grips };
}
/** Держать вещь перед человеком, который стоит здесь и повёрнут сюда */
export function hold(o: THREE.Object3D, id: PropId, at: { x: number; z: number }, feet: number, yaw: number) {
  const { at: [x, y, z], grips } = heldAt(id);
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  o.position.set(at.x + x * cos + z * sin, feet + y, at.z - x * sin + z * cos);
  o.rotation.y = yaw;
  return grips;
}
/** Зал закрыт: память видеокарты больше не нужна */
export function dropProps() {
  shapes.forEach((g) => g.dispose());
  shapes.clear();
  paint?.dispose();
  fire?.dispose();
  paint = fire = null;
}
