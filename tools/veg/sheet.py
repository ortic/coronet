"""Lay baked pictures (bake.mjs) out on one sheet at a common scale, to look them over.

    python3 -I tools/veg/sheet.py <bake folder> <out.png> <pixels per metre> <name prefix>[,<prefix>...] [width]
"""
import json
import sys
from PIL import Image, ImageChops, ImageDraw


def over(im, bg):
    """Colour times coverage, as the baker writes it, over a plain background."""
    r, g, b, a = im.split()
    back = Image.composite(Image.new('RGB', im.size, (0, 0, 0)), Image.new('RGB', im.size, bg), a)
    # where coverage is partial the background shows through in proportion
    part = Image.merge('RGB', [ImageChops.multiply(Image.new('L', im.size, c), ImageChops.invert(a)) for c in bg])
    return ImageChops.add(Image.merge('RGB', (r, g, b)), part), back


def main():
    folder, out, ppm = sys.argv[1], sys.argv[2], float(sys.argv[3])
    prefixes = tuple(sys.argv[4].split(','))
    maxw = int(sys.argv[5]) if len(sys.argv) > 5 else 2400
    man = json.load(open(f'{folder}/manifest.json'))
    tiles = []
    for name, m in man.items():
        if not name.startswith(prefixes):
            continue
        im = Image.frombytes('RGBA', (m['w'], m['h']), open(f'{folder}/{name}.c.rgba', 'rb').read())
        k = ppm / m['ppm']
        im = im.resize((max(1, round(m['w'] * k)), max(1, round(m['h'] * k))), Image.LANCZOS)
        tiles.append((name, over(im, (128, 128, 136))[0]))
    x = y = rowh = 0
    pos = []
    for name, t in tiles:
        if x + t.size[0] > maxw:
            x = 0
            y += rowh + 14
            rowh = 0
        pos.append((x, y))
        x += t.size[0] + 6
        rowh = max(rowh, t.size[1])
    sheet = Image.new('RGB', (maxw, y + rowh + 14), (40, 40, 40))
    d = ImageDraw.Draw(sheet)
    for (name, t), (px, py) in zip(tiles, pos):
        sheet.paste(t, (px, py))
        d.text((px + 2, py + 2), name, fill=(255, 255, 0))
    sheet.save(out)
    print(out, sheet.size)


main()
