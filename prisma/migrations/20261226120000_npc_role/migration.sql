CREATE TABLE "NpcRole" (
    "npc" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NpcRole_pkey" PRIMARY KEY ("npc")
);
CREATE UNIQUE INDEX "NpcRole_username_key" ON "NpcRole"("username");
