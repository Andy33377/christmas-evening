import * as THREE from "three";

/** Объятие длится столько, мс: подойти, обнять, отпустить */
export const HUG_MS = 3400;
/** Насколько близко встают, м: расстояние между людьми и сдвиг каждого влево, чтобы головы разошлись */
export const HUG_GAP = 0.36;
export const HUG_SIDE = 0.075;

/** Насколько сомкнуты руки спустя since мс */
export const hugAt = (since: number) => (since < 0 || since > HUG_MS ? 0 : THREE.MathUtils.smoothstep(since, 350, 1100) * (1 - THREE.MathUtils.smoothstep(since, 2600, 3200)));
