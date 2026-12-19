# Great Olm (Chambers of Xeric)

Code: `src/content/olm/` (export `olmEncounter`). Numbers live in `data.ts` with their source.

## 0. Sources

| recording | world / rev | team | mode | rises |
|---|---|---|---|---|
| `replays/bosses/cox/OSRS-COX-CM.bin` | official, 240 | trio | CM | 3 |
| `replays/bosses/cox/OSRS-COX-CM2.bin` | official, 240 | trio | CM | 3 |
| `replays/community/bosses/cox/OSRS-CoX-820-rev234-GridMaster.bin` | Grid Master, 234 | 4, scaled 54 | normal | 9 |
| `replays/community/bosses/cox/OSRS-CoX-843-rev234-GridMaster.bin` | Grid Master, 234 | solo | normal | 3 |
| index rows recording 3285, recording 3282 (rev 234), recording 3389 (rev 235, CM) | Grid Master | solo | | 3 each |
| `replays/bosses/cox/OSRS-COX-CM3.bin` | official, 242 | trio | CM | 3, two raids |
| `replays/bosses/cox/OSRS-COX-Solo.bin` | official, 242 | solo | normal | 3 |

- The one official normal-mode file (Solo, rev 242) mis-decodes npc updates and projectiles: only its chat,
  spotanims on you and map anims are used. Other normal-mode rules come from the Grid Master files, which keep boss
  timing but boost the player (player damage there is no evidence). CM and CM2 are CM trios whose recorder stood
  outside the chamber (no chat lines reach them): boss-side timing only. CM3 has the chamber's chat in CM: the
  rise, final stand and collapse lines are sent in CM too.
- Wiki Great_Olm oldid 15372769 for stats, max hits and the damage of attacks no recording separates.
- "n/N" = rule held on n of N recorded cases. Ticks are transcript ticks.

## 1. Room and parts

- Template region 12889, plane 0. Floor x 3228..3237, y 5730..5748 (rows 5730 and 5748 partly open).
- Olm sits in the west or east wall and swaps every rise (27/27); first rise west in 6 of 7 files
  (setup "First rise"). The start camera faces that wall's head (`cameraTarget`: no npc is up before the rise).
- Every part is a loc (shape 10, rot 3 west / 1 east) animated with loc anims; the npcs only carry hits and
  headbars (their model 32709 is a box of 254-alpha faces, drawn invisible and still clickable).

| part | locs spawning / alive / cave | loc W | loc E | npc W | npc E |
|---|---|---|---|---|---|
| head | 29880 / 29881 / 29882 | 3220,5738 | 3238,5738 | 3222,5738 | 3239,5738 |
| left claw (melee) | 29883 / 29884 / 29885 | 3220,5743 | 3238,5733 | 3223,5743 | 3238,5733 |
| right claw (mage) | 29886 / 29887 / 29888 | 3220,5733 | 3238,5743 | 3222,5733 | 3239,5743 |

- Npcs: head 7551 -> 7554, left 7552 -> 7555 (dying 7557), right 7550 -> 7553 (dying 7556), fire 7558.
- The head stands 2 tiles inside the wall: no melee reach without a halberd; the claws touch the floor edge.
- Idle loc seqs loop 99 times (cache frameStep = frame count, maxLoops 99, 60 cycles each): the fight re-sends
  an idle after 90 quiet ticks.
- The boss select stage spawns the head npc 7554 (the invisible pick box) and draws the alive head loc 29881 over
  it on its def anim, facing south (`lobbyLocId`).

## 2. Phases

- Rises = 3 + floor(scaled party / 8): solo 3 (5/5). The last rise is the claw phase with every power, enraged
  head seqs and the heal sign; when both claws die in it the head stays for the final stand.
- Power per earlier rise: acid, flame or crystal, never the same twice in a row (13/13); message on the rise
  tick for every rise but the last, the first included (official CM3 and solo: 3/3 first rises, Solo t1580; the
  Grid Master files lack it on the first rise only, 9/9 later ones).
