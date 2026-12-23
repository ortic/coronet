# Contact sheets of every picture in a folder (recursively): python3 -I sheets.py <folder> <out prefix> [tile] [columns] [rows]
import os, sys
from PIL import Image, ImageDraw
folder, prefix = sys.argv[1], sys.argv[2]
tile = int(sys.argv[3]) if len(sys.argv) > 3 else 400
cols = int(sys.argv[4]) if len(sys.argv) > 4 else 4
rows = int(sys.argv[5]) if len(sys.argv) > 5 else 3
files = []
for root, _, names in os.walk(folder):
    for n in sorted(names):
        if n.lower().endswith(('.jpg', '.jpeg', '.png', '.webp')):
            files.append(os.path.join(root, n))
files.sort()
per = cols * rows
# a picture with transparency is shown twice: its colours with the transparency ignored (nothing can hide
# under it), and the transparency itself as grey
views = []
for f in files:
    mode = Image.open(f).mode
    if mode in ('RGBA', 'LA', 'PA') or (mode == 'P' and 'transparency' in Image.open(f).info):
        views.append((f, 'colour'))
        views.append((f, 'alpha'))
    else:
        views.append((f, ''))
for s in range(0, len(views), per):
    sheet = Image.new('RGB', (cols * tile, rows * (tile + 18)), (40, 40, 40))
    dr = ImageDraw.Draw(sheet)
    for i, (f, what) in enumerate(views[s:s + per]):
        im = Image.open(f)
        size = im.size
        mode = im.mode
        if what == 'alpha':
            im = im.convert('RGBA').split()[3]
        elif what == 'colour':
            im = Image.merge('RGB', im.convert('RGBA').split()[:3])
        im = im.convert('RGB')
        im.thumbnail((tile, tile), Image.LANCZOS)
        x = (i % cols) * tile
        y = (i // cols) * (tile + 18)
        sheet.paste(im, (x, y + 18))
        dr.text((x + 3, y + 3), f'{os.path.relpath(f, folder)} {what}  {size[0]}x{size[1]} {mode} {os.path.getsize(f) // 1024}k', fill=(255, 255, 255))
    out = f'{prefix}{s // per + 1}.png'
    sheet.save(out)
    print(out, len(views[s:s + per]))
print(len(files), 'pictures,', len(views), 'views')
