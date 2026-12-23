-- Проба Тайного друга на администраторе: чьё имя ему показать и открыл ли он подарок
ALTER TABLE "Admin" ADD COLUMN "trialRecipient" TEXT, ADD COLUMN "trialOpenedAt" TIMESTAMPTZ(3);
