import { censor } from "../../../server/online/censor.mjs";
import { tmaFetch } from "@/lib/telegram/webapp-client";
import { GOLD, type Hero } from "@/lib/heroes";
import { BASE_HERO, isHero, PHRASES, pack, unpack, type Card, type FromRelay, type Pose } from "./protocol";
import { Track } from "./track";
import { afterGift, dealMs, passMs, type Deal } from "./deal";
import { PROPOSE } from "@/lib/shop/items";

/** said — что человек сказал последним и когда (performance.now), wear — надетые вещи, hugged — когда начал обниматься */
export type Other = { id: number; hero: Hero; name: string; track: Track; said: { text: string; at: number } | null; wear: number; hugged: number };

export type Online = {
  others: Map<number, Other>;
  /** кто кому что дарит сейчас; ключ — кто дарит */
  deals: Map<number, Deal & { to: number }>;
  /** мой номер на общей прогулке; null — связи нет */
  readonly me: number | null;
  /** моя поза; уходит не чаще SEND_MS и только если изменилась */
  send(pose: Pose): void;
  /** готовая фраза (её номер) или своё сообщение */
  say(what: number | string): void;
  /** щёлкнул выключателем: свет меняется у всех */
  lamp(i: number, on: boolean): void;
  setHero(hero: Hero): void;
  /** надетые вещи, маска */
  wear(mask: number): void;
  /** предложить человеку обняться (ask) или согласиться на его предложение (yes) */
  hug(kind: "ask" | "yes", who: number): void;
  /** подарить вещь (её номер), сделать предложение (PROPOSE) или передумать (0) */
  offer(who: number, item: number): void;
  /** ответить на подарок или предложение */
  answer(who: number, yes: boolean): void;
  /** переподключиться: после покупки нужен новый пропуск */
  renew(): void;
  leave(): void;
};

const SEND_MS = 100;
/** Сервер пишет хотя бы раз в 10 с. Молчит дольше — связь пропала */
const SILENCE_MS = 25_000;
/** Коды закрытия, после которых пробовать снова не нужно: зашли с другого устройства */
const MOVED = 4001;

/**
 * Войти в общую прогулку. Не получилось — человек просто гуляет один, а подключение тихо повторяется.
 * onCount — сколько людей в зале вместе со мной (null — связи нет), onServer — что умеет сервер,
 * onDeal — кто-то дарит, согласился или отказался, onGift — расписка о подарке мне, onHear — кто-то сказал, onAct — зовут обняться или объятие началось, onLamps — какой сейчас свет в общем зале,
 * onChange — пора нарисовать кадр.
 */
