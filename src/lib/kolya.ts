import { atChurch, BROOM, astray, DOORS, doorOpen, floorAt, free, isOpen, LOOSE, partAt, pinned, putChair, setDoor, WALK, type Loose, type Spot } from "./walk";
import { PLACES } from "./rooms";

/**
 * Жители церкви. Дядя Коля ходит с метлой, подметает, поднимает и расставляет сдвинутые стулья. Брат Анатолий в кожаной куртке
 * гуляет, встречает людей во дворе и здоровается за руку. Дорогу ищут сами, по всем этажам, двери открывают и закрывают
 * за собой. Брат Александр встречает людей в зале и ходит по церкви. На общей прогулке Колю и Анатолия ведёт телефон одного из гостей, а остальные видят то же самое (createPuppet).
 */
export type Kolya = {
  at: Spot; feet: number; yaw: number; way: number; pace: number;
  /** 0…1: метёт, наклонился к стулу, несёт стул */
  sweep: number; bend: number; carry: number;
  says: { text: string; at: number } | null;
  /** здоровается за руку: сколько секунд уже, −1 — нет */
  shake: number;
};
type Place = Spot & { feet: number };
type Me = Place & { yaw: number };

const STEP = 0.25;
const SPEED = 1.05;
/** Сколько клеток просматривать за шаг, если время не ограничено */
const CELLS = 260;

const WORDS = {
  hello: ["Здравствуйте! С наступающим Рождеством!", "Проходите, только снег с ног стряхните.", "Мир вам! Заходите, грейтесь."],
  mess: ["Ну вот, опять стулья…", "Кто же это тут всё раскидал?", "Ничего, сейчас приберу.", "Эх, молодёжь…"],
  tidy: ["Вот так. Порядок.", "Стульчик к стульчику.", "Другое дело!"],
  sweep: ["К празднику всё должно блестеть.", "Чистота — дело хорошее.", "Хороший будет вечер…"],
  excuse: ["Разрешите, я пройду.", "Осторожно, метла!"],
  spot: ["Чуть в сторонку, стул поставлю."],
  gift: ["Ой, спасибо! Порадовали старика.", "Вот спасибо! В вазу поставлю."],
  propose: ["Ой, я для свадеб уже староват. Вставайте, колени застудите!", "Колечко красивое! Но это не мне."],
  salam: ["Салам, дорогой!", "Крепкая рука, хорошо!", "Мир тебе! Рад видеть."],
};
type Words = typeof WORDS;
/** Кто это: с метлой ли он, выходит ли на улицу и что говорит */
export type Who = { broom: boolean; outside: boolean; words: Words };
export const KOLYA: Who = { broom: true, outside: false, words: WORDS };
export const ANATOLY: Who = {
  broom: false,
  outside: true,
  words: {
    ...WORDS,
    hello: ["О, какие люди! Салам!", "С Рождеством! Заходи, не мёрзни.", "Салам! Давай пять."],
    sweep: ["Снег какой, а? Красота.", "Кожанка греет, не переживай.", "Вот это вечер будет!", "Хорошо тут у нас."],
    excuse: ["Дай пройду, братан.", "Осторожно, я иду."],
    gift: ["Это мне? Спасибо, от души!", "Вот это уважение! Спасибо."],
    propose: ["Э-э, ты чего? Вставай, пол холодный!", "Кольцо огонь! Но мы же просто друзья."],
    salam: ["Салам, братан!", "Вот это по-братски!", "Салам! Обнял, приподнял."],
  },
};

export const ALEXANDER: Who = {
  broom: false,
  outside: false,
  words: {
    ...WORDS,
    hello: ["Мир вам! С Рождеством Христовым!", "Здравствуйте! Проходите, садитесь поближе.", "Рад вас видеть! С праздником!"],
    sweep: ["Хорошо, когда все вместе.", "Христос родился! Радость какая.", "Места много, садитесь.", "Споём сегодня?"],
    excuse: ["Позвольте пройти.", "Извините, я на минутку."],
    gift: ["Спасибо большое! Очень приятно.", "Вот это подарок! Спасибо."],
    propose: ["Встаньте, дорогой человек! Мы же друзья.", "Красивое кольцо! Но оно для кого-то другого."],
    salam: ["Мир тебе!", "Приветствую! Как дела?", "Рад видеть, проходи!"],
  },
};

