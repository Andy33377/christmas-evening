import * as THREE from "three";
import { twinkle } from "./venue-model";

/**
 * Вечерняя улица: лучи под фонарями в снегопаде и блики на мокрой дороге.
 * Без постобработки и второй отрисовки сцены, чтобы телефон не тормозил: по одному вызову на всё.
 */
export type Light = { x: number; y: number; z: number; /** цвет отражения; без него тёплый свет фонаря */ color?: number };

function instanced(base: THREE.BufferGeometry, at: Light[], ground: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  for (const [k, a] of Object.entries(base.attributes)) g.setAttribute(k, a);
  g.setAttribute("at", new THREE.InstancedBufferAttribute(new Float32Array(at.flatMap((l) => [l.x, l.y - ground, l.z])), 3));
  return g;
}

function additive(vertexShader: string, fragmentShader: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ uniforms: { time: twinkle }, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, vertexShader, fragmentShader });
}

function placed(g: THREE.BufferGeometry, m: THREE.Material, ground: number): THREE.Mesh {
  const mesh = new THREE.Mesh(g, m);
  mesh.position.y = ground;
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}

/** Конус света от фонаря до земли: ярче по середине и у лампы */
export function createBeams(at: Light[], ground: number): THREE.Mesh {
  // вершина в начале координат, основание на единицу ниже
  const cone = new THREE.ConeGeometry(1, 1, 20, 1, true).translate(0, -0.5, 0);
  return placed(
    instanced(cone, at, ground),
    additive(
      `attribute vec3 at; varying float down, side; varying float far;
void main() {
  down = -position.y;
  vec3 p = vec3(position.x * at.y * .42, at.y + position.y * at.y, position.z * at.y * .42) + vec3(at.x, 0., at.z);
  vec4 wp = modelMatrix * vec4(p, 1.);
  vec3 n = normalize(vec3(position.x, .42, position.z));
  side = abs(dot(n.xz, normalize(cameraPosition.xz - wp.xz)));
  float d = length(cameraPosition - wp.xyz);
  far = smoothstep(1.5, 6., d) * (1. - smoothstep(60., 140., d));
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
      `varying float down, side; varying float far;
void main() {
  float a = pow(side, 1.8) * (1. - down * .85) * smoothstep(0., .06, down) * far * .34;
  gl_FragColor = vec4(vec3(1., .72, .4) * a, 1.);
  #include <colorspace_fragment>
}`,
    ),
    ground,
  );
}

/** Отражение фонаря в мокром асфальте: дрожащая дорожка от подножия к глазам */
export function createReflections(at: Light[], ground: number): THREE.Mesh {
  const strip = new THREE.PlaneGeometry(1, 1, 1, 8).translate(0, 0.5, 0);
  const g = instanced(strip, at, ground);
  const tint = new THREE.Color();
  g.setAttribute("tint", new THREE.InstancedBufferAttribute(new Float32Array(at.flatMap((l) => tint.setHex(l.color ?? 0xffd59a).toArray())), 3));
  return placed(
    g,
    additive(
      `attribute vec3 at, tint; varying vec2 q; varying vec3 wp, hue; varying float far;
void main() {
  q = vec2(position.x * 2., position.y);
  hue = tint;
  vec2 to = cameraPosition.xz - at.xz;
  float d = length(to);
  to /= max(d, .001);
  float len = min(d * .85, at.y * 3.);
  vec2 xz = at.xz + to * position.y * len + vec2(-to.y, to.x) * position.x * (.6 + position.y * 1.4);
  wp = vec3(xz.x, 0., xz.y);
  far = smoothstep(2., 5., d) * (1. - smoothstep(55., 120., d));
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(wp, 1.);
}`,
      `uniform float time; varying vec2 q; varying vec3 wp, hue; varying float far;
void main() {
  // рябь растянута поперёк взгляда, как на настоящей луже
  float ripple = .55 + .45 * sin(q.y * 41. + sin(wp.x * 2.7 + time * .8) * 2.) * sin(wp.z * 3.3 + wp.x * 1.9);
  float a = pow(max(0., 1. - abs(q.x)), 2.) * smoothstep(0., .08, q.y) * pow(1. - q.y, 1.3) * ripple * far * .95;
  gl_FragColor = vec4(hue * a, 1.);
  #include <colorspace_fragment>
}`,
    ),
    ground,
  );
}
