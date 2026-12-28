import type { Figure } from "@/lib/figure";
import * as THREE from "three";
import { createExitSigns } from "./exit-signs";
import { createHallThings, type HallThings } from "./hall-things";
import { createTitheBox, type TitheBox } from "./tithe-box";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { HALL, PILLARS, ROOMS, SEATS, SIZES, STAGE, TABLES } from "@/lib/hall-layout";
import { chairYaw, NURSERY, toWorld, VENUE, settingPose } from "@/lib/venue";
import { LINKS, PLACES, type Part } from "@/lib/rooms";
import { doorOpen, inSight, looseChair, LOOSE, shifted, type Car } from "@/lib/walk";
import { createLevel, Field, type Level } from "./field";
import type { Avatar, Guest } from "./people";
import type { SeatVisual } from "./seat-map";
import { glassMaterial, glowTexture, twinkle, type VenueModel } from "./venue-model";
import { createSwitches, dimmable, lampUniforms, type Switches } from "./lamps";
import { createHaze } from "./shaders";
import { createGlazing, type Glazing } from "./venue-windows";
import type { Corridor } from "./venue-corridor";
import { chairMatrix, stepRocks } from "./loose-chair";
import { createReflections } from "./room-gloss";
import { roomLights } from "./room-light";
import { dressHall, type Dressing, type Extra, type Fittings, type PartModel } from "./venue-rooms";
import { createYardLife } from "./venue-yard";

/**
 * Сцена зала. Стулья, номера столов и области нажатия строятся из hall-layout.ts, поэтому 3D всегда совпадает
 * с 2D-схемой и базой. Помещение, сцена и столы — запечённая модель из Blender (venue-model.ts);
 * если она не загрузилась или устарела, рисуется упрощённый зал buildSimpleHall().
 */
const W = HALL.width / 100;
const D = HALL.height / 100;

/** сколько гостей рядом с камерой рисуется подробно */
const GUESTS_NEAR = 8;
/** Сила ключевого света на прогулке */
const KEY_LIGHT = 0.9;

/** обивка по фотографиям зала, одна под любым углом камеры: занятое место показывает гость, резерв — табличка */
const UPHOLSTERY = 0x616b69;
const SEAT_COLOR: Partial<Record<SeatVisual, number>> = { selected: 0xffe0a0, mine: 0xf0cd86 };

type Paint = [geometry: THREE.BufferGeometry, color: number];
/** Склеить детали в одну геометрию с цветом по вершинам — один материал, один вызов отрисовки. */
function paint(parts: Paint[]): THREE.BufferGeometry {
  const prepared = parts.map(([g, hex]) => {
    const geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    geo.deleteAttribute("uv");
    const c = new THREE.Color(hex);
    const n = geo.attributes.position.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return geo;
  });
  const merged = mergeGeometries(prepared)!;
  prepared.forEach((g) => g.dispose());
  return merged;
}
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** Стул смотрит в −Z; спинка сзади (+Z). */
function chairGeometry() {
  const leg = (x: number, z: number) => box(0.035, 0.44, 0.035, x, 0.22, z);
  const g = mergeGeometries([
    box(0.42, 0.06, 0.42, 0, 0.46, 0),
    box(0.4, 0.44, 0.05, 0, 0.74, 0.2),
    leg(-0.18, -0.18),
    leg(0.18, -0.18),
    leg(-0.18, 0.18),
    leg(0.18, 0.18),
  ])!;
  return g;
}

/** Условная фигура сидящего — плечи и голова: занятое место видно и без различения цветов. */
function personGeometry() {
  const profile = [[0, 0.5], [0.13, 0.5], [0.15, 0.62], [0.17, 0.78], [0.19, 0.92], [0.185, 0.99], [0.14, 1.05], [0.065, 1.08], [0.05, 1.11], [0.048, 1.18]];
  const body = new THREE.LatheGeometry(new THREE.SplineCurve(profile.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(22), 20).scale(1.12, 1, 0.7);
  return mergeGeometries([body.translate(0, 0, 0.03), new THREE.SphereGeometry(0.092, 20, 16).scale(0.92, 1.15, 1).translate(0, 1.24, 0.01)])!;
}

/** Номер стола — круглая фишка, как метка на карте. */
function numberTexture(n: number) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  const disc = ctx.createLinearGradient(0, 16, 0, 240);
  disc.addColorStop(0, "#3f6450");
  disc.addColorStop(1, "#24392e");
  ctx.shadowColor = "rgba(40,28,10,.45)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 5;
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(128, 126, 106, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "#ebd8b4";
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.fillStyle = "#f7f3e8";
  ctx.font = "600 122px -apple-system, 'SF Pro Display', 'Segoe UI', Roboto, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const m = ctx.measureText(String(n));
  ctx.fillText(String(n), 128, 126 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Мягкий свет вокруг зала: модель не висит в пустоте. */
function haloTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(128, 128, 20, 128, 128, 128);
  g.addColorStop(0, "rgba(120,140,112,.55)");
  g.addColorStop(0.45, "rgba(74,98,80,.32)");
  g.addColorStop(1, "rgba(16,23,19,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function shadowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 18, 64, 64, 64);
  g.addColorStop(0, "rgba(0,0,0,.55)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/** «Студийный» шарик: блеск фарфора и латуни без настоящих отражений. */
function studioTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "#fffaf0");
  g.addColorStop(0.45, "#e2d6c0");
  g.addColorStop(0.75, "#9c8a70");
  g.addColorStop(1, "#5d5140");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const spot = ctx.createRadialGradient(46, 34, 0, 46, 34, 26);
  spot.addColorStop(0, "rgba(255,255,255,1)");
  spot.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = spot;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const up = new THREE.Vector3(0, 1, 0);
const one = new THREE.Vector3(1, 1, 1);
/** То же в общий список мест: стулья, гости и приборы раздаёт Field */
const poseAt = (list: Float32Array, i: number, x: number, y: number, z: number, yaw = 0, scale = one) =>
  m4.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, yaw), scale).toArray(list, i * 16);
const place = (inst: THREE.InstancedMesh, i: number, x: number, y: number, z: number, yaw = 0, scale = one) => {
  poseAt(inst.instanceMatrix.array as Float32Array, i, x, y, z, yaw, scale);
};

function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const obj = o as Partial<THREE.Mesh>;
    obj.geometry?.dispose();
    for (const m of obj.material ? [obj.material].flat() : []) {
      (m as THREE.MeshBasicMaterial).map?.dispose();
      m.dispose();
    }
    if (o instanceof THREE.InstancedMesh) o.dispose();
  });
}

