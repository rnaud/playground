import sys
from check import *
def trace(stage_idx, rid, x, y):
    name, ab = stage_sets()[stage_idx]
    seen, prev = run(ab)
    r = [rr for rr in ROOMS if rr.id == rid][0]
    gx, gy = r.cx*CW+x, r.cy*CH+y
    tgt = None
    for s in seen:
        if s[0]=='p' and s[1] in (gx-1,gx,gx+1) and s[2]==gy: tgt = s; break
    if not tgt: print('not reached'); return
    path=[]
    while tgt in prev: path.append(tgt); tgt = prev[tgt]
    path.append(tgt)
    for s in reversed(path):
        if s[0]=='p':
            o = owner[s[2]][s[1]]; R=ROOMS[o]
            print(R.id, s[1]-R.cx*CW, s[2]-R.cy*CH)
        else: print('ring', s)
def reach_in(stage_idx, rid):
    name, ab = stage_sets()[stage_idx]
    seen, prev = run(ab)
    r = [rr for rr in ROOMS if rr.id == rid][0]
    i = ROOMS.index(r)
    pts = sorted({(s[1]-r.cx*CW, s[2]-r.cy*CH) for s in seen if s[0]=='p' and owner[s[2]][s[1]]==i}, key=lambda p:(p[1],p[0]))
    g = [list(row) for row in r.g]
    for (x,y) in pts: g[y][x] = 'o' if g[y][x]=='.' else g[y][x]
    print('\n'.join(''.join(row) for row in g))
if __name__=='__main__':
    if sys.argv[1]=='t': trace(int(sys.argv[2]), sys.argv[3], int(sys.argv[4]), int(sys.argv[5]))
    else: reach_in(int(sys.argv[2]), sys.argv[3])
