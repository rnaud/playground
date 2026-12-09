"""Turn a folder of single-pose frames (each an edit of base.png on magenta) into one pixel-art atlas.
uv run --with pillow --with numpy tools/frames.py <dir> <out-name> --h 64 [--w 0] [--anchor head|canvas] [--outline] [--colors 64] [--flip]
- one shared downscale factor for the whole set (from base.png), so nothing changes size between frames
- one shared palette for the whole set, so colours never flicker between animations
- anchors: 'head' = head-centroid x + feet y per frame (stable under drift); 'canvas' = the base's
  bottom-centre point in canvas space, applied to every frame (vehicles, whose wrecks change shape)
- per frame it records gun-tip candidates: forward (tx,ty), top (ux,uy), bottom (bx,by)
Writes assets/<out>.png and assets/<out>.json {frames: {name: {...}}}."""
import os, sys, json, argparse, glob, numpy as np
sys.path.insert(0, os.path.dirname(__file__)); import nrm
from PIL import Image
from collections import deque
ap = argparse.ArgumentParser()
ap.add_argument('dir'); ap.add_argument('out')
ap.add_argument('--h', type=float, default=0); ap.add_argument('--w', type=float, default=0)
ap.add_argument('--anchor', default='head'); ap.add_argument('--outline', action='store_true')
ap.add_argument('--colors', type=int, default=64); ap.add_argument('--sat', type=float, default=1.2); ap.add_argument('--contrast', type=float, default=1.1)
ap.add_argument('--normals', default='', help='dir of aligned normal maps (same frame names); writes assets/<out>_n.png')
ap.add_argument('--scale-from', default='', help='take the downscale factor from another atlas json, so variant sets match its size exactly')
ap.add_argument('--only', default='', help='comma list of frame names to include (default all)')
a = ap.parse_args()

def key(path):
    rgb = np.asarray(Image.open(path).convert('RGB')).astype(np.float32) / 255
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    k = np.clip((np.minimum(r, b) - g) / 0.6, 0, 1)
    al = 1 - np.clip((k - 0.25) / 0.35, 0, 1); al[(k > 0.55) & (np.abs(r - b) < 0.35)] = 0
    lim = g + 0.15
    rgb[..., 0] = np.minimum(r, np.maximum(lim, g)); rgb[..., 2] = np.minimum(b, np.maximum(lim, g))
    m = al > 0.5
    # drop specks: keep coarse components bigger than 0.5% of the largest
    C = 8; H, W = m.shape; ch, cw = H // C, W // C
    co = m[:ch * C, :cw * C].reshape(ch, C, cw, C).any(axis=(1, 3))
    lab = np.zeros(co.shape, np.int32); sizes = [0]; n = 0
    for y0 in range(ch):
        for x0 in range(cw):
            if co[y0, x0] and not lab[y0, x0]:
                n += 1; q = deque([(y0, x0)]); lab[y0, x0] = n; c = 0
                while q:
                    y, x = q.popleft(); c += 1
                    for yy in (y - 1, y, y + 1):
                        for xx in (x - 1, x, x + 1):
                            if 0 <= yy < ch and 0 <= xx < cw and co[yy, xx] and not lab[yy, xx]: lab[yy, xx] = n; q.append((yy, xx))
                sizes.append(c)
    if n:
        big = max(sizes); keepl = [i for i, s in enumerate(sizes) if i and s >= big * 0.005]
        km = np.kron(np.isin(lab, keepl), np.ones((C, C), bool)); full = np.zeros_like(m); full[:ch * C, :cw * C] = km
        al = al * full
    return rgb, al

files = sorted(glob.glob(os.path.join(a.dir, '*.png')))
names = [os.path.basename(f)[:-4] for f in files]
if a.only: keepn = a.only.split(','); files = [f for f, n in zip(files, names) if n in keepn or n == 'base']; names = [os.path.basename(f)[:-4] for f in files]
data = {n: key(f) for n, f in zip(names, files)}
brgb, bal = data['base']; ys, xs = np.nonzero(bal > 0.5)
bh, bw = ys.max() - ys.min() + 1, xs.max() - xs.min() + 1
s = json.load(open(a.scale_from))['scale'] if a.scale_from else a.h / bh if a.h else a.w / bw
canvas_anchor = ((xs.min() + xs.max()) / 2, ys.max() + 1)

