# Global reachability + structural checker for the Verdigris world.
import sys
from collections import deque, defaultdict
from rooms import ROOMS, CW, CH

GW = max(r.cx + r.w for r in ROOMS) * CW
GH = max(r.cy + r.h for r in ROOMS) * CH
owner = [[-1] * GW for _ in range(GH)]
ch = [['#'] * GW for _ in range(GH)]
gatetag = {}
errors, warns = [], []

for i, r in enumerate(ROOMS):
    assert len(r.g) == r.H and all(len(row) == r.W for row in r.g), r.id
    for y in range(r.H):
        for x in range(r.W):
            gx, gy = r.cx * CW + x, r.cy * CH + y
            if owner[gy][gx] != -1:
                errors.append(f'overlap {r.id} with {ROOMS[owner[gy][gx]].id}')
            owner[gy][gx] = i; ch[gy][gx] = r.g[y][x]
    for (x, y), t in r.gates.items():
        gatetag[(r.cx * CW + x, r.cy * CH + y)] = t

DOORISH = set('D=')
HAZ = set('^~')

# ---------------- door / edge checks
def neighbour(gx, gy):
    if 0 <= gx < GW and 0 <= gy < GH:
        return owner[gy][gx]
    return -1

doors = []  # (room, side, start, end, nbr)
for i, r in enumerate(ROOMS):
    edges = []
    for x in range(r.W):
        edges.append(('N', x, 0, 0, -1)); edges.append(('S', x, r.H - 1, 0, 1))
    for y in range(r.H):
        edges.append(('W', 0, y, -1, 0)); edges.append(('E', r.W - 1, y, 1, 0))
    runs = defaultdict(list)
    for side, x, y, dx, dy in edges:
        c = r.g[y][x]
        gx, gy = r.cx * CW + x, r.cy * CH + y
        n = neighbour(gx + dx, gy + dy)
        if c == '#' or c == 'G':
            continue
        if n == -1:
            if c == 'D':
                errors.append(f'{r.id} door at {side} ({x},{y}) leads nowhere')
            elif side != 'N' and c not in HAZ:
                warns.append(f'{r.id} open edge to void at {side} ({x},{y}) char {c!r}')
            continue
        if n == i:
            continue
        nc = ch[gy + dy][gx + dx]
        if c in DOORISH and nc in DOORISH and ('D' in (c, nc)):
            runs[(side, n)].append(y if side in 'WE' else x)
        elif c in DOORISH and nc in DOORISH:
            errors.append(f'{r.id} hatch facing hatch at {side} ({x},{y})')
        else:
            if c in DOORISH or c in '.':
                errors.append(f'{r.id} edge leak at {side} ({x},{y}) {c!r} vs {ROOMS[n].id} {nc!r}')
    for (side, n), vals in runs.items():
        vals.sort()
        start = vals[0]; prev = vals[0]
        for v in vals[1:] + [None]:
            if v is None or v != prev + 1:
                doors.append((i, side, start, prev, n));
                if v is not None: start = v
            if v is not None: prev = v

# ---------------- movement model
def stage_sets():
    return [
        ('S0 start', set()),
        ('S1 +Ember Dash', {'dash'}),
        ('S2 +Hook Chain', {'dash', 'hook'}),
        ('S3 +Cling Gauntlets', {'dash', 'hook', 'cling'}),
        ('S4 +Flare', {'dash', 'hook', 'cling', 'flare', 'boss'}),
        ('S5 +Updraft', {'dash', 'hook', 'cling', 'flare', 'boss', 'updraft'}),
    ]

def build(ab, open_shortcuts=False):
    closed = [[False] * GW for _ in range(GH)]
    for gy in range(GH):
        for gx in range(GW):
            c = ch[gy][gx]
            if owner[gy][gx] == -1 or c == '#':
                closed[gy][gx] = True
            elif c == 'G':
                t = gatetag[(gx, gy)]
                closed[gy][gx] = not (t == 'boss' and 'boss' in ab or t == 'shortcut' and open_shortcuts)
            elif c == 'F':
                closed[gy][gx] = 'flare' not in ab
    return closed

