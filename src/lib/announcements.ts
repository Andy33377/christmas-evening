import { audit } from "@/lib/booking/common";
import { prisma } from "@/lib/db";

export type AnnouncementView = { id: number; title: string; body: string; createdAt: string };

export async function listAnnouncements(): Promise<AnnouncementView[]> {
  const rows = await prisma.announcement.findMany({ orderBy: { id: "desc" }, take: 20 });
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
}

export async function createAnnouncement(adminId: number, data: { title: string; body: string }) {
  await prisma.$transaction(async (tx) => {
    const a = await tx.announcement.create({ data });
    await audit(tx, adminId, "announcement_create", { id: a.id });
  });
}

export async function deleteAnnouncement(adminId: number, id: number) {
  await prisma.$transaction(async (tx) => {
    await tx.announcement.deleteMany({ where: { id } });
    await audit(tx, adminId, "announcement_delete", { id });
  });
}
