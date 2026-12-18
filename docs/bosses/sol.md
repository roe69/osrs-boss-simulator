# Sol Heredit (Fortis Colosseum wave 12), measured

Scope: everything an implementer needs to run the Sol Heredit encounter so it times, looks and reads like the
game. Notation: `T` = the server tick of the attack seq on Sol. `+n` = n ticks later. "Centre" = Sol's SW
tile + (2,2). `cheb` = Chebyshev distance. Tile sets are the mapanim tiles the server sends (the hit tiles).
Tags: [REC] measured from the replay index and the local transcripts,
[WIKI page oldid], [CACHE] from docs/skeletal.md (OpenRS2 cache 2746, rev 241), UNVERIFIED = not measured.

## 0. Evidence base and its limits

15 recordings hold npc 12821, 20 fights (Sol lands 20 times), 16 kills:

| file (rq name) | world | rev | fights | notes |
|---|---|---|---|---|
| bosses_OSRS-Colosseum | **official** | 239 | 1 (kill, t2471-2762) | the only official fight; the player is never hit by an AoE |
| recording 1195, 1196, 1197 | Leagues VI | 237 | 1, 2 (both deaths), 2 (one death, one 1600-tick phase-1 fight) | 1196/1197 hold most laser and triple damage samples |
| recording 4140, 4141 | Leagues VI | 238 | 1, 1 (4141 = 740-tick fight, most grapples) | |
| recording 1229, 1239, 1247, 4119, 4132, 4134, 4135, 4143 | Leagues VI | 237/238 | 1-3 each | |
| recording 3285 | Grid Master | 234 | 1 | |

- Event worlds keep boss timing but boost the player: every tick offset, id, tile
  pattern and fixed damage below agrees between the official fight and the Leagues ones; the official file
  alone cannot confirm the AoE damage rule (no hits taken), only its negative cases (32 attacks, 0 hits).
- Leagues relics show as extra splats on the player: type 18 (`leagues_6_fire_shield`, a blocked hit = it
  counts as a hit) and type 6 heals. Spotanim 1542 on Sol after player hits is the player's amulet of blood
  fury / Leagues life-steal, not a Sol mechanic.
- Totals [REC]: spear 367, shield 255, grapple 26, triple 56 (36 short + 20 long), death 16, land 20.
- Recorded modifiers (colosseum_modifier_*_stacks_client varbits 4588, 9790-9799, 10681 at the Sol spawn):
  official = Mantimayhem II, Blasphemy III, Doom I, Relentless III, Bees; Leagues fights cover Myopia I-III,
  Solarflare I-III, Reentry I-III, Volatility I-III, Relentless I, Totemic (5 files).

## 1. NPC forms and definitions

| id | name | role | size | seqs | notes |
|---|---|---|---|---|---|
| 12827 `colosseum_boss_seated` | Sol Heredit | on the throne above the north gate, waves 1-11 | 5 | sit 10875, jump 10876 | at (1823,3123), replaced by loc 52514 `throne_civitas_colosseum01_big01` when he jumps |
| 12821 `colosseum_sol_p1` | Sol Heredit | the fight (one form for all phases; no xform) | 5 | stand 10874, walk 10878 | models 52580, 52582, 52578, 52585 (8-v helper box), scale 300/300, amb 25 con 20, skeleton 2245 [CACHE] |
| 12832 `colosseum_sol_gib` | - | Volatility death gib | - | 10836 | added on Sol's despawn tick (7 of 7) |
| 12824 `colosseum_beam_crystal` | - | light-beam crystal (lasers) | 1 | spawn 10798, idle 10799, charge 10801, attack 10802, despawn 10800 | section 7 |
| 12826 `colosseum_solar_flare` | - | Solarflare modifier orb | 1 | - | section 9 |
| 12825 `colosseum_healing_totem` | - | Totemic modifier | 1 | attack 10828 | section 9 |
| 12823 `colosseum_modifier_bees` | - | Bees! modifier | 2 | spawn 10821, attack 10823, despawn 10824 | section 9 |

