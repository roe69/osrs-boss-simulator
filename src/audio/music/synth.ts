// Offline music renderer: a cache track's events played on the cache's own patches and samples into stereo float
// PCM. The voice rules (velocity and key volume, pan law, pitch from root key / bend / vibrato / portamento, the
// 10 ms envelope steps, exclusive classes, sustain, loops) are the game client's behaviour; the code is our own.
// Gains are the client's integer units: 16384 = a full-scale sample at unity.

import type { MusicBank, MusicEvent, MusicPatch, MusicSample, MusicTrack, PatchShape } from '../../shared';

/** The client's output rate. */
export const MUSIC_RATE = 22050;

const FULL = 16384;

interface Channel {
  volume: number;
  pan: number;
  expression: number;
  bend: number;
  mod: number;
  portaTime: number;
  /** 1 sustain, 2 portamento. */
  flags: number;
  rpn: number;
  bendRange: number;
  sampleOffset: number;
  bank: number;
  patch: number;
}

class Voice {
  dead = false;
  /** Fading out over one step, then removed (all sound off, or its envelope ended). */
  dying = false;
  ended = false;
  pos = 0;
  dir = 1;
  step = 1;
  gl = 0;
  gr = 0;
  dl = 0;
  dr = 0;
  countdown: number;
  decayPos = 0;
  attackPos = 0;
  attackIdx = 0;
  /** < 0 while held; counts up from 0 after the note off. */
  releasePos = -1;
  releaseIdx = 0;
  portaLeft = 0;
  portaDelta = 0;
  vibTicks = 0;
  vibPhase = 0;

  constructor(
    readonly channel: number,
    public key: number,
    readonly sample: MusicSample,
    readonly shape: PatchShape,
    readonly exclusive: number,
    readonly baseVolume: number,
    readonly keyPan: number,
    /** Pitch in 1/256 semitone relative to the sample's root. */
    public pitch: number,
    readonly loop: boolean,
    stepFrames: number,
  ) {
    this.countdown = stepFrames;
  }
}

/** Envelope level at a position (points as in PatchEnvelope), interpolated within the current segment. */
function envLevel(points: Int16Array, idx: number, pos: number): number {
  let level = points[idx + 1]!;
  if (idx < points.length - 2) {
    const x0 = (points[idx]! & 255) << 8;
    const x1 = (points[idx + 2]! & 255) << 8;
    level += Math.trunc(((pos - x0) * (points[idx + 3]! - level)) / (x1 - x0));
  }
  return level;
}

function speed(scale: number, keyFactor: number): number {
  return scale > 0 ? Math.floor(128 * 2 ** (keyFactor * scale) + 0.5) : 128;
}

function resetChannel(c: Channel): void {
  c.volume = 12800;
  c.pan = 8192;
  c.expression = 16383;
  c.bend = 8192;
  c.mod = 0;
  c.portaTime = 8192;
  c.flags = 0;
  c.rpn = 32767;
  c.bendRange = 256;
  c.sampleOffset = 0;
}

export class MusicSynth {
  readonly rate: number;
  /** Frames between envelope steps (10 ms). */
  private readonly stepFrames: number;
  private readonly events: readonly MusicEvent[];
  private readonly eventFrames: Int32Array;
  private next = 0;
  private frame = 0;
  private readonly channels: Channel[] = [];
  private voices: Voice[] = [];
  private readonly held: (Voice | null)[][] = [];
  private readonly exclusiveOf: (Voice | null)[][] = [];

  constructor(track: MusicTrack, private readonly bank: MusicBank, rate = MUSIC_RATE) {
    this.rate = rate;
    this.stepFrames = Math.floor(rate / 100);
    this.events = track.events;
    this.eventFrames = Int32Array.from(track.events, (e) => Math.round(e.time * rate));
    for (let i = 0; i < 16; i++) {
      const c = { bank: 0, patch: 0 } as Channel;
      resetChannel(c);
      this.channels.push(c);
      this.held.push(new Array<Voice | null>(128).fill(null));
      this.exclusiveOf.push(new Array<Voice | null>(128).fill(null));
    }
  }

  /** Frames rendered so far. */
  get position(): number {
    return this.frame;
  }

  /** Voices still sounding. */
  get active(): number {
    return this.voices.length;
  }

  /** True once every event has been applied. */
  get eventsDone(): boolean {
    return this.next >= this.events.length;
  }

