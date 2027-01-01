#!/usr/bin/env bash
# Runs every 2 minutes from dmail-auto-update.timer: when GitHub has a new commit on the deploy branch,
# brings mail.dejoiy.com up to date with update.sh. Nothing happens when nothing changed.
# Logs: journalctl -u dmail-auto-update -n 50
set -euo pipefail
BRANCH=${BRANCH:-fix/dejoiy-mail-completion}
APP=${APP:-/opt/mail-dejoiy}
exec 9>/run/dmail-auto-update.lock
flock -n 9 || { echo "Skipped: an earlier update still holds the lock (see: fuser -v /run/dmail-auto-update.lock)"; exit 0; }
cd "$APP"
git fetch -q origin "$BRANCH"
remote=$(git rev-parse "origin/$BRANCH")
[ "$remote" = "$(git rev-parse HEAD)" ] && exit 0
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Not updating: files in $APP were changed by hand (git status). Commit or undo them first."; exit 1
fi
# commits made only on this server: fine when GitHub already has the same change (a cherry-pick), else stop
if git cherry "origin/$BRANCH" HEAD | grep -q '^+'; then
  echo "Not updating: this server has commits GitHub doesn't have:"; git cherry -v "origin/$BRANCH" HEAD | grep '^+'
  echo "Push them to GitHub (git push origin HEAD:$BRANCH) and the next run updates."; exit 1
fi
echo "New commit $remote on $BRANCH: updating"
git checkout -q "$BRANCH" 2>/dev/null || true
git reset -q --hard "origin/$BRANCH"
bash deploy/update.sh 9>&-   # the lock stays with this script only: a helper left running can never block later updates
