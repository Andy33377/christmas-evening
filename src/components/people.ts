import * as THREE from "three";
import { FLAT } from "@/lib/hands";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GOLD, heroModel, type Hero } from "@/lib/walk";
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

const file = (name: string) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(modelUrl(`person_${heroModel(name as Hero)}.glb`));

/**
 * Жёлтый свитер: на свитере парня «a» красная основа становится жёлтой, узор и остальная одежда не меняются.
 * Свитер лежит в левой части развёртки (TILE.outfit в build_people.py), лицо и руки правее — их не трогаем.
 */
const OUTFIT_SHARE = 960 / 2048;
const YELLOW = [224, 176, 40];
function goldKnit(map: THREE.Texture): THREE.Texture {
  const img = map.image as CanvasImageSource & { width: number; height: number };
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [img.width, img.height];
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return map;
  ctx.drawImage(img, 0, 0);
  const w = Math.round(img.width * OUTFIT_SHARE);
  const px = ctx.getImageData(0, 0, w, img.height);
  const d = px.data;
  for (let i = 0; i < d.length; i += 4) {
    const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
    const t = Math.min(1, Math.max(0, (r / Math.max(g, b, 1) - 1.5) / 0.8)); // насколько пиксель красный; края узора смешиваются плавно
    if (!t) continue;
    const k = r / 126; // яркость нитки относительно основы «wine»
    for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * (1 - t) + Math.min(255, YELLOW[c] * k) * t;
  }
  ctx.putImageData(px, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  for (const key of ["flipY", "colorSpace", "wrapS", "wrapT", "magFilter", "minFilter", "channel"] as const) (tex as unknown as Record<string, unknown>)[key] = map[key];
  tex.needsUpdate = true;
  return tex;
}

function dress(old: THREE.Material, gold = false): THREE.Material {
  const { transparent } = old as THREE.MeshStandardMaterial;
  let { map } = old as THREE.MeshStandardMaterial;
  if (gold && map && !transparent) map = goldKnit(map);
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

/** Насколько человек сел, пригнулся, оторвался от пола, держится за спинку стула, молится, машет рукой и тянется к выключателю, 0…1; reach — точка в зале, которой касается палец */
export type Act = { sit: number; low: number; air: number; hold: number; pray: number; wave: number; press?: number; reach?: THREE.Vector3 };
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

/** Плечо, локоть, запястье в точке at (от плеча): куда смотрят плечо и предплечье. Локоть уходит в сторону pole */
function bend(a: number, b: number, at: THREE.Vector3, pole: THREE.Vector3): THREE.Vector3 {
  const d = at.length();
  const along = (a * a - b * b + d * d) / (2 * d);
  const dir = at.clone().normalize();
  return dir.clone().multiplyScalar(along).addScaledVector(pole.clone().projectOnPlane(dir).normalize(), Math.sqrt(Math.max(0, a * a - along * along)));
}
/** ближайший к наклону вперёд на tilt поворот, при котором кость смотрит вдоль to */
const aimed = (from: THREE.Vector3, to: THREE.Vector3, tilt: number) => {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tilt);
  return new THREE.Quaternion().setFromUnitVectors(from.clone().normalize().applyQuaternion(q), to.clone().normalize()).multiply(q);
};

/** Правая рука тянется пальцем к точке; to — от начала фигуры, body — насколько опущен таз, finger — от запястья до кончика указательного пальца */
function pressArm(bone: Record<string, THREE.Object3D>, to: THREE.Vector3, body: THREE.Vector3, finger: THREE.Vector3) {
  const [upper, lower, wrist] = [bone.upperarm01R, bone.lowerarm01R, bone.wristR];
  const shoulder = new THREE.Vector3();
  for (let o: THREE.Object3D | null = upper; o && o !== bone.root; o = o.parent) shoulder.add(o.position);
  const tip = to.clone().sub(body).sub(shoulder);
  const [a, b, hand] = [lower.position.length(), wrist.position.length(), finger.length()];
  const dir = tip.clone().normalize();
  const at = tip.clone().addScaledVector(dir, -hand);
  if (at.length() > (a + b) * 0.985) at.copy(dir).multiplyScalar((a + b) * 0.985);
  if (at.length() < 0.22) at.setLength(0.22);
  const elbow = bend(a, b, at, new THREE.Vector3(0.35, -1, 0.1));
  const up = aimed(lower.position, elbow, 0.3);
  const fore = aimed(wrist.position, at.clone().sub(elbow), 1.4);
  return { up, fore: up.clone().invert().multiply(fore), hand: fore.clone().invert().multiply(aimed(finger, tip.sub(at), 1.5)) };
}

const JOINTS = ["root", "spine03", "spine01", "neck01", "head", ...["L", "R"].flatMap((s) => ["upperarm01", "lowerarm01", "wrist", "upperleg01", "lowerleg01", "foot", "toe1-1"].map((b) => b + s))];

/** Ладони сложены у груди: повороты плеча, предплечья и кисти, чтобы запястье пришло в нужную точку. Локоть смотрит вниз и в сторону. */
function foldedArm(bone: Record<string, THREE.Object3D>, s: "L" | "R", palm: number) {
  const out = s === "L" ? -1 : 1;
  const [upper, lower, wrist] = [bone[`upperarm01${s}`], bone[`lowerarm01${s}`], bone[`wrist${s}`]];
  const shoulder = upper.position.clone().add(upper.parent!.position);
  const at = new THREE.Vector3(out * palm, shoulder.y - 0.16, -0.29).sub(shoulder);
  const elbow = bend(lower.position.length(), wrist.position.length(), at, new THREE.Vector3(out * 0.55, -1, 0.1));
  const up = aimed(lower.position, elbow, 0.3);
  const fore = aimed(wrist.position, at.clone().sub(elbow), 1.9);
  const side = new THREE.Vector3(out, 0, 0);
  const flat = new THREE.Vector3(out * FLAT[0], FLAT[1], FLAT[2]).normalize();
  const hand = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 2.55).multiply(new THREE.Quaternion().setFromUnitVectors(flat, side));
  return { up, fore: up.clone().invert().multiply(fore), hand: fore.clone().invert().multiply(hand) };
}

