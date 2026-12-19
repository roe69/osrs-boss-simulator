# <img src="docs/logo.svg" width="36" alt="" align="top"> OSRS Boss Simulator

An Old School RuneScape boss fight simulator that runs in the browser. It decodes a game cache on the fly (models, skeletal
animations, textures, sprites, synth sounds, maps and configs), draws it with WebGL2 and runs the fights on a
600 ms tick engine with the game's click, prayer and hit rules.

The whole app is one HTML file of code. No game data is stored in this repository or in the built page: the
browser reads an Old School RuneScape cache from the public [OpenRS2 archive](https://archive.openrs2.org) at
runtime and keeps the groups it has decoded in IndexedDB.

Try it: https://roe69.github.io/osrs-boss-simulator/

| | |
|---|---|
| ![The boss select screen: bosses on a ring, a card per boss](docs/screenshots/boss-select.jpg) | ![The setup screen: gear, stats and fight options](docs/screenshots/setup.jpg) |
| ![A fight in a lava arena](docs/screenshots/fight-zuk.jpg) | ![A fight in a throne room](docs/screenshots/fight-verzik.jpg) |

The screenshots show game art that the page loaded at runtime; that art is the property of Jagex Ltd and is not
covered by this project's licence.

## What is in it

- Cache reader: containers (gzip, bzip2), reference tables, config / model / animation / map / sprite / font /
  sound decoders, all in TypeScript with no runtime dependencies.
- Renderer: WebGL2 (WebGL1 fallback), flat and smooth shaded models, frame and skeletal animation, terrain
  blending, projectiles, MSAA, up to 144 fps.
- Tick engine: movement and pathfinding on the map's collision flags, line of sight, accuracy and max hit
  maths, prayers, consumables, weapon specials, combat spells.
- Interface: side panel, minimap, chatbox, right-click menus, a gear setup screen with item search, keybinds
  and settings.
- Encounters: a boss select screen with every boss live in 3D on one turning ring, the front one playing its
  attacks; each boss is a self-contained module under `src/content/`. Practice jumps to a phase or triggers one mechanic.
- Replays: every fight is recorded as a seed plus inputs and can be played back, scrubbed, exported and
  imported ([docs/replay.md](docs/replay.md)).

## Bosses

Grouped as on the boss select screen (raids in room order, the rest from the lowest combat level up). A boss
marked Unfinished on that screen plays, but parts of it are still estimates; its doc in `docs/bosses/` lists them.

- Chambers of Xeric: Tekton, Vasa Nistirio, Vanguards, Muttadiles, Vespula, Skeletal Mystics, Lizardman shamans,
  Guardians, Great Olm
- Theatre of Blood: The Maiden of Sugadinti, Pestilent Bloat, Nylocas Vasilias, Sotetseg, Xarpus, Verzik Vitur
- Tombs of Amascut: Akkha, Ba-Ba, Kephri, Zebak, The Wardens
- The Fractured Archive: Archive Guardian, Bork and the Smorks, Ezekiel, Dreadnoth the Jellied, Moia, Xarth,
  The Dagon'hai, Ocellus
- God Wars Dungeon: Kree'arra, Commander Zilyana, General Graardor, K'ril Tsutsaroth, Nex
- Desert Treasure II: Duke Sucellus, Vardorvis, The Whisperer, The Leviathan
- Inferno and Fight Caves: TzTok-Jad, TzKal-Zuk
- Fortis Colosseum: the waves, Sol Heredit
- Slayer bosses: Shellbane Gryphon, Grotesque Guardians, Demonic gorilla, Kraken, Thermonuclear smoke devil,
  Cerberus, Abyssal Sire, Tormented Demon, Araxxor
- Kourend and Kebos: Hespori, Sarachnis, Skotizo, Alchemical Hydra, Yama
- Varlamore: Gemstone Crab, Amoxliatl, Moons of Peril, Doom of Mokhaiotl, The Hueycoatl
- World bosses: Giant Mole, Deranged archaeologist, Dagannoth Kings, Kalphite Queen, Royal Titans, Zulrah,
  Maggot King, Corporeal Beast, The Nightmare, Phosani's Nightmare
- Wilderness bosses: Chaos Fanatic, Crazy archaeologist, Scorpia, King Black Dragon, Chaos Elemental, Revenant
  maledictus, Vet'ion, Venenatis, Callisto
- Quest bosses: Mage Arena II, Wyrd, Mad Angel, Vorkath, Phantom Muspah
- Minigames: Barrows Brothers, The Mimic, Zalcano, Crystalline Hunllef, Corrupted Hunllef
- Free-to-play bosses: Brutus, Obor, Bryophyta, Scurrius
- Practice: Sandbox

## Using it

- Hover a card on the boss select screen to show that boss, or step left and right with the arrow keys, the
  wheel or the two arrow buttons; click the card (or press Set up fight) to open its setup: pick a preset or
  build a gear setup from the item list, set stats, choose the fight options and start.
- The setup's item list works like the game's bank, sorted into weapons, ammo, armour by slot, runes, potions
  and food with the best items first: click an item to withdraw 1, 5, 10, X or all of it, shift-click to wear
  it, drag it onto an inventory, equipment or rune pouch slot, or click a slot first and then the item for it.
- The top-row number keys and F-keys both switch tabs. Use 1/F1 for combat, 2/F2 for skills, 3/F3 for inventory,
  4/F4 for equipment, 5/F5 for prayer, 6/F6 for spellbook and 7/F11 for settings. To rebind a key, open Settings
  and find Keybinds. WASD, the arrow keys and middle-drag move the camera. Ctrl+K opens quick search and
  Ctrl+R restarts the fight.
- Esc closes the open menu, panel or dialog; with nothing open it opens the game menu (resume, restart, change
  setup, return to boss select, other encounters, settings, keyboard shortcuts).
- Hold Alt and drag an overlay or, in the resizable layouts, the minimap, chatbox or side panel to move it;
  Alt + right-click puts it back.
- Replay in the top bar plays the last fight back with play / pause, a tick scrubber, 0.25x to 4x speed and a
  free camera. The last 20 fights are kept in the browser.
- Settings are kept in the browser's local storage. The bottom of Settings names the build.

The page needs a browser with WebGL2 and hardware acceleration, and network access to archive.openrs2.org.

## Developing

Requires Node.js 20.19+ or 22.12+.

```
npm ci
npm run dev         # Vite dev server with hot reload
npm run typecheck   # tsc over the app and the build config
npm test            # Vitest unit tests; SIM_NET=1 also runs the ones that fetch from OpenRS2
npm run build       # one self-contained dist/index.html (fails above 2.5 MB)
```

A build can add one add-on on top of the simulator with `SIM_ADDON=<dir>` ([docs/addons.md](docs/addons.md)); this
repository ships none. A site that hosts the page under its own icon builds with `VITE_SIM_ICON=<icon URL>`.
`VITE_COUNTER_URL=<base URL>` turns on the counters (`src/app/fightCounter.ts`): each page load and each fight
started is posted to `<base>/votes/sim`, and the boss select screen shows the totals it answers with; unset, the
page makes no such request.

Enable the commit hooks once per clone: `git config core.hooksPath .githooks`.

Dev harnesses, served by `npm run dev`: `/src/render/dev/index.html` (models, animations, scenes),
`/src/ui/dev/index.html` and `/src/ui/dev/sheet.html` (HUD and sprite sheet), `/src/audio/dev/index.html`
(sounds).

### Layout

| Path | What |
|---|---|
| `src/shared/` | Types and contracts between the modules (`encounter.ts` is the boss API) |
| `src/cache/` | OpenRS2 client and cache decoders (archives, configs, models, animations, sprites, sounds, maps) |
| `src/engine/` | The tick engine: movement, collision, combat, prayer, consumables, items |
| `src/render/` | WebGL2 renderer: scene, models, skeletal animation, projectiles, lighting |
| `src/ui/` | HUD, side panel, chatbox, minimap, menus, setup and fight screens, settings |
| `src/audio/` | Synth playback and area sounds |
| `src/replay/` | Fight recordings and their playback |
| `src/content/` | One folder per boss and the registry (`index.ts`) |
| `src/app/` | Boot, the boss select showcase, asset manifests, the tick and frame loops |
| `docs/` | Specs and research: see [docs/README.md](docs/README.md) |

### Adding a boss

A boss is one folder under `src/content/` plus one registry line. Follow
[docs/adding-a-boss.md](docs/adding-a-boss.md); `src/content/_example/` is a working template with tests.

## Deploying

`npm run build` writes `dist/index.html`, the whole app in one file with no relative URLs. Serve it from any
static host. It needs no server code, cookies or accounts; the browser fetches the cache straight from
archive.openrs2.org, which allows cross-origin requests. The cache version is `DEFAULT_CACHE_ID` in
`src/shared/constants.ts`.

This repository publishes it to GitHub Pages: `.github/workflows/pages.yml` builds and deploys every push to
`main` (repository Settings, Pages, Source: GitHub Actions).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), including the clean-room rule.

