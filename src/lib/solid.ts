/**
 * Где камере нельзя быть: клетки по 8 см, рядом с которыми есть стена, мебель, ветка или потолок. Карту строит из самих
 * моделей `npm run solid:build` → public/models/solid.bin. Створок, стульев, машин и людей в ней нет: они двигаются,
 * про них знает lib/walk.ts. Все размеры в метрах сцены.
 */
export type Grid = { x: number; y: number; z: number; nx: number; ny: number; nz: number; step: number; /** от каких моделей карта */ hash: string };
/** Ближе этого середина занятой клетки к поверхности: с запасом на углы кадра у самой камеры */
export const SKIN = 0.15;

let grid: Grid | null = null;
let bits = new Uint8Array(0);

/** Файл: строка JSON с размерами, перевод строки, сжатые клетки по биту */
export function readSolid(file: Uint8Array): { head: Grid; body: Uint8Array } {
  const end = file.indexOf(10);
  return { head: JSON.parse(new TextDecoder().decode(file.subarray(0, end))) as Grid, body: file.subarray(end + 1) };
}
export function setSolid(head: Grid | null, cells = new Uint8Array(0)) {
  grid = head && cells.length * 8 >= head.nx * head.ny * head.nz ? head : null;
  bits = cells;
}
/** Стоит ли здесь что-то неподвижное. Вне карты и пока она не загружена — нет */
export function solidAt(x: number, y: number, z: number): boolean {
  if (!grid) return false;
  const [i, j, k] = [Math.floor((x - grid.x) / grid.step), Math.floor((y - grid.y) / grid.step), Math.floor((z - grid.z) / grid.step)];
  if (i < 0 || j < 0 || k < 0 || i >= grid.nx || j >= grid.ny || k >= grid.nz) return false;
  const n = (k * grid.nx + i) * grid.ny + j;
  return (bits[n >> 3] & (1 << (n & 7))) !== 0;
}

/** Распаковать клетки: браузер делает это в стороне от кадров, старый телефон — сам */
export async function unpack(body: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof DecompressionStream === "undefined") return new Uint8Array((await import("three/examples/jsm/libs/fflate.module.js")).unzlibSync(body));
  const stream = new Blob([new Uint8Array(body)]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
