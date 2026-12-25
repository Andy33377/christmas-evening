import { describe, expect, it } from "vitest";
import { figureFor, seatFigures } from "@/lib/figure";

describe("фигурка на месте по имени", () => {
  it.each([
    ["Иван Петров", "man"], ["Анна Мельник", "woman"], ["Мельник Анна", "woman"], ["Никита Сорока", "man"], ["Илья Глова", "man"], ["Любовь Кац", "woman"],
    ["Артём", "man"], ["Алёна", "woman"], ["Саша Петрова", "woman"], ["Саша Петров", "man"], ["Мелания Кац", "woman"], ["Ion Rusu", "man"], ["Maria Rusu", "woman"], ["Валентин", "man"], ["Петрова", "woman"],
    ["Саша", "any"], ["Семья Петровых", "any"], ["Петровых", "any"], ["Команда", "any"], ["Иван и Анна", "any"], ["", "any"], [undefined, "any"],
  ] as const)("%s → %s", (name, who) => expect(figureFor(name)).toBe(who));

  it("сидит занявший место и тот, для кого резерв; резерв без подписи и свободное место пустые", () => {
    expect(seatFigures([{ id: "1", status: "taken", name: "Анна Кац" }, { id: "2", status: "taken" }, { id: "3", status: "reserved", reservedFor: "Иван" }, { id: "4", status: "reserved", note: "Ольга" }, { id: "5", status: "reserved" }, { id: "6", status: "free" }])).toEqual({ 1: "woman", 2: "any", 3: "man", 4: "woman" });
  });
});
