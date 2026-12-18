// Stage embed scene ground (docs/embed.md "Scenery"): a patch of a map square's floor, built once with the arena
// terrain's own colours and light (terrain.ts) and drawn flat each frame where the scene stands, turned with its
// slot. Its edge fades out (vertex alpha) and darkens toward the backdrop, so the patch has no hard border.

import { inPlace, regionsUnder, shownLoc, TILE_UNITS, type GroundView, type LocDef, type LocPlacement, type MapSquare, type PlaceRect } from '../shared';
import { shade, type LitModel } from './lighting';
import { wallDecorParts } from './models';
import { emitStatic, locCentre, xzRadius } from './scene';
import { addLocShadow, buildGrid, emitTerrain, locShadowAmount, type TerrainDefs } from './terrain';
import { cos11, sin11 } from './trig';
import { OVER_FLOOR_BIAS, packAbhsl, VertexWriter, WORDS } from './vertices';

/**
 * Own values, by eye: the patch's lift over the stage glass (units), how dark its rim gets (0..1), and the depth bias
 * of its ground decoration over its own floor (small: a ground spotanim's own bias still wins over it), the extra bias per
 * floor plane and per paint layer of overlapping flat locs (they are coplanar once flattened), and how far each
 * lower plane's floor of a real place sits under the one above, and how tall an object may be and still count as floor
 * for a cutaway (units, or 1 / `flatSheet` of its footprint's shorter side: the Silk Chasm's floor is 5 x 5 and 7 x 5
 * web sheets 40-51 units tall), and how far under the reference ground a loc's own plane may lie and still be drawn
 * (`deep`: the Nightmare's dream room is 1240 units over the swamp plane it is built above, which the game shows far down).
 */
export const GROUND = { lift: 3, dim: 0.6, decorBias: 24, planeBias: 2, layerBias: 2, maxLayers: 30, planeDrop: 2, flatTop: 32, flatSheet: 8, deep: 384 } as const;
/** Tile settings bit: the plane above is the floor here (a bridge). */
const BRIDGE = 2;
/** Loc shape of ground decoration (the map's floor planes, cracks, flowers). */
const GROUND_DECOR = 22;

/** One built patch: triangles in patch units about its centre (x east, z north), flat. */
export interface GroundPatch {
  readonly count: number;
  readonly x: Float32Array;
  /** Height over the floor (ground decoration), units, negative = up. */
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly bias: Uint8Array;
  /** The vertex stream's flags (1 = smooth colour). */
  readonly flags: Uint8Array;
  /** Packed HSL (untextured) or light level (textured), rim darkening applied. */
  readonly col: Int32Array;
  /** Texture id, -1 = none. */
  readonly tex: Int32Array;
  readonly u: Int16Array;
  readonly v: Int16Array;
  /** Transparency 0 opaque .. 255 gone. */
  readonly alpha: Uint8Array;
  /**
   * A patch with relief: its floor's height (units, negative = up, 0 at the reference ground) under a point in patch
   * units about its centre, sampled across the tile as the game does; 0 off the patch. A flat place whose plane stands
   * over sunk floor decoration: that plane's ground (-rise) everywhere on the patch. Absent on any other flat patch.
   */
  readonly heightAt?: (x: number, z: number) => number;
  /**
   * A real place's animated objects and ground decoration (a fire, a fountain, a statue that moves): left out of the
   * flat triangles and posed each frame on their def's own anim, as the game draws them. Centre in patch units, `y`
   * over the floor, `alpha` the rim's see-through there.
   */
  readonly live?: readonly PatchLoc[];
}

export interface PatchLoc {
  readonly id: number;
  readonly shape: number;
  readonly rotation: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly alpha: number;
}

/** A patch point (units about its centre) in the frame's local units, the patch centred on (cx, cz). */
export function patchPoint(x: number, z: number, cx: number, cz: number, orientation: number, scale: number): [number, number] {
  const os = sin11(orientation) * scale, oc = cos11(orientation) * scale;
  return [cx + z * os + x * oc, cz + z * oc - x * os];
}

const smooth = (a: number, b: number, t: number): number => {
  const k = Math.max(0, Math.min(1, (t - a) / Math.max(1e-6, b - a)));
  return k * k * (3 - 2 * k);
};

/** Footprint of a loc model in patch units: x0, z0, x1, z1. */
type Box = readonly [number, number, number, number];

