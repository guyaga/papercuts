#!/usr/bin/env bash
# Detect the Omni "double-frame" flash (formed frame 0 -> tears to blank -> rebuilds same
# composition -> holds) which reads as the title "happening twice".
#
# Heuristic: sample frames 0.0..1.3s, use JPEG size as a busy/blank proxy. If the size dips
# well below frame-0 early then climbs back, the clip has the flash -> trim its START to the dip.
#
# Usage:  scan_doubleframe.sh clip1.mp4 clip2.mp4 ...
# Prints a per-clip size table and a suggested --trims CSV (seconds) for assemble.mjs.

set -u
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
times="0.0 0.1 0.2 0.3 0.4 0.5 0.7 1.0 1.3"
suggest=""

for clip in "$@"; do
  line="$(basename "$clip"):"
  declare -A kb
  for t in $times; do
    ffmpeg -y -ss "$t" -i "$clip" -frames:v 1 -vf "scale=300:170" "$tmp/f.jpg" -loglevel error 2>/dev/null
    k=$(( $(stat -c %s "$tmp/f.jpg" 2>/dev/null || echo 0) / 1024 ))
    kb[$t]=$k
    line="$line ${t}=${k}k"
  done
  echo "$line"
  # decide trim: find smallest size in 0.1..0.5; if < 55% of size@0.0 and size@1.3 > 80% of size@0.0 => flash
  f0=${kb[0.0]}; rebuilt=${kb[1.3]}
  mint=""; minv=999999
  for t in 0.1 0.2 0.3 0.4 0.5; do
    v=${kb[$t]}
    if [ "$v" -lt "$minv" ]; then minv=$v; mint=$t; fi
  done
  trim=0
  if [ "$f0" -gt 0 ] && [ $(( minv * 100 )) -lt $(( f0 * 55 )) ] && [ $(( rebuilt * 100 )) -gt $(( f0 * 80 )) ]; then
    # start just past the dip; clamp tiny dips to 0.13 (single formed frame)
    trim=$mint
    awk "BEGIN{exit !($trim < 0.13)}" && trim=0.13
    echo "   ^ FLASH detected -> suggest trim ${trim}s"
  else
    echo "   ^ no flash (stays formed) -> trim 0"
  fi
  suggest="${suggest}${trim},"
  unset kb
done
echo ""
echo "suggested --trims ${suggest%,}"
