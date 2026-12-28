import * as THREE from "three";
import { CYCLE, lightAt, type Junction, type Light, type Road } from "@/lib/traffic";

/** Улица вблизи: бордюры, фонарные столбы, светофоры и переходы */
const GROUND = -0.5;

/** Ровный цвет с оттенком по сторонам и той же дымкой, что у всего города */
const painted = (haze: string) =>
  new THREE.ShaderMaterial({
    toneMapped: false,
    vertexColors: true,
    side: THREE.DoubleSide,
    vertexShader: `varying vec3 wp, tone; varying float lit;
void main() {
  mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
  m = m * instanceMatrix;
  #endif
  vec3 n = normalize(mat3(m) * normal);
  lit = .8 + .35 * max(n.y, 0.) + .2 * max(-n.x, 0.);
  tone = color;
  wp = (m * vec4(position, 1.)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.);
}`,
    fragmentShader: `varying vec3 wp, tone; varying float lit;
${haze}
void main() {
  gl_FragColor = vec4(hazed(tone * lit, wp), 1.);
  #include <colorspace_fragment>
}`,
  });

/** Слепить несколько брусков в одну сетку, каждый своим цветом */
function stuck(boxes: [THREE.BufferGeometry, number][]): THREE.BufferGeometry {
  const [pos, way, col]: number[][] = [[], [], []];
  for (const [g, hex] of boxes) {
    const flat = g.index ? g.toNonIndexed() : g;
    const c = new THREE.Color(hex);
    pos.push(...flat.getAttribute("position").array);
    way.push(...flat.getAttribute("normal").array);
    for (let i = 0; i < flat.getAttribute("position").count; i++) col.push(c.r, c.g, c.b);
  }
  return new THREE.BufferGeometry()
    .setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
    .setAttribute("normal", new THREE.Float32BufferAttribute(way, 3))
    .setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
}
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** Бордюры по обеим сторонам: камень и снег сверху. Там, где проходит другая улица, бордюра нет */
export function createCurbs(roads: readonly Road[], outside: (x: number, z: number) => boolean, haze: string): THREE.Object3D {
  const parts = roads.flatMap((r, road) => r.pts.slice(1).map((b, i) => ({ road, half: r.w / 2 + 0.6, a: r.pts[i], b })));
  const onRoad = (x: number, z: number, own: number) =>
    parts.some(({ road, half, a, b }) => {
      if (road === own) return false;
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(x - a[0] - dx * k, z - a[1] - dz * k) < half + 0.2;
    });
  const spots: number[][] = [];
  for (const { road, half, a, b } of parts) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.5 || roads[road].w < 5) continue;
    const [dx, dz] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const n = Math.ceil(len / 3);
    for (let j = 0; j < n; j++)
      for (const side of [-1, 1]) {
        const s = (len * (j + 0.5)) / n;
        const [x, z] = [a[0] + dx * s - dz * half * side, a[1] + dz * s + dx * half * side];
        if (outside(x, z) && !onRoad(x, z, road)) spots.push([x, z, Math.atan2(-dz, dx), len / n]);
      }
  }
  const curb = stuck([[box(1, 0.16, 0.26, 0, 0.08), 0x6d7186], [box(0.98, 0.06, 0.2, 0, 0.19), 0xaab4d0]]);
  const mesh = new THREE.InstancedMesh(curb, painted(haze), spots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  spots.forEach(([x, z, yaw, len], i) => mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, GROUND, z), q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw), new THREE.Vector3(len - 0.05, 1, 1))));
  mesh.computeBoundingSphere();
  return mesh;
}

/** Где висит лампа фонаря: на кронштейне над дорогой */
export const ARM = 1.3;

/** Фонарь: столб, кронштейн и колпак. lamps — x, z и куда смотрит кронштейн */
export function createLampPosts(lamps: number[][], haze: string): THREE.Object3D {
  const post = stuck([
    [new THREE.CylinderGeometry(0.07, 0.11, 7.3, 8).translate(0, 3.65, 0), 0x2b2f3c],
    [new THREE.CylinderGeometry(0.17, 0.2, 0.55, 8).translate(0, 0.27, 0), 0x23262f],
    [box(ARM, 0.08, 0.08, ARM / 2, 7.34, 0), 0x2b2f3c],
    [box(0.55, 0.14, 0.28, ARM, 7.34, 0), 0x1c1e26],
    [box(0.4, 0.06, 0.2, ARM, 7.25, 0), 0xffe2a8],
  ]);
  const mesh = new THREE.InstancedMesh(post, painted(haze), lamps.length);
  const m = new THREE.Matrix4();
  lamps.forEach(([x, z, ax, az], i) => mesh.setMatrixAt(i, m.makeRotationY(Math.atan2(-az, ax)).setPosition(x, GROUND, z)));
  mesh.computeBoundingSphere();
  return mesh;
}