/**
 * The paint layer of each floor-level loc, given their footprints in paint order (null = not flat, layer 0): one
 * over the highest earlier layer it overlaps. Every plane is flattened to one height, so floor decorations laid over
 * each other (a decal over its floor, a shadow over that, a neighbour's fringe) are coplanar and z-fought; each
 * layer gets its own depth bias instead.
 */
export function paintLayers(boxes: readonly (Box | null)[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    let layer = 0;
    if (b) {
      for (let j = 0; j < i; j++) {
        const o = boxes[j];
        if (o && o[0] < b[2] - 1 && o[2] > b[0] + 1 && o[1] < b[3] - 1 && o[3] > b[1] + 1) layer = Math.max(layer, out[j]! + 1);
      }
    }
    out.push(Math.min(GROUND.maxLayers, layer));
  }
  return out;
}

/** What a patch reads of a loc def: footprint, shadow and model kind. */
export type PatchLocDef = Pick<LocDef, 'sizeX' | 'sizeY' | 'castsShadow' | 'anim' | 'mergeNormals'> & Partial<Pick<LocDef, 'morph' | 'decorDisplacement'>>;

/**
 * Build a patch from loaded map squares: the terrain of `w` x `h` tiles from `from` on its plane and its ground
 * decoration (shape 22 locs: many floors are drawn by them), heights flattened (the light keeps their slopes). With
 * `locs` (a real place) every loc inside it on its planes is drawn too (placeShape: walls, wall decoration, objects;
 * a multiloc as `shownLoc`), standing on the flattened floor and casting its shadow on it, less those in `omit`; with
 * no `planes` and no relief a loc of another plane stands at its own height over the floor of `from`'s plane, and one
 * below that does not rise over it is left out. The rim is an ellipse inside
 * the rectangle: transparent at its edge, opaque `fade` tiles in, and darkening from the middle out. Null when a
 * square it needs is not loaded.
 */
