#!/usr/bin/env bash
# UYOL ERP — Safe, Repeatable Manual Deployment Script (AWS EC2 / Docker Compose)
# Features: flock lock, colored logs, --dry-run, --build fallback, pre-deploy pg_dump,
#           one-by-one service rollout, healthcheck wait, automatic rollback on failure,
#           external release history (/var/lib/uyol-erp), and production seed-account warning.
set -euo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
COMPOSE_FILE="${COMPOSE_FILE:-${APP_DIR}/docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-${APP_DIR}/.env.prod}"
STATE_DIR="${STATE_DIR:-/var/lib/uyol-erp}"
CURRENT_ENV_FILE="${STATE_DIR}/current.env"
HISTORY_FILE="${STATE_DIR}/releases.history"
LOCK_FILE="${STATE_DIR}/deploy.lock"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-120}"

DRY_RUN=false
BUILD_LOCAL=false
SKIP_BACKUP=false

# Colors (only when stdout is a TTY)
if [[ -t 1 ]]; then
  RED='\033[0;31m'
  GREEN='\033[0;32m'
  YELLOW='\033[1;33m'
  BLUE='\033[0;34m'
  BOLD='\033[1m'
  NC='\033[0m'
else
  RED=''
  GREEN=''
  YELLOW=''
  BLUE=''
  BOLD=''
  NC=''
fi

info()  { printf '%b[INFO]%b  %s\n' "$BLUE" "$NC" "$*"; }
ok()    { printf '%b[OK]%b    %s\n' "$GREEN" "$NC" "$*"; }
warn()  { printf '%b[WARN]%b  %s\n' "$YELLOW" "$NC" "$*"; }
err()   { printf '%b[ERROR]%b %s\n' "$RED" "$NC" "$*" >&2; }
die()   { err "$*"; exit 1; }

# Ordered list of deployable application services (postgres is NEVER recreated by deploy)
APP_SERVICES=(
  "admin-service"
  "logistics-service"
  "tasks-service"
  "finance-service"
  "hr-service"
  "crm-service"
  "legal-service"
  "analytics-service"
  "email-service"
  "webpage-service"
  "documents-service"
  "telegram-service"
  "tracking-service"
  "studio-service"
  "update-service"
  "web"
)

usage() {
  cat <<'EOF'
UYOL ERP — Manual Deployment Tool

Usage:
  ./scripts/deploy.sh [options] first-run [image-tag]
  ./scripts/deploy.sh [options] deploy <service|all> [image-tag]
  ./scripts/deploy.sh [options] rollback <service>
  ./scripts/deploy.sh [options] status
  ./scripts/deploy.sh [options] logs <service> [tail-lines]

Services (short or full names):
  admin (admin-service), logistics (logistics-service), tasks (tasks-service),
  finance (finance-service), hr (hr-service), crm (crm-service),
  legal (legal-service), analytics (analytics-service), email (email-service),
  webpage (webpage-service), documents (documents-service),
  telegram (telegram-service), tracking (tracking-service), studio (studio-service), update (update-service), web, caddy, all

Options:
  --dry-run      Print every action without changing containers, DB, or release history
  --build        Fallback: build image(s) locally on the server instead of pulling from GHCR
  --skip-backup  Skip pre-deploy pg_dump (not recommended in production)
  -h, --help     Show this help

Examples:
  ./scripts/deploy.sh first-run
  ./scripts/deploy.sh --dry-run deploy finance
  ./scripts/deploy.sh deploy finance 3f8a1b2c4d5e...
  ./scripts/deploy.sh --build deploy web
  ./scripts/deploy.sh rollback finance
  ./scripts/deploy.sh status
  ./scripts/deploy.sh logs admin 200
EOF
}

