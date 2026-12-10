"""Shared palette entries from the generated art: every opaque pixel of the assets, quantised to N colours.
palette.py <assets dir> <N> [--own name:K ...] -> <assets>/palette.json (hex ints). The game adds them to its ramps so the
final palette snap keeps the painted colours instead of pulling them onto the nearest procedural ramp.
--own bg_sky:16 gives one asset K entries of its own (out of N), quantised from it alone: the sky's long soft gradient
and the moon's halo lost to the shared cut, which spends its entries where most px are (the rock), and the snap drew
them as wide flat rings and turned the cream moon blue and peach. Its distinct colours count once each, so the
few moon px get entries next to the wide dark sky."""
import sys, json, glob, os, numpy as np
from PIL import Image
args = sys.argv[1:]
d, n = args[0], int(args[1])
own = dict((s.split(':')[0], int(s.split(':')[1])) for i, s in enumerate(args) if i > 0 and args[i - 1] == '--own')
def pixels(f, cap=40000):
    a = np.asarray(Image.open(f).convert('RGBA')); p = a[..., :3][a[..., 3] > 127]
    return p[np.random.default_rng(1).choice(len(p), cap, replace=False)] if len(p) > cap else p
def cut(p, k):
    q = Image.fromarray(p[None].astype(np.uint8), 'RGB').quantize(k, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    return np.array(q.getpalette()[:k * 3]).reshape(-1, 3)
skip = {'mist'}                                                # a density map, not colours
shared = [pixels(f) for f in sorted(glob.glob(f'{d}/*.png')) if not f.endswith('_n.png') and os.path.basename(f)[:-4] not in own | skip]
pal = [cut(np.concatenate(shared), n - sum(own.values()))] + [cut(np.unique(pixels(f'{d}/{k}.png', 10**7), axis=0), v) for k, v in own.items()]   # each colour once: the moon and halo count
pal = np.concatenate(pal)
json.dump([int(r) << 16 | int(g) << 8 | int(b) for r, g, b in pal], open(f'{d}/palette.json', 'w'))
print('palette', len(pal), 'own', own)
