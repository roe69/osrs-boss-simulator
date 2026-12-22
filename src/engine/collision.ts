// Collision flags per tile (docs/engine.md 3.6, 4, 5): built from map terrain + loc shapes, plus the step and
// line-of-sight checks. canStep and hasLineOfSight follow RuneLite WorldArea.canTravelInDirection /
// hasLineOfSightTo (BSD-2, credited in THIRD-PARTY-NOTICES.md); the flag building follows the shape rules in
// docs/engine.md 3.6 and docs/bosses/jad.md 8.

import { Collision, REGION_SIZE, tileIndex, type Area, type BuildCollision, type CollisionMap, type LocDef, type MapSquare } from '../shared';

const C = Collision;
/** Every bit a tile can carry; returned for tiles outside the map. */
const OUTSIDE = 0x3fffff;

export interface MutableCollisionMap extends CollisionMap {
  add(x: number, y: number, plane: number, flag: number): void;
}

/** Empty collision grid over a world rectangle (all tiles walkable). */
export function createCollisionMap(baseX: number, baseY: number, width: number, height: number): MutableCollisionMap {
  const planes = [0, 1, 2, 3].map(() => new Int32Array(width * height));
  const inside = (x: number, y: number, plane: number): boolean =>
    plane >= 0 && plane < 4 && x >= baseX && y >= baseY && x < baseX + width && y < baseY + height;
  const flags = (x: number, y: number, plane: number): number =>
    inside(x, y, plane) ? planes[plane]![(x - baseX) * height + (y - baseY)]! : OUTSIDE;
  const map: MutableCollisionMap = {
    baseX,
    baseY,
    width,
    height,
    flags,
    add(x, y, plane, flag) {
      if (inside(x, y, plane)) planes[plane]![(x - baseX) * height + (y - baseY)]! |= flag;
    },
    canStep: (area, dx, dy) => canTravel(flags, area, dx, dy),
    hasLineOfSight: (from, to) => lineOfSight(flags, from, to),
    hasSightRay: (from, to) => rayLineOfSight(flags, from, to),
  };
  return map;
}

/** A run's collision: the shared arena map plus this run's changes (locs, blocked tiles); the base never changes. */
export interface LayeredCollisionMap extends MutableCollisionMap {
  /** Clear bits on a tile (also bits the base map set). */
  remove(x: number, y: number, plane: number, flag: number): void;
}

export function layeredCollision(base: CollisionMap): LayeredCollisionMap {
  const added = new Map<string, number>();
  const cleared = new Map<string, number>();
  const key = (x: number, y: number, p: number): string => `${x},${y},${p}`;
  const flags = (x: number, y: number, plane: number): number => {
    const f = base.flags(x, y, plane);
    if (added.size === 0 && cleared.size === 0) return f;
    const k = key(x, y, plane);
    return (f & ~(cleared.get(k) ?? 0)) | (added.get(k) ?? 0);
  };
  return {
    baseX: base.baseX,
    baseY: base.baseY,
    width: base.width,
    height: base.height,
    flags,
    add(x, y, plane, flag) {
      const k = key(x, y, plane);
      added.set(k, (added.get(k) ?? 0) | flag);
      cleared.set(k, (cleared.get(k) ?? 0) & ~flag);
    },
    remove(x, y, plane, flag) {
      const k = key(x, y, plane);
      cleared.set(k, (cleared.get(k) ?? 0) | flag);
      added.set(k, (added.get(k) ?? 0) & ~flag);
    },
    canStep: (area, dx, dy) => canTravel(flags, area, dx, dy),
    hasLineOfSight: (from, to) => lineOfSight(flags, from, to),
    hasSightRay: (from, to) => rayLineOfSight(flags, from, to),
  };
}

/** Collision map from rows of '.' (walkable) and '#' (blocked), top row = highest y. */
export function collisionFromMask(rows: readonly string[], baseX: number, baseY: number, losBlocking = true): MutableCollisionMap {
  const height = rows.length;
  const width = Math.max(...rows.map((r) => r.length));
  const map = createCollisionMap(baseX, baseY, width, height);
  rows.forEach((row, i) => {
    const y = baseY + height - 1 - i;
    for (let j = 0; j < row.length; j++) {
      if (row[j] === '#') map.add(baseX + j, y, 0, C.Object | (losBlocking ? C.LosFull : 0));
    }
  });
  return map;
}

