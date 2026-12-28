import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { load } from "./venue-model";

/** Машины из scripts/blender/cars.py: краска, стекло и хром отражают зимнее небо и фонари */
export const CAR_KINDS = ["sedan", "hatch", "suv", "van", "sport"] as const;
export type CarKind = (typeof CAR_KINDS)[number];
export type CarKit = Record<CarKind, { material: string; geometry: THREE.BufferGeometry }[]>;

export async function loadCars(): Promise<CarKit> {
  const root = await load("cars");
  root.updateMatrixWorld(true);
  const kit = Object.fromEntries(CAR_KINDS.map((k) => [k, []])) as unknown as CarKit;
  const v = new THREE.Vector3();
  const n = new THREE.Matrix3();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const [kind, material] = o.name.split("_") as [CarKind, string];
    if (!kit[kind]) return;
    // в файле координаты сжаты: разворачиваем в метры
    const src = o.geometry as THREE.BufferGeometry;
    n.getNormalMatrix(o.matrixWorld);
    const count = src.attributes.position.count;
    const [at, way] = [new Float32Array(count * 3), new Float32Array(count * 3)];
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(src.attributes.position, i).applyMatrix4(o.matrixWorld).toArray(at, i * 3);
      v.fromBufferAttribute(src.attributes.normal, i).applyMatrix3(n).normalize().toArray(way, i * 3);
    }
    const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(at, 3)).setAttribute("normal", new THREE.BufferAttribute(way, 3));
    geometry.setIndex(src.index);
    kit[kind].push({ material, geometry });
  });
  return kit;
}

/** Что отражается в кузове: вечернее небо, тёплый горизонт, фонари и снег под колёсами */
let sky: THREE.Texture | null = null;
function surroundings() {
  if (sky) return sky;
  const c = document.createElement("canvas");
  [c.width, c.height] = [512, 256];
  const x = c.getContext("2d")!;
  const g = x.createLinearGradient(0, 0, 0, 256);
  for (const [at, color] of [[0, "#18224a"], [0.22, "#5566a8"], [0.3, "#c6d2f2"], [0.36, "#4a5388"], [0.46, "#d9a3a0"], [0.495, "#fff0d4"], [0.52, "#23283a"], [0.6, "#b9c6e4"], [1, "#4d5874"]] as const) g.addColorStop(at, color);
  x.fillStyle = g;
  x.fillRect(0, 0, 512, 256);
  // дома и деревья тёмными силуэтами: по ним видно, что отражение живое
  x.fillStyle = "#1c2033";
  for (let i = 0; i < 26; i++) x.fillRect(i * 20 + ((i * 7) % 11), 128 - ((i * 13) % 22), 9 + ((i * 5) % 8), (i * 13) % 22);
  for (let i = 0; i < 14; i++) {
    const [u, v] = [(i * 37 + 11) % 512, 96 + ((i * 29) % 28)];
    const glow = x.createRadialGradient(u, v, 0, u, v, 15);
    glow.addColorStop(0, "#fff6dc");
    glow.addColorStop(0.3, "#ffc46c");
    glow.addColorStop(1, "rgba(255,170,80,0)");
    x.fillStyle = glow;
    x.fillRect(u - 15, v - 15, 30, 30);
  }
  sky = new THREE.CanvasTexture(c);
  sky.mapping = THREE.EquirectangularReflectionMapping;
  sky.colorSpace = THREE.SRGBColorSpace;
  return sky;
}

type Look = Partial<THREE.MeshStandardMaterialParameters> & { color: number };
const LOOKS: Record<string, Look> = {
  glass: { color: 0x3d4a66, metalness: 1, roughness: 0.04, envMapIntensity: 1.5 },
  trim: { color: 0x17181b, metalness: 0.1, roughness: 0.6 },
  chrome: { color: 0xd5dae0, metalness: 1, roughness: 0.14, envMapIntensity: 1.6 },
  rubber: { color: 0x141416, metalness: 0, roughness: 0.92 },
  alloy: { color: 0xaab0b8, metalness: 0.95, roughness: 0.3, envMapIntensity: 1.4 },
  lamp: { color: 0xfff2d6, metalness: 0.2, roughness: 0.15, emissive: 0xffd9a0, emissiveIntensity: 0.85 },
  tail: { color: 0x7a0c08, metalness: 0.3, roughness: 0.2, emissive: 0xc01608, emissiveIntensity: 0.55 },
  brake: { color: 0xff3a24, metalness: 0.2, roughness: 0.2, emissive: 0xff2410, emissiveIntensity: 2.4 },
  snow: { color: 0xc3cfe6, metalness: 0, roughness: 0.95 },
};
const made = new Map<string, THREE.Material>();

export function carMaterial(name: string, paint: number): THREE.Material {
  const key = name === "paint" ? `paint${paint}` : name;
  let m = made.get(key);
  if (!m) {
    const common = { envMap: surroundings(), side: THREE.DoubleSide };
    // краска с лаком: под лаком цвет, по лаку бежит отражение
    m = name === "paint" ? new THREE.MeshPhysicalMaterial({ ...common, color: paint, metalness: 0.5, roughness: 0.34, envMapIntensity: 1.3, clearcoat: 1, clearcoatRoughness: 0.03 }) : new THREE.MeshStandardMaterial({ ...common, ...LOOKS[name] });
    // изнутри краски не видно: потолок и стойки в салоне тёмные
    if (name === "paint")
      m.onBeforeCompile = (sh) => void (sh.fragmentShader = sh.fragmentShader.replace("#include <dithering_fragment>", "#include <dithering_fragment>\n  if (!gl_FrontFacing) gl_FragColor = vec4(0.012, 0.012, 0.015, 1.0);"));
    made.set(key, m);
  }
  return m;
}

