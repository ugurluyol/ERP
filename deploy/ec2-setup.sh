#!/usr/bin/env bash
# U YOL ERP — Idempotent AWS EC2 (Ubuntu 24.04) Server Setup Script
# Safe to run multiple times: never overwrites an existing .env.prod.
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/uyol-erp}"
STATE_DIR="${STATE_DIR:-/var/lib/uyol-erp}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/uyol-erp}"
REPO_URL="${REPO_URL:-https://github.com/ugurluyol/ERP.git}"
SWAP_SIZE_GB="${SWAP_SIZE_GB:-4}"

if [[ -t 1 ]]; then
  GREEN='\033[0;32m'
  YELLOW='\033[1;33m'
  BLUE='\033[0;34m'
  NC='\033[0m'
else
  GREEN=''
  YELLOW=''
  BLUE=''
  NC=''
fi

info() { printf '%b[INFO]%b %s\n' "$BLUE" "$NC" "$*"; }
ok()   { printf '%b[OK]%b   %s\n' "$GREEN" "$NC" "$*"; }
warn() { printf '%b[WARN]%b %s\n' "$YELLOW" "$NC" "$*"; }

# 1. Base packages & Docker Engine + Compose plugin
info "1/6: Installing base packages and Docker Engine..."
sudo apt-get update -y
sudo apt-get install -y ca-certificates curl gnupg git ufw openssl jq

if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sudo sh
  ok "Docker installed."
else
  ok "Docker already installed ($(docker --version))."
fi

if ! id -nG "$USER" | grep -qw docker; then
  sudo usermod -aG docker "$USER"
  warn "Added $USER to 'docker' group — log out and back in before running deploy.sh."
fi

# 2. Configure Docker daemon log rotation (prevents disk exhaustion)
info "2/6: Configuring Docker log rotation (/etc/docker/daemon.json)..."
DAEMON_JSON="/etc/docker/daemon.json"
DESIRED_DAEMON_JSON='{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3",
    "compress": "true"
  }
}'

sudo mkdir -p /etc/docker
if [[ ! -f "$DAEMON_JSON" ]]; then
  printf '%s\n' "$DESIRED_DAEMON_JSON" | sudo tee "$DAEMON_JSON" >/dev/null
  sudo systemctl enable --now docker
  sudo systemctl restart docker
  ok "Docker log rotation configured (10m x 3, compressed)."
elif grep -q '"max-size"' "$DAEMON_JSON"; then
  ok "Docker log rotation already configured in $DAEMON_JSON."
else
  # Merge log-driver & log-opts into existing daemon.json safely with jq
  TMP_JSON="$(mktemp)"
  jq '. + {"log-driver":"json-file","log-opts":{"max-size":"10m","max-file":"3","compress":"true"}}' "$DAEMON_JSON" > "$TMP_JSON"
  sudo cp "$TMP_JSON" "$DAEMON_JSON"
  rm -f "$TMP_JSON"
  sudo systemctl restart docker
  ok "Merged Docker log rotation settings into existing $DAEMON_JSON."
fi

# 3. Configure Swap if RAM < 16 GB (idempotent)
info "3/6: Checking RAM and swap configuration..."
TOTAL_RAM_KB="$(awk '/^MemTotal:/ {print $2}' /proc/meminfo)"
SIXTEEN_GB_KB=$((16 * 1024 * 1024))

if (( TOTAL_RAM_KB < SIXTEEN_GB_KB )); then
  if swapon --show | grep -q '/swapfile'; then
    ok "Swap file /swapfile is already active."
  else
    if [[ ! -f /swapfile ]]; then
      info "RAM is $((TOTAL_RAM_KB / 1024)) MB (< 16 GB). Creating ${SWAP_SIZE_GB}G /swapfile..."
      sudo fallocate -l "${SWAP_SIZE_GB}G" /swapfile || sudo dd if=/dev/zero of=/swapfile bs=1M count=$((SWAP_SIZE_GB * 1024)) status=progress
      sudo chmod 600 /swapfile
      sudo mkswap /swapfile
    fi
    sudo swapon /swapfile
    if ! grep -q '^/swapfile ' /etc/fstab; then
      printf '/swapfile none swap sw 0 0\n' | sudo tee -a /etc/fstab >/dev/null
    fi
    sudo sysctl -w vm.swappiness=10 >/dev/null
    if [[ ! -f /etc/sysctl.d/99-uyol-swap.conf ]]; then
      printf 'vm.swappiness=10\n' | sudo tee /etc/sysctl.d/99-uyol-swap.conf >/dev/null
    fi
    ok "${SWAP_SIZE_GB}G swap file enabled (swappiness=10)."
  fi
else
  ok "RAM is $((TOTAL_RAM_KB / 1024)) MB (>= 16 GB); swap not required."
fi

# 4. Configure UFW firewall (SSH 22, HTTP 80, HTTPS 443)
info "4/6: Configuring UFW firewall..."
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp comment 'SSH'
sudo ufw allow 80/tcp comment 'HTTP (Caddy / ACME)'
sudo ufw allow 443/tcp comment 'HTTPS (Caddy)'
sudo ufw allow 443/udp comment 'HTTP/3 QUIC (Caddy)'
sudo ufw --force enable
ok "UFW active (22/tcp, 80/tcp, 443/tcp, 443/udp)."

# 5. Prepare application, release state, and backup directories (outside git)
info "5/6: Preparing $APP_DIR, $STATE_DIR, and $BACKUP_DIR..."
sudo mkdir -p "$APP_DIR" "$STATE_DIR" "$BACKUP_DIR"
sudo chown -R "$USER:$USER" "$APP_DIR" "$STATE_DIR" "$BACKUP_DIR"

if [[ ! -d "$APP_DIR/.git" ]]; then
  git clone "$REPO_URL" "$APP_DIR"
  ok "Cloned repository into $APP_DIR."
else
  git -C "$APP_DIR" fetch origin
  ok "Repository already exists in $APP_DIR (fetched origin)."
fi

chmod +x "$APP_DIR"/deploy/*.sh "$APP_DIR"/scripts/*.sh 2>/dev/null || true

# 6. Create .env.prod ONLY if it does not exist (NEVER overwrite!)
info "6/6: Checking $APP_DIR/.env.prod..."
ENV_FILE="$APP_DIR/.env.prod"
if [[ -f "$ENV_FILE" ]]; then
  ok "Existing $ENV_FILE preserved (not overwritten)."
else
  cp "$APP_DIR/.env.prod.example" "$ENV_FILE"
  RAND_PW="$(openssl rand -hex 24)"
  sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=${RAND_PW}|" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  ok "Created $ENV_FILE with generated 48-char POSTGRES_PASSWORD (chmod 600)."
fi

echo ""
ok "Server setup complete!"
echo "Next steps:"
echo "  1. Log out and back in if you were just added to the docker group."
echo "  2. Review $ENV_FILE (APP_HOST=logistics.uyol.app, ACME_EMAIL, GHCR_TOKEN if packages are private, S3_BACKUP_BUCKET optional)."
echo "  3. Point a SINGLE DNS A record: logistics.uyol.app -> EC2 Elastic IP (do NOT touch uyol.app or api.uyol.app; no wildcard)."
echo "  4. Run first deployment:  cd $APP_DIR && ./scripts/deploy.sh first-run"
echo "  5. Enable daily backup cron (see DEPLOY_AWS.md)."
