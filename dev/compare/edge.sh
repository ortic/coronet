#!/bin/bash
# Starts Windows Edge from WSL without a window, with a profile folder of its own in the Windows temp folder
# (the Edge you use is not touched) and a remote-control port on this machine only. shot.mjs then takes its
# pictures there: Edge draws on the real graphics card, in seconds instead of minutes. It is started muted:
# the game's engine would otherwise be heard from a browser that nobody sees.
# Needs WSL's mirrored networking (localhost shared both ways).
#   edge.sh          start it if it is not already running (leave it running in the background)
#   edge.sh stop     close it again
#   edge.sh bench    a second one for speed measurements (bench2.mjs, ab.mjs): port 9334, a profile of its own,
#                    no frame-rate limit, a 1920x1080 window
#   edge.sh bench stop
#   FRESH=1 PORT=9335 edge.sh    one more with an empty profile: nothing is cached, so every shader is compiled anew
#                    and its warnings show in the console. It prints the profile's name: delete that folder in the
#                    Windows temp folder afterwards. Stop it with PORT=9335 edge.sh stop.
PROFILE=claude-sunday-drive-edge
SIZE=1280,720
EXTRA=
if [ "$1" = bench ]; then
  shift
  PORT=${PORT:-9334}
  PROFILE=claude-sunday-drive-edge-bench
  SIZE=1920,1080
  EXTRA="--disable-gpu-vsync --disable-frame-rate-limit"
fi
PORT=${PORT:-9333}
[ -n "$FRESH" ] && PROFILE="$PROFILE-fresh-$(date +%s)"
EDGE="/mnt/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
if [ "$1" = stop ]; then
  node --input-type=module -e "
    const v = await (await fetch('http://127.0.0.1:$PORT/json/version')).json();
    const ws = new WebSocket(v.webSocketDebuggerUrl);
    ws.onopen = () => { ws.send(JSON.stringify({ id: 1, method: 'Browser.close' })); setTimeout(() => process.exit(0), 500); };
  " 2>/dev/null || echo "not running"
  exit 0
fi
if curl -s -m 2 "http://127.0.0.1:$PORT/json/version" >/dev/null; then echo "already running on port $PORT"; exit 0; fi
TEMP_WIN=$(cd /mnt/c && cmd.exe /c "echo %TEMP%" 2>/dev/null | tr -d '\r')
[ -n "$FRESH" ] && echo "profile: $PROFILE"
cd /mnt/c || exit 1
exec "$EDGE" --headless=new --remote-debugging-port=$PORT --user-data-dir="$TEMP_WIN\\$PROFILE" \
  --no-first-run --no-default-browser-check --disable-extensions --disable-sync --disable-background-networking \
  --disable-component-update --mute-audio --window-size=$SIZE --ignore-gpu-blocklist $EXTRA about:blank
