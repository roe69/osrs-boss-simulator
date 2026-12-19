# UX spec: what the player sees and does

Defaults below are `DEFAULT_SETTINGS` in `src/shared/settings.ts`; the rows are `src/ui/settings/schema.ts`.

## 1. Page shell

- One full-window canvas game with HTML chrome over it. On the boss select screen the top-left bar has `Menu`
  only; in a fight it has `Menu`, `Plugins`, `Boss select`, `Practice`, `Actions` and `Replay`. An FPS number sits
  under the minimap. The boss bar is at the top centre of a fight.
- `Menu` opens the game menu (section 4). Settings and Plugins open as side drawers: Settings on the left,
  Plugins on the right. Each has a search box that tolerates one typo, and a close button. The Settings drawer
  starts with a `Restart Simulation (Ctrl+R)` button and ends with the keybinds and the build id.
- Overlays that pause the sim: the setup modal, the drawers, the game menu, the All Settings window, and the page
  losing focus when "Pause simulator when unfocused" is on (off by default; never on boss select). The fight timer stops while one
  is open.
- On software rendering a toast names the detected renderer and gives two tips (turn hardware acceleration on;
  lower the 3D render scale). After it is dismissed a small pill stays: "Software rendering, reduced performance".

## 2. Boss select

Code: `src/app/ring.ts` (ring layout, turning and camera, pure), `src/app/lobby.ts` (the 3D stage and the groups
table), `src/app/showcaseSeq.ts` (the front boss's attack cycle), `src/ui/screens/bossSelect.ts` (DOM),
`src/ui/screens/bossSelectLayout.ts` (geometry), wired in `src/app/main.ts` (the phase is still named `lobby` in
code).

- The game loads into the boss select screen; Return to boss select, the top bar's `Boss select`, the home
  teleport and the end of a fight or replay all come back to it. No player, no walking and no game HUD here.
- The ring: every registered boss stands on one big ring, in `LOBBY_GROUPS` order (Chambers of Xeric, Theatre of
  Blood, Tombs of Amascut, The Fractured Archive, God Wars Dungeon, Desert Treasure II, Inferno and Fight Caves,
  Fortis Colosseum, Slayer bosses, Kourend and Kebos, Varlamore, World bosses, Quest bosses, Minigames,
  Free-to-play bosses, Practice; a raid's bosses in its room order, every other group from the lowest combat level
  up; a boss in no group goes in a last "More bosses"), each at its def size and scale (the
  model is never scaled) and facing straight out from the ring's centre. Neighbours are spaced by their posed
  bounding cylinders (radius to the farthest drawn vertex over the stand seq) plus a gap (`RING.gap`, 252 units),
  wider between groups (plus `RING.groupGap`, 364), so no two overlap.
- The look, a boss standing on black glass in fog: a dark glossy floor shows a faint mirror image of each boss
  under it (the posed models drawn a second time mirrored about the ground, dimmed, slightly cool, fading out
  within about a tile below the floor); the floor's gloss brightens toward the horizon and in a long soft band of
  overhead light behind the front boss. Thin sheets of ground fog in the front boss's group tint (value noise,
  four sheets within the lowest tile) drift slowly sideways, thin round the front boss and thicker away from
  it, so far neighbours sink into it. The backdrop is near black with a very slow large-scale fog gradient and a
  broad soft wash of light from above. No rings, no glyphs, no rising particles. Everything past the front boss
  also fades into the dark with distance. Drawn by the renderer's fx stage (`src/render/fx.ts`, shader
  `src/render/shaders/fx.ts`, mirror pass `uReflect` in `src/render/shaders/main.ts`). Only the front boss and
  three neighbours each side are drawn (`drawnSlots` in `src/app/ring.ts`), faded by true transparency along the
  ring to nothing at the fourth; nothing farther round is drawn, mirror images included, so nothing shows as a
  dark shape.
