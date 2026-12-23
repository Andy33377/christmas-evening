import { tmaFetch } from "@/lib/telegram/webapp-client";
import { GOLD, type Hero } from "@/lib/walk";
import { isHero, PHRASES, pack, unpack, type Card, type FromRelay, type Pose } from "./protocol";
import { Track } from "./track";

/** said — что человек сказал последним и когда (performance.now) */
export type Other = { id: number; hero: Hero; name: string; track: Track; said: { text: string; at: number } | null };

export type Online = {
  others: Map<number, Other>;
  /** моя поза; уходит не чаще SEND_MS и только если изменилась */
  send(pose: Pose): void;
  /** готовая фраза (её номер) или своё сообщение */
  say(what: number | string): void;
  setHero(hero: Hero): void;
  leave(): void;
};

const SEND_MS = 100;
/** Сервер пишет хотя бы раз в 10 с. Молчит дольше — связь пропала */
const SILENCE_MS = 25_000;
/** Коды закрытия, после которых пробовать снова не нужно: зашли с другого устройства */
const MOVED = 4001;
/** С этой версии сервер знает жёлтый свитер; старому сначала показываемся обычным парнем, иначе он не пустит */
const GOLD_SINCE = 3;
const plain = (h: Hero): Hero => (h === GOLD ? "a" : h);

/**
 * Войти в общую прогулку. Не получилось — человек просто гуляет один, а подключение тихо повторяется.
 * onCount — сколько людей в зале вместе со мной (null — связи нет), onChat — сервер понимает свои сообщения,
 * onHear — кто-то сказал, onChange — пора нарисовать кадр.
 */
export function joinHall({ hero, onCount, onChat, onHear, onChange }: { hero: Hero; onCount: (n: number | null) => void; onChat: (yes: boolean) => void; onHear: (name: string, text: string) => void; onChange: () => void }): Online {
  const others: Online["others"] = new Map();
  let ws: WebSocket | null = null;
  let inside = false;
  let over = false;
  let tries = 0;
  let connecting = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let silence: ReturnType<typeof setTimeout> | undefined;
  let later: ReturnType<typeof setTimeout> | undefined;
  let pose: Pose | null = null;
  let sent = "";
  let sentAt = -Infinity;
  let relayV = 1;
  /** что видят другие: на старом сервере вместо жёлтого свитера обычный парень */
  const shown = (h: Hero) => (relayV >= GOLD_SINCE ? h : plain(h));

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
  const add = ([id, h, name, row]: Card) => {
    if (!isHero(h)) return;
    others.set(id, { id, hero: h, name, track: new Track(), said: null });
    if (row) state(id, row);
  };
  const read = (m: FromRelay) => {
    if (m.hi) {
      inside = true;
      tries = 0;
      sent = "";
      others.clear();
      m.all?.forEach(add);
      relayV = m.v ?? 1;
      onChat(relayV >= 2);
      if (shown(hero) !== plain(hero)) post(["h", hero]);
      flush();
      count();
    }
    if (m.in) {
      add(m.in);
      count();
    }
    if (m.out) {
      others.delete(m.out);
      count();
    }
    m.s?.forEach(([id, ...row]) => state(id, row));
    const changed = m.h && others.get(m.h[0]);
    if (changed && isHero(m.h![1])) changed.hero = m.h![1];
    const [who, text] = m.m ?? (m.p ? [m.p[0], PHRASES[m.p[1]]] : []);
    const talker = who && others.get(who);
    if (talker && text) {
      talker.said = { text, at: performance.now() };
      onHear(talker.name, text);
    }
    onChange();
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
      next.onopen = () => next.send(JSON.stringify(["t", ticket, plain(hero)]));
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
    send(next) {
      pose = next;
      if (!later) flush();
    },
    say: (what) => void post([typeof what === "number" ? "p" : "m", what]),
    setHero(next) {
      if (next === hero) return;
      hero = next;
      post(["h", shown(next)]);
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