def run(ab, open_shortcuts=False, start=None):
    closed = build(ab, open_shortcuts)
    dash, hook, cling, upd = 'dash' in ab, 'hook' in ab, 'cling' in ab, 'updraft' in ab
    Rmax = 5 if upd else 3

    def inb(x, y): return 0 <= x < GW and 0 <= y < GH
    def passc(x, y):
        return inb(x, y) and not closed[y][x] and ch[y][x] not in HAZ
    def cross(ax, ay, bx, by):
        oa, ob = owner[ay][ax], owner[by][bx]
        return oa == ob or (ch[ay][ax] in DOORISH and ch[by][bx] in DOORISH)
    def body(x, y):
        return passc(x, y) and passc(x, y - 1) and cross(x, y, x, y - 1)
    def step(x, y, nx, ny):
        if not body(nx, ny): return False
        if not cross(x, y, nx, ny): return False
        if not cross(x, y - 1, nx, ny - 1): return False
        return True
    def support(x, y):  # foot at (x,y)
        if not inb(x, y + 1): return False
        if owner[y + 1][x] != owner[y][x]: return False
        c = ch[y + 1][x]
        return c == '=' or closed[y + 1][x] and owner[y + 1][x] != -1
    def wallc(x, y, room):
        if not inb(x, y): return True
        if owner[y][x] != room: return True
        return closed[y][x]
    def clingok(x, y):
        if not cling or not body(x, y): return False
        rm = owner[y][x]
        for s in (-1, 1):
            if wallc(x + s, y, rm) and wallc(x + s, y - 1, rm) and owner[y][x+s if inb(x+s,y) else x] != -2:
                # do not cling to hatches/doors
                return True
        return False
    def valid(x, y):
        return body(x, y) and (support(x, y) or clingok(x, y))

    def gapmax(dy):
        if upd:
            t = {5: 2, 4: 3, 3: 4, 2: 5, 1: 6, 0: 6, -1: 6}
            g = t.get(dy, 6 if dy > -5 else 7) if dy <= 5 else -1
        else:
            t = {3: 2, 2: 3, 1: 4, 0: 4, -1: 4}
            g = t.get(dy, 5 if dy > -5 else 6) if dy <= 3 else -1
        if g < 0: return -1
        return g + (2 if dash else 0)
    def needr_nd(g): return [0, 1, 1, 2, 3][min(g, 4)]
    def needr(g):
        n = needr_nd(g)
        if dash: n = min(n, needr_nd(max(0, g - 3)))
        return n

    rings = [(x, y) for y in range(GH) for x in range(GW) if ch[y][x] == 'H' and owner[y][x] != -1]
    def los(ax, ay, bx, by):
        n = max(abs(bx - ax), abs(by - ay))
        for k in range(n + 1):
            x = round(ax + (bx - ax) * k / max(n, 1)); y = round(ay + (by - ay) * k / max(n, 1))
            if not passc(x, y): return False
        return True

    def descend(x, f, out, x0, y0, R, dxx):
        # fall from foot f at column x; record landing / cling cells
        lim = f + 70
        while f < lim:
            if support(x, f):
                out.append((x, f)); return
            if clingok(x, f):
                out.append((x, f))
            if not step(x, f, x, f + 1): return
            f += 1

    seen = set(); q = deque()
    prev = {}
    if start is None:
        for gy in range(GH):
            for gx in range(GW):
                if ch[gy][gx] == 'P': start = (gx, gy)
    s0 = ('p', start[0], start[1]); seen.add(s0); q.append(s0)
    edges = defaultdict(set)
    def push(s, frm):
        edges[frm].add(s)
        if s not in seen:
            seen.add(s); prev[s] = frm; q.append(s)
    while q:
        s = q.popleft()
        if s[0] == 'p':
            _, x0, y0 = s
            # climb
            if cling and clingok(x0, y0) and step(x0, y0, x0, y0 - 1) and clingok(x0, y0 - 1):
                push(('p', x0, y0 - 1), s)
            # drop through one-way
            if support(x0, y0) and ch[y0 + 1][x0] == '=' and step(x0, y0, x0, y0 + 1):
                out = []
                f = y0 + 1
                # fall ignoring the platform we dropped through
                if not support(x0, f):
                    descend(x0, f, out, x0, y0, 0, 0)
                else:
                    out.append((x0, f))
                for (lx, ly) in out:
                    if valid(lx, ly): push(('p', lx, ly), s)
            # jumps / walks / falls
            for R in range(0, Rmax + 1):
                ok = True
                for k in range(1, R + 1):
                    if not step(x0, y0 - k + 1, x0, y0 - k): ok = False; break
                if not ok: break
                ya = y0 - R
                for sgn in (1, -1):
                    for adx in range(0, 10):
                        if adx == 0 and sgn == -1: continue
                        x1 = x0 + sgn * adx
                        if adx > 0 and not step(x1 - sgn, ya, x1, ya): break
                        out = []
                        descend(x1, ya, out, x0, y0, R, adx)
                        for (lx, ly) in out:
                            dy = y0 - ly; gap = max(0, adx - 1)
                            gm = gapmax(dy)
                            if gm < 0 or gap > gm: continue
                            if R < needr(gap): continue
                            if (lx, ly) == (x0, y0): continue
                            push(('p', lx, ly), s)
            if hook:
                for i, (hx, hy) in enumerate(rings):
                    if abs(hx - x0) <= 7 and y0 - 8 <= hy <= y0 - 1 and los(x0, y0 - 1, hx, hy):
                        push(('r', i), s)
        else:
            hx, hy = rings[s[1]]
            for j, (jx, jy) in enumerate(rings):
                if j != s[1] and abs(jx - hx) <= 7 and abs(jy - hy) <= 4 and los(hx, hy, jx, jy):
                    push(('r', j), s)
            reach = 9 if dash else 7
            tops = [hy - 1] + ([hy - 2, hy - 3] if upd else [])
            for x1 in range(hx - reach, hx + reach + 1):
                for f in tops:
                    if not body(x1, f) or not los(hx, hy, x1, f): continue
                    out = []
                    descend(x1, f, out, hx, hy, 0, 0)
                    for (lx, ly) in out:
                        if ly <= hy + 16: push(('p', lx, ly), s)
    run.edges = edges
    return seen, prev