- The spotlight: a soft light from above singles out the front boss while its neighbours stay in the dimmer
  ambient light - a faint shaft in the fog through its axis (soft across, narrowing upward, fading in off the
  floor and out above the boss, broken by slow mist), a soft lit patch on the glass under it where the cover thins
  so its mirror image shows stronger, and its model lifted a little in brightness (`SPOTLIGHT` in
  `src/render/fx.ts`). No hard edges, no outline. It follows the ring (`spotlights` in `src/app/ring.ts`): at rest
  it is all on the front boss; a step hands it from the old front boss to the new one as the ring turns; a far
  jump moves it under the fade. Portrait cards get a faint still spotlight (weight 0.5), no glints.
- Glints: faint soft specks of dust catch the light on and round the front boss inside its cylinder (`SPARKLE`,
  `sparkleField` in `src/render/fx.ts`), kept subtle: each fades in, brightens a little and fades out at a scattered
  place, drifting up slowly, then shows again somewhere else; about two thirds of the slots are alive at once, varied in size
  and timing, in a warm white tinted a little toward the group's colour, added on. A pure function of time (no
  random numbers, no allocation per frame); they fade with the spotlight's weight.
- The camera sits outside the ring looking in at the front boss, so every boss is seen from its front (never its
  back): the view stays within 35 degrees of the front boss's facing. The camera has one pitch and one
  distance for every boss, fitted once to the cylinder that holds all of them, so stepping between bosses never
  changes the zoom and bosses show at their true sizes next to each other. Portrait cards keep a fit per boss.
- Turning: nothing drags the ring. The wheel turns one boss per notch, Left / Right and the two always-visible
  previous / next buttons at the stage's left and right edges (vertically centred on the boss) the previous /
  next boss, Up / Down the first boss of the previous / next group. A turn of more than three bosses fades the
  ring out, cuts most of the way and fades back in for the last part. All of it is time-based.
- The selected boss performs: as soon as it is selected, while the ring still turns to it, it plays its showcase seqs
  (`EncounterInfo.showcase.seqs`, its own attack animations from its data module) one after another with idle
  between, silently; the others idle. Its seqs load the first time it comes to the front.
