// Sound playback contract (src/audio). The cache turns synth bytes into PCM (SynthesizeSound); src/audio plays
// the snapshot's SoundViews through WebAudio.

import type { Settings } from './settings';
import type { WorldSnapshot } from './scene';

/** Decoded synth sound: mono s16 PCM; loop range in samples (loopEnd <= loopStart = no loop). */
export interface SoundPcm {
  readonly sampleRate: number;
  readonly samples: Int16Array;
  readonly loopStart: number;
  readonly loopEnd: number;
}

/** Raw sound group bytes (Assets.soundBytes) -> PCM; src/cache exports it as synthesizeSound. */
export type SynthesizeSound = (bytes: Uint8Array | undefined) => SoundPcm | undefined;

/**
 * Optional area-sound fields a SoundView may carry (the client's packed range and size). Absent = range
 * AREA_SOUND_DEFAULT_RANGE tiles, size 1.
 */
export interface AreaSoundExtras {
  /** Audible radius in tiles. */
  readonly range?: number;
  /** Full-volume inner radius is (size & 31) - 1 tiles. */
  readonly size?: number;
  /** Client volume 0..127 this sound plays at, scaling the effects channel (the Metronome plugin); absent = 127. */
  readonly volume?: number;
}

export const AREA_SOUND_DEFAULT_RANGE = 10;

/** The part of a snapshot audio reads. */
export type AudioSnapshot = Pick<WorldSnapshot, 'tick' | 'cycleBase' | 'sounds' | 'actors' | 'localPlayer'>;

export interface AudioDeps {
  /** PCM for a sound id, undefined when not loaded (e.g. id => synthesizeSound(assets.soundBytes(id))). */
  pcm(soundId: number): SoundPcm | undefined;
  /** Defaults to `new AudioContext()`; tests pass a fake. */
  createContext?: () => AudioContext;
  /** Where the first pointerdown/keydown resumes the context; defaults to window when present. */
  gestureTarget?: EventTarget | null;
}

export interface AudioOut {
  /** Schedule the snapshot's sounds (call once per engine tick, right after runTick). cycleNow = clock.cycle(now). */
  play(snapshot: AudioSnapshot, cycleNow: number): void;
  /** Apply settings.audio and the playback speed. */
  setSettings(settings: Pick<Settings, 'audio' | 'simulation'>): void;
  /** Tab focus; mutes while unfocused when settings.audio.muteWhenUnfocused. */
  setFocused(focused: boolean): void;
  /** Resume the context (call from a user gesture; also done by the gesture listener). */
  resume(): void;
  /** Synthesize a sound's PCM now (behind a loading screen) so its first play does not stall a frame. */
  prepare(soundId: number): void;
  /** Stop every playing sound (restart / leave fight). */
  stopAll(): void;
  /** Sources started so far (debug / tests). */
  readonly started: number;
  dispose(): void;
}

/** Factory src/audio exports as createAudio. */
export type CreateAudio = (deps: AudioDeps, settings: Pick<Settings, 'audio' | 'simulation'>) => AudioOut;
