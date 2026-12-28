@AGENTS.md

# Рождественский вечер — памятка

Сначала прочитай PROGRESS.md: что сделано и что осталось. Устройство — ARCHITECTURE.md, вид — DESIGN.md, план — PLAN.md.

## Команды
- `npm run check` — lint, типы, тесты, сборка. Нужен Postgres с базой `christmas_test`.
- `npm run build && npm run test:e2e -- --trace off` — Playwright, база `christmas_e2e`. Собирать с `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME=TestBot`: имя бота вшивается при сборке.
- `npm run venue:build` — 3D-модель. Нужен Python с пакетом `bpy` (`BLENDER_PYTHON=/путь/python`). Быстрая проверка: `build_venue.py --quick`.
- `npm run corridor:build` — коридор (`build_corridor.py`, те же требования, `--quick` тоже есть). Общий код обоих скриптов — `kit.py`.
- `npm run rooms:build -- ground cellar` — остальные помещения: `entry`, `annex`, `ground`, `cellar`, `classes`, `yard`, `back` (стоянка, сад, лестница), `attic`, `garden`; без имён собираются все (`rooms.sh`, те же требования, `--quick`, `--check`; `BAKE_RAYS=48` — быстрее и чуть шумнее; `BAKE_CACHE=/папка` — продолжить прерванный расчёт света). Общий код — `rooms_kit.py`, улица — `street_kit.py`.
- `npm run solid:build` — карта для камеры `public/models/solid.bin`: где стены и вещи. Запускать после любой пересборки venue, corridor или rooms (несколько секунд, Chromium из Playwright); тест не даст забыть.
- `npm run rooms:art` — плакаты и картины для стен (Python с Pillow). Без имён и лиц с фотографий.
- `npm run venue:textures` — материалы: фотосканы Poly Haven (CC0) и то, чего там нет (Python с numpy и Pillow, сеть). Результат в Git, скачанное в `.cache`.
- `npm run people:build` — персонаж и гости за столами. Нужны `bpy`, Pillow и данные MakeHuman (`MAKEHUMAN_ASSETS`, как скачать — в начале `build_people.py`).
- `npm run people:hands` — только формы кистей (сложенные ладони, указательный палец, хват), веки и место кольца, без пересборки фигур.
- `npm run heroes:shots` — портреты персонажей для меню `public/heroes/*.webp` (Chromium из Playwright). Запускать после `people:build`.
- `$BLENDER_PYTHON scripts/blender/city_houses.py && npx tsx scripts/blender/compress.mts rooms_city` — дома города (`public/models/rooms_city.glb`; появившийся `src/lib/rooms/city.json` удалить, плана у них нет).
- `$BLENDER_PYTHON scripts/blender/cars.py && npx tsx scripts/blender/compress.mts cars` — машины (`public/models/cars.glb`): все ездящие и припаркованные, кроме фургонов с будкой. Места припаркованных — в планах `yard`/`back` (`autos`).
- `python3 scripts/city/build_city.py` — город вокруг церкви `src/lib/city.json` по OpenStreetMap (нужна сеть). Руками не править.
- `npm run views:build` — что видно из окон зала, столовой и кухни: `public/models/view-*.webp`, снимки с моделей двора и стоянки (Chromium из Playwright). Запускать после `rooms:build -- yard back`.
- `npm run winter:build` — эскиз зимнего кадра (`assets/brand/winter-render.webp`) и гирлянда. Сама картинка главной `public/winter.webp` фотореалистичная, сделана по эскизу в Canva: скрипт её не трогает.
- `npm run music:build` — музыка `public/music/christmas.mp3` (Python с numpy, ffmpeg). Народная мелодия, звук считает сам скрипт: чужие записи в открытый репозиторий не кладём.
- `npm run brand:build` — баннеры, билет, стикеры.
- `npm run userbot` — процесс UserBot, по умолчанию тестовый режим.

## Нельзя
- Коммитить список участников, телефоны, сессии и ключи. Репозиторий публичный. Для файлов есть `/private` и `/references`, они в .gitignore.
- Запускать настоящие отправки (`USERBOT_LIVE=1`) и публиковать жеребьёвку при разработке. Это делает организатор в админке.
- Менять базу неаддитивными миграциями, удалять участников, включать ожидающих (⛔️) в жеребьёвку.
- Отдавать участнику чужого получателя или чужое имя на месте (если `showNames` выключен).
- Делать людей в зале похожими на конкретных участников (кроме Эдика: сам попросил, и дяди Коли с братом Александром: попросил организатор 27.12.2026; имя, одежда и общий вид причёски, но не лицо) и одевать нескромно: только длинные юбки, брюки, закрытый верх.
- Угадывать пол по имени (кроме фигурки на стуле в 3D, `src/lib/figure.ts`: так попросил организатор; никуда не сохранять) и принадлежность аккаунта по совпадению имени.

## Правила
- Расстановка живёт только в `src/lib/hall-layout.ts`. После изменения: `npm run venue:build`, `npm run db:seed`. Тест не даст забыть модель.
- Планы помещений `src/lib/rooms/*.json` пишут скрипты Blender. Руками не править: план и модель должны быть от одной сборки.
- Тексты по-русски, просто и коротко. Золото только для главного действия и личного акцента, стекло только на навигации и поверх 3D.
