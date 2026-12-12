import { describe, expect, it } from 'vitest';
import { equalPower, equalPowerCurve } from './fade';

describe('equal-power crossfade', () => {
  it('keeps out^2 + in^2 constant at equal levels and ends at the levels', () => {
    for (let i = 0; i <= 100; i++) {
      const g = equalPower(i / 100);
      expect(g.out * g.out + g.in * g.in).toBeCloseTo(1, 12);
    }
    expect(equalPower(0)).toEqual({ out: 1, in: 0 });
    const end = equalPower(1, 0.8, 0.4);
    expect(end.out).toBeCloseTo(0, 12);
    expect(end.in).toBeCloseTo(0.4, 12);
    // Midway each side is at 1/sqrt(2) of its level (-3 dB), not 1/2.
    expect(equalPower(0.5, 1, 0.5).in).toBeCloseTo(0.5 / Math.SQRT2, 12);
  });

  it('clamps progress outside 0..1', () => {
    expect(equalPower(-1)).toEqual(equalPower(0));
    expect(equalPower(2)).toEqual(equalPower(1));
  });

  it('curves start and end on the levels and move one way', () => {
    const up = equalPowerCurve(301, 0.6, true);
    const down = equalPowerCurve(301, 0.6, false);
    expect(up[0]).toBe(0);
    expect(up[300]).toBeCloseTo(0.6, 6);
    expect(down[0]).toBeCloseTo(0.6, 6);
    expect(down[300]).toBeCloseTo(0, 6);
    for (let i = 1; i < 301; i++) {
      expect(up[i]!).toBeGreaterThan(up[i - 1]!);
      expect(down[i]!).toBeLessThan(down[i - 1]!);
      expect(up[i]! ** 2 + down[i]! ** 2).toBeCloseTo(0.36, 5);
    }
    expect(equalPowerCurve(1, 1, true).length).toBe(2);
  });
});
