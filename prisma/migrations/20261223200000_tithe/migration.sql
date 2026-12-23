-- Десятина звёздами Telegram: одна строка — один успешный платёж
CREATE TABLE "TithePayment" (
    "id" SERIAL NOT NULL,
    "chargeId" TEXT NOT NULL,
    "telegramId" BIGINT NOT NULL,
    "stars" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TithePayment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TithePayment_chargeId_key" ON "TithePayment"("chargeId");
