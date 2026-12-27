import type { Online } from "@/lib/online/client";
import { pack, unpack, type News } from "@/lib/online/protocol";
import { Track } from "@/lib/online/track";
import { chairNumber, doorFlags, MUSIC, packChair, PARTY, roomFlags, SLIDE, unpackChair, type Flag } from "@/lib/online/world";
import { CAMERA_FLAG } from "@/lib/game/camera";
import { astray, away, heldChair, letGo, LIFT, LOOSE, movedHere, putChair, type Loose } from "@/lib/walk";
import { hallMusic, leaveHallMusic } from "./app/music";
import type { HallThings } from "./hall-things";
import { SHARED } from "@/lib/game/npc";
import type { Janitor } from "./janitor";
import type { Others } from "./others";
import { roomLights } from "./room-light";

/**
 * Одна церковь на всех: двери, стулья, свет комнат, слайды и дядя Коля. Что человек изменил здесь, видно по самим вещам — отправляем
 * только разницу; чужие перемены ставим на место и плавно доводим. Нет связи — всё живёт на этом телефоне, как раньше.
 */
const SEND_MS = 80;
const NPC_MS = 95;
/** Дядя Коля стоит — всё равно пишем: по тишине сервер решит, что телефон заснул, и передаст его другому */
const NPC_IDLE_MS = 2000;
const AT_ONCE = 20;
/** Стул дальше этого не едет, а сразу оказывается на месте, м */
const FAR = 1.5;

export type Shared = {
  onWorld(news: News, fresh: boolean): void;
  /** раз в кадр; true — что-то ещё едет */
  step(online: Online | null, now: number, ms: number): boolean;
  clear(): void;
};

