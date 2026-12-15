#!/usr/bin/env bash
# U YOL ERP — 1-Command AWS EC2 (Ubuntu 24.04) Bootstrap Script
set -euo pipefail

APP_DIR="/opt/uyol-erp"
REPO_URL="https://github.com/ugurluyol/ERP.git"

echo "=== 1. Installing Docker & Docker Compose Plugin ==="
sudo apt-get update -y
sudo apt-get install -y ca-certificates curl gnupg git ufw
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi

echo "=== 2. Configuring Firewall (SSH 22, HTTP 80, HTTPS 443) ==="
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp
sudo ufw --force enable

echo "=== 3. Preparing $APP_DIR ==="
sudo mkdir -p "$APP_DIR"
sudo chown -R "$USER:$USER" "$APP_DIR"
if [ ! -d "$APP_DIR/.git" ]; then
  git clone "$REPO_URL" "$APP_DIR"
else
  cd "$APP_DIR" && git pull origin main
fi

cd "$APP_DIR"
if [ ! -f ".env.prod" ]; then
  cp .env.prod.example .env.prod
  # Generate a strong random Postgres password automatically
  RAND_PW=$(openssl rand -hex 20)
  sed -i "s/CHANGE_ME_TO_A_STRONG_PASSWORD_2026/$RAND_PW/g" .env.prod
  echo "Created .env.prod with a strong random PostgreSQL password."
fi

echo ""
echo "=== DONE! Next steps ==="
echo "1. Verify .env.prod (BASE_DOMAIN=uyol.app, ACME_EMAIL=admin@uyol.app)"
echo "2. Point DNS: uyol.app -> EC2 Elastic IP  AND  *.uyol.app -> EC2 Elastic IP"
echo "3. Start the platform: docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build"
echo "4. Add GitHub Secrets (EC2_HOST, EC2_USER, EC2_SSH_KEY) for automatic deploy on every git push!"
