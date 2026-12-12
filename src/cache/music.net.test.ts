// Music from the real cache: tracks (index 6), patches (index 15), Vorbis samples (index 14) and the synth on
// them. Skipped unless SIM_NET=1.

import { beforeAll, describe, expect, it } from 'vitest';
import { Archive, DEFAULT_CACHE_ID, DEFAULT_OPENRS2_BASE, type MusicBank, type MusicEvent, type MusicTrack } from '../shared';
import { MUSIC_RATE, MusicSynth, renderTrack } from '../audio/music/synth';
import { CacheArchiveReader } from './archive';
import { jagexTrackToMidi, loadMusicTrack, musicTrackGroup, parseMidi } from './music';
import { loadMusicBank } from './musicbank';
import { decodeMusicPatch, sampleOfRef } from './musicpatch';
import { OpenRs2Source } from './net';
import { MemoryStore } from './store';
import { decodeVorbisSetup } from './vorbis';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const NET = env.SIM_NET === '1';
if (NET) {
  const net = (await import('node:' + 'net')) as { setDefaultAutoSelectFamilyAttemptTimeout(ms: number): void };
  net.setDefaultAutoSelectFamilyAttemptTimeout(5000);
}

const NAMES = ['scape main', 'sea shanty 2'] as const;

/** Fundamental from the autocorrelation peak (60..2000 Hz). */
function frequency(x: Float32Array, from: number, to: number): number {
  let best = 0;
  let bestLag = 1;
  for (let lag = Math.floor(MUSIC_RATE / 2000); lag < MUSIC_RATE / 60; lag++) {
    let s = 0;
    for (let i = from; i < to - lag; i++) s += x[i]! * x[i + lag]!;
    if (s > best) {
      best = s;
      bestLag = lag;
    }
  }
  return MUSIC_RATE / bestLag;
}

