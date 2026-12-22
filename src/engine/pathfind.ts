// Player pathfinder and naive steps (docs/engine.md 3.4, 4; wiki Pathfinding oldid 14947485).
// BFS over the 128x128 grid whose centre's north-east tile is the start, neighbours W, E, S, N, SW, SE, NW, NE,
// stopping at the first requested tile. No path: the 21x21 fallback around the target picks the visited tile
// (path length < 100) closest to the target, then shortest path. The path is cut to its first 25 corners.

import type { Area, CollisionMap, Tile } from '../shared';
import { meleeReach, rectReach, type Rect } from './collision';

export const GRID = 128;
export const MAX_CHECKPOINTS = 25;
export const FALLBACK_RADIUS = 10;
export const FALLBACK_MAX_LENGTH = 100;

const DIRS: readonly (readonly [number, number])[] = [
  [-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1],
];

/** A walk click (one tile), an actor click (every tile in melee reach of its footprint) or a loc click (rectReach). */
export type PathTarget =
  | { readonly kind: 'tile'; readonly x: number; readonly y: number }
  | { readonly kind: 'area'; readonly area: Area }
  | { readonly kind: 'rect'; readonly rect: Rect };

export interface PathResult {
  /** Checkpoints after the start tile, at most 25; empty when already there or nothing reachable. */
  readonly checkpoints: Tile[];
  /** True when the path ends on a requested tile. */
  readonly reached: boolean;
  /** False when neither search found a tile (tile clicks cancel, actor clicks retry next tick). */
  readonly found: boolean;
}

const one = (x: number, y: number, plane: number): Area => ({ x, y, plane, size: 1 });

/** The tiles of the route a player click takes, start excluded (the whole route, not its corners). */
export function routeTiles(col: CollisionMap, start: Tile, target: PathTarget): { tiles: Tile[]; reached: boolean; found: boolean } {
  const plane = start.plane;
  const gx = start.x - GRID / 2;
  const gy = start.y - GRID / 2;
  const dist = new Int32Array(GRID * GRID).fill(-1);
  const via = new Int8Array(GRID * GRID).fill(-1);
  const idx = (x: number, y: number): number => (x - gx) * GRID + (y - gy);
  const inGrid = (x: number, y: number): boolean => x >= gx && y >= gy && x < gx + GRID && y < gy + GRID;

  const requested = (x: number, y: number): boolean => {
    if (target.kind === 'tile') return x === target.x && y === target.y;
    if (target.kind === 'rect') return rectReach(col.flags, { x, y, plane }, target.rect);
    return meleeReach(col.flags, one(x, y, plane), target.area);
  };

  const queue = new Int32Array(GRID * GRID);
  let head = 0;
  let tail = 0;
  dist[idx(start.x, start.y)] = 0;
  queue[tail++] = idx(start.x, start.y);
  let found = -1;
  while (head < tail) {
    const cur = queue[head++]!;
    const x = gx + Math.floor(cur / GRID);
    const y = gy + (cur % GRID);
    if (requested(x, y)) {
      found = cur;
      break;
    }
    for (let d = 0; d < 8; d++) {
      const [dx, dy] = DIRS[d]!;
      const nx = x + dx;
      const ny = y + dy;
      if (!inGrid(nx, ny) || dist[idx(nx, ny)] !== -1) continue;
      if (!col.canStep(one(x, y, plane), dx, dy)) continue;
      dist[idx(nx, ny)] = dist[cur]! + 1;
      via[idx(nx, ny)] = d;
      queue[tail++] = idx(nx, ny);
    }
  }

  let reached = found !== -1;
  if (!reached) found = fallback(target, dist, inGrid, idx);
  if (found === -1) return { tiles: [], reached: false, found: false };

  // Walk back to the start.
  const tiles: Tile[] = [];
  let cur = found;
  while (dist[cur]! > 0) {
    tiles.push({ x: gx + Math.floor(cur / GRID), y: gy + (cur % GRID), plane });
    const [dx, dy] = DIRS[via[cur]!]!;
    cur = idx(gx + Math.floor(cur / GRID) - dx, gy + (cur % GRID) - dy);
  }
  tiles.reverse();
  return { tiles, reached, found: true };
}

export function findPath(col: CollisionMap, start: Tile, target: PathTarget): PathResult {
  const r = routeTiles(col, start, target);
  return { checkpoints: corners(start, r.tiles), reached: r.reached, found: r.found };
}

