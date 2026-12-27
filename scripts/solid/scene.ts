import * as THREE from "three";
import { createHallScene } from "@/components/hall-scene";
import { loadCorridor } from "@/components/venue-corridor";
import { loadVenue } from "@/components/venue-model";
import { loadPart } from "@/components/venue-rooms";
import { CHAINS, outdoors, type Part } from "@/lib/rooms";
import { SKIN, type Grid } from "@/lib/solid";
import { openPart, ZONES } from "@/lib/walk";

const STEP = 0.08;
/** Собирает церковь так же, как прогулка, и отмечает клетки рядом с каждым треугольником */
async function solid(): Promise<{ head: Omit<Grid, "hash">; cells: string }> {
  const hall = createHallScene();
  const venue = await loadVenue();
  if (!venue) throw new Error("venue");
  hall.useModel(venue);
  hall.arrange(true); // на прогулке столов нет
  const roots: [Part, THREE.Object3D][] = [["hall", hall.scene.children[0]]];
  const doors = new Set<THREE.Object3D>(hall.leaves().map((h) => h.mesh));
  const corridor = await loadCorridor(venue.tiles);
  if (!corridor) throw new Error("corridor");
  const seen = new Set<THREE.Object3D>(hall.scene.children);
  hall.useCorridor(corridor);
  openPart("corridor");
  roots.push(["corridor", corridor.root]);
  corridor.fit.hits.forEach((h) => doors.add(h.mesh));
  for (const part of CHAINS.flat()) {
    const m = await loadPart(part, venue.tiles);
    if (!m) throw new Error(part);
    roots.push([part, m.root]);
    m.fit.hits.forEach((h) => doors.add(h.mesh));
    hall.usePart(m);
    openPart(part);
  }
  hall.setInside(true);
  hall.scene.updateMatrixWorld(true);
  roots.splice(0, 1, ...[...seen].map((o): [Part, THREE.Object3D] => ["hall", o]));

  // карта нужна только там, где бывает камера: над полом комнат и двора
  const boxes = ZONES.map((q) => ({ x0: q.x0 - 0.1, x1: q.x1 + 0.1, z0: q.z0 - 0.1, z1: q.z1 + 0.1, y0: Math.min(q.y0, q.y1) - 0.1, y1: Math.min(q.c, Math.max(q.y0, q.y1) + 4.2) + 0.1, kind: !outdoors(q.part) ? 2 : q.c > 8 ? 1 : 3 }));
  const lo = (k: "x0" | "y0" | "z0") => Math.min(...boxes.map((b) => b[k]));
  const hi = (k: "x1" | "y1" | "z1") => Math.max(...boxes.map((b) => b[k]));
  const head = { x: lo("x0"), y: lo("y0"), z: lo("z0"), nx: Math.ceil((hi("x1") - lo("x0")) / STEP), ny: Math.ceil((hi("y1") - lo("y0")) / STEP), nz: Math.ceil((hi("z1") - lo("z0")) / STEP), step: STEP };
  const size = head.nx * head.ny * head.nz;
  // 1 — под открытым небом, 2 — внутри церкви, 3 — чердак и сарай: наружные стены стоят вплотную к комнатам, но изнутри их не видно, а комнат не видно с улицы
  const place = new Uint8Array(size);
  const clampTo = (v: number, n: number) => Math.min(n, Math.max(0, v));
  for (const kind of [1, 2, 3])
    for (const b of boxes.filter((q) => q.kind === kind))
      for (let k = clampTo(Math.floor((b.z0 - head.z) / STEP), head.nz); k < clampTo(Math.ceil((b.z1 - head.z) / STEP), head.nz); k++)
        for (let i = clampTo(Math.floor((b.x0 - head.x) / STEP), head.nx); i < clampTo(Math.ceil((b.x1 - head.x) / STEP), head.nx); i++) {
          const n = (k * head.nx + i) * head.ny;
          place.fill(kind, n + clampTo(Math.floor((b.y0 - head.y) / STEP), head.ny), n + clampTo(Math.ceil((b.y1 - head.y) / STEP), head.ny));
        }

  const cells = new Uint8Array(Math.ceil(size / 8));
  const t = new THREE.Triangle();
  const [p, near] = [new THREE.Vector3(), new THREE.Vector3()];
  const visit = (o: THREE.Object3D, own: number[]) => {
    if (doors.has(o) || (o as THREE.InstancedMesh).isInstancedMesh || (o as THREE.SkinnedMesh).isSkinnedMesh) return;
    if (o instanceof THREE.Mesh && (o.material as THREE.Material).blending !== THREE.AdditiveBlending) {
      const { index, attributes } = o.geometry as THREE.BufferGeometry;
      const count = index ? index.count : attributes.position.count;
      for (let n = 0; n < count; n += 3) {
        [t.a, t.b, t.c].forEach((v, i) => v.fromBufferAttribute(attributes.position, index ? index.getX(n + i) : n + i).applyMatrix4(o.matrixWorld));
        const from = (axis: "x" | "y" | "z") => Math.floor((Math.min(t.a[axis], t.b[axis], t.c[axis]) - SKIN - head[axis]) / STEP);
        const to = (axis: "x" | "y" | "z") => Math.floor((Math.max(t.a[axis], t.b[axis], t.c[axis]) + SKIN - head[axis]) / STEP);
        const [j0, j1] = [Math.max(0, from("y")), Math.min(head.ny - 1, to("y"))];
        for (let k = Math.max(0, from("z")); k <= Math.min(head.nz - 1, to("z")); k++)
          for (let i = Math.max(0, from("x")); i <= Math.min(head.nx - 1, to("x")); i++)
            for (let j = j0; j <= j1; j++) {
              const at = (k * head.nx + i) * head.ny + j;
              if (!own.includes(place[at]) || cells[at >> 3] & (1 << (at & 7))) continue;
              p.set(head.x + (i + 0.5) * STEP, head.y + (j + 0.5) * STEP, head.z + (k + 0.5) * STEP);
              t.closestPointToPoint(p, near);
              if (near.distanceToSquared(p) < SKIN * SKIN) cells[at >> 3] |= 1 << (at & 7);
            }
      }
    }
    for (const c of o.children) if (c.visible) visit(c, own);
  };
  for (const [part, root] of roots) visit(root, part === "back" ? [1, 3] : outdoors(part) ? [1] : [2]);
  let cellsText = "";
  for (let i = 0; i < cells.length; i += 32768) cellsText += String.fromCharCode(...cells.subarray(i, i + 32768));
  return { head, cells: btoa(cellsText) };
}
Object.assign(window, { solid });
