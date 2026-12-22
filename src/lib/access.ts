import { prisma } from "@/lib/db";
import type { AdminRole } from "@/generated/prisma/enums";

/**
 * Права администраторов. Выдаются по @username, а при первом входе привязываются к Telegram ID:
 * username приходит от Telegram с проверенной подписью. Дальше смена username ни на что не влияет.
 */
export type GrantRole = Exclude<AdminRole, "SUPERADMIN">;
export type Access = { username: string; role: GrantRole };

const clean = (username: string) => username.replace(/^@/, "").toLowerCase();

/** Роль человека. Если ему выдали доступ по username — закрепляет его за аккаунтом. */
export async function resolveRole(user: { id: number; username?: string }): Promise<AdminRole | null> {
  const telegramId = BigInt(user.id);
  const username = user.username ? clean(user.username) : null;
  const [admin, invite] = await Promise.all([
    prisma.admin.findUnique({ where: { telegramId } }),
    username ? prisma.adminInvite.findUnique({ where: { username } }) : null,
  ]);
  if (!username || !invite) return admin?.role ?? null;
  return prisma.$transaction(async (tx) => {
    const used = await tx.adminInvite.deleteMany({ where: { username } });
    // параллельный запрос уже закрепил доступ; главного администратора выдача не понижает
    if (!used.count || admin?.role === "SUPERADMIN") return (await tx.admin.findUnique({ where: { telegramId } }))?.role ?? null;
    const { role } = await tx.admin.upsert({ where: { telegramId }, create: { telegramId, username, role: invite.role }, update: { username, role: invite.role } });
    await tx.auditLog.create({ data: { adminTelegramId: telegramId, action: "access_claimed", details: { role } } });
    return role;
  });
}

export async function listAccess() {
  const [admins, invites] = await Promise.all([prisma.admin.findMany({ orderBy: { createdAt: "asc" } }), prisma.adminInvite.findMany({ orderBy: { createdAt: "asc" } })]);
  return {
    admins: admins.map((a) => ({ id: a.telegramId.toString(), username: a.username, role: a.role })),
    invites: invites.map((i) => ({ username: i.username, role: i.role })),
  };
}
export type AccessState = Awaited<ReturnType<typeof listAccess>>;

export async function grantAccess(adminId: number, usernames: string[], role: GrantRole): Promise<number> {
  const names = [...new Set(usernames.map(clean))];
  await prisma.$transaction(async (tx) => {
    for (const username of names) await tx.adminInvite.upsert({ where: { username }, create: { username, role }, update: { role } });
    await tx.auditLog.create({ data: { adminTelegramId: BigInt(adminId), action: "access_granted", details: { usernames: names, role } } });
  });
  return names.length;
}

/** Убрать доступ. Главного администратора здесь убрать нельзя. */
export async function revokeAccess(adminId: number, who: { username: string } | { id: string }): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } =
      "id" in who
        ? await tx.admin.deleteMany({ where: { telegramId: BigInt(who.id), role: { not: "SUPERADMIN" } } })
        : await tx.adminInvite.deleteMany({ where: { username: clean(who.username) } });
    if (count) await tx.auditLog.create({ data: { adminTelegramId: BigInt(adminId), action: "access_revoked", details: who } });
    return count > 0;
  });
}
