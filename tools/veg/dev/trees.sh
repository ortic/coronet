#!/bin/bash
# usage: trees.sh tag dist tree [extra]   near / far / picture, lit from the front and from the side
tag=$1; d=$2; tree=$3; extra=$4
cd /tmp/claude-1000/s/516366384246/scratchpad/dev
urls=()
for az in 142 52; do for lod in near far picture; do
  urls+=("http://localhost:8137/dev/veg.html?set=one&tree=$tree&ground=grass&az=$az&el=4&dist=$d&fov=40&ty=7.5&lod=$lod&scale=1.2$extra")
done; done
W=960 H=540 timeout 170 node shot.mjs --multi ../veg/shots/${tag}_ "${urls[@]}" 2>&1 | grep -i "error\|warn" | grep -v "404\|GPU stall" | head -5
cd ../veg/shots && python3 -I ../tools/grid.py ${tag}.png 3 250,30,710,450 ${tag}_1.png ${tag}_2.png ${tag}_3.png ${tag}_4.png ${tag}_5.png ${tag}_6.png
