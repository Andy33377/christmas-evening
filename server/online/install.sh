#!/usr/bin/env bash
# Установка общей прогулки на свой сервер Ubuntu: sudo bash server/online/install.sh
# Домен не нужен: адрес вида 1-2-3-4.sslip.io сам указывает на сервер 1.2.3.4. Повторный запуск обновляет программу, ключ остаётся прежним.
# Если порты 80 и 443 уже держит Caddy в Docker: sudo bash server/online/install.sh <контейнер Caddy> <его сеть Docker>
# Тогда в его Caddyfile дописывается один блок; остальные сайты не меняются, при любой ошибке файл возвращается как был.
set -euo pipefail
cd "$(dirname "$0")"
stop() { echo; echo "СТОП: $*" >&2; exit 1; }

caddy="${1:-}"
network="${2:-}"
[ -z "$caddy" ] || [ -n "$network" ] || stop "укажите и сеть: install.sh <контейнер Caddy> <его сеть Docker>"
[ "$(id -u)" = 0 ] || stop "запустите через sudo: sudo bash server/online/install.sh"

if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  echo "Ставлю Docker…"
  apt-get update -q
  command -v docker >/dev/null || apt-get install -y -q docker.io
  apt-get install -y -q docker-compose-v2 || stop "не удалось поставить docker compose. Пришлите текст ошибки выше."
fi

# порты 80 и 443 нужны для https; если их занимает другой сайт, ничего не трогаем
if [ -z "$caddy" ] && [ -z "$(ONLINE_SECRET=x ONLINE_HOSTS=x docker compose ps -q caddy 2>/dev/null)" ]; then
  for port in 80 443; do
    (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null || continue
    stop "порт $port уже занят другой программой:
$(ss -ltnpH "sport = :$port" 2>/dev/null || true)
Ничего не изменено. Пришлите этот текст, подключим прогулку к ней."
  done
fi
if [ -z "$caddy" ] && command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
  echo "В брандмауэре открыты порты 80 и 443"
fi

ip="${ONLINE_IP:-$(hostname -I | awk '{print $1}')}"
[[ "$ip" =~ ^[0-9]+(\.[0-9]+){3}$ ]] || stop "не удалось узнать адрес сервера. Запустите так: sudo ONLINE_IP=1.2.3.4 bash server/online/install.sh"
[[ "$ip" =~ ^(10\.|127\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.) ]] && stop "адрес $ip внутренний. Укажите внешний: sudo ONLINE_IP=1.2.3.4 bash server/online/install.sh"
name="${ip//./-}"
hosts=("$name.sslip.io" "$name.nip.io")

secret="$(sed -n 's/^ONLINE_SECRET=//p' .env 2>/dev/null || true)"
[ -n "$secret" ] || secret="$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
umask 077
printf 'ONLINE_SECRET=%s\nONLINE_HOSTS="%s, %s"\n' "$secret" "${hosts[@]}" > .env

# --- общий Caddy: проверить, что с ним всё ясно, до любых изменений ---
running() { docker exec "$caddy" wget -qO- http://127.0.0.1:2019/config/; }
adapted() { docker exec "$caddy" caddy adapt --config /etc/caddy/Caddyfile --adapter caddyfile 2>/dev/null; }
same() { python3 -c 'import json,sys; a,b=(json.load(open(f)) for f in sys.argv[1:]); sys.exit(a!=b)' "$1" "$2"; }
if [ -n "$caddy" ]; then
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  file="$(docker inspect "$caddy" --format '{{range .Mounts}}{{if eq .Destination "/etc/caddy/Caddyfile"}}{{.Source}}{{end}}{{end}}' 2>/dev/null || true)"
  [ -n "$file" ] && [ -f "$file" ] || stop "не нашёл Caddyfile контейнера $caddy. Ничего не изменено."
  docker inspect "$caddy" --format '{{range $n, $_ := .NetworkSettings.Networks}}{{$n}}{{"\n"}}{{end}}' | grep -qx "$network" || stop "контейнер $caddy не подключён к сети $network. Ничего не изменено."
  docker exec "$caddy" cat /etc/caddy/Caddyfile | cmp -s - "$file" || stop "Caddy видит не ту версию файла $file, что на диске. Ничего не изменено."
  { running > "$tmp/running" && adapted > "$tmp/adapted" && same "$tmp/running" "$tmp/adapted"; } || stop "Caddy сейчас работает не с теми настройками, что записаны в $file: перезагрузка задела бы другие сайты. Ничего не изменено."
  # здесь же запоминаем, как запускать нашу часть
  export COMPOSE_FILE=docker-compose.shared.yml SHARED_NETWORK="$network"
fi

docker compose up -d --build

if [ -n "$caddy" ]; then
  mark="# christmas-online: общая прогулка"
  block="$(printf '%s\n%s, %s {\n\treverse_proxy christmas-online-relay:8080\n}' "$mark" "${hosts[@]}")"
  if ! grep -qF "$mark" "$file"; then
    copy="$file.before-christmas"
    cp -p "$file" "$copy"
    # пишем в тот же файл, не заменяя его: иначе контейнер продолжит видеть старый
    back() { cat "$copy" > "$file"; docker exec "$caddy" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || true; }
    trap 'back; rm -rf "$tmp"' EXIT
    printf '\n%s\n' "$block" >> "$file"
    docker exec "$caddy" caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile > "$tmp/log" 2>&1 || { tail -3 "$tmp/log"; stop "Caddy не принял настройки. Файл возвращён как был."; }
    docker exec "$caddy" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile > "$tmp/log" 2>&1 || { tail -3 "$tmp/log"; stop "Caddy не перечитал настройки. Файл возвращён как был."; }
    trap 'rm -rf "$tmp"' EXIT
    echo "В $file добавлен один блок. Прежняя версия: $copy"
  fi
fi
echo "Жду сертификат https, до 2 минут…"
for _ in $(seq 40); do
  for h in "${hosts[@]}"; do
    if [ "$(curl -fsS -m 5 "https://$h/health" 2>/dev/null || true)" = ok ]; then
      echo
      echo "ГОТОВО. Добавьте в Vercel → Settings → Environment Variables две строки:"
      echo
      echo "ONLINE_URL      wss://$h"
      echo "ONLINE_SECRET   $secret"
      echo
      echo "Ключ никому не показывайте."
      exit 0
    fi
  done
  sleep 3
done
if [ -n "$caddy" ]; then docker logs --since 5m "$caddy" 2>&1 | grep -F "$name" | tail -10 || true; else docker compose logs --tail 30 caddy || true; fi
stop "программа запущена, но https пока не заработал. Пришлите текст выше."
