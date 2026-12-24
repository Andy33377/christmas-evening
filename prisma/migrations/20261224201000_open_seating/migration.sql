-- Решение организатора от 24 декабря: рассадка открывается сегодня в 20:00, места занимают все, кто открыл приложение, видно, кто где сидит
UPDATE "EventSettings" SET "opensAt" = '2026-12-24 20:00:00+02', "openToAll" = true, "showNames" = true, "state" = CASE WHEN "state" = 'OPEN' THEN "state" ELSE 'WAITING' END WHERE "id" = 1;