- Rise S (27/27): spawning npcs and locs; spawn anims S+1 (18/27, S+2 9/27); fight npcs and alive locs S+6;
  first head action S+7 on the first rise (7/7), S+10 later (20/20). The sim's first rise is 8 ticks in
  (recorded 7-10 after the barrier).
- Claw death D: death anim D, cave loc D+2, npc gone D+3. Both dead in an earlier rise: head fall 3 (11/20) or
  4 (9/20) ticks after the last, cave loc fall+2, crystal rain fall+6..fall+34, next rise fall+34 (20/20).
- Last rise: the first claw down becomes the dying npc at D+3 with a 30-tick headbar (7/7); the second died
  within 5-20 ticks in all 7, so the regrow is UNVERIFIED (the sim regrows it at full hp). Final stand message
  3 ticks after the second (5/5).
- Kill K: fall seq, cave loc and "As the Great Olm collapses..." at K+2 (5/5) with the exit crystal shattering
  (mapanim 1337 on 3233,5751 delayed 5 cycles, 7/7; sound 3821); chest 30028 at 3233,5751 on K+6 (5/5).

## 3. Hp and damage taken

- Solo: claws 600 (18/18), head 800 (3/3). Wiki stats in `COMBAT`.
- Wiki damage mitigation: 66% off the head's non-ranged, the left claw's non-melee, the right claw's non-magic.
- Head damage before the final stand heals back in one splat 1-6 ticks after the last hit (4/4); the sim heals 3
  ticks after (UNVERIFIED tick) and never lets the head die there.

## 4. The head clock

- Every head action and claw special sits on a 4-tick grid from the first action (all 27 rises). Even slots
  auto, odd slots alternate empty and special (slot 3, 7, 11, ...).
- Auto slot with the player in the facing zone: attack (159/159). Nobody there: turn to the picked zone, and
  make the attack up on the next slot (8/8; only one).
- Odd slots: re-pick the zone and turn if it differs.
- Zones (1,656 autos): front y 5735..5745; south 5730..5740 and north 5740..5748; the east head's left is south,
  the west head's left is north.
- Pick: middle (5734 < y < 5746) vs south (y < 5740) vs north (y > 5740) counts, +1 to the half of a claw hit
  since the last slot; middle when it ties or wins (45/48, 35/35, 11/11, 22/30).
- Every head projectile starts at height 340 facing front, 355 left, 360 right (2,321/2,321), progress 0, angle 5
  (0 for drip and burn); its sound starts 12 cycles in: 3749 for magic, 1784 for every other one (ranged, spheres,
  acid, siphon; 434/434).
- Auto: 1339 magic / 1340 ranged from the side's source tile, start 32, end 46 + 5d (1,606/1,606), splat launch +
  (end - 1) div 30 (399/405). Style switch 1/5 after each head attack (wiki). Max hit 27 / 28 / 29 by rise
  (wiki); prayer cuts it to a quarter (wiki 75-80%; prayed mean 4.4). UNVERIFIED which tick's prayer counts (2
  flips recorded): the sim reads the splat tick.

## 5. Head attacks that replace an auto

- Spheres (6% of attacks, never two in a row): overheads off on the cast (13/13), prayer halved if one was up;
  end 180 (damage +7) for a cast's first target, 120 (+5) for every later one in the same cast (every one-sphere
  cast flew 180, 25/25; every second or third sphere of a cast 120, 22/22 in the party of 4), so solo always 180; the matching prayer on the impact tick blocks it (6/6), else half your hp. The
  impact spotanim (1342/1344/1346) shows on you on the impact tick at height 64 (7/7).
