-- CreateTable
CREATE TABLE "BotUser" (
    "telegramId" BIGINT NOT NULL,
    "optedOut" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BotUser_pkey" PRIMARY KEY ("telegramId")
);

-- CreateTable
CREATE TABLE "Broadcast" (
    "id" SERIAL NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Broadcast_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BroadcastMessage" (
    "id" SERIAL NOT NULL,
    "broadcastId" INTEGER NOT NULL,
    "telegramId" BIGINT NOT NULL,
    "status" "MessageStatus" NOT NULL DEFAULT 'QUEUED',
    "error" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BroadcastMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BroadcastMessage_broadcastId_telegramId_key" ON "BroadcastMessage"("broadcastId", "telegramId");

-- CreateIndex
CREATE INDEX "BroadcastMessage_status_id_idx" ON "BroadcastMessage"("status", "id");

-- AddForeignKey
ALTER TABLE "BroadcastMessage" ADD CONSTRAINT "BroadcastMessage_broadcastId_fkey" FOREIGN KEY ("broadcastId") REFERENCES "Broadcast"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Кто открывал бота раньше: до этой таблицы они оставались только там, где что-то сделали
INSERT INTO "BotUser" ("telegramId", "optedOut")
SELECT id, bool_or(stop) FROM (
    SELECT "telegramId" AS id, "optedOut" AS stop FROM "Participant" WHERE "telegramId" IS NOT NULL
    UNION ALL SELECT "telegramId", false FROM "User"
    UNION ALL SELECT "telegramId", false FROM "Player"
    UNION ALL SELECT "telegramId", false FROM "Purchase"
    UNION ALL SELECT "telegramId", false FROM "TithePayment"
) seen WHERE id > 0 GROUP BY id
ON CONFLICT DO NOTHING;
