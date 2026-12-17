import { describe, expect, it } from 'vitest';
import { createScenePlayer, type SceneAnchor, type SceneDefs, type StageScene } from './stageScene';

const DEFS: SceneDefs = {
  obj: () => undefined,
  npc: () => undefined,
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
};
const anchor = (orientation: number): SceneAnchor => ({ tile: { x: 100, y: 100, plane: 0 }, size: 3, orientation, key: 'n4', attackSeq: 555, scale: 1 });

/** A pointed floor graphic (a crack line's tile) on the scene's front row. */
const CRACK: StageScene = { loop: 4, steps: [{ at: 1, mapAnim: { id: 4240, at: [0, 2] } }] };

describe('scene map anims', () => {
  it('turn with the slot as the scene locs do, so a pointed graphic keeps its way against the boss', () => {
    const turns = (o: number): number => createScenePlayer(CRACK, anchor(o), DEFS, 0).frame(1).mapAnims[0]!.turns ?? 0;
    expect([0, 512, 1024, 1536].map(turns)).toEqual([0, 1, 2, 3]);
  });
});
