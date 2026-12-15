#!/usr/bin/env bash
# Respaldo diario con retención de 2 años. Cron:  0 2 * * * /ruta/inventario-ujat/server/backup.sh
set -e
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a
mkdir -p backups
export PGPASSWORD="$DB_PASSWORD"
pg_dump -h "${DB_HOST:-localhost}" -U "$DB_USER" "$DB_NAME" | gzip > "backups/inventario_$(date +%F).sql.gz"
find backups -name 'inventario_*.sql.gz' -mtime +730 -delete
