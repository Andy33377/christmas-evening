import { useState } from "react";
import type { MyFriend } from "@/lib/friend/service";
import { haptic, openProfile, tmaFetch } from "@/lib/telegram/webapp-client";
import { Notice, PrimaryButton, SecondaryButton } from "@/components/ui";

const TEXT: Record<Exclude<MyFriend["status"], "ready" | "opened">, [title: string, text: string]> = {
  waiting: ["Скоро узнаете имя", "Вы участвуете. Когда организатор объявит жеребьёвку, здесь появится человек, которому вы приготовите подарок."],
  registration_pending: ["Регистрация не завершена", "Участие подтвердит организатор. После этого вы попадёте в игру."],
  verification: ["Проверяем привязку", "Организатор убедится, что этот Telegram-аккаунт ваш. Обычно это недолго."],
  not_playing: ["Вы не участвуете", "Это нормально: вечер открыт для всех. Если передумаете, напишите организатору."],
  unknown: ["Вас нет в списке игры", "Если вы хотите участвовать, напишите организатору. Если вам прислали личную ссылку, откройте её ещё раз."],
};

export function Friend({ friend, onChange }: { friend: MyFriend; onChange: (f: MyFriend) => void }) {
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const recipient = friend.status === "opened" && revealed ? friend.recipient : null;

  const username = friend.status === "opened" && revealed ? friend.username : null;

  const open = async () => {
    setBusy(true);
    setError(false);
    try {
      if (friend.status !== "opened") {
        const r = await tmaFetch("/api/friend/open", { method: "POST" });
        if (!r.ok) throw new Error();
        const next = (await r.json()) as MyFriend;
        onChange(next);
        if (next.status !== "opened") return;
      }
      haptic("success");
      setRevealed(true);
    } catch {
      setError(true);
      haptic("error");
    } finally {
      setBusy(false);
    }
  };

  const playable = friend.status === "ready" || friend.status === "opened";
  const [title, text] =
    friend.status === "ready"
      ? ["Для вас есть имя", "Внутри человек, которому вы приготовите подарок. Сохраните это в тайне."]
      : friend.status === "opened"
        ? recipient
          ? ["", "Приготовьте подарок к 26 декабря и никому не рассказывайте."]
          : ["Ваш Тайный друг", "Вы уже открывали подарок. Имя можно посмотреть ещё раз."]
        : TEXT[friend.status];

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col px-6 pb-[calc(var(--tabbar)+20px)] pt-[calc(var(--safe-top)+20px)]">
      <h1 className="font-display text-[28px] font-medium">Тайный друг</h1>
      <div className="flex flex-1 flex-col items-center justify-center py-2 text-center">
        <GiftBox open={!!recipient} dimmed={!playable && friend.status !== "waiting"} name={recipient} username={username} />
        <div className="mt-5 min-h-24" aria-live="polite">
          {playable && friend.trial && <p className="mb-2 text-[13px] text-soft">Проверка организатора. Это не настоящий Тайный друг</p>}
          {title && <h2 className="font-display text-[24px] font-medium leading-7">{title}</h2>}
          <p className="mx-auto mt-2 max-w-[19rem] text-balance text-[15px] leading-relaxed text-soft">{text}</p>
        </div>
      </div>
      {error && <div className="mb-3"><Notice tone="error">Не получилось открыть. Проверьте интернет и попробуйте ещё раз.</Notice></div>}
      {playable && !recipient && (
        <PrimaryButton onClick={open} disabled={busy}>
          {busy ? "Открываем…" : friend.status === "ready" ? "Открыть подарок" : "Посмотреть имя"}
        </PrimaryButton>
      )}
      {username && (
        <SecondaryButton className="mb-3" onClick={() => openProfile(username)}>
          Открыть профиль
        </SecondaryButton>
      )}
      {recipient && <SecondaryButton onClick={() => setRevealed(false)}>Спрятать имя</SecondaryButton>}
    </div>
  );
}

/** Коробка: крышка поднимается, изнутри выходит карточка с именем. */
function GiftBox({ open, dimmed, name, username }: { open: boolean; dimmed: boolean; name: string | null; username?: string | null }) {
  const move = "transition-[opacity,translate,scale,transform] duration-700 ease-ios";
  return (
    <div className={`relative h-72 w-72 [@media(max-height:700px)]:-my-3 [@media(max-height:700px)]:scale-90 ${dimmed ? "opacity-45 saturate-50" : ""}`}>
      <div
        className={`absolute inset-x-3 top-0 z-10 flex h-36 flex-col items-center justify-center rounded-2xl bg-[#f6efdf] px-4 text-night shadow-xl ${move} ${
          open ? "opacity-100 delay-300" : "translate-y-32 scale-75 opacity-0"
        }`}
      >
        {name && (
          <>
            <p className="text-[13px] text-night/60">Вы дарите подарок</p>
            <p className="mt-1 text-balance font-display text-[24px] font-semibold leading-tight" data-testid="recipient">
              {name}
            </p>
            {username && <p className="mt-1 max-w-full truncate text-[14px] text-night/60">@{username}</p>}
          </>
        )}
      </div>
      <svg viewBox="0 0 288 288" className="absolute inset-0 z-20 h-full w-full overflow-visible" aria-hidden>
        <defs>
          <linearGradient id="gb-front" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#3f6650" />
            <stop offset="1" stopColor="#23392d" />
          </linearGradient>
          <linearGradient id="gb-lid" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#4d785f" />
            <stop offset="1" stopColor="#2c4738" />
          </linearGradient>
          <linearGradient id="gb-ribbon" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#c9ac78" />
            <stop offset=".45" stopColor="#f3e3c2" />
            <stop offset="1" stopColor="#c4a56e" />
          </linearGradient>
        </defs>
        <ellipse cx="144" cy="262" rx="104" ry="11" fill="#000" opacity=".35" />
        <g>
          <rect x="54" y="150" width="180" height="110" rx="12" fill="url(#gb-front)" />
          <rect x="54" y="150" width="180" height="14" fill="#000" opacity=".18" />
          <rect x="129" y="150" width="30" height="110" fill="url(#gb-ribbon)" />
        </g>
        <g className={move} style={{ transform: open ? "translate(66px, 40px) rotate(24deg)" : "none", transformOrigin: "234px 150px", opacity: open ? 0.0 : 1 }}>
          <rect x="44" y="116" width="200" height="40" rx="11" fill="url(#gb-lid)" />
          <rect x="44" y="116" width="200" height="1.5" rx=".75" fill="#fff" opacity=".22" />
          <rect x="129" y="116" width="30" height="40" fill="url(#gb-ribbon)" />
          <path d="M144 116 C 118 60, 62 72, 84 102 C 96 118, 128 118, 144 116 Z" fill="url(#gb-ribbon)" />
          <path d="M144 116 C 170 60, 226 72, 204 102 C 192 118, 160 118, 144 116 Z" fill="url(#gb-ribbon)" />
          <path d="M140 112 C 122 84, 92 84, 96 98 C 102 110, 126 113, 140 112 Z" fill="#9d8250" opacity=".55" />
          <path d="M148 112 C 166 84, 196 84, 192 98 C 186 110, 162 113, 148 112 Z" fill="#9d8250" opacity=".55" />
          <rect x="131" y="101" width="26" height="20" rx="8" fill="#f3e3c2" />
        </g>
      </svg>
    </div>
  );
}
