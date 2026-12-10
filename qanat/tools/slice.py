"""Key, slice, downscale and pixelate a Nano Banana sprite sheet.
uv run --with pillow --with numpy tools/slice.py <sheet> <outdir> <name> --h <px for tallest-ref> [--ref N] [--colors 40] [--key magenta|green] [--outline]
Each blob (connected component after dilation) becomes one frame, ordered in reading order.
Writes <outdir>/<name>_<i>.png and <outdir>/<name>.json with anchors (bottom, head-centre x)."""
import sys, json, argparse, numpy as np
from PIL import Image
from collections import deque
ap = argparse.ArgumentParser()
ap.add_argument('sheet'); ap.add_argument('outdir'); ap.add_argument('name')
ap.add_argument('--h', type=float, required=True, help='target pixel height of the reference frame')
ap.add_argument('--ref', type=int, default=0, help='frame index whose height maps to --h (-1 = tallest)')
ap.add_argument('--scale', type=float, default=0, help='explicit downscale factor (overrides --h)')
ap.add_argument('--colors', type=int, default=64)
ap.add_argument('--sat', type=float, default=1.25)
ap.add_argument('--contrast', type=float, default=1.12)
ap.add_argument('--key', default='magenta')
ap.add_argument('--outline', action='store_true')
ap.add_argument('--minarea', type=float, default=0.002)
ap.add_argument('--gap', type=int, default=6, help='dilation in coarse px to join gun parts')
ap.add_argument('--pick', default='')
ap.add_argument('--row', action='store_true')
ap.add_argument('--cols', default='')
ap.add_argument('--bands', type=int, default=0, help='slice by empty row bands then column gaps of this many px')
ap.add_argument('--splitwide', action='store_true')
ap.add_argument('--normals', default='', help='an aligned normal map of the sheet (tools/align.py): cut and scaled the same, written as <name>_n.png')
ap.add_argument('--anchor', default='head', help='head|center|bottom')
a = ap.parse_args()

im = Image.open(a.sheet).convert('RGB'); rgb = np.asarray(im).astype(np.float32) / 255
nrm = np.asarray(Image.open(a.normals).convert('RGB')).astype(np.float32) / 255 * 2 - 1 if a.normals else None
boxes_xy = []
r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
mx, mn = rgb.max(-1), rgb.min(-1); sat = (mx - mn) / np.maximum(mx, 1e-6)
if a.key == 'magenta':
    keyness = np.clip((np.minimum(r, b) - g) / 0.6, 0, 1)  # magenta = high r,b low g
    bg = (keyness > 0.55) & (np.abs(r - b) < 0.35)
else:
    keyness = np.clip((g - np.maximum(r, b)) / 0.6, 0, 1)
    bg = keyness > 0.55
alpha = 1 - np.clip((keyness - 0.25) / 0.35, 0, 1)
alpha[bg] = 0
# despill: pull the key colour out of edge pixels
if a.key == 'magenta':
    # only pixels tinted toward magenta (both r and b above g): a red coat (b ~ g) keeps its red
    sp = (np.minimum(r, b) - g) > 0.08
    lim = g + 0.15
    rgb[..., 0] = np.where(sp, np.minimum(r, lim), r); rgb[..., 2] = np.where(sp, np.minimum(b, lim), b)
else:
    rgb[..., 1] = np.minimum(g, np.maximum(r, b) + 0.05)
fg = alpha > 0.5

# coarse labelling
C = 4; H, W = fg.shape; ch, cw = H // C, W // C
coarse = fg[:ch * C, :cw * C].reshape(ch, C, cw, C).any(axis=(1, 3))
d = coarse.copy()
for _ in range(a.gap):
    e = d.copy(); e[1:] |= d[:-1]; e[:-1] |= d[1:]; e[:, 1:] |= d[:, :-1]; e[:, :-1] |= d[:, 1:]; d = e
lab = np.zeros(d.shape, np.int32); n = 0; boxes = []
for y0 in range(ch):
    for x0 in range(cw):
        if d[y0, x0] and not lab[y0, x0]:
            n += 1; q = deque([(y0, x0)]); lab[y0, x0] = n; ys = [y0, y0]; xs = [x0, x0]; cnt = 0
            while q:
                y, x = q.popleft(); cnt += coarse[y, x]
                ys[0] = min(ys[0], y); ys[1] = max(ys[1], y); xs[0] = min(xs[0], x); xs[1] = max(xs[1], x)
                for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                    if 0 <= yy < ch and 0 <= xx < cw and d[yy, xx] and not lab[yy, xx]:
                        lab[yy, xx] = n; q.append((yy, xx))
            boxes.append([[n], ys, xs, cnt])
