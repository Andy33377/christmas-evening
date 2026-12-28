import * as THREE from "three";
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

/** Приборная панель и руль для вида из салона. wheel — сам руль, его крутят */
export function cockpit(kind: "sedan" | "sport"): { group: THREE.Group; wheel: THREE.Object3D } {
  const s = SEAT[kind];
  const group = new THREE.Group();
  const trim = carMaterial("trim", 0);
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 1.62), trim);
  dash.position.set(s.dash, s.belt - 0.06, 0);
  const hump = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.36), trim);
  hump.position.set(s.dash - 0.1, s.belt + 0.02, -0.38);
  const column = new THREE.Group();
  column.position.set(s.eye + 0.55, s.up - 0.33, -0.38);
  column.rotation.z = 0.35;
  const wheel = new THREE.Group();
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 10, 28).rotateY(Math.PI / 2), trim));
  wheel.add(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.035, 0.32), carMaterial("chrome", 0)));
  wheel.add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, 0.09), trim));
  column.add(wheel);
  group.add(dash, hump, column);
  group.visible = false;
  return { group, wheel };
}
