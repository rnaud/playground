"""Register Nano Banana normal maps (art/normals/**) onto their source images and clean them up.
uv run --with pillow --with numpy tools/align_normals.py [substring filter]
For each art/normals/<rel>.png, the source is art/<rel>.(png|jpg). Sprites: the normal map's non-black mask is
matched to the source's magenta-keyed alpha by a small shift+scale search; scenes: gradient maps are matched by shift.
Then the green channel is checked against the silhouette (up must be up), silhouette rounding is blended in at the
edges, and everything outside the source alpha becomes flat (128,128,255). Writes art/normals_al/<rel>.png."""
import os, sys, glob, numpy as np
from PIL import Image, ImageFilter
filt = sys.argv[1:]
SCENES = ('bg_street', 'bg_quai', 'ground2', 'metro_bg', 'metro_ground')

def key_alpha(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    k = np.clip((np.minimum(r, b) - g) / 0.6, 0, 1)
    al = 1 - np.clip((k - 0.25) / 0.35, 0, 1); al[(k > 0.55) & (np.abs(r - b) < 0.35)] = 0
    return al

def blur(a, r):
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))
    return np.asarray(im).astype(np.float32) / 255

def warp(img, s, dx, dy, W, H):
    """sample img (any size) so that out(x,y) = img((x - cx)/s + cx - dx, ...) in source pixel units"""
    im = Image.fromarray(img).resize((W, H), Image.BILINEAR)
    cx, cy = W / 2, H / 2
    # affine maps output -> input
    a = 1 / s; c = cx - a * cx - dx; f = cy - a * cy - dy
    return np.asarray(im.transform((W, H), Image.AFFINE, (a, 0, c, 0, a, f), Image.BILINEAR))

def search(src_m, nb, W, H, scales, shifts, score):
    best = (-1e9, 1, 0, 0)
    for s in scales:
        for dx in shifts:
            for dy in shifts:
                m = warp(nb, s, dx, dy, W, H).astype(np.float32) / 255
                v = score(src_m, m)
                if v > best[0]: best = (v, s, dx, dy)
    return best

done = 0
for npath in sorted(glob.glob('art/normals/**/*.png', recursive=True)):
    rel = npath[len('art/normals/'):-4]
    if filt and not any(f in npath for f in filt): continue
    src = next((p for p in (f'art/{rel}.png', f'art/{rel}.jpg') if os.path.exists(p)), None)
    if not src: print('no source for', npath); continue
    S = Image.open(src).convert('RGB'); W, H = S.size
    rgb = np.asarray(S).astype(np.float32) / 255
    al = key_alpha(rgb)
    N = np.asarray(Image.open(npath).convert('RGB'))
    scene = any(s in rel for s in SCENES)
    # registration at quarter resolution
    q = 4; w4, h4 = W // q, H // q
    if scene:
        lum = blur(rgb.mean(-1), 1)
        lum4 = np.asarray(Image.fromarray((lum * 255).astype(np.uint8)).resize((w4, h4), Image.BOX)).astype(np.float32) / 255
        gs = np.abs(np.diff(lum4, axis=1, prepend=0)) + np.abs(np.diff(lum4, axis=0, prepend=0)); gs -= gs.mean()
        nb4 = np.asarray(Image.fromarray(N).resize((w4, h4), Image.BOX)).astype(np.float32).mean(-1).astype(np.uint8)
        def sc(a, m):
            g = np.abs(np.diff(m, axis=1, prepend=0)) + np.abs(np.diff(m, axis=0, prepend=0)); return float((a * (g - g.mean())).sum())
        v, s, dx, dy = search(gs, nb4, w4, h4, [1.0], range(-6, 7), sc)
        print(f'{rel}: shift {dx * q},{dy * q}')
    else:
        a4 = np.asarray(Image.fromarray((al * 255).astype(np.uint8)).resize((w4, h4), Image.BOX)).astype(np.float32) / 255 > 0.5
        m4 = (np.asarray(Image.fromarray(N).resize((w4, h4), Image.BOX)).astype(np.float32).max(-1) > 40).astype(np.uint8) * 255
        def sc(a, m):
            m = m > 0.5; return (a & m).sum() / max(1, (a | m).sum())
        v, s, dx, dy = search(a4, m4, w4, h4, [0.97, 0.985, 1.0, 1.015, 1.03], range(-5, 6), sc)
        v2, s2, dx2, dy2 = search(a4, m4, w4, h4, [s - 0.006, s, s + 0.006], [dx - 0.5, dx, dx + 0.5], sc)
        if v2 > v: v, s, dx, dy = v2, s2, dx2, dy2
        print(f'{rel}: IoU {v:.3f} scale {s:.3f} shift {dx * q:.0f},{dy * q:.0f}')
    Nw = warp(N, s, dx * q, dy * q, W, H).astype(np.float32) / 255
    n = Nw * 2 - 1
    nbmask = Nw.max(-1) > 0.16
    # silhouette rounding: outward normal from the blurred alpha
    if not scene:
        r = max(2, min(W, H) * 0.012); b = blur(al, r)
        gx = np.gradient(b, axis=1) * r * 2.2; gy = np.gradient(b, axis=0) * r * 2.2
        sil = np.dstack([-gx, gy, np.ones_like(gx)])  # y up: alpha growing downward = top edge = facing up
        # convention check: green must agree with the silhouette's up/down (and red with left/right)
        w8 = (al > 0.5) & nbmask & (np.abs(gy) > 0.05)
        if w8.sum() > 200 and (n[..., 1][w8] * sil[..., 1][w8]).mean() < 0: n[..., 1] *= -1; print('  flipped green')
        w8 = (al > 0.5) & nbmask & (np.abs(gx) > 0.05)
        if w8.sum() > 200 and (n[..., 0][w8] * sil[..., 0][w8]).mean() < 0: n[..., 0] *= -1; print('  flipped red')
        n = np.where(nbmask[..., None], n + sil * 0.35, sil)
    n[..., 2] = np.maximum(n[..., 2], 0.15)
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-6
    out = (n * 0.5 + 0.5)
    if not scene: out = np.where((al > 0.02)[..., None], out, np.array([0.5, 0.5, 1.0]))
    os.makedirs(os.path.dirname(f'art/normals_al/{rel}.png'), exist_ok=True)
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8), 'RGB').save(f'art/normals_al/{rel}.png'); done += 1
print('aligned', done)
