# Engine spec: the game tick, input, movement, combat, prayer, consumables

What the simulator's server half must do so a fight plays out tick for tick like the real game. Render-side
clocks, interpolation of animations/projectiles and picking geometry are in `render.md` (sections 2, 10, 12);
this file covers the rules that decide outcomes, and the input path that feeds them.

Evidence tags: [REC] = measured from the recordings transcripts or the rq index (file ids are rq ids:
248 = bosses_OSRS-Colosseum rev239, 4626 = TFA OcellusP1-5raids rev241, 4619 = TFA Ocellus-4raids-02 rev241,
all official/normal); [WIKI page oldid]; [RL path] = RuneLite source (BSD-2,
github.com/runelite/runelite master, fetched 2026-10-28); [PROTO] = the packet recorder's protocol notes.
UNVERIFIED = not proven here; do not hard-code it without a recording check.

## 1. Clocks

- Game tick = 600 ms nominal; real worlds run 0.606-0.618 s and can skip ticks [WIKI Game_tick 15247478].
  The sim uses exactly 600 ms (option: a "world lag" slider is pointless; keep it fixed).
- Client cycle = 20 ms, 30 per tick; animation frame lengths, projectile start/end times and spotanim/mapanim
  delays are in client cycles [WIKI Game_tick: "20 millisecond tick rate" for client-side actions;
  PROTO cache-api SeqType.kt "30 cycles is one game tick"; replays/_index/README.md "client cycles
  (30 per tick)"].
- Client-only actions (opening a right-click menu, switching side tabs, scrolling the camera) take effect on
  the next client cycle and never wait for a tick [WIKI Game_tick].
- Everything that changes game state (walk, attack, prayer, eat, equip, spec) is a packet the server applies
  on its next tick (section 3).

## 2. Order of processing inside one tick

Server model the sim implements (each step cites what pins it):

1. Read every client packet that arrived since the previous tick, per player, in arrival order (section 3).
2. NPCs, in NPC index order: timers, queued hits whose delay has run out, AI (target, attack if the attack
   timer is ready and the target is in range/LoS), one movement step (2 if the NPC runs).
3. Players, in PID order: apply this tick's packets in order (prayer toggles, inventory ops, equip, walk and
   interaction requests), resolve incoming hits whose delay has run out, then interaction/combat and movement,
   then prayer drain and run energy.
4. Send the tick's output: map flag, player info (moves, anims, hitsplats, appearance), NPC info, zone
   updates, stats, run energy, varbits.

