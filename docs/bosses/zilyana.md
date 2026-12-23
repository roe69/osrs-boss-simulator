# Commander Zilyana

Saradomin's Encampment, God Wars Dungeon. Code: `src/content/zilyana/` (`data.ts` numbers, `fight.ts`, `zilyana.test.ts`).
Sources: two recordings, cache dumps (npc defs, seq lengths, spotanim seqs, region 11602 map), the OSRS wiki as fetched
2026-12-10 (Commander_Zilyana oldid 15410458, Commander_Zilyana/Strategies 15384275, Starlight 15298454, Growler
15298447, Bree 15298452, Flinching 15259611), seq and spotanim names from the game's gameval tables.

Recordings:
- "GridMaster": `replays/community/bosses/gwd/OSRS-Kreearra-801-rev234-GridMaster` (rev 234), 69 kills t5181-6776
  (the file also holds Kree'arra and K'ril). The recorder never prayed and every magic attack on them splashed:
  166 of her attacks, 214 each of Growler's and Bree's, 191 of Starlight's.
- "Leagues": `replays/community/agility/BrimhavenArena/OSRS-Agility-BrimhavenArena-20241209T1036-rev227-Leagues`
  (rev 227, despite its name), 20 kills t10037-11555 with Protect from Magic up: 223 of her attacks, one unprayed cast
  (t10041), the only one of her magic attacks in either file that hit.

## 1. Arena

- Region 11602 (45 << 8 | 82), plane 0. Walkable floor x 2889..2907, y 5258..5275 (19 x 18) from the map's collision.
  The Saradomin altar (loc 26364, 4x4) fills the west wall at (2885..2888, 5267..5270); the entrance is the east
  doorway (loc 26504) at (2908, 5265). Both are clickable (`docs/bosses/graardor.md` 1). The test's collision is this box.
- Starts: Door (2907, 5265), the tile inside the doorway (both recordings enter on it); North-east (2907, 5272), tile 1
  of the wiki Strategies page's Bow of Faerdhinen kiting markers (region local (27, 24)).
- Spawns (SW tiles), the same at all 69 GridMaster respawns: Zilyana (2897, 5269), Starlight (2903, 5261), Growler
  (2896, 5264), Bree (2902, 5274). Spawn angle south in most (Zilyana 41, Starlight 44, Growler 39, Bree 46 of 69; the
  rest west or south-west), so all four face south.

## 2. Npcs

| Npc | id | size | level | hp | att / str / def / rng / mag | speed | max hit |
|---|---|---|---|---|---|---|---|
| Commander Zilyana | 2205 | 2 | 596 | 255 | 280 / 196 / 300 / 250 / 300 | 2 | 27 crush, 20 magic |
| Starlight | 2206 | 2 | 149 | 160 | 120 / 125 / 120 / 1 / 125 | 5 | 15 crush |
| Growler | 2207 | 3 | 139 | 146 | 100 / 101 / 120 / 1 / 150 | 5 | 16 magic |
| Bree | 2208 | 2 | 146 | 162 | 110 / 80 / 130 / 150 / 80 | 5 | 16 ranged |

Zilyana's bonuses [W]: +195 melee attack, +20 strength, +200 magic attack; defence +100 stab / slash / crush / magic,
ranged +100 light, +100 standard, +75 heavy (lowered 29 May 2024). Poison and venom immune (not modelled here: the
engine reads that from `NPC_STATS`, which has no row for her yet). The bodyguards' rows are their wiki infoboxes; the
wiki lists Growler and Bree with +0 magic / ranged attack, used as is. Recorded splats stay under the wiki max hits
(largest: her melee 23 over 104 splats, Starlight 13 over 39).

Seqs [CACHE]: Zilyana stand 6966, walk 6965, melee 6967 (85 cycles), magic 6970 (270 cycles, frame sounds 3883),
defend 6969, death 6968 (445 cycles). Starlight stand 6374, walk 6373, attack 6376, defend 6375, death 6377 (472).
Growler stand 7032, walk 7033, magic 7037, defend 7035, death 7034 (394); its melee seq 7036 is unused (the wiki lists
magic only). Bree stand 4311, walk 4310, ranged 7026, defend 7027, death 7028 (492).

Boss select: lobby npc 2205, size 2; posed stand extent radius 137, top 260 (`standingExtent`, stand seq only).
Showcase seqs 6967 (melee) and 6970 (magic), both on her own framemap 1574.

