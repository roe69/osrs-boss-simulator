import { describe, expect, it } from 'vitest';
import type { Tile } from '../shared';
import { SIZE } from './lobbyExtents.fixture';
import {
  PLAYER_SEQS, besideBossTiles, createScenePlayer, sceneClash, sceneManifest,
  type SceneActor, type SceneAnchor, type SceneDefs, type SceneStep, type StageScene,
} from './stageScene';

const DEFS: SceneDefs = {
  // 4151 is a weapon (wear position 3) with its own walk and run seqs.
  obj: (id) => (id === 4151 ? { wearPos1: 3, wearPos2: -1, wearPos3: -1 } : undefined),
  npc: () => undefined,
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
  bas: (id) => (id === 4151 ? { turn: 823, walk: 1660, walkBack: 1660, walkLeft: 1660, walkRight: 1660, run: 1661 } : undefined),
};

const SIZES = [...new Set(Object.values(SIZE))].sort((a, b) => a - b);
const BIGGEST = SIZES[SIZES.length - 1]!;
const at = (x: number, y: number): Tile => ({ x, y, plane: 0 });

// A crowd fighting the boss: melee beside it (own tiles picking west, south, east...), ranged at a distance, each
// ranged player in a column of its own.
const MELEE_AT: [number, number][] = [[-4, -1], [0, 0], [4, -1], [-4, 0], [4, 0]];
const RANGED_AT: [number, number][] = [[-4, 2], [4, 2], [-2, 3], [2, 3], [-6, 2], [6, 2]];
function crowd(melee: number, ranged: number): StageScene {
  const actors: SceneActor[] = [];
  for (let i = 0; i < melee; i++) actors.push({ id: `m${i}`, player: [4151], at: MELEE_AT[i % MELEE_AT.length]!, beside: 'boss' });
  for (let i = 0; i < ranged; i++) actors.push({ id: `r${i}`, player: [], at: RANGED_AT[i]!, face: 'boss' });
  return { loop: 20, fixed: true, scale: 1, actors };
}
const anchor = (orientation: number): SceneAnchor => ({ tile: at(200, 200), size: 3, orientation, key: 'n1', attackSeq: 5, scale: 1, clear: BIGGEST });

describe('a stage crowd round every lobby boss size', () => {
  it('lists the lobby sizes from 1 up', () => {
    expect(SIZES[0]).toBe(1);
    expect(BIGGEST).toBeGreaterThanOrEqual(7);
  });

  for (const [melee, ranged] of [[5, 4], [9, 0], [3, 6], [7, 2]] as const) {
    for (const orientation of [0, 512, 1536, 300]) {
      it(`gives ${melee} melee and ${ranged} ranged players tiles of their own (facing ${orientation})`, () => {
        const s = crowd(melee, ranged);
        const a = anchor(orientation);
        const p = createScenePlayer(s, a, DEFS, 0);
        for (const size of SIZES) {
          p.bind({ key: 'n2', attackSeq: 5, size });
          const tiles = p.frame(size).actors.map((v) => v.tile);
          const cx = a.tile.x + a.size / 2, cy = a.tile.y + a.size / 2;
          const x0 = Math.round(cx - size / 2), y0 = Math.round(cy - size / 2);
          for (let i = 0; i < tiles.length; i++) {
            const t = tiles[i]!;
            expect(t.x >= x0 && t.x < x0 + size && t.y >= y0 && t.y < y0 + size, `size ${size}: ${s.actors![i]!.id} under the boss`).toBe(false);
            // A player-sized boss is not hidden behind a melee player.
            if (size === 1 && s.actors![i]!.beside) expect(sceneClash(t, at(x0, y0), orientation), `${s.actors![i]!.id} hides the boss`).toBe(false);
            for (let j = i + 1; j < tiles.length; j++) {
              expect(sceneClash(t, tiles[j]!, orientation), `size ${size}: ${s.actors![i]!.id} and ${s.actors![j]!.id} overlap`).toBe(false);
            }
          }
        }
      });
    }
  }

  it('puts melee on the side tiles first, spread to the sides their own tiles are on', () => {
    // A size 5 boss at 100..104 facing south: west, south and east side tiles.
    const got = besideBossTiles(at(100, 100), 5, 0, [at(90, 101), at(102, 90), at(110, 101)], []);
    expect(got.map((g) => g.tile)).toEqual([at(99, 101), at(102, 99), at(105, 101)]);
    // Each faces the footprint's centre: about east, north and west.
    got.forEach((g, i) => expect(Math.abs(g.orientation - [1536, 1024, 512][i]!)).toBeLessThan(128));
    // Two on one side of a size 1 boss: the second goes round, never on the first.
    const two = besideBossTiles(at(100, 100), 1, 0, [at(95, 100), at(95, 100)], []).map((g) => g.tile);
    expect(two[0]).toEqual(at(99, 100));
    expect(sceneClash(two[0]!, two[1]!, 0)).toBe(false);
  });
});

