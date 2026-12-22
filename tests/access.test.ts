import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { grantAccess, listAccess, resolveRole, revokeAccess } from "@/lib/access";
import { prisma } from "@/lib/db";
import { getStats } from "@/lib/stats";
import { grantSchema } from "@/lib/validation";
import { ADMIN_ID, resetDb } from "./helpers/db";

beforeEach(async () => {
  await resetDb();
  await prisma.admin.create({ data: { telegramId: BigInt(ADMIN_ID), role: "SUPERADMIN" } });
});
afterAll(() => prisma.$disconnect());

describe("доступ по username", () => {
  it("закрепляется за аккаунтом при первом входе, чужой с тем же username потом не войдёт", async () => {
    await grantAccess(ADMIN_ID, ["@Test_Viewer"], "VIEWER");
    expect(await resolveRole({ id: 50, username: "someone_else" })).toBeNull();
    expect(await resolveRole({ id: 50 })).toBeNull();
    expect(await resolveRole({ id: 51, username: "test_viewer" })).toBe("VIEWER");
    expect(await resolveRole({ id: 52, username: "test_viewer" })).toBeNull();
    expect(await resolveRole({ id: 51, username: "renamed" })).toBe("VIEWER");
    expect((await listAccess()).invites).toEqual([]);
  });

  it("одновременные запросы первого входа не ломают друг друга", async () => {
    await grantAccess(ADMIN_ID, ["test_admin"], "ADMIN");
    const roles = await Promise.all(Array.from({ length: 6 }, () => resolveRole({ id: 60, username: "test_admin" })));
    expect(roles).toEqual(Array(6).fill("ADMIN"));
    expect(await prisma.admin.count({ where: { telegramId: BigInt(60) } })).toBe(1);
  });

  it("повторная выдача меняет роль, но главного не понижает и не удаляет", async () => {
    await grantAccess(ADMIN_ID, ["test_admin"], "ADMIN");
    await resolveRole({ id: 61, username: "test_admin" });
    await grantAccess(ADMIN_ID, ["test_admin", "boss_name"], "VIEWER");
    expect(await resolveRole({ id: 61, username: "test_admin" })).toBe("VIEWER");
    expect(await resolveRole({ id: ADMIN_ID, username: "boss_name" })).toBe("SUPERADMIN");
    expect(await revokeAccess(ADMIN_ID, { id: String(ADMIN_ID) })).toBe(false);
    expect(await revokeAccess(ADMIN_ID, { id: "61" })).toBe(true);
    expect(await resolveRole({ id: 61, username: "test_admin" })).toBeNull();
  });

  it("главного нельзя выдать по username, мусор не принимается", () => {
    expect(grantSchema.safeParse({ usernames: ["test_admin"], role: "SUPERADMIN" }).success).toBe(false);
    expect(grantSchema.safeParse({ usernames: ["https://x"], role: "ADMIN" }).success).toBe(false);
  });

  it("в общих показателях только числа, без имён и контактов", async () => {
    await prisma.participant.create({ data: { fullName: "Секретное Имя", username: "secret_nick", phone: "00000000", registration: "CONFIRMED", game: "PARTICIPATING" } });
    const stats = await getStats();
    expect(stats.guests).toMatchObject({ total: 1, confirmed: 1, pending: 0 });
    expect(JSON.stringify(stats)).not.toMatch(/Секретное|secret_nick|00000000/);
  });
});