export function createShared({ things, others, locals, onDoor, onMoved, onTaken, onRush, onCameras }: { things: HallThings; others: Others; locals: Janitor[]; /** дверь открыл кто-то другой */ onDoor: (at: { x: number; y: number; z: number }, key: string) => void; /** вещи сдвинули не здесь: человека могло задеть */ onMoved: () => void; /** стул, который человек взял, уже несёт другой */ onTaken: () => void; /** бубенцы командой: номер, значение и кто это сделал */ onRush: (key: number, value: number | null, who: number) => void; /** у кого камеры студии; fresh — всё заново после соединения */ onCameras: (rows: [key: number, value: number | null][], fresh: boolean) => void }): Shared {
  const flags = new Map<number, Flag>(
    [
      ...doorFlags,
      ...roomFlags(roomLights),
      { key: SLIDE, read: () => things.slide(), write: (v: number) => things.slide(v) },
      { key: PARTY, read: () => things.party(), write: (v: number) => things.party(v) },
      { key: MUSIC, read: () => hallMusic(), write: (v: number) => void hallMusic(v) },
    ].map((f) => [f.key, f]),
  );
  const usual = new Map([...flags.values()].map((f) => [f.key, f.read()]));
  /** что об этом знает сервер */
  const known = new Map(usual);
  const going = new Map<Loose, { x: number; z: number; yaw: number; y: number }>();
  let online: Online | null = null;
  let joined = false;
  let able = false;
  let mine: Loose | null = null;
  let kolyas: Loose | null = null;
  let sentAt = -Infinity;
  let npcAt = -Infinity;
  let npcKey = "";
  let tracks = [new Track(), new Track()];
  let host = 0;

  const write = (key: number, value: number | null, fresh = false) => {
    const f = flags.get(key);
    if (!f) return;
    const v = value ?? usual.get(key)!;
    known.set(key, v);
    if (f.read() === v || (f.door && f.read() !== 1 && v !== 1)) return;
    f.write(v);
    if (f.door && !fresh) {
      if (v === 1) onDoor({ ...f.door.at, y: f.door.y + 1 }, f.door.key);
      onMoved();
    }
  };
  const free = (c: Loose) => {
    away.delete(c);
    for (const [who, chair] of others.loads) if (chair === c) others.loads.delete(who);
  };
  const place = ([who, i, ...at]: number[], fresh: boolean) => {
    const c = LOOSE[i];
    if (!c || c === heldChair() || (!fresh && who === online?.me)) return;
    if (c !== kolyas) free(c);
    const to = unpackChair(c, at);
    if (fresh || Math.hypot(to.x - c.x, to.z - c.z) > FAR) {
      going.delete(c);
      putChair(c, to, true);
      if (!fresh) onMoved();
    } else going.set(c, to);
  };
  const lift = (who: number, i: number) => {
    const c = LOOSE[i];
    if (!c || who === online?.me || (who === 0 && host === online?.me)) return;
    if (c === heldChair()) {
      letGo();
      mine = null;
      onTaken();
    }
    if (c === kolyas) locals[0]?.drop();
    going.delete(c);
    free(c);
    away.add(c);
    others.loads.set(who, c);
  };
  /** стулья, которые несли, встают туда, где их застал обрыв связи */
  const settle = () => {
    for (const c of away) if (c !== kolyas) putChair(c, { y: c.y - LIFT }, true);
    away.clear();
    others.loads.clear();
    going.clear();
  };

  return {
    onWorld(m, fresh) {
      if (fresh) {
        settle();
        joined = true;
        able = false;
        mine = kolyas = null;
        npcKey = "";
        tracks = [new Track(), new Track()];
        const blank = !m.f?.length && !m.c?.length && !m.k?.length && !online?.others.size;
        if (blank) {
          // сервер ничего не помнит, а человек один: пусть всё останется как у него
          for (const [key, v] of usual) known.set(key, v);
          for (const c of LOOSE) if (astray(c)) movedHere.add(c);
        } else {
          const has = new Map(m.f?.map(([, key, v]) => [key, v]));
          for (const key of flags.keys()) write(key, has.get(key) ?? null, true);
          const moved = new Set(m.c?.map(([, i]) => i));
          for (const c of LOOSE) if (!moved.has(chairNumber(c)) && astray(c)) putChair(c, c.home, true);
          movedHere.clear();
          onMoved();
        }
        onCameras((m.f ?? []).map(([, key, v]) => [key, v]), true);
        // своя музыка становится музыкой зала
        hallMusic(flags.get(MUSIC)!.read());
      } else
        m.f?.forEach(([who, key, v]) => {
          if (flags.has(key)) write(key, v);
          else if (key >= CAMERA_FLAG) onCameras([[key, v]], false);
          else onRush(key, v, who);
        });
      if (m.host !== undefined && m.host !== host) {
        host = m.host;
        tracks = [new Track(), new Track()];
      }
      m.c?.forEach((row) => place(row, fresh));
      m.k?.forEach(([who, i]) => lift(who, i));
      m.n?.forEach((row, i) => {
        const { at, pose } = unpack(row);
        tracks[i]?.push(at, pose, performance.now());
      });
      if (m.q) locals[m.q[0]]?.wait(m.q[1]);
    },
    step(now_, now, ms) {
      online = now_;
      // стул в руках у дяди Коли не взять и не задеть
      const load = locals[0]?.load() ?? null;
      const lifted = load !== kolyas;
      if (lifted) {
        if (kolyas) away.delete(kolyas);
        if (load) away.add(load);
        kolyas = load;
      }
      if (!online?.shared) {
        movedHere.clear();
        if (joined) {
          settle();
          joined = false;
          host = 0;
          locals.forEach((who) => who.follow(null));
        }
        return false;
      }
      const link = online;
      let sent = false;
      if (!able && locals.length >= SHARED) {
        able = true;
        link.able();
      }
      const leads = host === link.me;
      locals.slice(0, SHARED).forEach((who, i) => who.follow(host && !leads ? { pose: (t) => tracks[i].at(t), call: (secs) => link.call(i, secs), load: () => (i ? null : (others.loads.get(0) ?? null)) } : null));

      for (const [key, f] of flags) {
        const v = f.read();
        if (v === known.get(key) || (f.door && v !== 1 && known.get(key) !== 1)) continue;
        known.set(key, v);
        link.flag(key, v);
        sent = true;
      }
      const held = heldChair();
      if (held !== mine) {
        mine = held;
        if (held) {
          going.delete(held);
          link.grab(chairNumber(held));
        }
      }
      if (lifted && load && leads) {
        going.delete(load);
        link.grab(chairNumber(load), true);
      }
      if (movedHere.size && now - sentAt >= SEND_MS) {
        sentAt = now;
        sent = true;
        const rows = [...movedHere].slice(0, AT_ONCE);
        for (const c of rows) {
          movedHere.delete(c);
          going.delete(c);
        }
        link.chairs(rows.filter((c) => c !== held && c !== load).map(packChair));
      }
      if (leads && link.others.size && now - npcAt >= NPC_MS) {
        const poses = locals.slice(0, SHARED).map((who) => who.pose());
        if (poses.length === SHARED && poses.every((p) => p !== null)) {
          const rows = poses.map((p) => pack(now, p!));
          const key = rows.map((r) => r.slice(1).join()).join("|");
          if (key !== npcKey || now - npcAt >= NPC_IDLE_MS) {
            [npcKey, npcAt] = [key, now];
            link.npcs(rows);
          }
        }
      }
      const k = 1 - Math.exp(-ms / 70);
      for (const [c, to] of going) {
        const left = Math.hypot(to.x - c.x, to.z - c.z, to.y - c.y);
        const round = Math.atan2(Math.sin(to.yaw - c.yaw), Math.cos(to.yaw - c.yaw));
        if (left < 0.004 && Math.abs(round) < 0.01) {
          putChair(c, to, true);
          going.delete(c);
          onMoved();
        } else putChair(c, { x: c.x + (to.x - c.x) * k, z: c.z + (to.z - c.z) * k, y: c.y + (to.y - c.y) * k, yaw: c.yaw + round * k }, true);
      }
      return sent || going.size > 0 || movedHere.size > 0;
    },
    clear() {
      leaveHallMusic();
      going.clear();
      others.loads.clear();
      joined = able = false;
      mine = kolyas = null;
      host = 0;
      online = null;
      for (const [key, v] of usual) known.set(key, v);
      locals.forEach((who) => who.follow(null));
    },
  };
}
