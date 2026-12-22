import { describe, expect, it } from 'vitest';
import { Collision, type Area } from '../shared';
import { areaDistance, buildCollision, collisionFromMask, createCollisionMap, inMeleeDistance } from './collision';
import { emptySquare, fightCaves, fightCavesMask, locDef } from './testutil';

const A = (x: number, y: number, size = 1): Area => ({ x, y, plane: 0, size });

describe('collision flags from map + locs (engine.md 3.6, jad.md 8)', () => {
  const region = 9551; // base (2368, 5056)
  const bx = 2368, by = 5056;

  it('blocks terrain tiles with settings bit 1 and treats outside as blocked', () => {
    const sq = emptySquare(region);
    sq.settings[(0 << 12) | (5 << 6) | 7] = 1;
    const m = buildCollision([sq], () => undefined);
    expect(m.flags(bx + 5, by + 7, 0) & Collision.Floor).toBeTruthy();
    expect(m.flags(bx + 5, by + 8, 0)).toBe(0);
    expect(m.flags(bx - 1, by, 0) & Collision.BlockMovementFull).toBeTruthy();
    expect(m.width).toBe(64);
  });

  it('moves bridge columns down a plane', () => {
    const sq = emptySquare(region);
    sq.settings[(1 << 12) | (3 << 6) | 3] = 2 | 1; // bridge flag + blocked on plane 1
    const m = buildCollision([sq], () => undefined);
    expect(m.flags(bx + 3, by + 3, 0) & Collision.Floor).toBeTruthy();
    expect(m.flags(bx + 3, by + 3, 1)).toBe(0);
  });

  it('blocks rotated loc footprints (shape 10) and ignores interact type 0', () => {
    const sq = emptySquare(region, [
      { id: 1, x: bx + 10, y: by + 10, plane: 0, shape: 10, rotation: 1 },
      { id: 2, x: bx + 20, y: by + 20, plane: 0, shape: 10, rotation: 0 },
    ]);
    const defs = new Map([
      [1, locDef(1, { sizeX: 3, sizeY: 1 })],
      [2, locDef(2, { interactType: 0 })],
    ]);
    const m = buildCollision([sq], (id) => defs.get(id));
    // 3x1 rotated a quarter turn = 1x3.
    for (let j = 0; j < 3; j++) expect(m.flags(bx + 10, by + 10 + j, 0) & Collision.Object).toBeTruthy();
    expect(m.flags(bx + 11, by + 10, 0)).toBe(0);
    expect(m.flags(bx + 10, by + 10, 0) & Collision.LosFull).toBeTruthy();
    expect(m.flags(bx + 20, by + 20, 0)).toBe(0);
  });

  it('adds wall bits on both sides of a straight wall and LoS bits when it blocks projectiles', () => {
    const sq = emptySquare(region, [{ id: 1, x: bx + 5, y: by + 5, plane: 0, shape: 0, rotation: 0 }]);
    const m = buildCollision([sq], () => locDef(1));
    expect(m.flags(bx + 5, by + 5, 0)).toBe(Collision.WallWest | Collision.LosWest);
    expect(m.flags(bx + 4, by + 5, 0)).toBe(Collision.WallEast | Collision.LosEast);
    expect(m.canStep(A(bx + 4, by + 5), 1, 0)).toBe(false);
    expect(m.canStep(A(bx + 5, by + 5), -1, 0)).toBe(false);
    expect(m.canStep(A(bx + 5, by + 5), 0, 1)).toBe(true);
    expect(m.hasLineOfSight(A(bx + 2, by + 5), A(bx + 8, by + 5))).toBe(false);
  });

  it('blocks floor decoration only with interact type 1 (sulphur vents)', () => {
    const sq = emptySquare(region, [
      { id: 11851, x: bx + 1, y: by + 1, plane: 0, shape: 22, rotation: 0 },
      { id: 11847, x: bx + 2, y: by + 1, plane: 0, shape: 22, rotation: 0 },
    ]);
    const defs = new Map([
      [11851, locDef(11851, { interactType: 1 })],
      [11847, locDef(11847, { interactType: 2 })],
    ]);
    const m = buildCollision([sq], (id) => defs.get(id));
    expect(m.flags(bx + 1, by + 1, 0)).toBe(Collision.FloorDecoration);
    expect(m.flags(bx + 2, by + 1, 0)).toBe(0);
  });

  it('reproduces the jad.md Fight Caves mask counts', () => {
    const { rows, baseX } = fightCavesMask();
    expect(rows).toHaveLength(58);
    expect(baseX).toBe(2370);
    const m = fightCaves();
    let walkable = 0;
    for (let x = 2370; x <= 2425; x++) for (let y = 5061; y <= 5118; y++) if (m.flags(x, y, 0) === 0) walkable++;
    expect(walkable).toBe(2224);
  });
});

