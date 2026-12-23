# medians of the blue and of the clouds in the upper part of a picture: python3 -I skystat.py <img> [y1 fraction]
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB')
W, H = im.size
y1 = float(sys.argv[2]) if len(sys.argv) > 2 else 0.3
im = im.crop((0, 0, W, int(H * y1))).resize((400, int(400 * H * y1 / W)))
blue, cloud = [], []
for r, g, b in im.getdata():
    if b > r + 25 and b > 120: blue.append((r, g, b))
    elif min(r, g, b) > 140 and abs(r - b) < 30: cloud.append((r, g, b))
def med(px, q=0.5):
    if not px: return None
    out = []
    for c in range(3):
        v = sorted(p[c] for p in px); out.append(v[int(len(v) * q)])
    return tuple(out)
n = im.size[0] * im.size[1]
print(sys.argv[1].split('/')[-1], 'blue share %.2f' % (len(blue) / n), 'p50', med(blue), '| cloud share %.2f' % (len(cloud) / n), 'p50', med(cloud), 'p90', med(cloud, 0.9), 'p10', med(cloud, 0.1))