describe('a fixed scene\'s melee walk to the new boss', () => {
  const C = 30;
  const scene = (steps: SceneStep[]): StageScene => ({
    loop: 20, fixed: true, scale: 1,
    actors: [{ id: 'm', player: [4151], at: [-4, -1], beside: 'boss' }, { id: 'r', player: [], at: [3, 2], face: 'boss' }],
    steps,
  });
  const SOUTH: SceneAnchor = { tile: at(100, 100), size: 1, orientation: 0, key: 'n1', attackSeq: 5, scale: 1, clear: 7 };

  it('runs there a tile or two a tick, facing the way it goes, instead of snapping', () => {
    const p = createScenePlayer(scene([]), SOUTH, DEFS, 0);
    const before = p.frame(3).actors[0]!.tile;
    expect(before).toEqual(at(99, 100));
    p.bind({ key: 'n2', attackSeq: 6, size: 7 }, 3);
    // Still where it stood on the bind tick.
    expect(p.frame(3).actors[0]!).toMatchObject({ tile: before, moveMode: 'none' });
    const trail: Tile[] = [];
    let t = 4;
    for (; t < 20; t++) {
      const v = p.frame(t).actors[0]!;
      if (v.moveMode === 'none') break;
      expect(v.moveMode).toBe('run');
      expect(v.facing).toBeNull();
      expect(Math.max(Math.abs(v.tile.x - v.prevTile.x), Math.abs(v.tile.y - v.prevTile.y))).toBeLessThanOrEqual(2);
      trail.push(v.tile);
    }
    expect(trail.length).toBeGreaterThan(0);
    const end = p.frame(t).actors[0]!;
    // The 7x7 boss covers 97..103: next to its west side.
    expect(end.tile.x).toBe(96);
    expect(end.tile).toEqual(trail[trail.length - 1]);
    // Its first steps head west (south-west first, the client's diagonal-first line).
    expect([256, 512]).toContain(p.frame(4).actors[0]!.orientation);
    // Its weapon's movement seqs.
    expect(end.appearance).toMatchObject({ walkSeq: 1660, runSeq: 1661, standSeq: PLAYER_SEQS.stand });
    // The ranged player did not move: no walk.
    expect(p.frame(4).actors[1]!.moveMode).toBe('none');
    // No click cross for a re-placement.
    expect(p.frame(4).sprites).toEqual([]);
  });

  it('walks a short way one tile a tick', () => {
    const p = createScenePlayer(scene([]), SOUTH, DEFS, 0);
    p.bind({ key: 'n2', attackSeq: 6, size: 3 }, 0);
    expect(p.frame(1).actors[0]).toMatchObject({ moveMode: 'walk', tile: at(98, 99) });
    expect(p.frame(2).actors[0]!.moveMode).toBe('none');
  });

  it('holds its attacks, their hits and projectiles until it is there, then swings again', () => {
    const steps: SceneStep[] = [];
    for (let k = 0; k < 20; k += 4) {
      steps.push({ at: k, actor: 'm', seq: 1658 }, { at: (k + 1) % 20, actor: 'boss', by: 'm', hit: { amount: 7 } });
      steps.push({ at: k, actor: 'r', projectile: { id: 1, to: 'boss', ticks: 2 } });
    }
    const p = createScenePlayer(scene(steps), SOUTH, DEFS, 0);
    expect(p.frame(1).splats.length).toBe(1);
    p.bind({ key: 'n2', attackSeq: 6, size: 9 }, 2);
    let arrive = 3;
    while (p.frame(arrive).actors[0]!.moveMode !== 'none') {
      const f = p.frame(arrive);
      expect(f.actors[0]!.actionSeq).toBeNull();
      expect(f.splats.filter((s) => s.startCycle > 2 * C)).toEqual([]);
      arrive++;
    }
    expect(arrive).toBeGreaterThan(4);
    // The ranged player kept shooting through the walk.
    expect(p.frame(4).projectiles.length).toBeGreaterThan(0);
    // Its next swing after arriving plays, and the hit after it shows.
    const swing = Math.ceil(arrive / 4) * 4;
    expect(p.frame(swing).actors[0]!.actionSeq).toEqual({ seqId: 1658, startCycle: swing * C });
    expect(p.frame(swing + 1).splats.some((s) => s.startCycle === (swing + 1) * C)).toBe(true);
  });

  it('loads the weapon\'s movement seqs', () => {
    expect(sceneManifest(scene([]), [], DEFS.bas).seqs).toEqual(expect.arrayContaining([1660, 1661]));
  });
});
