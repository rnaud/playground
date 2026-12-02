#!/usr/bin/env python3
"""World compiler: tools/world/{rooms,check,meta}.py -> game/rooms/<X>/<id>.base.js (+ thin <id>.js stubs).

Deterministic. Run from anywhere:  python3 tools/world/compile.py [--check]
- <id>.base.js is always regenerated (gameplay data only, owned by this compiler).
- <id>.js (dresser-owned: props/lights/overrides) is created ONLY if missing; never overwritten.
- game/rooms/<X>/manifest.js is rewritten (showcase entries kept).
Conventions follow STATUS.md "room data conventions" (systems): world pixels; wayflame / shrine / tablet /
entity y = feet; heart shard = centre; doors {side:'L'|'R'|'U'|'D', at:<tile inside the opening>, to, toDoor}.
"""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from rooms import ROOMS, CW, CH          # noqa: E402
import check                             # noqa: E402  (computes check.doors at import)
from meta import META, LIGHT             # noqa: E402

ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'game', 'rooms')
TS = 16

SIDE = {'W': 'L', 'E': 'R', 'N': 'U', 'S': 'D'}
ENEMY = {'e': 'husk', 'm': 'lampmoth', 'c': 'sentry', 'w': 'wraith', 'b': 'brute', 'd': 'drowned'}
# boss per arena room: kind, spawn tile (x, floor row the boss stands on), extra opts
BOSS = {
    'A6_warden_arena': ('warden', 40, 13, {'facing': -1}),
    'B5_choir_engine': ('choir', 7, 30, {'wall': 'west'}),   # choir.js is built for a right wall (see STATUS)
    'D6_foundry_matron': ('matron', 24, 30, {'facing': 1}),
    'F4_keeper_arena': ('keeper', 20, 30, {'facing': 1}),
}
# ability shrine per room: (ability id, flag that must be set before the shrine appears; None = always)
SHRINE = {
    'A6_warden_arena': ('dash', 'warden'),
    'C4_belfry_shrine': ('hook', None),
    'D3_foundry_shaft': ('cling', None),
    'D6_foundry_matron': ('flare', 'matron'),
    'B5_choir_engine': ('updraft', 'choir'),
}
# gate tags from rooms.py -> systems `need`
GATE_NEED = {
    ('A6_warden_arena', 'shortcut'): 'flag:shortcut_A6',   # opened by the lever in D7
    ('B1_reliquary_gate', 'shortcut'): 'flag:shortcut_B1',  # opened by the lever in B1 (west side)
    ('D6_foundry_matron', 'boss'): 'flag:matron',
}
LEVER_FLAG = {'D7_sluice_stairs': 'shortcut_A6', 'B1_reliquary_gate': 'shortcut_B1'}

LORE = {
    'A1_causeway_bridge': ('A Lamplighter\'s Note',
        'Round 41, Causeway. Lamps 1-4 cold again. Fog took the piers last night and the wardens did not '
        'come. If you find this, apprentice: the Wayflame past the bridge still answers to the oath. Light it.'),
    'A3_spire_footing': ('The Faded Mural',
        'Lamplighters climb a tower of ribs and chains, a sun caged at its crown. Beneath them, painted '
        'smaller, the people of the low city carry coal up the stair. None of them are smiling.'),
    'B1_reliquary_gate': ('Inscription on the Plinth',
        'HERE THE GUILD KEEPS WHAT THE FLAME HAS TAKEN. LET THE GATE STAY SHUT UNTIL THE LAMPS ARE LIT '
        'FROM BELOW.'),
    'B3_ossuary_halls': ('Ossuary Ledger',
        'Stokers of the Heartlamp, interred with honour. Shift of the ninth bell: 212 names. The ledger runs '
        'on for pages, and the names grow younger.'),
    'B5_choir_engine': ('The Hymn Board',
        'Sing, and the engine sings with you. Rise on the breath of the flame, little light, as the smoke '
        'rises, and do not look down at what burns.'),
    'B6_relic_cell': ('The Lamplighters\' Seal',
        'A copper seal worn smooth by thumbs: a lantern inside a closed hand. On the back, scratched later '
        'by someone in a hurry: \"the hand was never meant to close.\"'),
    'C3_lantern_market': ('Notice Board',
        'BY ORDER OF THE KEEPER: carrying open flame below the smog line is forbidden. Lamp-automatons will '
        'enforce. Report hoarded oil to the belfry. (Underneath, in chalk: they took Hesk\'s whole street.)'),
    'D4_slag_gantries': ('Foreman\'s Log',
        'Heartlamp demand up again. The Matron runs the crucibles day and night and still the crown calls for '
        'more. Lost two on G1 to the slag. The Keeper came down to see. Said nothing. Wept, I think.'),
    'E2_gear_cathedral': ('Gear Hub Plaque',
        'Drowned Works, great sluice no. 3. When the fog rose the sluices were opened to save the Spire. '
        'The low city was not warned. The gears still turn for no one.'),
    'F3_crown_rest': ('The Keeper\'s Confession',
        'I put it out. Every lamp in Verdigris drank from the same furnace, and the furnace drank from us. '
        'Better the fog than that fire. If you have come to light it, apprentice, decide first who will feed it.'),
}


