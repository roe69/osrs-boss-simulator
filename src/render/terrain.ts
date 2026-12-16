// Terrain from MapSquare (docs/render.md 8). Tile colours and corner light as the game client builds them
// (11x11 underlay blend, one colour per tile, corner light 96 + L.N / 213 minus loc
// shadows); overlay shapes as the client's tile shape triangles (tileShape).
// Heights interpolate as Perspective.getTileHeight.

import { REGION_SIZE, TILE_UNITS, regionIdOf, tileIndex, type MapSquare, type OverlayDef, type TextureDef, type UnderlayDef } from '../shared';
import { shade } from './lighting';
import { packAbhsl, type VertexWriter } from './vertices';

const BLEND = 5;
const TILE_FLAG_BRIDGE = 2;

/** Scene-wide tile data assembled from the loaded regions. */
export class SceneGrid {
  /** Corner heights per plane, (width + 1) x (height + 1). */
  readonly heights: Int32Array;
  readonly settings: Uint8Array;
  readonly underlays: Uint16Array;
  readonly overlays: Int16Array;
  readonly paths: Uint8Array;
  readonly rotations: Uint8Array;
  /** Loc shadow per corner and plane, laid out as `heights` (class194: walls 50, shapes 10/11 up to 30). */
  readonly shadows: Uint8Array;

  constructor(
    /** World tile of local (0,0). */
    readonly baseX: number,
    readonly baseY: number,
    readonly width: number,
    readonly height: number,
  ) {
    const n = width * height * 4;
    this.heights = new Int32Array((width + 1) * (height + 1) * 4);
    this.settings = new Uint8Array(n);
    this.underlays = new Uint16Array(n);
    this.overlays = new Int16Array(n);
    this.paths = new Uint8Array(n);
    this.rotations = new Uint8Array(n);
    this.shadows = new Uint8Array(this.heights.length);
  }

  /** Corner shadow, 0 off the grid. */
  shadow(plane: number, x: number, y: number): number {
    if (x < 0 || y < 0 || x > this.width || y > this.height) return 0;
    return this.shadows[(plane * (this.width + 1) + x) * (this.height + 1) + y]!;
  }

  setShadow(plane: number, x: number, y: number, v: number, keepMax: boolean): void {
    if (x < 0 || y < 0 || x > this.width || y > this.height) return;
    const i = (plane * (this.width + 1) + x) * (this.height + 1) + y;
    if (!keepMax || v > this.shadows[i]!) this.shadows[i] = v;
  }

  tile(plane: number, x: number, y: number): number {
    return (plane * this.width + x) * this.height + y;
  }

  corner(plane: number, x: number, y: number): number {
    const cx = Math.max(0, Math.min(this.width, x)), cy = Math.max(0, Math.min(this.height, y));
    return this.heights[(plane * (this.width + 1) + cx) * (this.height + 1) + cy]!;
  }

  /** Ground height under a local point (Perspective.getTileHeight, bridge flag lifts to the plane above). */
  heightAt(localX: number, localZ: number, plane: number): number {
    // Off the scene: clamp to the edge tile (a loc vertex hanging over the edge must not drop to 0).
    localX = Math.max(0, Math.min(this.width * TILE_UNITS - 1e-3, localX));
    localZ = Math.max(0, Math.min(this.height * TILE_UNITS - 1e-3, localZ));
    const tx = Math.floor(localX / TILE_UNITS), ty = Math.floor(localZ / TILE_UNITS);
    let p = plane;
    if (plane < 3 && (this.settings[this.tile(1, tx, ty)]! & TILE_FLAG_BRIDGE) !== 0) p = plane + 1;
    const fx = localX - tx * TILE_UNITS, fy = localZ - ty * TILE_UNITS;
    const h00 = this.corner(p, tx, ty), h10 = this.corner(p, tx + 1, ty);
    const h01 = this.corner(p, tx, ty + 1), h11 = this.corner(p, tx + 1, ty + 1);
    const a = (fx * h10 + (TILE_UNITS - fx) * h00) / TILE_UNITS;
    const b = (h01 * (TILE_UNITS - fx) + fx * h11) / TILE_UNITS;
    return ((TILE_UNITS - fy) * a + fy * b) / TILE_UNITS;
  }
}

