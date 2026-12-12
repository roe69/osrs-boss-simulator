import { describe, expect, it } from 'vitest';
import { parseMidi } from './music';

// Hand-built format 1 file, division 96: track 0 = tempo 500000 then 250000 at tick 192; track 1 = notes.
function smf(): Uint8Array {
  const track = (body: number[]): number[] => [0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, body.length, ...body];
  const t0 = track([0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20, 0x81, 0x40, 0xff, 0x51, 3, 0x03, 0xd0, 0x90, 0, 0xff, 0x2f, 0]);
  const t1 = track([
    0, 0xc2, 5, // program 5 on channel 2
    0, 0x92, 60, 100, // note on
    0x60, 60, 0, // running status, velocity 0 = off at tick 96
    0x81, 0x40, 0xb2, 7, 90, // tick 288: volume
    0, 0xe2, 0, 0x40, // bend centre
    0, 0xff, 0x2f, 0,
  ]);
  return Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 2, 0, 96, ...t0, ...t1]);
}

describe('parseMidi', () => {
  it('times events through the tempo map and reads running status and velocity-0 offs', () => {
    const t = parseMidi(smf());
    expect(t.division).toBe(96);
    expect(t.events.map((e) => [e.kind, e.channel, e.a, e.b, e.tick])).toEqual([
      ['program', 2, 5, 0, 0],
      ['on', 2, 60, 100, 0],
      ['off', 2, 60, 0, 96],
      ['control', 2, 7, 90, 288],
      ['bend', 2, 8192, 0, 288],
    ]);
    // 192 ticks at 0.5 s per quarter = 1 s, then 96 ticks at 0.25 s = 0.25 s.
    expect(t.events[2]!.time).toBeCloseTo(0.5, 9);
    expect(t.events[3]!.time).toBeCloseTo(1.25, 9);
    expect(t.duration).toBeCloseTo(1.25, 9);
  });
});
