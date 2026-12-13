# Lowerniel Drakan (The Blood Moon Rises, final fight)

Module `src/content/drakan/` (encounter id `drakan`). Every number lives in `data.ts` with its source.

Sources:
- A = `replays/community/quests/OSRS-TheBloodMoonRises-4272-rev239` (a lost attempt t16..1018 and a won fight
  t1188..2472, he falls t2471).
- B = `replays/community/quests/OSRS-TheBloodMoonRises-4288-rev239` (the whole quest; four more attempts of this fight
  t30890..34838, all deaths).
- C = a third rev 239 recording of a full kill.
- W = OSRS wiki, Lowerniel Drakan (oldid 15416151) and The Blood Moon Rises quest guide (final battle sections).
- G = the game cache (npc, seq and spotanim defs).

Tiles below are local to the roof: x - 2496, y - 7830, plane 3 of map square 10106. Phase 2 is recorded 7 times, phase 3
5 times, the kill twice (A, C).

## 1. Ids

| What | Id |
|---|---|
| Drakan (size 2, stand 14300, walk 14302, level 1063; stats 400 / 100 / 320 / 3000 / 320 / 320) | npc 16204 (G) |
| His post-combat form (stand 14301, walk 14303), the kill's transform | npc 15935 |
| Blood portal (size 2, stand 14176; spawn 14173, despawn 14175) | npc 16206 |
| Afterimage holder (size 1, no model: what shows is its spotanims) | npc 16208 |
| Melee, magic, phase out / in, combo tell, ready, left / right jab, spin | seqs 14309, 14311, 14313 / 14314, 14317, 14319, 14321 / 14323, 14325 |
| Wide stab tell / stab, swipe tell / swipe, phase 2 opening | seqs 14327 / 14329, 14333 / 14335, 14347 |
| Player strafe / roll (exact moves) | seqs 14239 / 14238 |
| Combo calls: left-arm 3909 / 3919 (calls a right jab), right-arm 3910 / 3920 (a left jab) | spotanims |
| Spin call (eight particles): slow 3921-3928, fast 3911-3918 | spotanims |
| Ready / glow, jab left / right, spin, stab, lunge | spotanims 3933 / 3943, 3937 / 3935, 3939, 3892, 3893 |
| Wings: clockwise 3882, counter-clockwise 3883, back 3884 | spotanims |
| Struck tiles | spotanim 2953 on each tile |
| Blood pools spawn / idle / pop / despawn; lightning shadow / bolt | 3856 / 3857 / 3859 / 3860; 1447 / 1794 |
| Blood bolt spawn on him / projectiles (spawn + 7) / impact on the player | 3867-3872 / 3874-3879 / 3881 |
| Wave: portal charge and return, spawn, move, lane hit, lane end | projectiles 1784, 3978, 3975, 3976, 3977 |
| Calls 11756 (left arm) / 11753 (right arm) / 11754 (spin), ready and phase out / in 11757 | area sounds |
| Bolts 11764; portals and pools 11652 (+ 11657 a pool); charge 11654 / 11982; wave hit 11566; pool hit 8844 | area sounds |
| Phase 2 opening 4384, 8777, 8840; lunge 6619, 7073, 7148, 6635, 11799, 11749; lightning 11979 / 11980 | area sounds |

## 2. Phase 1 (3000 to 2100)

- Attack order (A, B, C: 7 attempts, `ROTATION`): his first tell 5 ticks after he appears (7 of 7), then a fixed list
  per hp band, read at every pick, a new band starting at its first entry. From 2700 up: C3, C3, M, C3S, M, M, then
  C3, C3, C3, M, C3S, M, M repeating (exact in 5 of 7; A1 and B2, untouched at 3000 on the second pick, swung a melee
  there). Below 2700: C3S, M, C4, M, M, C4, M, stab, M, C4 (7 of 7). Below 2400: swipe, M, stab, M, swipe, M, swipe or
  stab (5 : 3), C2, M (7 of 7). C3 = three jabs (first two alternate), C3S = two alternating jabs round a spin 2nd or
  3rd, C4 = four moves (spin 2nd or 3rd), C2 = two fast jabs, M = melee.
