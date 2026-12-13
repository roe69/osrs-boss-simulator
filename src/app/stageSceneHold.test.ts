import { describe, expect, it } from 'vitest';
import { CYCLES_PER_TICK } from '../shared';
import { createScenePlayer, sceneTile, type SceneAnchor, type SceneDefs, type StageScene } from './stageScene';

const C = CYCLES_PER_TICK;
const DEFS: SceneDefs = { obj: () => undefined, npc: () => undefined, kits: [0, 10, 18, 26, 33, 36, 42], kitWearPos: [8, 11, 4, 6, 9, 7, 10] };
const SOUTH: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 3, orientation: 0, key: 'n4', attackSeq: 555, scale: 1 };

/** He swings and shoots on tick 0 and walks off on it too; a second actor comes in on tick 2. */
const S: StageScene = {
  loop: 8,
  actors: [{ id: 'me', player: [], at: [0, 2], hp: 99 }, { id: 'late', player: [], at: [3, 2], hidden: true }],
  steps: [
    { at: 0, actor: 'me', seq: 390 },
    { at: 0, actor: 'me', projectile: { id: 27, to: 'boss', ticks: 2 } },
    { at: 0, actor: 'me', move: { to: [2, 2] } },
    { at: 0, actor: 'me', hit: { amount: 5 } },
    { at: 0, mapAnim: { id: 3, at: [1, 1] } },
    { at: 2, show: ['late'] },
  ],
};

describe('a held scene', () => {
  it('stands still as it opens until its clock begins: no seq, step, shot, splat or cross', () => {
    const p = createScenePlayer(S, SOUTH, DEFS, 10, true);
    for (const t of [10, 11, 14]) {
      const f = p.frame(t);
      expect(f.actors).toHaveLength(1);
      expect(f.actors[0]).toMatchObject({ tile: sceneTile(SOUTH, [0, 2]), prevTile: sceneTile(SOUTH, [0, 2]), moveMode: 'none', actionSeq: null, spotAnims: [] });
      expect([f.projectiles, f.mapAnims, f.splats, f.bars, f.sprites]).toEqual([[], [], [], [], []]);
      expect(f.boss.actionSeq).toBeNull();
    }
    // Its clock starts at tick 15: that is the scene's tick 0, whatever ran before.
    p.begin(15);
    expect(p.frame(14).actors[0]).toMatchObject({ moveMode: 'none', actionSeq: null });
    const f = p.frame(15);
    expect(f.actors[0]).toMatchObject({ tile: sceneTile(SOUTH, [1, 2]), moveMode: 'walk' });
    expect(f.projectiles).toHaveLength(1);
    expect(f.projectiles[0]!.startCycle).toBe(15 * C);
    expect(f.splats).toHaveLength(1);
    expect(p.frame(17).actors).toHaveLength(2);
  });

  it('an unheld scene plays from its first tick as before', () => {
    const f = createScenePlayer(S, SOUTH, DEFS, 10).frame(10);
    expect(f.actors[0]).toMatchObject({ tile: sceneTile(SOUTH, [1, 2]), moveMode: 'walk' });
    expect(f.projectiles).toHaveLength(1);
  });

  it('an actor a new loop puts back on its tile brings no seq from the loop before; one that never left keeps it', () => {
    const s: StageScene = {
      loop: 6,
      actors: [{ id: 'me', player: [], at: [0, 2] }, { id: 'still', player: [], at: [4, 2] }],
      steps: [{ at: 1, actor: 'me', move: { to: [2, 2] } }, { at: 5, actor: 'me', seq: 390 }, { at: 5, actor: 'still', seq: 390 }],
    };
    const p = createScenePlayer(s, SOUTH, DEFS, 0);
    expect(p.frame(5).actors.map((a) => a.actionSeq?.seqId)).toEqual([390, 390]);
    const f = p.frame(6);
    expect(f.actors[0]).toMatchObject({ tile: sceneTile(SOUTH, [0, 2]), actionSeq: null });
    expect(f.actors[1]!.actionSeq).toEqual({ seqId: 390, startCycle: 5 * C });
  });
});

describe('a carried scene', () => {
  it("plays each actor's seq from the scene before on, held or not, until its own first seq or step", () => {
    const s: StageScene = {
      loop: 6,
      actors: [{ id: 'a', player: [], at: [0, 2] }, { id: 'b', player: [], at: [2, 2] }, { id: 'c', player: [], at: [4, 2] }],
      steps: [{ at: 2, actor: 'a', seq: 391 }, { at: 1, actor: 'b', move: { to: [2, 3] } }],
    };
    const wave = { seqId: 390, startCycle: 7 * C };
    const carried = new Map([['a', wave], ['b', wave]]);
    const p = createScenePlayer(s, SOUTH, DEFS, 10, true, 1, carried);
    expect(p.frame(10).actors.map((x) => x.actionSeq)).toEqual([wave, wave, null]);
    p.begin(11);
    expect(p.frame(11).actors.map((x) => x.actionSeq)).toEqual([wave, wave, null]);
    // b steps on its tick 1, a plays its own seq on its tick 2; neither takes the old one back.
    expect(p.frame(12).actors[1]!.actionSeq).toBeNull();
    expect(p.frame(13).actors.map((x) => x.actionSeq?.seqId ?? null)).toEqual([391, null, null]);
    expect(p.frame(18).actors[0]!.actionSeq?.seqId).toBe(391);
  });
});
