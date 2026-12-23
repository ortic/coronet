#!/bin/bash
# fetch 2k scans of Poly Haven materials into ph/ground/<id>/ (generic client name, nothing personal sent)
# usage: fetchground.sh <id> ...
set -u
ROOT=/tmp/claude-1000/s/516366384246/scratchpad/ph/ground
for id in "$@"; do
  d="$ROOT/$id"
  mkdir -p "$d"
  [ -s "$d/files.json" ] || curl -s -A "curl/8" "https://api.polyhaven.com/files/$id" -o "$d/files.json"
  for map in Diffuse nor_gl Rough AO Displacement; do
    [ -s "$d/$map.jpg" ] && continue
    url=$(python3 -I -c "
import json,sys
d=json.load(open(sys.argv[1]))
m=d.get(sys.argv[2])
print(m['2k']['jpg']['url'] if m and '2k' in m and 'jpg' in m['2k'] else '')" "$d/files.json" "$map")
    if [ -n "$url" ]; then curl -s -A "curl/8" "$url" -o "$d/$map.jpg"; else echo "$id: no $map"; fi
  done
  ls -la "$d" | awk '{print $5, $9}' | tr '\n' ' '; echo
done
