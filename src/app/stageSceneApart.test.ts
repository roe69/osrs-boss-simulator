import { describe, expect, it } from 'vitest';
import { createScenePlayer, sceneTile, type SceneAnchor, type SceneDefs, type StageScene } from './stageScene';

const DEFS: SceneDefs = { obj: () => undefined, npc: () => undefined, kits: [], kitWearPos: [] };
const SOUTH: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 3, orientation: 0, key: 'n4', attackSeq: -1, scale: 1 };

const tilesAt = (s: StageScene, a: SceneAnchor, tick: number) =>
  createScenePlayer(s, a, DEFS, 0).frame(tick).actors.map((v) => `${v.tile.x},${v.tile.y}`);

describe('stage scene players never share a tile', () => {
  it('moves a later player off a tile an earlier one holds', () => {
    const s: StageScene = { loop: 4, actors: [{ id: 'a', player: [], at: [0, 0] }, { id: 'b', player: [], at: [0, 0] }] };
    const [a, b] = tilesAt(s, SOUTH, 0);
    expect(a).toBe(tilesAt({ loop: 4, actors: [s.actors![0]!] }, SOUTH, 0)[0]);
    expect(b).not.toBe(a);
  });

  it('separates scene tiles that round onto one world tile on a slanted slot', () => {
    const slant = { ...SOUTH, orientation: 293 };
    const key = (t: { x: number; y: number }) => `${t.x},${t.y}`;
    let rounded = 0;
    for (let x = -4; x < 4; x++) {
      const raw = [sceneTile(slant, [x, 1]), sceneTile(slant, [x + 1, 1]), sceneTile(slant, [x, 2])].map(key);
      if (new Set(raw).size < 3) rounded++;
      const s: StageScene = { loop: 2, actors: [{ id: 'a', player: [], at: [x, 1] }, { id: 'b', player: [], at: [x + 1, 1] }, { id: 'c', player: [], at: [x, 2] }] };
      expect(new Set(tilesAt(s, slant, 0)).size).toBe(3);
    }
    expect(rounded).toBeGreaterThan(0);
  });

  it('leaves players that never show together on one tile', () => {
    const s: StageScene = {
      loop: 10,
      actors: [{ id: 'a', player: [], at: [0, 0] }, { id: 'b', player: [], at: [0, 0], hidden: true }],
      steps: [{ at: 5, hide: ['a'], show: ['b'] }],
    };
    const p = createScenePlayer(s, SOUTH, DEFS, 0);
    expect(p.frame(1).actors[0]!.tile).toEqual(p.frame(6).actors[0]!.tile);
  });

  it('puts a second player beside a prop on another tile along its edge', () => {
    const s: StageScene = {
      loop: 2,
      locs: [{ id: 'rock', loc: 1, at: [0, 2] }],
      actors: [{ id: 'a', player: [], at: [0, 1], beside: 'rock' }, { id: 'b', player: [], at: [0, 1], beside: 'rock' }],
    };
    const f = createScenePlayer(s, SOUTH, DEFS, 0).frame(0);
    const [a, b] = f.actors.map((v) => v.tile);
    const rock = f.locs[0]!.tile;
    expect(a).not.toEqual(b);
    expect(Math.abs(b!.x - rock.x) + Math.abs(b!.y - rock.y)).toBe(1);
  });
});
