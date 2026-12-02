# Verdigris world rooms: tile layouts built from primitives (validated by check.py)
CW, CH = 30, 17

class Room:
    def __init__(s, rid, district, cx, cy, w, h):
        s.id, s.district, s.cx, s.cy, s.w, s.h = rid, district, cx, cy, w, h
        s.W, s.H = CW * w, CH * h
        s.g = [['.'] * s.W for _ in range(s.H)]
        s.gates = {}   # (x,y) -> tag
    def R(s, x0, y0, x1, y1, c='#'):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                s.g[y][x] = c
    def P(s, x0, x1, y, c='='):
        s.R(x0, y, x1, y, c)
    def S(s, x, y, c):
        s.g[y][x] = c
    def frame(s):
        s.R(0, 0, s.W - 1, 0); s.R(0, s.H - 1, s.W - 1, s.H - 1)
        s.R(0, 0, 0, s.H - 1); s.R(s.W - 1, 0, s.W - 1, s.H - 1)
    def door(s, side, a, n=3, hatch=False):
        if side in 'WE':
            x, xi = (0, 1) if side == 'W' else (s.W - 1, s.W - 2)
            for y in range(a, a + n):
                s.g[y][x] = 'D'; s.g[y][xi] = '.'
        else:
            y, yi = (0, 1) if side == 'N' else (s.H - 1, s.H - 2)
            for x in range(a, a + n):
                s.g[y][x] = '=' if hatch else 'D'
    def gate(s, x0, y0, x1, y1, tag):
        s.R(x0, y0, x1, y1, 'G')
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                s.gates[(x, y)] = tag
    def rows(s):
        return [''.join(r) for r in s.g]

ROOMS = []
def room(*a):
    r = Room(*a); ROOMS.append(r); return r

# ---------------------------------------------------------------- A  CAUSEWAY
r = room('A1_causeway_bridge', 'A', 5, 5, 3, 1)
r.R(0, 0, 1, 9); r.R(88, 0, 89, 9)                 # colossal column bases at the seams
r.R(0, 13, 89, 14)                                  # bridge deck
r.R(0, 15, 89, 16, '~')                             # water under the bridge
r.R(18, 15, 20, 16); r.R(46, 15, 48, 16); r.R(76, 15, 78, 16)   # piers
r.R(31, 13, 33, 14, '.')                            # broken span, 3 wide
r.R(56, 11, 58, 12); r.R(59, 9, 61, 12); r.R(62, 7, 64, 12); r.R(65, 10, 67, 12)  # warm rock outcrop
r.R(71, 7, 73, 8)                                   # chain-hung fallen capital (dash target)
r.door('W', 10); r.door('E', 10)
r.S(4, 12, 'P'); r.S(10, 12, '?'); r.S(72, 6, '*'); r.S(40, 12, 'e')
for x in (8, 24, 50, 82): r.S(x, 12, 'L')

r = room('A2_lamplighters_rest', 'A', 8, 5, 1, 1)
r.R(0, 0, 29, 2); r.R(0, 3, 3, 9); r.R(26, 3, 29, 9); r.R(4, 3, 6, 3); r.R(23, 3, 25, 3)
r.R(0, 13, 29, 14); r.R(0, 15, 29, 16, '~'); r.R(10, 15, 19, 16)
r.door('W', 10); r.door('E', 10)
r.R(21, 13, 24, 14, '.')                            # broken floor over the water: 4-tile jump
r.S(15, 12, 'S'); r.S(6, 12, 'L'); r.S(26, 12, 'L')

