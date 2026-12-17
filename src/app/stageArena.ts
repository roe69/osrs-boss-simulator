// Stage embed boss arenas (docs/embed.md "Arenas"): where each boss stands in its own fight, worked out from the
// encounter itself (its regions, planes and the npcs its create() spawns), and the patch of that map round it.

import { createCollisionMap, createEngine, createItemTables } from '../engine';
import { NO_ASSETS } from '../engine/state';
import { REGION_SIZE, startOptions, type Encounter, type PlaceRect, type Tile } from '../shared';

/** Tiles of arena drawn past the boss's footprint on each side (own value: a room round it, cheap to build and draw). */
export const ARENA_REACH = 7;
/** Ticks a fight is run (no input) waiting for its boss to come up. */
const ARENA_TICKS = 20;
/** Largest patch side, tiles (the scene ground's limit). */
const ARENA_MAX = 48;

/** A boss's arena: the patch to draw (a real place round it) and the boss's own footprint there. */
export interface StageArena {
  readonly place: PlaceRect;
  readonly tile: Tile;
  readonly size: number;
  /** The room's side the viewer looks from (0 south, 1 west, 2 north, 3 east): the players' side of the boss. */
  readonly view: number;
}

/**
 * The side of a footprint (SW `boss`, `size`) a tile stands on: 0 south, 1 west, 2 north, 3 east, by the larger of
 * its two offsets from the footprint's centre; south when it stands on the centre.
 */
export function sideOf(boss: Tile, size: number, p: Tile): number {
  const dx = p.x + 0.5 - (boss.x + size / 2), dy = p.y + 0.5 - (boss.y + size / 2);
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 3 : 1;
  return dy > 0 ? 2 : 0;
}

/** Map tiles from the boss's footprint centre to the patch's centre (0, 0 unless a region edge cut the patch). */
export function arenaOffset(a: StageArena): [number, number] {
  return [a.place.from.x + a.place.w / 2 - (a.tile.x + a.size / 2), a.place.from.y + a.place.h / 2 - (a.tile.y + a.size / 2)];
}

/**
 * The boss's place in its fight: the encounter started with its default options and first preset on an open map,
 * no game data, run up to ARENA_TICKS ticks: the boss-flagged npc, else the lobby npc, else its camera target (the
 * Great Olm), else the middle of the npcs up by the last tick. The viewer looks from the side of it the fight puts
 * the player on at the start (`view`), or its `info.arenaView`. Null when the fight cannot start like that or has no regions.
 */
export function arenaOf(enc: Encounter): StageArena | null {
  const info = enc.info;
  const options = startOptions(info, null);
  const regions = enc.regions(options);
  const loadout = info.presets[0];
  if (!regions.length || !loadout) return null;
  const xs = regions.map((r) => (r >> 8) * REGION_SIZE), ys = regions.map((r) => (r & 255) * REGION_SIZE);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const collision = createCollisionMap(x0, y0, Math.max(...xs) - x0 + REGION_SIZE, Math.max(...ys) - y0 + REGION_SIZE);
  let found: { tile: Tile; size: number } | null = null;
  let start: Tile = { x: 0, y: 0, plane: 0 };
  try {
    const engine = createEngine();
    engine.start({ encounter: enc, options, loadout, collision, items: createItemTables(), assets: NO_ASSETS, seed: 1 });
    start = engine.world.player.tile;
    for (let t = 0; t <= ARENA_TICKS && !found; t++) {
      if (t > 0) engine.runTick([]);
      const live = engine.world.npcs.filter((n) => !n.dead);
      const boss = live.find((n) => n.spawn.boss) ?? live.find((n) => n.spawn.npcId === info.lobbyNpcId);
      const c = boss ? null : engine.cameraTarget();
      if (boss) found = { tile: boss.tile, size: boss.spawn.size };
      else if (c) found = { tile: c.tile, size: c.size };
      else if (t === ARENA_TICKS && live.length) {
        // Not up yet (the Nylocas boss comes after its waves): the middle of what is up (its pillars).
        const mx = live.reduce((v, n) => v + n.tile.x + n.spawn.size / 2, 0) / live.length;
        const my = live.reduce((v, n) => v + n.tile.y + n.spawn.size / 2, 0) / live.length;
        found = { tile: { x: Math.floor(mx), y: Math.floor(my), plane: live[0]!.tile.plane }, size: 1 };
      }
    }
  } catch {
    return null;
  }
  if (!found) return null;
  return arenaAround(found.tile, found.size, enc.planes?.(options) ?? [0], info.arenaView ?? sideOf(found.tile, found.size, start), regions, info.arenaReach);
}

/**
 * The arena round a footprint (SW `tile`, `size`) seen from `view`: `far` tiles past it each side (ARENA_REACH), every plane
 * in `planes` and every plane under them, kept inside the box of `regions` when given.
 */
export function arenaAround(tile: Tile, size: number, planes: readonly number[], view: number, regions?: readonly number[], far = ARENA_REACH): StageArena {
  const side = Math.min(ARENA_MAX, size + 2 * far);
  const reach = Math.floor((side - size) / 2);
  // Every plane the fight draws and every plane under them: the game draws each one under the player's, so a floor
  // can be locs of a lower plane (the Wardens' room, Phosani's), and a bridge column's plane above the boss's is
  // the players' floor (Zebak's platform is plane 1 over his plane-0 pool).
  const plane = Math.max(tile.plane, ...planes);
  const under = Array.from({ length: plane + 1 }, (_, p) => p);
  // Kept inside the fight's own regions (the map past them may not exist): then the boss is off the patch's centre.
  let x0 = -Infinity, y0 = -Infinity, x1 = Infinity, y1 = Infinity;
  if (regions?.length) {
    const xs = regions.map((r) => (r >> 8) * REGION_SIZE), ys = regions.map((r) => (r & 255) * REGION_SIZE);
    x0 = Math.min(...xs); y0 = Math.min(...ys); x1 = Math.max(...xs) + REGION_SIZE; y1 = Math.max(...ys) + REGION_SIZE;
  }
  const fx = Math.max(x0, tile.x - reach), fy = Math.max(y0, tile.y - reach);
  const w = Math.min(x1, tile.x - reach + side) - fx, h = Math.min(y1, tile.y - reach + side) - fy;
  return { place: { from: { x: fx, y: fy, plane }, w, h, planes: under }, tile, size, view };
}
