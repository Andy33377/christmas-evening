import map from "./city.json";

/**
 * Настоящие улицы и дома вокруг церкви (OpenStreetMap, scripts/city/build_city.py): Борисовка, Хомутяновка и всё между ними.
 * Оси — как у сцены. Одна карта и для картинки, и для стен при ходьбе.
 */
export type CityHouse = { x: number; z: number; w: number; d: number; a: number; floors: number };
export type CityRoad = { w: number; pts: [number, number][] };

export const CITY = {
  source: map.source,
  reach: map.reach,
  /** где свои модели двора и сада: домов карты там нет, и дорогу рисует модель */
  model: { x0: map.model[0], x1: map.model[1], z0: map.model[2], z1: map.model[3] },
};
export const HOUSES: CityHouse[] = map.houses.map(([x, z, w, d, a, floors]) => ({ x: x / 10, z: z / 10, w: w / 10, d: d / 10, a: a / 100, floors }));
export const ROADS: CityRoad[] = map.roads.map(([w, flat]) => {
  const p = flat as number[];
  return { w: (w as number) / 10, pts: Array.from({ length: p.length / 2 }, (_, i): [number, number] => [p[i * 2] / 10, p[i * 2 + 1] / 10]) };
});
