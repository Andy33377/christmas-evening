import type { AnnouncementView } from "@/lib/announcements";
import type { MyFriend } from "@/lib/friend/service";

/** Ответ /api/me */
export type Me = {
  firstName: string;
  lastName: string;
  preview: boolean;
  seating: boolean;
  /** жёлтый свитер в прогулке */
  gold?: boolean;
  friend: MyFriend;
  announcements: AnnouncementView[];
};
