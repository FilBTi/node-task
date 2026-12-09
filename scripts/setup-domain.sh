#!/usr/bin/env bash
# Настройка домена fil-node-task.com для сервиса node-task (185.233.200.56).
#
# Скрипт безопасный и повторяемый: ничего не удаляет, все конфиги кладёт рядом
# с существующими, перед перезагрузкой проверяет `nginx -t`. Если домен ещё не
# указывает на сервер — настраивает только HTTP и объясняет, что делать дальше.
#
# Использование (на сервере, от root):
#   bash setup-domain.sh                 # выполнить
#   bash setup-domain.sh --dry-run       # только показать, что будет сделано
#   bash setup-domain.sh --status        # только диагностика
#
# Переменные (необязательно):
#   DOMAIN=fil-node-task.com BACKEND_PORT=3000 EMAIL=you@example.com

set -euo pipefail

DOMAIN="${DOMAIN:-fil-node-task.com}"
WWW_DOMAIN="www.${DOMAIN}"
BACKEND_HOST="${BACKEND_HOST:-127.0.0.1}"
BACKEND_PORT="${BACKEND_PORT:-3000}"
EMAIL="${EMAIL:-}"
SITE_NAME="node-task"
AVAILABLE="/etc/nginx/sites-available/${SITE_NAME}.conf"
ENABLED="/etc/nginx/sites-enabled/${SITE_NAME}.conf"
STAMP="$(date +%Y%m%d-%H%M%S)"
DRY_RUN=0
STATUS_ONLY=0

for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    --status) STATUS_ONLY=1 ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    *) echo "Неизвестный аргумент: $arg" >&2; exit 2 ;;
  esac
done

say()  { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m  ✔\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m  !\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31m  ✘\033[0m %s\n' "$*" >&2; exit 1; }
run()  {
  if [ "$DRY_RUN" -eq 1 ]; then printf '  [dry-run] %s\n' "$*"; else "$@"; fi
}

[ "$(id -u)" -eq 0 ] || [ "$STATUS_ONLY" -eq 1 ] || die "Запускайте от root: sudo bash $0"

# ---------------------------------------------------------------------------
# 1. Диагностика текущего состояния
# ---------------------------------------------------------------------------
say "Диагностика"

SERVER_IP="${SERVER_IP:-$(hostname -I | awk '{print $1}')}"   # на сервере — его собственный адрес
ok "IP сервера: ${SERVER_IP}"

RESOLVED_IPS="$(getent ahostsv4 "$DOMAIN" 2>/dev/null | awk '{print $1}' | sort -u | tr '\n' ' ' || true)"
if [ -z "$RESOLVED_IPS" ]; then
  warn "DNS: ${DOMAIN} пока не имеет A-записи"
  DNS_READY=0
elif echo "$RESOLVED_IPS" | grep -qw "$SERVER_IP"; then
  ok "DNS: ${DOMAIN} → ${RESOLVED_IPS}(указывает сюда)"
  DNS_READY=1
else
  warn "DNS: ${DOMAIN} → ${RESOLVED_IPS}(НЕ этот сервер — A-запись неверна)"
  DNS_READY=0
fi

NGINX_BIN="$(command -v nginx || true)"
if [ -n "$NGINX_BIN" ]; then
  ok "Nginx установлен: $("$NGINX_BIN" -v 2>&1 | head -1)"
  NGINX_INSTALLED=1
else
  warn "Nginx не установлен — будет установлен"
  NGINX_INSTALLED=0
fi

if [ -n "$NGINX_BIN" ] && [ -d /etc/nginx/sites-enabled ]; then
  OTHER_SITES="$(grep -RlsE "server_name[^;]*\b(${DOMAIN}|${WWW_DOMAIN})\b" /etc/nginx/sites-enabled 2>/dev/null || true)"
  if [ -n "$OTHER_SITES" ]; then
    warn "Уже есть конфиг(и) для ${DOMAIN} — они будут выключены (не удалены):"
    printf '    %s\n' $OTHER_SITES
  else
    ok "Конфликтов по ${DOMAIN} не найдено"
  fi
  if [ -e "$AVAILABLE" ]; then
    warn "${AVAILABLE} уже существует — будет сохранён как .bak-${STAMP}"
  fi
else
  OTHER_SITES=""
fi

curl -fsS --max-time 5 "http://${BACKEND_HOST}:${BACKEND_PORT}/health" >/dev/null 2>&1 \
  && ok "Бэкенд ${BACKEND_HOST}:${BACKEND_PORT} отвечает" \
  || warn "Бэкенд ${BACKEND_HOST}:${BACKEND_PORT} НЕ отвечает — DNS/Nginx настроим, но API будет 502, пока сервис не поднимется"

if [ "$STATUS_ONLY" -eq 1 ]; then
  exit 0
fi

# ---------------------------------------------------------------------------
# 2. Установка пакетов (если нужно)
# ---------------------------------------------------------------------------
say "Пакеты"
if [ "$NGINX_INSTALLED" -eq 0 ] || ! command -v certbot >/dev/null 2>&1; then
  run env DEBIAN_FRONTEND=noninteractive apt-get update -y
  run env DEBIAN_FRONTEND=noninteractive apt-get install -y nginx certbot python3-certbot-nginx curl
  ok "nginx + certbot установлены"
else
  ok "nginx и certbot уже есть"
fi

# ---------------------------------------------------------------------------
# 3. Шаблон HTTP-only для домена (certbot допишет TLS-блок сам)
# ---------------------------------------------------------------------------
say "Конфиг Nginx: HTTP для ${DOMAIN}"
if [ -e "$AVAILABLE" ]; then
  run cp -a "$AVAILABLE" "${AVAILABLE}.bak-${STAMP}"
  ok "Сохранён ${AVAILABLE}.bak-${STAMP}"
fi

TMP_CONF="$(mktemp)"
cat >"$TMP_CONF" <<EOF
# ${SITE_NAME} — сгенерировано setup-domain.sh ${STAMP}
upstream node_task_backend {
    server ${BACKEND_HOST}:${BACKEND_PORT};
    keepalive 16;
}

server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN} ${WWW_DOMAIN};

    # Файл для ACME-проверки certbot
    location /.well-known/acme-challenge/ {
        root /var/www/html;
    }

    location / {
        proxy_pass http://node_task_backend;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-Host \$host;
        proxy_connect_timeout 10s;
        proxy_read_timeout 60s;
        client_max_body_size 1m;
    }
}
EOF
run install -m 0644 "$TMP_CONF" "$AVAILABLE"
rm -f "$TMP_CONF"

