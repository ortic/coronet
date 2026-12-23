"""Show baked pictures (bake.mjs) side by side, for checking them by eye.

    python3 -I tools/veg/preview.py <bake folder> <out.png> <height of a tile> <name> [<name> ...]

Each picture is shown twice: colour over grey, and its normals.
"""
import json
import sys
from PIL import Image


def load(folder, name, kind, meta):
    with open(f'{folder}/{name}.{kind}.rgba', 'rb') as f:
        return Image.frombytes('RGBA', (meta['w'], meta['h']), f.read())


def unpremultiply(im):
    """The pictures come out of the multisampled drawing with colour times coverage."""
    r, g, b, a = im.split()
    px = im.load()
    out = Image.new('RGBA', im.size)
    po = out.load()
    for y in range(im.size[1]):
        for x in range(im.size[0]):
            p = px[x, y]
            if p[3]:
                k = 255 / p[3]
                po[x, y] = (min(255, round(p[0] * k)), min(255, round(p[1] * k)), min(255, round(p[2] * k)), p[3])
    return out


def main():
    folder, out, height = sys.argv[1], sys.argv[2], int(sys.argv[3])
    names = sys.argv[4:]
    manifest = json.load(open(f'{folder}/manifest.json'))
    tiles = []
    for name in names:
        meta = manifest[name]
        for kind in ('c', 'n'):
            im = load(folder, name, kind, meta)
            k = height / im.size[1]
            im = im.resize((max(1, round(im.size[0] * k)), height), Image.LANCZOS)
            bg = Image.new('RGBA', im.size, (128, 128, 136, 255) if kind == 'c' else (20, 20, 20, 255))
            bg.alpha_composite(im)  # premultiplied colour over the background: add, do not blend
            # proper "over" for premultiplied input
            r = Image.new('RGB', im.size)
            pi, pb, pr = im.load(), Image.new('RGB', im.size, (128, 128, 136) if kind == 'c' else (20, 20, 20)).load(), r.load()
            for y in range(im.size[1]):
                for x in range(im.size[0]):
                    p = pi[x, y]
                    q = pb[x, y]
                    t = 1 - p[3] / 255
                    pr[x, y] = (min(255, round(p[0] + q[0] * t)), min(255, round(p[1] + q[1] * t)), min(255, round(p[2] + q[2] * t)))
            tiles.append(r)
    w = sum(t.size[0] + 4 for t in tiles)
    sheet = Image.new('RGB', (w, height), (0, 0, 0))
    x = 0
    for t in tiles:
        sheet.paste(t, (x, 0))
        x += t.size[0] + 4
    sheet.save(out)
    print(out, sheet.size)


main()