def pretty_name(rid):
    return ' '.join(w.capitalize() if w not in ('of', 'the') else w for w in rid.split('_')[1:]).replace('Of ', 'of ')


def ambient_strength(rid, district):
    txt = META.get(rid, {}).get('lights', '')
    m = re.search(r'[Aa]mbient\s*([0-9]*\.[0-9]+)', txt)
    return float(m.group(1)) if m else LIGHT[district]['strength']


def rects(cells):
    """Split a set of (x, y) tiles into maximal axis-aligned rectangles (row-major greedy, deterministic)."""
    left = set(cells); out = []
    for (x, y) in sorted(cells, key=lambda p: (p[1], p[0])):
        if (x, y) not in left: continue
        x1 = x
        while (x1 + 1, y) in left: x1 += 1
        y1 = y
        while all((xx, y1 + 1) in left for xx in range(x, x1 + 1)): y1 += 1
        for yy in range(y, y1 + 1):
            for xx in range(x, x1 + 1): left.discard((xx, yy))
        out.append((x, y, x1, y1))
    return out


def standable(g, x, y):
    H, W = len(g), len(g[0])
    if not (1 <= x < W - 1 and 1 <= y < H - 1): return False
    free = lambda c: c not in '#=^~GF'
    return free(g[y][x]) and free(g[y - 1][x]) and g[y + 1][x] in '#='


