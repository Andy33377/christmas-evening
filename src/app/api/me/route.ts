import type { NextRequest } from "next/server";
import { listAnnouncements } from "@/lib/announcements";
import { rememberBotUser } from "@/lib/broadcast/service";
import { syncUsername } from "@/lib/booking/service";
import { getMyFriend } from "@/lib/friend/service";
import { claimByName } from "@/lib/guests/link";
import { fail, getMiniAppUser, getSeatAccess, json } from "@/lib/http";
import { isGold } from "@/lib/online/ticket";

/**
 * Вход в Mini App: подлинность initData + членство в закрытом канале (или режим предпросмотра).
 * Человек из списка организатора входит и без канала — но рассадка (seating) доступна участникам канала или всем, если так решил организатор.
 */
export async function GET(req: NextRequest) {
  const user = getMiniAppUser(req);
  if (!user) return fail(401, "unauthorized");
  const [membership, known] = await Promise.all([getSeatAccess(user), getMyFriend(user), syncUsername(user.id, user.username), rememberBotUser(user.id)]);
  let friend = known;
  if (friend.status === "unknown") {
    if (membership === "not_member") return fail(403, "not_member");
    if (membership === "unavailable") return fail(503, "membership_unavailable");
    if (await claimByName(user)) friend = await getMyFriend(user);
  }
  return json({
    id: user.id,
    firstName: user.first_name ?? "",
    lastName: user.last_name ?? "",
    preview: membership === "preview",
    seating: membership !== "not_member",
    gold: isGold(user.username),
    friend,
    announcements: await listAnnouncements(),
  });
}
