import * as THREE from "three";
import { HOUSES, ROADS, CITY } from "@/lib/city";

/**
 * Светящиеся вывески на домах вдоль улиц. Вывески придуманы для настроения: на карте таких нет.
 * Одна картинка на все надписи и один вызов отрисовки; свечение нарисовано прямо в картинке.
 */
const WORDS: [string, string][] = [
  ["КОФЕ", "#ffb13d"], ["АПТЕКА", "#3dffa0"], ["ЦВЕТЫ", "#ff5ab4"], ["КНИГИ", "#4fd2ff"],
  ["ХЛЕБ", "#ffd75a"], ["РЕМОНТ", "#ff5348"], ["МУЗЫКА", "#b47bff"], ["ЧАЙ", "#5affd8"],
];
const [CW, CH] = [128, 512];

export type Sign = { x: number; y: number; z: number; yaw: number; word: number; color: number };

/** На каких домах висят: у самой улицы, не сараи и не в нашем дворе. Торчат поперёк стены — их видно вдоль улицы */
export function citySigns(): Sign[] {
  const out: Sign[] = [];
  HOUSES.forEach((h, i) => {
    if (i % 3 || Math.min(h.w, h.d) < 6 || Math.hypot(h.x, h.z) > 700) return;
    let [best, to]: [number, [number, number]] = [Infinity, [0, 1]];
    for (const r of ROADS)
      for (let k = 1; k < r.pts.length; k++) {
        const [[ax, az], [bx, bz]] = [r.pts[k - 1], r.pts[k]];
        const [dx, dz] = [bx - ax, bz - az];
        const t = Math.max(0, Math.min(1, ((h.x - ax) * dx + (h.z - az) * dz) / (dx * dx + dz * dz || 1)));
        const [x, z] = [ax + dx * t - h.x, az + dz * t - h.z];
        if (x * x + z * z < best) [best, to] = [x * x + z * z, [x, z]];
      }
    if (best > 28 * 28) return;
    const [c, s] = [Math.cos(h.a), Math.sin(h.a)];
    const sides: [number, number, number, number][] = [[-s, c, h.w, h.d], [s, -c, h.w, h.d], [c, s, h.d, h.w], [-c, -s, h.d, h.w]];
    const [fx, fz, w, d] = sides.reduce((a, b) => (b[0] * to[0] + b[1] * to[1] > a[0] * to[0] + a[1] * to[1] ? b : a));
    const along = w / 2 - 0.6;
    const x = h.x + fx * (d / 2 + 0.75) - fz * along;
    const z = h.z + fz * (d / 2 + 0.75) + fx * along;
    const m = CITY.model;
    if (x > m.x0 - 3 && x < m.x1 + 3 && z > m.z0 - 3 && z < m.z1 + 3) return;
    const word = (i / 3) % WORDS.length;
    out.push({ x, y: h.floors > 1 ? 4.2 : 2.6, z, yaw: Math.atan2(-fz, fx), word, color: parseInt(WORDS[word][1].slice(1), 16) });
  });
  return out;
}

function atlas(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [CW * WORDS.length, CH];
  const g = canvas.getContext("2d")!;
  g.textAlign = "center";
  g.textBaseline = "middle";
  WORDS.forEach(([word, color], i) => {
    const x = i * CW + CW / 2;
    g.shadowColor = color;
    g.shadowBlur = 22;
    g.fillStyle = "rgba(14,10,26,.85)";
    g.fillRect(i * CW + 24, 24, CW - 48, CH - 48);
    g.strokeStyle = color;
    g.lineWidth = 4;
    g.strokeRect(i * CW + 24, 24, CW - 48, CH - 48);
    const step = Math.min(72, (CH - 90) / word.length);
    g.font = `800 ${Math.round(step * 0.86)}px system-ui, sans-serif`;
    g.fillStyle = color;
    [...word].forEach((letter, k) => g.fillText(letter, x, CH / 2 + (k - (word.length - 1) / 2) * step));
  });
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createSigns(signs: Sign[]): THREE.InstancedMesh {
  const g = new THREE.PlaneGeometry(1.1, 4);
  const word = new THREE.InstancedBufferAttribute(new Float32Array(signs.map((s) => s.word)), 1);
  g.setAttribute("word", word);
  const m = new THREE.MeshBasicMaterial({ map: atlas(), transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float word;")
      // с обратной стороны надпись читается так же, как с лицевой
      .replace("#include <uv_vertex>", `#include <uv_vertex>
vec3 face = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * vec3(0., 0., 1.));
vec3 at = (modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz;
float u = dot(cameraPosition - at, face) < 0. ? 1. - uv.x : uv.x;
vMapUv = vec2((u + word) / ${WORDS.length}., uv.y);`);
  };
  const mesh = new THREE.InstancedMesh(g, m, signs.length);
  const at = new THREE.Matrix4();
  signs.forEach((s, i) => mesh.setMatrixAt(i, at.makeRotationY(s.yaw).setPosition(s.x, s.y, s.z)));
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}
