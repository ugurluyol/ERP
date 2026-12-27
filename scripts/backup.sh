#!/usr/bin/env bash
# UYOL ERP — PostgreSQL Per-Database Backup Script (All 8 Microservice DBs)
# Keeps 14 days locally; optionally uploads to S3 if S3_BACKUP_BUCKET is set (uses EC2 Instance IAM Role).
#
# Suggested crontab entry (daily at 03:00 UTC):
#   0 3 * * * /opt/uyol-erp/scripts/backup.sh >> /var/log/uyol-backup.log 2>&1
set -euo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
COMPOSE_FILE="${COMPOSE_FILE:-${APP_DIR}/docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-${APP_DIR}/.env.prod}"
STATE_DIR="${STATE_DIR:-/var/lib/uyol-erp}"
CURRENT_ENV_FILE="${STATE_DIR}/current.env"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/uyol-erp}"
LOCK_FILE="${STATE_DIR}/backup.lock"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

DRY_RUN=false
LABEL="daily"

DATABASES=(
  "uyol_admin"
  "uyol_logistics"
  "uyol_tasks"
  "uyol_finance"
  "uyol_hr"
  "uyol_crm"
  "uyol_legal"
  "uyol_analytics"
  "uyol_email"
  "uyol_webpage"
  "uyol_documents"
  "uyol_telegram"
  "uyol_tracking"
  "uyol_studio"
  "uyol_update"
)

if [[ -t 1 ]]; then
  RED='\033[0;31m'
  GREEN='\033[0;32m'
  YELLOW='\033[1;33m'
  BLUE='\033[0;34m'
  NC='\033[0m'
else
  RED=''
  GREEN=''
  YELLOW=''
  BLUE=''
  NC=''
fi

info() { printf '%b[INFO]%b  %s %s\n' "$BLUE" "$NC" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
ok()   { printf '%b[OK]%b    %s %s\n' "$GREEN" "$NC" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
warn() { printf '%b[WARN]%b  %s %s\n' "$YELLOW" "$NC" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
err()  { printf '%b[ERROR]%b %s %s\n' "$RED" "$NC" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }
die()  { err "$*"; exit 1; }

usage() {
  cat <<'EOF'
Usage: ./scripts/backup.sh [--pre-deploy] [--dry-run]

Options:
  --pre-deploy  Tag backup directory as pre-deploy-<timestamp>
  --dry-run     Print actions without writing backups or uploading to S3
  -h, --help    Show this help
EOF
}

while (( $# > 0 )); do
  case "$1" in
    --pre-deploy) LABEL="pre-deploy"; shift ;;
    --dry-run)    DRY_RUN=true; shift ;;
    -h|--help)    usage; exit 0 ;;
    *)            die "Unknown argument: $1" ;;
  esac
done

if [[ ! -f "$ENV_FILE" ]]; then
  die "Missing $ENV_FILE."
fi
# shellcheck disable=SC1090
set -a && source "$ENV_FILE" && set +a

PG_USER="${POSTGRES_USER:-uyol}"
if [[ -z "${POSTGRES_PASSWORD:-}" ]]; then
  die "POSTGRES_PASSWORD is empty in $ENV_FILE."
fi

run_compose() {
  local fallback_tag="${IMAGE_TAG:-}"
  if [[ -z "$fallback_tag" ]]; then
    fallback_tag="$(git -C "$APP_DIR" rev-parse HEAD 2>/dev/null || printf 'bootstrap')"
  fi
  local args=(--env-file "$ENV_FILE")
  if [[ -f "$CURRENT_ENV_FILE" ]]; then
    args+=(--env-file "$CURRENT_ENV_FILE")
  fi
  args+=(-f "$COMPOSE_FILE")
  IMAGE_TAG="$fallback_tag" docker compose "${args[@]}" "$@"
}

if [[ "$DRY_RUN" == "false" ]]; then
  mkdir -p "$STATE_DIR" "$BACKUP_DIR"
  exec 8>"$LOCK_FILE"
  if ! flock -n 8; then
    die "Another backup is already running ($LOCK_FILE)."
  fi
fi

STAMP="$(date -u +%Y-%m-%d_%H%M%S)"
RUN_DIR="${BACKUP_DIR}/${LABEL}-${STAMP}"

info "Starting ${LABEL} backup for ${#DATABASES[@]} databases -> ${RUN_DIR}"

if [[ "$DRY_RUN" == "true" ]]; then
  for db in "${DATABASES[@]}"; do
    info "[DRY-RUN] Would dump '${db}' -> ${RUN_DIR}/${db}.sql.gz"
  done
  info "[DRY-RUN] Would prune backups older than ${RETENTION_DAYS} days in ${BACKUP_DIR}"
  if [[ -n "${S3_BACKUP_BUCKET:-}" ]]; then
    info "[DRY-RUN] Would sync ${RUN_DIR} -> s3://${S3_BACKUP_BUCKET}/uyol-erp/${LABEL}-${STAMP}/ (via EC2 IAM Role)"
  fi
  exit 0
fi

mkdir -p "$RUN_DIR"
chmod 700 "$RUN_DIR"

PG_CID="$(run_compose ps -q postgres 2>/dev/null || true)"
if [[ -z "$PG_CID" ]]; then
  rmdir "$RUN_DIR" 2>/dev/null || true
  die "PostgreSQL container is not running."
fi

for db in "${DATABASES[@]}"; do
  out_file="${RUN_DIR}/${db}.sql.gz"
  info "Dumping database '${db}'..."
  docker exec -e "PGPASSWORD=${POSTGRES_PASSWORD}" "$PG_CID" \
    pg_dump -U "$PG_USER" -d "$db" --format=plain --no-owner --no-acl \
    | gzip -9 > "$out_file"
  gzip -t "$out_file" || die "Backup archive verification failed for ${out_file}"
  chmod 600 "$out_file"
done

(cd "$RUN_DIR" && sha256sum ./*.sql.gz > SHA256SUMS && chmod 600 SHA256SUMS)
ok "All ${#DATABASES[@]} databases dumped and verified in ${RUN_DIR}."

# Optional S3 upload using EC2 Instance IAM Role (never uses hardcoded credentials)
if [[ -n "${S3_BACKUP_BUCKET:-}" ]]; then
  if command -v aws >/dev/null 2>&1; then
    S3_DEST="s3://${S3_BACKUP_BUCKET%/}/uyol-erp/${LABEL}-${STAMP}/"
    info "Uploading backup to ${S3_DEST} using EC2 IAM role..."
    aws s3 sync "$RUN_DIR" "$S3_DEST" --only-show-errors
    ok "Uploaded backup to ${S3_DEST}."
  else
    warn "S3_BACKUP_BUCKET is set, but 'aws' CLI is not installed. Skipping S3 upload (local backup succeeded)."
  fi
fi

# Enforce 14-day retention on local backup directories
info "Pruning local backups older than ${RETENTION_DAYS} days..."
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -mtime +"$RETENTION_DAYS" -exec rm -rf {} +
ok "Backup completed successfully."