Stats [WIKI Sol Heredit 15379686]: combat 1563; HP **1500**, attack 350, strength 400, defence 200, magic 300,
ranged 350; attack bonus +250, strength +5, ranged +150, ranged str +5; defence stab +65, slash +5, crush +30,
magic +750, ranged +825 (all three); immune to poison, venom, thralls and freeze; not immune to stat drains.
HP checked [REC]: hpbar_hud varbits 6099/6100 = 1500/1500 when he lands (20 of 20); `hpbar_hud_boss` 12401 = 1.

## 2. Arena [REC]

- Region **7216** (x 1792..1855, y 3072..3135), plane 0, an instance; recordings print template coordinates.
- Wave 12 shrinks the floor to the space between the four pillars: 48 `shield_combatant_1..6` locs (50753-50758,
  shape 10) are added on Sol's spawn tick on x 1817 and 1832 (y 3101..3112) and y 3099 and 3114 (x 1819..1830),
  with Gladiator npcs (12834-12842) behind them.
- **Walkable = the 14x14 square x 1818..1831, y 3100..3113 minus its 4 corner tiles = 192 tiles.** Proof: the
  union of every Sol hit tile in all 20 fights is exactly these 192 tiles, and all 186 tiles the players stood on
  are inside it.

```
       1818        1831
3113   .############.        # walkable    . blocked corner
3112   ##############
 ...   ##############        (rows 3101..3112 all 14 wide)
3101   ##############
3100   .############.
```

- Player start: teleported to **(1825,3103)** at jump+5 (20 of 20; the tele packet says level 2, pos rows say 0).
- Sol lands with SW tile **(1823,3108)** (20 of 20; footprint 1823..1827 x 3108..3112), facing (1825,3106).
  His SW tile stays within x 1818..1827, y 3100..3109.

## 3. Spawn, idle and movement [REC]

- Jump: 12827 plays 10876 at `J`; npc 12827 removed at J+4; Sol 12821 added at **J+6** with seq 10877
  `arena_land` and spotanim 2666 `npc_colossi_colossi_01_land` (delay 15); synth 3825 on that tick (official).
- `Let's start by testing your footwork.` at land+3 (20 of 20). First attack (always Spear 1) at **say+2**
  (14 of 20) or later when the player is not adjacent (4-7).
- Movement: Sol chases with walk (1 tile, 476 steps) or run (2 tiles, 216 steps). Earliest step after an attack:
  shield `T+4` (153 of 239 first steps), grapple `T+5`, spear `T+6` (188 of 270), after landing `+6`. He moves
  during the triple attack (first step from T+0). After a phase line his first step is at **S+5** (53 of 57
  lines followed by a step within 8 ticks, the rest at S+6/S+7; none sooner). The step rule (when he runs) is UNVERIFIED; use the engine chase
  with a 5x5 footprint and allow 2 steps per tick.
- Wiki: an AoE needs the player adjacent at the start of the tick; walking away delays it. Recorded gaps
  longer than the cooldown (section 5.1) match this; the exact adjacency test is UNVERIFIED.

## 4. Regular attacks: spear and shield

### 4.1 Ids and timing [REC]

| attack | seq on Sol (skeletal) | hit tiles | hit splat |
|---|---|---|---|
| Spear (trident stab) | 10883 `melee_attack_telegraph` | mapanims at `T+3` | on the player at `T+3` |
| Shield slam | 10885 `shieldslam_telegraph` | mapanims at `T+3` | on the player at `T+3` |

- Every hit tile gets one mapanim of 2669 / 2670 / 2671 (`spotanim_colossi_finalboss_01..03_melee`, picked at
  random per tile: 18307 / 18233 / 18394), height 0, **delay = 2 x cheb(tile, centre) client cycles** (centre 0,
  ring 1 = 2 ... ring 10 = 20; every one of 36,000+ mapanims).
- **Decided by the player's tile at the end of `T+2`** (i.e. before the player's own move on `T+3`): standing on a
  hit tile then -> damage, else none, **607 of 613** AoEs (344 hit, 231 + 32 official not hit; the 6 others are
  same-tick splats from bees/sand/flares). Tile at T+3: only 408 of 613. The attack direction (spear) is decided
  by the same tile (section 4.2; 322 of 335).
