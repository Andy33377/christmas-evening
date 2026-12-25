-- Когда телефон последний раз сказал, что человек гуляет по залу; пусто — вышел
ALTER TABLE "Player" ADD COLUMN "hallAt" TIMESTAMPTZ(3);
