#!/usr/bin/env bash
set -euo pipefail

SRC="${1:?dossier PNG}"
OUT="${2:?fichier GIF}"

if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "ffmpeg is required" >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# Ordre lisible : faim pleine, faim basse, lucide, autopilote.
cp "$SRC/hunger-full.png" "$TMP/frame_01.png"
cp "$SRC/hunger-low.png" "$TMP/frame_02.png"
cp "$SRC/mode-lucide.png" "$TMP/frame_03.png"
cp "$SRC/mode-autopilote.png" "$TMP/frame_04.png"

ffmpeg -y -framerate 1 -i "$TMP/frame_%02d.png" \
  -vf "scale=390:-1:flags=neighbor,split[s0][s1];[s0]palettegen=stats_mode=full[p];[s1][p]paletteuse=dither=none" \
  -loop 0 "$OUT"

echo "Wrote $OUT"
