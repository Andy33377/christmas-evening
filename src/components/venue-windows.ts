import * as THREE from "three";
import { HALL, STAGE } from "@/lib/hall-layout";
import { toWorld, WINDOWS_RIGHT } from "@/lib/venue";
import { HALL_GLSL, hallLight, PROBE } from "./shaders";

/**
 * Стёкла зала. За окнами — вечерняя площадь в снегу (public/models/square.webp из scripts/blender/square.py, для настроения, а не съёмка с места)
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
uniform sampler2D square; uniform float time;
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
  vec3 q = wp + eye * (d / max(-eye.x, .05));
  vec2 p = vec2(q.z + .12 * sin(time * .7 + q.y * 1.7 + d), q.y + time * speed) / cell;
  vec2 id = floor(p);
  vec2 at = fract(p) - .5 - (vec2(hash(id), hash(id + 7.3)) - .5) * .7;
  float r = mix(.035, .1, hash(id + 3.1));
  return (1. - smoothstep(r * .35, r, length(at))) * step(.35, hash(id + 1.7)) * (1. - smoothstep(6., 16., abs(q.z - wp.z)));
}
void main() {
  vec3 eye = normalize(wp - cameraPosition);
  vec3 col = vec3(.004, .005, .006);
  #ifdef WINDOW
  // Панорама снята с высоты CAM. Луч вниз приходит на настоящую землю, остальные — на дома в R метрах:
  // снег под окном лежит ровно, а площадь смещается вслед за шагами.
  vec3 from = wp - vec3(${(-W / 2).toFixed(2)}, GROUND + CAM, 0.);
  float side = dot(from, eye);
  float t = -side + sqrt(max(side * side - dot(from, from) + R * R, 0.));
  if (eye.y < -.001) t = min(t, (-CAM - from.y) / eye.y);
  vec3 to = normalize(from + eye * t);
  vec2 uv = vec2(.5 - atan(to.z, max(-to.x, 1e-4)) / (2. * HALF), (asin(clamp(to.y, -1., 1.)) + 1.5708) / (ELEV + 1.5708));
  col = texture2D(square, vec2(uv.x, min(uv.y, .995))).rgb;
  float snow = flakes(eye, .5, .3, .5) * .55 + flakes(eye, 2., .42, .62) * .7 + flakes(eye, 5., .7, .8) * .6;
  col = mix(col, vec3(.75, .82, .95), min(snow, .85) * smoothstep(.0, .35, -eye.x));
  // иней по краю стекла и снег на отливе
  float edge = pane.y > ${(HEIGHT - RADIUS).toFixed(2)} ? ${RADIUS.toFixed(2)} - length(vec2(pane.x, pane.y - ${(HEIGHT - RADIUS).toFixed(2)})) : min(${RADIUS.toFixed(2)} - abs(pane.x), pane.y);
  float grain = smoothNoise(pane * 60.) * .35 + smoothNoise(pane * 24.) * .4 + smoothNoise(pane * 9.) * .25;
  float frost = 1. - smoothstep(0., .1 + .12 * grain, edge);
  col = mix(col, vec3(.5, .6, .78), frost * .4);
  float drift = .06 + .025 * sin(pane.x * 5.) + .012 * sin(pane.x * 17.);
  col = mix(col, vec3(.42, .52, .72), 1. - smoothstep(drift - .012, drift, pane.y));
  #endif
  // отражение с поправкой на размеры комнаты: предметы стоят на своих местах
  vec3 seen = seenFrom(wp, reflect(eye, wn), 0.);
  float k = MIRROR + (1. - MIRROR) * pow(1. - clamp(dot(-eye, wn), 0., 1.), 5.);
  gl_FragColor = vec4(col * (1. - k) + seen * k, 1.);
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

export function createGlazing(square: THREE.Texture): Glazing {
  square.colorSpace = THREE.SRGBColorSpace;
  square.anisotropy = 8;
  const cube = new THREE.WebGLCubeRenderTarget(384, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const uniforms = {
    square: { value: square },
    time: { value: 0 },
    ...hallLight,
  };
  const material = (defines: Record<string, string>) => new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, defines, toneMapped: false });
  const rad = (deg: number) => THREE.MathUtils.degToRad(deg).toFixed(4);
  // границы панорамы — HALF и ELEV в square.py; земля на улице чуть ниже пола
  const glass = material({ WINDOW: "", MIRROR: ".08", HALF: rad(95), ELEV: rad(55), GROUND: "-.25", CAM: "1.65", R: "16." });
  const screen = material({ MIRROR: ".07" });

  const arch = new THREE.Shape();
  arch.moveTo(-RADIUS, 0);
  arch.lineTo(RADIUS, 0);
  arch.lineTo(RADIUS, HEIGHT - RADIUS);
  arch.absarc(0, HEIGHT - RADIUS, RADIUS, 0, Math.PI, false);
  arch.lineTo(-RADIUS, 0);
  const pane = new THREE.ShapeGeometry(arch, 24);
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
  // справа за окнами темно: в верхних стёклах виден зал, нижние матовые
  const dome = new THREE.Shape();
  dome.absarc(0, 0, RADIUS, 0, Math.PI, false);
  dome.lineTo(RADIUS, 0);
  const fan = new THREE.ShapeGeometry(dome, 24);
  for (const z of WINDOWS_RIGHT) {
    const m = new THREE.Mesh(fan, screen);
    m.position.set(W / 2 + DEPTH - 0.012, SILL + HEIGHT - RADIUS, z);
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
    tick: (s) => void (uniforms.time.value = s),
    dispose() {
      if (hallLight.hall.value === cube.texture) {
        hallLight.hall.value = null;
        hallLight.ready.value = 0;
      }
      cube.dispose();
      square.dispose();
    },
  };
}