def pos_set(seen):
    return {(s[1], s[2]) for s in seen if s[0] == 'p'}

TARGET_CH = set('ABS*?!P')
def targets():
    t = []
    for i, r in enumerate(ROOMS):
        for y in range(r.H):
            for x in range(r.W):
                c = r.g[y][x]
                if c in TARGET_CH:
                    t.append((r.id, c, x, y, r.cx * CW + x, r.cy * CH + y))
    return t

def entity_checks():
    for i, r in enumerate(ROOMS):
        for y in range(r.H):
            for x in range(r.W):
                c = r.g[y][x]
                below = r.g[y + 1][x] if y + 1 < r.H else '#'
                if c in 'ebdLSA?*!PB':
                    if below not in '#=':
                        errors.append(f'{r.id} {c} at ({x},{y}) not on ground (below {below!r})')
                    if y - 1 >= 0 and r.g[y - 1][x] in '#':
                        errors.append(f'{r.id} {c} at ({x},{y}) no headroom')
                if c in 'cl':
                    adj = [r.g[yy][xx] for xx, yy in ((x-1,y),(x+1,y),(x,y-1),(x,y+1)) if 0 <= xx < r.W and 0 <= yy < r.H]
                    if '#' not in adj:
                        errors.append(f'{r.id} {c} at ({x},{y}) not attached to a surface')

if __name__ == '__main__':
    entity_checks()
    for e in errors: print('ERROR', e)
    for w in warns: print('warn', w)
    print('doors:')
    for (i, side, a, b, n) in doors:
        print(f'  {ROOMS[i].id} {side} {a}-{b} -> {ROOMS[n].id}')
    T = targets()
    first = {}
    roomfirst = {}
    for name, ab in stage_sets():
        seen, _ = run(ab)
        P = pos_set(seen)
        rooms_in = {owner[y][x] for (x, y) in P}
        for ri in rooms_in:
            roomfirst.setdefault(ROOMS[ri].id, name)
        for (rid, c, x, y, gx, gy) in T:
            if (gx, gy) in P or (gx - 1, gy) in P or (gx + 1, gy) in P:
                first.setdefault((rid, c, x, y), name)
        print(name, 'rooms:', len(rooms_in), 'positions:', len(P))
    print('ROOM first stage:')
    for r in ROOMS: print('  ', r.id, roomfirst.get(r.id, 'UNREACHABLE'))
    print('TARGET first stage:')
    for (rid, c, x, y, gx, gy) in T:
        print('  ', rid, c, (x, y), first.get((rid, c, x, y), 'UNREACHABLE'))

def traps(ab, open_shortcuts=False):
    seen, prev = run(ab, open_shortcuts)
    E = run.edges
    rev = defaultdict(set)
    for a, bs in E.items():
        for b in bs: rev[b].add(a)
    goals = set()
    for s in seen:
        if s[0] == 'p':
            for dx in (-1, 0, 1):
                x, y = s[1] + dx, s[2]
                if ch[y][x] in 'SPA': goals.add(s)
    ok = set(goals); q = deque(goals)
    while q:
        b = q.popleft()
        for a in rev[b]:
            if a not in ok: ok.add(a); q.append(a)
    bad = [s for s in seen if s not in ok and s[0] == 'p']
    byroom = defaultdict(list)
    for s in bad:
        o = owner[s[2]][s[1]]; R = ROOMS[o]
        byroom[R.id].append((s[1] - R.cx * CW, s[2] - R.cy * CH))
    return byroom
