// Persisted settings (localStorage). Every storage access is in try/catch: private windows and blocked
// storage fall back to in-memory settings. Stored values are merged over DEFAULT_SETTINGS leaf by leaf,
// so a stored value of the wrong type (or a renamed key) never breaks a newer build.

import { DEFAULT_SETTINGS, SETTINGS_VERSION, type CreateSettingsStore, type Settings, type SettingsSection, type SettingsStore, type SimAddon } from '../../shared';

/** The slice of Storage the store uses (tests pass a fake). */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

type Json = unknown;

function isObject(v: Json): v is Record<string, Json> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Stored over defaults: keep a stored leaf only when its type matches the default's. */
export function mergeOverDefaults<T>(defaults: T, stored: Json): T {
  if (isObject(defaults)) {
    if (!isObject(stored)) return defaults;
    const out: Record<string, Json> = {};
    for (const [k, d] of Object.entries(defaults)) out[k] = mergeOverDefaults(d, stored[k]);
    return out as T;
  }
  if (Array.isArray(defaults)) {
    if (!Array.isArray(stored) || stored.length !== defaults.length) return defaults;
    return defaults.map((d, i) => mergeOverDefaults(d, stored[i])) as T;
  }
  return typeof stored === typeof defaults ? (stored as T) : defaults;
}

/** Value at a dotted path ("graphics.fpsCap"), undefined when absent. */
export function getPath(root: Json, path: string): Json {
  let cur: Json = root;
  for (const part of path.split('.')) {
    if (!isObject(cur)) return undefined;
    cur = cur[part];
  }
  return cur;
}

/** Copy of root with the value at path replaced (path must exist). */
export function setPath<T>(root: T, path: string, value: Json): T {
  const [head, ...rest] = path.split('.');
  if (head === undefined || !isObject(root) || !(head in root)) return root;
  const next = rest.length === 0 ? value : setPath(root[head], rest.join('.'), value);
  return { ...root, [head]: next } as T;
}

/**
 * Upgrade stored json to SETTINGS_VERSION. Json without a version predates versioning (1).
 * Each step runs once: the next save writes the current version.
 */
export function migrateStored(stored: Json): Json {
  if (!isObject(stored)) return stored;
  const version = typeof stored.version === 'number' ? stored.version : 1;
  let out: Record<string, Json> = stored;
  if (version < 2) {
    // Older builds defaulted every volume to 0.1 (near silent): take the new defaults once.
    const audio = isObject(out.audio) ? out.audio : {};
    const { master, soundEffects, areaSounds } = DEFAULT_SETTINGS.audio;
    out = { ...out, audio: { ...audio, master, soundEffects, areaSounds } };
  }
  if (version < 3) {
    // The attack timer is on by default now; older builds saved it off.
    const plugins = isObject(out.plugins) ? out.plugins : {};
    const timer = isObject(plugins.attackTimer) ? plugins.attackTimer : {};
    out = { ...out, plugins: { ...plugins, attackTimer: { ...timer, on: true } } };
  }
  // 4 dropped the offset of an overlay part that has since been renamed: parsePositions ignores the old name.
  if (version < 5) {
    // Input lag default 0 -> 30 ms: a saved 0 (the old default) takes the new one; a chosen value stays.
    const sim = isObject(out.simulation) ? out.simulation : null;
    if (sim && sim.inputLagMs === 0) out = { ...out, simulation: { ...sim, inputLagMs: DEFAULT_SETTINGS.simulation.inputLagMs } };
  }
  if (version < 6) {
    // Expand pitch limit default off -> on (Camera plugin defaults): a saved off (the old default) takes it.
    const plugins = isObject(out.plugins) ? out.plugins : null;
    const cam = plugins && isObject(plugins.camera) ? plugins.camera : null;
    if (plugins && cam && cam.expandPitch === false) out = { ...out, plugins: { ...plugins, camera: { ...cam, expandPitch: true } } };
  }
  if (version < 7) {
    // Pause when unfocused on -> off: a saved on (the old default) is turned off once; it can be turned back on.
    const cd = isObject(out.countdown) ? out.countdown : null;
    if (cd && cd.pauseWhenUnfocused === true) out = { ...out, countdown: { ...cd, pauseWhenUnfocused: false } };
  }
  if (version < 8) {
    // Brightness default 0.6 -> 0.8 (the game's) and range 0.4-1.2 -> 0.5-1.0 (the game's slider): a saved 0.6
    // takes the new default, a chosen value is clamped into the range.
    const gfx = isObject(out.graphics) ? out.graphics : null;
    const b = gfx?.brightness;
    if (gfx && typeof b === 'number') {
      const next = b === 0.6 ? DEFAULT_SETTINGS.graphics.brightness : Math.min(1, Math.max(0.5, b));
      if (next !== b) out = { ...out, graphics: { ...gfx, brightness: next } };
    }
  }
  return out;
}

function defaultStorage(): KeyValueStorage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** DEFAULT_SETTINGS with each add-on plugin's defaults under plugins.<key>. */
export function settingsDefaults(addon: SimAddon | null): Settings {
  const extra = addon?.plugins ?? [];
  if (extra.length === 0) return DEFAULT_SETTINGS;
  const plugins: Record<string, unknown> = { ...DEFAULT_SETTINGS.plugins };
  for (const p of extra) plugins[p.key] = { ...p.defaults };
  return { ...DEFAULT_SETTINGS, plugins: plugins as unknown as Settings['plugins'] };
}

/** Store over an explicit storage (null = memory only). */
export function makeSettingsStore(storageKey: string, storage: KeyValueStorage | null, defaults: Settings = DEFAULT_SETTINGS): SettingsStore {
  let current: Settings = defaults;
  try {
    const raw = storage?.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as Json;
      current = mergeOverDefaults(defaults, migrateStored(parsed));
      // Write the migrated copy back so a step never runs over a later change.
      if (!isObject(parsed) || parsed.version !== SETTINGS_VERSION) {
        try {
          storage?.setItem(storageKey, JSON.stringify({ ...current, version: SETTINGS_VERSION }));
        } catch {
          // Blocked storage: the migration reruns next load, harmless.
        }
      }
    }
  } catch {
    current = defaults;
  }
  const subs = new Set<(s: Settings) => void>();

  const commit = (next: Settings): void => {
    current = next;
    try {
      storage?.setItem(storageKey, JSON.stringify({ ...next, version: SETTINGS_VERSION }));
    } catch {
      // Quota or blocked storage: keep the in-memory value.
    }
    for (const fn of [...subs]) fn(current);
  };

  return {
    get: () => current,
    set<S extends SettingsSection>(section: S, patch: Partial<Settings[S]>): void {
      const merged = mergeOverDefaults(current[section], { ...current[section], ...patch });
      commit({ ...current, [section]: merged });
    },
    reset(path?: string): void {
      if (!path) return commit(defaults);
      const d = getPath(defaults, path);
      if (d === undefined) return;
      commit(setPath(current, path, d));
    },
    defaults: () => defaults,
    subscribe(fn) {
      subs.add(fn);
      return () => void subs.delete(fn);
    },
  };
}

export const createSettingsStore: CreateSettingsStore = (storageKey, addon = null) => makeSettingsStore(storageKey, defaultStorage(), settingsDefaults(addon));
