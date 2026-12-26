import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { HALL } from "@/lib/hall-layout";
import { CORRIDOR, corridorHash } from "@/lib/venue";
import { roomLit } from "./room-light";
import { detail, flatten, load, loadTile, reliefBody, type Tiles } from "./venue-model";
import { createFittings, tiled, veins, type Fittings } from "./venue-rooms";

/**
 * Коридор за дверью зала (scripts/blender/build_corridor.py). Загружается, когда человек начинает прогулку.
 * Кирпич, плитка и мрамор дорисовываются поверх запечённого света; зеркало отражает по-настоящему.
 */
export type Corridor = { root: THREE.Object3D; mirror: Reflector; glow: THREE.Object3D; fit: Fittings };

const f = (n: number) => n.toFixed(3);
const Z0 = HALL.height / 200 + CORRIDOR.wall;
const Z1 = Z0 + CORRIDOR.length;

/** Кладка: шаг в метрах, шов, рельеф. Издали швы растворяются, а не рябят. */
const glazed = (w: number, h: number, joint: number, dark: number, relief: number) => `
vec2 cell = vec2(${f(w)}, ${f(h)}), q = flatUv / cell;
q.x += .5 * mod(floor(q.y), 2.);
vec2 inner = (.5 - abs(fract(q) - .5)) * cell;
float px = max(length(fwidth(wp)), 1e-4), near = 1. - smoothstep(${f(h * 0.25)}, ${f(h * 0.7)}, px);
float body = smoothstep(${f(joint * 0.5)} - px * .5, ${f(joint)} + px, min(inner.x, inner.y));
float tone = fract(sin(dot(floor(q), vec2(12.99, 78.23))) * 43758.5) - .5;
float rough = texture2D(tile, flatUv / .37).b - .5 + (texture2D(tile, flatUv / .11).b - .5) * .6;
// свет сверху: верхняя грань светлее, нижняя в тени
float edge = (smoothstep(.72, .95, fract(q.y)) - smoothstep(.28, .05, fract(q.y))) * ${f(relief)};
float wallShade = mix(${f(dark)}, 1. + tone * ${f(relief * 0.6)} + rough * ${f(relief * 1.6)} + edge, body);
if (wn.y < .6) diffuseColor.rgb *= mix(${f(1 - (1 - dark) * ((2 * joint) / h) * 0.6)}, wallShade, near);`;

/** Полированный камень: в полу видны стены, светильники и тёмная надпись — по геометрии коридора, без снимка */
const STONE = `
vec3 slab = texture2D(tile, vec2(wp.x, wp.z) / 2.4).rgb;
diffuseColor.rgb *= slab * 1.12;
vec3 eye = normalize(wp - cameraPosition);
vec3 r = normalize(reflect(eye, vec3(0., 1., 0.)) + vec3(slab.r - .93, 0., slab.g - .93) * .04);
float up = (${f(CORRIDOR.height)} - wp.y) / max(r.y, 1e-3);
float side = ((r.x > 0. ? ${f(CORRIDOR.x1)} : ${f(CORRIDOR.x0)}) - wp.x) / (abs(r.x) < 1e-3 ? 1e-3 : r.x);
float end = ((r.z > 0. ? ${f(Z1)} : ${f(Z0)}) - wp.z) / (abs(r.z) < 1e-3 ? 1e-3 : r.z);
float t = min(up, min(side, end));
vec3 hit = wp + r * t;
vec3 seen = vec3(.5);
if (t < up) {
  bool bricked = (t == side && r.x > 0.) || hit.y < .98 || hit.y > ${f(CORRIDOR.height - 0.16)};
  seen = bricked ? vec3(.5) : vec3(.17);
  float hole = 1. - smoothstep(${f(CORRIDOR.door.w / 2)}, ${f(CORRIDOR.door.w / 2 + 0.15)}, abs(hit.x - ${f(CORRIDOR.door.x)}));
  if (t == end && hit.y < 2.1) seen = mix(seen, r.z > 0. ? vec3(.8) : vec3(.42, .3, .18), hole);
} else {
  for (int i = 0; i < 2; i++) {
    vec2 d = abs(hit.xz - vec2(${f(CORRIDOR.door.x)}, i == 0 ? ${f(Z0 + 1.75)} : ${f(Z0 + 4.55)})) - .3;
    seen += vec3(3.2, 3.05, 2.8) * (1. - smoothstep(-.05, .14, max(d.x, d.y)));
  }
}
float fres = .06 + .8 * pow(1. - r.y, 3.2);
diffuseColor.rgb = mix(diffuseColor.rgb, seen, clamp(fres, 0., .8) * smoothstep(.35, .7, slab.g));`;