- Damage: typeless, not reduced by prayer, 1..44 (+ Relentless +1/+3/+6). Recorded spear 1..45 (n 197),
  shield 3..44 (n 145) [WIKI max 44]. Two 67/68 splats coincide with another source on the same tick.
- Sounds: Sol's attack sounds are frame sounds inside the skeletal seqs (skeletal.md "S" flag) - no packet
  sound is tied to them; the wiki notes they are area sounds.

### 4.2 Tile patterns [REC, all four confirmed by the shapes below]

Direction = the side of Sol's footprint the player is on at `T+2`: N/E/S/W when the player is level with the
footprint on one axis, a diagonal (NE/SE/SW/NW) when beyond both. Player under Sol: only the 25 footprint
tiles (26 spears). All patterns include the **whole 5x5 footprint** and are clipped to the walkable arena.
Diagrams point north (`S` = footprint, `x` = hit, `.` = safe); lines run to the arena edge.

```
Spear 1 (straight)    Spear 2 (straight)    Spear 1 (diagonal NE)    Spear 2 (diagonal NE)
   .x.x.                 x.x.x                  ......x.                ....x..x
   .x.x.                 x.x.x                  .....x.x                ...x..x.
   .x.x.  ...            x.x.x  ...             ....x.x.                ..x..x..
   xxxxx                 xxxxx                  SSSSSx..                SSSSS..x
   SSSSS                 SSSSS                  SSSSS...                SSSSS.x.
   SSSSS (x5 rows)       SSSSS (x5 rows)        SSSSS... (x5 rows)      SSSSSx.. (x5 rows)
```

- Spear 1 straight: footprint + the whole front row (5) + lines in columns centre-1 and centre+1. Safe: straight
  back from the centre column or a corner column (wiki "step back from his centre or corner tiles").
- Spear 2 straight: footprint + front row + lines in columns centre-2, centre, centre+2 (safe: the off-centre
  columns, wiki).
- Line length: to the arena edge in 494 of 534 lines; 40 lines stopped 2-3 tiles short with more room (cause
  UNVERIFIED). Diagonal lines: 3 tiles each in every sample (clipped at walls).
- Spear 1 diagonal: two diagonal lines starting on the two tiles beside the corner, relative to centre
  (3,2),(4,3),(5,4) and (2,3),(3,4),(4,5); the corner diagonal (3,3),(4,4) is safe. Spear 2 diagonal: the corner
  diagonal (3,3),(4,4),(5,5) plus (3,0),(4,1),(5,2) and (0,3),(1,4),(2,5).
- Shield 1: hit cheb <= 3 from centre (7x7: footprint + ring 1 out), **safe ring cheb 4** (the 9x9 edge), hit
  cheb >= 5 to the arena edge (mapanims reach cheb 10). Safe = 1 tile back from melee range.
- Shield 2: hit cheb <= 4, **safe ring cheb 5**, hit cheb >= 6. Safe = 2 tiles back.
- Counts seen: spear 25-51 tiles, shield 152-170.

### 4.3 Which pattern [REC 587 of 589 regular attacks]

- A spear right after a spear uses the other spear pattern (1 -> 2 -> 1); same for shields. A spear after a shield
  (or a shield after a spear) uses pattern 1. After a special (grapple or triple) the next regular attack uses
  pattern 1. A phase transition keeps the memory. The fight opens with Spear 1. [WIKI agrees]
- After a transition the first attack is always a spear (79 of 79) [WIKI agrees].
- Spear vs shield choice: random; consecutive regular attacks spear->spear 177, spear->shield 127,
  shield->spear 129, shield->shield 91 [REC; spear->spear includes the forced spear after transitions].
  No other memory found.

## 5. Cadence

### 5.1 Cooldowns (ticks from the seq to the next action when nothing delays it) [REC]

| after | phases 0-1 (HP >= 1125) | phases 2-5 (HP < 1125) |
|---|---|---|
| Spear | **7** | **6** |
| Shield | **6** | **5** |
| Grapple | - | 7 |
| Triple, short (10887) | 12 | 11 |
| Triple, long (10886) | - | 12 |
| Phase transition | 7 (first spear) | 7 |
| Fight start (say) | 2 | - |