/** Номера стульев зала: LOOSE начинается с них, в порядке SEATS */
const HALL_CHAIRS = new Map(LOOSE.filter((c) => c.kind === "hall").map((c, i) => [c, i]));
const chairAt = new THREE.Matrix4();

/** Сколько приборов показываем подробно */
const NEAR = 56;

/** Высота разреза колонн и комнат при взгляде сверху, м */
const CUT = 1.05;

/** Срезы: крышки на колоннах и стенах комнат, разрезанных на высоте CUT. Обстановка комнат видна сверху. */
function cutFaces(): THREE.Group {
  const g = new THREE.Group();
  const cap = (w: number, d: number, x: number, z: number, color: number) => g.add(new THREE.Mesh(box(w, 0.02, d, x, CUT, z), new THREE.MeshBasicMaterial({ color, toneMapped: false })));
  for (const p of PILLARS) {
    const c = toWorld(p.x + p.size / 2, p.y + p.size / 2);
    cap(p.size / 100 + 0.09, p.size / 100 + 0.09, c.x, c.z, 0xd9ccb2);
  }
  const wall = 0.12;
  for (const r of ROOMS) {
    if (r.open) continue; // низкая стенка пульта ниже разреза
    const c = toWorld(r.x + r.width / 2, r.y + r.height / 2);
    const [w, d] = [r.width / 100, r.height / 100];
    cap(w, wall, c.x, c.z - d / 2 + 0.05, 0xe6dac0);
    // боковая стена — с дверью и окном
    const z0 = c.z - d / 2;
    const { door, window } = NURSERY;
    for (const [a, b] of [[0, door.from], [door.to, window.from], [window.to, d]]) cap(wall, b - a, c.x - w / 2 + 0.05, z0 + (a + b) / 2, 0xe6dac0);
    if (r.x + r.width < HALL.width - 5) cap(wall, d, c.x + w / 2 - 0.05, c.z, 0xe6dac0);
    // торцы стен, которые в модели упираются в наружную стену зала
    for (const x of [c.x - w / 2 + 0.05, c.x + w / 2 - 0.05]) g.add(new THREE.Mesh(box(wall, CUT, 0.01, x, CUT / 2, c.z + d / 2 + 0.01), new THREE.MeshBasicMaterial({ color: 0xb3a68c, toneMapped: false })));
  }
  return g;
}

