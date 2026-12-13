// Real-place scenes (docs/embed.md "Scenery": ground.place): parsing, the asset list, and the scene laid on the
// map's grid so every actor and loc stands on its own map tile whichever way the slot faces.

import { describe, expect, it } from 'vitest';
import { createScenePlayer, parseScene, placeAt, placeOrientation, sceneManifest, type SceneAnchor, type SceneDefs, type StageScene } from './stageScene';

const DEFS: SceneDefs = {
  obj: () => undefined,
  npc: (id) => (id === 1520 ? { size: 1, standSeq: -1, name: 'Fishing spot' } : undefined),
  loc: (id) => (id === 114 ? { sizeX: 1, sizeY: 2 } : id === 10829 ? { sizeX: 2, sizeY: 2 } : undefined),
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
};

const anchor = (orientation: number, size = 3): SceneAnchor => ({ tile: { x: 100, y: 100, plane: 0 }, size, orientation, key: 'n4', attackSeq: -1, scale: 2 });

// Lumbridge Castle's kitchen: the player west of the range (a 1x2 loc turned twice), seen from `view`.
const kitchen = (view: number): StageScene => {
  const me: [number, number] = [3211, 3215];
  return {
    loop: 12,
    actors: [{ id: 'me', player: [], at: [0, 0], beside: 'range' }, { id: 'spot', npc: 1520, at: placeAt(me, view, [3209, 3214]) }],
    locs: [{ id: 'range', loc: 114, at: placeAt(me, view, [3212, 3215]), rotation: 2 }],
    ground: { from: [3205, 3209, 0], size: [13, 13], place: me, view, open: true },
  };
};