/**
 * The tile a view ray first meets the ground of `plane` at (march then bisect), null = off the scene. The
 * plane is the local player's, so arenas on plane 1 (Ocellus) pick against their own floor heights.
 */
export function rayTile(
  g: SceneGrid, eye: readonly [number, number, number], dir: readonly [number, number, number], plane: number, near: number,
): { x: number; y: number; plane: number } | null {
  const len = Math.hypot(dir[0], dir[1], dir[2]);
  const dx = dir[0] / len, dy = dir[1] / len, dz = dir[2] / len;
  const below = (t: number): boolean => eye[1] + dy * t >= g.heightAt(eye[0] + dx * t, eye[2] + dz * t, plane);
  let lo = near, hi = near;
  const max = 64 * TILE_UNITS;
  while (hi < max && !below(hi)) {
    lo = hi;
    hi += 32;
  }
  if (hi >= max) return null;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    if (below(mid)) hi = mid;
    else lo = mid;
  }
  const x = eye[0] + dx * hi, z = eye[2] + dz * hi;
  const tx = Math.floor(x / TILE_UNITS), ty = Math.floor(z / TILE_UNITS);
  if (tx < 0 || ty < 0 || tx >= g.width || ty >= g.height) return null;
  return { x: g.baseX + tx, y: g.baseY + ty, plane };
}

/** Copy the listed regions into a grid whose local (0,0) is world (baseX, baseY); `size` = [w, h] tiles, default to their far edge. */
export function buildGrid(squares: readonly MapSquare[], baseX: number, baseY: number, size?: readonly [number, number]): SceneGrid {
  let maxX = baseX, maxY = baseY;
  for (const s of squares) {
    maxX = Math.max(maxX, s.baseX + REGION_SIZE);
    maxY = Math.max(maxY, s.baseY + REGION_SIZE);
  }
  const g = new SceneGrid(baseX, baseY, size?.[0] ?? maxX - baseX, size?.[1] ?? maxY - baseY);
  const byId = new Map(squares.map((s) => [s.regionId, s]));
  for (let p = 0; p < 4; p++) {
    for (let x = 0; x <= g.width; x++) {
      for (let y = 0; y <= g.height; y++) {
        // Corner (x, y) is tile (x, y)'s south-west corner; past the last loaded tile reuse the edge.
        const wx = baseX + Math.min(x, g.width - 1), wy = baseY + Math.min(y, g.height - 1);
        const s = byId.get(regionIdOf(wx, wy));
        const ix = tileIndex(p, wx - (s?.baseX ?? 0), wy - (s?.baseY ?? 0));
        g.heights[(p * (g.width + 1) + x) * (g.height + 1) + y] = s ? s.heights[ix]! : 0;
        if (x < g.width && y < g.height && s) {
          const t = g.tile(p, x, y);
          g.settings[t] = s.settings[ix]!;
          g.underlays[t] = s.underlays[ix]!;
          g.overlays[t] = s.overlays[ix]!;
          g.paths[t] = s.overlayPaths[ix]!;
          g.rotations[t] = s.overlayRotations[ix]!;
        }
      }
    }
  }
  return g;
}

/** Config lookups the terrain needs (Assets subset). */
export interface TerrainDefs {
  underlay(id: number): UnderlayDef | undefined;
  overlay(id: number): OverlayDef | undefined;
  texture(id: number): TextureDef | undefined;
}