/** Упрощённый зал из примитивов: показывается, когда модель недоступна. */
function buildSimpleHall(): THREE.Group {
  const scene = new THREE.Group();
  const stageLight = new THREE.PointLight(0xffd9a0, 20, 13, 1.8);
  const stageAt = toWorld(STAGE.x + STAGE.width / 2, STAGE.y + STAGE.height / 2);
  stageLight.position.set(stageAt.x, 3.6, stageAt.z + 0.4);
  scene.add(stageLight);

  const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const o = new THREE.Mesh(g, m);
    scene.add(o);
    return o;
  };

  // --- помещение ---
  const floor = mesh(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5d5346, roughness: 0.75 }));
  floor.position.y = 0;
  // Плоскости стен видны только изнутри: ближняя к камере стена «исчезает» сама, без анимации
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xcfc7b4, roughness: 0.95 });
  const h = VENUE.wallHeight;
  const wall = (w: number, x: number, z: number, yaw: number) => {
    const o = mesh(new THREE.PlaneGeometry(w, h), wallMat);
    o.position.set(x, h / 2, z);
    o.rotation.y = yaw;
  };
  wall(W, 0, -D / 2, 0);
  wall(W, 0, D / 2, Math.PI);
  wall(D, -W / 2, 0, Math.PI / 2);
  wall(D, W / 2, 0, -Math.PI / 2);

  // потолок виден только снизу — с места в зале
  const ceiling = mesh(new THREE.PlaneGeometry(W, D).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x4a4a40 }));
  ceiling.position.y = h;

  const solids: Paint[] = [];
  const plinth = 0x3a4a40;
  solids.push([box(W + 0.24, 0.18, D + 0.24, 0, -0.1, 0), 0x26332c]);
  solids.push([box(W, 0.12, 0.03, 0, 0.06, -D / 2 + 0.02), plinth]);
  for (const p of PILLARS) {
    const c = toWorld(p.x + p.size / 2, p.y + p.size / 2);
    solids.push([box(p.size / 100, h, p.size / 100, c.x, h / 2, c.z), 0xddd5c2]);
  }
  for (const r of ROOMS) {
    const c = toWorld(r.x + r.width / 2, r.y + r.height / 2);
    const tall = r.open ? 1.06 : 2.3;
    solids.push([box(r.width / 100, tall, r.height / 100, c.x, tall / 2, c.z), 0xb4ac99]);
  }

  // --- сцена и рождественское оформление ---
  const sh = VENUE.stageHeight;
  const sw = STAGE.width / 100;
  const sd = STAGE.height / 100;
  solids.push([box(sw, sh, sd, stageAt.x, sh / 2, stageAt.z), 0x463a2d]);
  solids.push([box(sw + 0.05, 0.06, sd + 0.05, stageAt.x, sh, stageAt.z), 0x77654f]);
  solids.push([box(1.8, sh / 2, 0.35, stageAt.x, sh / 4, stageAt.z + sd / 2 + 0.17), 0x57493a]);
  const back = stageAt.z - sd / 2;
  solids.push([box(sw * 0.96, 3.3, 0.06, stageAt.x, sh + 1.65, back + 0.06), 0x24382d]);

  const cx = stageAt.x;
  const cz = back + 0.7;
  const wood = 0x6a4527;
  solids.push([box(0.2, 2.9, 0.16, cx, sh + 1.45, cz), wood], [box(1.6, 0.2, 0.16, cx, sh + 2.15, cz), wood]);
  // белая ткань на перекладине
  const cloth = (x: number, len: number, tilt: number) => {
    const g = new THREE.PlaneGeometry(0.34, len, 6, 6);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 26) * 0.035);
    g.computeVertexNormals();
    return g.rotateZ(tilt).translate(cx + x, sh + 2.24 - len / 2, cz + 0.12);
  };
  solids.push([cloth(-0.5, 1.25, 0.05), 0xf6f2e8], [cloth(0.5, 0.95, -0.05), 0xf6f2e8]);
  solids.push([box(1.05, 0.1, 0.2, cx, sh + 2.27, cz + 0.02), 0xf6f2e8]);
  // терновый венец
  solids.push([new THREE.TorusGeometry(0.17, 0.03, 5, 14).rotateX(0.25).translate(cx, sh + 2.55, cz + 0.12), 0x4b3520]);
  // ясли
  const mx = cx - 1.5;
  const mz = cz + 0.9;
  solids.push(
    [box(0.9, 0.24, 0.45, mx, sh + 0.42, mz), 0x7a5532],
    [box(0.82, 0.12, 0.38, mx, sh + 0.57, mz), 0xd9b866],
    [box(0.06, 0.6, 0.5, mx - 0.35, sh + 0.28, mz), wood],
    [box(0.06, 0.6, 0.5, mx + 0.35, sh + 0.28, mz), wood],
  );
  // корона на подставке
  const kx = cx + 1.5;
  solids.push([box(0.5, 0.62, 0.5, kx, sh + 0.31, mz), 0xf0eadb], [new THREE.CylinderGeometry(0.2, 0.17, 0.12, 14, 1, true).translate(kx, sh + 0.72, mz), 0xd8b25a]);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    solids.push([new THREE.ConeGeometry(0.05, 0.16, 5).translate(kx + Math.cos(a) * 0.19, sh + 0.85, mz + Math.sin(a) * 0.19), 0xd8b25a]);
  }

  const lights: number[] = [];
  const tree = (x: number, z: number, size: number) => {
    solids.push([new THREE.CylinderGeometry(0.09 * size, 0.11 * size, 0.4 * size, 8).translate(x, sh + 0.2 * size, z), 0x4b3520]);
    for (let i = 0; i < 4; i++) {
      const r = (0.82 - i * 0.18) * size;
      solids.push([new THREE.ConeGeometry(r, 0.85 * size, 16).translate(x, sh + (0.72 + i * 0.5) * size, z), i % 2 ? 0x2f6146 : 0x28563d]);
    }
    for (let i = 0; i < 46; i++) {
      const t = i / 46;
      const a = i * 2.4;
      const r = (0.8 - t * 0.72) * size;
      lights.push(x + Math.cos(a) * r, sh + (0.42 + t * 2) * size, z + Math.sin(a) * r);
    }
    lights.push(x, sh + 2.72 * size, z);
  };
  tree(cx - 3.7, cz + 0.35, 1.05);
  tree(cx + 3.7, cz + 0.35, 1.05);
  tree(cx + 2.75, cz + 0.75, 0.72);
  // гирлянда по заднику
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    lights.push(cx + (t - 0.5) * sw * 0.94, sh + 3.25 - Math.abs(Math.sin(t * Math.PI * 5)) * 0.38, back + 0.14);
  }

  mesh(paint(solids), matte);

  const glow = glowTexture();
  const pointGeo = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(lights, 3));
  const pointMat = new THREE.PointsMaterial({ map: glow, size: 0.2, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffdf9e });
  scene.add(new THREE.Points(pointGeo, pointMat));

  const tw = SIZES.table.w / 100;
  const td = SIZES.table.h / 100;
  const th = VENUE.tableHeight;
  const tableGeo = paint([
    [box(tw, 0.05, td, 0, th, 0), 0xf3eee1],
    [box(tw - 0.04, 0.34, td - 0.04, 0, th - 0.18, 0), 0xe4dcc9],
    [box(0.34, 0.012, td + 0.005, 0, th + 0.03, 0), 0x3b604b],
    [box(0.16, th - 0.3, 0.16, 0, (th - 0.3) / 2, 0), 0x4b3a28],
    [new THREE.CylinderGeometry(0.035, 0.035, 0.16, 8).translate(0, th + 0.11, -0.42), 0xfbf6e8],
    [new THREE.CylinderGeometry(0.035, 0.035, 0.12, 8).translate(0, th + 0.09, 0.42), 0xfbf6e8],
    [new THREE.TorusGeometry(0.1, 0.03, 5, 12).rotateX(Math.PI / 2).translate(0, th + 0.05, -0.42), 0x2f6146],
    [new THREE.TorusGeometry(0.1, 0.03, 5, 12).rotateX(Math.PI / 2).translate(0, th + 0.05, 0.42), 0x2f6146],
  ]);
  const tables = new THREE.InstancedMesh(tableGeo, matte, TABLES.length);
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false });
  const shadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(4.3, 4).rotateX(-Math.PI / 2), shadowMat, TABLES.length);
  const flames: number[] = [];
  TABLES.forEach((t, i) => {
    const p = toWorld(t.x, t.y);
    const yaw = (-t.rotation * Math.PI) / 180;
    place(tables, i, p.x, 0, p.z, yaw);
    place(shadows, i, p.x, 0.012 + i * 0.0004, p.z, yaw);
    for (const [dz, y] of [[-0.42, th + 0.24], [0.42, th + 0.2]]) flames.push(p.x + Math.sin(yaw) * dz, y, p.z + Math.cos(yaw) * dz);
  });
  const banquet = new THREE.Group();
  banquet.name = "tables";
  scene.add(banquet.add(shadows, tables));
  const flameGeo = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(flames, 3));
  banquet.add(new THREE.Points(flameGeo, pointMat));
  return scene;
}

