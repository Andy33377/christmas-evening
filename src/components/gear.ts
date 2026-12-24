import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { GEAR } from "@/lib/shop/items";
import type { Box } from "./gift";
import { dimmable } from "./lamps";

/**
 * Вещи на человеке в прогулке: обручальное кольцо на пальце, букет и бенгальский огонь в руках.
 * Сетки и материалы общие на всех, у каждого человека только свои копии предметов.
 */
export type RingSpot = { at: number[][]; r: number };
export type Gear = {
  readonly mask: number;
  wear(mask: number): void;
  /** коробочка с кольцом в руке; undefined — убрать */
  box(now: Box | undefined): void;
  /** издалека кольца не видно: его и не рисуем */
  detailed(yes: boolean): void;
  /** после позы скелета: куда смотрят кольцо и руки. busy — руки заняты молитвой или объятием */
  update(time: number, curl: { palm: number; point: number; grip: number }, busy: number): void;
};

const once = <T>(make: () => T) => {
  let made: T | undefined;
  return () => (made ??= make());
};
export const solid = (color: number, over: THREE.MeshStandardMaterialParameters = {}) => dimmable(new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...over }));

const gold = once(() => solid(0xe8c36a, { metalness: 0.65, roughness: 0.25, emissive: 0x33230a }));

/** Детали одной вещи склеены в одну сетку с цветом по вершинам: один вызов отрисовки на человека */
type Detail = [geo: THREE.BufferGeometry, color: number, at: [number, number, number], turn?: [number, number]];
export function glue(details: Detail[]): THREE.BufferGeometry {
  const color = new THREE.Color();
  return mergeGeometries(
    details.map(([geo, hex, at, [tilt, turn] = [0, 0]]) => {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      g.deleteAttribute("uv");
      g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, turn, 0, "YXZ")), new THREE.Vector3(1, 1, 1)));
      color.set(hex);
      g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).map((_, i) => [color.r, color.g, color.b][i % 3]), 3));
      return g;
    }),
  );
}

/** Букет: стебли, бумажный кулёк, цветы и листья. Начало координат — там, где держит рука */
const bouquet = once(() => {
  const stem = new THREE.CylinderGeometry(0.003, 0.003, 0.2, 5);
  const bloom = new THREE.IcosahedronGeometry(0.026, 1);
  const eye = new THREE.IcosahedronGeometry(0.009, 0);
  const leaf = new THREE.SphereGeometry(0.02, 6, 4).scale(0.6, 1.6, 0.18);
  const petals = [0xf7f2e8, 0xb3243a, 0xf2b6c1];
  const details: Detail[] = [[new THREE.CylinderGeometry(0.062, 0.016, 0.15, 14, 1, true), 0xefe6d2, [0, 0.035, 0]]];
  for (let i = 0; i < 3; i++) details.push([stem, 0x3f6a3a, [Math.cos(i * 2.1) * 0.008, -0.04, Math.sin(i * 2.1) * 0.008]]);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const far = i ? 0.02 + (i % 2) * 0.026 : 0;
    const [x, y, z] = [Math.cos(a) * far, 0.14 - far * 0.45, Math.sin(a) * far];
    details.push([bloom, petals[i % 3], [x, y, z]], [eye, 0xe8c36a, [x * 1.12, y + 0.021, z * 1.12]]);
  }
  for (let i = 0; i < 6; i++) details.push([leaf, 0x3f6a3a, [Math.cos(i * 1.05) * 0.058, 0.11, Math.sin(i * 1.05) * 0.058], [0.9, Math.PI / 2 - i * 1.05]]);
  return new THREE.Mesh(glue(details), solid(0xffffff, { vertexColors: true, side: THREE.DoubleSide }));
});

/** Коробочка для кольца: бархат, светлая подушечка, крышка на петле сзади. Начало координат — дно */
const velvet = once(() => solid(0x5a1524, { roughness: 0.95 }));
const satin = once(() => solid(0xf3ead9, { roughness: 0.6 }));
const jewel = once(() => {
  const half = new THREE.BoxGeometry(0.056, 0.026, 0.056).translate(0, 0.013, 0);
  const pad = new THREE.BoxGeometry(0.046, 0.004, 0.046).translate(0, 0.026, 0);
  const band = new THREE.TorusGeometry(0.0105, 0.0016, 8, 28).translate(0, 0.034, 0);
  return { half, pad, band };
});
function ringBox() {
  const { half, pad, band } = jewel();
  const root = new THREE.Group();
  const lid = new THREE.Group();
  // крышка откидывается к тому, кто дарит: кольцо видно второму
  lid.position.set(0, 0.027, 0.028);
  const top = new THREE.Mesh(half, velvet());
  top.position.set(0, 0, -0.028);
  const lining = new THREE.Mesh(pad, satin());
  lining.position.set(0, -0.026, -0.028);
  lid.add(top, lining);
  const ring = new THREE.Mesh(band, gold());
  root.add(new THREE.Mesh(half, velvet()), new THREE.Mesh(pad, satin()), ring, lid);
  root.scale.setScalar(1.25); // чуть крупнее настоящей, чтобы кольцо было видно с телефона
  return { root, lid, ring };
}

