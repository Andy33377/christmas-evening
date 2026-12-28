import { censor } from "../../../server/online/censor.mjs";
import { tmaFetch } from "@/lib/telegram/webapp-client";
import { isNpcId, NPCS, readBadge, type Look, type Npc } from "@/lib/game/npc";
import { GOLD, type Hero } from "@/lib/heroes";
import { BASE_HERO, isHero, PHRASES, pack, SHARED, unpack, type Card, type FromRelay, type News, type Pose } from "./protocol";
import { Track } from "./track";
import { afterGift, dealMs, passMs, type Deal } from "./deal";
import { PROPOSE } from "@/lib/shop/items";

/** hero — как выглядит, npc — кого играет, name — подпись над головой, nick — ник игрока, said — что человек сказал последним и когда (performance.now), wear — надетые вещи, hugged — когда начал обниматься */
export type Other = { id: number; hero: Look; npc: Npc | null; name: string; nick: string; track: Track; said: { text: string; at: number } | null; wear: number; hugged: number };

export type Online = {
  others: Map<number, Other>;
  /** кто кому что дарит сейчас; ключ — кто дарит */
  deals: Map<number, Deal & { to: number }>;
  /** мой номер на общей прогулке; null — связи нет */
  readonly me: number | null;
  /** двери, стулья и свет сейчас общие: сервер на связи и умеет это */
  readonly shared: boolean;
  /** чей телефон ведёт дядю Колю и брата Анатолия; 0 — пока ничей */
  readonly host: number;
  /** дверь, свет комнаты, слайд (номера — в world.ts) */
  flag(key: number, value: number): void;
  /** стулья сдвинуты или поставлены: [номер, x, z, высота, поворот, как упал] */
  chairs(rows: number[][]): void;
  /** взял стул в руки; kolya — взял дядя Коля */
  grab(chair: number, kolya?: boolean): void;
  /** этот телефон может вести дядю Колю */
  able(): void;
  /** где дядя Коля и брат Анатолий, если их веду я */
  npcs(rows: number[][]): void;
  /** позвал дядю Колю (0) или брата Анатолия (1): пусть постоит столько секунд */
  call(npc: number, secs: number): void;
  /** моя поза; уходит не чаще SEND_MS и только если изменилась */
  send(pose: Pose): void;
  /** готовая фраза (её номер) или своё сообщение */
  say(what: number | string): void;
  /** кусок голоса по рации */
  voice(mime: string, data: string): void;
  /** щёлкнул выключателем: свет меняется у всех */
  lamp(i: number, on: boolean): void;
  setHero(hero: Look): void;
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
/** Дольше этого эхо своей перемены не ждём: сообщение не дошло */
const ECHO_MS = 3000;
/** Коды закрытия, после которых пробовать снова не нужно: зашли с другого устройства */
const MOVED = 4001;

/** Роль едет в пропуске, а сервер прогулки знает только обычных персонажей */
const plain = (look: Look): Hero => (isNpcId(look) ? NPCS[look].base : look);

/**
 * Войти в общую прогулку. Не получилось — человек просто гуляет один, а подключение тихо повторяется.
 * onCount — сколько людей в зале вместе со мной (null — связи нет), onServer — что умеет сервер,
 * onDeal — кто-то дарит, согласился или отказался, onGift — расписка о подарке мне, onHear — кто-то сказал, onAct — зовут обняться или объятие началось, onLamps — какой сейчас свет в общем зале,
 * onWorld — перемены в дверях, стульях и свете (fresh — всё целиком, только что вошли),
 * onChange — пора нарисовать кадр.
 */
export function joinHall({ hero: look, wear = 0, onCount, onServer, onHear, onVoice, onAct, onDeal, onGift, onLamps, onWorld, onChange }: { hero: Look; wear?: number; onCount: (n: number | null) => void; onServer: (version: number) => void; onHear: (name: string, text: string) => void; onVoice?: (name: string, data: string) => void; onAct: (who: number, kind: "ask" | "hug", target: number) => void; onDeal: (from: number, to: number, deal: Deal) => void; onGift: (receipt: string) => void; onLamps: (on: boolean[]) => void; onWorld: (news: News, fresh: boolean) => void; onChange: () => void }): Online {
  const others: Online["others"] = new Map();
  const deals: Online["deals"] = new Map();
  let hero = plain(look);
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
  let host = 0;
  /**
   * Перемены, эхо которых ещё не вернулось: сколько их и когда ушла последняя. Пока эхо в пути, чужие и старые свои значения
   * не применяются, иначе дверь, которую дважды толкнули подряд, дёргалась бы. Последнее слово у сервера, поэтому у всех одно и то же.
   */
  const waits = new Map<string, { n: number; at: number }>();
  const changed = (key: string) => void waits.set(key, { n: (waits.get(key)?.n ?? 0) + 1, at: performance.now() });
  const settled = (key: string, who: number | undefined): boolean => {
    const w = waits.get(key);
    if (!w) return true;
    if (who === me) w.n--;
    if (w.n > 0 && performance.now() - w.at < ECHO_MS) return false;
    waits.delete(key);
    return true;
  };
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
    const { npc, nick } = readBadge(censor(name));
    others.set(id, { id, hero: npc ?? h, npc, name: npc ? NPCS[npc].name : nick, nick, track: new Track(), said: null, wear: worn ?? 0, hugged: -Infinity });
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
      waits.clear();
      host = m.host ?? 0;
      m.all?.forEach(add);
      onServer(version);
      if (shown(hero) !== BASE_HERO[hero]) post(["h", shown(hero)]);
      if (version >= 4 && wear) post(["w", wear]);
      flush();
      count();
      if (version >= SHARED) onWorld(m, true);
    } else if (m.f || m.c || m.k || m.n || m.q || m.host !== undefined) {
      host = m.host ?? host;
      onWorld({ ...m, f: m.f?.filter(([who, key]) => settled(`f${key}`, who)), c: m.c?.filter(([who, i]) => settled(`c${i}`, who)) }, false);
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
    if (changed && !changed.npc && isHero(m.h![1])) changed.hero = m.h![1];
    const [who, text] = m.m ?? (m.p ? [m.p[0], PHRASES[m.p[1]]] : []);
    const talker = who && others.get(who);
    if (talker && text) {
      const clean = censor(text); // сервер прогулки может быть ещё старым
      talker.said = { text: clean, at: performance.now() };
      onHear(talker.name, clean);
    }
    const speaker = m.au && others.get(m.au[0]);
    if (speaker) onVoice?.(speaker.name, m.au![2]);
    if (m.l && settled("l", m.by ?? me ?? 0)) onLamps(m.l.map((v) => v === 1));
    const worn = m.w && others.get(m.w[0]);
    if (worn) worn.wear = m.w![1];
    if (m.a) {
      const [who, kind, target] = m.a;
      if (kind === "hug") for (const id of [who, target]) Object.assign(others.get(id) ?? {}, { hugged: performance.now() });
      onAct(who, kind, target);
    }
    if (m.o) deal(...m.o);
    if (m.g) onGift(m.g);
    // шаги дяди Коли сами по себе кадра не стоят: если он на виду, прогулка и так рисует подряд
    if (!(m.n && Object.keys(m).length === 1)) onChange();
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
    get shared() {
      return inside && version >= SHARED;
    },
    get host() {
      return inside ? host : 0;
    },
    flag(key, value) {
      changed(`f${key}`);
      post(["f", key, value]);
    },
    chairs(rows) {
      for (const [i] of rows) changed(`c${i}`);
      post(["c", rows]);
    },
    grab: (chair, kolya) => void post(kolya ? ["k", chair, 1] : ["k", chair]),
    able: () => void post(["y"]),
    npcs: (rows) => void post(["n", rows]),
    call: (npc, secs) => void post(["q", npc, secs]),
    lamp(i, on) {
      if (version >= 4) changed("l");
      post(["l", i, on ? 1 : 0]);
    },
    say: (what) => void post([typeof what === "number" ? "p" : "m", what]),
    voice: (mime, data) => void post(["au", mime, data]),
    setHero(to) {
      const next = plain(to);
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
