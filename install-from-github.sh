#!/usr/bin/env bash
# Bootstrap the Ubuntu installer directly from the public GitHub repository.
# Usage: curl -fsSL https://raw.githubusercontent.com/amirrzairan/tel/main/install-from-github.sh | sudo bash -s -- <domain> <email>
set -Eeuo pipefail
umask 077

REPOSITORY_URL="https://github.com/amirrzairan/tel.git"
INSTALL_REF="main"
DOMAIN="${1:-}"
EMAIL="${2:-}"

log() { printf '\n\033[1;32m[تلگرا]\033[0m %s\n' "$*"; }
die() { printf '\n\033[1;31mخطا:\033[0m %s\n' "$*" >&2; exit 1; }

[[ "$EUID" -eq 0 ]] || die "این فرمان را با sudo اجرا کنید: curl -fsSL https://raw.githubusercontent.com/amirrzairan/tel/main/install-from-github.sh | sudo bash -s -- DOMAIN EMAIL"
[[ -f /etc/os-release ]] || die "تشخیص سیستم‌عامل ممکن نشد. این نصب‌کننده برای Ubuntu است."
# shellcheck disable=SC1091
. /etc/os-release
[[ "${ID:-}" == "ubuntu" ]] || die "این نصب‌کننده برای Ubuntu نوشته شده است؛ سیستم‌عامل فعلی: ${PRETTY_NAME:-ناشناخته}."

[[ -n "$DOMAIN" ]] || die "دامنه را وارد کنید؛ نمونه: ... | sudo bash -s -- insta.amirrezasalehi.ir admin@example.com"
DOMAIN="${DOMAIN#https://}"
DOMAIN="${DOMAIN#http://}"
DOMAIN="${DOMAIN%/}"
[[ "$DOMAIN" =~ ^([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$ ]] || die "نام دامنه معتبر نیست: $DOMAIN"

if [[ -z "$EMAIL" ]]; then
  if [[ -r /dev/tty ]]; then
    read -r -p "ایمیل برای گواهی Let's Encrypt: " EMAIL </dev/tty
  else
    die "ایمیل Certbot را به‌عنوان آرگومان دوم بدهید."
  fi
fi
[[ "$EMAIL" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]] || die "آدرس ایمیل Certbot معتبر نیست."

if ! command -v apt-get >/dev/null 2>&1; then
  die "apt-get پیدا نشد؛ این نصب‌کننده فقط برای Ubuntu است."
fi
if ! command -v git >/dev/null 2>&1; then
  log "نصب Git برای دریافت کد عمومی مخزن"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update
  apt-get install -y ca-certificates git
fi

WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/tel-admin-install.XXXXXX")"
cleanup() { rm -rf -- "$WORK_DIR"; }
trap cleanup EXIT

log "دریافت نسخهٔ پایدار از GitHub"
GIT_TERMINAL_PROMPT=0 git clone --depth 1 --single-branch --branch "$INSTALL_REF" "$REPOSITORY_URL" "$WORK_DIR/source"
[[ -f "$WORK_DIR/source/install.sh" && -f "$WORK_DIR/source/deploy/install.sh" ]] || die "فایل نصب در مخزن پیدا نشد."

log "شروع نصب خودکار روی Ubuntu"
bash "$WORK_DIR/source/install.sh" "$DOMAIN" "$EMAIL"
