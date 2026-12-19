#!/bin/sh
# ozvena-collect.sh: measure Wi-Fi signal strength and send it to the Ozvena relay through Join.
#
# Runs on an OpenWrt router (busybox sh, iw), in Termux on an Android phone, or on any Linux box.
# Every --every seconds it reads RSSI; every --batch readings it sends one Join push with the text
# "ozvena=:=<json>" to the relay tablet, where Tasker hands it to relay/ozvena-relay.mjs.
#
#   ozvena-collect.sh --device "T Tablet 2" [options]
#
# Sources (--source, default auto):
#   iw       router or Linux AP: signal of every associated station (iw dev IF station dump).
#            Movement between the router and a phone shows up as RSSI fluctuation of that phone.
#   termux   Android with Termux:API: RSSI of this phone's own connection (termux-wifi-connectioninfo).
#   dumpsys  Android through adb or root: RSSI from "dumpsys wifi" (command in $DUMPSYS).
#
# Options:
#   --device ID|NAME   Join device that receives the pushes (or $OZVENA_DEVICE). Required unless --dry-run.
#   --src NAME         name of this sensor in Ozvena (default: hostname)
#   --link NAME        link name for termux/dumpsys (default: wifi)
#   --iface IF         iw interface; repeatable (default: every interface from "iw dev")
#   --aliases FILE     lines "MAC name"; with it, iw reports only the listed stations under those names
#   --every SEC        seconds between readings (default 1)
#   --batch N          readings per push (default 10; one push every 10 s)
#   --count N          stop after N batches, exit nonzero if any failed (default 0: continuous)
#   --key-file FILE    file with the Join API key (default: $JOIN_API_KEY, then join-mcp's secrets.json)
#   --dry-run          print each message instead of sending it
#
# Names are limited to letters, digits, "_", "." and "-" (max 32). The API key is never printed.
set -u

say() { printf 'ozvena-collect: %s\n' "$*" >&2; }
die() { say "$*"; exit 1; }

source_kind=auto src=$(hostname 2>/dev/null || echo sensor) link=wifi ifaces='' aliases=''
every=1 batch=10 count=0 key_file='' dry=0 device=${OZVENA_DEVICE:-}
while [ $# -gt 0 ]; do
  case $1 in
    --source) source_kind=${2:?}; shift ;;
    --device) device=${2:?}; shift ;;
    --src) src=${2:?}; shift ;;
    --link) link=${2:?}; shift ;;
    --iface) ifaces="$ifaces ${2:?}"; shift ;;
    --aliases) aliases=${2:?}; shift ;;
    --every) every=${2:?}; shift ;;
    --batch) batch=${2:?}; shift ;;
    --count) count=${2:?}; shift ;;
    --key-file) key_file=${2:?}; shift ;;
    --dry-run) dry=1 ;;
    -h|--help) sed -n '2,/^set -u/p' "$0" | sed '$d; s/^# \{0,1\}//'; exit 0 ;;
    *) die "unknown option $1 (see --help)" ;;
  esac
  shift
done

valid_name() { case $1 in ''|*[!A-Za-z0-9_.-]*) return 1 ;; esac; [ ${#1} -le 32 ]; }
valid_name "$src" || src=$(printf '%s' "$src" | tr -c 'A-Za-z0-9_.-' '-' | cut -c1-32)
valid_name "$link" || die "--link: letters, digits, _ . - only"
case $batch in ''|*[!0-9]*) die "--batch must be a number" ;; esac
case $count in ''|*[!0-9]*) die "--count must be a number" ;; esac
if [ "$batch" -lt 1 ] || [ "$batch" -gt 120 ]; then die "--batch must be 1..120"; fi
[ -z "$aliases" ] || [ -r "$aliases" ] || die "cannot read $aliases"
dt_ms=$(awk -v s="$every" 'BEGIN{ if (s ~ /^[0-9]+([.][0-9]+)?$/) printf "%d", s*1000; else print 0 }')
if [ "$dt_ms" -lt 50 ] || [ "$dt_ms" -gt 60000 ]; then die "--every must be 0.05..60 s"; fi
# Some OpenWrt BusyBox builds support integer sleep only. Never spin on an invalid delay.
if [ $((dt_ms % 1000)) -eq 0 ]; then
  every=$((dt_ms / 1000))
