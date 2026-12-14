import { describe, expect, it } from 'vitest';
import type { WorldSnapshot } from '../shared';
import { Motion, type MoverInfo } from '../render/motion';
import { createScenePlayer, sceneTile, type SceneAnchor, type SceneDefs, type StageScene } from './stageScene';

const DEFS: SceneDefs = { obj: () => undefined, npc: () => undefined, kits: [0, 10, 18, 26, 33, 36, 42], kitWearPos: [8, 11, 4, 6, 9, 7, 10] };
const A: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 3, orientation: 0, key: 'n4', attackSeq: 555, scale: 1 };
const B: SceneAnchor = { ...A, tile: { x: 140, y: 100, plane: 0 }, key: 'n5' };
const S: StageScene = { loop: 8, actors: [{ id: 'me', player: [], at: [0, 2] }, { id: 'npc', npc: 1, at: [2, 2] }] };
const INFO: MoverInfo = {
  seqs: { stand: 808, walk: 819, back: 820, left: 821, right: 822, run: 824, runBack: -1, runLeft: -1, runRight: -1, turnLeft: 823, turnRight: 823 },
  turnSpeed: 32, rotates: true, action: () => null,
};

describe('scene actor keys', () => {
  it('gen 0 keeps the first keys; each play has keys of its own', () => {
    const keys = (gen: number): string[] => [...createScenePlayer(S, A, DEFS, 0, false, gen).keys].filter(([id]) => id !== 'boss').map(([, k]) => k);
    expect(keys(0)).toEqual(['p100000', 'n100000']);
    const one = keys(1), two = keys(2);
    expect(one.some((k) => two.includes(k) || keys(0).includes(k))).toBe(false);
  });

  it('a scene swapped in mid-tick is drawn on its own tiles, not where the last scene left its actors', () => {
    const motion = new Motion();
    const frameOf = (p: ReturnType<typeof createScenePlayer>, t: number): WorldSnapshot => ({ tick: t, actors: p.frame(t).actors } as unknown as WorldSnapshot);
    const before = createScenePlayer(S, A, DEFS, 0, false, 1);
    motion.update(frameOf(before, 5), 5 * 30, 0, 0, () => INFO);
    // The next scene stands in front of another slot and arrives within the same tick.
    const after = createScenePlayer(S, B, DEFS, 5, true, 2);
    const snap = frameOf(after, 5);
    motion.update(snap, 5 * 30 + 10, 0, 0, () => INFO);
    // Each has a mover of its own at once (aimed at what it faces), standing on its own tile.
    for (const a of snap.actors) expect(motion.get(a.key)!.end).toEqual(a.tile);
    expect(snap.actors[0]!.tile).toEqual(sceneTile(B, [0, 2]));
  });
});
