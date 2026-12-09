#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

DOMAIN="${1:-insta.amirrezasalehi.ir}"
DOMAIN="${DOMAIN#https://}"
DOMAIN="${DOMAIN#http://}"
DOMAIN="${DOMAIN%/}"
CERTBOT_EMAIL="${2:-${CERTBOT_EMAIL:-}}"
APP_DIR="/opt/tel-admin"
DATA_DIR="/var/lib/tel-admin"
ENV_DIR="/etc/tel-admin"
ENV_FILE="$ENV_DIR/tel-admin.env"
NGINX_SITE="/etc/nginx/sites-available/tel-admin"
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd -- "$SCRIPT_DIR/.." && pwd)"

log() { printf '\n\033[1;32m[تلگرا]\033[0m %s\n' "$*"; }
die() { printf '\n\033[1;31mخطا:\033[0m %s\n' "$*" >&2; exit 1; }

[[ "$EUID" -eq 0 ]] || die "این نصب‌کننده را با sudo اجرا کنید: sudo bash deploy/install.sh $DOMAIN"
[[ -f "$PROJECT_DIR/package.json" && -f "$PROJECT_DIR/package-lock.json" ]] || die "فایل‌های پروژه پیدا نشدند. اسکریپت باید از داخل پوشهٔ مخزن اجرا شود."
[[ -f /etc/os-release ]] || die "تشخیص سیستم‌عامل ممکن نشد. این اسکریپت برای Ubuntu است."
# shellcheck disable=SC1091
. /etc/os-release
[[ "${ID:-}" == "ubuntu" ]] || die "این نصب‌کننده برای Ubuntu نوشته شده است؛ سیستم‌عامل فعلی: ${PRETTY_NAME:-ناشناخته}."
[[ "$DOMAIN" =~ ^([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$ ]] || die "نام دامنه معتبر نیست: $DOMAIN"

if ! getent ahosts "$DOMAIN" >/dev/null 2>&1; then
  die "دامنهٔ $DOMAIN هنوز resolve نمی‌شود. ابتدا DNS را به IP این سرور وصل کنید، سپس نصب‌کننده را دوباره اجرا کنید."
fi

if [[ -z "$CERTBOT_EMAIL" ]]; then
  if [[ -t 0 ]]; then
    read -r -p "ایمیل برای گواهی Let's Encrypt: " CERTBOT_EMAIL
  else
    die "ایمیل Certbot را به‌عنوان آرگومان دوم بدهید یا CERTBOT_EMAIL را تنظیم کنید."
  fi
fi
[[ "$CERTBOT_EMAIL" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]] || die "آدرس ایمیل Certbot معتبر نیست."

log "نصب پیش‌نیازهای Ubuntu"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl gnupg nginx certbot python3-certbot-nginx rsync openssl

node_major="$(node -p 'Number(process.versions.node.split(".")[0])' 2>/dev/null || printf '0')"
if (( node_major < 20 )) || ! command -v npm >/dev/null 2>&1 || [[ ! -x /usr/bin/node ]]; then
  log "نصب Node.js 22"
  install -d -m 755 /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor --batch --yes -o /etc/apt/keyrings/nodesource.gpg
  chmod 644 /etc/apt/keyrings/nodesource.gpg
  printf '%s\n' 'deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main' > /etc/apt/sources.list.d/nodesource.list
  apt-get update -y
  apt-get install -y nodejs
fi
node_major="$(node -p 'Number(process.versions.node.split(".")[0])')"
(( node_major >= 20 )) || die "نسخهٔ Node.js 20 یا بالاتر لازم است."
command -v npm >/dev/null 2>&1 || die "npm نصب نشد؛ نصب Node.js را بررسی کنید."
[[ -x /usr/bin/node ]] || die "Node.js در مسیر /usr/bin/node پیدا نشد؛ فایل سرویس به همین مسیر نیاز دارد."

log "آماده‌سازی کاربر و مسیرهای پایدار"
if ! getent group teladmin >/dev/null 2>&1; then
  groupadd --system teladmin
fi
if ! id -u teladmin >/dev/null 2>&1; then
  useradd --system --gid teladmin --create-home --home-dir "$APP_DIR" --shell /usr/sbin/nologin teladmin
fi
install -d -o teladmin -g teladmin -m 750 "$APP_DIR" "$DATA_DIR"
install -d -o root -g root -m 700 "$ENV_DIR"

if [[ "$PROJECT_DIR" != "$APP_DIR" && "$PROJECT_DIR" == "$APP_DIR/"* ]]; then
  die "مخزن را مستقیماً در $APP_DIR قرار دهید یا از مسیری بیرون از آن اجرا کنید."
fi
if [[ "$PROJECT_DIR" != "$APP_DIR" ]]; then
  rsync -a --delete \
    --exclude='.git/' \
    --exclude='node_modules/' \
    --exclude='dist/' \
    --exclude='data/' \
    --exclude='.env' \
    --exclude='.env.*' \
    "$PROJECT_DIR/" "$APP_DIR/"
fi
chown -R teladmin:teladmin "$APP_DIR"

log "ساخت فایل تنظیمات امن"
touch "$ENV_FILE"
chmod 600 "$ENV_FILE"
set_env_value() {
  local key="$1" value="$2" temp_file
  temp_file="$(mktemp "$ENV_DIR/.tel-admin-env.XXXXXX")"
  awk -v key="$key" -v value="$value" '
    index($0, key "=") == 1 {
      if (!seen) print key "=" value
      seen = 1
      next
    }
    { print }
    END { if (!seen) print key "=" value }
  ' "$ENV_FILE" > "$temp_file"
  install -m 600 -o root -g root "$temp_file" "$ENV_FILE"
  rm -f "$temp_file"
}
read_env_value() {
  local key="$1"
  awk -v key="$key" 'index($0, key "=") == 1 { value = substr($0, length(key) + 2) } END { print value }' "$ENV_FILE"
}
ensure_secret() {
  local key="$1" value
  value="$(read_env_value "$key")"
  if [[ -z "$value" ]]; then
    value="$(openssl rand -hex 32)"
    set_env_value "$key" "$value"
  fi
}

set_env_value NODE_ENV production
set_env_value HOST 127.0.0.1
set_env_value PORT 3000
set_env_value DATA_DIR "$DATA_DIR"
set_env_value PUBLIC_URL "https://$DOMAIN"
set_env_value AI_BASE_URL "$(read_env_value AI_BASE_URL)"
if [[ -z "$(read_env_value AI_BASE_URL)" ]]; then set_env_value AI_BASE_URL 'https://api.openai.com/v1'; fi
ensure_secret ADMIN_PASSWORD
ensure_secret ENCRYPTION_KEY
ensure_secret SESSION_SECRET
chmod 600 "$ENV_FILE"
chown root:root "$ENV_FILE"

log "ساخت برنامه و نصب وابستگی‌ها"
runuser -u teladmin -- env HOME="$APP_DIR" npm --prefix "$APP_DIR" ci --include=dev
runuser -u teladmin -- env HOME="$APP_DIR" npm --prefix "$APP_DIR" run build
runuser -u teladmin -- env HOME="$APP_DIR" npm --prefix "$APP_DIR" prune --omit=dev

log "نصب و راه‌اندازی سرویس systemd"
install -m 644 -o root -g root "$APP_DIR/deploy/telegram-admin.service" /etc/systemd/system/tel-admin.service
systemctl daemon-reload
systemctl enable --now tel-admin
systemctl restart tel-admin

write_http_nginx_site() {
  cat > "$NGINX_SITE" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 60s;
        proxy_send_timeout 60s;
    }
}
EOF
}
install_nginx_link() {
  ln -sfn "$NGINX_SITE" /etc/nginx/sites-enabled/tel-admin
  nginx -t
  systemctl enable --now nginx
  systemctl reload nginx
}
write_final_nginx_site() {
  local temp_file
  temp_file="$(mktemp "$ENV_DIR/.tel-admin-nginx.XXXXXX")"
  sed "s/insta\.amirrezasalehi\.ir/$DOMAIN/g" "$APP_DIR/deploy/nginx.conf.example" > "$temp_file"
  install -m 644 -o root -g root "$temp_file" "$NGINX_SITE"
  rm -f "$temp_file"
}

