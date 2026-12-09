#!/usr/bin/env bash
# Start the PICO gateway next to android-assistant (in the phone's Debian PRoot).
#
#   gateway/pico-gateway.sh setup   # make the token, print the tailscale serve command
#   gateway/pico-gateway.sh run     # foreground
#   gateway/pico-gateway.sh token   # print the token (to provision the headset)
#   gateway/pico-gateway.sh objects                          # list room anchors
#   gateway/pico-gateway.sh prop <id> mqtt_topic=zigbee2mqtt/lampa/set [name=Lampa] [notes=...]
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
  objects)
    curl -sf -H "Authorization: Bearer $(cat "$TOKEN_FILE")" "http://127.0.0.1:$PORT/v1/objects" |
      python3 -c 'import json,sys
for o in json.load(sys.stdin)["objects"]:
    print(o["id"], o["type"].ljust(10), o["name"], o.get("props", {}))'
    ;;
  prop)
    id=${2:?object id}; shift 2
    body=$(python3 -c 'import json,sys
props, top = {}, {}
for kv in sys.argv[1:]:
    k, _, v = kv.partition("=")
    (top if k in ("name", "type") else props)[k] = v
print(json.dumps(dict(top, props=props)))' "$@")
    curl -sf -X PUT -H "Authorization: Bearer $(cat "$TOKEN_FILE")" -H "Content-Type: application/json" \
      --data "$body" "http://127.0.0.1:$PORT/v1/objects/$id" && echo
    ;;
  *) sed -n '2,9p' "$0"; exit 2 ;;
esac