- Clicking the front boss opens `Set up fight`; clicking another visible boss turns the ring to it.
- Hero text at the top left, in the game's pixel fonts (RuneStar Plain 12 / Bold 12 at 16px, Quill at 32px for the
  name; `src/ui/fonts/`): the boss's group name as a gold kicker, the boss name, its subtitle and combat level in
  a muted line (cross-fading as the front boss changes), with a build that has the fight counter two muted lines
  under it ("12 simulated, 3,456 total", then "7,890 views" = page loads of the page; fights started by everyone,
  on every page built with the same counter; each card's tooltip adds its boss's count). Every line is one line
  of a fixed height (long text ends in an ellipsis), so the buttons below never move between bosses: `Set up fight` (the setup modal, after the variant chooser for a boss with phases; also Enter) and
  `Quick start` (starts at once with the last setup, as the Encounters dialog's `Enter`).
- Dock along the bottom: a square portrait card per boss (each drawn once at boot behind the loading screen, on
  the same floor with its mirror image and a little fog, the model's own screen box fitted to 80% of the card),
  grouped under the group names in `LOBBY_GROUPS` order; the name is the card's tooltip. The dock shows every
  boss at once and never scrolls: groups flow left to right and wrap onto further centred lines, each its label
  over its cards in one row or two, at the biggest card (24 to 96 px) that keeps the dock within 40% of the
  window's height; a window too small for 24 px cards gets a taller dock. With today's 94 bosses it is four lines
  of one-row groups: 28 px cards at 1000x720 (dock 283 px), 36 px at 1280x720 (261 px), 48 px at 1600x900
  (309 px), 60 px at 1920x1080 (357 px), 86 px at 2560x1440 (573 px).
  The front boss's card is outlined; the dock and the ring stay in step both ways.
  Clicking a card turns the ring to that boss (a far one fades through); clicking the front boss's card opens
  its `Set up fight`. Hovering a card selects nothing. Portraits are drawn from the steepest ring pitch
  (`PITCH.high`), so the floor and its fog fill the card with no horizon band.
- The front boss is kept across reloads (localStorage `sim.bossSelect`); the default is the first of the table.
- `Menu` > `Encounters` and Ctrl+K open a list dialog: a boss list (with `Return to boss select`) and, per boss,
  `Configure` (opens the setup modal) and `Enter` (starts at once with the last setup).
- `Menu` > `Replays` lists saved fights (docs/replay.md).

## 3. Encounter modal (setup screen)

The modal is the "loadout + what to practise" screen; its layout and behaviour are in docs/setup-ui.md.

- Header: boss name, close button (Esc).
- Setup: `Presets` (the boss's gear presets), `Your loadouts` (saved setups), `Import` (a wiki DPS calculator
  loadout or an Inventory Setups export, pasted) and `Export to clipboard`, `Reset to defaults`.
- Equipment and inventory editor: the character column (equipment, inventory, the rune pouch's slots, deposit
  buttons, spellbook) beside the `Items` tab, a bank-style item grid in sections (docs/setup-ui.md 3.10): click a
  slot, then an item, to fill it; drag items between the grid and the slots; withdraw 1 / 5 / 10 / X / All,
  shift-click to wear. The slot menu has Replace, Remove, Take off, Wear and Fill empty inventory slots, and a
  stack quantity field. The toxic blowpipe always uses dragon darts.
- Levels: Attack, Strength, Defence, Ranged, Magic, Prayer, Hitpoints and Agility, with `All 70` / `All 90` /
  `All 99`; a boost preview; quick prayers at start; the Deadeye and Mystic Vigour unlock (replaces Eagle Eye and
  Mystic Might in the prayer book).
- Encounter options in two sections: Preparation and Mechanics (an add-on may add a third, docs/addons.md). Each is a checkbox or a choice with a
  "?" hover tip. Every encounter lists the setup options Auto-Prepot, Quick prayers on, Invincible (on) and On slayer task (off) in
  Preparation. Each boss adds its own; they are in docs/bosses/<boss>.md.
- Footer: `Wiki` link, `Cancel`, `Start encounter`.

## 4. Fight start, HUD and in-fight menus

Start: a "NOW ENTERING / <BOSS>" title card with a big number and a 3-2-1-GO track. It counts in game ticks
(default 3, range 1-5). The setting is "Countdown" in the Settings drawer. With Auto-Prepot on, the player spawns
boosted.

HUD (layout from the Interface settings, Resizable - Modern by default):
- Minimap top right: compass (click = face north), round map with NPC and player dots, and orbs for Hitpoints,
  Prayer (click toggles quick prayers), Run Energy and Special Attack.
- Boss bar (Boss Health Bar plugin): name, hitpoints and percentage, each toggleable.
- Infobox row: tick counter box (coloured per tick) and boost boxes.
- Side panel with 7 stone tabs: Combat (F1), Skills (F2), Inventory (F3), Equipment (F4), Prayer (F5),
  Spellbook (F6), Settings (F11).
  - Combat: weapon name, combat level, style buttons, auto retaliate, special attack bar.
  - Skills: boosted / base grid. Equipment: the paper doll. Prayer: the full prayer book with a points footer;
    prayers toggle on the next tick. Spellbook: the spell grid.
  - Settings (F11): the game's settings tab (Controls / Audio / Display pages and an `All Settings` button that
    opens the All Settings window). Audio rows are Master Volume, Mute when unfocused, Sound Effects and
    Area Sounds.
- Chatbox bottom left: the filter stones (All, Game, Public, Private, Channel, Clan, Trade), a `Collapse` button,
  game messages and NPC speech. Transparent by default; clicks go through it by default.
- Context menu in OSRS order; the top entry is the left-click action. NPC: Attack / Walk here / Examine / Cancel.
  Inventory item: its ops, `Use`, `Examine`, `Cancel`. Shift held: `Walk here` on top, so Shift + left
  click walks to the tile under an npc or a loc instead of attacking or using it; then `Mark` / `Unmark`, and
  `Label` and `Color` on a marked tile (Ground Markers plugin).
- XP drops on the right: skill icons and the total, then the predicted hit in brackets.
- Tile overlays (Tile Indicators plugin, on by default): true tile, hover tile (corners only) and destination
  tile (corners only).

Top-bar menus in a fight:
- Practice: `Jump to phase`, with the phases the boss defines.
- Actions: the boss's one-shot debug actions (spawns, triggers).
- Boss select: returns to the boss select screen.
- Replay: plays the fight back (docs/replay.md).

Game menu (`src/ui/screens/gameMenu.ts`): the top bar `Menu`, or Esc with nothing else open (Esc first closes the
right-click menu, then the top drawer or dialog). In a fight: Resume (Esc), Restart encounter (Ctrl+R), Change
setup and Return to boss select as big buttons, then Other encounters (Ctrl+K), Settings, Keyboard shortcuts and
Watch replay. On boss select: Resume, Encounters, Settings, Keyboard shortcuts, Replays.

End of a fight: the screen dims and a panel shows "DEFEATED / YOU DIED / SLAIN IN COMBAT", or "VICTORY / KILL
COMPLETE" with the time and ticks. A "Damage taken" table follows (columns TICK, SOURCE, HIT, PRAYER; newest first;
prayer is "None" when no prayer was up and "-" for typeless hits). Buttons: `Restart fight` (Ctrl+R),
`Watch replay`, `Return to boss select`. Ctrl+R restarts at any time.

