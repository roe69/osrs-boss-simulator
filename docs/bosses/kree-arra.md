# Kree'arra

The Armadyl general's chamber, God Wars Dungeon. Code: `src/content/kree-arra/` (`data.ts` numbers, `fight.ts`,
`kree-arra.test.ts`). One kill: the room's respawn (150 ticks for her, bodyguards after) is out of scope.

Sources:
- [OFF] `replays/bosses/OSRS-Kree-arra.bin`: official world, 9 kills, Tumeken's shadow, the player in the south-west
  corner for most of them, Protect from Missiles on throughout her fights.
- [GM] `replays/community/bosses/gwd/OSRS-Kreearra-801-rev234-GridMaster.bin`: 80 kills (ticks 923..3084) on a Grid
  Master world. The player is boosted (relics: kills in ~25 ticks, a brew that is not used up, a teleport back into a
  fresh instance each kill), so kill length and player damage are not comparable; her and her bodyguards' attacks,
  timings, spawns and the knockback match [OFF] wherever both show them. Other players' copies of the room are visible
  there; only the npcs aimed at the local player are counted. The capture has no client packets.
- No other recording of this room exists.
- The wiki (Kree'arra oldid 15410457, Kree'arra/Strategies 15428651, Flight_Kilisa 15408817, Wingman_Skree 15408819,
  Flockleader_Geerin 15408820), cache 2746 (npc and seq defs, map of region 11346).

Transcript facts used below: gfx and sounds the game puts on the player are sent on the attack tick with a delay
(cycles), so their outcome is known then; a player hitsplat line sits on the tick the server applied it.

## 1. Room

- Region 11346 (44 << 8 | 82), plane 2. Walkable floor x 2824..2842, y 5296..5308 (19 x 13), a plain rectangle
  [MAP: buildCollision of the region]. The door is on the south wall at (2839, 5295); a player entering stands on
  (2839, 5296) [OFF t353, GM 80 entries]. The door and the altar (2821, 5301) are clickable (`docs/bosses/graardor.md` 1).
- Spawns (SW tiles) [GM 80 of 80, OFF t358]: Kree'arra (2832, 5302) facing south, Flight Kilisa (2833, 5297) south,
  Wingman Skree (2840, 5303) south, Flockleader Geerin (2828, 5299) west. Kree'arra is there when the player steps in;
  the bodyguards appear 5 ticks later [GM 80 of 80, OFF t353 -> t358].
- Starts: Door (2839, 5296) and South-west corner (2824, 5296), the tile [OFF] held for 616 ticks.

## 2. Npcs

| Npc | id | size | level | hp | att / str / def / rng / mag | speed | max hit |
|---|---|---|---|---|---|---|---|
| Kree'arra | 3162 | 5 | 580 | 255 | 300 / 200 / 260 / 380 / 200 | 3 | 69 ranged, 21 magic, 25 melee |
| Flight Kilisa | 3165 | 2 | 159 | 133 | 124 / 118 / 175 / 169 / 50 | 5 | 15 slash |
| Wingman Skree | 3163 | 2 | 143 | 121 | 80 / 50 / 160 / 100 / 150 | 5 | 16 magic |
| Flockleader Geerin | 3164 | 2 | 149 | 132 | 80 / 80 / 175 / 150 / 50 | 5 | 25 ranged |

