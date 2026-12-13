import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../shared';
import { createMetronome, METRONOME_TICK, METRONOME_TOCK, withMetronome } from './metronome';

const base = DEFAULT_SETTINGS.plugins.metronome;
const run = (o: typeof base, ticks: number) => {
  const m = createMetronome();
  return Array.from({ length: ticks }, (_, i) => m.tick({ tick: i + 1 }, o)?.soundId ?? 0);
};

describe('Metronome', () => {
  it('is off by default with the RuneLite volumes', () => {
    expect(base).toEqual({ on: false, tickCount: 1, tickVolume: 96, tockVolume: 0 });
    expect(run(base, 4)).toEqual([0, 0, 0, 0]);
  });

  it('ticks every tick, and with a tock volume alternates tick and tock', () => {
    const on = { ...base, on: true };
    expect(run(on, 3)).toEqual([METRONOME_TICK, METRONOME_TICK, METRONOME_TICK]);
    expect(run({ ...on, tockVolume: 50 }, 4)).toEqual([METRONOME_TICK, METRONOME_TOCK, METRONOME_TICK, METRONOME_TOCK]);
  });

  it('sounds on every N-th tick only, the count starting at the first tick played', () => {
    expect(run({ ...base, on: true, tickCount: 4 }, 9)).toEqual([0, 0, 0, METRONOME_TICK, 0, 0, 0, METRONOME_TICK, 0]);
    expect(run({ ...base, on: true, tickCount: 0 }, 3)).toEqual([0, 0, 0]);
  });

  it('keeps the tock beat when its volume is 0 (plays the tick) and when the tick is silent', () => {
    expect(run({ ...base, on: true, tickVolume: 0, tockVolume: 30 }, 4)).toEqual([0, METRONOME_TOCK, 0, METRONOME_TOCK]);
  });

  it('starts again after a restart', () => {
    const m = createMetronome();
    const o = { ...base, on: true, tickCount: 2 };
    expect([m.tick({ tick: 1 }, o), m.tick({ tick: 2 }, o)].map((s) => s?.soundId ?? 0)).toEqual([0, METRONOME_TICK]);
    expect(m.tick({ tick: 1 }, o)).toBeNull();
    expect(m.tick({ tick: 2 }, o)?.soundId).toBe(METRONOME_TICK);
  });

  it('adds one local sound with its volume to the snapshot', () => {
    const snap = { sounds: [], cycleBase: 100 };
    expect(withMetronome(snap, null)).toBe(snap);
    expect(withMetronome(snap, { soundId: METRONOME_TICK, volume: 96 }).sounds).toEqual([
      { soundId: METRONOME_TICK, startCycle: 100, loops: 1, tile: null, volume: 96 },
    ]);
  });
});
