import { describe, expect, it } from 'vitest';
import { FRAG } from './main';

describe('main fragment shader', () => {
  it('rounds the interpolated packed HSL up by a margin before the banded palette lookup', () => {
    // A constant HSL interpolated across a face lands a little under its integer; truncated bare it stippled.
    expect(FRAG).toContain('palette(int(vHsl + 0.03125))');
    expect(FRAG).not.toContain('palette(int(vHsl))');
  });
});
