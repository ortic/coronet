# Contact sheet: tiles pictures with their names underneath.
# usage: python3 -I sheet.py <out.png> <tile size> <columns> <picture> [<picture> ...]
import sys
from PIL import Image, ImageDraw

out, size, cols = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
files = sys.argv[4:]
rows = (len(files) + cols - 1) // cols
label = 14
sheet = Image.new('RGB', (cols * (size + 4) + 4, rows * (size + label + 4) + 4), (24, 24, 24))
draw = ImageDraw.Draw(sheet)
for i, f in enumerate(files):
    x = 4 + (i % cols) * (size + 4)
    y = 4 + (i // cols) * (size + label + 4)
    try:
        im = Image.open(f)
        im.load()
        if im.mode in ('RGBA', 'LA', 'P'):
            im = im.convert('RGBA')
            bg = Image.new('RGBA', im.size, (60, 60, 60, 255))
            bg.alpha_composite(im)
            im = bg
        im = im.convert('RGB')
        im.thumbnail((size, size))
        sheet.paste(im, (x + (size - im.width) // 2, y + (size - im.height) // 2))
    except Exception as e:  # a broken download must not stop the sheet
        draw.text((x + 4, y + 4), 'unreadable', fill=(255, 80, 80))
    name = f.rsplit('/', 1)[-1].rsplit('.', 1)[0]
    draw.text((x + 2, y + size + 1), name[: size // 6], fill=(230, 230, 230))
sheet.save(out)
print(out, sheet.size, len(files), 'pictures')
