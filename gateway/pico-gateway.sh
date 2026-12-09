#!/usr/bin/env bash
# Start the PICO gateway next to android-assistant (in the phone's Debian PRoot).
#
#   gateway/pico-gateway.sh setup   # make the token, print the tailscale serve command
#   gateway/pico-gateway.sh run     # foreground
#   gateway/pico-gateway.sh token   # print the token (to provision the headset)
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
CONF=${PICO_GW_CONF_DIR:-$HOME/.config/vrassist}
TOKEN_FILE=$CONF/pico-token
PORT=${PICO_GW_PORT:-8790}
TS_NAME=${PICO_GW_TS_NAME:-}   # e.g. phone.tailnet-name.ts.net; read from `tailscale status --json` if empty

ts_name() {
  [ -n "$TS_NAME" ] && { echo "$TS_NAME"; return; }
  tailscale status --json 2>/dev/null | python3 -c 'import json,sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))' 2>/dev/null || true
}

case ${1:-run} in
  setup)
    (umask 077; mkdir -p "$CONF"; [ -s "$TOKEN_FILE" ] || openssl rand -hex 32 >"$TOKEN_FILE")
    name=$(ts_name)
    echo "token: $TOKEN_FILE"
    echo "next, once:  tailscale serve --bg --https=443 http://127.0.0.1:$PORT"
    echo "then open:   https://${name:-<phone>.<tailnet>.ts.net}/  in the PICO browser"
    ;;
  token) cat "$TOKEN_FILE" ;;
  run)
    name=$(ts_name)
    exec python3 -I "$HERE/pico_gateway.py" --host 127.0.0.1 --port "$PORT" \
      --allowed-hosts "127.0.0.1,localhost${name:+,$name}" --token-file "$TOKEN_FILE" "${@:2}"
    ;;
  *) sed -n '2,7p' "$0"; exit 2 ;;
esac
