import * as THREE from "three";
import { HALL, STAGE } from "@/lib/hall-layout";
import { toWorld, VENUE } from "@/lib/venue";
import { LAMP_GLSL, lampUniforms } from "./lamps";

/**
 * Шейдеры зала: отражения в лаке, золоте и стекле, живая кожа, волосы и вязка, бархат стульев, лучи прожекторов.
 * Всё считается внутри обычной отрисовки, без проходов по всему экрану: телефону это почти ничего не стоит.
 */

/** Откуда снято отражение зала: середина, чуть выше голов */
export const PROBE = new THREE.Vector3(0, 1.9, 0.6);
/** Общие для всех материалов: снимок зала, точка съёмки, размеры комнаты. ready = 0, пока снимка нет. */
export const hallLight = {
  ...lampUniforms,
  hall: { value: null as THREE.CubeTexture | null },
  ready: { value: 0 },
  probe: { value: PROBE },
  room: { value: new THREE.Vector3(HALL.width / 200, VENUE.wallHeight / 2, HALL.height / 200) },
};

/** seenFrom — что видно из точки по направлению, с поправкой на стены; blur 0…6 — размытие. */
export const HALL_GLSL = `${LAMP_GLSL}
uniform samplerCube hall; uniform float ready; uniform vec3 probe; uniform vec3 room;
vec3 seenFrom(vec3 from, vec3 r, float blur) {
  if (ready < .5) return vec3(0.);
  vec3 wall = (sign(r) * room + vec3(0., room.y, 0.) - from) / (abs(r) + 1e-4) * sign(r);
  float t = max(min(min(wall.x, wall.y), wall.z), 0.);
  vec3 at = from + r * t; // снимок сделан при полном свете: выключенные ряды гаснут и в отражении
  return textureLod(hall, at - probe, blur).rgb * lampLight(min(at, vec3(1e3, ${(VENUE.wallHeight - 0.03).toFixed(3)}, 1e3)), -r, .02 + .09 * blur);
}`;

/** Клетки общего листа человека: TILE и ATLAS в scripts/blender/build_people.py, в точках */
const inTile = (x: number, y: number, w: number, h: number) => `(px.x > ${x}. && px.x < ${x + w}. && px.y > ${y}. && px.y < ${y + h}.)`;
const SKIN = `${inTile(960, 0, 704, 704)} || ${inTile(960, 704, 320, 320)}`;

/** Человек: свет проходит сквозь кожу, у вязки мягкий ворс по краю, у волос блик поперёк прядей, влажные глаза. */
/** close — фигура из отдельных волосков и с рельефом кожи: волоски освещены одинаково с обеих сторон, краснота на краю тени слабее */
export function living(m: THREE.MeshStandardMaterial, close = false) {
  m.customProgramCacheKey = () => (close ? "living-close" : "living");
  m.onBeforeCompile = (sh) => {
    if (close) sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nif (locks) normal = nonPerturbedNormal * faceDirection;");
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
vec2 px = vMapUv * vec2(2048., 1024.);
bool skin = ${SKIN};
bool locks = ${inTile(1664, 0, 384, 704)};
bool eyes = ${inTile(1536, 704, 192, 192)};
if (skin) diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.3, .59, .11))), diffuseColor.rgb, .86) * 1.1; // под лампами кожа не должна рыжеть
roughnessFactor = eyes ? .3 : skin ? .62 : ${inTile(1280, 704, 256, 320)} ? .42 : .92;`,
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{
  vec3 V = normalize(vViewPosition), N = normal;
  // на прогулке ведущий свет — ключевой (он в списке первый), в остальное время он погашен и светит солнце
  bool walk = directionalLights[0].color.r > 0.;
  vec3 L = walk ? directionalLights[0].direction : directionalLights[NUM_DIR_LIGHTS - 1].direction, sun = walk ? directionalLights[0].color : directionalLights[NUM_DIR_LIGHTS - 1].color;
  float nl = dot(N, L), rim = pow(1. - clamp(dot(N, V), 0., 1.), 3.);
  if (skin) {
    reflectedLight.directSpecular *= .45; // иначе лоб издали белеет
    float edge = smoothstep(-.4, .2, nl) * (1. - smoothstep(.05, .65, nl));
    reflectedLight.directDiffuse += diffuseColor.rgb * vec3(.2, .05, .025) * edge * sun * ${close ? ".3" : ".8"};
    reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1., .7, .55) * rim * .16;
  } else if (locks) {
    vec3 down = (viewMatrix * vec4(0., -1., 0., 0.)).xyz;
    vec3 T = normalize(down - N * dot(down, N) + 1e-4);
    float strand = dot(diffuseColor.rgb, vec3(.6));
    float th = dot(T, normalize(L + V)) + (strand - .12) * .8;
    float lit = smoothstep(-.2, .4, nl);
    reflectedLight.directSpecular += (diffuseColor.rgb * 1.6 + .015) * pow(max(1. - th * th, 0.), 26.) * lit * sun * .22;
  } else if (!eyes) {
    reflectedLight.indirectDiffuse += (diffuseColor.rgb * .8 + .02) * rim * .55;
  }
}
#endif`,
      );
  };
}