elif ! sleep 0.001 2>/dev/null; then
  die "sleep needs whole seconds here: use --every 1 or install fractional sleep"
fi

if [ "$source_kind" = auto ]; then
  if command -v iw >/dev/null 2>&1 && iw dev 2>/dev/null | grep -q Interface; then source_kind=iw
  elif command -v termux-wifi-connectioninfo >/dev/null 2>&1; then source_kind=termux
  else source_kind=dumpsys; fi
fi
case $source_kind in
  iw) command -v iw >/dev/null || die "iw missing: install iw on the router" ;;
  termux) command -v termux-wifi-connectioninfo >/dev/null || die "install termux-api and the Termux:API app" ;;
  dumpsys)
    dumpsys_cmd=${DUMPSYS:-dumpsys}
    command -v "${dumpsys_cmd%% *}" >/dev/null || die "dumpsys unavailable: use authorized adb or Termux:API" ;;
  *) die "--source: iw, termux or dumpsys" ;;
esac
if [ "$source_kind" = iw ] && [ -z "$ifaces" ]; then
  ifaces=$(iw dev 2>/dev/null | awk '$1=="Interface"{print $2}')
  [ -n "$ifaces" ] || die "iw: no wireless interface"
fi

# One reading: lines "name dBm".
sample() {
  case $source_kind in
    iw)
      for i in $ifaces; do iw dev "$i" station dump 2>/dev/null; done |
        awk -v aliases="$aliases" '
          BEGIN { if (aliases != "") while ((getline l < aliases) > 0) { split(l, f, /[ \t]+/); if (f[1] != "") alias[tolower(f[1])] = f[2] } }
          $1 == "Station" { mac = tolower($2) }
          $1 == "signal:" && mac != "" {
            if (aliases != "") { if (!(mac in alias)) next; name = alias[mac] }
            else { n = split(mac, o, ":"); name = "sta-" o[n-1] o[n] }
            print name, $2; mac = ""
          }' ;;
    termux)
      v=$(timeout 10 termux-wifi-connectioninfo 2>/dev/null | sed -n 's/.*"rssi"[[:space:]]*:[[:space:]]*\(-\{0,1\}[0-9][0-9]*\).*/\1/p' | head -n 1)
      [ -n "$v" ] && echo "$link $v" ;;
    dumpsys)
      # The command may include an adb prefix.
      # shellcheck disable=SC2086
      v=$($dumpsys_cmd wifi 2>/dev/null | sed -n 's/.*RSSI: \(-[0-9][0-9]*\).*/\1/p' | head -n 1)
      [ -n "$v" ] && echo "$link $v" ;;
  esac
}

# Lines "tick name dBm" to a v1 message; empty output when nothing valid was read.
to_json() {
  awk -v n="$batch" -v src="$src" -v t="$1" -v dt="$dt_ms" '
    $2 ~ /^[A-Za-z0-9_.-]+$/ && length($2) <= 32 && $3 ~ /^-?[0-9]+$/ && $3 + 0 >= -120 && $3 + 0 <= 0 {
      if (!($2 in seen)) { if (k >= 16) next; seen[$2] = 1; names[++k] = $2 }
      v[$2 SUBSEP $1] = $3 + 0
    }
    END {
      if (!k) exit
      printf "{\"v\":1,\"src\":\"%s\",\"t\":%s,\"dt\":%s,\"rssi\":{", src, t, dt
      for (j = 1; j <= k; j++) {
        printf "%s\"%s\":[", (j > 1 ? "," : ""), names[j]
        for (i = 0; i < n; i++) printf "%s%s", (i ? "," : ""), ((names[j] SUBSEP i) in v ? v[names[j] SUBSEP i] : "null")
        printf "]"
      }
      print "}}"
    }'
}

