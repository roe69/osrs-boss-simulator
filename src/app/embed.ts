// Stage embed mode (docs/embed.md): `?embed=stage` shows only the boss select stage, for a host page that frames
// the sim as a 3D showcase and drives it with postMessage. Pure: the query and message contract.

import type { EncounterInfo, ShowcaseInfo } from '../shared';
import type { RingFit } from './ring';

/** The embed query: the ring's slot keys in order (null = every boss, the usual order) and the asked front slot. */
export interface EmbedQuery {
  /** Encounter ids and `npc:<id>` keys (any npc from the cache), in ring order. */
  readonly bosses: readonly string[] | null;
  readonly front: string | null;
  /** `fit=front`: each slot gets its own camera fit (ring.ts ringViews); anything else = one camera for every slot. */
  readonly fit: RingFit;
  /** `solo=1`: only the front slot is on the stage from the start (as sim:solo). */
  readonly solo: boolean;
  /** `preload=1`: sim:ready waits for the host's sim:preload and everything it names (docs/embed.md "Preload"). */
  readonly preload: boolean;
  /** `arena=1`: a boss with no scene ground of its own stands in its fight's arena (docs/embed.md "Arenas"). */
  readonly arena: boolean;
  /** `wait=1`: the ring comes later in a sim:ring; boot loads nothing slot-specific until then (docs/embed.md). */
  readonly wait: boolean;
}

const NPC_KEY = /^npc:(\d{1,7})$/;

/** The cache npc id of an `npc:<id>` slot key, or null for an encounter id. */
export function npcSlotId(key: string): number | null {
  const m = NPC_KEY.exec(key);
  return m ? Number(m[1]) : null;
}

/** Ring slot keys in order: known encounter ids and `npc:<digits>` keys; anything else and repeats are dropped. */
export function slotKeys(keys: readonly string[], known: readonly string[]): string[] {
  return [...new Set(keys.filter((k) => known.includes(k) || npcSlotId(k) !== null))];
}

/** A sim:ring's slots and front, checked as the query's `bosses` / `front` are; null when no slot is left. */
export function stageRing(c: { readonly bosses: readonly string[]; readonly front: string | null }, known: readonly string[]): { bosses: string[]; front: string | null } | null {
  const bosses = slotKeys(c.bosses.map((k) => k.trim()), known);
  return bosses.length ? { bosses, front: c.front } : null;
}

/**
 * `embed=stage` with `bosses=<key,key,...>` and `npcs=<id,id,...>` (each id read as `npc:<id>`, after the bosses),
 * `front=<key>`, `fit=front`, `solo=1`, `preload=1`, `arena=1` and `wait=1`; null without embed=stage. Keys as slotKeys.
 */
export function parseEmbed(search: string, known: readonly string[]): EmbedQuery | null {
  const q = new URLSearchParams(search);
  if (q.get('embed') !== 'stage') return null;
  const list = (name: string): string[] => (q.get(name) ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const ids = slotKeys([...list('bosses'), ...list('npcs').map((id) => `npc:${id}`)], known);
  return {
    bosses: ids.length ? ids : null, front: q.get('front'), fit: q.get('fit') === 'front' ? 'front' : 'ring', solo: q.get('solo') === '1',
    preload: q.get('preload') === '1', arena: q.get('arena') === '1', wait: q.get('wait') === '1',
  };
}

/**
 * The stage entry of a cache npc slot: no fight, no setup, only what the ring and its dock DOM read. `showcase`: the
 * seqs it plays (stageNpcSeqs.ts npcShowcase), none = it only idles.
 */
export function npcSlotInfo(npcId: number, name: string, showcase?: ShowcaseInfo): EncounterInfo {
  return {
    id: `npc:${npcId}`, name: name || `Npc ${npcId}`, subtitle: '', wikiUrl: '', tags: [], lobbyNpcId: npcId,
    options: [], presets: [], practice: [], ...(showcase ? { showcase } : {}),
  };
}

/** A host message the sim acts on. */
export type EmbedCommand =
  /** `swap: 'fade'` while solo: the slot changes in place under a dissolve, not a despawn / spawn (docs/embed.md "Fade swap"). */
  | { readonly type: 'sim:select'; readonly id: string; readonly swap?: 'fade' }
  | { readonly type: 'sim:hold'; readonly on: boolean }
  /** Only the front slot on the stage, the others despawn; a select then swaps it in place. */
  | { readonly type: 'sim:solo'; readonly on: boolean }
  /**
   * No slot on the stage (every one despawns), only the scene; off spawns the front slot (all of them unless solo) back.
   * `swap: 'fade'`: the change goes under the copy of the fade swap asked with it (docs/embed.md "Fade swap").
   */
  | { readonly type: 'sim:empty'; readonly on: boolean; readonly swap?: 'fade' }
  /**
   * A scene (stageScene.ts parseScene checks it) or null to clear it. `swap: 'fade'` dissolves from the shown scene
   * to this one in place instead of the despawn / spawn (docs/embed.md "Spawn and despawn").
   */
  | { readonly type: 'sim:scene'; readonly scene: unknown; readonly swap?: 'fade' }
  /** CSS px of the frame the host covers on each side: the camera centres the front slot in the rest. */
  | { readonly type: 'sim:inset'; readonly inset: Inset }
  /** fit=front: the stage is a tall one (true), a wide one (false), or by its aspect (null, the default). */
  | { readonly type: 'sim:tall'; readonly on: boolean | null }
  /** With `preload=1`: every scene the host will send (each checked by parseScene), loaded before sim:ready. */
  | { readonly type: 'sim:preload'; readonly scenes: readonly unknown[] }
  /** With `wait=1`: the ring's slot keys and front, as the query's `bosses` / `front` (stageRing checks them). */
  | { readonly type: 'sim:ring'; readonly bosses: readonly string[]; readonly front: string | null };

/** Frame edges a host covers, CSS px. */
export interface Inset {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}
export const NO_INSET: Inset = { left: 0, right: 0, top: 0, bottom: 0 };

/** Least share of each side of the frame the stage keeps, whatever the insets ask. */
export const INSET_KEEP = 0.3;

/**
 * The tick of a scene's loop that plays on an engine tick (sim:tick): `t0` the engine tick its clock began on,
 * `start` the loop tick it opens on. null before the clock began. A `once` scene counts on past its loop.
 */
export function sceneLoopTick(engineTick: number, t0: number, start: number, loop: number, once = false): number | null {
  if (!Number.isFinite(t0) || engineTick < t0) return null;
  const t = engineTick - t0 + start;
  return once ? t : t % loop;
}

/**
 * The stage rectangle of a w x h frame with its insets cut off; each axis keeps at least INSET_KEEP of the frame,
 * the cut shared between its two sides as asked.
 */
export function insetStage(w: number, h: number, inset: Inset): { x: number; y: number; w: number; h: number } {
  const axis = (size: number, a: number, b: number): [number, number] => {
    const room = size * (1 - INSET_KEEP), k = a + b > room ? room / (a + b) : 1;
    return [a * k, size - (a + b) * k];
  };
  const [x, sw] = axis(w, inset.left, inset.right);
  const [y, sh] = axis(h, inset.top, inset.bottom);
  return { x, y, w: sw, h: sh };
}

const px = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1e5, v)) : 0);

