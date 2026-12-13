import { describe, expect, it } from 'vitest';
import { carryPoint } from '../shared';
import { createScenePlayer, placeOrientation, sceneTile, sceneTurn, type SceneAnchor, type SceneDefs, type StageScene } from './stageScene';

const DEFS: SceneDefs = { obj: () => undefined, npc: () => undefined, kits: [], kitWearPos: [] };
const at = (orientation: number, size = 3): SceneAnchor => ({ tile: { x: 100, y: 100, plane: 0 }, size, orientation, key: 'n4', attackSeq: -1, scale: 1 });

/** A melee player beside the boss, a ranger stepping a tile at a time, a projectile to the boss. */
const FIGHT: StageScene = {
  loop: 8,
  actors: [
    { id: 'me', player: [], at: [0, 0], beside: 'boss' },
    { id: 'rng', player: [], at: [-3, 2] },
    { id: 'mid', player: [], at: [-2, 2] },
  ],
  steps: [
    { at: 0, actor: 'me', seq: 390 },
    { at: 1, actor: 'rng', move: { to: [-4, 2] } },
    { at: 2, actor: 'rng', move: { to: [-4, 3] } },
    { at: 3, actor: 'rng', projectile: { id: 27, to: 'boss', ticks: 2 } },
    { at: 4, actor: 'rng', move: { to: [-3, 2] } },
  ],
};
const ODD = [37, 140, 293, 400, 640, 878, 1200, 1500, 1755, 2000];

describe('a scene on a slot facing between the map ways', () => {
  it('turns by the rest past the nearest cardinal way', () => {
    expect([0, 293, 878, 1755, 1536, 256].map(sceneTurn)).toEqual([0, -219, -146, 219, 0, -256]);
    for (const o of ODD) expect((placeOrientation(o) + sceneTurn(o)) & 2047).toBe(o);
  });

  it('is laid out tile for tile as on the nearest cardinal way, so the frame can turn it as one piece', () => {
    for (const o of ODD) {
      const a = createScenePlayer(FIGHT, at(o), DEFS, 0), b = createScenePlayer(FIGHT, at(placeOrientation(o)), DEFS, 0);
      for (let t = 0; t < 16; t++) expect(JSON.stringify(a.frame(t))).toBe(JSON.stringify(b.frame(t)));
    }
  });

  it('keeps a melee player next to the footprint, players apart and a one-tile step one tile, whatever the slot faces', () => {
    for (let o = 0; o < 2048; o += 31) {
      for (const size of [1, 3, 5]) {
        const p = createScenePlayer(FIGHT, at(o, size), DEFS, 0);
        let last: { x: number; y: number } | null = null;
        for (let t = 0; t < 8; t++) {
          const f = p.frame(t);
          const [me, rng, mid] = f.actors.map((v) => v.tile);
          const ox = me!.x < 100 ? 100 - me!.x : me!.x >= 100 + size ? me!.x - 99 - size : 0;
          const oy = me!.y < 100 ? 100 - me!.y : me!.y >= 100 + size ? me!.y - 99 - size : 0;
          expect(ox + oy).toBe(1);
          expect(new Set([me, rng, mid].map((v) => `${v!.x},${v!.y}`)).size).toBe(3);
          if (last) expect(Math.max(Math.abs(rng!.x - last.x), Math.abs(rng!.y - last.y))).toBeLessThanOrEqual(1);
          last = rng!;
        }
      }
    }
  });

  it('asks the floor for the world tile a laid-out tile is drawn over', () => {
    const o = 293, a = at(o), laid = sceneTile({ ...a, orientation: placeOrientation(o) }, [-3, 2]);
    const c = { x: 101.5, y: 101.5 };
    const [px, py] = carryPoint({ from: c, to: c, turn: (sceneTurn(o) * Math.PI) / 1024 }, laid.x + 0.5, laid.y + 0.5);
    const drawn = { x: Math.floor(px), y: Math.floor(py) };
    expect(drawn).not.toEqual({ x: laid.x, y: laid.y });
    const scene: StageScene = { loop: 2, actors: [{ id: 'rng', player: [], at: [-3, 2] }] };
    const tileWith = (floor: (x: number, y: number) => boolean) => createScenePlayer(scene, { ...a, floor }, DEFS, 0).frame(0).actors[0]!.tile;
    expect(tileWith((x, y) => !(x === laid.x && y === laid.y))).toMatchObject({ x: laid.x, y: laid.y });
    expect(tileWith((x, y) => !(x === drawn.x && y === drawn.y))).not.toMatchObject({ x: laid.x, y: laid.y });
  });
});