## 5. Settings drawer: every entry

| Section | Entry | Choices / range | Default |
|---|---|---|---|
| Simulation | Restart Simulation (Ctrl+R) | button | - |
| | Playback speed | 0.5x / 1x / 2x | 1x |
| | Input Lag | slider 0-1000 ms, step 10 | 30 ms |
| Start of fight countdown | Countdown | checkbox | on |
| | Length (ticks) | 1-5 | 3 |
| | Pause simulator when unfocused | checkbox | off |
| Graphics & Performance | Brightness | 0.50-1.00 step 0.05 | 0.80 |
| | Contrast | 0.50-2.00 step 0.05 | 1.00 |
| | Saturation | 0.00-2.00 step 0.05 | 1.00 |
| | 3D render scale | 0.25-1.00 step 0.05 | 1.00 |
| | FPS cap | Uncapped / 144 / 120 / 90 / 60 / 30 | 144 FPS |
| | Anti-aliasing | Auto / On / Off (Auto is off without hardware acceleration; needs a reload) | Auto |
| | Colour banding | Game / Smooth | Game |
| | Smooth animations | checkbox | off |
| | Remove vertex snapping | checkbox | on |
| | Draw distance (tiles, 0 = all) | 0-184 | 0 |
| | Fog depth (0 = off) | 0-100 | 0 |
| Interface | Layout | Fixed / Resizable - Classic / Resizable - Modern | Modern |
| | Interface scaling | 100% to 300% in 1/6 steps | 100% |
| | Infobox text outline | checkbox | on |
| | Always show npc health bars | checkbox | off |
| | Transparent side panel | checkbox | on |
| | Hotkeys close side panel | checkbox | off |
| | Transparent chatbox | checkbox | on |
| | Click through transparent chatbox | checkbox | on |
| | Interface positions | `Reset` button (Alt + drag positions) | - |
| Audio | Master Volume | 0-100% | 50% |
| | Mute when unfocused | checkbox | on |
| | Sound Effects | 0-100% | 100% |
| | Area Sounds | 0-100% | 100% |

Every row has a per-row "Reset to default" button, shown only when the value has been changed. Settings are kept
in the browser's local storage.

## 6. Plugins panel: every plugin (on/off default, options with defaults)

A panel under the top bar's Plugins button (340 x up to 560 px, a fixed size in both views, inner scroll), moved
with Alt + drag and closed by its X, the button or Escape. It works like RuneLite's configuration panel.

- List view (default): a search box (always shown) over one 30 px row per plugin, alphabetical by title: the name,
  a chevron button and an on/off switch. The plugin's help is the row's tooltip. A plugin with no setting rows and
  no extra controls has no chevron. Search matches the title and every setting label (typo tolerant), so "zoom"
  finds Camera.
- Config view: a click on the name or chevron replaces the list with that plugin's page: Back (chevron + label),
  the title and its switch, the help text, its setting rows, any extra controls (Ground Markers: Import / Export /
  Clear) and Reset, which restores every setting row of that plugin to its default and leaves the on/off switch
  as set. Back or Escape returns to the list at the same scroll position; typing in the search box does too.
- Add-on plugins are listed like the built-in ones.