r = room('A3_spire_footing', 'A', 9, 4, 2, 2)
r.R(0, 0, 59, 2); r.R(0, 0, 0, 33); r.R(59, 0, 59, 33); r.R(0, 30, 59, 33)
r.door('W', 27); r.door('E', 19)
r.P(41, 58, 22, '#')                                                    # E ledge to the exit (2 up + 3 across from the plank at row 24)
r.R(42, 0, 45, 2, '.'); r.door('N', 42, 4); r.R(42, 1, 45, 2, 'F')     # Spire shaft, fog-veiled
r.R(41, 3, 41, 4); r.R(46, 3, 46, 4)                                    # shaft lip (cling faces)
r.P(38, 49, 7, '#')                                                     # plinth balcony (1 thick: no cling)
for i, y in enumerate(range(28, 11, -2)):
    r.P(*((33, 37) if i % 2 == 0 else (28, 32)), y)                     # scaffold stair: 2-tile rises (R2 N4 margins)
r.R(1, 12, 8, 13); r.S(4, 11, '?'); r.S(22, 9, 'H'); r.S(15, 9, 'H')    # mural ledge via hooks
r.R(12, 30, 15, 31, 'F'); r.R(12, 32, 15, 32, '.'); r.door('S', 12, 4)  # veiled stairwell to E3
r.S(20, 29, 'e'); r.S(48, 29, 'e'); r.S(39, 17, 'm'); r.S(24, 14, 'm')
r.S(6, 29, 'L'); r.S(54, 29, 'L')

r = room('A4_chain_gallery', 'A', 11, 5, 2, 1)
r.R(0, 0, 59, 0); r.R(0, 0, 0, 16); r.R(59, 0, 59, 16); r.R(0, 13, 59, 16)
r.door('W', 2); r.P(1, 5, 5, '#'); r.door('E', 4); r.door('N', 40, 4)     # high W entry ledge; E exit up the climb
r.P(6, 10, 10); r.P(6, 13, 7); r.P(16, 24, 5, '#'); r.P(31, 43, 5); r.P(40, 43, 2)   # (6-9,7): way back up to the W ledge
r.R(26, 0, 29, 2); r.S(27, 3, 'c')                                      # hanging counterweight + sentry, 10 tiles off the climb
r.P(37, 40, 11); r.P(42, 45, 9); r.P(48, 50, 7); r.P(54, 58, 7, '#')   # climb: 2+2+2 planks, 3-tile gap to the E ledge; (48,7) stays 4 off M so C1 keeps its dash gate
r.S(18, 4, '*'); r.S(28, 12, 'e'); r.S(46, 12, 'e'); r.S(4, 12, 'L'); r.S(56, 12, 'L')

r = room('A5_warden_vestibule', 'A', 13, 5, 1, 1)
r.R(0, 0, 29, 1); r.R(0, 0, 0, 16); r.R(29, 0, 29, 16); r.R(0, 13, 29, 16)
r.R(1, 2, 3, 3); r.R(26, 2, 28, 4)
r.door('W', 4); r.P(1, 4, 7, '#'); r.P(5, 8, 10); r.door('E', 10)         # high W entry from the A4 climb (+ plank back up)
r.S(15, 12, 'S'); r.S(5, 12, 'L'); r.S(25, 12, 'L')

r = room('A6_warden_arena', 'A', 14, 5, 2, 1)
r.R(0, 0, 59, 0); r.R(0, 0, 0, 16); r.R(59, 0, 59, 16); r.R(0, 13, 59, 16)
r.door('W', 10); r.door('E', 10); r.gate(58, 10, 58, 12, 'shortcut')
r.P(12, 17, 10); r.P(42, 47, 10)
r.S(20, 12, 'B'); r.S(52, 12, 'A')

