# Fetches files of polyhaven.com assets (all CC0), each asset into its own directory.
#
#   python3 -I tools/farm/fetch.py <download root> <resolution> <format> <maps> <asset id> [<asset id> ...]
#
#   maps    comma separated: Diffuse, nor_gl, arm, Rough, AO, Displacement ... as the API names them,
#           or "gltf" for a model (the .gltf, its .bin and its textures)
#   format  jpg or png (ignored for gltf)
#
# Files already there with the right checksum are kept, so the script can be run again.
import hashlib
import json
import os
import subprocess
import sys

API = 'https://api.polyhaven.com/files/'
HOST = 'https://dl.polyhaven.org/'


def curl(url, path):
    subprocess.run(['curl', '-s', '-f', '-A', 'curl/8', '--retry', '5', '--retry-all-errors', '--retry-delay', '2', '-o', path, url], check=True)


def md5(path):
    h = hashlib.md5()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1 << 20), b''):
            h.update(block)
    return h.hexdigest()


def get(entry, path):
    url = entry['url']
    if not url.startswith(HOST):
        raise SystemExit('unexpected address ' + url)
    if os.path.exists(path) and md5(path) == entry.get('md5'):
        return False
    os.makedirs(os.path.dirname(path), exist_ok=True)
    curl(url, path)
    if entry.get('md5') and md5(path) != entry['md5']:
        raise SystemExit('checksum of ' + path + ' is wrong')
    return True


def safe(name):
    # names from the API become file names: nothing but plain relative paths
    parts = [p for p in name.replace('\\', '/').split('/') if p not in ('', '.', '..')]
    if not parts or any(not all(c.isalnum() or c in '._-' for c in p) for p in parts):
        raise SystemExit('unexpected file name ' + name)
    return os.path.join(*parts)


def main():
    root, res, fmt, maps = sys.argv[1:5]
    for asset in sys.argv[5:]:
        if not all(c.isalnum() or c == '_' for c in asset):
            raise SystemExit('unexpected asset id ' + asset)
        folder = os.path.join(root, asset)
        os.makedirs(folder, exist_ok=True)
        listing = os.path.join(folder, 'files.json')
        if not os.path.exists(listing):
            curl(API + asset, listing)
        with open(listing) as f:
            files = json.load(f)
        got = 0
        for m in maps.split(','):
            if m == 'gltf':
                entry = files['gltf'][res]['gltf']
                got += get(entry, os.path.join(folder, res, asset + '.gltf'))
                for name, inc in entry.get('include', {}).items():
                    got += get(inc, os.path.join(folder, res, safe(name)))
            else:
                if m not in files:
                    print('  ', asset, 'has no', m, '(has', ', '.join(k for k in files if k not in ('blend', 'gltf', 'mtlx')) + ')')
                    continue
                got += get(files[m][res][fmt], os.path.join(folder, '%s_%s.%s' % (m, res, fmt)))
        print(asset, res, maps, '-', got, 'fetched')


main()
