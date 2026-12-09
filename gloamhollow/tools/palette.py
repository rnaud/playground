"""Shared palette entries from the generated art: every opaque pixel of the assets, quantised to N colours.
palette.py <assets dir> <N> -> <assets>/palette.json (hex ints). The game adds them to its ramps so the final
palette snap keeps the painted colours instead of pulling them onto the nearest procedural ramp."""
import sys, json, glob, numpy as np
from PIL import Image
d, n = sys.argv[1], int(sys.argv[2])
px = []
for f in sorted(glob.glob(f'{d}/*.png')):
    if f.endswith('_n.png'): continue
    a = np.asarray(Image.open(f).convert('RGBA')); m = a[..., 3] > 127; p = a[..., :3][m]
    if len(p) > 40000: p = p[np.random.default_rng(1).choice(len(p), 40000, replace=False)]
    px.append(p)
p = np.concatenate(px)[None]
q = Image.fromarray(p.astype(np.uint8), 'RGB').quantize(n, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
pal = np.array(q.getpalette()[:n * 3]).reshape(-1, 3)
json.dump([int(r) << 16 | int(g) << 8 | int(b) for r, g, b in pal], open(f'{d}/palette.json', 'w'))
print('palette', len(pal))
