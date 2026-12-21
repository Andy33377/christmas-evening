-- Правило Тайного друга «парень не дарит парню». Только добавление, данные не меняются.
CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE');
ALTER TABLE "Participant" ADD COLUMN "gender" "Gender";
ALTER TABLE "EventSettings" ADD COLUMN "noMalePairs" BOOLEAN NOT NULL DEFAULT true;
