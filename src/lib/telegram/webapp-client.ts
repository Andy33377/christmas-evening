"use client";

type WebApp = {
  initData: string;
  initDataUnsafe?: { user?: { first_name?: string; last_name?: string }; start_param?: string };
  ready: () => void;
  expand: () => void;
  disableVerticalSwipes?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  setBottomBarColor?: (color: string) => void;
  showConfirm?: (message: string, cb: (ok: boolean) => void) => void;
  HapticFeedback?: { 
    notificationOccurred: (t: "success" | "error" | "warning") => void;
    impactOccurred?: (s: "light" | "medium" | "soft") => void;
    selectionChanged?: () => void;
  };
};

declare global {
  interface Window {
    Telegram?: { WebApp?: WebApp };
  }
}

export function getWebApp(): WebApp | null {
  return typeof window !== "undefined" ? (window.Telegram?.WebApp ?? null) : null;
}

const STORAGE_KEY = "tgInitData";

function hashParam(name: string): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.hash.slice(1)).get(name) ?? "";
}

/**
 * initData из Telegram SDK, из hash-параметра tgWebAppData или из sessionStorage
 * (hash теряется при переходе между страницами внутри Mini App).
 */
export function getInitData(): string {
  if (typeof window === "undefined") return "";
  const value = getWebApp()?.initData || hashParam("tgWebAppData");
  try {
    if (value) sessionStorage.setItem(STORAGE_KEY, value);
    return value || sessionStorage.getItem(STORAGE_KEY) || "";
  } catch {
    return value;
  }
}

/** Параметр startapp из ссылки t.me/<бот>/<app>?startapp=... */
export function getStartParam(): string {
  return getWebApp()?.initDataUnsafe?.start_param || hashParam("tgWebAppStartParam");
}

/** Подтверждение: нативное окно Telegram внутри Mini App, обычное — в браузере. */
export function confirmAction(message: string): Promise<boolean> {
  const wa = getWebApp();
  if (wa?.initData && wa.showConfirm) return new Promise((resolve) => wa.showConfirm!(message, resolve));
  return Promise.resolve(window.confirm(message));
}

export async function tmaFetch(path: string, init: RequestInit = {}) {
  const initData = getInitData();
  const headers = new Headers(init.headers);
  if (initData) headers.set("Authorization", `tma ${initData}`);
  if (init.body) headers.set("Content-Type", "application/json");
  return fetch(path, { ...init, headers, cache: "no-store" });
}

/** Короткий тактильный отклик; старые клиенты Telegram просто его не поддерживают. */
export function haptic(kind: "tap" | "select" | "success" | "error") {
  try {
    const h = getWebApp()?.HapticFeedback;
    if (kind === "tap") h?.impactOccurred?.("light");
    else if (kind === "select") h?.selectionChanged?.();
    else h?.notificationOccurred(kind);
  } catch {}
}
