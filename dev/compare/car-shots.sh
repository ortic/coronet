#!/bin/bash
# usage: shots.sh <prefix> [views...]   views: photo side rear top front q34 low
C=/tmp/claude-1000/s/516366384246/scratchpad/car
B="http://localhost:8137/dev/car.html?asset=../assets/car/wip.json"
P=$1; shift
EXTRA=${EXTRA:-}
urls=()
names=()
for v in "$@"; do
  case $v in
    photo) u="$B&cx=-2.163&cy=0.770&cz=4.685&tx=-0.401&ty=0.687&tz=1.779&fov=34.38&sun=255&steer=0.22";;
    side) u="$B&az=90&el=2&dist=11&fov=26&ty=0.7";;
    sider) u="$B&az=-90&el=2&dist=11&fov=26&ty=0.7";;
    rear) u="$B&az=-150&el=9&dist=8.5&fov=32";;
    rearl) u="$B&az=150&el=12&dist=8&fov=32";;
    top) u="$B&az=90&el=75&dist=11&fov=30&ty=0.5";;
    front) u="$B&az=0&el=3&dist=8&fov=26&ty=0.7";;
    back) u="$B&az=180&el=3&dist=8&fov=26&ty=0.7";;
    q34) u="$B&az=-35&el=14&dist=8&fov=32";;
    q34l) u="$B&az=40&el=18&dist=7.5&fov=32";;
    low) u="$B&az=-60&el=4&dist=7&fov=32&ty=0.6";;
    nose) u="$B&az=-25&el=8&dist=3.2&fov=36&tx=-0.3&ty=0.65&tz=2.0";;
    tail) u="$B&az=-160&el=8&dist=3.4&fov=36&tx=-0.2&ty=0.7&tz=-2.2";;
    roof) u="$B&az=60&el=14&dist=4.2&fov=36&tx=0.2&ty=1.1&tz=-0.2";;
    wheel) u="$B&az=80&el=3&dist=2.6&fov=34&tx=0.9&ty=0.45&tz=1.45";;
    cockpit) u="$B&cx=0.37&cy=1.2&cz=-0.2&tx=0.3&ty=1.02&tz=2.5&fov=62";;
    *) u="$B&$v";;
  esac
  urls+=("$u$EXTRA")
  names+=("$v")
done
cd /tmp/claude-1000/s/516366384246/scratchpad/dev
W=${W:-960} H=${H:-576} node shot.mjs --multi "$C/${P}_" "${urls[@]}" 2>&1 | grep -v "GPU stall\|GL Driver" | tail -n ${#urls[@]}
i=1
for n in "${names[@]}"; do
  case $n in *=*) ;; *) mv "$C/${P}_$i.png" "$C/${P}_$n.png";; esac
  i=$((i+1))
done
