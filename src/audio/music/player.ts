// WebAudio music player: each track is rendered by MusicSynth in 6 s chunks (one chunk per macrotask, ~2 ms of
// work each), the chunks are AudioBuffers scheduled back to back and replayed for every loop; the ring-out after
// the end is folded into the first chunk of each later loop, as the game keeps notes sounding across its loop.
// Per-track gain for crossfades and levels, one master gain for the host's volume.

import type { MusicBank, MusicTrack } from '../../shared';
import { DEFAULT_FADE_MS, equalPowerCurve } from './fade';
import { MUSIC_RATE, MusicSynth } from './synth';

/**
 * Output gain at volume 1. The client's own music level is unknown here (its volume setting scales the same
 * units); the louder of the two tracks peaks at 1.42 of full scale unscaled. UNVERIFIED, by measurement only.
 */
export const MUSIC_GAIN = 0.5;
/** Fade before a mute suspends the context (no click). Own value. */
export const HOLD_FADE_MS = 80;
const CHUNK = 6 * MUSIC_RATE;
const AHEAD = 1.5;

export interface MusicSource {
  readonly track: MusicTrack;
  readonly bank: MusicBank;
}

export interface MusicPlayerDeps {
  /** Loads a track by name (null when the cache has no such track). */
  load(name: string): Promise<MusicSource | null>;
  /** Called whenever state() may have changed. */
  changed(): void;
  createContext?: () => AudioContext;
}

export interface MusicState {
  /** A track is audible (or fading): the context runs and a track is scheduled. */
  readonly playing: boolean;
  /** The browser holds the context suspended until a user gesture. */
  readonly blocked: boolean;
  /** The asked track (null = silence). */
  readonly track: string | null;
}

class Playback {
  readonly gain: GainNode;
  private readonly buffers: AudioBuffer[] = [];
  private folded: AudioBuffer | null = null;
  private readonly synth: MusicSynth;
  private readonly body: number;
  private readonly chunks: number;
  private t0 = -1;
  private seq = 0;
  private readonly sources = new Set<AudioBufferSourceNode>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private stopped = false;
  level: number;

  constructor(readonly name: string, private readonly ctx: AudioContext, out: AudioNode, src: MusicSource, level: number) {
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.gain.connect(out);
    this.level = level;
    this.synth = new MusicSynth(src.track, src.bank, MUSIC_RATE);
    this.body = Math.max(1, Math.ceil(src.track.duration * MUSIC_RATE));
    this.chunks = Math.ceil(this.body / CHUNK);
    this.renderNext();
  }

  private renderNext(): void {
    if (this.stopped) return;
    const i = this.buffers.length;
    if (i < this.chunks) {
      const frames = Math.min(CHUNK, this.body - i * CHUNK);
      const l = new Float32Array(frames);
      const r = new Float32Array(frames);
      this.synth.render(l, r, frames);
      const b = this.ctx.createBuffer(2, frames, MUSIC_RATE);
      b.copyToChannel(l, 0);
      b.copyToChannel(r, 1);
      this.buffers.push(b);
      if (i === 0) this.begin();
      setTimeout(() => this.renderNext(), 0);
      return;
    }
    // Ring-out after the end, at most one chunk, added onto the first chunk for the loops after the first.
    const first = this.buffers[0]!;
    const l = new Float32Array(first.length);
    const r = new Float32Array(first.length);
    this.synth.render(l, r, first.length);
    const b = this.ctx.createBuffer(2, first.length, MUSIC_RATE);
    for (let c = 0; c < 2; c++) {
      const data = new Float32Array(first.length);
      first.copyFromChannel(data, c);
      const tail = c === 0 ? l : r;
      for (let k = 0; k < data.length; k++) data[k]! += tail[k]!;
      b.copyToChannel(data, c);
    }
    this.folded = b;
  }

  private begin(): void {
    this.t0 = this.ctx.currentTime + 0.05;
    this.schedule();
    this.timer = setInterval(() => this.schedule(), 250);
  }

  private schedule(): void {
    if (this.stopped || this.t0 < 0) return;
    const now = this.ctx.currentTime;
    for (;;) {
      const loop = Math.floor(this.seq / this.chunks);
      const i = this.seq % this.chunks;
      const when = this.t0 + (loop * this.body + i * CHUNK) / MUSIC_RATE;
      if (when > now + AHEAD) return;
      const buf = loop > 0 && i === 0 ? this.folded : this.buffers[i];
      if (!buf) return; // not rendered yet
      const s = this.ctx.createBufferSource();
      s.buffer = buf;
      s.connect(this.gain);
      const late = Math.max(0, now - when);
      if (late < buf.duration) s.start(when + late, late);
      s.onended = () => this.sources.delete(s);
      this.sources.add(s);
      this.seq++;
    }
  }

