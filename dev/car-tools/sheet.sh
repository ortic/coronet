#!/bin/bash
# usage: [OUT=dir] [SHOTDIR=dir holding shot.mjs and its node_modules] [ASSET=../assets/car/wip.json] sheet.sh <prefix> <cols> view...
#   writes <OUT>/<prefix>_N.png and <OUT>/<prefix>_sheet.png; a view is a name from the list below or a raw query string for dev/car.html
C=${OUT:-/tmp/claude-1000/s/516366384246/scratchpad/car}; mkdir -p "$C"
B="http://localhost:8137/dev/car.html?asset=${ASSET:-../assets/car/wip.json}"
P=$1; COLS=$2; shift; shift
urls=()
for v in "$@"; do
  case $v in
    photo) u="$B&cx=-2.163&cy=0.770&cz=4.685&tx=-0.401&ty=0.687&tz=1.779&fov=34.38&sun=255&steer=0.22";;
    title) u="$B&cx=-2.3&cy=1.13&cz=5.3&tx=0.15&ty=0.55&tz=0.6&fov=40&sun=18";;
    side) u="$B&az=90&el=2&dist=11&fov=26&ty=0.7";;
    sider) u="$B&az=-90&el=2&dist=11&fov=26&ty=0.7&sun=255";;
    rear) u="$B&az=-150&el=9&dist=8.5&fov=32";;
    rearl) u="$B&az=150&el=12&dist=8&fov=32";;
    top) u="$B&az=90&el=75&dist=11&fov=30&ty=0.5";;
    front) u="$B&az=0&el=3&dist=8&fov=26&ty=0.7&sun=255";;
    q34) u="$B&az=-35&el=14&dist=8&fov=32&sun=255";;
    q34l) u="$B&az=40&el=18&dist=7.5&fov=32";;
    nose) u="$B&az=-25&el=8&dist=3.2&fov=36&tx=-0.3&ty=0.65&tz=2.0&sun=255";;
    tail) u="$B&az=-160&el=8&dist=3.4&fov=36&tx=-0.2&ty=0.7&tz=-2.2";;
    wheel) u="$B&az=-80&el=3&dist=2.6&fov=34&tx=-0.9&ty=0.45&tz=1.45&sun=255";;
    drv) u="$B&cx=-0.9&cy=1.25&cz=3.4&tx=0.3&ty=1.05&tz=0.2&fov=22&sun=255";;
    drv5) u="$B&cx=-1.6&cy=1.3&cz=5.0&tx=0.3&ty=1.05&tz=0.2&fov=14&sun=255";;
    cockpit) u="$B&cx=0.37&cy=1.155&cz=-0.2&tx=0.3&ty=1.0&tz=2.5&fov=62";;
    *) u="$B&$v";;
  esac
  urls+=("$u$EXTRA")
done
cd "${SHOTDIR:-/tmp/claude-1000/s/516366384246/scratchpad/dev}"
W=${W:-960} H=${H:-576} node shot.mjs --multi "$C/${P}_" "${urls[@]}" 2>&1 | grep -v "GPU stall\|GL Driver" | grep -i "error\|fail\|exception" | head -5
python3 - "$C" "$P" "$COLS" "${#urls[@]}" <<'PY'
import sys
from PIL import Image
C,P,cols,n=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4])
ims=[]
for i in range(1,n+1):
    try: ims.append(Image.open(f'{C}/{P}_{i}.png').convert('RGB'))
    except Exception as e: print('missing',i,e)
if ims:
    w,h=ims[0].size
    rows=(len(ims)+cols-1)//cols
    out=Image.new('RGB',(w*cols,h*rows),(20,20,20))
    for i,im in enumerate(ims): out.paste(im,((i%cols)*w,(i//cols)*h))
    if out.size[0]>1920: out=out.resize((1920,int(out.size[1]*1920/out.size[0])),Image.LANCZOS)
    out.save(f'{C}/{P}_sheet.png'); print('sheet',out.size)
PY
