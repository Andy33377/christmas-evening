import * as THREE from "three";
import { ANATOLY, anatolyStart, createKolya, KOLYA, kolyaStart } from "@/lib/kolya";
import { floorAt } from "@/lib/walk";
import { createHeading, under } from "./gait";
import { glue, solid } from "./gear";
import { footShadow, type HallScene } from "./hall-scene";
import { dealPose } from "./gift";
import { shakeAt } from "./hug";
import { type Deal, passMs } from "@/lib/online/deal";
import { PROPOSE } from "@/lib/shop/items";
import { caption, discard, shakePoints } from "./others";
import { loadKit, type Figure } from "./people";
import { roomTinted } from "./room-light";

/** Дядя Коля с метлой и брат Анатолий в кожанке: фигура, имя и слова над головой. Куда идти и что делать, решает lib/kolya.ts */
export type Janitor = {
  /** dt — с; you — человек, который гуляет. true — он на виду и движется, нужен следующий кадр */
  step(dt: number, now: number, you: { x: number; z: number; feet: number; yaw: number } | null, camera: THREE.PerspectiveCamera): boolean;
  /** где он стоит и свободна ли у него рука */
  where(): { x: number; z: number; feet: number } | null;
  /** ему протянули руку; false — он занят */
  salam(): boolean;
  /** ему дарят вещь или делают предложение: слушает и отвечает; false — руки заняты */
  offered(deal: Deal): boolean;
  /** ответ: подарок берёт, на предложение вежливо отказывает. Меняет deal.state */
  replies(deal: Deal, now: number): void;
  /** начать прогулку заново */
  reset(): void;
  dispose(): void;
};

/** Сколько миллисекунд кадра можно потратить на поиск дороги */
const THINK_MS = 0.8;
const LONG = 1.34;
/** Метла: черенок и связка прутьев. Начало координат внизу, у пола, черенок смотрит вверх */
function broom(): THREE.Mesh {
  const twig = new THREE.CylinderGeometry(0.0035, 0.0022, 0.4, 4);
  const details: Parameters<typeof glue>[0] = [
    [new THREE.CylinderGeometry(0.012, 0.013, LONG - 0.3, 8), 0xb08a5a, [0, 0.3 + (LONG - 0.3) / 2, 0]],
    [new THREE.CylinderGeometry(0.03, 0.036, 0.05, 10), 0x7a2f2a, [0, 0.36, 0]],
    [new THREE.CylinderGeometry(0.036, 0.052, 0.22, 10), 0x8d6a3c, [0, 0.23, 0]],
  ];
  for (let i = 0; i < 46; i++) {
    const [a, r] = [i * 2.39996, Math.sqrt((i + 0.5) / 46)];
    details.push([twig, i % 3 ? 0x9a7443 : 0x7b5a31, [Math.cos(a) * r * 0.052, 0.19, Math.sin(a) * r * 0.04], [Math.sin(a) * r * 0.24, 0]]);
  }
  return new THREE.Mesh(glue(details), roomTinted(solid(0xffffff, { vertexColors: true, side: THREE.DoubleSide })));
}

/** Где метла: нижний и верхний конец в осях фигуры */
const REST = [new THREE.Vector3(0.3, 0.72, 0.5), new THREE.Vector3(0.24, 0.86, -0.75)]; // несёт в правой руке
const BACK = [new THREE.Vector3(-0.24, 0.42, 0.2), new THREE.Vector3(0.26, 1.62, 0.21)]; // за спиной, пока руки заняты стулом
const UP = new THREE.Vector3(0, 1, 0);

const WHO = { k: { name: "Дядя Коля", who: KOLYA, start: kolyaStart }, j: { name: "Брат Анатолий", who: ANATOLY, start: anatolyStart } };
const LEFT = [new THREE.Vector3(-0.36, 0.01, -0.16), new THREE.Vector3(-0.31, 1.33, -0.12)]; // опёрся на метлу левой, правую подал

