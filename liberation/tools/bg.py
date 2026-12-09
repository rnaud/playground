"""Background layer: key magenta (optional), resize to height, quantize. bg.py in out height [--key] [--colors N] [--crop y0,y1 fractions]"""
import os, sys, argparse, numpy as np
sys.path.insert(0, os.path.dirname(__file__)); import nrm
from PIL import Image
ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('out'); ap.add_argument('h', type=int)
ap.add_argument('--key', action='store_true'); ap.add_argument('--colors', type=int, default=96); ap.add_argument('--crop', default=''); ap.add_argument('--normals', default='')
a = ap.parse_args()
im = Image.open(a.src).convert('RGB')
NM = nrm.load(a.normals, im.size) if a.normals else None
if a.crop:
    y0, y1 = [float(v) for v in a.crop.split(',')]; box = (0, int(y0 * im.height), im.width, int(y1 * im.height)); im = im.crop(box)
    if NM is not None: NM = NM[box[1]:box[3]]
rgb = np.asarray(im).astype(np.float32) / 255
al = np.ones(rgb.shape[:2], np.float32)
if a.key:
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    k = np.clip((np.minimum(r, b) - g) / 0.6, 0, 1); al = 1 - np.clip((k - 0.25) / 0.35, 0, 1)
w = round(im.width * a.h / im.height)
pre = np.dstack([rgb * al[..., None], al])
sm = np.asarray(Image.fromarray((pre * 255).astype(np.uint8), 'RGBA').resize((w, a.h), Image.BOX)).astype(np.float32) / 255
A = sm[..., 3]; c = sm[..., :3] / np.maximum(A[..., None], 1e-4)
lum = c.mean(-1, keepdims=True); c = np.clip(lum + (c - lum) * 1.15, 0, 1)
q = Image.fromarray((c * 255).astype(np.uint8), 'RGB').quantize(a.colors, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).convert('RGB')
out = np.dstack([np.asarray(q), (A > 0.5) * 255]).astype(np.uint8)
# seamless wrap: crossfade-free hard cut is fine for pixel art; trim 0
Image.fromarray(out, 'RGBA').save(a.out); print(a.out, w, a.h)
if NM is not None: Image.fromarray(nrm.to_rgba(nrm.down(NM, al, w, a.h), A > 0.5), 'RGBA').save(a.out[:-4] + '_n.png')
