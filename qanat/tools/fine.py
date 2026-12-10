"""Refine the 32 px collision maps (maps.js) to 16 px cells, reading each room's painting.
uv run --with pillow --with numpy tools/fine.py [--overlay outdir]
Every tile becomes 2x2 cells with the tile's code. Then, along each wall edge, a cell flips:
  solid -> '.'  when its pixels look like the room's walkable ground (a colour histogram ratio)
  '.' -> '#'    when its pixels look like nothing anyone walks on
The outer ring of cells never changes, so exits stay where the neighbouring rooms expect them.
Hand fixes go in FIX below as (room, fine x, fine y, char). Writes maps16.js."""
import re, sys, json, argparse, numpy as np
from PIL import Image
ap = argparse.ArgumentParser(); ap.add_argument('--overlay', default=''); a = ap.parse_args()

src = open('maps.js').read()
MAPS = {}
for m in re.finditer(r"'([a-z]:\d,\d)': \[(.*?)\]", src, re.S):
    MAPS[m.group(1)] = re.findall(r"'([^']*)'", m.group(2))
WALK = set('.,vmod')
GROUND = set('.,')
KEEP = set('~v=ogGdWSTmzwqQyIU')      # codes with meaning: never refined
FIX = [
    ('o:0,0', 2, 2, 'D'), ('o:0,0', 29, 2, 'D'), ('o:0,0', 30, 2, 'D'),   # dead corner nooks of the ribcage
]

def key(rgb):  # 4 bits per channel
    q = (rgb * 15.99).astype(np.int32)
    return q[..., 0] * 256 + q[..., 1] * 16 + q[..., 2]

out = {}
for rid, rows in MAPS.items():
    img = np.asarray(Image.open(f"assets/rooms/{rid.replace(':', '_').replace(',', '_')}.png").convert('RGB')).astype(np.float32) / 255
    k = key(img)
    fine = [[rows[y // 2][x // 2] for x in range(32)] for y in range(24)]
    hg = np.ones(4096); hs = np.ones(4096)
    for y in range(24):
        for x in range(32):
            c = fine[y][x]; cell = k[y * 16:(y + 1) * 16, x * 16:(x + 1) * 16].ravel()
            if c in GROUND: np.add.at(hg, cell, 1)
            elif c not in WALK and c not in KEEP and all(rows[min(11, max(0, y // 2 + dy))][min(15, max(0, x // 2 + dx))] not in WALK for dx in (-1, 0, 1) for dy in (-1, 0, 1)):
                np.add.at(hs, cell, 1)  # wall interiors only: the sand inside an edge tile would teach it that sand is wall
    hg -= 1; order = np.argsort(-hg); cum = np.cumsum(hg[order]) / hg.sum()
    like = np.zeros(4096); like[order[:np.searchsorted(cum, 0.96) + 1]] = 1  # the bins that make up the ground
    score = np.zeros((24, 32))
    for y in range(24):
        for x in range(32): score[y, x] = like[k[y * 16:(y + 1) * 16, x * 16:(x + 1) * 16]].mean()
    walk = lambda c: c in WALK
    orig = [r[:] for r in fine]
    for it in range(2):
      prev = [r[:] for r in fine]
      for y in range(1, 23):
        for x in range(1, 31):
            c = prev[y][x]
            nb = [prev[y + dy][x + dx] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))]
            if c not in WALK and c not in KEEP and any(n in GROUND for n in nb) and score[y, x] > 0.94: fine[y][x] = '.'
            elif it == 0 and c == '.' and orig[y][x] == '.' and any(not walk(n) and n not in KEEP for n in nb) and score[y, x] < 0.25: fine[y][x] = '#'
    for r, x, y, ch in FIX:
        if r == rid: fine[y][x] = ch
    out[rid] = [''.join(r) for r in fine]
    if a.overlay:
        o = Image.fromarray((img * 255).astype(np.uint8)).convert('RGBA'); ov = np.zeros((384, 512, 4), np.uint8)
        for y in range(24):
            for x in range(32):
                c, c0 = fine[y][x], orig[y][x]
                col = None
                if c != c0: col = (60, 255, 120, 120) if walk(c) else (255, 60, 200, 140)
                elif not walk(c): col = (255, 0, 0, 110) if c not in KEEP else (60, 120, 255, 80)
                if col: ov[y * 16:(y + 1) * 16, x * 16:(x + 1) * 16] = col
                ov[y * 16, x * 16:(x + 1) * 16] = (0, 0, 0, 40); ov[y * 16:(y + 1) * 16, x * 16] = (0, 0, 0, 40)
        o.alpha_composite(Image.fromarray(ov)); o.resize((1024, 768), Image.NEAREST).save(f"{a.overlay}/{rid.replace(':', '_').replace(',', '_')}.png")
    ch = sum(1 for y in range(24) for x in range(32) if fine[y][x] != orig[y][x])
    print(rid, 'changed', ch)

with open('maps16.js', 'w') as f:
    f.write('// 16 px collision cells, made by tools/fine.py from maps.js and the room paintings. Do not edit by hand: add to FIX there.\n')
    f.write('export const FINE = {\n')
    for rid, rows in out.items():
        f.write(f"  '{rid}': [\n" + ',\n'.join(f"    '{r}'" for r in rows) + '],\n')
    f.write('};\n')
