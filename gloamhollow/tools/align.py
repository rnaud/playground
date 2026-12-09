"""Fit a generated normal map onto its source painting and decode it.
align.py <source.jpg> <normals.jpg> <out.png> [--key]
The model repaints rather than traces, so the map can sit a few px off or be scaled a little. This searches shift
and scale for the best match of edges (with --key: of the silhouettes against the magenta), prints the score, checks
which way green points (top edges must face up) and writes the normal map at the source's size, OpenGL encoding
(r = right, g = up), renormalised. Exit status 2 when the fit is too poor to use."""
import sys, argparse, numpy as np
from PIL import Image
ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('nrm'); ap.add_argument('out'); ap.add_argument('--key', nargs='?', const='magenta', default='', help='silhouettes against the key colour: magenta (default) or green')
ap.add_argument('--min', type=float, default=0.35)
a = ap.parse_args()
S = Image.open(a.src).convert('RGB'); W, H = S.size
src = np.asarray(S).astype(np.float32) / 255
N0 = Image.open(a.nrm).convert('RGB')
def lum(x): return x[..., 0] * 0.3 + x[..., 1] * 0.59 + x[..., 2] * 0.11
def edges(m):
    gx = np.zeros_like(m); gy = np.zeros_like(m); gx[:, 1:-1] = m[:, 2:] - m[:, :-2]; gy[1:-1] = m[2:] - m[:-2]
    e = np.hypot(gx, gy); return (e - e.mean()) / (e.std() + 1e-6)
def small(img, f): return np.asarray(img.resize((max(1, img.width // f), max(1, img.height // f)), Image.BOX)).astype(np.float32) / 255
def feat_src(f):
    x = small(S, f)
    if a.key == 'green': return ((x[..., 1] - np.maximum(x[..., 0], x[..., 2])) < 0.3).astype(np.float32)
    if a.key: return ((np.minimum(x[..., 0], x[..., 2]) - x[..., 1]) < 0.3).astype(np.float32)
    return edges(lum(x))
def feat_nrm(img, f):
    x = small(img, f) * 2 - 1
    if a.key: return (np.hypot(x[..., 0], x[..., 1]) + np.abs(x[..., 2] - 1) > 0.12).astype(np.float32)
    return edges(np.hypot(x[..., 0], x[..., 1]))
def score(fs, fn, dx, dy):
    sh = np.roll(np.roll(fn, dy, 0), dx, 1); m = 8
    A, B = fs[m:-m, m:-m], sh[m:-m, m:-m]
    if a.key: return (A * B).sum() / max(1, ((A + B) > 0).sum())      # IoU of the silhouettes
    return (A * B).mean()                                             # edge correlation
best = (-9, 0, 0, 1.0)
for sc in (0.97, 0.98, 0.99, 1.0, 1.01, 1.02, 1.03):                 # coarse: 1/4 size
    w, h = round(W * sc), round(H * sc)
    N = N0.resize((w, h), Image.LANCZOS); c = Image.new('RGB', (W, H), (128, 128, 255)); c.paste(N, ((W - w) // 2, (H - h) // 2))
    fs, fn = feat_src(4), feat_nrm(c, 4)
    for dy in range(-6, 7):
        for dx in range(-6, 7):
            s = score(fs, fn, dx, dy)
            if s > best[0]: best = (s, dx * 4, dy * 4, sc)
s0, dx0, dy0, sc = best
w, h = round(W * sc), round(H * sc)
N = N0.resize((w, h), Image.LANCZOS); C = Image.new('RGB', (W, H), (128, 128, 255)); C.paste(N, ((W - w) // 2, (H - h) // 2))
fs, fn = feat_src(1), feat_nrm(C, 1)
best = (-9, 0, 0)
for dy in range(dy0 - 4, dy0 + 5):                                    # fine: full size, 1 px
    for dx in range(dx0 - 4, dx0 + 5):
        s = score(fs, fn, dx, dy)
        if s > best[0]: best = (s, dx, dy)
s, dx, dy = best
base = score(fs, feat_nrm(N0.resize((W, H), Image.LANCZOS), 1), 0, 0)
n = np.roll(np.roll(np.asarray(C).astype(np.float32) / 255 * 2 - 1, dy, 0), dx, 1)
n[..., 2] = np.maximum(n[..., 2], 0.05); n /= np.linalg.norm(n, axis=-1, keepdims=True)
# green: on the tops of things (solid px with open or darker space above) the normal must lean up
if a.key: solid = fs > 0.5
else: solid = lum(src) > 0
L = lum(src); top = solid.copy(); top[6:] &= ~solid[:-6] if a.key else (L[6:] - L[:-6] > 0.12)
top[:6] = False
g = float(n[..., 1][top].mean()) if top.any() else 0.0
flip = g < 0
if flip: n[..., 1] *= -1
print(f'{a.out}: fit {s:.3f} (unaligned {base:.3f}) shift {dx},{dy} scale {sc} green-on-tops {g:+.3f}{" FLIPPED" if flip else ""}')
Image.fromarray(((n * 0.5 + 0.5) * 255).round().astype(np.uint8), 'RGB').save(a.out)
sys.exit(2 if s < a.min else 0)
