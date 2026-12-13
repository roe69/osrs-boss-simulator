import { describe, expect, it } from 'vitest';
import { SCENE_FADE, sceneFadeOpacity } from './sceneFade';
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
    // Clearing the stage has nothing to fade to: it despawns as before.
    expect(embedCommand({ type: 'sim:scene', scene: null, swap: 'fade' })).toEqual({ type: 'sim:scene', scene: null });
  });
});
