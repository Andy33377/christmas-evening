export type MembershipResult = "member" | "not_member" | "unavailable";

type Options = {
  botToken: string;
  channelId: string;
  fetchImpl?: typeof fetch;
  apiBase?: string;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

type ApiReply = {
  ok: boolean;
  error_code?: number;
  description?: string;
  parameters?: { retry_after?: number };
  result?: { status: string; is_member?: boolean };
};

/** Подтверждённых участников помним недолго: при наплыве не дёргаем Telegram на каждый запрос. */
export const MEMBER_CACHE_MS = 5 * 60 * 1000;
const memberCache = new Map<number, number>(); // telegramId → до какого времени верим

const MAX_ATTEMPTS = 3;
const MAX_WAIT_MS = 3000;

export function clearMembershipCache() {
  memberCache.clear();
}

/**
 * Проверка членства в закрытом канале через Bot API getChatMember.
 * Бот должен быть администратором канала.
 * - Если Telegram просит подождать (429), ждём retry_after (не больше 3 с) и повторяем.
 * - Сетевую ошибку или 5xx повторяем через полсекунды.
 * - Если ответа так и нет — "unavailable" (по ТЗ: новое бронирование тогда запрещается).
 */
export async function checkChannelMembership(
  telegramId: number,
  { botToken, channelId, fetchImpl = fetch, apiBase = "https://api.telegram.org", sleep = defaultSleep, now = Date.now }: Options,
): Promise<MembershipResult> {
  const cachedUntil = memberCache.get(telegramId);
  if (cachedUntil && cachedUntil > now()) return "member";

  const url = `${apiBase}/bot${botToken}/getChatMember?chat_id=${encodeURIComponent(channelId)}&user_id=${telegramId}`;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let json: ApiReply;
    try {
      const res = await fetchImpl(url, { cache: "no-store", signal: AbortSignal.timeout(5000) });
      json = (await res.json()) as ApiReply;
    } catch {
      if (attempt < MAX_ATTEMPTS) {
        await sleep(500);
        continue;
      }
      return "unavailable";
    }

    if (json.ok) {
      const { status, is_member } = json.result!;
      const member = status === "creator" || status === "administrator" || status === "member" || (status === "restricted" && !!is_member);
      if (member) {
        if (memberCache.size > 5000) memberCache.clear();
        memberCache.set(telegramId, now() + MEMBER_CACHE_MS);
        return "member";
      }
      memberCache.delete(telegramId);
      return "not_member";
    }

    // "user not found" / "PARTICIPANT_ID_INVALID" означает, что человека в канале нет
    if (json.error_code === 400 && /user not found|participant_id_invalid/i.test(json.description ?? "")) {
      return "not_member";
    }
    const retryable = json.error_code === 429 || (json.error_code ?? 0) >= 500;
    if (!retryable || attempt === MAX_ATTEMPTS) return "unavailable";
    const waitMs = json.error_code === 429 ? Math.min((json.parameters?.retry_after ?? 1) * 1000, MAX_WAIT_MS) : 500;
    await sleep(waitMs);
  }
  return "unavailable";
}

function defaultSleep(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
}
