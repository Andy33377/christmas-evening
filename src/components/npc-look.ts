import * as THREE from "three";
import { isNpcId, type Look, type Npc } from "@/lib/game/npc";
import type { Hero } from "@/lib/heroes";
import { solid } from "./gear";
import { loadAvatar, loadFigures, loadKit, type Avatar, type FigureKit } from "./people";
import { roomTinted } from "./room-light";

/** Как выглядят персонажи: у дяди Коли, братьев Анатолия и Александра, Эдика свои фигуры, люди с улицы — обычные фигуры в шапках */
type Hat = { hat: number; brim: number; beard?: number };
const OWN = { k: "k", j: "j", s: "s", edik: "m" } as const;
const STREET: Record<Exclude<Npc, keyof typeof OWN>, Hat & { hero: Hero }> = {
  passer: { hero: "e", hat: 0x2f4a63, brim: 0x24394d },
  ded: { hero: "c", hat: 0x4a3a2c, brim: 0x6b5642, beard: 0xc9c6bf },
  neighbour: { hero: "f", hat: 0x8d3340, brim: 0xeadfcd },
};
const isOwn = (npc: Npc): npc is keyof typeof OWN => npc in OWN;

/** Вязаная шапка: на улице зима */
function hat({ hat, brim, beard }: Hat, glue: THREE.Material): THREE.Mesh {
  const dome = new THREE.SphereGeometry(0.112, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.52).scale(0.93, 1.05, 1.1);
  const cuff = new THREE.TorusGeometry(0.108, 0.02, 8, 24).rotateX(Math.PI / 2).scale(0.93, 1.35, 1.1);
  const paint = (g: THREE.BufferGeometry, hex: number) => {
    const c = new THREE.Color(hex);
    return g.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
  };
  const m = new THREE.Mesh(paint(dome, hat), glue);
  m.add(new THREE.Mesh(paint(cuff, brim), glue));
  if (beard) {
    // седая борода и усы; шапка сидит на 13 см выше оси головы
    const chin = new THREE.SphereGeometry(0.062, 16, 12).scale(0.98, 0.95, 0.62).translate(0, -0.212, -0.078);
    const lip = (s: number) => new THREE.SphereGeometry(0.02, 10, 8).scale(1.35, 0.5, 0.6).rotateZ(s * -0.35).translate(s * 0.021, -0.166, -0.118);
    for (const g of [chin, lip(-1), lip(1)]) m.add(new THREE.Mesh(paint(g, beard), glue));
  }
  return m;
}

const wear = (npc: keyof typeof STREET, root: THREE.Object3D) => {
  const cap = hat(STREET[npc], roomTinted(solid(0xffffff, { vertexColors: true, side: THREE.DoubleSide, roughness: 0.95 })));
  cap.position.set(0, 0.135, -0.012);
  root.getObjectByName("head")?.add(cap);
  return cap;
};
const drop = (cap: THREE.Mesh) => {
  cap.removeFromParent();
  cap.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
  (cap.material as THREE.Material).dispose();
};

/** Фигура другого человека или самого персонажа */
export async function loadLook(look: Look): Promise<FigureKit> {
  if (!isNpcId(look)) return loadFigures(look);
  if (isOwn(look)) return loadKit(OWN[look]);
  const kit = await loadFigures(STREET[look].hero);
  return {
    ...kit,
    make() {
      const figure = kit.make();
      const cap = wear(look, figure.root);
      return {
        ...figure,
        dispose() {
          drop(cap);
          figure.dispose();
        },
      };
    },
  };
}

/** Фигура, которой управляет сам человек */
export async function avatarOf(look: Look): Promise<Avatar> {
  if (!isNpcId(look)) return loadAvatar(look);
  if (isOwn(look)) return loadAvatar(OWN[look]);
  const avatar = await loadAvatar(STREET[look].hero);
  const cap = wear(look, avatar.root);
  return {
    ...avatar,
    headless(yes) {
      avatar.headless(yes);
      cap.visible = !yes;
    },
    dispose() {
      drop(cap);
      avatar.dispose();
    },
  };
}
