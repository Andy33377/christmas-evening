-- Рассадка открывается сама в назначенное время; пост в группу от имени бота
ALTER TABLE "EventSettings" ADD COLUMN "opensAt" TIMESTAMPTZ(3), ADD COLUMN "groupChatId" BIGINT, ADD COLUMN "groupTitle" TEXT, ADD COLUMN "groupPostedAt" TIMESTAMPTZ(3);
-- Организатор назначил открытие на пятницу, 25 декабря, 17:00 по Кишинёву. Меняется в админке
UPDATE "EventSettings" SET "opensAt" = '2026-12-25 17:00:00+02' WHERE "id" = 1;
