import { describe, expect, it } from 'vitest';
import { CYCLES_PER_TICK } from '../shared';
import { orbitAt } from '../render/loot';
import { createScenePlayer, parseScene, type SceneAnchor, type SceneDefs, type StageScene } from './stageScene';

const C = CYCLES_PER_TICK;
const DEFS: SceneDefs = {
  obj: () => undefined,
  npc: () => ({ size: 1, standSeq: 77, name: 'x' }),
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
};
/** A size 3 boss facing south (toward the viewer) at 100,100. */
const SOUTH: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 3, orientation: 0, key: 'n4', attackSeq: 555, scale: 1 };

// A charge: wind-up, an exact slide 5 tiles toward the viewer, then a walk home.
const CHARGE: StageScene = {
  loop: 16,
  actors: [{ id: 'me', player: [], at: [2, 0] }],
  items: [{ id: 'l', item: 995, at: [0, 0], orbit: { around: 'boss', radius: 2, periodTicks: 16 } }],
  steps: [
    { at: 1, actor: 'boss', seq: 900 },
    { at: 5, actor: 'boss', move: { to: [0, 5], exact: 60 } },
    { at: 6, actor: 'boss', move: { to: [0, 0] } },
  ],
};

describe('a boss move', () => {
  it('parses, except in a fixed scene', () => {
    expect('scene' in parseScene(CHARGE)).toBe(true);
    expect(parseScene({ ...CHARGE, fixed: true })).toEqual({ error: 'steps[1]: the boss cannot move in a fixed scene' });
  });

  it('slides on an exact move, walks home a tile a tick, and stands home at the loop start', () => {
    const p = createScenePlayer(CHARGE, SOUTH, DEFS, 0);
    expect(p.frame(0).boss.move).toMatchObject({ tile: SOUTH.tile, moveMode: 'none' });
    // Facing south, toward the viewer is -y.
    expect(p.frame(5).boss.move).toMatchObject({
      tile: { x: 100, y: 95 }, prevTile: { x: 100, y: 100 }, moveMode: 'teleport', forceMove: { startCycle: 5 * C, endCycle: 5 * C + 60 },
    });
    const walk = p.frame(6).boss.move!;
    expect(walk).toMatchObject({ tile: { x: 100, y: 96 }, prevTile: { x: 100, y: 95 }, moveMode: 'walk' });
    expect(walk.orientation).toBe(1024);
    expect(p.frame(6).boss.facing).toBeNull();
    expect(p.frame(10).boss.move).toMatchObject({ tile: { x: 100, y: 100 }, moveMode: 'walk' });
    expect(p.frame(11).boss.move).toMatchObject({ tile: { x: 100, y: 100 }, moveMode: 'none' });
    expect(p.frame(16).boss.move).toMatchObject({ tile: { x: 100, y: 100 }, moveMode: 'none' });
  });

  it('carries its loot ring with it, sliding over the move', () => {
    const p = createScenePlayer(CHARGE, SOUTH, DEFS, 0);
    const o = p.frame(5).objs[0]!.orbit!;
    expect(o).toMatchObject({ x: 101.5, y: 96.5, glide: { x: 101.5, y: 101.5, from: 5 * C, to: 5 * C + 60 } });
    const at: number[] = [];
    orbitAt({ ...o, radius: 0 }, 5 * C + 30, at);
    expect(at[1]).toBeCloseTo(99);
    orbitAt({ ...o, radius: 0 }, 5 * C + 90, at);
    expect(at[1]).toBeCloseTo(96.5);
    expect(p.frame(0).objs[0]!.orbit!.glide).toBeUndefined();
  });

  it('holds on its last target when the next one is not all floor under its footprint', () => {
    const scene: StageScene = {
      loop: 8,
      actors: [],
      steps: [
        { at: 1, actor: 'boss', move: { to: [-1, 0] } },
        { at: 3, actor: 'boss', move: { to: [1, 0] } },
        { at: 5, actor: 'boss', move: { to: [0, 0] } },
      ],
    };
    // A size 3 boss on 100..102: a target at +1 would stand on 101..103, which is not floor.
    const walled: SceneAnchor = { ...SOUTH, floor: (x) => x <= 102 };
    const free = createScenePlayer(scene, SOUTH, DEFS, 0), held = createScenePlayer(scene, walled, DEFS, 0);
    expect(free.frame(4).boss.move).toMatchObject({ tile: { x: 101, y: 100 }, moveMode: 'walk' });
    expect(held.frame(2).boss.move).toMatchObject({ tile: { x: 99, y: 100 } });
    expect(held.frame(4).boss.move).toMatchObject({ tile: { x: 99, y: 100 }, moveMode: 'none' });
    expect(held.frame(5).boss.move).toMatchObject({ tile: { x: 100, y: 100 }, moveMode: 'walk' });
  });
});
