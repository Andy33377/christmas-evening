import { beforeEach, describe, expect, it } from "vitest";
import { readTicket } from "../server/online/relay.mjs";
import { prisma } from "@/lib/db";
import { badge, NPC_IDS, NPCS, readBadge } from "@/lib/game/npc";
import { castNpc, listNpcs, npcOf } from "@/lib/game/npc-service";
import { cleanNick, nickFits } from "@/lib/game/rules";
import { gameState } from "@/lib/game/service";
import { createTicket } from "@/lib/online/ticket";
import { npcSchema } from "@/lib/validation";
import { resetDb } from "./helpers/db";

describe("роль в пропуске", () => {
  it("доезжает через сервер прогулки у любого персонажа, даже с самым длинным ником", () => {
    const nick = "Ф".repeat(20);
    for (const npc of NPC_IDS) {
      const pass = readTicket(createTicket({ id: 1, name: badge(npc, nick), sees: true }, "s"), "s");
      expect(readBadge(pass!.name)).toEqual({ npc, nick });
    }
  });
  it("ником персонажем не назваться", () => {
    for (const nick of ["Эдик", "Эдик Боря", cleanNick(badge("edik", "Боря"))]) expect(readBadge(nick)).toEqual({ npc: null, nick });
    expect(nickFits(badge("edik", "Боря"))).toBe(false);
    expect(new Set(NPC_IDS.map((id) => NPCS[id].name)).size).toBe(NPC_IDS.length);
  });
});

describe("кто играет персонажа", () => {
  beforeEach(() => resetDb());

  it("выдаётся по username без учёта регистра и @, забирается, пишется в журнал", async () => {
    await castNpc(9, "edik", "@Some_Person");
    expect([await npcOf("some_person"), await npcOf("SOME_person"), await npcOf("other"), await npcOf()]).toEqual(["edik", "edik", null, null]);
    expect((await gameState(1, "", undefined, "Some_Person")).npc).toBe("edik");
    expect((await gameState(1)).npc).toBeNull();
    await castNpc(9, "edik", null);
    expect(await npcOf("some_person")).toBeNull();
    expect((await prisma.auditLog.findMany({ orderBy: { id: "asc" } })).map((a) => a.action)).toEqual(["npc_cast", "npc_released"]);
  });
  it("один человек — один персонаж, и один персонаж — один человек", async () => {
    await castNpc(9, "edik", "person_one");
    await castNpc(9, "k", "person_one");
    await castNpc(9, "k", "person_two");
    expect((await listNpcs()).filter((n) => n.username)).toMatchObject([{ id: "k", username: "person_two", person: null }]);
  });
  it("виден настоящий владелец username, чтобы заметить опечатку", async () => {
    await prisma.user.create({ data: { telegramId: 5n, firstName: "Пётр", lastName: "Тестов", username: "Petr_Test" } });
    await castNpc(9, "ded", "petr_test");
    expect((await listNpcs()).find((n) => n.id === "ded")?.person).toBe("Пётр Тестов");
  });
  it("лишнее не проходит", () => {
    for (const bad of [{ npc: "boss", username: "person" }, { npc: "k", username: "имя" }, { npc: "k", username: "" }, { npc: "k" }]) expect(npcSchema.safeParse(bad).success).toBe(false);
    expect(npcSchema.safeParse({ npc: "k", username: null }).success).toBe(true);
  });
});
