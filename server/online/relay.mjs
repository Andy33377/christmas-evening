import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import { censor } from "./censor.mjs";

/**
 * Общая прогулка: передаёт каждому, кто где стоит в зале. Работает на своём сервере, сайт остаётся на Vercel.
 * Ничего не хранит и не знает о брони и Тайном друге. Впускает только с пропуском, который подписал сайт (/api/online):
 * ключ ONLINE_SECRET один и тот же здесь и на Vercel. Формат сообщений описан в src/lib/online/protocol.ts.
 */
const TICK_MS = 50;
const MAX_PEOPLE = 100;
const MAX_WAITING = 200;
const HERO = /^[a-g]$/;
/** Что умеет сервер: 2 — свои сообщения в чате, 3 — жёлтый свитер «g» (только с отметкой в пропуске), 4 — общий свет, вещи, объятия, персонажи c–f, 5 — подарки и предложение, 6 — общие двери, стулья, весь свет, слайды и дядя Коля. По нему телефон решает, что предлагать */
const VERSION = 7;
const VOICE = ["audio/mp4", "audio/webm"];
/** Все вещи сразу: 1 кольцо, 2 букет, 4 бенгальский огонь (src/lib/shop/items.ts) */
const WEAR = 7;
/** Приглашений обняться за 10 секунд, сколько приглашение действует и как близко надо стоять, см */
const ASKS = 5;
const ASK_MS = 15_000;
const HUG_CM = 350;
/** Что дарят: сами вещи по одной и 8 — предложение (дарят кольцо). Сколько ждут ответа */
const GIFTS = [1, 2, 4, 8];
const RING = 1;
const PROPOSE = 8;
const OFFER_MS = 45_000;
/** Сколько секунд сайт примет расписку о подарке */
const GIFT_TTL = 86_400;
/** Сколько рядов светильников в зале (LAMPS.groups в venue.ts) и сколько раз за 10 секунд человек может щёлкнуть */
const LAMPS = 3;
const CLICKS = 40;
/** Сообщение чата: самое длинное и сколько штук за 10 секунд */
const TEXT = 200;
const TEXTS = 8;
/** границы полей состояния: время, x, z, высота (см), поворот (сотые радиана), поза, стул, на сколько он отодвинут (см) */
const LIMITS = [[0, 1e12], [-3000, 3000], [-3000, 3000], [-100, 600], [-100000, 100000], [0, 99999], [-1, 999], [0, 60]];

/** Общие вещи: дверь, свет комнаты, слайд — номер и значение; стул — номер и [x, z, высота, поворот, как упал]. Номера раздаёт сайт (src/lib/online/world.ts) */
const FLAG = [999, 99];
const CHAIR = [[0, 1999], [-3000, 3000], [-3000, 3000], [-100, 600], [-100000, 100000], [0, 4]];
const CHAIRS_AT_ONCE = 24;
/** Как далеко перед собой держат стул человек и дядя Коля, см */
const CARRY = 62;
const KOLYA_CARRY = 52;
/** За дядю Колю думает телефон одного из гостей. Молчит столько — передаём другому */
const HOST_MS = 6000;

const whole = (v, [low, high]) => Number.isInteger(v) && v >= low && v <= high;
const isChair = (c) => Array.isArray(c) && c.length === CHAIR.length && c.every((v, i) => whole(v, CHAIR[i]));

const sign = (body, secret) => createHmac("sha256", secret).update(body).digest();

/** Пропуск: base64url(json).base64url(hmac). u — кто (обезличенный код), n — имя, s — можно ли видеть чужие имена */
export function readTicket(ticket, secret, now = Date.now()) {
  if (typeof ticket !== "string") return null;
  const [body, sig] = ticket.split(".");
  if (!body || !sig) return null;
  const [want, given] = [sign(body, secret), Buffer.from(sig, "base64url")];
  if (want.length !== given.length || !timingSafeEqual(want, given)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    return typeof p.u === "string" && p.exp > now / 1000 ? { user: p.u, name: censor(String(p.n ?? "").slice(0, 40)), sees: p.s === true, owns: (Number(p.w) | 0) & WEAR, gold: p.g === true } : null;
  } catch {
    return null;
  }
}

/** Текст сообщения: без управляющих и невидимых знаков (склейка эмодзи остаётся), без нагромождения значков над буквой */
export const cleanText = (v) =>
  typeof v !== "string" ? "" : [...v.replace(/(?!\u200d)\p{C}|\p{Z}/gu, " ").replace(/(\p{M}{2})\p{M}+/gu, "$1").replace(/ +/g, " ").trim()].slice(0, TEXT).join("");