function fallback(
  target: PathTarget,
  dist: Int32Array,
  inGrid: (x: number, y: number) => boolean,
  idx: (x: number, y: number) => number,
): number {
  const box = target.kind === 'tile' ? { x: target.x, y: target.y, sizeX: 1, sizeY: 1 }
    : target.kind === 'rect' ? target.rect : { x: target.area.x, y: target.area.y, sizeX: target.area.size, sizeY: target.area.size };
  const tx = box.x, ty = box.y;
  let best = -1;
  let bestCost = Infinity;
  let bestLen = Infinity;
  // West priority, then south: x outer ascending, y inner ascending; strict compares keep the first found.
  // UNVERIFIED: the wiki lists both keys without their order; Euclidean first matches play experience.
  for (let x = tx - FALLBACK_RADIUS; x <= tx + FALLBACK_RADIUS; x++) {
    for (let y = ty - FALLBACK_RADIUS; y <= ty + FALLBACK_RADIUS; y++) {
      if (!inGrid(x, y)) continue;
      const len = dist[idx(x, y)]!;
      if (len < 0 || len >= FALLBACK_MAX_LENGTH) continue;
      const ex = x < tx ? tx - x : x > tx + box.sizeX - 1 ? x - (tx + box.sizeX - 1) : 0;
      const ey = y < ty ? ty - y : y > ty + box.sizeY - 1 ? y - (ty + box.sizeY - 1) : 0;
      const cost = ex * ex + ey * ey;
      if (cost < bestCost || (cost === bestCost && len < bestLen)) {
        best = idx(x, y);
        bestCost = cost;
        bestLen = len;
      }
    }
  }
  return best;
}

/** Tiles where the direction changes, plus the last tile; at most MAX_CHECKPOINTS. */
export function corners(start: Tile, tiles: readonly Tile[]): Tile[] {
  const out: Tile[] = [];
  let prev = start;
  for (let i = 0; i < tiles.length && out.length < MAX_CHECKPOINTS; i++) {
    const t = tiles[i]!;
    const next = tiles[i + 1];
    if (!next) {
      out.push(t);
      break;
    }
    const d1x = Math.sign(t.x - prev.x), d1y = Math.sign(t.y - prev.y);
    const d2x = Math.sign(next.x - t.x), d2y = Math.sign(next.y - t.y);
    if (d1x !== d2x || d1y !== d2y) out.push(t);
    prev = t;
  }
  return out;
}

/**
 * Naive step of a size x size actor toward a tile (docs/engine.md 4): per axis move only while the tile is
 * outside the footprint's span; try the diagonal, then x, then y; stay when all are blocked.
 * UNVERIFIED: the x-before-y fallback order (engine.md 4, 15).
 */
export function naiveStep(col: CollisionMap, area: Area, tx: number, ty: number): [number, number] | null {
  const dx = tx < area.x ? -1 : tx > area.x + area.size - 1 ? 1 : 0;
  const dy = ty < area.y ? -1 : ty > area.y + area.size - 1 ? 1 : 0;
  if (dx === 0 && dy === 0) return null;
  if (dx !== 0 && dy !== 0 && col.canStep(area, dx, dy)) return [dx, dy];
  if (dx !== 0 && col.canStep(area, dx, 0)) return [dx, 0];
  if (dy !== 0 && col.canStep(area, 0, dy)) return [0, dy];
  return null;
}

/**
 * The south-west tile a size x size body walks to so that its footprint stands against the tile (tx, ty). The side it
 * stands against is the sector the body is in (the four sectors are cut by the diagonals through (tx, ty)); along that
 * side the goal follows the body's offset, clamped to the corners of the ring around the tile.
 */
export function sideGoal(x: number, y: number, size: number, tx: number, ty: number): [number, number] {
  const n = size;
  const diag = x - tx + (y - ty);
  const anti = x - tx - (y - ty);
  // west
  if (anti < 0 && diag < 1 - n) return [tx - n, ty + (diag >= -n ? diag + n : anti > -n ? -(n + anti) : 0)];
  // north
  if (diag >= 1 - n && anti <= 0) return [tx + (anti >= -1 ? Math.min(anti + 1, 0) : diag < 1 ? Math.max(diag - 1, 1 - n) : 0), ty + 1];
  // east
  if (anti > 0 && diag > 1 - n) return [tx + 1, ty + (anti <= 1 ? 1 - anti : diag < 1 ? Math.max(diag - 1, 1 - n) : 0)];
  // south
  return [tx + (diag > -n ? Math.min(diag + n, 0) : anti < n ? Math.max(anti - n, 1 - n) : 0), ty - n];
}

/** One step of a body toward the south-west tile (gx, gy): by the sign of the offset on each axis, diagonal first, then x, then y; null when all are blocked or it is there. */
export function goalStep(col: CollisionMap, area: Area, gx: number, gy: number): [number, number] | null {
  const dx = Math.sign(gx - area.x);
  const dy = Math.sign(gy - area.y);
  if (dx !== 0 && dy !== 0 && col.canStep(area, dx, dy)) return [dx, dy];
  if (dx !== 0 && col.canStep(area, dx, 0)) return [dx, 0];
  if (dy !== 0 && col.canStep(area, 0, dy)) return [0, dy];
  return null;
}