Levels [CACHE] = the wiki. Kree'arra's bonuses [W]: attack +136 melee, +120 ranged, +0 magic; defence +180 stab / slash /
crush, +200 magic, +200 ranged. Skree +45 attack, Geerin +60 ranged; the bodyguards have no defence bonuses. The wiki's
melee max is 25 (infobox) or 26 (Strategies); 25 is used. All four are flying [W]: the engine refuses melee but
halberds and salamanders ("The Kree'arra is flying too high for you to attack using melee.", the engine's wording).

Seqs [CACHE, OFF]: Kree'arra stand 6976, walk 6977, wind attack 6980 (both tornadoes), claw 6981, defend 6978, death 6979.
Bodyguards stand 6952, walk 6953, defend 6958, death 6959; attacks Skree 6955 (cannon), Geerin 6956 (spear), Kilisa 6957
(sword). All of hers share framemap 1575, the bodyguards' 1574.
Spotanims: 1199 grey tornado (ranged), 1200 blue tornado (magic), 1194 Skree's cast (on him, delay 0), 1201 his bolt,
1192 Geerin's spear. On the player (attack tick): 160 a tornado that hit, 85 a miss (Kree and Skree), 1195 a Skree bolt
that hit (height 0; the others 124; delay = the flight's end cycle), 80 "stunned" on a knockback (delay 0).
Area sounds (range 10): 3870 on her attack (delay 20, her tile), 3873 when a tornado's roll hits (delay = flight end, her
tile), 3851 Skree's cast, 2699 Geerin's throw; on the player's tile 227 a miss, 3863 a Skree hit (delay = flight end),
2727 a knockback (delay 0, the tile after the push: 137 of 137 moves [GM]). A tornado sends 3873 or 227, never both
(3873 138 / 227 86 of 224 [OFF]; the GM ticks with both carry a Skree miss on the same tile and cycle).
Synths on the death tick: 3839 Kree'arra (9 of 9 [OFF], 80 of 80 [GM]), 3849 a bodyguard (26 of 26 [OFF]).

## 3. Kree'arra's attacks

- Every 3 ticks [OFF 213 of 215 gaps, GM 233 of 233]. First attack 3 ticks after the player steps in [GM 80 of 80, OFF],
  a tornado even when the player has not clicked her yet [OFF t356, t1076].
- Targeted by the player, she stays where she is and throws a tornado from anywhere in the room [OFF / GM: idle at edge
  distance 2..8 while attacking]: ranged (1199) or magic (1200) with equal chances (108 / 116 [OFF], 152 / 161 [GM]).
  The magic one is "ranged magic" [W Strategies]: Protect from Magic blocks it and its accuracy rolls on ranged.
- The roll is made on the attack tick: the hit / miss gfx (160 / 85) is sent then. Magic tornadoes shown as 160 land
  damage (9 of 9 at end 116 [GM]), ones shown as 85 land 0. Under Protect from Missiles the ranged tornado still shows
  both (160 / 85: 37 / 9 [OFF], 34 / 39 [GM]) and lands 0: the prayer zeroes a rolled hit (`prayed: 0..0` in the sim).
- Flight [OFF 224, GM 313]: launch cycle 51, heights 172 -> 124, slope 15, progress 64, end = 68 + 8 x edge distance from
  her 5x5 (2 -> 84, 3 -> 92, 6 -> 116, 7 -> 124, 8 -> 132). The recorded source tile is her SW tile + (1, 1) or (2, 1);
  the sim launches from her SW tile with the recorded end cycle.
- Landing: the hitsplat is on attack + floor(end / 30): 2 ticks at distance 2, 3 at 3..6, 4 at 7..8 (magic hits at end
  116 -> +3 9 of 9 [GM], 132 -> +4 6 of 6 [OFF]).
- Not targeted after her first attack (the player clicked away, walked, or attacks a bodyguard), she walks toward the
  player one tile a tick and does not attack from range [OFF t654..658: an attack was due on t656 and none came]; the 18
  recorded walks [OFF] all follow a walk click, an item click or no click yet on her, and she stops and throws again
  once clicked. At melee range she claws (6981),
  max 25, on the same 3-tick clock [W Kree'arra "Fight overview", Strategies]; neither recording shows the claw.
- She does not attack while the player stands under her [W Strategies, "go under Kree'arra after every attack"].

## 4. Knockback

- On a tornado's attack tick the player may get the "stunned" gfx 80 (in place of 160 / 85) and sound 2727, and is
  moved one tile away from her (a 1-tile teleport) [GM 137 moves on such ticks]. The tornado still flies and lands, and
  its hit / miss sound (3873 / 227) still comes: 57 / 54 of the 97 knockback ticks [OFF], 51 / 108 of 140 [GM]; only
  its gfx gives way to 80.
- The move takes effect after the other npcs act on that tick: Geerin throws at the tile before the push (45 of 45
  throws on a push tick [GM], e.g. t1034 end 101 from (2828, 5299) to (2839, 5296)). The sim pushes in the player phase.
- Direction: the sign of player - her centre per axis; the diagonal first, then x, then y. Recorded only on the south
  wall: west at (2829, 5296) with her to the north-east [OFF t362], east at (2839..2841, 5296) with her to the
  north-west [GM]; both are the x step after the walled diagonal.
- In a corner the gfx and sound still come but nothing moves [OFF 96 in the south-west corner, GM 3 in the south-east].
- Chance by sound 2727: 97 of 224 tornadoes [OFF], 140 of 313 [GM]; ranged 116 / 260, magic 121 / 277. The sim uses
  237 / 537 per tornado. The hit / miss rate of the tornado is the same with or without a knockback.

## 5. Bodyguards

- They appear at +5 and act from +6 [GM 80 of 80 entries]. Each attacks every 5 ticks [OFF: Skree 239, Geerin 198,
  Kilisa 177 gaps of 5; GM the same]. Skree and Geerin first attack at +6; Kilisa starts walking at +6, one tile a tick,
  and swings on the tick she arrives (+9..12 [GM]).
- A guard that steps into range attacks on that tick [OFF t1086 Kilisa, t1087 Skree; GM t1009 Geerin].
- Kilisa: melee (slash), lands on the attack tick.
- Skree: magic, cast 1194 on himself, bolt 1201 launch 31, heights 400 -> 124, slope 16, progress 64, end = 46 + 10 x
  edge distance from his 2x2 to the player (4 -> 86 ... 10 -> 146) [OFF 249 of 249, GM 309 of 309; counted from his SW
  tile only 246 of 249 fit]. His hit lands on the cast
  tick: a bolt shown as 1195 splats then 20 of 20 [OFF], 53 of 54 [GM], and the hitpoints stat drops that tick [OFF
  t642]; the game draws the splat after the flight, the sim on the cast tick. Under Protect from Magic every bolt shows
  85 (93 of 93 [OFF]): the prayer is read on the cast tick.
- Geerin: ranged, spear 1192 launch 41, heights 250 -> 146, slope 15, progress 11, end = 46 + 5 x that distance
  from his SW tile (1 -> 51 ... 11 -> 101) [OFF 218 of 218, GM 527 of 527 aimed at the recorder; edge distance fits 152 /
  71]; the hitsplat on attack + floor(end / 30) (56 -> +1 52 of 52 [OFF],
  66 -> +2 [OFF], 101 -> +3 [GM]).
- Skree and Geerin attack within 10 tiles (edge distance) and step toward the player otherwise: Skree's 37 steps [OFF]
  all started 11..15 away, none from 10 or less; Geerin stepped from 11 to 10 and threw [GM t1009, t1035].
- They fly over each other and over her (the wiki stacks Kilisa with her for chinchompas), so they do not block npcs.

## 6. Death

Kree'arra is removed 4 ticks after her death seq (9 of 9 [OFF], 80 of 80 [GM]); a bodyguard 2 ticks after its own (27 of
27 [OFF]). The seqs are longer (426 / 167 cycles [CACHE]). Killing her wins the run with bodyguards still alive.

## 7. Recorded kills replayed (tests "recorded kills tick by tick")

- [GM] t1028..1040 (sim tick = t - 1028, Door start, the player attacking her, the recorded knockback on t1034 forced):
  her tornado ticks, end cycles and landing ticks, the push, the bodyguards' appearance tick and tiles, Skree's and
  Geerin's projectiles on t1034 / 1039 (Geerin aiming before the push, then stepping on t1035), Kilisa's path and her
  swing on arrival all match.
- [OFF] t1073..1089 (sim tick = t - 1073, South-west corner, the first click on t1077): her first tornado (end 132), her
  one step on t1077, the end-124 tornadoes after it, Geerin's end-66 spears and their landing, Kilisa's path and swing,
  Skree's path and arrival cast (end 146) match. This kill is a respawn in an occupied room (Skree came 3 ticks later
  than the other two), so Skree's start tick is not compared.
