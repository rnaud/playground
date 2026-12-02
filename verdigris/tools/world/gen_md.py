import sys
from collections import Counter, defaultdict
from rooms import ROOMS, CW, CH
import check
from check import owner, doors, stage_sets, run, pos_set, targets, traps
from meta import META, LIGHT

DNAME = {'A': 'A Causeway (hub)', 'B': 'B Reliquary Gate / Undervault', 'C': 'C Lantern District',
         'D': 'D Rustfall Refinery', 'E': 'E Drowned Works', 'F': 'F Spire / Heartlamp'}
ENAME = {'e': 'Husk', 'm': 'Lampmoth', 'c': 'Chain Sentry', 'w': 'Fog Wraith', 'b': 'Bellows Brute', 'd': 'Drowned'}
PNAME = {'S': 'Wayflame', 'A': 'ability shrine', 'B': 'boss trigger', '*': 'Ember Heart shard', '?': 'lore', '!': 'shortcut lever', 'P': 'player spawn'}
SHORT = {r.id: r.id.split('_')[0] for r in ROOMS}
BYID = {r.id: r for r in ROOMS}

# gate annotations on room pairs (unordered)
GATE = {
    frozenset(('A4_chain_gallery', 'C1_smog_stairs')): 'd',
    frozenset(('C5_bridge_of_strings', 'D1_quay_gate')): 'h',
    frozenset(('D2_boiler_yard', 'D3_foundry_shaft')): '>',
    frozenset(('D3_foundry_shaft', 'D4_slag_gantries')): 'c',
    frozenset(('A3_spire_footing', 'F1_spire_lift')): 'u',
    frozenset(('A3_spire_footing', 'E3_caustic_rest')): 'f',
    frozenset(('D6_foundry_matron', 'D7_sluice_stairs')): 'x',
    frozenset(('D7_sluice_stairs', 'E1_sluice_caisson')): 'f',
    frozenset(('A6_warden_arena', 'D7_sluice_stairs')): 's',
    frozenset(('B1_reliquary_gate', 'B2_vault_stair')): 's',
    frozenset(('B2_vault_stair', 'B6_relic_cell')): 'u',
    frozenset(('E4_drowned_aqueduct', 'E5_pump_hall')): 'u',
    frozenset(('C2_lantern_rooftops', 'C6_chimney_cache')): 'c',
}
GATE_TXT = {'d': 'Ember Dash', 'h': 'Hook Chain', 'c': 'Cling Gauntlets', 'f': 'Flare (fog veil)', 'u': 'Updraft (+Flare/Cling for the Spire)',
            'x': 'opens when the Foundry Matron dies', 's': 'one-way shortcut (lever on the far side)', '>': 'one-way drop'}

def cell_room(cx, cy):
    gx, gy = cx * CW, cy * CH
    if 0 <= gy < check.GH and 0 <= gx < check.GW:
        o = owner[gy][gx]
        return ROOMS[o].id if o >= 0 else None
    return None

def door_between(a, b):
    for (i, side, s, e, n) in doors:
        if ROOMS[i].id == a and ROOMS[n].id == b:
            return (side, s, e)
    return None

def markers_in_cell(rid, cx, cy):
    r = BYID[rid]
    x0 = (cx - r.cx) * CW; y0 = (cy - r.cy) * CH
    m = ''
    for y in range(y0, y0 + CH):
        for x in range(x0, x0 + CW):
            c = r.g[y][x]
            if c in 'SAB*?!P' and c not in m:
                m += c
    return m