- Phase specials: never in the first 3 attacks of a phase (27/27), then at least 3 attacks apart (2 between; 49 of 135 came 3 on, none sooner; life siphons came 1-3 after the last special, 5/5, UNVERIFIED rule); 1/3 a roll, 1/2 in the
  last rise and final stand, avoiding ones already used this phase (wiki).
  - Acid spray: 7-15 pools on random tiles never yours (35/35), pool on launch + ceil(end/30); pools last 14-15
    ticks; 3-6 a tick on one (279 ticks), shown as poison splats (hitsplat 65); sound 3308 as a pool appears
    (116/117), range 3 (320).
  - Acid drip: pools under you for 20 + flight ticks (recorded pools up to +28; the 20 is UNVERIFIED). A run leaves a
    pool on both tiles it crosses (recorded); the sim drops one on the tile you end each tick on.
  - Fire wall cast T: rows y-1 and y+1 of your row; cast 1347 to the far tile of each row, then 1348 from it to
    each tile d along, end 90, angle floor((10 - d) * 50 / 9) (342/342). The walls' collision lands on W = T+1
    (12/19) or T+2 (7/19), and a player on a wall row then leaps out a row for 7-9 (2/2); the fire npcs show on
    W+2 (17/17); all gone on W+9 (19/19), when a player still between takes 50-65 (wiki; 49 recorded once).
    Dousing (a water spell on a fire, "You douse the flame.") is not modelled.
  - Deep burn: end 46 + 10d; 5 damage the tick after each of 6 burns, 8 ticks apart (9/9); spot 1351 on you at
    height 110 (64/64). The burnt player says "Burn with me!" on each burn (recorded; the sim has no player
    overhead text). Stat drain and spread are not modelled.
  - Falling crystals: the cast carries the cry, sound 324 at the head 12 cycles in (22/22); 11 drops (projectile
    1352, end 60) every 2 ticks from T+1 or T+2 on your tile of that tick (22/22), landing 2 later; each falls from
    one of the 8 tiles around it, height 1000, angle 10, progress 64 (264/264); shatter mapanim 1353 height 10 with
    sound 3821 range 3 on the landing tick (242/242); spotanim 246 on you every 2 ticks T..T+22 (official CM3 and
    solo); 15-20 on it (wiki; recorded 14-20, 6 hits).
  - Crystal bombs: 1-2 (CM trio 1-2 in 7 casts; 4-5 in the party of 4), each a head projectile 1357 start 32, end
    46 + 10d, angle 5, end height 0 (87/87) with sound 3120 at the bomb tile delayed to the landing, range 10, loops 5
    (87/87; the sim plays it once); explode launch + 10 (89/89), mapanim 40 at height 40 with sound 1021 range 10;
    15 per tile inside 3 (a 7x7 area; damage UNVERIFIED).
  - Life siphon (final stand): two safe pools, projectiles end 46 + 10d (10/10), each pool mapanim on the cast
    delayed to the landing then +2 and +5 (3/5) or +3 and +6 (2/5); sap +8 (3/3) for 9-24 off them, the head heals
    5x (wiki).

## 6. Claw specials

- Rotation burst, lightning, swap (last rise: + heal). A special slot while the left claw is clenched waits and
  fires on the first odd slot after the unclench, the next one 4 slots later; a special slot where the head
  turns from an empty zone is used up (CM P3, 11/11). No specials once the left claw is dead
  (UNVERIFIED) or both claws are (51/51 empty slots in the final stand).
- Crystal burst: small crystal on your tile, large T+3 or T+4; still on it the tick before: 17-34 and a shove
  (38/38, 72/72 off it were not); its shatter sound 3821 has range 2 (306).
- Lightning: 4-5 bolts in distinct columns from either edge, one tile a tick (1-2 on the sign tick), sound 3887
  range 3 on every lit tile (9,944); on its tile
  the tick before: 0-17, overheads off and locked, bound (19/19 hit, 86/86 off a bolt not). Lock and bind 8 ticks
  (UNVERIFIED; refusals recorded up to +7).
- Swap (solo): portal from T+2, teleport T+8 ("As you had no pairing... you are taken to a random spot."),
  damage T+9 = 5 a tile moved (recorded 4.3-5).
- Heal sign: hits on the left claw heal it for T+1..T+16.
- Clench: 1/20 of the claw's hp landed in the last 8 ticks, checked on a head action tick (Mod Ash; all 10
  recorded clenches had >= 37 in 8 ticks, the exact window is UNVERIFIED); unclench +44, idle +46 (6/6); never in
  the last rise or with the right claw dead; the right claw dying ends it (4/4).

## 7. Crystal rain

