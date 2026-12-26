import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";

/** Сколько подряд можно готовить материалы, не отдавая кадр, мс */
const SLICE_MS = 5;
const PATIENCE_MS = 3000;
/** Следующий кадр; в свёрнутой вкладке кадров нет, поэтому ждём недолго */
const frame = () =>
  new Promise<void>((done) => {
    const t = setTimeout(done, 60);
    requestAnimationFrame(() => {
      clearTimeout(t);
      done();
    });
  });

type Inside = { currentProgram?: { isReady(): boolean }; uniforms?: Record<string, { value: unknown }>; __version?: number };

/** Все картинки материала: и обычные, и те, что вписаны в его шейдер */
export function texturesOf(m: THREE.Material, uniforms: Inside["uniforms"] = {}): THREE.Texture[] {
  const all = [...Object.values(m), ...Object.values(uniforms).map((u) => u?.value)];
  return [...new Set(all.filter((v): v is THREE.Texture => v instanceof THREE.Texture && !(v as THREE.Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture && !!v.image))];
}

/**
 * Готовит предмет к показу понемногу, по кусочку за кадр: шейдеры, потом картинки. Тогда его появление не подвешивает прогулку.
 * В конце каждая часть один раз рисуется в точку: только тогда видеокарта по-настоящему её получает. Без этого комната,
 * которая впервые попала в вид при повороте, останавливает картинку.
 * mirrored — предмет ещё и отражается в полах: для снимка отражения видеокарте нужны отдельные шейдеры.
 * draw — выполнить рисование перед самым кадром, который тут же закрасит холст заново.
 */
export async function warmUp(renderer: THREE.WebGLRenderer, root: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene, draw: (job: () => void) => Promise<void>, mirrored = false): Promise<void> {
  const until = performance.now() + PATIENCE_MS;
  const inside = (o: object) => renderer.properties.get(o) as Inside;
  const spare = mirrored ? new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }) : null;
  const pieces: THREE.Object3D[] = [];
  root.traverse((o) => void ((o as THREE.Mesh).material && pieces.push(o)));
  const materials = new Set<THREE.Material>();
  let began = performance.now();
  for (const o of pieces) {
    // compile обходит и детей, а они в списке сами по себе
    const kids = o.children;
    o.children = [];
    try {
      if (spare) {
        const was = renderer.getRenderTarget();
        renderer.setRenderTarget(spare);
        renderer.compile(o, camera, scene);
        renderer.setRenderTarget(was);
      }
      renderer.compile(o, camera, scene).forEach((m) => materials.add(m));
    } finally {
      o.children = kids;
    }
    if (performance.now() - began < SLICE_MS) continue;
    await frame();
    began = performance.now();
  }
  while (performance.now() < until && [...materials].some((m) => inside(m).currentProgram?.isReady() === false)) await frame();
  for (const t of new Set([...materials].flatMap((m) => texturesOf(m, inside(m).uniforms)))) {
    if (inside(t).__version === t.version) continue;
    renderer.initTexture(t);
    await frame();
  }
  // клетки одной разрезанной сетки (dice) делят вершины: видеокарта получает их одним разом
  const batches = new Map<object, THREE.Object3D[]>();
  for (const o of pieces) {
    if (o instanceof Reflector) continue;
    const shared = (o as THREE.Mesh).geometry?.attributes?.position ?? o;
    batches.set(shared, [...(batches.get(shared) ?? []), o]);
  }
  for (const batch of batches.values()) await draw(() => dot(renderer, root, batch, camera, scene, spare));
  spare?.dispose();
}

/** Нарисовать части предмета в одну точку холста (и снимка отражения); всё остальное на это время спрятано */
function dot(renderer: THREE.WebGLRenderer, root: THREE.Object3D, batch: THREE.Object3D[], camera: THREE.Camera, scene: THREE.Scene, spare: THREE.WebGLRenderTarget | null) {
  const parent = root.parent;
  const was = new Map<THREE.Object3D, boolean>();
  const show = (o: THREE.Object3D, yes: boolean) => {
    if (!was.has(o)) was.set(o, o.visible);
    o.visible = yes;
  };
  for (const o of scene.children) if (!(o as THREE.Light).isLight) show(o, false);
  root.traverse((o) => show(o, false));
  for (const piece of batch) for (let o: THREE.Object3D | null = piece; o; o = o === root ? null : o.parent) show(o, true);
  if (!parent) scene.add(root);
  const culled = batch.map((o) => o.frustumCulled);
  const [shadows, target] = [renderer.shadowMap.needsUpdate, renderer.getRenderTarget()];
  for (const o of batch) o.frustumCulled = false;
  renderer.shadowMap.needsUpdate = false;
  renderer.setScissorTest(true);
  renderer.setScissor(0, 0, 1, 1);
  try {
    if (spare) {
      renderer.setRenderTarget(spare);
      renderer.render(scene, camera);
      renderer.setRenderTarget(target);
    }
    renderer.render(scene, camera);
  } finally {
    renderer.setRenderTarget(target);
    renderer.setScissorTest(false);
    renderer.shadowMap.needsUpdate = shadows;
    batch.forEach((o, i) => (o.frustumCulled = culled[i]));
    if (!parent) root.removeFromParent();
    was.forEach((yes, o) => (o.visible = yes));
  }
}
