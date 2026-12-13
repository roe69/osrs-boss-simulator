# Lowerniel Drakan (The Blood Moon Rises, final fight)

Module `src/content/drakan/` (encounter id `drakan`). Every number lives in `data.ts` with its source.

Sources:
- A = `replays/community/quests/OSRS-TheBloodMoonRises-4272-rev239` (one won fight: final attempt t1192..2472, he
  falls t2472; also a lost attempt t16..1018).
- B = `replays/community/quests/OSRS-TheBloodMoonRises-4288-rev239` (the whole quest; four more attempts of this fight
  t30890..34838, three of them deaths).
- W = OSRS wiki, Lowerniel Drakan (oldid 15416151) and The Blood Moon Rises quest guide (final battle sections).
- C = the game cache (npc, seq and spotanim defs).

Tiles below are local to the roof: x - 2496, y - 7830, plane 3 of map square 10106.

## 1. Ids

| What | Id |
|---|---|
| Drakan (size 2, stand 14300, walk 14302, level 1063; stats 400 / 100 / 320 / 3000 / 320 / 320) | npc 16204 (C) |
| Blood portal (size 2, stand 14176; spawn 14173, despawn 14175) | npc 16206 |
| Afterimage holder (size 1, no model: what shows is its spotanims) | npc 16208 |
| Melee, magic, phase out / in, combo tell, ready, left / right jab, spin | seqs 14309, 14311, 14313 / 14314, 14317, 14319, 14321 / 14323, 14325 |
| Wide stab tell / stab, swipe tell / swipe, death, phase 2 opening | seqs 14327 / 14329, 14333 / 14335, 14339, 14347 |
| Player strafe / roll (exact moves) | seqs 14239 / 14238 |
| Combo calls: left-arm 3909 / 3919 (calls a right jab), right-arm 3910 / 3920 (a left jab) | spotanims |
| Spin call (eight particles): slow 3921-3928, fast 3911-3918 | spotanims |
| Ready / glow, jab left / right, spin, stab, lunge | spotanims 3933 / 3943, 3937 / 3935, 3939, 3892, 3893 |
| Wings when a hit misses him: left / right / back | spotanims 3882 / 3883 / 3884 |
| Struck tiles | spotanim 2953 on each tile |
| Blood pools spawn / idle / despawn; lightning shadow / bolt | 3856 / 3857 / 3860; 1447 / 1794 |
| Blood bolt spawn on him / projectiles / impact on the player | 3867-3872 / 3874-3879 / 3881 |
| Wave: portal charge, spawn, move, stop, despawn | projectiles 1784, 3978, 3975, 3976, 3977 |

## 2. Phase 1 (3000 to 2100)

- Melee 14309 lands on its tick: 0-3 through Protect from Melee (244 of 244), 29 the most unprayed (A, B).
  He steps in and stabs the same tick when a step puts him beside the player (A t1211, t1460, t1550).
- Clock: five ticks from a melee to his next attack (17 of 21 gaps in A; four in the rest). A combo, stab or swipe
  holds his next attack 9 ticks from its first tell.
- Combo: tell 14317 on one or two ticks, then ready 14319 with the glow, then one move a tick. The calls are spotanims on
  his arms, one per move, a left-arm one for a right jab (mirrored), sent at cycles 0 / 20 / 40 (slow, A t1193),
  15 / 30 / 45 (mid, t1247; a fourth move adds 0, t1341) or 0 / 15 with a single tell and the glow at 30 (fast, t1501).
- Jab: the two tiles in front of him and two more beyond them on the jabbing hand's lane (facing west the right hand is
  the north lane), from his footprint after that tick's step (every jab of A's final attempt).
- Steps: on every tell, ready and jab tick he turns to the player (cardinal) and steps a tile forward when the player is
  two rows ahead, runs two with three or more (A t1197, t1272, t1301, t1320, t1451, t1494); never on a spin, and not
  after a last spin. One more such step after the last jab.
- Spin 14325: 55 tiles round him (by facing, `SPIN_RING`), dust at 15 cycles, the hit a tick later (A t1305).
- Wide stab: tell 14327, stab 14329 four ticks on: a line along the tell's facing, the three tiles in front at 10 cycles
  and three behind from his own back row at 17. He steps a tile sideways first when the player is off his lanes
  (A t1361, t1977).
- Swipe: tell 14333, swipe 14335 five ticks on: 22 tiles round the tell's front half (`SWIPE_TILES`). In its last two
  ticks he steps after a player who left his reach and turns to them; the tiles stay round the tell's front (A t1491).
- After a stab or swipe: one tell tick (calls at 0 / 10), ready, then one jab (two of the same hand in phase 2,
  A t1979..1982).
