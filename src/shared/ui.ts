// UI contract (docs/ux.md). Implemented in src/ui: overlay canvas + HTML chrome + the one input layer.

import type { Assets } from './cache';
import type { AchievementOutcome } from './achievements';
import type { CombatEvent, ItemTables } from './engine';
import type { EncounterInfo, EncounterOptions } from './encounter';
import type { Loadout, Prayer } from './game';
import type { InputSink } from './input';
import type { FrameResult, Renderer } from './render';
import type { WorldSnapshot } from './scene';
import type { KeyAction, SettingsStore } from './settings';
import type { ActorKey, Tile, Unsubscribe } from './types';
import type { SimAddon } from './addon';

/** Side panel tabs, in stone order. */
export const SIDE_TABS = ['combat', 'skills', 'inventory', 'equipment', 'prayer', 'spellbook', 'settings'] as const;
export type SideTab = (typeof SIDE_TABS)[number];

/** One context menu row: white option, coloured target, optional "(level-N)". */
export interface MenuEntry {
  readonly option: string;
  readonly target: string;
  /** Target colour: npc yellow, item orange, player white, spell green, loc cyan, none. */
  readonly targetColor: 'npc' | 'item' | 'player' | 'spell' | 'loc' | 'none';
  readonly level?: number;
  /** Runs at the press that chose this entry (enqueues a packet or a client action). */
  select(t: number): void;
}

/** What the menu is built from: the pick at the press and the snapshot on screen. */
export interface MenuContext {
  readonly actors: readonly ActorKey[];
  /** Runtime locs and items under the cursor (PickResult.props). */
  readonly props?: readonly string[];
  readonly tile: Tile | null;
  readonly snapshot: WorldSnapshot;
  readonly shift: boolean;
  readonly t: number;
  readonly frameId: number;
}

/** OSRS "Choose Option" menu; closes when the mouse leaves it. */
export interface ContextMenu {
  readonly open: boolean;
  show(x: number, y: number, entries: readonly MenuEntry[]): void;
  close(): void;
}

/** A HUD piece drawn on the overlay canvas or as DOM (side panel, orbs, minimap, chat, boss bar, infoboxes). */
export interface HudPanel {
  readonly id: string;
  /** Hit-test in CSS px; the input layer tests panels before the 3D pick. */
  contains(x: number, y: number): boolean;
  /** pointerdown inside the panel; return true when consumed. */
  pointerDown(e: PointerEvent, t: number): boolean;
  /** Redraw for this frame. */
  draw(ctx: CanvasRenderingContext2D, frame: UiFrame): void;
}

/** Per-frame data for the ui. */
export interface UiFrame {
  readonly snapshot: WorldSnapshot;
  readonly frame: FrameResult;
  readonly now: number;
  readonly cycle: number;
  readonly fps: number;
}

/** What the encounter modal returns on Start. */
export interface StartRequest {
  readonly encounterId: string;
  readonly loadout: Loadout;
  readonly options: EncounterOptions;
}

/** Death / kill panel content. */
export interface RunSummary {
  readonly result: 'won' | 'lost';
  readonly ticks: number;
  readonly damageTaken: readonly Extract<CombatEvent, { kind: 'hit' }>[];
  /** Deaths the Invincible option turned into a reset; absent = none. */
  readonly deathsAvoided?: number;
  /** The encounter's combat achievements outcome; absent = it has none. */
  readonly achievements?: AchievementOutcome | null;
}

/** App-level actions the ui can ask for. */
export interface UiActions {
  start(req: StartRequest): void;
  restart(): void;
  returnToLobby(): void;
  practice(actionId: string): void;
  /** Pause while a menu/modal is open; resume when it closes. */
  setMenuPause(paused: boolean): void;
  /** Replay button (top bar, game menu, summary): watch this fight, or the saved replays from boss select. */
  replay?(): void;
}

/** What the ui is given. */
export interface UiDeps {
  readonly root: HTMLElement;
  readonly overlay: HTMLCanvasElement;
  readonly gameCanvas: HTMLCanvasElement;
  readonly renderer: Renderer;
  readonly assets: Assets;
  readonly input: InputSink;
  readonly settings: SettingsStore;
  /** Item catalogue for the modal's picker (ids(), slot via combat()). */
  readonly items: ItemTables;
  readonly encounters: readonly EncounterInfo[];
  readonly actions: UiActions;
  /** The page's add-on (src/shared/addon.ts); absent = none. */
  readonly addon?: SimAddon | null;
}

/** One pointer event on the boss select stage (Ui.onSelectPointer). */
export interface SelectPointer {
  readonly kind: 'down' | 'up' | 'wheel';
  readonly x: number;
  readonly y: number;
  readonly t: number;
  /** 'wheel': -1 up, 1 down. */
  readonly dy?: number;
}

/** The ui. */
export interface Ui {
  readonly menu: ContextMenu;
  /** Fight HUD on (in a fight) or off ('lobby' = the boss select screen: no HUD, the app moves the camera). */
  setMode(mode: 'lobby' | 'countdown' | 'fight' | 'replay'): void;
  /** Called once per presented frame, after the renderer. */
  update(frame: UiFrame): void;
  /** The encounter a fight started with, however it was started (game menu, countdown and Practice name it). */
  setEncounter(encounterId: string): void;
  /**
   * Encounter modal; resolves null on Cancel. `direct`: no setup screen, start with the last setup (a variant
   * chooser is still asked first).
   */
  openEncounter(info: EncounterInfo, last: Loadout | null, direct?: boolean): Promise<StartRequest | null>;
  /** Arrow keys and Enter on the boss select screen while nothing is open over it. */
  onSelectKey(fn: (key: 'left' | 'right' | 'up' | 'down' | 'enter') => void): Unsubscribe;
  /**
   * The pointer on the boss select stage: a left press as 'down' and its 'up' (a click is the listener's to
   * judge), and 'wheel' with `dy` the wheel's sign. Positions in CSS px, `t` the event time (ms, performance.now
   * base). Nothing drags the ring.
   */
  onSelectPointer(fn: (e: SelectPointer) => void): Unsubscribe;
  showCountdown(ticksLeft: number): void;
  showSummary(summary: RunSummary): void;
  /**
   * An add-on's click on a prayer button (AddonFight.afterTick), through the player's path: lit at once (HUD
   * prediction), the packet stamped now and applied next tick. Nothing when the button already shows `on` or the client refuses it.
   */
  pressPrayer(prayer: Prayer, on: boolean, snapshot: WorldSnapshot): boolean;
  /** Software rendering banner + pill. */
  showSoftwareWarning(renderer: string): void;
  /** First open of a side tab (client-only, instant). */
  openTab(tab: SideTab): void;
  /** Run fn when a bound key fires (keybinds from settings). */
  onKey(action: KeyAction, fn: () => void): Unsubscribe;
  dispose(): void;
}

/** Factory src/ui exports as createUi. */
export type CreateUi = (deps: UiDeps) => Ui;