# Normalize short names ("finance") to compose service names ("finance-service")
normalize_service() {
  case "$1" in
    admin|admin-service)         printf 'admin-service' ;;
    logistics|logistics-service) printf 'logistics-service' ;;
    tasks|tasks-service)         printf 'tasks-service' ;;
    finance|finance-service)     printf 'finance-service' ;;
    hr|hr-service)               printf 'hr-service' ;;
    crm|crm-service)             printf 'crm-service' ;;
    legal|legal-service)         printf 'legal-service' ;;
    analytics|analytics-service) printf 'analytics-service' ;;
    email|email-service)         printf 'email-service' ;;
    webpage|webpage-service)     printf 'webpage-service' ;;
    documents|documents-service) printf 'documents-service' ;;
    telegram|telegram-service)   printf 'telegram-service' ;;
    tracking|tracking-service)   printf 'tracking-service' ;;
    studio|studio-service)       printf 'studio-service' ;;
    update|update-service)       printf 'update-service' ;;
    web)                         printf 'web' ;;
    caddy)                       printf 'caddy' ;;
    all)                         printf 'all' ;;
    postgres)
      die "Refusing to deploy/recreate 'postgres'. Database upgrades must be performed manually."
      ;;
    *)
      die "Unknown service: '$1'. Run with --help to see valid service names."
      ;;
  esac
}

service_tag_var() {
  case "$1" in
    admin-service)     printf 'ADMIN_IMAGE_TAG' ;;
    logistics-service) printf 'LOGISTICS_IMAGE_TAG' ;;
    tasks-service)     printf 'TASKS_IMAGE_TAG' ;;
    finance-service)   printf 'FINANCE_IMAGE_TAG' ;;
    hr-service)        printf 'HR_IMAGE_TAG' ;;
    crm-service)       printf 'CRM_IMAGE_TAG' ;;
    legal-service)     printf 'LEGAL_IMAGE_TAG' ;;
    analytics-service) printf 'ANALYTICS_IMAGE_TAG' ;;
    email-service)     printf 'EMAIL_IMAGE_TAG' ;;
    webpage-service)   printf 'WEBPAGE_IMAGE_TAG' ;;
    documents-service) printf 'DOCUMENTS_IMAGE_TAG' ;;
    telegram-service)  printf 'TELEGRAM_IMAGE_TAG' ;;
    tracking-service)  printf 'TRACKING_IMAGE_TAG' ;;
    studio-service)    printf 'STUDIO_IMAGE_TAG' ;;
    update-service)    printf 'UPDATE_IMAGE_TAG' ;;
    web)               printf 'WEB_IMAGE_TAG' ;;
    *)                 printf '' ;;
  esac
}

service_image_suffix() {
  case "$1" in
    admin-service)     printf 'admin' ;;
    logistics-service) printf 'logistics' ;;
    tasks-service)     printf 'tasks' ;;
    finance-service)   printf 'finance' ;;
    hr-service)        printf 'hr' ;;
    crm-service)       printf 'crm' ;;
    legal-service)     printf 'legal' ;;
    analytics-service) printf 'analytics' ;;
    email-service)     printf 'email' ;;
    webpage-service)   printf 'webpage' ;;
    documents-service) printf 'documents' ;;
    telegram-service)  printf 'telegram' ;;
    tracking-service)  printf 'tracking' ;;
    studio-service)    printf 'studio' ;;
    update-service)    printf 'update' ;;
    web)               printf 'web' ;;
    *)                 printf '' ;;
  esac
}

# Paths matching .github/workflows/deploy.yml so default tag matches exact CI-built SHA
service_ci_paths() {
  case "$1" in
    admin-service)     printf 'services/00-admin shared deploy/Dockerfile.service' ;;
    logistics-service) printf 'services/01-logistics shared deploy/Dockerfile.service' ;;
    tasks-service)     printf 'services/02-tasks shared deploy/Dockerfile.service' ;;
    finance-service)   printf 'services/03-finance shared deploy/Dockerfile.service' ;;
    hr-service)        printf 'services/04-hr shared deploy/Dockerfile.service' ;;
    crm-service)       printf 'services/05-crm shared deploy/Dockerfile.service' ;;
    legal-service)     printf 'services/06-legal shared deploy/Dockerfile.service' ;;
    analytics-service) printf 'services/07-analytics shared deploy/Dockerfile.service' ;;
    email-service)     printf 'services/08-email shared deploy/Dockerfile.service' ;;
    webpage-service)   printf 'services/10-webpage shared deploy/Dockerfile.service' ;;
    documents-service) printf 'services/12-documents shared deploy/Dockerfile.service' ;;
    telegram-service)  printf 'services/13-telegram shared deploy/Dockerfile.service' ;;
    tracking-service)  printf 'services/14-tracking shared deploy/Dockerfile.service' ;;
    studio-service)    printf 'services/15-studio shared deploy/Dockerfile.service' ;;
    update-service)    printf 'services/16-update shared deploy/Dockerfile.service' ;;
    web)               printf 'apps/web deploy/Dockerfile.web' ;;
    *)                 printf '' ;;
  esac
}

