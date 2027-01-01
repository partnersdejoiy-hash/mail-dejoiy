#!/bin/bash
# Puts the signatures kept in deploy/signatures/<mailbox>/ on those mailboxes: the card image is
# copied to the app's public signature images, then Zimbra gets the HTML and plain-text signature.
# Each one is set once per version of its files, so a later change made in the app's Settings stays.
set -u
APP=${APP:-/opt/mail-dejoiy}
DB=$(grep '^SESSION_DB=' /etc/dmail/adapter.env 2>/dev/null | tail -1 | cut -d= -f2-)
MEDIA="$(dirname "${DB:-/var/lib/dmail/sessions.sqlite}")/media"
[ -x /opt/zimbra/bin/zmprov ] || { echo "signatures: no zmprov here, skipped"; exit 0; }
for dir in "$APP"/deploy/signatures/*@*/; do
  [ -d "$dir" ] || continue
  box=$(basename "$dir"); gif="$dir/card.gif"; html="$dir/signature.html"; txt="$dir/signature.txt"
  [ -f "$gif" ] && [ -f "$html" ] && [ -f "$txt" ] || { echo "signatures: $box is missing a file"; continue; }
  stamp="/etc/dmail/signature-$box.sha"; sum=$(cat "$gif" "$html" "$txt" | sha256sum | cut -c1-64)
  [ "$(cat "$stamp" 2>/dev/null)" = "$sum" ] && continue
  name="$(md5sum "$gif" | cut -c1-32).gif"
  grep -q "/media/$name\"" "$html" || { echo "signatures: $box html does not point at $name"; continue; }
  install -d -o dmail -g dmail -m 700 "$MEDIA"
  install -o dmail -g dmail -m 600 "$gif" "$MEDIA/$name"
  printf 'signature:%s' "$box" > "$MEDIA/$name.owner"; chown dmail:dmail "$MEDIA/$name.owner"; chmod 600 "$MEDIA/$name.owner"
  # the text goes to zmprov as plain arguments (no shell quoting); the login-shell way is the fallback
  if timeout 90 runuser -u zimbra -- env HOME=/opt/zimbra /opt/zimbra/bin/zmprov ma "$box" \
       zimbraPrefMailSignatureHTML "$(tr -d '\n' < "$html")" zimbraPrefMailSignature "$(cat "$txt")" >/dev/null 2>&1; then ok=1
  elif ! grep -q "'" "$html" "$txt"; then
    cmd=$(mktemp); chmod 644 "$cmd"
    printf "ma %s zimbraPrefMailSignatureHTML '%s' zimbraPrefMailSignature '%s'\n" "$box" "$(tr -d '\n' < "$html")" "$(tr '\n' ' ' < "$txt")" > "$cmd"
    timeout 90 su - zimbra -c "zmprov < $cmd" >/dev/null 2>&1 && ok=1 || ok=0; rm -f "$cmd"
  else ok=0; fi
  if [ "$ok" = 1 ]; then echo "$sum" > "$stamp"; echo "signatures: $box set"; else echo "signatures: could not set $box"; fi
done
