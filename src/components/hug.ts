import * as THREE from "three";

/** Объятие длится столько, мс: подойти, обнять, отпустить */
export const HUG_MS = 3400;
/** Насколько близко встают, м: расстояние между людьми и сдвиг каждого влево, чтобы головы разошлись */
export const HUG_GAP = 0.36;
export const HUG_SIDE = 0.075;

/** Насколько сомкнуты руки спустя since мс */
export const hugAt = (since: number) => (since < 0 || since > HUG_MS ? 0 : THREE.MathUtils.smoothstep(since, 350, 1100) * (1 - THREE.MathUtils.smoothstep(since, 2600, 3200)));

/** Рукопожатие: сошлись, пожали руки, хлопнули друг друга по плечу, разошлись */
export const SHAKE_MS = 3300;
/** С какого расстояния к человеку подходят, м, и на каком жмут руку */
export const SHAKE_REACH = 2.6;
export const SHAKE_GAP = 0.8;
const { smoothstep } = THREE.MathUtils;
/** k — насколько протянута рука, y — ход ладоней вверх-вниз, м, pat — левая рука на плече друга, lean — подались друг к другу */
export function shakeAt(since: number) {
  if (since < 0 || since > SHAKE_MS) return { k: 0, y: 0, pat: 0, lean: 0 };
  const k = smoothstep(since, 380, 900) * (1 - smoothstep(since, 2750, 3200));
  const hard = smoothstep(since, 850, 1000) * (1 - smoothstep(since, 1650, 2000));
  const pat = smoothstep(since, 1250, 1650) * (1 - smoothstep(since, 2350, 2800));
  // ладонь дважды хлопает по плечу
  const tap = Math.max(0, Math.sin(((since - 1650) / 320) * Math.PI * 2)) * (since > 1650 && since < 2290 ? 0.16 : 0);
  return { k, y: Math.sin(((since - 850) / 270) * Math.PI * 2) * 0.045 * hard, pat: pat * (1 - tap), lean: Math.max(k * 0.45, pat) };
}
