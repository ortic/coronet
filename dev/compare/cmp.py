"""Side-by-side pictures of the target and a title shot of the game.
usage: python3 -I cmp.py <game.png> <out prefix> [region ...]   (no region: the whole pictures stacked)
"""
import os
import sys
from PIL import Image
TARGET = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'reference', 'target.webp')
REGIONS = {
    #          target box                  game box
    'front':  ((0.42, 0.42, 0.80, 0.68), (0.43, 0.42, 0.80, 0.72)),
    'wheel':  ((0.36, 0.48, 0.50, 0.75), (0.36, 0.50, 0.50, 0.78)),
    'verge':  ((0.00, 0.42, 0.28, 1.00), (0.00, 0.35, 0.25, 1.00)),
    'road':   ((0.25, 0.70, 0.75, 1.00), (0.25, 0.72, 0.80, 1.00)),
    'back':   ((0.70, 0.28, 1.00, 0.60), (0.72, 0.15, 1.00, 0.58)),
    'cabin':  ((0.28, 0.30, 0.62, 0.50), (0.27, 0.28, 0.62, 0.48)),
    'far':    ((0.00, 0.28, 0.30, 0.50), (0.00, 0.15, 0.30, 0.42)),
    'flank':  ((0.24, 0.38, 0.50, 0.66), (0.24, 0.36, 0.50, 0.66)),
}
game = Image.open(sys.argv[1]).convert('RGB')
target = Image.open(TARGET).convert('RGB')
prefix = sys.argv[2]
def crop(im, box):
    w, h = im.size
    return im.crop((int(box[0] * w), int(box[1] * h), int(box[2] * w), int(box[3] * h)))
def fit(im, height):
    return im.resize((max(1, round(im.width * height / im.height)), height), Image.LANCZOS)
names = sys.argv[3:]
if not names:
    a = fit(target, 720)
    b = fit(game, 720)
    out = Image.new('RGB', (max(a.width, b.width), 1440 + 6), (255, 0, 255))
    out.paste(a, (0, 0)); out.paste(b, (0, 726))
    out.save(prefix + '_all.png')
for n in names:
    tb, gb = REGIONS[n]
    a = fit(crop(target, tb), 640)
    b = fit(crop(game, gb), 640)
    out = Image.new('RGB', (a.width + b.width + 6, 640), (255, 0, 255))
    out.paste(a, (0, 0)); out.paste(b, (a.width + 6, 0))
    if out.width > 1900:
        out = out.resize((1900, round(640 * 1900 / out.width)), Image.LANCZOS)
    out.save(f'{prefix}_{n}.png')
print('ok')
