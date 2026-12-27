#!/usr/bin/env bash
# Turns an empty Ubuntu 24.04 machine into a Rolish server. Safe to run again, for example after
# a change to these files. It installs no secrets: see docs/SERVER.md for the steps after it.
#   sudo DEPLOY_PUBLIC_KEY="ssh-ed25519 AAAA…" deploy/server/setup.sh
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
[ "$(id -u)" = 0 ] || { echo 'Run this with sudo.' >&2; exit 1; }
# shellcheck source=/dev/null
. /etc/os-release
[ "$ID-$VERSION_ID" = ubuntu-24.04 ] || { echo 'This is for Ubuntu 24.04 only.' >&2; exit 1; }
export DEBIAN_FRONTEND=noninteractive
APT=(apt-get -y -q -o DPkg::Lock::Timeout=300)

echo '== Packages'
"${APT[@]}" update >/dev/null
"${APT[@]}" install ca-certificates curl gnupg openssh-server python3 sudo ufw unattended-upgrades >/dev/null
install -d -m 0755 /etc/apt/keyrings
repository() { # name, key address, the rest of the line
  curl -fsSL --retry 3 "$2" | gpg --dearmor --yes -o "/etc/apt/keyrings/rolish-$1.gpg"
  chmod 0644 "/etc/apt/keyrings/rolish-$1.gpg"
  echo "deb [signed-by=/etc/apt/keyrings/rolish-$1.gpg] $3" >"/etc/apt/sources.list.d/rolish-$1.list"
}
repository node https://deb.nodesource.com/gpgkey/nodesource.gpg.key \
  'https://deb.nodesource.com/node_24.x nodistro main'
repository caddy https://dl.cloudsmith.io/public/caddy/stable/gpg.key \
  'https://dl.cloudsmith.io/public/caddy/stable/deb/debian any-version main'
repository postgres https://www.postgresql.org/media/keys/ACCC4CF8.asc \
  "https://apt.postgresql.org/pub/repos/apt $VERSION_CODENAME-pgdg main"
# Ubuntu has its own, older Node.
printf 'Package: nodejs\nPin: origin deb.nodesource.com\nPin-Priority: 700\n' >/etc/apt/preferences.d/rolish-node
"${APT[@]}" update >/dev/null
"${APT[@]}" install nodejs caddy postgresql-client-17 >/dev/null

echo '== People and folders'
id rolish >/dev/null 2>&1 || useradd --system --user-group --no-create-home --home-dir /var/lib/rolish --shell /usr/sbin/nologin rolish
id rolish-backup >/dev/null 2>&1 || useradd --system --user-group --no-create-home --home-dir /var/lib/rolish-backups --shell /usr/sbin/nologin rolish-backup
id deploy >/dev/null 2>&1 || useradd --create-home --shell /bin/bash deploy
install -d -o root -g root -m 0755 /etc/rolish /usr/local/lib/rolish
install -d -o deploy -g deploy -m 0755 /srv/rolish /srv/rolish/releases
install -d -o rolish -g rolish -m 0755 /srv/rolish/site
install -d -o rolish -g rolish -m 0750 /var/lib/rolish /var/lib/rolish/storage
install -d -o rolish-backup -g rolish-backup -m 0700 /var/lib/rolish-backups

echo '== Programs and services'
install -o root -g root -m 0755 "$here"/bin/{receive,activate,prepare,backup,watch} /usr/local/lib/rolish/
install -o root -g root -m 0755 "$here/bin/rolish" /usr/local/sbin/rolish
install -o root -g root -m 0644 "$here/supabase-root.crt" /etc/rolish/supabase-root.crt
install -o root -g root -m 0644 "$here"/systemd/* /etc/systemd/system/
# The two things `deploy` may do as root, word for word.
sudoers=$(mktemp)
cat >"$sudoers" <<'T'
deploy ALL=(root) NOPASSWD: /usr/bin/systemctl start rolish-prepare.service, /usr/bin/systemctl restart rolish-web.service rolish-worker.service
T
visudo -cq -f "$sudoers"
install -o root -g root -m 0440 "$sudoers" /etc/sudoers.d/rolish-deploy
rm -f "$sudoers"
[ -f /etc/rolish/rolish.env ] || printf ':80 {\n\trespond "Not set up yet" 503\n}\n' >/etc/caddy/Caddyfile
# The web server tries again by itself: a port that is taken for a moment must not leave the site down.
install -d -o root -g root -m 0755 /etc/systemd/system/caddy.service.d
printf '[Unit]\nStartLimitIntervalSec=0\n[Service]\nRestart=on-failure\nRestartSec=3\n' >/etc/systemd/system/caddy.service.d/rolish.conf
systemctl daemon-reload
systemctl enable --quiet rolish-web.service rolish-worker.service caddy.service
systemctl enable --quiet --now rolish-backup.timer rolish-watch.timer
systemctl reload-or-restart caddy.service

echo '== Safety'
# GitHub's key can deliver a version and nothing else: no shell, no tunnels.
if [ -n "${DEPLOY_PUBLIC_KEY:-}" ]; then
  key=$(mktemp)
  printf '%s\n' "$DEPLOY_PUBLIC_KEY" >"$key"
  ssh-keygen -l -f "$key" >/dev/null || { echo 'DEPLOY_PUBLIC_KEY is not a key.' >&2; exit 1; }
  install -d -o root -g root -m 0755 /home/deploy/.ssh
  printf 'restrict,command="/usr/local/lib/rolish/receive" %s\n' "$DEPLOY_PUBLIC_KEY" >/home/deploy/.ssh/authorized_keys
  chmod 0644 /home/deploy/.ssh/authorized_keys
  rm -f "$key"
fi
printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin no\n' >/etc/ssh/sshd_config.d/10-rolish.conf
mkdir -p /run/sshd
sshd -t
systemctl try-reload-or-restart ssh.service
ufw allow 22/tcp >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443 >/dev/null
ufw default deny incoming >/dev/null
ufw --force enable >/dev/null
# Ubuntu's security fixes go in by themselves. A restart they need happens at 03:30 in India.
cat >/etc/apt/apt.conf.d/60rolish <<'T'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "22:00";
T
install -d /etc/systemd/journald.conf.d
printf '[Journal]\nSystemMaxUse=500M\nMaxRetentionSec=30day\n' >/etc/systemd/journald.conf.d/rolish.conf
systemctl restart systemd-journald.service

# Room for a busy moment on a 2 GB machine.
if [ -z "$(swapon --show --noheadings)" ]; then
  fallocate -l 2G /swapfile
  chmod 0600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
fi
echo "Ready: Node $(/usr/bin/node --version), $(caddy version | cut -d' ' -f1), $(/usr/lib/postgresql/17/bin/pg_dump --version)"
