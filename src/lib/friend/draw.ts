import { randomInt } from "node:crypto";

export type Pair = { giverId: number; receiverId: number };

function shuffle<T>(items: readonly T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1); // криптографически стойкий генератор
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const key = (g: number, r: number) => `${g}>${r}`;

/**
 * Жеребьёвка: каждый дарит одному и получает от одного, никто не дарит себе, запреты соблюдены.
 * Сначала — равновероятные перестановки с отбраковкой; если запретов много — случайное
 * паросочетание (алгоритм Куна), которое находит решение всегда, когда оно существует.
 * null — разбить на пары невозможно.
 */
export function draw(ids: readonly number[], forbidden: readonly Pair[] = []): Pair[] | null {
  if (ids.length < 2 || new Set(ids).size !== ids.length) return null;
  const banned = new Set(forbidden.map((p) => key(p.giverId, p.receiverId)));
  const allowed = (g: number, r: number) => g !== r && !banned.has(key(g, r));

  for (let attempt = 0; attempt < 300; attempt++) {
    const receivers = shuffle(ids);
    if (ids.every((g, i) => allowed(g, receivers[i]))) return ids.map((g, i) => ({ giverId: g, receiverId: receivers[i] }));
  }

  const giverOf = new Map<number, number>();
  const options = new Map(ids.map((g) => [g, shuffle(ids.filter((r) => allowed(g, r)))]));
  const tryAssign = (g: number, seen: Set<number>): boolean => {
    for (const r of options.get(g)!) {
      if (seen.has(r)) continue;
      seen.add(r);
      const current = giverOf.get(r);
      if (current === undefined || tryAssign(current, seen)) {
        giverOf.set(r, g);
        return true;
      }
    }
    return false;
  };
  for (const g of shuffle(ids)) if (!tryAssign(g, new Set())) return null;
  return [...giverOf].map(([receiverId, giverId]) => ({ giverId, receiverId }));
}

/** Независимая проверка результата перед записью и перед публикацией. */
export function isValidDraw(ids: readonly number[], pairs: readonly Pair[], forbidden: readonly Pair[] = []): boolean {
  const set = new Set(ids);
  const banned = new Set(forbidden.map((p) => key(p.giverId, p.receiverId)));
  return (
    pairs.length === ids.length &&
    new Set(pairs.map((p) => p.giverId)).size === ids.length &&
    new Set(pairs.map((p) => p.receiverId)).size === ids.length &&
    pairs.every((p) => set.has(p.giverId) && set.has(p.receiverId) && p.giverId !== p.receiverId && !banned.has(key(p.giverId, p.receiverId)))
  );
}

export { shuffle };
