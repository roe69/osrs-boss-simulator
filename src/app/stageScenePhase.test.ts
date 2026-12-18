import { describe, expect, it } from 'vitest';
import { SCENE_LIMITS, createScenePlayer, parseScene, sceneProps, type SceneAnchor, type SceneDefs } from './stageScene';

const DEFS: SceneDefs = {
  obj: () => undefined,
  npc: () => ({ size: 1, standSeq: 77, name: 'Dummy' }),
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
};
const BOSS: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 4, orientation: 0, key: 'n4', attackSeq: 555, scale: 1 };

describe('actor seqPhase and fit', () => {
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

  it('leaves a fit: false actor and its walks out of the camera fit', () => {
    const base = { loop: 8, actors: [{ id: 'me', player: [], at: [0, 0] }], steps: [] as unknown[] };
    const withPet = {
      ...base,
      actors: [...base.actors, { id: 'pet', npc: 5, at: [3, 2], fit: false }],
      steps: [{ at: 2, actor: 'pet', move: { to: [-4, 3] } }],
    };
    const a = parseScene(base), b = parseScene(withPet);
    if ('error' in a || 'error' in b) throw new Error('parse');
    expect(sceneProps(b.scene, 3, 1)).toEqual(sceneProps(a.scene, 3, 1));
    expect('error' in parseScene({ ...withPet, actors: [{ id: 'p', npc: 5, at: [0, 0], fit: 'no' }], steps: [] })).toBe(true);
  });

  it('carries an actor lift onto its view, scaled with the scene, and refuses one out of range', () => {
    const r = parseScene({ loop: 8, scale: 2, actors: [{ id: 'mej', npc: 5, at: [0, 0], lift: 148 }, { id: 'b', npc: 5, at: [1, 0] }] });
    if ('error' in r) throw new Error(r.error);
    const p = createScenePlayer(r.scene, BOSS, DEFS, 0);
    const views = p.frame(1).actors;
    expect(views.find((v) => v.key === p.keys.get('mej'))!.lift).toBe(296);
    expect(views.find((v) => v.key === p.keys.get('b'))!.lift).toBeUndefined();
    const bad = (lift: unknown) => 'error' in parseScene({ loop: 8, actors: [{ id: 'a', npc: 5, at: [0, 0], lift }] });
    expect(bad(-1)).toBe(true);
    expect(bad(2.5)).toBe(true);
    expect(bad(SCENE_LIMITS.lift + 1)).toBe(true);
    expect(bad(SCENE_LIMITS.lift)).toBe(false);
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