/** Искры бенгальского огня: каждая летит от кончика палочки и гаснет; место считается от времени */
const spark = once(() => {
  const time = { value: 0 };
  const COUNT = 70;
  const seed = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    const [a, z, phase] = [i * 2.39996, 1 - (2 * (i + 0.5)) / COUNT, ((Math.sin(i * 91.17) * 43758.5453) % 1 + 1) % 1];
    seed.set([Math.cos(a) * Math.sqrt(1 - z * z) * (0.5 + phase), z * (0.5 + phase), phase], i * 3);
  }
  const geo = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(seed, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: { time },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: `uniform float time; varying float a;
void main() {
  float age = fract(time * 2.3 + position.z * 7.);
  float dz = sqrt(max(0., 1. - position.x * position.x - position.y * position.y)) * (fract(position.z * 13.) < .5 ? -1. : 1.);
  vec3 p = vec3(position.x, position.y, dz * .6) * age * .085 - vec3(0., age * age * .03, 0.);
  vec4 m = modelViewMatrix * vec4(p, 1.);
  a = 1. - age;
  gl_PointSize = clamp((1. - age * .6) * 12. / -m.z, 1., 9.);
  gl_Position = projectionMatrix * m;
}`,
    fragmentShader: `varying float a;
void main() {
  float d = length(gl_PointCoord - .5) * 2.;
  gl_FragColor = vec4(mix(vec3(1., .55, .15), vec3(1., .97, .85), a) * a * max(1. - d * d, 0.), 1.);
  #include <colorspace_fragment>
}`,
  });
  const stick = glue([
    [new THREE.CylinderGeometry(0.0022, 0.0022, 0.26, 5), 0x4a4038, [0, 0.09, 0]],
    [new THREE.CylinderGeometry(0.004, 0.004, 0.07, 6), 0xffb86a, [0, 0.2, 0]],
  ]);
  return { time, geo, mat, stick, metal: solid(0xffffff, { vertexColors: true, metalness: 0.2 }) };
});

function sparkler() {
  const s = spark();
  const group = new THREE.Group();
  const sparks = new THREE.Points(s.geo, s.mat);
  sparks.frustumCulled = false;
  sparks.renderOrder = 4;
  sparks.position.y = 0.235;
  return group.add(new THREE.Mesh(s.stick, s.metal), sparks);
}

/** Все вещи разом: по ним материалы готовятся заранее, чтобы первая увиденная вещь не подвесила кадр */
export const gearSample = () => new THREE.Group().add(bouquet().clone(), sparkler(), ringBox().root, new THREE.Mesh(new THREE.TorusGeometry(0.01, 0.001, 8, 24), gold()));

/** где вещь лежит в правой ладони, от запястья, м; у левой x зеркальный. Букет толще палочки, поэтому дальше от ладони */
const STICK = new THREE.Vector3(-0.026, -0.085, 0.004);
const STEMS = new THREE.Vector3(0.034, -0.085, 0.004);
const CASE = new THREE.Vector3(0, -0.1, 0);
const UP = new THREE.Vector3(0, 0, 1);

export function createGear(root: THREE.Object3D, bone: Record<string, THREE.Object3D>, spot: RingSpot | undefined): Gear {
  let mask = 0;
  let ring: THREE.Mesh | null = null;
  let close = true;
  let flowers: THREE.Object3D | null = null;
  let fire: THREE.Object3D | null = null;
  let shown: ReturnType<typeof ringBox> | null = null;
  let holds: Box | undefined;
  const dir = new THREE.Vector3();
  const place = (thing: THREE.Object3D, wrist: THREE.Object3D, palm: THREE.Vector3) => {
    wrist.updateWorldMatrix(true, false);
    thing.position.copy(palm).applyMatrix4(wrist.matrixWorld);
    root.worldToLocal(thing.position);
  };
  const toggle = (now: THREE.Object3D | null, on: boolean, make: () => THREE.Object3D) => {
    if (on) {
      if (!now) root.add((now = make()));
      return now;
    }
    now?.removeFromParent();
    return null;
  };
  return {
    get mask() {
      return mask;
    },
    wear(next) {
      mask = next;
      flowers = toggle(flowers, !!(mask & GEAR.bouquet), () => bouquet().clone());
      fire = toggle(fire, !!(mask & GEAR.sparkler), sparkler);
      if (mask & GEAR.ring && spot && !ring) {
        ring = new THREE.Mesh(new THREE.TorusGeometry(spot.r + 0.0007, 0.0013, 8, 24), gold());
        ring.visible = close;
        bone.wristR.add(ring);
      } else if (!(mask & GEAR.ring) && ring) {
        ring.removeFromParent();
        ring.geometry.dispose();
        ring = null;
      }
    },
    box(now) {
      holds = now;
      if (now && !shown) root.add((shown = ringBox()).root);
      if (shown) shown.root.visible = !!now;
    },
    detailed(yes) {
      close = yes;
      if (ring) ring.visible = yes;
    },
    update(time, { palm, point, grip }, busy) {
      if (ring && spot) {
        // палец сгибается вместе с формой кисти, кольцо идёт за ним
        const [base, shut, pointing, holding] = spot.at;
        const mix = (i: number) => base[i] + (shut[i] - base[i]) * palm + (pointing[i] - base[i]) * point + (holding[i] - base[i]) * grip;
        ring.position.set(mix(0), mix(1), mix(2));
        ring.quaternion.setFromUnitVectors(UP, dir.set(mix(3), mix(4), mix(5)).normalize());
      }
      if (shown && holds) {
        place(shown.root, holds.hand === "L" ? bone.wristL : bone.wristR, CASE);
        shown.root.position.y += 0.012;
        shown.lid.rotation.x = holds.open * 1.75;
        shown.ring.visible = holds.ring;
      }
      const free = busy < 0.3;
      if (flowers) {
        flowers.visible = free;
        place(flowers, bone.wristL, STEMS);
        flowers.rotation.set(-0.15, 0, 0.2);
        flowers.translateY(0.035);
      }
      if (fire) {
        fire.visible = free;
        place(fire, bone.wristR, STICK);
        fire.rotation.set(-0.35, 0, -0.2);
        spark().time.value = time;
      }
    },
  };
}
