-- Роль «только аналитика» и выдача прав по @username. Только добавление, данные не меняются.
ALTER TYPE "AdminRole" ADD VALUE 'VIEWER';
ALTER TABLE "Admin" ADD COLUMN "username" TEXT;
CREATE TABLE "AdminInvite" (
    "username" TEXT NOT NULL,
    "role" "AdminRole" NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AdminInvite_pkey" PRIMARY KEY ("username")
);
