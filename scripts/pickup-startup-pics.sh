#!/bin/sh
# Keep checking ~/Desktop/TNSS fresh pics.
# A new ride picture is copied into the live blog and becomes the newest
# home startup pic. Christoph's ride is never edited.
#
# macOS blocks LaunchAgents from reading Desktop. This script exits quietly
# in that case. A login-session loop (startup-pics-session.sh) is the check
# that can see the folder.
set -u

ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
export HOME="${HOME:-/Users/henrikkurschner}"
export PATH="/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
LOCKDIR="$HOME/Library/Application Support/SoulSearchers/startup-pics.lock"
DROP="$HOME/Desktop/TNSS fresh pics"
LOG="$HOME/Library/Logs/soulsearchers-startup-pics.log"

take_lock() {
  mkdir -p "$HOME/Library/Application Support/SoulSearchers"
  if mkdir "$LOCKDIR" 2>/dev/null; then
    return 0
  fi
  now=$(date +%s)
  mtime=$(stat -f %m "$LOCKDIR" 2>/dev/null || echo 0)
  if [ $((now - mtime)) -lt 900 ]; then
    exit 0
  fi
  rmdir "$LOCKDIR" 2>/dev/null || exit 0
  mkdir "$LOCKDIR" 2>/dev/null || exit 0
}

take_lock
trap 'rmdir "$LOCKDIR"' EXIT INT TERM

# LaunchAgents get "Operation not permitted" on Desktop and node then waits
# forever. Stop before starting node. The session loop can read the folder.
if ! /bin/ls "$DROP" >/dev/null 2>&1; then
  STAMP="$HOME/Library/Application Support/SoulSearchers/startup-pics-desktop-blocked"
  if [ ! -f "$STAMP" ]; then
    mkdir -p "$(dirname "$LOG")"
    echo "startup-pics: this helper cannot read the Desktop folder, so the login-session check does it" >> "$LOG"
    touch "$STAMP"
  fi
  exit 0
fi

SEEN="$HOME/Library/Application Support/SoulSearchers/startup-pics-session-ok"
if [ ! -f "$SEEN" ]; then
  mkdir -p "$(dirname "$LOG")"
  echo "startup-pics: checking $DROP every 2 minutes" >> "$LOG"
  touch "$SEEN"
fi

if [ -x /usr/local/bin/node ]; then
  NODE=/usr/local/bin/node
elif [ -x /opt/homebrew/bin/node ]; then
  NODE=/opt/homebrew/bin/node
else
  NODE=$(command -v node || true)
fi

if [ -z "${NODE:-}" ]; then
  echo "startup-pics: node is not installed" >&2
  exit 1
fi

"$NODE" "$ROOT/scripts/pickup-startup-pics.mjs" </dev/null
exit $?