small = {}; allpx = []
for n, (rgb, al) in data.items():
    yy, xx = np.nonzero(al > 0.5)
    if len(yy) == 0: continue
    y1, y2, x1, x2 = yy.min(), yy.max() + 1, xx.min(), xx.max() + 1
    # pad crop to multiples aligned with the scale grid of the canvas so all frames sample the same lattice
    step = 1 / s
    X1 = int(np.floor(x1 / step) * step); Y1 = int(np.floor(y1 / step) * step)
    col, A = rgb[Y1:y2, X1:x2], al[Y1:y2, X1:x2]
    nw, nh = max(1, round((x2 - X1) * s)), max(1, round((y2 - Y1) * s))
    pre = np.dstack([col * A[..., None], A])
    im = np.asarray(Image.fromarray((pre * 255).astype(np.uint8), 'RGBA').resize((nw, nh), Image.BOX)).astype(np.float32) / 255
    AA = im[..., 3]; c = im[..., :3] / np.maximum(AA[..., None], 1e-4)
    lum = c.mean(-1, keepdims=True); c = np.clip(0.5 + (lum + (c - lum) * a.sat - 0.5) * a.contrast, 0, 1)
    mag = (c[..., 0] - c[..., 1] > 0.12) & (c[..., 2] - c[..., 1] > 0.12) & (np.abs(c[..., 0] - c[..., 2]) < 0.25)
    c[mag] = c[mag].mean(-1, keepdims=True)
    keep = AA > 0.45
    nm = None
    if a.normals: nm = nrm.down((lambda N: N[Y1:y2, X1:x2] if N is not None else None)(nrm.load(os.path.join(a.normals, n + '.png'), (rgb.shape[1], rgb.shape[0]))), A, nw, nh)
    small[n] = (c, keep, X1, Y1, nm); allpx.append(c[keep])
pimg = Image.fromarray((np.concatenate(allpx)[None] * 255).astype(np.uint8), 'RGB').quantize(a.colors, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
pal = np.array(pimg.getpalette()[:a.colors * 3]).reshape(-1, 3); dark = (pal[np.argmin(pal.sum(1))] * 0.6).astype(int)

outs = {}
for n, (c, keep, X1, Y1, nm) in small.items():
    q = np.asarray(Image.fromarray((c * 255).astype(np.uint8), 'RGB').quantize(palette=pimg, dither=Image.Dither.NONE).convert('RGB'))
    img = np.dstack([q, keep * 255]).astype(np.uint8); ox = oy = 0
    nimg = nm if nm is not None else np.tile(nrm.FLAT, (*keep.shape, 1))
    if a.outline:
        p = np.zeros((img.shape[0] + 2, img.shape[1] + 2, 4), np.uint8); p[1:-1, 1:-1] = img
        k = np.zeros(p.shape[:2], bool); k[1:-1, 1:-1] = keep
        o = np.zeros_like(k); o[1:] |= k[:-1]; o[:-1] |= k[1:]; o[:, 1:] |= k[:, :-1]; o[:, :-1] |= k[:, 1:]; o &= ~k
        p[o] = [*dark, 255]; img = p
        pn = np.tile(nrm.FLAT, (*k.shape, 1)); pn[1:-1, 1:-1] = nimg; nimg = nrm.outline(pn, k, o)
        keep = k | o; ox = oy = 1
    ys, xs = np.nonzero(keep); h, w = keep.shape
    if a.anchor == 'canvas':
        ax = (canvas_anchor[0] - X1) * s + ox; ay = (canvas_anchor[1] - Y1) * s + oy
    else:
        top = ys.min(); band = ys < top + max(3, (ys.max() - top) * 0.28); ax = xs[band].mean(); ay = ys.max() + 1
    up = ys <= ys.min() + (ys.max() - ys.min()) * 0.62
    tx = int(xs[up].max()); ty = int(np.median(ys[up & (xs >= tx - 1)]))
    uy = int(ys.min()); ux = int(np.median(xs[ys <= uy + 1]))
    by = int(ys.max()); bx = int(np.median(xs[ys >= by - 1]))
    outs[n] = (img, nrm.to_rgba(nimg, keep), dict(w=w, h=h, ax=round(float(ax)), ay=round(float(ay)), tx=tx, ty=ty, ux=ux, uy=uy, bx=bx, by=by))

# shelf-pack
order = sorted(outs, key=lambda n: -outs[n][0].shape[0]); W = 1024 if a.w else 512
x = y = rowh = 0; pos = {}
for n in order:
    h, w = outs[n][0].shape[:2]
    if x + w > W: x = 0; y += rowh + 1; rowh = 0
    pos[n] = (x, y); x += w + 1; rowh = max(rowh, h)
H = y + rowh; atlas = np.zeros((H, W, 4), np.uint8); natlas = np.zeros((H, W, 4), np.uint8); meta = {}
for n, (img, nimg, m) in outs.items():
    px, py = pos[n]; atlas[py:py + img.shape[0], px:px + img.shape[1]] = img; natlas[py:py + img.shape[0], px:px + img.shape[1]] = nimg; meta[n] = {**m, 'x': px, 'y': py}
os.makedirs('assets', exist_ok=True)
Image.fromarray(atlas, 'RGBA').save(f'assets/{a.out}.png')
if a.normals: Image.fromarray(natlas, 'RGBA').save(f'assets/{a.out}_n.png')
json.dump({'scale': round(s, 5), 'frames': meta}, open(f'assets/{a.out}.json', 'w'))
print(a.out, len(meta), 'frames', f'{W}x{H}', 'scale', round(s, 4), 'base', meta.get('base', {}).get('h'))
