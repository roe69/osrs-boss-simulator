// Audio module: plays snapshot SoundViews with WebAudio. One AudioContext, resumed on the first user gesture;
// graph = per-sound gain -> effects / area channel gain -> master gain -> destination.

import type { AudioDeps, AudioOut, AudioSnapshot, AreaSoundExtras, CreateAudio, SoundPcm } from '../shared/audio';
import type { SoundView } from '../shared/scene';
import { clockSpeed, type Settings } from '../shared/settings';
import { areaAttenuation, channelGain, clientVolume, startDelaySec, unrollPcm } from './mix';

export { areaAttenuation, channelGain, clientVolume, startDelaySec, unrollPcm } from './mix';

/** Decoded AudioBuffers kept (LRU by sound id and loop count). */
const BUFFER_CACHE = 96;

type AudioSettings = Pick<Settings, 'audio' | 'simulation'>;

class WebAudioOut implements AudioOut {
  private ctx: AudioContext | undefined;
  private master: GainNode | undefined;
  private effects: GainNode | undefined;
  private area: GainNode | undefined;
  private readonly pcmCache = new Map<number, SoundPcm | null>();
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly live = new Set<AudioBufferSourceNode>();
  private settings: AudioSettings;
  private focused = true;
  private lastTick = -1;
  private gestureOff: (() => void) | undefined;
  started = 0;

  constructor(private readonly deps: AudioDeps, settings: AudioSettings) {
    this.settings = settings;
    const target = deps.gestureTarget !== undefined ? deps.gestureTarget : typeof window !== 'undefined' ? window : null;
    if (target) {
      const onGesture = (): void => this.resume();
      for (const t of ['pointerdown', 'keydown'] as const) target.addEventListener(t, onGesture, { capture: true });
      this.gestureOff = () => {
        for (const t of ['pointerdown', 'keydown'] as const) target.removeEventListener(t, onGesture, { capture: true });
      };
    }
  }

  private context(): AudioContext | undefined {
    if (this.ctx) return this.ctx;
    try {
      const ctx = this.deps.createContext ? this.deps.createContext() : new AudioContext();
      this.master = ctx.createGain();
      this.effects = ctx.createGain();
      this.area = ctx.createGain();
      this.effects.connect(this.master);
      this.area.connect(this.master);
      this.master.connect(ctx.destination);
      this.ctx = ctx;
      this.applyGains();
    } catch {
      return undefined;
    }
    return this.ctx;
  }

  private applyGains(): void {
    if (!this.ctx || !this.master || !this.effects || !this.area) return;
    const a = this.settings.audio;
    const muted = !this.focused && a.muteWhenUnfocused;
    // channelGain is master * channel; split so one master node scales both channels.
    this.master.gain.value = muted ? 0 : clamp01(a.master);
    this.effects.gain.value = clientVolume(a.soundEffects);
    this.area.gain.value = clientVolume(a.areaSounds);
  }

  resume(): void {
    const ctx = this.context();
    if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => undefined);
  }

  setSettings(settings: AudioSettings): void {
    this.settings = settings;
    this.applyGains();
  }

  setFocused(focused: boolean): void {
    this.focused = focused;
    this.applyGains();
  }

  play(snapshot: AudioSnapshot, cycleNow: number): void {
    if (snapshot.tick === this.lastTick) return;
    this.lastTick = snapshot.tick;
    if (snapshot.sounds.length === 0) return;
    const ctx = this.ctx;
    // Before the first gesture the context is suspended; sounds then are dropped, not queued into a burst.
    if (!ctx || ctx.state !== 'running') return;
    const listener = snapshot.actors.find((a) => a.key === snapshot.localPlayer)?.tile ?? null;
    const speed = clockSpeed(this.settings.simulation);
    for (const view of snapshot.sounds as readonly (SoundView & AreaSoundExtras)[]) {
      const isArea = view.tile !== null;
      if (channelGain(this.settings.audio, isArea, true) <= 0) continue;
      const att = (isArea ? areaAttenuation(view, listener) : 1) * Math.min(Math.max(view.volume ?? 127, 0), 127) / 127;
      if (att <= 0) continue;
      const buf = this.buffer(ctx, view.soundId, view.loops);
      if (!buf) continue;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      // Synth PCM is 22050 Hz; playback speed scales delays, not pitch.
      const out = isArea ? this.area! : this.effects!;
      if (att < 1) {
        const g = ctx.createGain();
        g.gain.value = att;
        src.connect(g);
        g.connect(out);
      } else {
        src.connect(out);
      }
      this.live.add(src);
      src.onended = () => {
        this.live.delete(src);
        src.disconnect();
      };
      src.start(ctx.currentTime + startDelaySec(view.startCycle, snapshot.cycleBase, cycleNow, speed));
      this.started++;
    }
  }

  private buffer(ctx: AudioContext, id: number, loops: number): AudioBuffer | undefined {
    const key = `${id}:${loops}`;
    const hit = this.buffers.get(key);
    if (hit) {
      this.buffers.delete(key);
      this.buffers.set(key, hit);
      return hit;
    }
    const pcm = this.pcm(id);
    if (!pcm || pcm.samples.length === 0) return undefined;
    const data = unrollPcm(pcm, loops);
    const buf = ctx.createBuffer(1, data.length, pcm.sampleRate);
    buf.copyToChannel(data, 0);
    this.buffers.set(key, buf);
    if (this.buffers.size > BUFFER_CACHE) this.buffers.delete(this.buffers.keys().next().value!);
    return buf;
  }

  private pcm(id: number): SoundPcm | null {
    let pcm = this.pcmCache.get(id);
    if (pcm === undefined) {
      pcm = this.deps.pcm(id) ?? null;
      // Not loaded yet: retry on a later play rather than caching the miss.
      if (pcm) this.pcmCache.set(id, pcm);
    }
    return pcm;
  }

  prepare(soundId: number): void {
    this.pcm(soundId);
  }

  stopAll(): void {
    for (const s of this.live) {
      try {
        s.stop();
      } catch {
        // never started
      }
    }
    this.live.clear();
    this.lastTick = -1;
  }

  dispose(): void {
    this.stopAll();
    this.gestureOff?.();
    void this.ctx?.close().catch(() => undefined);
    this.ctx = undefined;
  }
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : Number.isFinite(v) ? v : 0;
}

export const createAudio: CreateAudio = (deps, settings) => new WebAudioOut(deps, settings);
