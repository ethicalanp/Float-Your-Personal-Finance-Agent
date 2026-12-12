#!/usr/bin/env bash
set -euo pipefail

# Idempotent Ubuntu 24.04/22.04 bootstrap for Float single-server Docker Compose host.
# Run as root: sudo bash scripts/server/bootstrap.sh

DEPLOY_USER="${DEPLOY_USER:-deploy}"
ALLOW_SSH="${ALLOW_SSH:-false}" # Set ALLOW_SSH=true only if not using AWS SSM Session Manager

export DEBIAN_FRONTEND=noninteractive

apt-get update -y
apt-get install -y --no-install-recommends \
  ca-certificates \
  curl \
  gnupg \
  lsb-release \
  ufw \
  unattended-upgrades \
  apt-listchanges

# 1. Install Docker Engine & Compose plugin (idempotent)
if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  . /etc/os-release
  curl -fsSL "https://download.docker.com/linux/${ID}/gpg" -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo \
    "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/${ID} ${VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi

# 2. Configure Docker log rotation
mkdir -p /etc/docker
cat <<'EOF' > /etc/docker/daemon.json
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "10m",
    "max-file": "5"
  }
}
EOF
systemctl enable --now docker
systemctl reload docker || systemctl restart docker

# 3. Create non-root deploy user & /opt/float directory
if ! id -u "${DEPLOY_USER}" >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash "${DEPLOY_USER}"
fi
usermod -aG docker "${DEPLOY_USER}"
mkdir -p /opt/float /var/backups/float
chown root:root /opt/float
chmod 750 /opt/float

# 4. Configure 2 GB swap (idempotent)
if ! swapon --show | grep -q '/swapfile'; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  if ! grep -q '^/swapfile ' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
fi

# 5. Configure unattended security upgrades
dpkg-reconfigure -f noninteractive unattended-upgrades

# 6. Configure UFW firewall (only 80 and 443; SSH only when explicitly requested)
ufw --force reset
ufw default deny incoming
ufw default allow outgoing
ufw allow 80/tcp
ufw allow 443/tcp
if [ "${ALLOW_SSH}" = "true" ]; then
  ufw allow 22/tcp
fi
ufw --force enable

echo "Bootstrap complete. Place production secrets in /opt/float/.env (root-owned, chmod 600)."