  /** Adds the next `frames` frames into l / r (from offset). */
  render(l: Float32Array, r: Float32Array, frames: number, offset = 0): void {
    let at = offset;
    const end = offset + frames;
    while (at < end) {
      while (this.next < this.events.length && this.eventFrames[this.next]! <= this.frame) this.apply(this.events[this.next++]!);
      const until = this.next < this.events.length ? this.eventFrames[this.next]! : Infinity;
      const n = Math.min(end - at, until - this.frame);
      for (const v of this.voices) this.renderVoice(v, l, r, at, n);
      if (this.voices.some((v) => v.dead)) this.voices = this.voices.filter((v) => !v.dead);
      at += n;
      this.frame += n;
    }
  }

  private apply(e: MusicEvent): void {
    const c = this.channels[e.channel]!;
    switch (e.kind) {
      case 'on':
        this.noteOn(e.channel, e.a, e.b);
        break;
      case 'off':
        this.noteOff(e.channel, e.a);
        break;
      case 'program': {
        const patch = e.a + c.bank;
        if (patch !== c.patch) {
          c.patch = patch;
          this.exclusiveOf[e.channel]!.fill(null);
        }
        break;
      }
      case 'bend':
        c.bend = e.a;
        break;
      case 'control':
        this.control(e.channel, e.a, e.b);
        break;
      default:
        break; // pressure: the client ignores it
    }
  }

  private control(ch: number, n: number, v: number): void {
    const c = this.channels[ch]!;
    const msb = (x: number): number => (v << 7) | (x & 127);
    const lsb = (x: number): number => v | (x & ~127);
    switch (n) {
      case 0: c.bank = (v << 14) | (c.bank & ~(127 << 14)); break;
      case 32: c.bank = (v << 7) | (c.bank & ~(127 << 7)); break;
      case 1: c.mod = msb(c.mod); break;
      case 33: c.mod = lsb(c.mod); break;
      case 5: c.portaTime = msb(c.portaTime); break;
      case 37: c.portaTime = lsb(c.portaTime); break;
      case 7: c.volume = msb(c.volume); break;
      case 39: c.volume = lsb(c.volume); break;
      case 10: c.pan = msb(c.pan); break;
      case 42: c.pan = lsb(c.pan); break;
      case 11: c.expression = msb(c.expression); break;
      case 43: c.expression = lsb(c.expression); break;
      case 16: c.sampleOffset = msb(c.sampleOffset); break;
      case 48: c.sampleOffset = lsb(c.sampleOffset); break;
      case 64:
        c.flags = v >= 64 ? c.flags | 1 : c.flags & ~1;
        break;
      case 65:
        if (v >= 64) c.flags |= 2;
        else {
          this.releaseLegato(ch);
          c.flags &= ~2;
        }
        break;
      case 99: c.rpn = (v << 7) | (c.rpn & 127); break;
      case 98: c.rpn = (c.rpn & (127 << 7)) | v; break;
      case 101: c.rpn = ((v << 7) | (c.rpn & 127)) + 16384; break;
      case 100: c.rpn = (c.rpn & (127 << 7)) + v + 16384; break;
      case 6: if (c.rpn === 16384) c.bendRange = msb(c.bendRange); break;
      case 38: if (c.rpn === 16384) c.bendRange = lsb(c.bendRange); break;
      case 120: this.soundOff(ch); break;
      case 121:
        resetChannel(c);
        this.releaseLegato(ch);
        break;
      case 123: this.notesOff(ch); break;
      default: break;
    }
  }

  /** Portamento off: notes let go while it was on are released now. */
  private releaseLegato(ch: number): void {
    if (!(this.channels[ch]!.flags & 2)) return;
    for (const v of this.voices) if (v.channel === ch && this.held[ch]![v.key] !== v && v.releasePos < 0) v.releasePos = 0;
  }

  private notesOff(ch: number): void {
    for (const v of this.voices) {
      if (v.channel === ch && v.releasePos < 0) {
        this.held[ch]![v.key] = null;
        v.releasePos = 0;
      }
    }
  }

  private soundOff(ch: number): void {
    for (const v of this.voices) {
      if (v.channel !== ch) continue;
      if (v.releasePos < 0) this.held[ch]![v.key] = null;
      this.fadeOut(v);
    }
  }

  private noteOff(ch: number, key: number): void {
    const v = this.held[ch]![key];
    if (!v) return;
    this.held[ch]![key] = null;
    if (this.channels[ch]!.flags & 2) {
      // Legato: the note keeps sounding until another held note on the channel exists.
      if (this.voices.some((o) => o.channel === ch && o.releasePos < 0 && o !== v)) v.releasePos = 0;
    } else v.releasePos = 0;
  }