/** Full-range HSL (8 bits each) to the packed 6/3/7 model colour. */
export function packFullHsl(h: number, s: number, l: number): number {
  return (((h >> 2) & 63) << 10) | (((s >> 5) & 7) << 7) | ((l >> 1) & 127);
}

/**
 * Client HSL pack : saturation halves past lightness 179, 192, 217 and 243, then
 * 6/3/7 bits. Used for underlay blends and overlay colours.
 */
export function packTileHsl(h: number, s: number, l: number): number {
  if (l > 179) s = Math.trunc(s / 2);
  if (l > 192) s = Math.trunc(s / 2);
  if (l > 217) s = Math.trunc(s / 2);
  if (l > 243) s = Math.trunc(s / 2);
  // A negative overlay hue (cache value) wraps: the client shades it through `& 0xff80`, i.e. 16 bits.
  return ((Math.trunc(s / 32) << 7) + (Math.trunc(h / 4) << 10) + Math.trunc(l / 2)) & 0xffff;
}

/**
 * Blended underlay colour per tile of one plane (-1 = no underlay): the client's 11x11 box average,
 * hue = sum(hue) * 256 / sum(hueMultiplier), saturation and lightness plain means.
 */
export function blendUnderlays(g: SceneGrid, plane: number, defs: TerrainDefs): Int32Array {
  const w = g.width, h = g.height;
  // Summed-area tables of premultiplied hue, saturation, lightness, count and hue multiplier.
  const W = w + 1;
  const sums = Array.from({ length: 5 }, () => new Float64Array(W * (h + 1)));
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      const id = g.underlays[g.tile(plane, x, y)]!;
      const u = id > 0 ? defs.underlay(id - 1) : undefined;
      const vals = u ? [u.hue, u.saturation, u.lightness, 1, u.hueMultiplier] : [0, 0, 0, 0, 0];
      for (let k = 0; k < 5; k++) {
        const s = sums[k]!;
        s[(x + 1) * (h + 1) + y + 1] = vals[k]! + s[x * (h + 1) + y + 1]! + s[(x + 1) * (h + 1) + y]! - s[x * (h + 1) + y]!;
      }
    }
  }
  const box = (s: Float64Array, x0: number, y0: number, x1: number, y1: number): number =>
    s[x1 * (h + 1) + y1]! - s[x0 * (h + 1) + y1]! - s[x1 * (h + 1) + y0]! + s[x0 * (h + 1) + y0]!;
  const out = new Int32Array(w * h).fill(-1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      if (g.underlays[g.tile(plane, x, y)] === 0) continue;
      const x0 = Math.max(0, x - BLEND), y0 = Math.max(0, y - BLEND);
      const x1 = Math.min(w, x + BLEND + 1), y1 = Math.min(h, y + BLEND + 1);
      const n = box(sums[3]!, x0, y0, x1, y1);
      if (n <= 0) continue;
      const mul = Math.max(1, box(sums[4]!, x0, y0, x1, y1));
      const hue = Math.trunc((box(sums[0]!, x0, y0, x1, y1) * 256) / mul);
      const sat = Math.trunc(box(sums[1]!, x0, y0, x1, y1) / n);
      const lum = Math.max(0, Math.min(255, Math.trunc(box(sums[2]!, x0, y0, x1, y1) / n)));
      out[x * h + y] = packTileHsl(hue, sat, lum);
    }
  }
  return out;
}

/**
 * Overlay colour (packed HSL) for the 3D tile, or -1 when hidden (rgb 0xFF00FF). The secondary colour (op 7) is
 * the minimap's (MapImageDumper paints it there), so the 3D tile uses the primary colour.
 */
export function overlayHsl(o: OverlayDef, defs: TerrainDefs): number {
  if (o.texture >= 0) return defs.texture(o.texture)?.averageHsl ?? -1;
  if (o.rgb === 0xff00ff) return -1;
  return packTileHsl(o.hue, o.saturation, o.lightness);
}

