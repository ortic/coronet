"""Packs the baked plant pictures (bake.mjs) and the photographed bark into what the game loads:

    assets/veg/leaf_c.jpg   leaf_a.png   leaf_n.jpg     twigs and boughs of the trees
    assets/veg/cover_c.jpg  cover_a.png  cover_n.jpg    grasses, flowers, weeds, ferns, stubble
    assets/veg/bark_<tree>_c.jpg  bark_<tree>_n.jpg     bark, tiling
    assets/veg/veg.json                                 where each picture sits and how large it is

  _c  colour, unlit          _a  coverage (grey)
  _n  red, green: the surface normal across and up the card; blue: how much light passes through

    python3 -I tools/veg/pack.py <bake folder> <download cache>

Needs Pillow. All inputs are CC0 material of polyhaven.com or drawn from it by bake.js.
"""
import json
import os
import sys
from PIL import Image, ImageChops, ImageFile, ImageFilter, ImageMath

ImageFile.MAXBLOCK = 1 << 25

BAKE, CACHE = sys.argv[1], sys.argv[2]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'veg')
os.makedirs(OUT, exist_ok=True)
MANIFEST = json.load(open(os.path.join(BAKE, 'manifest.json')))
PAD = 6

# name of the picture, pixels per metre in the atlas
LEAF = (
    [(f'{t}_twig{i}', 470) for t in ('lime', 'beech') for i in (1, 2, 3)]
    + [(f'apple_twig{i}', 540) for i in (1, 2, 3)]
    + [(f'spruce_twig{i}', 420) for i in (1, 2)]
    + [(f'{t}_bough{i}', 262) for t in ('lime', 'beech', 'spruce') for i in (1, 2)]
    + [(f'apple_bough{i}', 330) for i in (1, 2)]
    + [(f'spruce_hang{i}', 262) for i in (1, 2)]
)
COVER = (
    [(f'grass_{v}', 1000) for v in ('small_a', 'small_b', 'mid_a', 'mid_b', 'mid_c', 'large_a', 'large_b', 'large_c')]
    + [(f'grass_tall_{v}', 900) for v in 'abc']
    + [(f'dandelion_{v}', 1100) for v in 'abce']
    + [(f'celandine_{v}', 1000) for v in 'acd']
    + [(f'nettle_tall_{v}', 1400) for v in 'ab']
    + [(f'dock_{v}', 1100) for v in 'ab']
    + [(f'fern_{v}', 420) for v in 'abcd']
    + [(f'herb_{v}', 800) for v in 'ab']
    + [(f'periwinkle_{v}', 800) for v in ('03', '05')]
    + [('heliophila', 800)]
    + [(f'sward_{v}', 420) for v in 'abc']
    + [(f'fringe_{v}', 420) for v in 'ab']
    + [(f'clover_{v}', 900) for v in 'ab']
    + [(f'stubble_{v}', 1100) for v in 'abc']
    + [('stubble_row', 500)]
)
# name in the game, polyhaven id, pixels
BARK = [
    ('lime', 'bark_brown_02', 512),
    ('beech', 'japanese_sycamore', 512),
    ('apple', 'sakura_bark', 512),
    ('spruce', 'pine_bark', 512),
]


def divide(num, den):
    """num * 255 / den per pixel, for 8-bit bands."""
    return ImageMath.lambda_eval(lambda a: a['convert'](a['min'](a['n'] * 255 / a['max'](a['d'], 1), 255), 'L'), n=num, d=den)


def load(name, kind):
    m = MANIFEST[name]
    with open(os.path.join(BAKE, f'{name}.{kind}.rgba'), 'rb') as f:
        return Image.frombytes('RGBA', (m['w'], m['h']), f.read())


def spread(rgb, known):
    """Carry the colours of the known pixels outwards over the rest, so that nothing foreign
    bleeds in when the picture is filtered or made smaller."""
    bands = rgb.split()
    black = Image.new('L', rgb.size, 0)
    solid = [Image.composite(b, black, known) for b in bands]
    result = list(solid)
    rest = ImageChops.invert(known)
    for r in (1, 2, 4, 8, 16, 32, 64):
        blurred_known = known.filter(ImageFilter.BoxBlur(r))
        # a fair share of known pixels within reach, or the average is too coarse to trust
        reach = Image.composite(blurred_known.point(lambda v: 255 if v >= (32 if r < 64 else 3) else 0), black, rest)
        for i in range(3):
            fill = divide(solid[i].filter(ImageFilter.BoxBlur(r)), blurred_known)
            result[i] = Image.composite(fill, result[i], reach)
        rest = ImageChops.subtract(rest, reach)
    # whatever is still untouched lies far from any shape: the average colour will do
    n = sum(known.histogram()[128:]) or 1
    for i in range(3):
        h = solid[i].histogram()
        mean = round(sum(v * c for v, c in enumerate(h)) / n)
        result[i] = Image.composite(Image.new('L', rgb.size, min(mean, 255)), result[i], rest)
    return Image.merge('RGB', result)


