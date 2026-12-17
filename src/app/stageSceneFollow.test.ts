import { describe, expect, it } from 'vitest';
import { createScenePlayer, followerWalk, parseScene, type SceneAnchor, type SceneDefs } from './stageScene';
import type { Tile } from '../shared';

const DEFS: SceneDefs = {
  obj: () => undefined,
  npc: () => ({ size: 1, standSeq: 77, name: 'Dummy' }),
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
};
const BOSS: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 4, orientation: 0, key: 'n4', attackSeq: 555, scale: 1 };
const T = (x: number, y: number): Tile => ({ x, y, plane: 0 });
const span = (a: Tile, b: Tile): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

describe('followerWalk', () => {
  it('lags a tick behind, one tile a tick, resting only beside him', () => {
    // He walks east five tiles, then stands.
    const owner = [0, 1, 2, 3, 4, 5, 5, 5, 5, 5].map((x) => T(x, 0));
    const w = followerWalk(owner, T(-1, 0), 1, () => true)!;
    expect(w).not.toBeNull();
    for (let k = 1; k < w.length; k++) {
      expect(span(w[k]!, w[k - 1]!)).toBeLessThanOrEqual(1);
      expect(w[k]!.x === owner[k]!.x && w[k]!.y === owner[k]!.y).toBe(false);
    }
    // Caught up: beside him, on the tile he came from.
    expect(w.at(-1)).toEqual(T(4, 0));
  });

  it('steps out of the way instead of standing where he walks', () => {
    // He walks back west through the tile it stands on.
    const owner = [0, 0, -1, -2, -3, -3].map((x) => T(x, 0));
    const taken = (k: number, t: Tile): boolean => [k - 1, k, k + 1].some((j) => owner[Math.max(0, Math.min(owner.length - 1, j))]!.x === t.x && t.y === 0);
    const w = followerWalk(owner, T(-1, 0), 1, (k, t) => !taken(k, t))!;
    expect(w).not.toBeNull();
    for (let k = 0; k < w.length; k++) expect(taken(k, w[k]!)).toBe(false);
  });

  it('walks round a wall when nothing straight toward him is free', () => {
    // A wall at x = 1, y -2..2 between it (x = -1) and him (x = 2, standing).
    const owner = Array.from({ length: 12 }, () => T(2, 0));
    const wall = (t: Tile): boolean => t.x === 1 && Math.abs(t.y) <= 2;
    const w = followerWalk(owner, T(-1, 0), 1, (_k, t) => !wall(t) && !(t.x === 2 && t.y === 0), true)!;
    expect(w).not.toBeNull();
    expect(w.some(wall)).toBe(false);
    expect(span(w.at(-1)!, T(2, 0))).toBe(1);
  });

  it('keeps up two world tiles a tick in a scene scaled 2x', () => {
    const owner = [0, 2, 4, 6, 6, 6].map((x) => T(x, 0));
    const w = followerWalk(owner, T(-2, 0), 2, () => true)!;
    expect(w.at(-1)).toEqual(T(4, 0));
  });
});

describe('actor follows', () => {
  const strafe = (extra: Record<string, unknown> = {}) => ({
    loop: 12,
    actors: [
      { id: 'me', player: [], at: [3, 2] },
      { id: 'pet', npc: 5, at: [2, 2], follows: 'me', face: 'me', fit: false, ...extra },
    ],
    // He runs back and forth along his row, through the tile beside him.
    steps: [
      { at: 2, actor: 'me', move: { to: [1, 2], run: true } },
      { at: 6, actor: 'me', move: { to: [3, 2], run: true } },
    ],
  });

  it('never shares, crosses or swaps a tile with him, and faces him while standing', () => {
    const r = parseScene(strafe());
    if ('error' in r) throw new Error(r.error);
    const p = createScenePlayer(r.scene, BOSS, DEFS, 0);
    const me = p.keys.get('me'), pet = p.keys.get('pet');
    let seen = 0;
    for (let t = 1; t < 24; t++) {
      const f = p.frame(t);
      const a = f.actors.find((v) => v.key === pet), o = f.actors.find((v) => v.key === me)!;
      if (!a) continue;
      seen++;
      const on = (x: Tile, y: Tile): boolean => x.x === y.x && x.y === y.y;
      expect(on(a.tile, o.tile)).toBe(false);
      expect((o.steps ?? []).some((s) => on(s, a.tile))).toBe(false);
      expect(on(a.tile, o.prevTile) && !on(o.prevTile, o.tile)).toBe(false);
      if (a.moveMode === 'none') expect(a.facing).toBe(me);
    }
    expect(seen).toBe(23);
  });

  it('shows only while its owner does, and is left out when it has nowhere to stand', () => {
    const hidden = parseScene({ ...strafe(), steps: [{ at: 3, hide: ['me'] }, { at: 6, show: ['me'] }] });
    if ('error' in hidden) throw new Error(hidden.error);
    const p = createScenePlayer(hidden.scene, BOSS, DEFS, 0);
    const has = (t: number, id: string): boolean => p.frame(t).actors.some((v) => v.key === p.keys.get(id));
    expect([2, 3, 4, 6].map((t) => has(t, 'pet'))).toEqual([true, false, false, true]);
    // A floor with no tile beside him.
    const r = parseScene(strafe());
    if ('error' in r) throw new Error(r.error);
    const boxed = createScenePlayer(r.scene, { ...BOSS, floor: () => false }, DEFS, 0);
    expect(boxed.frame(4).actors.some((v) => v.key === boxed.keys.get('pet'))).toBe(false);
  });

  it('keeps to followTiles', () => {
    // He stands; the one tile it may use is behind him, not the side tile its `at` names.
    const r = parseScene({ ...strafe({ followTiles: [[3, 1]] }), steps: [] });
    const probe = parseScene({ loop: 12, actors: [{ id: 'x', npc: 5, at: [3, 1] }] });
    if ('error' in r || 'error' in probe) throw new Error('parse');
    const p = createScenePlayer(r.scene, BOSS, DEFS, 0);
    const want = createScenePlayer(probe.scene, BOSS, DEFS, 0).frame(1).actors[0]!.tile;
    for (let t = 0; t < 12; t++) expect(p.frame(t).actors.find((v) => v.key === p.keys.get('pet'))!.tile).toEqual(want);
  });

  it('refuses a follower that walks itself, follows itself or follows a follower', () => {
    const bad = (s: Record<string, unknown>) => 'error' in parseScene(s);
    expect(bad({ ...strafe(), steps: [{ at: 1, actor: 'pet', move: { to: [0, 0] } }] })).toBe(true);
    expect(bad({ loop: 4, actors: [{ id: 'a', npc: 5, at: [0, 0], follows: 'a' }] })).toBe(true);
    expect(bad({ loop: 4, actors: [{ id: 'me', player: [], at: [0, 0] }, { id: 'a', npc: 5, at: [1, 0], follows: 'me' }, { id: 'b', npc: 5, at: [2, 0], follows: 'a' }] })).toBe(true);
    expect(bad({ loop: 4, actors: [{ id: 'me', player: [], at: [0, 0] }, { id: 'a', npc: 5, at: [1, 0], followTiles: [[1, 0]] }] })).toBe(true);
    expect(bad(strafe())).toBe(false);
  });
});