What each plugin holds (defaults):

- Anti Drag [on]: Require Shift to drag [off]; Ctrl to drag immediately [on]; Drag delay 300 ms.
- Attack Timer Metronome [on]: Show Attack Bar [on]; Show Attack Cooldown Ticks [off].
- Boss Health Bar [on]: Show boss name / hitpoints / percentage [all on].
- Camera [on]: Expand pitch limit [on]; Invert yaw, Invert pitch, Right-click moves camera [all off]; Keyboard
  speed 1; Middle-mouse drag speed 1x; Expand inner zoom limit [on]; Expand outer zoom limit 400; Zoom speed 25.
- Boosts Information [on]: Display boosts Combat (None, Combat, Non-combat, Both); Show relative boosts [off];
  Display infoboxes [on]; Next buff change Boosted (Always, Boosted, Never); Next debuff change Never; Boost threshold 0.
  An infobox with the skill's icon for each shown skill whose level is not its base: the level (or +n / -n), red below
  the base, yellow up to the threshold above it, green past it. Next buff / debuff change: an infobox with the seconds
  to the engine's next stat step (100 ticks apart), red under 10 ticks, shown with a boosted (drained) skill in Boosted
  mode. Non-combat is agility only (the one other skill the sim has). RuneLite's panel and notification are not here.
- Defence Tracker [on]: Show over the npc [on]; Show infobox [on]. The npc's Defence level as current/spawn (-drain)
  above its health bar, and an infobox, only while a drain (Dragon warhammer, Bandos godsword, Arclight...) holds it down.
- DPS Counter [off]: Show damage [off] (damage instead of DPS); Auto pause [off] and Auto reset [off] (when a boss
  dies); Only boss damage [off]. A panel at the view's top left (its own Alt + drag spot): "DPS" or "Damage", then the
  player's name and the value; hover it for "Elapsed time: m:ss". DPS = damage / whole seconds since the first hit
  (a miss starts the clock too); time is game ticks (0.6 s) so pausing or changing the speed does not skew it. A hit
  after an auto pause carries on from the pause. RuneLite's Reset / Pause overlay menu and party rows are not here.
- Ground Markers [on]: Tile color yellow; Border width 2; Fill opacity 50. Shift+Right-click a tile to mark it.
- Key Remapping (no on / off switch): one button per keybind action, the same keybinds as Settings > Keybinds and
  All Settings > Controls (one store, both stay in step). Click a button, then press the key or chord you want (any
  key, modifiers included); Backspace clears it, Escape cancels, and a key another action holds is taken from it.
  Reset restores every keybind to its default. A bound plain key does not act while a text field has focus.
- Metronome [off]: Tick count 1 (0 = none); Tick volume 96; Tock volume 0 (0..127 on the client's scale, scaling
  the Sound Effects volume). Every Nth tick of a fight or replay plays the game's tick sound (3929), alternating
  with the tock sound (3930) when its volume is above 0; a tock with no volume plays the tick, as in RuneLite.
- Mouse Tooltips [on]: what a left click does, in a box under the cursor.
- Special Attack Counter [off]: Infobox [on]. One infobox per special attack weapon in RuneLite's table (Dragon
  warhammer, Arclight, Darklight, Bandos godsword, Barrelchest anchor, Bone dagger, Dorgeshuun crossbow, Dinh's bulwark,
  Accursed sceptre, Tonalztics of Ralos, Elder maul, Seercull, Emberlight, Eye of Ayak) with the weapon's icon and a
  count: damage dealt for the Bandos godsword, Barrelchest anchor, bone dagger, Dorgeshuun crossbow, Tonalztics, Seercull
  and Eye of Ayak, special attacks that dealt damage for the rest. The infobox sits in the infobox row after the
  Defence Tracker's. Cleared when an npc it counted dies or the fight restarts. RuneLite's defence drain infoboxes,
  spec drops over the player and threshold notifications are not here.