# ---------------------------------------------------------------- B  RELIQUARY / UNDERVAULT
r = room('B1_reliquary_gate', 'B', 3, 5, 2, 1)
r.R(0, 0, 59, 1); r.R(0, 0, 0, 16); r.R(59, 0, 59, 16); r.R(0, 13, 59, 16)
r.door('E', 10)
r.R(8, 13, 11, 15, '.'); r.door('S', 8, 4, hatch=True)                 # stairwell down to B2
r.R(24, 2, 26, 3); r.gate(25, 4, 25, 12, 'shortcut')                    # the lattice gate
r.R(38, 13, 41, 14, '.'); r.R(38, 15, 41, 15, '^')                      # bone pit
r.P(28, 33, 5, '#'); r.S(30, 4, '*'); r.S(40, 5, 'H')                   # relic balcony + hook ring
r.S(19, 12, '!'); r.S(50, 12, '?'); r.S(48, 12, 'e'); r.S(14, 9, 'w')
r.S(1, 7, 'l'); r.S(23, 3, 'l'); r.S(58, 7, 'l')

r = room('B2_vault_stair', 'B', 3, 6, 1, 2)
r.frame(); r.R(0, 30, 29, 33)
r.door('N', 8, 4); r.door('W', 27); r.door('E', 27); r.door('E', 10)
r.P(24, 28, 13, '#')                                                    # B6 door ledge (Updraft; 1 thick = no cling)
for (x0, x1, y) in ((20, 25, 27), (12, 17, 24), (4, 9, 21), (12, 22, 18), (3, 8, 17),
                    (11, 16, 14), (3, 8, 11), (9, 13, 8), (6, 13, 5), (8, 11, 2)):
    r.P(x0, x1, y)
r.S(20, 8, 'w'); r.S(16, 27, 'w'); r.S(1, 6, 'l'); r.S(28, 22, 'l'); r.S(1, 25, 'l')

r = room('B3_ossuary_halls', 'B', 4, 7, 2, 1)
r.R(0, 0, 59, 3); r.R(0, 0, 0, 16); r.R(59, 0, 59, 16); r.R(0, 13, 59, 16)
r.door('W', 10); r.door('E', 10)
r.R(16, 13, 19, 14, '.'); r.R(16, 15, 19, 15, '^')
r.R(36, 13, 39, 14, '.'); r.R(36, 15, 39, 15, '^')
r.P(42, 52, 10, '#'); r.P(44, 52, 6, '#'); r.R(52, 7, 52, 9); r.R(44, 7, 44, 9, 'F')   # veiled ossuary niche
r.S(49, 9, '?')
r.S(8, 12, 'e'); r.S(30, 9, 'w'); r.S(55, 8, 'w')
r.S(1, 7, 'l'); r.S(58, 7, 'l'); r.S(26, 4, 'l')

r = room('B4_choir_vestibule', 'B', 2, 7, 1, 1)
r.R(0, 0, 29, 1); r.R(0, 0, 0, 16); r.R(29, 0, 29, 16); r.R(0, 13, 29, 16)
r.door('W', 10); r.door('E', 10)
r.S(15, 12, 'S'); r.S(1, 6, 'l'); r.S(28, 6, 'l')

r = room('B5_choir_engine', 'B', 0, 6, 2, 2)
r.R(0, 0, 59, 1); r.R(0, 0, 0, 33); r.R(59, 0, 59, 33); r.R(0, 30, 59, 33)
r.door('E', 27)
r.R(1, 2, 5, 29)                                                        # organ console (the boss body)
for (x0, x1, y) in ((12, 19, 27), (42, 49, 27), (17, 42, 24), (12, 19, 21), (40, 47, 21),
                    (17, 42, 18), (10, 18, 15), (41, 49, 15)):
    r.P(x0, x1, y)
r.S(30, 9, 'H'); r.S(16, 8, 'H'); r.S(44, 8, 'H')
r.S(52, 29, 'B'); r.S(10, 29, 'A'); r.S(14, 29, '?')
r.S(58, 10, 'l'); r.S(58, 20, 'l')

r = room('B6_relic_cell', 'B', 4, 6, 1, 1)
r.R(0, 0, 29, 2); r.R(0, 0, 0, 16); r.R(29, 0, 29, 16); r.R(0, 13, 29, 16)
r.door('W', 10)
r.S(22, 12, '*'); r.S(12, 12, '?'); r.S(28, 6, 'l'); r.S(1, 6, 'l')