/** Прожекторы над сценой: x от середины сцены, z от её переднего края (par() в scripts/blender/build_venue.py) */
const stage = toWorld(STAGE.x + STAGE.width / 2, STAGE.y + STAGE.height / 2);
const FRONT = stage.z + STAGE.height / 200;
const LAMP_Y = VENUE.wallHeight - 0.84;
const BEAMS = [-2.95, -1.75, 0, 1.75].map((x) => ({ from: new THREE.Vector3(stage.x + x, LAMP_Y, FRONT + 2.4), to: new THREE.Vector3(stage.x + x * 0.55, 0.9, stage.z - 1.1) }));

export type Haze = { group: THREE.Group; tick(seconds: number): void; dispose(): void };

/** Мягкие лучи от прожекторов к сцене и пылинки в них. Видны только изнутри зала. */
export function createHaze(): Haze {
  const time = { value: 0 };
  const group = new THREE.Group();
  const cone = new THREE.CylinderGeometry(0.1, 0.95, 1, 28, 1, true).translate(0, -0.5, 0);
  const beam = new THREE.ShaderMaterial({
    uniforms: { time, lamps: lampUniforms.lamps },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: `varying vec3 n; varying vec3 e; varying vec3 w; varying float along;
void main() {
  vec4 p = modelMatrix * vec4(position, 1.);
  w = p.xyz; e = cameraPosition - p.xyz; along = -position.y;
  n = mat3(modelMatrix) * vec3(normal.x, 0., normal.z);
  gl_Position = projectionMatrix * viewMatrix * p;
}`,
    fragmentShader: `varying vec3 n; varying vec3 e; varying vec3 w; varying float along; uniform float time; uniform vec3 lamps;
void main() {
  // к краю конуса луч тает, поэтому самой поверхности не видно
  float body = pow(abs(dot(normalize(n), normalize(e))), 2.6);
  float fade = smoothstep(0., .06, along) * pow(1. - along, 1.5);
  float smoke = .8 + .2 * sin(w.x * 3.1 + time * .21 + sin(w.y * 2.3 - time * .17) * 1.4) * sin(w.y * 2.7 + w.z * 1.9 - time * .13);
  float near = smoothstep(.4, 1.6, length(e));
  gl_FragColor = vec4(vec3(1., .8, .52) * body * fade * smoke * near * (.27 - .04 * dot(lamps, vec3(1.))), 1.);
  #include <colorspace_fragment>
}`,
  });
  const down = new THREE.Vector3(0, -1, 0);
  for (const { from, to } of BEAMS) {
    const o = new THREE.Mesh(cone, beam);
    o.position.copy(from);
    o.scale.set(1, from.distanceTo(to), 1);
    o.quaternion.setFromUnitVectors(down, to.clone().sub(from).normalize());
    o.renderOrder = 3;
    group.add(o);
  }

  // пылинки: ровно в лучах, место каждой считается от номера
  const COUNT = 90;
  const spots = new Float32Array(COUNT * 3);
  const v = new THREE.Vector3();
  const rnd = (i: number) => ((Math.sin(i * 91.17) * 43758.5453) % 1 + 1) % 1;
  for (let i = 0; i < COUNT; i++) {
    const { from, to } = BEAMS[i % BEAMS.length];
    const t = 0.15 + rnd(i) * 0.75;
    v.lerpVectors(from, to, t);
    const r = (0.1 + 0.8 * t) * Math.sqrt(rnd(i + 300)) * 0.8;
    const a = rnd(i + 700) * Math.PI * 2;
    spots.set([v.x + Math.cos(a) * r, v.y, v.z + Math.sin(a) * r], i * 3);
  }
  const dustGeo = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(spots, 3));
  const dust = new THREE.ShaderMaterial({
    uniforms: { time },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: `uniform float time; varying float a;
void main() {
  float k = fract(sin(dot(position, vec3(12.99, 78.23, 37.72))) * 43758.5) * 6.283;
  vec3 p = position + vec3(sin(time * .13 + k) * .3, sin(time * .09 + k * 2.) * .25, cos(time * .11 + k * 3.) * .3);
  vec4 m = viewMatrix * modelMatrix * vec4(p, 1.);
  a = (.45 + .55 * sin(time * .6 + k * 5.)) * smoothstep(.5, 1.5, -m.z);
  gl_PointSize = clamp(16. / -m.z, 1.5, 9.);
  gl_Position = projectionMatrix * m;
}`,
    fragmentShader: `varying float a;
void main() {
  float d = length(gl_PointCoord - .5) * 2.;
  gl_FragColor = vec4(vec3(1., .86, .62) * max(a, 0.) * pow(max(1. - d, 0.), 2.) * .3, 1.);
  #include <colorspace_fragment>
}`,
  });
  const motes = new THREE.Points(dustGeo, dust);
  motes.frustumCulled = false;
  motes.renderOrder = 4;
  group.add(motes);

  return {
    group,
    tick: (s) => void (time.value = s),
    dispose() {
      cone.dispose();
      beam.dispose();
      dustGeo.dispose();
      dust.dispose();
    },
  };
}
