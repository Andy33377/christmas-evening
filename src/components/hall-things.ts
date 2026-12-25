import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { STAR_PARTS } from "@/lib/game/rules";
import { lostSpot, RACE, SCREENS, STAR_AT, thingsFor } from "@/lib/game/things";
import { MANGER } from "@/lib/game/scripture";
import { floorAt } from "@/lib/walk";
import { dimmable } from "./lamps";
import { glowTexture, party } from "./venue-model";

/** Игровые предметы в зале: осколки звезды, сама звезда над яслями, варежка, бубенцы, картинка на экранах и золотые искры. Всё это видит только сам человек. */
export type Shown = { /** осколки, которых ещё нет у человека */ parts: readonly string[]; /** день, если варежка ещё не найдена */ lost: string | null; star: boolean };
export type HallThings = {
  group: THREE.Group;
  show(s: Shown): void;
  /** бубенцы, которые осталось собрать; null — игра на время не идёт */
  bells(left: ReadonlySet<number> | null): void;
  nextSlide(): void;
  /** разноцветные огоньки на ёлках */
  toggleLights(): boolean;
  /** какой слайд на экране и горят ли праздничные огни (0 или 1); с числом — поставить */
  slide(set?: number): number;
  party(set?: number): number;
  burst(at: { x: number; y: number; z: number }, big?: boolean): void;
  /** true — что-то движется, нужен следующий кадр */
  step(now: number, ms: number): boolean;
  /** человек вышел из зала */
  reset(): void;
  dispose(): void;
};

const SPARKS = 46;
const BURST_MS = 1100;

/** Гранёная звезда с выпуклой серединой; rays — сколько лучей из пяти: один луч и есть осколок */
function star(r: number, deep: number, rays = 5): THREE.BufferGeometry {
  const at = (k: number, d: number) => [Math.sin((k * Math.PI) / 5) * d, Math.cos((k * Math.PI) / 5) * d, 0];
  const p: number[] = [];
  for (let i = 0; i < rays; i++)
    for (const side of [1, -1])
      for (const k of [-1, 1]) {
        const [tip, inner] = [at(i * 2, r), at(i * 2 + k, r * 0.42)];
        const flip = side * k > 0;
        p.push(0, 0, side * deep, ...(flip ? inner : tip), ...(flip ? tip : inner));
      }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}

function mitten(): THREE.BufferGeometry {
  const paint = (g: THREE.BufferGeometry, hex: number) => {
    const c = new THREE.Color(hex);
    const n = g.attributes.position.count;
    g.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
    return g;
  };
  return mergeGeometries([
    paint(new THREE.CapsuleGeometry(0.055, 0.06, 6, 16).scale(1, 1, 0.6).translate(0, 0.03, 0), 0xb4302c),
    paint(new THREE.CapsuleGeometry(0.02, 0.035, 5, 12).rotateZ(-0.75).translate(0.062, 0.012, 0), 0xb4302c),
    paint(new THREE.CylinderGeometry(0.058, 0.055, 0.055, 18).scale(1, 1, 0.68).translate(0, -0.065, 0), 0xf3ede0),
  ])!;
}

function bell(): THREE.BufferGeometry {
  return mergeGeometries([
    new THREE.SphereGeometry(0.1, 20, 14),
    new THREE.TorusGeometry(0.101, 0.009, 6, 28).rotateX(Math.PI / 2),
    new THREE.TorusGeometry(0.024, 0.007, 6, 14).translate(0, 0.118, 0),
  ])!;
}

type Slide = { title: string; ref?: string; big?: boolean };
const SLIDES: Slide[] = [
  { title: "Рождественский вечер", ref: "26 декабря", big: true },
  { title: "Слава в вышних Богу, и на земле мир, в человеках благоволение!", ref: "От Луки 2:14" },
  { title: MANGER.text, ref: MANGER.ref },
  { title: "Ибо ныне родился вам в городе Давидовом Спаситель, Который есть Христос Господь", ref: "От Луки 2:11" },
  { title: "С Рождеством Христовым!", big: true },
];
const TASK: Slide = { title: "Что за чем было?", ref: "Расставьте события Рождества", big: true };

