# usage: python3 -I gridcrop.py <image> <x0> <y0> <x1> <y1> <out> [step] [scale]
# A crop of the picture with a labelled grid in the picture's own pixel coordinates: for placing measurement boxes.
import sys
from PIL import Image, ImageDraw
im = Image.open(sys.argv[1]).convert('RGB')
x0, y0, x1, y1 = map(int, sys.argv[2:6])
out = sys.argv[6]
step = int(sys.argv[7]) if len(sys.argv) > 7 else 50
scale = float(sys.argv[8]) if len(sys.argv) > 8 else 1.0
c = im.crop((x0, y0, x1, y1))
if scale != 1.0:
    c = c.resize((round(c.width * scale), round(c.height * scale)), Image.LANCZOS)
d = ImageDraw.Draw(c)
x = (x0 // step + 1) * step
while x < x1:
    px = (x - x0) * scale
    d.line([(px, 0), (px, c.height)], fill=(255, 0, 255), width=1)
    d.text((px + 2, 2), str(x), fill=(255, 255, 0))
    x += step
y = (y0 // step + 1) * step
while y < y1:
    py = (y - y0) * scale
    d.line([(0, py), (c.width, py)], fill=(0, 255, 255), width=1)
    d.text((2, py + 2), str(y), fill=(255, 255, 0))
    y += step
c.save(out)
print(c.size)
