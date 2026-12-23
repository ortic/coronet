import sys
from PIL import Image
def mean(im, box):
    c = im.crop(box).convert('RGB')
    px = list(c.getdata())
    n = len(px)
    return tuple(round(sum(p[i] for p in px)/n) for i in range(3))
def rel(im, fx0, fy0, fx1, fy1):
    w, h = im.size
    return mean(im, (int(fx0*w), int(fy0*h), int(fx1*w), int(fy1*h)))
path = sys.argv[1]
im = Image.open(path)
for name, box in [a.split('=') for a in sys.argv[2:]]:
    f = [float(v) for v in box.split(',')]
    print(name, rel(im, *f))
