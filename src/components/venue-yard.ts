import * as THREE from "three";
import { PLANS } from "@/lib/rooms";
import { createCity, cityLamps } from "./venue-city";
import { buildCar, type CarKind, type CarKit } from "./cars";
import type { HouseKit } from "./city-houses";
import { citySigns } from "./city-signs";
import { createBeams, createReflections, type Light } from "./venue-fx";
import { glowTexture, twinkle } from "./venue-model";

/**
 * Живое на улице: небо, снегопад, дым из труб, свет фонарей и редкие машины. Показывается вместе с двором и садом.
 * Снег падает вокруг камеры, поэтому хлопьев нужно немного.
 */
const FLAKES = 900;
const BOX = [16, 9, 16];

function createSky(): THREE.Group {
  const group = new THREE.Group();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(85, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
      // небо всегда вокруг глаз и дальше всего: по городу можно уйти на километр
      vertexShader: `varying vec3 dir; void main() { dir = position; gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww; }`,
      fragmentShader: `varying vec3 dir;
void main() {
  // ранние зимние сумерки: тёплая полоса на западе, выше — синева
  vec3 d = normalize(dir);
  float up = clamp(d.y, 0., 1.);
  vec3 c = mix(vec3(.27, .15, .34), vec3(.07, .07, .22), smoothstep(0., .28, up));
  c = mix(c, vec3(.012, .014, .06), smoothstep(.2, .95, up));
  c += vec3(.5, .24, .08) * exp(-up * 9.) * smoothstep(.1, 1., -d.x);
  c += vec3(.16, .09, .05) * exp(-up * 8.); // зарево города
  float cloud = sin(d.x * 5. + d.z * 3. + sin(d.z * 7.) * .8) * sin(d.z * 4. - d.x * 2.);
  c += vec3(.05, .05, .06) * smoothstep(.1, .9, cloud) * (1. - up);
  // первые звёзды и одна большая, рождественская, над церковью
  vec2 sp = vec2(atan(d.z, d.x) * 26., d.y * 34.);
  vec2 id = floor(sp), at = fract(sp) - .5;
  float h = fract(sin(dot(id, vec2(12.99, 78.23))) * 43758.5);
  at += vec2(fract(h * 71.) - .5, fract(h * 137.) - .5) * .7;
  c += vec3(.75, .82, 1.) * step(.86, h) * smoothstep(.09, .0, length(at)) * smoothstep(.16, .5, up) * (.4 + .6 * fract(h * 311.));
  vec3 star = normalize(vec3(.42, .52, .74));
  vec3 e1 = normalize(cross(star, vec3(0., 1., 0.))), e2 = cross(e1, star);
  vec2 q = vec2(dot(d, e1), dot(d, e2));
  if (dot(d, star) > 0.) {
    float r = length(q);
    c += vec3(1., .95, .82) * (smoothstep(.007, .002, r) + .5 * exp(-r * 70.)
      + .8 * exp(-abs(q.x) * 900.) * exp(-abs(q.y) * 26.) + .8 * exp(-abs(q.y) * 900.) * exp(-abs(q.x) * 40.));
  }
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -1;

  const at = new Float32Array(FLAKES * 3);
  const rnd = (i: number) => ((Math.sin(i * 91.17) * 43758.5453) % 1 + 1) % 1;
  for (let i = 0; i < FLAKES * 3; i++) at[i] = rnd(i + 1) * BOX[i % 3];
  const snow = new THREE.Points(
    new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(at, 3)),
    new THREE.ShaderMaterial({
      uniforms: { time: twinkle },
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      vertexShader: `uniform float time; varying float a;
void main() {
  vec3 box = vec3(${BOX.map((n) => n.toFixed(1)).join(", ")});
  float k = fract(position.x * 7.3 + position.z * 3.1);
  vec3 p = position;
  p.y -= time * (.55 + k * .5);
  p.x += sin(time * (.4 + k * .5) + k * 40.) * .35;
  p.z += cos(time * (.3 + k * .4) + k * 70.) * .3;
  p = mod(p - cameraPosition + box * .5, box) - box * .5 + cameraPosition;
  vec4 m = viewMatrix * vec4(p, 1.);
  // под крышу снег не залетает
  bool roofed = abs(p.x) < 9.1 && p.z > -8.5 && p.z < 17. || p.x > -3.3 && p.x < 8.1 && p.z > -12.9 && p.z < -8.
    || p.y < 3. && (p.x > -8.6 && p.x < 0. && p.z > 16. && p.z < 23.4 || length(p.xz - vec2(15.2, 25.)) < 2.5)
    || p.y < 2.7 && (p.x > 10.4 && p.x < 14.9 && p.z > -12.6 && p.z < -6.4 || p.x > 9.2 && p.x < 13.5 && p.z > -17. && p.z < -13.2);
  a = (roofed ? 0. : 1.) * step(-.3, p.y) * smoothstep(.3, 1.2, -m.z) * (1. - smoothstep(6., 9., -m.z)) * (.55 + k * .4);
  gl_PointSize = clamp((14. + k * 14.) / max(-m.z, .1), 1.5, 16.);
  gl_Position = projectionMatrix * m;
}`,
      fragmentShader: `varying float a;
void main() {
  float d = length(gl_PointCoord - .5) * 2.;
  gl_FragColor = vec4(vec3(.94, .97, 1.), a * smoothstep(1., .25, d));
  #include <colorspace_fragment>
}`,
    }),
  );
  snow.frustumCulled = false;
  snow.renderOrder = 3;
  group.add(sky, snow);
  return group;
}

const spots = (kind: string) => [...PLANS.yard.spots, ...PLANS.back.spots, ...PLANS.garden.spots].filter((s) => s.kind === kind);

/** Ореолы фонарей */
function createLamps(): THREE.Points {
  const at = spots("lamp").flatMap((s) => [s.x, s.y + 0.02, s.z]);
  const lamps = new THREE.Points(
    new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(at, 3)),
    new THREE.PointsMaterial({ map: glowTexture(), size: 3.8, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffc27a, toneMapped: false }),
  );
  lamps.renderOrder = 2;
  return lamps;
}

/** Лучи и отражения: фонари у церкви и на дальних улицах */
function createShine(): THREE.Object3D[] {
  const near: Light[] = spots("lamp").map((s) => ({ x: s.x, y: s.y, z: s.z }));
  const far: Light[] = cityLamps().map(([x, z]) => ({ x, y: 6.7, z }));
  const signs: Light[] = citySigns().map((s) => ({ x: s.x, y: s.y, z: s.z, color: s.color }));
  return [createBeams([...near, ...far], -0.42), createReflections([...near, ...far, ...signs], -0.36)];
}

const PUFFS = 14;
/** Дым из труб: клубы поднимаются, расходятся и тают */
function createSmoke(): THREE.Points {
  const at: number[] = [];
  const age: number[] = [];
  for (const s of spots("smoke"))
    for (let i = 0; i < PUFFS; i++) {
      at.push(s.x, s.y, s.z);
      age.push(i / PUFFS + ((s.x * 0.37) % 1));
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("age", new THREE.Float32BufferAttribute(age, 1));
  const smoke = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      uniforms: { time: twinkle, map: { value: glowTexture() } },
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      vertexShader: `uniform float time; attribute float age; varying float a;
void main() {
  float t = fract(age + time * .055);
  vec3 p = position;
  p.y += t * 5.2 - t * t * 1.2;
  p.x += t * t * 3.4 + sin(age * 40. + time * .5) * .16 * t;
  p.z += cos(age * 23. + time * .4) * .22 * t;
  a = smoothstep(0., .1, t) * pow(1. - t, 1.6) * .34;
  vec4 m = viewMatrix * vec4(p, 1.);
  gl_PointSize = min((.45 + t * 2.4) * projectionMatrix[1][1] * 420. / max(-m.z, 1.), 260.);
  gl_Position = projectionMatrix * m;
}`,
      fragmentShader: `uniform sampler2D map; varying float a;
void main() {
  gl_FragColor = vec4(vec3(.62, .66, .74), texture2D(map, gl_PointCoord).a * a);
  #include <colorspace_fragment>
}`,
    }),
  );
  smoke.frustumCulled = false;
  smoke.renderOrder = 2;
  return smoke;
}

const SPARKS = 34;
/** Костёр в саду: язычки пламени и искры поднимаются и гаснут */
function createFire(): THREE.Points {
  const at: number[] = [];
  const seed: number[] = [];
  for (const s of spots("fire"))
    for (let i = 0; i < SPARKS; i++) {
      at.push(s.x, s.y, s.z);
      seed.push(i);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("seed", new THREE.Float32BufferAttribute(seed, 1));
  const fire = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      uniforms: { time: twinkle, map: { value: glowTexture() } },
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `uniform float time; attribute float seed; varying vec4 tint;
void main() {
  float h = fract(sin(seed * 12.99) * 43758.5), spark = step(${(SPARKS - 8).toFixed(1)}, seed);
  float t = fract(h + time * mix(.9 + h * .5, .35 + h * .2, spark));
  vec3 p = position;
  float a = seed * 2.4, r = .3 * fract(h * 71.) * (1. - t * .8);
  p.x += cos(a) * r + sin(time * 3. + seed) * .07 * t * (1. + spark * 4.);
  p.z += sin(a) * r + cos(time * 2.6 + seed) * .07 * t * (1. + spark * 4.);
  p.y += t * mix(1.35 + h * .5, 3., spark);
  float k = smoothstep(0., .12, t) * (1. - t);
  tint = vec4(mix(vec3(1., .62, .2), vec3(.95, .2, .04), smoothstep(.1, .8, t)), k * mix(.95, 1., spark));
  vec4 m = viewMatrix * vec4(p, 1.);
  gl_PointSize = min(mix(.95 * (1.15 - t), .06, spark) * projectionMatrix[1][1] * 420. / max(-m.z, .6), 240.);
  gl_Position = projectionMatrix * m;
}`,
      fragmentShader: `uniform sampler2D map; varying vec4 tint;
void main() {
  gl_FragColor = vec4(tint.rgb, texture2D(map, gl_PointCoord).a * tint.a);
  #include <colorspace_fragment>
}`,
    }),
  );
  fire.frustumCulled = false;
  fire.renderOrder = 2;
  return fire;
}

/** Пятно света фар на дороге: ярче у машины, дальше расходится и гаснет */
function beam(): THREE.Mesh {
  const g = new THREE.PlaneGeometry(9, 4.2).rotateX(-Math.PI / 2).translate(6.4, 0.05, 0);
  return new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms: { k: { value: 0 } },
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      vertexShader: "varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: `uniform float k; varying vec2 at;
void main() {
  float wide = mix(.16, .5, at.x), y = abs(at.y - .5);
  float two = exp(-pow((y - .16) / .13, 2.)) * .5 + .6;
  float a = smoothstep(wide, wide * .2, y) * smoothstep(0., .1, at.x) * pow(1. - at.x, 1.5) * two;
  gl_FragColor = vec4(vec3(1., .86, .6) * a * k * .55, 1.);
  #include <colorspace_fragment>
}`,
    }),
  );
}

/** Горящие фары в осях машины, которая смотрит в +x: два огонька и пятно света впереди; k — от 0 до 1 */
export function headlights(): { parts: THREE.Object3D[]; set(k: number): void } {
  const light = beam();
  const lamps = new THREE.PointsMaterial({ map: glowTexture(), size: 0.95, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe2b4, toneMapped: false });
  const eyes = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([2.12, 0.66, -0.55, 2.12, 0.66, 0.55], 3)), lamps);
  light.renderOrder = eyes.renderOrder = 2;
  return {
    parts: [light, eyes],
    set(k) {
      (light.material as THREE.ShaderMaterial).uniforms.k.value = k;
      lamps.opacity = k;
    },
  };
}

type Lane = { root: THREE.Group; shine: (k: number) => void; dir: 1 | -1; z: number; x: number; v: number; wait: number };
const ENDS = [-150, 150]; // до конца видимой улицы: раньше машины таяли прямо перед глазами
const CRUISE = 7.5;

/** Двор с улицей: группа для сцены и шаг. who — все, кто сейчас стоит на улице: машина их пропускает */
export function createYardLife(cars: CarKit | null, houses: HouseKit | null) {
  const group = new THREE.Group();
  group.add(createSky(), createCity(houses, cars), createLamps(), ...createShine(), createSmoke(), createFire());
  const passing: [CarKind, number][] = cars ? [["sedan", 0x9aa1a9], ["hatch", 0x7a1f24]] : [];
  const lanes: Lane[] = passing.map(([kind, paint], i) => {
    const root = new THREE.Group();
    const dir = i ? -1 : 1;
    const { parts, set } = headlights();
    root.add(buildCar(cars!, kind, paint), ...parts);
    root.rotation.y = dir > 0 ? 0 : Math.PI;
    root.visible = false;
    group.add(root);
    return { root, shine: set, dir, z: dir > 0 ? -24.42 : -27.53, x: 0, v: 0, wait: 5000 + i * 11000 };
  });
  return {
    group,
    /** машины, которые сейчас едут мимо */
    cars: () => lanes.filter((c) => c.root.visible).map((c) => ({ x: c.x, z: c.z, yaw: (-c.dir * Math.PI) / 2 })),
    step(ms: number, who: Iterable<{ x: number; z: number }>) {
      // в спокойном режиме (и на снимках) время проматывается разом — улица тогда пустая
      if (ms > 1000) return;
      const s = ms / 1000;
      const near = [...who];
      for (const c of lanes) {
        if (c.wait > 0) {
          c.wait -= ms;
          if (c.wait > 0) continue;
          c.x = ENDS[c.dir > 0 ? 0 : 1];
          c.v = 2;
          c.root.visible = true;
        }
        const left = Math.abs(ENDS[c.dir > 0 ? 1 : 0] - c.x);
        const gap = Math.min(...near.filter((p) => Math.abs(p.z - c.z) < 1.7).map((p) => (p.x - c.x) * c.dir - 2.2).filter((d) => d > -2.4), Infinity);
        // тормозит заранее и останавливается за полтора метра
        const want = Math.min(CRUISE, Math.sqrt(2 * 3.4 * Math.max(0, gap - 1.5)), 1.5 + left * 0.8);
        c.v = want < c.v ? Math.max(want, c.v - 9 * s) : Math.min(want, c.v + 2.4 * s);
        c.x += c.v * c.dir * s;
        const seen = Math.min(1, Math.abs(c.x - ENDS[c.dir > 0 ? 0 : 1]) / 3, left / 3);
        c.root.position.set(c.x, -0.4 + Math.sin(c.x * 2.3) * 0.006, c.z);
        c.root.scale.setScalar(Math.max(0.001, seen));
        c.shine(seen);
        if (left < 0.3) {
          c.root.visible = false;
          c.wait = 9000 + Math.random() * 14000;
        }
      }
    },
  };
}