const bonesOf = (scene: THREE.Object3D): Record<string, THREE.Object3D> => Object.fromEntries(JOINTS.map((j) => [j, scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(j))!]));
const seatedOut = (scene: THREE.Object3D) => {
  const sitting: THREE.Object3D[] = [];
  scene.traverse((o) => void (o.name.startsWith("sit_") && sitting.push(o)));
  sitting.forEach((o) => o.removeFromParent());
};

/** Скелет стоящей фигуры → функция, которая ставит его в нужную позу */
function animate(bone: Record<string, THREE.Object3D>, body: THREE.Mesh[]): PoseFn {
  // формы кисти: сомкнутые прямые пальцы и вытянутый указательный (порядок — в compress.mts)
  const hands = body.filter((m) => m.morphTargetInfluences?.length === 2);
  const rest = bone.root.position.clone();
  const [hipY, kneeY] = [bone.lowerleg01L.position.length(), bone.footL.position.length()];

  const palm = (hands[0]?.userData.palm as number | undefined) ?? 0.04;
  const finger = new THREE.Vector3(...((hands[0]?.userData.tip as [number, number, number] | undefined) ?? [0.01, -0.175, -0.04]));
  const folded = { L: foldedArm(bone, "L", palm), R: foldedArm(bone, "R", palm) };

  const pose: PoseFn = (way, pace, time, { sit, low, air, hold, pray, wave, press = 0, reach } = STILL) => {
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
    if (press && reach) {
      const arm = pressArm(bone, reach, bone.root.position, finger);
      bone.upperarm01R.quaternion.slerp(arm.up, press);
      bone.lowerarm01R.quaternion.slerp(arm.fore, press);
      bone.wristR.quaternion.slerp(arm.hand, press);
    }
    for (const m of hands) {
      m.morphTargetInfluences![0] = pray;
      m.morphTargetInfluences![1] = press;
    }
    bone.root.rotation.set(0, Math.sin(a) * go * 0.09, Math.cos(a) * go * 0.022);
    bone.spine03.rotation.set(-go * 0.035 - run * 0.13 - low * 0.35 + breath * 0.008, -Math.sin(a) * go * 0.1, -Math.cos(a) * go * 0.02);
    bone.spine01.rotation.set(breath * 0.012, -Math.sin(a) * go * 0.08, 0);
    bone.neck01.rotation.set(run * 0.06 - pray * 0.2, Math.sin(a) * go * 0.05, 0);
    bone.head.rotation.set(run * 0.06 - breath * 0.012 - pray * 0.3, Math.sin(time * 0.31) * calm * 0.12 * (1 - pray), 0);
  };
  pose(0, 0, 0);
  return pose;
}

export async function loadAvatar(hero: Hero): Promise<Avatar> {
  const { scene } = await file(hero);
  const name = heroModel(hero);
  const root = new THREE.Group();
  seatedOut(scene);
  scene.getObjectByName(`walk_${name}_far`)?.removeFromParent();
  const body = meshesOf(scene.getObjectByName(`walk_${name}`));
  const bone = bonesOf(scene);
  const off = { value: 0 };
  const made = new Map<THREE.Material, THREE.Material>();
  for (const m of body) {
    const old = m.material as THREE.Material;
    if (!made.has(old)) made.set(old, dress(old, hero === GOLD));
    m.material = made.get(old)!;
    if (m instanceof THREE.SkinnedMesh) beheadable(m, bone.neck01, off);
    m.castShadow = !(m.material as THREE.Material).transparent;
    m.frustumCulled = false; // скелет выводит фигуру за рамки исходной позы
  }
  root.add(scene);
  return {
    root,
    pose: animate(bone, body),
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

export async function loadFigures(hero: Hero): Promise<FigureKit> {
  const { scene } = await file(hero);
  const name = heroModel(hero);
  seatedOut(scene);
  const made = new Map<THREE.Material, THREE.Material>();
  const all = meshesOf(scene);
  for (const m of all) {
    const old = m.material as THREE.Material;
    if (!made.has(old)) made.set(old, dress(old, hero === GOLD));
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
        pose: animate(bonesOf(root), meshesOf(near)),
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
