import * as THREE from "three";
import { HALL, STAGE } from "@/lib/hall-layout";
import { toWorld, WINDOWS_RIGHT } from "@/lib/venue";
import { HALL_GLSL, hallLight, PROBE } from "./shaders";

/**
 * Стёкла зала. За окнами — двор и стоянка у церкви (снимки с наших же моделей, npm run views:build)
 * и падающий снег; в стёклах и экранах отражается сам зал. Отражение снимается один раз, после загрузки модели.
 * Размеры окон повторяют windowed_wall() из scripts/blender/build_venue.py.
 */
const W = HALL.width / 100;
const DEPTH = 0.2;
const SILL = 0.9;
const HEIGHT = 1.95;
const RADIUS = 0.85;
const CENTERS = [0, 1, 2, 3, 4].map((i) => i * 2.35 - 4.4);

const vertexShader = `varying vec3 wp; varying vec3 wn; varying vec2 pane;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  wp = w.xyz; pane = position.xy; wn = normalize(mat3(modelMatrix) * vec3(0., 0., 1.));
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const fragmentShader = `varying vec3 wp; varying vec3 wn; varying vec2 pane;
uniform sampler2D view; uniform float time;
${HALL_GLSL}
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
/** Гладкий шум: без клеток, видных вплотную */
float smoothNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
}
/** Снег на плоскости в d метрах за стеклом */
float flakes(vec3 eye, float d, float cell, float speed) {
  vec3 q = wp + eye * (d / max(dot(eye, FACE), .05));
  vec2 p = vec2(dot(q, SIDE) + .12 * sin(time * .7 + q.y * 1.7 + d), q.y + time * speed) / cell;
  vec2 id = floor(p);
  vec2 at = fract(p) - .5 - (vec2(hash(id), hash(id + 7.3)) - .5) * .7;
  float r = mix(.035, .1, hash(id + 3.1));
  return (1. - smoothstep(r * .35, r, length(at))) * step(.35, hash(id + 1.7)) * (1. - smoothstep(6., 16., abs(dot(q - wp, SIDE))));
}
void main() {
  vec3 eye = normalize(wp - cameraPosition);
  vec3 col = vec3(.004, .005, .006);
  #ifdef WINDOW
  // Панорама снята с высоты CAM. Луч вниз приходит на настоящую землю, остальные — на дома в R метрах:
  // снег под окном лежит ровно, а площадь смещается вслед за шагами.
  vec3 from = wp - FROM;
  float side = dot(from, eye);
  float t = -side + sqrt(max(side * side - dot(from, from) + R * R, 0.));
  if (eye.y < -.001) t = min(t, (-CAM - from.y) / eye.y);
  vec3 to = normalize(from + eye * t);
  vec2 uv = vec2(.5 - atan(dot(to, SIDE), max(dot(to, FACE), 1e-4)) / (2. * HALF), (asin(clamp(to.y, -1., 1.)) + 1.5708) / (ELEV + 1.5708));
  col = texture2D(view, vec2(uv.x, min(uv.y, .995))).rgb;
  float snow = flakes(eye, .5, .3, .5) * .55 + flakes(eye, 2., .42, .62) * .7 + flakes(eye, 5., .7, .8) * .6;
  col = mix(col, vec3(.75, .82, .95), min(snow, .85) * smoothstep(.0, .35, dot(eye, FACE)));
  // иней по краю стекла и снег на отливе
  float edge = pane.y > SPRING ? RAD - length(vec2(pane.x, pane.y - SPRING)) : min(RAD - abs(pane.x), pane.y);
  float grain = smoothNoise(pane * 60.) * .35 + smoothNoise(pane * 24.) * .4 + smoothNoise(pane * 9.) * .25;
  float frost = 1. - smoothstep(0., .1 + .12 * grain, edge);
  col = mix(col, vec3(.5, .6, .78), frost * .4);
  float drift = .06 + .025 * sin(pane.x * 5.) + .012 * sin(pane.x * 17.);
  col = mix(col, vec3(.42, .52, .72), 1. - smoothstep(drift - .012, drift, pane.y));
  #endif
  #ifdef PLAIN
  gl_FragColor = vec4(col, 1.);
  #else
  // отражение с поправкой на размеры комнаты: предметы стоят на своих местах
  vec3 seen = seenFrom(wp, reflect(eye, wn), 0.);
  float k = MIRROR + (1. - MIRROR) * pow(1. - clamp(dot(-eye, wn), 0., 1.), 5.);
  gl_FragColor = vec4(col * (1. - k) + seen * k, 1.);
  #endif
  #include <colorspace_fragment>
}`;

export type Glazing = {
  group: THREE.Group;
  /** снять отражение зала; вызывать, когда модель уже на сцене */
  capture(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void;
  /** время снегопада, с */
  tick(seconds: number): void;
  dispose(): void;
};

const rad = (deg: number) => THREE.MathUtils.degToRad(deg).toFixed(4);
const vec = (...v: number[]) => `vec3(${v.map((n) => n.toFixed(2)).join(", ")})`;
/**
 * Откуда и куда снят каждый вид: to — наружу, left — влево, если смотреть в окно, from — глаз у стекла, r — на каком расстоянии дома и машины.
 * По этим же числам их снимает scripts/windows/views.mts; out — на сколько метров камера выходит за толщу стены.
 */
export const VIEWS = {
  west: { to: [-1, 0, 0], left: [0, 0, 1], from: [-W / 2, 1.4, 0], r: 15, out: 1.9, width: 2400 },
  east: { to: [1, 0, 0], left: [0, 0, -1], from: [W / 2, 1.4, -0.6], r: 17, out: 2.1, width: 1600 },
  south: { to: [0, 0, 1], left: [1, 0, 0], from: [2.4, 1.4, 14.6], r: 9, out: 2.45, width: 1600 },
} as const;
export type View = keyof typeof VIEWS;
/** Границы снимка, градусы: в стороны от середины и вверх от горизонта; вниз — до самой земли */
export const SPREAD = { half: 95, up: 55 };
/** земля на улице ниже глаза на столько */
const DROP = 1.65;
const looking = (view: View, radius: number, spring: number): Record<string, string> => {
  const { to, left, from, r } = VIEWS[view];
  return { WINDOW: "", HALF: rad(SPREAD.half), ELEV: rad(SPREAD.up), CAM: DROP.toFixed(2), R: r.toFixed(1), FACE: vec(...to), SIDE: vec(...left), FROM: vec(...from), RAD: radius.toFixed(3), SPRING: spring.toFixed(3) };
};
const vista = (t: THREE.Texture) => Object.assign(t, { colorSpace: THREE.SRGBColorSpace, anisotropy: 8 });
const clock = { value: 0 };

/** Окна столовой и кухни смотрят на задний двор. Размеры — arch_window() в rooms_ground.py */
export function backWindows(view: THREE.Texture): THREE.Group {
  const group = new THREE.Group();
  for (const [x0, x1, y0, top] of [[-0.35, 0.95, 0.95, 2.45], [4.05, 5.2, 1, 2.35]]) {
    const r = (x1 - x0) / 2;
    const spring = top - y0 - r;
    const material = new THREE.ShaderMaterial({ uniforms: { view: { value: vista(view) }, time: clock, ...hallLight }, vertexShader, fragmentShader, defines: { PLAIN: "", ...looking("south", r, spring) }, toneMapped: false });
    const m = new THREE.Mesh(new THREE.ShapeGeometry(arched(r, spring), 20), material);
    m.position.set((x0 + x1) / 2, y0, 14.6 + 0.225);
    m.rotation.y = Math.PI;
    group.add(m);
  }
  return group;
}

function arched(r: number, spring: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-r, 0);
  s.lineTo(r, 0);
  s.lineTo(r, spring);
  s.absarc(0, spring, r, 0, Math.PI, false);
  s.lineTo(-r, 0);
  return s;
}

export function createGlazing(west: THREE.Texture, east: THREE.Texture | null): Glazing {
  const cube = new THREE.WebGLCubeRenderTarget(384, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const material = (defines: Record<string, string>, view: THREE.Texture | null = null) => new THREE.ShaderMaterial({ uniforms: { view: { value: view && vista(view) }, time: clock, ...hallLight }, vertexShader, fragmentShader, defines, toneMapped: false });
  const glass = material({ MIRROR: ".08", ...looking("west", RADIUS, HEIGHT - RADIUS) }, west);
  const screen = material({ MIRROR: ".07" });

  const pane = new THREE.ShapeGeometry(arched(RADIUS, HEIGHT - RADIUS), 24);
  const tv = new THREE.PlaneGeometry(1.46, 0.8);

  const group = new THREE.Group();
  for (const z of CENTERS) {
    const m = new THREE.Mesh(pane, glass);
    m.position.set(-W / 2 - DEPTH + 0.012, SILL, z);
    m.rotation.y = Math.PI / 2;
    group.add(m);
  }
  const stage = toWorld(STAGE.x + STAGE.width / 2, STAGE.y);
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(tv, screen);
    m.position.set(stage.x + s * 6.15, 2.36, stage.z + 0.104);
    group.add(m);
  }
  // справа нижние стёкла матовые, а в верхних видна стоянка
  const over = east ? material({ MIRROR: ".08", ...looking("east", RADIUS, HEIGHT - RADIUS) }, east) : screen;
  const dome = new THREE.Shape();
  dome.absarc(0, HEIGHT - RADIUS, RADIUS, 0, Math.PI, false);
  dome.lineTo(RADIUS, HEIGHT - RADIUS);
  const fan = new THREE.ShapeGeometry(dome, 24);
  for (const z of WINDOWS_RIGHT) {
    const m = new THREE.Mesh(fan, over);
    m.position.set(W / 2 + DEPTH - 0.012, SILL, z);
    m.rotation.y = -Math.PI / 2;
    group.add(m);
  }
  // телевизор на задней стене наклонён к залу
  const rear = new THREE.Mesh(tv, screen);
  const lean = new THREE.Vector3(0, -Math.sin(0.2), -Math.cos(0.2));
  rear.position.set(0, 2.28, HALL.height / 200 - 0.3).addScaledVector(lean, 0.031);
  rear.lookAt(rear.position.clone().add(lean));
  group.add(rear);

  return {
    group,
    capture(renderer, scene) {
      group.visible = false;
      // пока зал снимается, сам в себе он не отражается
      hallLight.hall.value = null;
      hallLight.ready.value = 0;
      const camera = new THREE.CubeCamera(0.1, 40, cube);
      camera.position.copy(PROBE);
      camera.update(renderer, scene);
      hallLight.hall.value = cube.texture;
      hallLight.ready.value = 1;
      group.visible = true;
    },
    tick: (s) => void (clock.value = s),
    dispose() {
      if (hallLight.hall.value === cube.texture) {
        hallLight.hall.value = null;
        hallLight.ready.value = 0;
      }
      cube.dispose();
      west.dispose();
      east?.dispose();
    },
  };
}