def compile_room(i, r):
    g = r.g; H, W = r.H, r.W
    out = {'id': r.id, 'name': pretty_name(r.id), 'district': r.district,
           'map': {'x': r.cx, 'y': r.cy}, 'size': {'w': r.w, 'h': r.h, 'tw': W, 'th': H}}
    # ---- tiles: only # = ^ ~ survive; G/F become gate entities; D + markers become air
    rows = [''.join(c if c in '#=^~' else '.' for c in row) for row in g]
    out['tiles'] = rows
    # ---- doors
    doors = []
    for (ri, side, a, b, n) in check.doors:
        if ri != i: continue
        doors.append({'side': SIDE[side], 'at': (a + b) // 2, 'to': ROOMS[n].id, 'span': [a, b]})
    out['doors'] = doors
    ents, pickups, hooks, markers, levers = [], [], [], [], []
    wayflame = spawn = trigger = None
    for y in range(H):
        for x in range(W):
            c = g[y][x]
            cx, feet, cy = x * TS + 8, (y + 1) * TS, y * TS + 8
            if c in ENEMY:
                e = {'kind': ENEMY[c], 'x': cx, 'y': feet}
                if c == 'c':
                    mount = 'ceiling' if g[y - 1][x] == '#' else 'wall' if '#' in (g[y][x - 1], g[y][x + 1]) else 'auto'
                    e = {'kind': 'sentry', 'x': cx, 'y': cy, 'opts': {'mount': mount}}
                ents.append(e)
            elif c == 'H': hooks.append({'x': cx, 'y': cy})
            elif c == 'S': wayflame = {'x': cx, 'y': feet}
            elif c == 'P': spawn = [cx, feet]
            elif c == 'B': trigger = {'x': cx, 'y': feet}
            elif c == '*': pickups.append({'kind': 'heart', 'id': r.id, 'x': cx, 'y': cy})
            elif c == '?':
                t, txt = LORE[r.id]
                pickups.append({'kind': 'lore', 'id': r.id + ':lore', 'x': cx, 'y': feet, 'title': t, 'text': txt})
            elif c == 'A':
                ab, after = SHRINE[r.id]
                p = {'kind': 'ability', 'id': ab, 'x': cx, 'y': feet}
                if after: p['after'] = 'flag:' + after
                pickups.append(p)
            elif c == '!':
                levers.append({'x': cx, 'y': feet, 'flag': LEVER_FLAG[r.id]})
                markers.append({'kind': 'lever', 'x': cx, 'y': feet})
            elif c == 'L': markers.append({'kind': 'lamp', 'x': cx, 'y': feet})
            elif c == 'l':
                wall = 'L' if g[y][x - 1] == '#' else 'R' if x + 1 < W and g[y][x + 1] == '#' else 'U' if g[y - 1][x] == '#' else 'D'
                markers.append({'kind': 'walllamp', 'x': cx, 'y': cy, 'wall': wall})
    # ---- bosses
    if r.id in BOSS:
        kind, bx, by, opts = BOSS[r.id]
        px = bx * TS + 8
        o = dict(opts)
        if trigger: o['triggerDist'] = abs(px - trigger['x']) + 16
        ents.append({'kind': kind, 'x': px, 'y': by * TS, 'opts': o})
    # ---- gates (G tagged in rooms.py, F = fog veil)
    gates = []
    tagged = {}
    for (x, y), tag in r.gates.items(): tagged.setdefault(tag, set()).add((x, y))
    for tag in sorted(tagged):
        for (x0, y0, x1, y1) in rects(tagged[tag]):
            gates.append({'x': x0 * TS, 'y': y0 * TS, 'w': (x1 - x0 + 1) * TS, 'h': (y1 - y0 + 1) * TS,
                          'need': GATE_NEED[(r.id, tag)], 'tag': tag})
    veil = {(x, y) for y in range(H) for x in range(W) if g[y][x] == 'F'}
    for (x0, y0, x1, y1) in rects(veil):
        gates.append({'x': x0 * TS, 'y': y0 * TS, 'w': (x1 - x0 + 1) * TS, 'h': (y1 - y0 + 1) * TS, 'need': 'flare', 'tag': 'veil'})
    # ---- spawn: P, else beside the Wayflame, else the standable tile nearest the first door
    if spawn is None:
        if wayflame: spawn = [wayflame['x'] - 40, wayflame['y']]
        else:
            d = next((d for d in doors if d['side'] in 'LR'), doors[0])
            mid = (d['span'][0] + d['span'][1]) / 2
            tx, ty = {'L': (0, mid), 'R': (W - 1, mid), 'U': (mid, 0), 'D': (mid, H - 1)}[d['side']]
            best = min(((x - tx) ** 2 + (y - ty) ** 2, x, y) for y in range(H) for x in range(W) if standable(g, x, y))
            spawn = [best[1] * TS + 8, (best[2] + 1) * TS]
    out['spawns'] = {'default': spawn}
    if r.id == 'A1_causeway_bridge' or any(c == 'P' for row in g for c in row): out['start'] = True
    out['legend'] = {'#': 1, '=': 2, '^': 3, '~': 5, 'B': 0, 'H': 0}
    out['entities'] = ents
    out['pickups'] = pickups
    if wayflame: out['wayflame'] = wayflame
    out['gates'] = gates
    out['hooks'] = hooks
    if levers: out['levers'] = levers
    if trigger: out['bossTrigger'] = trigger
    out['markers'] = markers
    # ---- lighting / dressing metadata (prose for dressers; not read by systems)
    L = LIGHT[r.district]; M = META.get(r.id, {})
    out['meta'] = {
        'purpose': M.get('purpose', ''),
        'ambient': {'top': L['top'], 'bottom': L['bot'], 'strength': ambient_strength(r.id, r.district)},
        'fog': L['fog'], 'rim': L['rim'],
        'lights': M.get('lights', ''), 'parallax': M.get('parallax', ''), 'props': M.get('props', ''),
        'gates': M.get('gates', ''), 'enemies': M.get('enemies', ''),
    }
    return out


def js(v, ind=0):
    """Readable deterministic JS literal: tiles one per line, arrays of objects one object per line."""
    pad = '  ' * ind
    if isinstance(v, dict):
        if ind >= 2 or all(not isinstance(x, (dict, list)) for x in v.values()) and len(json.dumps(v)) < 110:
            return '{ ' + ', '.join(f'{key(k)}: {js(x, 9)}' for k, x in v.items()) + ' }'
        return '{\n' + ''.join(f'{pad}  {key(k)}: {js(x, ind + 1)},\n' for k, x in v.items()) + pad + '}'
    if isinstance(v, list):
        if not v: return '[]'
        if all(isinstance(x, (int, float)) for x in v): return '[' + ', '.join(json.dumps(x) for x in v) + ']'
        return '[\n' + ''.join(f'{pad}  {js(x, ind + 1)},\n' for x in v) + pad + ']'
    if isinstance(v, str): return "'" + v.replace('\\', '\\\\').replace("'", "\\'") + "'"
    if isinstance(v, bool): return 'true' if v else 'false'
    return json.dumps(v)


def key(k):
    return k if re.match(r'^[A-Za-z_$][\w$]*$', k) else "'" + k + "'"


def main():
    check.entity_checks()
    if check.errors:
        for e in check.errors: print('ERROR', e)
        sys.exit(1)
    compiled = [compile_room(i, r) for i, r in enumerate(ROOMS)]
    byid = {c['id']: c for c in compiled}
    # toDoor = index of the door in the target room that points back (same span on the shared edge)
    OPP = {'L': 'R', 'R': 'L', 'U': 'D', 'D': 'U'}
    for c in compiled:
        for d in c['doors']:
            back = [k for k, e in enumerate(byid[d['to']]['doors']) if e['to'] == c['id'] and e['side'] == OPP[d['side']]]
            assert back, (c['id'], d)
            d['toDoor'] = back[0]
    for c in compiled:
        for d in c['doors']: del d['span']
    made, kept = [], []
    per = {}
    for c in compiled:
        X = c['district']; rid = c['id']
        d = os.path.join(OUT, X); os.makedirs(d, exist_ok=True)
        src = (f'// GENERATED by tools/world/compile.py from tools/world/rooms.py + meta.py (docs/WORLD.md). DO NOT EDIT:\n'
               f'// re-run `python3 tools/world/compile.py`. Dressers edit ./{rid}.js (props, lights, env overrides).\n'
               f'export default {js(c)};\n')
        with open(os.path.join(d, rid + '.base.js'), 'w') as f: f.write(src)
        thin = os.path.join(d, rid + '.js')
        if not os.path.exists(thin):
            with open(thin, 'w') as f:
                f.write(f"import base from './{rid}.base.js';\nexport default {{ ...base, props: [], lights: [] }};\n")
            made.append(rid)
        else: kept.append(rid)
        per.setdefault(X, []).append(f'{X}/{rid}.js')
    for X in 'ABCDEF':
        extra = sorted(f'{X}/{fn}' for fn in os.listdir(os.path.join(OUT, X))
                       if fn.endswith('.js') and not fn.endswith('.base.js') and fn != 'manifest.js'
                       and f'{X}/{fn}' not in per.get(X, []))
        lines = per.get(X, []) + extra
        with open(os.path.join(OUT, X, 'manifest.js'), 'w') as f:
            f.write(f'// Rooms of district {X} (paths relative to game/rooms/). World rooms + showcase entries;\n'
                    f'// rewritten by tools/world/compile.py (it keeps any other <X>/*.js room files listed here).\n'
                    'export const MANIFEST = [\n' + ''.join(f"  '{p}',\n" for p in lines) + '];\n')
    print(f'compiled {len(compiled)} rooms; new stubs: {len(made)}; kept dresser files: {len(kept)}')
    if '--check' in sys.argv: verify(compiled)


def verify(compiled):
    """Re-check emitted data against the layouts: door edges open, toDoor symmetric, entities on ground."""
    errs = []
    byid = {c['id']: c for c in compiled}
    for c in compiled:
        rows = c['tiles']; H, W = len(rows), len(rows[0])
        for k, d in enumerate(c['doors']):
            t = byid[d['to']]['doors'][d['toDoor']]
            if t['to'] != c['id'] or byid[d['to']]['doors'][d['toDoor']]['toDoor'] != k: errs.append(f"{c['id']} door {k} asymmetric")
            ch = rows[d['at']][0 if d['side'] == 'L' else W - 1] if d['side'] in 'LR' else rows[0 if d['side'] == 'U' else H - 1][d['at']]
            if ch == '#': errs.append(f"{c['id']} door {k} edge closed")
        sx, sy = c['spawns']['default']
        tx, ty = sx // TS, sy // TS
        if rows[ty][tx] not in '#=' or rows[ty - 1][tx] != '.': errs.append(f"{c['id']} spawn not on ground {sx},{sy}")
    for e in errs: print('VERIFY', e)
    print('verify:', 'OK' if not errs else f'{len(errs)} problems')


if __name__ == '__main__':
    main()
