# Stage embed

A host page can frame the boss select stage (ux.md 2) as a 3D showcase: the ring of bosses, the spotlight and
glints, the fog and backdrop, and the front boss's showcase seqs, with no controls. Code: `src/app/embed.ts`
(query and messages), `src/app/main.ts` (the `embed` branches).

```html
<iframe src="index.html?embed=stage&bosses=zuk,jad,verzik&front=jad"></iframe>
```

A second mode, `embed=music`, plays game music with no stage at all ("Music embed", at the end).

## Query
- `embed=stage` turns the mode on. Without it nothing changes.
- `bosses=<id,id,...>`: the ring holds only these encounter ids (`src/content/index.ts`), in this order. Unknown
  and repeated ids are dropped; absent, empty or all unknown = every boss in the usual order. Each run of ids from
  one boss select group is a group on the ring (wider gap between groups).
- A slot key in `bosses` may also be `npc:<id>`: any npc from the cache, by its npc id. It stands on the ring
  as its own slot: the def's model at its def scale, idling on its stand seq, facing out, spaced by its bounding
  cylinder measured at boot (`standingExtent`). Its showcase seqs (attacks, and the death a scene plays) are those of
  the encounter it is the boss or another form of, or its own from `src/app/stageNpcSeqs.ts` (`npcShowcase`, each
  checked against the npc's skeleton); an npc in neither only idles. Group "More". An id with no npc def or no model
  is dropped. `npcs=<id,id,...>` adds `npc:<id>` slots after the `bosses` ones. Mixed or alone, the one camera (no `fit=front`)
  still covers every slot.
- `fit=front`: each slot gets its own camera instead of the one camera (below). Any other value or none = the one
  camera.
- `solo=1`: only the front slot is on the stage from the start, as after `sim:solo` on (below).
- `preload=1`: `sim:ready` waits for the host's `sim:preload` and everything it names, and for a still stage
  ("Preload", below). Without it `sim:ready` comes on the first rest, as before.
- `arena=1`: a boss slot stands in its own fight's arena ("Arenas", below).
- `front=<id>`: the first front boss (an encounter id or an `npc:<id>` key); default the first on the ring. localStorage `sim.bossSelect` is neither
  read nor written.
- `wait=1`: the address carries no `bosses`, `npcs` or `front`; the ring comes later in the host's `sim:ring`
  (below). Until then boot does only what no ring needs: `sim:hello`, the cache store, engine and the cache's
  master index, reference tables, npc and seq config groups and texture defs (`assets.require({ npcs: [-1], seqs: [-1] })`
  in `src/app/main.ts`), so the host can fetch its own data meanwhile. The rest (the ring's models and seqs, the
  renderer, `sim:progress`, `sim:ready`) starts once the ring is in, as if it had been in the address; `sim:progress`
  counts only those loads. Other commands sent before it are kept as usual.

## What changes
- No loading screen: no title, progress bar or note, only the page's black backdrop until the stage draws. The host
  draws its own from `sim:progress`. A failed load or renderer start (no WebGL) posts `sim:error` and `sim:ready`
  never comes, so a host keeps the frame hidden until it does.
- Every DOM control is hidden (Menu, hero text and its buttons, previous / next, the portrait dock) and the
  dock portraits are never drawn. The wheel and the keys do nothing; a right click opens the stage's right-click
  menu ("Right-click menu", below) and a left click walks a scene's one player ("Click to walk", below).
- The stage is the whole viewport less any `sim:inset` (below). The camera is the usual one: one fit for every
  boss, no zoom change between bosses, pulled back a little (`EMBED_FILL` 0.85 of the usual fill,
  `src/app/main.ts`) so the neighbours beside the front boss stay inside a host's frame. This is the one-camera
  rule of the boss select and stays the default.
- With `fit=front` the camera is fitted to the front slot alone, at its own pitch (`ringPitch`, as its dock
  portrait; a scene's `pitch` instead while that scene is set, to look down on players in front of a tall boss), by `FRONT_FIT` (`frontView` in `src/app/ring.ts`): the drawn model is 0.55 of the stage's height,
  unless that would make it wider than 0.7 of the stage's width, at any frame aspect; with a scene set the model and
  the scene's props stay inside 0.9 of each side, and a scene with players keeps each player under 0.3 of the height (a
  boss not much taller than a player is then drawn smaller than 0.55). The props are taken where their tiles are drawn
  (`sceneSnap`: beside a slot of even size every scene tile stands half a tile across from its exact offset). The model and the props that stay put are centred on the stage; a
  `move` step's target tile (an actor only passes through it) is kept in view but does not pull the centre. The model's box is
  not its standing cylinder (loose round most models, Kree'arra's model is about half its height): at boot each
  slot is drawn alone once from its front, stand pose, and where its hull sits in the cylinder's screen box is kept
  (`measureModels` in `src/app/main.ts`; a lobby loc such as the Olm keeps the cylinder). A neighbour whose drawn
  box would cover more than 0.2 of the stage fades, gone at 0.3 (`crowdFades`). The camera blends between the two
  slots' fits as the ring turns, on the turn's own settle, so the zoom never jumps; a far jump cuts the camera
  while the stage is faded out.
- A tall stage (`fit=front`; narrower than 1.2 x its height, `TALL_ASPECT` in `src/app/main.ts`, or whatever the
  host's `sim:tall` says): the tiles a scene's `marks` steps mark are kept in view too, a scene's `frameTall` is
  framed in place of its `frame`, and the view is centred on the scene's own props (with the boss, unless the stage
  is empty), not on its frame or the empty stage's stand-in. A wide stage is framed exactly as before.
- Ring bosses are never scaled in either mode.
- Boot's game data is only the ring's lobby npcs and locs and their stand seqs; the front boss's showcase seqs
  load first, the other ring bosses' after it in the background. No item index, preset items, player kits or fight assets (the UI's own sprites
  and fonts still load).
- Frames are capped as usual and not drawn while `document.hidden`.
- The `window.__sim` hooks work as usual; a fight started through `__sim.start` loads its assets then.

## Messages
The sim acts only on messages whose `event.source` is `window.parent`. It listens from the start of its boot
and posts `sim:hello` then; commands that come before the stage exists are kept and run in order once it does, so
a host may send its first select, scene, inset and so on as soon as it has the hello.

| From host | Does |
|---|---|
| `{ type: 'sim:ring', bosses: [keys], front }` | with `wait=1` only: the ring's slot keys in order and the first front slot (or null), checked as the address's `bosses` / `front` (`stageRing` in `src/app/embed.ts`). No known key left (empty or all unknown) posts `sim:error`. Only the first one counts; any later one, or one without `wait=1`, is ignored |
| `{ type: 'sim:select', id, swap? }` | turn the ring to that slot (an encounter id or `npc:<id>`) the short way (`__sim.select`; more than 3 slots fades through); while solo, swap the one slot in place instead (below). `swap: 'fade'` while solo and not empty: the slot changes under a short dissolve instead of the despawn / spawn, together with a `swap: 'fade'` scene posted right after it (see "Fade swap of the boss"); any other value, or none, is the despawn / spawn |
| `{ type: 'sim:solo', on }` | `__sim.solo(on)`: on = only the front slot stays on the stage, the others despawn; off = they spawn again |
| `{ type: 'sim:empty', on }` | `__sim.empty(on)`: on = every slot despawns and only the scene (if any) stays; off = the front slot spawns again (every slot unless solo). A select while empty moves the ring at once with nothing drawn (as a solo swap). `swap: 'fade'` (after ready): applied under the fade swap's copy instead ("Fade swap of empty") |
| `{ type: 'sim:hold', on }` | `__sim.hold(on)`: no showcase seqs while on |
| `{ type: 'sim:scene', scene, swap? }` | set or replace the scene (below); `scene: null` clears it. `swap: 'fade'` replaces the shown scene with a short dissolve in place instead of the despawn / spawn (see Spawn and despawn); any other value, or none, is the despawn / spawn |
| `{ type: 'sim:preload', scenes: [scene, ...] }` | with `preload=1`: load every slot's showcase seqs and every listed scene's assets before `sim:ready` (below); only the first one gates ready. A later one loads its scenes' assets in the background, not counted in `sim:progress` or `sim:loading` (a host warming the next scene of a timed swap). A scene `parseScene` refuses is logged and skipped |
| `{ type: 'sim:inset', left?, right?, top?, bottom? }` | CSS px of the frame the host covers on each side (a panel over the frame); the stage is the rest, so the front slot is fitted and centred there. A missing or bad value is 0; each axis keeps at least 0.3 of the frame (`insetStage` in `src/app/embed.ts`). The camera eases to the new fit. Send it again whenever the covered area changes |
| `{ type: 'sim:tall', on }` | `fit=front`: `on: true` frames for a tall stage, `false` for a wide one (see the tall stage rule above), anything else goes back to the stage's aspect deciding. For a host that knows its layout (a page whose stacked band and side-by-side stage overlap in shape) |

It posts to the parent with target origin `'*'` (the messages carry no private data); a host should still check
`event.source` is the frame's `contentWindow`:

