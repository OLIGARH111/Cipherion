#!/usr/bin/env bash
# Ежедневный бэкап локальной SQLite + media (если не используется Turso). Cron: 0 3 * * *
set -euo pipefail
cd "$(dirname "$0")"
DEST="${BACKUP_ROOT:-/var/backups/cipherion}/$(date +%F)"
mkdir -p "$(dirname "$DEST")"
docker compose exec -T cipherion node scripts/backup.js create /app/data /tmp/bk --maintenance-confirmed 2>/dev/null || true
# Простой вариант: офлайн-копия каталога данных
docker compose stop cipherion
mkdir -p "$DEST" && cp -a data/. "$DEST"/
docker compose start cipherion
find "$(dirname "$DEST")" -mindepth 1 -maxdepth 1 -mtime +7 -exec rm -rf {} +