load_env_file() {
  if [[ ! -f "$ENV_FILE" ]]; then
    die "Missing $ENV_FILE. Run deploy/ec2-setup.sh first or copy .env.prod.example to .env.prod."
  fi
  # shellcheck disable=SC1090
  set -a && source "$ENV_FILE" && set +a
  if [[ -z "${POSTGRES_PASSWORD:-}" ]]; then
    die "POSTGRES_PASSWORD is empty in $ENV_FILE. Refusing to continue."
  fi
  if [[ -z "${APP_HOST:-}" ]]; then
    die "APP_HOST is empty in $ENV_FILE (e.g. APP_HOST=logistics.uyol.app). Refusing to continue."
  fi
}

ensure_state_files() {
  if [[ "$DRY_RUN" == "true" ]]; then
    return 0
  fi
  mkdir -p "$STATE_DIR"
  touch "$CURRENT_ENV_FILE" "$HISTORY_FILE"
  chmod 600 "$CURRENT_ENV_FILE" "$HISTORY_FILE"
}

acquire_lock() {
  if [[ "$DRY_RUN" == "true" ]]; then
    info "[DRY-RUN] Skipping lock file acquisition ($LOCK_FILE)."
    return 0
  fi
  mkdir -p "$STATE_DIR"
  exec 9>"$LOCK_FILE"
  if ! flock -n 9; then
    die "Another deploy/rollback is already running (lock held: $LOCK_FILE)."
  fi
}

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

# Read current pinned tag for a service from CURRENT_ENV_FILE
get_current_tag() {
  local svc="$1"
  local var
  var="$(service_tag_var "$svc")"
  if [[ -z "$var" || ! -f "$CURRENT_ENV_FILE" ]]; then
    printf ''
    return 0
  fi
  awk -F= -v k="$var" '$1 == k { val=$2 } END { print val }' "$CURRENT_ENV_FILE"
}

# Persist pinned tag for a service into CURRENT_ENV_FILE (outside git)
set_current_tag() {
  local svc="$1"
  local tag="$2"
  local var
  var="$(service_tag_var "$svc")"
  [[ -z "$var" ]] && return 0

  if [[ "$DRY_RUN" == "true" ]]; then
    info "[DRY-RUN] Would set ${var}=${tag} in ${CURRENT_ENV_FILE}"
    return 0
  fi

  local tmp
  tmp="$(mktemp)"
  if [[ -f "$CURRENT_ENV_FILE" ]]; then
    grep -v "^${var}=" "$CURRENT_ENV_FILE" > "$tmp" || true
  fi
  printf '%s=%s\n' "$var" "$tag" >> "$tmp"
  mv "$tmp" "$CURRENT_ENV_FILE"
  chmod 600 "$CURRENT_ENV_FILE"
}

record_history() {
  local action="$1"
  local svc="$2"
  local tag="$3"
  local prev_tag="$4"
  local ts
  ts="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  if [[ "$DRY_RUN" == "true" ]]; then
    info "[DRY-RUN] Would append history: ${ts} ${action} ${svc} ${tag} (prev=${prev_tag:-none})"
    return 0
  fi
  printf '%s\t%s\t%s\t%s\t%s\n' "$ts" "$action" "$svc" "$tag" "${prev_tag:-none}" >> "$HISTORY_FILE"
}

