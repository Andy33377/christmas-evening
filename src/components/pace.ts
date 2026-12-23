/** Дольше этого кадр уже заметно запаздывает: 60 кадров в секунду — это 16,7 мс */
const SMOOTH_MS = 21;
/** С такой скоростью в зале неудобно и при самой низкой чёткости */
const HOPELESS_MS = 110;
const WINDOW = 30;
const LEAST = 1;

/** На сколько снижаем чёткость за один раз: меньше — не жертвуем лишним */
const STEP = 0.25;
/** Во сколько раз надо уменьшить чёткость, чтобы поверить, что дело не в ней */
const PROOF = 0.7;

/**
 * Следит за скоростью и подбирает чёткость: сначала плавность, потом мелкие детали. Экран показывает кадры кратно 16,7 мс,
 * поэтому один шаг вниз часто ничего не меняет: снижаем дальше, пока не станет плавно. В режиме энергосбережения iPhone рисует
 * 30 кадров в секунду при любой чёткости — тогда возвращаем прежнюю.
 */
export function createPace(start: number) {
  let dpr = start;
  /** с какой скорости и чёткости начали снижать */
  let from: { ms: number; dpr: number } | null = null;
  let settled = false;
  let frames: number[] = [];
  const lower = () => void (dpr = Math.max(LEAST, dpr - STEP));
  return {
    /** чёткость, с которой рисовать сейчас */
    get dpr() {
      return dpr;
    },
    reset: () => void (frames = []),
    /** Записать длительность кадра. "slow" — устройство не справляется */
    frame(ms: number): "slow" | null {
      frames.push(ms);
      if (frames.length < WINDOW) return null;
      const typical = frames.sort((a, b) => a - b)[WINDOW / 2];
      frames = [];
      if (from) {
        const helped = typical < from.ms * 0.88;
        if (typical <= SMOOTH_MS) from = null;
        else if (dpr > LEAST && (helped || dpr > from.dpr * PROOF)) {
          lower();
          return null;
        } else {
          if (!helped) [dpr, settled] = [from.dpr, true];
          from = null;
        }
      } else if (typical > SMOOTH_MS && dpr > LEAST && !settled) {
        from = { ms: typical, dpr };
        lower();
        return null;
      }
      return typical > HOPELESS_MS ? "slow" : null;
    },
  };
}