- Melee 14309 lands on its tick: through Protect from Melee 0 (a miss) or 2-3, never 1 (293 swings: 123 / 76 / 94);
  unprayed 29, 29, 0 (A). He steps in and stabs the same tick when a step puts him beside the player (A t1211, t1460).
- Clock (phase 1, ticks from a sequence's last move to his next attack; a sequence = a combo, or a stab or swipe with
  its follow-up jab): clean (nothing landed) 4 (20 of 24), 5 for 4 moves with the spin 2nd (3 of 3); landed 7 (29 of 32
  three jabs, 26 of 34 stab or swipe), 8 for 4 moves with the spin 3rd (6 of 10), 9 with it 2nd (13 of 14). After a
  melee 5 (129 of 131), 4 at a clean streak of 3-5 sequences (9 of 9), 3 at 6+ (2 of 2); a clean combo taking the
  streak to 3+ comes back in 3 (4 of 6). The streak is the game's varp 5623 (+1 clean, 0 on a hit).
- Combo: tell 14317 on one or two ticks, then ready 14319 with the glow, then one move a tick. The calls are spotanims on
  his arms, one per move, a left-arm one for a right jab (mirrored), sent at cycles 0 / 20 / 40 (slow, A t1193),
  15 / 30 / 45 (mid, t1247; a fourth move adds 0, t1341), 0 / 15 with a single tell and the glow at 30 (fast, t1501),
  or 0 / 7 / 15 for three moves on one tell (phase 3, A t2385). Phase 1: three jabs slow (44 of 56) and 3-move spin
  combos slow (33 of 33), 4-move combos mid (33 of 33).
- Slow call particles (3919 / 3920 / 3921-3928) only in phase 1, on a combo after a melee, stab or swipe or with a spin;
  every other combo has the fast ones (268 of 268).
- Sounds, all sent with the first tell at his tile: one per call at its cycle (11756 left arm, 11753 right arm, 11754
  a spin, 3 cycles early with the fast spin particles) and 11757 at the glow's cycle (60, or 30 with one tell).
- Jab: the two tiles in front of him and two more beyond them on the jabbing hand's lane (facing west the right hand is
  the north lane), from his footprint after that tick's step (778 of 778 jabs); a player under him is hit too (3 of 3).
- Facing: he turns to the player (cardinal) on tell and ready ticks only; the ready tick's facing holds through every
  move (316 of 321 combos).
- Steps on tell, ready and jab ticks, by the player's tile at the tick start: 1 row ahead none (418 of 418), 2 one
  (205 of 205), 3-4 two (149 of 150), one more sideways when the player is off both his lanes (8 of 8, two sideways
  only), none level with or under him (4 of 4); never on a spin (114 of 114), and not after a last spin. One more such
  step after the last jab.
- On every jab, spin, stab and swipe tick his footprint blocks the player's path (loc 49584 added and removed that
  tick, 975 of 975).
- Spin 14325: 55 tiles round him (by facing, `SPIN_RING`), dust at 15 cycles, the hit a tick later (A t1305).
- Wide stab: tell 14327, stab 14329 four ticks on: a line along the tell's facing, the three tiles in front at 10 cycles
  and three behind from his own back row at 17. On the stab's tick he takes one chase step (any of 8 ways) to stand
  side-on to a player out of his reach (15 of 34, none when already side-on), strikes from there (34 of 34), faces the
  player's side (20 of 28) and fades to 122 from 7 cycles, back the next tick (28 of 28).
- Swipe: tell 14333, swipe 14335 five ticks on: 22 tiles round the tell's front half (`SWIPE_TILES`). In its last two
  ticks he chase-steps after a player who left his reach (22 of 33) and turns to them (cardinal); the tiles stay round
  the tell's front, drawn from where he ends (33 of 33). Neither can be dodged; both read the tick-start tile.
