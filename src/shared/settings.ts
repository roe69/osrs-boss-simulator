// Settings model (docs/ux.md 5-7, our names). Defaults are those of docs/ux.md 5 unless noted.

import type { SimAddon } from './addon';
import type { FpsCap } from './clock';
import type { Unsubscribe } from './types';

/** Actions that can be bound to keys. */
export const KEY_ACTIONS = [
  'tab.combat', 'tab.skills', 'tab.inventory', 'tab.equipment', 'tab.prayer', 'tab.spellbook', 'tab.settings',
  'camera.left', 'camera.right', 'camera.up', 'camera.down',
  'sim.restart', 'sim.quickSearch', 'sim.close',
  'replay.playPause', 'replay.back', 'replay.forward', 'replay.start', 'replay.end',
] as const;
export type KeyAction = (typeof KEY_ACTIONS)[number];

/** A key chord in KeyboardEvent.code terms, e.g. "F1", "Ctrl+KeyR". */
export type KeyChord = string;

export interface Settings {
  readonly simulation: {
    readonly playbackSpeed: 0.5 | 1 | 2;
    /** Wall time of one game tick, 300..2400 ms (600 is the game's). */
    readonly tickLengthMs: number;
    /** Deliberate delay before a click counts (0..1000, step 10). */
    readonly inputLagMs: number;
  };
  readonly countdown: {
    readonly enabled: boolean;
    /** 1..5 ticks. */
    readonly lengthTicks: number;
    readonly pauseWhenUnfocused: boolean;
  };
  readonly graphics: {
    /** 0.40..1.20. */
    readonly brightness: number;
    /** 0.50..2.00. */
    readonly contrast: number;
    /** 0..2. */
    readonly saturation: number;
    /** 0.25..1.00. */
    readonly renderScale: number;
    readonly fpsCap: FpsCap;
    readonly antiAliasing: 'auto' | 'on' | 'off';
    readonly banding: 'game' | 'smooth';
    readonly smoothAnimations: boolean;
    readonly removeVertexSnapping: boolean;
    readonly drawDistance: number;
    readonly fogDepth: number;
  };
  readonly interface: {
    readonly layout: 'fixed' | 'resizable-classic' | 'resizable-modern';
    /** 1..3 in 1/6 steps. */
    readonly uiScale: number;
    readonly infoboxOutline: boolean;
    /** Draw an npc's health bar at its current hitpoints before anything has hit it. */
    readonly alwaysShowNpcHealth: boolean;
    readonly transparentSidePanel: boolean;
    readonly hotkeysCloseSidePanel: boolean;
    readonly transparentChatbox: boolean;
    readonly clickThroughChatbox: boolean;
    /** Alt + drag HUD positions, JSON per layout and window size (src/ui/hud/move.ts); '' = defaults. */
    readonly hudPositions: string;
  };
  readonly audio: {
    /** 0..1. */
    readonly master: number;
    readonly muteWhenUnfocused: boolean;
    readonly soundEffects: number;
    readonly areaSounds: number;
  };
  readonly keybinds: { readonly [K in KeyAction]: KeyChord };
  readonly plugins: {
    readonly antiDrag: { readonly on: boolean; readonly requireShift: boolean; readonly ctrlDragsNow: boolean; readonly delayMs: number };
    readonly attackTimer: { readonly on: boolean; readonly bar: boolean; readonly cooldownTicks: boolean };
    readonly bossHealthBar: { readonly on: boolean; readonly name: boolean; readonly hitpoints: boolean; readonly percent: boolean };
    readonly camera: { readonly on: boolean; readonly expandPitch: boolean; readonly invertYaw: boolean; readonly invertPitch: boolean; readonly rightClickMoves: boolean; readonly keySpeed: number; readonly dragSpeed: number; readonly innerLimit: boolean; readonly outerLimit: number; readonly zoomSpeed: number };
    /** The Defence level an npc has left after drains (Dragon warhammer, Bandos godsword, Arclight...). */
    readonly defenceTracker: { readonly on: boolean; readonly overhead: boolean; readonly infobox: boolean };
    readonly tickCounter: { readonly on: boolean; readonly infobox: boolean; readonly aboveHead: boolean; readonly cycleLength: number; readonly colors: readonly string[] };
    readonly tileIndicators: {
      readonly on: boolean;
      readonly trueTile: TileStyle;
      readonly hoverTile: TileStyle;
      readonly destinationTile: TileStyle;
    };
    readonly tileGrid: { readonly on: boolean; readonly color: string; readonly opacity: number; readonly width: number };
    /** RuneLite Ground Markers: colour of a newly marked tile, outline width, fill alpha 0..255. */
    readonly groundMarkers: { readonly on: boolean; readonly color: string; readonly borderWidth: number; readonly fillOpacity: number };
    readonly npcHighlight: { readonly on: boolean; readonly trueTile: boolean };
    readonly xpDrops: { readonly on: boolean; readonly predictedHit: boolean; readonly group: boolean; readonly icons: boolean; readonly speed: number };
    /** RuneLite Mouse Tooltips: the top menu entry in a box under the cursor. */
    readonly mouseTooltips: { readonly on: boolean };
    /** RuneLite Timers & Buffs, the timers the engine models: each switch is that timer's config. */
    readonly timers: {
      readonly on: boolean;
      readonly stamina: boolean;
      readonly overload: boolean;
      readonly prayerEnhance: boolean;
      readonly surge: boolean;
      readonly antipoison: boolean;
      readonly arceuus: boolean;
      readonly arceuusCooldown: boolean;
    };
    /** RuneLite Boosts Information (infoboxes; the panel and notification are not offered). */
    readonly boosts: {
      readonly on: boolean;
      readonly displayBoosts: 'none' | 'combat' | 'nonCombat' | 'both';
      readonly relativeBoost: boolean;
      readonly displayInfoboxes: boolean;
      readonly nextBuffChange: 'always' | 'boosted' | 'never';
      readonly nextDebuffChange: 'always' | 'boosted' | 'never';
      readonly boostThreshold: number;
    };
    /** RuneLite DPS Counter: the player's damage and DPS; autoPause / autoReset act when a boss dies, bossDamage counts boss hits only. */
    readonly dpsCounter: { readonly on: boolean; readonly showDamage: boolean; readonly autoPause: boolean; readonly autoReset: boolean; readonly bossDamage: boolean };
    /** RuneLite Special Attack Counter: an infobox per special attack weapon with its hit or damage count. */
    readonly specialCounter: { readonly on: boolean; readonly infobox: boolean };
    /** RuneLite Status Bars: counters, icons, the two bars' modes and the modern layout's bar width (3..40). */
    readonly statusBars: {
      readonly on: boolean;
      readonly counters: boolean;
      readonly icons: boolean;
      readonly left: BarModeSetting;
      readonly right: BarModeSetting;
      readonly barWidth: number;
    };
    /** RuneLite Metronome: a sound every tickCount ticks (0 = none), tick then tock, volumes 0..127 of the client's scale. */
    readonly metronome: { readonly on: boolean; readonly tickCount: number; readonly tickVolume: number; readonly tockVolume: number };
    /** RuneLite Key Remapping: KeyboardEvent.code per key ('' = none); a pressed source acts as the key it replaces. */
    readonly keyRemapping: KeyRemapping;
  };
}