/** Очередь по возрастанию стоимости */
class Queue {
  private a: { k: number; n: number }[] = [];
  get size() {
    return this.a.length;
  }
  push(k: number, n: number) {
    const { a } = this;
    let i = a.push({ k, n }) - 1;
    while (i && a[(i - 1) >> 1].k > a[i].k) {
      const p = (i - 1) >> 1;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): number {
    const { a } = this;
    const top = a[0].n;
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      for (let i = 0; ; ) {
        const [l, r] = [2 * i + 1, 2 * i + 2];
        let m = i;
        if (l < a.length && a[l].k < a[m].k) m = l;
        if (r < a.length && a[r].k < a[m].k) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

const key = (p: Place) => ((Math.round(p.x / STEP) + 500) * 1000 + Math.round(p.z / STEP) + 500) * 64 + Math.round((p.feet + 5) * 6);
const passable = (at: Spot, feet: number) => free(at, feet, { doors: false });
/** Можно ли пройти по прямой */
function straight(a: Place, b: Place): boolean {
  const far = Math.hypot(b.x - a.x, b.z - a.z);
  let feet = a.feet;
  for (let d = 0.05; d < far; d += 0.05) {
    const p = { x: a.x + ((b.x - a.x) * d) / far, z: a.z + ((b.z - a.z) * d) / far };
    const y = floorAt(p, feet);
    if (!passable(p, feet) || Math.abs(y - feet) > WALK.climb) return false;
    feet = y;
  }
  return Math.abs(feet - b.feet) < WALK.climb;
}

/** Поиск дороги по частям: next() просматривает несколько клеток, но не дольше ms. Возвращает путь, null — дороги нет, undefined — ещё ищет */
export function findWay(from: Place, to: Place, near = 0.3) {
  const cell = (n: number) => Math.round(n / STEP) * STEP;
  const start = { ...from };
  const nodes: { p: Place; from: number; g: number; done: boolean }[] = [{ p: start, from: -1, g: 0, done: false }];
  const seen = new Map<number, number>([[key(start), 0]]);
  const queue = new Queue();
  const left = (p: Place) => Math.hypot(p.x - to.x, p.z - to.z) + Math.abs(p.feet - to.feet) * 1.6;
  queue.push(left(start), 0);
  return function next(cells = CELLS, ms = Infinity): Place[] | null | undefined {
    if (ms <= 0) return undefined;
    const till = ms < Infinity ? performance.now() + ms : Infinity;
    for (let i = 0; i < cells; i++) {
      if (i % 8 === 7 && till < Infinity && performance.now() > till) return undefined;
      if (!queue.size) return null;
      const n = queue.pop();
      const node = nodes[n];
      if (node.done) continue;
      node.done = true;
      const { p, g } = node;
      if (Math.hypot(p.x - to.x, p.z - to.z) < near && Math.abs(p.feet - to.feet) < 0.4) {
        const path: Place[] = [];
        for (let k = n; k >= 0; k = nodes[k].from) path.unshift(nodes[k].p);
        return path;
      }
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++) {
          if (!dx && !dz) continue;
          const at = { x: cell(p.x) + dx * STEP, z: cell(p.z) + dz * STEP };
          const feet = floorAt(at, p.feet);
          const q = { ...at, feet };
          const cost = g + Math.hypot(at.x - p.x, at.z - p.z);
          const had = seen.get(key(q));
          if (had !== undefined && (nodes[had].done || nodes[had].g <= cost)) continue;
          if (Math.abs(feet - p.feet) > WALK.climb || !atChurch(at) || !passable(at, p.feet)) continue;
          // угол между клетками тоньше шага: смотрим и по дороге
          if ([0.5, 0.25, 0.75].some((k) => !passable({ x: p.x + (at.x - p.x) * k, z: p.z + (at.z - p.z) * k }, p.feet))) continue;
          seen.set(key(q), nodes.length);
          queue.push(cost + left(q), nodes.length);
          nodes.push({ p: q, from: n, g: cost, done: false });
        }
    }
    return undefined;
  };
}

type Job =
  | { kind: "sweep"; to: Place; left: number }
  | { kind: "lift" | "bring"; chair: Loose; to: Place; left: number };

const near = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const back = (c: { x: number; z: number; yaw: number }, d: number): Spot => ({ x: c.x + Math.sin(c.yaw) * d, z: c.z + Math.cos(c.yaw) * d });

/** start — где он стоит вначале; random — свой в тестах */
export function createKolya(start: Place, random: () => number = Math.random, who: Who = KOLYA) {
  const me: Kolya = { at: { x: start.x, z: start.z }, feet: start.feet, yaw: 0, way: 0, pace: 0, sweep: 0, bend: 0, carry: 0, says: null, shake: -1 };
  let clock = 0;
  let job: Job | null = null;
  let search: ReturnType<typeof findWay> | null = null;
  /** ищет дорогу не к самому стулу, а хотя бы на вытянутую руку от него */
  let wide = false;
  let path: Place[] = [];
  /** когда снова посмотреть, нельзя ли срезать угол */
  let glance = 0;
  /** сколько миллисекунд сейчас можно искать дорогу */
  let think = Infinity;
  let pause = 1;
  let opened: { key: string; at: Spot } | null = null;
  let greeted = -Infinity;
  /** до какого времени стоит лицом к человеку и слушает */
  let listens = -Infinity;
  let grumbled = -Infinity;
  let said = -Infinity;
  let mess = 0;
  /** куда не нашёл дорогу: эти стулья пока не трогает */
  const lost = new Map<Loose, number>();
  /** все, кто гуляет: дверь и стул не должны задеть никого */
  let crowd: Me[] = [];
  let aim: number | null = null;
  let swept = { x: 0, z: 0 };

  const pick = <T>(list: T[]) => list[Math.min(list.length - 1, Math.floor(random() * list.length))];
  const say = (what: keyof Words, gap = 6) => {
    if (clock - said < gap) return;
    said = clock;
    me.says = { text: pick(who.words[what]), at: clock };
  };
  const here = (): Place => ({ ...me.at, feet: me.feet });
  /** свободное место рядом с точкой: сначала желаемое, потом вокруг */
  const beside = (want: Spot, feet: number, around: Spot, reach = 1): Place | null => {
    if (free(want, feet, { doors: false }) && Math.abs(floorAt(want, feet) - feet) < 0.1) return { ...want, feet };
    for (let r = 0.45; r <= reach; r += 0.15)
      for (let a = 0; a < 12; a++) {
        const p = { x: around.x + Math.cos((a * Math.PI) / 6) * r, z: around.z + Math.sin((a * Math.PI) / 6) * r };
        if (free(p, feet, { doors: false }) && Math.abs(floorAt(p, feet) - feet) < 0.1) return { ...p, feet };
      }
    return null;
  };
  const goTo = (next: Job | null, close?: number) => {
    job = next;
    path = [];
    glance = 0;
    search = next && findWay(here(), next.to, close);
    wide = !!close;
  };
  const chairJob = (): Job | null => {
    if (!who.broom) return null;
    const mine = partAt(me.at, me.feet);
    let [best, least] = [null as Loose | null, Infinity];
    for (const c of LOOSE) {
      if (!isOpen(c.part) || !astray(c) || pinned(c.id) || (lost.get(c) ?? -Infinity) > clock - 25) continue;
      const d = Math.hypot(c.x - me.at.x, c.z - me.at.z) + Math.abs(c.y - me.feet) * 4 + (c.part === mine ? 0 : 6);
      if (d < least) [best, least] = [c, d];
    }
    if (!best) return null;
    const to = beside(back(best, best.d / 2 + 0.38), best.y, best);
    if (!to) {
      lost.set(best, clock);
      return chairJob();
    }
    return { kind: "lift", chair: best, to, left: 0.9 };
  };
  const sweepJob = (): Job | null => {
    const mine = partAt(me.at, me.feet);
    const rooms = PLACES.filter((r) => isOpen(r.part) && (who.outside || r.part !== "yard") && !["back", "attic", "garden"].includes(r.part) && !/Лестница/.test(r.name));
    for (let i = 0; i < 30; i++) {
      // чаще остаётся там же, но понемногу обходит всю церковь
      const stay = random() < 0.55;
      const yard = who.outside && random() < 0.4 ? rooms.filter((r) => r.part === "yard") : [];
      const room = stay || !rooms.length ? null : pick(yard.length ? yard : rooms);
      const p = room ? { x: room.x0 + random() * (room.x1 - room.x0), z: room.z0 + random() * (room.z1 - room.z0) } : { x: me.at.x + (random() - 0.5) * 9, z: me.at.z + (random() - 0.5) * 9 };
      const feet = room ? floorAt(p, room.y + 0.05) : floorAt(p, me.feet);
      if (Math.abs(feet - (room ? room.y : me.feet)) > 0.45 || !free(p, feet, { doors: false }) || (stay && partAt(p, feet) !== mine)) continue;
      return { kind: "sweep", to: { ...p, feet }, left: 6 + random() * 7 };
    }
    return null;
  };

  const turnTo = (to: number, dt: number) => void (me.yaw += near(me.yaw, to) * (1 - Math.exp(-dt * 7)));
  /** человек стоит на пути или там, куда должен встать стул */
  const inTheWay = (you: Me | null, at: Spot, r: number) => !!you && Math.abs(you.feet - me.feet) < 0.6 && Math.hypot(you.x - at.x, you.z - at.z) < r;
  const blocked = (at: Spot, r: number) => crowd.some((p) => inTheWay(p, at, r));

  const walk = (dt: number): boolean => {
    if (!path.length) return true;
    // срезает углы: идёт к самой дальней точке, до которой дорога прямая
    if (clock >= glance) {
      glance = clock + 0.25;
      let k = 0;
      while (k + 1 < Math.min(path.length, 9) && straight(here(), path[k + 1])) k++;
      path.splice(0, k);
    }
    const [goal] = path;
    const [dx, dz] = [goal.x - me.at.x, goal.z - me.at.z];
    const far = Math.hypot(dx, dz);
    if (far < 0.06) {
      path.shift();
      glance = 0;
      return !path.length;
    }
    const ahead = { x: me.at.x + (dx / far) * 0.55, z: me.at.z + (dz / far) * 0.55 };
    if (blocked(ahead, 0.42)) {
      say("excuse", 5);
      aim = null;
      pause = 0.5;
      return false;
    }
    // закрытая дверь впереди: открыть, потом закрыть за собой
    const door = DOORS.find((d) => isOpen(d.part) && !d.open && Math.abs(d.y - me.feet) < 0.6 && !free({ x: me.at.x + (dx / far) * 0.7, z: me.at.z + (dz / far) * 0.7 }, me.feet, { chairs: false }) && Math.hypot(d.at.x - me.at.x, d.at.z - me.at.z) < 1.25);
    if (door) {
      setDoor(door.key, true);
      opened = { key: door.key, at: door.at };
      pause = 0.55;
      return false;
    }
    const to = Math.atan2(-dx, -dz);
    turnTo(to, dt);
    // разворачивается на месте, потом идёт
    const speed = SPEED * Math.max(0, Math.cos(near(me.yaw, to))) * Math.min(1, 0.35 + (path.length > 1 ? 1 : far));
    me.pace += (speed - me.pace) * (1 - Math.exp(-dt * 7));
    const step = Math.min(far, me.pace * dt);
    me.at = { x: me.at.x + (dx / far) * step, z: me.at.z + (dz / far) * step };
    me.way += step;
    return false;
  };

  /** Стул, который он держит, — перед ним */
  const hold = (c: Loose) => {
    const p = { x: me.at.x - Math.sin(me.yaw) * 0.52, z: me.at.z - Math.cos(me.yaw) * 0.52 };
    putChair(c, { ...p, yaw: me.yaw, y: me.feet }, true);
  };

  const work = (dt: number, you: Me | null) => {
    if (!job) return goTo(chairJob() ?? sweepJob());
    if (search) {
      const found = search(CELLS, think);
      if (found === undefined) return;
      search = null;
      if (!found) {
        // между рядами к стулу не протиснуться — дотянется через ряд
        if (job.kind === "lift" && !wide) return goTo({ ...job, to: { x: job.chair.x, z: job.chair.z, feet: job.chair.y } }, 1.1);
        if (job.kind !== "sweep") {
          lost.set(job.chair, clock);
          if (job.kind === "bring") {
            // донести нельзя — стул уже у него в руках, на пол его не бросают
            putChair(job.chair, job.chair.home);
            me.carry = 0;
          }
        }
        job = null;
        pause = 0.6;
        return;
      }
      path = found;
    }
    if (!walk(dt)) {
      if (job.kind === "bring") hold(job.chair);
      return;
    }
    if (job.kind === "sweep" && !who.broom) {
      // просто стоит: оглядывается, рядом с человеком заговаривает
      job.left -= dt;
      if (aim === null || random() < dt * 0.35) aim = you && inTheWay(you, me.at, 4) ? Math.atan2(me.at.x - you.x, me.at.z - you.z) : me.yaw + (random() - 0.5) * 2.4;
      turnTo(aim, dt * 0.4);
      me.pace *= Math.exp(-dt * 9);
      if (you && inTheWay(you, me.at, 4) && random() < dt * 0.08) say("sweep", 12);
      if (job.left <= 0) job = null;
      return;
    }
    if (job.kind === "sweep") {
      me.sweep = Math.min(1, me.sweep + dt * 2.5);
      if (job.left > 100) return;
      job.left -= dt;
      // метёт полосами: понемногу переступает
      if (aim === null) {
        aim = me.yaw;
        swept = { x: me.at.x, z: me.at.z };
      }
      const next = { x: me.at.x - Math.sin(me.yaw) * dt * 0.22, z: me.at.z - Math.cos(me.yaw) * dt * 0.22 };
      if (free(next, me.feet) && Math.abs(floorAt(next, me.feet) - me.feet) < 0.05 && Math.hypot(next.x - swept.x, next.z - swept.z) < 1.3 && !blocked(next, 0.6)) {
        me.at = next;
        me.way += dt * 0.22;
        me.pace += (0.22 - me.pace) * (1 - Math.exp(-dt * 6));
      } else aim += dt * 0.9;
      turnTo(aim, dt);
      if (you && inTheWay(you, me.at, 4) && random() < dt * 0.06) say("sweep", 14);
      if (job.left <= 0 || (job.left < 5 && chairJob())) job = null;
      return;
    }
    const c = job.chair;
    if (job.kind === "lift") {
      if (pinned(c.id) || !astray(c)) return void (job = null);
      turnTo(Math.atan2(me.at.x - c.x, me.at.z - c.z), dt);
      job.left -= dt;
      me.bend = Math.min(1, me.bend + dt * 3);
      if (job.left > 0) return;
      const to = beside(back(c.home, c.d / 2 + 0.38), c.y, c.home, 0.9);
      if (!to) {
        putChair(c, c.home);
        job = null;
        return;
      }
      hold(c);
      me.carry = 1;
      goTo({ kind: "bring", chair: c, to, left: 0.5 });
      return;
    }
    // ставит на место, если там никто не стоит
    if (blocked(c.home, 0.55)) {
      say("spot", 7);
      hold(c);
      return;
    }
    me.bend = Math.min(1, me.bend + dt * 3);
    turnTo(Math.atan2(me.at.x - c.home.x, me.at.z - c.home.z), dt);
    job.left -= dt;
    if (job.left > 0) return;
    putChair(c, c.home);
    me.carry = 0;
    if (you && inTheWay(you, me.at, 5)) say("tidy", 9);
    pause = 0.4;
    job = null;
  };

  return {
    me,
    /** Стул, который он несёт */
    load: () => (job?.kind === "bring" ? job.chair : null),
    /** Стул из рук забрали: его уже несёт человек */
    drop() {
      if (job?.kind === "bring") job = null;
      me.carry = 0;
    },
    /** Ему протянули руку. false — сейчас они заняты: он несёт стул */
    salam(): boolean {
      if (me.carry || me.shake >= 0) return false;
      me.shake = 0;
      greeted = clock;
      said = -Infinity;
      say("salam", 0);
      return true;
    },
    /** Остановился и повернулся к человеку на secs секунд; words — что сказал. false — руки заняты */
    listen(secs: number, words?: keyof Words): boolean {
      if (me.carry || me.shake >= 0) return false;
      pause = secs;
      listens = clock + secs;
      greeted = clock;
      if (words) say(words, 0);
      return true;
    },
    /** dt — секунд с прошлого раза, you — человек, который гуляет, ms — сколько можно искать дорогу: остальное доищет в следующий раз, people — все, кто гуляет */
    step(dt: number, you: Me | null, ms = Infinity, people: Me[] = you ? [you] : []) {
      clock += dt;
      crowd = people;
      think = ms;
      const busy = job as Job | null;
      if (!(busy?.kind === "sweep" && !search && !path.length)) {
        me.sweep = Math.max(0, me.sweep - dt * 3);
        aim = null;
      }
      const working = busy && busy.kind !== "sweep" && !search && !path.length;
      if (!working) me.bend = Math.max(0, me.bend - dt * 3);
      if (me.says && clock - me.says.at > 4.5) me.says = null;

      // рядом намусорили — заметил
      const left = LOOSE.reduce((n, c) => n + (isOpen(c.part) && Math.hypot(c.x - me.at.x, c.z - me.at.z) < 7 && Math.abs(c.y - me.feet) < 1 && astray(c) ? 1 : 0), 0);
      if (who.broom && left > mess && !me.carry && clock - grumbled > 12) {
        grumbled = clock;
        say("mess", 3);
      }
      mess = left;

      if (opened && Math.hypot(me.at.x - opened.at.x, me.at.z - opened.at.z) > 1.5) {
        if (doorOpen(opened.key) && !blocked(opened.at, 1.3)) setDoor(opened.key, false);
        opened = null;
      }
      const facing = you && inTheWay(you, me.at, 2.1) ? Math.atan2(me.at.x - you.x, me.at.z - you.z) : null;
      if (facing !== null && !me.carry && clock - greeted > 70) {
        greeted = clock;
        pause = 2.6;
        say("hello", 0);
      }
      if (me.shake >= 0) {
        me.shake += dt;
        me.pace *= Math.exp(-dt * 12);
        me.sweep = Math.max(0, me.sweep - dt * 4);
        if (you) turnTo(Math.atan2(me.at.x - you.x, me.at.z - you.z), dt * 1.4);
        if (me.shake > 3.4) {
          me.shake = -1;
          said = clock; // сразу после рукопожатия не ворчит, что загородили дорогу
        }
      } else if (pause > 0) {
        pause -= dt;
        me.pace *= Math.exp(-dt * 9);
        if (facing !== null && (clock - greeted < 3 || clock < listens)) turnTo(facing, dt);
        if (job?.kind === "bring") hold(job.chair);
      } else {
        work(dt, you);
        if (search || (!path.length && job?.kind !== "sweep")) me.pace *= Math.exp(-dt * 9);
      }
      const floor = floorAt(me.at, me.feet);
      me.feet += (floor - me.feet) * (1 - Math.exp(-dt * 12));
      if (Math.abs(floor - me.feet) < 0.003) me.feet = floor;
    },
  };
}
type Kolya0 = ReturnType<typeof createKolya>;
/** Всё, что они говорят, по номерам: на чужие телефоны уходит номер, а не текст */
const LINES = [KOLYA, ANATOLY, ALEXANDER].map((w) => Object.values(w.words).flat());
export const lineNumber = (npc: number, text: string) => LINES[npc].indexOf(text);

/**
 * Дядя Коля или брат Анатолий, которого ведёт другой телефон: ходит и работает по чужим сообщениям, а на рукопожатие и подарок
 * отвечает сразу. call — попросить того, кто ведёт, чтобы он постоял столько секунд.
 */
export function createPuppet(npc: number, call: (secs: number) => void) {
  const who = [KOLYA, ANATOLY, ALEXANDER][npc];
  const me: Kolya = { at: { x: 0, z: 0 }, feet: 0, yaw: 0, way: 0, pace: 0, sweep: 0, bend: 0, carry: 0, says: null, shake: -1 };
  let clock = 0;
  let placed = false;
  let heard = -1;
  /** до какого времени стоит лицом к тому, кто здесь гуляет */
  let listens = -Infinity;
  const say = (what: keyof Words) => {
    const list = who.words[what];
    me.says = { text: list[Math.floor(Math.random() * list.length)], at: clock };
  };
  const stop = (secs: number) => {
    listens = clock + secs;
    call(Math.ceil(secs));
  };
  return {
    me,
    load: () => null as Loose | null,
    drop() {},
    salam(): boolean {
      if (me.carry > 0.5 || me.shake >= 0) return false;
      me.shake = 0;
      say("salam");
      stop(3.4);
      return true;
    },
    listen(secs: number, words?: keyof Words): boolean {
      if (me.carry > 0.5 || me.shake >= 0) return false;
      stop(secs);
      if (words) say(words);
      return true;
    },
    /** pose — где он сейчас у того, кто его ведёт; line и turn — номер фразы и сколько их уже было */
    follow(dt: number, you: Me | null, pose: Place & { yaw: number; sweep: number; bend: number; carry: number; line: number; turn: number }) {
      clock += dt;
      const gone = placed ? Math.hypot(pose.x - me.at.x, pose.z - me.at.z) : 0;
      me.way += gone < 1 ? gone : 0;
      if (dt > 0) me.pace += (Math.min(2, gone / dt) - me.pace) * (1 - Math.exp(-dt * 9));
      const facing = you && clock < listens ? Math.atan2(pose.x - you.x, pose.z - you.z) : null;
      me.yaw = facing === null ? me.yaw + near(me.yaw, pose.yaw) * (placed ? 1 - Math.exp(-dt * 12) : 1) : me.yaw + near(me.yaw, facing) * (1 - Math.exp(-dt * 9));
      Object.assign(me, { at: { x: pose.x, z: pose.z }, feet: pose.feet, sweep: pose.sweep, bend: pose.bend, carry: pose.carry });
      const talk = pose.turn * 1000 + pose.line;
      if (heard !== talk && placed && pose.line >= 0 && clock >= listens) me.says = { text: LINES[npc][pose.line] ?? "", at: clock };
      heard = talk;
      if (me.says && clock - me.says.at > 4.5) me.says = null;
      if (me.shake >= 0 && (me.shake += dt) > 3.4) me.shake = -1;
      placed = true;
    },
  };
}
export type Mind = Pick<Kolya0, "me" | "load" | "drop" | "salam" | "listen">;

/** Брат Анатолий ждёт людей во дворе у входа; пока двора нет — в зале у двери */
export const anatolyStart = (): Place => (isOpen("yard") ? { x: -11.6, z: 6.4, feet: floorAt({ x: -11.6, z: 6.4 }, -0.3) } : { x: 5.2, z: 6.2, feet: 0 });
/** Брат Александр — у задней стены зала, недалеко от двери в коридор */
export const alexanderStart = (): Place => ({ x: -3.4, z: 6.5, feet: 0 });
/** Где он появляется: у своей метлы внизу, а пока нижний этаж не загружен — в дальнем углу зала */
export const kolyaStart = (): Place => (isOpen("cellar") && BROOM ? { x: BROOM.x, z: BROOM.z, feet: BROOM.y } : { x: 6.6, z: 5.6, feet: 0 });
