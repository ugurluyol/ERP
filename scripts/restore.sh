#!/usr/bin/env bash
# UYOL ERP — Safe PostgreSQL Restore Script (single DB or all 8 DBs from a backup folder)
set -euo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
COMPOSE_FILE="${COMPOSE_FILE:-${APP_DIR}/docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-${APP_DIR}/.env.prod}"
STATE_DIR="${STATE_DIR:-/var/lib/uyol-erp}"
CURRENT_ENV_FILE="${STATE_DIR}/current.env"

DRY_RUN=false
AUTO_YES=false
SAFETY_BACKUP=true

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

info() { printf '%b[INFO]%b  %s\n' "$BLUE" "$NC" "$*"; }
ok()   { printf '%b[OK]%b    %s\n' "$GREEN" "$NC" "$*"; }
warn() { printf '%b[WARN]%b  %s\n' "$YELLOW" "$NC" "$*"; }
err()  { printf '%b[ERROR]%b %s\n' "$RED" "$NC" "$*" >&2; }
die()  { err "$*"; exit 1; }

usage() {
  cat <<'EOF'
UYOL ERP — PostgreSQL Restore Tool

Usage:
  ./scripts/restore.sh [options] <database-name> <path/to/db.sql.gz>
  ./scripts/restore.sh [options] all <path/to/backup-directory>

Valid database names:
  uyol_admin, uyol_logistics, uyol_tasks, uyol_finance,
  uyol_hr, uyol_crm, uyol_legal, uyol_analytics, uyol_email, uyol_road, uyol_webpage, uyol_documents, uyol_telegram, uyol_tracking, all

Options:
  --yes               Skip interactive confirmation prompt
  --dry-run           Show planned actions without modifying any database
  --no-safety-backup  Skip pre-restore safety pg_dump
  -h, --help          Show this help

Examples:
  ./scripts/restore.sh uyol_finance /var/backups/uyol-erp/daily-2026-12-19_030000/uyol_finance.sql.gz
  ./scripts/restore.sh all /var/backups/uyol-erp/daily-2026-12-19_030000
EOF
}

db_to_service() {
  case "$1" in
    uyol_admin)     printf 'admin-service' ;;
    uyol_logistics) printf 'logistics-service' ;;
    uyol_tasks)     printf 'tasks-service' ;;
    uyol_finance)   printf 'finance-service' ;;
    uyol_hr)        printf 'hr-service' ;;
    uyol_crm)       printf 'crm-service' ;;
    uyol_legal)     printf 'legal-service' ;;
    uyol_analytics) printf 'analytics-service' ;;
    uyol_email)     printf 'email-service' ;;
    uyol_road)      printf 'road-service' ;;
    uyol_webpage)   printf 'webpage-service' ;;
    uyol_documents) printf 'documents-service' ;;
    uyol_telegram)  printf 'telegram-service' ;;
    uyol_tracking)  printf 'tracking-service' ;;
    *)              die "Unknown database name: '$1'" ;;
  esac
}

ALL_DATABASES=(
  "uyol_admin"
  "uyol_logistics"
  "uyol_tasks"
  "uyol_finance"
  "uyol_hr"
  "uyol_crm"
  "uyol_legal"
  "uyol_analytics"
  "uyol_email"
  "uyol_road"
  "uyol_webpage"
  "uyol_documents"
  "uyol_telegram"
  "uyol_tracking"
)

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

restore_one_db() {
  local db="$1"
  local archive="$2"
  local pg_cid="$3"
  local pg_user="$4"
  local svc
  svc="$(db_to_service "$db")"

  if [[ ! -f "$archive" ]]; then
    die "Backup archive not found: ${archive}"
  fi
  gzip -t "$archive" || die "Corrupt gzip archive: ${archive}"

  if [[ "$DRY_RUN" == "true" ]]; then
    info "[DRY-RUN] Would stop ${svc}, drop/recreate '${db}', restore ${archive}, and start ${svc}"
    return 0
  fi

  info "Stopping ${svc} before restoring '${db}'..."
  run_compose stop "$svc" || true

  info "Terminating remaining connections & recreating database '${db}'..."
  docker exec -e "PGPASSWORD=${POSTGRES_PASSWORD}" "$pg_cid" \
    psql -U "$pg_user" -d postgres -v ON_ERROR_STOP=1 -c \
    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${db}' AND pid <> pg_backend_pid();" >/dev/null

  docker exec -e "PGPASSWORD=${POSTGRES_PASSWORD}" "$pg_cid" \
    psql -U "$pg_user" -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"${db}\";" >/dev/null

  docker exec -e "PGPASSWORD=${POSTGRES_PASSWORD}" "$pg_cid" \
    psql -U "$pg_user" -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"${db}\" OWNER \"${pg_user}\";" >/dev/null

  info "Streaming ${archive} into '${db}'..."
  gunzip -c "$archive" | docker exec -i -e "PGPASSWORD=${POSTGRES_PASSWORD}" "$pg_cid" \
    psql -U "$pg_user" -d "$db" -v ON_ERROR_STOP=1 >/dev/null

  info "Starting ${svc}..."
  run_compose up -d --no-deps "$svc"
  ok "Restored '${db}' and started ${svc}."
}

main() {
  local positional=()
  while (( $# > 0 )); do
    case "$1" in
      --yes)              AUTO_YES=true; shift ;;
      --dry-run)          DRY_RUN=true; shift ;;
      --no-safety-backup) SAFETY_BACKUP=false; shift ;;
      -h|--help)          usage; exit 0 ;;
      -*)                 die "Unknown option: $1" ;;
      *)                  positional+=("$1"); shift ;;
    esac
  done

  if (( ${#positional[@]} < 2 )); then
    usage
    exit 1
  fi

  local target="${positional[0]}"
  local source_path="${positional[1]}"

  if [[ ! -f "$ENV_FILE" ]]; then
    die "Missing $ENV_FILE."
  fi
  # shellcheck disable=SC1090
  set -a && source "$ENV_FILE" && set +a
  local pg_user="${POSTGRES_USER:-uyol}"
  if [[ -z "${POSTGRES_PASSWORD:-}" ]]; then
    die "POSTGRES_PASSWORD is empty in $ENV_FILE."
  fi

  if [[ "$AUTO_YES" == "false" && "$DRY_RUN" == "false" ]]; then
    warn "This will OVERWRITE database '${target}' from '${source_path}'!"
    printf 'Type "%s" to confirm restore: ' "$target"
    local confirm=""
    read -r confirm
    if [[ "$confirm" != "$target" ]]; then
      die "Restore cancelled."
    fi
  fi

  local pg_cid=""
  if [[ "$DRY_RUN" == "false" ]]; then
    pg_cid="$(run_compose ps -q postgres 2>/dev/null || true)"
    [[ -n "$pg_cid" ]] || die "PostgreSQL container is not running."

    if [[ "$SAFETY_BACKUP" == "true" ]]; then
      info "Taking pre-restore safety backup first..."
      "${APP_DIR}/scripts/backup.sh" --pre-deploy
    fi
  fi

  if [[ "$target" == "all" ]]; then
    if [[ ! -d "$source_path" ]]; then
      die "When target is 'all', second argument must be a backup directory: ${source_path}"
    fi
    local db
    for db in "${ALL_DATABASES[@]}"; do
      restore_one_db "$db" "${source_path}/${db}.sql.gz" "$pg_cid" "$pg_user"
    done
  else
    restore_one_db "$target" "$source_path" "$pg_cid" "$pg_user"
  fi

  ok "Restore finished cleanly."
}

main "$@"
