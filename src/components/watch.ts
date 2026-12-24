import * as THREE from "three";
import type { HallScene } from "./hall-scene";
import { VIEWS } from "@/lib/watch";

/**
 * Камеры наблюдения. За компьютером в братской показывается то, что сейчас происходит в комнатах: та же сцена, снятая
 * с точки под потолком. На самом мониторе — четыре картинки, они обновляются по очереди и редко, чтобы зал не подтормаживал.
 */
const CELL = [256, 144] as const;
const EVERY_MS = 450;
/** Дальше этого картинки на мониторе не разглядеть */
const NEAR_M = 4;

export type Watch = {
  /** камера номер i для показа во весь экран */
  camera(i: number, aspect: number, now: number): THREE.PerspectiveCamera;
  /** обновить монитор, если человек рядом с ним */
  monitor(renderer: THREE.WebGLRenderer, eye: THREE.Vector3, now: number): boolean;
  dispose(): void;
};

export function createWatch(hall: HallScene): Watch {
  const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.08, 120);
  const target = new THREE.WebGLRenderTarget(CELL[0] * 2, CELL[1] * 2, { samples: 0 });
  target.texture.colorSpace = THREE.SRGBColorSpace;
  // в модели координаты картинки считаются сверху
  target.texture.wrapT = THREE.RepeatWrapping;
  target.texture.repeat.y = -1;
  const look = new THREE.Vector3();
  let shown: THREE.Mesh | null = null;
  const lit = new THREE.MeshBasicMaterial({ map: target.texture, toneMapped: false });
  let turn = 0;
  let at = -Infinity;
  const aim = (i: number, aspect: number, now: number) => {
    const v = VIEWS[i];
    cam.position.set(...v.at);
    look.set(...v.to);
    // камера медленно поводит головой
    const sweep = Math.sin(now / 5200 + i * 1.7) * 0.16;
    look.sub(cam.position).applyAxisAngle(THREE.Object3D.DEFAULT_UP, sweep).add(cam.position);
    cam.aspect = aspect;
    // на узком экране угол шире, чтобы комната поместилась
    cam.fov = aspect < 1 ? 84 : v.fov;
    cam.updateProjectionMatrix();
    cam.lookAt(look);
    cam.updateMatrixWorld();
    return cam;
  };
  return {
    camera: aim,
    monitor(renderer, eye, now) {
      const screen = hall.screen();
      if (!screen) return false;
      if (screen !== shown) {
        shown = screen;
        screen.geometry.computeBoundingSphere();
        screen.material = lit;
      }
      look.copy(screen.geometry.boundingSphere!.center).applyMatrix4(screen.matrixWorld);
      if (look.distanceTo(eye) > NEAR_M || now - at < EVERY_MS) return look.distanceTo(eye) <= NEAR_M;
      at = now;
      const i = turn++ % 4;
      const [x, y] = [(i % 2) * CELL[0], (1 - (i >> 1)) * CELL[1]];
      const c = aim(i, CELL[0] / CELL[1], now);
      hall.follow(c, look.copy(c.position).add(c.getWorldDirection(new THREE.Vector3())));
      target.viewport.set(x + 1, y + 1, CELL[0] - 2, CELL[1] - 2);
      target.scissor.set(x + 1, y + 1, CELL[0] - 2, CELL[1] - 2);
      target.scissorTest = true;
      const shadows = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      // экран не показывает сам себя
      screen.visible = false;
      renderer.setRenderTarget(target);
      renderer.render(hall.scene, c);
      renderer.setRenderTarget(null);
      screen.visible = true;
      renderer.shadowMap.autoUpdate = shadows;
      return true;
    },
    dispose() {
      target.dispose();
      lit.dispose();
    },
  };
}