- Status Bars [off]: Show counters [off]; Show icons [on]; Left bar Hitpoints; Right bar Prayer (Disabled,
  Hitpoints, Prayer, Run Energy, Special Attack); Bar width 20 (3..40, the modern layout only). Two vertical bars drawn
  over the open side panel: fixed and classic 20 x 252 on either side of its content, modern both left of the panel,
  272 high. Fill and colours are RuneLite's (hitpoints red, green when poisoned, dark green when venomed; prayer
  teal, lighter with a prayer on; run energy gold; special attack green). RuneLite's "Show restores", "Hide after
  combat delay" and Warmth bar are not here.
- Timers & Buffs [on]: Stamina, Overload, Prayer enhance, Surge potion, Antipoison/venom timers, Arceuus spells
  duration [all on]; Arceuus spells cooldown [off]. One infobox per timer the engine runs, in the infobox row after the
  boosts: RuneLite's GameTimer icon (the potion item, or the Death Charge / thrall spell sprite) and the time left as
  mm:ss, red under 10 s. Only the timers the engine models are here (no antifire, divine potions, vengeance or
  freeze; Antipoison/venom is the engine's immunity timers). The Status Bars run bar is brown while stamina runs.
- Tick Counter [on]: Show Infobox [on]; Show Above Head [off]; Cycle Length 4; Colors: all #d2bea0, 1 #d2bea0,
  2 #d4a84b, 3 #dc8c33, 4 #d67c7c.
- Tile Grid [off]: Color #ffffff, Opacity 30%, Line width 1.
- Tile Indicators [on]: True Tile #0e8fdb width 1.5 corners-only off; Hover Tile #ed2420 width 1.5 corners-only
  on; Destination Tile #14d60a width 1.5 corners-only on.
- NPC Highlights [on]: True Tile [on].
- XP Drops [on]: Show predicted hit [on]; Group XP drops [on]; Show skill icons [on]; Speed 44 px/s.

The Camera defaults are RuneLite's Camera plugin with the pitch limit expanded and both zoom limits at their
widest.

## 7. Keybinds

Defaults are `DEFAULT_SETTINGS.keybinds`; every one can be rebound in the Settings drawer or the All Settings
window (click a key, press the new one; Backspace clears, Escape cancels). Binding a key that another action holds
unbinds that action.
- General: Ctrl+K encounter list; Ctrl+R restart; Esc close / cancel.
- Tabs use both the top-row number keys and F-keys by default. Press 1/F1 for Combat, 2/F2 for Skills, 3/F3 for
  Inventory, 4/F4 for Equipment, 5/F5 for Prayer, 6/F6 for Spellbook or 7/F11 for Settings. Changing a tab's binding
  keeps its number shortcut. An explicit binding for that number takes priority. Clearing a tab's binding also
  clears its number shortcut.
- Camera: A/D rotate, W/S tilt. The arrow keys turn the camera too, except in a replay, where they step, and on
  boss select, where they pick a boss.
- Replay: Space play/pause, Left/Right step, Home/End start/end.
- Mouse: Ctrl+Click inverts walk/run; middle-drag rotates the camera; scroll zooms; clicking the compass faces
  north; Alt+Drag moves the minimap, chatbox, side panel and plugin panels; Alt+Right-click resets one.
- F-keys, Ctrl+R and Ctrl+K never reach the browser; in a text field only Esc acts.

## 8. Timing aids

Tick counter infobox (cycle length and colours configurable), Attack Timer Metronome, XP-drop predicted hit,
playback speed 0.5x/2x, and Input Lag (default 30 ms).

---

# Design notes

- Every UI sprite comes from the cache (archive 8 = SPRITES); fonts from archive 13; hitsplat and health-bar looks
  from config archive 2 groups 32 (HITSPLAT) and 33 (HEALTHBAR). Item icons are rendered from the item model.
- Input: a click is queued at the moment of the event and resolved on the next game tick in OSRS order. No click
  is dropped: a click during a tick boundary, while the menu is open or during a frame hitch still lands. The
  Input Lag setting is a deliberate delay on top.
- The Settings tab (F11) and the All Settings window use the same store as the Settings drawer, so every setting
  and keybind is in the window (`src/ui/settings/osrs.ts`); settings the game lacks are in its Simulator and
  Plugins categories. Code: `src/ui/hud/settingsTab.ts`, `settingsWindow.ts`.
- Settings are saved in localStorage, every access in try/catch.