- After a stab or swipe: one tell tick, ready, then one jab (calls at 0); in phases 2-3 two jabs of one hand (calls 0 /
  10, tell at 10), the tell 2 ticks after a stab (10 of 10), 1 after a swipe (8 of 8). Their call and ready sounds go
  with the stab's or swipe's tell (A t1357, t1426); the follow-up's own tell sends none (56 of 56).
- His hits heal him by half (A: 13 -> 6, 15 -> 7, 3 -> 1); the blood strike volley does not. The player's hits are capped
  at 24-28 (435 phase 1 hits: 24-28 each 28-49 times, none above 28; W says 26-28).
- A player's miss: a wing spotanim (3882-3884) on him at 15 cycles and a fade to 122 over 3 cycles, back the next tick
  (224 of 224).

## 3. Dodges (the game's exact moves)

A, B, C: 466 combo dodges, 162 wave rolls, 17 lunge rolls. A dodge happens on the tick its click is processed; no click
is kept for later. A click logged a tick before its dodge (combos 51 of 466, waves 25 of 191, lunges 1 of 17) is the
same lateness as plain walks (25 of 138 moved a tick late). Every other click is an ordinary walk that tick.
- Combo: only on a jab tick, after his step: a click on the other lane's tile 2 or 3 rows out (`frameTile(sw, f, 2|3,
  other lane)`), 1 tile away a strafe (14239, 0..8 cycles, 321), 2 a roll (14238, 0..15, 145), landing on the clicked
  tile (466 of 466); the jab misses. A struck tile (112 of 112), any other tile, 3+ tiles away (33 of 37) or a blocked
  dodge tile (3 of 3, back to the roof edge) walks and is hit from the tile the tick began on. Ready, tell and spin
  ticks walk at once (ready 23 of 23 processed that tick, spins 0 exact moves in 114); no dodge on a stab or swipe.
- Wave: a click whose main axis is a head-on wave's (toward it or away), its front 1-5 tiles from the player at the
  tick start in one of its live lanes (156 of 167 such clicks rolled), rolls 3 tiles on that axis (3..25 cycles, 162 of
  162); 6+ tiles, no such wave or equal x and y offsets run (81 of 83).
- Lunge: only on the strike tick, a click 2+ tiles sideways of the lunge and more sideways than along it rolls onto that
  tile (3..25 cycles, 17 of 17, up to 6 tiles out); a click inside the strip (10 of 10), along the lunge or on the
  diagonal walks and is hit.

## 4. Phase 2 (2100 to 900)

- Opening at his next attack slot below 2100: 14347 (sounds 4384, 8777, 8840); 12 portals over three ticks (5 or 7,
  then 2-4, then the rest), each invisible until it fades in a tick later at 0..29 cycles with 14173 and 11652; the
  east side floods with 134 pool tiles over +2..+14 (none at +6); phase out at +5, gone at +6 (A, B, C 7 of 7).
- Wave windows (his phase-out to his return): 65..74 ticks the first, 36..39 later ones (14 of 14). The charges follow
  one script from +12 (first) or +8 (later) and stop 5 ticks before he returns: 0 N, 2 S, 5 E, 6 N, 10 S, 12 N, 16 E,
  18 N+S, 24 N, 26 S, 27 E, 30 N, 34 S, 36 N, 38 E, 42 N+S, 48 N, 49 E, 50 S, 54 N (N = from the north portals, running
  south).
- A wave: charged from four portals (1784, 90 cycles), it appears 3 ticks later and runs 3 tiles a tick over six steps,
  16 lanes wide (x -1..14, or y 0..15 for the east ones). Lanes 3, 4, 12, 13 (south waves 1-4, 12, 13) run out a step
  early; the rest one tile past the last row (3977), then fly back to the far portals (1784; not the east waves).
- What a wave hits (45 lane stops, 28 hits, 14-17 each): once per wave. A player who did not roll and stood 1 or 2
  rows past the step's start row: that tick. Standing on the new front row: the lane stops that tick, the splat comes a
  tick later (6 of 6). A walk or roll that ends on the front row or the row behind it: the lane stops and the splat
  comes the next tick (rolls 16 of 20); a roll ending two or more rows behind the front is safe (94 of 94). The lane that
  hit shows 3976 for that step (sound 11566) and is gone from the wave. The hit turns the overhead prayer off.
- Blood strikes at his return 4-10 tiles from the player (14314, 11757): the next tick 14311 with four self-hits (36-40
  each the fight's first time, 18-22 later) and six bolts (spawn spots 0 / 3 / 9 / 12 / 15 / 18, flights from 47 after
  each to 118..123), landing 4 ticks after the cast, 0 under Protect from Magic (14 of 14), up to 20 each unprayed; he
  walks in a tile on the cast tick and the next, then runs. The slow L R L combo (R L R 3 of 20) 5 ticks after the cast;
  he leaves 10 ticks after its tell, or the tick after the punish lands.
- Punish: a combo with no jab landed makes the player's next hit deal 80 (A t630, C), then he leaves.
- At that phase-out: 1800 hp or more, another wave window (and 11757); below, the closing blink: gone a tick later with
  the flood (3860), portals despawn at +2, he is back at (16,9) at +3 and runs at the player from +4 (12 of 12).
- Then a fixed list by hp band (5 of 5; `ROTATION`): above 1500 three melees and a single blood bolt, two melees and a
  fast two-jab combo (melee every 3 ticks); from the first attack below 1500: M, C4 (spin 2nd), M, C4 (spin 3rd), M, M,
  C2, C3, C2, then M, C4, M, C4, M, M, C4 (melee every 5 ticks); below 1200 repeating M, stab or swipe, M, stab or swipe,
  C3, C4, M, M, C4. The band is read when a unit ends. A single bolt flies 47 -> 90 and lands +3 (up to 19 unprayed).
- Below 900 he leaves at his next attack slot (A, B, C 5 of 5), never mid-attack.

## 5. Phase 3 (900 to 0)

- Lightning from then on: 0 / 1 / 2 shadows a tick (275 / 581 / 60 of 916 ticks), about 1 in 6 within 2 tiles of the
  player, the bolt 120 cycles later on that tile only (the player's tile before or after that tick's move), 4-5 damage
  and the overhead prayer off (A t2369, t2402).
- Pools: 0 / 1 / 2 a tick (481 / 371 / 64), 1 in 6 within 4 tiles of the player lasting 6-10 ticks, the rest anywhere
  lasting 19-23; never under the player. A pool hits once (16-29, overhead prayer off) and pops (3859, 8844): a roll
  onto one is hit that tick, a walk the next. An afterimage appearing on a pool pops it too. The phase 2 flood's pools
  hit the same way.
- Lunge windows: 42..67 ticks; lunges every 4..13 ticks from +12..14, none in the last 7 (40 lunges in 8 windows).
  A lunge, round the player's tile at the end of its image tick: image 1 three tiles out on a cardinal (wing at 5),
  image 2 on the diagonal at (2,2) (13), image 3 three out on the next cardinal (3884 at 21); wings 3882 for a clockwise
  sweep, 3883 counter-clockwise (40 of 40); two holders beside image 3 step out to its row with arm particles 3910 /
  3909 at 21. A tick later the striker appears 2 tiles out on image 3's side of the player's tile then; a tick after it
  lunges onto that tile (exact move, 10 cycles, 3893) striking a 3 x 5 strip, 24-32 whatever the prayer. The tile read
  is the one after a roll and before walking: a roll out is safe (17 of 17), a run out still hit (2 of 2).
- After each window the blood strikes and combo as in phase 2; at the phase-out 600 hp or more another lunge window,
  below it the blink to (16,9) and the last stand.
- Last stand (A, C identical): C3, M, C4, C4, C4, M, M, C4, M, C3, M, M, C3, C2, M, C2, C3 (one tell), M, C3, M, M, C4,
  C4, M, C3, C2, C2, C3 (one tell); the first combo 6 ticks after his return, melee every 4-5 ticks.

## 6. Death

A tick after the killing hit he turns into his post-combat form (npc 15935) and the screen fades to black over 50
client cycles (the game's fade overlay, A t2472); the fight ends 3 ticks after the kill (A t2471..2474, C
t1137..1140). No death seq is sent.

The fight opens black (the fade out runs 2 ticks before his spawn tick T) and fades in over 50 client cycles on T+2
(A t14..21 and t1186..1193, B t30885..30895).

## 7. Replay check

`replay.test.ts` re-drives A's phase 1 (t1192..1602, `recorded.ts`) with the recorded player tiles and his recorded
attack picks: every seq of his attacks, every struck tile set and his tile through every combo, stab and swipe match
the recording tick for tick. Phase 2 (t1603..1745: opening, two wave windows, strikes, the blink) and phase 3
(t2050..2125: opening, five lunges, strikes) are re-driven from `recorded23.ts` with the player's tiles, rolls, his hp
and his window lengths, return tiles, combo hands and lunge directions: his seqs, every wave lane of every tick (the
lane that hit at t1669 included), the struck tiles and his return tiles match.

A's phase 1 is also re-driven with the player's recorded walk clicks (`recordedClicks.ts`; a click is sent on the tick
its effect shows, 18 a tick late; 19 with no visible effect left out): all 44 strafes and rolls land on their ticks and
tiles, the 10 jabs that landed are the sim's, and every clicked tick ends on the recorded tile. The rotation, unscripted
and fed each attempt's recorded hp, gives every phase 1 pick of A2, B1, B3, B4 and C in order, and of A1 and B2 from
their first pick below 2700 (`recordedPicks.ts`).

## 8. UNVERIFIED and not modelled

- Phase 1: the opening when he is untouched at 3000 on his second pick (A1, B2 swung a melee); whether a band can come
  back above its edge; X's swipe or stab (5 : 3, cause unknown); which three-jab combos call mid (12 of 56); the hit
  gap of 3-move spin combos (7, 8 or 9); the streak's cut on a clean gap past 3 (5 samples) and on anything in phases
  2-3; unprayed melee range (two 29s).
- Dodges: which of two dodge clicks in one tick wins (the sim takes the first); a lunge roll's reach (6 the most
  recorded) and the "more sideways than along" part (3 refusals); whether a dodge onto a blocked tile other than the
  roof edge is refused; a wave's hit cooldown (no second hit within 2 ticks in 11 of 12).
- Above 1500 in phase 2 which units come in which order (only "two melees before every fast combo" holds); whether the
  lists loop when a band lasts longer than recorded.
- The punish after phase 2's first window: 155 (W), never recorded clean.
- Jab damage 8-25 (20 under Protect from Melee), spin 10-17, stab and swipe 15-24: ranges from the recorded splats;
  lightning 4-5 from two hits.
- A wave meeting a player running toward it: four recorded hits name a lane 2 tiles beside the player's tile, one hit a
  player 4 rows ahead, and one recording took two wave hits on consecutive ticks.
- Pool and lightning tiles off the roof rows (about 1 in 10, y -7..-2 and 18..23) are not thrown.
- The game's exact rule behind a window's length (65 vs 74) and why the reappear tile is 4 or 10 tiles out.
- Not drawn (no encounter API): the player's facing during an exact move (a strafe keeps facing him), the freeze hitstop
  on him and the player at the punish, his self-hit splat kind (82, at 0 / 4 / 8 / 12 cycles) and the punish's (43),
  the skybox (model 61350), the fight music (870) and the kill jingle (864), the start camera angle (1536), area sound
  size and the boss bar opening only on the first hit.
