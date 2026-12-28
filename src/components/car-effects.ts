import * as THREE from "three";
import type { Driving } from "@/lib/car";

/** Занос видно: из-под задних колёс летит снег, а за машиной остаются две тёмные полосы */
const PUFFS = 90;
const MARKS = 500;

export function createSkid(): { group: THREE.Group; step(c: Driving | null, dt: number): boolean; dispose(): void } {
  const group = new THREE.Group();
  const at = new Float32Array(PUFFS * 3).fill(-100);
  const fly = Array.from({ length: PUFFS }, () => ({ x: 0, y: 0, z: 0, life: 0 }));
  const snow = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(at, 3));
  const dot = document.createElement("canvas");
  dot.width = dot.height = 64;
  const ctx = dot.getContext("2d")!;
  const fade = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  fade.addColorStop(0, "rgba(255,255,255,.9)");
  fade.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 64);
  const puffs = new THREE.Points(snow, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(dot), size: 0.7, transparent: true, opacity: 0.75, depthWrite: false, color: 0xdfe6f5 }));
  puffs.frustumCulled = false;
  const marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x10131c, transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), MARKS);
  marks.frustumCulled = false;
  marks.count = 0;
  group.add(marks, puffs);
  const m = new THREE.Matrix4();
  const last: ({ x: number; z: number } | null)[] = [null, null];
  let next = 0;
  let puff = 0;
  return {
    group,
    step(c, dt) {
      const sliding = !!c && Math.abs(c.lat) > 1.6;
      let alive = false;
      for (const side of [0, 1]) {
        if (!sliding) {
          last[side] = null;
          continue;
        }
        // задние колёса: на полторы колёсной полубазы позади середины и по бокам
        const [sin, cos] = [Math.sin(c.yaw), Math.cos(c.yaw)];
        const w = side ? 0.78 : -0.78;
        const p = { x: c.x + sin * 1.35 + cos * w, z: c.z + cos * 1.35 - sin * w };
        const was = last[side];
        const long = was ? Math.hypot(p.x - was.x, p.z - was.z) : 0;
        if (!was || long > 3) last[side] = p;
        else if (long > 0.25) {
          m.makeRotationY(Math.atan2(was.z - p.z, p.x - was.x)).setPosition((p.x + was.x) / 2, c.y + 0.035, (p.z + was.z) / 2);
          m.scale(new THREE.Vector3(long + 0.05, 1, 1));
          marks.setMatrixAt(next, m);
          next = (next + 1) % MARKS;
          marks.count = Math.min(MARKS, marks.count + 1);
          marks.instanceMatrix.needsUpdate = true;
          last[side] = p;
        }
        const f = fly[puff];
        Object.assign(f, { x: (Math.random() - 0.5) * 2 - cos * c.lat * 0.3, y: 0.8 + Math.random() * 1.4, z: (Math.random() - 0.5) * 2 + sin * c.lat * 0.3, life: 0.5 + Math.random() * 0.4 });
        at.set([p.x, c.y + 0.15, p.z], puff * 3);
        puff = (puff + 1) % PUFFS;
      }
      fly.forEach((f, i) => {
        if (f.life <= 0) return;
        alive = true;
        f.life -= dt;
        f.y -= 3 * dt;
        at[i * 3] += f.x * dt;
        at[i * 3 + 1] = f.life > 0 ? at[i * 3 + 1] + f.y * dt : -100;
        at[i * 3 + 2] += f.z * dt;
      });
      if (alive) snow.attributes.position.needsUpdate = true;
      return alive;
    },
    dispose() {
      for (const o of [puffs, marks]) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
      puffs.material.map?.dispose();
    },
  };
}

/** Свет фар на дороге перед своей машиной. В модели нос смотрит по +X */
export function createBeam(): { mesh: THREE.Mesh; dispose(): void } {
  const c = document.createElement("canvas");
  [c.width, c.height] = [256, 128];
  const x = c.getContext("2d")!;
  for (const [y, far] of [[44, 250], [84, 250]] as const) {
    const g = x.createRadialGradient(10, y, 4, 40, y, far);
    g.addColorStop(0, "rgba(255,236,196,.85)");
    g.addColorStop(0.45, "rgba(255,226,170,.28)");
    g.addColorStop(1, "rgba(255,220,160,0)");
    x.fillStyle = g;
    x.beginPath();
    x.moveTo(0, y - 8);
    x.lineTo(256, y - 56);
    x.lineTo(256, y + 56);
    x.lineTo(0, y + 8);
    x.fill();
  }
  const map = new THREE.CanvasTexture(c);
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
  const geometry = new THREE.PlaneGeometry(9, 4.6).rotateX(-Math.PI / 2).translate(6.6, 0.05, 0);
  const mesh = new THREE.Mesh(geometry, material);
  return { mesh, dispose: () => [geometry, material, map].forEach((o) => o.dispose()) };
}
