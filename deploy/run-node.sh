#!/usr/bin/env bash
# Run one of the repo's Node scripts on the box, which has no Node of its own.
#
#   deploy/run-node.sh scripts/backup/backup-db.mjs --verify
#
# The backup units used to call `node` straight from the host. ZimaOS does not
# ship it, and when the copy on this box disappeared (2026-12-21) both nightly
# backups died with "env: 'node': No such file or directory". Nobody was told:
# the Telegram alert lives inside the script that never started. So Node comes
# from a container, like infra/supabase/scripts/embed-backfill.sh, and this
# wrapper raises the alert itself when the container cannot start.
#
# Paths are mounted under their own names, so the script sees the same files it
# saw on the host. STORAGE_BACKUP_SOURCE is mounted read-only. A bind mount
# whose folder is missing (the second disk is not mounted) fails instead of
# quietly filling the system disk.
set -uo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
IMAGE="${BACKUP_NODE_IMAGE:-node:22-alpine}"
[ $# -gt 0 ] || { echo "usage: run-node.sh SCRIPT [ARGS…]" >&2; exit 2; }
NAME="ptec-$(basename "$1" .mjs)"

# Last definition wins and quotes are dropped, as in scripts/backup/lib.mjs.
env_value() {
  cat "$APP_DIR/.env" "$APP_DIR/.env.local" 2>/dev/null \
    | sed -nE "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*(.*[^[:space:]])[[:space:]]*$/\1/p" \
    | tail -1 | sed -E "s/^\"(.*)\"$/\1/; s/^'(.*)'$/\1/"
}

alert() {
  local token chat
  token="$(env_value TELEGRAM_BOT_TOKEN)"; chat="$(env_value TELEGRAM_CHAT_ID)"
  if [ -z "$token" ] || [ -z "$chat" ]; then echo "alert not sent: no Telegram settings" >&2; return; fi
  # The address holds the bot token, so it goes in on stdin, not on the command
  # line where every process on the box could read it.
  printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' "$token" \
    | curl -fsS -m 10 -o /dev/null -K - --data-urlencode "chat_id=$chat" --data-urlencode "text=$1" \
    || echo "alert not sent: Telegram did not answer" >&2
}

MOUNTS=(--mount "type=bind,source=$APP_DIR,target=$APP_DIR")
if [ "$NAME" = ptec-backup-storage-files ]; then
  source_dir="$(env_value STORAGE_BACKUP_SOURCE)"; target_dir="$(env_value STORAGE_BACKUP_TARGET)"
  [ -n "$source_dir" ] && MOUNTS+=(--mount "type=bind,source=$source_dir,target=$source_dir,readonly")
  [ -n "$target_dir" ] && MOUNTS+=(--mount "type=bind,source=$target_dir,target=$target_dir")
fi

# A run that systemd timed out can leave its container behind.
docker rm -f "$NAME" >/dev/null 2>&1

docker run --rm --init --name "$NAME" --network host \
  "${MOUNTS[@]}" -w "$APP_DIR" "$IMAGE" node "$@"
code=$?

# 125–127 are Docker's own: the container or the command could not start, so
# the script had no chance to report anything.
if [ "$code" -ge 125 ] && [ "$code" -le 127 ]; then
  alert "⚠️ SEV 2 — $NAME could not start (exit $code)
Nothing was backed up. On the box: journalctl -u ptec-db-backup -u ptec-storage-backup -n 40
runbook: docs/BACKUP-DR.md §3"
fi
exit "$code"
