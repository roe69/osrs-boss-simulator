import { describe, expect, it } from 'vitest';
import { SCENE_LIMITS, createScenePlayer, parseScene, type SceneAnchor, type SceneDefs } from './stageScene';

const DEFS: SceneDefs = {
  obj: () => undefined,
  npc: () => ({ size: 1, standSeq: 77, name: 'Dummy' }),
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
};
const BOSS: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 4, orientation: 0, key: 'n4', attackSeq: 555, scale: 1 };

describe('actor seqPhase: a looping seq out of step with the others', () => {
  it('carries the phase onto the actor view, none when unset', () => {
    const r = parseScene({
      loop: 8,
      actors: [
        { id: 'a', player: [], at: [0, 0], seq: 624, seqPhase: 37 },
        { id: 'b', player: [], at: [1, 0], seq: 624 },
        { id: 'pet', npc: 5, at: [2, 0], seqPhase: 12 },
      ],
    });
    if ('error' in r) throw new Error(r.error);
    const p = createScenePlayer(r.scene, BOSS, DEFS, 0);
    const views = p.frame(3).actors;
    const of = (id: string) => views.find((v) => v.key === p.keys.get(id))!;
    expect(of('a').basePhase).toBe(37);
    expect(of('a').baseSeq).toBe(624);
    expect(of('b').basePhase).toBeUndefined();
    expect(of('pet').basePhase).toBe(12);
    expect(of('pet').baseSeq).toBe(77);
  });

  it('refuses a phase that is not whole client cycles in range', () => {
    const bad = (seqPhase: unknown) => 'error' in parseScene({ loop: 8, actors: [{ id: 'a', player: [], at: [0, 0], seqPhase }] });
    expect(bad(-1)).toBe(true);
    expect(bad(1.5)).toBe(true);
    expect(bad(SCENE_LIMITS.phase + 1)).toBe(true);
    expect(bad('3')).toBe(true);
    expect(bad(0)).toBe(false);
    expect(bad(SCENE_LIMITS.phase)).toBe(false);
  });
});