# Find the previous tag for a service from HISTORY_FILE (for rollback)
get_previous_tag() {
  local svc="$1"
  local cur_tag
  cur_tag="$(get_current_tag "$svc")"
  if [[ ! -f "$HISTORY_FILE" ]]; then
    printf ''
    return 0
  fi
  # Walk history in reverse for last successful deploy/first-run/rollback whose tag differs from current
  awk -F'\t' -v s="$svc" -v cur="$cur_tag" '
    $3 == s && ($2 == "deploy" || $2 == "first-run" || $2 == "rollback") && $4 != "" && $4 != "none" && $4 != cur {
      last = $4
    }
    END { print last }
  ' "$HISTORY_FILE"
}

# Production safety reminder (demo/seed accounts have been removed from 00-admin)
warn_production_seed_accounts() {
  info "Production mode: demo accounts are disabled. Manage accounts at https://${APP_HOST}/login."
}

ghcr_login_if_needed() {
  if [[ "$BUILD_LOCAL" == "true" ]]; then
    return 0
  fi
  if [[ -n "${GHCR_TOKEN:-}" ]]; then
    local gh_user="${GHCR_USERNAME:-ugurluyol}"
    if [[ "$DRY_RUN" == "true" ]]; then
      info "[DRY-RUN] Would log in to ghcr.io as ${gh_user} using GHCR_TOKEN."
      return 0
    fi
    info "Logging in to ghcr.io as ${gh_user}..."
    printf '%s' "$GHCR_TOKEN" | docker login ghcr.io -u "$gh_user" --password-stdin >/dev/null
    ok "GHCR login succeeded."
  else
    info "GHCR_TOKEN is not set — assuming GHCR packages are public (or docker is already logged in)."
  fi
}

fetch_git_refs() {
  if [[ ! -d "${APP_DIR}/.git" ]]; then
    warn "No .git directory in ${APP_DIR}; skipping git fetch."
    return 0
  fi
  if [[ "$DRY_RUN" == "true" ]]; then
    info "[DRY-RUN] Would run: git -C ${APP_DIR} fetch origin main"
    return 0
  fi
  info "Fetching latest refs from origin/main..."
  git -C "$APP_DIR" fetch origin main --quiet || warn "git fetch failed (offline?); using local git refs."
}

# Resolve target image tag for a service (default: exact git SHA from origin/main, NEVER blindly 'latest')
resolve_target_tag() {
  local svc="$1"
  local requested_tag="${2:-}"

  if [[ "$svc" == "caddy" ]]; then
    printf 'caddy:2-alpine'
    return 0
  fi

  if [[ -n "$requested_tag" ]]; then
    if [[ "$requested_tag" == "latest" ]]; then
      die "Refusing to deploy tag 'latest'. Pass an explicit git SHA or omit the tag to use origin/main SHA."
    fi
    printf '%s' "$requested_tag"
    return 0
  fi

  local ref="origin/main"
  if ! git -C "$APP_DIR" rev-parse --verify "$ref" >/dev/null 2>&1; then
    ref="HEAD"
  fi

  if [[ "$BUILD_LOCAL" == "true" ]]; then
    git -C "$APP_DIR" rev-parse "$ref"
    return 0
  fi

  # Match exact commit SHA built by path-filtered CI for this service
  local paths_str
  paths_str="$(service_ci_paths "$svc")"
  local sha=""
  if [[ -n "$paths_str" ]]; then
    # shellcheck disable=SC2086
    sha="$(git -C "$APP_DIR" log -n 1 --format=%H "$ref" -- $paths_str 2>/dev/null || true)"
  fi
  if [[ -z "$sha" ]]; then
    sha="$(git -C "$APP_DIR" rev-parse "$ref")"
  fi
  printf '%s' "$sha"
}

run_pre_deploy_backup() {
  if [[ "$SKIP_BACKUP" == "true" ]]; then
    warn "Skipping pre-deploy pg_dump (--skip-backup was passed)."
    return 0
  fi
  if [[ "$DRY_RUN" == "true" ]]; then
    info "[DRY-RUN] Would run pre-deploy pg_dump of all 8 databases via scripts/backup.sh --pre-deploy"
    return 0
  fi
  local pg_id
  pg_id="$(run_compose ps -q postgres 2>/dev/null || true)"
  if [[ -z "$pg_id" ]]; then
    warn "postgres container is not running yet; skipping pre-deploy pg_dump."
    return 0
  fi
  info "Taking pre-deploy pg_dump of all 8 databases..."
  "${APP_DIR}/scripts/backup.sh" --pre-deploy
  ok "Pre-deploy backup completed."
}

