import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { HALL } from "@/lib/hall-layout";
import { CORRIDOR } from "@/lib/venue";
import { SIDE_EXIT_X } from "./lamps";

/** Лицо табличек «ВЫХОД». Буквы мелкие и в запечённой текстуре зала теряются, поэтому надпись рисует приложение. Светится сама, свет в зале её не гасит */
export function createExitSigns(): THREE.Mesh {
  const c = document.createElement("canvas");
  [c.width, c.height] = [512, 192];
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#17603f";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = "#f4fff8";
  ctx.font = "700 112px Arial, Helvetica, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("ВЫХОД", c.width / 2, c.height / 2 + 6, c.width * 0.86);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  // коробки табличек стоят в модели, лицо — на миллиметры перед ними
  const face = (x: number) => new THREE.PlaneGeometry(0.35, 0.131).rotateY(Math.PI).translate(x, 2.46, HALL.height / 200 - 0.043);
  return new THREE.Mesh(mergeGeometries([CORRIDOR.door.x, SIDE_EXIT_X].map(face)), new THREE.MeshBasicMaterial({ map, toneMapped: false }));
}