/** Мягкая тень под днищем: без неё машина висит над снегом */
let shade: { geometry: THREE.PlaneGeometry; material: THREE.MeshBasicMaterial } | null = null;
export function carShadow() {
  if (shade) return shade;
  const c = document.createElement("canvas");
  [c.width, c.height] = [128, 64];
  const x = c.getContext("2d")!;
  x.filter = "blur(8px)";
  x.fillStyle = "rgba(0,0,0,.85)";
  x.beginPath();
  x.roundRect(14, 12, 100, 40, 16);
  x.fill();
  const geometry = new THREE.PlaneGeometry(5.6, 2.5).rotateX(-Math.PI / 2).translate(0, 0.012, 0);
  const material = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
  return (shade = { geometry, material });
}

export function buildCar(kit: CarKit, kind: CarKind, paint: number): THREE.Group {
  const group = new THREE.Group();
  for (const p of kit[kind]) {
    const mesh = new THREE.Mesh(p.geometry, carMaterial(p.material, paint));
    mesh.name = p.material;
    group.add(mesh);
  }
  const { geometry, material } = carShadow();
  group.add(new THREE.Mesh(geometry, material));
  return group;
}

/** Где в машине глаза водителя (вперёд и вверх, м) и где кончается капот салона */
export const SEAT: Record<"sedan" | "sport", { eye: number; up: number; dash: number; belt: number }> = {
  sedan: { eye: -0.2, up: 1.24, dash: 0.62, belt: 0.92 },
  sport: { eye: -0.3, up: 1.1, dash: 0.55, belt: 0.77 },
};

/** Шкалы за рулём: рисуются один раз на холсте и светятся сами */
function gauges() {
  const c = document.createElement("canvas");
  [c.width, c.height] = [256, 96];
  const x = c.getContext("2d")!;
  x.fillStyle = "#0a0d12";
  x.fillRect(0, 0, 256, 96);
  for (const cx of [72, 184]) {
    x.strokeStyle = "#8fd3ff";
    x.lineWidth = 4;
    x.beginPath();
    x.arc(cx, 56, 36, Math.PI * 0.8, Math.PI * 2.2);
    x.stroke();
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI * (0.8 + (1.4 * i) / 8);
      x.beginPath();
      x.moveTo(cx + Math.cos(a) * 28, 56 + Math.sin(a) * 28);
      x.lineTo(cx + Math.cos(a) * 34, 56 + Math.sin(a) * 34);
      x.stroke();
    }
    x.strokeStyle = "#ff6a4d";
    x.beginPath();
    x.moveTo(cx, 56);
    x.lineTo(cx - 20, 40);
    x.stroke();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}
let dials: THREE.MeshBasicMaterial | null = null;

/** Салон для вида изнутри: торпедо, шкалы, экран, зеркало, сиденья и руль. wheel — сам руль, его крутят */
export function cockpit(kind: "sedan" | "sport"): { group: THREE.Group; wheel: THREE.Object3D } {
  const s = SEAT[kind];
  const group = new THREE.Group();
  const trim = carMaterial("trim", 0);
  const chrome = carMaterial("chrome", 0);
  const soft = (l: number, h: number, w: number, r: number, x: number, y: number, z: number, m: THREE.Material = trim) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(l, h, w, 3, r), m);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  soft(0.34, 0.14, 1.62, 0.06, s.dash, s.belt - 0.07, 0);
  // козырёк над шкалами
  soft(0.2, 0.05, 0.42, 0.02, s.dash - 0.12, s.belt + 0.075, -0.38);
  dials ??= new THREE.MeshBasicMaterial({ map: gauges() });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.12), dials);
  face.position.set(s.dash - 0.18, s.belt - 0.01, -0.38);
  face.rotation.y = -Math.PI / 2;
  group.add(face);
  // экран посередине и хромовая полоса вдоль торпедо
  soft(0.03, 0.14, 0.3, 0.012, s.dash - 0.17, s.belt + 0.03, 0.08);
  soft(0.02, 0.012, 1.5, 0.005, s.dash - 0.175, s.belt - 0.085, 0, chrome);
  // тоннель между сиденьями
  soft(0.8, 0.14, 0.22, 0.05, s.eye + 0.2, s.belt - 0.3, 0);
  for (const z of [-0.38, 0.38]) soft(0.14, 0.55, 0.44, 0.06, s.eye - 0.25, s.belt - 0.12, z);
  // зеркало заднего вида
  soft(0.03, 0.05, 0.17, 0.012, s.eye + 0.5, s.up + 0.13, 0);
  const column = new THREE.Group();
  column.position.set(s.eye + 0.55, s.up - 0.33, -0.38);
  column.rotation.z = 0.35;
  const wheel = new THREE.Group();
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.024, 14, 40).rotateY(Math.PI / 2), trim));
  wheel.add(new THREE.Mesh(new RoundedBoxGeometry(0.02, 0.035, 0.32, 2, 0.008), chrome));
  wheel.add(new THREE.Mesh(new RoundedBoxGeometry(0.035, 0.1, 0.12, 3, 0.016), trim));
  column.add(wheel);
  group.add(column);
  group.visible = false;
  return { group, wheel };
}
