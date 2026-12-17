import { describe, expect, it } from 'vitest';
import { createScenePlayer, parseScene, type SceneAnchor, type SceneDefs, type StageScene } from './stageScene';

const DEFS: SceneDefs = {
  obj: () => undefined,
  npc: () => ({ size: 1, standSeq: 77, name: 'x' }),
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
};
// A floor that starts 5 rows out in front of the slot (the rows between are lava).
const ANCHOR: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 5, orientation: 0, key: 'n4', attackSeq: 555, scale: 1, floor: (_x, y) => y <= 94 };

const SCENE = (anyTile?: boolean): StageScene => ({
  loop: 4,
  actors: [{ id: 'healer', npc: 7708, at: [2, 0], ...(anyTile === undefined ? {} : { anyTile }) }],
  steps: [],
});

describe('anyTile', () => {
  it('parses as a boolean', () => {
    expect('scene' in parseScene(SCENE(true))).toBe(true);
    expect(parseScene({ ...SCENE(), actors: [{ id: 'healer', npc: 7708, at: [2, 0], anyTile: 1 as unknown as boolean }] })).toEqual({ error: 'actors[0]: anyTile is a boolean' });
  });

  it('keeps an npc on its own tile off the floor; without it the npc stands on the nearest floor tile', () => {
    const on = createScenePlayer(SCENE(true), ANCHOR, DEFS, 0).frame(0).actors[0]!.tile;
    const moved = createScenePlayer(SCENE(), ANCHOR, DEFS, 0).frame(0).actors[0]!.tile;
    expect(on.y).toBe(99);
    expect(moved.y).toBeLessThanOrEqual(94);
  });
});