- Fixed by this check: the knockback was on the landing tick (it is on the attack tick), the bodyguards were there and
  walking from tick 1 (they appear at +5), guards did not attack on the tick they stepped into range, Skree's range was
  the whole room (10) and his hit landed after the flight (on the cast tick), she did not throw the first tornado while
  untargeted, the push came before Geerin aimed, and no hit / miss / stunned gfx or their sounds were drawn.

## 8. Options, practice, setups

Options: Start (Door / South-west corner), Bodyguards (on), Knockback (on). Practice: "Back to the start", the actions
"Heal Kree'arra" and "Knock back on the next tornado". Presets from Kree'arra/Strategies: Tumeken's shadow with ancestral
(the recommended magic setup) and Bow of Faerdhinen with Masori (the chinchompa setup's armour and its bow); items with no
effect here (keys, teleports, bones to peaches) are anglerfish. Unit tests carry only the hand item rows, so the shadow
preset's kill test uses another staff.

## 9. UNVERIFIED

- Her melee: no recording has it. When it starts (her first attack after the player stops targeting her) and that it
  lands on the attack tick are the sim's; the style is the wiki's "Magical melee" (Protect from Melee blocks it, the roll
  is on magic); a recording of a player attacking a bodyguard with her alive would settle it.
- Her prayer read on the attack tick (with the roll): Protect from Missiles was on through every tornado of both
  recordings; a recording with a late prayer switch would settle it.
- Magic accuracy: the npc side of the roll uses her ranged level and bonus.
- The knockback is a flat chance (measured; no tie to the roll found). A push straight north or south is unrecorded.
- Not attacking with the player under her: 3 recorded ticks under her [OFF], none on an attack tick.
- Shouts: she says "Kraaaw!" twice [OFF] and "Skreeeee!" twice [GM], too few to time; the sim has none.
- Which player actions end the player's attack on her (and so start her walk) is the engine's; [OFF] item clicks
  were followed by her walk on some ticks and not on others.

## 10. Needs from the engine

- A hitsplat delay: Skree's hit lands on his cast tick but the game draws its splat after the bolt's flight (146 cycles
  at distance 10); the sim draws it at once.
- Elemental weakness rows for the bodyguards (wiki infobox: 30% weakness on all four, air on Kree'arra's page);
  `src/shared/npcstats.ts` has only 3162.
- Venom immunity is data only in the engine (3162 is marked immune).