/** Terrain light: ambient 96, L = (-50, -10, -50), divisor (int)sqrt(5100) * 768 >> 8 = 213. */
export const TERRAIN_AMBIENT = 96;
const TERRAIN_DIV = (Math.trunc(Math.sqrt(5100)) * 768) >> 8;

/**
 * Corner light level as the client computes it: normal from the height gradient, flat
 * ground = 84, minus the loc shadows of the corner (1/2) and its neighbours (west and south 1/4, east and north 1/8).
 */
export function cornerLight(g: SceneGrid, plane: number, x: number, y: number): number {
  const dx = g.corner(plane, x + 1, y) - g.corner(plane, x - 1, y);
  const dz = g.corner(plane, x, y + 1) - g.corner(plane, x, y - 1);
  const len = Math.trunc(Math.sqrt(dx * dx + dz * dz + 65536));
  const nx = Math.trunc((dx * 256) / len), ny = Math.trunc(65536 / len), nz = Math.trunc((dz * 256) / len);
  const light = Math.trunc((nz * -50 + nx * -50 + ny * -10) / TERRAIN_DIV) + TERRAIN_AMBIENT;
  const s = (g.shadow(plane, x - 1, y) >> 2) + (g.shadow(plane, x, y - 1) >> 2) + (g.shadow(plane, x + 1, y) >> 3)
    + (g.shadow(plane, x, y + 1) >> 3) + (g.shadow(plane, x, y) >> 1);
  return light - s;
}

/** Shadow of a shape 10/11 loc (class194): min(30, XYZMag / 4) for a lit static model, 15 for any other renderable. */
export function locShadowAmount(xzRadius: number | null): number {
  return xzRadius === null ? 15 : Math.min(30, Math.trunc(xzRadius / 4));
}

/**
 * Mark one placed loc's shadow corners (class194, castsShadow locs only; op 64 clears it): wall (shape 0) 50 on the two
 * corners of its side, wall corners (1, 3) 50 on one corner, shapes 10/11 `amount` over every corner of the
 * footprint (keeping the larger). x, y are local tiles; sizeX/sizeY already turned by the rotation.
 */
export function addLocShadow(
  g: SceneGrid, plane: number, x: number, y: number, shape: number, rotation: number, sizeX: number, sizeY: number, amount: number,
): void {
  const r = rotation & 3;
  if (shape === 0) {
    const pts = r === 0 ? [[0, 0], [0, 1]] : r === 1 ? [[0, 1], [1, 1]] : r === 2 ? [[1, 0], [1, 1]] : [[0, 0], [1, 0]];
    for (const [dx, dy] of pts) g.setShadow(plane, x + dx!, y + dy!, 50, false);
  } else if (shape === 1 || shape === 3) {
    const [dx, dy] = r === 0 ? [0, 1] : r === 1 ? [1, 1] : r === 2 ? [1, 0] : [0, 0];
    g.setShadow(plane, x + dx!, y + dy!, 50, false);
  } else if (shape === 10 || shape === 11) {
    for (let i = 0; i <= sizeX; i++) for (let j = 0; j <= sizeY; j++) g.setShadow(plane, x + i, y + j, amount, true);
  }
}

/**
 * The game client's tile shapes (overlay path + 1; 0 = all underlay, 1 = all overlay): the point ids a shape uses
 * (POINTS) and its triangles as (overlay?, a, b, c) over that list. A coast's diagonal is these triangles' edges.
 */
