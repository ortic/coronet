"""One sheet showing every picture under assets/veg, for looking them over before they ship.

    python3 -I tools/veg/contact.py <out.png> [height of an atlas on the sheet, default 1024]

Per atlas: the colours as the game shows them (cut out by the coverage, over grey), the colours as
stored, the coverage and the normals. Then the barks, colour above normals.
"""
import os
import sys
from PIL import Image, ImageDraw

VEG = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'veg')
out = sys.argv[1]
S = int(sys.argv[2]) if len(sys.argv) > 2 else 1024
rows = []
for label in ('leaf', 'cover'):
    c = Image.open(os.path.join(VEG, f'{label}_c.jpg')).convert('RGB').resize((S, S), Image.LANCZOS)
    a = Image.open(os.path.join(VEG, f'{label}_a.png')).convert('L').resize((S, S), Image.LANCZOS)
    n = Image.open(os.path.join(VEG, f'{label}_n.jpg')).convert('RGB').resize((S, S), Image.LANCZOS)
    cut = Image.composite(c, Image.new('RGB', (S, S), (128, 128, 136)), a)
    rows.append([(f'{label}_c.jpg cut out by {label}_a.png', cut), (f'{label}_c.jpg', c), (f'{label}_a.png', a.convert('RGB')), (f'{label}_n.jpg', n)])
barks = sorted(f for f in os.listdir(VEG) if f.startswith('bark_'))
B = S // 2
rows.append([(f, Image.open(os.path.join(VEG, f)).convert('RGB').resize((B, B), Image.LANCZOS)) for f in barks])
w = max(sum(im.size[0] + 8 for _, im in row) for row in rows)
h = sum(max(im.size[1] for _, im in row) + 24 for row in rows)
sheet = Image.new('RGB', (w, h), (30, 30, 30))
d = ImageDraw.Draw(sheet)
y = 0
for row in rows:
    x = 0
    for name, im in row:
        d.text((x + 4, y + 4), name, fill=(255, 255, 0))
        sheet.paste(im, (x, y + 20))
        x += im.size[0] + 8
    y += max(im.size[1] for _, im in row) + 24
sheet.save(out)
print(out, sheet.size)
