import { describe, expect, it } from 'vitest';
import { imdct, lookup1Values } from './vorbis';

/** The Vorbis I definition, O(N^2): y[n] = sum X[k] cos(2 pi / N (n + 1/2 + N/4)(k + 1/2)). */
function slowImdct(x: Float64Array, n: number): Float64Array {
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = 0; k < n / 2; k++) s += x[k]! * Math.cos(((2 * Math.PI) / n) * (i + 0.5 + n / 4) * (k + 0.5));
    y[i] = s;
  }
  return y;
}

describe('vorbis', () => {
  it.each([64, 256, 2048])('fast IMDCT matches the definition at N = %i', (n) => {
    let seed = 12345;
    const rand = (): number => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
    const x = Float64Array.from({ length: n / 2 }, rand);
    const want = slowImdct(x, n);
    const got = new Float64Array(n);
    imdct(x, got, n);
    let err = 0;
    for (let i = 0; i < n; i++) err = Math.max(err, Math.abs(got[i]! - want[i]!));
    expect(err).toBeLessThan(1e-9 * n);
  });

  it('lookup1Values is the largest r with r^dims <= entries', () => {
    expect(lookup1Values(81, 4)).toBe(3);
    expect(lookup1Values(80, 4)).toBe(2);
    expect(lookup1Values(1, 2)).toBe(1);
    expect(lookup1Values(625, 4)).toBe(5);
  });
});
