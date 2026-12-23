import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { Hero } from "@/lib/walk";
import { dimmable } from "./lamps";
import { living } from "./shaders";
import { modelUrl } from "./venue-model";

/**
 * Люди (scripts/blender/build_people.py): гости на занятых местах и персонаж прогулки.
 * Фигуры собирательные: какая сидит на месте, зависит только от номера места, не от данных гостя.
 */
const GUESTS = ["a", "b", "c", "d", "e", "f"] as const;

/** Часть фигуры: тело или мягкие волоски (брови, ресницы) */
type Part = { geometry: THREE.BufferGeometry; material: THREE.Material };
/** подробная фигура, средняя и облегчённая для дальних столов */
export type Guest = { near: Part[]; far: Part[]; low: Part[] };

const file = (name: string) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(modelUrl(`person_${name}.glb`));

function dress(old: THREE.Material): THREE.Material {
  const { map, transparent } = old as THREE.MeshStandardMaterial;
  if (map) map.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, side: THREE.DoubleSide, roughness: 0.78, metalness: 0 });
  if (transparent) Object.assign(m, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  else Object.assign(m, { alphaTest: 0.4, alphaToCoverage: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor }); // пряди волос с мягким краем
  living(m);
  return dimmable(m);
}

const meshesOf = (o: THREE.Object3D | undefined) => {
  const res: THREE.Mesh[] = [];
  o?.traverse((c) => c instanceof THREE.Mesh && res.push(c));
  return res;
};

/** Координаты в файле сжаты целыми числами; для копий по залу переводим их в метры. */
function parts(root: THREE.Object3D, name: string, made: Map<THREE.Material, THREE.Material>): Part[] {
  return meshesOf(root.getObjectByName(name)).map((mesh) => {
    const src = mesh.geometry;
    const g = new THREE.BufferGeometry();
    const normals = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    const v = new THREE.Vector3();
    const n = src.attributes.position.count;
    const [pos, nor] = [new Float32Array(n * 3), new Float32Array(n * 3)];
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(src.attributes.position, i).applyMatrix4(mesh.matrixWorld).toArray(pos, i * 3);
      v.fromBufferAttribute(src.attributes.normal, i).applyMatrix3(normals).normalize().toArray(nor, i * 3);
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    g.setAttribute("uv", src.attributes.uv);
    g.setAttribute("color", src.attributes.color);
    g.setIndex(src.index);
    const old = mesh.material as THREE.Material;
    if (!made.has(old)) made.set(old, dress(old));
    return { geometry: g, material: made.get(old)! };
  });
}

export async function loadGuests(): Promise<Guest[]> {
  return Promise.all(
    GUESTS.map(async (name) => {
      const { scene } = await file(name);
      scene.updateMatrixWorld(true);
      const made = new Map<THREE.Material, THREE.Material>();
      return { near: parts(scene, `sit_${name}`, made), far: parts(scene, `sit_${name}_far`, made), low: parts(scene, `sit_${name}_low`, made) };
    }),
  );
}

/** Насколько человек сел, пригнулся, оторвался от пола, держится за спинку стула, молится и машет рукой, 0…1 */
export type Act = { sit: number; low: number; air: number; hold: number; pray: number; wave: number };
const STILL: Act = { sit: 0, low: 0, air: 0, hold: 0, pray: 0, wave: 0 };
/** Шаг анимации: way — пройдено метров, pace — скорость м/с, time — с */
type PoseFn = (way: number, pace: number, time: number, act?: Act) => void;

export type Avatar = {
  root: THREE.Group;
  pose: PoseFn;
  /** чужими глазами человек виден целиком, своими — без головы: камера на её месте. Тень и отражение всегда полные */
  headless(yes: boolean): void;
  dispose(): void;
};

/** Голову и шею можно не рисовать: доля вершины, которую они ведут, записана в атрибут */
function beheadable(mesh: THREE.SkinnedMesh, neck: THREE.Object3D, off: { value: number }) {
  const top = new Set<THREE.Object3D>();
  neck.traverse((b) => void top.add(b));
  const owns = mesh.skeleton.bones.map((b) => top.has(b));
  const { skinIndex, skinWeight, position } = mesh.geometry.attributes;
  const share = new Float32Array(position.count);
  for (let i = 0; i < share.length; i++) for (let k = 0; k < 4; k++) if (owns[skinIndex.getComponent(i, k)]) share[i] += skinWeight.getComponent(i, k);
  mesh.geometry.setAttribute("aHead", new THREE.BufferAttribute(share, 1));
  const m = mesh.material as THREE.Material;
  const lively = m.onBeforeCompile;
  m.onBeforeCompile = (sh, renderer) => {
    lively.call(m, sh, renderer);
    sh.uniforms.uHeadless = off;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aHead;\nvarying float vHead;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvHead = aHead;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vHead;\nuniform float uHeadless;").replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif (vHead * uHeadless > 0.4) discard;");
  };
  m.customProgramCacheKey = () => "avatar";
}