export type BarModeSetting = 'disabled' | 'hitpoints' | 'prayer' | 'runEnergy' | 'specialAttack';

export interface KeyRemapping {
  readonly on: boolean;
  readonly remapCamera: boolean;
  readonly up: string;
  readonly down: string;
  readonly left: string;
  readonly right: string;
  readonly remapFKeys: boolean;
  readonly f1: string; readonly f2: string; readonly f3: string; readonly f4: string; readonly f5: string; readonly f6: string;
  readonly f7: string; readonly f8: string; readonly f9: string; readonly f10: string; readonly f11: string; readonly f12: string;
  readonly esc: string;
}

/** Outline style of a tile indicator. */
export interface TileStyle {
  readonly on: boolean;
  readonly color: string;
  readonly width: number;
  readonly cornersOnly: boolean;
}

/** Clock speed for the playback buttons and the tick length together: a 1200 ms tick at 1x runs at 0.5. */
export function clockSpeed(sim: Pick<Settings['simulation'], 'playbackSpeed' | 'tickLengthMs'>): number {
  const ms = Math.min(2400, Math.max(300, Number.isFinite(sim.tickLengthMs) ? sim.tickLengthMs : 600));
  return (sim.playbackSpeed * 600) / ms;
}

export const DEFAULT_SETTINGS: Settings = {
  // Input lag 30 ms: the default (a typical connection's click delay).
  simulation: { playbackSpeed: 1, tickLengthMs: 600, inputLagMs: 30 },
  countdown: { enabled: true, lengthTicks: 3, pauseWhenUnfocused: false },
  graphics: {
    brightness: 0.6,
    contrast: 1,
    saturation: 1,
    renderScale: 1,
    fpsCap: 144,
    antiAliasing: 'auto',
    // Rendering extras: banding .. fogDepth.
    banding: 'game',
    smoothAnimations: false,
    removeVertexSnapping: true,
    drawDistance: 0,
    fogDepth: 0,
  },
  interface: {
    layout: 'resizable-modern',
    uiScale: 1,
    infoboxOutline: true,
    alwaysShowNpcHealth: false,
    transparentSidePanel: true,
    hotkeysCloseSidePanel: false,
    transparentChatbox: true,
    clickThroughChatbox: true,
    hudPositions: '',
  },
  // Effects and area at the client's default 127 (100%); master is ours, half for headroom.
  audio: { master: 0.5, muteWhenUnfocused: true, soundEffects: 1, areaSounds: 1 },
  keybinds: {
    'tab.combat': 'F1',
    'tab.skills': 'F2',
    'tab.inventory': 'F3',
    'tab.equipment': 'F4',
    'tab.prayer': 'F5',
    'tab.spellbook': 'F6',
    'tab.settings': 'F11',
    'camera.left': 'KeyA',
    'camera.right': 'KeyD',
    'camera.up': 'KeyW',
    'camera.down': 'KeyS',
    'sim.restart': 'Ctrl+KeyR',
    'sim.quickSearch': 'Ctrl+KeyK',
    'sim.close': 'Escape',
    'replay.playPause': 'Space',
    'replay.back': 'ArrowLeft',
    'replay.forward': 'ArrowRight',
    'replay.start': 'Home',
    'replay.end': 'End',
  },
  plugins: {
    antiDrag: { on: true, requireShift: false, ctrlDragsNow: true, delayMs: 300 },
    attackTimer: { on: true, bar: true, cooldownTicks: false },
    bossHealthBar: { on: true, name: true, hitpoints: true, percent: true },
    camera: { on: true, expandPitch: true, invertYaw: false, invertPitch: false, rightClickMoves: false, keySpeed: 1, dragSpeed: 1, innerLimit: true, outerLimit: 400, zoomSpeed: 25 },
    defenceTracker: { on: true, overhead: true, infobox: true },
    tickCounter: { on: true, infobox: true, aboveHead: false, cycleLength: 4, colors: ['#d2bea0', '#d2bea0', '#d4a84b', '#dc8c33', '#d67c7c'] },
    tileIndicators: {
      on: true,
      trueTile: { on: true, color: '#0e8fdb', width: 1.5, cornersOnly: false },
      hoverTile: { on: true, color: '#ed2420', width: 1.5, cornersOnly: true },
      destinationTile: { on: true, color: '#14d60a', width: 1.5, cornersOnly: true },
    },
    tileGrid: { on: false, color: '#ffffff', opacity: 0.3, width: 1 },
    // GroundMarkerConfig defaults: markerColor YELLOW, borderWidth 2, fillOpacity 50.
    groundMarkers: { on: true, color: '#ffff00', borderWidth: 2, fillOpacity: 50 },
    npcHighlight: { on: true, trueTile: true },
    xpDrops: { on: true, predictedHit: true, group: true, icons: true, speed: 44 },
    mouseTooltips: { on: true },
    // TimersAndBuffsConfig defaults (the plugin is on by default): the timers on, the Arceuus cooldowns off.
    timers: { on: true, stamina: true, overload: true, prayerEnhance: true, surge: true, antipoison: true, arceuus: true, arceuusCooldown: false },
    // BoostsConfig defaults (the plugin is on by default in RuneLite): combat skills, infoboxes, buff change when boosted.
    boosts: { on: true, displayBoosts: 'combat', relativeBoost: false, displayInfoboxes: true, nextBuffChange: 'boosted', nextDebuffChange: 'never', boostThreshold: 0 },
    // DpsConfig defaults: off, every option off.
    dpsCounter: { on: false, showDamage: false, autoPause: false, autoReset: false, bossDamage: false },
    // SpecialCounterConfig defaults: off, infobox on.
    specialCounter: { on: false, infobox: true },
    // StatusBarsConfig defaults: off, icons on, counters off, hitpoints left, prayer right, width 20.
    statusBars: { on: false, counters: false, icons: true, left: 'hitpoints', right: 'prayer', barWidth: 20 },
    // MetronomePluginConfiguration defaults: off, every tick, tick volume 96, tock silent.
    metronome: { on: false, tickCount: 1, tickVolume: 96, tockVolume: 0 },
    // KeyRemappingConfig defaults: plugin off, camera on WASD, F1..F12 on 1..0 - =, Esc on Esc.
    keyRemapping: {
      on: false, remapCamera: true, up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', remapFKeys: false,
      f1: 'Digit1', f2: 'Digit2', f3: 'Digit3', f4: 'Digit4', f5: 'Digit5', f6: 'Digit6',
      f7: 'Digit7', f8: 'Digit8', f9: 'Digit9', f10: 'Digit0', f11: 'Minus', f12: 'Equal', esc: 'Escape',
    },
  },
};

