import * as THREE from "three";
import { clearance, floorAt, type Spot } from "@/lib/walk";

/** Камера на вытянутой руке спереди: видно человека и то, что за его спиной. Ближе стены и двери она не уходит */
export function aimSelfie(cam: THREE.PerspectiveCamera, at: Spot & { feet: number }, yaw: number, pitch: number, seated: boolean, aspect: number) {
  const [dx, dz] = [-Math.sin(yaw), -Math.cos(yaw)];
  const far = Math.max(0.75, clearance(at, dx, dz, aspect < 0.8 ? 2.3 : 1.9, at.feet) - 0.05);
  const head = at.feet + (seated ? 0.95 : 1.28);
  const y = Math.max(floorAt(at, at.feet) + 0.4, head + 0.12 - Math.sin(pitch) * far * 0.8);
  cam.position.set(at.x + dx * far, Math.min(y, at.feet + 2), at.z + dz * far);
  cam.fov = 58;
  cam.aspect = aspect;
  cam.updateProjectionMatrix();
  cam.lookAt(at.x, head - 0.08, at.z);
}

/** Снимок для Telegram: всегда одного размера, какой бы ни был экран, с подписью внизу. Зовут сразу после кадра */
export function snapshot(renderer: THREE.WebGLRenderer, scene: THREE.Scene, view: THREE.PerspectiveCamera, wide: boolean): Promise<Blob | null> {
  const [w, h] = wide ? [1440, 1080] : [1080, 1440];
  const [size, dpr] = [renderer.getSize(new THREE.Vector2()), renderer.getPixelRatio()];
  const cam = view.clone();
  cam.clearViewOffset();
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
  const page = document.createElement("canvas");
  [page.width, page.height] = [w, h];
  const ctx = page.getContext("2d");
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    renderer.render(scene, cam);
    ctx?.drawImage(renderer.domElement, 0, 0, w, h);
  } finally {
    renderer.setPixelRatio(dpr);
    renderer.setSize(size.x, size.y, false);
    renderer.render(scene, view); // смена размера стёрла холст
  }
  if (!ctx) return Promise.resolve(null);
  const shade = ctx.createLinearGradient(0, h - 190, 0, h);
  shade.addColorStop(0, "rgba(12,18,15,0)");
  shade.addColorStop(1, "rgba(12,18,15,.78)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, h - 190, w, 190);
  ctx.textAlign = "center";
  ctx.fillStyle = "#f5efe2";
  const face = getComputedStyle(document.body).fontFamily;
  ctx.font = `600 44px ${face}`;
  ctx.fillText("Рождественский вечер", w / 2, h - 76);
  ctx.font = `400 27px ${face}`;
  ctx.fillText(new Date().toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }), w / 2, h - 34);
  return new Promise((done) => page.toBlob(done, "image/jpeg", 0.9));
}
