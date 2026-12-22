# Fortis Colosseum waves 1-11 (then Sol Heredit)

Scope: the wave run that leads to Sol Heredit (`docs/bosses/sol.md`): the arena, the eleven waves, the monsters, the
Fremennik warband, Minimus' modifier offer, and the hand-over to Sol's fight. Code: `src/content/colosseum/`
(`data.ts` every number, `waves.ts` layout and offer, `monsters.ts` one turn per monster, `fight.ts` the flow).
Tags: [WIKI page oldid], [CACHE] (OpenRS2 cache 2746), [REC] checked by tick in our recordings
(`replays/_transcripts/poh/community_bosses_OSRS-Colosseum-1232-rev238-LeaguesVI.txt`, waves 1-3, and
`...-1239-rev238-LeaguesVI.txt`, waves 1-11), [REC all] = counted over every Colosseum transcript there
(`replays/_transcripts/poh/*Colosseum*.txt`, 59 files, 451 wave starts), UNVERIFIED = no source above confirms it (a
third-party simulator's number or observation, or a guess). `S` = the tick the wave's monsters are placed.

## 1. Sources and what each confirmed

- Monster levels and ids [CACHE]: stats of npc 12810-12819 match the wiki infoboxes (shaman 125 hp, jaguar 125, javelin
  220, manticore 250, shockwave 125, minotaur 225, warband 48-50). Max hits and attack speeds [WIKI]: shaman 28 (Serpent
  shaman, the strategy page says 27), jaguar 47 x3, javelin 48, manticore 36 / 31 / 31 (10 ticks), shockwave 56, minotaur
  74, warband 29 / 12 / 14 (6 ticks). Wave compositions and reinforcements [WIKI Fortis_Colosseum/Strategies 15429707].
- [REC 1232]: Minimus (npc 12808) at (1824, 3106) says "Let me know when you want to begin."; the player is at (1824, 3101)
  on wave 1; Minimus is gone at tick 26 and "Wave: 1" plus the adds come at tick 31 (5 ticks later); the warband stands
  archer (1825, 3106), seer (1827, 3106), berserker (1826, 3107) and the shaman on spawn point [35, 37]; the shaman's
  first cast is S+3 and then every 5; "Wave 1 completed! Wave duration: 0:10.20" is 17 ticks x 0.6 after S; Minimus
  reappears 3 ticks after the line, is gone 4 ticks later, and the next wave is placed 5 ticks after that.
- [REC 1239]: a jaguar reinforcement arrives 66 ticks after S (waves 2 and 3, on the south row at y 20 with the player
  south); a manticore's charge animation starts S+7 (first orb S+13).
- [REC all]: the spawn layout, reinforcement rows, every flight, hit tick, death tick and synth in sections 2 and 3 (counts
  next to each value in `data.ts`).

## 2. Arena and flow

- Map square 7216 (28, 48), the same one Sol uses; tiles are quoted in square coordinates `local(x, y)` = (1792 + x,
  3072 + y). Floor x 17-46, four 3x3 pillars with south-west tiles (24, 26), (24, 41), (39, 26), (39, 41) [CACHE]. Sol's
  fence of shield locs is added only when his fight starts, so the waves have all of it.
- Flow: Minimus offers three modifiers (or the wave starts at once with offers off) -> a pick -> monsters placed 5 ticks
  later with "Wave: N" -> reinforcements S+66 unless the wave is already cleared -> the wave is cleared on the first tick
  none of its monsters is left (the tick after the last one went) -> the line -> 3 ticks later Minimus offers the next.
  After wave 11 the pick leads into Sol's fight.
- Spawn layout (`waveSpawns`): archer on a random tile of x 28-34, y 33-39, seer 2 east, berserker 1 east and 1 north
  (REC all: 322 of 322 waves), Quartet's extra 1 east and 1 south of the archer whatever its role (129 of 129); the wave's
  monsters shuffled onto the shuffled twelve spawn points that are more than 4 tiles (Chebyshev) from the player (REC all:
  1144 of 1171 spawns on those twelve, 1 at 4 tiles, none nearer). Monsters take turns in the order warband, manticore,
  shaman, javelin, shockwave, jaguar, minotaur. Warbanders first step on S+2, the rest on S+1 [REC all].
- Reinforcement row (`reinforcementSpawns`): north gate y 48 when the player stood at y >= 34 the tick before, else south
  y 20; each monster on its own x of 31-33, shuffled (REC all: 102 batches, y <= 33 always south, >= 34 always north).
- Practice: Wave 1-11 and Sol jumps (Practice panel), "Take modifier 1-3" (Actions). Hidden option `startWave` and
  `mod_<id>` (a tier or true) start a run on a wave or with modifiers already taken (tests, replays).

## 3. Monsters (`monsters.ts`; the prayer is read at the attack tick unless noted)

| Monster | Attack | Evidence |
|---|---|---|
| Serpent shaman | magic 28, reach 10, every 5; flight 67 -> max(80, 67 + 4 x tiles); hit 3 ticks after the cast (4 from 9 tiles); impact graphic and synth 8339 (delayed by the flight) only on an accurate roll | first cast S+3 and 5-tick cadence [REC 1232]; flights 1907 of 1907, hit ticks, impact / synth 1171 with, 726 without [REC all] |
| Jaguar warrior | three slash hits of 47 each with own rolls on the attack tick, every 5 | [WIKI]; three splats on the seq tick in 112 of 147 [REC all] |
| Javelin Colossus | ranged 48, spearhead 58 -> 90, hit 3 ticks later, synth 8348 delayed 90; every fifth attack is thrown high: aimed at the tile the player held at the end of the next tick, shadow and falling javelin there (and synth 8356) 3 ticks after the throw, blast and hit 6 after, typeless 15-40, ignores prayer, nothing off the tile | [WIKI] every fifth, 40 max; tile 444 of 448, marks 438, blast 433, on-tile damage 15-45 in 102 of 104 (Relentless included), launch graphic delay 60 [REC all] |
| Manticore | charge seq 4 ticks after a throw, the next throw 6 later (10 a cycle); held orbs appear one a tick from the charge and are re-sent every tick, the throw tick re-sends the two left; three orbs on consecutive ticks (ranged / magic either order, about even, melee last; 36 / 31 / 31), each 0 -> 30 and landing 1 tick later; synth 8382 on the throw, 599 on death; a manticore keeps its order all wave; another manticore within 15 tiles and in sight copies the order; a ready one is held back 5 ticks when another throws | [WIKI] orders and maxes; charges 640 of 640, flights 2262, order never changed (253 manticores: 132 / 121) [REC all]; copy and hold-back [WIKI], hold-back length UNVERIFIED |
| Shockwave Colossus | magic 56 every 5; flight 50 -> 76 + 8 x the distance from its centre tile; hit floor(end / 30) ticks after the clap; synth 5774 delayed by the flight on every clap, impact graphic only on an accurate roll | [WIKI] max hit; flights 753 of 753, hit ticks, impacts 593 with / 160 without [REC all] |
| Minotaur | crush 74 every 5, hit 1 tick after the swing, prayer read then [WIKI]; while the player is out of melee reach (diagonals count as in) it heals a monster below 75% hp, centre within 7 tiles and in sight, to full: heal splat on the seq tick, graphic 444 at height 64 on a shaman, 128 on a colossus | hit tick 63 of 64, heal splat 28 of 28, heal graphic heights 4 / 23 [REC all]; prayer read unsettled (4 swings prayed only at +1 took 0, 1 took 24); that a heal replaces an attack on its timer and the jaguar's heal height UNVERIFIED |
| Warband | walks to a slot beside the player (berserker north, archer west, seer east, the Quartet extra south, south as the fallback), two tiles a tick; attacks from the slot only, S+3 berserker / S+4 seer / S+5 archer then every 6 (a Quartet extra on its own role's tick); hit lands 1 tick later; max 29 / 12 / 14; accurate 92% of the time whatever the player's defence; seer synth 7961 every cast, its impact only on an accurate roll | [WIKI] max hits and speed, accuracy ("very accurate regardless of the player's defensive gear"); attack ticks 2716 of 2716, sides 2706 of 2716 own or south, berserker hit +1 in 827 of 887, seer impact 881 with / 83 without, 111 of 119 unprotected attacks hit [REC all]; the Quartet extra's slot UNVERIFIED |

Normal attacks hit their maximum against a warband member's weakness: melee on the archer, ranged on the seer,
magic on the berserker; special attacks keep their own rolls [WIKI Fremennik warband archer / seer / berserker].

A monster takes its first turn on S+1 and cannot attack before S+3. A dead monster is gone 3 ticks after its death seq
(4 for the manticore, shockwave and minotaur) [REC all: 2331 of 2331 / 405 of 405] and blocks other npcs meanwhile.
Monsters walk toward the side of the player they stand on (`sideGoal`: the tile that puts the footprint against the player, diagonal
then x then y, no routefinding: the minotaur is safespottable behind a pillar, as in the game without Red Flag). Wave monsters
block each other: out of reach with a wall-free step, they stepped onto a free target in 2190 of 2383 ticks and onto another
wave monster's footprint in 77 of 4644 [REC]; warbanders neither block nor are blocked (30 of 30) and run two tiles a tick along the
route a player click takes. A monster is in sight along one ray from the player's tile to the nearest tile of its footprint
(`rayLineOfSight`; all 3529 recorded ranged and magic launches [REC]). A body whose diagonal and straight-x steps toward its goal are
both blocked by a pillar still steps straight along the face when that step is free (`goalStep`: the y fallback), and stands when
it is level with the goal row [REC: size 3, 258 slides and 820 stands; size 2, 28 and 170; size 1, 63 and 6].

## 4. Modifiers (`MODIFIERS` in `data.ts`)

First offer: Blasphemy, Relentless, Frailty [WIKI]. Later offers: three of the open ones, upgrades of what was taken
first, then new ones, each shuffled (UNVERIFIED, inferred from four offers); Dynamic Duo from wave 7 [WIKI]. A pick sets
the level for the rest of the run, including Sol's fight (the levels become Sol's tiers).

| Modifier | Simulated as | Not simulated |
|---|---|---|
| Relentless | max hit +1 / +3 / +6 on every wave attack, I and II bypass 33% / 66% of the Defence level, III skips the accuracy roll [WIKI] | rounding of the reduced level |
| Blasphemy | prayer drained by its level per 5 damage of a hit (153 of 192 recorded damaging ticks exact) [REC] | |
| Doom | a stack per damaging hit, death at 15 / 10 / 5, reset when a wave is cleared [WIKI] | |
| Frailty, Myopia | max hitpoints -10 / 20 / 40%, attack range -2 / 4 / 6 [WIKI] | the no-overheal rule |
| Volatility | a dead monster explodes on the tick it is gone: 1 tile round its footprint (2 at II / III), 16-25 typeless, III leaves sand; explosion spotanims by monster family [REC all: 2713 human at death + 3, 2721 manticore + 4, 2722 colossus + 3 / + 4] | the gib npcs; damage range UNVERIFIED |
| Bees! | 1 / 2 / 3 swarms of size 2, move every 12 ticks, 15-20 typeless under the player, 1 hp, respawn after 30 s [WIKI] | |
| Quartet | a fourth warbander of a random role on the south slot, one south-east of the archer | placement UNVERIFIED |
| Mantimayhem | I: every orb is two hits; III: any orb order [WIKI] | II's venom |
| Reentry | a javelin thrown high leaves molten sand (6-8 a tick) where it lands; II / III permanent and also SW and W of it [WIKI] | |
| Dynamic Duo | a second shockwave colossus in waves that have one [WIKI] | |
| Totemic, Solarflare, Red Flag | not offered in the waves | healing totem, orbiting orb, minotaur routefinding (all need engine or Sol-internal code) |

## 5. Sol Heredit

After wave 11's offer the fight hands over to `createFight` of `src/content/sol` unchanged: the waves' monsters, bees and
sand are removed, and Sol's fight reads the run's modifier levels as its own tier options (Frailty and Myopia already
sit on the player). From then on every hook (tick, controllers, packets, hits, practice) is Sol's. The Sol
setup toggle `intro` (throne jump) shares its option id.

## 6. UNVERIFIED summary

The offer order after wave 1; the Quartet extra's attack slot and Reentry placement; Volatility's damage; the manticore
hold-back length; the minotaur's prayer read tick (wiki: the tick after the swing; recordings split) and its heal height
on a jaguar; the warband's exact accuracy (0.92 from the counts in section 3). A prayer-blocked
shaman, seer or shockwave hit always shows its impact here (the engine does not roll accuracy under prayer; in the game a
blocked miss shows none).

## 7. Combat achievements (`achievements.ts`)

Furball (wave 4, no unprayed damage from a manticore; UNVERIFIED reading of "avoidable") and Denied (wave 7, no monster
heals) are judged; waves are counted from the first tick a wave monster is up to the tick none is. Left out: I was here
first! (attacks carry no special flag), One-off (modifiers taken in the run are not in it; no Red Flag), the two speed
tasks, and Sol Heredit's own tasks.