def world_map():
    GX = check.GW // CW; GY = check.GH // CH
    W = 6
    out = []
    header = '     ' + ''.join(f'{x:<{W+1}}' for x in range(GX))
    out.append(header)
    for cy in range(GY):
        # top border
        line = '    '
        for cx in range(GX):
            a = cell_room(cx, cy); b = cell_room(cx, cy - 1)
            line += '+'
            if a and b and a == b: line += ' ' * W
            elif a and b and door_between(a, b):
                g = GATE.get(frozenset((a, b)), ':')
                line += ('  ' + g + g + '  ')
            elif a or b: line += '-' * W
            else: line += ' ' * W
        line += '+'
        out.append(line)
        for k in range(2):
            line = f'{cy:>3} ' if k == 0 else '    '
            for cx in range(GX):
                a = cell_room(cx, cy); l = cell_room(cx - 1, cy)
                if a and l and a == l: sep = ' '
                elif a and l and door_between(a, l): sep = GATE.get(frozenset((a, l)), '=')
                elif a or l: sep = '|'
                else: sep = ' '
                if a:
                    txt = SHORT[a] if k == 0 else markers_in_cell(a, cx, cy)
                else:
                    txt = ''
                line += sep + f'{txt:^{W}}'
            a = cell_room(GX - 1, cy)
            line += '|' if a else ' '
            out.append(line)
    line = '    '
    for cx in range(GX):
        line += '+' + ('-' * W if cell_room(cx, GY - 1) else ' ' * W)
    out.append(line + '+')
    return '\n'.join(out)

def door_desc(r):
    res = []
    for (i, side, s, e, n) in doors:
        if ROOMS[i] is not r: continue
        nb = ROOMS[n]
        g = GATE.get(frozenset((r.id, nb.id)))
        if side in 'WE':
            cellrow = s // CH
            fl = e + 1
            txt = f'{side} edge, cell row {cellrow}: tile rows {s}-{e} (floor row {fl}) -> {nb.id}'
        else:
            cellcol = s // CW
            kind = 'hatch (one-way platform)' if r.g[0 if side == 'N' else r.H - 1][s] == '=' else 'opening'
            txt = f'{side} edge, cell col {cellcol}: tile cols {s}-{e} {kind} -> {nb.id}'
        if g: txt += f'  [gate: {GATE_TXT[g]}]'
        res.append(txt)
    return res

