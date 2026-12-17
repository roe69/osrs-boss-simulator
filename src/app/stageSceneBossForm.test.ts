import { describe, expect, it } from 'vitest';
import { CYCLES_PER_TICK } from '../shared';
import { createScenePlayer, parseScene, sceneManifest, type SceneAnchor, type SceneDefs, type StageScene } from './stageScene';

const C = CYCLES_PER_TICK;
const DEFS: SceneDefs = {
  obj: () => undefined,
  npc: () => ({ size: 5, standSeq: 77, name: 'x' }),
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
};
const ANCHOR: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 5, orientation: 0, key: 'n4', attackSeq: 555, scale: 1 };

// A boss that sinks, is gone, surfaces as another form elsewhere and goes back to the first at the loop's end.
const SURFACE: StageScene = {
  loop: 12,
  actors: [{ id: 'me', player: [], at: [0, 4] }],
  steps: [
    { at: 0, actor: 'boss', form: 2042 },
    { at: 2, actor: 'boss', seq: 5069 },
    { at: 4, actor: 'boss', seq: 5072 },
    { at: 6, hide: ['boss'] },
    { at: 6, actor: 'boss', form: 2043 },
    { at: 6, actor: 'boss', move: { to: [-10, 2], exact: 1 } },
    { at: 7, show: ['boss'] },
    { at: 7, actor: 'boss', seq: 5073 },
    { at: 11, hide: ['boss'] },
    { at: 11, actor: 'boss', form: 2042 },
  ],
};

describe('a boss form', () => {
  it('parses on the boss only, and hide / show take the boss', () => {
    expect('scene' in parseScene(SURFACE)).toBe(true);
    expect(parseScene({ ...SURFACE, steps: [{ at: 0, actor: 'me', form: 2042 }] })).toEqual({ error: 'steps[0]: form is an npc id on the boss' });
    expect(sceneManifest(SURFACE, []).npcs).toEqual(expect.arrayContaining([2042, 2043]));
  });

  it('draws the form from its step, holds it into the next loop, and hides and shows the boss', () => {
    const p = createScenePlayer(SURFACE, ANCHOR, DEFS, 0);
    expect(p.frame(0).boss).toMatchObject({ form: 2042, hidden: false });
    expect(p.frame(5).boss).toMatchObject({ form: 2042, hidden: false });
    expect(p.frame(6).boss).toMatchObject({ form: 2043, hidden: true });
    expect(p.frame(7).boss).toMatchObject({ form: 2043, hidden: false });
    expect(p.frame(11).boss).toMatchObject({ form: 2042, hidden: true });
    expect(p.frame(12).boss).toMatchObject({ form: 2042, hidden: false });
  });

  it('stops a seq started before the transform', () => {
    const p = createScenePlayer(SURFACE, ANCHOR, DEFS, 0);
    expect(p.frame(5).boss.actionSeq).toMatchObject({ seqId: 5072 });
    expect(p.frame(6).boss.actionSeq).toBeNull();
    expect(p.frame(7).boss.actionSeq).toMatchObject({ seqId: 5073, startCycle: 7 * C });
  });

  it('jumps on an exact move even where its footprint is not floor', () => {
    const p = createScenePlayer(SURFACE, { ...ANCHOR, floor: () => false }, DEFS, 0);
    expect(p.frame(7).boss.move).toMatchObject({ tile: { x: 90, y: 98 } });
  });
});
