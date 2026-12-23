/** Дольше этого кадр уже заметно запаздывает: 60 кадров в секунду — это 16,7 мс */
const SMOOTH_MS = 21;
/** С такой скоростью в зале неудобно и при самой низкой чёткости */
const HOPELESS_MS = 110;
const WINDOW = 30;
const LEAST = 1;

/**
 * Следит за скоростью и подбирает чёткость: сначала плавность, потом мелкие детали. В режиме энергосбережения iPhone рисует
 * 30 кадров в секунду при любой чёткости, поэтому снижение, которое не помогло, отменяется.
 */
export function createPace(start: number) {
  let dpr = start;
  let was: { ms: number; dpr: number } | null = null;
  let settled = false;
  let frames: number[] = [];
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
      if (was && typical > was.ms * 0.88) {
        dpr = was.dpr;
        settled = true;
      } else if (typical > SMOOTH_MS && dpr > LEAST && !settled) {
        was = { ms: typical, dpr };
        dpr = Math.max(LEAST, dpr - (dpr > 1.5 ? 0.5 : 0.25));
        return null;
      } else if (typical > HOPELESS_MS) return "slow";
      was = null;
      return null;
    },
  };
}
