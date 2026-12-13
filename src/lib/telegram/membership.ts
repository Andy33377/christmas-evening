export type MembershipResult = "member" | "not_member" | "unavailable";

/**
 * Проверка членства в закрытом канале через Bot API getChatMember.
 * Бот должен быть администратором канала. При любой ошибке — "unavailable"
 * (по ТЗ: новое бронирование в этом случае запрещается).
 */
export async function checkChannelMembership(
  telegramId: number,
  {
    botToken,
    channelId,
    fetchImpl = fetch,
    apiBase = "https://api.telegram.org",
  }: { botToken: string; channelId: string; fetchImpl?: typeof fetch; apiBase?: string },
): Promise<MembershipResult> {
  const url = `${apiBase}/bot${botToken}/getChatMember?chat_id=${encodeURIComponent(channelId)}&user_id=${telegramId}`;
  try {
    const res = await fetchImpl(url, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    const json = (await res.json()) as {
      ok: boolean;
      error_code?: number;
      description?: string;
      result?: { status: string; is_member?: boolean };
    };
    if (!json.ok) {
      // "user not found" / "PARTICIPANT_ID_INVALID" означает, что человека в канале нет
      if (json.error_code === 400 && /user not found|participant_id_invalid/i.test(json.description ?? "")) {
        return "not_member";
      }
      return "unavailable";
    }
    const { status, is_member } = json.result!;
    if (status === "creator" || status === "administrator" || status === "member") return "member";
    if (status === "restricted" && is_member) return "member";
    return "not_member";
  } catch {
    return "unavailable";
  }
}