/** Расписка: сайт запишет подарок на того, кому он достался. Полей пропуска в ней нет, войти по ней нельзя */
export function giftReceipt(from, to, item, secret, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ gift: item, from, to, exp: Math.floor(now / 1000) + GIFT_TTL })).toString("base64url");
  return `${body}.${sign(body, secret).toString("base64url")}`;
}

const isState = (s) => Array.isArray(s) && s.length === LIMITS.length && s.every((v, i) => Number.isInteger(v) && v >= LIMITS[i][0] && v <= LIMITS[i][1]);

/** @param {{ secret?: string, port?: number, host?: string, keepMs?: number }} options keepMs — сколько пустой зал помнит, как всё стояло */
export function startRelay({ secret, port = 8080, host, keepMs = 120_000 }) {
  if (!secret || secret.length < 32) throw new Error("ONLINE_SECRET: нужна строка от 32 символов");
  const people = new Map();
  /** свет в зале: 1 — горит. Один на всех */
  let lamps = Array(LAMPS).fill(1);
  /** двери, свет комнат, слайд: номер → значение; стулья не на своих местах: номер → где; кто какой стул несёт (0 — дядя Коля) */
  const flags = new Map();
  const chairs = new Map();
  const holds = new Map();
  /** чей телефон ведёт дядю Колю и брата Анатолия, где они и когда он писал последний раз */
  let leader = 0;
  let npcs = null;
  let npcAt = 0;
  let empty;
  let lastId = 0;
  const http = createServer((req, res) => {
    res.writeHead(req.url === "/health" ? 200 : 404, { "Content-Type": "text/plain" });
    res.end(req.url === "/health" ? "ok" : "");
  });
  const wss = new WebSocketServer({ server: http, maxPayload: 131072, perMessageDeflate: false });
  // у кого связь не успевает, тот пропускает кадры, а не копит их
  const send = (p, data) => p.ws.readyState === 1 && p.ws.bufferedAmount < 262144 && p.ws.send(data);
  const others = (me, make) => {
    for (const p of people.values()) if (p !== me) send(p, JSON.stringify(make(p)));
  };
  const everyone = (m) => {
    const data = JSON.stringify(m);
    for (const p of people.values()) send(p, data);
  };
  /** стул, который несли, встаёт на пол перед тем, кто его нёс: state — [время, x, z, высота, поворот, …] */
  const putDown = (who, state, far) => {
    for (const [i, holder] of holds) {
      if (holder !== who) continue;
      holds.delete(i);
      if (state) {
        const yaw = state[4] / 100;
        const at = [Math.round(state[1] - Math.sin(yaw) * far), Math.round(state[2] - Math.cos(yaw) * far), state[3], state[4], 0];
        if (isChair([i, ...at])) chairs.set(i, at);
      }
      // не известно, где он стоял, — значит, на своём месте
      everyone({ c: [[0, i, ...(chairs.get(i) ?? [])]] });
    }
  };
  const lead = (after = 0) => {
    putDown(0, npcs?.[0], KOLYA_CARRY);
    const able = [...people.values()].filter((p) => p.able).map((p) => p.id);
    leader = able.find((id) => id > after) ?? able[0] ?? 0;
    npcAt = Date.now();
    everyone({ host: leader });
  };
  const forget = () => {
    lamps = Array(LAMPS).fill(1);
    npcs = null;
    for (const m of [flags, chairs, holds]) m.clear();
  };
  const near = (a, b) => !a.state || !b.state || Math.hypot(a.state[1] - b.state[1], a.state[2] - b.state[2]) <= HUG_CM;
  const card = (p, viewer) => [p.id, p.hero, viewer.sees ? p.name : "", p.state, p.wear];

  const enter = (ws, pass, hero) => {
    for (const p of people.values()) if (p.user === pass.user) p.ws.close(4001, "другое устройство");
    if (people.size >= MAX_PEOPLE) return ws.close(1013, "зал полон");
    const me = { ...pass, ws, id: ++lastId, hero, state: null, fresh: false, wear: 0, asked: null, offer: null, able: false };
    clearTimeout(empty);
    people.set(me.id, me);
    ws.send(JSON.stringify({ hi: me.id, v: VERSION, l: lamps, f: [...flags].map((f) => [0, ...f]), c: [...chairs].map(([i, at]) => [0, i, ...at]), k: [...holds].map(([i, who]) => [who, i]), n: npcs ?? undefined, host: leader, all: [...people.values()].filter((p) => p !== me && p.user !== me.user).map((p) => card(p, me)) }));
    others(me, (p) => ({ in: card(me, p) }));
    return me;
  };

  wss.on("connection", (ws) => {
    if (wss.clients.size > MAX_PEOPLE + MAX_WAITING) return ws.close(1013);
    let me = null;
    let left = 80;
    let texts = TEXTS;
    let clicks = CLICKS;
    let asks = ASKS;
    const allow = setInterval(() => {
      texts = TEXTS;
      clicks = CLICKS;
      asks = ASKS;
    }, 10_000);
    let voices = 3;
    const revoice = setInterval(() => (voices = 3), 5000);
    const refill = setInterval(() => (left = 80), 1000);
    const late = setTimeout(() => me || ws.close(4003, "нет пропуска"), 5000);
    ws.alive = true;
    ws.on("pong", () => (ws.alive = true));
    ws.on("error", () => ws.terminate());
    ws.on("message", (raw, binary) => {
      if (binary || --left < 0) return left < -200 ? ws.close(1008) : undefined;
      let m;
      try {
        m = JSON.parse(raw.toString());
      } catch {
        return ws.close(1003);
      }
      if (!Array.isArray(m)) return ws.close(1003);
      const [kind, a, b] = m;
      // длинным бывает только голос
      if (kind !== "au" && raw.length > 1024) return ws.close(1009);
      if (!me) {
        const pass = kind === "t" && HERO.test(b) ? readTicket(a, secret) : null;
        if (!pass) return ws.close(4003, "нет пропуска");
        me = enter(ws, pass, b === "g" && !pass.gold ? "a" : b) ?? null;
      } else if (kind === "s" && isState(a)) Object.assign(me, { state: a, fresh: true });
      else if (kind === "h" && HERO.test(a) && (a !== "g" || me.gold)) {
        me.hero = a;
        others(me, () => ({ h: [me.id, a] }));
      } else if (kind === "p" && Number.isInteger(a) && a >= 0 && a < 16) others(me, () => ({ p: [me.id, a] }));
      else if (kind === "au") {
        // голос по рации: не храним и не разбираем, только пересылаем; не чаще трёх кусков за пять секунд
        if (VOICE.includes(a) && typeof b === "string" && b.length <= 120000 && /^[A-Za-z0-9+/]+=*$/.test(b) && --voices >= 0) others(me, () => ({ au: [me.id, a, b] }));
      } else if (kind === "m") {
        const text = censor(cleanText(a));
        if (text && --texts >= 0) others(me, () => ({ m: [me.id, text] }));
      } else if (kind === "w" && Number.isInteger(a)) {
        me.wear = a & me.owns;
        others(me, () => ({ w: [me.id, me.wear] }));
      } else if (kind === "a" && a === "ask") {
        const to = people.get(b);
        if (!to || to === me || --asks < 0) return;
        me.asked = { to: to.id, at: Date.now() };
        send(to, JSON.stringify({ a: [me.id, "ask", to.id] }));
      } else if (kind === "a" && a === "yes") {
        const from = people.get(b);
        if (from?.asked?.to !== me.id || Date.now() - from.asked.at > ASK_MS) return;
        if (me.state && from.state && Math.hypot(me.state[1] - from.state[1], me.state[2] - from.state[2]) > HUG_CM) return;
        from.asked = null;
        for (const p of people.values()) send(p, JSON.stringify({ a: [me.id, "hug", from.id] }));
      } else if (kind === "o" && b === 0) {
        if (me.offer?.to === a) everyone({ o: [me.id, a, me.offer.item, 0] });
        me.offer = null;
      } else if (kind === "o" && GIFTS.includes(b)) {
        // дарят только своё и тому, кто рядом
        const to = people.get(a);
        if (!to || to === me || !(me.owns & (b === PROPOSE ? RING : b)) || !near(me, to) || --asks < 0) return;
        if (me.offer) everyone({ o: [me.id, me.offer.to, me.offer.item, 0] });
        me.offer = { to: to.id, item: b, at: Date.now() };
        everyone({ o: [me.id, to.id, b, 1] });
      } else if (kind === "r" && (b === 0 || b === 1)) {
        const from = people.get(a);
        if (from?.offer?.to !== me.id) return;
        const { item, at } = from.offer;
        from.offer = null;
        const yes = b === 1 && Date.now() - at < OFFER_MS && near(me, from);
        everyone({ o: [from.id, me.id, item, yes ? 2 : 0] });
        if (!yes) return;
        const bit = item === PROPOSE ? RING : item;
        me.owns |= bit;
        me.wear |= bit;
        from.wear = item === PROPOSE ? from.wear | RING : from.wear & ~bit;
        send(me, JSON.stringify({ g: giftReceipt(from.user, me.user, bit, secret) }));
      } else if (kind === "l" && Number.isInteger(a) && a >= 0 && a < LAMPS && (b === 0 || b === 1)) {
        if (--clicks < 0) return send(me, JSON.stringify({ l: lamps, by: me.id })); // слишком часто: у него остаётся как у всех
        lamps = lamps.with(a, b);
        // и тому, кто щёлкнул: если двое нажали разом, у всех останется одно и то же
        everyone({ l: lamps, by: me.id });
      } else if (kind === "f" && whole(a, [0, FLAG[0]]) && whole(b, [0, FLAG[1]])) {
        if (--clicks < 0) return send(me, JSON.stringify({ f: [[me.id, a, flags.get(a) ?? null]] }));
        flags.set(a, b);
        everyone({ f: [[me.id, a, b]] });
      } else if (kind === "c" && Array.isArray(a) && a.length <= CHAIRS_AT_ONCE && a.every(isChair)) {
        const moved = [];
        for (const [i, ...at] of a) {
          const holder = holds.get(i);
          // стул в чужих руках не сдвинуть
          if (holder !== undefined && holder !== me.id && !(holder === 0 && leader === me.id)) {
            send(me, JSON.stringify({ k: [[holder, i]] }));
            continue;
          }
          holds.delete(i);
          chairs.set(i, at);
          moved.push([me.id, i, ...at]);
        }
        if (moved.length) everyone({ c: moved });
      } else if (kind === "k" && whole(a, CHAIR[0]) && (b !== 1 || leader === me.id)) {
        const who = b === 1 ? 0 : me.id;
        const holder = holds.get(a);
        if (holder !== undefined && holder !== who) return send(me, JSON.stringify({ k: [[holder, a]] }));
        putDown(who, b === 1 ? npcs?.[0] : me.state, b === 1 ? KOLYA_CARRY : CARRY); // в руках помещается один
        holds.set(a, who);
        everyone({ k: [[who, a]] });
      } else if (kind === "y" && !me.able) {
        me.able = true;
        if (!leader) lead();
      } else if (kind === "n" && me.id === leader && Array.isArray(a) && a.length === 2 && a.every(isState)) {
        npcs = a;
        npcAt = Date.now();
        others(me, () => ({ n: a }));
      } else if (kind === "q" && (a === 0 || a === 1) && whole(b, [1, 10])) {
        const to = people.get(leader);
        if (to && to !== me && --asks >= 0) send(to, JSON.stringify({ q: [a, b] }));
      }
    });
    ws.on("close", () => {
      clearInterval(refill);
      clearInterval(revoice);
      clearInterval(allow);
      clearTimeout(late);
      if (!me || !people.delete(me.id)) return;
      putDown(me.id, me.state, CARRY);
      others(me, () => ({ out: me.id }));
      if (leader === me.id) lead(me.id);
      // все ушли: зал ещё немного помнит, как было (у одного могла моргнуть связь), потом прибирается
      if (!people.size) empty = setTimeout(forget, keepMs);
    });
  });

  const tick = setInterval(() => {
    if (leader && Date.now() - npcAt > HOST_MS && [...people.values()].some((p) => p.able && p.id !== leader)) lead(leader);
    const fresh = [...people.values()].filter((p) => p.fresh);
    if (!fresh.length) return;
    for (const p of fresh) p.fresh = false;
    const rows = fresh.map((p) => JSON.stringify([p.id, ...p.state]));
    const all = `{"s":[${rows.join(",")}]}`;
    for (const p of people.values()) {
      const mine = fresh.indexOf(p);
      if (mine < 0) send(p, all);
      else if (rows.length > 1) send(p, `{"s":[${rows.filter((_, i) => i !== mine).join(",")}]}`);
    }
  }, TICK_MS);
  // пустое сообщение: по нему телефон понимает, что связь жива; по ping сервер замечает пропавших
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) {
        ws.terminate();
        continue;
      }
      ws.alive = false;
      ws.ping();
    }
    for (const p of people.values()) send(p, '{"s":[]}');
  }, 10_000);

  return new Promise((resolve) =>
    http.listen(port, host, () =>
      resolve({
        port: http.address().port,
        close() {
          clearInterval(tick);
          clearInterval(beat);
          clearTimeout(empty);
          for (const ws of wss.clients) ws.terminate();
          return new Promise((done) => http.close(done));
        },
      }),
    ),
  );
}

if (import.meta.main ?? process.argv[1]?.endsWith("relay.mjs")) {
  const relay = await startRelay({ secret: process.env.ONLINE_SECRET, port: Number(process.env.PORT ?? 8080) });
  console.log(`Общая прогулка: порт ${relay.port}`);
  for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => relay.close().then(() => process.exit(0)));
}