## 3. Attacks

- Zilyana attacks every 2 ticks (GridMaster 97 of 97 gaps), only from a tile beside her (166 of 166), both styles at
  random: 84 magic of 166 (Leagues 110 of 223), so an even pick. She walks after the player otherwise and cannot
  attack with the player under her.
- Melee: seq 6967, crush [W] up to 27, the splat on the attack tick, synth 2503 to the player (82 of 82).
- Magic: seq 6970, sound 3856 at her tile range 10 (84 of 84), no gfx on her. Rolled and prayed on the cast tick: the
  outcome is sent then. A splash (a miss, or Protect from Magic up on the cast tick: 109 of 109 in Leagues) sends the
  player 1221 at delay 30, gfx 85 height 124 on the player's tile and sound 227 range 2 there, both at delay 56, and no
  splat. A hit sends 1196 at delay 30 and sound 3887 range 3 at the player's tile at delay 56; the one recorded hit
  (Leagues t10041, 10 damage, Protect from Missiles up) landed at t10043 although Protect from Magic went up at t10042.
  10..20 once it hits [W: minimum hit 10; Strategies "10-20"].
- Bodyguards attack every 5 ticks (Growler and Bree on the same tick, Starlight one tick later in GridMaster), each at
  the player. Starlight: seq 6376, synth 3888 to the player (191 of 191), the splat on its attack tick (175 of 191).
  Growler: 1182 on him at height 30, sound 3890 at his tile range 10, bolt 1183 start 35, end 46 + 10 d, slope 5,
  progress 100, heights 50 -> 70 (d = edge-to-edge tiles, 1..8 recorded); a splash sends gfx 85 height 124 on the
  player and sound 227 range 10 at the end cycle (every bolt in both files splashed). Bree: 1185 on him at height 0,
  sound 2693 at his tile range 10, arrow 1190 start 30, end 46 + 5 d (d 1..9 recorded), slope 15, progress 150,
  heights 240 -> 146. Their hits are rolled and prayed on the attack tick (the splash and the player's block seq come
  then, timed to the end cycle) and land on the tick the end cycle falls in: with Zilyana dead, 83 of 118 Growler /
  Bree volleys showed the player's splat at +3 (end 91 / 96), none at +4.
- Flinching [W Flinching]: a hit on her while out of combat delays her next attack to at least hit + 1 (half her speed);
  she stays in combat 8 ticks after she last attacked or was delayed.
- Her hurt synth 3858 goes to the player for each of his hits (306 of 306 splats); 3860 on her death tick (69 of 69).
- Npcs do not block each other here: Starlight moves randomly while under Zilyana [W Starlight], so they share tiles.

## 4. Death

Zilyana is removed 5 ticks after her death seq (GridMaster 69 of 69; the kill message the same tick); killing her wins
the run with bodyguards alive. No bodyguard died in either recording: each is removed when its death seq ends (cache
lengths at 30 cycles a tick, rounded up: Starlight 16 ticks, Growler 14, Bree 17).

## 5. Options and practice

Start (Door / North-east), Bodyguards (on). Practice: "Back to the start", the actions "Heal Commander Zilyana" and
"Magic on her next attack".

## 6. Setups

Wiki Strategies setups, first item per slot (off task: no slayer helmet): Bow of Faerdhinen with crystal armour and
Protect from Magic (the usual kiting setup), Tumeken's shadow with ancestral, imbued Saradomin cape and Protect from
Missiles. Items with no effect here (teleports, keys, bones to peaches) are one more anglerfish. The kill tests swap in
whip / Sanguinesti staff where the unit item table lacks the weapon's row.

## 7. UNVERIFIED and not modelled

- Her magic hit lands 2 ticks after the cast on one recorded hit only.
- Growler's impact gfx on a hit (1184, its cache name; no bolt hit in either file); his and Bree's attack range
  (16 tiles with line of sight, as for Graardor's sergeants); the bodyguards' despawn ticks.
- Not modelled: Starlight's random movement under Zilyana (can move 2 tiles a tick); bodyguard aggression rules in
  teams (one player here); respawns (the bodyguards reappear with her in both files); her idle shouts.

## 8. Needs from the engine

None for this version: the fight uses `queueHit` (with `minHit` and `onRoll`), `projectile`, `spotAnim`, `mapAnim`,
`soundAt`, `sound`, `stepToward` and the controllers as Graardor does.