export function buildGroundPatch(
  g: Pick<GroundView, 'from' | 'w' | 'h' | 'fade' | 'locs' | 'planes' | 'omit' | 'cut' | 'relief' | 'sunk'>, square: (r: number) => MapSquare | undefined, defs: TerrainDefs,
  model: (id: number, shape: number, rotation: number) => LitModel | null = () => null,
  locDef: (id: number) => PatchLocDef | undefined = () => undefined,
): GroundPatch | null {
  const squares: MapSquare[] = [];
  for (const r of regionsUnder(g.from, g.w, g.h)) {
    const s = square(r);
    if (!s) return null;
    squares.push(s);
  }
  const grid = buildGrid(squares, g.from.x, g.from.y, [g.w, g.h]);
  const out = new VertexWriter(1 << 12);
  // Texture ids stand in for layers here; the frame maps them to layers (or average colours) when it draws.
  const byId = (id: number): number => id;
  // A real place takes every drawn loc on its planes; otherwise only the floor's ground decoration.
  const place: PlaceRect = { from: g.from, w: g.w, h: g.h, planes: g.planes };
  // The loc a placement draws (a multiloc's default form, -1 = none).
  const shown = (l: { id: number }): number => shownLoc(locDef(l.id), l.id);
  const omitted = (l: { id: number; x: number; y: number; plane: number; rotation: number; shape: number }, d: PatchLocDef | undefined): boolean =>
    !!g.omit?.some((o) => {
      const odd = (l.rotation & 1) === 1, sx = l.shape >= 10 && l.shape <= 11 ? (odd ? d?.sizeY : d?.sizeX) ?? 1 : 1;
      const sy = l.shape >= 10 && l.shape <= 11 ? (odd ? d?.sizeX : d?.sizeY) ?? 1 : 1;
      // An object of the scene's plane gives way to whatever the scene stands on its tiles (a lit brazier for the map's
      // unlit one; not the mast top a plane up); any other loc only to its own id.
      return (o.id === l.id || (l.shape >= 10 && l.shape <= 11 && l.plane === g.from.plane)) && o.x >= l.x && o.y >= l.y && o.x < l.x + sx && o.y < l.y + sy;
    });
  // A cutaway: walls toward the viewer from the cut tile's row go (0 south, 1 west, 2 north, 3 east of it); with
  // `objects` the objects too, but not a flat one (a floor laid as locs, the Wardens' room).
  const cutAway = (l: { id: number; x: number; y: number; plane: number; shape: number; rotation: number }): boolean => {
    const c = g.cut;
    if (!c || l.shape > (c.objects ? 11 : 9)) return false;
    const v = c.view & 3;
    const near = v === 0 ? l.y < c.y : v === 1 ? l.x < c.x : v === 2 ? l.y > c.y : l.x > c.x;
    if (!near) return false;
    // Under a bridge tile of the plane above, the players' floor (the Leviathan's raised floor is objects under one).
    const bx = l.x - g.from.x, by = l.y - g.from.y;
    if (l.plane < 3 && bx >= 0 && by >= 0 && bx < g.w && by < g.h && (grid.settings[grid.tile(l.plane + 1, bx, by)]! & BRIDGE) !== 0) return false;
    if (l.shape <= 9) return true;
    const d = locDef(l.id), odd = (l.rotation & 1) === 1, sx = (odd ? d?.sizeY : d?.sizeX) ?? 1, sy = (odd ? d?.sizeX : d?.sizeY) ?? 1;
    if (c.half !== undefined) {
      // An object off to the boss's side (rocks along a bank) does not hide it: only those in front of it go.
      const across = v & 1 ? l.y + sy / 2 - (c.y + 0.5) : l.x + sx / 2 - (c.x + 0.5);
      if (Math.abs(across) > c.half) return false;
    }
    const top = -(model(shown(l), l.shape, l.rotation)?.minY ?? 0);
    return top > GROUND.flatTop && top * GROUND.flatSheet > Math.min(sx, sy) * TILE_UNITS;
  };
  // With relief a loc whose plane lies far under the reference ground is out of sight in the game (the room is
  // built over it) and the clamp below would stand it flush at the boss's feet: it is left out.
  const rf = g.relief;
  const ref = rf ? grid.heightAt((rf.x - g.from.x) * TILE_UNITS, (rf.y - g.from.y) * TILE_UNITS, rf.plane) : 0;
  const sunk = (l: { x: number; y: number; plane: number }): boolean =>
    !!rf && l.plane < rf.plane && grid.heightAt((l.x + 0.5 - g.from.x) * TILE_UNITS, (l.y + 0.5 - g.from.y) * TILE_UNITS, l.plane) - ref > GROUND.deep;
  const taken = squares.flatMap((sq) => sq.locs.filter((l) => (g.locs ? inPlace(place, l, sq) && shown(l) >= 0 : l.shape === GROUND_DECOR && l.plane === g.from.plane
    && l.x >= g.from.x && l.y >= g.from.y && l.x < g.from.x + g.w && l.y < g.from.y + g.h) && !omitted(l, locDef(l.id)) && !cutAway(l) && !sunk(l)));
  // What wall decoration hangs on (wallDecorParts): the decorDisplacement of the wall (shapes 0..3) and of the object
  // (9..11) on each tile, by "plane,x,y".
  const hangs = new Map<string, { wall?: number; object?: number }>();
  if (g.locs) {
    for (const sq of squares) {
      for (const l of sq.locs) {
        if (l.shape > 3 && (l.shape < 9 || l.shape > 11)) continue;
        const k = `${l.plane},${l.x},${l.y}`, h = hangs.get(k) ?? {};
        h[l.shape <= 3 ? 'wall' : 'object'] = locDef(l.id)?.decorDisplacement ?? 16;
        hangs.set(k, h);
      }
    }
  }
  // Loc shadows darken the floor's light (as the static scene does), so they go in before the terrain.
  if (g.locs) {
    for (const l of taken) {
      const d = locDef(l.id);
      if (!d || d.castsShadow === false) continue;
      let amount = 0;
      if (l.shape === 10 || l.shape === 11) {
        const m = model(shown(l), l.shape, l.rotation);
        if (!m) continue;
        // A multiloc is another renderable in the client (a DynamicObject), like an animated loc.
        amount = locShadowAmount(d.anim !== -1 || d.mergeNormals || d.morph ? null : xzRadius(m));
      }
      const odd = (l.rotation & 1) === 1;
      addLocShadow(grid, l.plane, l.x - g.from.x, l.y - g.from.y, l.shape, l.rotation, odd ? d.sizeY : d.sizeX, odd ? d.sizeX : d.sizeY, amount);
    }
  }
  // An upper plane floored by ground decoration modelled under its tiles (a ship deck's planks, 10..16 units down,
  // over the sea a plane below): flattened, the lower floor would cover it, so the plane's ground stands `rise` (the
  // decoration's usual depth) over the floor and its locs and the scene's actors with it - the game stands them at
  // the tile's height over the planks. A plank raised alone buried the base of everything on the deck.
  const tops = new Map<number, number>();
  if (g.locs && !rf && g.from.plane > 0) {
    for (const l of taken) {
      if (l.shape !== GROUND_DECOR || l.plane !== g.from.plane) continue;
      const m = model(shown(l), l.shape, l.rotation);
      let top = Infinity;
      for (let v = 0; v < (m?.vertexCount ?? 0); v++) top = Math.min(top, m!.vy[v]!);
      if (top > 0 && top < Infinity) tops.set(top, (tops.get(top) ?? 0) + 1);
    }
  }
  const rise = [...tops].reduce((a, b) => (b[1] > a[1] || (b[1] === a[1] && b[0] < a[0]) ? b : a), [0, 0])[0];
  // A real place shows the planes under its own through its holes (the client draws every plane up to the
  // player's): each lower floor flattened a little under the one above it, so the upper one wins where both are.
  const drops: [number, number, number][] = [];
  for (let pl = g.locs ? 0 : g.from.plane; pl <= g.from.plane; pl++) {
    emitTerrain(grid, pl, defs, out, byId);
    drops.push([out.count, (g.from.plane - pl) * GROUND.planeDrop - (pl === g.from.plane ? rise : 0), pl * GROUND.planeBias]);
  }
  const floorEnd = out.count;
  // A scene place's loc on another plane (one under a deck, a mast top or palm crown over it, PLANE_SHOWN_BELOW)
  // stands at its own ground's height over `from`'s plane's ground (units, negative = up), read before the flattening.
  const lifts = new Map<LocPlacement, number>();
  if (g.locs && !rf && !g.planes) {
    const raw = (plane: number, x: number, z: number): number => {
      const tx = Math.floor(x / TILE_UNITS), tz = Math.floor(z / TILE_UNITS), fx = x / TILE_UNITS - tx, fz = z / TILE_UNITS - tz;
      const a = grid.corner(plane, tx, tz) * (1 - fx) + grid.corner(plane, tx + 1, tz) * fx;
      const b = grid.corner(plane, tx, tz + 1) * (1 - fx) + grid.corner(plane, tx + 1, tz + 1) * fx;
      return a * (1 - fz) + b * fz;
    };
    for (const l of taken) {
      if (l.plane === g.from.plane) continue;
      const d = locDef(l.id);
      const [cx, cz] = locCentre(l.x, l.y, l.shape, l.rotation, d?.sizeX ?? 1, d?.sizeY ?? 1, g.from.x, g.from.y);
      lifts.set(l, raw(l.plane, cx, cz) - raw(g.from.plane, cx, cz));
    }
  }
  const lifted = (l: LocPlacement, m: LitModel): LitModel => {
    const k = lifts.get(l);
    return k ? { ...m, vy: m.vy.map((y) => y + k) } : m;
  };
  // With relief the map's heights stay about the reference point's ground, none lower (the stage glass would hide
  // it: a pool's far floor and lower planes lie flat at the boss's feet); otherwise locs stand on the flat floor
  // (their own alpha faces join the stream: the rim decides the pass). The light was taken from the real slopes.
  if (rf) for (let i = 0; i < grid.heights.length; i++) grid.heights[i] = Math.min(grid.heights[i]!, ref);
  else grid.heights.fill(-rise);
  const see = new VertexWriter(1 << 8);
  // An object with an anim of its own is posed per frame by the renderer, not baked in its rest pose.
  const isLive = (l: { id: number; shape: number }): boolean =>
    !!g.locs && (l.shape === 10 || l.shape === 11 || l.shape === GROUND_DECOR) && (locDef(shown(l))?.anim ?? -1) >= 0;
  const hw0 = (g.w * TILE_UNITS) / 2, hh0 = (g.h * TILE_UNITS) / 2;
  const rim0 = Math.max(0, 1 - g.fade / (Math.min(g.w, g.h) / 2));
  const live: PatchLoc[] = taken.filter(isLive).flatMap((l) => {
    const d = locDef(l.id);
    const [cx, cz] = locCentre(l.x, l.y, l.shape, l.rotation, d?.sizeX ?? 1, d?.sizeY ?? 1, g.from.x, g.from.y);
    const alpha = Math.round(255 * smooth(rim0, 1, Math.hypot((cx - hw0) / hw0, (cz - hh0) / hh0)));
    const y = grid.heightAt(cx, cz, l.plane) - ref + (lifts.get(l) ?? 0);
    return alpha >= 250 ? [] : [{ id: shown(l), shape: l.shape, rotation: l.rotation, x: cx - hw0, y, z: cz - hh0, alpha }];
  });
  // A floor decoration of an upper plane other than `from`'s (that one has `rise`) modelled wholly under its tile's
  // height: flattened, the lower plane's floor would cover it, so it is raised to its tile's height.
  // With `sunk`, so is one under a tile whose floor the game does not draw (a magenta overlay), on any plane.
  const unfloored = (l: LocPlacement): boolean => {
    const x = l.x - g.from.x, y = l.y - g.from.y;
    if (!g.sunk || x < 0 || y < 0 || x >= g.w || y >= g.h) return false;
    const ov = grid.overlays[grid.tile(l.plane, x, y)]!;
    return ov > 0 && defs.overlay(ov - 1)?.rgb === 0xff00ff;
  };
  const sunkDecor = (l: LocPlacement, m: LitModel): LitModel => {
    const hole = l.shape === GROUND_DECOR && unfloored(l);
    if (!hole && (l.shape !== GROUND_DECOR || l.plane === 0 || lifts.has(l) || rf || (rise && l.plane === g.from.plane))) return m;
    let top = Infinity;
    for (let v = 0; v < m.vertexCount; v++) top = Math.min(top, m.vy[v]!);
    return top > 0 && top < Infinity ? { ...m, vy: m.vy.map((y) => y - top) } : m;
  };
  // The game's paint order: lower planes first, then the map's own order. Wall decoration (shapes 4..8) is one or
  // two shape-4 models pushed off what it hangs on.
  const drawn = taken.filter((l) => !isLive(l)).map((l, i) => [l, i] as const).sort((a, b) => a[0].plane - b[0].plane || a[1] - b[1]).flatMap(([l]) => {
    const d = locDef(l.id), id = shown(l);
    const [cx, cz] = locCentre(l.x, l.y, l.shape, l.rotation, d?.sizeX ?? 1, d?.sizeY ?? 1, g.from.x, g.from.y);
    const hang = l.shape >= 4 && l.shape <= 8 ? hangs.get(`${l.plane},${l.x},${l.y}`) : undefined;
    const parts = l.shape >= 4 && l.shape <= 8 ? wallDecorParts(l.shape, l.rotation, l.shape === 5 ? hang?.wall : hang?.object)
      : [{ rotation: l.rotation, dx: 0, dz: 0 }];
    return parts.flatMap((p) => {
      const at = model(id, l.shape >= 4 && l.shape <= 8 ? 4 : l.shape, p.rotation);
      if (!at) return [];
      const m = lifted(l, at);
      // A loc under `from`'s plane that does not rise over its floor is hidden by it.
      if (l.plane < g.from.plane && lifts.has(l)) {
        let top = Infinity;
        for (let v = 0; v < m.vertexCount; v++) top = Math.min(top, m.vy[v]!);
        if (top >= 0) return [];
      }
      let box: Box | null = null;
      if (l.shape === GROUND_DECOR || l.shape === 10 || l.shape === 11) {
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (let v = 0; v < m.vertexCount; v++) {
          x0 = Math.min(x0, m.vx[v]!); x1 = Math.max(x1, m.vx[v]!); z0 = Math.min(z0, m.vz[v]!); z1 = Math.max(z1, m.vz[v]!);
        }
        if (x0 <= x1) box = [cx + x0, cz + z0, cx + x1, cz + z1];
      }
      return [{ l, m, cx: cx + p.dx, cz: cz + p.dz, box }];
    });
  });
  const layers = paintLayers(drawn.map((e) => e.box));
  drawn.forEach(({ l, m, cx, cz }, i) => {
    emitStatic(sunkDecor(l, m), grid, l.plane, cx, cz, true, defs, out, see, GROUND.decorBias + GROUND.layerBias * layers[i]!, byId);
  });
  out.append(see);
  const n = out.count;
  const hw = (g.w * TILE_UNITS) / 2, hh = (g.h * TILE_UNITS) / 2;
  const p: GroundPatch = {
    count: n, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), bias: new Uint8Array(n), flags: new Uint8Array(n),
    col: new Int32Array(n), tex: new Int32Array(n), u: new Int16Array(n), v: new Int16Array(n), alpha: new Uint8Array(n),
    // What stands on a floor with relief stands on its slopes (the heights were clamped to the reference above).
    ...(rf ? {
      heightAt: (x: number, z: number): number =>
        (Math.abs(x) > hw || Math.abs(z) > hh ? 0 : Math.min(0, grid.heightAt(x + hw, z + hh, g.from.plane) - ref)),
    } : rise ? { heightAt: (x: number, z: number): number => (Math.abs(x) > hw || Math.abs(z) > hh ? 0 : -rise) } : {}),
    ...(live.length ? { live } : {}),
  };
  const r0 = Math.max(0, 1 - g.fade / (Math.min(g.w, g.h) / 2));
  for (let i = 0; i < n; i++) {
    const [x, y, z] = out.pos(i);
    const [t, u, v] = out.tex(i);
    const ex = x - hw, nz = z - hh;
    const r = Math.hypot(ex / hw, nz / hh);
    const k = 1 - GROUND.dim * smooth(0, 1, r);
    const abhsl = out.abhsl(i), c = abhsl & 0xffff, own = (abhsl >>> 24) & 255;
    p.x[i] = ex;
    p.y[i] = i < floorEnd ? drops.find(([end]) => i < end)![1] + (rf ? Math.min(0, y - ref) : 0) : y - ref;
    p.z[i] = nz;
    p.bias[i] = i < floorEnd ? drops.find(([end]) => i < end)![2] : Math.max(0, ((abhsl >>> 16) & 255) - OVER_FLOOR_BIAS);
    p.flags[i] = out.i16[i * WORDS * 2 + 11]!;
    p.tex[i] = t - 1;
    p.u[i] = u;
    p.v[i] = v;
    p.col[i] = t > 0 ? Math.max(2, Math.min(126, Math.round(c * k))) : (c & 0xff80) | Math.round((c & 127) * k);
    // The rim's see-through over the face's own (a decoration plane's alpha).
    const rim = 255 * smooth(r0, 1, r);
    p.alpha[i] = Math.round(255 - ((255 - own) * (255 - rim)) / 255);
  }
  return p;
}

