# Facing: how actors turn in OSRS, and what the sim does differently

Scope: player and NPC orientation - the step direction, facing an entity, a coordinate or an angle, turn
speed and turn anims, what happens when movement stops, NPCs of size > 1, and timing against the tick and
the client cycle. Each claim cites its evidence; UNVERIFIED marks what is not proven.

Evidence used:
- Behaviour observed in the game client: the per-cycle facing and turn, the per-cycle step movement and
  walk-seq choice, the step direction, the face state and its decoder, the angle maths, the npc-info move
  speed, the appearance seqs and NPC definition ops 103 / 109. The client keeps a target orientation and a
  current orientation (what the model is drawn with), plus idle, walk, run and turn seqs.
- The packet recorder's player-info and npc-info decoders for the names of the face mask fields.
- Recording `replays/_transcripts/poh/bosses_OSRS-Colosseum.txt` (rev 239, official world), traced per
  actor per tick with a scratch script. Ticks below are transcript ticks of that file.

## 1. Units and directions

- Orientation is JAU11: 0..2047, 2048 = full turn. 0 = south, 512 = west, 1024 = north, 1536 = east
  (the step table, section 2).
- The 8 step directions (actor fine x/y vs the next waypoint):
  S 0, SW 256, W 512, NW 768, N 1024, NE 1280, E 1536, SE 1792.
- NPC spawn direction (npc info, 3 bits) indexes the table `{768, 1024, 1280, 512, 1536, 256, 0,
  1792}` = NW, N, NE, W, E, SW, S, SE. The spawn sets target and current at once (no turn), and also stores
  it as the face angle.
- Angle to a point: `(int)(atan2(self.x - pt.x, self.y - pt.y) * 2048/(2*pi))
  & 2047`, in fine units (128 per tile), truncated, not rounded. The recording's `fallbackangle` values match
  this exactly: tick 2484, player at (1828,3103), Sol (size 5) at SW (1823,3103) so centre (1825,3105):
  atan2(3, -2) -> 703, recorded `fallbackangle=703`.

## 2. Per client cycle: how the target orientation is picked

The game client runs this once per client cycle (20 ms, 30 per 600 ms tick) for every player and every NPC.
It picks the target orientation in this priority order; the first that applies wins:

1. Face angle (face type "angle"): applies when mode is TurnOnWalk, or the actor has no queued steps, or it
   is held in place by an anim (a hold counter above 0). Applied once, then cleared.
2. Face coordinate (type "coord", x, z, sizeX, sizeZ): faces the CENTRE of the sizeX x sizeZ rectangle
   whose SW tile is (x, z). Applies when mode is TurnOnWalk or the actor has no queued steps. It is not
   cleared, so it keeps applying while standing.
3. Face entity (type "entity": npc / player / world entity + index + fallbackAngle): applies always, also
   while moving - there is no mode check. Faces the target's live fine position (its centre) recomputed every
   cycle. If the target is not in the client's view it uses fallbackAngle instead.
4. Step direction: only if nothing above produced an angle, the actor has queued steps, the mode is
   CancelOnWalk, and no anim is freezing movement: the direction of the NEXT waypoint, one of the 8 above.
5. Nothing: the target orientation keeps its previous value. The actor keeps facing wherever it last aimed.

If the instant flag is set, current = target at once (no turn) for that update.

The face mask (player info and npc info; npc info bit 0x20 in rev 239) is one block:
a header byte with mode in bits 0-2 (0 = CancelOnWalk, the default; 1 = TurnOnWalk), type in bits 3-5
(0 entity, 1 coord, 2 angle, 3 reset) and instant in bit 6. Reset clears the face state; the orientation
stays where it is (rule 5).

## 3. Per client cycle: turning

After the target is picked, the client turns the current orientation towards it:

