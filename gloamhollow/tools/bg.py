"""Background layer: key magenta (optional), resize to height, quantize. bg.py in out height [--key] [--colors N] [--crop y0,y1 fractions]"""
import sys, argparse, numpy as np
from PIL import Image
ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('out'); ap.add_argument('h', type=int)
ap.add_argument('--key', action='store_true'); ap.add_argument('--colors', type=int, default=96); ap.add_argument('--crop', default=''); ap.add_argument('--smooth', type=int, default=0, help='blur radius (output px) for a gradient whose painted dither turns to dotted bands under the palette'); ap.add_argument('--normals', default='', help='aligned normal map: cut and scaled the same, written next to out as *_n.png')
a = ap.parse_args()
im = Image.open(a.src).convert('RGB')
if a.crop:
    y0, y1 = [float(v) for v in a.crop.split(',')]; im = im.crop((0, int(y0 * im.height), im.width, int(y1 * im.height)))
rgb = np.asarray(im).astype(np.float32) / 255
al = np.ones(rgb.shape[:2], np.float32)
if a.key:
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    k = np.clip((np.minimum(r, b) - g) / 0.6, 0, 1); al = 1 - np.clip((k - 0.25) / 0.35, 0, 1)
w = round(im.width * a.h / im.height)
pre = np.dstack([rgb * al[..., None], al])
sm = np.asarray(Image.fromarray((pre * 255).astype(np.uint8), 'RGBA').resize((w, a.h), Image.BOX)).astype(np.float32) / 255
A = sm[..., 3]; c = sm[..., :3] / np.maximum(A[..., None], 1e-4)
if a.smooth:   # a soft blur, kept off strong edges (the moon's rim, the cloud edges): flattens the dots, keeps the shapes
    from PIL import ImageFilter
    bl = np.asarray(Image.fromarray((c * 255).astype(np.uint8), 'RGB').filter(ImageFilter.GaussianBlur(a.smooth))).astype(np.float32) / 255
    g = np.abs(np.diff(c.mean(-1), axis=0, prepend=c[:1].mean(-1))) + np.abs(np.diff(c.mean(-1), axis=1, prepend=c[:, :1].mean(-1)))
    gs = np.asarray(Image.fromarray((np.clip(g * 4, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1))).astype(np.float32) / 255
    k = np.clip((gs - 0.25) / 0.3, 0, 1)[..., None]; c = bl * (1 - k) + c * k
mag = (c[..., 0] - c[..., 1] > 0.08) & (c[..., 2] - c[..., 1] > 0.08)   # leftover key fringe -> the cool grey of the rock
c[mag] = c[mag].min(-1, keepdims=True) * np.array([0.9, 1.0, 1.05]) if a.key else c[mag]
lum = c.mean(-1, keepdims=True); c = np.clip(lum + (c - lum) * 1.15, 0, 1)
q = Image.fromarray((c * 255).astype(np.uint8), 'RGB').quantize(a.colors, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).convert('RGB')
out = np.dstack([np.asarray(q), (A > (0.6 if a.key else 0.5)) * 255]).astype(np.uint8)
# seamless wrap: crossfade-free hard cut is fine for pixel art; trim 0
Image.fromarray(out, 'RGBA').save(a.out); print(a.out, w, a.h)
if a.normals:
    N = Image.open(a.normals).convert('RGB')
    if a.crop: N = N.crop((0, int(y0 * N.height), N.width, int(y1 * N.height)))
    nv = (np.asarray(N).astype(np.float32) / 255 * 2 - 1) * al[..., None]; ns = np.zeros((a.h, w, 3), np.float32)
    for c in range(3): ns[..., c] = np.asarray(Image.fromarray(nv[..., c], 'F').resize((w, a.h), Image.BOX))
    ns[..., 2] = np.maximum(ns[..., 2], 0.05); ns /= np.linalg.norm(ns, axis=-1, keepdims=True)
    Image.fromarray(np.dstack([((ns * 0.5 + 0.5) * 255).round(), (A > (0.6 if a.key else 0.5)) * 255]).astype(np.uint8), 'RGBA').save(a.out.replace('.png', '_n.png'))
