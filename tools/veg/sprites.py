"""List the separate shapes of an alpha map: their boxes, and the two ends of their long axis.

    python3 -I tools/veg/sprites.py <alpha picture> [<least area in pixels of the full picture>]

Prints one line per shape: x0 y0 x1 y1 (pixels of the full picture), area, and the end points of
the long axis: first the narrow end (where a leaf's stalk is), then the broad end. Used once, by
hand, to write the sprite tables in bake.js.
"""
import sys
from PIL import Image


def shapes(path, least=3000, work=1024):
    im = Image.open(path).convert('L')
    full = im.size[0]
    k = full / work
    small = im.resize((work, work), Image.BOX)
    px = small.load()
    seen = bytearray(work * work)
    out = []
    for y0 in range(work):
        for x0 in range(work):
            if seen[y0 * work + x0] or px[x0, y0] < 128:
                continue
            stack = [(x0, y0)]
            seen[y0 * work + x0] = 1
            pts = []
            while stack:
                x, y = stack.pop()
                pts.append((x, y))
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    u, v = x + dx, y + dy
                    if 0 <= u < work and 0 <= v < work and not seen[v * work + u] and px[u, v] >= 128:
                        seen[v * work + u] = 1
                        stack.append((u, v))
            if len(pts) * k * k < least:
                continue
            n = len(pts)
            mx = sum(p[0] for p in pts) / n
            my = sum(p[1] for p in pts) / n
            sxx = sum((p[0] - mx) ** 2 for p in pts) / n
            syy = sum((p[1] - my) ** 2 for p in pts) / n
            sxy = sum((p[0] - mx) * (p[1] - my) for p in pts) / n
            # long axis of the shape
            import math
            ang = 0.5 * math.atan2(2 * sxy, sxx - syy)
            ax, ay = math.cos(ang), math.sin(ang)
            proj = [(p[0] - mx) * ax + (p[1] - my) * ay for p in pts]
            lo, hi = min(proj), max(proj)
            # which end is narrow: compare the spread across the axis near both ends
            def width(a, b):
                sel = [abs(-(p[0] - mx) * ay + (p[1] - my) * ax) for p, t in zip(pts, proj) if a <= t <= b]
                return max(sel) if sel else 0
            span = hi - lo
            w_lo = width(lo, lo + span * 0.2)
            w_hi = width(hi - span * 0.2, hi)
            e_lo = (mx + ax * lo, my + ay * lo)
            e_hi = (mx + ax * hi, my + ay * hi)
            base, tip = (e_lo, e_hi) if w_lo < w_hi else (e_hi, e_lo)
            xs = [p[0] for p in pts]
            ys = [p[1] for p in pts]
            out.append((round(min(xs) * k), round(min(ys) * k), round((max(xs) + 1) * k), round((max(ys) + 1) * k), round(n * k * k),
                        (round(base[0] * k), round(base[1] * k)), (round(tip[0] * k), round(tip[1] * k))))
    out.sort(key=lambda s: -s[4])
    return out


if __name__ == '__main__':
    for s in shapes(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 3000):
        print(*s)