describe('stage scene real places', () => {
  it('parses place, view and open, and refuses them on a fixed scene or alone', () => {
    expect('scene' in parseScene(kitchen(1))).toBe(true);
    const bad = (g: Record<string, unknown>, extra: Record<string, unknown> = {}) => {
      const r = parseScene({ loop: 4, ground: { from: [3205, 3209, 0], size: [13, 13], ...g }, ...extra });
      return 'error' in r ? r.error : '';
    };
    expect(bad({ place: [3211] })).toMatch(/place/);
    expect(bad({ place: [3211, 3215] }, { fixed: true })).toMatch(/fixed/);
    expect(bad({ view: 1 })).toMatch(/view/);
    expect(bad({ place: [3211, 3215], view: 4 })).toMatch(/view/);
    expect(bad({ open: true })).toMatch(/open/);
  });

  it('loads the place as a whole rectangle of the map, locs and all', () => {
    const m = sceneManifest(kitchen(0), []);
    expect(m.places).toEqual([{ from: { x: 3205, y: 3209, plane: 0 }, w: 13, h: 13 }]);
    expect(m.floors).toBeUndefined();
  });

  it('turns the scene to the nearest cardinal way', () => {
    expect([0, 255, 256, 700, 1100, 1300, 1800, 2047].map(placeOrientation)).toEqual([0, 0, 512, 512, 1024, 1536, 0, 0]);
  });

  it('keeps every prop on its own map tile for every slot facing and view', () => {
    for (const o of [0, 300, 512, 900, 1024, 1536, 1900]) {
      for (const view of [0, 1, 2, 3]) {
        const f = createScenePlayer(kitchen(view), anchor(o), DEFS, 0).frame(0);
        const g = f.ground!;
        expect(g.locs).toBe(true);
        expect(g.scale).toBe(1);
        // The map turned to the world: c / s of the patch's own orientation, about the patch centre.
        const q = g.orientation >> 9, c = [1, 0, -1, 0][q]!, s = [0, 1, 0, -1][q]!;
        const world = (mx: number, my: number): [number, number] => {
          const dx = mx + 0.5 - (3205 + 6.5), dy = my + 0.5 - (3209 + 6.5);
          return [g.x + dy * s + dx * c, g.y + dy * c - dx * s];
        };
        const at = (key: string): [number, number] => {
          const a = f.actors.find((v) => v.key === key)!;
          return [a.tile.x + 0.5, a.tile.y + 0.5];
        };
        // The player stands on the map tile west of the range, the fishing spot on its own tile.
        expect(at('p100000')).toEqual(world(3211, 3215));
        expect(at('n100000')).toEqual(world(3209, 3214));
        // He faces the range's middle, its 1x2 footprint east of him on the map (JAU11: facing vector (-sin, -cos)).
        const [ax, ay] = world(3212, 3215), [bx, by] = world(3212, 3216), [px, py] = world(3211, 3215);
        const ex = (ax + bx) / 2, ey = (ay + by) / 2;
        expect(f.actors.find((v) => v.key === 'p100000')!.orientation).toBe(Math.round((Math.atan2(-(ex - px), -(ey - py)) * 1024) / Math.PI) & 2047);
        // The range's footprint covers its two map tiles, and the map's own copy is left out of the patch.
        const r = f.locs[0]!, odd = (r.rotation & 1) === 1, w = odd ? 2 : 1, h = odd ? 1 : 2;
        const tiles = new Set<string>();
        for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) tiles.add(`${r.tile.x + i},${r.tile.y + j}`);
        for (const [mx, my] of [[3212, 3215], [3212, 3216]] as const) {
          const [x, y] = world(mx, my);
          expect(tiles.has(`${Math.floor(x)},${Math.floor(y)}`), `${o} ${view} ${mx},${my}`).toBe(true);
        }
        expect(r.rotation).toBe((2 + q) & 3);
        expect(g.omit).toEqual([{ id: 114, x: 3212, y: 3216 }]);
        expect(g.cut).toEqual({ x: 3211, y: 3215, view });
      }
    }
  });

  it('walks an npc bigger than a tile onto the footprint its map SW tile names', () => {
    const defs: SceneDefs = { ...DEFS, npc: (id) => (id === 2 ? { size: 2, standSeq: -1, name: 'Big' } : undefined) };
    const me: [number, number] = [3211, 3215];
    for (const o of [0, 512, 1024, 1536]) {
      for (const view of [0, 1, 2, 3]) {
        const scene: StageScene = {
          loop: 12,
          actors: [{ id: 'big', npc: 2, at: placeAt(me, view, [3213, 3214]) }],
          steps: [{ at: 1, actor: 'big', move: { to: placeAt(me, view, [3212, 3214]), click: false } }],
          ground: { from: [3205, 3209, 0], size: [13, 13], place: me, view },
        };
        const p = createScenePlayer(scene, anchor(o), defs, 0);
        const g = p.frame(0).ground!;
        const q = g.orientation >> 9, c = [1, 0, -1, 0][q]!, s = [0, 1, 0, -1][q]!;
        // World SW tile of the 2x2 footprint whose map SW tile is (mx, my).
        const foot = (mx: number, my: number): [number, number] => {
          let x = Infinity, y = Infinity;
          for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
            const dx = mx + i + 0.5 - (3205 + 6.5), dy = my + j + 0.5 - (3209 + 6.5);
            x = Math.min(x, Math.floor(g.x + dy * s + dx * c));
            y = Math.min(y, Math.floor(g.y + dy * c - dx * s));
          }
          return [x, y];
        };
        const tile = (t: number): [number, number] => {
          const a = p.frame(t).actors.find((v) => v.key === 'n100000')!;
          return [a.tile.x, a.tile.y];
        };
        expect(tile(0), `${o} ${view}`).toEqual(foot(3213, 3214));
        expect(tile(4), `${o} ${view}`).toEqual(foot(3212, 3214));
      }
    }
  });

  it('turns the map so the viewer looks from the asked side', () => {
    // A slot facing south: view 0 keeps the map's north away, view 1 puts the viewer on its west (map east away).
    expect(createScenePlayer(kitchen(0), anchor(0), DEFS, 0).frame(0).ground!.orientation).toBe(0);
    expect(createScenePlayer(kitchen(1), anchor(0), DEFS, 0).frame(0).ground!.orientation).toBe(1536);
    expect(placeAt([10, 10], 1, [11, 10])).toEqual([0, -1]);
  });
});
