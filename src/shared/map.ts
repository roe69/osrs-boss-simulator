// Decoded map squares, archive 5 (docs/cache.md 12). Group = region id (rx << 8) | ry, no XTEA.

import type { LocDef } from './defs';

/** One loc placement from file 1. */
export interface LocPlacement {
  readonly id: number;
  /** World tile of the loc's south-west corner. */
  readonly x: number;
  readonly y: number;
  readonly plane: number;
  /** Loc shape type 0..22. */
  readonly shape: number;
  /** 0..3, quarter turns. */
  readonly rotation: number;
}

/**
 * One 64x64 region, 4 planes. Tile arrays are indexed [plane * 4096 + x * 64 + y] with x, y local to the region.
 */
export interface MapSquare {
  readonly regionId: number;
  /** World x / y of local tile (0,0). */
  readonly baseX: number;
  readonly baseY: number;
  /** Tile height in local units, negative = up, already including the perlin height and the -240 per plane. */
  readonly heights: Int32Array;
  /** Underlay config id + 1 (0 = none), as stored. */
  readonly underlays: Uint16Array;
  /** Overlay config id + 1 (0 = none), as stored. */
  readonly overlays: Int16Array;
  /** Overlay shape (path) 0..12. */
  readonly overlayPaths: Uint8Array;
  /** Overlay rotation 0..3. */
  readonly overlayRotations: Uint8Array;
  /** Tile settings: bit 1 blocked, bit 2 bridge, ... */
  readonly settings: Uint8Array;
  readonly locs: readonly LocPlacement[];
}

/** Index of a tile inside MapSquare arrays. */
export function tileIndex(plane: number, x: number, y: number): number {
  return (plane << 12) | (x << 6) | y;
}

/** Region id of a world tile. */
export function regionIdOf(x: number, y: number): number {
  return ((x >> 6) << 8) | (y >> 6);
}

/**
 * A rectangle of map tiles from its SW tile, and the planes whose locs it takes (default: every plane up to the
 * plane of `from`, and above it the tiles flagged to show from below, `PLANE_SHOWN_BELOW`).
 */
export interface PlaceRect {
  readonly from: { readonly x: number; readonly y: number; readonly plane: number };
  readonly w: number;
  readonly h: number;
  readonly planes?: readonly number[];
}

/** Tile settings bit 8: the tile's locs show to a player on a lower plane with roofs hidden (a ship's mast top, a palm's crown). */
export const PLANE_SHOWN_BELOW = 8;

/** Loc shapes a real place draws: walls, wall decoration and objects (0..11) and ground decoration (22); roofs (12..21) are left out. */
export const placeShape = (shape: number): boolean => shape <= 11 || shape === 22;

/** A map loc that a place takes: a drawn shape, its tile inside the rectangle, on a plane it draws (`sq` = the loc's map square). */
export function inPlace(
  p: PlaceRect, l: { readonly x: number; readonly y: number; readonly plane: number; readonly shape: number },
  sq: Pick<MapSquare, 'baseX' | 'baseY' | 'settings'>,
): boolean {
  const x = l.x - p.from.x, y = l.y - p.from.y;
  if (x < 0 || y < 0 || x >= p.w || y >= p.h || !placeShape(l.shape)) return false;
  if (p.planes) return p.planes.includes(l.plane);
  return l.plane <= p.from.plane || (sq.settings[tileIndex(l.plane, l.x - sq.baseX, l.y - sq.baseY)]! & PLANE_SHOWN_BELOW) !== 0;
}

/**
 * The loc a placement of `id` draws: a multiloc (morph) draws the form its varbit / varp picks, which with no state
 * set (value 0) is its first id; -1 = nothing. The sim keeps no varbits, so this is the form before the server sets one.
 */
export function shownLoc(def: Pick<LocDef, 'morph'> | undefined, id: number): number {
  return def?.morph ? def.morph.ids[0] ?? -1 : id;
}

/** Regions under a rectangle of tiles. */
export function regionsUnder(from: { readonly x: number; readonly y: number }, w: number, h: number): number[] {
  const out = new Set<number>();
  const ends = (a: number, n: number): number[] => {
    const list: number[] = [];
    for (let v = a; v < a + n - 1; v += 64) list.push(v);
    return [...list, a + n - 1];
  };
  for (const x of ends(from.x, w)) for (const y of ends(from.y, h)) out.add(regionIdOf(x, y));
  return [...out];
}