/** The command in a message's data, or null for anything else. */
export function embedCommand(data: unknown): EmbedCommand | null {
  const d = data as { type?: unknown; id?: unknown; on?: unknown; scene?: unknown; left?: unknown; right?: unknown; top?: unknown; bottom?: unknown } | null;
  if (d?.type === 'sim:inset') return { type: 'sim:inset', inset: { left: px(d.left), right: px(d.right), top: px(d.top), bottom: px(d.bottom) } };
  if (d?.type === 'sim:select' && typeof d.id === 'string') {
    return (d as { swap?: unknown }).swap === 'fade' ? { type: 'sim:select', id: d.id, swap: 'fade' } : { type: 'sim:select', id: d.id };
  }
  if (d?.type === 'sim:hold') return { type: 'sim:hold', on: !!d.on };
  if (d?.type === 'sim:solo') return { type: 'sim:solo', on: !!d.on };
  if (d?.type === 'sim:empty') {
    return (d as { swap?: unknown }).swap === 'fade' ? { type: 'sim:empty', on: !!d.on, swap: 'fade' } : { type: 'sim:empty', on: !!d.on };
  }
  if (d?.type === 'sim:tall') return { type: 'sim:tall', on: typeof d.on === 'boolean' ? d.on : null };
  if (d?.type === 'sim:scene' && 'scene' in d) {
    return (d as { swap?: unknown }).swap === 'fade' ? { type: 'sim:scene', scene: d.scene ?? null, swap: 'fade' } : { type: 'sim:scene', scene: d.scene ?? null };
  }
  if (d?.type === 'sim:preload') {
    const scenes = (d as { scenes?: unknown }).scenes;
    return { type: 'sim:preload', scenes: Array.isArray(scenes) ? scenes.filter((x) => x !== null && x !== undefined) : [] };
  }
  if (d?.type === 'sim:ring') {
    const r = d as { bosses?: unknown; front?: unknown };
    const bosses = Array.isArray(r.bosses) ? r.bosses.filter((k): k is string => typeof k === 'string') : [];
    return { type: 'sim:ring', bosses, front: typeof r.front === 'string' ? r.front : null };
  }
  return null;
}

/** A sim:progress sum over several require() calls (see createLoadSum). */
export interface LoadSum {
  update(key: string, done: number, total: number): void;
  readonly loaded: number;
  readonly total: number;
}

/**
 * Load progress over several require() calls (sim:progress): each call's latest done / total under its own key,
 * summed. Neither sum ever goes down; the share can, when a later call adds to the total.
 */
export function createLoadSum(): LoadSum {
  const calls = new Map<string, { done: number; total: number }>();
  let loaded = 0, total = 0;
  return {
    update(key, done, t) {
      const c = calls.get(key) ?? { done: 0, total: 0 };
      c.done = Math.max(c.done, done);
      c.total = Math.max(c.total, t, c.done);
      calls.set(key, c);
      let l = 0, s = 0;
      for (const x of calls.values()) (l += x.done), (s += x.total);
      loaded = Math.max(loaded, l);
      total = Math.max(total, s, loaded);
    },
    get loaded() {
      return loaded;
    },
    get total() {
      return total;
    },
  };
}
