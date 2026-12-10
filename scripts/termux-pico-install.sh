#!/data/data/com.termux/files/usr/bin/bash
# Install the PICO apps from an Android phone, no computer needed.
# Phone ⇄ PICO 4 Ultra over a USB-C cable, adb runs in Termux via termux-adb (no root).
#
#   curl -fsSL https://raw.githubusercontent.com/sparesparrow/vrassist/pico-voice-client/scripts/termux-pico-install.sh | bash
#
# What it does:
#   1. installs unzip and termux-adb if missing (needs the Termux:API app, from F-Droid like Termux)
#   2. finds the APKs or the ZIPs from the "PICO 4 Ultra APK" page in Downloads, unzips them
#   3. checks each APK's SHA-256 against the build it expects
#   4. installs them on the headset with termux-adb install -r
#   5. optionally writes the gateway settings for the anchors app:
#        VRASSIST_URL=https://… VRASSIST_TOKEN=… bash termux-pico-install.sh
set -euo pipefail

DL=${DL:-$HOME/storage/downloads}
WORK=${WORK:-$HOME/vrassist-apks}
MR_PKG=cz.sparesparrow.vrassist.mr
declare -A SUMS=(
  [VRMIDIPiano-pico.apk]=c63e183f5f0e39bec221901f2a5949aa0ffe48df0f4f5038e076702c16854928
  [vrassist-mr-pico.apk]=55018173b0a755ace4142790fab33c803aeaeda67ea0d6208ed8a5ec615755d8
  [vrassist-pico.apk]=22206eeecf6ee88baaede1924c09d835bc753e441ccebccc0644a78184a50ac9
)

say() { printf '\033[1;32m»\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m✗\033[0m %s\n' "$*" >&2; exit 1; }

# 1. tools ------------------------------------------------------------------------------
command -v unzip >/dev/null || { say "Instaluji unzip"; pkg install -y unzip >/dev/null; }
command -v termux-usb >/dev/null || { say "Instaluji termux-api"; pkg install -y termux-api >/dev/null; }
if ! command -v termux-adb >/dev/null; then
  say "Instaluji termux-adb (github.com/nohajc/termux-adb)"
  curl -fsSL https://raw.githubusercontent.com/nohajc/termux-adb/master/install.sh | bash
fi
command -v termux-adb >/dev/null || die "termux-adb se nenainstaloval"
[ -d "$DL" ] || { say "Povol přístup k úložišti (dialog na telefonu)"; termux-setup-storage; sleep 4; }
[ -d "$DL" ] || die "Nevidím $DL. Spusť termux-setup-storage a zkus to znovu."

# 2. collect APKs -----------------------------------------------------------------------
mkdir -p "$WORK"
for name in "${!SUMS[@]}"; do
  base=${name%.apk}
  if [ -f "$DL/$name" ]; then
    cp -f "$DL/$name" "$WORK/"
  else
    z=$(ls -t "$DL/$base".zip "$DL/$base"*.zip 2>/dev/null | head -1 || true)
    [ -n "$z" ] && unzip -o -q "$z" "$name" -d "$WORK" 2>/dev/null || true
  fi
done

# 3. verify -----------------------------------------------------------------------------
apks=()
for name in VRMIDIPiano-pico.apk vrassist-pico.apk vrassist-mr-pico.apk; do
  f="$WORK/$name"
  if [ ! -f "$f" ]; then say "Chybí $name (není v Downloads), přeskakuji"; continue; fi
  got=$(sha256sum "$f" | cut -d' ' -f1)
  [ "$got" = "${SUMS[$name]}" ] || die "$name: kontrolní součet nesedí ($got)"
  say "$name ověřeno"
  apks+=("$f")
done
[ ${#apks[@]} -gt 0 ] || die "Žádné APK. Stáhni ZIPy ze stránky „PICO 4 Ultra APK“ do Downloads."

# 4. install ----------------------------------------------------------------------------
say "Hledám PICO na USB (potvrď přístup k USB na telefonu a „Povolit ladění USB“ v brýlích)"
for i in 1 2 3 4 5 6; do
  state=$(termux-adb get-state 2>/dev/null || true)
  [ "$state" = device ] && break
  [ "$i" = 1 ] && termux-adb devices -l || true
  sleep 5
done
[ "$state" = device ] || die "Brýle nejsou připojené (stav: ${state:-žádné zařízení}). Zkontroluj kabel a ladění USB."
say "Připojeno: $(termux-adb shell getprop ro.product.model 2>/dev/null | tr -d '\r')"
for f in "${apks[@]}"; do
  say "Instaluji $(basename "$f")"
  termux-adb install -r "$f" | tail -1
done

# 5. gateway settings for the anchors app ---------------------------------------------
if [ -n "${VRASSIST_URL:-}" ] && [ -n "${VRASSIST_TOKEN:-}" ]; then
  cfg=$(mktemp)
  printf '[gateway]\nurl="%s"\ntoken="%s"\n' "$VRASSIST_URL" "$VRASSIST_TOKEN" > "$cfg"
  termux-adb shell mkdir -p "/sdcard/Android/data/$MR_PKG/files" >/dev/null
  termux-adb push "$cfg" "/sdcard/Android/data/$MR_PKG/files/vrassist.cfg" >/dev/null
  rm -f "$cfg"
  say "Nastavení brány nahráno do aplikace s kotvami"
fi
say "Hotovo. V brýlích je najdeš v Knihovně → Neznámé zdroje."
