-- Игра в зале: ник, персонаж и опыт. Только новые таблицы
CREATE TABLE "Player" (
    "telegramId" BIGINT NOT NULL,
    "nick" TEXT NOT NULL,
    "nickKey" TEXT NOT NULL,
    "hero" TEXT NOT NULL,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "blocked" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "xpAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Player_pkey" PRIMARY KEY ("telegramId")
);

CREATE TABLE "PlayerAward" (
    "id" SERIAL NOT NULL,
    "telegramId" BIGINT NOT NULL,
    "key" TEXT NOT NULL,
    "xp" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlayerAward_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Player_nickKey_key" ON "Player"("nickKey");
CREATE INDEX "Player_xp_idx" ON "Player"("xp");
CREATE UNIQUE INDEX "PlayerAward_telegramId_key_key" ON "PlayerAward"("telegramId", "key");
CREATE INDEX "PlayerAward_createdAt_idx" ON "PlayerAward"("createdAt");

ALTER TABLE "PlayerAward" ADD CONSTRAINT "PlayerAward_telegramId_fkey" FOREIGN KEY ("telegramId") REFERENCES "Player"("telegramId") ON DELETE CASCADE ON UPDATE CASCADE;
