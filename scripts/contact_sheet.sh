#!/usr/bin/env bash
# Build a labeled-free contact sheet from images OR video clips, to QA spelling/layout and to
# map clips -> scenes by content.
#
# Usage:
#   contact_sheet.sh images <out.jpg> <cols> img1.png img2.png ...
#   contact_sheet.sh clips  <out.jpg> <cols> <ts> clip1.mp4 clip2.mp4 ...   (ts = seconds, e.g. 1.2)
#
# Cells are laid out row-major; tile pads the last partial row.

set -u
mode="$1"; out="$2"; cols="$3"; shift 3
ts="1.2"
if [ "$mode" = "clips" ]; then ts="$1"; shift; fi

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
CW=480; CH=270
i=0
for f in "$@"; do
  idx=$(printf "%03d" "$i")
  if [ "$mode" = "clips" ]; then
    ffmpeg -y -ss "$ts" -i "$f" -frames:v 1 -vf "scale=${CW}:${CH}" "$tmp/cell_${idx}.png" -loglevel error
  else
    ffmpeg -y -i "$f" -frames:v 1 -vf "scale=${CW}:${CH}" "$tmp/cell_${idx}.png" -loglevel error
  fi
  i=$((i+1))
done
n=$i
rows=$(( (n + cols - 1) / cols ))
ffmpeg -y -framerate 1 -i "$tmp/cell_%03d.png" -frames:v 1 -vf "tile=${cols}x${rows}:color=0xEBE7DF" "$out" -loglevel error
echo "built $out  (${n} cells, ${cols}x${rows})"
