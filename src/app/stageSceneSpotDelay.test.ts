import { describe, expect, it } from 'vitest';
import { CYCLES_PER_TICK } from '../shared';
import { SCENE_LIMITS, createScenePlayer, parseScene, type SceneAnchor, type SceneDefs, type StageScene } from './stageScene';

const DEFS: SceneDefs = {
  obj: () => undefined,
  npc: () => ({ size: 1, standSeq: 77, name: 'Dummy' }),
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
};
const BOSS: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 3, orientation: 0, key: 'n4', attackSeq: 555, scale: 1 };
const parsed = (data: unknown): StageScene => {
  const r = parseScene(data);
  if ('error' in r) throw new Error(r.error);
  return r.scene;
};

describe('a spot sent with its shot (delay = the shot end) pops as the shot arrives', () => {
  const scene = parsed({
    loop: 10,
    actors: [{ id: 'me', player: [], at: [0, 2] }],
    steps: [
      { at: 2, actor: 'boss', projectile: { id: 1339, to: 'me', ticks: 3, delay: 32, cycles: 71 } },
      { at: 2, actor: 'me', spot: { id: 1342, height: 92, delay: 71 } },
    ],
  });

  it('starts the spot at the step tick plus its delay, on the projectile end cycle', () => {
    const p = createScenePlayer(scene, BOSS, DEFS, 0);
    const f = p.frame(4);
    const me = f.actors.find((a) => a.key === p.keys.get('me'))!;
    const pr = f.projectiles[0]!;
    expect(me.spotAnims.map((s) => s.startCycle)).toEqual([2 * CYCLES_PER_TICK + 71]);
    expect(pr.endCycle).toBe(me.spotAnims[0]!.startCycle);
  });

  it('refuses a delay out of range', () => {
    const at = (delay: unknown) => parseScene({ loop: 4, actors: [{ id: 'me', player: [], at: [0, 0] }], steps: [{ at: 0, actor: 'me', spot: { id: 1, height: 0, delay } }] });
    expect('error' in at(-1)).toBe(true);
    expect('error' in at(1.5)).toBe(true);
    expect('error' in at(SCENE_LIMITS.spotDelay + 1)).toBe(true);
    expect('error' in at(SCENE_LIMITS.spotDelay)).toBe(false);
  });
});