big = [b for b in boxes if b[3] > a.minarea * ch * cw]
for sb in boxes:
    if sb in big or sb[3] < 3: continue
    cy, cx = (sb[1][0] + sb[1][1]) / 2, (sb[2][0] + sb[2][1]) / 2
    def dist(b): return max(0, b[2][0] - cx, cx - b[2][1]) + max(0, b[1][0] - cy, cy - b[1][1])
    t = min(big, key=dist)
    if dist(t) > 40: continue
    t[0].append(sb[0][0]); t[1] = [min(t[1][0], sb[1][0]), max(t[1][1], sb[1][1])]; t[2] = [min(t[2][0], sb[2][0]), max(t[2][1], sb[2][1])]
boxes = big
if a.splitwide and len(boxes) > 1:
    # a blob much wider than the median pose is two poses touching: cut it at its emptiest column near the middle
    med = float(np.median([b[2][1] - b[2][0] + 1 for b in boxes])); out = []
    for bx in boxes:
        w = bx[2][1] - bx[2][0] + 1
        if w < med * 1.55: out.append(bx); continue
        m = np.isin(lab, bx[0])[:, bx[2][0]:bx[2][1] + 1] & coarse[:, bx[2][0]:bx[2][1] + 1]
        occ = m.sum(0); lo, hi = int(w * 0.3), int(w * 0.7); cut = bx[2][0] + lo + int(np.argmin(occ[lo:hi]))
        n += 1; lab[:, cut:bx[2][1] + 1][np.isin(lab[:, cut:bx[2][1] + 1], bx[0])] = n
        out.append([list(bx[0]), bx[1][:], [bx[2][0], cut - 1], 0]); out.append([[n], bx[1][:], [cut, bx[2][1]], 0])
    boxes = out
# reading order: rows by vertical centre bands
boxes.sort(key=lambda t: (t[1][0] + t[1][1]) / 2)
rows = []
for bx in boxes:
    cy = (bx[1][0] + bx[1][1]) / 2
    if rows and abs(cy - rows[-1][0]) < (bx[1][1] - bx[1][0]) * 0.5: rows[-1][1].append(bx)
    else: rows.append([cy, [bx]])
order = [bx for _, rr in rows for bx in sorted(rr, key=lambda t: t[2][0])]
if a.row: order = sorted(boxes, key=lambda t: t[2][0])

crops = []
if a.bands:
    def runs(occ, mingap):
        out = []; start = None; last = -10**9
        for i, v in enumerate(occ):
            if v:
                if start is None: start = i
                elif i - last > mingap: out.append((start, last + 1)); start = i
                last = i
        if start is not None: out.append((start, last + 1))
        return out
    soft = alpha > 0.15
    cols = [int(c) for c in a.cols.split(',')] if a.cols else []
    for bi, (y1, y2) in enumerate(runs(soft.sum(1) > 2, a.bands)):
        band = soft[y1:y2]
        segs = runs(band.sum(0) > 0, a.bands)
        if bi < len(cols) and cols[bi]:
            # evenly spaced cells: split at the emptiest column near each nominal boundary
            occ = band.sum(0).astype(float); L, R = segs[0][0], segs[-1][1]; n = cols[bi]; cw = (R - L) / n; cuts = [L]
            for k in range(1, n):
                c = int(L + k * cw); r = int(cw * 0.25); lo = max(L, c - r)
                cuts.append(lo + int(np.argmin(occ[lo:c + r])))
            cuts.append(R); segs = list(zip(cuts[:-1], cuts[1:]))
        for x1, x2 in segs:
            al = (alpha * soft)[y1:y2, x1:x2]; yy, xx = np.nonzero(al > 0.15)
            if len(yy) < 50: continue
            Y1, Y2, X1, X2 = y1 + yy.min(), y1 + yy.max() + 1, x1 + xx.min(), x1 + xx.max() + 1
            crops.append((rgb[Y1:Y2, X1:X2], (alpha * soft)[Y1:Y2, X1:X2])); boxes_xy.append((Y1, Y2, X1, X2))
    order = []