```
diff = (target - current) & 2047
if diff != 0:
    dir = diff > 1024 ? -1 : +1            # shortest way round
    current += turnSpeed * dir
    if diff < turnSpeed or diff > 2048 - turnSpeed: current = target   # snap the last step
    if turnSpeed > 0 and pose == idlePose and (turnCycles > 25 or still not at target):
        pose = dir == -1 ? idleRotateLeft : idleRotateRight   (falls back to the walk seq if -1)
    current &= 2047
```

- turnSpeed: players 32 per cycle; NPCs their def's op 103
  (`rotationSpeed`, default 32). turnSpeed 0 = never turns, current forced to 0.
- So a 90 degree turn takes 16 cycles (0.32 s), 180 degrees 32 cycles (just over a tick).
- Turn anims: players get one seq for both directions from the appearance block (the left and right turn seqs are the same "turn" seq, 823 unarmed). NPCs: def op 15 (left) / 16 (right). They play only while the
  actor stands idle and is still turning; the next cycle the idle pose is set again by the movement code.
  A turn smaller than turnSpeed finishes in one cycle and shows no turn anim.
- There is no separate diagonal rule: diagonals are just the 256-step directions, turned through at the
  same speed. A diagonal-to-straight change is 256 units = 8 cycles.

## 4. Per client cycle: movement and the walk seq (facing-related parts)

Step movement runs inside the same per-cycle update, after the target is picked and before the turn:

- Walk-seq choice uses `delta = target - current` (wrapped to -1024..1024), NOT step direction minus
  facing: |delta| <= 256 walk, 256..768 walkRotateRight, -768..-256 walkRotateLeft, else walkRotate180
  (any -1 falls back to walk). Consequence: an actor facing an entity while it steps sideways or away plays
  the FORWARD walk/run once its turn has caught up (the OSRS "moonwalk"/slide); the side and back seqs show
  only while the model is still turning towards the target.
- Speed in fine units per cycle (128 = 1 tile): 4 base; 2 while turning (current != target) and not facing
  an entity and turnSpeed != 0; 6 with > 2 steps queued; 8 with > 3 queued or after an anim held it;
  doubled for a run step, halved for a crawl step. NPCs with def op 109 (rotationFlag false) skip the
  turning slowdown and use 6 at > 1 queued, 8 at > 2.
- At speed >= 8 the walk seqs swap for the run seqs (players: only `run` exists; NPCs: op 114/115), at <= 2
  for the crawl seqs (NPC op 116/117).
- Each step is walked to its own waypoint tile, one by one; a 2-tile run tick is two waypoints, so the actor
  turns at a corner mid-tick. A step more than 288 fine units away snaps.
- Exact move (forcemovement) sets target = its direction and, during the move, current = target (no turn).

## 5. What the server sends (recording, rev 239)

Player (`neat honkers`) and Sol Heredit, Colosseum, ticks 2472-2560:

- Attack click: the face-entity block comes in the same tick as the `opnpc` click (2472: click Sol ->
  `[facing] npc=Sol, fallbackangle=1024`, while the player is running 2 tiles that tick). It persists over
  later ticks with no re-send while attacking; re-clicks sometimes re-send it with a new fallback angle.
- Walk click: `[facing] type=reset` in the same tick as the first step (2475, 2480, 2488, ...). From then
  rule 4 applies: the player faces each step.