# ---------------------------------------------------------------- C  LANTERN DISTRICT
r = room('C1_smog_stairs', 'C', 12, 3, 1, 2)
r.frame(); r.door('S', 10, 4, hatch=True); r.door('N', 12, 4)
r.P(14, 19, 30); r.P(22, 28, 27, '#'); r.P(14, 19, 24); r.P(1, 10, 22, '#'); r.P(13, 18, 19)
r.P(21, 28, 16, '#'); r.P(13, 18, 13); r.P(1, 7, 11, '#'); r.P(10, 15, 8); r.P(10, 17, 5); r.P(12, 15, 2)
r.S(6, 16, 'm'); r.S(22, 8, 'm'); r.S(25, 26, 'e'); r.S(28, 10, 'l'); r.S(1, 28, 'l')

r = room('C2_lantern_rooftops', 'C', 11, 2, 3, 1)
r.R(0, 0, 0, 16); r.R(89, 0, 89, 16); r.R(60, 0, 89, 0)                 # west tenement wall, rail-bridge above east
r.R(0, 16, 89, 16)                                                      # gutter street
r.door('S', 42, 4, hatch=True); r.door('E', 10)
r.R(1, 13, 27, 15); r.R(1, 9, 9, 12); r.P(12, 15, 11)                   # west tenement roofs
r.R(28, 14, 29, 15)                                                     # crates
r.R(46, 14, 47, 15); r.R(48, 12, 56, 15)                                # crate step + roof R1
r.R(57, 16, 62, 16, '^')                                                # drop between roofs
r.R(63, 11, 69, 15)                                                     # roof R2 (dash gap)
r.R(70, 13, 88, 15)                                                     # roof R3
r.R(71, 1, 71, 9); r.R(75, 1, 75, 9); r.door('N', 72, 3)                # chimney stack to C6
r.S(20, 12, 'e'); r.S(52, 11, 'e'); r.S(82, 12, 'e')
r.S(40, 9, 'm'); r.S(52, 6, 'm'); r.S(60, 8, 'm')
r.S(66, 10, 'L'); r.S(84, 12, 'L'); r.S(5, 8, 'L')

r = room('C3_lantern_market', 'C', 14, 2, 1, 1)
r.R(0, 0, 29, 1); r.R(0, 0, 0, 16); r.R(29, 0, 29, 16); r.R(0, 13, 29, 16)
r.R(1, 2, 4, 3); r.R(25, 2, 28, 3)
r.door('W', 10); r.door('E', 10)
r.S(15, 12, 'S'); r.S(8, 12, '?'); r.S(4, 12, 'L'); r.S(25, 12, 'L')

r = room('C4_belfry_shrine', 'C', 15, 1, 1, 2)
r.frame(); r.R(0, 30, 29, 33)
r.door('W', 27); r.door('E', 10)
r.R(1, 13, 11, 14); r.R(16, 13, 28, 14); r.P(12, 15, 13)               # belfry floor with trap hatch
r.P(4, 9, 27); r.P(14, 22, 24, '#'); r.P(24, 28, 21); r.P(14, 20, 19); r.P(10, 17, 16)
r.S(6, 12, 'A'); r.S(21, 5, 'H')
r.S(8, 20, 'm'); r.S(20, 9, 'm'); r.S(22, 12, 'e'); r.S(1, 4, 'l'); r.S(28, 24, 'l')

r = room('C5_bridge_of_strings', 'C', 16, 1, 3, 1)
r.R(0, 0, 0, 9); r.R(89, 0, 89, 9)
r.R(0, 16, 89, 16); r.R(0, 13, 14, 16); r.R(40, 13, 45, 16); r.R(72, 13, 89, 16)
r.R(15, 15, 39, 15, '^'); r.R(46, 15, 71, 15, '^')
r.door('W', 10); r.door('E', 10)
for (x, y) in ((20, 6), (27, 7), (34, 6), (51, 6), (58, 7), (65, 6)): r.S(x, y, 'H')
for (x, y) in ((24, 10), (31, 10), (55, 10), (62, 10)): r.S(x, y, 'm')
r.S(84, 12, 'e'); r.S(6, 12, 'L'); r.S(43, 12, 'L'); r.S(80, 12, 'L')