| To host | When |
|---|---|
| `{ type: 'sim:hello' }` | once, at the start of boot, when the sim listens |
| `{ type: 'sim:progress', loaded, total }` | while it loads (at most every 100 ms): files loaded and known so far, over the boot load and with `preload=1` the preload and any scene asked before ready. Neither count goes down; `total` grows as later loads learn their lists, so a host shows the largest share it has seen |
| `{ type: 'sim:error', message }` | the boot load failed, the renderer could not start or a `sim:ring` named no slot; no `sim:ready` will come |
| `{ type: 'sim:ready', bosses: [ids] }` | once: the first time the ring rests, or with `preload=1` as below (the ring's slot keys in order, dropped npc ids left out) |
| `{ type: 'sim:selected', id }` | a turn settles on a new front boss |
| `{ type: 'sim:loading', on }` | after `sim:ready`: `on` while a solo / empty boss swap or a `sim:scene` is still loading its assets, `false` once both are in; a host can show a small busy mark meanwhile |
| `{ type: 'sim:camera', done: true }` | a scene's camera move (see Camera move) has reached its last framing, once per time the scene is played; a growing crowd is all in at the same moment, so a host can bring in what it held back for the full view |
| `{ type: 'sim:actors', w, h, shown, list: [{ id, x, y }] }` | where each visible scene actor stands: `id` the scene's actor id, `x` / `y` the point on the ground under it (its feet) and `w` / `h` the stage's size, all in the frame's CSS px (a host scales by its own frame size), so it can hang a label there; `shown` is true once the scene has spawned in full (false while it grows in or despawns). Sent when the positions or `shown` change (`list: []` when none is on screen), at most every 100 ms, so it follows a walk, a camera move or a resize; never for `boss`, hidden or despawned actors |
| `{ type: 'sim:tick', tick, loop }` | the scene's clock is on loop tick `tick` (0 .. `loop` - 1; a `once` scene counts on), once per tick while it runs: none while the scene grows in or leaves. A step with `at: n` plays as `tick: n` is posted, so a host can time its page to the scene |
| `{ type: 'sim:menu', open }` | the right-click menu opened or closed (below) |

## Right-click menu
A right click on the stage opens the game's "Choose Option" menu at the pointer (`src/app/embedMenu.ts`, drawn on
its own canvas over the stage). Its rows are in the game's order for what is under the pointer by the game's pick
rule (`src/render/pick.ts`), the top row being what a left click does:

- In a combat scene ("Click to walk", below): "Attack <npc> (level-N)" for each npc under the pointer that
  the scene has him attack (the ring boss or a scene npc), then "Walk here". Attack makes him attack it as a left
  click on it does, Walk here walks him toward the tile that was under the pointer when the menu opened; the
  red / yellow cross is drawn where the choosing press was. In any other scene (skilling, a crowd, no player,
  several, an empty stage with nothing he fights) neither row is there.
- Then "Examine <npc>" with its combat level for the ring boss and scene npcs, "Examine <player>" for scene players
  (a scene actor's optional `name`, 1-32 printable characters; else "Player"), "Examine <item>" for floating and
  floor items (a pet drawn as its npc is named by its item), "Examine <loc>" for scene locs, then "Cancel".

The hovered row's text is yellow. Examine shows "<name>." (npcs
"<name> (level-N).") as a chat-style line at the stage's bottom left for 5 s; the cache holds no examine text. Crowd
players, the ground and a place's map objects are not picked. The menu closes when the pointer moves 10 px past it,
on a left press (running the row under it), on leaving the frame, the wheel, Escape or blur. Nothing here stops
the wheel or a touch.

