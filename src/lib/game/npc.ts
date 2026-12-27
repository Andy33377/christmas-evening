import type { Hero } from "../heroes";

/** Персонажи зала. k — дядя Коля, j — брат Анатолий, s — брат Александр; Эдик в студии, остальные живут на улице */
export const NPC_IDS = ["edik", "k", "j", "s", "passer", "ded", "neighbour"] as const;
export type Npc = (typeof NPC_IDS)[number];
/** Кого рисовать: обычный персонаж или роль, которую человеку выдал организатор */
export type Look = Hero | Npc;

/** base — кем человек выглядит для старых телефонов и сервера прогулки, который ролей не знает */
export const NPCS: Record<Npc, { name: string; where: string; base: "a" | "f" }> = {
  edik: { name: "Эдик", where: "студия внизу", base: "a" },
  k: { name: "Дядя Коля", where: "убирает в зале", base: "a" },
  j: { name: "Брат Анатолий", where: "гуляет по церкви", base: "a" },
  s: { name: "Брат Александр", where: "встречает людей в зале", base: "a" },
  passer: { name: "Прохожий", where: "улица слева от ворот", base: "a" },
  ded: { name: "Дедушка Иван", where: "улица у ворот", base: "a" },
  neighbour: { name: "Соседка Вера", where: "улица у ворот", base: "f" },
};
export const isNpcId = (v: unknown): v is Npc => NPC_IDS.includes(v as Npc);

/**
 * Роль едет к остальным в имени из подписанного пропуска, поэтому сервер прогулки обновлять не нужно. Невидимый знак
 * в ник попасть не может (cleanNick его вырезает), так что назваться персонажем самому нельзя.
 */
const MARK = "\u2063";
export const badge = (npc: Npc, nick: string) => `${NPCS[npc].name}${MARK} ${nick}`;
export function readBadge(name: string): { npc: Npc | null; nick: string } {
  const [title, nick] = name.split(`${MARK} `);
  const npc = nick === undefined ? undefined : NPC_IDS.find((id) => NPCS[id].name === title);
  return npc ? { npc, nick } : { npc: null, nick: name };
}

/**
 * Жители церкви. На общей прогулке первых двоих ведёт один телефон (сервер прогулки знает ровно двоих), брат Александр
 * у каждого свой: места в сообщениях для него нет, а обновлять сервер ради него незачем.
 */
export const LOCALS = ["k", "j", "s"] as const;
export type LocalId = (typeof LOCALS)[number];
export const isLocal = (id: string): id is LocalId => (LOCALS as readonly string[]).includes(id);
/** Сколько из них общие */
export const SHARED = 2;
