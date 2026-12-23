import * as THREE from "three";
import { HALL } from "@/lib/hall-layout";
import { TITHE } from "@/lib/venue";
import { footShadow } from "./hall-scene";
import { dimmable } from "./lamps";

/** Ящик для десятины у двери зала: тумба, короб со щелью и латунная табличка, над ним на стене стих. Положили звёзды — в щель падает звезда. */
export type TitheBox = {
  group: THREE.Group;
  /** область нажатия, чуть больше ящика */
  hit: THREE.Mesh;
  /** над щелью: сюда тянется рука */
  slot: THREE.Vector3;
  drop(): void;
  /** звезда падает; true — ещё движется */
  step(ms: number): boolean;
  /** дерево из текстур зала */
  dress(wood: THREE.Texture): void;
  dispose(): void;
};

const FALL_MS = 900;
/** Середина таблички со стихом над полом, м */
const VERSE_Y = 1.56;

/** Табличка: буквы шрифтом заголовков */
function plate(w: number, h: number, colors: [string, string, string], lines: { text: string; y: number; px: number; italic?: boolean }[]): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  [c.width, c.height] = [w, h];
  const ctx = c.getContext("2d")!;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const font = (l: (typeof lines)[number]) => `${l.italic ? "italic 500" : "600"} ${l.px}px "Literata Variable", Georgia, "Times New Roman", serif`;
  const draw = () => {
    const shine = ctx.createLinearGradient(0, 0, w, h);
    colors.forEach((color, i) => shine.addColorStop(i * 0.5, color));
    ctx.fillStyle = shine;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(90,60,20,.6)";
    ctx.lineWidth = h / 60;
    ctx.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h * 0.88);
    ctx.fillStyle = "#2b1c0b";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const l of lines) {
      ctx.font = font(l);
      // тонкие штрихи издалека пропадают, поэтому буквы чуть толще
      ctx.strokeStyle = "#2b1c0b";
      ctx.lineWidth = l.px * 0.03;
      ctx.strokeText(l.text, w / 2, l.y, w * 0.86);
      ctx.fillText(l.text, w / 2, l.y, w * 0.86);
    }
    t.needsUpdate = true;
  };
  draw();
  // шрифт мог ещё не загрузиться: тогда буквы встанут запасным, а потом перерисуются
  Promise.all(lines.map((l) => document.fonts.load(font(l), l.text))).then(draw, () => {});
  return t;
}

function star(): THREE.Mesh {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const [a, r] = [(i * Math.PI) / 5 + Math.PI / 2, i % 2 ? 0.017 : 0.038];
    s[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 }).center();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xffd34d, emissive: 0xc07a10, roughness: 0.35 }));
}

