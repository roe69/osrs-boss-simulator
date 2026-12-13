import { describe, expect, it } from 'vitest';
import { CYCLES_PER_TICK } from '../shared';
import { createScenePlayer, parseScene, playsOverStep, sceneTile, type SceneAnchor, type SceneDefs, type StageScene } from './stageScene';

const C = CYCLES_PER_TICK;
/** 500 = a jab with an interleave order (plays over a step), 600 = a skilling seq the step wins over, 700 = one that holds the mover. */
const SEQS: Record<number, { precedenceAnimating: number; priority: number; interleave?: readonly number[] }> = {
  500: { precedenceAnimating: -1, priority: -1, interleave: [1, 2] },
  600: { precedenceAnimating: 1, priority: 1 },
  700: { precedenceAnimating: -1, priority: -1 },
};
const DEFS: SceneDefs = {
  obj: () => undefined,
  npc: () => ({ size: 2, standSeq: 77, name: 'x' }),
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
  seq: (id) => SEQS[id],
};
const SOUTH: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 3, orientation: 0, key: 'n4', attackSeq: 555, scale: 1 };

describe('a seq over a step', () => {
  it('follows the seq def: only a seq the client lets run with movement plays on', () => {
    expect(playsOverStep(undefined, true)).toBe(false);
    expect(playsOverStep(SEQS[500], true)).toBe(true);
    expect(playsOverStep(SEQS[500], false)).toBe(true);
    expect(playsOverStep(SEQS[600], true)).toBe(false);
    expect(playsOverStep(SEQS[700], false)).toBe(false);
    // Op 9 decides for a seq started on a step, op 10 for one started standing.
    expect(playsOverStep({ precedenceAnimating: 2, priority: 0 }, true)).toBe(true);
    expect(playsOverStep({ precedenceAnimating: 2, priority: 0 }, false)).toBe(false);
  });

  it('an npc throws its jab on the tick it steps, a skilling seq stops for the step', () => {
    const s: StageScene = {
      loop: 12,
      actors: [{ id: 'd', npc: 9, at: [0, 2] }, { id: 'me', player: [], at: [3, 2] }],
      steps: [
        { at: 1, actor: 'd', seq: 500 }, { at: 1, actor: 'd', move: { to: [1, 2], click: false } },
        { at: 2, actor: 'd', seq: 500 }, { at: 2, actor: 'd', move: { to: [2, 2], click: false } },
        { at: 4, actor: 'me', seq: 600 }, { at: 5, actor: 'me', move: { to: [4, 2] } },
        { at: 7, actor: 'me', seq: 700 }, { at: 7, actor: 'me', move: { to: [5, 2] } },
      ],
    };
    expect('scene' in parseScene(s)).toBe(true);
    const p = createScenePlayer(s, SOUTH, DEFS, 0);
    const of = (t: number, npc: boolean) => p.frame(t).actors.find((a) => (a.kind === 'npc') === npc)!;
    expect(of(1, true)).toMatchObject({ moveMode: 'walk', tile: sceneTile(SOUTH, [1, 2]), actionSeq: { seqId: 500, startCycle: C } });
    expect(of(2, true)).toMatchObject({ moveMode: 'walk', tile: sceneTile(SOUTH, [2, 2]), actionSeq: { seqId: 500, startCycle: 2 * C } });
    expect(of(4, false).actionSeq).toEqual({ seqId: 600, startCycle: 4 * C });
    expect(of(5, false)).toMatchObject({ moveMode: 'walk', actionSeq: null });
    expect(of(7, false)).toMatchObject({ moveMode: 'walk', actionSeq: null });
  });

  it('no seq lookup = every step drops the seq', () => {
    const s: StageScene = { loop: 6, actors: [{ id: 'd', npc: 9, at: [0, 2] }], steps: [{ at: 1, actor: 'd', seq: 500 }, { at: 1, actor: 'd', move: { to: [1, 2] } }] };
    const { seq: _seq, ...bare } = DEFS;
    expect(createScenePlayer(s, SOUTH, bare, 0).frame(1).actors[0]!.actionSeq).toBeNull();
  });

  it('an exact move slides within its tick, facing and seq kept, no click cross', () => {
    const s: StageScene = {
      loop: 8,
      actors: [{ id: 'd', npc: 9, at: [0, 4] }, { id: 'me', player: [], at: [0, 2], face: 'd' }],
      steps: [{ at: 2, actor: 'me', seq: 700 }, { at: 2, actor: 'me', move: { to: [1, 1], exact: 8 } }],
    };
    expect('scene' in parseScene(s)).toBe(true);
    expect('error' in parseScene({ ...s, steps: [{ at: 2, actor: 'me', move: { to: [1, 1], exact: 0 } }] })).toBe(true);
    expect('error' in parseScene({ ...s, steps: [{ at: 2, actor: 'me', move: { to: [1, 1], exact: 61 } }] })).toBe(true);
    const p = createScenePlayer(s, SOUTH, DEFS, 0);
    const me = (t: number) => p.frame(t).actors.find((a) => a.kind === 'player')!;
    const npcKey = p.frame(1).actors.find((a) => a.kind === 'npc')!.key;
    expect(me(1)).toMatchObject({ moveMode: 'none', tile: sceneTile(SOUTH, [0, 2]), facing: npcKey });
    const f = p.frame(2);
    expect(me(2)).toMatchObject({
      moveMode: 'teleport', tile: sceneTile(SOUTH, [1, 1]), facing: npcKey, actionSeq: { seqId: 700, startCycle: 2 * C },
      forceMove: { from: sceneTile(SOUTH, [0, 2]), startCycle: 2 * C, endCycle: 2 * C + 8 },
    });
    expect(me(2).steps).toBeUndefined();
    expect(f.sprites).toEqual([]);
    expect(me(3)).toMatchObject({ moveMode: 'none', tile: sceneTile(SOUTH, [1, 1]) });
    expect(me(3).forceMove).toBeUndefined();
  });
});