const GREET = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.45, 0, 1.25));
const greet = new THREE.Quaternion();
const turned = new THREE.Euler();

const JOINTS = ["root", "spine03", "spine01", "neck01", "head", ...["L", "R"].flatMap((s) => ["upperarm01", "lowerarm01", "wrist", "upperleg01", "lowerleg01", "foot", "toe1-1"].map((b) => b + s))];

/** Ладони сложены у груди: повороты плеча, предплечья и кисти, чтобы запястье пришло в нужную точку. Локоть смотрит вниз и в сторону. */
function foldedArm(bone: Record<string, THREE.Object3D>, s: "L" | "R") {
  const out = s === "L" ? -1 : 1;
  const [upper, lower, wrist] = [bone[`upperarm01${s}`], bone[`lowerarm01${s}`], bone[`wrist${s}`]];
  const shoulder = upper.position.clone().add(upper.parent!.position);
  const at = new THREE.Vector3(out * 0.034, shoulder.y - 0.16, -0.29).sub(shoulder);
  const [a, b, d] = [lower.position.length(), wrist.position.length(), at.length()];
  const along = (a * a - b * b + d * d) / (2 * d);
  const dir = at.clone().normalize();
  const pole = new THREE.Vector3(out * 0.55, -1, 0.1).projectOnPlane(dir).normalize();
  const elbow = dir.clone().multiplyScalar(along).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - along * along)));
  /** ближайший к наклону вперёд на tilt поворот, при котором кость смотрит вдоль to */
  const aim = (from: THREE.Vector3, to: THREE.Vector3, tilt: number) => {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tilt);
    return new THREE.Quaternion().setFromUnitVectors(from.clone().normalize().applyQuaternion(q), to.clone().normalize()).multiply(q);
  };
  const up = aim(lower.position, elbow, 0.3);
  const fore = aim(wrist.position, at.clone().sub(elbow), 1.9);
  const hand = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 2.55);
  return { up, fore: up.clone().invert().multiply(fore), hand: fore.clone().invert().multiply(hand) };
}

const bonesOf = (scene: THREE.Object3D): Record<string, THREE.Object3D> => Object.fromEntries(JOINTS.map((j) => [j, scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(j))!]));
const seatedOut = (scene: THREE.Object3D) => {
  const sitting: THREE.Object3D[] = [];
  scene.traverse((o) => void (o.name.startsWith("sit_") && sitting.push(o)));
  sitting.forEach((o) => o.removeFromParent());
};

