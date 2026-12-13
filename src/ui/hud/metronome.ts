// Metronome plugin (RuneLite metronome): a sound on every N-th game tick, alternating tick and tock. Pure: the
// app feeds it each tick's snapshot and plays the sound it returns.

import type { Settings, SoundView, WorldSnapshot } from '../../shared';

/** The game's synth ids (SoundEffectID GE_INCREMENT_PLOP / GE_DECREMENT_PLOP). */
export const METRONOME_TICK = 3929;
export const METRONOME_TOCK = 3930;
export const METRONOME_SOUNDS: readonly number[] = [METRONOME_TICK, METRONOME_TOCK];

/** The sound config.volume 0..127 of the client's own scale. */
export interface MetronomeSound {
  readonly soundId: number;
  readonly volume: number;
}

export interface Metronome {
  /** The sound for this tick, if any. A restart (tick going back) starts the count again. */
  tick(snap: Pick<WorldSnapshot, 'tick'>, o: Settings['plugins']['metronome']): MetronomeSound | null;
}

export function createMetronome(): Metronome {
  let counter = 0;
  let last = -1;
  let tock = false;
  return {
    tick(snap, o) {
      if (snap.tick < last) {
        counter = 0;
        tock = false;
      }
      last = snap.tick;
      if (!o.on || o.tickCount <= 0) return null;
      counter++;
      if (counter % o.tickCount !== 0) return null;
      // A tock with no volume plays the tick instead, as in RuneLite.
      const useTock = tock && o.tockVolume > 0;
      const out = useTock ? { soundId: METRONOME_TOCK, volume: o.tockVolume } : o.tickVolume > 0 ? { soundId: METRONOME_TICK, volume: o.tickVolume } : null;
      tock = !tock;
      return out;
    },
  };
}

/** The snapshot with the metronome's sound added to the tick's own, played on the effects channel. */
export function withMetronome<S extends { readonly sounds: readonly SoundView[]; readonly cycleBase: number }>(snap: S, sound: MetronomeSound | null): S {
  if (!sound) return snap;
  const view: SoundView & { volume: number } = { soundId: sound.soundId, startCycle: snap.cycleBase, loops: 1, tile: null, volume: sound.volume };
  return { ...snap, sounds: [...snap.sounds, view] };
}