  /** Equal-power fade of this track's gain from where it is to `to` (0 or its level) over `ms`. */
  fade(to: number, ms: number): void {
    const g = this.gain.gain;
    const now = this.ctx.currentTime;
    const from = g.value;
    g.cancelScheduledValues(now);
    g.setValueAtTime(from, now);
    if (ms <= 0 || Math.abs(to - from) < 1e-4) {
      g.setValueAtTime(to, now);
      return;
    }
    const sec = ms / 1000;
    const n = Math.max(2, Math.ceil(sec * 100));
    // A fade in rises on sin from `from`; a fade out falls on cos to 0; a level change between two nonzero
    // levels follows the same rise or fall scaled to the gap.
    const curve = to > from ? equalPowerCurve(n, to - from, true).map((x) => from + x) : equalPowerCurve(n, from - to, false).map((x) => to + x);
    g.setValueCurveAtTime(curve, now, sec);
  }

  stop(afterMs: number): void {
    const end = this.ctx.currentTime + afterMs / 1000;
    for (const s of this.sources) s.stop(end);
    setTimeout(() => this.dispose(), afterMs + 100);
  }

  private dispose(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        // already stopped
      }
      s.disconnect();
    }
    this.sources.clear();
    this.gain.disconnect();
    this.buffers.length = 0;
    this.folded = null;
  }
}

export class MusicPlayer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private volume = 1;
  private wanted: string | null = null;
  private current: Playback | null = null;
  /** Bumped per play() so a slow load for an older ask is dropped. */
  private ask = 0;
  /** Volume 0: the context is suspended by us (no output stream at all), not by the browser. */
  private held = false;
  private holdTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly deps: MusicPlayerDeps) {}

  private context(): AudioContext {
    if (!this.ctx) {
      this.ctx = this.deps.createContext ? this.deps.createContext() : new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume * MUSIC_GAIN;
      this.master.connect(this.ctx.destination);
      this.ctx.onstatechange = () => this.deps.changed();
    }
    return this.ctx;
  }

  state(): MusicState {
    const blocked = !this.ctx || (this.ctx.state === 'suspended' && !this.held);
    return { playing: !!this.current && !!this.ctx && this.ctx.state === 'running' && !this.held, blocked, track: this.wanted };
  }

  /** Creates the context early so state() can tell the host whether the browser blocks it. */
  init(): void {
    this.context();
  }

  /** Called on (or for) a user gesture. */
  resume(): void {
    const ctx = this.context();
    if (this.held) return; // muted: stays suspended until the volume comes back
    if (ctx.state === 'suspended') void ctx.resume().then(() => this.deps.changed(), () => this.deps.changed());
  }

  /** Volume 0 fades out briefly, then suspends the context; any other volume resumes it where it stopped. */
  setVolume(v: number): void {
    this.volume = Math.min(1, Math.max(0, v));
    const ctx = this.context();
    const g = this.master!.gain;
    const now = ctx.currentTime;
    g.cancelScheduledValues(now);
    if (this.volume === 0) {
      if (this.held) return;
      this.held = true;
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(0, now + HOLD_FADE_MS / 1000);
      // Nothing scheduled or the context not running: nothing to fade, suspend now.
      const wait = this.current && ctx.state === 'running' ? HOLD_FADE_MS + 20 : 0;
      this.holdTimer = setTimeout(() => {
        this.holdTimer = null;
        if (this.held) void ctx.suspend().then(() => this.deps.changed(), () => this.deps.changed());
      }, wait);
      this.deps.changed();
      return;
    }
    if (this.held) {
      this.held = false;
      if (this.holdTimer) clearTimeout(this.holdTimer);
      this.holdTimer = null;
      g.setValueAtTime(0, now);
      this.deps.changed();
      this.resume();
    }
    g.setTargetAtTime(this.volume * MUSIC_GAIN, now, 0.05);
  }

  /** Crossfades to `name` (null = fade to silence) at `level` (0..1) over `fadeMs`. */
  async play(name: string | null, fadeMs = DEFAULT_FADE_MS, level = 1): Promise<void> {
    const ctx = this.context();
    level = Math.min(1, Math.max(0, level));
    const ask = ++this.ask;
    this.wanted = name;
    this.deps.changed();
    const cur = this.current;
    if (cur && cur.name === name) {
      cur.level = level;
      cur.fade(level, fadeMs);
      return;
    }
    if (name === null) {
      if (cur) {
        cur.fade(0, fadeMs);
        cur.stop(fadeMs);
        this.current = null;
      }
      this.deps.changed();
      return;
    }
    const src = await this.deps.load(name);
    if (ask !== this.ask) return;
    // The old track fades out only once the new one can start, so there is no gap while it loads.
    const old = this.current;
    if (old) {
      old.fade(0, fadeMs);
      old.stop(fadeMs);
    }
    this.current = src ? new Playback(name, ctx, this.master!, src, level) : null;
    this.current?.fade(level, fadeMs);
    this.deps.changed();
  }
}
