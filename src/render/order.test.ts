import { describe, expect, it } from 'vitest';
import { FaceSorter, paintRuns } from './order';

describe('paintRuns', () => {
  it('cuts the opaque stream around the painted player ranges', () => {
    expect(paintRuns([[6, 9], [30, 3]], 40)).toEqual([
      { start: 0, count: 6, painted: false }, { start: 6, count: 9, painted: true },
      { start: 15, count: 15, painted: false }, { start: 30, count: 3, painted: true },
      { start: 33, count: 7, painted: false },
    ]);
  });

  it('has no plain run for a stream that is only a painted model, nor for none', () => {
    expect(paintRuns([[0, 12]], 12)).toEqual([{ start: 0, count: 12, painted: true }]);
    expect(paintRuns([], 0)).toEqual([]);
  });
});

const run = (depth: number[], pri: number[] | null): number[] => {
  const s = new FaceSorter();
  const out = new Int32Array(depth.length);
  const n = s.sort(Int32Array.from(depth), depth.length, 100, pri ? Int8Array.from(pri) : null, out);
  return Array.from(out.subarray(0, n));
};

describe('FaceSorter (ModelUploader.uploadSortedModel)', () => {
  it('without priorities draws far to near, equal depth in face order, skips culled', () => {
    expect(run([10, 50, -1, 50, 30], null)).toEqual([1, 3, 4, 0]);
  });

  it('with priorities walks 0..9, each far to near', () => {
    expect(run([10, 50, 30, 20], [1, 0, 1, 0])).toEqual([1, 3, 2, 0]);
  });

  it('priority 10 faces farther than avg12 go before priority 0, the rest after priority 9', () => {
    // pri 1 faces at 40 and 20: avg12 = 30. pri 10 faces at 60 (before 0) and 25 (after all).
    expect(run([40, 20, 60, 25, 50], [1, 1, 10, 10, 0])).toEqual([2, 4, 0, 1, 3]);
  });

  it('priority 11 continues the stream after 10, checked before 3 against avg34', () => {
    // avg12 = 0 (no pri 1/2) so the stream starts before 0 while depth > 0: all of 10 and 11 go first...
    expect(run([5, 9, 7], [3, 10, 11])).toEqual([1, 2, 0]);
    // ...unless a pri-1 face raises avg12: then pri 11 at 7 waits for avg34 (= 5) before priority 3.
    expect(run([5, 9, 7, 8], [3, 10, 11, 1])).toEqual([1, 3, 2, 0]);
  });

  it('priority 10/11 nearer than every threshold draw last', () => {
    // avg12 40, avg34 30, avg68 (5 + 50) / 2 = 27: the pri-11 face at 1 waits to the end.
    expect(run([5, 1, 50, 40, 30], [6, 11, 8, 1, 3])).toEqual([3, 4, 0, 2, 1]);
    // with no pri 1/2 faces avg12 is 0, so any pri-10/11 face goes before priority 0
    expect(run([5, 1, 50], [6, 11, 8])).toEqual([1, 0, 2]);
  });
});