r = room('C6_chimney_cache', 'C', 13, 1, 1, 1)
r.R(0, 0, 29, 3); r.R(0, 0, 0, 16); r.R(29, 0, 29, 16); r.R(0, 16, 29, 16)
r.R(1, 9, 11, 15); r.R(15, 9, 28, 15); r.door('S', 12, 3)
r.S(22, 8, '*'); r.S(6, 6, 'm'); r.S(28, 6, 'l')

# ---------------------------------------------------------------- D  RUSTFALL REFINERY
r = room('D1_quay_gate', 'D', 19, 1, 2, 1)
r.R(0, 0, 0, 16); r.R(59, 0, 59, 16); r.R(0, 13, 59, 16)
r.R(10, 13, 13, 15, '.'); r.door('S', 10, 4, hatch=True); r.door('W', 10)
r.R(44, 3, 58, 4)                                                       # gantry stub at the tower
r.S(40, 12, 'S'); r.S(24, 12, 'e'); r.S(30, 12, 'L'); r.S(52, 12, 'L')

r = room('D2_boiler_yard', 'D', 18, 2, 3, 1)
r.R(0, 0, 89, 0); r.R(0, 0, 0, 16); r.R(89, 0, 89, 16); r.R(0, 13, 89, 16)
r.door('N', 40, 4); r.door('E', 10)
r.P(40, 43, 2); r.P(37, 46, 5); r.P(46, 51, 8); r.P(50, 55, 11)        # service ladder-landings
r.R(8, 10, 18, 12)                                                      # boiler plinth
r.P(64, 72, 4, '#'); r.S(70, 3, '*'); r.S(58, 4, 'H')                   # high gantry + hook ring
r.S(22, 12, 'b'); r.S(78, 12, 'b'); r.S(32, 12, 'e'); r.S(60, 1, 'c')
r.S(19, 10, 'l'); r.S(7, 11, 'l')

r = room('D3_foundry_shaft', 'D', 21, 2, 1, 3)
r.frame(); r.R(0, 47, 29, 50)
r.door('W', 10); r.door('W', 27)
r.R(1, 13, 22, 14)                                                      # catwalk; drop hole x=23-28
r.R(14, 15, 15, 44)                                                     # pillar (crawlspace under it)
r.R(1, 30, 9, 31)                                                       # D4 door ledge
r.S(5, 46, 'A'); r.S(18, 46, 'b'); r.S(1, 38, 'c'); r.S(28, 20, 'l'); r.S(1, 20, 'l')  # Brute off the drop-hole landing (x23-28), 13 from shrine

r = room('D4_slag_gantries', 'D', 19, 3, 2, 2)
r.frame(); r.R(0, 30, 59, 33)
r.door('E', 10); r.door('W', 27)
r.R(10, 29, 52, 29, '^')                                                # molten slag pool
r.R(52, 13, 58, 14)                                                     # entry ledge
r.P(46, 50, 15); r.P(44, 49, 18); r.P(36, 45, 22, '#')                  # gantry G1 + steps
r.P(53, 57, 27); r.P(48, 52, 24)                                        # escape steps from east floor
r.P(24, 28, 8, '#'); r.S(26, 9, 'c')                                    # beam with chain sentry
for (x, y) in ((30, 14), (23, 15), (16, 14)): r.S(x, y, 'H')
r.S(40, 21, '?'); r.S(43, 21, 'e'); r.S(58, 20, 'l'); r.S(1, 20, 'l')

