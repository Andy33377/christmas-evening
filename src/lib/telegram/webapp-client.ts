"use client";

type WebApp = {
  initData: string;
  initDataUnsafe?: { user?: { first_name?: string; last_name?: string }; start_param?: string };
  ready: () => void;
  expand: () => void;
  disableVerticalSwipes?: () => void;
  platform?: string;
  isVersionAtLeast?: (v: string) => boolean;
  isFullscreen?: boolean;
  requestFullscreen?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  setBottomBarColor?: (color: string) => void;
  openTelegramLink?: (url: string) => void;
  openInvoice?: (url: string, cb: (status: "paid" | "cancelled" | "failed" | "pending") => void) => void;
  showConfirm?: (message: string, cb: (ok: boolean) => void) => void;
  HapticFeedback?: { 
    notificationOccurred: (t: "success" | "error" | "warning") => void;
    impactOccurred?: (s: "light" | "medium" | "heavy" | "soft") => void;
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

/**
 * Во весь экран — на телефонах с Telegram, где есть Bot API 8.0. На компьютере приложение осталось бы
 * растянутым на монитор, поэтому там обычное окно. Отступы под кнопки Telegram дают --tg-content-safe-area-*.
 */
export function openFullscreen() {
  const wa = getWebApp();
  if (!wa?.isVersionAtLeast?.("8.0") || wa.isFullscreen || !["ios", "android", "android_x"].includes(wa.platform ?? "")) return;
  try {
    wa.requestFullscreen?.();
  } catch {} // клиент отказал — остаёмся в развёрнутом окне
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

/** Окно оплаты Telegram. "unsupported" — приложение открыто не в Telegram или версия старая. */
export function payInvoice(link: string): Promise<"paid" | "cancelled" | "failed" | "pending" | "unsupported"> {
  const wa = getWebApp();
  if (!wa?.initData || !wa.openInvoice || !wa.isVersionAtLeast?.("6.1")) return Promise.resolve("unsupported");
  return new Promise((resolve) => {
    try {
      wa.openInvoice!(link, resolve);
    } catch {
      resolve("failed");
    }
  });
}

/** Переписка в Telegram: внутри Mini App открывается поверх него, в браузере — в новой вкладке. text — черновик, отправляет его сам человек. */
export function openProfile(username: string, text?: string) {
  const url = `https://t.me/${username}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
  const wa = getWebApp();
  if (wa?.initData && wa.openTelegramLink) wa.openTelegramLink(url);
  else window.open(url, "_blank", "noopener");
}

export async function tmaFetch(path: string, init: RequestInit = {}) {
  const initData = getInitData();
  const headers = new Headers(init.headers);
  if (initData) headers.set("Authorization", `tma ${initData}`);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(path, { ...init, headers, cache: "no-store" });
}

/** Короткий тактильный отклик; старые клиенты Telegram просто его не поддерживают. */
export function haptic(kind: "tap" | "heavy" | "select" | "success" | "error") {
  try {
    const h = getWebApp()?.HapticFeedback;
    if (kind === "tap") h?.impactOccurred?.("light");
    else if (kind === "heavy") h?.impactOccurred?.("heavy");
    else if (kind === "select") h?.selectionChanged?.();
    else h?.notificationOccurred(kind);
  } catch {}
}