export function createTitheBox(): TitheBox {
  const { w, d, h } = TITHE;
  const group = new THREE.Group();
  group.position.set(TITHE.x, 0, TITHE.z);
  group.rotation.y = Math.PI; // табличкой в зал
  const wood = dimmable(new THREE.MeshStandardMaterial({ color: 0x9a6236, roughness: 0.55 }));
  const dark = dimmable(new THREE.MeshStandardMaterial({ color: 0x6d4223, roughness: 0.6 }));
  const brass = dimmable(new THREE.MeshStandardMaterial({ color: 0xd9b56a, emissive: 0x3a2a10, roughness: 0.35 }));
  const hole = new THREE.MeshBasicMaterial({ color: 0x0c0805 });
  const face = dimmable(new THREE.MeshStandardMaterial({ map: plate(640, 224, ["#c9a765", "#ecd6a0", "#b48e4c"], [{ text: "Десятина", y: 118, px: 120 }]), roughness: 0.4 }));
  const verse = dimmable(
    new THREE.MeshStandardMaterial({
      map: plate(1280, 704, ["#f4ead2", "#fbf5e6", "#efe2c4"], [
        { text: "Доброохотно", y: 160, px: 150 },
        { text: "дающего", y: 312, px: 150 },
        { text: "любит Бог", y: 464, px: 150 },
        { text: "2 Коринфянам 9:7", y: 600, px: 68, italic: true },
      ]),
      roughness: 0.7,
    }),
  );
  const slab = (x: number, y: number, z: number, m: THREE.Material, px = 0, py = 0, pz = 0) => {
    const g = new THREE.BoxGeometry(x, y, z);
    // волокна вдоль высоты, размер рисунка один на всех деталях
    const [p, n, uv] = [g.attributes.position, g.attributes.normal, g.attributes.uv];
    if (m === wood || m === dark)
      for (let i = 0; i < p.count; i++) {
        const side = Math.abs(n.getX(i)) > 0.5;
        const flat = Math.abs(n.getY(i)) > 0.5;
        uv.setXY(i, (side ? p.getZ(i) : p.getX(i)) * 1.4 + px, (flat ? p.getZ(i) : p.getY(i) + py) * 1.4);
      }
    const o = new THREE.Mesh(g, m);
    o.position.set(px, py, pz);
    group.add(o);
    return o;
  };
  const top = h - 0.34; // низ короба
  slab(w + 0.02, 0.05, d + 0.02, dark, 0, 0.025);
  slab(w - 0.07, top - 0.05, d - 0.07, wood, 0, (top + 0.05) / 2);
  slab(w + 0.01, 0.03, d + 0.01, dark, 0, top + 0.015);
  slab(w - 0.02, 0.27, d - 0.02, wood, 0, top + 0.165);
  slab(w + 0.03, 0.035, d + 0.03, dark, 0, h - 0.0225);
  slab(0.2, 0.006, 0.05, brass, 0, h - 0.003);
  slab(0.15, 0.004, 0.014, hole, 0, h + 0.0012);
  // крест на тумбе и табличка на коробе
  const front = (d - 0.07) / 2 + 0.006;
  slab(0.03, 0.26, 0.014, brass, 0, top * 0.55, front);
  slab(0.15, 0.03, 0.014, brass, 0, top * 0.55 + 0.05, front);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.31, 0.1085), face);
  sign.position.set(0, top + 0.165, (d - 0.02) / 2 + 0.003);
  group.add(sign);
  // стих на стене над ящиком, в деревянной рамке, на высоте глаз
  const wall = TITHE.z - HALL.height / 200;
  slab(0.7, 0.4, 0.02, dark, 0, VERSE_Y, wall + 0.012);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.352), verse);
  board.position.set(0, VERSE_Y, wall + 0.0235);
  group.add(board);
  const shadow = footShadow();
  shadow.scale.set(w * 1.9, 1, d * 2.1);
  shadow.position.y = 0.004;
  shadow.renderOrder = 1;
  group.add(shadow);

  const hit = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, h + 0.25, d + 0.2), wood);
  hit.position.y = (h + 0.25) / 2;
  hit.visible = false; // луч его всё равно находит
  const gift = star();
  gift.visible = false;
  group.add(hit, gift);

  let left = 0;
  return {
    group,
    hit,
    slot: new THREE.Vector3(TITHE.x, h + 0.1, TITHE.z),
    drop: () => void (left = FALL_MS),
    step(ms) {
      if (!left) return false;
      left = Math.max(0, left - ms);
      const k = 1 - left / FALL_MS;
      gift.visible = left > 0;
      gift.position.y = h + 0.16 + 0.05 * Math.sin(Math.min(1, k * 2) * Math.PI) - Math.max(0, k - 0.45) ** 2 * 0.9;
      gift.rotation.y = k * 7;
      // ребром проходит в щель
      gift.scale.set(1, 1, 1).multiplyScalar(1 - Math.max(0, k - 0.8) * 2);
      return true;
    },
    dress(map) {
      for (const m of [wood, dark]) {
        m.map = map;
        m.needsUpdate = true;
      }
      wood.color.set(0xb98a5c);
      dark.color.set(0x7c5230);
    },
    dispose() {
      group.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
      face.map?.dispose();
      verse.map?.dispose();
      (shadow.material as THREE.MeshBasicMaterial).map?.dispose();
      for (const m of [wood, dark, brass, hole, face, verse, gift.material, shadow.material]) (m as THREE.Material).dispose();
    },
  };
}
