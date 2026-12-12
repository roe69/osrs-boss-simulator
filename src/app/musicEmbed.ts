// Music embed (docs/embed.md "Music embed"): `?embed=music` boots no renderer, ring or UI; it loads only what the
// asked tracks need (master index, index 6 table, the tracks, their patches and samples) and plays them for a
// host page over postMessage.

import { CacheArchiveReader, OpenRs2Source, createStore, loadMusicBank, loadMusicTrack } from '../cache';
import { Archive, DEFAULT_CACHE_ID, DEFAULT_OPENRS2_BASE } from '../shared';
import { DEFAULT_FADE_MS } from '../audio/music/fade';
import { MusicPlayer, type MusicSource } from '../audio/music/player';
import { createLoadSum } from './embed';

/** Parallel fetches: a cold load is ~100 small groups, so a few at a time keep OpenRS2's load low. Own value. */
const MUSIC_FETCH_CONCURRENCY = 8;

const unit = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : null);

export interface MusicEmbedQuery {
  /** `tracks=<name,name>`: loaded at boot, in order, before any is asked. */
  readonly tracks: readonly string[];
  /** `volume=<0..1>`: master volume from boot, before any message (0 = muted from the first moment). */
  readonly volume: number | null;
}

/** `embed=music` (and optional `tracks=`); null for any other page. */
export function parseMusicEmbed(search: string): MusicEmbedQuery | null {
  const q = new URLSearchParams(search);
  if (q.get('embed') !== 'music') return null;
  const tracks = (q.get('tracks') ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const v = q.get('volume');
  return { tracks: [...new Set(tracks)], volume: v === null || v.trim() === '' ? null : unit(Number(v)) };
}

export type MusicCommand =
  | { readonly type: 'sim:music'; readonly track: string | null; readonly fadeMs: number; readonly volume: number | null }
  | { readonly type: 'sim:volume'; readonly volume: number }
  | { readonly type: 'sim:resume' };

/** A host message for the music embed, checked; null for anything else. */
export function musicCommand(data: unknown): MusicCommand | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (d.type === 'sim:music') {
    if (d.track !== null && (typeof d.track !== 'string' || !d.track.trim())) return null;
    const fade = typeof d.fadeMs === 'number' && Number.isFinite(d.fadeMs) ? Math.min(60_000, Math.max(0, d.fadeMs)) : DEFAULT_FADE_MS;
    return { type: 'sim:music', track: d.track === null ? null : d.track.trim().toLowerCase(), fadeMs: fade, volume: unit(d.volume) };
  }
  if (d.type === 'sim:volume') {
    const v = unit(d.volume);
    return v === null ? null : { type: 'sim:volume', volume: v };
  }
  if (d.type === 'sim:resume') return { type: 'sim:resume' };
  return null;
}

export function bootMusicEmbed(query: MusicEmbedQuery): void {
  const toHost = (msg: object): void => {
    if (window.parent !== window) window.parent.postMessage(msg, '*');
  };
  const reader = new CacheArchiveReader(
    DEFAULT_CACHE_ID,
    new OpenRs2Source(DEFAULT_OPENRS2_BASE, DEFAULT_CACHE_ID, MUSIC_FETCH_CONCURRENCY),
    createStore(true),
    [Archive.MusicTracks],
  );
  const loads = createLoadSum();
  loads.update('index', 0, 1);
  const ready = reader.init().then(() => loads.update('index', 1, 1));
  const sources = new Map<string, Promise<MusicSource | null>>();
  const load = (name: string): Promise<MusicSource | null> => {
    let p = sources.get(name);
    if (!p) {
      loads.update(name, 0, 1);
      changed();
      p = ready
        .then(() => loadMusicTrack(reader, name))
        .then(async (track) => {
          if (!track) return null;
          loads.update(name, 1, 1);
          const bank = await loadMusicBank(reader, track, (done, total) => {
            loads.update(name, 1 + done, 1 + total);
            changed();
          });
          return { track, bank };
        })
        .catch((e: unknown) => {
          console.warn(`music: ${name} failed to load`, e);
          return null;
        })
        .finally(changed);
      sources.set(name, p);
    }
    return p;
  };

  let sent = '';
  let due = 0;
  const send = (): void => {
    due = 0;
    const s = player.state();
    const msg = { type: 'sim:music-state', playing: s.playing, blocked: s.blocked, track: s.track, loaded: loads.loaded, total: loads.total };
    const key = JSON.stringify(msg);
    if (key === sent) return;
    sent = key;
    toHost(msg);
  };
  /** State changes are sent at most every 100 ms (load progress ticks per file). */
  function changed(): void {
    if (!due) due = window.setTimeout(send, 100) as unknown as number;
  }
  const player = new MusicPlayer({ load, changed });
  player.init();
  if (query.volume !== null) player.setVolume(query.volume);

  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || window.parent === window) return;
    const c = musicCommand(e.data);
    if (!c) return;
    if (c.type === 'sim:resume') player.resume();
    else if (c.type === 'sim:volume') player.setVolume(c.volume);
    else void player.play(c.track, c.fadeMs, c.volume ?? 1);
  });
  // A click or key press inside the frame itself also unblocks the context.
  for (const t of ['pointerdown', 'keydown'] as const) window.addEventListener(t, () => player.resume(), { capture: true });
  toHost({ type: 'sim:hello' });
  changed();
  void (async () => {
    for (const name of query.tracks) await load(name);
  })();
}
