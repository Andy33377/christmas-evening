import * as THREE from "three";
import { twinkle } from "./venue-model";

/** Небо и снегопад над двором. Показываются вместе с ним; снег падает вокруг камеры, поэтому хлопьев нужно немного */
const FLAKES = 900;
const BOX = [16, 9, 16];

export function createYardSky(): THREE.Group {
  const group = new THREE.Group();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(85, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
      vertexShader: `varying vec3 dir; void main() { dir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `varying vec3 dir;
void main() {
  // ранние зимние сумерки: тёплая полоса на западе, выше — синева
  vec3 d = normalize(dir);
  float up = clamp(d.y, 0., 1.);
  vec3 c = mix(vec3(.62, .55, .55), vec3(.2, .29, .45), smoothstep(0., .28, up));
  c = mix(c, vec3(.06, .1, .2), smoothstep(.2, .95, up));
  c += vec3(.5, .24, .08) * exp(-up * 9.) * smoothstep(.1, 1., -d.x);
  float cloud = sin(d.x * 5. + d.z * 3. + sin(d.z * 7.) * .8) * sin(d.z * 4. - d.x * 2.);
  c += vec3(.05, .05, .06) * smoothstep(.1, .9, cloud) * (1. - up);
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`,
    }),
  );
  sky.position.set(-14, 0, 0);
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
  a = step(p.x, -9.05) * step(-.3, p.y) * smoothstep(.3, 1.2, -m.z) * (1. - smoothstep(6., 9., -m.z)) * (.55 + k * .4);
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
