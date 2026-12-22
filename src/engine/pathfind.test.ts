import { describe, expect, it } from 'vitest';
import type { Tile } from '../shared';
import { collisionFromMask, createCollisionMap } from './collision';
import { findPath, goalStep, MAX_CHECKPOINTS, naiveStep, sideGoal } from './pathfind';
import { fightCaves } from './testutil';

const T = (x: number, y: number): Tile => ({ x, y, plane: 0 });

describe('player BFS pathfinder (engine.md 3.4)', () => {
  it('walks a straight line as one checkpoint', () => {
    const m = createCollisionMap(0, 0, 50, 50);
    const r = findPath(m, T(10, 10), { kind: 'tile', x: 20, y: 10 });
    expect(r.reached).toBe(true);
    expect(r.checkpoints).toEqual([T(20, 10)]);
  });

  it('prefers diagonals then straight on open ground (shortest path, corner checkpoints)', () => {
    const m = createCollisionMap(0, 0, 50, 50);
    const r = findPath(m, T(10, 10), { kind: 'tile', x: 15, y: 12 });
    expect(r.reached).toBe(true);
    const last = r.checkpoints[r.checkpoints.length - 1]!;
    expect(last).toEqual(T(15, 12));
    expect(r.checkpoints.length).toBeLessThanOrEqual(2);
  });

  it('routes around a wall', () => {
    const m = collisionFromMask(
      [
        '.........',
        '....#....',
        '....#....',
        '....#....',
        '.........',
      ],
      0,
      0,
    );
    const r = findPath(m, T(2, 2), { kind: 'tile', x: 6, y: 2 });
    expect(r.reached).toBe(true);
    // Every step along the corners must be legal.
    let cur = T(2, 2);
    let steps = 0;
    for (const cp of r.checkpoints) {
      while (cur.x !== cp.x || cur.y !== cp.y) {
        const dx = Math.sign(cp.x - cur.x), dy = Math.sign(cp.y - cur.y);
        expect(m.canStep({ ...cur, size: 1 }, dx, dy)).toBe(true);
        cur = T(cur.x + dx, cur.y + dy);
        steps++;
      }
    }
    expect(steps).toBe(6);
  });

  it('falls back to the closest reachable tile when the click is unreachable', () => {
    const m = collisionFromMask(
      [
        '.......',
        '...###.',
        '...#.#.',
        '...###.',
        '.......',
      ],
      0,
      0,
    );
    // (4,2) is walled in on every side; the nearest reachable tiles are the ring around the box.
    const r = findPath(m, T(0, 2), { kind: 'tile', x: 4, y: 2 });
    expect(r.reached).toBe(false);
    expect(r.found).toBe(true);
    const end = r.checkpoints[r.checkpoints.length - 1]!;
    // Distance 2 from the clicked tile, nearest by path: west side (2,2).
    expect(end).toEqual(T(2, 2));
  });

  it('does not move when nothing is reachable within the fallback window', () => {
    const m = collisionFromMask(['###', '#.#', '###'], 0, 0);
    const r = findPath(m, T(1, 1), { kind: 'tile', x: 40, y: 40 });
    expect(r.found).toBe(false);
    expect(r.checkpoints).toEqual([]);
  });

  it('stays put when the closest reachable tile is the start', () => {
    const m = collisionFromMask(['###', '#.#', '###'], 0, 0);
    const r = findPath(m, T(1, 1), { kind: 'tile', x: 5, y: 1 });
    expect(r.found).toBe(true);
    expect(r.checkpoints).toEqual([]);
  });

  it('keeps only the first 25 checkpoints of a long zigzag', () => {
    // Serpentine corridors force a corner every few tiles.
    const rows: string[] = [];
    for (let i = 0; i < 61; i++) {
      if (i % 2 === 0) rows.push('.'.repeat(5));
      else rows.push(i % 4 === 1 ? '####.' : '.####');
    }
    const m = collisionFromMask(rows.reverse(), 0, 0);
    const r = findPath(m, T(0, 0), { kind: 'tile', x: 0, y: 60 });
    expect(r.checkpoints).toHaveLength(MAX_CHECKPOINTS);
    expect(r.reached).toBe(true);
  });

  it('targets melee-reach tiles of an npc footprint, not its tiles', () => {
    const m = createCollisionMap(0, 0, 60, 60);
    const jad = { x: 20, y: 20, plane: 0, size: 5 };
    const r = findPath(m, T(10, 22), { kind: 'area', area: jad });
    expect(r.reached).toBe(true);
    expect(r.checkpoints[r.checkpoints.length - 1]).toEqual(T(19, 22));
  });

  it('reaches an npc standing on walk-blocked tiles (the loc under Ocellus P4), but not across a wall', () => {
    const m = createCollisionMap(0, 0, 60, 60);
    const boss = { x: 20, y: 20, plane: 0, size: 3 };
    for (let x = 20; x < 23; x++) for (let y = 20; y < 23; y++) m.add(x, y, 0, 0x100);
    const r = findPath(m, T(21, 30), { kind: 'area', area: boss });
    expect(r.reached).toBe(true);
    expect(r.checkpoints[r.checkpoints.length - 1]).toEqual(T(21, 23));
    // A wall along his whole north side: the route goes round to another side.
    for (let x = 20; x < 23; x++) m.add(x, 23, 0, 0x20);
    const w = findPath(m, T(21, 30), { kind: 'area', area: boss });
    expect(w.reached).toBe(true);
    const end = w.checkpoints[w.checkpoints.length - 1]!;
    expect(end.y).toBeLessThan(23);
  });

  it('crosses the Fight Caves', () => {
    const m = fightCaves();
    const r = findPath(m, T(2407, 5103), { kind: 'tile', x: 2380, y: 5070 });
    expect(r.reached).toBe(true);
  });
});

