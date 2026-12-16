import { describe, expect, it } from 'vitest';
import type { MapSquare, OverlayDef, UnderlayDef } from '../shared';
import {
  addLocShadow, blendUnderlays, buildGrid, cornerLight, emitTerrain, locShadowAmount, overlayHsl, packFullHsl,
  packTileHsl, rayTile, tileShape, type TerrainDefs, type TileShape,
} from './terrain';
import { VertexWriter } from './vertices';

function square(fill: (x: number, y: number) => { h?: number; u?: number; o?: number; path?: number }): MapSquare {
  const n = 4 * 4096;
  const sq = {
    regionId: (37 << 8) | 79, baseX: 37 * 64, baseY: 79 * 64,
    heights: new Int32Array(n), underlays: new Uint16Array(n), overlays: new Int16Array(n),
    overlayPaths: new Uint8Array(n), overlayRotations: new Uint8Array(n), settings: new Uint8Array(n), locs: [],
  };
  for (let x = 0; x < 64; x++) {
    for (let y = 0; y < 64; y++) {
      const t = fill(x, y);
      const i = (x << 6) | y;
      sq.heights[i] = t.h ?? 0;
      sq.underlays[i] = t.u ?? 0;
      sq.overlays[i] = t.o ?? 0;
      sq.overlayPaths[i] = t.path ?? 0;
    }
  }
  return sq;
}

const underlay = (id: number, hue: number, sat: number, light: number, mul: number): UnderlayDef => ({
  id, rgb: 0, hue, saturation: sat, lightness: light, hueMultiplier: mul,
});
const defs = (u: UnderlayDef[], o: OverlayDef[] = []): TerrainDefs => ({
  underlay: (id) => u.find((d) => d.id === id),
  overlay: (id) => o.find((d) => d.id === id),
  texture: () => undefined,
});

describe('SceneGrid', () => {
  it('interpolates heights bilinearly inside a tile (Perspective.getTileHeight)', () => {
    const g = buildGrid([square((x) => ({ h: -x * 100 }))], 37 * 64, 79 * 64);
    expect(g.heightAt(64, 64, 0)).toBe(-50);
    expect(g.heightAt(128 * 10 + 32, 500, 0)).toBe(-1025);
  });

  it('picks against the heights of the given plane (plane-1 arenas)', () => {
    const sq = square(() => ({}));
    for (let i = 0; i < 4096; i++) sq.heights[4096 + i] = -1000;
    const g = buildGrid([sq], 37 * 64, 79 * 64);
    const eye = [64, -2000, 64] as const, dir = [0, 1, 1] as const;
    expect(rayTile(g, eye, dir, 0, 50)).toEqual({ x: 37 * 64, y: 79 * 64 + 16, plane: 0 });
    expect(rayTile(g, eye, dir, 1, 50)).toEqual({ x: 37 * 64, y: 79 * 64 + 8, plane: 1 });
  });
});

describe('underlay blend (MapImageDumper)', () => {
  it('a uniform field keeps its colour; packs full HSL into 6/3/7 bits', () => {
    const g = buildGrid([square(() => ({ u: 1 }))], 37 * 64, 79 * 64);
    const b = blendUnderlays(g, 0, defs([underlay(0, 40, 128, 100, 80)]));
    // hue term 40 * 256 / 80 = 128
    expect(b[10 * 64 + 10]).toBe(packFullHsl(128, 128, 100));
    expect(packFullHsl(255, 255, 255)).toBe(0xffff);
  });

  it('averages over the 11x11 box at a boundary', () => {
    const g = buildGrid([square((x) => ({ u: x < 32 ? 1 : 2 }))], 37 * 64, 79 * 64);
    const b = blendUnderlays(g, 0, defs([underlay(0, 0, 0, 0, 1), underlay(1, 0, 0, 220, 1)]));
    // tile 32: columns 27..37, 5 of 11 dark, 6 of 11 light -> 220 * 6 / 11 = 120
    expect(b[32 * 64 + 20]! & 127).toBe(60);
  });
});

