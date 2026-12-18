import { describe, expect, it } from 'vitest';
import { regionsUnder, type MapSquare } from '../shared';
import { buildGroundPatch, emitGroundPatch, GROUND, paintLayers } from './stageGround';
import { VertexWriter, WORDS } from './vertices';
import type { LitModel } from './lighting';

// One region of plain underlay 1 at plane 0 (world 3200..3263, 3200..3263), heights flat.
const N = 64 * 64 * 4;
const SQUARE: MapSquare = {
  regionId: 12850, baseX: 3200, baseY: 3200, heights: new Int32Array(N), underlays: new Uint16Array(N).fill(2), overlays: new Int16Array(N),
  overlayPaths: new Uint8Array(N), overlayRotations: new Uint8Array(N), settings: new Uint8Array(N), locs: [],
};
const DEFS = {
  underlay: () => ({ id: 1, rgb: 0, hue: 64, saturation: 128, lightness: 100, hueMultiplier: 1 }),
  overlay: () => undefined,
  texture: () => undefined,
};
const VIEW = { from: { x: 3210, y: 3210, plane: 0 }, w: 8, h: 6, fade: 2 };

describe('stage scene ground', () => {
  it('names the regions a patch reads', () => {
    expect(regionsUnder({ x: 3210, y: 3210 }, 8, 6)).toEqual([12850]);
    expect(regionsUnder({ x: 3260, y: 3210 }, 8, 6)).toEqual([12850, 13106]);
    // Wider than a region: the one in the middle too.
    expect(regionsUnder({ x: 3250, y: 3210 }, 90, 6)).toEqual([12850, 13106, 13362]);
  });

  it('needs its squares loaded, then builds the floor about its centre, see-through and darker toward the rim', () => {
    expect(buildGroundPatch(VIEW, () => undefined, DEFS)).toBeNull();
    const p = buildGroundPatch(VIEW, () => SQUARE, DEFS)!;
    expect(p.count).toBe(8 * 6 * 6);
    const xs = Array.from(p.x), zs = Array.from(p.z);
    expect([Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]).toEqual([-512, 512, -384, 384]);
    const near = (x: number, z: number): number => xs.findIndex((v, i) => v === x && zs[i] === z);
    const mid = near(0, 0), corner = near(-512, -384), edge = near(-512, 0);
    expect(p.alpha[mid]).toBe(0);
    expect(p.alpha[corner]).toBe(255);
    expect(p.alpha[edge]).toBe(255);
    expect(p.col[mid]! & 127).toBeGreaterThan(p.col[near(-384, 0)]! & 127);
    expect(Array.from(p.y).every((y) => y === 0)).toBe(true);
  });

  it('draws a real place\'s locs inside it (no roofs), less those the scene draws and those cut away', () => {
    // One opaque face per loc model, 2 units up.
    const tri = {
      vertexCount: 3, faceCount: 1, vx: new Int32Array([0, 10, 0]), vy: new Int32Array([-2, -2, -2]), vz: new Int32Array([0, 0, 10]),
      fa: new Int32Array([0]), fb: new Int32Array([1]), fc: new Int32Array([2]), color1: new Int32Array([100]), color2: new Int32Array([100]),
      color3: new Int32Array([-1]), alphas: null, priorities: null, bias: null, textures: null, uvs: null,
    } as unknown as LitModel;
    const loc = (id: number, x: number, y: number, shape: number) => ({ id, x, y, plane: 0, shape, rotation: 0 });
    const sq: MapSquare = { ...SQUARE, locs: [loc(1, 3212, 3212, 0), loc(2, 3213, 3213, 10), loc(3, 3213, 3214, 12), loc(4, 3230, 3230, 10), loc(5, 3212, 3211, 0)] };
    const view = { ...VIEW, locs: true };
    // The object (id 2) stands tall; a flat one would count as floor and stay in a cutaway.
    const tall = { ...tri, vy: new Int32Array([-100, -100, -100]), minY: -100 } as LitModel;
    const faces = (g: Parameters<typeof buildGroundPatch>[0]): number => buildGroundPatch(g, () => sq, DEFS, (id) => (id === 2 ? tall : tri), () => ({ sizeX: 1, sizeY: 1, anim: -1, mergeNormals: false }))!.count / 3;
    const floor = buildGroundPatch(VIEW, () => sq, DEFS)!.count / 3;
    // The wall, the object and the south wall; not the roof or the loc outside the patch.
    expect(faces(view)).toBe(floor + 3);
    expect(faces({ ...view, omit: [{ id: 2, x: 3213, y: 3213 }] })).toBe(floor + 2);
    // An object gives way to another id on its tile; a wall does not.
    expect(faces({ ...view, omit: [{ id: 99, x: 3213, y: 3213 }] })).toBe(floor + 2);
    expect(faces({ ...view, omit: [{ id: 99, x: 3212, y: 3212 }] })).toBe(floor + 3);
    // An object with an anim of its own is not baked flat: it is listed to be posed each frame (walls never are).
    const moving = buildGroundPatch(view, () => sq, DEFS, (id) => (id === 2 ? tall : tri), (id) => ({ sizeX: 1, sizeY: 1, anim: id === 2 || id === 1 ? 700 : -1, mergeNormals: false }))!;
    expect(moving.count / 3).toBe(floor + 2);
    expect(moving.live).toEqual([{ id: 2, shape: 10, rotation: 0, x: (3213.5 - 3214) * 128, y: 0, z: (3213.5 - 3213) * 128, alpha: 0 }]);
    // Seen from the south with the cut on row 3212: the wall on row 3211 goes.
    expect(faces({ ...view, cut: { x: 3212, y: 3212, view: 0 } })).toBe(floor + 2);
    // With objects too, from row 3214: the walls and the object south of it all go.
    expect(faces({ ...view, cut: { x: 3212, y: 3214, view: 0, objects: true } })).toBe(floor);
    // With `half` the object off to the side (its centre a tile across from the cut tile's) stays; walls still go.
    expect(faces({ ...view, cut: { x: 3212, y: 3214, view: 0, objects: true, half: 0.5 } })).toBe(floor + 1);
    expect(faces({ ...view, cut: { x: 3212, y: 3214, view: 0, objects: true, half: 1 } })).toBe(floor);
    // Under a bridge tile of the plane above (the players' floor there) the object stays in the cutaway.
    const settings = new Uint8Array(N);
    settings[1 * 4096 + 13 * 64 + 13] = 2;
    const bridged = { ...sq, settings };
    const under = buildGroundPatch({ ...view, cut: { x: 3212, y: 3214, view: 0, objects: true } }, () => bridged, DEFS, (id) => (id === 2 ? tall : tri), () => ({ sizeX: 1, sizeY: 1, anim: -1, mergeNormals: false }))!;
    expect(under.count / 3).toBe(buildGroundPatch(VIEW, () => bridged, DEFS)!.count / 3 + 1);
    // A low sheet wide for its height is floor (the Silk Chasm's 5 x 5 web sheets, 40 units up) and stays; the same
    // height on one tile is an object and goes.
    const sheet = { ...tri, vy: new Int32Array([-40, -40, -40]), minY: -40 } as LitModel;
    const cutWith = (size: number): number => buildGroundPatch({ ...view, cut: { x: 3212, y: 3214, view: 0, objects: true } }, () => sq, DEFS,
      (id) => (id === 2 ? sheet : tri), () => ({ sizeX: size, sizeY: size, anim: -1, mergeNormals: false }))!.count / 3;
    expect(cutWith(5)).toBe(floor + 1);
    expect(cutWith(1)).toBe(floor);
  });

  it('keeps the map\'s heights with relief, about the reference ground, nothing under it', () => {
    // A bank: the east half of the patch 100 units up, the west half 50 down.
    const heights = new Int32Array(N);
    for (let x = 0; x < 64; x++) for (let y = 0; y < 64; y++) heights[x * 64 + y] = x >= 14 ? -100 : x < 12 ? 50 : 0;
    const sq: MapSquare = { ...SQUARE, heights };
    const ys = (g: Parameters<typeof buildGroundPatch>[0]): number[] => Array.from(buildGroundPatch(g, () => sq, DEFS)!.y);
    expect(ys(VIEW).every((y) => y === 0)).toBe(true);
    const r = ys({ ...VIEW, relief: { x: 3213, y: 3213, plane: 0 } });
    expect(Math.min(...r)).toBe(-100);
    expect(Math.max(...r)).toBe(0);
    // What stands on it takes the floor's height under its own point, sloped across a tile; a flat patch has none.
    expect(buildGroundPatch(VIEW, () => sq, DEFS)!.heightAt).toBeUndefined();
    const at = buildGroundPatch({ ...VIEW, relief: { x: 3213, y: 3213, plane: 0 } }, () => sq, DEFS)!.heightAt!;
    expect(at(200, 0)).toBe(-100);
    expect(at(-300, 0)).toBe(0);
    expect(at(-64, 0)).toBeCloseTo(-50, 5);
    expect(at(5000, 0)).toBe(0);
  });

  it('leaves out locs of a plane far under the reference ground, keeps a floor one storey down', () => {
    // The Nightmare's dream room: plane 1 up at -1240, plane 0 a swamp at 0 (its grass poked through the floor once the
    // relief clamp stood it flush at the boss's feet); in the Wardens' room the lower plane's floor is a storey down.
    const tri = {
      vertexCount: 3, faceCount: 1, vx: new Int32Array([0, 10, 0]), vy: new Int32Array([-2, -2, -2]), vz: new Int32Array([0, 0, 10]),
      fa: new Int32Array([0]), fb: new Int32Array([1]), fc: new Int32Array([2]), color1: new Int32Array([100]), color2: new Int32Array([100]),
      color3: new Int32Array([-1]), alphas: null, priorities: null, bias: null, textures: null, uvs: null,
    } as unknown as LitModel;
    const heights = new Int32Array(N);
    const at = (plane: number, x: number, y: number): number => (plane << 12) | (x << 6) | y;
    for (let x = 0; x < 64; x++) for (let y = 0; y < 64; y++) {
      heights[at(1, x, y)] = -1240;
      heights[at(0, x, y)] = x < 14 ? 0 : -1100;
    }
    const loc = (x: number, plane: number) => ({ id: 1, x, y: 3213, plane, shape: 10, rotation: 0 });
    const sq: MapSquare = { ...SQUARE, heights, locs: [loc(3211, 0), loc(3215, 0), loc(3213, 1)] };
    const faces = (g: Parameters<typeof buildGroundPatch>[0]): number =>
      buildGroundPatch(g, () => sq, DEFS, () => tri, () => ({ sizeX: 1, sizeY: 1, anim: -1, mergeNormals: false }))!.count / 3;
    const view = { ...VIEW, from: { x: 3210, y: 3210, plane: 1 }, locs: true, planes: [0, 1] };
    const open = faces(view);
    const relief = faces({ ...view, relief: { x: 3213, y: 3213, plane: 1 } });
    // x 3211 is plane 0 at 0 (1240 under): out; x 3215 is 140 under: stays; the plane 1 loc stays.
    expect(open - relief).toBe(1);
  });

  it('draws a scene place\'s other planes at their own height, a multiloc\'s default form and offset wall decoration', () => {
    const tri = {
      vertexCount: 3, faceCount: 1, vx: new Int32Array([0, 10, 0]), vy: new Int32Array([-2, -2, -2]), vz: new Int32Array([0, 0, 10]),
      fa: new Int32Array([0]), fb: new Int32Array([1]), fc: new Int32Array([2]), color1: new Int32Array([100]), color2: new Int32Array([100]),
      color3: new Int32Array([-1]), alphas: null, priorities: null, bias: null, textures: null, uvs: null,
    } as unknown as LitModel;
    const tall = { ...tri, vy: new Int32Array([-300, -300, -300]) } as LitModel;
    // A storey a plane: plane 0 at 0, plane 1 at -240 (the place's), plane 2 at -480.
    const at = (plane: number, x: number, y: number): number => (plane << 12) | ((x - 3200) << 6) | (y - 3200);
    const heights = new Int32Array(N), settings = new Uint8Array(N);
    for (let p = 0; p < 4; p++) for (let i = 0; i < 4096; i++) heights[(p << 12) | i] = -240 * p;
    // The tile of the mast top shows from below (settings bit 8); the one beside it does not.
    settings[at(2, 3214, 3213)] = 8;
    const loc = (id: number, x: number, y: number, plane: number, shape = 10) => ({ id, x, y, plane, shape, rotation: 0 });
    const locs = [
      loc(1, 3212, 3213, 0), // a hull side 300 tall under the deck: rises 60 over it
      loc(2, 3213, 3213, 0), // a low thing under the deck: hidden
      loc(3, 3214, 3213, 2), // the mast top
      loc(3, 3215, 3213, 2), // an upper floor's loc (roofs hidden): not drawn
      loc(7, 3212, 3212, 1), // a multiloc whose first form is 8
      loc(9, 3213, 3212, 1, 5), // a banner on a west wall
    ];
    const sq: MapSquare = { ...SQUARE, heights, settings, locs };
    const model = (id: number, shape: number): LitModel | null => (id === 7 ? null : id === 9 ? (shape === 4 ? tri : null) : id === 1 ? tall : tri);
    const def = (id: number) => ({ sizeX: 1, sizeY: 1, anim: -1, mergeNormals: false, ...(id === 7 ? { morph: { varbit: 5, varp: -1, ids: [8, -1] } } : {}) });
    const view = { ...VIEW, from: { x: 3210, y: 3210, plane: 1 }, locs: true };
    const floor = buildGroundPatch(view, () => ({ ...sq, locs: [] }), DEFS)!.count;
    const p = buildGroundPatch(view, () => sq, DEFS, model, def)!;
    expect((p.count - floor) / 3).toBe(4);
    const ys = Array.from(p.y.slice(floor));
    // The hull side 240 down and 300 tall; the mast top a storey up.
    expect(ys).toContain(-60);
    expect(ys).toContain(-242);
    // The banner 17 units east of its tile's centre: x 3213.5 * 128 + 17 about the patch centre (3214, 3213).
    const xs = Array.from(p.x.slice(floor)), zs = Array.from(p.z.slice(floor));
    expect(xs.some((x, i) => x === -64 + 17 && zs[i] === -64)).toBe(true);
    // A scene loc on the mast's tile stands in for the place plane's object there, not for the mast top a plane up.
    expect(buildGroundPatch({ ...view, omit: [{ id: 50, x: 3214, y: 3213 }] }, () => sq, DEFS, model, def)!.count).toBe(p.count);
    // An explicit plane list (an arena) keeps to it.
    expect(buildGroundPatch({ ...view, planes: [1] }, () => sq, DEFS, model, def)!.count - floor).toBe(2 * 3);
  });

  it('stands a deck plane, its locs and what the scene stands on it over its sunk planks, as the game does', () => {
    // A ship deck on plane 1: planks modelled 10..16 under the tile, a cannon at the tile's height with its base 15
    // under it, the sea on plane 0. Raised alone, the planks' tops buried the cannon's base 15 units deep.
    const model = (y0: number, y1: number): LitModel => ({
      vertexCount: 3, faceCount: 1, vx: new Int32Array([-64, 64, -64]), vy: new Int32Array([y0, y1, y1]), vz: new Int32Array([-64, -64, 64]),
      fa: new Int32Array([0]), fb: new Int32Array([1]), fc: new Int32Array([2]), color1: new Int32Array([100]), color2: new Int32Array([100]),
      color3: new Int32Array([-1]), alphas: null, priorities: null, bias: null, textures: null, uvs: null,
    }) as unknown as LitModel;
    const plank = model(10, 16), cannon = model(-150, 15);
    const sq: MapSquare = { ...SQUARE, locs: [{ id: 1, x: 3213, y: 3213, plane: 1, shape: 22, rotation: 0 }, { id: 2, x: 3214, y: 3213, plane: 1, shape: 10, rotation: 0 }] };
    const view = { ...VIEW, from: { x: 3210, y: 3210, plane: 1 }, locs: true };
    const p = buildGroundPatch(view, () => sq, DEFS, (id) => (id === 1 ? plank : cannon), () => ({ sizeX: 1, sizeY: 1, anim: -1, mergeNormals: false }))!;
    const locY = Array.from(p.y.slice(p.count - 6));
    // The plank's top at the floor, the cannon 10 up with its base 5 into the planks as in the game.
    expect(Math.min(...locY.slice(0, 3))).toBe(0);
    expect(Math.max(...locY.slice(3))).toBe(5);
    // Actors and scene locs stand at the deck's tile height too; off the patch nothing changes.
    expect(p.heightAt!(0, 0)).toBe(-10);
    expect(p.heightAt!(5000, 0)).toBe(0);
    // The sea (plane 0) under the planks, the deck plane's own floor 10 up with its locs.
    const floorY = new Set(Array.from(p.y.slice(0, p.count - 6)));
    expect([...floorY].sort((a, b) => a - b)).toEqual([-10, GROUND.planeDrop]);
    // A place with no sunk floor keeps the flat stage.
    expect(buildGroundPatch(view, () => ({ ...sq, locs: [] }), DEFS)!.heightAt).toBeUndefined();
  });

  it('with sunk, raises floor decoration modelled under a tile the game draws no floor on (a magenta overlay) to it', () => {
    // The Inferno's lava: a shape-22 slab 148 under its tile, the tile's overlay magenta (drawn by nothing).
    const slab = {
      vertexCount: 3, faceCount: 1, vx: new Int32Array([-64, 64, -64]), vy: new Int32Array([148, 148, 148]), vz: new Int32Array([-64, -64, 64]),
      fa: new Int32Array([0]), fb: new Int32Array([1]), fc: new Int32Array([2]), color1: new Int32Array([5056]), color2: new Int32Array([5056]),
      color3: new Int32Array([-1]), alphas: null, priorities: null, bias: null, textures: null, uvs: null,
    } as unknown as LitModel;
    const overlays = new Int16Array(N);
    overlays[(3213 - 3200) << 6 | (3213 - 3200)] = 1;
    const sq: MapSquare = { ...SQUARE, overlays, locs: [{ id: 1, x: 3213, y: 3213, plane: 0, shape: 22, rotation: 0 }] };
    const slabY = (rgb: number, sunk = true): number[] => {
      const view = { ...VIEW, locs: true, sunk };
      const defs = { ...DEFS, overlay: () => ({ id: 0, rgb, texture: -1, hideUnderlay: true, secondaryRgb: -1 }) } as unknown as typeof DEFS;
      const p = buildGroundPatch(view, () => sq, defs, () => slab, () => ({ sizeX: 1, sizeY: 1, anim: -1, mergeNormals: false }))!;
      return Array.from(p.y.slice(p.count - 3));
    };
    expect(slabY(0xff00ff)).toEqual([0, 0, 0]);
    // Under a floor the game draws it stays where it is.
    expect(slabY(0x804020)).toEqual([148, 148, 148]);
    // Only for a view that asks (other arenas keep their holes as they were).
    expect(slabY(0xff00ff, false)).toEqual([148, 148, 148]);
  });

  it('gives overlapping flat locs their own layer and each floor plane its own bias, so no two coplanar faces tie', () => {
    expect(paintLayers([[0, 0, 128, 128], [0, 0, 128, 128], [128, 0, 256, 128], null, [64, 64, 192, 192]])).toEqual([0, 1, 0, 0, 2]);
    // Three decals on one tile (the flat ones sit at the same height once the planes are flattened).
    const flat = (c: number) => ({
      vertexCount: 3, faceCount: 1, vx: new Int32Array([-64, 64, -64]), vy: new Int32Array([-1, -1, -1]), vz: new Int32Array([-64, -64, 64]),
      fa: new Int32Array([0]), fb: new Int32Array([1]), fc: new Int32Array([2]), color1: new Int32Array([c]), color2: new Int32Array([c]),
      color3: new Int32Array([-1]), alphas: null, priorities: null, bias: null, textures: null, uvs: null,
    }) as unknown as LitModel;
    const loc = (id: number, plane: number) => ({ id, x: 3213, y: 3213, plane, shape: 22, rotation: 0 });
    const sq: MapSquare = { ...SQUARE, locs: [loc(1, 0), loc(2, 0), loc(3, 1)] };
    const p = buildGroundPatch({ ...VIEW, from: { ...VIEW.from, plane: 1 }, locs: true, planes: [0, 1] }, () => sq, DEFS, (id) => flat(100 + id), () => ({ sizeX: 1, sizeY: 1, anim: -1, mergeNormals: false }))!;
    const floorEnd = p.count - 9;
    // The two floors (plane 0 under plane 1) differ in bias; the three decals do too.
    expect(new Set(Array.from(p.bias.slice(0, floorEnd))).size).toBe(2);
    const decals = Array.from(p.bias.slice(floorEnd));
    expect(new Set([decals[0], decals[3], decals[6]]).size).toBe(3);
    // Every drawn flat face lies at a distinct (x, z, height, bias): none ties another.
    const seen = new Set<string>();
    for (let f = 0; f < p.count; f += 3) {
      if (p.alpha[f]! >= 250) continue;
      const k = [p.x[f], p.z[f], p.y[f], p.bias[f]].join();
      if (f >= floorEnd) expect(seen.has(k)).toBe(false);
      seen.add(k);
    }
  });

  it('draws flat over the stage glass, turned and scaled, faces with a see-through corner in the alpha stream', () => {
    const p = buildGroundPatch(VIEW, () => SQUARE, DEFS)!;
    const op = new VertexWriter(), al = new VertexWriter();
    emitGroundPatch(p, 1000, 2000, 512, 2, op, al, () => -1, () => 0);
    expect(op.count % 3).toBe(0);
    expect(al.count % 3).toBe(0);
    expect(op.count + al.count).toBeLessThan(p.count);
    for (let i = 0; i < op.count; i++) expect(op.f32[i * WORDS + 1]).toBe(-GROUND.lift);
    // A quarter turn west: the patch's east runs south (the model rule), twice the size.
    const xs: number[] = [], zs: number[] = [];
    for (const w of [op, al]) {
      for (let i = 0; i < w.count; i++) {
        xs.push(w.f32[i * WORDS]!);
        zs.push(w.f32[i * WORDS + 2]!);
      }
    }
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(8 * 128 * 2, -1);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(6 * 128 * 2, -1);
  });
});
