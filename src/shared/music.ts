// Music contracts: src/cache decodes tracks (index 6), patches (index 15) and samples (index 14 / 4) into these;
// src/audio/music renders and plays them (docs/cache.md 11.1, docs/embed.md "Music embed").

export type MusicEventKind = 'on' | 'off' | 'control' | 'program' | 'bend' | 'pressure' | 'poly';

/** One channel event at its time from the start of the track. */
export interface MusicEvent {
  /** Seconds from the start, after the tempo map. */
  time: number;
  tick: number;
  kind: MusicEventKind;
  channel: number;
  /** Key, controller number, program or bend (0..16383, 8192 = centre). */
  a: number;
  /** Velocity or controller value; 0 where unused. */
  b: number;
}

export interface MusicTrack {
  /** Ticks per quarter note. */
  division: number;
  /** Channel events in time order (tracks merged; ties keep file order). */
  events: MusicEvent[];
  /** Seconds to the last end-of-track. */
  duration: number;
}

/** Envelope points [pos0, level0, pos1, level1, ...]: positions 0..255 (compared << 8), levels signed, 64 = unity. */
export interface PatchEnvelope {
  readonly points: Int16Array;
}

/** Shape shared by a run of keys: envelopes, decay and vibrato. */
export interface PatchShape {
  /** Volume over time from the note on; the voice ends when its last level is 0. */
  readonly attack: PatchEnvelope | null;
  /** Volume over time from the note off; starts at (0, 64), ends at level 0. */
  readonly release: PatchEnvelope | null;
  /** Exponential volume decay rate (0 = none). */
  readonly decay: number;
  /** Key scaling of the attack / release / decay speeds (0 = none). */
  readonly attackScale: number;
  readonly releaseScale: number;
  readonly decayScale: number;
  /** Vibrato phase step per 10 ms (512 = one cycle), depth (pitch units / 4) and fade-in (10 ms steps / 2). */
  readonly vibratoRate: number;
  readonly vibratoDepth: number;
  readonly vibratoDelay: number;
}

/** What one key of a patch plays. */
export interface PatchKey {
  /** Raw sample ref: (ref - 1) >> 2 = id; bit 0 of ref - 1 set = Vorbis sample (index 14), clear = synth (index 4). */
  readonly sampleRef: number;
  /** Root pitch in 1/256 semitone (the key the sample sounds at, << 8). */
  readonly root: number;
  /** The sample loops for as long as the voice lives. */
  readonly loop: boolean;
  /** Key volume (signed byte as stored; 64 = unity before the patch volume). */
  readonly volume: number;
  /** Pan 0..128 (64 = centre). */
  readonly pan: number;
  /** Exclusive class: a new note of the same class on the channel ends the old one; -1 = none. */
  readonly exclusive: number;
  readonly shape: PatchShape;
}

export interface MusicPatch {
  /** Patch volume 1..256. */
  readonly volume: number;
  /** Per MIDI key; null where the key has no sample. */
  readonly keys: readonly (PatchKey | null)[];
}

export interface MusicSample {
  readonly sampleRate: number;
  /** s16 PCM. */
  readonly samples: Int16Array;
  /** Loop range in samples; loopEnd <= loopStart = no loop. */
  readonly loopStart: number;
  readonly loopEnd: number;
  /** Back-and-forth loop instead of a jump back. */
  readonly pingPong: boolean;
}

/** A track's patches and the samples of the keys it plays. */
export interface MusicBank {
  /** By patch id (bank * 128 + program). */
  readonly patches: ReadonlyMap<number, MusicPatch>;
  /** By sample ref (PatchKey.sampleRef). */
  readonly samples: ReadonlyMap<number, MusicSample>;
}