Evidence: transitions (which ignore the player's position) always land exactly on the cooldown: after a spear
7 (19) in phases 0-1 and 6 (20) below 75%, after a shield 6 (18) / 5 (17). Longer gaps are adjacency delays
[WIKI "spear 7, shield 6, 1 tick faster after 75%"].

### 5.2 Phases and transitions [REC 93 transitions]

| phase | HP | say on transition | adds | specials |
|---|---|---|---|---|
| 0 | 1500..1350 | `Let's start by testing your footwork.` (land+3) | - | none |
| 1 | < 1350 (90%) | `Not bad. Let's try something else...` | 6 sand, crystal 1 | short triple |
| 2 | < 1125 (75%) | `Impressive. Let's see how you handle this...` | 6 sand, crystal 2 | short triple, grapple; cooldowns -1 |
| 3 | < 750 (50%) | `You can't win!` | 6 sand, crystal 3 | long triple, grapple |
| 4 | < 375 (25%) | `Ralos guides my hand!` | 6 sand, crystal 4 | long triple, grapple |
| 5 enrage | < 150 (10%) | `LET'S END THIS!` | 6 sand, no crystal; sand every 3 ticks; lasers every 11-19 ticks | long triple, grapple |

- Trigger: HP below the threshold; the transition **replaces Sol's next action** and happens on the tick that
  action was due (cooldown after the last attack), whatever the player's position: crossing -> say 0..8 ticks.
  Several thresholds crossed at once give back-to-back transitions 7 ticks apart (3 cases).
- Transition timeline (say = `S`): `S` say (overhead + chat `Sol Heredit|...`); **S+1** up to 6 mapanims 2698
  `vfx_colosseum_sunfire_lightning_01_beam_01` (delay 30); **S+2** crystal added (phases 1-4); **S+6** loc 50746
  `colosseum_holy_fire` (molten sand) on each beam tile (beam+5, 526 of 526); **S+7** first attack (spear).
- Sand tiles: one on the player's tile (86 of 93 transitions), the rest within cheb 4 of the player (9x9; 558 of
  558 beams). A tile that already has sand gets no beam (counts of 3-5 seen) [WIKI agrees].
- Enrage: from S+7 one beam every 3 ticks (S+7, S+10, S+13 ...) on a free tile in the player's 9x9, sand 5 ticks
  after each beam.
- Death lines (verbatim, overhead + `Sol Heredit|...` npc chat line, the tick after the death seq in 13 of 14):
  `A worthy... opponent...`, `My compliments, champion...`, `Your light shines... brightly...`,
  `Ralos has smiled upon you...`; on the player's death `Pathetic, really...`, `You had me excited for a moment.`,
  `Your lack of coordination is concerning.` (one each recorded).

### 5.3 Special attack schedule [REC 82 specials]

Not fixed: between two specials 3-11 regular attacks (mode 5; >= 4 above 50% HP, >= 3 below) and 29-88 ticks
(phase 1 min 38, phases 2-5 min 29). The first special of a fight comes in phase 1 (5-8 regular attacks after the
start). Below 75% the choice triple vs grapple is about even (phase 2: 11 / 12, phase 3: 13 / 10) with no
alternation. A special can be the 2nd action after a transition (S+13/14). Recount over 14 files: the fight's
first special after 5..17 regular attacks counted from the fight start (17 of 17 >= 5; 4 above 11), 65 later
gaps of 4..10 regulars in phases 1-2 and 3..11 below 50%, no gap under 38 ticks in phase 1 or 29 later.
UNVERIFIED model for the sim: after the minimum count, each regular attack slot has a chance (~1/3) to be a
special, forced after 11 between specials (never for the first one).

## 6. Special attacks

### 6.1 Triple attack (parry) [REC 56]

| seq | when | spotanim on Sol | hits (typeless melee) | damage if unblocked |
|---|---|---|---|---|
| 10887 `tripleattack_shorter` | phases 1-2 (90..50%) | 2668 `tripleattack_01_telegraph_shorter` | `T+3, T+6, T+9` (33 of 36) | **15, 25, 35** (fixed: 33/31/29 samples) |
| 10886 `tripleattack` | phases 3-5 (< 50%) | 2667 `tripleattack_01_telegraph` | `T+3, T+6, T+10` (19 of 20) | **15, 30, 45** (fixed; +1 with Relentless I) |

