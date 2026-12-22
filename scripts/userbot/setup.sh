#!/usr/bin/env bash
# Установка UserBot на сервер одной командой: bash scripts/userbot/setup.sh
# Спрашивает ключи, даёт организатору войти в Telegram и запускает процесс в тестовом режиме.
# Повторный запуск спрашивает только то, чего ещё нет в .env.userbot.
set -euo pipefail
cd "$(dirname "$0")/../.."
env_file=.env.userbot
dc=(docker compose -f docker-compose.userbot.yml)

if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  echo "Нужен Docker. Поставьте его и запустите скрипт ещё раз: curl -fsSL https://get.docker.com | sh"
  exit 1
fi
docker info >/dev/null 2>&1 || { echo "Docker не отвечает. Запустите скрипт через sudo."; exit 1; }

umask 077
touch "$env_file"
chmod 600 "$env_file"
has() { grep -Eq "^$1=['\"]?[^'\"]" "$env_file"; }
save() {
  local rest
  rest=$(grep -v "^$1=" "$env_file" || true)
  # в одинарных кавычках: иначе compose подставит переменные вместо $ в пароле базы
  printf '%s\n' "${rest:+$rest$'\n'}$1='$2'" >"$env_file"
}
# имя, вопрос, шаблон правильного ответа, подсказка при ошибке
ask() {
  has "$1" && return
  local v
  while :; do
    # секреты на экран не выводим
    if [[ $1 == NEXT_PUBLIC_* || $1 == TELEGRAM_API_ID ]]; then read -rp "$2: " v; else read -rsp "$2 (на экране не видно): " v; echo; fi
    v=${v//[[:space:]]/}; v=${v#[\"\']}; v=${v%[\"\']}
    [[ $1 == NEXT_PUBLIC_* ]] && v=${v#@}
    [[ $v =~ $3 ]] && break
    echo "$4"
  done
  save "$1" "$v"
}

ask TELEGRAM_API_ID "api_id" '^[0-9]{4,12}$' "Это должно быть число"
ask TELEGRAM_API_HASH "api_hash" '^[0-9a-f]{32}$' "Это 32 символа: цифры и буквы a-f"
ask NEXT_PUBLIC_TELEGRAM_BOT_USERNAME "Имя бота" '^[A-Za-z][A-Za-z0-9_]{3,31}$' "Имя бота латиницей, например MyEventBot"
ask DATABASE_URL "DATABASE_URL из настроек Vercel" '^postgres(ql)?://[^@]+@.+' "Строка начинается с postgresql://"
has USERBOT_SESSION_KEY || save USERBOT_SESSION_KEY "$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')"

echo "Собираю, первый раз это несколько минут"
"${dc[@]}" build

if ! has USERBOT_SESSION; then
  out=$(mktemp -d)
  trap 'rm -rf "$out"' EXIT
  echo "Вход в Telegram: аккаунт, с которого пойдут сообщения"
  "${dc[@]}" run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -e USERBOT_SESSION_OUT=/out/session -v "$out:/out" \
    userbot node_modules/.bin/tsx scripts/userbot/login.mts
  [[ -s $out/session ]] || { echo "Вход не завершён. Запустите скрипт ещё раз."; exit 1; }
  save USERBOT_SESSION "$(cat "$out/session")"
fi

"${dc[@]}" up -d
echo
if grep -Eq "^USERBOT_LIVE=['\"]?1['\"]?$" "$env_file"; then
  echo "UserBot работает. Включена НАСТОЯЩАЯ отправка: очередь ждёт подтверждения в админке."
else
  echo "UserBot работает в тестовом режиме, никому ничего не отправляется."
fi