const SHAPE_POINTS: readonly (readonly number[])[] = [
  [1, 3, 5, 7], [1, 3, 5, 7], [1, 3, 5, 7], [1, 3, 5, 7, 6], [1, 3, 5, 7, 6], [1, 3, 5, 7, 6], [1, 3, 5, 7, 6],
  [1, 3, 5, 7, 2, 6], [1, 3, 5, 7, 2, 8], [1, 3, 5, 7, 2, 8], [1, 3, 5, 7, 11, 12], [1, 3, 5, 7, 11, 12], [1, 3, 5, 7, 13, 14],
];
const SHAPE_FACES: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 0, 0, 1, 3], [1, 1, 2, 3, 1, 0, 1, 3], [0, 1, 2, 3, 1, 0, 1, 3], [0, 0, 1, 2, 0, 0, 2, 4, 1, 0, 4, 3],
  [0, 0, 1, 4, 0, 0, 4, 3, 1, 1, 2, 4], [0, 0, 4, 3, 1, 0, 1, 2, 1, 0, 2, 4], [0, 1, 2, 4, 1, 0, 1, 4, 1, 0, 4, 3],
  [0, 4, 1, 2, 0, 4, 2, 5, 1, 0, 4, 5, 1, 0, 5, 3], [0, 4, 1, 2, 0, 4, 2, 3, 0, 4, 3, 5, 1, 0, 4, 5],
  [0, 0, 4, 5, 1, 4, 1, 2, 1, 4, 2, 3, 1, 4, 3, 5],
  [0, 0, 1, 5, 0, 1, 4, 5, 0, 1, 2, 4, 1, 0, 5, 3, 1, 5, 4, 3, 1, 4, 2, 3],
  [1, 0, 1, 5, 1, 1, 4, 5, 1, 1, 2, 4, 0, 0, 5, 3, 0, 5, 4, 3, 0, 4, 2, 3],
  [1, 0, 5, 4, 1, 0, 1, 5, 0, 0, 4, 3, 0, 4, 5, 3, 0, 5, 2, 3, 0, 1, 2, 5],
];
/**
 * Point ids 1..16 (1, 3, 5, 7 the sw, se, ne, nw corners; 2, 4, 6, 8 the edge middles; 9..12 halfway from those to
 * the centre; 13..16 the quarter points): fraction east, fraction north, and the two corners (0 sw, 1 se, 2 ne,
 * 3 nw) whose height, colour and light it takes as `(a + b) >> 1`. An inner point takes its edge middle's or
 * corner's values, as the client does.
 */
const POINTS: readonly (readonly [number, number, number, number])[] = [
  [0, 0, 0, 0], [0.5, 0, 0, 1], [1, 0, 1, 1], [1, 0.5, 1, 2], [1, 1, 2, 2], [0.5, 1, 2, 3], [0, 1, 3, 3], [0, 0.5, 3, 0],
  [0.5, 0.25, 0, 1], [0.75, 0.5, 1, 2], [0.5, 0.75, 2, 3], [0.25, 0.5, 3, 0],
  [0.25, 0.25, 0, 0], [0.75, 0.25, 1, 1], [0.75, 0.75, 2, 2], [0.25, 0.75, 3, 3],
];

/** One tile shape turned: its points (POINTS rows) and triangles (overlay?, a, b, c indices into `points`). */
export interface TileShape {
  readonly points: readonly (readonly [number, number, number, number])[];
  readonly faces: readonly (readonly [boolean, number, number, number])[];
}

/**
 * Shape 0..12 (overlay path + 1) turned `rotation` quarter turns (se -> sw), as the client builds it: edge and inner
 * point ids step round, and a triangle's corner indices step back by the rotation.
 */
export function tileShape(shape: number, rotation: number): TileShape {
  const r = rotation & 3;
  const points = SHAPE_POINTS[shape]!.map((id) => {
    let p = id;
    if ((p & 1) === 0 && p <= 8) p = ((p - 2 * r - 1) & 7) + 1;
    else if (p > 8 && p <= 12) p = ((p - 9 - r) & 3) + 9;
    else if (p > 12) p = ((p - 13 - r) & 3) + 13;
    return POINTS[p - 1]!;
  });
  const f = SHAPE_FACES[shape]!, faces: [boolean, number, number, number][] = [];
  const turn = (i: number): number => (i < 4 ? (i - r) & 3 : i);
  for (let i = 0; i < f.length; i += 4) faces.push([f[i] === 1, turn(f[i + 1]!), turn(f[i + 2]!), turn(f[i + 3]!)]);
  return { points, faces };
}

