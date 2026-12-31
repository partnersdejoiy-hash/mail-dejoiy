#!/usr/bin/env bash
# One-time setup (as root):  bash /opt/mail-dejoiy/deploy/install-auto-update.sh
# After this, every push to GitHub goes live on mail.dejoiy.com within a few minutes.
# Turn it off: systemctl disable --now dmail-auto-update.timer
set -euo pipefail
APP=${APP:-/opt/mail-dejoiy}
cat > /etc/systemd/system/dmail-auto-update.service <<EOF
[Unit]
Description=Update Dejoiy Mail from GitHub when there is a new commit
After=network-online.target
[Service]
Type=oneshot
ExecStart=/bin/bash $APP/deploy/auto-update.sh
TimeoutStartSec=20min
EOF
cat > /etc/systemd/system/dmail-auto-update.timer <<'EOF'
[Unit]
Description=Check GitHub for Dejoiy Mail updates every 2 minutes
[Timer]
OnBootSec=3min
OnUnitInactiveSec=2min
[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now dmail-auto-update.timer
systemctl start dmail-auto-update.service || true
journalctl -u dmail-auto-update -n 20 --no-pager
echo "Auto-update is on. Logs: journalctl -u dmail-auto-update -f"