/**
 * Write a patch into the frame's streams centred on local (cx, cz), turned by `orientation` (JAU11, the model
 * rule) and scaled by `scale`: faces with any see-through corner go to the alpha stream, invisible ones nowhere.
 */
export function emitGroundPatch(
  p: GroundPatch, cx: number, cz: number, orientation: number, scale: number, opaque: VertexWriter, alpha: VertexWriter,
  textureLayer: (id: number) => number, textureColor: (id: number) => number,
): void {
  const os = sin11(orientation) * scale, oc = cos11(orientation) * scale;
  for (let f = 0; f + 2 < p.count; f += 3) {
    const a0 = p.alpha[f]!, a1 = p.alpha[f + 1]!, a2 = p.alpha[f + 2]!;
    if (a0 >= 250 && a1 >= 250 && a2 >= 250) continue;
    const w = a0 || a1 || a2 ? alpha : opaque;
    const o = w.reserve(3);
    const F = w.f32, I = w.i32, H = w.i16;
    for (let k = 0; k < 3; k++) {
      const i = f + k, ok = o + k * WORDS;
      const x = p.x[i]!, z = p.z[i]!;
      F[ok] = cx + z * os + x * oc;
      F[ok + 1] = p.y[i]! * scale - GROUND.lift;
      F[ok + 2] = cz + z * oc - x * os;
      const tex = p.tex[i]!;
      const layer = tex >= 0 ? textureLayer(tex) : -1;
      const col = tex >= 0 && layer < 0 ? shade(textureColor(tex), p.col[i]!) : p.col[i]!;
      I[ok + 3] = packAbhsl(p.alpha[i]!, p.bias[i]!, col);
      const h = ok * 2 + 8;
      H[h] = layer + 1;
      H[h + 1] = layer >= 0 ? p.u[i]! : 0;
      H[h + 2] = layer >= 0 ? p.v[i]! : 0;
      H[h + 3] = p.flags[i]!;
    }
  }
}