describe('naive npc step (engine.md 4)', () => {
  it('steps diagonally, then x, then y, and stops inside the footprint span', () => {
    const m = collisionFromMask(['.....', '.....', '.....'], 0, 0);
    expect(naiveStep(m, { x: 0, y: 0, plane: 0, size: 1 }, 3, 2)).toEqual([1, 1]);
    expect(naiveStep(m, { x: 0, y: 0, plane: 0, size: 3 }, 4, 1)).toEqual([1, 0]);
    expect(naiveStep(m, { x: 0, y: 0, plane: 0, size: 3 }, 1, 1)).toBeNull();
  });

  it('falls back to a cardinal step when the diagonal is blocked and stays when snagged', () => {
    const m = collisionFromMask(['.#...', '.....', '.....'], 0, 0);
    // From (0,1) toward (2,2): diagonal to (1,2) is blocked -> x step.
    expect(naiveStep(m, { x: 0, y: 1, plane: 0, size: 1 }, 2, 2)).toEqual([1, 0]);
    const wall = collisionFromMask(['.#', '.#', '.#'], 0, 0);
    expect(naiveStep(wall, { x: 0, y: 1, plane: 0, size: 1 }, 1, 1)).toBeNull();
  });
});

describe('goal of an npc walking against a tile', () => {
  // tiles between the footprint's span [g, g + n - 1] and tile 0 on one axis; 0 when the span holds it
  const gap = (g: number, n: number): number => Math.max(g, -(g + n - 1), 0);

  it('puts the footprint next to the tile, never on it, from every direction and size', () => {
    for (let n = 1; n <= 4; n++) {
      for (let x = -12; x <= 12; x++) {
        for (let y = -12; y <= 12; y++) {
          if (x > -n && x <= 0 && y > -n && y <= 0) continue; // standing on the tile
          const [gx, gy] = sideGoal(x, y, n, 0, 0);
          expect(Math.max(gap(gx, n), gap(gy, n)), `size ${n} from (${x}, ${y}) -> (${gx}, ${gy})`).toBe(1);
        }
      }
    }
  });

  it('walks a size 3 body down its column to the side of the tile it is on and stops there', () => {
    const m = collisionFromMask(Array.from({ length: 12 }, () => '.........'), 0, 0);
    const body = { x: 6, y: 9, plane: 0, size: 3 };
    for (let i = 0; i < 20; i++) {
      const [gx, gy] = sideGoal(body.x, body.y, 3, 2, 2);
      const step = goalStep(m, body, gx, gy);
      if (!step) break;
      body.x += step[0];
      body.y += step[1];
    }
    expect([body.x, body.y]).toEqual([2, 3]);
  });

  it('slides a size 3 body along a pillar face when its diagonal and straight x steps are blocked, and stands level with the goal row', () => {
    // a 3x3 pillar at x 3-5, y 4-6 (rows run from y 9 down to y 0)
    const m = collisionFromMask(['..............', '..............', '..............', '...###........', '...###........', '...###........', '..............', '..............', '..............', '..............'], 0, 0);
    const body = { x: 6, y: 5, plane: 0, size: 3 };
    // the player is past the pillar one row below the body's bottom row: the goal row is the player's row
    const [gx, gy] = sideGoal(body.x, body.y, 3, 1, 4);
    expect([gx, gy]).toEqual([2, 4]);
    expect(m.canStep(body, -1, -1)).toBe(false);
    expect(m.canStep(body, -1, 0)).toBe(false);
    expect(goalStep(m, body, gx, gy)).toEqual([0, -1]);
    // on the goal row there is nothing to slide to
    const [lx, ly] = sideGoal(body.x, body.y, 3, 1, 5);
    expect(goalStep(m, body, lx, ly)).toBeNull();
  });
});
