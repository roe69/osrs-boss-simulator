import { describe, expect, it } from 'vitest';
import { sceneProps, scenePoint, sceneSnap, sceneTile } from './stageScene';

const slot = (size: number, orientation: number) => ({ tile: { x: 100, y: 100, plane: 0 }, size, orientation });

describe('scene snap', () => {
  it('is nothing beside a slot of odd size', () => {
    for (const o of [0, 512, 1024, 1536]) {
      const s = sceneSnap(slot(5, o));
      expect(s.x).toBeCloseTo(0);
      expect(s.z).toBeCloseTo(0);
    }
  });

  it('is the half tile the drawn tiles sit off their exact points beside an even slot, on every way', () => {
    for (const o of [0, 512, 1024, 1536]) {
      const a = slot(2, o), s = sceneSnap(a);
      // Across the slot only: row 0 lies clear/2 + 1/2 out, a tile's middle for either parity.
      expect(Math.abs(s.x)).toBeCloseTo(64);
      expect(s.z).toBeCloseTo(0);
      // Every tile is off by the same amount: scene x 3 is drawn 3 tiles right of x 0's drawn tile.
      const t0 = sceneTile(a, [0, 0]), t3 = sceneTile(a, [3, 0]);
      const p0 = scenePoint(a, [0, 0]), p3 = scenePoint(a, [3, 0]);
      expect(t3.x - p3.x).toBeCloseTo(t0.x - p0.x);
      expect(t3.y - p3.y).toBeCloseTo(t0.y - p0.y);
    }
  });

  it('moves every prop sceneProps fits by it', () => {
    const scene = { loop: 4, frame: [[-2, 0], [2, 1]] as [number, number][] };
    const plain = sceneProps(scene, 2, 1);
    const moved = sceneProps(scene, 2, 1, undefined, undefined, { x: 64, z: -64 });
    moved.forEach((p, i) => {
      expect(p.x - plain[i]!.x).toBe(64);
      expect(p.z - plain[i]!.z).toBe(-64);
    });
  });
});
