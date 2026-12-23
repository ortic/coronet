# Packs scanned ground materials (polyhaven.com, CC0) into the pictures the game loads:
#
#   assets/ground/<name>_c.jpg   colour, with the scan's ambient occlusion partly worked in
#   assets/ground/<name>_s.jpg   red, green: surface normal (x, y); blue: roughness
#   assets/ground/layers.json    per layer: its size on the ground in metres and its mean colour (linear)
#
#   python3 -I tools/build-ground.py <folder with one sub-folder per material> [<folder to write to>]
#
# Each sub-folder holds Diffuse.jpg, nor_gl.jpg, Rough.jpg and AO.jpg as downloaded
# (https://api.polyhaven.com/files/<id> lists them). Needs Pillow.
import json
import os
import sys
from PIL import Image, ImageChops, ImageFile

ImageFile.MAXBLOCK = 1 << 25  # room for the optimised JPEG writer on large pictures

SRC = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'ground')
os.makedirs(OUT, exist_ok=True)

# name in the game, polyhaven id, size of one tile in metres, pixels, mean roughness wanted (None: as scanned)
LAYERS = [
    ('grass', 'leafy_grass', 2.0, 1024, None),
    ('stubble', 'withered_grass', 2.0, 1024, None),
    ('forest', 'forrest_ground_03', 2.0, 1024, None),
    ('gravel', 'gravel_floor_02', 2.0, 1024, 0.86),
    ('soil', 'brown_mud_dry', 1.3, 1024, 0.9),
    ('oldroad', 'asphalt_02', 3.0, 1024, 0.86),
    # the shoulder of the road: trodden earth with stones in it
    ('dirt', 'rocky_trail_02', 2.0, 1024, 0.9),
    # the road: a coarse, worn surface whose stone chips show; laid out a little larger than
    # it was scanned (2 m), so that the chips still read from a car's length away
    ('asphalt', 'asphalt_05', 2.6, 2048, 0.86),
]


def shifted(band, target):
    """Move a band's mean to `target` (0..255), keeping its variation."""
    h = band.histogram()
    mean = sum(i * n for i, n in enumerate(h)) / sum(h)
    return band.point([max(0, min(255, round(i + target - mean))) for i in range(256)])


def linear(v):
    v /= 255.0
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


meta = {}
for name, source, metres, size, roughness in LAYERS:
    folder = os.path.join(SRC, source)
    load = lambda f, mode: Image.open(os.path.join(folder, f)).convert(mode).resize((size, size), Image.LANCZOS)
    colour = load('Diffuse.jpg', 'RGB')
    ao = load('AO.jpg', 'L')
    # half of the occlusion goes into the colour; multiplying in gamma space equals multiplying the light
    shade = ao.point([round(255 * (0.5 + 0.5 * i / 255) ** (1 / 2.2)) for i in range(256)])
    colour = ImageChops.multiply(colour, Image.merge('RGB', (shade, shade, shade)))
    colour.save(os.path.join(OUT, f'{name}_c.jpg'), quality=87, subsampling=1, optimize=True)
    normal = load('nor_gl.jpg', 'RGB')
    rough = load('Rough.jpg', 'L')
    r, g, _ = normal.split()
    # some scans' normals are not centred on "flat": make them so
    r = shifted(r, 127.5)
    g = shifted(g, 127.5)
    if roughness is not None:
        rough = shifted(rough, roughness * 255)
    Image.merge('RGB', (r, g, rough)).save(os.path.join(OUT, f'{name}_s.jpg'), quality=90, subsampling=0, optimize=True)
    mean = []
    for band in colour.split():
        h = band.histogram()
        mean.append(round(sum(linear(i) * n for i, n in enumerate(h)) / sum(h), 4))
    rh = rough.histogram()
    meta[name] = {'source': source, 'metres': metres, 'size': size, 'mean': mean, 'roughness': round(sum(i * n for i, n in enumerate(rh)) / sum(rh) / 255, 3)}
    print(name, meta[name], os.path.getsize(os.path.join(OUT, f'{name}_c.jpg')) // 1024, os.path.getsize(os.path.join(OUT, f'{name}_s.jpg')) // 1024)

with open(os.path.join(OUT, 'layers.json'), 'w') as f:
    json.dump(meta, f, indent=2)
    f.write('\n')