# Выключаем конфиги, которые заняли это же имя (не удаляем файлы!)
if [ -n "$OTHER_SITES" ]; then
  for site in $OTHER_SITES; do
    case "$site" in
      "$ENABLED"|"") continue ;;
    esac
    run rm -f "$site"
    ok "Отключён конфликтующий конфиг: $site (файл в sites-available остался)"
  done
fi

run ln -sfn "$AVAILABLE" "$ENABLED"

say "Проверка и перезагрузка Nginx"
if [ "$DRY_RUN" -eq 0 ]; then
  nginx -t || die "nginx -t не прошёл — конфиг НЕ применён, старый файл в .bak-${STAMP}"
  systemctl enable nginx >/dev/null 2>&1 || true
  systemctl reload nginx
  ok "Nginx перезагружен"
else
  echo "  [dry-run] nginx -t && systemctl reload nginx"
fi

# ---------------------------------------------------------------------------
# 4. Firewall: 80/443 открыты
# ---------------------------------------------------------------------------
say "Firewall"
if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q "Status: active"; then
  run ufw allow 80/tcp >/dev/null
  run ufw allow 443/tcp >/dev/null
  ok "ufw: 80/443 открыты"
else
  warn "ufw не активен — проверьте firewall у провайдера (нужны 80/tcp и 443/tcp)"
fi

# ---------------------------------------------------------------------------
# 5. DNS / TLS
# ---------------------------------------------------------------------------
if [ "$DNS_READY" -eq 0 ]; then
  cat <<EOF

$(printf '\033[1;33mДомен ещё не на этом сервере — HTTPS пока невозможен.\033[0m')

Что сделать:
  1. В панели регистратора/хостинга ${DOMAIN} задайте A-записи:
       @    → ${SERVER_IP}
       www  → ${SERVER_IP}
  2. Дождитесь DNS:  dig +short ${DOMAIN} A     # должен вернуть ${SERVER_IP}
  3. Запустите снова:
       bash $0

До появления DNS API доступен по IP (без TLS):
       http://${SERVER_IP}:${BACKEND_PORT}/health

EOF
  exit 0
fi

# Проверим, что HTTP через домен реально доходит до backend
say "Проверка HTTP через домен"
if curl -fsS --max-time 8 -H "Host: ${DOMAIN}" "http://127.0.0.1/health" >/dev/null 2>&1; then
  ok "http://${DOMAIN}/health отвечает через Nginx"
else
  warn "http://${DOMAIN}/health не ответил (backend лежит?) — выпускаю сертификат, разберёмся с backend после"
fi

say "Сертификат Let's Encrypt"
CERTBOT_ARGS=(-d "$DOMAIN" -d "$WWW_DOMAIN" --nginx --redirect --agree-tos --no-eff-email)
if [ -n "$EMAIL" ]; then
  CERTBOT_ARGS+=(-m "$EMAIL")
else
  CERTBOT_ARGS+=(--register-unsafely-without-email)
fi
if [ "$DRY_RUN" -eq 1 ]; then
  echo "  [dry-run] certbot ${CERTBOT_ARGS[*]}"
else
  certbot "${CERTBOT_ARGS[@]}" || die "certbot не смог выпустить сертификат — см. /var/log/letsencrypt/letsencrypt.log"
  ok "Сертификат выпущен, HTTP→HTTPS перенаправление включено"
  systemctl reload nginx
fi

say "Автообновление сертификата"
if [ "$DRY_RUN" -eq 0 ]; then
  certbot renew --dry-run >/dev/null 2>&1 && ok "certbot renew --dry-run успешен" || warn "certbot renew --dry-run не прошёл"
fi

cat <<EOF

Готово. Проверка:
  curl -s https://${DOMAIN}/health
  curl -s https://${DOMAIN}/login/

По желанию — закрыть прямой доступ к API по IP (после проверки HTTPS):
  ufw delete allow ${BACKEND_PORT}/tcp || true
  # и убедитесь, что Express слушает только 127.0.0.1 (PORT оставляем, но
  # host в app.listen можно ограничить), либо оставьте порт открытым для отладки.

Откат (если что-то не так):
  rm -f ${ENABLED}
  [ -e ${AVAILABLE}.bak-${STAMP} ] && mv ${AVAILABLE}.bak-${STAMP} ${AVAILABLE}
  nginx -t && systemctl reload nginx

EOF
