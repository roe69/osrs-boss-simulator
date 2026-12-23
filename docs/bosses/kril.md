# K'ril Tsutsaroth

Zamorak's Fortress, God Wars Dungeon. Code: `src/content/kril/` (`data.ts` numbers, `fight.ts`, `kril.test.ts`, `replay.test.ts` over the
generated `recorded.ts`).
Sources:
- [REC] `replays/community/bosses/gwd/OSRS-Kreearra-801-rev234-GridMaster.bin`, ticks 3351..4873: 64 kills, the
  player at the door, Protect from Magic on throughout and never Protect from Melee. A Leagues world: only npc-side
  values (ids, timings, tiles, flights, sounds) are taken from it, never damage.
- [REC2] the rev 227 Leagues trips `replays/community/agility/Falador/OSRS-Agility-Falador-20241207T1520-rev227-Leagues`
  and `replays/community/agility/BrimhavenArena/OSRS-Agility-BrimhavenArena-20241209T1036-rev227-Leagues` (transcripts
  in `_transcripts/poh/community_agility_*`): K'ril tanked under Protect from Melee, the player not poison-immune, the
  bodyguards killed. Npc-side values, poison severity and prayer drain only (Leagues damage).
- Cache dumps of `DEFAULT_CACHE_ID` (npc, seq, spotanim and map configs) and the game's own config names for those ids.
- The OSRS wiki as fetched 2026-12-10 (K'ril_Tsutsaroth oldid 15428021, K'ril_Tsutsaroth/Strategies 15426948,
  Tstanon_Karlak 15298479, Zakl'n_Gritch 15298478, Balfrug_Kreeyath 15430264, Flinching 15259611).
- Map collision of region 11603 plane 2.

Finished: every mechanic is in; the small unrecorded residue is listed in section 7.

## 1. Arena

- Region 11603 (45 << 8 | 83), plane 2. Walkable floor x 2918..2936, y 5318..5331 (19 x 14). The door is the gap in the
  north wall at x 2925 (y 5332); the Zamorak altar (loc 26363, 4x4, "Pray") stands at (2937, 5323) in the east wall.
  Both are clickable (`docs/bosses/graardor.md` 1), and the Red-X stall works on him (3 there) [W Red-X names him].
  The test's collision is this box.
- Starts: Door (2925, 5331), the tile inside the door (the recorded player's tile on every spawn); South-east corner
  (2936, 5318), beside the altar, where the wiki's attackers wait for the respawn (Strategies "Attacker").
- Spawns (SW tiles) [REC 64 of 64 each]: K'ril (2925, 5322), Tstanon (2932, 5328), Zakl'n (2919, 5327), Balfrug
  (2921, 5319). Facing south in 35..40 of 64, else south-west or west; the sim faces them south.
- Fight start [REC 64 of 64]: K'ril appears at t0 and walks at the player; the bodyguards appear 5 ticks later.

## 2. Npcs

| Npc | id | size | level | hp | att / str / def / rng / mag | speed | max hit |
|---|---|---|---|---|---|---|---|
| K'ril Tsutsaroth | 3129 | 5 | 650 | 255 | 340 / 300 / 270 / 1 / 200 | 6 | 46 slash, 10..30 magic, 35..49 smash |
| Tstanon Karlak | 3130 | 3 | 145 | 142 | 124 / 118 / 125 / 50 / 50 | 5 | 15 crush |
| Zakl'n Gritch | 3131 | 2 | 142 | 150 | 83 / 76 / 127 / 150 / 50 | 5 | 21 ranged |
| Balfrug Kreeyath | 3132 | 3 | 151 | 161 | 115 / 60 / 153 / 1 / 150 | 5 | 16 magic |

K'ril's bonuses: attack +160 melee, +0 magic, +0 ranged, strength +31; defence +70 stab, +80 slash / crush, +80 magic,
+80 ranged (all three classes). Bodyguards: no melee or ranged defence; magic defence Tstanon -5, Zakl'n -5, Balfrug +10;
Zakl'n +20 ranged attack. Not modelled here (the integrator's `npcstats.ts` rows): K'ril is poison and venom immune, and
all four are demons with a 30% (K'ril) / 40% (Tstanon, Zakl'n) / 25% (Balfrug) water weakness.

Seqs: K'ril stand 6935, walk 4070 [CACHE]; melee 6948 (45), magic 6950 (20), defend 6947 (155), death 6949 (64) [REC].
Bodyguards: stand 66 and walk 63 [CACHE]; attacks Tstanon 64 (100), Zakl'n 7077 (168), Balfrug 4630 (168) [REC];
defend 65 (REC2 289 / 271 / 244); deaths Tstanon 68 (REC 1 of 1, REC2 46 of 46), Zakl'n 67 (REC2 46 of 46), Balfrug 67
(REC2 41 of 41).

Spotanims [REC]: 1224 on K'ril at height 30 with each magic cast (19 of 20), 1225 its projectile; 1222 on Zakl'n
(height 0) and his snowball 1223; 1226 on Balfrug at height 30 and his fireball 1227 (168 of 168 each); the splash 85 on
the player at height 124, delay = the flight's end; a landed K'ril or Balfrug cast sends 157 there instead (REC2 22 of
22 and 4 of 4). No 1191 is ever sent.

Sounds [REC]: melee swing 3866 to the target (45 of 45); hurt 404 on every tick he takes a hit (291 of 291); death 3864
on the death seq tick (64 of 64); area 3861 (delay 30, range 10) at his SW tile with each magic cast and at Balfrug's
with each fireball; the splash's 227 (range 10) at the player's tile, delay = the flight's end, 3875 there on a landed
cast [REC2]; Tstanon's swing 397 to
the target (100 of 100). Zakl'n sends an empty area sound (id -1), not emitted.

Boss select: lobby npc 3129, standing extent radius 396, top 593 (stand seq 6935); showcase seqs 6948 (melee) and 6950
(magic).

## 3. Attacks

- K'ril attacks every 6 ticks [W; REC the one recorded gap], only from melee range: all 65 recorded attacks were at
  distance 1, none while he walked in [REC; W Strategies "General strategy"]. 1/3 magic (REC 20 of 65), 2/3 melee
  [W Strategies "Attack Styles"; Mod Ash 7 Apr 2020: "more like a 2/3"]. His first attack is on the first tick the
  tile the player stood on at his turn is in reach, swinging on the step's tick when he walks into reach (64 of 64: in
  61 the player stepped into reach after his turn, so the swing came the next tick; in 3, t3664, t4713, t4740, the
  player stood still and he stepped and swung on one tick). A hit while he walks in does not flinch him.
  `replay.test.ts` re-runs all 64 kills (recorded player tiles and damage as inputs) and matches his tiles, attack
  ticks, death seq and removal tick for tick.
