#!/bin/sh
# Check ~/Desktop/TNSS fresh pics every 2 minutes from a login session
# that is allowed to read the Desktop. LaunchAgents are not.
set -u

export HOME="${HOME:-/Users/henrikkurschner}"
DIR="$HOME/Library/Application Support/SoulSearchers"
PIDFILE="$DIR/startup-pics-session.pid"
LOG="$HOME/Library/Logs/soulsearchers-startup-pics.log"
RUNNER="$DIR/startup-pics-runner/scripts/pickup-startup-pics.sh"

mkdir -p "$DIR" "$(dirname "$LOG")"

if [ -f "$PIDFILE" ]; then
  old=$(cat "$PIDFILE" 2>/dev/null || true)
  if [ -n "${old:-}" ] && kill -0 "$old" 2>/dev/null; then
    cmd=$(ps -p "$old" -o command= 2>/dev/null || true)
    case "$cmd" in
      *startup-pics-session.sh*) exit 0 ;;
    esac
  fi
fi

echo $$ > "$PIDFILE"
trap 'rm -f "$PIDFILE"' EXIT INT TERM

while true; do
  /bin/sh "$RUNNER" || true
  sleep 120
done
