-- CreateEnum
CREATE TYPE "AdminRole" AS ENUM ('ADMIN', 'SUPERADMIN');

-- CreateEnum
CREATE TYPE "RegistrationStatus" AS ENUM ('PENDING', 'CONFIRMED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "GameStatus" AS ENUM ('PENDING', 'PARTICIPATING', 'DECLINED');

-- CreateEnum
CREATE TYPE "LinkStatus" AS ENUM ('UNLINKED', 'LINKED', 'VERIFICATION_REQUIRED');

-- CreateEnum
CREATE TYPE "InviteStatus" AS ENUM ('NOT_SENT', 'QUEUED', 'SENT', 'FAILED', 'ACCEPTED');

-- CreateEnum
CREATE TYPE "RoundStatus" AS ENUM ('DRAFT', 'GENERATED', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "MessageChannel" AS ENUM ('BOT', 'USERBOT');

-- CreateEnum
CREATE TYPE "MessageStatus" AS ENUM ('DRAFT', 'QUEUED', 'SENDING', 'SENT', 'FAILED', 'CANCELLED');

-- AlterTable
ALTER TABLE "Admin" ADD COLUMN     "role" "AdminRole" NOT NULL DEFAULT 'ADMIN';

-- AlterTable
ALTER TABLE "EventSettings" ADD COLUMN     "queuePaused" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "showNames" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "userbotError" TEXT,
ADD COLUMN     "userbotMode" TEXT,
ADD COLUMN     "userbotSeenAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "Participant" (
    "id" SERIAL NOT NULL,
    "fullName" TEXT NOT NULL,
    "username" TEXT,
    "phone" TEXT,
    "registration" "RegistrationStatus" NOT NULL DEFAULT 'PENDING',
    "game" "GameStatus" NOT NULL DEFAULT 'PENDING',
    "link" "LinkStatus" NOT NULL DEFAULT 'UNLINKED',
    "invite" "InviteStatus" NOT NULL DEFAULT 'NOT_SENT',
    "reviewReason" TEXT,
    "optedOut" BOOLEAN NOT NULL DEFAULT false,
    "telegramId" BIGINT,
    "telegramUsername" TEXT,
    "telegramName" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Participant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invitation" (
    "id" SERIAL NOT NULL,
    "participantId" INTEGER NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "usedAt" TIMESTAMPTZ(3),
    "usedBy" BIGINT,

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecretFriendRound" (
    "id" SERIAL NOT NULL,
    "status" "RoundStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMPTZ(3),

    CONSTRAINT "SecretFriendRound_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecretFriendAssignment" (
    "id" SERIAL NOT NULL,
    "roundId" INTEGER NOT NULL,
    "giverId" INTEGER NOT NULL,
    "receiverId" INTEGER NOT NULL,
    "viewedAt" TIMESTAMPTZ(3),

    CONSTRAINT "SecretFriendAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecretFriendExclusion" (
    "id" SERIAL NOT NULL,
    "giverId" INTEGER NOT NULL,
    "receiverId" INTEGER NOT NULL,

    CONSTRAINT "SecretFriendExclusion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Announcement" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageTemplate" (
    "key" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MessageTemplate_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "OutboxMessage" (
    "id" SERIAL NOT NULL,
    "participantId" INTEGER NOT NULL,
    "channel" "MessageChannel" NOT NULL,
    "template" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" "MessageStatus" NOT NULL DEFAULT 'DRAFT',
    "dedupeKey" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "notBefore" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "sentAt" TIMESTAMPTZ(3),

    CONSTRAINT "OutboxMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryAttempt" (
    "id" SERIAL NOT NULL,
    "messageId" INTEGER NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "error" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Participant_telegramId_key" ON "Participant"("telegramId");

-- CreateIndex
CREATE INDEX "Participant_username_idx" ON "Participant"("username");

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_tokenHash_key" ON "Invitation"("tokenHash");

-- CreateIndex
CREATE INDEX "Invitation_participantId_idx" ON "Invitation"("participantId");

-- CreateIndex
CREATE UNIQUE INDEX "SecretFriendAssignment_roundId_giverId_key" ON "SecretFriendAssignment"("roundId", "giverId");

-- CreateIndex
CREATE UNIQUE INDEX "SecretFriendAssignment_roundId_receiverId_key" ON "SecretFriendAssignment"("roundId", "receiverId");

-- CreateIndex
CREATE UNIQUE INDEX "SecretFriendExclusion_giverId_receiverId_key" ON "SecretFriendExclusion"("giverId", "receiverId");

-- CreateIndex
CREATE UNIQUE INDEX "OutboxMessage_dedupeKey_key" ON "OutboxMessage"("dedupeKey");

-- CreateIndex
CREATE INDEX "OutboxMessage_channel_status_notBefore_idx" ON "OutboxMessage"("channel", "status", "notBefore");

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "Participant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SecretFriendAssignment" ADD CONSTRAINT "SecretFriendAssignment_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "SecretFriendRound"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SecretFriendAssignment" ADD CONSTRAINT "SecretFriendAssignment_giverId_fkey" FOREIGN KEY ("giverId") REFERENCES "Participant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SecretFriendAssignment" ADD CONSTRAINT "SecretFriendAssignment_receiverId_fkey" FOREIGN KEY ("receiverId") REFERENCES "Participant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SecretFriendExclusion" ADD CONSTRAINT "SecretFriendExclusion_giverId_fkey" FOREIGN KEY ("giverId") REFERENCES "Participant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SecretFriendExclusion" ADD CONSTRAINT "SecretFriendExclusion_receiverId_fkey" FOREIGN KEY ("receiverId") REFERENCES "Participant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboxMessage" ADD CONSTRAINT "OutboxMessage_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "Participant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryAttempt" ADD CONSTRAINT "DeliveryAttempt_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "OutboxMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Ограничения, которые Prisma не описывает
ALTER TABLE "SecretFriendAssignment" ADD CONSTRAINT "SecretFriendAssignment_not_self" CHECK ("giverId" <> "receiverId");
ALTER TABLE "SecretFriendExclusion" ADD CONSTRAINT "SecretFriendExclusion_not_self" CHECK ("giverId" <> "receiverId");
-- Не больше одной действующей жеребьёвки
CREATE UNIQUE INDEX "SecretFriendRound_one_active" ON "SecretFriendRound" ((1)) WHERE "status" IN ('GENERATED', 'PUBLISHED');
