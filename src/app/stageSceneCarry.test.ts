import { describe, expect, it } from 'vitest';
import { carriesOver, parseScene, type StageScene } from './stageScene';

const GROUND = { from: [3280, 3035, 0], size: [92, 76], place: [3326, 3068], view: 0 } as const;
const SHOWN: StageScene = { loop: 12, ground: GROUND, actors: [{ id: 'p0', player: [], at: [0, 8] }] };
const NEXT: StageScene = { ...SHOWN, loop: 24, carry: true, camera: { from: [[-9, 8], [9, 10]], to: [[-25, 10], [25, 10]], ticks: 16 } };

describe('scene carry', () => {
  it('parses carry as a boolean only', () => {
    expect('scene' in parseScene({ loop: 4, carry: true })).toBe(true);
    expect(parseScene({ loop: 4, carry: 1 })).toEqual({ error: 'carry: a boolean' });
  });

  it('carries over on the same ground, scale and pitch', () => {
    expect(carriesOver(SHOWN, NEXT)).toBe(true);
    // An equal ground built anew (the host sends JSON) still matches.
    expect(carriesOver(SHOWN, { ...NEXT, ground: { ...GROUND, from: [3280, 3035, 0], view: undefined } })).toBe(true);
  });

  it('does not carry without carry, onto other ground or from nothing', () => {
    expect(carriesOver(SHOWN, { ...NEXT, carry: false })).toBe(false);
    expect(carriesOver(SHOWN, { ...NEXT, ground: { ...GROUND, size: [92, 75] } })).toBe(false);
    expect(carriesOver(SHOWN, { ...NEXT, ground: { ...GROUND, place: [3326, 3069] } })).toBe(false);
    expect(carriesOver(SHOWN, { ...NEXT, ground: { ...GROUND, view: 1 } })).toBe(false);
    expect(carriesOver({ ...SHOWN, ground: undefined }, { ...NEXT, ground: undefined })).toBe(false);
    expect(carriesOver(SHOWN, { ...NEXT, scale: 2 })).toBe(false);
    expect(carriesOver(SHOWN, { ...NEXT, pitch: 600 })).toBe(false);
    expect(carriesOver(null, NEXT)).toBe(false);
    expect(carriesOver(SHOWN, null)).toBe(false);
  });
});