  private noteOn(ch: number, key: number, velocity: number): void {
    this.noteOff(ch, key);
    const c = this.channels[ch]!;
    if (c.flags & 2) {
      // Portamento: an already held note on the channel glides to the new key instead of a new voice.
      for (const v of this.voices) {
        if (v.channel !== ch || v.releasePos >= 0 || v.dead) continue;
        this.held[ch]![v.key] = null;
        this.held[ch]![key] = v;
        const now = v.pitch + ((v.portaDelta * v.portaLeft) >> 12);
        v.pitch += (key - v.key) << 8;
        v.portaDelta = now - v.pitch;
        v.portaLeft = 4096;
        v.key = key;
        return;
      }
    }
    const patch: MusicPatch | undefined = this.bank.patches.get(c.patch);
    const k = patch?.keys[key];
    if (!patch || !k) return;
    const sample = this.bank.samples.get(k.sampleRef);
    if (!sample || sample.samples.length === 0) return;
    const v = new Voice(
      ch, key, sample, k.shape, k.exclusive,
      (velocity * velocity * k.volume * patch.volume + 1024) >> 11,
      k.pan & 255, (key << 8) - k.root, k.loop, this.stepFrames,
    );
    if (c.sampleOffset !== 0) v.pos = (sample.samples.length * c.sampleOffset) / FULL;
    v.step = this.rateOf(v);
    this.gainsNow(v);
    if (k.exclusive >= 0) {
      const old = this.exclusiveOf[ch]![k.exclusive];
      if (old && old.releasePos < 0) {
        this.held[ch]![old.key] = null;
        old.releasePos = 0;
      }
      this.exclusiveOf[ch]![k.exclusive] = v;
    }
    this.voices.push(v);
    this.held[ch]![key] = v;
  }

  /** Sample frames per output frame, quantised to 1/256 as the client steps it. */
  private rateOf(v: Voice): number {
    const c = this.channels[v.channel]!;
    let p = ((v.portaDelta * v.portaLeft) >> 12) + v.pitch;
    p += ((c.bend - 8192) * c.bendRange) >> 12;
    const s = v.shape;
    if (s.vibratoRate > 0 && (s.vibratoDepth > 0 || c.mod > 0)) {
      let depth = s.vibratoDepth << 2;
      const fade = s.vibratoDelay << 1;
      if (v.vibTicks < fade) depth = Math.trunc((depth * v.vibTicks) / fade);
      depth += c.mod >> 7;
      p += Math.trunc(Math.sin((v.vibPhase & 511) * ((2 * Math.PI) / 512)) * depth);
    }
    const q = Math.floor((v.sample.sampleRate * 256 * 2 ** (p / 3072)) / this.rate + 0.5);
    return Math.max(1, q) / 256;
  }

  /** Voice volume in client units (before pan). */
  private volumeOf(v: Voice): number {
    const c = this.channels[v.channel]!;
    const s = v.shape;
    let x = (c.volume * c.expression + 4096) >> 13;
    x = (x * x + 16384) >> 15;
    x = (x * v.baseVolume + 16384) >> 15;
    if (s.decay > 0) x = Math.floor(x * 0.5 ** (1.953125e-5 * v.decayPos * s.decay) + 0.5);
    if (s.attack) x = (x * envLevel(s.attack.points, v.attackIdx, v.attackPos) + 32) >> 6;
    if (v.releasePos > 0 && s.release) x = (x * envLevel(s.release.points, v.releaseIdx, v.releasePos) + 32) >> 6;
    return x;
  }

  /** Channel pan combined with the key's pan, 0..16384. */
  private panOf(v: Voice): number {
    const cp = this.channels[v.channel]!.pan;
    return cp < 8192 ? (cp * v.keyPan + 32) >> 6 : 16384 - (((128 - v.keyPan) * (16384 - cp) + 32) >> 6);
  }

  private gainsFor(v: Voice): [number, number] {
    const vol = this.volumeOf(v);
    const pan = this.panOf(v);
    return [(vol * Math.sqrt((16384 - pan) / 8192)) / FULL, (vol * Math.sqrt(pan / 8192)) / FULL];
  }

  private gainsNow(v: Voice): void {
    [v.gl, v.gr] = this.gainsFor(v);
    v.dl = v.dr = 0;
  }

  private fadeOut(v: Voice): void {
    v.dying = true;
    v.dl = -v.gl / this.stepFrames;
    v.dr = -v.gr / this.stepFrames;
    v.countdown = this.stepFrames;
  }

  private renderVoice(v: Voice, l: Float32Array, r: Float32Array, at: number, n: number): void {
    while (n > 0 && !v.dead) {
      const chunk = Math.min(n, v.countdown);
      if (!v.ended) this.mix(v, l, r, at, chunk);
      else {
        v.gl += v.dl * chunk;
        v.gr += v.dr * chunk;
      }
      at += chunk;
      n -= chunk;
      v.countdown -= chunk;
      if (v.countdown === 0) {
        v.countdown = this.stepFrames;
        if (v.dying) this.remove(v);
        else this.envelopeStep(v);
      }
    }
  }