def tile(name, ppm):
    """One picture at its size in the atlas: colour, coverage, normals; and its size in metres."""
    m = MANIFEST[name]
    k = ppm / m['ppm']
    w = max(4, round(m['w'] * k))
    h = max(4, round(m['h'] * k))
    out = []
    alpha = None
    for kind in ('c', 'n'):
        im = load(name, kind).resize((w, h), Image.BOX)  # colour times coverage: averages correctly
        r, g, b, a = im.split()
        if alpha is None:
            alpha = a
        straight = Image.merge('RGB', [divide(c, a) for c in (r, g, b)])
        grown = Image.new('RGB', (w + 2 * PAD, h + 2 * PAD))
        grown.paste(straight, (PAD, PAD))
        known = Image.new('L', grown.size, 0)
        known.paste(a.point(lambda v: 255 if v >= 96 else 0), (PAD, PAD))
        out.append(spread(grown, known))
    cover = Image.new('L', out[0].size, 0)
    cover.paste(alpha, (PAD, PAD))
    return {'name': name, 'c': out[0], 'n': out[1], 'a': cover, 'w': w, 'h': h, 'mw': m['w'] / m['ppm'], 'mh': m['h'] / m['ppm'], 'ox': m['ox'], 'oy': m['oy']}


def shelves(tiles, size):
    """Place tiles in rows, tallest first. Returns False if they do not fit."""
    x = y = row = 0
    for t in sorted(tiles, key=lambda t: -t['c'].size[1]):
        w, h = t['c'].size
        if x + w > size:
            x = 0
            y += row
            row = 0
        if y + h > size or w > size:
            return False
        t['x'], t['y'] = x, y
        x += w
        row = max(row, h)
    return True


def atlas(label, wanted, size=2048):
    scale = 1.36
    while True:
        tiles = [tile(name, ppm * scale) for name, ppm in wanted]
        if shelves(tiles, size):
            break
        scale *= 0.97
    colour = Image.new('RGB', (size, size))
    normal = Image.new('RGB', (size, size), (128, 128, 0))
    alpha = Image.new('L', (size, size), 0)
    info = {}
    means = [0, 0, 0, 0]
    for t in tiles:
        colour.paste(t['c'], (t['x'], t['y']))
        normal.paste(t['n'], (t['x'], t['y']))
        alpha.paste(t['a'], (t['x'], t['y']))
        # mean colour of what is covered, for the far distance
        st = [sum(v * c for v, c in enumerate(Image.composite(b, Image.new('L', b.size, 0), t['a']).histogram())) for b in t['c'].split()]
        n = sum(v * c for v, c in enumerate(t['a'].histogram())) / 255 or 1
        info[t['name']] = {
            'x': t['x'] + PAD, 'y': t['y'] + PAD, 'w': t['w'], 'h': t['h'],
            'mw': round(t['mw'], 4), 'mh': round(t['mh'], 4), 'ox': round(t['ox'], 4), 'oy': round(t['oy'], 4),
            'mean': [round(s / n / 255, 4) for s in st], 'cover': round(n / (t['w'] * t['h']), 3),
        }
        for i in range(3):
            means[i] += st[i]
        means[3] += n
    # the gaps between the pictures take the overall colour, so that small copies of the atlas stay clean
    used = Image.new('L', (size, size), 0)
    for t in tiles:
        used.paste(255, (t['x'], t['y'], t['x'] + t['c'].size[0], t['y'] + t['c'].size[1]))
    mean = tuple(round(means[i] / means[3]) for i in range(3))
    colour = Image.composite(colour, Image.new('RGB', (size, size), mean), used)
    colour.save(os.path.join(OUT, f'{label}_c.jpg'), quality=90, subsampling=0, optimize=True)
    normal.save(os.path.join(OUT, f'{label}_n.jpg'), quality=88, subsampling=0, optimize=True)
    alpha.save(os.path.join(OUT, f'{label}_a.png'), optimize=True)
    print(label, 'scale', round(scale, 3), 'tiles', len(tiles), 'mean colour', mean)
    return {'size': size, 'tiles': info}


def bark():
    out = {}
    for name, asset, size in BARK:
        folder = os.path.join(CACHE, asset)
        for kind, key, quality in (('c', 'diff', 88), ('n', 'nor_gl', 86)):
            src = [f for f in os.listdir(folder) if f'_{key}_' in f][0]
            im = Image.open(os.path.join(folder, src)).convert('RGB').resize((size, size), Image.LANCZOS)
            im.save(os.path.join(OUT, f'bark_{name}_{kind}.jpg'), quality=quality, optimize=True)
            if kind == 'c':
                small = im.resize((1, 1), Image.BOX).getpixel((0, 0))
                out[name] = {'mean': [round(v / 255, 4) for v in small]}
    return out


def main():
    data = {'leaf': atlas('leaf', LEAF), 'cover': atlas('cover', COVER), 'bark': bark()}
    with open(os.path.join(OUT, 'veg.json'), 'w') as f:
        json.dump(data, f, separators=(',', ':'))
    total = 0
    for name in sorted(os.listdir(OUT)):
        n = os.path.getsize(os.path.join(OUT, name))
        total += n
        print(f'  {name:22s} {n / 1024:7.0f} k')
    print(f'  total {total / 1048576:.2f} MB')


main()