r = room('D5_matron_vestibule', 'D', 18, 4, 1, 1)
r.R(0, 0, 29, 1); r.R(0, 0, 0, 16); r.R(29, 0, 29, 16); r.R(0, 13, 29, 16)
r.door('W', 10); r.door('E', 10)
r.S(15, 12, 'S'); r.S(1, 6, 'l'); r.S(28, 6, 'l')

r = room('D6_foundry_matron', 'D', 16, 3, 2, 2)
r.frame(); r.R(0, 30, 59, 33)
r.door('E', 27); r.gate(12, 30, 15, 32, 'boss'); r.door('S', 12, 4)
for (x0, x1, y) in ((6, 14, 27), (44, 52, 27), (17, 42, 24), (8, 16, 21), (42, 50, 21), (17, 42, 18)):
    r.P(x0, x1, y)
r.S(16, 12, 'H'); r.S(44, 12, 'H'); r.S(30, 8, 'H')
r.S(54, 29, 'B'); r.S(30, 29, 'A'); r.S(1, 10, 'l'); r.S(58, 10, 'l')

r = room('D7_sluice_stairs', 'D', 16, 5, 1, 2)
r.frame(); r.R(0, 30, 29, 33)
r.door('N', 12, 4); r.door('W', 10)
r.R(12, 30, 15, 31, 'F'); r.R(12, 32, 15, 32, '.'); r.door('S', 12, 4)
r.P(10, 17, 6); r.R(1, 13, 10, 14); r.R(19, 17, 28, 18); r.R(1, 22, 9, 23); r.R(20, 26, 28, 26)
r.S(4, 12, '!'); r.S(24, 16, 'e'); r.S(14, 20, 'm'); r.S(28, 8, 'l'); r.S(1, 18, 'l')

# ---------------------------------------------------------------- E  DROWNED WORKS
r = room('E1_sluice_caisson', 'E', 14, 7, 3, 1)
r.R(0, 0, 89, 0); r.R(0, 0, 0, 16); r.R(89, 0, 89, 16); r.R(0, 13, 89, 16)
r.door('W', 10); r.door('N', 72, 4)
r.R(71, 1, 71, 9); r.R(76, 1, 76, 9)
r.R(30, 13, 35, 16, '~'); r.R(50, 13, 53, 16, '~')
r.S(20, 12, 'd'); r.S(60, 12, 'd'); r.S(42, 8, 'w')

r = room('E2_gear_cathedral', 'E', 10, 7, 4, 1)
r.R(0, 0, 119, 0); r.R(0, 0, 0, 16); r.R(119, 0, 119, 16); r.R(0, 13, 119, 16)
r.door('W', 10); r.door('E', 10)
r.P(20, 26, 10); r.P(28, 34, 7); r.R(36, 4, 42, 5)                      # gear-tooth platforms + hub
r.R(56, 13, 61, 16, '~'); r.R(86, 13, 89, 16, '~')
r.R(70, 1, 72, 8)                                                       # snapped column hanging from the vault
r.S(39, 3, '?')
r.S(14, 12, 'd'); r.S(48, 12, 'd'); r.S(100, 12, 'd'); r.S(66, 9, 'w'); r.S(80, 9, 'w')

r = room('E3_caustic_rest', 'E', 9, 6, 1, 2)
r.frame(); r.R(0, 30, 29, 33)
r.door('N', 12, 4); r.door('W', 27); r.door('E', 27)
r.R(11, 1, 11, 12); r.R(16, 1, 16, 12)
r.P(18, 24, 27); r.P(8, 16, 24); r.P(17, 23, 21); r.P(8, 16, 18); r.P(12, 15, 15)
r.S(22, 29, 'S')

