#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

CONFIG="${CONFIG:-release}"
UNIVERSAL="${UNIVERSAL:-0}"

if [ "$UNIVERSAL" = "1" ]; then
  swift build -c "$CONFIG" --product QG --arch arm64 --arch x86_64
  BIN_DIR="$ROOT/.build/apple/Products/Release"
  if [ ! -x "$BIN_DIR/QG" ]; then
    BIN_DIR="$(swift build -c "$CONFIG" --arch arm64 --arch x86_64 --show-bin-path)"
  fi
else
  swift build -c "$CONFIG" --product QG
  BIN_DIR="$(swift build -c "$CONFIG" --show-bin-path)"
fi

APP="$ROOT/dist/QG.app"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$BIN_DIR/QG" "$APP/Contents/MacOS/QG"
cp "$ROOT/Info.plist" "$APP/Contents/Info.plist"
chmod +x "$APP/Contents/MacOS/QG"

codesign -s - --force --deep "$APP"
echo "Built $APP"
lipo -info "$APP/Contents/MacOS/QG" || file "$APP/Contents/MacOS/QG"
