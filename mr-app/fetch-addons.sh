#!/usr/bin/env bash
# Download the Godot OpenXR Vendors plugin (PICO + Meta loaders) into addons/. Run once after cloning.
set -euo pipefail
VER=${OPENXR_VENDORS_VERSION:-5.2.1-stable}
cd "$(dirname "$0")"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
curl -fsSL -o "$tmp/v.zip" "https://github.com/GodotVR/godot_openxr_vendors/releases/download/$VER/godotopenxrvendorsaddon.zip"
unzip -q "$tmp/v.zip" -d "$tmp/x"
mkdir -p addons && rm -rf addons/godotopenxrvendors && cp -r "$tmp/x/asset/addons/godotopenxrvendors" addons/
echo "addons/godotopenxrvendors $VER"