// Wall flags by side; the LoS twin of each movement bit is the bit << 9.
const W = { nw: C.WallNorthWest, n: C.WallNorth, ne: C.WallNorthEast, e: C.WallEast, se: C.WallSouthEast, s: C.WallSouth, sw: C.WallSouthWest, w: C.WallWest };

function addWall(m: MutableCollisionMap, x: number, y: number, z: number, shape: number, rot: number, proj: boolean): void {
  const add = (tx: number, ty: number, f: number): void => m.add(tx, ty, z, f | (proj ? f << 9 : 0));
  if (shape === 0) {
    // Straight wall on one side.
    if (rot === 0) { add(x, y, W.w); add(x - 1, y, W.e); }
    if (rot === 1) { add(x, y, W.n); add(x, y + 1, W.s); }
    if (rot === 2) { add(x, y, W.e); add(x + 1, y, W.w); }
    if (rot === 3) { add(x, y, W.s); add(x, y - 1, W.n); }
  } else if (shape === 1 || shape === 3) {
    // Corner post / diagonal corner piece.
    if (rot === 0) { add(x, y, W.nw); add(x - 1, y + 1, W.se); }
    if (rot === 1) { add(x, y, W.ne); add(x + 1, y + 1, W.sw); }
    if (rot === 2) { add(x, y, W.se); add(x + 1, y - 1, W.nw); }
    if (rot === 3) { add(x, y, W.sw); add(x - 1, y - 1, W.ne); }
  } else if (shape === 2) {
    // L-shaped corner: two sides.
    if (rot === 0) { add(x, y, W.w | W.n); add(x - 1, y, W.e); add(x, y + 1, W.s); }
    if (rot === 1) { add(x, y, W.n | W.e); add(x, y + 1, W.s); add(x + 1, y, W.w); }
    if (rot === 2) { add(x, y, W.e | W.s); add(x + 1, y, W.w); add(x, y - 1, W.n); }
    if (rot === 3) { add(x, y, W.s | W.w); add(x, y - 1, W.n); add(x - 1, y, W.e); }
  }
}

function addObject(m: MutableCollisionMap, x: number, y: number, z: number, sx: number, sy: number, proj: boolean): void {
  const f = C.Object | (proj ? C.LosFull : 0);
  for (let i = 0; i < sx; i++) for (let j = 0; j < sy; j++) m.add(x + i, y + j, z, f);
}

/**
 * Terrain settings bit 1 = blocked floor; bit 2 on plane 1 = bridge (that column's plane-1 data belongs to
 * plane 0). Locs: walls (shapes 0-3) with interact type != 0 add wall bits, shapes 9-21 with interact type != 0
 * block their rotated footprint, floor decoration (22) blocks only with interact type 1.
 */
export const buildCollision: BuildCollision = (squares, loc) => {
  if (squares.length === 0) return createCollisionMap(0, 0, 0, 0);
  const minX = Math.min(...squares.map((s) => s.baseX));
  const minY = Math.min(...squares.map((s) => s.baseY));
  const maxX = Math.max(...squares.map((s) => s.baseX + REGION_SIZE));
  const maxY = Math.max(...squares.map((s) => s.baseY + REGION_SIZE));
  const m = createCollisionMap(minX, minY, maxX - minX, maxY - minY);
  const byRegion = new Map<string, MapSquare>(squares.map((s) => [`${s.baseX},${s.baseY}`, s]));
  const settingsAt = (x: number, y: number, plane: number): number => {
    const bx = x - (((x - minX) % REGION_SIZE) + REGION_SIZE) % REGION_SIZE;
    const by = y - (((y - minY) % REGION_SIZE) + REGION_SIZE) % REGION_SIZE;
    const sq = byRegion.get(`${bx},${by}`);
    return sq ? sq.settings[tileIndex(plane, x - bx, y - by)]! : 0;
  };
  const bridge = (x: number, y: number): boolean => (settingsAt(x, y, 1) & 2) === 2;

  for (const sq of squares) {
    for (let z = 0; z < 4; z++) {
      for (let lx = 0; lx < REGION_SIZE; lx++) {
        for (let ly = 0; ly < REGION_SIZE; ly++) {
          if ((sq.settings[tileIndex(z, lx, ly)]! & 1) === 0) continue;
          const x = sq.baseX + lx;
          const y = sq.baseY + ly;
          const plane = bridge(x, y) ? z - 1 : z;
          if (plane >= 0) m.add(x, y, plane, C.Floor);
        }
      }
    }
    for (const p of sq.locs) addLoc(m, p.x, p.y, bridge(p.x, p.y) ? p.plane - 1 : p.plane, p.shape, p.rotation, loc(p.id));
  }
  return m;
};

