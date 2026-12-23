import type { Pose } from "./protocol";

/**
 * Показываем других людей чуть в прошлом: пока сообщения идут неровно, движение остаётся плавным. Насколько —
 * подбирается по связи: от DELAY при ровной до MOST при плохой.
 */
const DELAY = 200;
const MOST = 500;
/** С какой скоростью меняется запас, доля прошедшего времени: растёт быстро, убывает незаметно */
const GROW = 0.12;
const SHRINK = 0.03;
/** Реже этого — человек стоял: переход начинается перед новой точкой, а не растягивается на всю паузу */
const GAP = 260;
const STEP = 100;
/** Дальше этого за один шаг не уйти, м: переносим сразу */
const JUMP = 2.5;

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Путь одного человека: точки приходят с его временем отправки, поэтому задержки сети на шаг не влияют */
export class Track {
  private points: { at: number; pose: Pose }[] = [];
  /** насколько его часы (с учётом самой быстрой доставки) отличаются от наших */
  private shift = Infinity;
  /** самое большое недавнее опоздание сверх самой быстрой доставки */
  private lag = 0;
  /** на сколько наше «сейчас» на чужой дорожке отстаёт от часов: меняется плавно */
  private offset = NaN;
  private seen = 0;

  push(sent: number, pose: Pose, now: number) {
    const late = now - sent;
    // сеть стала медленнее — подстраиваемся понемногу; часы сбились (перезапуск приложения) — сразу
    this.shift = late < this.shift || late - this.shift > 2000 ? late : this.shift + (late - this.shift) * 0.004;
    this.lag = Math.min(MOST, Math.max(late - this.shift, this.lag * 0.998));
    const last = this.points.at(-1);
    if (last && sent <= last.at) {
      if (last.at - sent < 2000) return;
      this.points = [];
    } else if (last && Math.hypot(pose.x - last.pose.x, pose.z - last.pose.z) > JUMP) this.points = [];
    else if (last && sent - last.at > GAP) this.points.push({ at: sent - STEP, pose: last.pose });
    this.points.push({ at: sent, pose });
  }

  /** Поза на момент now; moving — впереди есть ещё непройденные точки, кадры нужны */
  at(now: number): { pose: Pose; moving: boolean } | null {
    const passed = this.seen ? Math.min(100, Math.max(0, now - this.seen)) : 0;
    this.seen = now;
    const want = this.shift + Math.min(MOST, Math.max(DELAY, this.lag + STEP));
    // рывком — только в начале и когда у того человека перезапустились часы
    if (!(Math.abs(want - this.offset) < 2000)) this.offset = want;
    else this.offset += Math.min(passed * GROW, Math.max(-passed * SHRINK, want - this.offset));
    const t = now - this.offset;
    while (this.points.length > 1 && this.points[1].at <= t) this.points.shift();
    const [a, b] = this.points;
    if (!a) return null;
    if (!b) return { pose: a.pose, moving: a.at > t };
    const k = Math.min(1, Math.max(0, (t - a.at) / (b.at - a.at)));
    const [p, q] = [a.pose, b.pose];
    const round = Math.atan2(Math.sin(q.yaw - p.yaw), Math.cos(q.yaw - p.yaw));
    const near = k < 0.5 ? p : q;
    return {
      moving: true,
      pose: {
        x: mix(p.x, q.x, k), z: mix(p.z, q.z, k), feet: mix(p.feet, q.feet, k), yaw: p.yaw + round * k,
        sit: mix(p.sit, q.sit, k), low: mix(p.low, q.low, k), pray: mix(p.pray, q.pray, k), hold: mix(p.hold, q.hold, k), kneel: mix(p.kneel, q.kneel, k), out: mix(p.out, q.out, k),
        air: near.air, seat: near.seat,
      },
    };
  }
}
