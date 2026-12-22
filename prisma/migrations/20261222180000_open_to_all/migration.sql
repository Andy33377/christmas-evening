-- Кто может занимать места: по умолчанию, как раньше, только участники закрытого канала
ALTER TABLE "EventSettings" ADD COLUMN "openToAll" BOOLEAN NOT NULL DEFAULT false;