wait_for_health() {
  local svc="$1"
  local timeout="$2"
  local elapsed=0

  if [[ "$DRY_RUN" == "true" ]]; then
    info "[DRY-RUN] Would wait up to ${timeout}s for '${svc}' healthcheck."
    return 0
  fi

  info "Waiting for '${svc}' healthcheck (timeout: ${timeout}s)..."
  while (( elapsed < timeout )); do
    local cid
    cid="$(run_compose ps -q "$svc" 2>/dev/null || true)"
    if [[ -z "$cid" ]]; then
      err "Container for '${svc}' does not exist."
      return 1
    fi

    local state status
    state="$(docker inspect --format '{{.State.Status}}' "$cid" 2>/dev/null || printf 'unknown')"
    status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$cid" 2>/dev/null || printf 'unknown')"

    if [[ "$state" == "exited" || "$state" == "dead" ]]; then
      err "Container '${svc}' exited unexpectedly (state=${state})."
      return 1
    fi
    if [[ "$status" == "healthy" ]]; then
      ok "'${svc}' is healthy (${elapsed}s)."
      return 0
    fi
    if [[ "$status" == "unhealthy" ]]; then
      err "'${svc}' reported unhealthy after ${elapsed}s."
      return 1
    fi
    if [[ "$status" == "none" && "$state" == "running" && elapsed -ge 5 ]]; then
      ok "'${svc}' is running (no healthcheck defined)."
      return 0
    fi

    sleep 3
    elapsed=$((elapsed + 3))
  done

  err "Timed out waiting for '${svc}' to become healthy after ${timeout}s."
  return 1
}

pull_or_build_service() {
  local svc="$1"
  local tag="$2"

  if [[ "$svc" == "caddy" ]]; then
    if [[ "$DRY_RUN" == "true" ]]; then
      info "[DRY-RUN] Would pull caddy:2-alpine"
      return 0
    fi
    run_compose pull caddy
    return 0
  fi

  local prefix="${IMAGE_PREFIX:-ghcr.io/ugurluyol/erp}"
  local suffix
  suffix="$(service_image_suffix "$svc")"
  local full_image="${prefix}-${suffix}:${tag}"

  if [[ "$BUILD_LOCAL" == "true" ]]; then
    if [[ "$DRY_RUN" == "true" ]]; then
      info "[DRY-RUN] Would build '${svc}' locally as ${full_image}"
      return 0
    fi
    info "Building '${svc}' locally (--build) as ${full_image}..."
    run_compose build "$svc"
    ok "Built ${full_image}."
  else
    if [[ "$DRY_RUN" == "true" ]]; then
      info "[DRY-RUN] Would pull ${full_image}"
      return 0
    fi
    info "Pulling ${full_image}..."
    if ! run_compose pull "$svc"; then
      err "Failed to pull ${full_image}. Verify CI built this SHA (or rerun with --build to build on the server)."
      return 1
    fi
    ok "Pulled ${full_image}."
  fi
}

