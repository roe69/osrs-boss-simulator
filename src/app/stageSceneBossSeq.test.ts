import { describe, expect, it } from 'vitest';
import { createScenePlayer, parseScene, type SceneAnchor, type SceneDefs } from './stageScene';

const DEFS: SceneDefs = {
  obj: () => undefined,
  npc: () => ({ size: 5, standSeq: 77, name: 'x' }),
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
};
const ANCHOR: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 5, orientation: 0, key: 'n4', attackSeq: 555, deathSeq: 666, scale: 1 };

describe('a stage boss seq plays one pass', () => {
  const parsed = parseScene({
    loop: 12,
    actors: [{ id: 'me', player: [], at: [0, 3] }],
    steps: [{ at: 2, actor: 'boss', seq: 'attack' }, { at: 8, actor: 'boss', seq: 'death' }],
  });
  if ('error' in parsed) throw new Error(parsed.error);

  it('marks an attack seq once, so a seq that repeats its tail (the Olm head loc) ends and the boss idles', () => {
    const p = createScenePlayer(parsed.scene, ANCHOR, DEFS, 0);
    expect(p.frame(3).boss.actionSeq).toMatchObject({ seqId: 555, once: true });
  });

  it('leaves the death seq alone, which holds its last frame', () => {
    const p = createScenePlayer(parsed.scene, ANCHOR, DEFS, 0);
    const d = p.frame(9).boss.actionSeq;
    expect(d?.seqId).toBe(666);
    expect(d?.once).toBeUndefined();
  });
});
