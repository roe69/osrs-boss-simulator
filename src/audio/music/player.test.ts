import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOLD_FADE_MS, MusicPlayer } from './player';

/** Just enough of an AudioContext for the master gain and the suspend / resume rules. */
function fakeContext(start: AudioContextState) {
  const calls: string[] = [];
  const param = { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} };
  const ctx = {
    state: start,
    currentTime: 0,
    destination: {},
    onstatechange: null as null | (() => void),
    createGain: () => ({ gain: param, connect() {}, disconnect() {} }),
    suspend() {
      calls.push('suspend');
      ctx.state = 'suspended';
      return Promise.resolve();
    },
    resume() {
      calls.push('resume');
      ctx.state = 'running';
      return Promise.resolve();
    },
  };
  return { ctx, calls };
}

function player(start: AudioContextState) {
  const f = fakeContext(start);
  const p = new MusicPlayer({ load: () => Promise.resolve(null), changed() {}, createContext: () => f.ctx as unknown as AudioContext });
  p.init();
  return { p, ...f };
}

describe('music player mute', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('volume 0 suspends the context and is not reported as blocked', async () => {
    const { p, ctx, calls } = player('running');
    p.setVolume(0);
    await vi.advanceTimersByTimeAsync(HOLD_FADE_MS + 50);
    expect(calls).toEqual(['suspend']);
    expect(ctx.state).toBe('suspended');
    expect(p.state().blocked).toBe(false);
    expect(p.state().playing).toBe(false);
  });

  it('a gesture resume while muted keeps it suspended; unmuting resumes it', async () => {
    const { p, ctx, calls } = player('suspended');
    p.setVolume(0);
    await vi.advanceTimersByTimeAsync(10);
    p.resume();
    expect(calls).toEqual(['suspend']);
    p.setVolume(0.4);
    expect(calls).toEqual(['suspend', 'resume']);
    await vi.advanceTimersByTimeAsync(10);
    expect(ctx.state).toBe('running');
  });

  it('unmuting before the fade ends cancels the suspend', async () => {
    const { p, calls } = player('running');
    p.setVolume(0);
    p.setVolume(0.5);
    await vi.advanceTimersByTimeAsync(HOLD_FADE_MS + 50);
    expect(calls).toEqual([]);
  });

  it('a context the browser holds is still reported blocked when not muted', () => {
    const { p } = player('suspended');
    p.setVolume(0.3);
    expect(p.state().blocked).toBe(true);
  });
});
