#!/bin/sh
# Self-signed certificate for the relay, valid for the phone's LAN address, so the PICO Browser
# can open https://<ip>:8791/ (accept the warning once). Usage: make-cert.sh IP [OUT_DIR]
set -eu
ip=${1:?usage: make-cert.sh LAN_IP [OUT_DIR]}
out=${2:-$HOME/.config/ozvena}
mkdir -p "$out"
umask 077
openssl req -x509 -newkey rsa:2048 -nodes -days 825 -subj "/CN=Ozvena relay" \
  -addext "subjectAltName=IP:$ip,DNS:localhost" \
  -keyout "$out/relay-key.pem" -out "$out/relay-cert.pem" 2>/dev/null
echo "cert: $out/relay-cert.pem"
echo "key:  $out/relay-key.pem"
