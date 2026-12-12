import { describe, expect, it } from 'vitest';
import { SCENE_BAR_TICKS, createScenePlayer, parseScene, type SceneAnchor, type SceneDefs, type StageScene } from './stageScene';

const DEFS: SceneDefs = {
  obj: () => undefined,
  npc: () => ({ size: 1, standSeq: 77, name: 'Dummy' }),
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
};
const BOSS: SceneAnchor = {
  tile: { x: 100, y: 100, plane: 0 }, size: 4, orientation: 0, key: 'n4', attackSeq: 555, attackSeqs: [555, 556, 557, 558], scale: 1,
};
const parsed = (data: unknown): StageScene => {
  const r = parseScene(data);
  if ('error' in r) throw new Error(r.error);
  return r.scene;
};

describe('actor hp: a health bar that falls with each hit', () => {
  const scene = parsed({
    loop: 40,
    actors: [{ id: 'me', player: [], at: [0, 0], hp: 99 }],
    steps: [
      { at: 3, actor: 'me', hit: { amount: 30 } },
      { at: 8, actor: 'me', hit: { amount: 40 } },
      { at: 13, actor: 'me', hit: { amount: 29 } },
    ],
  });

  it('shows no bar before the first hit, then the share left, empty at the death', () => {
    const p = createScenePlayer(scene, BOSS, DEFS, 0);
    expect(p.frame(2).bars).toEqual([]);
    expect(p.frame(3).bars[0]!.ratio).toBeCloseTo(69 / 99, 6);
    expect(p.frame(9).bars[0]!.ratio).toBeCloseTo(29 / 99, 6);
    expect(p.frame(13).bars[0]!.ratio).toBe(0);
    expect(p.frame(13).bars[0]!.on).toBe(p.keys.get('me'));
  });

  it('hides the bar SCENE_BAR_TICKS after the last hit and starts again next loop', () => {
    const p = createScenePlayer(scene, BOSS, DEFS, 0);
    expect(p.frame(13 + SCENE_BAR_TICKS).bars.length).toBe(1);
    expect(p.frame(14 + SCENE_BAR_TICKS).bars).toEqual([]);
    expect(p.frame(40 + 2).bars).toEqual([]);
    expect(p.frame(40 + 3).bars[0]!.ratio).toBeCloseTo(69 / 99, 6);
  });

  it('refuses hp on an npc or out of range', () => {
    expect('error' in parseScene({ loop: 8, actors: [{ id: 'n', npc: 5, at: [0, 0], hp: 10 }] })).toBe(true);
    expect('error' in parseScene({ loop: 8, actors: [{ id: 'p', player: [], at: [0, 0], hp: 0 }] })).toBe(true);
  });
});

describe("a boss with several attack seqs swings a seeded pick per attack", () => {
  const scene = parsed({
    loop: 4,
    actors: [],
    steps: [{ at: 1, actor: 'boss', seq: 'attack' }],
  });

  it('draws different seqs over many loops, each from its list, the same on a replay', () => {
    const seen = (): number[] => {
      const p = createScenePlayer(scene, BOSS, DEFS, 0);
      const out: number[] = [];
      for (let loop = 0; loop < 40; loop++) {
        const f = p.frame(loop * 4 + 1);
        out.push(f.boss.actionSeq!.seqId);
      }
      return out;
    };
    const a = seen();
    expect(new Set(a).size).toBeGreaterThan(1);
    for (const id of a) expect(BOSS.attackSeqs).toContain(id);
    expect(seen()).toEqual(a);
  });

  it('a boss with one attack seq keeps it', () => {
    const p = createScenePlayer(scene, { ...BOSS, attackSeqs: [555] }, DEFS, 0);
    for (let loop = 0; loop < 10; loop++) expect(p.frame(loop * 4 + 1).boss.actionSeq!.seqId).toBe(555);
  });
});

describe('a projectile from an actor that moves about', () => {
  const scene = parsed({
    loop: 20,
    actors: [{ id: 'me', player: [], at: [-3, 2] }, { id: 'still', player: [], at: [3, 2] }],
    steps: [
      { at: 2, actor: 'me', move: { to: [-1, 2], click: false } },
      { at: 5, actor: 'me', projectile: { id: 15, to: 'boss', ticks: 3 } },
      { at: 5, actor: 'still', projectile: { id: 15, to: 'boss', ticks: 3 } },
      { at: 6, actor: 'me', move: { to: [-3, 2], click: false } },
    ],
  });

  it('leaves from the tile it stood on at the launch and stays there while it walks on', () => {
    const p = createScenePlayer(scene, BOSS, DEFS, 0);
    const at = (tick: number, k: number) => p.frame(tick).projectiles[k]!;
    const stood = p.frame(5).actors.find((a) => a.key === p.keys.get('me'))!.tile;
    for (const tick of [5, 6, 7, 8]) {
      expect(at(tick, 0).source).toBeNull();
      expect(at(tick, 0).sourceTile).toEqual(stood);
    }
    // By tick 7 he has walked off that tile: the shot did not follow.
    expect(p.frame(7).actors.find((a) => a.key === p.keys.get('me'))!.tile).not.toEqual(stood);
    // An actor with no moves keeps its key as the source.
    expect(at(5, 1).source).toBe(p.keys.get('still'));
  });

  it('plays no seq on a tick it steps (a seq with priority would hold it still), and has it back once it stands', () => {
    const s = parsed({
      loop: 20,
      actors: [{ id: 'me', player: [], at: [0, 0] }],
      steps: [{ at: 1, actor: 'me', seq: 733 }, { at: 3, actor: 'me', move: { to: [1, 0], click: false } }],
    });
    const p = createScenePlayer(s, BOSS, DEFS, 0);
    const me = (tick: number) => p.frame(tick).actors.find((a) => a.key === p.keys.get('me'))!;
    expect(me(2).actionSeq?.seqId).toBe(733);
    expect(me(3).moveMode).toBe('walk');
    expect(me(3).actionSeq).toBeNull();
    expect(me(4).moveMode).toBe('none');
  });
});