deploy_single_service() {
  local svc="$1"
  local requested_tag="${2:-}"
  local mode="${3:-deploy}"

  local prev_tag
  prev_tag="$(get_current_tag "$svc")"
  local target_tag
  target_tag="$(resolve_target_tag "$svc" "$requested_tag")"

  info "Deploying '${svc}': ${prev_tag:-<none>} -> ${target_tag}"
  set_current_tag "$svc" "$target_tag"

  if ! pull_or_build_service "$svc" "$target_tag"; then
    if [[ -n "$prev_tag" ]]; then
      set_current_tag "$svc" "$prev_tag"
    fi
    return 1
  fi

  if [[ "$DRY_RUN" == "true" ]]; then
    info "[DRY-RUN] Would run: docker compose ... up -d --no-deps --force-recreate ${svc}"
    record_history "$mode" "$svc" "$target_tag" "$prev_tag"
    return 0
  fi

  run_compose up -d --no-deps --force-recreate "$svc"

  if wait_for_health "$svc" "$HEALTH_TIMEOUT"; then
    record_history "$mode" "$svc" "$target_tag" "$prev_tag"
    ok "Successfully deployed '${svc}' at ${target_tag}."
    return 0
  fi

  # Healthcheck failed -> show recent logs and automatically roll back!
  err "Healthcheck FAILED for '${svc}' (${target_tag}). Last 40 log lines:"
  run_compose logs --tail=40 "$svc" || true

  if [[ -n "$prev_tag" && "$prev_tag" != "$target_tag" && "$svc" != "caddy" ]]; then
    warn "Rolling '${svc}' back automatically to previous tag: ${prev_tag}..."
    set_current_tag "$svc" "$prev_tag"
    run_compose pull "$svc" || true
    run_compose up -d --no-deps --force-recreate "$svc"
    if wait_for_health "$svc" "$HEALTH_TIMEOUT"; then
      record_history "auto-rollback" "$svc" "$prev_tag" "$target_tag"
      warn "Auto-rollback of '${svc}' to ${prev_tag} succeeded."
    else
      err "CRITICAL: Auto-rollback of '${svc}' to ${prev_tag} ALSO failed! Inspect logs immediately."
    fi
  else
    warn "No previous tag recorded for '${svc}'; cannot auto-rollback."
  fi
  return 1
}

cmd_first_run() {
  local requested_tag="${1:-}"
  load_env_file
  ensure_state_files
  acquire_lock
  warn_production_seed_accounts
  fetch_git_refs
  ghcr_login_if_needed

  # Populate initial pinned tags for every app service before invoking compose
  local svc tag
  for svc in "${APP_SERVICES[@]}"; do
    tag="$(resolve_target_tag "$svc" "$requested_tag")"
    set_current_tag "$svc" "$tag"
  done

  info "Starting PostgreSQL first and waiting for it to become healthy..."
  if [[ "$DRY_RUN" == "true" ]]; then
    info "[DRY-RUN] Would start postgres and wait for healthcheck."
  else
    run_compose up -d postgres
    wait_for_health "postgres" 90
  fi

  for svc in "${APP_SERVICES[@]}"; do
    deploy_single_service "$svc" "$requested_tag" "first-run"
  done

  info "Starting Caddy reverse proxy (HTTPS https://${APP_HOST})..."
  deploy_single_service "caddy" "" "first-run"

  ok "Initial deployment complete! Run './scripts/deploy.sh status' to inspect."
}

is_known_service() {
  case "$1" in
    all|caddy|00-admin|admin|admin-service|01-logistics|logistics|logistics-service|02-tasks|tasks|tasks-service|03-finance|finance|finance-service|04-hr|hr|hr-service|05-crm|crm|crm-service|06-legal|legal|legal-service|07-analytics|analytics|analytics-service|08-email|email|email-service|10-webpage|webpage|webpage-service|12-documents|documents|documents-service|13-telegram|telegram|telegram-service|14-tracking|tracking|tracking-service|15-studio|studio|studio-service|16-update|update|update-service|web|frontend)
      return 0 ;;
    *)
      return 1 ;;
  esac
}

