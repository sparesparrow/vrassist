#!/bin/sh
# Self-signed certificate for the relay, valid for the phone's LAN address, so the PICO Browser
# can open https://<ip>:8791/ (accept the warning once). Usage: make-cert.sh IP [OUT_DIR]
set -eu
ip=${1:?usage: make-cert.sh LAN_IPV4 [OUT_DIR]}
if ! printf '%s\n' "$ip" | awk -F. '
  NF != 4 || NR != 1 {exit 1}
  {for (i=1;i<=4;i++) if ($i !~ /^[0-9]+$/ || $i>255 || $i ~ /^0[0-9]/) exit 1}
  $1 == 0 {exit 1}
'; then echo 'Use a specific LAN IPv4 address' >&2; exit 1; fi
out=${2:-$HOME/.config/ozvena}
umask 077
mkdir -p "$out"
openssl req -x509 -newkey rsa:2048 -nodes -days 825 -subj "/CN=Ozvena relay" \
  -addext "subjectAltName=IP:$ip,DNS:localhost" \
  -keyout "$out/relay-key.pem" -out "$out/relay-cert.pem" 2>/dev/null
printf '%s\n' "$ip" > "$out/relay-host"
echo "cert: $out/relay-cert.pem"
echo "key:  $out/relay-key.pem"