/** Картинка на экран: ночное небо, звёзды и текст шрифтом заголовков */
function screen() {
  const c = document.createElement("canvas");
  [c.width, c.height] = [1024, 562];
  const ctx = c.getContext("2d")!;
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(SCREENS.w, SCREENS.h), new THREE.MeshBasicMaterial({ map, toneMapped: false }));
  let shown: Slide | null = null;
  const draw = () => {
    const s = shown!;
    const sky = ctx.createLinearGradient(0, 0, 0, c.height);
    sky.addColorStop(0, "#0c1f2c");
    sky.addColorStop(1, "#1d3a33");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < 70; i++) {
      const [x, y] = [(i * 397.3) % c.width, (i * 211.7) % c.height];
      ctx.fillStyle = `rgba(255,236,190,${0.12 + ((i * 7) % 10) / 22})`;
      ctx.beginPath();
      ctx.arc(x, y, 1 + ((i * 3) % 5) / 2.6, 0, 7);
      ctx.fill();
    }
    const px = s.big ? 84 : s.title.length > 80 ? 50 : 58;
    const font = (size: number, weight: string) => `${weight} ${size}px "Literata Variable", Georgia, serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = font(px, "600");
    const lines: string[] = [""];
    for (const word of s.title.split(" ")) {
      const next = `${lines.at(-1)} ${word}`.trim();
      if (ctx.measureText(next).width > 880) lines.push(word);
      else lines[lines.length - 1] = next;
    }
    const top = c.height / 2 - ((lines.length - 1) * px * 1.22) / 2 - (s.ref ? 30 : 0);
    ctx.fillStyle = "#fff6e2";
    lines.forEach((l, i) => ctx.fillText(l, c.width / 2, top + i * px * 1.22));
    if (s.ref) {
      ctx.font = font(38, "italic 500");
      ctx.fillStyle = "#e8c98a";
      ctx.fillText(s.ref, c.width / 2, top + lines.length * px * 1.22 + 14);
    }
    map.needsUpdate = true;
  };
  return {
    mesh,
    put(s: Slide) {
      shown = s;
      draw();
      // шрифт мог ещё не загрузиться
      document.fonts.load('600 60px "Literata Variable"', s.title).then(() => shown === s && draw(), () => {});
    },
  };
}

export function createHallThings(): HallThings {
  const group = new THREE.Group();
  const halo = glowTexture();
  const gold = new THREE.MeshStandardMaterial({ color: 0xf0ac2c, emissive: 0x8a4e06, emissiveIntensity: 0.75, roughness: 0.35, side: THREE.DoubleSide });
  const shine = (size: number, opacity: number) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: 0xffcf7a, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    s.scale.setScalar(size);
    return s;
  };

  const where = new Map(thingsFor("").map((t) => [t.id as string, t]));
  const shard = star(0.24, 0.06, 1);
  const parts = STAR_PARTS.map((id, i) => {
    const t = where.get(id)!;
    const holder = new THREE.Group();
    holder.position.set(t.x, t.y, t.z);
    const m = new THREE.Mesh(shard, gold);
    m.position.y = -0.12;
    m.rotation.z = 0.12 - i * 0.06;
    holder.add(m, shine(0.75, 0.55));
    holder.userData.id = id;
    group.add(holder);
    return holder;
  });

  const whole = new THREE.Group();
  const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.6, 5).translate(0, 0.55, 0), new THREE.MeshBasicMaterial({ color: 0xe9d9b3 }));
  whole.add(new THREE.Mesh(star(0.29, 0.085), gold), shine(1.6, 0.4), shine(0.6, 0.35), thread);
  whole.position.set(STAR_AT.x, STAR_AT.y, STAR_AT.z);
  group.add(whole);

  const glove = new THREE.Mesh(mitten(), dimmable(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })));
  glove.rotation.set(-1.25, 0.2, 0.6);
  const gloveAt = new THREE.Group();
  gloveAt.add(glove);
  group.add(gloveAt);

  const jingle = new THREE.InstancedMesh(bell(), gold, RACE.bells.length);
  jingle.frustumCulled = false;
  jingle.visible = false;
  // сияние вокруг бубенцов видно через весь зал
  const auras = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(RACE.bells.flatMap((b) => [b.x, floorAt(b) + RACE.y, b.z]), 3));
  const aura = new THREE.Points(auras, new THREE.PointsMaterial({ map: halo, size: 0.9, color: 0xffcf7a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  aura.frustumCulled = false;
  jingle.add(aura);
  group.add(jingle);
  let left: ReadonlySet<number> | null = null;

  const [slides, task] = [screen(), screen()];
  slides.mesh.position.set(SCREENS.left, SCREENS.y, SCREENS.z);
  task.mesh.position.set(SCREENS.right, SCREENS.y, SCREENS.z);
  group.add(slides.mesh, task.mesh);
  let page = 0;
  slides.put(SLIDES[0]);
  task.put(TASK);

  // искры: одна россыпь на всё, новая вспышка начинает её заново
  const cloud = new THREE.BufferGeometry();
  cloud.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
  const sparks = new THREE.Points(cloud, new THREE.PointsMaterial({ map: halo, size: 0.09, color: 0xffdf9e, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  sparks.frustumCulled = false;
  sparks.visible = false;
  group.add(sparks);
  const fly = Array.from({ length: SPARKS }, (_, i) => {
    const [a, u] = [i * 2.39996, 1 - (2 * (i + 0.5)) / SPARKS];
    const r = Math.sqrt(1 - u * u);
    return new THREE.Vector3(Math.cos(a) * r, u * 0.8 + 0.55, Math.sin(a) * r).multiplyScalar(0.75 + ((i * 13) % 7) / 10);
  });
  let age = Infinity;
  let force = 1;

  let festive = 0;
  let grown = 1;
  const m = new THREE.Matrix4();
  const shown = { star: false };
  whole.visible = gloveAt.visible = false;
  for (const p of parts) p.visible = false;

  return {
    group,
    show(s) {
      for (const p of parts) p.visible = s.parts.includes(p.userData.id);
      gloveAt.visible = s.lost !== null;
      if (s.lost) {
        const spot = lostSpot(s.lost);
        gloveAt.position.set(spot.x, floorAt(spot) + 0.055, spot.z);
      }
      if (s.star && !shown.star && group.visible) grown = 0; // появилась при человеке: вырастает
      shown.star = whole.visible = s.star;
    },
    bells(next) {
      left = next;
      jingle.visible = !!next;
    },
    nextSlide: () => slides.put(SLIDES[(page = (page + 1) % SLIDES.length)]),
    toggleLights: () => !!(festive = festive ? 0 : 1),
    slide(set) {
      if (set !== undefined && set !== page && SLIDES[set]) slides.put(SLIDES[(page = set)]);
      return page;
    },
    party: (set) => (festive = set === undefined ? festive : set ? 1 : 0),
    burst(at, big = false) {
      age = 0;
      force = big ? 2.4 : 1;
      sparks.position.set(at.x, at.y, at.z);
      sparks.visible = true;
    },
    step(now, ms) {
      const t = now / 1000;
      parts.forEach((p, i) => {
        p.children[0].rotation.y = Math.sin(t * 0.9 + i) * 0.9; // осколок всегда виден плашмя
        p.children[0].position.y = -0.12 + Math.sin(t * 1.7 + i) * 0.02;
      });
      let more = false;
      if (whole.visible) {
        grown = Math.min(1, grown + ms / 1400);
        const k = 1 - (1 - grown) ** 3;
        whole.scale.setScalar(k * (1 + 0.012 * Math.sin(t * 2)));
        whole.rotation.y = Math.sin(t * 0.5) * 0.25 + (1 - k) * 7;
        more ||= grown < 1;
      }
      if (party.value !== festive) {
        party.value = THREE.MathUtils.clamp(party.value + Math.sign(festive - party.value) * (ms / 700), 0, 1);
        more ||= party.value !== festive;
      }
      if (left) {
        RACE.bells.forEach((b, i) => {
          m.makeRotationY(t * 1.6 + i).setPosition(b.x, floorAt(b) + RACE.y + Math.sin(t * 2.4 + i) * 0.05, b.z);
          if (!left!.has(i)) m.scale(new THREE.Vector3(0, 0, 0));
          jingle.setMatrixAt(i, m);
          auras.attributes.position.setY(i, left!.has(i) ? floorAt(b) + RACE.y : -50);
        });
        jingle.instanceMatrix.needsUpdate = auras.attributes.position.needsUpdate = true;
        more = true;
      }
      if (sparks.visible) {
        age += ms;
        const s = age / 1000;
        const at = cloud.attributes.position as THREE.BufferAttribute;
        fly.forEach((v, i) => {
          const slow = (1 - Math.exp(-2.4 * s)) / 2.4;
          at.setXYZ(i, v.x * slow * force, v.y * slow * force - 0.5 * s * s, v.z * slow * force);
        });
        at.needsUpdate = true;
        (sparks.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - age / BURST_MS);
        sparks.visible = age < BURST_MS;
        more = true;
      }
      return more;
    },
    reset() {
      festive = party.value = 0;
      left = null;
      jingle.visible = sparks.visible = false;
    },
    dispose() {
      this.reset();
      group.traverse((o) => {
        if (!(o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.Sprite)) return;
        if (!(o instanceof THREE.Sprite)) o.geometry.dispose();
        const material = o.material as THREE.MeshBasicMaterial;
        material.map?.dispose();
        material.dispose();
      });
      jingle.dispose();
    },
  };
}