A host whose frame takes no pointer events (it sits under the page's own content) forwards them instead:

| From host | Does |
|---|---|
| `{ type: 'sim:menu', x, y }` | open the menu at that point; `x` / `y` are shares (0..1) of the frame's width and height, so a zoomed host needs no px conversion |
| `{ type: 'sim:menu', close: true }` | close it |
| `{ type: 'sim:pointer', x, y, down? }` | while it is open: the pointer moved (hover, closes when it left the menu), or `down: true` a left press there; `x` / `y` as above, absent = left the frame (closes) |

The host listens for its own `contextmenu` over the frame where the stage shows through (no text, control or
painted box of the page at the point; prevents the browser's menu there, posts `sim:menu`) and,
from `sim:menu { open: true }` to `{ open: false }`, forwards `pointermove` / left `pointerdown` as `sim:pointer`
and a wheel as `sim:menu { close: true }`.

## Click to walk
Only in a combat scene: exactly one player actor, no `crowd`, and something on the stage he attacks (the ring boss,
unless the stage is empty, or a scene actor that his projectile targets or that takes a hit `by` him; `clickCombat`
in `src/app/stageClick.ts`, wired in `src/app/main.ts` `stageClick`). In any other scene a left click does nothing.
In a combat scene a left click moves that player:

- On the floor: the game's yellow walk cross (sprite 299 frames 0-3, one frame per 100 ms) is drawn at the click
  point, as the client draws it (the point - 8, the game's 1x size), and he walks toward the tile under the pointer
  by the game's pathfinder (`findPath`, `src/engine/pathfind.ts`), a tile a tick, two when the scene's player runs
  (a `move` step of his with `run`, or a scene scale over 1), facing the way he steps; the route never crosses a
  blocked tile. A tile he cannot stand on (a wall, lava, the boss's footprint) walks him to the nearest reachable
  tile toward it (the pathfinder's fallback); with nothing reachable he stays. The cross is drawn either way. The
  tile under the pointer is the one whose drawn quad holds the point, so a scene turned onto a slot's own angle
  (`sceneTurn`) or carried with the camera (`fixed`) and a sloped arena floor still get the tile the pointer is over.
- Once there he stands `CLICK_PAUSE` (2) ticks facing what the scene has him face, then runs back (two tiles a
  tick, the route planned afresh each tick toward the tile the scene has him on that tick). The tick after he
  stands on the scene's tile the scene draws him again, so it plays on as scripted from there; a tick on which the
  scene itself jumps him (an exact move, a loop that puts him back) also hands him back. Every tick he is drawn
  from the tile he was drawn on the tick before, so he never snaps (the renderer snaps an actor whose `prevTile`
  is not where it last ended).
- On something the scene has him attack: the red action cross (frames 4-7); away from the scene he runs back at
  once (as above, no pause), in it nothing changes (the scene already has him attack it).
- While he is away: he plays no seq or spotanim, his scripted shots launched on those ticks are not drawn (a shot
  of an actor with `move` steps has no source key, so they are found by their step: a scene projectile's id
  carries its step index); his pet (an actor that `follows` him) follows him as drawn, as it always does (`follows`
  below). Everyone else plays on (the boss keeps attacking him: its shots and
  hits follow his actor). A seq the scene started on him meanwhile (a death) shows once he is back.
- Floor = the tiles `SceneAnchor.floor` allows (a boss arena's collision; no test in a real place or on an empty
  stage) within `SCENE_LIMITS.reach` scene tiles of the slot; the ring boss's footprint and scene npcs bigger than
  a tile are solid. A click while the scene grows in or leaves does nothing.
- A new click replaces the order from where he stands. A boss swap that rebinds the scene (`bind`) hands him back.

A host whose frame takes no pointer events forwards a left click as `{ type: 'sim:click', x, y }` (shares 0..1 of the
frame as `sim:menu`; while the menu is open it acts as a left press on it). It should forward only clicks the page
itself does not use: where the stage shows through (no panel or control over the point).

## Preload
With `preload=1` a host can keep its whole page behind one loading screen and show the stage exactly as it will
stay. `sim:ready` then comes on the first frame where all of these hold:

- `sim:preload` came and its loads are done: every slot's showcase seqs (so no slot waits to spawn later and no
  camera refits on a seq loading) and every listed scene's models, seqs, items and defs (so a later `sim:scene`
  shows at once);
- no `sim:scene` is still loading;
- the ring rests, no solo swap is under way, no slot is spawning or despawning, and the front slot stands
  (spawned in full) unless the stage is empty;

and on that frame the camera is snapped to its fit (insets included), so nothing moves after the host shows the
frame. A host sends `sim:preload` and its first slide's select / scene / solo / empty / inset right after
`sim:hello`. Nothing is drawn while the page is hidden, so a hidden tab never readies; a host timing a stall
should not count hidden time. Without a `sim:preload` a `preload=1` frame never readies.

## Spawn and despawn
A slot never pops onto or off the stage: it spawns and despawns (`src/app/presence.ts`, the `presence` parts of
`src/app/main.ts`). That happens on the first load of a slot, on `sim:solo` / `sim:empty` on / off and on a solo
swap; a slot coming into view during a turn spawns only the first time (once loaded it stays on the ring, faded by
its distance).

- Every slot looks the same, boss or `npc:<id>` (a boss's own `showcase.spawn` / `despawn` seqs are not played):
  - spawn: the model grows from nothing to full size about its feet in 30 client cycles (0.6 s), eased out
    (quadratic), starting at a full glow that cools to none over 35 cycles (0.7 s), eased at both ends
    (smoothstep: it holds, then fades);
  - despawn: at full size it heats up to the full glow over 12 cycles (smoothstep), then shrinks into its feet over
    20 cycles, eased at both ends (smoothstep, so it slows to nothing rather than vanishing at speed): 0.64 s in all.
- The glow is an HSL tint toward lightness 127 at up to 56 of 128 (`PRESENCE.glow`, the client's recolour rule,
  docs/render.md 3.5), hue and saturation kept: a lighter, hotter model with its shading kept. Textured faces take
  no tint, as in the client. Size and glow ride on `ActorView.scale` / `tint` (`LocView.scale` / `tint` for a boss
  drawn as a loc).
- The scene (see Scenes) spawns and despawns as one with the same look and timings (one more presence, `scenePresence`
  in `src/app/main.ts`): its actors and locs grow about their feet and glow, items, projectiles and mapanims scale,
  the ground patch grows about its centre, its sprites, tile markers and hitsplats fade with its size. A new or
  cleared `sim:scene` makes the shown one despawn at once; the new one takes the stage once it has gone. A scene
  that is not `fixed` stands in front of its boss, so a solo swap despawns and spawns it with the boss; a `fixed`
  scene stays through a swap that changes only the boss. A scene that is not `fixed` grows in standing still as
  it opens (everyone on their own tile in their idle pose: `createScenePlayer(..., held)`), its clock starts on the
  tick after it reached full size (`begin`), and from the moment it starts to leave its clock is frozen (the seqs
  under way play out, no new step or loop restart): no animation shows on a half-sized actor, on a tile the actor
  has left, or carries from one scene into the next. A host that swaps scenes on a timer allows about 2 s for the
  swap (despawn 0.64 s, grow 0.6 s, up to one tick to start).
- Carry over: a new scene with `carry: true` whose ground is the shown one's (`carriesOver` in
  `src/app/stageScene.ts`: same `ground` fields, `scale` and `pitch`, neither `fixed`) does not despawn the shown
  one. It stays (and plays on) while the new one loads, then the new one takes the stage in place and plays from
  the next tick, its clock (`arrive`, camera move) counted from there. Each actor's seq at the swap plays on for the
  actor of the same `id` in the new scene until that actor's own first seq or step (`carried` in
  `createScenePlayer`), so nobody snaps out of a gesture. A host lays both scenes out alike (same ids, tiles, looks
  and `frame` as the new one's camera `from`) so the change reads as one shot going on. Any other
  scene, or a carrying one on other ground, swaps as above.
- Fade swap: a `sim:scene` with `swap: 'fade'` while a scene is shown (or growing in) does not despawn it either:
  it plays on while the new one loads (no empty stage on a cold cache; warm the next one with a later
  `sim:preload` and the swap is at once). Then the stage as it stood (3D view and scene sprites) is copied onto a
  canvas over the frame (`src/app/sceneFade.ts`), the new scene takes the stage in place at real size (held at its
  first tick, playing from the next, as a carry), the camera snaps to its fit under the copy, and the copy, opaque
  for two frames, fades out over 450 ms (`SCENE_FADE`, smoothstep): a cross-dissolve of about 0.5 s, no glow and
  no scaling. The old scene is still in the copy (it stops moving at the swap). With no scene on the stage it
  appears at full size under the copy the same way; `scene: null` with `swap: 'fade'` clears the shown one under
  the copy. Only in a despawn swap meanwhile (a solo swap without fade) does it spawn as above. Carry over wins over
  a fade (unless a fade select or fade `sim:empty` waits with it). `__sim.ring.sceneFade` is the
  copy's opacity (0 = none up). A host swapping scenes on a timer this way loses up to one tick (0.6 s) per swap
  instead of about 2 s.
- Fade swap of the boss: a `sim:select` with `swap: 'fade'` while solo (and not empty) does not despawn the front
  slot. The stage plays on while the new slot loads (`soloNext` is set, `sim:loading` on), and a `sim:scene` with
  `swap: 'fade'` posted with it (select first, then scene, in one task) is waited for too. Once both are in, one copy
  covers both changes: the ring cuts to the new slot (`RingTurn.cut`, no turn), the old slot is gone and the new one
  stands at full size at once (presence `shown`, never a fractional size, no glow), the new scene takes the stage as
  in the scene fade, the spotlight and the fog's clear ring snap to the new stand and the camera to its fit, all under
  the copy, which then fades out as above: one dissolve of about 0.5 s. `sim:selected` comes on that frame. Another
  fade select while one waits just changes where it goes (back to the slot on the stage cancels it). A plain
  `sim:select`, a `sim:scene` without `swap: 'fade'` (or `null`), `sim:empty` or `sim:solo` meanwhile turns it into the
  despawn swap below (or the usual turn, solo off). With `sim:empty` on (and no fade `sim:empty` off waiting) or not
  solo it is a plain select.
- Fade swap of empty: a `sim:empty` with `swap: 'fade'` after `sim:ready` changes nothing at once; it goes under the
  copy of the fade swap asked with it (post it first, then the select and the scene, in one task), or alone under its
  own copy once nothing is loading (turned off: once the front slot's assets are in). Empty on: every slot is off the
  stage at once; off: the front slot stands at full size at once; the spotlight, the arena and the camera snap with it.
  A host that posts `swap: 'fade'` on every change after its first never shows an empty stage between cards.
- Solo: the spotlight (shaft and lit floor) fades out over a swap and back in with the new slot, and stays off while the
  stage is empty (`sim:empty`: a scene alone has nothing to spotlight; time constant
  120 ms), so the cut never moves a lit spot; the clear ring the stage fog leaves round the front stand eases to a
  new stand's size (`BACKDROP_EASE`) instead of snapping.
- A slot waits, not drawn, until its showcase seqs are loaded, then spawns; on a cold first load the stage shows its
  floor until then. The front boss plays no showcase seqs until it has spawned.
- A spawn cut short by a despawn (or the other way round) starts from the model's size and glow at that moment.
- Solo swap: `sim:select` while solo is taken at once and never waits; the front slot (and a scene that is not
  `fixed`, or one being replaced) despawns, then, with nothing left on the stage, the new slot loaded and any new
  scene loaded, the ring is at the new slot with no turn or fade (`RingTurn.cut`) and the slot and the scene spawn
  there together. The camera jumps to the new slot's fit at the cut (unseen: the stage is clear), unless a `fixed`
  scene is on the stage: then it eases there, as the scene stays. A card change (select + scene) thus takes about
  1.3 s: 0.64 s out, the cut, 0.7 s in. Another select meanwhile just changes where it goes; `sim:selected` comes when the new slot rests.
  `sim:solo` off during a swap turns the ring to the asked slot as usual.
- Empty (`sim:empty`): no slot is wanted. A select cuts the ring the same way and nothing spawns there until empty
  is off. With `fit=front` and a scene set, the camera frames the scene as if a human-size boss (`EMPTY_STAND` in
  `src/app/main.ts`, 64 x 240 units) stood on the scene's front row: at that boss's pitch (`EMPTY_PITCH`, from
  `ringPitch`; a scene's own `pitch` instead, down to RuneLite's expanded limit, so a low camera can look over the
  shoulders of actors standing in front of the framed rows, cut off by the stage's bottom edge), the stand-in at FRONT_FIT's height share and the scene inside its `parts` share, and a scene with
  no `scale` at its real size (scaled against the stand-in, not the boss out of sight). The camera eases from the
  boss's fit to that one and back when empty goes on or off; a scene that is not `fixed` despawns first and the
  camera follows the change only once it has gone (then the scene spawns again placed for the new scale, from its
  `start` tick). A select while empty cuts like a solo swap: such a scene despawns and comes back at the new slot. Scene steps on
  `'boss'` are ignored while empty (its seqs, spotanims and facing have no model to play on); a projectile from or
  to `'boss'` still flies from or to the slot's tile.
- `__sim.ring` has `solo`, `empty`, `soloNext` (the slot a swap goes to, -1 = none) and `presence` (each slot's
  state: `hidden`, `waiting`, `spawning`, `shown`, `despawning`), `scenePresence` (the scene's, null outside embed)
  and `sceneScale` (the scene's size now, 0..1).

## Scenes
A scene is a small play a host sets with `sim:scene`: players in plain cache outfits, npcs, floating item models,
locs and sprites in front of the ring's front slot, on a tick timeline that loops. It is render only: no combat
engine, no input, nothing in a replay. Code: `src/app/stageScene.ts` (parse, asset list, the per-tick player),
the `sim:scene` branch and `ringSnapshot` in `src/app/main.ts`; sample `src/app/stageScene.sample.ts`.

- The scene is checked first (`parseScene`); a scene it refuses is logged to the console and changes nothing.
  Its assets then load; in embed the scene shown despawns meanwhile and the new one spawns once it has gone and
  loaded ("Spawn and despawn" above; a newer `sim:scene` wins over a slower one).
- It plays once the ring rests, from that tick, in front of whichever boss is at the front; a turn hides it and
  the next rest starts it again from its `start` tick (unless `fixed`, below). While a scene is set the front boss plays no showcase seqs
  of its own, only the scene's.
- A scene that is not `fixed` is laid out on the world grid facing the cardinal way nearest the slot's facing
  (`placeOrientation`), and each frame the whole of it and the front boss are turned the rest of the way
  (`sceneTurn`, -256..255) about the slot's centre (`fixedCarry` in `src/app/main.ts`). So on any slot its
  tiles keep the scene's own structure: neighbours stay neighbours, a one-tile step is one tile, `beside: 'boss'`
  touches the footprint. The arena floor (`SceneAnchor.floor`) is asked for the world tile a laid-out tile is drawn
  over. On a cardinal slot nothing turns.
- `fixed: true` keeps the scene in front of the stage while the ring turns behind it (a crowd that stays while
  the bosses swap). It starts at once, is never hidden by a turn and never restarted by `sim:select`: its loop
  runs on. It is placed once in front of the front slot of the moment, with row 0 clear of the biggest ring
  slot's footprint (so it stands the same distance out for every boss), and each frame it is drawn moved and
  turned with the camera's focus (`sceneCarry` in `src/app/ring.ts`, `FrameInput.carry` in the renderer), so at
  every rest it stands where it stood in front of the first boss. Its scale is one for every slot: the scene's
  `scale`, else `sceneScale` of the tallest ring boss (with `fit=front` at `FRONT_SCENE_SHARE`). `'boss'` in its
  steps and projectiles is the front boss: when a turn settles the new front boss takes over (its own first
  showcase seq for `seq: 'attack'`). Facing `'boss'` is the angle toward where the front boss stands; the boss
  faces no scene actor (it keeps facing out). With `fit=front` each slot's camera still frames that slot's boss
  with the scene's props where the fixed scene stands. The scene's models stand outside the ring, nearer the
  camera than the turning bosses, so they draw in front of them by depth. A far jump (more than 3 slots) fades the
  whole stage, scene included.
- The views are built once per tick and the ring snapshot is reused between ticks, so frames add no allocation;
  nothing is drawn while the page is hidden.

Coordinates: `at: [x, y]` in scene tiles, `x` to the viewer's right, `y` toward the viewer; `[0, 0]` is the row
just in front of the slot's middle. Each scene tile is `scale` world tiles (1..6; default the stage's own,
`sceneScale`: about half the tallest ring boss's height for a player, as the one camera is framed on that boss;
with `fit=front` a scene in front of the front slot is real size (1x) whatever the boss, so players, npcs and
pets stand at the game's size beside it; a fixed scene there takes `FRONT_SCENE_SHARE` of the tallest boss),
and every model, spotanim, projectile, item and sprite of the scene is drawn that much bigger, heights included.
The front boss is never scaled. Orientations are JAU11 (0 south, 512 west, 1024 north, 1536 east).

```ts
{
  loop: 16,                 // ticks, 1..300 (once: 1..1500)
  start?: 0,                // the loop tick it opens on (once: ticks already elapsed, 0 or more)
  once?: false,             // true = plays once and holds its last tick (below)
  frame?: [[-3, 0], [3, 0]],// scene tiles the camera frames instead of the props' extents (up to 8)
  frameTall?: [[-2, 0], [2, 0]],// the same on a tall stage (fit=front), in place of frame or the props
  scale?: 2,                // world tiles per scene tile, 1..6
  pitch?: 600,              // camera pitch (JAU14, 1..4160) with fit=front: empty stage or boss up (below)
  fixed?: false,            // true = stays in front of the stage while the ring turns (above)
  carry?: false,            // true = takes over from a shown scene on the same ground in place ("Carry over")
  actors?: [                // up to 32
    { id: 'me', player: [1163, 1127, 1079], at: [0, 0], face?: 'viewer' | 'boss' | '<actor>' | 0..2047,
      seq?: 808,            // looped while it stands (an npc's base seq; a player's default = his weapon's stand)
      spot?: { id, height },// played at every loop start
      path?: [[0, 0], [1, 0], [1, 1], [0, 1]], // walks the loop (neighbouring tiles; runs when scale > 1)
      beside?: '<loc or actor>' | 'boss', // stands next to that prop and faces it (below); not with path
      overhead?: 'melee' | 'missiles' | 'magic' | ..., // overhead prayer icon (below)
      hp?: 99,              // a player's hitpoints: a health bar from its first hit (below)
      look?: { female?: boolean, skin?: 0..13, hair?: 0..29, style?: 0..56, beard?: -1..14,
             torso?, arms?, hands?, legs?, feet?, torsoColor?: 0..28, legsColor?: 0..28, feetColor?: 0..5 }, // a player's body (below)
      hidden?: true,
      arrive?: 6,           // the scene tick it first shows on (below)
      seqPhase?: 0,         // client cycles its stand / walk loop runs ahead of the shared clock (below)
      fit?: false,          // left out of the camera fit, its walks too (below)
      follows?: 'me',       // walks after that actor as the game's follower (a pet) does (below)
      followTiles?: [[x, y]], // a follower's allowed tiles (below)
      name?: 'Zezima' },    // a player's name in the right-click menu (above)
    { id: 'pet', npc: 12159, at: [2, 0] },
  ],
  items?: [{ id, item, at, height?: 96, spin?: 32 /* JAU11 a tick */, scale?: 128, flat?: false, hidden?,   // up to 128
    appear?: 0..loop-1, beam?: [r, g, b], hover?: true | { amp?: 10, periodTicks?: 5 },                      // Loot, below
    orbit?: { around: '<actor>' | 'boss' | [x, y], radius, periodTicks, phase?: 0 },
    tumble?: { axis: [x, y, z], speed },                                                                     // rolls in place, below
    drop?: { from: '<actor>' | 'boss', tick } }],
  locs?: [{ id, loc, at, rotation?: 0..3, shape?: 10 | 22, fit?: false, hidden?, anims?: [{ seq, ticks, once? }], animStart? }],  // up to 320
  arenaLocs?: [{ loc, anims: [{ seq, ticks, once? }], animStart? }],  // up to 16; the arena's animated objects, Scenery below
  sprites?: [{ id, sprite, frames?: [0], frameMs?: 100, once?: false, at | on: '<actor>', hidden? }], // up to 48
  steps?: [                 // up to 3000
    { at: 0, actor: 'me' | 'boss', seq?: 10092 | 'attack', spot?: { id, height, delay?: 0 }, face?,
      projectile?: { id, to: '<actor>' | 'boss' | [x, y], ticks: 1..20, startHeight?: 172, endHeight?: 124, slope?: 16, delay?: 0, cycles?, progress?: 64 },
      fade?: { from?: 0, to: 0..255, ticks },
      move?: { to: [x, y], run?: false, click?: true, exact?: cycles },  // a scene actor with no path, or 'boss' (to = offset from home)
      overhead?: 'magic' | null,  // a scene actor's overhead icon from here on
      wear?: [21018, 21021, 21024],  // a player actor's worn items from here on (a gear switch)
      hit?: { amount: 0, kind?: 'block' | 'damage' | ... },  // a hitsplat on the actor
      by?: '<actor>' },  // whose attack this step shows (held while that actor walks, below)
    { at: 1, projectile: { id, from: [x, y], to: [x, y] | '<actor>', ticks } },  // no actor: flies from a tile
    { at: 1, marks: { tiles: [[0, 0], [1, 0]], ticks: 3, colour?: [255, 90, 30] } }, // up to 16 tiles
    { at: 2, mapAnim: { id, at, height?, delay?: 0 } },
    { at: 4, show: ['<prop id>'], hide: ['<prop id>'] },
  ],
  ground?: { from: [x, y, plane], size: [w, h], at?: [0, 0], fade?: 3 },  // floor from the map (Scenery, below)
  decor?: [{ loc, at, rotation?: 0, scale?: 128 }],                        // up to 96 (Scenery, below)
  screens?: [{ id, at, width, height, lift?: 0, border?: 0, image, hidden? }],  // up to 4 (Screens, below)
}
```

- An npc or loc bigger than one tile stands with its footprint's centre on its `at` (a loc's size from its def,
  turned by `rotation`), to within half a tile: footprints stay on whole world tiles while the scene's axes follow
  the slot's facing.
- A loc's `rotation` is a map one in a place; elsewhere it turns with the slot (0 = as beside a south-facing slot, the
  turn its arena is drawn at), so a loc faces the same way against the boss on every slot.
- A `mapAnim` graphic turns the same way: a pointed one (a floor crack, a splash) is picked as for a south-facing
  slot, or as on the map in a place, and keeps its way against the boss on every slot.
- A loc's `shape: 22` draws its ground decoration models (a floor tile loc: the Gauntlet's warning and hit tiles have
  no shape-10 model, so without it nothing draws); `fit: false` leaves it out of the camera fit.
- The front boss (not in a `fixed` scene) faces its target: the `face` its own step set, else the actor of its latest
  projectile (`to`) or of the step whose hit it caused (`by: 'boss'`), else the actor `me`; it turns with the game's
  smooth turn and keeps facing while that actor moves. A hidden target leaves the boss as it stands. A boss drawn as
  a loc (the Great Olm) never turns: a loc does not rotate in the game, its seqs turn it. Its shots leave
  `lobbyShotFrom` (the Olm's head front, where the game's projectiles start) when the encounter sets it.
- A step's `spot` with `delay` starts that many client cycles after its tick: send an impact with its shot, `delay` =
  the shot's end cycle, as the game does, and it pops as the shot arrives.
- `beside` stands the actor as the game does to work on a loc or hit an npc: on the world tile next to that prop's
  footprint (scaled with the scene, about its centre), on the side its own `at` is on, never diagonal, facing the
  footprint's centre unless `face` is set (`besideTile`). A numeric `face` is a world orientation, so it points
  another way on every slot; `beside` or an actor id does not. `beside: 'boss'` is melee distance from the front
  boss: the tile next to its footprint (its own size, never scaled), about the slot's centre. Each such actor gets a
  tile of its own (`besideBossTiles`): the side tiles first (not the far side, hidden behind the boss), nearest its
  own `at`, then the corners and tiles further out when the sides are full, never on or just behind another actor
  (`sceneClash`: under 0.7 tiles apart across the view and 3.5 along it, one draws over the other at the stage's
  pitch). Other actors keep their `at`; a host spaces those itself, except that two players shown at once on their
  own tiles never share one: a later player whose `at` lands on an earlier one's world tile (the rounding on a slot
  facing between the map's ways, or two `beside` one edge) stands on the nearest free tile, or another tile along
  the prop's edge. In a `fixed` scene they are placed again for
  each new front boss's size: each walks there from where it stood (on a solo swap from the tick after the swap is asked, while the old boss
  despawns, so nobody stands where the new one grows in; on a ring turn from the tick after it rests; one
  tile a tick, running two a tick past 2 tiles, facing its steps, with its weapon's walk and run seqs; no click
  cross). While it walks its own seqs, spotanims, projectiles and hits are left out, and so are the steps that name
  it in `by` (its hits and impacts on the boss) until its first seq after it arrives.
- An item is its inventory model with the obj's resize: `scale: 128` is the size the game draws it on the ground.
  `flat: true` lays it as a ground item (no tilt); without it the model is tilted as its inventory icon (`xan2d`).
- A player wears each item in the slot of its `wearPos1`; the body kits its items cover are dropped, as the
  client does. It stands, turns, walks and runs on the seqs of the weapon it wears at that tick (its movement set,
  the sim's weapon data `SceneDefs.bas`, as in a fight; Tumeken's shadow stands on 9494), the default human ones
  (808 stand, 819 walk, 824 run) without one; a `seq` replaces only the stand (a skilling loop). The embed loads no
  item index, so a weapon with no row of its own takes its cache name's and combat interface's set (`weaponBasOf`).
- `look` gives a player a body: `female` the female kits (hair style 45-55, torso 56, arms 61, hands 67, legs 70,
  feet 79, jaw 296; the worn items use their female models), `skin` 0..13 and `hair` 0..29 index the game's body colour
  palettes (0 = the colour the kits carry; the repaint covers the whole body, worn items included, as the client's
  does: `src/render/bodyColors.ts`), `style` a hair style 0..56 (table below), `beard` the jaw, which takes the hair
  colour: male kits 10-17 as 0..7, then 111-117 as 8..14 (-1 = clean shaven, kit 14 as 4, the skin-only jaw: every male hair kit's head is open from nose to chin
  without a jaw; absent = the default one), female kits
  292-306 as 0..14 (absent = 4, kit 296, the skin-only jaw recorded female players wear; the others are beards; -1 = none, which leaves her head
  open from nose to chin). Everyday clothes are the game's selectable body kits, worn where no item
  covers them, the original kits first and later ones after them in kit id order:
  `torso` male 18-25, 105-110, 254-259 as 0..19, female 56-60, 89-94, 265-273 as 0..19;
  `arms` male 26-32, 84-88, 260-264 as 0..16, female 61-66, 95-99, 248-253 as 0..16;
  `hands` 33-34 / 67-68 as 0..1;
  `legs` male 36-41, 100-104, 281-291 as 0..21, female 70-78, 135-140, 274-280 as 0..21;
  `feet` 42-43 / 79-80 as 0..1.
  A later beard, jaw or part kit loads only when a scene names it. `torsoColor` (also the arms) and `legsColor` 0..28 and `feetColor` 0..5 index the
  character creator's palettes (`bodyColors.ts`; 0 = the kit's own colour). Without `look` the player is the default man. A `wear` step keeps its actor's look.
- Hair styles (`look.style`; names and kits from the game's hairstyle table in the cache, body type A = male kit,
  B = female kit). The originals come first, so an index never changes its look; a later style's kit loads only when a
  scene names it. Male / female index (kit):
  Bald 0 (0) / 0 (45), Dreadlocks 1 (1) / 2 (47), Long 2 (2) / 3 (48), Medium 3 (3) / 4 (49), Tonsure 4 (4) / 11 (174),
  Short 5 (5) / 6 (51), Cropped 6 (6) / 7 (52), Wild spikes 7 (7) / 8 (53), Spikes 8 (8) / 9 (54), Mohawk 9 (9) / 12 (175),
  Bun 24 (221) / 1 (46), Pigtails 25 (222) / 5 (50), Earmuffs 26 (223) / 10 (55); from here male and female share the
  order, male index first: Wind braids 10 / 13, Quiff 11 / 14, Samurai 12 / 15, Princely 13 / 16, Curtains 14 / 17,
  Long curtains 15 / 18, Front split 16 / 19, Tousled 17 / 20, Side wedge 18 / 21, Front wedge 19 / 22, Front spikes
  20 / 23, Frohawk 21 / 24, Rear skirt 22 / 25, Queue 23 / 26, Side pony 27, Curls 28, Ponytail 29, Braids 30,
  Bunches 31, Bob 32, Layered 33, Straight 34, Straight braids 35, Two-back 36, Mullet 37, Undercut 38, Low bun 39,
  Messy bun 40, Pompadour 41, Afro 42, Short locs 43, Spiky mohawk 44, Slicked mohawk 45, Long quiff 46, Short choppy
  47, Side afro 48, Punk 49, Half-shaved 50, Fremennik 51, Elven 52, Medium coils 53, High ponytail 54, Plaits 55,
  High bunches 56 (both). The kits are `MALE_HAIR` / `FEMALE_HAIR` in `src/app/stageScene.ts`. A style's hat variant
  (the game swaps 14 of them under a head item) is not drawn: a head item hides the hair as before.
- Arena floor: when the scene stands in a boss's arena (`arena=1`, no `ground` of its own, not `fixed`) every
  non-melee actor's tile, every `move` target and every `path` tile is moved to the nearest tile the arena's map
  collision lets a player stand on (walls, rocks and pools are not; `standable`, `SceneAnchor.floor`, searched up to
  6 tiles out and clear of the others), and `beside: 'boss'` melee spots skip such tiles. Items, projectiles and
  sprites keep their own tiles, and so does an actor with `anyTile: true` (an npc standing in lava or water).
- `seq: 'death'` on the boss is its despawn seq (`showcase.despawn`, mostly the boss's death animation; nothing when
  the boss has none). Like `'attack'` it is its own skeleton's, played once; the boss stands again after it.
- `seq: 'attack'` on the boss is one of the front boss's showcase seqs: a boss with several (the Nightmare's melee, magic, ranged, claws) swings a seeded pick per attack (step and loop number), one with a single seq always that; a boss drawn as a loc (the Olm) plays it on The Olm stands its two claws beside the head (`lobbyLocsBeside`, each on its own def anim, turned about the head); showcase seqs and scene seqs play on the head only.
  the loc. The boss cannot fade.
- A step's seq, spotanim, face and fade belong to the actor named; projectiles fly from it (`to` the same
  actor = a shot that falls onto it, as Ice Barrage's 368); from an actor with `move` steps, from the tile it stood
  on at the launch (the shot does not follow it as it walks on); from the front boss when it is drawn as a loc
  (the Great Olm's head), from the loc's centre. A seq keeps playing until another starts; the last seq
  of the loop before carries into the next loop until it is replaced. A spotanim plays its frames once, as the
  client's do (its seq's frameStep never replays it). Showing a hidden actor again starts it afresh (no seq,
  spotanim or fade from before its show). A seq whose last frame is held for long (a death seq) leaves the body
  on it until another seq or a new show. `fade.from` (default 0) is where the fade starts: `from: 255, to: 0` fades
  an actor in.
- A projectile step with no actor flies from the scene tile `from`; `to` may be a scene tile as well as an actor.
  Heights are then scaled with the scene.
- `move` also plays the game's yellow walk click cross (sprite 299, frames 0-3, 100 ms each, then gone) on the
  tile it goes to, starting 10 client cycles before the step's tick (the click comes before the step). `click: false`
  draws none.
- `hp` (players, 1..9999): from its first `hit` step of the loop the actor wears the game's health bar (30 x 5, red under green) over its head, the green share falling by each hit's `amount` (empty at the death) and the bar hiding 10 ticks after the last one; a show step starts the count again.
- `arrive` (actors, 0..1500): the actor is hidden until that scene tick, counted from the scene's first tick like a
  camera move and never restarted by the loop, so a scene can open on a few actors and bring the rest in once.
- `seqPhase` (actors, 0..6000 client cycles): the actor's looping seq (its `seq`, a player's stand, an npc's stand
  or walk) is posed that many cycles ahead of the clock every actor shares, so several actors looping one seq are
  not in step. One-shot step seqs still start on their tick.
