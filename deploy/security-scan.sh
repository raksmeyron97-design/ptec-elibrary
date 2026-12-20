#!/usr/bin/env bash
# PTEC e-Library — run one security detection pass (/api/cron/security-scan).
#
# Called every 5 minutes by ptec-security-scan.timer. GitHub Actions'
# `*/5 * * * *` schedule in .github/workflows/cron.yml stays as the off-box
# backstop, but GitHub throttles frequent schedules hard: on 2026-12-20 the
# scheduled workflow fired only every 1–3 hours, so the "every 5 minutes"
# detection pass effectively ran a few times a day — incidents opened late
# and never recovered.
#
# Reads CRON_SECRET (and optional SITE_URL) from the repo's .env by grep, not
# `source`, so nothing else in that file is executed or exported.
set -uo pipefail

APP_DIR="${APP_DIR:-/DATA/AppData/ptec-elibrary/app}"
ENV_FILE="${ENV_FILE:-$APP_DIR/.env}"

read_env() {
  grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"
}

CRON_SECRET="$(read_env CRON_SECRET)"
SITE_URL="${SITE_URL:-$(read_env SECURITY_SCAN_URL)}"
SITE_URL="${SITE_URL:-https://library.ptec.edu.kh}"

if [ -z "$CRON_SECRET" ]; then
  echo "security-scan: CRON_SECRET is not set in $ENV_FILE" >&2
  exit 1
fi

code=$(curl -sS --max-time 90 -o /tmp/ptec-security-scan.json -w '%{http_code}' \
  -H "Authorization: Bearer $CRON_SECRET" \
  "${SITE_URL%/}/api/cron/security-scan")
cat /tmp/ptec-security-scan.json 2>/dev/null; echo
[ "$code" = "200" ] && exit 0
echo "security-scan: /api/cron/security-scan returned ${code:-no-response}" >&2
exit 1
