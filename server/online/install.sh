#!/usr/bin/env bash
# Установка общей прогулки на свой сервер Ubuntu: sudo bash server/online/install.sh
# Домен не нужен: адрес вида 1-2-3-4.sslip.io сам указывает на сервер 1.2.3.4. Повторный запуск обновляет программу, ключ остаётся прежним.
set -euo pipefail
cd "$(dirname "$0")"
stop() { echo; echo "СТОП: $*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || stop "запустите через sudo: sudo bash server/online/install.sh"

if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  echo "Ставлю Docker…"
  apt-get update -q
  command -v docker >/dev/null || apt-get install -y -q docker.io
  apt-get install -y -q docker-compose-v2 || stop "не удалось поставить docker compose. Пришлите текст ошибки выше."
fi

# порты 80 и 443 нужны для https; если их занимает другой сайт, ничего не трогаем
if [ -z "$(docker compose ps -q caddy 2>/dev/null)" ]; then
  for port in 80 443; do
    (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null || continue
    stop "порт $port уже занят другой программой:
$(ss -ltnpH "sport = :$port" 2>/dev/null || true)
Ничего не изменено. Пришлите этот текст, подключим прогулку к ней."
  done
fi
if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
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

docker compose up -d --build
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
docker compose logs --tail 30 caddy || true
stop "программа запущена, но https пока не заработал. Пришлите текст выше."
