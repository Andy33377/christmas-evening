-- Вещи для прогулки за звёзды: одна строка — один успешный платёж
CREATE TABLE "Purchase" (
    "id" SERIAL NOT NULL,
    "chargeId" TEXT NOT NULL,
    "telegramId" BIGINT NOT NULL,
    "item" TEXT NOT NULL,
    "stars" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Purchase_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Purchase_chargeId_key" ON "Purchase"("chargeId");
CREATE INDEX "Purchase_telegramId_idx" ON "Purchase"("telegramId");