- Target dies or despawns while the player is still interacting: the server sends a face ANGLE equal to the
  last direction to the target (348: mager death seq + player `[facing] angle=1632`, same as the face
  entity's fallbackangle 1632 at 337; also 307, 461, 501). The player keeps facing the dead target's spot.
- Loc interactions: on arrival the player gets `[facing] coord=` of the loc, with sizex/sizez for big locs
  (93: rejuvenation pool, sizex=2, sizez=2).
- NPCs chasing face the player while walking: Sol walks south at 2500 and 2505 with face-player active
  (rule 3 beats rule 4). Sol's npc-side face-entity block is re-sent on most ticks the player moves; its
  fallbackangle is computed from the player's tile BEFORE that tick's player move (2481: 1857 matches the
  player at (1827,3102), its pre-move tile; 2483: 1688 matches (1829,3103)).
- NPC spawn: `spawnangle=south` plus `[facing] coord=(1825, 3106, 0), instant=true` in the add tick (2471).
- Sol also sends `[facing] coord=` of the player's tile at times (2529) - why is UNVERIFIED.
- No `walktype=turnonwalk` facing seen in this file; every observed face block is CancelOnWalk
  (the transcriber omits the default). TurnOnWalk behaviour is from the game client's rule only, UNVERIFIED in recordings.

## 6. NPCs of size > 1

- An NPC's fine position is its footprint centre (tile * 128 + size * 64); its waypoints use the same
  offset, so the step direction is the same 8-way direction of its SW-tile step.
- Facing an entity: from its centre to the target's centre (both fine positions).
- Facing a coord: from its centre to the centre of the coord rectangle.
- Turn speed is per def (op 103). Boss defs off the default 32 (current cache): Duke Sucellus 12191 and the
  Hueycoatl 14009 0, Leviathan 8, Dreadnoth 10, Scurrius 50. A 0 npc never turns, so the renderer's instant
  aim (an actor first seen, or the spawn's instant flag) keeps its own orientation instead of aiming at what
  it faces (`Motion.ingest`): the recordings show Duke spawned facing south, and he faces the players there.

## 7. Timing

- Server: face blocks are set during the tick's processing and ride the player/npc info packet of that
  tick; a click processed this tick shows its face block this tick.
- Client: the new state is used from the next client cycle after the packet is read; the turn then runs
  32 (or def) units per 20 ms cycle, independent of the tick. Step movement is also per cycle and lags the
  server by up to a few cycles (walk 32 cycles per tile at speed 4 vs 30 per tick).

## 8. The sim today (read-only review, 2026-10-28)

Engine (`src/engine/engine.ts`, `snapshot.ts`): `player.orientation` / `npc.orientation` = the last step's
direction, updated only while `facing` is null (`stepPlayer` ~748, `stepToward` ~260). `facing` (an actor
ref) is set on `opnpc` (~512) and on an attack (~425), cleared by `clearInteraction` (move click, target
death ~729, despawn ~193). No face coord or face angle exists.
Renderer (`src/render/renderer.ts` ~290-377): per frame, target = direction to the faced actor's lerped
point, else `a.orientation`; `turn()` moves the current angle by `rotationSpeed * cycles` (players 32),
snaps on first sight and on teleport. Position = linear lerp prevTile -> tile over the tick. Walk seq is
picked once per tick in `buildSnapshot` with `walkSeqFor(stepDir - facingDir)`.

## 9. Mismatches and fixes

1. Turning back after a kill. On target death / despawn / interaction end without a move, `facing` goes
   null and the renderer turns the model back to `orientation`, which is the step direction from BEFORE the
   attack. OSRS keeps facing the target's last direction (server sends face angle = last angle, section 5).
   Fix: in `clearInteraction` (or wherever `facing` is cleared without a step), set `orientation` to
   `orientationToward(target centre - own centre)` first; same for NPCs when content drops their `facing`.
2. Runs face the wrong way and cut corners. A 2-step run tick lerps along the straight chord prevTile ->
   tile while the model faces the second step only. OSRS walks each step to its own waypoint and faces each
   in turn (section 4). Fix: carry the tick's waypoints in `ActorView` (e.g. `steps: Tile[]`), move the
   render point through them in order, and take the facing target from the step being walked.
3. Walk seq rule is inverted when facing an entity. The sim plays side/back walks from step dir vs facing
   dir, so a player walking past or away from a target always strafes. OSRS uses target minus current
   (section 4): forward walk/run once turned, side/back only during the turn, also while not interacting
   (a 180 turn shows walkRotate180 briefly). Fix: choose the movement seq in the renderer per frame from
   `turn()`'s target and current values with the client's thresholds, and pass all seqs (walk, back, left,
   right, run) in `ActorView` for NPCs too (NPC views send only `walkSeq` now).
4. No turn-in-place anim. The renderer never plays the player's `turnSeq` or the NPC def's op 15/16 seqs.
   Fix: in the renderer, while the base seq is the stand seq and the turn has not reached its target, use
   idleRotateLeft (turning towards lower angles) / idleRotateRight (higher), players `turnSeq` for both.
5. No slowdown while turning, no catch-up speeds. The sim moves at a constant tick-lerp speed. OSRS moves 4
   units/cycle (walk), 2 while turning without an entity target, 6/8 with a queue, x2 for run. Fix belongs
   to the renderer's movement interpolation (per-cycle stepping through the waypoint queue at these speeds);
   it changes the feel of every direction change.
6. No face coordinate / face angle (npcs now have both, section 10; players still do not). Loc interactions,
   NPC attacks that lock to a tile, spawn facings and "after the kill" facing had no representation. Fix: give `ActorView` a face state mirroring OSRS
   (`{kind:'entity', ref} | {kind:'coord', x, y, w, h} | {kind:'angle', a}` plus `instant`), apply it in
   the renderer with the priority in section 2, and have the engine send angle on interaction end (fix 1).
7. Facing applied while moving for coord/angle. When added, coord and angle must wait until the actor has
   no queued steps (CancelOnWalk); entity facing applies while moving (the sim already does that).
8. Rounding: the sim rounds the angle (`orientationToward`, `orientationTo`), the client truncates toward
   zero. At most 1 unit; change to `Math.trunc` for exact parity with `fallbackangle`.
9. Teleport snap: the renderer snaps orientation on `moveMode === 'teleport'`. The client has no such snap
   for a plain teleport (only exact move and the instant flag). UNVERIFIED which is visible in game; low
   priority.

Not a mismatch: player turn speed 32 and NPC op 103 speeds; NPC centre-to-centre facing; entity facing
while walking (Sol chasing); facing set on the click tick; reset on a walk click.

## 10. Face coordinate, face angle and reset in the sim

Encounters set an npc's face through `EncounterContext`; the engine sends the result as `ActorView.orientation`
(used by the renderer while the npc has no steps queued) plus `facing` and `instantTurn`:
- `face(npc, actor)`: face an actor, also while moving (rule 3).
- `face(npc, null)`: reset. The npc keeps its current orientation: the last angle to the actor it faced, else
  whatever it held (a face angle, a coord angle, its spawn direction). It never falls back to an older step
  direction. Npc death does the same reset (Jad, Zuk's Jad and Sol send a reset or `entity=null` on their death
  seq, Ocellus P4 a face angle).
- `faceTile(npc, tile, instant?)`: face the centre of a 1x1 coord (rule 2). The angle is recomputed after every
  move, so the npc faces each step while walking and turns back to the coord once it stands.
- `faceAngle(npc, angle, instant?)`: face an angle (rule 1).
- `instant`: snap with no turn on that tick (the face mask's instant bit; npc spawns do the same).

Boss facing checked against recordings (face blocks per tick): Ocellus P1 and P4 in `docs/bosses/ocellus.md`
3.9 and 4.8. Fight Caves Jad 3127 (`community_minigames_OSRS-FightCaves-3276`, Grid Master): faces the player
from spawn + 1 to death, nothing else. TzKal-Zuk 7706 (recording 1754 Leagues, recording 3299 Grid Master): spawns
south and never gets a face block. Zuk's Jad 7704: faces the glyph, the player once hit, `entity=null` at death.
Sol 12821 (`bosses_OSRS-Colosseum`, official): lands `coord=(1825, 3106)` instant, faces the player from the
next tick; each phase line faces the player's tile, then the player again 5 ticks later (5 of 5); reset on
death. The recording index lists no official-world Jad or Zuk recording.