if [[ -s "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" && -s "/etc/letsencrypt/live/$DOMAIN/privkey.pem" ]]; then
  log "گواهی HTTPS از قبل موجود است؛ پیکربندی امن Nginx اعمال می‌شود"
  write_final_nginx_site
  install_nginx_link
else
  log "آماده‌سازی Nginx برای دریافت گواهی HTTPS"
  write_http_nginx_site
  install_nginx_link
  log "دریافت گواهی TLS از Let's Encrypt"
  certbot --nginx --non-interactive --agree-tos --redirect --email "$CERTBOT_EMAIL" -d "$DOMAIN"
  write_final_nginx_site
  install_nginx_link
fi

log "بررسی سلامت سرویس"
curl --fail --silent --show-error http://127.0.0.1:3000/api/health >/dev/null || die "سرویس تلگرا پاسخ نمی‌دهد؛ گزارش را با journalctl -u tel-admin بررسی کنید."
curl --fail --silent --show-error --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/api/health" >/dev/null || die "بررسی HTTPS ناموفق بود؛ DNS، فایروال و گواهی TLS را بررسی کنید."

ADMIN_PASSWORD_VALUE="$(read_env_value ADMIN_PASSWORD)"
cat <<EOF

نصب تلگرا با موفقیت انجام شد.
پنل: https://$DOMAIN
نام کاربری: مدیر سیستم
گذرواژهٔ اولیه: $ADMIN_PASSWORD_VALUE

این گذرواژه را در محل امن ذخیره کنید. کلیدهای رمزگذاری در $ENV_FILE نگهداری می‌شوند.
ربات را از داخل پنل با توکن BotFather اضافه و سپس منتشر کنید.
EOF
