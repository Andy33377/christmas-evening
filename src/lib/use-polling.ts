"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Опрос данных каждые `intervalMs`. Пауза, когда вкладка скрыта; при возврате в сеть —
 * мгновенное обновление. Возвращает `refresh` для обновления сразу после действия.
 */
export function usePolling<T>(load: () => Promise<T>, intervalMs: number, enabled = true) {
  const [data, setData] = useState<T | null>(null);
  const [offline, setOffline] = useState(false);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  const refresh = useCallback(async () => {
    try {
      setData(await loadRef.current());
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const tick = async () => {
      if (document.visibilityState === "visible") await refresh();
      if (!stopped) timer = setTimeout(tick, intervalMs);
    };
    tick();
    const wake = () => refresh();
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [enabled, intervalMs, refresh]);

  return { data, offline, refresh };
}
