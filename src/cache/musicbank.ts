// Everything one music track plays: its patches (index 15) and only the samples of the keys it plays (index 14
// Vorbis, or index 4 synths), as the game client loads them per patch and key.

import type { ArchiveReader, MusicBank, MusicPatch, MusicSample, MusicTrack } from '../shared';
import { Archive } from '../shared';
import { decodeMusicPatch, sampleOfRef } from './musicpatch';
import { synthesizeSound } from './sound';
import { decodeVorbisSample, decodeVorbisSetup, type VorbisSetup } from './vorbis';

/** Patch id per channel as the track's bank selects (controllers 0 / 32) and program changes set it. */
export function trackPatchKeys(track: MusicTrack): Map<number, Set<number>> {
  const bank = new Int32Array(16);
  const patch = new Int32Array(16);
  const used = new Map<number, Set<number>>();
  for (const e of track.events) {
    if (e.kind === 'control' && e.a === 0) bank[e.channel] = (e.b << 14) | (bank[e.channel]! & ~(127 << 14));
    else if (e.kind === 'control' && e.a === 32) bank[e.channel] = (e.b << 7) | (bank[e.channel]! & ~(127 << 7));
    else if (e.kind === 'program') patch[e.channel] = e.a + bank[e.channel]!;
    else if (e.kind === 'on') {
      const id = patch[e.channel]!;
      let keys = used.get(id);
      if (!keys) used.set(id, (keys = new Set()));
      keys.add(e.a);
    }
  }
  return used;
}

export interface BankLoadProgress {
  (loaded: number, total: number): void;
}

/** The Vorbis setup is shared by every sample: decoded once per reader. */
const setups = new WeakMap<ArchiveReader, Promise<VorbisSetup | null>>();

/** Loads a track's patches and samples; a missing patch or sample is left out (those notes stay silent). */
export async function loadMusicBank(reader: ArchiveReader, track: MusicTrack, progress?: BankLoadProgress): Promise<MusicBank> {
  const use = trackPatchKeys(track);
  let loaded = 0;
  let total = use.size;
  const tick = (): void => progress?.(++loaded, total);
  const patches = new Map<number, MusicPatch>();
  await Promise.all(
    [...use.keys()].map(async (id) => {
      const bytes = await reader.file(Archive.MusicPatches, id, 0).catch(() => null);
      if (bytes) patches.set(id, decodeMusicPatch(bytes));
      tick();
    }),
  );
  const refs = new Set<number>();
  for (const [id, keys] of use) {
    const p = patches.get(id);
    if (p) for (const k of keys) if (p.keys[k]) refs.add(p.keys[k]!.sampleRef);
  }
  const vorbis = [...refs].some((r) => sampleOfRef(r).vorbis);
  total += refs.size + (vorbis ? 1 : 0);
  progress?.(loaded, total);
  if (vorbis && !setups.has(reader)) {
    setups.set(reader, reader.file(Archive.MusicSamples, 0, 0).then((b) => (b ? decodeVorbisSetup(b) : null), () => null));
  }
  const setup = vorbis ? await setups.get(reader)! : null;
  if (vorbis) tick();
  const samples = new Map<number, MusicSample>();
  await Promise.all(
    [...refs].map(async (ref) => {
      const { id, vorbis: isVorbis } = sampleOfRef(ref);
      try {
        if (isVorbis) {
          const b = setup ? await reader.file(Archive.MusicSamples, id, 0) : null;
          if (b && setup) samples.set(ref, decodeVorbisSample(setup, b));
        } else {
          const pcm = synthesizeSound((await reader.file(Archive.Sounds, id, 0)) ?? undefined);
          if (pcm) samples.set(ref, { ...pcm, pingPong: false });
        }
      } catch {
        // an undecodable sample stays silent
      }
      tick();
    }),
  );
  return { patches, samples };
}