/**
 * Emit one plane's terrain triangles (opaque). Returns triangles written. With `textureLayer` a textured overlay
 * draws its texture (layer + 1, light level as the colour, docs/render.md 6) with RuneLite SceneUploader's tile
 * UVs: u = 256 * fraction east, v = 256 * fraction north, one texture per tile; without, its average colour.
 */
export function emitTerrain(
  g: SceneGrid, plane: number, defs: TerrainDefs, out: VertexWriter, textureLayer?: (id: number) => number,
): number {
  const blend = blendUnderlays(g, plane, defs);
  const T = TILE_UNITS;
  let tris = 0;
  for (let x = 0; x < g.width; x++) {
    for (let y = 0; y < g.height; y++) {
      const t = g.tile(plane, x, y);
      const ov = g.overlays[t]!;
      const own = blend[x * g.height + y]!;
      if (own < 0 && ov === 0) continue;
      const light = [cornerLight(g, plane, x, y), cornerLight(g, plane, x + 1, y), cornerLight(g, plane, x + 1, y + 1), cornerLight(g, plane, x, y + 1)];
      const hgt = [g.corner(plane, x, y), g.corner(plane, x + 1, y), g.corner(plane, x + 1, y + 1), g.corner(plane, x, y + 1)];
      let oc = -1, otex = 0;
      if (ov > 0) {
        const def = defs.overlay(ov - 1);
        oc = def ? overlayHsl(def, defs) : -1;
        const layer = def && def.texture >= 0 && textureLayer ? textureLayer(def.texture) : -1;
        if (layer >= 0) otex = layer + 1;
      }
      // Corner colours: the one blended underlay HSL (or the overlay's) shaded by each corner's light; a textured
      // overlay carries the light level 2..126 the shader multiplies the texel by.
      const under = own >= 0 ? light.map((l) => shade(own, l)) : null;
      const over = otex > 0 ? light.map((l) => Math.max(2, Math.min(126, l))) : oc >= 0 ? light.map((l) => shade(oc, l)) : null;
      const s = tileShape(ov > 0 ? g.paths[t]! + 1 : 0, g.rotations[t]!);
      const vertex = (p: readonly [number, number, number, number], cols: readonly number[], tex: number): void => {
        const [fx, fz, a, b] = p;
        const h = (hgt[a]! + hgt[b]!) >> 1, c = (cols[a]! + cols[b]!) >> 1;
        if (tex > 0) out.push((x + fx) * T, h, (y + fz) * T, packAbhsl(0, 0, c), tex, Math.round(fx * 256), Math.round(fz * 256), 0);
        else out.push((x + fx) * T, h, (y + fz) * T, packAbhsl(0, 0, c), 0, 0, 0, 1);
      };
      if (s.points.length === 4 && s.faces.every(([o]) => o === s.faces[0]![0])) {
        // A whole tile of one kind: the client's quad, triangles ne,nw,se and sw,se,nw (SceneUploader order).
        const cols = s.faces[0]![0] ? over : under;
        if (!cols) continue;
        const tex = s.faces[0]![0] ? otex : 0;
        for (const i of [2, 3, 1, 0, 1, 3]) vertex(s.points[i]!, cols, tex);
        tris += 2;
        continue;
      }
      for (const [isOver, a, b, c] of s.faces) {
        const cols = isOver ? over : under;
        if (!cols) continue;
        const tex = isOver ? otex : 0;
        vertex(s.points[a]!, cols, tex);
        vertex(s.points[b]!, cols, tex);
        vertex(s.points[c]!, cols, tex);
        tris++;
      }
    }
  }
  return tris;
}