- `fit: false` (actors): the camera fit leaves out the actor and its `move` targets, so adding a small extra (a pet
  following a player) frames the scene exactly as without it. It is still drawn, collides and is listed in `sim:actors`.
- `follows` (actors): the actor is its owner's follower (a pet), walked each tick from his views as the stage draws
  them - his scripted steps, a loop restart, an exact move, a click walk - by one rule (`createFollowPlayer` /
  `followStep` in `src/app/stageFollow.ts`, wrapped round the scene and click players in `main.ts`): it heads for
  the tile he is drawn on at the tick's start (his local point: the client's mover runs up to two tiles behind his
  tile) and stops orthogonally next to it, diagonally first unless that leaves it on that tile's corner (the game's
  follower rule, measured from recordings of a player's own pet), as many tiles a tick as he goes (one walking, two
  running or after an exact move). It never stands on his tile, a tile he is drawn on that tick or one he steps onto
  the next (it steps aside first), nor on the floor's walls, the boss's footprint, scene locs shown or another
  actor's tiles. When he is put down (a loop restart, a teleport) or is over `FOLLOW_TELEPORT` (12) tiles off, it is
  put down beside him, on its home side where that is beside him, else the nearest clear tile round him (a miner
  between rocks: his corner); it is put down the same way when it is left on floor it cannot stand on or under him,
  and is not drawn while no tile within 24 is clear. Floor map anims (height 0, from the tick before they start for
  3 ticks) and `marks` tiles are walked round where another tile will do. `at` names the side it starts on. It shows while
  its owner does and takes no `move` steps, `path` or `beside`; `followTiles` (up to 256 scene tiles) limits it
  to those tiles (a real place has no floor test).