/** Плетение обивки по форме стула: сиденье сверху, спинка спереди. Каркас (тёмные вершины) остаётся гладким. */
function upholster(m: THREE.MeshStandardMaterial, weave: THREE.Texture) {
  m.customProgramCacheKey = () => "chair";
  m.onBeforeCompile = (sh) => {
    sh.uniforms.weave = { value: weave };
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 cloth;").replace("#include <begin_vertex>", "#include <begin_vertex>\ncloth = abs(normal.y) > .6 ? position.xz : position.xy + vec2(position.z, 0.);");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 cloth;\nuniform sampler2D weave;").replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= 1. + (texture2D(weave, cloth / .4).g - .5) * .9;").replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n// ворс обивки светлеет к краю, гладкий каркас остаётся тёмным\nreflectedLight.indirectDiffuse += diffuseColor.rgb * pow(1. - clamp(dot(normalize(vViewPosition), normal), 0., 1.), 3.) * .5;");
  };
}

/** Мягкое пятно под ступнями человека */
export const footShadow = () => new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.85).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.8 }));

export type HallScene = {
  scene: THREE.Scene;
  /** поставить запечённый зал */
  useModel: (m: VenueModel) => void;
  /** открыть дверь: коридор загружен */
  useCorridor: (c: Corridor) => void;
  /** остальные помещения приходят по одному */
  usePart: (m: PartModel) => void;
  /** фактуры, общие для помещений: ими отделаны и картины в зале */
  useExtra: (x: Extra) => Dressing | null;
  /** подвинуть двери, стулья и свет комнат; true — ещё меняются */
  stepRooms: (ms: number, /** машины и люди на дороге: их пропускают */ road?: readonly { x: number; z: number }[]) => boolean;
  /** машины, которые едут мимо по улице */
  traffic: () => Car[];
  /** человек сел в машину: его самого не видно */
  hideAvatar: () => void;
  /** створки дверей под нажатие */
  leaves: () => Fittings["hits"];
  /** экран компьютера в братской */
  screen: () => THREE.Mesh | null;
  /** упрощённый зал, если модели нет */
  useSimple: () => void;
  /** камера под потолком: показать потолок, фермы, балдахин и полную высоту колонн — сверху они мешают */
  setInside: (inside: boolean) => void;
  /** true — прогулка: стулья рядами лицом к сцене, столов нет; false — столы, как их бронируют */
  arrange: (rows: boolean) => void;
  /** рядом с камерой всё подробное, дальше — проще, вне кадра не рисуется; вызывать перед каждым кадром */
  follow: (camera: THREE.PerspectiveCamera, look: THREE.Vector3, body?: { x: number; y: number; z: number } | null) => void;
  /** попадает ли шар в последний кадр */
  sees: (at: THREE.Vector3, radius: number) => boolean;
  /** видно ли сейчас помещение, где находится точка */
  shows: (at: THREE.Vector3) => boolean;
  /** снять отражение зала для стёкол; после этого вызвать setInside заново */
  reflect: (renderer: THREE.WebGLRenderer) => void;
  /** время снега за окнами и мерцания огоньков; false — оживлять нечего */
  tick: (seconds: number) => boolean;
  /** невидимые увеличенные области нажатия; instanceId = индекс в SEATS */
  seatHits: THREE.InstancedMesh;
  tableHits: THREE.InstancedMesh;
  setStatuses: (s: Record<string, SeatVisual>, hiddenSeatId?: string | null, figures?: Record<string, Figure>) => void;
  /** отодвинуть стул от стола на out метров */
  pullChair: (id: string, out: number) => void;
  /** подробные люди вместо простых фигур */
  useGuests: (g: Guest[]) => void;
  /** персонаж прогулки вместе с тенью; null — убрать */
  setAvatar: (a: Avatar | null) => void;
  /** где персонаж и куда повёрнут; ground — высота пола под ним, feet — ступней: в прыжке тень остаётся на полу */
  moveAvatar: (at: { x: number; z: number }, ground: number, yaw: number, own: boolean, feet?: number, /** рядом нет ступеней: большая тень не повиснет в воздухе */ level?: boolean) => void;
  /** ящик для десятины у двери */
  tithe: TitheBox;
  things: HallThings;
  /** выключатели у операторской */
  switches: Switches;
  /** отражения в комнатах, шаг съёмки; at — где человек. true — нужен ещё кадр */
  shine: (renderer: THREE.WebGLRenderer, at: THREE.Vector3, ms: number) => boolean;
  dispose: () => void;
};

/** Каменная стена между участком церкви и садом */
const WALL_Z = 32.2;
/** Рождественский сад целиком: есть ли он в кадре */
const BEHIND = new THREE.Sphere(new THREE.Vector3(0, 3, 48), 34);

