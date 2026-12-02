# VERDIGRIS — world plan (owner: level designer)

Buildable world: 34 rooms, 80 map cells, 6 districts, 4 bosses, 5 abilities, 8 Wayflames, 8 Ember Heart shards (2 extra masks), 10 lore pickups, 2 lever shortcuts.
Read with `docs/DESIGN.md`, `docs/ART.md` (palettes: use the hex values literally), `docs/research.md` §1 and §8, and `references/LOCKED.md`.
Every tile layout here was generated from code and machine-checked (section 7): exact widths, door alignment between rooms, entity footing, ability-gated reachability per stage, and no softlocks.

## 0. Conventions (read first)

- **Grid**: tile = 16 px. Map cell = 30 x 17 tiles = 480 x 272 px. Room size `w x h` is in cells; a layout has exactly `30*w` columns and `17*h` rows. Row 0 = top. Local tile (x, y) starts at the room top-left.
- **World position**: `cell (cx, cy)` is the room top-left cell on the world grid (x right, y down). Global tile = (cx*30 + x, cy*17 + y). Doors on shared edges line up exactly in global tiles (verified).
- **Physics assumed** (research §8.2): Wren hitbox 8x18 (occupies 1 column x 2 rows of tiles); full jump 52 px (rise 3 tiles max); run 120 px/s; safe no-dash gaps: 4 tiles level, 3 tiles when landing 2 up, 2 tiles when landing 3 up; Ember Dash adds +2 tiles to any gap (6 level); Updraft (double jump) reaches 5 tiles up; wall-jump shafts are 3-4 wide; hook rings work within 7 tiles horizontally and up to 8 rows above the feet, ring-to-ring 7 tiles (<= 120 px attach range).
- **Door rule**: horizontal doors are 3 tiles tall in the edge column with solid floor directly under them on both sides. Vertical doors are 3-4 tiles wide. If a vertical door must be climbed **upward**, the upper room's bottom row carries a **hatch**: `=` one-way tiles in the door columns (jump up through, stand on, drop through with down+jump); the lower room has `D` in its top row there plus a one-way perch at its row 2 directly under the door (stand at row 1, jump 3 up onto the hatch).
- **Room bounds**: only `D` (and hatches) connect rooms. Every other edge tile is `#`, except open sky on top edges and a few outdoor edges listed per room; the engine must treat out-of-room as solid on the sides (it already does: `TileMap.get` returns SOLID for x outside) and must only fire room transitions through door tiles.
- **Hazards**: `^` = spikes / slag / void (1 mask, respawn at last safe ground). `~` = deep water in every district (no swimming in v1: same hazard respawn). Water fills from its surface row to the room bottom.
- **Gates**: `G` tiles are solid until opened. Each `G` is tagged in its room entry: `shortcut` (opens from the far side by a lever `!` and stays open, saved) or `boss` (opens when that room's boss dies). `F` = fog veil: solid until hit by Flare (burns for good, saved).
- **Collision legend for builders** (map chars to engine tile types):

| char | collision | meaning |
|---|---|---|
| `#` | SOLID | solid stone/iron |
| `=` | ONEWAY | one-way platform / hatch |
| `^` | SPIKE | spikes / slag / void |
| `~` | WATER (hazard) | deep water |
| `G` | SOLID until opened | gate (see room tag) |
| `F` | SOLID until Flared | fog veil |
| `D` | EMPTY | door opening |
| `.` | EMPTY | air |
| `H` | EMPTY + entity | hook ring (grapple point, centre of the tile) |
| `S` | EMPTY + entity | Wayflame (stands on the floor below) |
| `A` | EMPTY + entity | ability shrine |
| `B` | EMPTY + trigger | boss arena trigger (locks doors, starts fight) |
| `P` | EMPTY + spawn | player spawn (A1 only) |
| `e m c w b d` | EMPTY + entity | husk, lampmoth, chain sentry, fog wraith, bellows brute, drowned |
| `L` | EMPTY + prop | iron lamp post (light) |
| `l` | EMPTY + prop | wall lamp (cyan in B, sodium in C, red in D, copper in F) |
| `*` | EMPTY + pickup | Ember Heart shard (4 = +1 mask) [legend extension] |
| `?` | EMPTY + pickup | lore pickup (mural/note) [legend extension] |
| `!` | EMPTY + prop | shortcut lever [legend extension] |

**Engine conflict to resolve**: `engine/physics.js` `DEFAULT_LEGEND` currently maps `B` -> SOLID and `H` -> LADDER. For world rooms use a legend where only `# = ^ ~ G F` collide and every letter entity (`H S A B P e m c w b d L l * ? !`) becomes EMPTY + a spawned entity. Ground entities (`e b d L S A ? * ! P B`) sit with their tile directly above solid ground; `m w H` float; `c` and `l` are attached to the adjacent `#` face.

## 1. World map

Grid of map cells (columns cx 0-21, rows cy 0-7). Each cell shows its room id and, under it, what it contains (`S` Wayflame, `A` ability shrine, `B` boss, `*` shard, `?` lore, `!` lever, `P` start). Between cells: `|`/`-` wall, blank = same room, `=` / `::` open door, letters = gated door: `d` Ember Dash, `h` Hook Chain, `c` Cling, `f` Flare veil, `u` Updraft, `x` boss gate, `s` lever shortcut (one-way until opened), `>` one-way drop.

```text
     0      1      2      3      4      5      6      7      8      9      10     11     12     13     14     15     16     17     18     19     20     21     
    +      +      +      +      +      +------+------+------+------+------+------+      +      +      +      +      +      +      +      +      +      +      +
  0                                    |  F4     F4  =  F3  =  F2     F2     F2  |                                                                             
                                       |             =  ?S  =                *   |                                                                             
    +      +      +      +      +      +      +      +------+------+------+  ::  +      +      +------+      +------+------+------+------+------+------+      +
  1                                    |  F4     F4  |                    |  F1  |             |  C6  |      |  C4  =  C5     C5     C5  h  D1     D1  |       
                                       |         B   |                    |      |             |  *   |      |  A   =                    h         S   |       
    +      +      +      +      +      +------+------+      +      +      +      +------+------+  cc  +------+      +------+------+------+  ::  +  ::  +------+
  2                                                                       |  F1  |  C2     C2     C2  =  C3  =  C4  |             |  D2     D2     D2  >  D3  |
                                                                          |      |                    =  ?S  =      |             |                *   >      |
    +      +      +      +      +      +      +      +      +      +      +      +------+  ::  +------+------+------+------+------+------+------+------+      +
  3                                                                       |  F1  |      |  C1  |                    |  D6     D6  |      |  D4     D4  c  D3  |
                                                                          |      |      |      |                    |             |      |             c      |
    +      +      +      +      +      +      +      +      +      +------+  uu  +      +      +      +      +      +      +      +------+      +      +      +
  4                                                                |  A3     A3  |      |  C1  |                    |  D6     D6  =  D5  =  D4     D4  c  D3  |
                                                                   |  ?          |      |      |                    |         AB  =  S   =         ?   c  A   |
    +      +      +      +------+------+------+------+------+------+      +      +------+  dd  +------+------+------+  xx  +------+------+------+------+------+
  5                      |  B1     B1  =  A1     A1     A1  =  A2  =  A3     A3  =  A4     A4  =  A5  =  A6     A6  s  D7  |                                   
                         |  !      *?  =  P?            *   =  S   =             =  *          =  S   =  B      A   s  !   |                                   
    +------+------+      +  ss  +------+------+------+------+------+  ff  +------+------+------+------+------+------+      +      +      +      +      +      +
  6 |  B5     B5  |      |  B2  u  B6  |                    |  E5  |  E3  |                                         |  D7  |                                   
    |             |      |      u  ?*  |                    |  *   |      |                                         |      |                                   
    +      +      +------+      +------+------+------+------+  uu  +      +------+------+------+------+------+------+  ff  +      +      +      +      +      +
  7 |  B5     B5  =  B4  =  B2  =  B3     B3  =  E4     E4     E4  =  E3  =  E2     E2     E2     E2  =  E1     E1     E1  |                                   
    |  A?     B   =  S   =      =         ?   =                    =  S   =         ?                 =                    |                                   
    +------+------+------+------+------+------+------+------+------+------+------+------+------+------+------+------+------+      +      +      +      +      +
```

Read it as a city in cross-section: the Causeway (A, cy 4-5) is the hub bridge in the middle, the Reliquary Gate (B) at its west end goes down into the Undervault, the Lantern District (C) climbs north-east above the Warden halls, Rustfall (D) runs down the east side, the Drowned Works (E, cy 6-7) run underneath everything and close the loop back to B and to the hub, and the Spire (F) rises straight up out of A3: it is the colossal tower painted behind the Causeway from the first screen.

### 1.1 Room index

| id | district | cell (cx,cy) | size | purpose | contents |
|---|---|---|---|---|---|
| A1_causeway_bridge | A | (5,5) | 3x1 | traverse / tutorial (start room) | player spawn, Ember Heart shard, lore |
| A2_lamplighters_rest | A | (8,5) | 1x1 | save (first Wayflame, hub fast-travel node) | Wayflame |
| A3_spire_footing | A | (9,4) | 2x2 | hub / vista; three gates seen early (Spire shaft: Updraft+Flare, stairwell veil: Flare, mural ledge: Hook) | lore |
| A4_chain_gallery | A | (11,5) | 2x1 | combat + first dash gate (route up to the Lantern District) | Ember Heart shard |
| A5_warden_vestibule | A | (13,5) | 1x1 | save (boss Wayflame for the Warden) | Wayflame |
| A6_warden_arena | A | (14,5) | 2x1 | boss: Causeway Warden -> Ember Dash shrine | ability shrine, boss trigger |
| B1_reliquary_gate | B | (3,5) | 2x1 | traverse / tease (seen at start): lattice gate shortcut, relic balcony | Ember Heart shard, lore, shortcut lever |
| B2_vault_stair | B | (3,6) | 1x2 | traverse (vertical hub of the Undervault) |  |
| B3_ossuary_halls | B | (4,7) | 2x1 | combat / connector to the Drowned Works | lore |
| B4_choir_vestibule | B | (2,7) | 1x1 | save (boss Wayflame for the Choir Engine) | Wayflame |
| B5_choir_engine | B | (0,6) | 2x2 | boss: Choir Engine -> Updraft shrine | ability shrine, boss trigger, lore |
| B6_relic_cell | B | (4,6) | 1x1 | secret (Ember Heart shard + lore) | Ember Heart shard, lore |
| C1_smog_stairs | C | (12,3) | 1x2 | traverse (vertical climb into the Lantern District) |  |
| C2_lantern_rooftops | C | (11,2) | 3x1 | vista + combat (release beat after the climb) |  |
| C3_lantern_market | C | (14,2) | 1x1 | save (C Wayflame; fast travel unlocks here) | Wayflame, lore |
| C4_belfry_shrine | C | (15,1) | 1x2 | shrine: Hook Chain (+ first hook ring to try) | ability shrine |
| C5_bridge_of_strings | C | (16,1) | 3x1 | traverse: Hook mastery test (6-ring chain over the void) |  |
| C6_chimney_cache | C | (13,1) | 1x1 | secret (Ember Heart shard) | Ember Heart shard |
| D1_quay_gate | D | (19,1) | 2x1 | save + vista (Rustfall entrance) | Wayflame |
| D2_boiler_yard | D | (18,2) | 3x1 | combat (Bellows Brutes intro) + hook secret | Ember Heart shard |
| D3_foundry_shaft | D | (21,2) | 1x3 | shrine: Cling Gauntlets (drop in, climb out) | ability shrine |
| D4_slag_gantries | D | (19,3) | 2x2 | traverse: Hook + Cling combo over slag | lore |
| D5_matron_vestibule | D | (18,4) | 1x1 | save (boss Wayflame for the Foundry Matron) | Wayflame |
| D6_foundry_matron | D | (16,3) | 2x2 | boss: Foundry Matron -> Flare shrine; floor gate opens to D7 | ability shrine, boss trigger |
| D7_sluice_stairs | D | (16,5) | 1x2 | traverse + shortcut (lever opens A6 east gate); Flare veil into the Drowned Works | shortcut lever |
| E1_sluice_caisson | E | (14,7) | 3x1 | traverse (first Drowned Works room) |  |
| E2_gear_cathedral | E | (10,7) | 4x1 | vista + combat (release beat; screenshot room for E) | lore |
| E3_caustic_rest | E | (9,6) | 1x2 | save (E Wayflame) + vertical link to the hub (A3) | Wayflame |
| E4_drowned_aqueduct | E | (6,7) | 3x1 | traverse / combat; Updraft secret above |  |
| E5_pump_hall | E | (8,6) | 1x1 | secret (Ember Heart shard) | Ember Heart shard |
| F1_spire_lift | F | (10,1) | 1x3 | traverse: ability exam (Cling + Hook + Updraft) inside the Spire |  |
| F2_buttress_bridge | F | (8,0) | 3x1 | vista + traverse (finale approach) | Ember Heart shard |
| F3_crown_rest | F | (7,0) | 1x1 | save (Keeper boss Wayflame) + confession lore | Wayflame, lore |
| F4_keeper_arena | F | (5,0) | 2x2 | final boss: The Keeper (then the Heartlamp ignites) | boss trigger |

### 1.2 Connections

| from | edge / tiles | to | gate |
|---|---|---|---|
| A1_causeway_bridge | W rows 10-12 | B1_reliquary_gate | open |
| A1_causeway_bridge | E rows 10-12 | A2_lamplighters_rest | open |
| A2_lamplighters_rest | E rows 10-12 | A3_spire_footing | open |
| A3_spire_footing | S cols 12-15 | E3_caustic_rest | Flare (fog veil) |
| A3_spire_footing | N cols 42-45 | F1_spire_lift | Updraft (+Flare/Cling for the Spire) |
| A3_spire_footing | E rows 27-29 | A4_chain_gallery | open |
| A4_chain_gallery | N cols 40-43 | C1_smog_stairs | Ember Dash |
| A4_chain_gallery | E rows 10-12 | A5_warden_vestibule | open |
| A5_warden_vestibule | E rows 10-12 | A6_warden_arena | open |
| A6_warden_arena | E rows 10-12 | D7_sluice_stairs | one-way shortcut (lever on the far side) |
| B1_reliquary_gate | S cols 8-11 | B2_vault_stair | one-way shortcut (lever on the far side) |
| B2_vault_stair | E rows 10-12 | B6_relic_cell | Updraft (+Flare/Cling for the Spire) |
| B2_vault_stair | W rows 27-29 | B4_choir_vestibule | open |
| B2_vault_stair | E rows 27-29 | B3_ossuary_halls | open |
| B3_ossuary_halls | E rows 10-12 | E4_drowned_aqueduct | open |
| B4_choir_vestibule | W rows 10-12 | B5_choir_engine | open |
| C1_smog_stairs | N cols 12-15 | C2_lantern_rooftops | open |
| C2_lantern_rooftops | N cols 72-74 | C6_chimney_cache | Cling Gauntlets |
| C2_lantern_rooftops | E rows 10-12 | C3_lantern_market | open |
| C3_lantern_market | E rows 10-12 | C4_belfry_shrine | open |
| C4_belfry_shrine | E rows 10-12 | C5_bridge_of_strings | open |
| C5_bridge_of_strings | E rows 10-12 | D1_quay_gate | Hook Chain |
| D1_quay_gate | S cols 10-13 | D2_boiler_yard | open |
| D2_boiler_yard | E rows 10-12 | D3_foundry_shaft | one-way drop |
| D3_foundry_shaft | W rows 27-29 | D4_slag_gantries | Cling Gauntlets |
| D4_slag_gantries | W rows 27-29 | D5_matron_vestibule | open |
| D5_matron_vestibule | W rows 10-12 | D6_foundry_matron | open |
| D6_foundry_matron | S cols 12-15 | D7_sluice_stairs | opens when the Foundry Matron dies |
| D7_sluice_stairs | S cols 12-15 | E1_sluice_caisson | Flare (fog veil) |
| E1_sluice_caisson | W rows 10-12 | E2_gear_cathedral | open |
| E2_gear_cathedral | W rows 10-12 | E3_caustic_rest | open |
| E3_caustic_rest | W rows 27-29 | E4_drowned_aqueduct | open |
| E4_drowned_aqueduct | N cols 66-69 | E5_pump_hall | Updraft (+Flare/Cling for the Spire) |
| F1_spire_lift | N cols 12-15 | F2_buttress_bridge | open |
| F2_buttress_bridge | W rows 10-12 | F3_crown_rest | open |
| F3_crown_rest | W rows 10-12 | F4_keeper_arena | open |

### 1.3 Shortcuts (open one-way, then permanent)

1. **Warden back door** — D7_sluice_stairs lever `!` (x4,y12) opens gate `G` at A6_warden_arena x58 y10-12. Cuts the return from the Drowned/Rustfall bottom to the hub (A5 Wayflame is 1 room away) to ~15 s.
2. **Lattice gate** — B1_reliquary_gate lever `!` (x19,y12), reached by climbing up B2 from the Undervault, opens the lattice `G` (x25 y4-12). The gate the player stared at from the first room becomes the front door of the Undervault; A2 Wayflame -> B4 Choir vestibule in 4 rooms.
3. **Spire stairwell** — the A3 floor veil (x12-15 y30-31) can be burned from above (drop) or from below (E3 climb), linking the hub to the E3 Wayflame.
4. **Smog drop** — C1 hatch onto A4: from the Lantern District back down to the hub is a single drop (no ability needed going down).
5. **Matron floor gate** — D6 floor `G` (x12-15 y30-32) retracts when the Matron dies, the only way into D7 and the Drowned Works from Rustfall.

Fast travel: Wayflames become a travel network once C3_lantern_market is lit (research §8.8). Lit Wayflames: A2, A5, C3, D1, D5, E3, B4, F3.

## 2. Critical path, abilities and loops

| step | where | gets | needs | then opens |
|---|---|---|---|---|
| 1 | A1 -> A2 (light first Wayflame) -> A3 -> A4 -> A5 | combat basics, shard on A4 ledge | nothing | sees: Spire shaft (A3), floor veil (A3), lattice gate (B1), dash gap (A4), relic balcony (B1) |
| 2 | A6 Causeway Warden | **Ember Dash** | A5 Wayflame | A4 upper gap -> C1; A1 capital shard; C dash gaps |
| 3 | A4 -> C1 -> C2 -> C3 (Wayflame, fast travel) -> C4 | **Hook Chain** (C4 shrine) | Dash | C5 ring bridge -> D; hook secrets in A3 (lore), B1 (shard), D2 (shard) |
| 4 | C5 -> D1 (Wayflame) -> D2 -> drop into D3 | **Cling Gauntlets** (D3 shrine, bottom of the shaft) | Hook | D3 climb -> D4; C2 chimney -> C6 shard; all shafts in E/F |
| 5 | D4 -> D5 (Wayflame) -> D6 Foundry Matron | **Flare** (D6 shrine) | Hook + Cling | D6 floor gate -> D7 veil -> E; A3 floor veil; B3 niche; dark rooms readable |
| 6 | D7 (lever: Warden back door) -> E1 -> E2 -> E3 (Wayflame) -> E4 -> B3 -> B2 (lever: lattice gate) -> B4 (Wayflame) -> B5 Choir Engine | **Updraft** | Flare + Cling | A3 Spire plinth -> F1; B2 -> B6 shard; E4 -> E5 shard; F2 side spire |
| 7 | fast travel A2 / E3 -> A3 plinth (Updraft) -> burn veil -> F1 climb -> F2 -> F3 (Wayflame) | finale access | all five | F4 |
| 8 | F4 The Keeper | ending: the Heartlamp ignites | all | — |

**Ability order:** Ember Dash (A, Warden) -> Hook Chain (C, shrine) -> Cling Gauntlets (D, shrine) -> Flare (D, Matron) -> Updraft (B, Choir Engine).
Each ability opens gates in at least 2 districts: Dash A1/A4/C1/C2/C4/E1/E2/F2 · Hook A3/B1/C5/D2/D4/F1/F2 · Cling C2-C6/D3/E1/E3/F1 · Flare A3(x2)/B3/D7 + dark rooms in B/E · Updraft A3/B2/E4/F1/F2.

### 2.1 Backtracking loops

- **Loop 1 (hub ring, after Flare):** A3 -> (veil) E3 -> E2 -> E1 -> D7 -> (back door) A6 -> A5 -> A4 -> A3. Ties the hub, the Drowned Works and Rustfall together.
- **Loop 2 (west ring, after Choir route):** A1 -> B1 -> (lattice) B2 -> B3 -> E4 -> E3 -> (veil) A3 -> A2 -> A1.
- **Loop 3 (Lantern spur):** A4 -> C1 -> C2 -> C3 -> C4 -> C5 -> D1 -> ... -> D7 -> A6 -> A5 -> A4 (one big clockwise circuit through C and D, closed by the back door).
- **Secret sweeps:** after Hook: A3 mural, B1 shard, D2 shard. After Cling: C6 shard. After Updraft: B6, E5, F2 shards. Each sweep starts within 1-2 rooms of a Wayflame.

### 2.2 Reachability walk-through (verified)

The checker (section 7) floods the whole world from `P` with the movement model above, one stage per ability. "First stage" = earliest stage at which the room/target is reachable. Gates are never reachable a stage early, and every room is reachable by the end.

| stage | abilities | rooms reachable | standable positions | softlocks |
|---|---|---|---|---|
| S0 start | - | 7/34 | 416 | none |
| S1 +Ember Dash | Ember Dash | 12/34 | 759 | none |
| S2 +Hook Chain | Hook Chain | 15/34 | 1031 | none |
| S3 +Cling Gauntlets | Cling Gauntlets | 19/34 | 1966 | none |
| S4 +Flare | Flare | 28/34 | 3154 | none |
| S5 +Updraft | Updraft | 34/34 | 3864 | none |
| end, shortcuts open | all | 34/34 | 3851 | none |

First stage per room:

| room | first reachable |
|---|---|
| A1_causeway_bridge | S0 start |
| A2_lamplighters_rest | S0 start |
| A3_spire_footing | S0 start |
| A4_chain_gallery | S0 start |
| A5_warden_vestibule | S0 start |
| A6_warden_arena | S0 start |
| B1_reliquary_gate | S0 start |
| B2_vault_stair | S4 +Flare |
| B3_ossuary_halls | S4 +Flare |
| B4_choir_vestibule | S4 +Flare |
| B5_choir_engine | S4 +Flare |
| B6_relic_cell | S5 +Updraft |
| C1_smog_stairs | S1 +Ember Dash |
| C2_lantern_rooftops | S1 +Ember Dash |
| C3_lantern_market | S1 +Ember Dash |
| C4_belfry_shrine | S1 +Ember Dash |
| C5_bridge_of_strings | S1 +Ember Dash |
| C6_chimney_cache | S3 +Cling Gauntlets |
| D1_quay_gate | S2 +Hook Chain |
| D2_boiler_yard | S2 +Hook Chain |
| D3_foundry_shaft | S2 +Hook Chain |
| D4_slag_gantries | S3 +Cling Gauntlets |
| D5_matron_vestibule | S3 +Cling Gauntlets |
| D6_foundry_matron | S3 +Cling Gauntlets |
| D7_sluice_stairs | S4 +Flare |
| E1_sluice_caisson | S4 +Flare |
| E2_gear_cathedral | S4 +Flare |
| E3_caustic_rest | S4 +Flare |
| E4_drowned_aqueduct | S4 +Flare |
| E5_pump_hall | S5 +Updraft |
| F1_spire_lift | S5 +Updraft |
| F2_buttress_bridge | S5 +Updraft |
| F3_crown_rest | S5 +Updraft |
| F4_keeper_arena | S5 +Updraft |

First stage per key target:

| room | item | tile | first reachable |
|---|---|---|---|
| A1_causeway_bridge | Ember Heart shard | (72,6) | S1 +Ember Dash |
| A1_causeway_bridge | player spawn | (4,12) | S0 start |
| A1_causeway_bridge | lore | (10,12) | S0 start |
| A2_lamplighters_rest | Wayflame | (15,12) | S0 start |
| A3_spire_footing | lore | (4,11) | S2 +Hook Chain |
| A4_chain_gallery | Ember Heart shard | (18,4) | S0 start |
| A5_warden_vestibule | Wayflame | (15,12) | S0 start |
| A6_warden_arena | boss trigger | (20,12) | S0 start |
| A6_warden_arena | ability shrine | (52,12) | S0 start |
| B1_reliquary_gate | Ember Heart shard | (30,4) | S2 +Hook Chain |
| B1_reliquary_gate | shortcut lever | (19,12) | S4 +Flare |
| B1_reliquary_gate | lore | (50,12) | S0 start |
| B3_ossuary_halls | lore | (49,9) | S4 +Flare |
| B4_choir_vestibule | Wayflame | (15,12) | S4 +Flare |
| B5_choir_engine | ability shrine | (10,29) | S4 +Flare |
| B5_choir_engine | lore | (14,29) | S4 +Flare |
| B5_choir_engine | boss trigger | (52,29) | S4 +Flare |
| B6_relic_cell | lore | (12,12) | S5 +Updraft |
| B6_relic_cell | Ember Heart shard | (22,12) | S5 +Updraft |
| C3_lantern_market | lore | (8,12) | S1 +Ember Dash |
| C3_lantern_market | Wayflame | (15,12) | S1 +Ember Dash |
| C4_belfry_shrine | ability shrine | (6,12) | S1 +Ember Dash |
| C6_chimney_cache | Ember Heart shard | (22,8) | S3 +Cling Gauntlets |
| D1_quay_gate | Wayflame | (40,12) | S2 +Hook Chain |
| D2_boiler_yard | Ember Heart shard | (70,3) | S2 +Hook Chain |
| D3_foundry_shaft | ability shrine | (5,46) | S2 +Hook Chain |
| D4_slag_gantries | lore | (40,21) | S3 +Cling Gauntlets |
| D5_matron_vestibule | Wayflame | (15,12) | S3 +Cling Gauntlets |
| D6_foundry_matron | ability shrine | (30,29) | S3 +Cling Gauntlets |
| D6_foundry_matron | boss trigger | (54,29) | S3 +Cling Gauntlets |
| D7_sluice_stairs | shortcut lever | (4,12) | S4 +Flare |
| E2_gear_cathedral | lore | (39,3) | S4 +Flare |
| E3_caustic_rest | Wayflame | (22,29) | S4 +Flare |
| E5_pump_hall | Ember Heart shard | (24,15) | S5 +Updraft |
| F2_buttress_bridge | Ember Heart shard | (86,2) | S5 +Updraft |
| F3_crown_rest | lore | (8,12) | S5 +Updraft |
| F3_crown_rest | Wayflame | (15,12) | S5 +Updraft |
| F4_keeper_arena | boss trigger | (40,29) | S5 +Updraft |

Step-by-step (what the player can and cannot do at each stage):

1. **S0 (nothing).** From P in A1: bridge, 3-tile broken span, outcrop climb (2-tile steps). The fallen capital (shard) is 6 tiles from the outcrop top: out of reach (needs 6, jump gives 4). B1 east hall: the bone pit is a 4-tile jump; the relic balcony is 8 tiles up (no). The lattice gate is closed. A2 Wayflame. A3: floor walkable, scaffold climbable to y12, but the plinth is 5 above the top plank (no), the floor veil and shaft veil are solid, mural ledge is 14+ tiles from the scaffold (no). A4: P0 -> P1 -> L1 (shard #7) all 3-tile steps; walkway M is 6 tiles from L1 (no). A5 Wayflame, A6 Warden. **7 rooms; nothing else is reachable.**
2. **S1 (+Dash).** L1 -> M is a 6-tile dash gap (2 tiles of headroom under the ceiling suffice). M -> perch (straight up through the one-way at x40-43) -> hatch into C1. C1 needs one dash-jump (K7 -> K8). C2: roof R1 -> R2 dash gap over the drop; C3 Wayflame; C4 climb has one dash gap (Q1 -> Q2, 4 tiles up 3). Hook shrine reached. C5 is a 25-tile void: no. A1 capital shard: yes.
3. **S2 (+Hook).** C5: ledge -> rings 20/27/34 -> pier -> rings 51/58/65 -> ledge (all ring hops <= 7, release landings <= 7). D1 Wayflame, D2 (hook shard on the high gantry), D3: drop through the hole; the pillar blocks any air-drift onto the D4 ledge; the Cling shrine sits on the floor you land on (no softlock: the shrine is always reachable from the landing). D4 ledge is 17 tiles above: no. Hook secrets: A3 mural, B1 balcony shard.
4. **S3 (+Cling).** D3: wall-climb the pillar face, hop 3 tiles onto the D4 ledge. D4: G1 -> 3 rings over the slag -> W ledge; D5 Wayflame; D6 Matron (Flare shrine). C2 chimney -> C6 shard. Still closed: D6 floor gate, all veils.
5. **S4 (+Flare, Matron dead).** D6 floor gate open -> D7 (lever) -> veil -> E1 (cling shaft back up) -> E2 -> E3 Wayflame -> E4 -> B3 (niche veil) -> B2 (climb to the lattice lever) -> B4 Wayflame -> B5 Choir. A3 floor veil burnable (E3 <-> A3). Still closed: A3 plinth (5 up), B2->B6 ledge (5 up, 1-thick so no cling), E4 perch (5 up), all of F.
6. **S5 (+Updraft).** A3: top plank -> plinth (5 up) -> burn shaft veil -> cling up into F1 -> west wall climb -> west ledge -> ring (11,12) -> east ledge -> Updraft into the crown shaft -> F2 (dash gap, ring over the big break) -> F3 Wayflame -> F4 Keeper. Secrets: B6, E5, F2 side spire. **34/34 rooms, all 8 shards and 10 lore reachable.**

Sequence-break notes: Cling lets a player reach the B1 relic balcony and the E4 arch crown early-ish (harmless). The A3 plinth was made 1 tile thick precisely so Cling cannot bypass Updraft there; same for the B2->B6 ledge and the F2 spire top. No ability can be skipped on the critical path.

## 3. Rooms

Per room: placement, connections (auto-extracted from the layout), purpose, gates, enemies (counted from the layout), lighting, parallax, props, then the exact tile layout. Lighting values: ambient top/bottom = hemisphere colours for the deferred light pass (research §8.5), strength = ambient multiplier.

### District A Causeway (hub)

District lighting default: ambient top `#285659`, bottom `#131b18`, strength 0.35; fog #425956 -> #89a692 (core #c3fddc); key/rim: cold teal backlight from a fog hole, screen centre-right; warm top-left light on near stone (#c08a5a tops).

#### A1_causeway_bridge

- **District / cell / size:** A Causeway (hub) · cell (5,5) · 3x1 cells = 90x17 tiles (1440x272 px)
- **Purpose:** traverse / tutorial (start room)
- **Connections:**
  - W edge, cell row 0: tile rows 10-12 (floor row 13) -> B1_reliquary_gate
  - E edge, cell row 0: tile rows 10-12 (floor row 13) -> A2_lamplighters_rest
- **Gates / route:** Shard ledge (fallen capital, x71-73 y7) needs Ember Dash from the outcrop top (6-tile gap). Everything else is free.
- **Enemies:** Husk x1. 1 Husk on the far side of the broken span: first combat, flat ground, safe to learn the 3-hit combo.
- **Pickups / interactables:** player spawn x1, Ember Heart shard x1, lore x1
- **Lighting:** 4 iron lamp posts L (UNLIT until A2 Wayflame is lit, then warm #ffb36b r=56). Wren lantern is the only warm light at start. Fog hole behind the outcrop (screen x~380) = brightest pixels.
- **Parallax backdrop:** ref1 / district-A-causeway(-scale).png: L0 sky #285659 with fog-hole glow; L1 (0.02) far spires #192f31; L2 (0.08) THE colossal round Spire tower centred over x~45 (it is the tower you climb in F1) #193535; fog sheet; L3 (0.2) mid columns + hanging chains #1d383a; L4 (0.45) giant fluted columns L/R framing the view, warm-lit #6e5238; L5 (1.0) play plane; L6 (1.4) black foliage silhouettes #00080a along the bottom 6%. Mint fog billows (#89a692/#c3fddc) rising from the water at x55-80.
- **Set pieces / props:** Bridge deck cap with 1-px warm top edge; balustrade stubs; outcrop = faceted warm boulders (brightest stone on screen); fallen capital hung on 2 chains from off-screen; broken span with snapped rebar; piers into dark water with horizontal reflection smear; the lamplighter note (?) pinned to the first lamp post.
- **Tile layout** (90 cols x 17 rows):

```text
##......................................................................................##
##......................................................................................##
##......................................................................................##
##......................................................................................##
##......................................................................................##
##......................................................................................##
##......................................................................*...............##
##............................................................###......###..............##
##............................................................###......###..............##
##.........................................................######.......................##
D..........................................................#########.....................D
D.......................................................############.....................D
D...P...L.?.............L...............e.........L.....############..............L......D
###############################...########################################################
###############################...########################################################
~~~~~~~~~~~~~~~~~~###~~~~~~~~~~~~~~~~~~~~~~~~~###~~~~~~~~~~~~~~~~~~~~~~~~~~~###~~~~~~~~~~~
~~~~~~~~~~~~~~~~~~###~~~~~~~~~~~~~~~~~~~~~~~~~###~~~~~~~~~~~~~~~~~~~~~~~~~~~###~~~~~~~~~~~
```

#### A2_lamplighters_rest

- **District / cell / size:** A Causeway (hub) · cell (8,5) · 1x1 cells = 30x17 tiles (480x272 px)
- **Purpose:** save (first Wayflame, hub fast-travel node)
- **Connections:**
  - W edge, cell row 0: tile rows 10-12 (floor row 13) -> A1_causeway_bridge
  - E edge, cell row 0: tile rows 10-12 (floor row 13) -> A3_spire_footing
- **Gates / route:** none
- **Enemies:** none. none (safe room)
- **Pickups / interactables:** Wayflame x1
- **Lighting:** Wayflame S: cold grey-teal until lit, then warm r 0->140 px over 0.8 s, becomes the warmest object in A. Both lamp posts light up with it (story beat: lamps relit).
- **Parallax backdrop:** Same Causeway stack; the arch frames the Spire tower dead centre. Fog sheet low (y 200-240).
- **Set pieces / props:** Small gothic arch over the landing (piers + corbels in the tile mass), Wayflame altar niche (props-wayflame-shrines.png), hanging chain pair, moss in the joints.
- **Tile layout** (30 cols x 17 rows):

```text
##############################
##############################
##############################
#######................#######
####......................####
####......................####
####......................####
####......................####
####......................####
####......................####
D............................D
D............................D
D.....L........S........L....D
##############################
##############################
~~~~~~~~~~##########~~~~~~~~~~
~~~~~~~~~~##########~~~~~~~~~~
```

#### A3_spire_footing

- **District / cell / size:** A Causeway (hub) · cell (9,4) · 2x2 cells = 60x34 tiles (960x544 px)
- **Purpose:** hub / vista; three gates seen early (Spire shaft: Updraft+Flare, stairwell veil: Flare, mural ledge: Hook)
- **Connections:**
  - S edge, cell col 0: tile cols 12-15 opening -> E3_caustic_rest  [gate: Flare (fog veil)]
  - N edge, cell col 1: tile cols 42-45 opening -> F1_spire_lift  [gate: Updraft (+Flare/Cling for the Spire)]
  - W edge, cell row 1: tile rows 27-29 (floor row 30) -> A2_lamplighters_rest
  - E edge, cell row 1: tile rows 27-29 (floor row 30) -> A4_chain_gallery
- **Gates / route:** N shaft to F1: plinth balcony (y7) is 5 tiles above the top scaffold (Updraft), fog veil F at x42-45 y1-2 (Flare), shaft x42-45 is climbed with Cling. Floor veil F at x12-15 y30-31 opens a drop to E3 (Flare). Mural ledge (x1-8 y12) via hook rings (22,9)->(15,9).
- **Enemies:** Husk x2, Lampmoth x2. 2 Husks patrol the floor; 2 Lampmoths drift around the scaffold (drawn to the lantern).
- **Pickups / interactables:** lore x1
- **Lighting:** 2 lamp posts on the floor (lit after A2). Backlight: huge fog hole BEHIND the tower plinth, top-centre; god rays slant down-left through the scaffold. The veiled shaft glows faint mint from above. Ambient 0.35.
- **Parallax backdrop:** The base of the colossal tower fills L3/L4: buttressed plinth, the ceiling mass is its overhang (draw fluted ribs + chains). Far layer: other towers in fog. Ground fog band at y 440-520 (room px).
- **Set pieces / props:** Timber+iron scaffold (one-way platforms) climbing the tower face; the Spire door frame around the shaft (round cog-lock motif); mural ledge with a faded Lamplighters mural; stairwell at x12-15 choked by fog veil (dithered mint curtain).
- **Tile layout** (60 cols x 34 rows):

```text
##########################################DDDD##############
##########################################FFFF##############
##########################################FFFF##############
#........................................#....#............#
#........................................#....#............#
#..........................................................#
#..........................................................#
#.....................................############.........#
#..........................................................#
#..............H......H....................................#
#..........................................................#
#...?......................................................#
#########........................=====.....................#
#########..................................................#
#.......................m..................................#
#...........................=====..........................#
#..........................................................#
#..........................................................#
#................................=====.....................#
#..........................................................#
#..................................m.......................#
#...........................=====..........................#
#..........................................................#
#..........................................................#
#................................=====.....................#
#..........................................................#
#..........................................................#
D...........................=====..........................D
D..........................................................D
D.....L.............e...........................e.....L....D
############FFFF############################################
############FFFF############################################
############....############################################
############DDDD############################################
```

#### A4_chain_gallery

- **District / cell / size:** A Causeway (hub) · cell (11,5) · 2x1 cells = 60x17 tiles (960x272 px)
- **Purpose:** combat + first dash gate (route up to the Lantern District)
- **Connections:**
  - N edge, cell col 1: tile cols 40-43 opening -> C1_smog_stairs  [gate: Ember Dash]
  - W edge, cell row 0: tile rows 10-12 (floor row 13) -> A3_spire_footing
  - E edge, cell row 0: tile rows 10-12 (floor row 13) -> A5_warden_vestibule
- **Gates / route:** Upper route: P0 -> P1 -> ledge L1 (free, shard on it) -> 6-tile gap -> walkway M (Ember Dash) -> perch under the N door -> C1 hatch.
- **Enemies:** Husk x2, Chain Sentry x1. 2 Husks on the floor; 1 Chain Sentry under the hanging counterweight (x50 y6) sweeping the floor lane.
- **Pickups / interactables:** Ember Heart shard x1
- **Lighting:** 2 lamp posts at the ends; cold light spills from the N opening (C1 smog above, teal #2e7a68). Sentry eye red #ff5040 (flash white before a swing).
- **Parallax backdrop:** Gallery of pointed arches (L4, 0.45) with chains hanging between; through the arches the Causeway fog and the tower base (L2). Darker than A1/A3 (ambient 0.3).
- **Set pieces / props:** Hanging iron counterweight on chains (solid), chain curtain decor, ledge L1 = broken balcony with the Ember Heart shard, one-way platforms = rusted chain-hung planks.
- **Tile layout** (60 cols x 17 rows):

```text
########################################DDDD################
#...............................................#####......#
#.......................................====....#####......#
#...............................................#####......#
#.................*.............................#####......#
#...............#########......=============....#####......#
#.................................................c........#
#.........====.............................................#
#..........................................................#
#..........................................................#
D.....=====................................................D
D..........................................................D
D...L.......................e.................e.........L..D
############################################################
############################################################
############################################################
############################################################
```

#### A5_warden_vestibule

- **District / cell / size:** A Causeway (hub) · cell (13,5) · 1x1 cells = 30x17 tiles (480x272 px)
- **Purpose:** save (boss Wayflame for the Warden)
- **Connections:**
  - W edge, cell row 0: tile rows 10-12 (floor row 13) -> A4_chain_gallery
  - E edge, cell row 0: tile rows 10-12 (floor row 13) -> A6_warden_arena
- **Gates / route:** none
- **Enemies:** none. none
- **Pickups / interactables:** Wayflame x1
- **Lighting:** Wayflame S + 2 lamp posts. Through the E door: the boss door (round iron cog-lock) lit by a cold cyan bar from the Warden lamp.
- **Parallax backdrop:** Closed vaulted hall; distant tower visible through high slits (L2).
- **Set pieces / props:** Wayflame altar, boss door frame, banners.
- **Tile layout** (30 cols x 17 rows):

```text
##############################
##############################
####......................####
####......................####
####......................####
#............................#
#............................#
#............................#
#............................#
#............................#
D............................D
D............................D
D....L.........S.........L...D
##############################
##############################
##############################
##############################
```

#### A6_warden_arena

- **District / cell / size:** A Causeway (hub) · cell (14,5) · 2x1 cells = 60x17 tiles (960x272 px)
- **Purpose:** boss: Causeway Warden -> Ember Dash shrine
- **Connections:**
  - W edge, cell row 0: tile rows 10-12 (floor row 13) -> A5_warden_vestibule
  - E edge, cell row 0: tile rows 10-12 (floor row 13) -> D7_sluice_stairs  [gate: one-way shortcut (lever on the far side)]
- **G gate tags:** shortcut (3 tiles)
- **Gates / route:** Arena locks on B (x20). After victory the Ember Dash shrine A rises at x52. E gate G (x58) = one-way shortcut, opened from D7 (lever) late game.
- **Enemies:** none. Causeway Warden (~7x9 tiles), spawns x40 on the floor. Two one-way perches (y10) for dodging the shockwave.
- **Pickups / interactables:** ability shrine x1, boss trigger x1
- **Lighting:** Warden lamp head = moving cyan light (r 120) and its beam attack; dim ambient 0.28; cold backlight through a huge rose window behind (L3). Weak point glows red when exposed.
- **Parallax backdrop:** Cathedral nave: rose window fog hole centre (brightest), columns, chains. Fog floor band.
- **Set pieces / props:** Cracked floor (shockwave decals), hanging bells, shrine niche at x52 (orange feather relic glow).
- **Tile layout** (60 cols x 17 rows):

```text
############################################################
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
D...........======........................======..........GD
D.........................................................GD
D...................B...............................A.....GD
############################################################
############################################################
############################################################
############################################################
```

### District B Reliquary Gate / Undervault

District lighting default: ambient top `#0d301e`, bottom `#000000`, strength 0.18; fog #113120 low, thin; key/rim: none (interior). Light comes only from cyan tube lamps #62fefa (core #d8fffb, halo #27a9a1) and one warm candle #ffb070.

#### B1_reliquary_gate

- **District / cell / size:** B Reliquary Gate / Undervault · cell (3,5) · 2x1 cells = 60x17 tiles (960x272 px)
- **Purpose:** traverse / tease (seen at start): lattice gate shortcut, relic balcony
- **Connections:**
  - S edge, cell col 0: tile cols 8-11 hatch (one-way platform) -> B2_vault_stair  [gate: one-way shortcut (lever on the far side)]
  - E edge, cell row 0: tile rows 10-12 (floor row 13) -> A1_causeway_bridge
- **G gate tags:** shortcut (9 tiles)
- **Gates / route:** Lattice gate G (x25, y4-12) opens only from the west side (lever ! at x19), reached late via B2. Relic balcony shard needs Hook (ring x40 y5) or Cling up the gate face. Bone pit x38-41 is a free 4-tile jump.
- **Enemies:** Husk x1, Fog Wraith x1. 1 Husk in the east hall. 1 Fog Wraith in the dark west half (only seen when you come up from B2).
- **Pickups / interactables:** Ember Heart shard x1, lore x1, shortcut lever x1
- **Lighting:** Cyan tube lamps l at both walls and on the gate arch; pools of light on the wall, pure black between. One warm candle on the floor at x47. Ambient 0.18.
- **Parallax backdrop:** ref2 / district-B-reliquary.png: arched lattice gate dominating the centre, green pillars, ladder grate; behind the gate a deep green darkness. Bottom 10% black under-floor void.
- **Set pieces / props:** Lattice gate (iron grid, cog lock), dormant stone golem by the west wall (Choir Engine foreshadow), ladder grate decor, the inscription (?) on a plinth, candle.
- **Tile layout** (60 cols x 17 rows):

```text
############################################################
############################################################
#.......................###................................#
#......................l###................................#
#........................G....*............................#
#........................G..######......H..................#
#........................G.................................#
#l.......................G................................l#
#........................G.................................#
#.............w..........G.................................#
#........................G.................................D
#........................G.................................D
#..................!.....G......................e.?........D
########....##########################....##################
########....##########################....##################
########....##########################^^^^##################
########====################################################
```

#### B2_vault_stair

- **District / cell / size:** B Reliquary Gate / Undervault · cell (3,6) · 1x2 cells = 30x34 tiles (480x544 px)
- **Purpose:** traverse (vertical hub of the Undervault)
- **Connections:**
  - N edge, cell col 0: tile cols 8-11 opening -> B1_reliquary_gate  [gate: one-way shortcut (lever on the far side)]
  - E edge, cell row 0: tile rows 10-12 (floor row 13) -> B6_relic_cell  [gate: Updraft (+Flare/Cling for the Spire)]
  - W edge, cell row 1: tile rows 27-29 (floor row 30) -> B4_choir_vestibule
  - E edge, cell row 1: tile rows 27-29 (floor row 30) -> B3_ossuary_halls
- **Gates / route:** E door at y10-12 to B6 sits on a 1-thick ledge (x24-28 y13) 5 tiles above the launch plank (x19-22 y18): Updraft only. N door: climb planks to the perch at y2 then hatch into B1.
- **Enemies:** Fog Wraith x2. 2 Fog Wraiths (phase; solid in lantern light).
- **Pickups / interactables:** none
- **Lighting:** 3 cyan wall lamps (alternate sides) + Flare recommended; very dark (ambient 0.15).
- **Parallax backdrop:** Deep stair well: far layer of descending arches and ladders into black; dust motes.
- **Set pieces / props:** Plank stairs = one-way platforms on iron brackets, vertical tube lamps, hanging censers.
- **Tile layout** (30 cols x 34 rows):

```text
########DDDD##################
#............................#
#.......====.................#
#............................#
#............................#
#.....========...............#
#l...........................#
#............................#
#........=====......w........#
#............................#
#............................D
#..======....................D
#............................D
#.......................######
#..........======............#
#............................#
#............................#
#..======....................#
#...........===========......#
#............................#
#............................#
#...======...................#
#...........................l#
#............................#
#...........======...........#
#l...........................#
#............................#
D...............w...======...D
D............................D
D............................D
##############################
##############################
##############################
##############################
```

#### B3_ossuary_halls

- **District / cell / size:** B Reliquary Gate / Undervault · cell (4,7) · 2x1 cells = 60x17 tiles (960x272 px)
- **Purpose:** combat / connector to the Drowned Works
- **Connections:**
  - W edge, cell row 0: tile rows 10-12 (floor row 13) -> B2_vault_stair
  - E edge, cell row 0: tile rows 10-12 (floor row 13) -> E4_drowned_aqueduct
- **Gates / route:** Ossuary niche (x44-52 y6-10) behind a fog veil F (Flare) holds lore.
- **Enemies:** Husk x1, Fog Wraith x2. 1 Husk, 2 Fog Wraiths (one guards the niche).
- **Pickups / interactables:** lore x1
- **Lighting:** 3 cyan lamps; candle row in the niche (warm). Ambient 0.12 = darkest room in B: lantern + Flare are the readable lights.
- **Parallax backdrop:** Low ossuary arches stacked with skulls (L3/L4), receding catacomb corridor (L1).
- **Set pieces / props:** Two bone pits (spikes), niche shelf with candles, skull walls.
- **Tile layout** (60 cols x 17 rows):

```text
############################################################
############################################################
############################################################
############################################################
#.........................l................................#
#..........................................................#
#...........................................#########......#
#l..........................................F.......#.....l#
#...........................................F.......#..w...#
#.............................w.............F....?..#......#
D.........................................###########......D
D..........................................................D
D.......e..................................................D
################....################....####################
################....################....####################
################^^^^################^^^^####################
############################################################
```

#### B4_choir_vestibule

- **District / cell / size:** B Reliquary Gate / Undervault · cell (2,7) · 1x1 cells = 30x17 tiles (480x272 px)
- **Purpose:** save (boss Wayflame for the Choir Engine)
- **Connections:**
  - W edge, cell row 0: tile rows 10-12 (floor row 13) -> B5_choir_engine
  - E edge, cell row 0: tile rows 10-12 (floor row 13) -> B2_vault_stair
- **Gates / route:** none
- **Enemies:** none. none
- **Pickups / interactables:** Wayflame x1
- **Lighting:** Wayflame S, 2 cyan lamps; faint organ hum pulses the lamps.
- **Parallax backdrop:** Vault wall with organ pipes visible through the W boss door.
- **Set pieces / props:** Wayflame altar, pipe fragments, hymn boards.
- **Tile layout** (30 cols x 17 rows):

```text
##############################
##############################
#............................#
#............................#
#............................#
#............................#
#l..........................l#
#............................#
#............................#
#............................#
D............................D
D............................D
D..............S.............D
##############################
##############################
##############################
##############################
```

#### B5_choir_engine

- **District / cell / size:** B Reliquary Gate / Undervault · cell (0,6) · 2x2 cells = 60x34 tiles (960x544 px)
- **Purpose:** boss: Choir Engine -> Updraft shrine
- **Connections:**
  - E edge, cell row 1: tile rows 27-29 (floor row 30) -> B4_choir_vestibule
- **Gates / route:** Arena locks on B (x52). After victory the organ console goes dark and the Updraft shrine A appears at x10 with the hymn lore.
- **Enemies:** none. Choir Engine = the whole west wall (x1-5 is its console; stone faces at y8/y15/y22 are the weak points). Tiered one-way platforms + 3 hook rings for vertical play.
- **Pickups / interactables:** ability shrine x1, boss trigger x1, lore x1
- **Lighting:** Cyan keyboard + mouth glows on the organ (#62fefa), rhythmic; sound-wave rings are emissive. Two side lamps. Ambient 0.18.
- **Parallax backdrop:** boss-choir-engine.png: organ pipes and coiled bellows filling the arch above the console; row of stone faces.
- **Set pieces / props:** Organ pipes (turrets), bellows columns, falling stones (spawned), steam jets from pipe mouths.
- **Tile layout** (60 cols x 34 rows):

```text
############################################################
############################################################
######.....................................................#
######.....................................................#
######.....................................................#
######.....................................................#
######.....................................................#
######.....................................................#
######..........H...........................H..............#
######........................H............................#
######....................................................l#
######.....................................................#
######.....................................................#
######.....................................................#
######.....................................................#
######....=========......................=========.........#
######.....................................................#
######.....................................................#
######...........==========================................#
######.....................................................#
######....................................................l#
######......========....................========...........#
######.....................................................#
######.....................................................#
######...........==========================................#
######.....................................................#
######.....................................................#
######......========......................========.........D
######.....................................................D
######....A...?.....................................B......D
############################################################
############################################################
############################################################
############################################################
```

#### B6_relic_cell

- **District / cell / size:** B Reliquary Gate / Undervault · cell (4,6) · 1x1 cells = 30x17 tiles (480x272 px)
- **Purpose:** secret (Ember Heart shard + lore)
- **Connections:**
  - W edge, cell row 0: tile rows 10-12 (floor row 13) -> B2_vault_stair  [gate: Updraft (+Flare/Cling for the Spire)]
- **Gates / route:** Entry needs Updraft (from B2).
- **Enemies:** none. none
- **Pickups / interactables:** Ember Heart shard x1, lore x1
- **Lighting:** 2 cyan lamps; the shard glows warm (#ffb050) on its plinth.
- **Parallax backdrop:** Small reliquary cell, shelves of relic boxes.
- **Set pieces / props:** Relic shelves, reliquary plinth, Lamplighter seal on the wall (lore).
- **Tile layout** (30 cols x 17 rows):

```text
##############################
##############################
##############################
#............................#
#............................#
#............................#
#l..........................l#
#............................#
#............................#
#............................#
D............................#
D............................#
D...........?.........*......#
##############################
##############################
##############################
##############################
```

### District C Lantern District

District lighting default: ambient top `#0d4a3f`, bottom `#449d88`, strength 0.25; fog #449d88 -> #70dac6 ground bank (brightest at the bottom); key/rim: none; hundreds of emissive windows #e8c070 (core #fff0b0), green arched windows #78b277, red beacons #e05040.

#### C1_smog_stairs

- **District / cell / size:** C Lantern District · cell (12,3) · 1x2 cells = 30x34 tiles (480x544 px)
- **Purpose:** traverse (vertical climb into the Lantern District)
- **Connections:**
  - S edge, cell col 0: tile cols 10-13 hatch (one-way platform) -> A4_chain_gallery  [gate: Ember Dash]
  - N edge, cell col 0: tile cols 12-15 opening -> C2_lantern_rooftops
- **Gates / route:** Entered by the hatch from A4 (needs the Dash route there). One dash-jump inside (K7 -> K8, 5-tile gap up 2).
- **Enemies:** Husk x1, Lampmoth x2. 2 Lampmoths, 1 Husk on the east ledge.
- **Pickups / interactables:** none
- **Lighting:** Warm sodium lamps l at the walls; city windows in the backdrop. Ambient brightens downwards (smog).
- **Parallax backdrop:** ref3 tenement stack seen from inside a stairwell gap: windows in rows, smoke plumes drifting right.
- **Set pieces / props:** Exterior stairs and balconies (solid ledges), laundry lines, rusted fire-escape planks (one-way).
- **Tile layout** (30 cols x 34 rows):

```text
############DDDD##############
#............................#
#...........====.............#
#............................#
#............................#
#.........========...........#
#............................#
#............................#
#.........======......m......#
#............................#
#...........................l#
########.....................#
#............................#
#............======..........#
#............................#
#............................#
#.....m..............#########
#............................#
#............................#
#............======..........#
#............................#
#............................#
###########..................#
#............................#
#.............======.........#
#............................#
#........................e...#
#.....................########
#l...........................#
#............................#
#.............======.........#
#............................#
#............................#
##########====################
```

#### C2_lantern_rooftops

- **District / cell / size:** C Lantern District · cell (11,2) · 3x1 cells = 90x17 tiles (1440x272 px)
- **Purpose:** vista + combat (release beat after the climb)
- **Connections:**
  - S edge, cell col 1: tile cols 42-45 hatch (one-way platform) -> C1_smog_stairs
  - N edge, cell col 2: tile cols 72-74 opening -> C6_chimney_cache  [gate: Cling Gauntlets]
  - E edge, cell row 0: tile rows 10-12 (floor row 13) -> C3_lantern_market
- **Gates / route:** Dash gap between roof R1 and R2 (6 tiles over the drop at x57-62). Chimney x72-74 to C6 needs Cling.
- **Enemies:** Husk x3, Lampmoth x3. 3 Husks on roofs, 3 Lampmoths.
- **Pickups / interactables:** none
- **Lighting:** 3 lamp posts on the roofs (warm, lit); thousands of window dots in L1-L3; the rail-bridge over the east third carries a catenary lamp string.
- **Parallax backdrop:** district-C-lantern.png: layered gothic tenements, big green arched windows, bridges between towers, chimneys smoking right; fog bank glows at the bottom. 7 layers; this is the screenshot room for C.
- **Set pieces / props:** Slate roofs with ridge tiles, chimney stack (C6 route) with smoke, crates, gutter street, elevated rail bridge silhouette.
- **Tile layout** (90 cols x 17 rows):

```text
#...........................................................############DDD###############
#......................................................................#...#.............#
#......................................................................#...#.............#
#......................................................................#...#.............#
#......................................................................#...#.............#
#......................................................................#...#.............#
#...................................................m..................#...#.............#
#......................................................................#...#.............#
#....L......................................................m..........#...#.............#
##########..............................m..............................#...#.............#
##########........................................................L......................D
##########..====....................................e..........#######...................D
##########..........e...........................#########......#######............e.L....D
############################....................#########......###########################
##############################................###########......###########################
##############################................###########......###########################
##########################################====###########^^^^^^###########################
```

#### C3_lantern_market

- **District / cell / size:** C Lantern District · cell (14,2) · 1x1 cells = 30x17 tiles (480x272 px)
- **Purpose:** save (C Wayflame; fast travel unlocks here)
- **Connections:**
  - W edge, cell row 0: tile rows 10-12 (floor row 13) -> C2_lantern_rooftops
  - E edge, cell row 0: tile rows 10-12 (floor row 13) -> C4_belfry_shrine
- **Gates / route:** none
- **Enemies:** none. none
- **Pickups / interactables:** Wayflame x1, lore x1
- **Lighting:** Wayflame S + 2 lamp posts + hanging market lanterns (warm).
- **Parallax backdrop:** Covered market arcade, stall awnings, windows behind.
- **Set pieces / props:** Market stalls, notice board (? lore), awning cloths.
- **Tile layout** (30 cols x 17 rows):

```text
##############################
##############################
#####....................#####
#####....................#####
#............................#
#............................#
#............................#
#............................#
#............................#
#............................#
D............................D
D............................D
D...L...?......S.........L...D
##############################
##############################
##############################
##############################
```

#### C4_belfry_shrine

- **District / cell / size:** C Lantern District · cell (15,1) · 1x2 cells = 30x34 tiles (480x544 px)
- **Purpose:** shrine: Hook Chain (+ first hook ring to try)
- **Connections:**
  - E edge, cell row 0: tile rows 10-12 (floor row 13) -> C5_bridge_of_strings
  - W edge, cell row 1: tile rows 27-29 (floor row 30) -> C3_lantern_market
- **Gates / route:** Climb needs Ember Dash (Q1 -> Q2: 4-tile gap up 3). Hook shrine A on the belfry floor (x6 y12). E door to C5.
- **Enemies:** Husk x1, Lampmoth x2. 2 Lampmoths, 1 Husk on the belfry floor.
- **Pickups / interactables:** ability shrine x1
- **Lighting:** Shrine glow cyan (hook relic) at the top; belfry openings let teal smog light in; 2 lamps.
- **Parallax backdrop:** Bell tower interior: timber frame, the great bell hanging in L4 centre-top, city through louvres.
- **Set pieces / props:** Great bell (decor) with the practice hook ring H at its crown, timber stairs, trap hatch (one-way) in the belfry floor.
- **Tile layout** (30 cols x 34 rows):

```text
##############################
#............................#
#............................#
#............................#
#l...........................#
#....................H.......#
#............................#
#............................#
#............................#
#...................m........#
#............................D
#............................D
#.....A...............e......D
############====##############
############....##############
#............................#
#.........========...........#
#............................#
#............................#
#.............=======........#
#.......m....................#
#.......................=====#
#............................#
#............................#
#.............#########.....l#
#............................#
#............................#
D...======...................#
D............................#
D............................#
##############################
##############################
##############################
##############################
```

#### C5_bridge_of_strings

- **District / cell / size:** C Lantern District · cell (16,1) · 3x1 cells = 90x17 tiles (1440x272 px)
- **Purpose:** traverse: Hook mastery test (6-ring chain over the void)
- **Connections:**
  - W edge, cell row 0: tile rows 10-12 (floor row 13) -> C4_belfry_shrine
  - E edge, cell row 0: tile rows 10-12 (floor row 13) -> D1_quay_gate  [gate: Hook Chain]
- **Gates / route:** Hook Chain required (ledge -> 3 rings -> pier -> 3 rings -> ledge). Fall = void hazard (spike row = respawn at last safe ground).
- **Enemies:** Husk x1, Lampmoth x4. 4 Lampmoths between the rings (they home on the lantern: a twist on swinging), 1 Husk at the far end.
- **Pickups / interactables:** none
- **Lighting:** Lamp strings: catenary chains of small warm lanterns between the rings (emissive dots); lamp posts on ledges and pier.
- **Parallax backdrop:** ref3 long view: bridges and towers receding, the fog bank glowing far below, Rustfall sunset glow at the far east edge.
- **Set pieces / props:** Broken rope-bridge remnants hanging from the rings, stone pier with a lamp, tower stubs at both ends.
- **Tile layout** (90 cols x 17 rows):

```text
#........................................................................................#
#........................................................................................#
#........................................................................................#
#........................................................................................#
#........................................................................................#
#........................................................................................#
#...................H.............H................H.............H.......................#
#..........................H..............................H..............................#
#........................................................................................#
#........................................................................................#
D.......................m......m.......................m......m..........................D
D........................................................................................D
D.....L....................................L....................................L...e....D
###############.........................######..........................##################
###############.........................######..........................##################
###############^^^^^^^^^^^^^^^^^^^^^^^^^######^^^^^^^^^^^^^^^^^^^^^^^^^^##################
##########################################################################################
```

#### C6_chimney_cache

- **District / cell / size:** C Lantern District · cell (13,1) · 1x1 cells = 30x17 tiles (480x272 px)
- **Purpose:** secret (Ember Heart shard)
- **Connections:**
  - S edge, cell col 0: tile cols 12-14 opening -> C2_lantern_rooftops  [gate: Cling Gauntlets]
- **Gates / route:** Cling up the chimney from C2.
- **Enemies:** Lampmoth x1. 1 Lampmoth.
- **Pickups / interactables:** Ember Heart shard x1
- **Lighting:** One warm lamp, soot-dark; shard glow.
- **Parallax backdrop:** Attic loft under a roof, chimney breast.
- **Set pieces / props:** Crates, soot, old lamplighter kit.
- **Tile layout** (30 cols x 17 rows):

```text
##############################
##############################
##############################
##############################
#............................#
#............................#
#.....m.....................l#
#............................#
#.....................*......#
############...###############
############...###############
############...###############
############...###############
############...###############
############...###############
############...###############
############DDD###############
```

### District D Rustfall Refinery

District lighting default: ambient top `#ff785b`, bottom `#28312e`, strength 0.45; fog violet-grey haze #745364 -> #7c586c at floor; key/rim: hot sunset rim light from the upper-left/behind, #ffb08a on right-facing pipe edges; red status lamps #ff4030.

#### D1_quay_gate

- **District / cell / size:** D Rustfall Refinery · cell (19,1) · 2x1 cells = 60x17 tiles (960x272 px)
- **Purpose:** save + vista (Rustfall entrance)
- **Connections:**
  - S edge, cell col 0: tile cols 10-13 hatch (one-way platform) -> D2_boiler_yard
  - W edge, cell row 0: tile rows 10-12 (floor row 13) -> C5_bridge_of_strings  [gate: Hook Chain]
- **Gates / route:** none (arrival needs Hook). Hatch x10-13 drops to D2.
- **Enemies:** Husk x1. 1 Husk.
- **Pickups / interactables:** Wayflame x1
- **Lighting:** Wayflame S, 2 lamp posts; sunset backlight is the key light (rim on the gantry and the tower).
- **Parallax backdrop:** district-D-rustfall-alt.png: overhead gantry with dangling chains, stone tower with arched door right (sealed), pink sunset haze, refinery silhouettes far.
- **Set pieces / props:** Gantry stub (solid at y3-4), dangling chains, quay bollards, sealed arched tower door.
- **Tile layout** (60 cols x 17 rows):

```text
#..........................................................#
#..........................................................#
#..........................................................#
#...........................................################
#...........................................################
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
D..........................................................#
D..........................................................#
D.......................e.....L.........S...........L......#
##########....##############################################
##########....##############################################
##########....##############################################
##########====##############################################
```

#### D2_boiler_yard

- **District / cell / size:** D Rustfall Refinery · cell (18,2) · 3x1 cells = 90x17 tiles (1440x272 px)
- **Purpose:** combat (Bellows Brutes intro) + hook secret
- **Connections:**
  - N edge, cell col 1: tile cols 40-43 opening -> D1_quay_gate
  - E edge, cell row 0: tile rows 10-12 (floor row 13) -> D3_foundry_shaft  [gate: one-way drop]
- **Gates / route:** High gantry shard needs Hook (ring x58 y4).
- **Enemies:** Husk x1, Chain Sentry x1, Bellows Brute x2. 2 Bellows Brutes, 1 Husk, 1 Chain Sentry on the ceiling.
- **Pickups / interactables:** Ember Heart shard x1
- **Lighting:** Red status lamps l on the boiler; furnace mouths of Brutes (#ff7030); sunset rim on domes through skylights.
- **Parallax backdrop:** district-D-rustfall.png: domed boilers with red lamps, huge pipe elbows, black smoke columns into the sunset.
- **Set pieces / props:** Boiler plinth (low solid block), service landings (one-way) under the D1 hatch, steam vents, high gantry.
- **Tile layout** (90 cols x 17 rows):

```text
########################################DDDD##############################################
#...........................................................c............................#
#.......................................====.............................................#
#.....................................................................*..................#
#.........................................................H.....#########................#
#....................................==========..........................................#
#........................................................................................#
#........................................................................................#
#.............................................======.....................................#
#........................................................................................#
#.......###########l.....................................................................D
#......l###########...............................======.................................D
#.......###########...b.........e.............................................b..........D
##########################################################################################
##########################################################################################
##########################################################################################
##########################################################################################
```

#### D3_foundry_shaft

- **District / cell / size:** D Rustfall Refinery · cell (21,2) · 1x3 cells = 30x51 tiles (480x816 px)
- **Purpose:** shrine: Cling Gauntlets (drop in, climb out)
- **Connections:**
  - W edge, cell row 0: tile rows 10-12 (floor row 13) -> D2_boiler_yard  [gate: one-way drop]
  - W edge, cell row 1: tile rows 27-29 (floor row 30) -> D4_slag_gantries  [gate: Cling Gauntlets]
- **Gates / route:** One-way drop through the hole x23-28. The D4 door ledge (x1-9 y30) is 17 tiles above the floor: wall-climb the pillar face (x13) with Cling.
- **Enemies:** Chain Sentry x1, Bellows Brute x1. 1 Bellows Brute on the floor, 1 Chain Sentry on the west wall in the climb lane.
- **Pickups / interactables:** ability shrine x1
- **Lighting:** Shrine glow teal (gauntlets); molten light from below (orange #ff7030 floor glow), red lamps.
- **Parallax backdrop:** Tall foundry interior: crucibles, chains and hooks hanging, sunset slits high up.
- **Set pieces / props:** Catwalk, central pillar (crawl gap under it), cling shrine niche, chains.
- **Tile layout** (30 cols x 51 rows):

```text
##############################
#............................#
#............................#
#............................#
#............................#
#............................#
#............................#
#............................#
#............................#
#............................#
D............................#
D............................#
D............................#
#######################......#
#######################......#
#.............##.............#
#.............##.............#
#.............##.............#
#.............##.............#
#.............##.............#
#l............##............l#
#.............##.............#
#.............##.............#
#.............##.............#
#.............##.............#
#.............##.............#
#.............##.............#
D.............##.............#
D.............##.............#
D.............##.............#
##########....##.............#
##########....##.............#
#.............##.............#
#.............##.............#
#.............##.............#
#.............##.............#
#.............##.............#
#.............##.............#
#c............##.............#
#.............##.............#
#.............##.............#
#.............##.............#
#.............##.............#
#.............##.............#
#.............##.............#
#............................#
#....A...................b...#
##############################
##############################
##############################
##############################
```

#### D4_slag_gantries

- **District / cell / size:** D Rustfall Refinery · cell (19,3) · 2x2 cells = 60x34 tiles (960x544 px)
- **Purpose:** traverse: Hook + Cling combo over slag
- **Connections:**
  - E edge, cell row 0: tile rows 10-12 (floor row 13) -> D3_foundry_shaft  [gate: Cling Gauntlets]
  - W edge, cell row 1: tile rows 27-29 (floor row 30) -> D5_matron_vestibule
- **Gates / route:** Gantry G1 -> rings (30,14) (23,15) (16,14) -> W ledge. Slag pool y29 x10-52 is lethal. Escape steps let you climb back from the east floor.
- **Enemies:** Husk x1, Chain Sentry x1. 1 Husk on G1, 1 Chain Sentry hanging from a beam at (26,9) swinging through the ring line.
- **Pickups / interactables:** lore x1
- **Lighting:** Slag pool = big orange emissive band at the bottom (light up from below), red lamps, sunset rim from high windows.
- **Parallax backdrop:** Ref4 gantries: crane rails, ladles, smoke.
- **Set pieces / props:** Gantry with chains, ladles, beam with sentry, foreman log (?) on G1.
- **Tile layout** (60 cols x 34 rows):

```text
############################################################
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
#.......................#####..............................#
#.........................c................................#
#..........................................................D
#..........................................................D
#..........................................................D
#...................................................########
#...............H.............H.....................########
#......................H......................=====........#
#..........................................................#
#..........................................................#
#...........................................======.........#
#..........................................................#
#l........................................................l#
#.......................................?..e...............#
#...................................##########.............#
#..........................................................#
#...............................................=====......#
#..........................................................#
#..........................................................#
D....................................................=====.#
D..........................................................#
D.........^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^......#
############################################################
############################################################
############################################################
############################################################
```

#### D5_matron_vestibule

- **District / cell / size:** D Rustfall Refinery · cell (18,4) · 1x1 cells = 30x17 tiles (480x272 px)
- **Purpose:** save (boss Wayflame for the Foundry Matron)
- **Connections:**
  - W edge, cell row 0: tile rows 10-12 (floor row 13) -> D6_foundry_matron
  - E edge, cell row 0: tile rows 10-12 (floor row 13) -> D4_slag_gantries
- **Gates / route:** none
- **Enemies:** none. none
- **Pickups / interactables:** Wayflame x1
- **Lighting:** Wayflame S + 2 red lamps; furnace glow pulsing through the W door.
- **Parallax backdrop:** Furnace bay wall.
- **Set pieces / props:** Wayflame altar, slag buckets.
- **Tile layout** (30 cols x 17 rows):

```text
##############################
##############################
#............................#
#............................#
#............................#
#............................#
#l..........................l#
#............................#
#............................#
#............................#
D............................D
D............................D
D..............S.............D
##############################
##############################
##############################
##############################
```

#### D6_foundry_matron

- **District / cell / size:** D Rustfall Refinery · cell (16,3) · 2x2 cells = 60x34 tiles (960x544 px)
- **Purpose:** boss: Foundry Matron -> Flare shrine; floor gate opens to D7
- **Connections:**
  - S edge, cell col 0: tile cols 12-15 opening -> D7_sluice_stairs  [gate: opens when the Foundry Matron dies]
  - E edge, cell row 1: tile rows 27-29 (floor row 30) -> D5_matron_vestibule
- **G gate tags:** boss (12 tiles)
- **Gates / route:** Arena locks on B (x54). After victory: Flare shrine A at x30; floor gate G x12-15 y30-32 retracts (D7 drop).
- **Enemies:** none. Foundry Matron (~10x8 tiles). Tiered one-way platforms, 3 hook rings, cling walls = 3 vertical layers.
- **Pickups / interactables:** ability shrine x1, boss trigger x1
- **Lighting:** Belly furnace door = big warm light that moves; slag pours are emissive; 2 red lamps. Ambient 0.35.
- **Parallax backdrop:** boss-foundry-matron.png backdrop: furnace stacks, crane rails, sunset through a broken roof.
- **Set pieces / props:** Slag channels, crane rails, floor gate (round sluice hatch).
- **Tile layout** (60 cols x 34 rows):

```text
############################################################
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
#.............................H............................#
#..........................................................#
#l........................................................l#
#..........................................................#
#...............H...........................H..............#
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
#................==========================................#
#..........................................................#
#..........................................................#
#.......=========.........................=========........#
#..........................................................#
#..........................................................#
#................==========================................#
#..........................................................#
#..........................................................#
#.....=========.............................=========......D
#..........................................................D
#.............................A.......................B....D
############GGGG############################################
############GGGG############################################
############GGGG############################################
############DDDD############################################
```

#### D7_sluice_stairs

- **District / cell / size:** D Rustfall Refinery · cell (16,5) · 1x2 cells = 30x34 tiles (480x544 px)
- **Purpose:** traverse + shortcut (lever opens A6 east gate); Flare veil into the Drowned Works
- **Connections:**
  - N edge, cell col 0: tile cols 12-15 opening -> D6_foundry_matron  [gate: opens when the Foundry Matron dies]
  - S edge, cell col 0: tile cols 12-15 opening -> E1_sluice_caisson  [gate: Flare (fog veil)]
  - W edge, cell row 0: tile rows 10-12 (floor row 13) -> A6_warden_arena  [gate: one-way shortcut (lever on the far side)]
- **Gates / route:** Arrive by drop from D6. Lever ! (x4) opens the A6 gate (one-way shortcut back to the hub). Bottom stairwell veil F x12-15 y30-31 (Flare) drops to E1.
- **Enemies:** Husk x1, Lampmoth x1. 1 Husk, 1 Lampmoth.
- **Pickups / interactables:** shortcut lever x1
- **Lighting:** Red lamps; sunset light through sluice grates on the east wall (slanted bars of #ffb08a).
- **Parallax backdrop:** Sluice gates and water stairs; distant Causeway fog visible through the W door.
- **Set pieces / props:** Stepped stone sluice, lever, sluice gate wheels, fog veil over the drain.
- **Tile layout** (30 cols x 34 rows):

```text
############DDDD##############
#............................#
#............................#
#............................#
#............................#
#............................#
#.........========...........#
#............................#
#...........................l#
#............................#
D............................#
D............................#
D...!........................#
###########..................#
###########..................#
#............................#
#.......................e....#
#..................###########
#l.................###########
#............................#
#.............m..............#
#............................#
##########...................#
##########...................#
#............................#
#............................#
#...................##########
#............................#
#............................#
#............................#
############FFFF##############
############FFFF##############
############....##############
############DDDD##############
```

### District E Drowned Works

District lighting default: ambient top `#3fa89a`, bottom `#020c10`, strength 0.2; fog #0a2e36 silt haze, dense at the bottom; key/rim: light from ABOVE only: animated caustic bands #7fe8d0, slanted shafts, biolum specks #9ffff0.

#### E1_sluice_caisson

- **District / cell / size:** E Drowned Works · cell (14,7) · 3x1 cells = 90x17 tiles (1440x272 px)
- **Purpose:** traverse (first Drowned Works room)
- **Connections:**
  - N edge, cell col 2: tile cols 72-75 opening -> D7_sluice_stairs  [gate: Flare (fog veil)]
  - W edge, cell row 0: tile rows 10-12 (floor row 13) -> E2_gear_cathedral
- **Gates / route:** Shaft x72-75 up to D7 needs Cling. Pool x30-35 = 6-tile dash gap.
- **Enemies:** Fog Wraith x1, Drowned x2. 2 Drowned, 1 Fog Wraith.
- **Pickups / interactables:** none
- **Lighting:** Caustic shaft from the D7 drain (top right) is the key light; biolum specks; Flare suggested.
- **Parallax backdrop:** district-E-drowned.png: caisson walls, sunken gears, chains, weeds.
- **Set pieces / props:** Water pools (deadly), rusted caisson ribs, gear fragments.
- **Tile layout** (90 cols x 17 rows):

```text
########################################################################DDDD##############
#......................................................................#....#............#
#......................................................................#....#............#
#......................................................................#....#............#
#......................................................................#....#............#
#......................................................................#....#............#
#......................................................................#....#............#
#......................................................................#....#............#
#.........................................w............................#....#............#
#......................................................................#....#............#
D........................................................................................#
D........................................................................................#
D...................d.......................................d............................#
##############################~~~~~~##############~~~~####################################
##############################~~~~~~##############~~~~####################################
##############################~~~~~~##############~~~~####################################
##############################~~~~~~##############~~~~####################################
```

#### E2_gear_cathedral

- **District / cell / size:** E Drowned Works · cell (10,7) · 4x1 cells = 120x17 tiles (1920x272 px)
- **Purpose:** vista + combat (release beat; screenshot room for E)
- **Connections:**
  - W edge, cell row 0: tile rows 10-12 (floor row 13) -> E3_caustic_rest
  - E edge, cell row 0: tile rows 10-12 (floor row 13) -> E1_sluice_caisson
- **Gates / route:** Channel x56-61 = dash gap. Gear hub lore (x36-42 y4) via gear-tooth platforms.
- **Enemies:** Fog Wraith x2, Drowned x3. 3 Drowned, 2 Fog Wraiths.
- **Pickups / interactables:** lore x1
- **Lighting:** Big slanted caustic shafts from a rippling ceiling, gears silhouetted; hub lore glows.
- **Parallax backdrop:** district-E-drowned.png at full scale: giant sunken gears (L3/L4), columns with weeds, caustic rays, particles.
- **Set pieces / props:** Gear-tooth one-way platforms, snapped hanging column, two channels.
- **Tile layout** (120 cols x 17 rows):

```text
########################################################################################################################
#.....................................................................###..............................................#
#.....................................................................###..............................................#
#......................................?..............................###..............................................#
#...................................#######...........................###..............................................#
#...................................#######...........................###..............................................#
#.....................................................................###..............................................#
#...........................=======...................................###..............................................#
#.....................................................................###..............................................#
#.................................................................w.............w......................................#
D...................=======............................................................................................D
D......................................................................................................................D
D.............d.................................d...................................................d..................D
########################################################~~~~~~########################~~~~##############################
########################################################~~~~~~########################~~~~##############################
########################################################~~~~~~########################~~~~##############################
########################################################~~~~~~########################~~~~##############################
```

#### E3_caustic_rest

- **District / cell / size:** E Drowned Works · cell (9,6) · 1x2 cells = 30x34 tiles (480x544 px)
- **Purpose:** save (E Wayflame) + vertical link to the hub (A3)
- **Connections:**
  - N edge, cell col 0: tile cols 12-15 opening -> A3_spire_footing  [gate: Flare (fog veil)]
  - W edge, cell row 1: tile rows 27-29 (floor row 30) -> E4_drowned_aqueduct
  - E edge, cell row 1: tile rows 27-29 (floor row 30) -> E2_gear_cathedral
- **Gates / route:** Shaft x12-15 up to A3 needs Cling (and the A3 floor veil burned).
- **Enemies:** none. none
- **Pickups / interactables:** Wayflame x1
- **Lighting:** Wayflame S (warmest thing in E), caustic light from the shaft above.
- **Parallax backdrop:** Cistern walls with weeds, surface shimmer at the top.
- **Set pieces / props:** Planks on iron brackets (one-way), Wayflame on a dry plinth.
- **Tile layout** (30 cols x 34 rows):

```text
############DDDD##############
#..........#....#............#
#..........#....#............#
#..........#....#............#
#..........#....#............#
#..........#....#............#
#..........#....#............#
#..........#....#............#
#..........#....#............#
#..........#....#............#
#..........#....#............#
#..........#....#............#
#..........#....#............#
#............................#
#............................#
#...........====.............#
#............................#
#............................#
#.......=========............#
#............................#
#............................#
#................=======.....#
#............................#
#............................#
#.......=========............#
#............................#
#............................#
D.................=======....D
D............................D
D.....................S......D
##############################
##############################
##############################
##############################
```

#### E4_drowned_aqueduct

- **District / cell / size:** E Drowned Works · cell (6,7) · 3x1 cells = 90x17 tiles (1440x272 px)
- **Purpose:** traverse / combat; Updraft secret above
- **Connections:**
  - N edge, cell col 2: tile cols 66-69 opening -> E5_pump_hall  [gate: Updraft (+Flare/Cling for the Spire)]
  - W edge, cell row 0: tile rows 10-12 (floor row 13) -> B3_ossuary_halls
  - E edge, cell row 0: tile rows 10-12 (floor row 13) -> E3_caustic_rest
- **Gates / route:** Updraft from the arch crown (y7) to the perch (y2), then hatch into E5.
- **Enemies:** Fog Wraith x1, Drowned x3. 3 Drowned, 1 Fog Wraith.
- **Pickups / interactables:** none
- **Lighting:** Caustic bands across the aqueduct arch; biolum in the pools.
- **Parallax backdrop:** Submerged aqueduct arches receding west toward the Undervault (green tint creeping in near the W door).
- **Set pieces / props:** Aqueduct arch crown (solid), stair landing, pools.
- **Tile layout** (90 cols x 17 rows):

```text
##################################################################DDDD####################
#........................................................................................#
#.................................................................====...................#
#........................................................................................#
#........................................................................................#
#........................................................................................#
#........................................................................................#
#.............................w.........................####################.............#
#.......................................................####################.............#
#........................................................................................#
D.................................................=====..................................D
D........................................................................................D
D...........d.................................d.................................d........D
####################~~~~############~~~~##################################################
####################~~~~############~~~~##################################################
####################~~~~############~~~~##################################################
####################~~~~############~~~~##################################################
```

#### E5_pump_hall

- **District / cell / size:** E Drowned Works · cell (8,6) · 1x1 cells = 30x17 tiles (480x272 px)
- **Purpose:** secret (Ember Heart shard)
- **Connections:**
  - S edge, cell col 0: tile cols 6-9 hatch (one-way platform) -> E4_drowned_aqueduct  [gate: Updraft (+Flare/Cling for the Spire)]
- **Gates / route:** Updraft (via E4).
- **Enemies:** none. none
- **Pickups / interactables:** Ember Heart shard x1
- **Lighting:** Dim; pump gauge glows #9ffff0; shard glow.
- **Parallax backdrop:** Pump machinery hall, pipes.
- **Set pieces / props:** Pump block, gauges, valves.
- **Tile layout** (30 cols x 17 rows):

```text
##############################
##############################
#............................#
#............................#
#............................#
#............................#
#............................#
#............................#
#............................#
#............................#
#............................#
#.............#####..........#
#.............#####..........#
#.............#####..........#
#.............#####..........#
#.............#####.....*....#
######====####################
```

### District F Spire / Heartlamp

District lighting default: ambient top `#ed7672`, bottom `#2f6a5a`, strength 0.4; fog sea of teal cloud #8fd6b8 -> #bfeed8 below the bridges; key/rim: sunset rim #ffb08a from behind the Heartlamp; verdigris highlights #8fd6b8 on copper.

#### F1_spire_lift

- **District / cell / size:** F Spire / Heartlamp · cell (10,1) · 1x3 cells = 30x51 tiles (480x816 px)
- **Purpose:** traverse: ability exam (Cling + Hook + Updraft) inside the Spire
- **Connections:**
  - N edge, cell col 0: tile cols 12-15 opening -> F2_buttress_bridge
  - S edge, cell col 0: tile cols 12-15 opening -> A3_spire_footing  [gate: Updraft (+Flare/Cling for the Spire)]
- **Gates / route:** Enter from A3 (Updraft + Flare). Wall-climb west wall -> west ledge -> ring (11,12) -> east ledge (ring (22,10) is a swing line to the crown-shaft side) -> Updraft into the crown shaft -> Cling up into F2.
- **Enemies:** Lampmoth x1, Chain Sentry x1, Fog Wraith x2. 1 Chain Sentry (east wall), 2 Fog Wraiths, 1 Lampmoth.
- **Pickups / interactables:** none
- **Lighting:** Verdigris copper interior; narrow sunset slits brighten toward the top (vertical gradient fog-teal -> sunset); 2 lamps.
- **Parallax backdrop:** Hollow tower interior: spiral ribs, broken lift cage and chains hanging the full height.
- **Set pieces / props:** Broken lift cage, chains, copper ribs, ledges.
- **Tile layout** (30 cols x 51 rows):

```text
############DDDD##############
#..........#....#............#
#..........#....#............#
#..........#....#............#
#..........#....#............#
#..........#....#............#
#..........#....#.......m....#
#..........#....#............#
#..........#....#............#
#............................#
#l....................H......#
#............................#
#..........H.................#
#............................#
#............#################
#............................#
#............................#
#............................#
#............................#
#............................#
#...#######..................#
#............................#
#............................#
#............................#
#...................w........#
#............................#
#............................#
#............................#
#...........................c#
#............................#
#.......w....................#
#............................#
#............................#
#............................#
#............................#
#...................##########
#............................#
#............................#
#............................#
#............................#
############....##############
#..........#....#............#
#..........#....#............#
#..........#....#............#
#..........#....#...........l#
#..........#....#............#
#..........#....#............#
#..........#....#............#
#..........#....#............#
#..........#....#............#
############DDDD##############
```

#### F2_buttress_bridge

- **District / cell / size:** F Spire / Heartlamp · cell (8,0) · 3x1 cells = 90x17 tiles (1440x272 px)
- **Purpose:** vista + traverse (finale approach)
- **Connections:**
  - S edge, cell col 2: tile cols 72-75 opening -> F1_spire_lift
  - W edge, cell row 0: tile rows 10-12 (floor row 13) -> F3_crown_rest
- **Gates / route:** Dash gap x50-55, hook ring (25,6) over the x20-30 break, side-spire shard (84-88 y3) via ring (80,4) + Updraft.
- **Enemies:** Lampmoth x3, Fog Wraith x1. 3 Lampmoths, 1 Fog Wraith.
- **Pickups / interactables:** Ember Heart shard x1
- **Lighting:** Full sunset backlight; Heartlamp slit (red-orange) in the backdrop is the focal light; 3 verdigris lamp posts.
- **Parallax backdrop:** district-F-spire.png: bridge above a sea of teal cloud, rusted spires, the Heartlamp sphere-cage tower right-of-centre (L3).
- **Set pieces / props:** Buttressed bridge deck, broken spans, spire top (floating, 1 thick), cloud sea.
- **Tile layout** (90 cols x 17 rows):

```text
#........................................................................................#
#........................................................................................#
#.....................................................................................*..#
#...................................................................................######
#...............................................................................H........#
#........................................................................................#
#........................H..................................m............................#
#........................................................................................#
#..................................m.....................................................#
#.........w..................................m...........................................#
D........................................................................................#
D........................................................................................#
D....L..................................L.........................L......................#
####################...........###################......################....##############
####################...........###################......################....##############
#......................................................................#....#............#
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^#DDDD#^^^^^^^^^^^^^
```

#### F3_crown_rest

- **District / cell / size:** F Spire / Heartlamp · cell (7,0) · 1x1 cells = 30x17 tiles (480x272 px)
- **Purpose:** save (Keeper boss Wayflame) + confession lore
- **Connections:**
  - W edge, cell row 0: tile rows 10-12 (floor row 13) -> F4_keeper_arena
  - E edge, cell row 0: tile rows 10-12 (floor row 13) -> F2_buttress_bridge
- **Gates / route:** none
- **Enemies:** none. none
- **Pickups / interactables:** Wayflame x1, lore x1
- **Lighting:** Wayflame S + 2 lamp posts; sunset through the W door.
- **Parallax backdrop:** Crown gallery, Heartlamp looming through the arches.
- **Set pieces / props:** Wayflame altar, the Keeper confession (?) on a lectern.
- **Tile layout** (30 cols x 17 rows):

```text
##############################
##############################
#............................#
#............................#
#............................#
#............................#
#............................#
#............................#
#............................#
#............................#
D............................D
D............................D
D...L...?......S.........L...D
##############################
##############################
##############################
##############################
```

#### F4_keeper_arena

- **District / cell / size:** F Spire / Heartlamp · cell (5,0) · 2x2 cells = 60x34 tiles (960x544 px)
- **Purpose:** final boss: The Keeper (then the Heartlamp ignites)
- **Connections:**
  - E edge, cell row 0: tile rows 10-12 (floor row 13) -> F3_crown_rest
- **Gates / route:** Drop from the entry balcony (x48-58 y13). Arena locks on B (x40). Climb-back route: tiers -> perch (44-47 y16) -> balcony.
- **Enemies:** none. The Keeper (~2x Wren) with the looming projection (boss-keeper.png) behind; floating lanterns.
- **Pickups / interactables:** boss trigger x1
- **Lighting:** Heartlamp cold iron #20232b behind with a single slit; phase 2 merges; on victory the room ignites full warm (#ffd070/#fff4c0). 2 lamps.
- **Parallax backdrop:** Heartlamp chamber: giant sphere-cage occupies L3 centre, sunset beyond.
- **Set pieces / props:** Tiered one-way platforms, hook rings, floating lantern corona.
- **Tile layout** (60 cols x 34 rows):

```text
############################################################
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
#..........................................................#
#.............................H............................#
#..........................................................#
#...........H..............................................D
#..........................................................D
#l.........................................................D
#...............................................############
#...............................................############
#..........................................................#
#...........................................====...........#
#..........................................................#
#................==========================................#
#..........................................................#
#..........................................................#
#.....=========..............................=========.....#
#..........................................................#
#..........................................................#
#................==========================...............l#
#..........................................................#
#..........................................................#
#.....=========..............................=========.....#
#..........................................................#
#.......................................B..................#
############################################################
############################################################
############################################################
############################################################
```

## 4. Pacing

| district | rooms | cells | first-visit time | boss / test | teaches -> tests |
|---|---|---|---|---|---|
| A Causeway | A1-A6 | 13 | 15-20 min | Causeway Warden | jump timing, 3-hit combo, reading eye-lamp telegraphs -> Warden tests spacing and the jump over the hammer shockwave on flat ground (2 perches only). Reward: Dash. |
| C Lantern District | C1-C6 | 12 | 25-30 min | C5 ring bridge (no boss) | dash-jumps on roofs (C1, C2, C4) -> Hook taught in C4 with one ring, mastered in C5 (6-ring chain, moths homing on the lantern as the twist). |
| D Rustfall Refinery | D1-D7 | 19 | 35-40 min | Foundry Matron | heavy enemies (Brutes: bait the slam, punish), Cling in the D3 shaft, hook+cling over slag in D4 -> Matron tests all three on 3 vertical layers while slag denies the floor. Reward: Flare. |
| E Drowned Works | E1-E5 | 13 | 15-20 min | none (loop + vista) | Flare as a light (dark rooms, wraiths solid only in light), long dash gaps over water -> release beat in the E2 gear cathedral before the Choir. |
| B Undervault | B1-B6 | 12 | 20-25 min | Choir Engine | darkness + wraiths + verticality (B2) -> Choir tests reading audio/light telegraphs (sound rings) while climbing tiers and hooking; arena forces use of every ability so far. Reward: Updraft. |
| F Spire | F1-F4 | 11 | 20-25 min | The Keeper | F1 is the ability exam (cling -> hook -> updraft chain), F2 the vista lap -> Keeper: 3 phases, 80-100 hits, uses every movement tool; phase 2 = Heartlamp merge. |

- Total first playthrough ~2.5-3 h (80 cells x ~2 min + backtracking + bosses), matching research §1.3.
- Rhythm: tension/release alternates A4 (combat) -> C2 (vista) -> C5 (test) -> D1 (vista/save) -> D2 (combat) -> D3/D4 (traversal) -> boss -> E2 (vista) -> B3 (dark combat) -> boss -> F2 (vista) -> final boss.
- A new mechanic every 15-25 min: Dash ~20 min, Hook ~45 min, Cling ~75 min, Flare ~100 min, Updraft ~140 min, finale ~150 min.
- Wayflame spacing on the critical path: A2 -> A5 (3 rooms) -> C3 (3) -> D1 (3) -> D5 (4) -> E3 (5) -> B4 (4) -> F3 (3 from A3). Every boss door is 1 room from a Wayflame.
- Rewards: a shard or lore every 2-3 cells explored on average (18 pickups / 80 cells, concentrated in optional rooms so optional rooms are never empty).

## 5. Boss arenas summary

| boss | room | arena | lock | vertical layers | reward |
|---|---|---|---|---|---|
| Causeway Warden | A6 | 60x17, flat floor, 2 perches y10 | B at x20 locks W door; E is the shortcut gate | 2 | Ember Dash shrine x52 |
| Choir Engine | B5 | 60x34, boss = west wall, tiers y27/24/21/18/15, rings | B at x52 locks E door | 5 + rings | Updraft shrine x10 |
| Foundry Matron | D6 | 60x34, tiers y27/24/21/18, 3 rings, cling walls | B at x54 locks E door; floor gate opens on death | 4 + rings | Flare shrine x30 |
| The Keeper | F4 | 60x34, drop-in balcony, tiers, 2 rings | B at x40 | 4 + rings | ending |

## 6. Notes for builders and known concerns

- Engine legend conflict (`B` solid, `H` ladder in `DEFAULT_LEGEND`) — see section 0.
- Room transitions must happen only through `D`/hatch tiles. Rooms with open sky (A1, C2, C5, D1, F2 top edges) let the player jump above the room top; the camera clamps, nothing is reachable up there (checked: no standable tile within 4 rows of an open top except the C2 chimney, which is capped by the C6 door).
- Hatches (`=` on a bottom edge row: B1, C1, C2, D1, E5) need the one-way logic to work on the last row of a room and the transition to keep the player standing on it.
- Hook rings assume the research numbers (120 px range, 128 px rope). If the engine ships a shorter rope, C5/D4/F1 spacing (7 tiles ring-to-ring) is the first thing to break: keep ring spacing <= rope length.
- Dash gaps assume 64 px dash + exit speed; the checker uses a conservative +2 tiles. If dash distance drops below 56 px, A4 L1->M (6) and C2 R1->R2 (6) must shrink to 5.
- Generated keyframes draw Wren ~2x too large: room heights here (12-15 tiles of air in most rooms) are sized for the 24-px Wren so spaces feel colossal.
- Deep water is a hazard everywhere (no swimming in v1); if swimming is added later, E rooms are the place, and pools must get exits.
- Bosses fill rooms of 2x1 (Warden) and 2x2 (others): boss sprites/attacks must respect these bounds.

## 7. How this was verified

Layouts were produced by a generator and validated by a checker (kept out of the repo; rerun on request): (1) every row length = 30*w, row count = 17*h; (2) no room overlaps; every door run on an edge faces a door/hatch run of the neighbouring room at the same global tiles, and no other open tile touches another room; (3) ground entities stand on `#`/`=` with headroom, `c`/`l` touch a solid face; (4) a breadth-first flood over Wren positions per ability stage using the movement rules in section 0: walks, falls (first support only, hazards kill), jumps with an explicit up-across-down clearance box (headroom must be clear for the rise needed by the gap), one-way drop-through, wall climb (2 solid tiles beside the body), hook attach/hop/release, Updraft as 5-tile rise; gates/veils solid until their stage; lever shortcuts treated as closed; (5) a reverse flood from every Wayflame/shrine/spawn to find softlocks (none at any stage).