/**
 * Schema version stored beside the settings. Bump it with a step in migrateStored (src/ui/settings/store.ts)
 * when a new default must replace what an older build saved. 2: volumes raised from 0.1. 3: attack timer on.
 * 4: a moved overlay's saved offset dropped. 5: input lag 0 -> 30 ms. 6: Camera plugin pitch limit expanded.
 * 7: pause when unfocused off.
 * A setting removed from DEFAULT_SETTINGS needs no step: mergeOverDefaults keeps only the keys it has.
 */
export const SETTINGS_VERSION = 7;

/** Settings section names. */
export type SettingsSection = keyof Settings;

/** Persisted settings (localStorage, every access in try/catch). */
export interface SettingsStore {
  get(): Settings;
  /** Replace one section (shallow-merged into the section). */
  set<S extends SettingsSection>(section: S, patch: Partial<Settings[S]>): void;
  /** Reset one dotted path ("graphics.fpsCap") or everything when omitted. */
  reset(path?: string): void;
  /** The defaults: DEFAULT_SETTINGS plus the add-on's plugins (src/shared/addon.ts). */
  defaults(): Settings;
  subscribe(fn: (s: Settings) => void): Unsubscribe;
}

/** Factory src/ui exports as createSettingsStore; the add-on's plugins add their defaults under plugins. */
export type CreateSettingsStore = (storageKey: string, addon?: SimAddon | null) => SettingsStore;