- `overhead` puts a prayer icon over the actor's head as the game draws one (the headicon sprite 440, frame by name
  as the engine's npc headicons, `OVERHEAD_FRAME`; `'missiles'` is `'ranged'`). The actor's own holds from each
  loop start; a step's `overhead` changes it to the end of the loop, `null` clears it. The boss takes none.
- `wear` dresses a player actor in these items from the step's tick to the end of the loop, all at once on the tick
  as a gear switch is in the game (no seq), by the same rules as `player` (its stance is the new weapon's from that
  tick); every loop opens on the actor's own
  `player` items again, so a scene that switches back says so with another `wear`.
- `hit` shows a hitsplat on the actor (a scene actor or `'boss'`) from the step's tick: the local player's splats,
  `block` (sprite 1358, the blue 0 of a hit prayer or armour stopped) or `damage` (1359, red), and the others of
  `HITMARK` (`src/ui/draw/ids.ts`), with the amount in the p11 font. Default kind: block for 0, damage for more. As
  in the game (hitsplat configs 26 / 28, which 12 / 16 resolve to for the local player) it stays still at the
  model's mid height for 50 client cycles (`SCENE_SPLAT_CYCLES`, 1 s) with no fade, in the client's four slots
  round the centre (the newest four per actor). Sized as the scene's sprites (1x on the boss).