describe.skipIf(!NET)('music, cache ' + DEFAULT_CACHE_ID, () => {
  // As the music embed reads: only the index 6 table; patches and samples by group without their tables.
  const source = new OpenRs2Source(DEFAULT_OPENRS2_BASE, DEFAULT_CACHE_ID, 8);
  const reader = new CacheArchiveReader(DEFAULT_CACHE_ID, source, new MemoryStore(), [Archive.MusicTracks]);
  const tracks = new Map<string, MusicTrack>();
  const banks = new Map<string, MusicBank>();
  const cost: { requests: number; bytes: number }[] = [];

  beforeAll(async () => {
    const mark = (): void => {
      cost.push({ ...source.stats });
    };
    mark();
    await reader.init();
    mark();
    for (const name of NAMES) {
      const t = (await loadMusicTrack(reader, name))!;
      tracks.set(name, t);
      banks.set(name, await loadMusicBank(reader, t));
      mark();
    }
  }, 120_000);

  it('finds both tracks by name hash; the cache spells the second "sea shanty2"', () => {
    expect(musicTrackGroup(reader, 'scape main')).toBe(0);
    expect(reader.groupByName(Archive.MusicTracks, 'sea shanty 2')).toBeNull();
    expect(musicTrackGroup(reader, 'sea shanty 2')).toBe(35);
    expect(musicTrackGroup(reader, 'no such track')).toBeNull();
  });

  it('a cold load of both tracks is 100 fetches, 365 KB', () => {
    const d = (i: number): { requests: number; bytes: number } => ({ requests: cost[i + 1]!.requests - cost[i]!.requests, bytes: cost[i + 1]!.bytes - cost[i]!.bytes });
    expect(d(0)).toEqual({ requests: 2, bytes: 13374 }); // master index + index 6 table
    expect(d(1)).toEqual({ requests: 74, bytes: 279002 }); // Scape Main: track, 19 patches, setup, 53 samples
    expect(d(2)).toEqual({ requests: 24, bytes: 72711 }); // Sea Shanty 2: track, 8 patches, 15 new samples
  });

  it('rebuilds a well-formed MIDI file', async () => {
    const midi = jagexTrackToMidi((await reader.file(Archive.MusicTracks, 0, 0))!);
    expect(String.fromCharCode(...midi.subarray(0, 4))).toBe('MThd');
    // Every MTrk chunk length lands exactly on the next chunk / end of file.
    let p = 14;
    let n = 0;
    while (p < midi.length) {
      expect(String.fromCharCode(...midi.subarray(p, p + 4))).toBe('MTrk');
      p += 8 + (((midi[p + 4]! << 24) | (midi[p + 5]! << 16) | (midi[p + 6]! << 8) | midi[p + 7]!) >>> 0);
      n++;
    }
    expect(p).toBe(midi.length);
    expect(n).toBe((midi[10]! << 8) | midi[11]!);
    expect(parseMidi(midi).events.length).toBe(tracks.get('scape main')!.events.length);
  });

  // One tempo each: Scape Main 631579 us per quarter at 960 ticks, Sea Shanty 2 600000 at 480.
  // The wiki's durations (audio files) are Scape Main 03:16 (oldid 15341502) and Sea Shanty 2 02:08
  // (oldid 15293368); the cache Scape Main runs 51 s longer - which version the wiki timed is UNVERIFIED.
  it.each([
    ['scape main', 960, 376043, 247.579],
    ['sea shanty 2', 480, 99840, 124.8],
  ])('%s: division %i, last tick %i, %f s', (name, division, lastTick, seconds) => {
    const t = tracks.get(name)!;
    expect(t.division).toBe(division);
    expect(t.events.at(-1)!.tick).toBe(lastTick);
    expect(t.duration).toBeCloseTo(seconds, 2);
  });

  it.each(NAMES)('%s: every note on is closed and events are in time order', (name) => {
    const t = tracks.get(name)!;
    const open = new Map<number, number>();
    let last = 0;
    for (const e of t.events) {
      expect(e.time).toBeGreaterThanOrEqual(last);
      last = e.time;
      expect(e.channel).toBeLessThan(16);
      const k = e.channel * 128 + e.a;
      if (e.kind === 'on') open.set(k, (open.get(k) ?? 0) + 1);
      if (e.kind === 'off' && open.get(k)) open.set(k, open.get(k)! - 1);
    }
    expect([...open.values()].every((v) => v === 0)).toBe(true);
    expect(t.events.some((e) => e.kind === 'program')).toBe(true);
    expect(t.events.filter((e) => e.kind === 'on').length).toBeGreaterThan(100);
  });

  it('the shared Vorbis setup: one 1024 block size, 35 codebooks, floor 1 only', async () => {
    const s = decodeVorbisSetup((await reader.file(Archive.MusicSamples, 0, 0))!);
    expect(s.blockSizes).toEqual([1024, 1024]);
    expect([s.books.length, s.floors.length, s.residues.length, s.mappings.length, s.modes.length]).toEqual([35, 2, 1, 1, 1]);
  });

  it.each([
    ['scape main', 19, 53],
    ['sea shanty 2', 8, 17],
  ])('%s: %i patches, %i samples, all Vorbis, all decoded near full scale', (name, patches, samples) => {
    const b = banks.get(name)!;
    expect(b.patches.size).toBe(patches);
    expect(b.samples.size).toBe(samples);
    for (const [ref, s] of b.samples) {
      expect(sampleOfRef(ref).vorbis).toBe(true);
      expect(s.sampleRate).toBeGreaterThan(8000);
      let peak = 0;
      for (const x of s.samples) peak = Math.max(peak, Math.abs(x));
      // Normalised recordings: a 2x decode scale error would clip most of them, a 1/2 one would peak near 16384.
      expect(peak).toBeGreaterThan(24000);
      expect(s.loopEnd).toBeLessThanOrEqual(s.samples.length);
    }
  });

  it('patch keys: volumes and pans in range, envelopes end at level 0', async () => {
    const p = decodeMusicPatch((await reader.file(Archive.MusicPatches, 48, 0))!);
    expect(p.volume).toBeGreaterThan(0);
    const keys = p.keys.filter((k) => k !== null);
    expect(keys.length).toBeGreaterThan(50);
    for (const k of keys) {
      expect(k.pan).toBeGreaterThanOrEqual(0);
      expect(k.pan).toBeLessThanOrEqual(128);
      expect(k.volume).toBeGreaterThan(0);
      const rel = k.shape.release?.points;
      if (rel) {
        expect(rel[1]).toBe(64);
        expect(rel.at(-1)).toBe(0);
      }
    }
  });

  // Melodic patches whose timbre leaves the fundamental strongest; drums and effects are left out.
  it.each([
    ['scape main', 48],
    ['scape main', 61],
    ['scape main', 12],
    ['sea shanty 2', 69],
    ['sea shanty 2', 25],
    ['sea shanty 2', 24],
  ])('%s patch %i plays key 57 at 220 Hz', (name, patch) => {
    const ev = (kind: MusicEvent['kind'], a: number, b: number): MusicEvent => ({ time: 0, tick: 0, kind, channel: 0, a, b });
    const synth = new MusicSynth({ division: 96, duration: 1, events: [ev('control', 32, patch >> 7), ev('program', patch & 127, 0), ev('on', 57, 100)] }, banks.get(name)!);
    const l = new Float32Array(MUSIC_RATE);
    synth.render(l, new Float32Array(MUSIC_RATE), MUSIC_RATE);
    expect(frequency(l, 2205, 13230) / 220).toBeCloseTo(1, 1);
  });

  it.each([
    ['scape main', 0.931, 0.0876],
    ['sea shanty 2', 1.418, 0.124],
  ])('%s renders whole, peak %f and rms %f of full scale before the output gain', (name, peak, rms) => {
    const out = renderTrack(tracks.get(name)!, banks.get(name)!);
    let pk = 0;
    let sum = 0;
    for (let i = 0; i < out.frames; i++) {
      pk = Math.max(pk, Math.abs(out.left[i]!), Math.abs(out.right[i]!));
      sum += out.left[i]! * out.left[i]!;
    }
    expect(Number.isFinite(sum)).toBe(true);
    expect(pk).toBeCloseTo(peak, 2);
    expect(Math.sqrt(sum / out.frames)).toBeCloseTo(rms, 3);
  });
});
