import { describe, expect, it } from 'vitest';
import { LOOT, beamTint, bobAt, dropAt, landedAt, orbitAt, smooth } from './loot';

describe('loot motion', () => {
  const o = { x: 10, y: 20, radius: 3, period: 400, phase: 0 };
  const p = [0, 0, 0];

  it('orbits a circle: a quarter turn each quarter period, the radius kept', () => {
    orbitAt(o, 0, p);
    expect(p[0]).toBeCloseTo(13);
    expect(p[1]).toBeCloseTo(20);
    orbitAt(o, 100, p);
    expect(p[0]).toBeCloseTo(10);
    expect(p[1]).toBeCloseTo(23);
    orbitAt(o, 200, p);
    expect(p[0]).toBeCloseTo(7);
    expect(p[1]).toBeCloseTo(20);
    for (const c of [0, 37, 151, 399]) {
      orbitAt(o, c, p);
      expect(Math.hypot(p[0]! - 10, p[1]! - 20)).toBeCloseTo(3);
    }
  });

  it('starts ahead by its phase, turns the other way for a negative period, repeats each period', () => {
    orbitAt({ ...o, phase: 0.25 }, 0, p);
    expect([p[0], p[1]]).toEqual([expect.closeTo(10), expect.closeTo(23)]);
    orbitAt({ ...o, period: -400 }, 100, p);
    expect(p[1]).toBeCloseTo(17);
    orbitAt(o, 37, p);
    const a = [p[0], p[1]];
    orbitAt(o, 437, p);
    expect(p[0]).toBeCloseTo(a[0]!);
    expect(p[1]).toBeCloseTo(a[1]!);
  });

  it('bobs about its height within its amplitude', () => {
    const b = { amp: 10, period: 150, phase: 0 };
    expect(bobAt(b, 0)).toBeCloseTo(0);
    expect(bobAt(b, 37.5)).toBeCloseTo(10);
    expect(bobAt(b, 112.5)).toBeCloseTo(-10);
  });

  it('throws an item from the actor onto its tile, bounces once, then rests', () => {
    const d = { x: 4, y: 4, height: 100, start: 1000 };
    expect(dropAt(d, 8, 6, 24, 150, 999, p)).toBe(false);
    dropAt(d, 8, 6, 24, 150, 1000, p);
    expect(p).toEqual([4, 4, 100]);
    dropAt(d, 8, 6, 24, 150, 1000 + LOOT.fall / 2, p);
    expect(p[0]).toBeGreaterThan(4);
    expect(p[0]).toBeLessThan(8);
    // Over the straight line at the middle: the arc.
    expect(p[2]).toBeGreaterThan((100 + 24) / 2 + 100);
    dropAt(d, 8, 6, 24, 150, landedAt(d), p);
    expect(p).toEqual([8, 6, 24]);
    dropAt(d, 8, 6, 24, 150, landedAt(d) + LOOT.bounce / 2, p);
    expect(p[2]).toBeGreaterThan(24);
    dropAt(d, 8, 6, 24, 150, landedAt(d) + LOOT.bounce + 5, p);
    expect(p).toEqual([8, 6, 24]);
  });

  it('eases 0..1', () => {
    expect([smooth(-1), smooth(0), smooth(0.5), smooth(1), smooth(3)]).toEqual([0, 0, 0.5, 1, 1]);
  });

  it('tints an item with its beam hue (0..63), a lift and the saturation left alone', () => {
    expect(beamTint(255, 0, 0)).toEqual({ h: 0, s: -1, l: LOOT.tintLight, amount: LOOT.tintAmount });
    expect(beamTint(0, 255, 0).h).toBe(21);
    expect(beamTint(0, 0, 255).h).toBe(43);
    expect(beamTint(176, 96, 255).h).toBeGreaterThan(43);
    expect(beamTint(176, 96, 255).h).toBeLessThanOrEqual(63);
    expect(beamTint(90, 90, 90).h).toBe(0);
  });
});
