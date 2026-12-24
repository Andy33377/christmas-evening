import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (name: string) => readFileSync(`server/online/${name}`, "utf8");
const copied = [...read("Dockerfile").matchAll(/^COPY (.+) \S+$/gm)].flatMap((m) => m[1].split(" "));

// Сервер собирают на чужой машине: забытый файл виден только там, поэтому проверяем список здесь
describe("образ сервера прогулки", () => {
  it("Docker видит каждый файл, который копирует", () => {
    const lines = read(".dockerignore").split("\n").map((l) => l.trim());
    expect(lines[0]).toBe("**");
    expect(copied.filter((name) => !lines.includes(`!${name}`))).toEqual([]);
  });

  it("в образ попадает всё, что подключает программа", () => {
    const own = copied.filter((name) => name.endsWith(".mjs"));
    expect(own).toContain("relay.mjs");
    const imports = own.flatMap((name) => [...read(name).matchAll(/(?:from|import) "\.\/([^"]+)"/g)].map((m) => m[1]));
    expect(imports.filter((name) => !own.includes(name))).toEqual([]);
  });
});
