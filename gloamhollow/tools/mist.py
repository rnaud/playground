"""Mist banks: white-on-black density paintings (art/prompts/mist.txt) cut into one density atlas.
mist.py <in.jpg> <out dir> <width px> -> <out>/mist.png (grey = density, one bank per frame, stacked) + mist.json frames.
Each bank is found as a band of rows with mist in it, cropped to where it is, and scaled (box filter) to `width`."""
import sys, json, numpy as np
from PIL import Image
src, out, W = sys.argv[1], sys.argv[2], int(sys.argv[3])
g = np.asarray(Image.open(src).convert('L')).astype(np.float32) / 255
g = np.clip((g - 0.04) / 0.9, 0, 1)                          # the jpeg's near-black is no mist
rows = g.max(1) > 0.08
bands, y = [], 0
while y < len(rows):
    if rows[y]:
        y0 = y
        while y < len(rows) and rows[y]: y += 1
        if y - y0 > 20: bands.append((y0, y))
    y += 1
ims = []
for y0, y1 in bands:
    b = g[y0:y1]; cols = np.where(b.max(0) > 0.08)[0]; b = b[:, cols[0]:cols[-1] + 1]
    h = max(4, round(b.shape[0] * W / b.shape[1]))
    ims.append(np.asarray(Image.fromarray((b * 255).astype(np.uint8)).resize((W, h), Image.BOX)))
H = sum(i.shape[0] for i in ims); sheet = np.zeros((H, W), np.uint8); frames, y = [], 0
for i in ims: sheet[y:y + i.shape[0]] = i; frames.append({'x': 0, 'y': y, 'w': W, 'h': i.shape[0]}); y += i.shape[0]
Image.fromarray(sheet).save(f'{out}/mist.png'); json.dump({'frames': frames}, open(f'{out}/mist.json', 'w'))
print('mist', len(frames), 'banks', [f['h'] for f in frames])
