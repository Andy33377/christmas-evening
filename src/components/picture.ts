import * as THREE from "three";

let able: Promise<boolean> | null = null;
/** Старые браузеры (Safari до 17, Firefox до 98) не умеют перевернуть картинку при распаковке: проверяем на двух точках */
const flips = () =>
  (able ??= (async () => {
    const dots = new ImageData(1, 2);
    dots.data.set([255, 0, 0, 255, 0, 0, 255, 255]);
    const bitmap = await createImageBitmap(dots, { imageOrientation: "flipY", premultiplyAlpha: "none" });
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [1, 2];
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0);
    return ctx.getImageData(0, 0, 1, 1).data[2] > 200;
  })().catch(() => false));

/**
 * Картинка, распакованная заранее в отдельном потоке. Обычный TextureLoader распаковывает её в том кадре, где она впервые
 * попала в вид: на телефоне это рывок в сотни миллисекунд посреди поворота. upright — координаты в модели считаются сверху.
 */
export async function loadPicture(url: string, upright = false): Promise<THREE.Texture> {
  if (typeof createImageBitmap === "function" && (await flips())) {
    const image = await new THREE.ImageBitmapLoader().setOptions({ imageOrientation: upright ? "from-image" : "flipY", premultiplyAlpha: "none" }).loadAsync(url);
    const t = new THREE.Texture(image as unknown as HTMLImageElement);
    t.flipY = false; // уже перевёрнута при распаковке
    t.needsUpdate = true;
    return t;
  }
  const t = await new THREE.TextureLoader().loadAsync(url);
  if (upright) t.flipY = false;
  return t;
}
