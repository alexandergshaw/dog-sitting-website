#!/usr/bin/env bash
set -euo pipefail
# Isolate assistive technology and audio from any user's desktop.
if [[ ${1:-} != --desktop ]]; then
  export XDG_RUNTIME_DIR=$(mktemp -d)
  export XDG_CONFIG_HOME="$XDG_RUNTIME_DIR/config"
  export XDG_CACHE_HOME="$XDG_RUNTIME_DIR/cache"
  export PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}"
  export XDG_CURRENT_DESKTOP=GNOME GTK_MODULES=gail:atk-bridge
  exec dbus-run-session -- xvfb-run -a -s '-screen 0 1280x900x24' bash "$0" --desktop
fi
mkdir -p "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME" test-results/orca
log="$XDG_RUNTIME_DIR/orca.log"
gsettings set org.gnome.desktop.interface toolkit-accessibility true
gsettings set org.gnome.desktop.a11y.applications screen-reader-enabled true
pulseaudio --start --exit-idle-time=-1
pactl load-module module-null-sink sink_name=booking >/dev/null
pactl set-default-sink booking
speech-dispatcher -d
export E2E_SESSION_KEY="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("base64url"))')"
node e2e/server.mjs &
site=$!
orca --replace --debug-file="$log" >"$XDG_RUNTIME_DIR/reader.log" 2>&1 &
reader=$!
trap 'kill "$site" "$reader" 2>/dev/null || true; pulseaudio -k || true' EXIT
curl --fail --retry 12 --retry-connrefused --retry-delay 1 -sS http://127.0.0.1:3487/_fixture -o /dev/null
kill -0 "$reader" || { tail -12 "$XDG_RUNTIME_DIR/reader.log"; exit 1; }
node --experimental-loader ./src/tools/backlog/resolve-ts-hook.ts e2e/orca.mjs "$log"