## Credits and legal

- Game data is read at runtime from the Old School RuneScape cache archived by OpenRS2. Old School RuneScape
  and all game assets (models, animations, textures, sprites, sounds and configs) are the property of Jagex
  Ltd. None of them are in this repository or in the built page.
- Cache format, model, animation and shading maths are ported from
  [RuneLite](https://github.com/runelite/runelite) under the BSD 2-Clause licence; every ported file and its
  copyright is listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md), which is published beside the page.
- The boss select screen's pixel fonts are [RuneStar/fonts](https://github.com/RuneStar/fonts) (Plain 12, Bold 12
  and Quill, CC0 1.0), in `src/ui/fonts/`.
- Mechanics follow the [OSRS wiki](https://oldschool.runescape.wiki) and recorded game sessions.

This is an unofficial fan project. It is not affiliated with, endorsed by or connected to Jagex Ltd.
RuneScape and Old School RuneScape are trademarks of Jagex Ltd.

Licence: [MIT with attribution](LICENSE) for this project's own code: anything built on it, including an
improved or modified version, must show a visible link back to https://github.com/roe69/osrs-boss-simulator.
The licence does not cover the game data the page loads at runtime, which stays the property of Jagex Ltd.

## Thanks to

- high tea: number keys for the side panel tabs, and Great Olm normal trio practice with AI teammates and
  mage / melee skipping.