export function addLoc(m: MutableCollisionMap, x: number, y: number, z: number, shape: number, rot: number, def: LocDef | undefined): void {
  if (!def || z < 0) return;
  if (shape === 22) {
    if (def.interactType === 1) m.add(x, y, z, C.FloorDecoration);
    return;
  }
  if (def.interactType === 0) return;
  if (shape >= 0 && shape <= 3) addWall(m, x, y, z, shape, rot, def.blocksProjectile);
  else if (shape >= 9) {
    const swap = rot === 1 || rot === 3;
    addObject(m, x, y, z, swap ? def.sizeY : def.sizeX, swap ? def.sizeX : def.sizeY, def.blocksProjectile);
  }
}

type Flags = (x: number, y: number, plane: number) => number;

/** One step of a size x size area (WorldArea.canTravelInDirection). */
export function canTravel(flagsAt: Flags, area: Area, dxIn: number, dyIn: number): boolean {
  const dx = Math.sign(dxIn);
  const dy = Math.sign(dyIn);
  if (dx === 0 && dy === 0) return true;
  const { size, plane } = area;
  const flags = (x: number, y: number): number => flagsAt(x, y, plane);
  const startX = area.x + dx;
  const startY = area.y + dy;
  const checkX = startX + (dx > 0 ? size - 1 : 0);
  const checkY = startY + (dy > 0 ? size - 1 : 0);
  const endX = startX + size - 1;
  const endY = startY + size - 1;
  const FULL = C.BlockMovementFull;
  let xFlags = FULL, yFlags = FULL, xyFlags = FULL;
  let xWallSouth = FULL, xWallNorth = FULL, yWallWest = FULL, yWallEast = FULL;
  if (dx < 0) { xFlags |= W.e; xWallSouth |= W.s | W.se; xWallNorth |= W.n | W.ne; }
  if (dx > 0) { xFlags |= W.w; xWallSouth |= W.s | W.sw; xWallNorth |= W.n | W.nw; }
  if (dy < 0) { yFlags |= W.n; yWallWest |= W.w | W.nw; yWallEast |= W.e | W.ne; }
  if (dy > 0) { yFlags |= W.s; yWallWest |= W.w | W.sw; yWallEast |= W.e | W.se; }
  if (dx < 0 && dy < 0) xyFlags |= W.ne;
  if (dx < 0 && dy > 0) xyFlags |= W.se;
  if (dx > 0 && dy < 0) xyFlags |= W.nw;
  if (dx > 0 && dy > 0) xyFlags |= W.sw;

  if (dx !== 0) {
    for (let y = startY; y <= endY; y++) if (flags(checkX, y) & xFlags) return false;
    for (let y = startY + 1; y <= endY; y++) if (flags(checkX, y) & xWallSouth) return false;
    for (let y = endY - 1; y >= startY; y--) if (flags(checkX, y) & xWallNorth) return false;
  }
  if (dy !== 0) {
    for (let x = startX; x <= endX; x++) if (flags(x, checkY) & yFlags) return false;
    for (let x = startX + 1; x <= endX; x++) if (flags(x, checkY) & yWallWest) return false;
    for (let x = endX - 1; x >= startX; x--) if (flags(x, checkY) & yWallEast) return false;
  }
  if (dx !== 0 && dy !== 0) {
    if (flags(checkX, checkY) & xyFlags) return false;
    if (size === 1) {
      if (flags(checkX, checkY - dy) & xFlags) return false;
      if (flags(checkX - dx, checkY) & yFlags) return false;
    }
  }
  return true;
}

/**
 * The map an npc steps on: `col` plus the footprints of the other npcs that block (docs/engine.md 4.1), as full
 * blocks. Only tiles a step newly enters are checked, so stacked npcs can still walk apart.
 */
export function withNpcBlocks(col: CollisionMap, blockers: readonly Area[]): CollisionMap {
  if (blockers.length === 0) return col;
  const flags = (x: number, y: number, plane: number): number => {
    const f = col.flags(x, y, plane);
    for (const b of blockers) {
      if (b.plane === plane && x >= b.x && y >= b.y && x < b.x + b.size && y < b.y + b.size) return f | C.Object;
    }
    return f;
  };
  return { ...col, flags, canStep: (area, dx, dy) => canTravel(flags, area, dx, dy) };
}