urlencode() {
  printf '%s' "$1" | awk 'BEGIN { for (i = 1; i < 128; i++) ord[sprintf("%c", i)] = i }
    { for (i = 1; i <= length($0); i++) { c = substr($0, i, 1)
        if (c ~ /[A-Za-z0-9_.~-]/) printf "%s", c; else printf "%%%02X", ord[c] } }'
}

api_key() {
  if [ -n "$key_file" ]; then tr -d ' \r\n' < "$key_file"; return; fi
  if [ -n "${JOIN_API_KEY:-}" ]; then printf '%s' "$JOIN_API_KEY"; return; fi
  f=${JOIN_MCP_HOME:-$HOME/.config/join-mcp}/secrets.json
  [ -r "$f" ] && sed -n 's/.*"apiKey"[^"]*"\([^"]*\)".*/\1/p' "$f" | head -n 1
}

fetch() {
  # curl reads the URL on stdin to keep the key out of the process list.
  if command -v curl >/dev/null 2>&1; then printf 'url = "%s"\n' "$1" | curl -q -fsS --max-time 20 --config -
  elif command -v uclient-fetch >/dev/null 2>&1; then uclient-fetch -q -T 20 -O - "$1"
  else wget -q -T 20 -O - "$1"; fi
}

push() {
  case $device in
    shared.*|[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]*) target="deviceId=$(urlencode "$device")" ;;
    *) target="deviceNames=$(urlencode "$device")" ;;
  esac
  reply=$(fetch "${JOIN_API:-https://joinjoaomgcd.appspot.com}/_ah/api/messaging/v1/sendPush?apikey=$(urlencode "$key")&$target&text=$(urlencode "ozvena=:=$1")" 2>/dev/null) || return 1
  printf '%s' "$reply" | grep -q '"success" *: *true'
}

if [ "$dry" = 0 ]; then
  command -v curl >/dev/null || command -v uclient-fetch >/dev/null || command -v wget >/dev/null ||
    die "install curl or uclient-fetch with TLS support"
  [ -n "$device" ] || die "--device (or OZVENA_DEVICE) is required: the Join device running the relay"
  key=$(api_key)
  [ -n "$key" ] || die "no Join API key: set JOIN_API_KEY, --key-file, or run 'npx -y mcp-server-join setup'"
fi

tmp=$(mktemp "${TMPDIR:-/tmp}/ozvena.XXXXXX") || die "mktemp failed"
trap 'rm -f "$tmp"' EXIT
trap 'exit 1' INT TERM
say "source $source_kind, sensor '$src', a push every $batch readings of ${every}s"
sent=0 failed=0
while :; do
  : > "$tmp"
  i=0
  while [ "$i" -lt "$batch" ]; do
    sample | sed "s/^/$i /" >> "$tmp"
    i=$((i + 1))
    if [ "$i" -lt "$batch" ]; then sleep "$every" || die "sleep failed"; fi
  done
  msg=$(to_json "$(date +%s)000" < "$tmp")
  if [ -z "$msg" ]; then
    failed=1
    case $source_kind in
      iw) say "no valid RSSI: check iw permissions, interface, connected stations and alias MACs" ;;
      termux) say "no valid RSSI: check Wi-Fi, Termux:API, location and nearby devices permissions" ;;
      dumpsys) say "no valid RSSI: check Wi-Fi, adb authorization or dumpsys permissions" ;;
    esac
  elif [ "$dry" = 1 ]; then
    printf '%s\n' "$msg"
  elif push "$msg"; then
    say "sent $(printf '%s' "$msg" | grep -o '"[A-Za-z0-9_.-]*":\[' | wc -l | tr -d ' ') link(s)"
  else
    failed=1
    say "Join push failed (check the key, the device name and the network)"
  fi
  sent=$((sent + 1))
  [ "$count" -gt 0 ] && [ "$sent" -ge "$count" ] && break
  sleep "$every" || die "sleep failed"
done
exit "$failed"