describe('steps (WorldArea.canTravelInDirection)', () => {
  const m = collisionFromMask(
    [
      '.....',
      '..#..',
      '.....',
    ],
    0,
    0,
  );

  it('stops a size-1 actor from cutting a corner past a blocked tile', () => {
    // (2,1) is blocked. From (1,0) going NE would pass it on the east side.
    expect(m.canStep(A(1, 0), 1, 1)).toBe(false);
    expect(m.canStep(A(1, 2), 1, -1)).toBe(false);
    expect(m.canStep(A(0, 0), 1, 1)).toBe(true);
  });

  it('checks the whole entering column for large actors', () => {
    const big = createCollisionMap(0, 0, 20, 20);
    big.add(10, 7, 0, Collision.Object);
    // 5x5 at (5,3): entering column x=10 spans y 3..7, which contains the block.
    expect(big.canStep(A(5, 3, 5), 1, 0)).toBe(false);
    expect(big.canStep(A(5, 2, 5), 1, 0)).toBe(true);
    // Diagonal NE from (5,2): entering column x=10 spans y 3..7 again.
    expect(big.canStep(A(5, 2, 5), 1, 1)).toBe(false);
    expect(big.canStep(A(5, 9, 5), -1, -1)).toBe(true);
  });
});

describe('distance, melee range and line of sight', () => {
  it('measures Chebyshev edge to edge and side-touching melee range', () => {
    const jad = A(10, 10, 5);
    expect(areaDistance(A(16, 12), jad)).toBe(2);
    expect(areaDistance(A(15, 15), jad)).toBe(1);
    expect(inMeleeDistance(A(15, 12), jad)).toBe(true);
    expect(inMeleeDistance(A(15, 15), jad)).toBe(false); // diagonal corner
    expect(inMeleeDistance(A(12, 12), jad)).toBe(false); // under
  });

  it('sees past nothing and is blocked by a LoS-full tile on the line', () => {
    const m = collisionFromMask(['..........', '....#.....', '..........'], 0, 0);
    expect(m.hasLineOfSight(A(0, 1), A(9, 1))).toBe(false);
    expect(m.hasLineOfSight(A(0, 0), A(9, 0))).toBe(true);
    // A large target is visible if any facing edge tile is.
    expect(m.hasLineOfSight(A(0, 2), A(7, 1))).toBe(false);
    expect(m.hasLineOfSight(A(0, 2), A(7, 0, 3))).toBe(true);
  });

  it('is not symmetric (safespot geometry)', () => {
    const m = collisionFromMask(
      [
        '.......',
        '.......',
        '..#....',
        '.......',
      ],
      0,
      0,
    );
    // Walk the line both ways; the Bresenham rounding differs with direction.
    let asymmetric = false;
    for (let x1 = 0; x1 < 7; x1++) for (let y1 = 0; y1 < 4; y1++) for (let x2 = 0; x2 < 7; x2++) for (let y2 = 0; y2 < 4; y2++) {
      if (m.flags(x1, y1, 0) || m.flags(x2, y2, 0)) continue;
      if (m.hasLineOfSight(A(x1, y1), A(x2, y2)) !== m.hasLineOfSight(A(x2, y2), A(x1, y1))) asymmetric = true;
    }
    expect(asymmetric).toBe(true);
  });

  describe('sight ray (closest tiles of the two footprints)', () => {
    const m = collisionFromMask(
      [
        '..........',
        '..........',
        '..........',
        '....##....',
        '....##....',
        '..........',
        '..........',
        '..........',
      ],
      0,
      0,
    );

    it('follows one ray to the nearest tile of a big footprint where the tile pair search finds no line', () => {
      // the tile pair search finds no line for this placement; the ray from (0, 0) to the monster's nearest tile (5, 6) is clear
      expect(m.hasLineOfSight(A(5, 6, 2), A(0, 0))).toBe(false);
      expect(m.hasSightRay(A(0, 0), A(5, 6, 2))).toBe(true);
    });

    it('is blocked by a line-of-sight tile on the ray, but not by the full block of the tile it ends on', () => {
      expect(m.hasSightRay(A(0, 3), A(9, 3))).toBe(false);
      expect(m.hasSightRay(A(3, 3), A(4, 3))).toBe(true);
    });
  });
});
