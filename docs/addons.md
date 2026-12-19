# Add-ons

A build can put one add-on on top of the simulator: a directory of TypeScript whose `index.ts` default-exports a
`SimAddon` (`src/shared/addon.ts`). This repository ships none; its build is the plain simulator.

## 1. How a build picks it up

- The module id `sim:addon` is resolved by `build/addon.ts`: to `$SIM_ADDON/index.ts` when the `SIM_ADDON`
  environment variable names a directory, else to `src/noaddon.ts` (exports `null`). `vite.config.ts` and
  `vitest.config.ts` use the same aliases; `tsconfig.json` maps `sim:addon` to the stub.
- The add-on imports the simulator as `@sim/<path>` (this repo's `src/<path>`).
- `npm run typecheck` (`build/typecheck.mjs`) checks `src` alone, or with `SIM_ADDON` set `src` and the add-on
  together (a generated tsconfig under `node_modules/.sim-addon/`).
- `npm test` runs `src/**/*.test.ts`, plus the add-on's `*.test.ts` with `SIM_ADDON` set.
- `SIM_ADDON=<dir> npm run build` builds the page with it.

## 2. Where it plugs in

Only `src/app/main.ts` imports `sim:addon`; it passes the add-on (or `null`) on, so every other module and every
test runs without one unless it is handed one.

| Hook | Called by | What it does |
|---|---|---|
| `setupInfo(info)` | `visibleOptions` (setup screen) | the setup the page shows; options in section `extra` list under `extraTitle` |
| `overlay(view)` | engine, after every tick (`createEngine({ addon })`) | the `WorldSnapshot.overlay` list, given the instance, the world, the options and the unread hits on the player |
| `drawOverlay(g, items, view)` | `src/app/overlayLayer.ts`, each fight frame with a non-empty list | draws the items on the overlay canvas (CSS px) between the ground markers and npc overhead text; `view` has the snapshot, the frame's actor anchors, the tile / hull projection and loaded sprites. `drawOverlayText` and `footprintPath` there are the layer's own text and tile drawing |
| `consumePacket(view, packet)` | engine, for each input packet of a tick, before the encounter's `onPacket` | true drops the packet (still recorded, counted as applied) |
| `fightSprites(id, options)` | `fightManifest` | sprite ids its items draw, loaded with the fight |
| `startFight(options, seed)` | `startFight` in main.ts | per-fight state; `afterTick` may return a prayer click, made through the player's own path and recorded like one |
| `drawHud` / `drawPanels` | `createInfoboxes` / ui frame | HUD drawing; `drawHud` returns the box it drew in the movable chat corner spot (`layout.overlays.chatCorner`) |
| `sortWorldMenu(parts)` | `buildWorldMenu` | reorders the world menu's entries above and below "Walk here" |
| `plugins` | settings store, Plugins drawer, All Settings window | settings plugins under `plugins.<key>` with their defaults and rows |

With no add-on, `fightOptions` forces every option in section `extra` off and `visibleOptions` hides them. An
encounter exposes what an add-on reads as plain fields or getters on its instance (game state, never add-on logic);
the replay runner wraps an instance by prototype, so getters stay live. Built-in practice cues use their own
snapshot field. An add-on declares its overlay item kinds by declaration merging into
`AddonOverlayItems` (`src/shared/scene.ts`) and draws them in `drawOverlay` (kinds it does not draw are data for
its other hooks).