const BULBS: [Light, number, number][] = [["red", 0xff3b2f, 3.82], ["yellow", 0xffc12e, 3.5], ["green", 0x2fe07a, 3.18]];

/** Светофоры на всех четырёх подходах, стоп-линии и зебры. update — переключить лампы */
export function createTrafficLights(list: readonly Junction[], haze: string): { group: THREE.Group; posts: readonly { x: number; z: number }[]; update(time: number): void } {
  const group = new THREE.Group();
  const poles: { x: number; z: number; yaw: number; axis: 0 | 1 }[] = [];
  const paint: number[][] = [];
  for (const j of list) {
    for (const axis of [0, 1] as const)
      for (const way of [-1, 1]) {
        const [dx, dz] = axis ? [-j.az * way, j.ax * way] : [j.ax * way, j.az * way];
        const [half, across] = axis ? [j.wb / 2, j.wa / 2] : [j.wa / 2, j.wb / 2];
        const back = across + 2.6;
        // по правую руку у подъезжающего
        poles.push({ x: j.x - dx * back - dz * (half + 0.9), z: j.z - dz * back + dx * (half + 0.9), yaw: Math.atan2(dz, -dx), axis });
        const yaw = Math.atan2(-dz, dx);
        for (let k = -half + 0.5; k <= half - 0.5; k += 1) paint.push([j.x - dx * (across + 1.4) - dz * k, j.z - dz * (across + 1.4) + dx * k, yaw, 1.6, 0.5]);
        paint.push([j.x - dx * (across + 2.6) - dz * (half / 2), j.z - dz * (across + 2.6) + dx * (half / 2), yaw, 0.3, half]);
      }
  }
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const marks = new THREE.InstancedMesh(stuck([[new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), 0x9ea4b8]]), painted(haze), paint.length);
  paint.forEach(([x, z, yaw, long, wide], i) => marks.setMatrixAt(i, m.compose(new THREE.Vector3(x, GROUND + 0.035, z), q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw), new THREE.Vector3(long, 1, wide))));
  // лицом (+x) навстречу машинам
  const body = stuck([
    [new THREE.CylinderGeometry(0.06, 0.08, 3.1, 8).translate(0, 1.55, 0), 0x3a3f4d],
    [box(0.24, 1.06, 0.34, 0, 3.5), 0x14151b],
    ...BULBS.map(([, , y]): [THREE.BufferGeometry, number] => [box(0.14, 0.04, 0.3, 0.17, y + 0.14), 0x14151b]),
  ]);
  const stands = new THREE.InstancedMesh(body, painted(haze), poles.length);
  const stand = (i: number) => m.makeRotationY(poles[i].yaw).setPosition(poles[i].x, GROUND, poles[i].z);
  poles.forEach((_, i) => stands.setMatrixAt(i, stand(i)));
  const bulbs = BULBS.map(([name, hex, y]) => {
    const g = new THREE.CircleGeometry(0.12, 14).rotateY(Math.PI / 2).translate(0.125, y, 0);
    const mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ toneMapped: false }), poles.length);
    poles.forEach((_, i) => mesh.setMatrixAt(i, stand(i)));
    return { mesh, name, on: new THREE.Color(hex), off: new THREE.Color(hex).multiplyScalar(0.12) };
  });
  group.add(marks, stands, ...bulbs.map((b) => b.mesh));
  group.traverse((o) => o instanceof THREE.InstancedMesh && o.computeBoundingSphere());
  let was = "";
  const update = (time: number) => {
    const now = `${lightAt(time, 0)} ${lightAt(time, 1)}`;
    if (now === was) return;
    was = now;
    for (const b of bulbs) {
      poles.forEach((p, i) => b.mesh.setColorAt(i, lightAt(time % CYCLE, p.axis) === b.name ? b.on : b.off));
      b.mesh.instanceColor!.needsUpdate = true;
    }
  };
  update(0);
  return { group,
    posts: poles, update };
}
