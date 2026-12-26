import * as THREE from "three";
import { clearance, floorAt, leash, type Point, type Spot } from "@/lib/walk";

/** Камера на вытянутой руке спереди: видно человека и то, что за его спиной. Ближе стены и двери она не уходит */
export function aimSelfie(cam: THREE.PerspectiveCamera, at: Spot & { feet: number }, yaw: number, pitch: number, seated: boolean, aspect: number) {
  const head = at.feet + (seated ? 0.95 : 1.28);
  const long = aspect < 0.8 ? 2.3 : 1.9;
  // лицом к стене места нет: рука уходит вбок, и камера смотрит на человека оттуда
  let far = -1;
  let spot = (d: number): Point => ({ x: at.x, y: head + d, z: at.z });
  for (const off of [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4]) {
    const [dx, dz] = [-Math.sin(yaw + off), -Math.cos(yaw + off)];
    const put = (d: number) => ({ x: at.x + dx * d, y: Math.min(Math.max(floorAt(at, at.feet) + 0.4, head + 0.12 - Math.sin(pitch) * d * 0.8), at.feet + 2), z: at.z + dz * d });
    const room = leash(put, Math.max(0, clearance(at, dx, dz, long, at.feet) - 0.05));
    if (room > far) [far, spot] = [room, put];
    if (far >= 0.6) break;
  }
  cam.position.copy(spot(far));
  cam.fov = 58 + 34 * Math.min(1, Math.max(0, (0.75 - far) / 0.45)); // лицом к стене: рука согнута, объектив шире
  cam.aspect = aspect;
  cam.updateProjectionMatrix();
  cam.lookAt(at.x, head - 0.08 + 0.26 * Math.min(1, Math.max(0, (1.2 - far) / 0.6)), at.z); // вблизи главное — лицо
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
