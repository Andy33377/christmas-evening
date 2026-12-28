/**
 * «Графика HD»: полные картинки вместо уменьшенных вдвое и чёткость экрана без экономии. Выбор хранится на телефоне.
 * Действует со следующего открытия: уже загруженное на видеокарту не перерисовывается.
 */
const KEY = "hall-hd";

export function isHd(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setHd(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // память браузера закрыта — останется обычное качество
  }
}

/** Скачать всё заранее: у файлов вечный кэш, потом прогулка берёт их из телефона. progress — доля от нуля до единицы */
export async function download(urls: string[], progress: (done: number) => void) {
  let done = 0;
  const queue = [...urls];
  const next = async () => {
    for (let url = queue.shift(); url; url = queue.shift()) {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      await res.arrayBuffer();
      progress(++done / urls.length);
    }
  };
  await Promise.all([next(), next(), next(), next()]);
}
