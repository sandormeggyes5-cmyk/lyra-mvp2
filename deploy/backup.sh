#!/usr/bin/env bash
# Tägliches, verschlüsseltes Datenbank-Backup.
#  - Dump aus dem laufenden db-Container, mit AES-256 verschlüsselt (BACKUP_PASSPHRASE)
#  - lokal 14 Tage aufbewahrt, Kopie auf die Hetzner Storage Box (STORAGEBOX), dort 30 Tage
# Einrichten (als root):  crontab -e  →  15 3 * * * /opt/physiopilot/deploy/backup.sh >> /var/log/physiopilot-backup.log 2>&1
#
# Wiederherstellen:
#   openssl enc -d -aes-256-cbc -pbkdf2 -pass env:BACKUP_PASSPHRASE -in DATEI.sql.gz.enc | gunzip \
#     | docker compose exec -T db psql -U physiopilot -d physiopilot
set -euo pipefail
cd "$(dirname "$0")"

set -a; source ./.env; set +a
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE fehlt in .env}"

DIR=/var/backups/physiopilot
mkdir -p "$DIR"
chmod 700 "$DIR"
FILE="$DIR/physiopilot-$(date +%F-%H%M).sql.gz.enc"

docker compose exec -T db pg_dump -U physiopilot -d physiopilot --no-owner \
  | gzip \
  | openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:BACKUP_PASSPHRASE -out "$FILE"
chmod 600 "$FILE"
echo "$(date -Is) Backup erstellt: $FILE ($(du -h "$FILE" | cut -f1))"

find "$DIR" -name 'physiopilot-*.sql.gz.enc' -mtime +14 -delete

if [ -n "${STORAGEBOX:-}" ]; then
  # Storage Box: SSH auf Port 23, Schlüssel vorher hinterlegen (siehe docs/deployment/hetzner.md)
  rsync -e "ssh -p 23" -a "$FILE" "$STORAGEBOX:physiopilot/"
  ssh -p 23 "$STORAGEBOX" "find physiopilot -name 'physiopilot-*.sql.gz.enc' -mtime +30 -delete" || true
  echo "$(date -Is) Kopie auf Storage Box übertragen"
fi
