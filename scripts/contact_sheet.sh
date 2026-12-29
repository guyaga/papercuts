#!/usr/bin/env bash
# Build a labeled-free contact sheet from images OR video clips, to QA spelling/layout and to
# map clips -> scenes by content.
#
# Usage:
#   contact_sheet.sh images <out.jpg> <cols> img1.png img2.png ...
#   contact_sheet.sh clips  <out.jpg> <cols> <ts> clip1.mp4 clip2.mp4 ...   (ts = seconds, e.g. 1.2)
#   contact_sheet.sh video  <out.jpg> <cols> <every> final.mp4              (one cell every N seconds)
#
# Cells are laid out row-major; tile pads the last partial row.

set -u
mode="$1"; out="$2"; cols="$3"; shift 3
if [ "$mode" = "video" ]; then
  every="$1"; f="$2"
  n=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f" | awk -v e="$every" '{print int($1/e)+1}')
  rows=$(( (n + cols - 1) / cols ))
  ffmpeg -y -i "$f" -vf "fps=1/${every},scale=480:-2,tile=${cols}x${rows}:padding=4:color=0xEBE7DF" -frames:v 1 "$out" -loglevel error
  echo "built $out  (${n} cells, one every ${every}s, ${cols}x${rows})"
  exit 0
fi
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
