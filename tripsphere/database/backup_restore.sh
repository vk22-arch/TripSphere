#!/usr/bin/env bash
set -euo pipefail

# TripSphere PostgreSQL Backup & Restore Verification Script
# Usage:
#   ./backup_restore.sh backup
#   ./backup_restore.sh restore <backup_file.sql.gz>

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
CONTAINER="${POSTGRES_CONTAINER:-tripsphere-postgres}"
DB_NAME="${POSTGRES_DB:-tripsphere}"
DB_USER="${POSTGRES_USER:-tripsphere_app}"

mkdir -p "$BACKUP_DIR"

case "${1:-}" in
  backup)
    OUT_FILE="$BACKUP_DIR/tripsphere_${TIMESTAMP}.sql.gz"
    echo "[backup] Dumping $DB_NAME to $OUT_FILE..."
    docker exec "$CONTAINER" pg_dump -U "$DB_USER" -d "$DB_NAME" --clean --if-exists | gzip > "$OUT_FILE"
    echo "[backup] Completed: $(ls -lh "$OUT_FILE")"
    ;;
  restore)
    IN_FILE="${2:?Specify backup file to restore}"
    echo "[restore] Restoring $IN_FILE into $DB_NAME..."
    gunzip -c "$IN_FILE" | docker exec -i "$CONTAINER" psql -U "$DB_USER" -d "$DB_NAME"
    echo "[restore] Verification query:"
    docker exec "$CONTAINER" psql -U "$DB_USER" -d "$DB_NAME" -c "SELECT COUNT(*) AS properties FROM properties; SELECT COUNT(*) AS reservations FROM reservations;"
    ;;
  *)
    echo "Usage: $0 {backup|restore <file>}"
    exit 1
    ;;
esac
