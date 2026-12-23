# General Graardor

Bandos' Stronghold, God Wars Dungeon. Code: `src/content/graardor/` (`data.ts` numbers, `fight.ts`, `graardor.test.ts`).
Sources: [REC] `replays/community/bosses/OSRS-Vorkath-3279-rev234-GridMaster` (despite the name: 14 Graardor kills,
t2516..3854, the player always on Protect from Melee), [REC2] `replays/community/bosses/OSRS-Hespori-3282-rev234-GridMaster`
(more kills, same numbers), cache 2746 dumps (levels, seqs, spotanims, map), the OSRS wiki (General_Graardor oldid 15410456,
Flinching 15259611, General_Graardor/Strategies, the three sergeants), map collision of region 11347 plane 2. What none of
them gives is marked UNVERIFIED.

## 1. Arena

- Region 11347 (44 << 8 | 83), plane 2. Walkable floor x 2864..2876, y 5351..5369 (13 x 19). The west Big door is the loc at
  (2863, 5354), the Bandos altar sits on the north wall (y 5370+). The test's collision is this box.
- Door and altar (all four generals' rooms, `src/content/godwars.ts`): the map's door is a multiloc (26502 Armadyl, 26503
  Bandos, 26504 Saradomin, 26505 Zamorak; varbit 11708) with no model; the sim adds the form it shows at 0, Big door 40419
  ("Open", "Peek"), and the altar (26365 / 26366 / 26364 / 26363, "Pray", "Teleport") as runtime locs, so both are clicked on
  their model [CACHE]. A click walks the player beside them; the ops themselves do nothing here.
- Spawns [REC, every respawn]: Graardor SW tile (2872, 5358) (13 of 13), Strongstack (2866, 5358), Steelwill (2872, 5352),
  Grimspike (2868, 5362). Start tiles (region-local tile + (2816, 5312), wiki Strategies markers): Standard player
  (2864, 5354) inside the door; Altar-Door: player (2870, 5354), Graardor (2868, 5362) so his 4x4 is centred on x 2870,
  Grimspike (2866, 5362); 6:0: player (2873, 5352), normal spawns. UNVERIFIED: the Altar-Door boss and Grimspike tiles.

## 2. Npcs

| Npc | id | size | level | hp | att / str / def / rng / mag | speed | max hit |
|---|---|---|---|---|---|---|---|
| General Graardor | 2215 | 4 | 624 | 255 | 280 / 350 / 250 / 350 / 80 | 6 | 60 melee, 35 ranged |
| Sergeant Strongstack | 2216 | 1 | 141 | 128 | 124 / 118 / 125 / 50 / 50 | 5 | 15 crush |
| Sergeant Steelwill | 2217 | 1 | 142 | 127 | 80 / 50 / 150 / 1 / 150 | 5 | 15 magic |
| Sergeant Grimspike | 2218 | 1 | 142 | 146 | 80 / 80 / 132 / 150 / 50 | 5 | 21 ranged |

Graardor's bonuses: attack +120 melee, +100 ranged, +0 magic; defence +90 stab / slash / crush, +298 magic, +90 ranged (all
three classes). He is poison and venom immune (not modelled here: the engine reads that from `NPC_STATS`, which has no row
for him yet). The wiki's "40% weakness" on his magic defence is not modelled. The bodyguards have no defence bonuses.

Seqs [CACHE, REC]: Graardor stand 7017, walk 7016, melee 7018, ground slam 7021, defend 7019, death 7020. Bodyguards stand
6153, walk 6152, defend 6155, death 6156, attack Strongstack 6154, Steelwill 7071, Grimspike 7073.

## 3. Attacks

- Graardor attacks every 6 ticks (100 of 100 gaps [REC]), only from melee range (114 of 114 attacks [REC], 64 of 64 [REC2];
  wiki: the ranged attack too): 2/3 melee up to 60, 1/3 ranged slam (36 of 114 [REC]), uniform 15..35 once it hits [W, Mod
  Ash 17 Jan 2016 and 23 Oct 2018; REC landed slams 16..34]. He cannot attack with the player under him.
- Red-X [W Red-X]: with the player under him he does not path to them while their last click was on an object, npc or item;
  after a walk click he steps off, one tile a tick in a random straight direction (UNVERIFIED). [REC2]: he stayed put on 4
  of 4 ticks with the player under him after an attack click. K'ril does the same. The wiki's altar-door cycle on its middle
  row markers (x 2870, y 5354 / 5360 / 5366 / 5369 / 5363 / 5357) then kills him without one attack [W Strategies; test].
