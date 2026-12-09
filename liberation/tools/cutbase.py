"""Cut the first pose out of a magenta sheet and place it on a square magenta canvas as a base for edits.
cutbase.py <sheet> <out.png> [index]"""
import sys, numpy as np
from PIL import Image
src, out = sys.argv[1], sys.argv[2]; idx = int(sys.argv[3]) if len(sys.argv) > 3 else 0
im = Image.open(src).convert('RGB'); a = np.asarray(im).astype(float) / 255
fg = ~((np.minimum(a[..., 0], a[..., 2]) - a[..., 1] > 0.35))
cols = fg.sum(0) > 2; segs = []; s = None; last = -999
for x, v in enumerate(cols):
    if v:
        if s is None: s = x
        elif x - last > 12: segs.append((s, last + 1)); s = x
        last = x
segs.append((s, last + 1))
segs = [g for g in segs if g[1] - g[0] > 60]
x1, x2 = segs[idx]; rows = np.nonzero(fg[:, x1:x2].sum(1) > 1)[0]; y1, y2 = rows.min(), rows.max() + 1
crop = im.crop((x1, y1, x2, y2)); h = y2 - y1; S = int(h / 0.6)
can = Image.new('RGB', (S, S), (255, 0, 255)); can.paste(crop, ((S - (x2 - x1)) // 2, int(S * 0.82) - h))
can.resize((1024, 1024), Image.LANCZOS).save(out); print(out, segs)
