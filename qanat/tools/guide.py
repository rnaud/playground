"""Render a room's layout guide (coloured blocks, 64 px a tile) for Nano Banana to paint over.
uv run --with pillow tools/guide.py art/guides/<id>.json art/guides/<id>.png"""
import sys, json, random
from PIL import Image, ImageDraw
r = json.load(open(sys.argv[1])); T = 64
C = {'.': (238, 190, 140), ',': (250, 222, 180), 'v': (214, 200, 190), 'm': (30, 18, 30), 'o': (120, 90, 80), 'd': (40, 20, 25),
     'D': (205, 130, 80), 'R': (170, 70, 60), '#': (226, 150, 130), 'h': (236, 170, 140), 't': (60, 180, 170), 'T': (120, 110, 140),
     'W': (150, 150, 160), 'S': (240, 230, 200), 'B': (245, 240, 220), 'K': (235, 228, 205), '~': (90, 210, 210), 'X': (70, 40, 70),
     'M': (200, 150, 60), 'V': (255, 255, 245), '=': (140, 140, 150), 'Y': (190, 100, 90), 'H': (200, 80, 70), 'p': (120, 150, 80),
     'F': (110, 100, 100), 'g': (160, 160, 175)}
C.update({'C': (225, 215, 200), 'P': (250, 248, 240), 'A': (205, 190, 175), 'z': (90, 140, 200), 'w': (170, 235, 235), 'I': (240, 235, 220),
          'q': (40, 30, 40), 'U': (245, 240, 230), 'y': (150, 200, 235), 'G': (200, 190, 180), 'L': (190, 180, 170), 'E': (235, 225, 210),
          'O': (215, 205, 190), 'N': (170, 160, 150), 'Q': (120, 110, 100), 'n': (200, 170, 120)})
if r['area'] in ('vael',): C['.'] = (240, 215, 190); C[','] = (225, 220, 210)
if r['area'] in ('aerie',): C['.'] = (235, 230, 220)
if r['area'] in ('cave',): C['.'] = (150, 120, 120)
if r['area'] in ('hearth',): C['.'] = (215, 150, 120)
if r['area'] == 'city': C['.'] = (232, 200, 170)
im = Image.new('RGB', (16 * T, 12 * T)); d = ImageDraw.Draw(im)
for y, row in enumerate(r['map']):
    for x, ch in enumerate(row):
        c = C.get(ch, (255, 0, 255)); d.rectangle([x * T, y * T, x * T + T - 1, y * T + T - 1], fill=c)
for y, row in enumerate(r['map']):           # darker edges on solid blocks so the shapes read
    for x, ch in enumerate(row):
        if ch in '.,vomwq': continue
        if y + 1 < 12 and r['map'][y + 1][x] in '.,vowq':
            c = C.get(ch, (0, 0, 0)); d.rectangle([x * T, y * T + T - 10, x * T + T - 1, y * T + T - 1], fill=tuple(int(v * .6) for v in c))
im.save(sys.argv[2])