export function createHallScene(): HallScene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x101713);
  scene.fog = new THREE.Fog(0x101713, 60, 120);

  scene.add(new THREE.HemisphereLight(0xfff7ec, 0x363a36, 1.7));
  const sun = new THREE.DirectionalLight(0xfff0d8, 1.8);
  sun.position.set(7, 14, 9);
  scene.add(sun);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(64, 58).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: haloTexture(), transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  halo.position.y = -0.4;
  scene.add(halo);
  /** всё, что стоит в самом зале: из дальних комнат его не видно, и он не рисуется */
  const nave = new THREE.Group();
  scene.add(nave);
  // --- номера столов и области нажатия ---
  const th = VENUE.tableHeight;
  const hitMat = new THREE.MeshBasicMaterial();
  const tableHits = new THREE.InstancedMesh(box(SIZES.table.w / 100, 0.3, SIZES.table.h / 100, 0, th, 0), hitMat, TABLES.length);
  const labels = new THREE.Group();
  nave.add(labels);
  TABLES.forEach((t, i) => {
    const p = toWorld(t.x, t.y);
    const yaw = (-t.rotation * Math.PI) / 180;
    place(tableHits, i, p.x, 0, p.z, yaw);
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: numberTexture(t.number), transparent: true, depthWrite: false }));
    label.position.set(p.x + Math.sin(yaw) * 0.3, th + 0.045, p.z + Math.cos(yaw) * 0.3); // между гирляндой и приборами
    labels.add(label);
  });

  // --- стулья ---
  const chairMat = new THREE.MeshStandardMaterial({ roughness: 0.92 });
  const chairLevels = [createLevel([{ geometry: chairGeometry(), material: chairMat }], SEATS.length, true), createLevel([{ geometry: chairGeometry(), material: chairMat }], SEATS.length, true)];
  const people = new THREE.InstancedMesh(personGeometry(), dimmable(new THREE.MeshStandardMaterial({ color: 0x8d978f, roughness: 1 })), SEATS.length);
  // табличка «резерв» на сиденье
  const cards = new THREE.InstancedMesh(box(0.26, 0.2, 0.02, 0, 0.6, 0.02), dimmable(new THREE.MeshStandardMaterial({ color: 0xe9d9b3, roughness: 0.8 })), SEATS.length);
  const seatHits = new THREE.InstancedMesh(box(0.6, 1.15, 0.66, 0, 0.6, 0), hitMat, SEATS.length);
  const spots = SEATS.map((s) => ({ ...toWorld(s.x, s.y), yaw: chairYaw(s), id: s.id }));
  const chairs = new Field([...spots], 0.5, 0.95, () => chairLevels);
  spots.forEach((s, i) => {
    poseAt(chairs.matrices, i, s.x, 0, s.z, s.yaw);
    place(seatHits, i, s.x, 0, s.z, s.yaw);
  });
  for (const o of [...chairLevels.flatMap((l) => l.meshes), people, cards]) {
    o.frustumCulled = false; // видимость меняется вместе со статусами
    nave.add(o);
  }
  seatHits.computeBoundingSphere();
  tableHits.computeBoundingSphere();
  seatHits.updateMatrixWorld();
  tableHits.updateMatrixWorld();

  // золотой указатель над выбранным / своим местом
  const pinMat = new THREE.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xb98a35, emissiveIntensity: 0.7, roughness: 0.35 });
  const pin = new THREE.Mesh(
    mergeGeometries([new THREE.SphereGeometry(0.15, 18, 14).translate(0, 0.3, 0), new THREE.ConeGeometry(0.115, 0.28, 18).rotateX(Math.PI).translate(0, 0.1, 0)])!,
    pinMat,
  );
  pin.visible = false;
  nave.add(pin);

  // --- гости: рядом с камерой подробные фигуры, дальше простые. Парень или девушка — по имени на месте, какой именно — по номеру места ---
  let crowd: Level[][] = [];
  const usual = SEATS.map((s, i) => (i * 7 + s.tableNumber * 5 + Math.floor(i / 6)) % 6);
  const kind = [...usual];
  /** фигуры a, c, e — парни, b, d, f — девушки */
  const kindFor = (i: number, who: Figure | undefined) => (who === "man" || who === "woman" ? Math.floor(usual[i] / 2) * 2 + (who === "woman" ? 1 : 0) : usual[i]);
  const guestSize = (i: number) => 0.975 + ((i * 37) % 11) * 0.0045;
  const seated = new Field(spots, 0.75, 0.8, (i) => crowd[kind[i]]);
  spots.forEach((s, i) => poseAt(seated.matrices, i, s.x, 0, s.z, s.yaw, new THREE.Vector3().setScalar(guestSize(i))));
  const present = new Set<number>();
  // --- приборы и бокалы ---
  const settings = SEATS.map(settingPose);
  let laid: Level[] | null = null;
  /** стулья стоят рядами: идёт прогулка */
  let rows = false;
  const plates = new Field(settings, th, 0.35, () => laid!);
  settings.forEach((p, i) => poseAt(plates.matrices, i, p.x, th + 0.026, p.z, p.yaw));

  /** Откуда смотрели, когда раздавали подробность: шаг короче 40 см её не меняет */
  const sortedFrom = new THREE.Vector3(Infinity, 0, 0);
  const lastLook = new THREE.Vector3();
  const sortAll = () => {
    // точка внимания: у близкой камеры — то, что перед ней, у далёкой — ничего подробного
    const close = sortedFrom.distanceTo(lastLook) < 14;
    const at = !close ? null : sortedFrom.y > 2.6 ? lastLook : sortedFrom;
    chairs.sort(at, [[5, 60]]);
    seated.sort(at, [[3.4, GUESTS_NEAR], [8, 60]], (i) => present.has(i));
    plates.sort(at, [[4.5, NEAR]]);
  };
  const drawAll = (frustum: THREE.Frustum | null) => {
    chairs.draw(frustum, chairLevels);
    if (crowd.length) seated.draw(frustum, crowd.flat());
    if (laid && !rows) plates.draw(frustum, laid);
  };
  const frustum = new THREE.Frustum();
  const seen = new THREE.Matrix4();

  // --- персонаж прогулки: настоящая тень от фигуры и мягкое пятно под ступнями ---
  let avatar: Avatar | null = null;
  /** смотрим его же глазами */
  let own = false;
  const shade = new THREE.Group();
  const cast = new THREE.Mesh(new THREE.PlaneGeometry(5, 5).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.42, color: 0x1a0f05 }));
  cast.receiveShadow = true;
  const contact = footShadow();
  contact.position.y = 0.002;
  shade.add(cast, contact);
  for (const o of [cast, contact]) {
    const m = o.material as THREE.Material;
    m.depthWrite = false;
    m.polygonOffset = true;
    m.polygonOffsetFactor = -2;
  }
  // свет для тени идёт сверху со стороны сцены; сам зал освещён запечённо и её не получает
  const key = new THREE.DirectionalLight(0xffe2b8, KEY_LIGHT);
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 5;
  key.shadow.bias = -0.0006;
  Object.assign(key.shadow.camera, { left: -1.7, right: 1.7, top: 1.9, bottom: -1.9, near: 0.5, far: 9 });
  // свет в сцене всегда, вне прогулки погашен: появись он позже, видеокарта заново готовила бы все материалы — это рывок
  key.intensity = 0;
  key.castShadow = true;
  scene.add(shade, key, key.target);
  shade.visible = false;

  const zero = new THREE.Vector3(0, 0, 0);
  const color = new THREE.Color();
  let shownStatuses = "";
  let lastStatuses: Parameters<HallScene["setStatuses"]> = [{}];
  const setStatuses: HallScene["setStatuses"] = (statuses, hidden, figures = {}) => {
    // места опрашиваются каждые несколько секунд, но меняются редко
    const key = JSON.stringify([statuses, hidden, figures]);
    if (key === shownStatuses) return;
    shownStatuses = key;
    lastStatuses = [statuses, hidden, figures];
    let target: (typeof spots)[number] | undefined;
    present.clear();
    spots.forEach((s, i) => {
      const st = statuses[s.id] ?? "free";
      color.setHex(SEAT_COLOR[st] ?? UPHOLSTERY).toArray(chairs.colors, i * 3);
      const here = (st === "taken" || (st === "reserved" && !!figures[s.id])) && s.id !== hidden;
      kind[i] = kindFor(i, figures[s.id]);
      if (here) present.add(i);
      place(people, i, s.x, 0, s.z, s.yaw, here ? one : zero);
      place(cards, i, s.x, 0, s.z, s.yaw, st === "reserved" && !figures[s.id] ? one : zero);
      if (st === "selected" || (st === "mine" && !target)) target = s;
    });
    chairs.touch();
    people.instanceMatrix.needsUpdate = true;
    sortAll();
    drawAll(null);
    cards.instanceMatrix.needsUpdate = true;
    pin.visible = !!target && target.id !== hidden;
    if (target) pin.position.set(target.x, 1.15, target.z);
  };
  setStatuses({});

  let top: THREE.Object3D[] = [];
  let cuts: THREE.Object3D | null = null;
  let inner: THREE.Material[] = [];
  let garlands: THREE.Material[] = [];
  let glazing: Glazing | null = null;
  /** глухие двери: видны, пока за ними ничего не загружено */
  const covers: { o: THREE.Object3D; until: Part }[] = [];
  const cover = (root: THREE.Object3D, names: Record<string, Part>) => {
    for (const [name, until] of Object.entries(names)) {
      const o = root.getObjectByName(name);
      if (o) covers.push({ o, until });
    }
  };
  const parts = new Map<Part, { root: THREE.Object3D; fit: Fittings }>();
  let niche: THREE.Mesh | null = null;
  let models: VenueModel | null = null;
  let screen: THREE.Mesh | null = null;
  /** столы упрощённого зала */
  let simpleTables: THREE.Object3D | null = null;
  const hidden = { church: [] as THREE.Object3D[], garden: [] as THREE.Object3D[] };
  let street: ReturnType<typeof createYardLife> | null = null;
  /** где сейчас человек: машины на улице его пропускают */
  const afoot = new THREE.Vector3(0, 0, 0);
  let isInside = false;
  /** где была камера, когда она была в какой-нибудь комнате: в толще стены комнаты нет */
  const places = new Map<object, Part>();
  const placeOf = (who: object, p: { x: number; y: number; z: number }) => {
    const now = Math.abs(p.x) < W / 2 + 0.1 && Math.abs(p.z) < D / 2 + 0.1 && p.y > -0.3 && p.y < 3.5 ? "hall" : PLACES.find((r) => p.x > r.x0 - 0.2 && p.x < r.x1 + 0.2 && p.z > r.z0 - 0.2 && p.z < r.z1 + 0.2 && p.y > r.y - 0.2 && p.y < r.y + r.h + 0.1)?.part;
    if (now) places.set(who, now);
    return places.get(who) ?? "hall";
  };
  const portal = new THREE.Sphere();
  /** Рисуем только то помещение, где стоит камера, и те, что видны из него в открытые двери */
  const showParts = (camera: THREE.PerspectiveCamera, body?: { x: number; y: number; z: number } | null) => {
    const open = new Set<Part>();
    afoot.copy(body ?? camera.position);
    if (!isInside) open.add("hall");
    else {
      const queue = [camera.position, ...(body ? [body] : [])].map((eye, i) => ({ part: placeOf(i ? parts : camera, eye), eye, far: 0 }));
      for (const q of queue) {
        open.add(q.part);
        if (q.far > 1) continue;
        for (const l of LINKS) {
          const next = l.parts[0] === q.part ? l.parts[1] : l.parts[1] === q.part ? l.parts[0] : null;
          if (!next || open.has(next) || (!q.far && !inSight(q.eye, l)) || (l.door && !doorOpen(l.door) && !swinging)) continue;
          portal.center.set(l.x, l.y, l.z);
          portal.radius = l.r;
          if (q.far && portal.center.distanceTo(camera.position) > 15) continue;
          if (frustum.intersectsSphere(portal)) queue.push({ part: next, eye: q.eye, far: q.far + 1 });
        }
      }
    }
    // двор и сад со стоянкой — одна улица: порознь за углом была бы пустота
    if (parts.has("back") && (open.has("yard") || open.has("back"))) open.add("yard").add("back");
    // сад за каменной стеной: ёлка и огни видны поверх неё, а из сада видна церковь. Мелочей другой стороны не видно, их не рисуем
    if (parts.has("garden") && (open.has("yard") || open.has("back")) && camera.position.z > -17 && frustum.intersectsSphere(BEHIND)) open.add("garden");
    if (open.has("garden")) open.add("yard").add("back");
    nave.visible = open.has("hall");
    for (const [part, { root }] of parts) root.visible = open.has(part);
    for (const o of hidden.church) o.visible = camera.position.z < WALL_Z;
    for (const o of hidden.garden) o.visible = camera.position.z >= WALL_Z - 6 || camera.position.y > 2.4;
    if (niche) niche.visible = !open.has("ground");
    for (const j of joints) {
      j.o.visible = isInside && j.parts.some((p) => open.has(p)); // снаружи проёмы закрыты глухими дверями
      if (j.tunnel) j.tunnel.visible = !open.has(j.own);
    }
  };
  /** створка ещё закрывается: пока щель видна, комнату за ней убирать рано */
  let swinging = false;
  /** двери между частями церкви: их видно с обеих сторон, даже когда соседняя часть спрятана */
  const joints: { o: THREE.Object3D; tunnel: THREE.Object3D | null; /** чья дверь */ own: Part; parts: [Part, Part] }[] = [];
  const doorways = new THREE.Group();
  scene.add(doorways);
  const join = (own: Part, fit: Fittings) => {
    for (const { key, o, tunnel } of fit.doors) {
      const link = LINKS.find((l) => l.door === key);
      if (!link) continue;
      doorways.add(o);
      joints.push({ o, tunnel, own, parts: link.parts });
    }
  };
  let corridor: Corridor | null = null;
  const gloss = createReflections();
  const switches = createSwitches();
  const tithe = createTitheBox();
  const exits = createExitSigns();
  const things = createHallThings();
  nave.add(switches.group, tithe.group, exits, things.group);
  const haze = createHaze();
  haze.group.visible = false;
  const cutPlane = [new THREE.Plane(new THREE.Vector3(0, -1, 0), CUT)];
  const wallOnly = [1, -1].map((s) => new THREE.Plane(new THREE.Vector3(s, 0, 0), 0.6 - W / 2));

  return {
    scene,
    useModel(m) {
      top = m.top;
      cuts = cutFaces();
      inner = m.inner;
      garlands = m.garlands;
      models = m;
      parts.set("hall", { root: m.root, fit: m.fit });
      cover(m.root, { DOOR_SHUT: "corridor", SHUT_PASSAGE: "ground", SHUT_ANNEX: "annex" });
      for (const x of garlands) x.clipIntersection = true; // прячем только то, что далеко от обеих стен
      nave.add(m.root, cuts);
      chairLevels.forEach((l, k) =>
        l.meshes.forEach((o) => {
          o.geometry.dispose();
          o.geometry = k ? m.chairFar : m.chair;
        }),
      );
      chairMat.vertexColors = true; // чёрный каркас задан цветом вершин
      upholster(chairMat, m.weave);
      dimmable(chairMat);
      chairMat.needsUpdate = true;
      const china = dimmable(new THREE.MeshMatcapMaterial({ matcap: studioTexture(), vertexColors: true, side: THREE.DoubleSide, toneMapped: false }));
      if (m.setting && m.settingFar && m.glass)
        laid = [
          createLevel([{ geometry: m.setting, material: china }, { geometry: m.glass, material: glassMaterial() }], SEATS.length),
          createLevel([{ geometry: m.settingFar, material: china }], SEATS.length),
        ];
      for (const l of laid ?? []) nave.add(...l.meshes);
      for (const o of [...m.banquet, ...(laid ?? []).flatMap((l) => l.meshes)]) o.visible = !rows;
      for (const o of m.rows) o.visible = rows;
      sortAll();
      drawAll(null);
      nave.add(haze.group);
      if (m.views.west) nave.add((glazing = createGlazing(m.views.west, m.views.east)).group);
    },
    useCorridor(c) {
      corridor = c;
      c.root.visible = false;
      parts.set("corridor", { root: c.root, fit: c.fit });
      join("corridor", c.fit);
      cover(c.root, { SHUT_ENTRY: "entry", SHUT_SIDE: "ground" });
      scene.add(c.root);
      // в зеркале виден только коридор и сам человек, даже если смотреть своими глазами; зал рисовать второй раз незачем
      const draw = c.mirror.onBeforeRender;
      c.mirror.onBeforeRender = (...args) => {
        const shown = scene.children.map((o) => o.visible);
        for (const o of scene.children) if (o !== c.root && o !== doorways && !(o as THREE.Light).isLight) o.visible = false;
        const entry = parts.get("entry")?.root;
        const mine = [...(avatar ? [avatar.root, shade] : []), ...(entry ? [entry] : [])];
        for (const o of mine) o.visible = true;
        avatar?.headless(false);
        c.glow.visible = true;
        draw.apply(c.mirror, args);
        c.glow.visible = false;
        avatar?.headless(own);
        scene.children.forEach((o, i) => (o.visible = shown[i]));
      };
    },
    usePart({ part, root, fit, screen: pc, cars, houses }) {
      root.visible = false;
      const small = (re: RegExp) => root.children.filter((o) => re.test(o.name));
      if (part === "yard") {
        hidden.church.push(...small(/^(DECOR|SNOW_lumps|DETAILS|WOOD)_far_yard/));
        root.add((street = createYardLife(cars, houses)).group);
      }
      if (part === "back") {
        // пока лестничной площадки не видно или она не загружена, проём двери на стоянку закрыт тёмной нишей: иначе в щель у петель видно небо
        const l = LINKS.find((q) => q.door === "ground.back")!;
        niche = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.12, 0.93).translate(8.8, 1.06, l.z), new THREE.MeshBasicMaterial({ color: 0x3a2a24, side: THREE.BackSide, toneMapped: false }));
        root.add(niche);
      }
      if (part === "back") hidden.church.push(...small(/^(DETAILS|WOOD|(DECOR|SNOW_lumps|WOOD)_far)_back/));
      if (part === "garden") hidden.garden.push(...small(/^((DECOR|SNOW_lumps|WOOD|DETAILS)_far|DETAILS|WOOD)_garden/));
      parts.set(part, { root, fit });
      join(part, fit);
      screen = pc ?? screen;
      scene.add(root);
    },
    useExtra: (x) => (models ? dressHall(models.root, models.tiles, x, dimmable) : null),
    shine: (renderer, at, ms) =>
      gloss.step(renderer, scene, at, ms, (room) => {
        const root = parts.get(room.part)?.root;
        if (!root || room.part === "hall") return null;
        const shown = scene.children.map((o) => o.visible);
        for (const o of scene.children) o.visible = (o as THREE.Light).isLight || o === root || o === doorways;
        const mirror = corridor?.mirror.visible;
        if (corridor) corridor.mirror.visible = false;
        return () => {
          scene.children.forEach((o, i) => (o.visible = shown[i]));
          if (corridor) corridor.mirror.visible = !!mirror;
        };
      }),
    traffic: () => (parts.get("yard")?.root.visible ? (street?.cars() ?? []) : []),
    hideAvatar() {
      shade.visible = false;
      if (avatar) avatar.root.visible = false;
    },
    stepRooms(ms, road = []) {
      let moving = roomLights.step(ms);
      if (moving) gloss.refresh();
      if (parts.get("yard")?.root.visible) street?.step(ms, [afoot, ...road]);
      swinging = false;
      if (stepRocks(ms)) moving = true;
      for (const { fit } of parts.values()) if (fit.step(ms, shifted)) moving = swinging = true;
      // стулья зала рисуются все вместе с остальными, поэтому двигаются отдельно
      const fresh = [...shifted].filter((c) => c.kind === "hall");
      shifted.clear();
      for (const c of rows ? fresh : []) {
        const i = HALL_CHAIRS.get(c)!;
        chairMatrix(chairAt, c).toArray(chairs.matrices, i * 16);
        chairs.move(i, c.x, c.z, c.y);
      }
      return moving;
    },
    leaves: () => [...parts].filter(([, p]) => p.root.visible || p === parts.get("hall")).flatMap(([, p]) => p.fit.hits),
    screen: () => (screen && parts.get("annex")?.root.visible ? screen : null),
    reflect(renderer) {
      if (!glazing) return;
      const pinned = pin.visible;
      pin.visible = false;
      this.setInside(true);
      const was = rows;
      this.arrange(true); // отражения видны на прогулке
      drawAll(null); // снимок делается во все стороны
      haze.group.visible = false; // лучи в отражении легли бы пятнами
      glazing.capture(renderer, scene);
      this.arrange(was);
      pin.visible = pinned;
    },
    tick(seconds) {
      twinkle.value = seconds;
      glazing?.tick(seconds);
      haze.tick(seconds);
      return !!glazing;
    },
    // упрощённый зал окон не рисует
    useSimple() {
      const dimmed = new Set<THREE.Material>();
      const simple = buildSimpleHall();
      simple.traverse((o) => o instanceof THREE.Mesh && dimmed.add(o.material));
      dimmed.add(chairMat);
      dimmed.forEach(dimmable);
      nave.add(simple);
      simpleTables = simple.getObjectByName("tables") ?? null;
      if (simpleTables) simpleTables.visible = !rows;
    },
    follow(camera, look, body) {
      const eye = camera.position;
      if (eye.distanceToSquared(sortedFrom) > 0.16 || look.distanceToSquared(lastLook) > 4) {
        sortedFrom.copy(eye);
        lastLook.copy(look);
        sortAll();
      }
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      showParts(camera, body);
      if (nave.visible) drawAll(frustum);
    },
    sees: (at, radius) => frustum.intersectsSphere(new THREE.Sphere(at, radius)),
    shows(at) {
      const part = placeOf(shade, at);
      return part === "hall" ? nave.visible : !!parts.get(part)?.root.visible;
    },
    setInside(inside) {
      for (const o of top) o.visible = inside;
      if (cuts) cuts.visible = !inside;
      for (const x of inner) x.clippingPlanes = inside ? null : cutPlane;
      for (const x of garlands) x.clippingPlanes = inside ? null : wallOnly;
      isInside = inside;
      for (const c of covers) c.o.visible = !(inside && parts.has(c.until));
      haze.group.visible = inside;
      halo.visible = !inside;
      switches.group.visible = tithe.group.visible = exits.visible = things.group.visible = inside;
      labels.visible = !inside; // с места номер на столе только мешает
    },
    arrange(next) {
      if (rows === next) return;
      rows = next;
      lampUniforms.tables.value = rows ? 0 : 1;
      for (const o of models?.banquet ?? []) o.visible = !rows;
      for (const o of models?.rows ?? []) o.visible = rows;
      if (simpleTables) simpleTables.visible = !rows;
      for (const o of (laid ?? []).flatMap((l) => l.meshes)) o.visible = !rows;
      SEATS.forEach((s, i) => {
        const c = looseChair(s.id)!;
        const to = rows ? { x: c.home.x, z: c.home.z, yaw: c.home.yaw } : { ...toWorld(s.x, s.y), yaw: chairYaw(s) };
        Object.assign(spots[i], to);
        if (rows) chairMatrix(chairAt, c).toArray(chairs.matrices, i * 16);
        else poseAt(chairs.matrices, i, to.x, 0, to.z, to.yaw);
        const [cx, cz] = rows ? [c.x, c.z] : [to.x, to.z];
        chairs.move(i, cx, cz, rows ? c.y : 0);
        poseAt(seated.matrices, i, to.x, 0, to.z, to.yaw, new THREE.Vector3().setScalar(guestSize(i)));
        seated.move(i, to.x, to.z, 0);
      });
      shownStatuses = "";
      setStatuses(...lastStatuses);
    },
    pullChair(id, out) {
      const c = looseChair(id);
      if (c?.kind !== "hall" || !rows) return;
      chairMatrix(chairAt, c, out).toArray(chairs.matrices, HALL_CHAIRS.get(c)! * 16);
      chairs.touch();
    },
    useGuests(guests) {
      crowd = guests.map((g) => [createLevel(g.near, GUESTS_NEAR), createLevel(g.far, SEATS.length), createLevel(g.low, SEATS.length)]);
      for (const o of crowd.flat().flatMap((l) => l.meshes)) {
        if ((o.material as THREE.Material).transparent) o.renderOrder = 1; // брови ложатся поверх кожи
        nave.add(o);
      }
      people.visible = false;
      sortAll();
      drawAll(null);
    },
    setAvatar(next) {
      if (avatar) {
        scene.remove(avatar.root);
        avatar.dispose();
      }
      avatar = next;
      key.intensity = 0;
      shade.visible = false;
      // появится с первым шагом прогулки: пока камера летит к полу, фигуры в зале нет
      if (next) next.root.visible = false;
      if (next) scene.add(next.root);
    },
    moveAvatar(at, ground, yaw, mine, feet = ground, level = true) {
      if (!avatar) return;
      avatar.root.visible = shade.visible = true;
      cast.visible = level;
      avatar.headless((own = mine));
      if (corridor) corridor.mirror.visible = at.z > D / 2 - 3.5 && feet > -0.6; // из глубины зала его не видно
      avatar.root.position.set(at.x, feet, at.z);
      avatar.root.rotation.y = yaw;
      shade.position.set(at.x, ground + 0.004, at.z);
      key.intensity = KEY_LIGHT;
      key.target.position.set(at.x, ground + 0.804, at.z);
      key.position.set(at.x + 1.5, ground + 4.604, at.z - 1.9);
    },
    seatHits,
    tableHits,
    setStatuses,
    switches,
    tithe,
    things,
    dispose() {
      things.dispose();
      tithe.dispose();
      gloss.dispose();
      switches.reset();
      roomLights.reset();
      hitMat.dispose();
      for (const hit of [seatHits, tableHits]) {
        hit.geometry.dispose();
        hit.dispose();
      }
      glazing?.dispose();
      haze.dispose();
      avatar?.dispose();
      key.dispose();
      disposeTree(scene);
    },
  };
}
