import { CITY } from "./city";
import { HALL } from "./hall-layout";
import { PLACES, type Part } from "./rooms";

const [W, D] = [HALL.width / 100, HALL.height / 100];
const STREET_Z = -17; // дальше от церкви — только улица

/**
 * В какой части церкви точка. undefined — ни в какой комнате (толща стены): тогда берут прежнюю.
 * Город и дальняя улица — это двор: иначе машина и люди там пропадали бы вместе со спрятанной комнатой.
 */
export function partOf(p: { x: number; y: number; z: number }): Part | undefined {
  if (Math.abs(p.x) < W / 2 + 0.1 && Math.abs(p.z) < D / 2 + 0.1 && p.y > -0.3 && p.y < 3.5) return "hall";
  const room = PLACES.find((r) => p.x > r.x0 - 0.2 && p.x < r.x1 + 0.2 && p.z > r.z0 - 0.2 && p.z < r.z1 + 0.2 && p.y > r.y - 0.2 && p.y < r.y + r.h + 0.1);
  if (room) return room.part;
  return inTown(p) || p.z < STREET_Z ? "yard" : undefined;
}

/** За пределами модели двора и сада */
export const inTown = (p: { x: number; z: number }) => p.x < CITY.model.x0 || p.x > CITY.model.x1 || p.z < CITY.model.z0 || p.z > CITY.model.z1;