- Melee: slash up to 46, lands on the attack tick (45 of 45). It poisons from 16, even through Protect from Melee
  [W infobox "Poisonous: Yes (16)"; W Strategies "Attack Styles": "a chance of inflicting poison"]. REC2: under
  Protect from Melee 29 of 35 swings on an unpoisoned player poisoned him on the swing tick, varp 102 to 80 (= 16 x 5).
  Here a swing whose accuracy roll hits poisons (under the prayer the roll is still drawn, the damage is 0); the magic
  and the smash do not. The poison itself (schedule, antipoison cures) is the engine's player poison.
- Magic: 10..30 once it hits [Mod Ash 24 Oct 2018]. Projectile 1225 launch 50, end 56 at distance 1, slope 16,
  progress 155, heights 0 / 0 (20 of 20). Under Protect from Magic every cast splashed: 85 and 227 at the flight end,
  sent on the cast tick, no hitsplat - so the prayer is read on the cast tick. A landed cast sends 157 and 3875 at the
  flight end on the cast tick and splats 2 ticks after it (REC2 24 of 25; not floor(end / 30)).
- Prayer smash [W Strategies "Prayer Smash"]: while his target prays Protect from Melee, 1 in 9 of his melee attacks is
  the smash (REC2 25 of 270 under the prayer, none of 8 without): he yells "YARRRRRRR!", hits 35..49 uniformly through
  the prayer [Mod Ash 7 Apr 2020] and drains half the current prayer points, rounded down (a quarter with a Spectral
  spirit shield). REC2 25 of 25: seq 6948 (his melee swing), the game message "K'ril Tsutsaroth slams through your
  protection prayer, leaving you feeling drained.", the drain on the hit tick (the points at that tick's end are half
  the points before, rounded down, less that tick's normal prayer drain). Without Protect from Melee it never happens
  (the "Yarr No More" combat achievement).
