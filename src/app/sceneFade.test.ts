import { describe, expect, it } from 'vitest';
import { SCENE_FADE, fadeSwapReady, sceneFadeOpacity } from './sceneFade';
import { embedCommand } from './embed';

describe('scene fade swap', () => {
  it('fades the copy from 1 to 0 in about half a second, eased at both ends', () => {
    expect(sceneFadeOpacity(0)).toBe(1);
    expect(sceneFadeOpacity(-50)).toBe(1);
    expect(sceneFadeOpacity(SCENE_FADE.ms / 2)).toBeCloseTo(0.5, 5);
    expect(sceneFadeOpacity(SCENE_FADE.ms)).toBe(0);
    expect(sceneFadeOpacity(SCENE_FADE.ms * 3)).toBe(0);
    // Slow at the start and the end, never back up.
    expect(1 - sceneFadeOpacity(SCENE_FADE.ms * 0.1)).toBeLessThan(0.05);
    let last = 1;
    for (let ms = 0; ms <= SCENE_FADE.ms; ms += 10) {
      const o = sceneFadeOpacity(ms);
      expect(o).toBeLessThanOrEqual(last);
      last = o;
    }
    // The whole swap (two held frames at 60 fps, then the fade) is 0.4-0.6 s.
    const total = SCENE_FADE.frames * (1000 / 60) + SCENE_FADE.ms;
    expect(total).toBeGreaterThanOrEqual(400);
    expect(total).toBeLessThanOrEqual(600);
  });

  it('reads swap: fade on a sim:scene, and nothing else as a swap', () => {
    const scene = { loop: 2 };
    expect(embedCommand({ type: 'sim:scene', scene, swap: 'fade' })).toEqual({ type: 'sim:scene', scene, swap: 'fade' });
    expect(embedCommand({ type: 'sim:scene', scene, swap: 'glow' })).toEqual({ type: 'sim:scene', scene });
    expect(embedCommand({ type: 'sim:scene', scene })).toEqual({ type: 'sim:scene', scene });
    // Clearing the stage dissolves too (the next card may have no scene).
    expect(embedCommand({ type: 'sim:scene', scene: null, swap: 'fade' })).toEqual({ type: 'sim:scene', scene: null, swap: 'fade' });
  });

  it('reads swap: fade on a sim:empty', () => {
    expect(embedCommand({ type: 'sim:empty', on: true, swap: 'fade' })).toEqual({ type: 'sim:empty', on: true, swap: 'fade' });
    expect(embedCommand({ type: 'sim:empty', on: false, swap: 'glow' })).toEqual({ type: 'sim:empty', on: false });
  });

  it('reads swap: fade on a sim:select, and nothing else as a swap', () => {
    expect(embedCommand({ type: 'sim:select', id: 'jad', swap: 'fade' })).toEqual({ type: 'sim:select', id: 'jad', swap: 'fade' });
    expect(embedCommand({ type: 'sim:select', id: 'jad', swap: 'slide' })).toEqual({ type: 'sim:select', id: 'jad' });
    expect(embedCommand({ type: 'sim:select', id: 'jad' })).toEqual({ type: 'sim:select', id: 'jad' });
  });

  it('a boss fade swap waits for its slot and a scene asked with it, so both go under one copy', () => {
    // Scene alone: once it is loaded.
    expect(fadeSwapReady(null, 'none')).toBe(false);
    expect(fadeSwapReady(null, 'loading')).toBe(false);
    expect(fadeSwapReady(null, 'ready')).toBe(true);
    // Slot alone: once its assets are in.
    expect(fadeSwapReady(false, 'none')).toBe(false);
    expect(fadeSwapReady(true, 'none')).toBe(true);
    // Select then scene (one card): never the slot before the scene, never the scene before the slot.
    expect(fadeSwapReady(true, 'loading')).toBe(false);
    expect(fadeSwapReady(false, 'ready')).toBe(false);
    expect(fadeSwapReady(true, 'ready')).toBe(true);
  });
});