- Fixed, not rolled 0..max: every damage splat (type 16) on the recorder at T+3/6/9 of 10887 in the replay
  index (event seq joined to hits) is 15 (33 of 33), 25 (31 of 31), 35 (28 of 29, one
  28); of 10886 at T+3/6/10 15 or 16, 30 or 31, 45 or 46 (the +1 is Relentless I), one 13. [WIKI Sol Heredit:
  "The damage from these hits are 15, 25 and 35 respectively".]
- Blocked only by **Protect from Melee switched on in the hit tick** (the click processed on tick H, before the
  hit): 31 of 32 such hits splat 0 (type 12). Not prayed: 128 of 135 hit for the fixed value (the 7 zeros are
  Leagues shields).
- **Eager prayer**: if Protect from Melee is on at tick H-1, Sol switches it off on H-1 with
  `<col=ff3045>Sol Heredit doesn't take kindly to your eager prayer.</col>` (12 cases at +9 of a long triple,
  3 at +2, 3 at +5) and it cannot be turned on again until the hit: `You've been injured and can't use that
  prayer!` on H. So it must be off at H-1 and on at H: the official player clicks it on at H and off at H+1.
- Range: hits wherever the player is (no tile check seen). Sol keeps walking during it.

### 6.2 Grapple [REC 26]

- Seq 10884 `grapple_attack_telegraph` (packet delay 30 = starts 1 tick later visually), varbit 9800
  `colosseum_sol_grapple_pending` 0 -> 1, overhead + chat on `T`:

  | call | slot | wornitems (387) component clicked to defend |
  |---|---|---|
  | `I'LL CRUSH YOUR BODY!` | body | 19 |
  | `I'LL BREAK YOUR BACK!` | cape | 16 |
  | `I'LL TWIST YOUR HANDS OFF!` | gloves | 22 |
  | `I'LL BREAK YOUR LEGS!` | legs | 21 |
  | `I'LL CUT YOUR FEET OFF!` | boots | 23 UNVERIFIED (no defended feet call recorded) |

  (Overhead form `<col=ff0000>I'LL BREAK YOUR <col=ffffff>BACK<col=FF0000>!`; the chat line is a game message
  `Sol Heredit: <col=ff3045>I'LL BREAK YOUR <col=ffffff>BACK<col=FF0000>!`, 26 of 26.)