- Bodyguards attack every 5 ticks (Zakl'n 104 of 104, Balfrug 104 of 104 gaps; Tstanon when standing) [REC]. Zakl'n
  and Balfrug attack on their first tick after appearing (64 of 64); Tstanon walks in and swings on the tick he arrives
  (63 of 64). One player: they always target you. They stack (the wiki stacks Tstanon on Zakl'n for Blood Barrage).
- Zakl'n: 1223 launch 30, end 51 + 5 per tile of edge distance (d 3 / 5 / 6 -> 66 / 76 / 81), slope 15, progress 11,
  heights 120 / 146 (168 of 168); his splat lands at attack + floor(end / 30) (+2 at end 76: 135 of 135 on ticks no other
  attack landed) [REC].
- Balfrug: 1227 launch 30, end 46 + 10 per tile (d 3..10, 168 of 168), slope 16, progress 64, heights 90 / 124 [REC]; his
  damage is dealt on his attack tick, before his fireball arrives [W Balfrug_Kreeyath]; under Protect from Magic it
  splashes (85 + 227 at the flight end, 168 of 168) [REC]; landed, 157 + 3875 there (REC2 4 of 4).
- Zakl'n's and Balfrug's range: up to 16 tiles with line of sight (UNVERIFIED; recorded casts reach 6 and 10 tiles).
- Flinching [W Flinching]: a hit on K'ril while he is out of combat (standing, not walking at the player) delays his
  next attack to at least hit + 3 (half his speed); he is in combat for 8 ticks after he last attacked, walked at the
  player or was delayed.

## 4. Death

Removed 5 ticks after the death seq: K'ril 64 of 64, Tstanon 1 of 1 [REC]; Tstanon 46 of 46, Zakl'n 46 of 46, Balfrug
41 of 41 [REC2]. K'ril's death seq is on the tick his hp reaches 0 (REC 64 of 64), a bodyguard's the tick after (REC2
133 of 133 at the first headbar reading 0; the one REC Tstanon death, t4748 hp 0, t4750 seq, t4755 removed, came a tick
later still). Killing K'ril wins the run with bodyguards still alive.

## 5. Options and practice

Start (Door / South-east corner), Bodyguards (on). Practice: "Back to the start", the actions "Heal K'ril Tsutsaroth"
and "Prayer smash on his next attack" (forced whatever the roll or the prayer).

## 6. Setups

Wiki Strategies solo setups, first item per slot that fits (off task: no slayer helmet): Emberlight with Torva helm,
Masori (f), avernic defender and Protect from Melee; Tumeken's shadow with ancestral and Protect from Missiles; twisted
bow with Masori (f) and Protect from Melee. Each carries one Antidote++ [W Strategies inventories]. Items with no effect
here (teleports, keys) are one more anglerfish. Unit tests carry only the hand item rows, so the kill tests use whip /
Sanguinesti staff for weapons without one.

Demonbane: all four npcs are demons [W Demon]. The fight applies the Emberlight's 70% and the scorching bow's 30% to
accuracy and to the max hit itself [W Emberlight, W Scorching_bow]: the attack roll is multiplied, and an accurate hit is
rolled again over 0..floor(max x (1 + bonus)). The engine does not model demonbane; when it does, this goes.

## 7. UNVERIFIED

1. The poison chance (here: every accurate swing; REC2 29 of 35 prayed swings poisoned, which fits a high accuracy
   roll but does not prove it). An official-world recording tanked in low melee defence would test it.
2. K'ril's 10 cycles per tile of flight (every recorded cast was from distance 1; he only casts from melee range).
3. Zakl'n's and Balfrug's attack range (16 here; recorded casts reach 6 and 10 tiles). A recording of the player
   standing far away (the altar corner) with them alive settles it.
4. Demonbane on task: how it stacks with a slayer helm (multiplied here; the wiki adds the bow's to it). An on-task
   official-world recording with a scorching bow settles it.
5. Damage numbers (max hits, the smash's 35..49) are the wiki's: every recording is a Leagues or Grid Master world.

## 8. Needs from the engine

- Demonbane weapons (engine-wide): until then this fight applies the Emberlight and scorching bow bonus itself.
- Npc stat rows (shared `npcstats.ts`): poison / venom immunity for K'ril, demon attribute and water weakness for all
  four (without the demon row the Arceuus Demonbane spells are refused on them).

## 9. Recordings searched

Every transcript in `_transcripts/poh/` was grepped for npc lines with ids 3129..3132 (name and bare-id forms). Hits:
the Grid Master GWD trip (REC) and five rev 227 Leagues trips (`community_agility_BrimhavenArena_*`,
`community_agility_Falador_*`, `community_agility_Other_*` x3; REC2 uses the two with K'ril kills tanked under Protect
from Melee).