cmd_deploy() {
  [[ $# -ge 1 && -n "${1:-}" ]] || die "Usage: ./scripts/deploy.sh deploy <service1 [service2 ...]|all> [image-tag]"

  local requested_tag=""
  local raw_targets=()
  if [[ $# -eq 2 ]] && is_known_service "$1" && ! is_known_service "$2"; then
    raw_targets=("$1")
    requested_tag="$2"
  else
    raw_targets=("$@")
  fi

  local targets=()
  local rt norm
  for rt in "${raw_targets[@]}"; do
    norm="$(normalize_service "$rt")"
    targets+=("$norm")
  done

  load_env_file
  ensure_state_files
  acquire_lock
  warn_production_seed_accounts
  fetch_git_refs
  ghcr_login_if_needed

  # One pre-deploy pg_dump for all databases before recreating any service in this session
  run_pre_deploy_backup

  local target svc
  for target in "${targets[@]}"; do
    if [[ "$target" == "all" ]]; then
      for svc in "${APP_SERVICES[@]}"; do
        deploy_single_service "$svc" "$requested_tag" "deploy"
      done
      deploy_single_service "caddy" "" "deploy"
    else
      deploy_single_service "$target" "$requested_tag" "deploy"
    fi
  done

  ok "Deploy finished cleanly."
}

cmd_rollback() {
  local raw_target="${1:-}"
  [[ -n "$raw_target" ]] || die "Usage: ./scripts/deploy.sh rollback <service>"

  local target
  target="$(normalize_service "$raw_target")"
  if [[ "$target" == "all" || "$target" == "caddy" ]]; then
    die "Specify a single application service to roll back (e.g. ./scripts/deploy.sh rollback finance)."
  fi

  load_env_file
  ensure_state_files
  acquire_lock
  ghcr_login_if_needed

  local prev_tag
  prev_tag="$(get_previous_tag "$target")"
  if [[ -z "$prev_tag" ]]; then
    die "No previous release tag found for '${target}' in ${HISTORY_FILE}."
  fi

  local cur_tag
  cur_tag="$(get_current_tag "$target")"
  info "Rolling back '${target}': ${cur_tag:-<none>} -> ${prev_tag}"
  set_current_tag "$target" "$prev_tag"

  if [[ "$DRY_RUN" == "true" ]]; then
    info "[DRY-RUN] Would pull & recreate '${target}' at ${prev_tag}"
    return 0
  fi

  if [[ "$BUILD_LOCAL" == "false" ]]; then
    run_compose pull "$target" || warn "Pull failed; attempting to use locally cached image for ${prev_tag}."
  fi
  run_compose up -d --no-deps --force-recreate "$target"
  wait_for_health "$target" "$HEALTH_TIMEOUT"
  record_history "rollback" "$target" "$prev_tag" "$cur_tag"
  ok "Rollback of '${target}' to ${prev_tag} succeeded."
}

cmd_status() {
  load_env_file
  printf '%b=== Container Status ===%b\n' "$BOLD" "$NC"
  run_compose ps
  printf '\n%b=== Pinned Service Tags (%s) ===%b\n' "$BOLD" "$CURRENT_ENV_FILE" "$NC"
  if [[ -f "$CURRENT_ENV_FILE" && -s "$CURRENT_ENV_FILE" ]]; then
    sort "$CURRENT_ENV_FILE"
  else
    echo "(no pinned tags recorded yet)"
  fi
  printf '\n%b=== Recent Releases (%s) ===%b\n' "$BOLD" "$HISTORY_FILE" "$NC"
  if [[ -f "$HISTORY_FILE" && -s "$HISTORY_FILE" ]]; then
    tail -n 15 "$HISTORY_FILE"
  else
    echo "(no release history yet)"
  fi
}

cmd_logs() {
  local raw_target="${1:-}"
  local tail_lines="${2:-100}"
  [[ -n "$raw_target" ]] || die "Usage: ./scripts/deploy.sh logs <service> [tail-lines]"

  local target
  if [[ "$raw_target" == "postgres" ]]; then
    target="postgres"
  else
    target="$(normalize_service "$raw_target")"
  fi

  load_env_file
  run_compose logs -f --tail="$tail_lines" "$target"
}

main() {
  local positional=()
  while (( $# > 0 )); do
    case "$1" in
      --dry-run)     DRY_RUN=true; shift ;;
      --build)       BUILD_LOCAL=true; shift ;;
      --skip-backup) SKIP_BACKUP=true; shift ;;
      -h|--help)     usage; exit 0 ;;
      --)            shift; positional+=("$@"); break ;;
      -*)            die "Unknown option: $1 (see --help)" ;;
      *)             positional+=("$1"); shift ;;
    esac
  done

  if (( ${#positional[@]} == 0 )); then
    usage
    exit 1
  fi

  local cmd="${positional[0]}"
  case "$cmd" in
    first-run) cmd_first_run "${positional[1]:-}" ;;
    deploy)    cmd_deploy "${positional[@]:1}" ;;
    rollback)  cmd_rollback "${positional[1]:-}" ;;
    status)    cmd_status ;;
    logs)      cmd_logs "${positional[1]:-}" "${positional[2]:-100}" ;;
    *)         die "Unknown command: '$cmd'. Run with --help." ;;
  esac
}

main "$@"
