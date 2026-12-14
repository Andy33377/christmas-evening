-- CreateTable
CREATE TABLE "LoginRequest" (
    "id" TEXT NOT NULL,
    "telegramId" BIGINT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoginRequest_pkey" PRIMARY KEY ("id")
);
