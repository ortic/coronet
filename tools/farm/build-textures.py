# Turns the scanned surfaces fetched from polyhaven.com into the pictures the farm uses.
#
#   python3 -I tools/farm/build-textures.py <download root> <assets/farm>
#
# For every surface two JPEGs are written:
#   <name>_c.jpg   colour (sRGB), with part of the scan's ambient occlusion multiplied in
#   <name>_n.jpg   red, green: the normal's x and y (OpenGL convention), blue: roughness
# and surfaces.json lists them in the order of the layers of the texture arrays.
#
# The downloads are data, never code: run with -I and keep this script outside them.
import json
import os
import sys
from PIL import Image, ImageChops, ImageEnhance

# name, polyhaven id, pixels, metres covered by one repeat, how much of the scan's
# occlusion goes into the colour, colour gain (r, g, b), saturation, normal strength
SURFACES = [
    ('timber', 'weathered_plank_siding', 1024, 1.57, 0.7, (1.0, 1.0, 1.0), 1.0, 1.0),
    ('darkboards', 'weathered_planks', 1024, 2.0, 0.7, (1.0, 1.0, 1.0), 1.0, 1.0),
    ('boards', 'brown_planks_03', 1024, 1.0, 0.7, (1.0, 1.0, 1.0), 1.0, 1.0),
    ('plank', 'brown_planks_09', 512, 1.0, 0.6, (1.0, 1.0, 1.0), 1.0, 1.0),
    ('tiles', 'clay_roof_tiles_03', 1024, 2.6, 0.75, (0.84, 0.8, 0.78), 0.72, 1.0),
    ('plaster', 'painted_plaster_wall', 1024, 2.0, 0.5, (1.0, 1.0, 1.0), 1.0, 1.0),
    ('stone', 'medieval_blocks_03', 1024, 2.0, 0.7, (1.0, 1.0, 1.0), 1.0, 1.0),
    ('rubble', 'rustic_stone_wall', 1024, 1.52, 0.7, (0.92, 0.92, 0.94), 0.8, 1.0),
    ('cobble', 'cobblestone_floor_13', 1024, 2.0, 0.7, (2.1, 2.08, 2.15), 0.8, 1.0),
    ('concrete', 'concrete_floor_02', 512, 2.0, 0.5, (1.0, 1.0, 1.0), 1.0, 1.0),
    ('eternit', 'asbestos_sheet_02', 512, 1.8, 0.6, (1.0, 1.0, 1.0), 1.0, 1.0),
    ('straw', 'reed_roof_04', 1024, 2.5, 0.6, (1.0, 1.0, 1.0), 1.0, 1.0),
    ('bark', 'bark_brown_02', 512, 1.0, 0.7, (1.0, 1.0, 1.0), 1.0, 1.0),
    ('mud', 'brown_mud_03', 512, 1.3, 0.6, (1.0, 1.0, 1.0), 1.0, 1.0),
]


def load(folder, name):
    for ext in ('png', 'jpg'):
        path = os.path.join(folder, '%s_1k.%s' % (name, ext))
        if os.path.exists(path):
            im = Image.open(path)
            im.load()
            return im.convert('RGB')
    raise SystemExit('missing %s in %s' % (name, folder))


def main():
    root, out = sys.argv[1:3]
    os.makedirs(out, exist_ok=True)
    listing = []
    total = 0
    for name, asset, size, metres, occlusion, gain, saturation, strength in SURFACES:
        folder = os.path.join(root, asset)
        colour = load(folder, 'Diffuse')
        normal = load(folder, 'nor_gl')
        arm = load(folder, 'arm')
        ao, rough, _metal = arm.split()

        # colour: occlusion of the scan's own relief, then the grading
        shade = ao.point(lambda v: int(255 * (1 - occlusion) + occlusion * v + 0.5))
        colour = ImageChops.multiply(colour, Image.merge('RGB', (shade, shade, shade)))
        if saturation != 1.0:
            colour = ImageEnhance.Color(colour).enhance(saturation)
        if gain != (1.0, 1.0, 1.0):
            r, g, b = colour.split()
            r, g, b = [c.point(lambda v, k=k: min(255, int(v * k + 0.5))) for c, k in zip((r, g, b), gain)]
            colour = Image.merge('RGB', (r, g, b))

        # normal: x and y, steepened or flattened about the middle; roughness into blue
        nx, ny, _nz = normal.split()
        if strength != 1.0:
            nx, ny = [c.point(lambda v: max(0, min(255, int(127.5 + (v - 127.5) * strength + 0.5)))) for c in (nx, ny)]
        packed = Image.merge('RGB', (nx, ny, rough))

        if size != colour.width:
            colour = colour.resize((size, size), Image.LANCZOS)
            packed = packed.resize((size, size), Image.LANCZOS)
        c_path = os.path.join(out, name + '_c.jpg')
        n_path = os.path.join(out, name + '_n.jpg')
        colour.save(c_path, quality=86, subsampling=2, optimize=True)
        packed.save(n_path, quality=88, subsampling=0, optimize=True)
        kb = (os.path.getsize(c_path) + os.path.getsize(n_path)) // 1024
        total += kb
        print('%-11s %-24s %4d px  %4d KB' % (name, asset, size, kb))
        listing.append({'name': name, 'source': asset, 'metres': metres})
    with open(os.path.join(out, 'surfaces.json'), 'w') as f:
        json.dump({'licence': 'CC0, polyhaven.com', 'layers': listing}, f, indent=1)
    print('total %d KB' % total)


main()
