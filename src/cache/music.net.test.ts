// Music tracks from the real cache (index 6). Skipped unless SIM_NET=1.

import { beforeAll, describe, expect, it } from 'vitest';
import { Archive, DEFAULT_CACHE_ID, DEFAULT_OPENRS2_BASE } from '../shared';
import { CacheArchiveReader } from './archive';
import { jagexTrackToMidi, loadMusicTrack, musicTrackGroup, parseMidi, type MusicTrack } from './music';
import { OpenRs2Source } from './net';
import { MemoryStore } from './store';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const NET = env.SIM_NET === '1';
if (NET) {
  const net = (await import('node:' + 'net')) as { setDefaultAutoSelectFamilyAttemptTimeout(ms: number): void };
  net.setDefaultAutoSelectFamilyAttemptTimeout(5000);
}

describe.skipIf(!NET)('music tracks, cache ' + DEFAULT_CACHE_ID, () => {
  const reader = new CacheArchiveReader(DEFAULT_CACHE_ID, new OpenRs2Source(DEFAULT_OPENRS2_BASE, DEFAULT_CACHE_ID, 4), new MemoryStore(), [
    Archive.MusicTracks,
  ]);
  const tracks = new Map<string, MusicTrack>();

  beforeAll(async () => {
    await reader.init();
    for (const name of ['scape main', 'sea shanty 2']) tracks.set(name, (await loadMusicTrack(reader, name))!);
  }, 120_000);

  it('finds both tracks by name hash; the cache spells the second "sea shanty2"', () => {
    expect(musicTrackGroup(reader, 'scape main')).toBe(0);
    expect(reader.groupByName(Archive.MusicTracks, 'sea shanty 2')).toBeNull();
    expect(musicTrackGroup(reader, 'sea shanty 2')).toBe(35);
    expect(musicTrackGroup(reader, 'no such track')).toBeNull();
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

  it.each(['scape main', 'sea shanty 2'])('%s: every note on is closed and events are in time order', (name) => {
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
});
