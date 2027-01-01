#!/usr/bin/env bash
# One command to bring mail.dejoiy.com up to date (run as root on the server):
#   bash /opt/mail-dejoiy/deploy/update.sh
# Pulls the deploy branch, restarts the app, checks it, and switches on admin-mail.dejoiy.com
# once that name points at this server (nginx name + certificate). Safe to run again.
set -euo pipefail
BRANCH=fix/dejoiy-mail-completion
APP=/opt/mail-dejoiy
ADMIN_HOST=admin-mail.dejoiy.com

cd "$APP"
echo "== Updating code"
git pull --ff-only origin "$BRANCH"
git log --oneline -1

echo "== Restarting Dejoiy Mail"
systemctl restart dmail
for i in $(seq 1 20); do
  curl -fsS http://127.0.0.1:8080/api/config >/dev/null 2>&1 && break
  sleep 1
done
curl -fsS http://127.0.0.1:8080/api/config && echo
systemctl is-active --quiet dmail && echo "dmail: running"

echo "== Attachments: 25 MB in the mail, bigger files as a link (up to 2 GB)"
CONF=$(grep -l "server_name mail.dejoiy.com" /etc/nginx/sites-enabled/* | head -1 || true)
if [ -n "$CONF" ] && ! grep -q "location /api/bigfile" "$CONF"; then
  cp "$CONF" "/root/$(basename "$CONF").bak.$(date +%s)"
  sed -i --follow-symlinks 's/client_max_body_size 22m;/client_max_body_size 40m;/' "$CONF"
  # the new locations go in the HTTPS block, right after its body-size line
  sed -i --follow-symlinks '/client_max_body_size 40m;/a\
 location /api/bigfile { client_max_body_size 2g; proxy_request_buffering off; proxy_read_timeout 3600s; proxy_send_timeout 3600s; proxy_pass http://127.0.0.1:8080; proxy_set_header Host $host; proxy_set_header X-Real-IP $remote_addr; }\
 location /f/ { proxy_buffering off; proxy_read_timeout 3600s; proxy_pass http://127.0.0.1:8080; proxy_set_header Host $host; proxy_set_header X-Real-IP $remote_addr; }' "$CONF"
  if nginx -t 2>/dev/null; then systemctl reload nginx; echo "nginx: bigger uploads on"; else cp "/root/$(ls -t /root | grep "$(basename "$CONF").bak" | head -1)" "$CONF"; echo "nginx refused the change; kept the old file"; fi
fi
echo "== Faster loading: HTTP/2, compressed files, cached app files"
CONF=$(grep -l "server_name mail.dejoiy.com" /etc/nginx/sites-enabled/* | head -1 || true)
if [ -n "$CONF" ] && ! grep -q "gzip_proxied" "$CONF"; then
  cp "$CONF" "/root/$(basename "$CONF").speed.bak"
  sed -i --follow-symlinks 's/listen 443 ssl;/listen 443 ssl http2;/; s/listen \[::\]:443 ssl;/listen [::]:443 ssl http2;/' "$CONF"
  sed -i --follow-symlinks '/client_max_body_size 40m;/a\
 gzip on; gzip_proxied any; gzip_comp_level 5; gzip_min_length 1024; gzip_types text/css application/javascript text/javascript application/json image/svg+xml text/plain;\
 location ~* ^/(js|css|assets)/ { proxy_pass http://127.0.0.1:8080; proxy_set_header Host $host; proxy_set_header X-Real-IP $remote_addr; proxy_hide_header Cache-Control; add_header Cache-Control "private, max-age=86400"; }' "$CONF"
  if nginx -t 2>/dev/null; then systemctl reload nginx; echo "nginx: HTTP/2 + gzip + caching on"; else cp "/root/$(basename "$CONF").speed.bak" "$CONF"; echo "nginx refused the speed settings; kept the old file"; fi
fi
for f in /etc/nginx/sites-enabled/dmail-custom-*.conf; do
  [ -e "$f" ] && grep -q "client_max_body_size 22m;" "$f" && sed -i --follow-symlinks 's/client_max_body_size 22m;/client_max_body_size 40m;/' "$f" && nginx -t 2>/dev/null && systemctl reload nginx || true
done
if [ -x /opt/zimbra/bin/zmprov ]; then
  # the mail server's own cap on a whole message (Zimbra's default is 10 MB, which left about 7 MB for files)
  CUR=$(timeout 60 su - zimbra -c "zmprov gcf zimbraMtaMaxMessageSize" 2>/dev/null | awk '{print $2}' || true)
  if [ "${CUR:-0}" -lt 36700160 ] 2>/dev/null; then
    # time-boxed: a mail-server command that hangs must never block the next deploys
    timeout 90 su - zimbra -c "zmprov mcf zimbraMtaMaxMessageSize 36700160 zimbraFileUploadMaxSize 36700160 zimbraMailContentMaxSize 36700160" \
      && timeout 90 su - zimbra -c "postfix reload" >/dev/null 2>&1 && echo "mail server: messages up to 35 MB (25 MB of files)" || echo "mail server limit: could not change it"
  fi
fi

echo "== Admin site ($ADMIN_HOST)"
SERVER_IP=$(curl -fsS4 --max-time 5 https://api.ipify.org || hostname -I | awk '{print $1}')
ADMIN_IP=$(getent ahostsv4 "$ADMIN_HOST" | awk 'NR==1{print $1}' || true)
if [ "$ADMIN_IP" != "$SERVER_IP" ]; then
  echo "Skipped: $ADMIN_HOST points to '${ADMIN_IP:-nothing}', this server is $SERVER_IP."
  echo "Add an A record: admin-mail -> $SERVER_IP, wait a few minutes, then run this script again."
else
  CONF=$(grep -l "server_name mail.dejoiy.com" /etc/nginx/sites-enabled/* | head -1)
  if ! grep -q "$ADMIN_HOST" "$CONF"; then
    cp "$CONF" "/root/$(basename "$CONF").bak.$(date +%s)"
    sed -i --follow-symlinks "s/server_name mail.dejoiy.com;/server_name mail.dejoiy.com $ADMIN_HOST;/" "$CONF"
  fi
  nginx -t && systemctl reload nginx
  if ! openssl x509 -in /etc/letsencrypt/live/mail.dejoiy.com/cert.pem -noout -text | grep -q "DNS:$ADMIN_HOST"; then
    certbot certonly --webroot -w /var/www/acme --cert-name mail.dejoiy.com -d mail.dejoiy.com -d "$ADMIN_HOST" \
      --expand --non-interactive --agree-tos --register-unsafely-without-email
    systemctl reload nginx
  fi
  curl -fsS -o /dev/null -w "https://$ADMIN_HOST -> %{http_code}\n" "https://$ADMIN_HOST/"
fi

echo "== Companies' own sign-in addresses"
# the app writes the verified list next to its session database; a root job gives each one a certificate
DB=$(grep '^SESSION_DB=' /etc/dmail/adapter.env | tail -1 | cut -d= -f2- || true)
HOSTS_FILE="$(dirname "${DB:-/var/lib/dmail/sessions.sqlite}")/custom-hosts.txt"
echo "*/10 * * * * root CUSTOM_HOSTS_FILE=$HOSTS_FILE bash $APP/deploy/custom-hosts.sh >> /var/log/dmail-custom-hosts.log 2>&1" > /etc/cron.d/dmail-custom-hosts
CUSTOM_HOSTS_FILE="$HOSTS_FILE" bash "$APP/deploy/custom-hosts.sh" || true

echo "== Which domains use Dejoiy's SES"
# the app writes the list next to its session database; a root job turns it into the mail system's table
SES_FILE="$(dirname "${DB:-/var/lib/dmail/sessions.sqlite}")/ses-domains.txt"
echo "*/2 * * * * root SES_DOMAINS_FILE=$SES_FILE bash $APP/deploy/outgoing-mail.sh >> /var/log/dmail-outgoing.log 2>&1" > /etc/cron.d/dmail-outgoing
SES_DOMAINS_FILE="$SES_FILE" bash "$APP/deploy/outgoing-mail.sh" || true
[ -f /etc/dmail/ses-relay ] || echo "Every domain still sends through SES. To keep SES for Dejoiy's domains only: bash $APP/deploy/outgoing-mail.sh --switch"

echo "== Mailbox signatures kept in the repo"
bash "$APP/deploy/signatures.sh" || true

echo "== Public check"
curl -fsS -o /dev/null -w "https://mail.dejoiy.com/home -> %{http_code}\n" https://mail.dejoiy.com/home
echo "Done. Open https://mail.dejoiy.com/home and press Ctrl+F5."

# the timer runs a copy of the auto-update script kept in /root: keep that copy current
[ -f /root/dmail-auto-update.sh ] && cp "$APP/deploy/auto-update.sh" /root/dmail-auto-update.sh || true