- A projectile's `delay` (client cycles, below `ticks` x 30) sets it off that long after the step's tick, as the
  game's projectile delay; it still lands on `ticks`, or `cycles` client cycles after the step's tick (the game's
  end time, which need not be a whole tick; up to `ticks` x 30). `progress` (default 64) is how far toward its
  target it sets off, `slope` its climb angle (256 a turn), both as the game's projectile packet carries them
  (a tile-to-tile shot often has 0 for both). A `mapAnim`'s `delay` starts it that many client cycles after the
  step's tick, as the game's map anim delay (an impact sent with its shot, landing with it).
- `move` walks the actor from where it stands (one tile a tick; two with `run`, or always two in a scaled scene)
  along the client's straight-then-diagonal line to the tile (`lineTiles` / `moveAt`); while it moves it faces its
  steps, then its `face` again; an actor with no `face` (its own, `beside` or a step's this loop) keeps facing the
  way it last stepped, and before its first step of a loop (held, tick 0, after a restart) it already faces that
  first step, or, when the loop brings it home, the way it came back; it never turns to the viewer unless its steps
  go that way (an exact move turns nobody). Every loop starts it back on its own `at`, so a scene moves it back itself. A seq
  the actor is playing goes on over a step only where the game's client lets both run (`playsOverStep`: the seq
  def's op 9 for a seq started on a step tick, op 10 for one started standing, both defaulting to "plays over
  movement" when the seq has an interleave order or bone mask) - an npc's jab thrown as it steps in; any other seq
  is dropped for that tick. `exact` (1..60 client cycles) makes it the game's exact move instead: the actor slides
  to the tile in a straight line within the step's tick, still facing what it faced and playing its seq, with no
  click cross (a dodge hop).
- `move` on `'boss'` (not in a fixed scene): `to` is an offset from where the boss stands, in scene tiles (x to
  the viewer's right, y toward the viewer, [0, 0] = home), not a scene tile. It walks there on its own walk seq one
  world tile a tick (two with `run`), facing its steps, or slides there with `exact` (a charge); no click cross, and
  the camera fit ignores it. Its shots still leave its drawn model, and an `orbit` round `'boss'` goes with it, the
  centre sliding over each step. A loop starts it back home, so a scene walks it home itself. On an arena floor
  (`SceneAnchor.floor`) a target whose footprint is not all walkable holds the boss on its last target, so a host
  that follows a player about with one-tile steps never walks it into a wall; an `exact` move is never held (a
  boss that surfaces elsewhere in water). The follow camera (below) cannot
  follow `'boss'`; the fit frames the boss at home and every actor's `move` targets.
- `marks`: tile markers with a countdown, from the step's tick for `ticks` ticks: each scene tile's footprint
  (`scale` world tiles a side) outlined and filled translucent in `colour` on the overlay layer, under the sprites,
  with the ticks left in its middle (`ticks` on the first, 1 on the last; gone after it). Moved with a fixed scene.
- `once: true` plays the timeline once (`loop` = its length, up to 1500 ticks) and then holds the state of its last
  tick: no restart, props its steps hid stay hidden, shown locs and items stay (they keep animating on the real
  clock). The host resumes it mid-way with `start` = ticks already elapsed (past the end = the held end), so a page
  can keep its own start time and re-send the scene after a slide change. `frame` lists scene tiles the camera frames
  instead of the props' extents, for a line that walks out of view.
- `show` / `hide` hold from their tick to the end of the loop; every loop starts from each prop's own `hidden`.
  They also take `'boss'`: hidden, the front boss is not drawn (a boss gone under water between surfacings), and it
  starts each loop shown.
- `form` (an npc id, actor `'boss'` only): from that tick the front boss is drawn as that npc, its models, stand seq
  and size about the same middle (whole tiles), as the game's transform: a seq it started before the step stops. It
  holds into the next loop until that loop's first `form`, so a loop that ends in the form it opens in wraps clean;
  a scene with no `form` draws the slot's own npc. A boss with phases shows one with a `form` on tick 0.
  A `once` sprite plays its frames from each show, then draws nothing.
- Sprites are drawn on the overlay layer, on the floor centred on the tile or over an actor's head, sized to the
  scene's models as the game's 1x sprites are to its own: their pixels times the scene's scale times the stage's
  px per unit at the scene over `SPRITE_PX_PER_UNIT` (0.5, a player about 100 px tall at the default zoom; own
  value), in half steps, never under 1x. A head icon or click cross so keeps its size next to the player at any zoom.

### Loot
Floating items can appear one after another, circle a point, bob, be thrown out of an actor and carry a rarity colour, as a drop shown on the ground (own look; motion maths in `src/render/loot.ts`, tests `loot.test.ts`,
`stageSceneLoot.test.ts`).

- `npc: <npc id>` on an item: the item is drawn as that npc's model (its def models and recolours, idling on its
  stand seq, lit as an item) instead of the obj's inventory model, and moves, spins, tumbles, takes its tint and scales
  exactly like any other item (a pet shown as its creature, not its inventory picture; `ModelStore.lootNpc`). `item`
  stays required and is drawn when the npc has no model.
- `appear` (tick of the loop): hidden until then (on top of `hidden` / `show` / `hide`), then it scales in over
  `LOOT.pop` (12) cycles; every loop starts hidden again. Several items with rising `appear` come one by one.
- `beam: [r, g, b]` (0..255; the name is kept): the item's rarity colour. The item takes a slight pull toward that hue,
  its lightness and saturation kept (`beamTint`, `LOOT.tintAmount`), and two marks of its own in the colour, both
  swelling in over `MOTE.swell` cycles from its appearance or landing and steady (no flare): a soft rim hugging its
  silhouette, and a few tiny soft motes born inside it that drift a little up and out and fade (`moteField`, the glint
  specks' fx mode 5; an orbiting item's mote stays where it left the item). The rim is the item's own faces drawn
  again, pushed out a couple of screen px along their normals and back along the eye's ray, only those seen from
  behind (an inverted hull, `DynamicEmitter.emitRim`): a bright inner line and a wider, deeper, fainter outer one in
  the alpha stream, thinner on a model small on screen (`RIM` in `src/render/loot.ts`). A pet drawn with its npc's
  model gets the same. No light above, inside or under the item, no halo, pool or column. Mote sizes in `MOTE`.
- `glints` (0..8, default 4): motes off a `beam` item; the rim is a little stronger with more (`RIM.perGlint`).
- Look: items are lit with `lootLight` (the icon light with the def's ambient and contrast, lifted and flatter, since
  the light is baked in model space and the item turns) and are left out of the stage fog (vertex flag 2 in `aTex.w`,
  `Placement.unfogged`).
- `orbit`: moves the item in a circle at its `height` (`at` then only places it in the camera fit). `around` is an
  actor id, `'boss'` (the front boss's footprint centre) or a scene tile; `radius` in scene tiles (0.25..16, scaled by
  the scene scale), `periodTicks` a whole turn (2..300, negative = the other way), `phase` (0..1 turns, default the
  item's index over the item count, so a ring of items spreads evenly). The item keeps turning at its `spin`.
- `tumble: { axis, speed }`: the item rolls in place about its own bounding-box centre (not its base) on a fixed
  axis: `axis` any non-zero [x, y, z] (normalised by the sim), `speed` a whole number of JAU11 a tick (2048 = a whole
  turn, negative = the other way), so a host draws a different axis per item from its own seed. A readable rate is
  300-600 (a whole turn every 2-4 s; 24 is one turn a minute). The sim adds a second roll about an axis square to it at
  0.41 of the speed (`TUMBLE_WOBBLE`), so the item turns on two axes. It replaces `spin` (the vertical turn is
  ignored) and rides on top of `orbit` / `hover` / `drop`. The rotation matrix (Rodrigues, `tumbleAt` in
  `render/loot.ts`) is rebuilt per frame from the elapsed cycle, into one shared array.
- `hover`: bobs up and down `amp` units (0..256) every `periodTicks` (2..300), each item a different phase; `true` =
  10 units every 5 ticks. Works with or without an orbit.
- `drop: { from, tick }`: from `tick` of the loop the item arcs out of the actor (from the point it stood at when
  that loop's first frame was built, at about 0.6 of its height) onto its tile `at` in 34 cycles, bounces once and
  lands at `height` (default 24 units, not 96). `drop` is not combined with `orbit` or `appear`
  (its `tick` is when it appears).
- The new sub-objects refuse a key they do not know; `items` itself ignores unknown keys, as before.

### Scenery
A scene can stand on real ground instead of the bare stage, with a few locs round it. Neither counts in the
`fit=front` camera fit, and the default stage has none.

- `ground`: the floor of the cache map's tiles `w` x `h` (2..96 each) from SW tile `from` (world x, y, plane), with
  that map's ground decoration (shape 22 locs: many floors, the Chambers of Xeric's for one, are drawn by them), its
  centre on scene tile `at`, each tile `scale` world tiles, turned with the slot (the patch's north away from the
  viewer). Heights are flattened (the light keeps their slopes) and it sits just over the stage glass, under every
  model and ground spotanim. Its edge is an ellipse inside the rectangle: see-through at the rim, solid `fade` tiles
  in, and darkening from the middle out (`GROUND` in `src/render/stageGround.ts`), so it fades into the backdrop
  with no hard edge. Built once per patch from the map squares (`buildGroundPatch`), drawn each frame in the
  dynamic stream (`emitGroundPatch`), carried with a fixed scene. Its regions load as a floor (`AssetManifest.floors`:
  the map square, floor configs, overlay textures and its ground decoration's models; no other loc models).
- `decor`: locs (shape 10) placed like `locs` (footprint centre on `at`, `rotation`), `scale` 128 = their cache
  size times the scene's. They cannot be named, hidden or stood beside.
- `ground.place: [x, y]` makes the patch a real place: the map tile scene tile [0, 0] stands on. The patch then
  draws the map's locs inside it as well (walls, wall decoration, objects and ground decoration, each lying on the
  flattened floor and casting its shadow on it; roofs, shapes 12..21, left out), and the planes under its own
  through its holes. Locs of the other planes are drawn as the game shows them with roofs hidden: those of a lower
  plane that rise over the place plane's floor (a ship's hull under its deck), and of a higher plane those on tiles
  flagged to show from below (settings bit 8: a mast top, a palm's crown; an upper storey is not), each at its own
  ground's height over the place plane's. A multiloc (a loc whose look a varbit or varp picks) draws its form for
  value 0, the game's look before the server sets one. Wall decoration of shapes 5..8 is pushed off its wall or
  diagonal as the game does. A scene loc on a map object's tile stands in only for an object of the place's plane. Laid out facing the nearest cardinal way and turned the rest as every non-fixed scene (above),
  every prop stands on its own map tile on any slot. Map tile (x, y)
  is scene tile `placeAt(place, view, [x, y])` (`src/app/stageScene.ts`: [x - px, py - y] for view 0); a prop
  bigger than a tile names its SW map tile (so does a `move` or `path` tile of an npc bigger than a tile); loc `rotation` and a numeric `face` are the map's. A scene loc on a
  map object's tile stands in for it whatever its id (the patch leaves the map's object out: a lit brazier for the
  map's unlit one), and for any other map loc of its own id there, so a player can stand `beside` it. A place is real size (scale 1, `scale` is not used) and cannot be `fixed`. `ground.at` is
  not used. An object or ground decoration of the place whose def has an anim of its own (a fire, a fountain) is
  not baked flat with the rest: the patch lists it (`GroundPatch.live`) and the renderer poses it each frame on that
  anim, as the game draws it; walls and wall decoration stay still.
- A scene loc's `anims` is its own cycle of seqs, each for `ticks` ticks (up to 16 entries), over and over on the
  scene's clock from tick `animStart` (default 0). A loc seq plays once, so the game sends it again every tick,
  and so does the scene (each tick starts the seq of that tick afresh); a held `once` scene keeps cycling. An entry
  with `seq: -1` is the loc at rest for its ticks (a cannon between shots). An entry with `once: true` is sent on
  its first tick only and plays through (a seq longer than a tick that the server sends once: the Hydra's vents).
  Without `anims` a scene loc loops its def's own anim. Take the cycle from a recording's `loc_anim` lines.
- `arenaLocs`: with `arena=1` and no scene `ground`, the boss arena's animated objects (those whose def has an
  anim, posed per frame) of loc id `loc` run this cycle in place of their def anim, the same way as a scene loc's
  `anims` (the Hydra's three vents erupting together every 8 ticks). An object the arena's cutaway leaves out stays out.
- `ground.view` 0..3: the place's side the viewer looks from (0 south, the default: the map's north away; 1 west,
  2 north, 3 east). `ground.open: true`: an indoor place as a cutaway, walls and wall decoration (shapes 0..9) on
  map tiles nearer the viewer than the `place` tile's row left out.
- Its regions load with the scene (`AssetManifest.places`: the map squares, floor configs, overlay textures and
  the def, models and retextures of every loc inside it), so `sim:preload` covers it.
- A host keeps decor clear of the actors and of whatever it draws over the frame.

### Screens
`screens` stands up to 4 flat pictures in the scene (a screen a crowd watches). Each is a quad whose bottom edge's
middle is on scene tile `at`, `width` x `height` tiles (0.25..16, times the scene's scale), its bottom edge `lift`
units over the ground (0..2048, times the scale), turned every frame to face the camera (its width runs along the
camera's right). It is drawn opaque after the models with the depth test on and depth written
(`src/render/screenDraw.ts`), so actors, locs and crowd players nearer the camera cover it and it covers what stands
behind it. `image` is a root-relative path on the frame's origin (`/img/x.jpg`) or an http(s) URL served with CORS,
stretched to the quad (pick `width` / `height` at the image's aspect); it loads once per URL and the screen draws
nothing until it is in (a failed load logs one console warning and never draws). `border` units (0..64, times the
scale) of near-black band inside the edge frame the picture. A screen is a prop: `hidden` and step `show` / `hide`
name its `id`. It is not in the camera fit, not picked, takes no stage fog or floor reflection, and grows / shrinks
with the scene's spawn and despawn about its bottom middle.

### Arenas
With `arena=1` a boss slot stands in the arena of its own fight (`src/app/stageArena.ts`): the map round where the
boss stands at the start of its fight, built as a real place (`ground.place` above: floor, walls and locs, every
plane the fight draws and every plane under them) 7 tiles past its footprint each side (`ARENA_REACH`) and kept inside the
fight's own regions, centred under the boss (off centre where a region edge cut it), its rim faded into the
stage. The room is turned so the viewer looks from the players' side: the side of the boss's footprint the fight
puts the player on at its start (`view`, by the larger of the two offsets from the footprint's centre: 0 south, 1
west, 2 north, 3 east), so the Olm is at its wall and Zebak in his pool with the room in front; an encounter whose
start is not where its boss is fought names the side itself (`info.arenaView`: the Hueycoatl's player starts at the
mountain's foot, east of the head, which faces south and never turns). The boss keeps
facing out of its slot; the room turns under it (the cardinal turn plus the slot's own). Every wall nearer the
viewer than the boss's middle row or column is left out, and every standing loc there (pillars, rocks) within one
tile past the boss's half width across the view (`ARENA_CUT_MARGIN`), so nothing of the room hides the boss; flat
locs (a floor laid as locs, `GROUND.flatTop`, or low for their footprint, `GROUND.flatSheet`: the Silk Chasm's floor is
5 x 5 and 7 x 5 web sheets 40-51 units tall), locs under a bridge tile of the plane above (the players' floor
there: the Leviathan's raised floor round its pit is objects under bridge tiles), locs the encounter names as its
floor (`info.arenaFloor`: Ocellus' cross arms, 3 x 11 slabs with a 103-unit raised edge) and objects off to its sides
stay. A loc is in the patch only when its SW tile is: a floor of big objects needs `info.arenaReach` to take in every
piece's SW tile (Ocellus: 12, his 9 x 12 quadrant slices start 12 tiles off his spawn). The arena keeps the map's heights
(`relief`): the ground under the boss's footprint centre lies on the stage floor, higher ground (a bank, a raised
platform) stands up from it, and nothing goes below it (lower ground and lower planes lie flat there, or the stage
glass would hide them); the light is the real slopes' either way. Everything the scene stands on that floor (actors
as they walk, the boss, floor items, projectile ends, spotanims) takes the floor's height under its own point,
sampled across the tile as the game does (`GroundPatch.heightAt`, the renderer's `groundAt`), so nothing sinks into
a bank or floats over a dip; an orbiting item keeps its ring level at the height under the circle's centre.

- A boss's plane can be below the players' floor: Zebak stands in his plane-0 pool while the platform the players
  fight on is plane 1 (bridge tiles over plane 0's own floor). Drawing only up to the boss's plane showed plane 0's
  floor under the bridge (a bright teal slab) where the platform is.

- Where the boss stands comes from the encounter itself: it is started with its default options and first preset
  on an open map with no game data and run up to 20 ticks: the boss-flagged npc, else the lobby npc, else its
  camera target (the Great Olm), else the middle of the npcs up by then (the Nylocas' pillars). Its planes are the
  fight's `planes` and every plane under them.
- The arena loads with the slot's showcase seqs (`warmPresence`), so the slot spawns standing in it and
  `sim:preload` covers it; it grows and shrinks with the boss (spawn and despawn).
- It shows under the front slot while the stage is not empty and the scene brings no `ground` of its own (a
  scene with only actors stands in it); it eases in and out over `ARENA_FADE_MS` when a scene with ground comes or
  goes.
- An `npc:<id>` slot stands in its own lair when `src/app/stageNpcArenas.ts` (`NPC_ARENAS`) has its id: the boss's
  SW tile, the planes to draw and the viewer's side, each with its source (an encounter whose arena it is, a
  recording, a wiki page by oldid). It is built exactly like an encounter arena (`arenaAround`: same reach, rim,
  cutaway and relief) at the npc def's size, kept inside the entry's `regions` when it has them. Instanced lairs
  are the map copy the instance is built from; the Dagannoth Kings share their lair, each on its own tile. An id
  not in the table has no arena. `SIM_NET=1 npx vitest run src/app/stageNpcArenas.net.test.ts --silent=false`
  checks every entry against the cache (map squares exist, the footprint is on drawn floor inside the patch, a
  bridge plane over it is drawn) and prints each patch as an ASCII grid with its named locs.
- Ids are not checked against the cache; one with no def draws nothing. `SIM_NET=1 npx vitest run
  src/app/stageScene.net.test.ts` loads every id of the sample scene.

### Crowd
`crowd` draws up to 1500 players beside the 32 scene actors, cheaply (`src/render/crowd.ts`, `crowdDraw.ts`, the
fields and layout in `src/app/stageCrowd.ts`). Not for a `fixed` scene; scene actors stay the way to stand a few
named players.
- `crowd: { count, seed, area: [x0, y0, x1, y1], avoid?, looks, emotes, period?, rest?, live?, grow?, wave?, face?, dense? }`. Players
  take distinct tiles of `area`, one player a tile standing in its middle (inclusive scene tiles, each within 48 of the origin, wider than an actor's 16),
  chosen by `seed` (the same scene draws the same crowd) off `avoid` rectangles, a scene actor's own tile (its
  neighbours stay free, so an actor can stand inside the crowd) and the tiles on and next to a loc; with fewer free
  tiles than `count` it draws fewer. `looks` is a deck of 1..32 bodies (`{ player?: item ids, look? }`, as an
  actor's) dealt round the crowd in turn; `emotes` 1..6 seq ids. `dense: [x, y]` gathers them round that scene tile
  instead of spreading them evenly: every free tile is taken from there outward over the oval through the area's
  edge on each side (distance 1), a little seeded noise on each tile's distance making the rim ragged, so the crowd
  is a solid mass with no hole inside, not a filled rectangle; size the area so `count` reaches near its edge.
- Every player keeps its own time: a start offset (random over a few rounds, or the `wave`), a speed 0.8..1.25x of
  the scene clock, and a round of `period` ticks (default 8, 2..60) in which it plays one emote drawn for that player
  and round (a seeded hash, never Math.random), or just stands when the draw falls in the `rest` share (0..0.9,
  default 0.4). The stand loop is offset and scaled per player too, so no two move in step. `wave: { from,
  ticksPerTile? }` instead starts each player's first round later the farther it stands from that scene tile
  (default 0.15 ticks a tile), so a cheer sweeps through. `face` is 'viewer' (default) or a scene tile; each player
  turns a few degrees off it. A player is picked by nothing and has no spotanims, hits or overheads.
- `live` (0..1, default 1): only the players whose look is in that share of the deck (from its first entry) and
  that stand at least 24 px tall on screen animate; every other player holds one stand frame of its own, still. A
  thousand players then draw from a few hundred posed runs instead of filling the buffer with every emote frame.
- `grow: true` (needs a `camera`): the players are ordered nearest first to the centre of the camera's `from`
  framing and show only as the camera pulls out, none at `from` and all at `to` (the shown share is the eased pull
  squared, so the count follows the area the view takes in).
- Drawing: each (body, animation, sampled frame, detail) is posed once into a shared 64 MB vertex buffer (all faces, no
  per-view sorting: the GPU culls and the depth buffer orders, so a cape no longer paints over a plate as the game's
  painter order would), and a frame draws each run as one instanced call; position, facing and size come from the
  main shader's `aInst` / `uInstScale`. Detail steps down with on-screen height in four levels (over 48 px full; over
  24 px vertices merged on a 6-unit grid; over 12 px 10 units; below that 16: each at most about 1.5 px, so a far
  player keeps its shape; coarser grids drew the crowd as blocks), and farther players share fewer
  sampled frames (every 2nd, 4th, 6th, 10th). Emote frames are sampled every 3 cycles; runs build lazily, at most 24 or
  6 ms a frame, and a player whose run is not built yet draws another frame of its animation. WebGL2 only: the WebGL1
  fallback draws no crowd. `__sim.renderer.crowdStats` reads the last frame (players by detail, instanced calls,
  vertices, runs built, bytes).
- A stage embed renders at most 60 frames a second whatever the display (the game itself ticks every 0.6 s), so a
  144 or 240 Hz screen does not multiply its cost.

### Camera move
`camera: { from, to, ticks, start? }` (`frame`-style lists of 1..8 scene tiles within 48): with `fit=front` the stage
frames `from` at scene tick 0, holds it until tick `start` (default 0), then pulls to the framing of `to` over `ticks`
ticks (eased; the distance in log steps) and holds that. Counted from the scene's first tick, never restarted by its
loop. Each end is the fit `frame` would give (the `fit=front` rules), so a `once` scene is not needed. A crowd with no
`frame` or `camera` is framed on its area's corners.

### Follow camera
`follow: { actors, margin?, size?, marks? }` (`src/app/sceneFollow.ts`, framing `followView` in `src/app/ring.ts`):
with `fit=front` (an empty stage, or a boss up at the slot's pitch unless the scene sets `pitch`) the camera tracks
1..8 scene actors instead of a fixed framing; `boss` (with a boss up) is the front boss as it stands on its slot. Once a tick it frames every tile they stand on from 2 ticks back to 2 ticks ahead (the scene is known ahead,
so the camera sets off with a lunge and holds a moment before closing in), each as its body (footprint, at most half
a tile wider, and its posed height); the camera then eases after that framing, critically damped (no overshoot), the
pan quicker than the zoom, so a step, a run or an exact move never snaps it. The target it eases after is blended each
frame from this tick's framing to the next tick's, so it never steps on a tick boundary.

- The focus moves to the middle of the ground they stand on, so the view angle is the stage's own (yaw straight in
  at the slot, the scene's `pitch` or the stand-in's); the lens shift centres their bodies' box on the stage.
- `margin` (0..0.4, default 0.12): share of the stage's width and height kept clear on every side.
- `size` ([smallest, largest] shares 0.02..1, default [0.2, 0.5]): the tallest followed actor's drawn height (feet to
  top) as a share of the stage's height. The camera never comes closer than `largest`, and goes further than
  `smallest` only when their bodies would not fit even with no margin, so nobody leaves the frame.
- `marks` (0..8 tiles, default 0): spotanims and tile markers within that many tiles of a followed actor's footprint
  are kept in view too (a slam's struck tiles), each only while it plays (its seq's length).
- `frame` / `camera` still frame the scene until it plays, and on a stage built before `follow` (which ignores it).
  A new play, a resize and a fade swap put the camera on the framing at once. Not for a `fixed` scene.

## Music embed

`embed=music` plays the game's music tracks from the cache on the cache's own instruments, for a host page that
wants music before (or without) the stage. Code: `src/app/musicEmbed.ts` (query, messages, loading),
`src/audio/music/` (synth, player, crossfade), `src/cache/music.ts`, `musicpatch.ts`, `vorbis.ts`,
`musicbank.ts` (decoders; formats in cache.md 11.1).

```html
<iframe src="index.html?embed=music&tracks=scape%20main,sea%20shanty%202" allow="autoplay" hidden></iframe>
```

- No renderer, canvas drawing, ring, UI or loading screen; the page stays black. It loads only the master index,
  the index 6 table (track names), each asked track and the patches and samples of the keys that track plays.
- `volume=<0..1>` (optional): the master volume from boot, as `sim:volume` before any message; a host with a
  saved mute passes `volume=0` so nothing sounds before its first message arrives.
- `tracks=<name,name>` (optional): load these at boot, in order, before any is asked, so a later switch has no
  wait. Names are the game's track names in any case; the cache spells some without the space before a final
  number ("sea shanty2"), and both spellings find it.
- A cold load of Scape Main and Sea Shanty 2 is 100 fetches, 365 KB from OpenRS2 (the master index and index 6
  table 13 KB, Scape Main 279 KB, Sea Shanty 2 another 73 KB; `src/cache/music.net.test.ts`). The same IndexedDB
  store as the sim keeps them, so a later visit fetches nothing.
- Each track is rendered in 6 s chunks behind playback (Scape Main's 248 s in about 0.5 s of work in all) and
  loops for as long as it plays, the notes still sounding at its end carrying into the start of the next loop.
  Memory: about 44 MB of audio for Scape Main, 22 MB for Sea Shanty 2, freed when a track has faded out.

| From host | Does |
|---|---|
| `{ type: 'sim:music', track, fadeMs?, volume? }` | crossfade to `track` (a track name, or `null` = fade to silence) over `fadeMs` (default 3000, 0..60000), equal power: the old track falls on cos, the new one rises on sin. `volume` (0..1, default 1) is the new track's own level under the master volume; the same track again only moves to the new level over `fadeMs`. The old track keeps playing until the new one has loaded |
| `{ type: 'sim:volume', volume }` | master volume 0..1 (the host's volume control), eased over about 0.15 s. Volume 0 fades out over 80 ms and then suspends the audio context (no output stream at all); any other volume resumes it, the track going on where it stopped |
| `{ type: 'sim:resume' }` | resume the audio context: send it from the host's first click or key press. A click or key press inside the frame does the same. Ignored while the volume is 0 |

| To host | When |
|---|---|
| `{ type: 'sim:hello' }` | once at boot, when the frame listens |
| `{ type: 'sim:music-state', playing, blocked, track, loaded, total }` | on any change, at most every 100 ms: `playing` = a track is scheduled and the context runs; `blocked` = the browser keeps the context suspended until a user gesture (show "click for sound"; never set for the suspend at volume 0); `track` = the asked track or null; `loaded` / `total` = files loaded and known so far, as `sim:progress` (neither goes down, `total` grows as a track's patch list is read) |

- Messages are taken only from `window.parent`; posts go to it with target `'*'` (no private data).
- Browsers keep an AudioContext suspended until the page has had a user gesture. A gesture in the host page does
  not by itself count inside the frame: the host forwards it with `sim:resume`, and the iframe should carry
  `allow="autoplay"`. Whether a forwarded resume is honoured differs by browser: UNVERIFIED; `blocked` in
  `sim:music-state` says what happened.
- Levels: the synth works in the game client's integer volume units; the output gain at volume 1 is
  `MUSIC_GAIN` 0.5 (`src/audio/music/player.ts`), chosen so Sea Shanty 2 (peaks at 1.42 of full scale in those
  units) does not clip. The client's own music level is UNVERIFIED.
