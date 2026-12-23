"""Fetch texture maps (and optionally models) of polyhaven.com assets (CC0) into a cache directory.

    python3 -I tools/veg/fetch.py <cache dir> <asset id> <resolution, e.g. 2k> <map>[:<format>] [<map> ...]

A map is a key of https://api.polyhaven.com/files/<asset id>, e.g. leaves_diff, leaves_alpha, nor_gl.
Formats: jpg (default), png. "gltf" fetches the model with everything it includes.
Each asset goes into its own directory: <cache dir>/<asset id>/.
"""
import json
import os
import subprocess
import sys


def curl(url, out):
    if os.path.exists(out) and os.path.getsize(out) > 0:
        return
    try:
        subprocess.run(['curl', '-sS', '-f', '-m', '900', '--retry', '5', '--retry-all-errors', '--retry-delay', '2', '-A', 'curl/8', '-o', out, url], check=True)
    except subprocess.CalledProcessError:
        if os.path.exists(out):
            os.remove(out)
        raise


def main():
    cache, asset, res = sys.argv[1:4]
    maps = sys.argv[4:]
    d = os.path.join(cache, asset)
    os.makedirs(d, exist_ok=True)
    listing = os.path.join(d, 'files.json')
    curl('https://api.polyhaven.com/files/' + asset, listing)
    files = json.load(open(listing))
    if not maps:
        print(asset, 'maps:', ' '.join(k for k in files if k not in ('blend', 'gltf', 'usd', 'fbx')))
        return
    for m in maps:
        name, _, fmt = m.partition(':')
        fmt = fmt or 'jpg'
        if name == 'gltf':
            g = files['gltf'][res]['gltf']
            curl(g['url'], os.path.join(d, os.path.basename(g['url'])))
            for rel, inc in g.get('include', {}).items():
                out = os.path.join(d, rel)
                os.makedirs(os.path.dirname(out), exist_ok=True)
                curl(inc['url'], out)
            continue
        if name not in files:
            print('no map', name, 'in', asset, '- have:', ' '.join(files.keys()))
            sys.exit(1)
        entry = files[name][res][fmt]
        curl(entry['url'], os.path.join(d, os.path.basename(entry['url'])))
        print(os.path.basename(entry['url']), entry['size'] // 1024, 'k')


main()