/** Closest tile of area a to area b, per axis (WorldArea.getComparisonPoint). */
export function comparisonPoint(a: Area, b: Area): { x: number; y: number } {
  const x = b.x <= a.x ? a.x : b.x >= a.x + a.size - 1 ? a.x + a.size - 1 : b.x;
  const y = b.y <= a.y ? a.y : b.y >= a.y + a.size - 1 ? a.y + a.size - 1 : b.y;
  return { x, y };
}

function intersects(a: Area, b: Area): boolean {
  const p = comparisonPoint(a, b);
  const q = comparisonPoint(b, a);
  return p.x === q.x && p.y === q.y;
}

// Tiles of `other` that `self` may see: edge tiles on the sides facing self, nearest first.
function visibleCandidates(self: Area, other: Area): { x: number; y: number }[] {
  if (intersects(self, other)) return [];
  const comp = comparisonPoint(self, other);
  const oMaxX = other.x + other.size - 1;
  const oMaxY = other.y + other.size - 1;
  const sMaxX = self.x + self.size - 1;
  const sMaxY = self.y + self.size - 1;
  const visible = (x: number, y: number): boolean => {
    if (sMaxX > oMaxX) {
      if (self.y < other.y) return x === oMaxX || y === other.y;
      if (sMaxY > oMaxY) return x === oMaxX || y === oMaxY;
      return x === oMaxX;
    }
    if (self.x < other.x) {
      if (self.y < other.y) return x === other.x || y === other.y;
      if (sMaxY > oMaxY) return x === other.x || y === oMaxY;
      return x === other.x;
    }
    if (self.y > oMaxY) return y === oMaxY;
    if (self.y < other.y) return y === other.y;
    return false;
  };
  const out: { x: number; y: number; d: number }[] = [];
  for (let x = other.x; x <= oMaxX; x++) {
    for (let y = other.y; y <= oMaxY; y++) {
      const edge = x === other.x || x === oMaxX || y === other.y || y === oMaxY;
      if (edge && visible(x, y)) out.push({ x, y, d: Math.max(Math.abs(x - comp.x), Math.abs(y - comp.y)) });
    }
  }
  // Stable sort keeps WorldArea.toWorldPointList order (x outer, y inner) among equal distances.
  return out.sort((a, b) => a.d - b.d);
}

/** WorldArea.hasLineOfSightTo: any visible tile pair with a clear line. Not symmetric. */
export function lineOfSight(flagsAt: Flags, from: Area, to: Area): boolean {
  if (from.plane !== to.plane) return false;
  const fromTiles = visibleCandidates(to, from);
  const toTiles = visibleCandidates(from, to);
  for (const a of fromTiles) for (const b of toTiles) if (tileLineOfSight(flagsAt, from.plane, a.x, a.y, b.x, b.y)) return true;
  return false;
}

/**
 * One ray from the closest tile of `from` to the closest tile of `to` (each footprint's tile nearest the other's south-west
 * corner), blocked by line-of-sight flags on the way; the last tile's own full block does not count. Not symmetric: the ray
 * runs from `from`, so a monster asks with the player first.
 */
export function rayLineOfSight(flagsAt: Flags, from: Area, to: Area): boolean {
  if (from.plane !== to.plane) return false;
  const near = (at: number, other: number, size: number): number => (at >= other ? at : Math.min(other, at + size - 1));
  return tileLineOfSight(flagsAt, from.plane, near(from.x, to.x, from.size), near(from.y, to.y, from.size), near(to.x, from.x, to.size), near(to.y, from.y, to.size), true);
}