- Melee lands on the attack tick: the room's splats fit attack + 0 for him and Strongstack (138 expected-vs-recorded
  mismatches at +0, 268 with his at +1) [REC]. Synth 3871 plays on each melee (78 of 78), none on the slam.
- Slam: spotanim 1203 on him (height 30), projectile 1202 launch 31, end 70, heights 0 -> 0, progress 200, slope 8..23 per
  slam (16 used) [REC 36 of 36, REC2 26 of 26]; only d 1 is recorded. With it the game sends, delay 70, gfx 160 (height 124)
  on a hit, or gfx 85 + area sound 227 (range 10, the target tile) on a miss; the splat is at +2 (11 of 11 landed).
- Bodyguards attack every 5 ticks [REC 177 / 215 / 186 gaps]; Strongstack from melee range (synth 469 on each), Steelwill and
  Grimspike from range with line of sight (recorded up to d 10; the sim's limit 16 is UNVERIFIED).
  Steelwill: spotanim 1216 on him (height 30), area sound 3868 at his tile, bolt 1217 launch 30, end 46 + 10d, heights
  90 -> 124, slope 16, progress 64 (191 of 191, d 1..10); with the cast, delay = end: gfx 166 + area sound 3873 at the
  target tile on a hit, 85 + 227 on a miss. Grimspike: spotanim 1219 on him (height 0), area sound 3841 at his tile, axe
  1220 launch 30, end 46 + 5d, heights 120 -> 146, slope 15, progress 11 (224 of 224, d 1..10), no impact gfx.
- Projectile splats land at attack + floor(end / 30) (Steelwill 70 of 71 hits, the slam 11 of 11), never at the ceiling.
- The slam's and Steelwill's roll is made on the cast tick (their hit / miss gfx are sent then); UNVERIFIED: that the
  protection prayer is read on that tick too (the player never prayed missiles or magic). Grimspike rolls on landing.
- They stack on one tile (the wiki stacks them for Blood Barrage), so they do not block each other. One player: they always
  target you, the wiki's "last player to hit Graardor" rule is not modelled. Their first action is tick 0 (UNVERIFIED; in
  [REC] they attacked the tick after their respawn, with the player already in the room).
- Flinching [W Flinching]: a hit on Graardor while he is out of combat delays his next attack to at least hit + 3
  (half his speed); he is in combat for 8 ticks after he last attacked or was delayed.

## 4. Shouts, sounds, death

- He shouts a random line every 15 ticks from his spawn while alive (26 of 26 gaps, all 10 lines heard [REC]): "Death to our
  enemies!", "Brargh!", "Break their bones!", "For the glory of the Big High War God!", "Split their skulls!", "We feast on
  the bones of our enemies tonight!", "CHAAARGE!", "Crush them underfoot!", "All glory to Bandos!", "GRRRAAAAAR!".
- Hurt synths on each player splat: Graardor 3867 (212 of 212), a bodyguard 472 (323 of 323). Death synths: 3838 (14 of 14),
  471 (34 of 34).
- Death seq to removal: Graardor 8 ticks (14 of 14 [REC], 62 of 62 [REC2]), a bodyguard 4 (34 of 34). Killing Graardor wins
  the run with bodyguards still alive.

## 5. Options and practice

Start (Standard / Altar-Door / 6:0), Bodyguards (on). Practice: "Back to the start" (player to the chosen start tile) and the
action "Heal General Graardor". Not modelled: the route
markers of the Altar-Door and 6:0 methods; what the door's and the altar's ops do (praying, leaving the room).

## 6. Setups

Wiki Strategies solo setups, first item per slot (off task: Crystal helm / Ancestral hat instead of the slayer helmet):
Bow of Faerdhinen with crystal armour, Tumeken's shadow with ancestral, Osmumten's fang with Torva. Items with no effect here
(teleports, bones to peaches) are one more anglerfish. Unit tests carry only the hand item rows, so the kill tests use whip /
Sanguinesti staff for the fang and shadow presets; the cache rows of those weapons come from the item index.

## 7. UNVERIFIED

- The direction and the one tile a tick of his step off a player under him; whether Red-X also needs a recent hit on him
  (the wiki says so, the sim does not ask).
- The Altar-Door boss and Grimspike tiles; the bodyguards' first action on tick 0; their ranged reach (16).
- The prayer read tick of the slam and Steelwill's bolt (cast tick here); the slam's end cycle beyond d 1 (never fired there).
None of these changes how the fight plays from the standard start, so the encounter stays Available.