- Messages verbatim: `<col=229628>You perfectly parry Sol Heredit's grapple!` (9),
  `<col=229628>You successfully defend your Legs from Sol Heredit's grapple!</col>` (1), and
  `<col=ff3045>Sol Heredit grabs hold of your <col=00e6e6>Infernal cape</col> <col=ff3045>and deals massive damage!</col>`
  (16: the worn item's name, or the part name `Feet` on an empty slot).
- Click (op 1 on the slot) processed on T+1..T+3: `You successfully defend your Legs from Sol Heredit's
  grapple!` (1 case at T+3); on **T+4: `You perfectly parry Sol Heredit's grapple!`** (9 of 9 perfect parries
  were at T+4), player seq 4177 `warguild_parry_defend`, varbit 9800 -> 0. The next player attack within 5 ticks
  hits max (official T+6 attack -> type 43 max-hit splats 46/23/11).
- Not defended by T+4: on **T+4** `Sol Heredit grabs hold of your <item> and deals massive damage!`, splat 4..43
  (n 16) [WIKI up to 44], varbit 9800 -> 0. **No item is unequipped** (15 of 16 have no inventory/equipment
  change; the one change is a potion) - the wiki main page's "placing it into the inventory" is wrong.
- Wiki: also used with an empty slot (cannot be defended); used only below 75% (matches: 0 grapples before).

## 7. Light beams (crystal lasers) [REC 156 charges]

- One crystal (npc 12824) per transition in phases 1-4 (max 4), added at S+2 with seq 10798 on an edge tile:
  north row (1819..1821, 3113), south row (1819..1821, 3100), west column (1818, 3101..3103), east column
  (1831, 3101..3103).
- It crawls 1 tile every 2 ticks along its edge row/column, reversing at the end, and stops while it charges.
- All crystals charge on the same tick: seq 10801 + one charge-beam mapanim per tile of **its whole row or
  column across the arena** (13 tiles; the beam is not aimed at the player), ids 2689 / 2690 / 2691 / 2692 by
  the crystal's edge, north / east / south / west (one model, its seq points it; 1195-1197), height 128, delay
  3 x distance from the crystal (3..39 cycles).
- **Fire `+4` after the charge** (129 of 150; 21 at +3): seq 10802, attack-beam mapanims 2693-2696 on the same
  tiles (same edge order, height 128, same delays) + 2697 `crystal_attack_01_impact_01` on the wall tile past the
  last beam tile with that tile's delay, area sound 8230.
- Damage: **65..75** (n 50), typeless, when the player is on the line around the fire tick: on the beam at
  fire-1 and fire 31 hit / 11 not; off the beam at both 93 not / 2 hit. The splat lands at fire+0 (37) or +1
  (13); the exact deciding tick is UNVERIFIED (treat as: on a beam tile at the end of fire-1 -> hit at fire+0).
- Cycle (charge to charge): phases 1-4 30..48 ticks (mode 35-39); enrage 11..19 (mode 12-13)
  [WIKI "every 7 s, 2 ticks to react" in enrage].

## 8. Molten sand [REC]

- Loc 50746 `colosseum_holy_fire` (shape 10, rotation random), permanent for the fight. Loc 50743
  `colosseum_molten_pool_1` is the Reentry / Volatility III pool.
- Standing on it at the end of tick t-1 -> splat 6..8 on t (the three commonest splats there: 25 / 17 / 16
  ticks; larger ones are other sources on the same tick). 837 such ticks had no splat at all, so the damage is
  not every tick (rate or cooldown UNVERIFIED) [WIKI "~6-8 per tick", and Doom stacks].

## 9. Colosseum modifiers that change Sol [WIKI Fortis Colosseum/Strategies 15373280 unless REC]

- Relentless I/II/III: +1/+3/+6 max hit and defence bypass; [REC] triple values 16/31/46 with Relentless I.
- Blasphemy: prayer drained by 20/40/60% of damage taken (lasers then can smite the prayer needed for triples).
- Doom: a stack per damage taken, death at 15/10/5; continues after Sol dies.
- Frailty: base HP -10/20/40%, no overheal.
- Myopia: attack range -2/-4/-6 (matters for halberds).
- Reentry II/III: earlier javelin sand stays in the arena.
- Volatility: Sol explodes one (two) tiles larger than his size on death; III leaves a pool. [REC] 12832 gib +
  mapanim 2724 `vfx_colosseum_finalboss_explosion_01` at death+9 (7 fights).
- Bees! (12823): swarms keep respawning in the arena ([REC] official: first swarm at land+8, (1820,3112)).
- Solarflare (12826): [REC] 4 orbs added at (1823,3105), (1823,3108), (1826,3105), (1826,3108); wiki: they
  orbit fixed 5x5 boxes near the arena corners, moving every 2 ticks. Path UNVERIFIED.
- Totemic (12825): [REC] a totem spawns at Sol's SW - (1,1) when he drops below 750, attacks every 6 ticks
  (seq 10828, projectile 2687) and each projectile heals Sol **+75** 6 ticks later (429: 597 -> 672, 536 -> 611);
  wiki: respawns 2 minutes after being destroyed.
- Quartet: one Fremennik warband member at the start of the fight.

## 10. Death [REC 16]

Death seq 10888 + spotanim 2680 `npc_colossi_finalboss_01_death` on the killing tick; kill count message
`Your Sol Heredit kill count is: <col=ff0000>N</col>.` on the death tick (13 of 13), then a death line on the next (5.2); **npc removed at death+9** (16 of 16); reward loc
50741 `colosseum_reward` at death+7..11. Wiki (24 April 2024): the grapple no longer damages after his HP hits 0.

## 11. Seqs and spotanims for the renderer (skeletal status)

| id | kind | use | skeletal? |
|---|---|---|---|
| 10874 / 10878 | seq | Sol idle / walk | yes (anim 419 / 409) |
| 10876 / 10877 | seq | jump (on 12827) / land | yes (406 / 421, alpha fades) |
| 10882 | seq | melee_attack (never sent in the recordings) | yes (401) |
| 10883 / 10884 / 10885 | seq | spear / grapple / shield | yes (410 / 407 / 408, bone mask + op 3) |
| 10886 / 10887 | seq | triple long / short | yes (403 / 400) |
| 10888 | seq | death | yes (405, fades to hidden) |
| 10875 | seq | seated idle (12827) | not in skeletal.md; check seq op 15 |
| 2666 | spot | land | no (model 51211, frame seq 10906) |
| 2667 / 2668 | spot | triple telegraph long / short | no (51244, 10908 / 10907, alpha) |
| 2669 / 2670 / 2671 | mapanim | AoE ground hit | no (52613, 10830-10832) |
| 2680 | spot | death | no (46395, 10905) |
| 2698 | mapanim | sunfire lightning (sand beam) | not in skeletal.md; check |
| 2689-2697 | mapanim | crystal charge / attack beams, impact | not in skeletal.md; check |
| 10798-10802 | seq | crystal spawn / idle / despawn / charge / attack | not in skeletal.md; check |
| 2724 | mapanim | Volatility explosion | not in skeletal.md; check |
| 4177 | seq (player) | parry defend | classic |

## 12. Typical loadouts

- [WIKI] Melee for Sol (weak to slash): scythe of Vitur > soulreaper axe / blade of Saeldor > abyssal tentacle
  (noxious halberd only with Myopia); Torva or Oathplate, Infernal cape, Ferocious gloves, Avernic treads, Ultor
  ring, amulet of blood fury / rancour; specs: dragon / burning claws below 10%, Saradomin godsword, dragon
  warhammer or elder maul; magic and ranged are pointless against +750/+825 defence. Inventory: Saradomin brews,
  super restores, Sanfew serum, divine super combat / bastion potions.
- [REC] official player: scythe of Vitur (41 attacks), Tumeken's shadow switch (3), burning claws spec (3),
  Saradomin godsword spec (2), Infernal cape (obj 21295, parried slot 16), Piety on, potions and anglerfish /
  karambwans. Leagues players: abyssal whip animation (Leagues weapons) and heavy eating.

## 13. Wiki disagreements and open points

1. Grapple: main page "torn from the player ... into the inventory" - not seen (0 of 16); the strategy page
   ("will not unequip") matches.
2. Triple timing wording ("pray on the tick before he lands") means: the click must be processed on the hit
   tick; a prayer still on from the tick before is cancelled.
3. Shield patterns: the wiki's "15x15" is the arena clip; the hit area is the whole arena beyond the safe ring.
4. Totemic heal on Sol: the modifier table says 30% of max HP; the Sol section says 75 every 4.2 s; recorded
   +75 every 6 ticks (3.6 s).
5. Not measured: the special-attack trigger (5.3), the exact laser deciding tick (7), Sol's run/walk rule and
   adjacency test (3), why 40 spear lines stop short (4.2), the Solarflare path, the feet slot component,
   whether a click on the wrong slot during a grapple uses up the defend (no recorded case), and the 0 vs 1
   floor of the grapple roll (recorded 4..43).
6. The spear's side is the player's tile at the end of T+2: the recorded tile sets match that tile in 353 of
   355 spears, the attack-tick tile in only 277.

### Needs from the engine

- An overhead-only npc say (no chat line): the grapple call's chat line is a coloured game message
  (`Sol Heredit: <col=ff3045>...`, 6.2), but `ctx.say` adds its own plain npc chat line, so the sim shows the
  call once as an npc line instead. Does not change how the fight plays.

## 14. State machine for an implementer

All ticks are server ticks; Sol acts in the npc phase, the player's packets of a tick are applied before the hit
reads that tick's prayer (architecture.md `HitSpec.prayerTick`), tile checks use the player's tile at the end
of the previous tick.

```
FIGHT START (player at (1825,3103)):
  J: seated 12827 seq 10876;  J+4: remove 12827, add loc 52514;  J+6: add 12821 SW (1823,3108), seq 10877,
  spot 2666 (delay 15), add the 48 shield locs; J+9: say "Let's start..."
  phase = 0; prev = none; nextAction = J+11; regularsSinceSpecial = 0; crystals = []; sand = {}

EACH TICK (Sol):
  if dead: if now == deathTick + 9: despawn (Volatility: gib + explosion); return
  resolve pending hits whose tick is now (below)
  if now >= nextAction:
     if hp < THRESHOLD[phase + 1]:  TRANSITION; return            # ignores player position
     if not adjacent(player at start of tick): chase (walk or run, 2 steps max); return   # unlock rules: section 3
     if phase >= 1 and specialAllowed(): SPECIAL else REGULAR
  else if not moveLocked: chase

TRANSITION:  phase += 1; say(LINE[phase]); seq none
  now+1: pick up to 6 free tiles in the player's 9x9 (one = player's tile), mapanim 2698 (delay 30)
  now+2: if phase <= 4: add crystal on a free edge spawn tile, seq 10798
  now+6: add loc 50746 on those tiles (sand)
  nextAction = now + 7 (always a spear; keep prev); no step before now+5
  phase 5: from now+7 every 3 ticks one beam on a free tile in the player's 9x9, sand 5 ticks later

REGULAR:
  style = random(spear, shield)
  variant = (prev.style == style) ? other(prev.variant) : 1     # prev = none after a special or fight start
  seq 10883 / 10885; prev = (style, variant); regularsSinceSpecial += 1
  at now+3: dir = side of footprint holding player.tile(end of now+2) (8-way; under = footprint only)
            tiles = pattern(style, variant, dir) clipped to the 192 tiles
            mapanim 2669..2671 random per tile, delay 2*cheb(tile, centre)
            if player.tile(end of now+2) in tiles: hit typeless roll 0..44 (+Relentless)
  nextAction = now + (spear: 7, shield: 6) - (phase >= 2 ? 1 : 0)

SPECIAL:  regularsSinceSpecial = 0; prev = none
  if phase >= 2 and coin(): GRAPPLE else TRIPLE
  TRIPLE: short (phase 1-2): seq 10887 + spot 2668, hits at +3 +6 +9 = 15 25 35, next = +12 (phase 2: +11)
          long  (phase 3-5): seq 10886 + spot 2667, hits at +3 +6 +10 = 15 30 45, next = +12
          per hit tick H: at H-1 if protectMelee on -> turn it off, message "eager prayer", lock it until H
                          at H: blocked (splat 0) iff protectMelee was switched on during H, else fixed damage
  GRAPPLE: slot = random(body, cape, gloves, legs, boots); say/chat call; seq 10884 (delay 30); varbit 9800 = 1
          player clicks the slot at T+1..T+3 -> "successfully defend"; at T+4 -> "perfectly parry" (next attack
          within 5 ticks is a max hit); wrong slot or none -> at T+4 "grabs hold of your <item>", hit 0..44
          (no unequip); varbit 9800 = 0; next = +7

CRYSTALS (all together):
  crawl 1 tile / 2 ticks along own edge, bounce at the ends
  every 30..48 ticks (phase 5: 11..19): seq 10801 + charge mapanims 2689+k over own row/column (delay 3/tile)
  +4: seq 10802 + mapanims 2693+k, impact 2697 at the far end, sound 8230;
      player on a beam tile (end of previous tick) -> hit 65..75 typeless

SAND: player on a 50746 tile at the end of the previous tick -> 6..8 (wiki: every tick; recordings: often no splat, UNVERIFIED)

ON HIT ON SOL: hp -= dmg (varbit 6099); hp <= 0 -> seq 10888 + spot 2680, kill count, deathTick = now; death line at now+1
```

Sources: replay index (event, position and file tables) and the local transcripts under
`replays/_transcripts/poh/` (bosses_OSRS-Colosseum.txt and community_bosses_OSRS-Colosseum-<id>-*.txt),
queried 2026-10-28; wiki Sol Heredit oldid 15379686, Fortis Colosseum oldid 15374888, Fortis
Colosseum/Strategies oldid 15373280 (rendered 2026-10-28); docs/skeletal.md for model and skeletal ids.