- Between rises fall+6..fall+34 and through the final stand, every 2 ticks: alternately one at your tile (102/102
  solo) and three random tiles (155/155 ticks, solo and the CM trio). Each rock 1357 falls from one of the 8 tiles
  around its target, height 1000 -> 0, angle 10, progress 64, end 120 (1,551/1,551); shadow 1447 on launch,
  explosion 1358 at height 20 on launch + 3 (official 366/366; Grid Master 3 or 4) with sound 1021 range 4
  (1,222); 16-25 under it, 10-16 next to it (wiki; recorded 14-22 under it in 14, 9-15 next to it in 29 - the
  wiki range is kept, UNVERIFIED). In the party of 4 the random drops are 6, not 3 (110/110).
- Mapanim fields: the transcript's map_anim height= and delay= (the index stores them as a = height, b = delay).

## 8. Normal trio practice

- Choose Head Runner, Mage or Melee from the Olm setup. Two AI players take the other roles. **Skipping role** assigns the claw-special crossing to Mage or Melee for all three hand phases. It defaults to Mage, and the AI skips when the chosen role belongs to a teammate.
- The AI Melee opens each hand phase with a Dragon warhammer spec on the melee hand. Trio presets carry a hammer for manual specs. The runner holds the selected side while the set is pending, then starts running when the second auto confirms the set. The skipper stays for the auto before each claw special and then crosses. The special is consumed if the group clears the old facing zone and forces a turn. If the group moves before that auto, Olm can catch it up on the next slot. The room mirrors these moves when Olm changes walls.
- The [team gameplay footage at 28:30-29:20](https://www.youtube.com/watch?v=sACYyrEdD7w&t=1710s) shows mage skipping across the centre tiles, including tanking on the middle tile for flame. The [melee footage at 29:30-30:25](https://www.youtube.com/watch?v=sACYyrEdD7w&t=1770s) shows moving from the ring-finger position toward the thumb, taking the melee-side auto, and crossing to the first safe mage-side tile. The practice opener starts the melee role at the thumb.
- The simulator's replay tests use movement inputs on both walls for each set, record the second auto at tick 23 and the consumed burst at tick 27, then export, import and seek to the result.
- A [normal three-player raid](https://www.runelogs.com/run/1aa8e8f7-d5e4-49b9-8ac2-b315d1fa108f) has a [public Olm replay](https://www.runelogs.com/encounter/6dbd288e-3bdb-4348-b68c-2eb2a07f52a0?tab=Replay) with player positions and hitsplats. On the east wall, the mage took a hitsplat at tick 1553, crossed at 1554, and all three players were on the melee side on the predicted next Olm action at 1556. On the west wall, the mage took a hitsplat and crossed at 1799, and all three were on the melee side on the predicted next action at 1802. Both fit the modeled four-tick grid. The [raw replay data](https://api.runelogs.com/encounter/6dbd288e-3bdb-4348-b68c-2eb2a07f52a0) omits head turns and claw-special casts. A normal-trio packet capture is still needed to verify the exact mage and melee cutoffs and resolve same-tick movement ties.
- In phases 1 and 2 the AI focuses mage hand first. With Mage skipping, AI Melee casts from the far melee side, then switches to melee after mage hand dies. In phase 3 the AI holds the lower hand until both are ready to finish within the regrowth window. The Head Runner keeps its running lane while helping with either hand. During the final head phase both teammates spread out, plan two-tile runs around hazards and attack with ranged.
- Enable **Skip practice overlay** in Preparation for a tile marker and Olm's next action countdown. **Hold middle** shows where Mage can take the auto when Olm could use a flame wall. **Cross now** marks the destination after that auto. If a portal does cast, **Meet at thumb** marks the melee thumb and shows the teleport countdown.
- Trio HP uses estimates of 1,200 per claw and 1,600 for the head. The AI uses Sanguinesti staves with Ancestral, Scythes of Vitur with Torva, and twisted bows with fortified Masori. Teammate damage, supplies and exact opening positions are practice settings.

## 9. UNVERIFIED (open)

No official normal-mode recording with readable npc updates; no recorded regrow; clench window; the 4 right-claw deaths that shifted the
special grid; lightning bind and lock length; acid drip end; bomb and rain damage by distance; deep burn drain and
spread; which tick's prayer decides an auto; max hits per phase.