describe('tile shapes (the client\'s tile triangles)', () => {
  // Signed area of a triangle over (fraction east, fraction north).
  const area = (s: TileShape, [, a, b, c]: readonly [boolean, number, number, number]): number => {
    const [ax, az] = s.points[a]!, [bx, bz] = s.points[b]!, [cx, cz] = s.points[c]!;
    return ((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) / 2;
  };

  it('every shape and turn covers the tile once, all triangles wound alike', () => {
    for (let shape = 0; shape <= 12; shape++) {
      for (let r = 0; r < 4; r++) {
        const s = tileShape(shape, r);
        const areas = s.faces.map((f) => area(s, f));
        expect(areas.every((a) => a > 0)).toBe(true);
        expect(areas.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
      }
    }
  });

  it('a coast tile is cut on its diagonal, not in steps, and turns with its rotation', () => {
    // Path 1 (shape 2): overlay sw, se, nw; underlay se, ne, nw. Each a half on the se-nw diagonal.
    const s = tileShape(2, 0);
    const corners = (f: readonly [boolean, number, number, number]): string =>
      f.slice(1).map((i) => s.points[i as number]!.slice(0, 2).join(',')).sort().join(' ');
    expect(s.faces.map((f) => [f[0], corners(f), area(s, f)])).toEqual([
      [false, '0,1 1,0 1,1', 0.5],
      [true, '0,0 0,1 1,0', 0.5],
    ]);
    // A quarter turn moves the overlay half from the sw corner to the nw corner.
    const t = tileShape(2, 1), o = t.faces.find((f) => f[0])!;
    expect(o.slice(1).map((i) => t.points[i as number]!.slice(0, 2).join(',')).sort()).toEqual(['0,0', '0,1', '1,1']);
  });

  it('shares overlay and underlay over the tile by the shape', () => {
    const overShare = (shape: number): number => {
      const s = tileShape(shape, 0);
      return s.faces.filter((f) => f[0]).reduce((a, f) => a + area(s, f), 0);
    };
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(overShare)).toEqual([0, 1, 0.5, 0.25, 0.25, 0.75, 0.75, 0.5]);
  });
});

describe('emitTerrain', () => {
  it('draws two triangles per whole tile and the shape\'s triangles for a split one', () => {
    const g = buildGrid([square((x, y) => (x === 0 && y === 0 ? { u: 1, o: 1, path: 1 } : x < 2 && y < 1 ? { u: 1 } : {}))], 37 * 64, 79 * 64);
    const ov: OverlayDef = {
      id: 0, rgb: 0x123456, texture: -1, hideUnderlay: true, secondaryRgb: -1, hue: 10, saturation: 20, lightness: 30,
      otherHue: 0, otherSaturation: 0, otherLightness: 0,
    };
    const w = new VertexWriter();
    const tris = emitTerrain(g, 0, defs([underlay(0, 0, 0, 100, 1)], [ov]), w);
    expect(tris).toBe(2 + 2);
    expect(w.count).toBe(tris * 3);
  });

  it('gives an edge middle the mean of its corners\' height and colour', () => {
    // Path 3 (shape 4) uses the north edge middle; corner heights rise east.
    const g = buildGrid([square((x) => ({ u: 1, o: 1, path: 3, h: -x * 64 }))], 37 * 64, 79 * 64);
    const ov: OverlayDef = {
      id: 0, rgb: 0x123456, texture: -1, hideUnderlay: true, secondaryRgb: -1, hue: 10, saturation: 20, lightness: 30,
      otherHue: 0, otherSaturation: 0, otherLightness: 0,
    };
    const w = new VertexWriter();
    emitTerrain(g, 0, defs([underlay(0, 0, 0, 100, 1)], [ov]), w);
    const tile = (i: number): boolean => w.pos(i)[0] >= 10 * 128 && w.pos(i)[0] <= 11 * 128 && w.pos(i)[2] >= 10 * 128 && w.pos(i)[2] <= 11 * 128;
    const mids = [...Array(w.count).keys()].filter((i) => tile(i) && w.pos(i)[0] === 10 * 128 + 64 && w.pos(i)[2] === 11 * 128);
    expect(mids.length).toBeGreaterThan(0);
    for (const i of mids) expect(w.pos(i)[1]).toBe((-10 * 64 + -11 * 64) >> 1);
  });

  it('a textured overlay draws its texture layer with SceneUploader tile UVs and a light level', () => {
    const g = buildGrid([square((x, y) => (x === 3 && y === 4 ? { u: 1, o: 1 } : {}))], 37 * 64, 79 * 64);
    const lava: OverlayDef = {
      id: 0, rgb: 0, texture: 31, hideUnderlay: true, secondaryRgb: -1, hue: 0, saturation: 0, lightness: 0,
      otherHue: 0, otherSaturation: 0, otherLightness: 0,
    };
    const w = new VertexWriter();
    expect(emitTerrain(g, 0, defs([underlay(0, 0, 0, 100, 1)], [lava]), w, (id) => (id === 31 ? 6 : -1))).toBe(2);
    // First vertex is the ne corner: u = v = 256 (fraction east / north); then nw (0, 256).
    expect(w.pos(0)).toEqual([4 * 128, 0, 5 * 128]);
    expect(w.tex(0)).toEqual([7, 256, 256]);
    expect(w.tex(1)).toEqual([7, 0, 256]);
    expect(w.tex(3)).toEqual([7, 0, 0]);
    const light = w.abhsl(0) & 0xffff;
    expect(light).toBeGreaterThanOrEqual(2);
    expect(light).toBeLessThanOrEqual(126);
    // Not uploaded yet: falls back to an untextured quad.
    const w2 = new VertexWriter();
    emitTerrain(g, 0, defs([underlay(0, 0, 0, 100, 1)], [lava]), w2, () => -1);
    expect(w2.tex(0)[0]).toBe(0);
  });
});

describe('client tile light', () => {
  it('flat ground is 84 and a slope rising east is lit brighter (L = -50, -10, -50)', () => {
    const flat = buildGrid([square(() => ({}))], 37 * 64, 79 * 64);
    expect(cornerLight(flat, 0, 10, 10)).toBe(84);
    // h[x+1] - h[x-1] = -256: len 362, nx -181, ny 181 -> (9050 - 1810) / 213 + 96 = 129
    const slope = buildGrid([square((x) => ({ h: -x * 128 }))], 37 * 64, 79 * 64);
    expect(cornerLight(slope, 0, 10, 10)).toBe(129);
  });

  it('loc shadows: wall corners 50, a 2x2 loc over 3x3 corners, shade = own / 2 + west, south / 4 + east, north / 8', () => {
    const g = buildGrid([square(() => ({}))], 37 * 64, 79 * 64);
    addLocShadow(g, 0, 10, 10, 0, 0, 1, 1, 0);
    expect(g.shadow(0, 10, 10)).toBe(50);
    expect(g.shadow(0, 10, 11)).toBe(50);
    expect(g.shadow(0, 11, 10)).toBe(0);
    expect(cornerLight(g, 0, 10, 10)).toBe(84 - 25 - 6);
    expect(cornerLight(g, 0, 11, 10)).toBe(84 - 12);
    addLocShadow(g, 0, 20, 20, 10, 1, 2, 2, locShadowAmount(130));
    for (let i = 0; i <= 2; i++) for (let j = 0; j <= 2; j++) expect(g.shadow(0, 20 + i, 20 + j)).toBe(30);
    expect(g.shadow(0, 23, 20)).toBe(0);
    expect(locShadowAmount(100)).toBe(25);
    expect(locShadowAmount(null)).toBe(15);
  });

  it('packs tile HSL with the saturation halved at high lightness', () => {
    expect(packTileHsl(128, 128, 100)).toBe(packFullHsl(128, 128, 100));
    expect(packTileHsl(0, 255, 200)).toBe(((63 >> 5) << 7) + 100);
    expect(packTileHsl(0, 255, 250)).toBe(((15 >> 5) << 7) + 125);
    // Verzik's carpet overlay (hue -30): hue -7 wraps to 57 within 16 bits, never a negative "hidden" colour.
    expect(packTileHsl(-30, 137, 52)).toBe((57 << 10) + (4 << 7) + 26);
  });

  it('blends hue weighted by the multiplier: sum(hue) * 256 / sum(multiplier)', () => {
    const g = buildGrid([square((x) => ({ u: x < 32 ? 1 : 2 }))], 37 * 64, 79 * 64);
    // tile 32: 5 columns of (hue 10, mul 10), 6 of (hue 60, mul 300) -> (50 + 360) * 256 / (50 + 1800) = 56
    // (a plain mean of hue * 256 / mul would be 144)
    const b = blendUnderlays(g, 0, defs([underlay(0, 10, 0, 50, 10), underlay(1, 60, 0, 50, 300)]));
    expect((b[32 * 64 + 20]! >> 10) & 63).toBe(56 >> 2);
  });
});

describe('overlayHsl', () => {
  it('uses the primary colour in 3D, not the minimap secondary', () => {
    const ov: OverlayDef = {
      id: 0, rgb: 0x123456, texture: -1, hideUnderlay: true, secondaryRgb: 0x654321, hue: 40, saturation: 64, lightness: 100,
      otherHue: 200, otherSaturation: 200, otherLightness: 200,
    };
    expect(overlayHsl(ov, defs([]))).toBe(packFullHsl(40, 64, 100));
    expect(overlayHsl({ ...ov, rgb: 0xff00ff }, defs([]))).toBe(-1);
  });
});