/** Лакированные двери: волокна вдоль створки и мягкий блик от светильников */
const WOOD = `
float fibre = texture2D(tile, vec2(wp.x + wp.z, wp.y) / vec2(.5, .9)).r / .8;
vec3 we = normalize(cameraPosition - wp), wo = normalize(cross(dFdx(wp), dFdy(wp)));
if (dot(wo, we) < 0.) wo = -wo;
vec3 wr = reflect(-we, wo);
diffuseColor.rgb *= pow(fibre, 2.2);
diffuseColor.rgb += vec3(1., .93, .82) * (.05 * smoothstep(.1, .8, wr.y) + .1 * pow(1. - max(dot(wo, we), 0.), 4.)) * fibre;`;

/** Бархат: не блестит, а светлеет по краям складок */
const VELVET = `
vec3 vn = normalize(cross(dFdx(wp), dFdy(wp)));
diffuseColor.rgb *= 1. + (texture2D(tile, vec2(wp.z, wp.y) / .3).g - .5) * .16;
diffuseColor.rgb *= 1. + .45 * pow(1. - abs(dot(vn, normalize(cameraPosition - wp))), 3.);`;

export async function loadCorridor(tiles: Tiles): Promise<Corridor | null> {
  const [root, marble, brick, art] = await Promise.all([load("corridor"), loadTile("marble", true), loadTile("brick"), loadTile("rooms-art", true, true)]);
  root.updateMatrixWorld(true);
  if (root.getObjectByName("STONE_HALLWAY")?.userData.corridor !== corridorHash()) return null;
  for (const t of [marble, brick]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const made = flatten(root, tiles, (m, name) => {
    if (/STONE/.test(name)) detail(m, "stone", marble, STONE);
    else if (/BRICK/.test(name)) detail(m, "brick", brick, reliefBody([1.8, 1.8], 1.1, 0.75, 0.1));
    else if (/METRO/.test(name)) detail(m, "metro", tiles.weave, glazed(0.3, 0.1, 0.0045, 0.22, 0.05));
    else if (/MARBLE/.test(name)) detail(m, "r-wc", marble, veins(2.4, 1.1) + tiled(0.6, 0.6, 0.004, 0.55, { tone: 0.05, gloss: 0.4 }));
    else if (/VELVET/.test(name)) detail(m, "r-velvet", tiles.weave, VELVET);
    else if (/PLAIN/.test(name)) detail(m, "paint", tiles.weave, "diffuseColor.rgb *= 1. + (texture2D(tile, flatUv / .5).b - .5) * .05;");
    else if (/WOOD/.test(name)) detail(m, "oak", tiles.grain, WOOD);
    else if (/MIRROR/.test(name)) detail(m, "r-mirror", tiles.grain, "");
    else if (/ART/.test(name)) Object.assign(m, { map: art, transparent: true, polygonOffset: true, polygonOffsetFactor: -1 });
    else return false;
    return true;
  });
  for (const m of made) roomLit(m, "corridor");
  const fit = createFittings("corridor", root, tiles, (m) => roomLit(m, "corridor"));

  const { w, h, z } = CORRIDOR.mirror;
  const mirror = new Reflector(new THREE.PlaneGeometry(w, h), { textureWidth: 640, textureHeight: Math.round((640 * h) / w), multisample: 4, color: 0x7c7f7e });
  (mirror.material as THREE.Material).toneMapped = false;
  mirror.position.set(CORRIDOR.x1 - 0.045, 0.06 + h / 2, Z0 + z);
  mirror.rotation.y = -Math.PI / 2;
  root.add(mirror);
  // зал в зеркале не рисуется заново: в проёме двери виден его тёплый свет
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(CORRIDOR.door.w, CORRIDOR.door.h), new THREE.MeshBasicMaterial({ color: 0x8a6a45 }));
  glow.position.set(CORRIDOR.door.x, CORRIDOR.door.h / 2, HALL.height / 200 + 0.02);
  glow.visible = false;
  root.add(glow);
  return { root, mirror, glow, fit };
}