Evidence:
- NPCs are processed before players; hence every hit a player lands on an NPC appears one tick later than the
  hit delay tables, and hits on players do not get that +1 [WIKI Hit_delay 15354744 "Processing order delay"].
  [REC 248+4626] Player melee: first hitsplat on the faced NPC 1 tick after the player's attack anim -
  scythe 8056: 70/75 at +1; SGS spec 7640: 14/15 at +1; bludgeon 3298: 111/156 at +1 (the 0-tick rows are
  other sources' hits on the same NPC).
- NPC melee lands on the animation tick (hit delay 0, no processing-order delay) [REC]: Dagannoth Rex
  (npc 2267) attack seq 2853 has a hitsplat on the local player in the same tick in 2219 of 2223 cases
  (6 files: rq 83, 106, 109, 291, 431, 510). Same claim in the packet recorder's notes ("melee lands on
  the animation tick").
- The player's own packets are applied before that player's incoming hits are resolved in the same tick.
  [REC, Rex seq 2853 vs varbit 4118 prayer_protectfrommelee, same 6 files]:

  | protect-melee state | Rex swings | damaging splats |
  |---|---|---|
  | off before the tick, still off | 232 | 84 (36%) |
  | off before, switched ON by a packet processed this tick | 1494 | 52 (3.5%) |
  | on before, switched OFF this tick | 42 | 34 (81%) |
  | off before, on and off again in this tick (ends off) | 54 | 24 (44%) |
  | on before and through the tick | 221 | 13 (6%) |

  So the prayer that counts for a 0-delay NPC hit is the state after this tick's packets. Caveat: 5 of the
  6 files are event worlds (leagues 227, gridmaster 235); the official one (rq 510, rev239) only has the
  player holding the prayer (75 of 79 swings blocked). Event worlds keep boss timing. The wiki states the opposite rule ("attacks are only affected by prayers that were active
  at the start of that game tick") [WIKI Prayer 15378606, 1-tick flicking]; the recordings win for NPC melee;
  re-check on an official same-tick flick before relying on it for other attack kinds.
- A player can move and attack in the same tick [REC 248/4626/4619]: after an attack click with the attack
  timer ready, 33 attacks fired in the same tick as a movement step.
- Order among packets inside one tick follows arrival order (combo eating depends on it: "clicking a regular
  food and then a combo food later in the same tick" [WIKI Combo_eating 15368024]).
- NPC-vs-player movement order (does an NPC step toward the player's tile from before or after the
  player's own step this tick?) is UNVERIFIED: a quick pass over rq 248 Colosseum minions (size unknown,
  ranged AI) gave no clean answer (warbander 12814: step toward this-tick tile 99/143, previous-tick tile
  48/143). The section-2 order implies NPCs chase the tile the player stood on at the end of the previous
  tick. Measure on a melee chaser (Jad healers YtHurKot, Inferno Nibblers) before shipping NPC chase.

## 3. Client input -> packets -> actions

### 3.1 What the client sends
- Walk: `move_gameclick coord=(x, y, level)` (main view) or `move_minimapclick`; only the destination tile is
  sent, the server computes the path [REC transcripts; PROTO MoveGameClick.kt]. `keycombination`: 1 = Ctrl
  (invert run/walk for this one request), 2 = Ctrl+Shift [PROTO MoveGameClick.kt]. [REC 248 t930] a Ctrl
  click while running yields `move_speed=walk` that tick, then `temp_move_speed=walk`.
- NPC ops: `opnpcN npc index`; inventory/prayer/spec: `if_buttonx com=<interface:component>, sub=<slot>,
  obj=<item>, op=N` [REC]. In rq 248: 932 `if_buttonx`, 376 `opnpc2`, 360 `move_gameclick`.
- Every client packet that the transcriber files under tick N precedes tick N's server output; no client
  packet ever appears after `packet_group_start` in a tick block [REC 248: 0 of 3,204 clicks].

### 3.2 When a click takes effect
- A packet that reaches the server before it starts tick N is applied on tick N and its effect is in tick
  N's output - no extra tick [REC 248+4626+4619]:
  - prayer button -> prayer varbit change: same tick 1154 of 1177 (98.0%), next tick 22, +3 1;
  - walk click while idle -> first step: same tick 2360 of 2611 (90.4%), +1 188 (7.2%), +2 14, +3 15;
  - attack click (`opnpc2`) with the attack timer ready (no own attack anim for >= 8 ticks) and already in
    range -> attack anim: same tick 217 of 236 (92%).
  The 2-10% that slip a tick are packets sent within network latency of the server's tick boundary: the
  proxy saw them before tick N's output but the server read them after starting tick N. The sim has no
  network: by default a click before the tick boundary is applied that tick; offer an optional "simulated
  ping" that applies a click on the next tick when it was made less than `ping/2` before the boundary.
- [WIKI Game_tick]: "Each action registered within one tick will start to take place by the beginning of the
  next tick" - i.e. 0-600 ms of perceived delay depending on where in the tick you click.

### 3.3 Several clicks in one tick
- Players do it constantly [REC 248+4626+4619, ticks with walk clicks]: 1 click 2676, 2 clicks 911, 3: 541,
  4: 349, 5: 5, 10: 1. Ticks with 2+ `opnpc2`: 545; walk + attack in one tick: 180.
- Walk and interaction requests replace each other: the LAST one processed wins (it sets the route and the
  map flag). Ticks with 2+ different walk destinations: map flag = last click 327, = first click 57; of
  those 57, 26 show the last click's flag on the next tick (late arrival, 3.2). 87 more had a flag on
  neither click: the path ended short of an unreachable tile (3.4 fallback). 881 had `coord=null` (arrived
  this tick).
- Prayer toggles, inventory ops (eat, drink, equip) and the spec orb are each applied in order, all of them
  [REC 248 t933: a prayer switch and a twisted bow wield in one tick both applied that tick; the prayer
  switch shows as two varbit writes: old prayer off, new prayer on]. On/off of the same prayer in one tick
  nets to the final state (2.).
- Per-tick packet cap: the real server limits how many packets it reads per player per tick; the value is
  UNVERIFIED (10 move clicks in one tick were all sent; whether all were read is unknown). The sim: no cap,
  or a generous 10 per category.
- Re-clicking the NPC you already attack does not reset the attack timer: twisted bow (rapid) gap between
  own attack anims 426 = 5 ticks in 1065 of 1321 gaps although 545 ticks carried 2+ attack clicks
  [REC 248+4626+4619]. Measured attack gaps (weapon speeds): blowpipe 10656 = 2, bludgeon 3298 = 4,
  inquisitor mace 4503 = 4, Venator 9858 = 4, scythe 8056 = 5.

### 3.4 Movement request -> path (server side)
- BFS from the player's tile over a 128x128 grid whose centre's north-east tile is the player's tile; the
  path may never leave it [WIKI Pathfinding 14947485].
- Neighbour order: W, E, S, N, SW, SE, NW, NE; BFS stops at the first requested tile found [WIKI Pathfinding].
- Requested tiles: the clicked tile; for an NPC/loc/player: every tile within melee range of it. Melee range
  of an actor (`meleeReach`, collision.ts): a tile sharing a side with its footprint, never a corner or inside
  it, with no wall on the player's tile toward it; the actor's own tiles may be walk-blocked (the loc under
  Ocellus' P4 3x3) . An object's
  south-west tile must be within 101x101 of the start to attempt pathing [WIKI Pathfinding].
- No path: second search over the 21x21 tiles centred on the clicked tile (or target's SW tile), west-first
  then south-first; pick the tile with a found path of length < 100, shortest path distance, then closest
  Euclidean to the nearest requested tile. None found: no move (tile click cancelled; NPC/player clicks retry
  every tick) [WIKI Pathfinding].
- The path is reduced to its corner tiles ("checkpoints"); only the first 25 are kept, so long paths stop
  early at the 25th [WIKI Pathfinding].
- Between checkpoints the player walks in "follow mode" (NPC-style: diagonal first, then straight) [WIKI
  Pathfinding].
- Following a moving NPC: with one checkpoint left and the target moved, the path is recomputed each tick
  from the current tile; running players can overshoot an approaching target [WIKI Pathfinding].
- An attack click outside range or LoS routes to the side of the NPC's footprint at the start of the tick.
  A follow uses the current footprint. A runner takes both steps before checking range and LoS again, even
  if the first step would be in range [REC Colosseum: 327/358 chase tiles matched vs 295/358 stopping at
  first range; 53/60 clicks matched the starting footprint vs 39/60 the current one]. Unreachable ->
  "I can't reach that!" [WIKI Line_of_sight 15366337].
- A weapon switch drops the target but keeps the queued route and the swing timer.

### 3.5 Steps per tick
- Walk 1 tile per tick, run 2 [WIKI Game_tick] [REC 248: `[run] ... coord=(3174,3429) newcoord=(3176,3429)`].
- A run tick with one tile left moves 1 tile (shown as `[walk]` with `move_speed=run`) [REC 248 t931].
- The map flag clears (`set_map_flag_v2 coord=null`) on the tick the destination is reached [REC 248 t931].

### 3.6 Collision flags (per tile, per level)
[RL runelite-api/src/main/java/net/runelite/api/CollisionDataFlag.java]: wall bits NW 0x1, N 0x2, NE 0x4,
E 0x8, SE 0x10, S 0x20, SW 0x40, W 0x80; OBJECT 0x100; FLOOR_DECORATION 0x40000; FLOOR (e.g. water) 0x200000;
BLOCK_MOVEMENT_FULL = 0x100|0x40000|0x200000. LoS bits are the wall bits << 9: N 0x400, E 0x1000, S 0x4000,
W 0x10000, FULL 0x20000. The flags are built from the cache's map/loc data (terrain blocked tiles + loc
shapes); .

## 4. Movement rules for actors

- Step legality for an actor of size s (s x s footprint, anchored at its SW tile) moving one step (dx, dy):
  [RL WorldArea.canTravelInDirection] checks, against the scene collision flags,
  - x move: the column entering the footprint (all s tiles) for FULL | the opposite wall bit, plus wall bits
    along the new column's inner edges;
  - y move: same for the new row;
  - diagonal: the corner tile for FULL | the opposite diagonal wall, and for size 1 also both cardinal
    components (no corner cutting past a wall/blocked tile).
  The sim implements this exact check (our own code; credit RuneLite in THIRD-PARTY-NOTICES.md).
- NPCs move "directly toward their target and do not detour around obstacles" [WIKI Safespot]; large NPCs
  snag on corners [WIKI Safespot]. Step choice (UNVERIFIED order, standard reading): dx = sign(target -
  nearest footprint tile), dy likewise; try the diagonal; if blocked try the x component, then the y
  component; if all blocked, stay. Verify the fallback order on a recording before relying on a corner
  safespot (Jad/Zuk safespots depend on it).
  An encounter can step an NPC toward the side of the target it stands on (`stepAgainst`): the goal is the tile that
  puts the footprint against the target tile (`sideGoal`; the sector the NPC is in, cut by the diagonals through the
  target, picks the side), reached by the same diagonal, then x, then y choice (`goalStep`), so a body blocked on
  both the diagonal and the straight x step still slides along a wall face when its y step is free. `walkRoute` walks
  an NPC along the tiles a player click on a tile would take (section 3.4), up to a given number of steps.
- 4.1 NPC blocking. NPCs step one at a time in index order, each against the others' tiles as they stand at
  that moment (lower indices have already moved this tick): a step whose newly entered tiles hold another live
  NPC is blocked like a wall and the naive fallback takes the next direction. A dead NPC no longer blocks; the
  player never blocks and is never blocked. Spawns ignore it (Fight Caves healers can spawn on Jad's footprint,
  551 t9155), and NPCs already stacked walk apart, since only entered tiles are checked. An NPC can opt out
  (`NpcSpawn.blocksNpcs: false`, the server's per-npc entity clip, not a cache flag; set on Zuk's glyph and Sol's bee
  swarm and death gib, UNVERIFIED, and on Verzik's exploding nylos, which cross her footprint in the
  ToB transcripts (P2 15 steps by 4 nylos, P3 79 by 10); Sol's light beam crystals and totem keep the default, UNVERIFIED). Evidence, replays/_transcripts/poh/community_minigames_OSRS-FightCaves-3276-rev234-GridMaster.txt
  (all 63 waves, 5085 NPC steps): 68 steps went onto a tile another NPC left the same tick (the leader had the
  lower index in all but one), no two NPCs stepped onto one tile in the same tick, and 16 steps (0.3%) went
  onto a standing live NPC (8 of them the split Tz-Kek pair 3120, 3 Yt-HurKots) - those exceptions are not
  modelled.
  A step of the player onto the tile of a standing size-1 blocking NPC (every tile a step enters, so also the
  middle tile of a run) clears that NPC's block: from the next NPC turn the tile stops blocking other NPCs, until
  the NPC itself moves or a blocking NPC's footprint covers that tile. Leaving a shared tile clears it for
  later NPCs in turn order. A diagonal step does not enter either of the two tiles beside it.
  [REC Colosseum, 7 crossings into a stationary Serpent Shaman: 5 after a run around a pillar corner, 1 after
  the player stood on the tile, 1 after a larger NPC stepped off. A Jaguar Warrior entered the shaman's tile
  18 ticks after the player ran over it and attacked immediately.] UNVERIFIED: crossing a size-2+ NPC (never
  cleared) and a spawn landing on the tile (blocks again).
- Melee range: the two footprints touch on a side, not a corner (axis distances sum to 1) [RL
  WorldArea.isInMeleeDistance]. Halberds/salamanders: range 2 [WIKI Attack_range, not detailed here].
- Distance for range checks and hit delay: Chebyshev, edge to edge [WIKI Hit_delay] [RL
  WorldArea.distanceTo2D: max of axis distances between the closest points].

## 5. Line of sight (ranged, magic, NPC aggression)

- [RL WorldArea.hasLineOfSightTo]: try every candidate tile pair (the other area's tiles visible to this one,
  sorted by distance); one clear line suffices. Per pair: Bresenham-style walk on the major axis in 16.16
  fixed point, start at the tile centre (+0x8000, -1 when the minor delta is negative); at each step test
  the entered tile for LOS_FULL | the LoS wall facing the mover (moving west tests LOS_EAST, etc.), and when
  the minor coordinate changes test that tile for the minor-axis LoS bit. Same tile = visible.
- An encounter can instead ask for one ray (`hasSightRay`): from the closest tile of the first footprint to the
  closest tile of the second (each footprint's tile nearest the other's south-west corner), by the same walk; the
  last tile's own full block does not count. Where the pair search finds no line the ray can be clear.
- Not symmetric in PvM: A seeing B does not imply B sees A [WIKI Line_of_sight: symmetric LoS applies to PvP
  only since 29 Aug 2019]. Safespots exploit this.
- Large NPC: the NPC's closest tile to the player must be in range and LoS for the player to attack without
  moving [WIKI Line_of_sight].
- Other actors block LoS per the wiki text ("blocked by scenery ..., another character"); whether that applies
  to PvM boss arenas is UNVERIFIED - RuneLite's check uses collision flags only.

## 6. Attacks

- Attack timer works like a global cooldown: after an attack the next one waits the weapon's speed in ticks;
  switching to a faster weapon does not shorten the running timer [WIKI Attack_speed 15379352]. Combat spells
  5 ticks, powered staves 4 (shadow and Ayak excepted) [WIKI Attack_speed].
- An attack starts on the tick the click is processed if the target is in range and the timer is ready;
  otherwise as soon as both hold (attack after that tick's movement if now in range) [REC 3.2, 2.].
- NPC attack speed: fixed interval in ticks [WIKI Attack_speed]; TzTok-Jad 8 ticks, melee every 4 ticks
  when adjacent [WIKI TzTok-Jad 15373735]. [REC, npc 3127, 5 event-world files] consecutive Jad attack anims
  are 8 ticks apart (2652 ranged: 11 gaps of 8; 2656 magic: 8 gaps of 8; shorter gaps in the same table are
  other anims/other Jads, so the table is noisy).
- Hit delay (ticks from the attack to the hit being processed on the target; add +1 when the target is an
  NPC, section 2) [WIKI Hit_delay], d = distance:
  - melee 0;
  - bows/crossbows/atlatl: 1 + floor((3 + d) / 6) (d 1-2 -> 1, 3-8 -> 2, 9-10 -> 3); ACB/ZCB spec always 2;
  - dark bow 2nd arrow: 1 + floor((2 + d) / 3);
  - thrown, chinchompas (incl. blowpipe): 1 + floor(d / 6);
  - magic: 1 + floor((1 + d) / 3); Tumeken's shadow: 2 + floor((1 + d) / 3);
  - barrage and thralls measure to the defender's SW tile (longer delays on big NPCs from N/E).
- NPC projectile attacks: the hitsplat tick and the tick the prayer is read differ per attack; take both from
  recordings per attack. Known [REC]: Vorkath 8061 proj 1479 reads prayer at CAST,
  Scurrius 7222 proj 2640/2642 at IMPACT; TzTok-Jad ranged seq 2652: splat 5 ticks after the
  anim, prayer read at IMPACT or the tick before (margin 11.2, 24 flicks, 5 event-world files); Jad magic seq
  2656: not enough single-splat samples to decide (UNVERIFIED). Wiki: Jad, Nightmare and Verzik attacks are
  "calculated shortly after the start of their attack animation"; Scurrius and Leviathan "only ... when their
  projectiles reach the player" [WIKI Prayer]. Model each attack as {anim tick, roll tick, prayer-read tick,
  splat tick}.
- Damage cap at roll time: almost all NPC attacks cap the rolled damage to the player's current HP when the
  damage is first calculated, so healing between roll and impact ("tick eating") survives; exceptions: PvP
  attacks, TzKal-Zuk, Maiden. Jad's magic attack has no delay when adjacent [WIKI Tick_eating]. The sim keeps
  roll tick and apply tick separate per attack and stores `capped = min(roll, hpAtRoll)` unless the attack is
  flagged uncapped (Zuk).

## 7. Accuracy and max hit (players attacking NPCs) [WIKI Damage_per_second/Melee 15371684,
/Ranged 14906132, /Magic 15321382, Maximum_melee_hit 15382973]

- Melee effective strength = floor((floor((Str + boost) * prayer) + style + 8) * void), style +3 aggressive,
  +1 controlled; NPC +1. Max hit = floor((effStr * (strBonus + 64) + 320) / 640), then * target gear bonus
  (slayer 7/6, salve 7/6 or 1.2, not stacked), floor.
- Melee effective attack = floor((Att + boost) * prayer) + style (+3 accurate, +1 controlled) + 8 (void 1.1);
  attack roll = floor(effAtt * (stab/slash/crush bonus + 64) * gear bonus).
- Ranged: effective ranged attack/strength = floor((floor((Rng + boost) * prayer) + style + 8) * void);
  max hit = floor(floor(0.5 + effRngStr * (rngStr + 64) / 640) * gear bonus); attack roll =
  floor(effRngAtt * (rngAtt + 64) * gear bonus). Twisted bow modifiers go into gear bonus.
- Magic: max hit from the spell/weapon and damage %; effective level = floor((Mag + boost) * prayer) (void
  1.45) + 3 accurate / +1 longrange on powered staves + 8; accuracy roll = floor(eff * (magicAtt + 64) *
  gear bonus).
- NPC defence roll = (NPC defence level + 9) * (style defence bonus + 64); vs magic: (9 + NPC magic level) *
  (NPC magic defence + 64).
- Player defence roll (NPCs attacking players) = effective defence * (style defence bonus + 64), effective
  defence = floor((Def + boost) * prayer) + 3 defensive / +1 controlled + 8 [WIKI DPS/Melee step 5-6]; for
  magic the player's defence level mixes 70% Magic / 30% Defence (UNVERIFIED here, from memory of the wiki;
  fetch `Magic_defence` before coding).
- Hit chance: both sides roll uniformly in [0, A] and [0, D]; hit if attack roll > defence roll. Closed form:
  A > D: 1 - (D + 2) / (2 * (A + 1)); else A / (2 * (D + 1)). On a hit, damage is uniform in [0, max]; the wiki
  DPS formula assumes a 0 on a successful hit becomes 1 [WIKI DPS/Melee step 8] - UNVERIFIED in-game, keep a
  flag. NPC attack roll = (attack-style level + 9) * (attack bonus + 64) (standard form, UNVERIFIED here).
- Protection prayers: 100% vs NPCs, 40% vs players [WIKI Prayer]. Bosses that ignore or scale prayer (Zuk,
  Sol Heredit, Ocellus) are per-attack flags taken from their own spec.

## 8. Prayer

- Activation: a prayer clicked before tick N is on during tick N's player processing and shows in tick N's
  varbits (98%, 3.2) and protects against an NPC melee resolving that tick (2.). Switching from one protection
  prayer to another writes two varbit changes in one tick (old off, new on) [REC 248 t932-933].
- Varbits: `prayer_allactive` 4101 (bit mask), `prayer_protectfrommagic` 4116, `prayer_protectfrommissiles`
  4117, `prayer_protectfrommelee` 4118 [REC 248]; `quickprayer_selected` 4102. Overhead icon in appearance:
  0 melee, 1 ranged, 2 magic, -1 none ([REC 248 t932 overheadicon=2 after
  Protect from Magic]).
- Drain [WIKI Prayer]: each tick add the sum of active prayers' drain effects to a counter; while counter >
  resistance, lose 1 point and subtract resistance (can lose 2+ in one tick). Resistance = 60 + 2 * prayer
  bonus. No drain for a prayer on the tick it was activated (that is why 1-tick flicking is free).
  Drain effects: protection prayers, Eagle Eye, Mystic Might 12 (1 pt / 3 s at bonus 0); Piety, Rigour,
  Augury 24 (1 pt / 1.5 s). Seconds per point = 0.6 * resistance / total effect.
- Offensive prayers multiply the effective level (Piety +20% att / +23% str / +25% def; Rigour +20% rng att /
  +23% rng str / +25% def; Augury +25% mag att and def, +25% def, +4% magic damage; Eagle Eye/Mystic Might
  +15%) [WIKI Prayer table]. They count on the tick the player attacks; same-tick activation for offence is
  UNVERIFIED (wiki says it does not count; 2. suggests it does - check on an official recording).
- At 0 points all prayers switch off.

## 9. Eating, potions, combo food [WIKI Food 15373716, Combo_eating 15368024, Potion 15351958]

- Two independent timers: food delay and potion delay; also the attack timer.
- Standard food: eat delay 3 ticks; if the attack timer is running, +3 ticks to it. If the weapon is already
  ready, eating adds nothing.
- Karambwan / gnome food / halibut: attack delay +2; can be eaten in the same tick after a normal food (combo):
  shark then karambwan in one tick heals both, attack delay 3 + 2 = 5.
- Non-barbarian potions: own 3-tick potion delay, add no attack/eat delay, so food + potion + combo food in
  one tick is legal (marlin, brew, halibut = 60 HP at once). Barbarian mixes use the food timer.
- Effects apply in the tick the click is processed: [REC 248 t255] eat click -> "You eat the shark.", eat
  anim 829, inventory slot cleared and the HP stat update all in tick 255; anglerfish eaten 3 ticks later
  (t258) was accepted. The t254 click on the same shark produced nothing (cause unverified: late packet or a
  lock). Combo eating is not in our own recordings (no karambwan click in the index): UNVERIFIED by [REC].
- Order matters: food then combo food in that order inside the tick (packet order, 2.).
- Potions acting over time (`ConsumableDef.timed`, `tickTimed` in `src/engine/consumables.ts`, once a tick):
  the Chambers of Xeric overload boosts Attack, Strength, Defence, Ranged and Magic by 10% + 4 / 13% + 5 /
  16% + 6 on the drink and again every 25 ticks for 500, hits for 10 on drink + 3, 5, 7, 9, 11, and at 500
  puts the stats back to their levels and heals 50 [WIKI Overload_(Chambers_of_Xeric) 15188136, Overload_(-),
  Overload_(+); REC replays/bosses/cox/OSRS-COX-Solo.bin: a (+) drunk at t325 hit 10 at t328, 330, 332, 334, 336,
  reboosted at t350, 375, 400, and ended at t825 with stats at their levels and hitpoints back up 50]. Refused at 50
  hitpoints or fewer, and while any overload runs. UNVERIFIED: that refusal and its line (no recording drinks at 50
  or less) and the hits leaving 1 hitpoint at least. The prayer enhance restores a Prayer point every
  floor(500 / n) ticks, n = floor(level / 2 + 31) [WIKI Prayer_enhance_(+), a developer quote; 6 ticks at 82+, and
  the recording's rate varbit reads 6]. Pre-pot starts an overload's boost and timer
  without its hits. A death drops running timed potions without their end.
- Divine potions cost 10 hitpoints (never below 1, shown as a hitsplat) and are refused at 10 or fewer with
  "You need more than 10 hitpoints to survive the power of a divine potion." [WIKI Divine_potion 15413456].
  The forgotten brew restores Prayer by 2 + 10% of the base level, up to 5% over it (103 at 99) [WIKI
  Forgotten_brew 15400934]. Xeric's aid (12% + 2 Hitpoints, 18% + 2 Defence, -9% - 2 offence at the standard
  strength [WIKI Xeric's_aid 15385394], the (-) and (+) strengths on their wiki pages; REC replays/bosses/cox/OSRS-COX-Solo.bin: a (+)
  gave Hitpoints +19, Defence to 123, offence 120 to 104) and the revitalisation (+) (11 + 30%; Prayer 0 to 40 at
  99 in the same recording) are instant effects.
- Stamina potion: +20% run energy and a 200-tick stamina effect (10.), a new dose starts it over [WIKI
  Stamina_potion 15397662]; the Egniol potion also restores Prayer floor(level / 4) + 7 and 40% run energy with
  the same effect [WIKI Egniol_potion 15214950]. Surge potion: +25% special attack energy, refused for 500 ticks
  after a dose (the refusal line is not printed) and never pre-potted [WIKI Surge_potion 15328559]. Extended
  anti-venom+ only uses a dose: the player is never poisoned or venomed in the sim.

## 10. Run energy [WIKI Run_energy 15359614]

- Stored 0..10000 (`update_runenergy energy=9914` = 99.14%) [REC 248].
- Drain per tick spent running (2-tile tick): floor(60 + 67 * clamp(weight, 0, 64) / 64) * (1 - agility / 300);
  stamina effect -> floor(0.3 * x); ring of endurance -> floor(0.85 * x). A 1-tile step with run on costs
  nothing. At 0, run switches off.
- Regen per tick when not running: floor(agility / 10) + 15; full graceful floor(1.3 * R).
  [REC 248, Agility 88]: +23 per tick in 773 of 1,086 updates (R = 8 + 15 = 23), -89 per run tick in 217
  (consistent with floor(60 + 67w/64) = 126 at ~63 kg; weight not checked).

## 11. Hitsplats and what the client shows when

- The hitsplat for damage resolved on tick N arrives in tick N's player/NPC info with its value and type;
  types 12/13 = block (0), 16/17 = damage, 6 = heal [REC 248: `[hit] id=16,
  value=34`]. The client draws it as soon as the info is decoded; an optional per-splat delay is in client
  cycles (index column `a`) [replays/_index/README.md]. Display duration comes from the hitsplat config in
  the cache (UNVERIFIED value; decode it).
- The HP bar update (`headbar id=0, fill=..`) comes in the same info block [REC 248].
- Animations, spotanims and projectiles start from the tick's info/zone packets with cycle delays; draw them
  per `render.md`.
- Seq frame sounds (seq op 14) are the client's own, not server packets: each actor's action seq, movement seq
  and spotanims, every mapanim and projectile sound a frame's entry as it is entered (frame 0 never at the
  seq start; a frameStep loop sounds the frame it steps back to). Several on one frame = one picked by weight
  (roll 1..100); range 0 = local, heard only from the local player's own seqs; else an area sound with the
  entry's range and size on the actor's tile. The
  engine adds them to each tick's snapshot for that tick's 30 cycles (`src/engine/seqsound.ts`); encounters
  emit only the server's sounds. The client's weighted pick uses Math.random; the sim hashes the cycle so
  replays stay deterministic.

## 12. Why browser sims get dead clicks, and the design that avoids them

Observed in the current Ocellus sim: clicks that do nothing. Likely causes (each is a design rule below):

1. Input polled per frame or per tick instead of taken from events: a press and release between two polls is
   never seen; a second click in the same frame overwrites the first. -> Handle `pointerdown` events; every
   event goes into a queue.
2. Acting on `click` (fires on release, suppressed if the pointer moved between down and up, and after a
   drag threshold) instead of on press. -> Act on `pointerdown` (button 0 left, 2 right with a menu); the real
   client acts on press (UNVERIFIED from recordings; matches play experience). Call `preventDefault`, set
   `touch-action: none` and `user-select: none` on the canvas.
3. Hit-testing against tick positions while the screen shows interpolated positions (or against the frame
   after next). -> Resolve the target at the moment of the press against the frame on screen: keep the last
   presented frame's pick data (projected hulls / triangle ids of each actor, tile under cursor); `render.md`
   12.3 item 6.
4. A pending-action slot that the tick clears: a click that lands while the tick runs, or just after the tick
   read the slot, is lost. -> Queue of packets stamped with `performance.now()`; the tick drains every packet
   stamped before its boundary, in order; later ones wait for the next tick. Nothing is ever cleared unread.
5. One slot per action kind, so prayer + eat + walk in one tick collapse to one. -> Separate semantics per
   packet: walk/interaction = last wins, prayer/inventory/spec/equip = all apply in order (3.3).
6. Overlays eating events: DOM UI (tabs, orbs, inventory) over the canvas with its own handlers, or a
   pointer-capture/transition state that swallows the event. -> One input layer for canvas and UI; UI hit
   regions are tested first, misses fall through to the 3D pick.
7. Coordinate mapping: CSS scaling and devicePixelRatio not applied, so the pick is offset by a few pixels on
   high-DPI screens. -> Map `clientX/Y` through `getBoundingClientRect()` and the canvas's backing size.
8. Tick timer on `setInterval` / tied to rAF: throttled or stopped in background tabs and jittery under load,
   so "the tick" fires late and clicks land in the wrong tick. -> Tick scheduler on an accumulator against
   `performance.now()`, checked every rAF and by a 50 ms backup timer; a missed tick is caught up, packets keep
   their stamps.
9. Menus: right-click opens a menu at press; the chosen option sends the packet on its press. Left click =
   the top menu entry computed from what is under the cursor on the current frame.

## 13. Tick loop pseudocode

```
const TICK = 600, CYCLE = 20
state: tickNo, tickStart (performance.now() of the last processed tick), npcs[] (index order),
       player, inbox (FIFO of packets)

packet = { t: performance.now() at pointerdown/keydown, kind, ...args }
  kinds: WALK{x,y,ctrl}, OPNPC{index,op}, PRAYER{id}, QUICKPRAYER, INV{slot,op,obj}, EQUIP{slot},
         SPEC, RUN_TOGGLE, IF_BUTTON{com,op}

onInput(evt):                       // pointerdown / keydown; never from rAF polling
  target = pickOnPresentedFrame(evt)            // UI first, then 3D actors, then tile
  if target: inbox.push(packetFor(target, evt.timeStamp mapped to performance.now()))

frame(now):                         // requestAnimationFrame, up to 144 fps
  while now - tickStart >= TICK:    // catch up at most 5 ticks, then resync
    tickStart += TICK; runTick(tickStart)
  alpha = (now - tickStart) / TICK  // 0..1 for movement interpolation
  cycle = (now - t0) / CYCLE        // fractional client cycle for anims/projectiles
  render(alpha, cycle)              // never mutates game state

runTick(boundary):
  tickNo++
  pk = inbox.takeWhile(p => p.t < boundary - simPingHalf)     // arrival order
  // 1. world: arena timers, scripted boss events
  // 2. NPCs
  for npc in npcs:
    npc.timers--, queue
    for hit in npc.hits where hit.applyTick == tickNo: applyDamage(npc, hit)   // player hits land here
    npc.ai(player)                  // choose attack; if timer ready & range & LoS:
                                    //   anim now; roll at attack.rollTick; read prayer at attack.prayerTick;
                                    //   push hit on player {applyTick = tickNo + delay, capped at hp at roll}
    npc.step()                      // dumb step toward target (section 4); size-aware collision
  // 3. player
  for p in pk:
    switch p.kind:
      PRAYER/QUICKPRAYER: toggle now (mark activatedThisTick for drain)
      INV (food/potion/equip): apply now if its own timer allows; set timers (9.)
      SPEC, RUN_TOGGLE, IF_BUTTON: apply now
      WALK:  route = bfs(player.tile, {x,y}); interaction = none; flag = route.end   // last wins
      OPNPC: interaction = {npc, op}; route = pathToRangeOrLoS(npc)                  // last wins
  for hit in player.hits where hit.prayerTick == tickNo: hit.blocked = protects(player.prayers, hit.style)
  for hit in player.hits where hit.applyTick == tickNo: applyDamage(player, hit)    // after packets
  tryAttack()                       // in range & LoS & timer ready -> anim, projectile,
                                    //   push hit on npc {applyTick = tickNo + hitDelay(d) + 1}
  movePlayer(run ? 2 : 1)           // along route checkpoints; clears flag on arrival
  tryAttack()                       // may fire after moving into range this tick (2.)
  drainPrayer(); runEnergy(); attackTimer--, foodTimer--, potionTimer--
  // 4. snapshot for the renderer: prev/cur tiles per actor, new anims/spotanims/projectiles with
  //    start cycles, hitsplats, headbars, varbits
```

Notes on the loop:
- `hit.prayerTick` lets one attack read prayer at CAST and another at IMPACT (6.); for melee
  `prayerTick = applyTick = attack tick` and it runs after the player's packets (2.).
- Determinism: one seeded PRNG consumed in a fixed order (NPCs by index, then player) so a recorded input log
  replays the same fight; store the input log with tick numbers for "replay my attempt".

## 14. Input queue design

- One `InputQueue` owned by the sim, filled only by event handlers (pointer, key, UI). Each entry: `{t, kind,
  args, frameId}` where `frameId` is the presented frame used to resolve the pick (debug: show it).
- Drain at the tick boundary: all entries with `t < boundary` (minus the optional simulated half-ping), in
  insertion order; the rest stay. Nothing is dropped except by explicit game rules (eat timer, unreachable).
- Semantics by kind: route/interaction requests replace the previous one inside the tick and across ticks;
  prayer, inventory, equipment, spec, run toggle all apply in order. Duplicate prayer toggles in one tick are
  applied literally (on, off -> off).
- Immediate client feedback (as the real client does locally, without waiting for the tick): the yellow/red
  click cross at the press point, the map flag drawn at the clicked tile (server tile replaces it at the
  tick), the prayer icon highlighted in the tab, inventory item greyed - so the player sees every click was
  taken. Feedback never changes game state.
- Keyboard: F-key tab switches are client-only (instant); hotkeys that act (e.g. prayer/eat binds) enqueue
  the same packets as the click.
- Debug overlay (dev option): per tick, list the packets applied and the ones carried to the next tick; this
  is the tool that proves "no dead clicks".

## 15. Open checks before shipping each boss

- NPC chase order (2.) and the diagonal-blocked fallback (4.) on a melee chaser recording.
- Same-tick prayer activation on an official recording, for melee and for one projectile attack.
- Jad magic prayer-read tick; Zuk, Sol Heredit and Ocellus per-attack {anim, roll, prayer, splat} tables.
- Combo eat in a recording (none indexed yet).
- Magic defence mix for players and the hitsplat display duration from the cache.

## 16. Npc form changes, Attack ops, forced movement, hit results, headicons

Encounter API (`src/shared/encounter.ts`; tests `src/engine/encounterapi.test.ts`, `src/render/forcemove.test.ts`):

- `ctx.transformNpc(npc, fields)` changes an npc's form (`NpcTransform`: npc id, name, level, size, stand / walk
  seqs, combat, flags) and keeps the npc: index, hp and max hp, drained Defence and Attack, poison, freeze, the
  player's interaction and the hits in flight on it all stay. Its action seq is dropped, because a seq of the old
  form's skeleton tears the new model; play the new form's seq after the call. The renderer draws the new def from
  that tick and never poses a movement seq of the old form (`ownMoveSeq` in `src/render/motion.ts`). Use it in place
  of despawn + spawn, which loses the hits in flight and the interaction.
- `ctx.setNpcAttackable(npc, attackable)` gives or takes the Attack op at runtime (`NpcSpawn.attackable`): taking it
  ends the player's attack on that npc and refuses new attack clicks ("npc cannot be attacked"); hits already in
  flight still land. Whether the game lets a swing already started finish is UNVERIFIED.
- `ctx.forceMoveNpc(npc, tile, delayCycles, durationCycles)` is the game's exact move: the npc's tile is `tile` at
  once (collision, distance and the next tick's AI see the end tile); the snapshot carries `ActorView.forceMove`
  (start tile, start and end cycle) until the end cycle and the renderer draws the footprint on a straight line
  between them (`forcedPoint`), standing at the start tile until the start cycle. Facing and seqs are the
  encounter's (play the hop seq yourself).
- Hit results on the player: `HitSpec.onRoll(roll)` is called at prayerTick right after the prayer read and the roll,
  and `EncounterInstance.onPlayerHit(damage, label, ctx, hit)` at applyTick, for every npc hit including prayed and
  0 ones (not for one a `queueHitIf` dropped). `accuracy` is 'hit' or 'miss' for a rolled hit ('always' reads
  'hit'), 'none' when a protection prayer blocked it and no roll was made; no extra rng is drawn, so replays are
  unchanged. A gfx the game sends at the cast (impact or splash) goes in `onRoll` with the flight as its delay
  when prayerTick is the cast tick.
- `ctx.setNpcOverhead` also takes the combined headicons `'ranged_magic'`, `'ranged_melee'`, `'magic_melee'` and
  `'ranged_magic_melee'` (headicons_prayer sprite 440 frames 6-9, checked by eye on the live cache 2026-12-10); the
  Kalphite Queen's grounded form shows `'ranged_magic'`. Display only, as before. The curses `'wrath'`,
  `'soul_split'` and `'deflect_melee'` are frames 10, 11 and 15 of the same sprite (the headicon Nex's npc defs
  11282 / 11280 / 11281 carry, cache op 102).

## 17. Player status effects from an encounter

Encounter API (`src/shared/encounter.ts`; tests `src/engine/playereffects.test.ts`). State lives in the optional
`PlayerState.effects` (and `overheadText`), unset until first used, so fights that never call these hash as before.
Procs run in the player phase after movement (`tickEffects`), with the effect's own hitsplat, no roll, no prayer and
no `onPlayerHit`; Invincible applies.

- `ctx.setPlayerSkill(skill, level)`: current level of Attack, Strength, Defence, Ranged, Magic or Agility (drain,
  restore or a boost), at least 0; it returns 1 toward the base every 100 ticks with the natural restore.
- `ctx.poisonPlayer(damage)`: severity 5 x damage, a proc 30 ticks on and every 30 after, damage
  floor((severity + 4) / 5), one severity less a proc; a weaker poison than the running one does nothing [W Poison
  "Mechanics"]. `ctx.venomPlayer()`: 6 at 30 ticks, +2 a proc, at most 20; it replaces poison [W Venom]. A worn
  serpentine, tanzanite or magma helm keeps both off.
- Cures are potion rows (`ConsumableDef.cure`, `src/engine/items/potions.ts`, Sanfew serum in `facts.ts`): an
  antipoison turns venom into poison starting at the venom's next damage (no immunity), else cures poison and runs
  its immunity; the anti-venoms cure both. A dose never shortens a running immunity.
- `ctx.burnPlayer(stacks, ticks = 40)`: at most 5 stacks, a hit of the stacks held every 4 ticks from 4 ticks after
  the first [W Burn]; burn hitsplat (config 74). Fights with their own burn rules (Xarth) can instead queue hits
  with `HitSpec.splat: 'burn'`.
- `ctx.bleedPlayer(damage, every, ticks = 14)`: a hit next tick and every `every` after, and on every tick the player
  runs, over the next `ticks`; this schedule gives all three wiki totals [W Bleed], its first tick is UNVERIFIED.
  Bleed hitsplat (config 67).
- `ctx.drainRunEnergy(amount)` (100 = 1%), run off at 0; `ctx.setPlayerRun(running, lockUntil?)` sets run and
  refuses the toggle and ctrl-click runs through `lockUntil` (refusal "run is locked", no chat line).
- `ctx.modifyPlayer({ attackSpeedDelta })` adds ticks to every attack and cast delay (at least 1);
  `ctx.delayPlayerAttack(ticks)` adds to the running attack delay once.
- `ctx.sayPlayer(text)`: forced chat; 5 ticks overhead and a public chat line, as the game client does for the
  local player.
- `ctx.restorePrayer(points)` (capped at the Prayer level), `ctx.restoreSpecEnergy(amount)` (10 = 1%).
- `ctx.playerBonuses()`: worn bonuses now; `IncomingHit.maxHit`: a player attack's max hit when it fired.

## 18. Player movement and attack control from an encounter

Encounter API (`src/shared/encounter.ts`, types in `src/shared/engine.ts`; tests `src/engine/playercontrol.test.ts`).
New state is optional and unset until used (`PlayerState.lock`, the player's `forceMove`), so old replays hash the
same; with none of these hooks set no extra rng is drawn.

- `ctx.forceMovePlayer(tile, delayCycles, durationCycles, { seq?, lockUntil? })`: the player's exact move, as
  `forceMoveNpc` (tile at once, `ActorView.forceMove` drawn by `forcedPoint` until the end cycle); the route and the
  attack end, `seq` plays at delayCycles. Through `lockUntil` (default: the tick the slide ends in) walk, attack and
  cast clicks are refused ("forced movement") and the player does not attack. How long the game locks the player
  per mechanic is UNVERIFIED: pass `lockUntil` from the recording.
- `ctx.walkPlayer(tile, untilTick, run?)`: forced walking - a route to `tile` walked (or run) under the same lock
  through `untilTick`; a route left after it goes on at that pace.
- `NpcController.refuseAttack(npc, attack, ctx)`: asked every tick the player is set to attack the npc, before any
  step toward it (where the flying rule is read); a string refuses with that chat line ('' = silent) and ends the
  attack. `PlayerAttackInfo` = style, melee type, weapon id, weapon category, spell id, special armed.
- `NpcController.modifyPlayerAttack(npc, attack, ctx)` is asked as the attack fires, before its rolls (and before
  `boostNextPlayerHit` is spent): `accuracy` multiplies the attack roll, `alwaysHit` passes every accuracy roll with
  no draw, `maxHit` makes a hit its max (single-roll attacks and spells; multi-hit specials roll as usual),
  `alsoHit` (on the attack's target only) lists more npcs the swing or cast hits, each one roll against its own
  Defence at the attack's max and delay, with its own controller's accuracy / alwaysHit / maxHit.
- `EncounterInstance.onPlayerAttack(target, ctx, spell, launch)`: `launch` = style, max hit, the damage rolled on the
  target (all its splats), hit / miss and the landing tick, on the attack tick; `IncomingHit.accuracy` carries hit
  / miss to `modifyIncoming` (a spell or powered staff miss splashes and never reaches it).
- `EncounterInstance.afterPlayer(ctx)`: every tick after the player phase (clicks, attack, movement, timers), so
  `world.player.tile` is the tile the player ended the tick on. A hit queued there with prayerTick = now is read
  on the next tick: queue from now + 1.
- `ctx.takeWorn(slot, 'inventory' | 'away')` takes a worn item off: into the first free inventory slot (null when
  the inventory is full, as the wiki's Chaos Elemental and Chaos Fanatic disarms [W Chaos_Fanatic]) or away,
  returned for `ctx.giveWorn(item, slot)`, which wears it in an empty slot (a two-handed weapon also needs the
  shield slot empty) or else puts it in a free inventory slot ('worn' / 'inventory' / null). With no weapon the
  player fights unarmed.

## 19. Npcs, locs and items from an encounter

Encounter API (`src/shared/encounter.ts`, types in `src/shared/engine.ts` / `scene.ts` / `input.ts`; tests
`src/engine/npcworld.test.ts`, menus in `src/ui/menu/entries.test.ts`). New state is optional and unset until used
(`NpcInternal.venomDamage`, the player's `approach`, `ActorSpotAnim.endCycle`), so old replays hash the same and
no extra rng is drawn.

- Npc poison and venom: `ctx.poisonNpc(npc, damage)` (severity 5 x damage, a proc 30 ticks on, one severity less
  each [W Poison 15421204]) and `ctx.venomNpc(npc)` (6, +2 a proc every 30 ticks, at most 20, venom splat
  [W Venom 15403615]); one timer for both, a poison never downgrades venom (24 April 2024 update). A venom-immune npc
  (`NPC_STATS` `immuneVenom`: infobox "100% resistance" or "Converts to poison") is poisoned at severity 26 instead
  unless it is poison immune [W Poison, note "venom converts to poison"]. Encounters read `NpcState.poisonSeverity`
  / `venomDamage` (a core slowed while poisoned). No weapon envenoms yet (the blowpipe / serpentine helm rolls are
  not modelled).
- `NpcCombat.flatArmour`: taken off every successful player melee / ranged splat at landing, negative adds, never
  below 0; magic, poison and fixed damage ignore it [W Flat_armour 15428520]. The encounter sets it (the
  `NPC_STATS` row holds the wiki value; `withNpcStats` does not fill it in). Secondary effects still read the
  rolled damage.
- `ctx.setNpcDefence(npc, level)` (a form change's reset: `spawn.combat.defence`; drain floors apply to drains
  only), `ctx.setNpcMaxHp(npc, maxHp)` (a form with its own pool; hp kept up to it), `ctx.damageNpc(..., { splat:
  false })` (hp, onHit and death with no hitsplat). A per-npc damage immunity is `modifyIncoming` returning 0
  (poison procs go through it; `damageNpc` does not).
- `HitSpec.defenceStyle` (magical ranged: the attack roll on `style`, the player's defence roll on this style),
  `prayedAccuracy` (the attack roll times this under the matching prayer, with `prayed`), `wrongPrayer` (damage
  times this, floored, while another protection prayer is on; the Nightmare's 1.2 [W The_Nightmare 15429050]),
  `hideMiss` (a missed roll draws no splat; the hit event and `onPlayerHit` still come), `splatDelay` (the splat
  starts that many cycles into the landing tick; hp drops at applyTick).
- Looping spotanims: `ctx.spotAnim(actor, id, height, delay, loopCycles)` / `ctx.mapAnim(tile, ..., loopCycles)`
  loop the spotanim's seq until start + loopCycles (`endCycle`, drawn by the renderer's loop path);
  `ctx.stopSpotAnim(actorOrTile, id)` ends them now.
- Clickable locs: `ctx.setLocClickable({ id, tile, rotation? }, true)` lists the loc in `WorldSnapshot.opLocs`
  (footprint from the loc def, sizes swapped on an odd rotation; no def = 1x1). The world menu shows its def ops
  (loc colour cyan) when the cursor is on the model of a runtime loc (`PickResult.props`, one clickable loc per id; a
  map loc is made one by adding it again with its own id) or the tile under it is in the footprint. A choice sends `oploc`; the player paths to a tile sharing a side with the footprint (no wall between;
  wall-shape reach is not modelled) and on arrival `EncounterInstance.onLocOp(loc, op, ctx)` runs once.
- Npc ops: with `NpcController.onOp` set, an op other than the def's Attack op (else op 2) walks into melee reach
  and calls it once on arrival (also on an npc with no Attack op); without it every op attacks as before.
  `NpcController.onItemUse(npc, { slot, id }, ctx)`: inventory Use, then the npc ("Use X -> Y", the item outlined in
  white) sends `useonnpc`; on arrival the hook runs, else "Nothing interesting happens.". Items on locs, players
  or other items are not modelled; a click on the inventory drops the selection.
- `ctx.giveItem(objId, qty)` (stacks when the obj def is stackable; false and nothing given without room) and
  `ctx.takeItem(objId, qty)` (returns how many). An item with no item row is fine in the inventory: the encounter
  handles its ops (`onPacket` on `inv`) and lists it in `assets().objs` for its name and icon.
- `ctx.setScreenDarkness(level)`: black over the 3D view, opacity 0 (none) .. 255, under health bars, splats and
  headicons. The snapshot carries it as `screenDarkness` only while above 0; it lives outside `World`, so replay
  hashes do not see it. The ui eases toward it 1 per 20 ms, as the game's darkness layer steps its transparency
  (clientscript 5312, one unit per run). `ctx.setScreenDarkness(level, cycles)` is the game's fade overlay instead:
  a linear fade from the shown value to `level` over `cycles` client cycles (0 = at once); the snapshot carries
  `screenFade` (also outside `World`) until a call without `cycles` drops it.
- Not added: ground items (the fight renderer draws no objs), camera shake (no hook in the fight renderer), custom
  hitsplat kinds (the hitsplat sprites cover damage, block, heal, poison, venom, burn,
  bleed only), demonbane weapon bonuses (no demonbane weapon is modelled), attacking a loc (stand an attackable
  npc on it, as the Great Olm does), per-npc special attack drain rules (`modifyPlayerAttack` sees the spec and
  `setNpcDefence` sets the result).

RuneLite files read for this spec (credit in THIRD-PARTY-NOTICES.md when the maths is used):
`runelite-api/src/main/java/net/runelite/api/coords/WorldArea.java` (canTravelInDirection,
hasLineOfSightTo, isInMeleeDistance, distanceTo2D), `runelite-api/src/main/java/net/runelite/api/CollisionDataFlag.java`.
