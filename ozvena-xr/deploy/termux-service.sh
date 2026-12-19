#!/data/data/com.termux/files/usr/bin/sh
# Native Termux. Run once after a successful manual check.
set -eu
umask 077
root=$(cd "$(dirname "$0")/.." && pwd -P)
cfg="$HOME/.config/ozvena"
services="${PREFIX:?run in native Termux}/var/service"
boot="$HOME/.termux/boot"
command -v sv-enable >/dev/null || { echo "Install termux-services and reopen Termux" >&2; exit 1; }
[ "${SVDIR:-}" = "$services" ] || { echo "Reopen Termux to start termux-services" >&2; exit 1; }
case ${1:-} in
  relay)
    command -v node >/dev/null
    for f in relay-key.pem relay-cert.pem relay-token relay-host; do
      [ -s "$cfg/$f" ] || { echo "Missing $cfg/$f" >&2; exit 1; }
    done
    ;;
  phone)
    command -v termux-wifi-connectioninfo >/dev/null
    case ${2:-} in ''|*[!a-zA-Z0-9._-]*) echo "Provide a phone name" >&2; exit 1 ;; esac
    [ "${#2}" -le 32 ] || exit 1
    [ -s "$cfg/join-key" ] || { echo "Missing $cfg/join-key" >&2; exit 1; }
    ;;
  *) echo "Usage: $0 relay | phone NAME" >&2; exit 1 ;;
esac
name="ozvena-$1"
dir="$services/$name"
mkdir -p "$boot" "$dir"
touch "$dir/down"
printf '%s\n' "$root" > "$dir/root"
if [ "$1" = phone ]; then printf '%s\n' "$2" > "$dir/source"; fi
cat > "$dir/run.new" <<'RUN'
#!/data/data/com.termux/files/usr/bin/sh
set -eu
cfg="$HOME/.config/ozvena"
root=$(cat root)
if [ -f source ]; then
  exec sh "$root/collect/ozvena-collect.sh" --source termux --src "$(cat source)" \
    --key-file "$cfg/join-key" --device "T Tablet 2" --every 1 --batch 10
fi
exec node "$root/relay/ozvena-relay.mjs" --host "$(cat "$cfg/relay-host")" \
  --cert "$cfg/relay-cert.pem" --key "$cfg/relay-key.pem"
RUN
chmod 700 "$dir/run.new"
mv "$dir/run.new" "$dir/run"
cat > "$boot/ozvena-services" <<'BOOT'
#!/data/data/com.termux/files/usr/bin/sh
termux-wake-lock
. "$PREFIX/etc/profile.d/start-services.sh"
BOOT
chmod 700 "$boot/ozvena-services"
# runsvdir checks for new service directories every five seconds.
tries=0
while [ ! -p "$dir/supervise/control" ]; do
  tries=$((tries+1))
  [ "$tries" -le 10 ] || { echo "Check service-daemon in Termux" >&2; exit 1; }
  sleep 1
done
sv-enable "$name"
sv status "$name"