  private mix(v: Voice, l: Float32Array, r: Float32Array, at: number, n: number): void {
    const d = v.sample.samples;
    const len = d.length;
    const a = v.sample.loopStart;
    const b = Math.min(v.sample.loopEnd, len);
    const looping = v.loop && b > a;
    const ping = v.sample.pingPong;
    let { pos, dir, gl, gr } = v;
    const { dl, dr } = v;
    const step = v.step;
    for (let i = 0; i < n; i++) {
      const j = pos | 0;
      const s0 = d[j]!;
      const s1 = j + 1 < len ? d[j + 1]! : looping && !ping ? d[a]! : s0;
      const s = (s0 + (s1 - s0) * (pos - j)) / 32768;
      l[at + i]! += s * gl;
      r[at + i]! += s * gr;
      gl += dl;
      gr += dr;
      pos += step * dir;
      if (looping) {
        if (dir > 0 && pos >= b) {
          if (ping) {
            pos = 2 * b - pos - 1 / 256;
            dir = -1;
          } else pos = a + ((pos - a) % (b - a));
        } else if (dir < 0 && pos < a) {
          pos = 2 * a - pos;
          dir = 1;
        }
      } else if (pos >= len - 1) {
        v.ended = true;
        gl += dl * (n - i - 1);
        gr += dr * (n - i - 1);
        break;
      }
    }
    v.pos = pos;
    v.dir = dir;
    v.gl = gl;
    v.gr = gr;
  }

  private remove(v: Voice): void {
    v.dead = true;
    if (v.releasePos >= 0 && v.exclusive > 0 && this.exclusiveOf[v.channel]![v.exclusive] === v) this.exclusiveOf[v.channel]![v.exclusive] = null;
    if (this.held[v.channel]![v.key] === v) this.held[v.channel]![v.key] = null;
  }

  /** The client's 10 ms voice update: portamento, pitch, vibrato, decay, envelopes, then a ramp to the new gains. */
  private envelopeStep(v: Voice): void {
    if (v.releasePos >= 0 && v.ended) {
      this.remove(v);
      return;
    }
    const c = this.channels[v.channel]!;
    if (v.portaLeft > 0) v.portaLeft = Math.max(0, v.portaLeft - Math.floor(16 * 2 ** (c.portaTime / 2032) + 0.5));
    v.step = this.rateOf(v);
    const s = v.shape;
    v.vibTicks++;
    v.vibPhase += s.vibratoRate;
    const keyFactor = (((v.key - 60) << 8) + ((v.portaDelta * v.portaLeft) >> 12)) / 196608;
    if (s.decay > 0) v.decayPos += speed(s.decayScale, keyFactor);
    let done = false;
    if (s.attack) {
      const p = s.attack.points;
      v.attackPos += speed(s.attackScale, keyFactor);
      while (v.attackIdx < p.length - 2 && v.attackPos > (p[v.attackIdx + 2]! & 255) << 8) v.attackIdx += 2;
      if (v.attackIdx === p.length - 2 && p[v.attackIdx + 1] === 0) done = true;
    }
    const excl = v.exclusive;
    if (v.releasePos >= 0 && s.release && !(c.flags & 1) && (excl < 0 || this.exclusiveOf[v.channel]![excl] !== v)) {
      const p = s.release.points;
      v.releasePos += speed(s.releaseScale, keyFactor);
      while (v.releaseIdx < p.length - 2 && v.releasePos > (p[v.releaseIdx + 2]! & 255) << 8) v.releaseIdx += 2;
      if (v.releaseIdx === p.length - 2) done = true;
    }
    if (done) {
      this.fadeOut(v);
      return;
    }
    const [tl, tr] = this.gainsFor(v);
    v.dl = (tl - v.gl) / this.stepFrames;
    v.dr = (tr - v.gr) / this.stepFrames;
  }
}

/** Renders a whole track plus up to `tailSeconds` of ring-out after its end (stops early once silent). */
export function renderTrack(track: MusicTrack, bank: MusicBank, rate = MUSIC_RATE, tailSeconds = 8): { left: Float32Array; right: Float32Array; frames: number } {
  const total = Math.ceil((track.duration + tailSeconds) * rate);
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  const synth = new MusicSynth(track, bank, rate);
  const body = Math.ceil(track.duration * rate);
  synth.render(left, right, body);
  let at = body;
  const block = Math.floor(rate / 10);
  while (at < total && synth.active > 0) {
    const n = Math.min(block, total - at);
    synth.render(left, right, n, at);
    at += n;
  }
  return { left, right, frames: at };
}