/** Скелет стоящей фигуры → функция, которая ставит его в нужную позу */
function animate(bone: Record<string, THREE.Object3D>): PoseFn {
  const rest = bone.root.position.clone();
  const [hipY, kneeY] = [bone.lowerleg01L.position.length(), bone.footL.position.length()];

  const folded = { L: foldedArm(bone, "L"), R: foldedArm(bone, "R") };

  const pose: PoseFn = (way, pace, time, { sit, low, air, hold, pray, wave } = STILL) => {
    const go = Math.min(1, pace / 1.1) * (1 - air * 0.7);
    const run = THREE.MathUtils.smoothstep(pace, 1.5, 2.2);
    const a = (way / (1.42 + run * 0.6)) * Math.PI * 2;
    const swing = go * (0.4 + run * 0.28);
    let longest = 0;
    for (const [s, k] of [["L", 1], ["R", -1]] as const) {
      const f = a + (k < 0 ? Math.PI : 0);
      const hip = Math.sin(f) * swing + go * (0.05 + run * 0.16) + sit * 1.4 + low * 0.78 + air * (k > 0 ? 0.55 : 0.1);
      // колено сгибается, когда нога переносится вперёд
      const lift = Math.max(0, Math.cos(f + 0.45));
      const knee = go * (0.1 + run * 0.22 + lift * lift * (0.95 + run * 0.65)) + sit * 1.42 + low * 1.35 + air * (k > 0 ? 0.95 : 0.6);
      bone[`upperleg01${s}`].rotation.set(hip, 0, 0);
      bone[`lowerleg01${s}`].rotation.set(-knee, 0, 0);
      const push = go * Math.max(0, -Math.sin(f - 0.35)) * (1 - lift) * 0.42;
      bone[`foot${s}`].rotation.set((knee - hip) * 0.85 - push, 0, 0);
      bone[`toe1-1${s}`].rotation.set(push * 1.1, 0, 0);
      longest = Math.max(longest, hipY * Math.cos(hip) + kneeY * Math.cos(hip - knee));
      const arm = -Math.sin(f - 0.15) * go * (0.36 + run * 0.4);
      bone[`upperarm01${s}`].rotation.set(arm + run * 0.1 + sit * 0.32 + low * 0.25 + air * 0.35 + hold * 0.62, 0, -k * go * 0.03);
      bone[`lowerarm01${s}`].rotation.set(go * (0.16 + run * 1.15) + Math.max(0, arm) * 0.5 + sit * 0.95 + low * 0.5 + air * 0.4 + hold * 0.4, 0, 0);
      bone[`wrist${s}`].rotation.set(0, 0, 0);
      if (wave && s === "R") {
        // локоть в стороне, ладонь у головы, предплечье качается из стороны в сторону
        bone.upperarm01R.quaternion.slerp(GREET, wave);
        bone.lowerarm01R.quaternion.slerp(greet.setFromEuler(turned.set(0.25, 0, 1.45 + Math.sin(time * 9) * 0.35)), wave);
      }
      if (pray) {
        bone[`upperarm01${s}`].quaternion.slerp(folded[s].up, pray);
        bone[`lowerarm01${s}`].quaternion.slerp(folded[s].fore, pray);
        bone[`wrist${s}`].quaternion.slerp(folded[s].hand, pray);
      }
    }
    const calm = 1 - go;
    const breath = Math.sin(time * 1.7) * calm;
    // таз опускается ровно настолько, чтобы опорная нога стояла на полу
    bone.root.position.set(rest.x + Math.sin(a) * go * 0.018 + Math.sin(time * 0.55) * calm * 0.008, rest.y + longest - hipY - kneeY + run * Math.abs(Math.cos(a)) * 0.05, rest.z);
    bone.root.rotation.set(0, Math.sin(a) * go * 0.09, Math.cos(a) * go * 0.022);
    bone.spine03.rotation.set(-go * 0.035 - run * 0.13 - low * 0.35 + breath * 0.008, -Math.sin(a) * go * 0.1, -Math.cos(a) * go * 0.02);
    bone.spine01.rotation.set(breath * 0.012, -Math.sin(a) * go * 0.08, 0);
    bone.neck01.rotation.set(run * 0.06 - pray * 0.2, Math.sin(a) * go * 0.05, 0);
    bone.head.rotation.set(run * 0.06 - breath * 0.012 - pray * 0.3, Math.sin(time * 0.31) * calm * 0.12 * (1 - pray), 0);
  };
  pose(0, 0, 0);
  return pose;
}

export async function loadAvatar(name: Hero): Promise<Avatar> {
  const { scene } = await file(name);
  const root = new THREE.Group();
  seatedOut(scene);
  scene.getObjectByName(`walk_${name}_far`)?.removeFromParent();
  const body = meshesOf(scene.getObjectByName(`walk_${name}`));
  const bone = bonesOf(scene);
  const off = { value: 0 };
  for (const m of body) {
    m.material = dress(m.material as THREE.Material);
    if (m instanceof THREE.SkinnedMesh) beheadable(m, bone.neck01, off);
    m.castShadow = !(m.material as THREE.Material).transparent;
    m.frustumCulled = false; // скелет выводит фигуру за рамки исходной позы
  }
  root.add(scene);
  return {
    root,
    pose: animate(bone),
    headless: (yes) => void (off.value = yes ? 1 : 0),
    dispose() {
      for (const m of body) {
        m.geometry.dispose();
        const mat = m.material as THREE.MeshStandardMaterial;
        mat.map?.dispose();
        mat.dispose();
      }
    },
  };
}

/** Другой человек на прогулке. Сетки, картинка и материал у всех общие, свой только скелет */
export type Figure = { root: THREE.Object3D; pose: PoseFn; /** рядом — подробная фигура, дальше — облегчённая */ detailed(yes: boolean): void; dispose(): void };
export type FigureKit = { sample: THREE.Object3D; make(): Figure; dispose(): void };

export async function loadFigures(name: Hero): Promise<FigureKit> {
  const { scene } = await file(name);
  seatedOut(scene);
  const made = new Map<THREE.Material, THREE.Material>();
  const all = meshesOf(scene);
  for (const m of all) {
    const old = m.material as THREE.Material;
    if (!made.has(old)) made.set(old, dress(old));
    m.material = made.get(old)!;
    m.frustumCulled = false;
  }
  return {
    sample: scene,
    make() {
      const root = clone(scene);
      const [near, far] = [root.getObjectByName(`walk_${name}`)!, root.getObjectByName(`walk_${name}_far`)!];
      return {
        root,
        pose: animate(bonesOf(root)),
        detailed(yes) {
          near.visible = yes;
          far.visible = !yes;
        },
        dispose: () => meshesOf(root).forEach((m) => m instanceof THREE.SkinnedMesh && m.skeleton.dispose()),
      };
    },
    dispose() {
      all.forEach((m) => m.geometry.dispose());
      made.forEach((m) => {
        (m as THREE.MeshStandardMaterial).map?.dispose();
        m.dispose();
      });
    },
  };
}
