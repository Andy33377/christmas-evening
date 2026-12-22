import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { layoutHash } from "@/lib/venue";

/**
 * Модели из Blender (scripts/blender: build_venue.py — зал, winter.py — церковь снаружи). Свет уже запечён в цвет,
 * поэтому материалы без освещения и без тонмаппинга: на телефоне это дешевле всего.
 */
export type VenueModel = { root: THREE.Object3D; /** колонны и комнаты: сверху показываются в разрезе */ inner: THREE.Material[]; top: THREE.Object3D[]; chair: THREE.BufferGeometry };
export type Exterior = { root: THREE.Object3D; roof: THREE.Object3D; materials: (THREE.MeshBasicMaterial | THREE.PointsMaterial)[]; roofMaterial: THREE.MeshBasicMaterial };

const HASH = layoutHash();
const load = async (name: string, v = HASH) => (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`/models/${name}.glb?v=${v}`)).scene;

export function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,240,205,1)");
  g.addColorStop(0.25, "rgba(255,214,140,.55)");
  g.addColorStop(1, "rgba(255,200,120,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Листья, ткань, балдахин — тонкие поверхности: их видно с обеих сторон. Стены — только изнутри. */
const THIN = /^(DECOR|TOP|DETAILS)/;

/** Заменить материалы экспорта на «цвет как есть»; точки превратить в огоньки. */
function flatten(root: THREE.Object3D): THREE.MeshBasicMaterial[] {
  const made: THREE.MeshBasicMaterial[] = [];
  const points = new THREE.PointsMaterial({ map: glowTexture(), size: 0.085, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffdf9e, toneMapped: false });
  const stray: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Points) {
      if (o.name.startsWith("LIGHTS")) o.material = points;
      else stray.push(o); // одиночные вершины, оставшиеся после экспорта
    } else if (o instanceof THREE.Mesh) {
      const old = o.material as THREE.MeshStandardMaterial;
      const m = new THREE.MeshBasicMaterial({ map: old.map, vertexColors: !!o.geometry.attributes.color, side: THIN.test(o.name) ? THREE.DoubleSide : old.side, toneMapped: false });
      if (m.map) m.map.anisotropy = 8;
      o.material = m;
      old.dispose();
      made.push(m);
    }
  });
  stray.forEach((o) => o.removeFromParent());
  return made;
}

/** null — модель запечена под другую расстановку столов: показывать её нельзя. */
export async function loadVenue(): Promise<VenueModel | null> {
  const root = await load("venue");
  const floor = root.getObjectByName("FLOOR");
  const chair = root.getObjectByName("chair") as THREE.Mesh | undefined;
  if (floor?.userData.layout !== HASH || !chair) return null;
  root.updateMatrixWorld(true);
  // координаты сжаты целыми числами: переводим стул в метры и считаем нормали для граней
  const chairGeo = new THREE.BufferGeometry();
  const src = chair.geometry.index ? chair.geometry.toNonIndexed() : chair.geometry;
  const pos = new Float32Array(src.attributes.position.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.length / 3; i++) v.fromBufferAttribute(src.attributes.position, i).applyMatrix4(chair.matrixWorld).toArray(pos, i * 3);
  chairGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  // мягкая тень книзу: стулья не выглядят плоскими, хотя свет в сцене без теней
  const tint = src.attributes.color;
  const colors = new Float32Array(pos.length);
  for (let i = 0; i < pos.length / 3; i++) {
    const shade = 0.42 + 0.58 * THREE.MathUtils.smoothstep(pos[i * 3 + 1], 0.38, 0.86);
    for (let k = 0; k < 3; k++) colors[i * 3 + k] = shade * (tint ? tint.getComponent(i, k) : 1);
  }
  chairGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  chair.removeFromParent();
  flatten(root);
  // экспорт может разбить объект на несколько сеток, поэтому собираем материалы со всей ветки
  const inner: THREE.Material[] = [];
  root.getObjectByName("INNER")?.traverse((o) => o instanceof THREE.Mesh && inner.push(o.material));
  return { root, chair: toCreasedNormals(chairGeo, 1), inner, top: root.children.filter((o) => o.name === "TOP" || o.name === "LIGHTS_TOP") };
}

export async function loadExterior(): Promise<Exterior> {
  const root = await load("exterior", "winter");
  const materials: Exterior["materials"] = flatten(root);
  root.traverse((o) => {
    if (!(o instanceof THREE.Points)) return;
    const m = o.material as THREE.PointsMaterial; // гирлянды и ёлка видны издалека, поэтому крупнее
    m.size = 0.34;
    m.fog = false;
    m.blending = THREE.AdditiveBlending;
    m.depthWrite = false;
    if (!materials.includes(m)) materials.push(m);
  });
  const roof = root.getObjectByName("ROOF") as THREE.Mesh;
  // фасад стоит за сценой: окна с улицы справа, а из зала — слева, как на фотографиях
  root.rotation.y = Math.PI;
  root.position.y = -0.04; // пол зала чуть выше газона, чтобы поверхности не мерцали
  return { root, roof, materials, roofMaterial: roof.material as THREE.MeshBasicMaterial };
}
