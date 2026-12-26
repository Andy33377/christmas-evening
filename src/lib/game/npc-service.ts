import { audit } from "@/lib/booking/common";
import { prisma } from "@/lib/db";
import { NPC_IDS, NPCS, type Npc } from "./npc";

/** Кто из людей играет персонажа. Человек узнаётся по username, который Telegram прислал с подписью */
const clean = (username: string) => username.trim().replace(/^@/, "").toLowerCase();

export async function npcOf(username?: string): Promise<Npc | null> {
  if (!username) return null;
  const row = await prisma.npcRole.findUnique({ where: { username: clean(username) } });
  return NPC_IDS.find((id) => id === row?.npc) ?? null;
}

export async function listNpcs() {
  const rows = await prisma.npcRole.findMany();
  const users = await prisma.user.findMany({ where: { OR: rows.map((r) => ({ username: { equals: r.username, mode: "insensitive" as const } })) }, select: { username: true, firstName: true, lastName: true } });
  return NPC_IDS.map((id) => {
    const username = rows.find((r) => r.npc === id)?.username ?? null;
    const user = username ? users.find((u) => u.username?.toLowerCase() === username) : undefined;
    return { id, name: NPCS[id].name, where: NPCS[id].where, username, /** имя в Telegram; null — приложение с таким username ещё не открывали */ person: user ? [user.firstName, user.lastName].filter(Boolean).join(" ") : null };
  });
}
export type AdminNpc = Awaited<ReturnType<typeof listNpcs>>[number];

/** Выдать персонажа человеку; username null — снова играет сам. Один человек — один персонаж: прежний освобождается */
export async function castNpc(adminId: number, npc: Npc, raw: string | null): Promise<void> {
  const username = raw && clean(raw);
  await prisma.$transaction(async (tx) => {
    await tx.npcRole.deleteMany({ where: { OR: [{ npc }, ...(username ? [{ username }] : [])] } });
    if (username) await tx.npcRole.create({ data: { npc, username } });
    await audit(tx, adminId, username ? "npc_cast" : "npc_released", { npc, ...(username && { username }) });
  });
}