/** Tile-to-tile line of sight (16.16 fixed point walk on the major axis); with `openEnd` the last tile's full block is ignored. */
export function tileLineOfSight(flagsAt: Flags, plane: number, x1: number, y1: number, x2: number, y2: number, openEnd = false): boolean {
  if (x1 === x2 && y1 === y2) return true;
  const flags = (x: number, y: number): number => (openEnd && x === x2 && y === y2 ? flagsAt(x, y, plane) & ~C.LosFull : flagsAt(x, y, plane));
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dxAbs = Math.abs(dx);
  const dyAbs = Math.abs(dy);
  const xFlags = C.LosFull | (dx < 0 ? C.LosEast : C.LosWest);
  const yFlags = C.LosFull | (dy < 0 ? C.LosNorth : C.LosSouth);
  // Work relative to the start tile so the fixed-point values stay small.
  if (dxAbs > dyAbs) {
    let x = 0;
    let yBig = 0x8000 + (dy < 0 ? -1 : 0);
    const slope = Math.trunc((dy * 65536) / dxAbs);
    const dir = dx < 0 ? -1 : 1;
    while (x !== dx) {
      x += dir;
      const y = Math.floor(yBig / 65536);
      if (flags(x1 + x, y1 + y) & xFlags) return false;
      yBig += slope;
      const nextY = Math.floor(yBig / 65536);
      if (nextY !== y && flags(x1 + x, y1 + nextY) & yFlags) return false;
    }
  } else {
    let y = 0;
    let xBig = 0x8000 + (dx < 0 ? -1 : 0);
    const slope = Math.trunc((dx * 65536) / dyAbs);
    const dir = dy < 0 ? -1 : 1;
    while (y !== dy) {
      y += dir;
      const x = Math.floor(xBig / 65536);
      if (flags(x1 + x, y1 + y) & yFlags) return false;
      xBig += slope;
      const nextX = Math.floor(xBig / 65536);
      if (nextX !== x && flags(x1 + nextX, y1 + y) & xFlags) return false;
    }
  }
  return true;
}

/** Chebyshev distance edge to edge (WorldArea.distanceTo2D). */
export function areaDistance(a: Area, b: Area): number {
  const p = comparisonPoint(a, b);
  const q = comparisonPoint(b, a);
  return Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y));
}

/** Footprints touch on a side (WorldArea.isInMeleeDistance). */
export function inMeleeDistance(a: Area, b: Area): boolean {
  if (a.plane !== b.plane) return false;
  const p = comparisonPoint(a, b);
  const q = comparisonPoint(b, a);
  return Math.abs(p.x - q.x) + Math.abs(p.y - q.y) === 1;
}

/** A loc footprint from its SW tile (sizes after rotation). */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly plane: number;
  readonly sizeX: number;
  readonly sizeY: number;
}

/**
 * A 1x1 tile beside a loc footprint (sharing a side, not a corner) with no wall on the tile toward it: where a
 * loc op is done from. Centrepiece locs only; wall and wall-decoration reach is not modelled.
 */
export function rectReach(flagsAt: Flags, t: { readonly x: number; readonly y: number; readonly plane: number }, r: Rect): boolean {
  if (t.plane !== r.plane) return false;
  const inX = t.x >= r.x && t.x < r.x + r.sizeX, inY = t.y >= r.y && t.y < r.y + r.sizeY;
  const open = (wall: number): boolean => (flagsAt(t.x, t.y, t.plane) & wall) === 0;
  if (inX && t.y === r.y - 1) return open(C.WallNorth);
  if (inX && t.y === r.y + r.sizeY) return open(C.WallSouth);
  if (inY && t.x === r.x - 1) return open(C.WallEast);
  if (inY && t.x === r.x + r.sizeX) return open(C.WallWest);
  return false;
}

/**
 * Melee reach of `a` to the actor area `b`: the footprints share a side and a tile of `a` on it has no wall
 * toward `b`. Only walls count: `b`'s own tiles may be walk-blocked, as
 * the loc under Ocellus' P4 3x3 is, and are never stepped onto.
 */
export function meleeReach(flagsAt: Flags, a: Area, b: Area): boolean {
  if (!inMeleeDistance(a, b)) return false;
  const aMaxX = a.x + a.size - 1, aMaxY = a.y + a.size - 1, bMaxX = b.x + b.size - 1, bMaxY = b.y + b.size - 1;
  const open = (x: number, y: number, wall: number): boolean => (flagsAt(x, y, a.plane) & wall) === 0;
  const anyY = (x: number, wall: number): boolean => {
    for (let y = Math.max(a.y, b.y); y <= Math.min(aMaxY, bMaxY); y++) if (open(x, y, wall)) return true;
    return false;
  };
  const anyX = (y: number, wall: number): boolean => {
    for (let x = Math.max(a.x, b.x); x <= Math.min(aMaxX, bMaxX); x++) if (open(x, y, wall)) return true;
    return false;
  };
  if (aMaxX + 1 === b.x) return anyY(aMaxX, C.WallEast);
  if (bMaxX + 1 === a.x) return anyY(a.x, C.WallWest);
  if (aMaxY + 1 === b.y) return anyX(aMaxY, C.WallNorth);
  return anyX(a.y, C.WallSouth);
}