export function joinHall({ hero, wear = 0, onCount, onServer, onHear, onAct, onDeal, onGift, onLamps, onChange }: { hero: Hero; wear?: number; onCount: (n: number | null) => void; onServer: (version: number) => void; onHear: (name: string, text: string) => void; onAct: (who: number, kind: "ask" | "hug", target: number) => void; onDeal: (from: number, to: number, deal: Deal) => void; onGift: (receipt: string) => void; onLamps: (on: boolean[]) => void; onChange: () => void }): Online {
  const others: Online["others"] = new Map();
  const deals: Online["deals"] = new Map();
  let ws: WebSocket | null = null;
  let inside = false;
  let me: number | null = null;
  let version = 1;
  let over = false;
  let tries = 0;
  let connecting = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let silence: ReturnType<typeof setTimeout> | undefined;
  let later: ReturnType<typeof setTimeout> | undefined;
  let pose: Pose | null = null;
  let sent = "";
  let sentAt = -Infinity;
  /** что видят другие: сервер постарше не знает новых персонажей, ему называемся похожим. Жёлтый свитер — с версии 3, остальные — с 4 */
  const shown = (h: Hero) => (version >= (h === GOLD ? 3 : 4) ? h : BASE_HERO[h]);

  const post = (m: unknown[]) => inside && ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify(m));
  const count = () => onCount(inside ? others.size + 1 : null);
  const flush = () => {
    later = undefined;
    if (!pose || !inside) return;
    const now = performance.now();
    const state = pack(now, pose);
    const key = state.slice(1).join();
    if (key === sent) return;
    if (now - sentAt < SEND_MS) {
      later = setTimeout(flush, SEND_MS - (now - sentAt));
      return;
    }
    [sent, sentAt] = [key, now];
    post(["s", state]);
  };
  const state = (id: number, row: number[]) => {
    const { at, pose } = unpack(row);
    others.get(id)?.track.push(at, pose, performance.now());
  };
  const add = ([id, h, name, row, worn]: Card) => {
    if (!isHero(h)) return;
    others.set(id, { id, hero: h, name: censor(name), track: new Track(), said: null, wear: worn ?? 0, hugged: -Infinity });
    if (row) state(id, row);
  };
  const read = (m: FromRelay) => {
    if (m.hi) {
      inside = true;
      me = m.hi;
      version = m.v ?? 1;
      tries = 0;
      sent = "";
      others.clear();
      deals.clear();
      m.all?.forEach(add);
      onServer(version);
      if (shown(hero) !== BASE_HERO[hero]) post(["h", shown(hero)]);
      if (version >= 4 && wear) post(["w", wear]);
      flush();
      count();
    }
    if (m.in) {
      add(m.in);
      count();
    }
    if (m.out) {
      others.delete(m.out);
      for (const [from, d] of deals) if (from === m.out || d.to === m.out) deal(from, d.to, d.item, 0);
      count();
    }
    m.s?.forEach(([id, ...row]) => state(id, row));
    const changed = m.h && others.get(m.h[0]);
    if (changed && isHero(m.h![1])) changed.hero = m.h![1];
    const [who, text] = m.m ?? (m.p ? [m.p[0], PHRASES[m.p[1]]] : []);
    const talker = who && others.get(who);
    if (talker && text) {
      const clean = censor(text); // сервер прогулки может быть ещё старым
      talker.said = { text: clean, at: performance.now() };
      onHear(talker.name, clean);
    }
    if (m.l) onLamps(m.l.map((v) => v === 1));
    const worn = m.w && others.get(m.w[0]);
    if (worn) worn.wear = m.w![1];
    if (m.a) {
      const [who, kind, target] = m.a;
      if (kind === "hug") for (const id of [who, target]) Object.assign(others.get(id) ?? {}, { hugged: performance.now() });
      onAct(who, kind, target);
    }
    if (m.o) deal(...m.o);
    if (m.g) onGift(m.g);
    onChange();
  };
  const deal = (from: number, to: number, item: number, state: 0 | 1 | 2) => {
    const now = performance.now();
    const was = deals.get(from);
    if (!state && !was) return;
    const d = { item, to, state: (["no", "ask", "yes"] as const)[state], asked: was && state !== 1 ? was.asked : now, at: now };
    deals.set(from, d);
    onDeal(from, to, d);
    if (state === 1) return;
    setTimeout(() => {
      if (deals.get(from) === d) deals.delete(from);
      onChange();
    }, dealMs(d));
    if (!state) return;
    const [giver, taker] = [others.get(from), others.get(to)];
    if (item === PROPOSE) {
      if (taker) taker.said = { text: "Да!", at: now };
      for (const o of [giver, taker]) if (o) o.hugged = now + dealMs(d); // после кольца обнимаются
    }
    // вещь меняет хозяина в тот миг, когда её передали
    setTimeout(() => {
      if (giver) giver.wear = afterGift("give", item, giver.wear);
      if (taker) taker.wear = afterGift("take", item, taker.wear);
      onChange();
    }, passMs(item));
  };

  const drop = () => {
    clearTimeout(silence);
    const old = ws;
    ws = null;
    if (old) {
      old.onopen = old.onmessage = old.onclose = null;
      old.close();
    }
    if (inside || others.size) {
      inside = false;
      others.clear();
      deals.clear();
      count();
      onChange();
    }
  };
  const again = () => {
    drop();
    clearTimeout(retry);
    if (!over && !document.hidden) retry = setTimeout(connect, Math.min(20_000, 1000 * 2 ** tries++) * (0.7 + Math.random() * 0.6));
  };
  async function connect() {
    if (over || ws || connecting || document.hidden) return;
    connecting = true;
    try {
      const r = await tmaFetch("/api/online");
      if (!r.ok) throw new Error(String(r.status));
      const { url, ticket } = (await r.json()) as { url: string | null; ticket?: string };
      if (!url) return void (over = true);
      if (over || document.hidden) return;
      const alive = () => {
        clearTimeout(silence);
        silence = setTimeout(again, SILENCE_MS);
      };
      const next = (ws = new WebSocket(url));
      alive();
      next.onopen = () => next.send(JSON.stringify(["t", ticket, BASE_HERO[hero]]));
      next.onmessage = (e) => {
        alive();
        try {
          read(JSON.parse(e.data));
        } catch {}
      };
      next.onclose = (e) => {
        over ||= e.code === MOVED;
        again();
      };
    } catch {
      again();
    } finally {
      connecting = false;
    }
  }
  // свернули приложение — человек вышел из зала, вернулись — вошёл снова
  const onVisible = () => {
    clearTimeout(retry);
    if (document.hidden) drop();
    else {
      tries = 0;
      void connect();
    }
  };
  document.addEventListener("visibilitychange", onVisible);
  void connect();

  return {
    others,
    deals,
    get me() {
      return inside ? me : null;
    },
    send(next) {
      pose = next;
      if (!later) flush();
    },
    lamp: (i, on) => void post(["l", i, on ? 1 : 0]),
    say: (what) => void post([typeof what === "number" ? "p" : "m", what]),
    setHero(next) {
      if (next === hero) return;
      hero = next;
      post(["h", shown(next)]);
    },
    wear(mask) {
      wear = mask;
      if (version >= 4) post(["w", mask]);
    },
    hug: (kind, who) => void (version >= 4 && post(["a", kind, who])),
    offer: (who, item) => void (version >= 5 && post(["o", who, item])),
    answer: (who, yes) => void post(["r", who, yes ? 1 : 0]),
    renew() {
      tries = 0;
      drop();
      clearTimeout(retry);
      void connect();
    },
    leave() {
      over = true;
      clearTimeout(retry);
      clearTimeout(later);
      document.removeEventListener("visibilitychange", onVisible);
      drop();
    },
  };
}