- A hit he lands heals him by half of it (A: 13 -> 6, 15 -> 7, 3 -> 1). The player's hits are capped at 26-28 (W).
- A player's miss: a wing spotanim (3882-3884) on him at 15 cycles (A t1192).

## 3. Dodges (the game's exact moves)

- From the ready tick on, a walk click in a combo is a dodge, run on the next jab tick: a tile away a strafe (14239,
  8 cycles), two or more a roll of two (14238, 15 cycles) (A t1196, t1302). A click during the tells walks as usual
  (W: clicking before the red highlight gets you hit).
- He reads the player's tile from before a dodge made at a jab tick's start (A t1241: no step).
- Through a wave: a click rolls three tiles along the click's main axis (25 cycles) when a wave's next step crosses the
  player (A t1625..1668; a click with no wave coming walks, t1645).
- In a lunge: clicks on the image ticks roll up to three tiles toward the click (A t2066, t2078, t2086).

## 4. Phase 2 (2100 to 900)

- Opening at his next attack slot below 2100: 14347; 12 portals the next tick (north x 0/4/8/12 y 20, south y -5,
  east x 19 y 2/6/10/14); the east side floods with 134 pool tiles from +2; phase out at +5, gone at +6; the first wave
  charges at +17 (A t1603..1620).
- Waves: charged from four portals (1784, 90 cycles), they appear 3 ticks later and run 3 tiles a tick over six steps,
  16 lanes wide (x -1..14, or y 0..15 for the east ones). First set (19 waves, B t31393, t32262, t33019, t34167):
  0 N, 2 S, 5 E, 6 N, 10 S, 12 N, 16 E, 18 N+S, 24 N, 26 S, 27 E, 30 N, 34 S, 36 N, 38 E, 42 N+S, 48 N, 49 E, 50 S
  (N = from the north portals, running south). Later sets: the first nine. Blood strikes 58 / 30 ticks after a set's
  first charge.
- A wave hits (14-17) a player who ends the tick in the rows it crossed or walked across it; a roll through is safe.
- Blood strikes: back on the roof 4-6 tiles from the player (14314), next tick 14311 with four self-hits (36-39 each the
  first time, A t561 / t1674, B t31453; 18-22 later) and six bolts landing 4 ticks later, 0 under Protect from Magic
  (13 of 13), up to 20 each unprayed. A slow three-jab combo 5 ticks after the cast; he leaves 10 ticks after its tell.
  Up to three sets (W; B had three in two attempts, A two); a combo dodged in full ends them and arms a 155 hit (W).
- Then he returns on the east side: melee every 3 ticks; blood bolts (14311, lands +3, up to 19 unprayed) with fast
  two-jab combos above 1500, combos with spins from 1500, wide stabs and swipes from 1250 (W).

## 5. Phase 3 (900 to 0)

- Below 900 he leaves at once (14313, gone the next tick; A t2050). Lightning from then on: a shadow on a tile, the bolt
  4 ticks later on it; blood pools spawn and last 20 ticks.
- Lunges: three images round the player, 3 tiles out, 90 degrees in three calls (wing spots at 5 / 13 / 21 cycles), the
  strike 2 ticks after them from the last side, 2 tiles out: 3 wide and 5 long toward the player, 24-32 whatever the
  prayer (A t2064..2066). Five a set, 5-11 ticks apart, blood strikes and a combo after each set (an 80 hit armed by a
  clean combo, W), three sets; then he fights to the end with combos and spins.

## 6. Death

His death seq 14339 plays and he is gone 4 ticks later; the fight is won on the kill.

## 7. Replay check

`replay.test.ts` re-drives A's phase 1 (t1192..1602, `recorded.ts`) with the recorded player tiles and his recorded
attack picks: every seq of his attacks, every struck tile set and his tile through every combo, stab and swipe match
the recording tick for tick.

## 8. UNVERIFIED

- His attack choice: the weights between melee, combos, spins, stabs, swipes and bolts per hp band are fitted to A and B,
  not a known rule; the melee clock's four-tick gaps (4 of 21) are not modelled.
- Jab damage 8-25 (20 under Protect from Melee), spin 10-17, stab and swipe 15-24: ranges from the recorded splats.
- Lightning damage 10-20 (no recorded hit); how long waves, pools and lightning keep overhead prayers off (3 ticks).
- Pools: one every 2 ticks on a random roof tile, hitting every tick a player stands on one; lightning one a tick on a
  random roof tile. A spreads them over x -2..18, y -6..23 with no pattern found.
- Wave hits: the rows crossed this tick and a walk across them; how the game treats a roll that ends inside a wave.
- The dodge window opening on the ready tick (A t1240 dodged from a ready-tick click, t1270 did not).
- Lunge gaps 5-11 ticks; the side the images start on and their turn are random.
- After the punish combo: whether a clean phase 3 combo changes anything but the 80 hit.
