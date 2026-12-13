"use client";

type WebApp = {
  initData: string;
  initDataUnsafe?: { user?: { first_name?: string; last_name?: string } };
  ready: () => void;
  expand: () => void;
  disableVerticalSwipes?: () => void;
  HapticFeedback?: { notificationOccurred: (t: "success" | "error" | "warning") => void };
};

declare global {
  interface Window {
    Telegram?: { WebApp?: WebApp };
  }
}

export function getWebApp(): WebApp | null {
  return typeof window !== "undefined" ? (window.Telegram?.WebApp ?? null) : null;
}

/** initData из Telegram SDK, либо из hash-параметра tgWebAppData (запасной вариант). */
export function getInitData(): string {
  const fromSdk = getWebApp()?.initData;
  if (fromSdk) return fromSdk;
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.hash.slice(1)).get("tgWebAppData") ?? "";
}

export async function tmaFetch(path: string, init: RequestInit = {}) {
  const initData = getInitData();
  const headers = new Headers(init.headers);
  if (initData) headers.set("Authorization", `tma ${initData}`);
  if (init.body) headers.set("Content-Type", "application/json");
  return fetch(path, { ...init, headers, cache: "no-store" });
}
