import { describe, expect, it } from 'vitest';
import type { MusicBank, MusicEvent, MusicPatch, MusicSample, MusicTrack, PatchKey, PatchShape } from '../../shared';
import { MUSIC_RATE, MusicSynth } from './synth';

// A test bank: one patch whose keys play a looped 441 Hz sine recorded as key 69.
const sine: MusicSample = {
  sampleRate: MUSIC_RATE,
  samples: Int16Array.from({ length: 2000 }, (_, i) => Math.round(Math.sin((2 * Math.PI * 441 * i) / MUSIC_RATE) * 20000)),
  loopStart: 0,
  loopEnd: 2000, // 40 whole periods
  pingPong: false,
};

function bank(shape: Partial<PatchShape> = {}, exclusive = -1): MusicBank {
  const s: PatchShape = {
    attack: null, release: { points: Int16Array.of(0, 64, 10, 0) }, decay: 0, attackScale: 0, releaseScale: 0,
    decayScale: 0, vibratoRate: 0, vibratoDepth: 0, vibratoDelay: 0, ...shape,
  };
  const key: PatchKey = { sampleRef: 1, root: 69 << 8, loop: true, volume: 64, pan: 64, exclusive, shape: s };
  const patch: MusicPatch = { volume: 128, keys: Array.from({ length: 128 }, () => key) };
  return { patches: new Map([[0, patch]]), samples: new Map([[1, sine]]) };
}

const ev = (time: number, kind: MusicEvent['kind'], a: number, b = 0, channel = 0): MusicEvent => ({ time, tick: 0, kind, channel, a, b });
const track = (events: MusicEvent[], duration: number): MusicTrack => ({ division: 96, events, duration });

/** Frequency from upward zero crossings over a window. */
function frequency(x: Float32Array, from: number, to: number): number {
  let first = -1;
  let last = -1;
  let n = 0;
  for (let i = from + 1; i < to; i++) {
    if (x[i - 1]! < 0 && x[i]! >= 0) {
      if (first < 0) first = i;
      else n++;
      last = i;
    }
  }
  return (n * MUSIC_RATE) / (last - first);
}

function render(t: MusicTrack, b: MusicBank, seconds: number): { l: Float32Array; r: Float32Array; synth: MusicSynth } {
  const n = Math.round(seconds * MUSIC_RATE);
  const l = new Float32Array(n);
  const r = new Float32Array(n);
  const synth = new MusicSynth(t, b);
  synth.render(l, r, n);
  return { l, r, synth };
}

describe('music synth', () => {
  it('plays a key at its pitch from the root key and the sample rate', () => {
    const { l } = render(track([ev(0, 'on', 81, 100)], 1), bank(), 1);
    expect(frequency(l, 2205, 22050)).toBeCloseTo(882, -1);
    const low = render(track([ev(0, 'on', 57, 100)], 1), bank(), 1).l;
    expect(frequency(low, 2205, 22050)).toBeCloseTo(220.5, 0);
  });

  it('pitch bend of +8191 at the default range raises two semitones', () => {
    const { l } = render(track([ev(0, 'bend', 16383), ev(0, 'on', 69, 100)], 1), bank(), 1);
    expect(frequency(l, 2205, 22050) / 441).toBeCloseTo(2 ** (2 / 12), 2);
  });

  it('a release envelope of 10 positions ends the voice about 200 ms after the note off', () => {
    const t = track([ev(0, 'on', 69, 100), ev(0.5, 'off', 69)], 0.5);
    const synth = new MusicSynth(t, bank());
    const l = new Float32Array(MUSIC_RATE);
    const r = new Float32Array(MUSIC_RATE);
    synth.render(l, r, Math.round(0.6 * MUSIC_RATE));
    expect(synth.active).toBe(1);
    synth.render(l, r, Math.round(0.15 * MUSIC_RATE), Math.round(0.6 * MUSIC_RATE));
    expect(synth.active).toBe(0);
  });

  it('sustain holds the release until the pedal lifts', () => {
    const t = track([ev(0, 'control', 64, 127), ev(0, 'on', 69, 100), ev(0.1, 'off', 69), ev(0.8, 'control', 64, 0)], 1);
    const synth = new MusicSynth(t, bank());
    const buf = new Float32Array(MUSIC_RATE);
    synth.render(buf, buf.slice(), Math.round(0.7 * MUSIC_RATE));
    expect(synth.active).toBe(1);
    synth.render(new Float32Array(MUSIC_RATE), new Float32Array(MUSIC_RATE), Math.round(0.35 * MUSIC_RATE));
    expect(synth.active).toBe(0);
  });

  it('a new note of the same exclusive class ends the old one', () => {
    // The class holder's release only runs once it is replaced: the first note goes, the second stays.
    const t = track([ev(0, 'on', 60, 100), ev(0.1, 'on', 62, 100)], 1);
    const { synth } = render(t, bank({}, 3), 0.5);
    expect(synth.active).toBe(1);
  });

  it('centre pan splits equal power to both sides; channel volume follows the client curve', () => {
    const { l, r } = render(track([ev(0, 'on', 69, 127)], 0.2), bank(), 0.2);
    let pl = 0;
    let pr = 0;
    for (let i = 0; i < l.length; i++) {
      pl = Math.max(pl, Math.abs(l[i]!));
      pr = Math.max(pr, Math.abs(r[i]!));
    }
    expect(pl).toBeCloseTo(pr, 6);
    // volume 12800, expression 16383 -> 19999; base (127^2 * 64 * 128 + 1024) >> 11 = 64517;
    // (19999 * 64517 + 16384) >> 15 = 39376 = 2.40 of full scale per side, times the sine's 20000 / 32768.
    expect(pl).toBeCloseTo(((39376 / 16384) * 20000) / 32768, 2);
  });
});
