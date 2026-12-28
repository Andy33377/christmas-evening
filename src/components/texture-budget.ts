import * as THREE from "three";
import { isHd } from "./quality";

/**
 * Память видеокарты на телефоне. Текстура хранится без сжатия: 2048×1024 — это 8 МБ, 2048×2048 — 16 МБ (плюс треть на мипмапы).
 * Шесть гостей, шесть гуляющих и комнаты по 2048 вместе уходят за 200 МБ, и Telegram на телефоне начинает тормозить или
 * перезагружать страницу. Издалека разница между 2048 и 1024 не видна, поэтому на телефоне большие картинки уменьшаем
 * до загрузки на видеокарту. На компьютере оставляем как есть.
 */
let cached: number | null = null;
export function textureLimit(): number {
  if (cached !== null) return cached;
  if (typeof window === "undefined") return (cached = 4096);
  const touch = navigator.maxTouchPoints > 0 || matchMedia("(pointer: coarse)").matches;
  const small = Math.min(screen.width, screen.height) < 900;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  // «Графика HD»: человек сам попросил полные картинки
  if (isHd()) return (cached = 2048);
  return (cached = touch && small ? 1024 : memory !== undefined && memory <= 4 ? 1024 : 2048);
}

type Img = { width: number; height: number } & CanvasImageSource;
const done = new WeakSet<THREE.Texture>();

/** Уменьшить одну текстуру, если она больше предела. Картинку перерисовываем в холст: он, в отличие от ImageBitmap, слушается flipY. */
export function fitTexture(tex: THREE.Texture, max = textureLimit()): THREE.Texture {
  if (done.has(tex)) return tex;
  done.add(tex);
  const img = tex.image as Img | undefined;
  if (!img?.width || !img.height || Math.max(img.width, img.height) <= max) return tex;
  const k = max / Math.max(img.width, img.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * k));
  canvas.height = Math.max(1, Math.round(img.height * k));
  const ctx = canvas.getContext("2d");
  if (!ctx) return tex;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  (img as Partial<ImageBitmap>).close?.();
  tex.image = canvas;
  tex.needsUpdate = true;
  return tex;
}

const SLOTS = ["map", "emissiveMap", "lightMap", "aoMap", "normalMap", "roughnessMap", "metalnessMap", "alphaMap", "bumpMap"] as const;

/** Все текстуры в загруженной модели — до того, как она впервые попадёт на экран. */
export function fitTextures<T extends THREE.Object3D>(root: T, max = textureLimit()): T {
  root.traverse((o) => {
    const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) {
      const rec = m as unknown as Record<string, THREE.Texture | null | undefined>;
      for (const slot of SLOTS) if (rec[slot]?.isTexture) fitTexture(rec[slot]!, max);
    }
  });
  return root;
}