def main():
    T = targets()
    stage_info = []
    first_room = {}; first_t = {}
    for name, ab in stage_sets():
        seen, _ = run(ab)
        P = pos_set(seen)
        rooms_in = {owner[y][x] for (x, y) in P}
        for ri in sorted(rooms_in):
            first_room.setdefault(ROOMS[ri].id, name)
        for (rid, c, x, y, gx, gy) in T:
            if (gx, gy) in P or (gx - 1, gy) in P or (gx + 1, gy) in P:
                first_t.setdefault((rid, c, x, y), name)
        bad = traps(ab)
        stage_info.append((name, len(rooms_in), len(P), bad))
    # with shortcuts open at the end
    seen_sc, _ = run(stage_sets()[-1][1], open_shortcuts=True)
    bad_sc = traps(stage_sets()[-1][1], True)

    o = []
    w = o.append
    w('# VERDIGRIS — world plan (owner: level designer)\n')
    w('Buildable world: 34 rooms, 80 map cells, 6 districts, 4 bosses, 5 abilities, 8 Wayflames, 8 Ember Heart shards (2 extra masks), 10 lore pickups, 2 lever shortcuts.')
    w('Read with `docs/DESIGN.md`, `docs/ART.md` (palettes: use the hex values literally), `docs/research.md` §1 and §8, and `references/LOCKED.md`.')
    w('Every tile layout here was generated from code and machine-checked (section 7): exact widths, door alignment between rooms, entity footing, ability-gated reachability per stage, and no softlocks.\n')

    w('## 0. Conventions (read first)\n')
    w('- **Grid**: tile = 16 px. Map cell = 30 x 17 tiles = 480 x 272 px. Room size `w x h` is in cells; a layout has exactly `30*w` columns and `17*h` rows. Row 0 = top. Local tile (x, y) starts at the room top-left.')
    w('- **World position**: `cell (cx, cy)` is the room top-left cell on the world grid (x right, y down). Global tile = (cx*30 + x, cy*17 + y). Doors on shared edges line up exactly in global tiles (verified).')
    w('- **Physics assumed** (research §8.2): Wren hitbox 8x18 (occupies 1 column x 2 rows of tiles); full jump 52 px (rise 3 tiles max); run 120 px/s; safe no-dash gaps: 4 tiles level, 3 tiles when landing 2 up, 2 tiles when landing 3 up; Ember Dash adds +2 tiles to any gap (6 level); Updraft (double jump) reaches 5 tiles up; wall-jump shafts are 3-4 wide; hook rings work within 7 tiles horizontally and up to 8 rows above the feet, ring-to-ring 7 tiles (<= 120 px attach range).')
    w('- **Door rule**: horizontal doors are 3 tiles tall in the edge column with solid floor directly under them on both sides. Vertical doors are 3-4 tiles wide. If a vertical door must be climbed **upward**, the upper room\'s bottom row carries a **hatch**: `=` one-way tiles in the door columns (jump up through, stand on, drop through with down+jump); the lower room has `D` in its top row there plus a one-way perch at its row 2 directly under the door (stand at row 1, jump 3 up onto the hatch).')
    w('- **Room bounds**: only `D` (and hatches) connect rooms. Every other edge tile is `#`, except open sky on top edges and a few outdoor edges listed per room; the engine must treat out-of-room as solid on the sides (it already does: `TileMap.get` returns SOLID for x outside) and must only fire room transitions through door tiles.')
    w('- **Hazards**: `^` = spikes / slag / void (1 mask, respawn at last safe ground). `~` = deep water in every district (no swimming in v1: same hazard respawn). Water fills from its surface row to the room bottom.')
    w('- **Gates**: `G` tiles are solid until opened. Each `G` is tagged in its room entry: `shortcut` (opens from the far side by a lever `!` and stays open, saved) or `boss` (opens when that room\'s boss dies). `F` = fog veil: solid until hit by Flare (burns for good, saved).')
    w('- **Collision legend for builders** (map chars to engine tile types):\n')
    w('| char | collision | meaning |')
    w('|---|---|---|')
    for c, col, m in [('#', 'SOLID', 'solid stone/iron'), ('=', 'ONEWAY', 'one-way platform / hatch'), ('^', 'SPIKE', 'spikes / slag / void'),
                      ('~', 'WATER (hazard)', 'deep water'), ('G', 'SOLID until opened', 'gate (see room tag)'), ('F', 'SOLID until Flared', 'fog veil'),
                      ('D', 'EMPTY', 'door opening'), ('.', 'EMPTY', 'air'),
                      ('H', 'EMPTY + entity', 'hook ring (grapple point, centre of the tile)'), ('S', 'EMPTY + entity', 'Wayflame (stands on the floor below)'),
                      ('A', 'EMPTY + entity', 'ability shrine'), ('B', 'EMPTY + trigger', 'boss arena trigger (locks doors, starts fight)'),
                      ('P', 'EMPTY + spawn', 'player spawn (A1 only)'), ('e m c w b d', 'EMPTY + entity', 'husk, lampmoth, chain sentry, fog wraith, bellows brute, drowned'),
                      ('L', 'EMPTY + prop', 'iron lamp post (light)'), ('l', 'EMPTY + prop', 'wall lamp (cyan in B, sodium in C, red in D, copper in F)'),
                      ('*', 'EMPTY + pickup', 'Ember Heart shard (4 = +1 mask) [legend extension]'), ('?', 'EMPTY + pickup', 'lore pickup (mural/note) [legend extension]'),
                      ('!', 'EMPTY + prop', 'shortcut lever [legend extension]')]:
        w(f'| `{c}` | {col} | {m} |')
    w('\n**Engine conflict to resolve**: `engine/physics.js` `DEFAULT_LEGEND` currently maps `B` -> SOLID and `H` -> LADDER. For world rooms use a legend where only `# = ^ ~ G F` collide and every letter entity (`H S A B P e m c w b d L l * ? !`) becomes EMPTY + a spawned entity. Ground entities (`e b d L S A ? * ! P B`) sit with their tile directly above solid ground; `m w H` float; `c` and `l` are attached to the adjacent `#` face.\n')

    w('## 1. World map\n')
    w('Grid of map cells (columns cx 0-21, rows cy 0-7). Each cell shows its room id and, under it, what it contains (`S` Wayflame, `A` ability shrine, `B` boss, `*` shard, `?` lore, `!` lever, `P` start). Between cells: `|`/`-` wall, blank = same room, `=` / `::` open door, letters = gated door: `d` Ember Dash, `h` Hook Chain, `c` Cling, `f` Flare veil, `u` Updraft, `x` boss gate, `s` lever shortcut (one-way until opened), `>` one-way drop.\n')
    w('```text')
    w(world_map())
    w('```\n')
    w('Read it as a city in cross-section: the Causeway (A, cy 4-5) is the hub bridge in the middle, the Reliquary Gate (B) at its west end goes down into the Undervault, the Lantern District (C) climbs north-east above the Warden halls, Rustfall (D) runs down the east side, the Drowned Works (E, cy 6-7) run underneath everything and close the loop back to B and to the hub, and the Spire (F) rises straight up out of A3: it is the colossal tower painted behind the Causeway from the first screen.\n')
    w('### 1.1 Room index\n')
    w('| id | district | cell (cx,cy) | size | purpose | contents |')
    w('|---|---|---|---|---|---|')
    for r in ROOMS:
        cnt = Counter(c for row in r.g for c in row)
        cont = ', '.join(f'{PNAME[c]}' + (f' x{cnt[c]}' if cnt[c] > 1 else '') for c in 'SABP*?!' if cnt[c])
        w(f'| {r.id} | {r.district} | ({r.cx},{r.cy}) | {r.w}x{r.h} | {META[r.id]["purpose"]} | {cont} |')
    w('')
    w('### 1.2 Connections\n')
    w('| from | edge / tiles | to | gate |')
    w('|---|---|---|---|')
    done = set()
    for (i, side, s, e, n) in doors:
        a, b = ROOMS[i].id, ROOMS[n].id
        key = frozenset((a, b))
        if key in done: continue
        done.add(key)
        g = GATE.get(key)
        rng = f'{side} rows {s}-{e}' if side in 'WE' else f'{side} cols {s}-{e}'
        w(f'| {a} | {rng} | {b} | {GATE_TXT[g] if g else "open"} |')
    w('')
    w('### 1.3 Shortcuts (open one-way, then permanent)\n')
    w('1. **Warden back door** — D7_sluice_stairs lever `!` (x4,y12) opens gate `G` at A6_warden_arena x58 y10-12. Cuts the return from the Drowned/Rustfall bottom to the hub (A5 Wayflame is 1 room away) to ~15 s.')
    w('2. **Lattice gate** — B1_reliquary_gate lever `!` (x19,y12), reached by climbing up B2 from the Undervault, opens the lattice `G` (x25 y4-12). The gate the player stared at from the first room becomes the front door of the Undervault; A2 Wayflame -> B4 Choir vestibule in 4 rooms.')
    w('3. **Spire stairwell** — the A3 floor veil (x12-15 y30-31) can be burned from above (drop) or from below (E3 climb), linking the hub to the E3 Wayflame.')
    w('4. **Smog drop** — C1 hatch onto A4: from the Lantern District back down to the hub is a single drop (no ability needed going down).')
    w('5. **Matron floor gate** — D6 floor `G` (x12-15 y30-32) retracts when the Matron dies, the only way into D7 and the Drowned Works from Rustfall.\n')
    w('Fast travel: Wayflames become a travel network once C3_lantern_market is lit (research §8.8). Lit Wayflames: A2, A5, C3, D1, D5, E3, B4, F3.\n')

    w('## 2. Critical path, abilities and loops\n')
    w('| step | where | gets | needs | then opens |')
    w('|---|---|---|---|---|')
    rows = [
        ('1', 'A1 -> A2 (light first Wayflame) -> A3 -> A4 -> A5', 'combat basics, shard on A4 ledge', 'nothing', 'sees: Spire shaft (A3), floor veil (A3), lattice gate (B1), dash gap (A4), relic balcony (B1)'),
        ('2', 'A6 Causeway Warden', '**Ember Dash**', 'A5 Wayflame', 'A4 upper gap -> C1; A1 capital shard; C dash gaps'),
        ('3', 'A4 -> C1 -> C2 -> C3 (Wayflame, fast travel) -> C4', '**Hook Chain** (C4 shrine)', 'Dash', 'C5 ring bridge -> D; hook secrets in A3 (lore), B1 (shard), D2 (shard)'),
        ('4', 'C5 -> D1 (Wayflame) -> D2 -> drop into D3', '**Cling Gauntlets** (D3 shrine, bottom of the shaft)', 'Hook', 'D3 climb -> D4; C2 chimney -> C6 shard; all shafts in E/F'),
        ('5', 'D4 -> D5 (Wayflame) -> D6 Foundry Matron', '**Flare** (D6 shrine)', 'Hook + Cling', 'D6 floor gate -> D7 veil -> E; A3 floor veil; B3 niche; dark rooms readable'),
        ('6', 'D7 (lever: Warden back door) -> E1 -> E2 -> E3 (Wayflame) -> E4 -> B3 -> B2 (lever: lattice gate) -> B4 (Wayflame) -> B5 Choir Engine', '**Updraft**', 'Flare + Cling', 'A3 Spire plinth -> F1; B2 -> B6 shard; E4 -> E5 shard; F2 side spire'),
        ('7', 'fast travel A2 / E3 -> A3 plinth (Updraft) -> burn veil -> F1 climb -> F2 -> F3 (Wayflame)', 'finale access', 'all five', 'F4'),
        ('8', 'F4 The Keeper', 'ending: the Heartlamp ignites', 'all', '—'),
    ]
    for rr in rows: w('| ' + ' | '.join(rr) + ' |')
    w('')
    w('**Ability order:** Ember Dash (A, Warden) -> Hook Chain (C, shrine) -> Cling Gauntlets (D, shrine) -> Flare (D, Matron) -> Updraft (B, Choir Engine).')
    w('Each ability opens gates in at least 2 districts: Dash A1/A4/C1/C2/C4/E1/E2/F2 · Hook A3/B1/C5/D2/D4/F1/F2 · Cling C2-C6/D3/E1/E3/F1 · Flare A3(x2)/B3/D7 + dark rooms in B/E · Updraft A3/B2/E4/F1/F2.\n')
    w('### 2.1 Backtracking loops\n')
    w('- **Loop 1 (hub ring, after Flare):** A3 -> (veil) E3 -> E2 -> E1 -> D7 -> (back door) A6 -> A5 -> A4 -> A3. Ties the hub, the Drowned Works and Rustfall together.')
    w('- **Loop 2 (west ring, after Choir route):** A1 -> B1 -> (lattice) B2 -> B3 -> E4 -> E3 -> (veil) A3 -> A2 -> A1.')
    w('- **Loop 3 (Lantern spur):** A4 -> C1 -> C2 -> C3 -> C4 -> C5 -> D1 -> ... -> D7 -> A6 -> A5 -> A4 (one big clockwise circuit through C and D, closed by the back door).')
    w('- **Secret sweeps:** after Hook: A3 mural, B1 shard, D2 shard. After Cling: C6 shard. After Updraft: B6, E5, F2 shards. Each sweep starts within 1-2 rooms of a Wayflame.\n')
    w('### 2.2 Reachability walk-through (verified)\n')
    w('The checker (section 7) floods the whole world from `P` with the movement model above, one stage per ability. "First stage" = earliest stage at which the room/target is reachable. Gates are never reachable a stage early, and every room is reachable by the end.\n')
    w('| stage | abilities | rooms reachable | standable positions | softlocks |')
    w('|---|---|---|---|---|')
    for (name, nr, npos, bad) in stage_info:
        w(f'| {name} | {name.split("+")[-1] if "+" in name else "-"} | {nr}/34 | {npos} | {"none" if not bad else bad} |')
    w(f'| end, shortcuts open | all | {len({owner[s[2]][s[1]] for s in seen_sc if s[0]=="p"})}/34 | {len(pos_set(seen_sc))} | {"none" if not bad_sc else dict(bad_sc)} |')
    w('')
    w('First stage per room:\n')
    w('| room | first reachable |')
    w('|---|---|')
    for r in ROOMS: w(f'| {r.id} | {first_room.get(r.id, "UNREACHABLE")} |')
    w('\nFirst stage per key target:\n')
    w('| room | item | tile | first reachable |')
    w('|---|---|---|---|')
    for (rid, c, x, y, gx, gy) in T:
        w(f'| {rid} | {PNAME[c]} | ({x},{y}) | {first_t.get((rid, c, x, y), "UNREACHABLE")} |')
    w('')
    w('Step-by-step (what the player can and cannot do at each stage):\n')
    w('1. **S0 (nothing).** From P in A1: bridge, 3-tile broken span, outcrop climb (2-tile steps). The fallen capital (shard) is 6 tiles from the outcrop top: out of reach (needs 6, jump gives 4). B1 east hall: the bone pit is a 4-tile jump; the relic balcony is 8 tiles up (no). The lattice gate is closed. A2 Wayflame. A3: floor walkable, scaffold climbable to y12, but the plinth is 5 above the top plank (no), the floor veil and shaft veil are solid, mural ledge is 14+ tiles from the scaffold (no). A4: P0 -> P1 -> L1 (shard #7) all 3-tile steps; walkway M is 6 tiles from L1 (no). A5 Wayflame, A6 Warden. **7 rooms; nothing else is reachable.**')
    w('2. **S1 (+Dash).** L1 -> M is a 6-tile dash gap (2 tiles of headroom under the ceiling suffice). M -> perch (straight up through the one-way at x40-43) -> hatch into C1. C1 needs one dash-jump (K7 -> K8). C2: roof R1 -> R2 dash gap over the drop; C3 Wayflame; C4 climb has one dash gap (Q1 -> Q2, 4 tiles up 3). Hook shrine reached. C5 is a 25-tile void: no. A1 capital shard: yes.')
    w('3. **S2 (+Hook).** C5: ledge -> rings 20/27/34 -> pier -> rings 51/58/65 -> ledge (all ring hops <= 7, release landings <= 7). D1 Wayflame, D2 (hook shard on the high gantry), D3: drop through the hole; the pillar blocks any air-drift onto the D4 ledge; the Cling shrine sits on the floor you land on (no softlock: the shrine is always reachable from the landing). D4 ledge is 17 tiles above: no. Hook secrets: A3 mural, B1 balcony shard.')
    w('4. **S3 (+Cling).** D3: wall-climb the pillar face, hop 3 tiles onto the D4 ledge. D4: G1 -> 3 rings over the slag -> W ledge; D5 Wayflame; D6 Matron (Flare shrine). C2 chimney -> C6 shard. Still closed: D6 floor gate, all veils.')
    w('5. **S4 (+Flare, Matron dead).** D6 floor gate open -> D7 (lever) -> veil -> E1 (cling shaft back up) -> E2 -> E3 Wayflame -> E4 -> B3 (niche veil) -> B2 (climb to the lattice lever) -> B4 Wayflame -> B5 Choir. A3 floor veil burnable (E3 <-> A3). Still closed: A3 plinth (5 up), B2->B6 ledge (5 up, 1-thick so no cling), E4 perch (5 up), all of F.')
    w('6. **S5 (+Updraft).** A3: top plank -> plinth (5 up) -> burn shaft veil -> cling up into F1 -> west wall climb -> west ledge -> ring (11,12) -> east ledge -> Updraft into the crown shaft -> F2 (dash gap, ring over the big break) -> F3 Wayflame -> F4 Keeper. Secrets: B6, E5, F2 side spire. **34/34 rooms, all 8 shards and 10 lore reachable.**\n')
    w('Sequence-break notes: Cling lets a player reach the B1 relic balcony and the E4 arch crown early-ish (harmless). The A3 plinth was made 1 tile thick precisely so Cling cannot bypass Updraft there; same for the B2->B6 ledge and the F2 spire top. No ability can be skipped on the critical path.\n')

    w('## 3. Rooms\n')
    w('Per room: placement, connections (auto-extracted from the layout), purpose, gates, enemies (counted from the layout), lighting, parallax, props, then the exact tile layout. Lighting values: ambient top/bottom = hemisphere colours for the deferred light pass (research §8.5), strength = ambient multiplier.\n')
    cur = None
    for r in ROOMS:
        if r.district != cur:
            cur = r.district
            L = LIGHT[cur]
            w(f'### District {DNAME[cur]}\n')
            w(f'District lighting default: ambient top `{L["top"]}`, bottom `{L["bot"]}`, strength {L["strength"]}; fog {L["fog"]}; key/rim: {L["rim"]}.\n')
        m = META[r.id]
        cnt = Counter(c for row in r.g for c in row)
        w(f'#### {r.id}\n')
        w(f'- **District / cell / size:** {DNAME[r.district]} · cell ({r.cx},{r.cy}) · {r.w}x{r.h} cells = {r.W}x{r.H} tiles ({r.W*16}x{r.H*16} px)')
        w(f'- **Purpose:** {m["purpose"]}')
        w('- **Connections:**')
        for d in door_desc(r): w(f'  - {d}')
        if r.gates:
            tags = Counter(r.gates.values())
            gtxt = ', '.join(f'{t} ({n} tiles)' for t, n in tags.items())
            w(f'- **G gate tags:** {gtxt}')
        w(f'- **Gates / route:** {m["gates"]}')
        en = ', '.join(f'{ENAME[c]} x{cnt[c]}' for c in 'emcwbd' if cnt[c]) or 'none'
        w(f'- **Enemies:** {en}. {m["enemies"]}')
        pk = ', '.join(f'{PNAME[c]} x{cnt[c]}' for c in 'SABP*?!' if cnt[c]) or 'none'
        w(f'- **Pickups / interactables:** {pk}')
        w(f'- **Lighting:** {m["lights"]}')
        w(f'- **Parallax backdrop:** {m["parallax"]}')
        w(f'- **Set pieces / props:** {m["props"]}')
        w(f'- **Tile layout** ({r.W} cols x {r.H} rows):\n')
        w('```text')
        for row in r.rows(): w(row)
        w('```\n')

    w('## 4. Pacing\n')
    w('| district | rooms | cells | first-visit time | boss / test | teaches -> tests |')
    w('|---|---|---|---|---|---|')
    pace = [
        ('A Causeway', 'A1-A6', '13', '15-20 min', 'Causeway Warden', 'jump timing, 3-hit combo, reading eye-lamp telegraphs -> Warden tests spacing and the jump over the hammer shockwave on flat ground (2 perches only). Reward: Dash.'),
        ('C Lantern District', 'C1-C6', '12', '25-30 min', 'C5 ring bridge (no boss)', 'dash-jumps on roofs (C1, C2, C4) -> Hook taught in C4 with one ring, mastered in C5 (6-ring chain, moths homing on the lantern as the twist).'),
        ('D Rustfall Refinery', 'D1-D7', '19', '35-40 min', 'Foundry Matron', 'heavy enemies (Brutes: bait the slam, punish), Cling in the D3 shaft, hook+cling over slag in D4 -> Matron tests all three on 3 vertical layers while slag denies the floor. Reward: Flare.'),
        ('E Drowned Works', 'E1-E5', '13', '15-20 min', 'none (loop + vista)', 'Flare as a light (dark rooms, wraiths solid only in light), long dash gaps over water -> release beat in the E2 gear cathedral before the Choir.'),
        ('B Undervault', 'B1-B6', '12', '20-25 min', 'Choir Engine', 'darkness + wraiths + verticality (B2) -> Choir tests reading audio/light telegraphs (sound rings) while climbing tiers and hooking; arena forces use of every ability so far. Reward: Updraft.'),
        ('F Spire', 'F1-F4', '11', '20-25 min', 'The Keeper', 'F1 is the ability exam (cling -> hook -> updraft chain), F2 the vista lap -> Keeper: 3 phases, 80-100 hits, uses every movement tool; phase 2 = Heartlamp merge.'),
    ]
    for p in pace: w('| ' + ' | '.join(p) + ' |')
    w('')
    w('- Total first playthrough ~2.5-3 h (80 cells x ~2 min + backtracking + bosses), matching research §1.3.')
    w('- Rhythm: tension/release alternates A4 (combat) -> C2 (vista) -> C5 (test) -> D1 (vista/save) -> D2 (combat) -> D3/D4 (traversal) -> boss -> E2 (vista) -> B3 (dark combat) -> boss -> F2 (vista) -> final boss.')
    w('- A new mechanic every 15-25 min: Dash ~20 min, Hook ~45 min, Cling ~75 min, Flare ~100 min, Updraft ~140 min, finale ~150 min.')
    w('- Wayflame spacing on the critical path: A2 -> A5 (3 rooms) -> C3 (3) -> D1 (3) -> D5 (4) -> E3 (5) -> B4 (4) -> F3 (3 from A3). Every boss door is 1 room from a Wayflame.')
    w('- Rewards: a shard or lore every 2-3 cells explored on average (18 pickups / 80 cells, concentrated in optional rooms so optional rooms are never empty).\n')

    w('## 5. Boss arenas summary\n')
    w('| boss | room | arena | lock | vertical layers | reward |')
    w('|---|---|---|---|---|---|')
    w('| Causeway Warden | A6 | 60x17, flat floor, 2 perches y10 | B at x20 locks W door; E is the shortcut gate | 2 | Ember Dash shrine x52 |')
    w('| Choir Engine | B5 | 60x34, boss = west wall, tiers y27/24/21/18/15, rings | B at x52 locks E door | 5 + rings | Updraft shrine x10 |')
    w('| Foundry Matron | D6 | 60x34, tiers y27/24/21/18, 3 rings, cling walls | B at x54 locks E door; floor gate opens on death | 4 + rings | Flare shrine x30 |')
    w('| The Keeper | F4 | 60x34, drop-in balcony, tiers, 2 rings | B at x40 | 4 + rings | ending |\n')

    w('## 6. Notes for builders and known concerns\n')
    w('- Engine legend conflict (`B` solid, `H` ladder in `DEFAULT_LEGEND`) — see section 0.')
    w('- Room transitions must happen only through `D`/hatch tiles. Rooms with open sky (A1, C2, C5, D1, F2 top edges) let the player jump above the room top; the camera clamps, nothing is reachable up there (checked: no standable tile within 4 rows of an open top except the C2 chimney, which is capped by the C6 door).')
    w('- Hatches (`=` on a bottom edge row: B1, C1, C2, D1, E5) need the one-way logic to work on the last row of a room and the transition to keep the player standing on it.')
    w('- Hook rings assume the research numbers (120 px range, 128 px rope). If the engine ships a shorter rope, C5/D4/F1 spacing (7 tiles ring-to-ring) is the first thing to break: keep ring spacing <= rope length.')
    w('- Dash gaps assume 64 px dash + exit speed; the checker uses a conservative +2 tiles. If dash distance drops below 56 px, A4 L1->M (6) and C2 R1->R2 (6) must shrink to 5.')
    w('- Generated keyframes draw Wren ~2x too large: room heights here (12-15 tiles of air in most rooms) are sized for the 24-px Wren so spaces feel colossal.')
    w('- Deep water is a hazard everywhere (no swimming in v1); if swimming is added later, E rooms are the place, and pools must get exits.')
    w('- Bosses fill rooms of 2x1 (Warden) and 2x2 (others): boss sprites/attacks must respect these bounds.\n')

    w('## 7. How this was verified\n')
    w('Layouts were produced by a generator and validated by a checker (kept out of the repo; rerun on request): (1) every row length = 30*w, row count = 17*h; (2) no room overlaps; every door run on an edge faces a door/hatch run of the neighbouring room at the same global tiles, and no other open tile touches another room; (3) ground entities stand on `#`/`=` with headroom, `c`/`l` touch a solid face; (4) a breadth-first flood over Wren positions per ability stage using the movement rules in section 0: walks, falls (first support only, hazards kill), jumps with an explicit up-across-down clearance box (headroom must be clear for the rise needed by the gap), one-way drop-through, wall climb (2 solid tiles beside the body), hook attach/hop/release, Updraft as 5-tile rise; gates/veils solid until their stage; lever shortcuts treated as closed; (5) a reverse flood from every Wayflame/shrine/spawn to find softlocks (none at any stage).\n')
    return '\n'.join(o)

if __name__ == '__main__':
    print(main())