export async function createJanitor(hall: HallScene, prepare: (o: THREE.Object3D) => Promise<unknown>, id: keyof typeof WHO): Promise<Janitor> {
  const self = WHO[id];
  const kit = await loadKit(id);
  const tool = broom();
  tool.visible = self.who.broom;
  await prepare(new THREE.Group().add(kit.sample, tool));
  const figure: Figure = kit.make();
  const group = new THREE.Group();
  const spot = footShadow();
  const foot = new THREE.Mesh(spot.geometry, spot.material);
  const name = caption(self.name, false);
  figure.root.add(tool);
  group.add(figure.root, foot, name);
  group.visible = false;
  hall.scene.add(group);

  let kolya: ReturnType<typeof createKolya> | null = null;
  let headed = createHeading();
  let speech: THREE.Sprite | null = null;
  let said: unknown = null;
  const at = new THREE.Vector3();
  const [low, high, dir] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const hands = { L: new THREE.Vector3(), R: new THREE.Vector3(), k: { L: 0, R: 0 } };
  const chairHand = new THREE.Vector3();
  let deal: Deal | null = null;
  /** подаренная вещь: до какого времени она у него в руках, мс */
  let gift = { item: 0, from: 0, until: 0 };

  const hush = () => {
    if (speech) discard(speech);
    speech = null;
  };
  return {
    step(dt, now, you, camera) {
      kolya ??= createKolya(self.start(), Math.random, self.who);
      // после паузы (свёрнутое приложение, долгий кадр) навёрстывает не больше секунды
      // и дорогу ищет раз за кадр, а не на каждом шаге: иначе от долгого кадра следующий становится ещё дольше
      let think = THINK_MS;
      for (let left = Math.min(dt, 1); left > 0; left -= 0.05) {
        kolya.step(Math.min(left, 0.05), you, think);
        think = 0;
      }
      const { me } = kolya;
      if (me.says !== said) {
        said = me.says;
        hush();
        if (me.says) group.add((speech = caption(me.says.text, true)));
      }
      at.set(me.at.x, me.feet + 1, me.at.z);
      const far = Math.hypot(me.at.x - camera.position.x, me.at.z - camera.position.z, Math.max(0, Math.abs(me.feet + 1.2 - camera.position.y) - 1));
      const visible = far > 0.45 && hall.sees(at, 1.3) && hall.shows(at);
      group.visible = visible;
      if (!visible) return false;
      group.position.set(me.at.x, me.feet, me.at.z);
      figure.root.rotation.y = me.yaw;
      foot.position.y = floorAt(me.at, me.feet) - me.feet + 0.006;
      figure.detailed(far < 5);

      // метёт дугами: метла скользит по полу, к концу взмаха чуть отрывается
      const t = now * 2.3;
      const arc = Math.sin(t);
      const lift = Math.max(0, -Math.cos(t)) * 0.05;
      const { sweep, bend, carry } = me;
      const meet = me.shake >= 0 && you ? shakeAt(me.shake * 1000) : null;
      const points = meet?.k && you ? shakePoints({ ...me.at, feet: me.feet }, me.yaw, you, meet.y) : null;
      const got = performance.now();
      if (gift.item && got > gift.from) figure.wear(got < gift.until ? gift.item : 0);
      if (gift.item && got > gift.until) gift.item = 0;
      if (deal && deal.state !== "ask" && got - deal.at > 2500) deal = null;
      const taking = deal?.state === "yes" && you ? dealPose(deal, "take", got, { ...me.at, feet: me.feet }, me.yaw, you) : null;
      const reaching = taking?.grasp?.k ?? { L: 0, R: 0 };
      const given = reaching.R > 0 ? reaching.R : meet ? THREE.MathUtils.smoothstep(me.shake, 0, 0.45) * (1 - THREE.MathUtils.smoothstep(me.shake, 2.9, 3.35)) : 0;
      const busy = Math.max(bend, carry);
      low.set(arc * 0.32, 0.01 + lift, -0.62 + Math.abs(arc) * 0.08);
      high.set(-0.1 + arc * 0.06, 1.24, -0.2);
      low.lerpVectors(REST[0], low, sweep).lerp(BACK[0], busy);
      high.lerpVectors(REST[1], high, sweep).lerp(BACK[1], busy);
      low.lerp(LEFT[0], given);
      high.lerp(LEFT[1], given);
      dir.subVectors(high, low).normalize();
      tool.position.copy(low);
      tool.quaternion.setFromUnitVectors(UP, dir);
      hands.R.copy(low).addScaledVector(dir, THREE.MathUtils.lerp(0.62, 0.72, sweep));
      hands.L.copy(low).addScaledVector(dir, 1.08);
      hands.R.lerp(chairHand.set(0.2, 0.78, -0.45), busy);
      hands.L.lerp(chairHand.set(-0.2, 0.78, -0.45), busy);
      hands.k.R = 1 - given;
      hands.k.L = Math.max(sweep, busy, given);
      const turnedDir = headed(me.at.x, me.at.z, me.yaw);
      figure.pose(me.way, me.pace, now, { sit: 0, low: sweep * 0.18 + bend * 0.45, air: 0, hold: 0, pray: 0, wave: 0, dir: turnedDir, ground: far < 9 ? under(floorAt, me.at, me.yaw, me.feet) : undefined, grasp: taking?.grasp ? (self.who.broom ? { L: reaching.L ? taking.grasp.L : hands.L, R: reaching.R ? taking.grasp.R : hands.R, k: { L: Math.max(hands.k.L, reaching.L), R: Math.max(hands.k.R, reaching.R) } } : taking.grasp) : self.who.broom ? hands : undefined, box: taking?.box, shake: meet && points ? { ...meet, ...points, k: meet.k * points.near, pat: self.who.broom ? 0 : meet.pat * points.near } : undefined });

      const text = Math.min(1, far / 3);
      for (const s of [name, speech]) s?.scale.set(s.userData.w * text, s.userData.h * text, 1);
      const top = 1.84 - bend * 0.2;
      name.position.y = top - 0.06 * text;
      name.visible = far < 9;
      if (speech) speech.position.y = top + 0.085 * text;
      return true;
    },
    where: () => (kolya && group.visible ? { ...kolya.me.at, feet: kolya.me.feet } : null),
    salam: () => !!kolya?.salam(),
    offered(next) {
      if (!kolya?.listen(6)) return false;
      deal = next;
      return true;
    },
    replies(d, now) {
      Object.assign(d, { state: d.item === PROPOSE ? "no" : "yes", at: now });
      const broom = self.who.broom;
      kolya?.listen(broom && d.state === "yes" ? 7 : 4, d.state === "yes" ? "gift" : "propose");
      // с метлой букет не поносишь: полюбовался и убрал, а брат Анатолий гуляет с ним дальше
      if (d.state === "yes") gift = { item: d.item, from: now + passMs(d.item), until: now + (broom ? 6500 : 90_000) };
    },
    reset() {
      kolya = null;
      headed = createHeading();
      said = null;
      hush();
      group.visible = false;
      deal = null;
      gift.item = 0;
      figure.wear(0);
    },
    dispose() {
      hush();
      discard(name);
      group.removeFromParent();
      figure.dispose();
      kit.dispose();
      tool.geometry.dispose();
      (tool.material as THREE.Material).dispose();
      spot.geometry.dispose();
      spot.material.map?.dispose();
      spot.material.dispose();
    },
  };
}
