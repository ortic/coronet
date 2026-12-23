# Measures a title render under a low sun (the afternoon sky) against the target picture, in boxes placed from
# gridded crops. The car stands elsewhere in the two pictures, so each row has a box for the target and one for ours.
# Our boxes were placed for a sun behind the car, as in the target (`&sky=afternoon&sun=247`): shadow in front, flank in shade.
#   python3 -I dev/compare/lowsun.py <ours.png, 2000x1125> [more.png ...]
import os
import sys
from PIL import Image, ImageStat
W, H = 2000, 1125
rows = [
  ('whole', (0, 0, W, H), (0, 0, W, H)),
  ('upper 40%', (0, 0, W, 450), (0, 0, W, 450)),
  ('lower 60%', (0, 450, W, H), (0, 450, W, H)),
  ('sky top band', (300, 0, 1500, 150), (300, 0, 1500, 150)),
  ('asphalt sun', (1000, 880, 1300, 980), (1520, 960, 1680, 1100)),
  ('asphalt shadow', (520, 790, 600, 840), (900, 850, 1200, 950)),
  ('under the car', (900, 790, 1080, 830), (1000, 745, 1140, 785)),
  ('line sun', (655, 925, 700, 950), (440, 572, 480, 592)),
  ('line shadow', (450, 775, 490, 795), (700, 805, 750, 835)),
  ('grass sun', (0, 520, 150, 590), (0, 510, 200, 600)),
  ('grass shadow', (20, 660, 200, 740), (100, 760, 250, 900)),
  ('flank in shade', (610, 530, 700, 600), (640, 514, 730, 594)),
  ('hood', (980, 470, 1180, 490), (880, 444, 1080, 474)),
]
t = Image.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'reference', 'target.webp')).convert('RGB')
def mean(im, b): return ImageStat.Stat(im.crop(b)).mean
print(''.ljust(16), 'target'.ljust(13), *[f.split('/')[-1].ljust(13) for f in sys.argv[1:]])
ims = [Image.open(f).convert('RGB') for f in sys.argv[1:]]
for k, tb, ob in rows:
    print(k.ljust(16), ('%3.0f/%3.0f/%3.0f' % tuple(mean(t, tb))).ljust(13), *[('%3.0f/%3.0f/%3.0f' % tuple(mean(o, ob))).ljust(13) for o in ims])
