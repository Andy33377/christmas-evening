/** Дольше этого кадр уже заметно запаздывает: 60 кадров в секунду — это 16,7 мс */
const SMOOTH_MS = 21;
/** С такой скоростью в зале неудобно и при самой низкой чёткости */
const HOPELESS_MS = 110;
const WINDOW = 30;
const LEAST = 1;
/** На медленном телефоне тридцати кадров ждать долго: хватает этих, если они заняли больше полусекунды */
const FEW = 14;
const SOON_MS = 500;

/** На сколько снижаем чёткость за один раз: меньше — не жертвуем лишним */
const STEP = 0.25;
/** Во сколько раз надо уменьшить чёткость, чтобы поверить, что дело не в ней */
const PROOF = 0.7;

const KEY = "hall-dpr";
/** С какой чёткости начать: в прошлый раз телефону подошла такая, пробуем на шаг выше. Иначе каждый вход начинался бы с рывков */
export function startDpr(best: number): number {
  try {
    const had = Number(localStorage.getItem(KEY));
    return had >= LEAST ? Math.min(best, had + STEP) : best;
  } catch {
    return best;
  }
}
export function keepDpr(dpr: number) {
  try {
    localStorage.setItem(KEY, String(dpr));
  } catch {
    // память браузера закрыта — в следующий раз подберём заново
  }
}

/**
 * Следит за скоростью и подбирает чёткость: сначала плавность, потом мелкие детали. Экран показывает кадры кратно 16,7 мс,
 * поэтому один шаг вниз часто ничего не меняет: снижаем дальше, пока не станет плавно. В режиме энергосбережения iPhone рисует
 * 30 кадров в секунду при любой чёткости — тогда возвращаем прежнюю.
 */
export function createPace(start: number, least = LEAST) {
  let dpr = start;
  /** с какой скорости и чёткости начали снижать */
  let from: { ms: number; dpr: number } | null = null;
  let settled = false;
  let frames: number[] = [];
  const lower = () => void (dpr = Math.max(least, dpr - STEP));
  return {
    /** чёткость, с которой рисовать сейчас */
    get dpr() {
      return dpr;
    },
    reset: () => void (frames = []),
    /** Записать длительность кадра. "slow" — устройство не справляется */
    frame(ms: number): "slow" | null {
      frames.push(ms);
      const enough = frames.length >= WINDOW || (frames.length >= FEW && frames.reduce((a, x) => a + x, 0) > SOON_MS);
      if (!enough) return null;
      const typical = frames.sort((a, b) => a - b)[frames.length >> 1];
      frames = [];
      if (from) {
        const helped = typical < from.ms * 0.88;
        if (typical <= SMOOTH_MS) from = null;
        else if (dpr > least && (helped || dpr > from.dpr * PROOF)) {
          lower();
          return null;
        } else {
          if (!helped) [dpr, settled] = [from.dpr, true];
          from = null;
        }
      } else if (typical > SMOOTH_MS && dpr > least && !settled) {
        from = { ms: typical, dpr };
        lower();
        return null;
      }
      return typical > HOPELESS_MS ? "slow" : null;
    },
  };
}