for n_, ys, xs, _c in order:
    m = np.isin(lab, n_)
    mfull = np.kron(m, np.ones((C, C), bool))
    full = np.zeros_like(fg); full[:ch * C, :cw * C] = mfull
    y1, y2, x1, x2 = ys[0] * C, (ys[1] + 1) * C, xs[0] * C, (xs[1] + 1) * C
    al = (alpha * full)[y1:y2, x1:x2]
    yy, xx = np.nonzero(al > 0.5)
    y1b, y2b, x1b, x2b = y1 + yy.min(), y1 + yy.max() + 1, x1 + xx.min(), x1 + xx.max() + 1
    crops.append((rgb[y1b:y2b, x1b:x2b], (alpha * full)[y1b:y2b, x1b:x2b])); boxes_xy.append((y1b, y2b, x1b, x2b))
hs = [c[1].shape[0] for c in crops]
ref = int(np.argmax(hs)) if a.ref < 0 else a.ref
s = a.scale or a.h / hs[ref]

frames = []
allpx = []
small = []; nsmall = []; eyes = []
for (col, al), (Y1, Y2, X1, X2) in zip(crops, boxes_xy):
    h, w = al.shape; nw, nh = max(1, round(w * s)), max(1, round(h * s))
    pre = np.dstack([col * al[..., None], al])  # premultiplied
    img = Image.fromarray((pre * 255).astype(np.uint8), 'RGBA').resize((nw, nh), Image.BOX)
    arr = np.asarray(img).astype(np.float32) / 255
    A = arr[..., 3]; rgbs = arr[..., :3] / np.maximum(A[..., None], 1e-4)
    keep = A > (0.3 if a.bands else 0.45)
    if not keep.any(): keep[keep.shape[0] // 2, keep.shape[1] // 2] = True
    mag = (rgbs[..., 0] - rgbs[..., 1] > 0.12) & (rgbs[..., 2] - rgbs[..., 1] > 0.12) & (np.abs(rgbs[..., 0] - rgbs[..., 2]) < 0.25)
    rgbs[mag] = rgbs[mag].mean(-1, keepdims=True) * np.array([1.0, 0.96, 0.94])  # leftover key fringe -> grey
    lum = rgbs.mean(-1, keepdims=True); rgbs = lum + (rgbs - lum) * a.sat; rgbs = 0.5 + (rgbs - 0.5) * a.contrast
    small.append((np.clip(rgbs, 0, 1), keep)); allpx.append(rgbs[keep])
    # glowing eyes (hot pink in the painting): where they sit, in the frame's px, before the palette loses them
    pk = (col[..., 0] > 0.7) & (col[..., 1] < 0.45) & (col[..., 2] > 0.4) & (col[..., 0] > col[..., 2]) & (al > 0.5)
    eyes.append((float(np.nonzero(pk)[1].mean() * s), float(np.nonzero(pk)[0].mean() * s), int(pk.sum())) if pk.sum() >= 4 else None)
    if nrm is not None:                         # the normals: the same crop, weighted by coverage, box-scaled, renormalised
        nv = nrm[Y1:Y2, X1:X2] * al[..., None]; ns = np.zeros((nh, nw, 3), np.float32)
        for c in range(3):
            ns[..., c] = np.asarray(Image.fromarray(nv[..., c].astype(np.float32), 'F').resize((nw, nh), Image.BOX))
        ns[..., 2] = np.maximum(ns[..., 2], 0.05); ns /= np.linalg.norm(ns, axis=-1, keepdims=True); nsmall.append(ns)
# shared palette for the whole sheet so frames don't flicker
pal_src = np.concatenate(allpx)[None]
pimg = Image.fromarray((pal_src * 255).astype(np.uint8), 'RGB').quantize(a.colors, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
pal = np.array(pimg.getpalette()[:a.colors * 3]).reshape(-1, 3)
darkest = pal[np.argmin(pal.sum(1))]
import os; os.makedirs(a.outdir, exist_ok=True)
meta = []; outs = []; nouts = []
for i, (c, keep) in enumerate(small):
    q = Image.fromarray((c * 255).astype(np.uint8), 'RGB').quantize(palette=pimg, dither=Image.Dither.NONE).convert('RGB')
    out = np.dstack([np.asarray(q), keep * 255]).astype(np.uint8)
    if a.outline:
        k = keep; o = np.zeros_like(k)
        o[1:] |= k[:-1]; o[:-1] |= k[1:]; o[:, 1:] |= k[:, :-1]; o[:, :-1] |= k[:, 1:]
        o &= ~k
        pad = np.zeros((out.shape[0] + 2, out.shape[1] + 2, 4), np.uint8); pad[1:-1, 1:-1] = out
        kp = np.zeros(pad.shape[:2], bool); kp[1:-1, 1:-1] = k
        op = np.zeros_like(kp); op[1:] |= kp[:-1]; op[:-1] |= kp[1:]; op[:, 1:] |= kp[:, :-1]; op[:, :-1] |= kp[:, 1:]; op &= ~kp
        pad[op] = [*(darkest * 0.6).astype(int), 255]; out = pad; keep = kp | op
        if nsmall:                              # the outline px face outward, the way the silhouette does
            npd = np.zeros((out.shape[0], out.shape[1], 3), np.float32); npd[..., 2] = 1; npd[1:-1, 1:-1] = nsmall[i]
            for yy, xx in zip(*np.nonzero(op)):
                dx = int(kp[yy, max(0, xx - 1)]) - int(kp[yy, min(kp.shape[1] - 1, xx + 1)]); dy = int(kp[max(0, yy - 1), xx]) - int(kp[min(kp.shape[0] - 1, yy + 1), xx])
                v = np.array([-dx * 0.6, dy * 0.6, 0.8]); npd[yy, xx] = v / np.linalg.norm(v)
            nsmall[i] = npd
    h, w = keep.shape
    ys, xs = np.nonzero(keep)
    if a.anchor == 'head':
        top = ys.min(); band = ys < top + max(3, (ys.max() - top) * 0.3); ax = xs[band].mean()
    elif a.anchor == 'center': ax = xs.mean()
    else:
        bot = ys > ys.max() - max(2, h * 0.15); ax = xs[bot].mean()
    outs.append(out)
    if nsmall: nouts.append(np.dstack([((nsmall[i] * 0.5 + 0.5) * 255).round(), keep * 255]).astype(np.uint8))
    bot = ys > ys.max() - max(2, h * 0.12)
    up = ys <= ys.min() + (ys.max() - ys.min()) * 0.62  # gun tip: furthest-forward opaque pixel in the upper body
    tx = int(xs[up].max()); ty = int(np.median(ys[up & (xs >= tx - 1)]))
    meta.append({'w': w, 'h': h, 'ax': round(float(ax)), 'ay': h, 'fl': int(xs[bot].min()), 'fr': int(xs[bot].max()), 'tx': tx, 'ty': ty})
    if eyes[i]: o_ = 1 if a.outline else 0; meta[-1]['ex'] = round(eyes[i][0] + o_); meta[-1]['ey'] = round(eyes[i][1] + o_)
if a.pick: idx = [int(v) for v in a.pick.split(',')]; outs = [outs[i] for i in idx]; meta = [meta[i] for i in idx]; nouts = [nouts[i] for i in idx] if nouts else []
W = sum(o.shape[1] + 1 for o in outs); H = max(o.shape[0] for o in outs)
atlas = np.zeros((H, W, 4), np.uint8); x = 0
for o, m in zip(outs, meta):
    atlas[:o.shape[0], x:x + o.shape[1]] = o; m['x'] = x; m['y'] = 0; x += o.shape[1] + 1
Image.fromarray(atlas, 'RGBA').save(f'{a.outdir}/{a.name}.png')
if nouts:
    natl = np.zeros((H, W, 4), np.uint8); natl[..., 0:2] = 128; natl[..., 2] = 255
    for o, m in zip(nouts, meta): natl[:o.shape[0], m['x']:m['x'] + o.shape[1]] = o
    Image.fromarray(natl, 'RGBA').save(f'{a.outdir}/{a.name}_n.png')
json.dump({'scale': round(s, 5), 'frames': meta}, open(f'{a.outdir}/{a.name}.json', 'w'))
print(a.name, len(meta), 'frames, scale', round(s, 4), [(m['w'], m['h']) for m in meta])
