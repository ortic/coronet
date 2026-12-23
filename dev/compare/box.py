# Mean colour of boxes in one or more pictures: python3 -I box.py name=x0,y0,x1,y1 [...] -- <picture> [...]
import sys
from PIL import Image, ImageStat
args = sys.argv[1:]; cut = args.index('--')
boxes = [(a.split('=')[0], tuple(int(v) for v in a.split('=')[1].split(','))) for a in args[:cut]]
files = args[cut + 1:]
print(''.ljust(16), *[f.split('/')[-1].ljust(13) for f in files])
ims = [Image.open(f).convert('RGB') for f in files]
for k, b in boxes:
    print(k.ljust(16), *[('%3.0f/%3.0f/%3.0f' % tuple(ImageStat.Stat(im.crop(b)).mean)).ljust(13) for im in ims])
