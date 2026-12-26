import { gameRoute } from "@/lib/game/route";
import { walker } from "@/lib/game/service";
import { isJpeg, PHOTO_MAX, sendSnapshot } from "@/lib/telegram/photo";

/** Снимок с прогулки: бот присылает его в личный чат тому, кто снимал. Кому слать, решает подпись Telegram, а не телефон */
export const POST = gameRoute("photo", 6, async (req, user) => {
  if ((await walker(user.id))?.blocked) return { fault: "blocked" };
  if (Number(req.headers.get("content-length") ?? 0) > PHOTO_MAX) return { fault: "photo_bad" };
  const image = new Uint8Array(await req.arrayBuffer());
  if (image.length > PHOTO_MAX || !isJpeg(image)) return { fault: "photo_bad" };
  const sent = await sendSnapshot(user.id, image);
  return sent === "ok" ? { ok: true } : { fault: sent };
});