describe('facing after a move', () => {
  it('an actor with no face keeps the way it walked until a step turns it; one with a face turns back', () => {
    const s: StageScene = {
      loop: 10,
      actors: [{ id: 'me', player: [], at: [0, 2] }, { id: 'p', player: [], at: [2, 2], face: 'me' }],
      steps: [
        { at: 1, actor: 'me', move: { to: [0, 0], click: false } }, { at: 1, actor: 'p', move: { to: [2, 0], click: false } },
        { at: 6, actor: 'me', face: 'viewer' },
      ],
    };
    expect('scene' in parseScene(s)).toBe(true);
    const p = createScenePlayer(s, SOUTH, DEFS, 0);
    const me = (t: number) => p.frame(t).actors.find((a) => a.tile.x === sceneTile(SOUTH, [0, 0]).x)!;
    const other = (t: number) => p.frame(t).actors.find((a) => a.tile.x === sceneTile(SOUTH, [2, 0]).x)!;
    // Before it moves it already faces its first step (north, 1024: away from the viewer), never the viewer (south).
    expect(me(0).orientation).toBe(1024);
    expect(me(2)).toMatchObject({ moveMode: 'walk', orientation: 1024 });
    expect(me(4)).toMatchObject({ moveMode: 'none', orientation: 1024 });
    expect(me(6).orientation).toBe(0);
    expect(other(4)).toMatchObject({ moveMode: 'none', facing: me(4).key });
  });

  it('an actor with no face stands facing its first move while held, before it and after each loop restart', () => {
    // A runner put back on his tile each loop (he ends elsewhere, then hides): north from the first frame on.
    const s: StageScene = {
      loop: 12,
      actors: [{ id: 'me', player: [], at: [0, 4] }],
      steps: [
        { at: 3, actor: 'me', move: { to: [0, 0], run: true, click: false } },
        { at: 6, actor: 'me', move: { to: [-2, 0], click: false } },
        { at: 9, hide: ['me'] },
      ],
    };
    expect('scene' in parseScene(s)).toBe(true);
    const p = createScenePlayer(s, SOUTH, DEFS, 10, true);
    const me = (t: number) => p.frame(t).actors[0]!;
    expect(me(5)).toMatchObject({ moveMode: 'none', orientation: 1024 });
    p.begin(10);
    for (const t of [10, 11, 12]) expect(me(t)).toMatchObject({ moveMode: 'none', orientation: 1024 });
    expect(me(13)).toMatchObject({ moveMode: 'run', orientation: 1024 });
    // After his last move (sideways) he keeps that way until he hides; the next loop opens facing north again.
    const side = me(17);
    expect(side.moveMode).toBe('walk');
    expect([512, 1536]).toContain(side.orientation);
    expect(me(18)).toMatchObject({ moveMode: 'none', orientation: side.orientation });
    expect(p.frame(19).actors).toHaveLength(0);
    for (const t of [22, 23, 24]) expect(me(t)).toMatchObject({ moveMode: 'none', orientation: 1024 });
  });

  it('an actor whose loop ends at home stands the way it came back, so the loop restart turns nobody', () => {
    const s: StageScene = {
      loop: 10,
      actors: [{ id: 'me', player: [], at: [0, 2] }],
      steps: [
        { at: 2, actor: 'me', move: { to: [2, 2], click: false } },
        { at: 6, actor: 'me', move: { to: [0, 2], click: false } },
      ],
    };
    const p = createScenePlayer(s, SOUTH, DEFS, 0);
    const me = (t: number) => p.frame(t).actors[0]!;
    const out = me(3).orientation, back = me(7).orientation;
    expect(me(7).moveMode).toBe('walk');
    expect([512, 1536]).toContain(back);
    expect(out).toBe((back + 1024) & 2047);
    // Home again sideways: he stands that way to the loop's end, through the restart, up to his first step.
    for (const t of [9, 10, 11]) expect(me(t)).toMatchObject({ moveMode: 'none', orientation: back });
    expect(me(12)).toMatchObject({ moveMode: 'walk', orientation: out });
  });
});