r = room('E4_drowned_aqueduct', 'E', 6, 7, 3, 1)
r.R(0, 0, 89, 0); r.R(0, 0, 0, 16); r.R(89, 0, 89, 16); r.R(0, 13, 89, 16)
r.door('W', 10); r.door('E', 10); r.door('N', 66, 4)
r.R(56, 7, 75, 8)                                                       # aqueduct arch crown
r.P(50, 54, 10); r.P(66, 69, 2)                                         # stair landing; Updraft perch under the hatch
r.R(20, 13, 23, 16, '~'); r.R(36, 13, 39, 16, '~')
r.S(12, 12, 'd'); r.S(46, 12, 'd'); r.S(80, 12, 'd'); r.S(30, 7, 'w')

r = room('E5_pump_hall', 'E', 8, 6, 1, 1)
r.R(0, 0, 29, 1); r.R(0, 0, 0, 16); r.R(29, 0, 29, 16); r.R(0, 16, 29, 16)
r.door('S', 6, 4, hatch=True)
r.R(14, 11, 18, 15)
r.S(24, 15, '*')

# ---------------------------------------------------------------- F  SPIRE / HEARTLAMP
r = room('F1_spire_lift', 'F', 10, 1, 1, 3)
r.frame(); r.door('N', 12, 4); r.door('S', 12, 4)
r.R(11, 40, 11, 49); r.R(16, 40, 16, 49)                                # lower shaft
r.R(1, 40, 10, 40); r.R(17, 40, 28, 40)                                 # gallery floor
r.R(20, 35, 28, 35)                                                     # updraft ledge
r.R(4, 20, 10, 20)                                                      # west ledge off the wall
r.R(13, 14, 28, 14)                                                     # east ledge (under the crown shaft)
r.R(11, 1, 11, 8); r.R(16, 1, 16, 8)                                    # crown shaft
r.S(11, 12, 'H'); r.S(22, 10, 'H')
r.S(28, 28, 'c'); r.S(8, 30, 'w'); r.S(20, 24, 'w'); r.S(24, 6, 'm')
r.S(1, 10, 'l'); r.S(28, 44, 'l')

r = room('F2_buttress_bridge', 'F', 8, 0, 3, 1)
r.R(0, 0, 0, 9); r.R(0, 15, 0, 16); r.R(89, 0, 89, 15)
r.R(0, 13, 89, 14); r.R(72, 13, 75, 14, '.')
r.R(0, 16, 89, 16, '^'); r.R(71, 15, 71, 16); r.R(76, 15, 76, 16); r.door('S', 72, 4)
r.R(20, 13, 30, 14, '.'); r.R(50, 13, 55, 14, '.')                      # broken spans
r.S(25, 6, 'H'); r.S(80, 4, 'H'); r.P(84, 88, 3, '#'); r.S(86, 2, '*')
r.door('W', 10)
r.S(35, 8, 'm'); r.S(45, 9, 'm'); r.S(60, 6, 'm'); r.S(10, 9, 'w')
r.S(5, 12, 'L'); r.S(40, 12, 'L'); r.S(66, 12, 'L')

r = room('F3_crown_rest', 'F', 7, 0, 1, 1)
r.R(0, 0, 29, 1); r.R(0, 0, 0, 16); r.R(29, 0, 29, 16); r.R(0, 13, 29, 16)
r.door('W', 10); r.door('E', 10)
r.S(15, 12, 'S'); r.S(8, 12, '?'); r.S(4, 12, 'L'); r.S(25, 12, 'L')

r = room('F4_keeper_arena', 'F', 5, 0, 2, 2)
r.frame(); r.R(0, 30, 59, 33)
r.door('E', 10)
r.R(48, 13, 58, 14)                                                     # entry balcony
for (x0, x1, y) in ((6, 14, 27), (45, 53, 27), (17, 42, 24), (6, 14, 21), (45, 53, 21), (17, 42, 18), (44, 47, 16)):
    r.P(x0, x1, y)
r.S(12, 10, 'H'); r.S(30, 8, 'H')
r.S(40, 29, 'B'); r.S(1, 12, 'l'); r.S(58, 24, 'l')
