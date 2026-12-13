// The add-on seam (docs/addons.md). A build may put one add-on on top of the simulator: the module id `sim:addon`
// resolves to the directory named by SIM_ADDON at build time, else to src/noaddon.ts (null). Only src/app/main.ts
// imports it; every module below gets the add-on (or null) passed in, so tests run without one unless they pass it.

import type { ActorKey, ScreenPoint, Tile } from './types';
import type { ActorAnchor, TileQuad } from './render';
import type { EncounterInfo, EncounterInstance, EncounterOptions } from './encounter';
import type { HitSpec, World } from './engine';
import type { Prayer } from './game';
import type { InputPacket } from './input';
import type { ActorView, OverlayItem, WorldSnapshot } from './scene';
import type { MenuContext, MenuEntry } from './ui';
import type { HudEnv } from '../ui/hud/env';
import type { Rect } from '../ui/menu/contextMenu';
import type { RowGroup } from '../ui/settings/schema';

/** What the add-on sees after each engine tick, to build that tick's overlay items. */
export interface AddonTickView {
  readonly encounterId: string;
  readonly instance: EncounterInstance;
  readonly world: World;
  /** The options the fight runs with. */
  readonly options: EncounterOptions;
  /** Hits queued on the player whose prayer has not been read yet, in queue order. */
  readonly unreadHits: readonly HitSpec[];
}

/** What the add-on sees of the running fight when an input packet arrives. */
export interface AddonPacketView {
  readonly encounterId: string;
  readonly instance: EncounterInstance;
  readonly world: World;
  readonly options: EncounterOptions;
}

/** A prayer button click: turn `prayer` on, or off. */
export interface AddonClick {
  readonly prayer: Prayer;
  readonly on: boolean;
}

/** Screen projection for overlay drawing; actorHull / projectAbove are absent before the renderer has them. */
export interface OverlayProjection {
  projectTile(tile: Tile): TileQuad | null;
  /** The posed model's screen hull this frame (RuneLite getConvexHull), null when not projected. */
  actorHull?(key: ActorKey): readonly ScreenPoint[] | null;
  /** A point `height` local units over a tile's centre. */
  projectAbove?(tile: Tile, height: number): ScreenPoint | null;
}

/** What drawOverlay gets each frame, in CSS px (the context is already scaled to the device pixels). */
export interface AddonOverlayView {
  readonly snapshot: WorldSnapshot;
  /** Screen anchors of each actor this frame. */
  readonly anchors: ReadonlyMap<string, ActorAnchor>;
  readonly projection: OverlayProjection;
  /** A loaded game sprite frame (the fight's or ui sprites), null until loaded. */
  sprite(id: number, frame?: number): HTMLCanvasElement | null;
}

/** Per-fight state the add-on keeps (made when a fight starts, dropped when it ends). */
export interface AddonFight {
  /** After each fight tick's snapshot: a prayer click to make through the player's own path (applies next tick). */
  afterTick(snap: WorldSnapshot, world: World): AddonClick | null;
}

/** The world menu as built, before "Walk here": the add-on may reorder `top` / `low` in place. */
export interface WorldMenuParts {
  readonly ctx: MenuContext;
  /** Entries above "Walk here", in order (the first is the left-click action). */
  readonly top: MenuEntry[];
  /** Entries below "Walk here" (attack option "depends"). */
  readonly low: MenuEntry[];
  /** Npcs under the cursor that offer Attack. */
  readonly attackers: ReadonlySet<ActorKey>;
  /** An npc's op entries as the menu builds them (for an npc not under the cursor too). */
  npcOps(actor: ActorView): readonly MenuEntry[];
  /** The tile under the cursor. */
  readonly tile: Tile | null;
}

/** A settings plugin the add-on contributes: its values live under `plugins.<key>` like the built-in ones. */
export interface AddonPlugin {
  readonly key: string;
  /** Default values (leaves under plugins.<key>; `on` is the plugin's toggle). */
  readonly defaults: Readonly<Record<string, boolean | number | string>>;
  /** Its group in the Plugins drawer (and, as "<title> - <label>" rows, the All Settings window). */
  readonly group: RowGroup;
  /** Kept for add-ons that set it; no longer used, the Plugins panel lists every plugin alphabetically. */
  readonly drawerBefore?: string;
  /** Title of the All Settings window's Plugins section it is listed before; absent = last. */
  readonly windowBefore?: string;
}

/** Everything an add-on may hook. All optional; an add-on with none changes nothing. */
export interface SimAddon {
  /** Heading of the setup screen section that lists options in section 'extra'. */
  readonly extraTitle?: string;
  /** The setup as the page shows it (the add-on adds its own options here). */
  setupInfo?(info: EncounterInfo): EncounterInfo;
  /** The overlay list after a tick (WorldSnapshot.overlay). */
  overlay?(view: AddonTickView): readonly OverlayItem[];
  /**
   * Draws the snapshot's overlay items each frame over the 3D view, after the player's ground markers and before
   * npc overhead text. Not called on the boss select screen or when the list is empty.
   */
  drawOverlay?(g: CanvasRenderingContext2D, items: readonly OverlayItem[], view: AddonOverlayView): void;
  /**
   * Each input packet of a fight tick, before the encounter's own onPacket: true drops it (it stays recorded and
   * counts as applied, like a packet the encounter takes).
   */
  consumePacket?(view: AddonPacketView, packet: InputPacket): boolean;
  /** Sprite ids its overlay items draw in a fight of this encounter, loaded with the fight's assets. */
  fightSprites?(encounterId: string, options: EncounterOptions): readonly number[];
  /** A fight starts with these options and the fight's seed; null = nothing per tick. */
  startFight?(options: EncounterOptions, seed: number): AddonFight | null;
  /**
   * HUD drawing after the infoboxes, in ui units. Returns the box it drew in the movable chat corner slot
   * (`layout.overlays.chatCorner`, for Alt + drag), or null.
   */
  drawHud?(ctx: CanvasRenderingContext2D, env: HudEnv, snap: WorldSnapshot): Rect | null;
  /** Drawing over the side panels (after them, before the All Settings window). */
  drawPanels?(ctx: CanvasRenderingContext2D, env: HudEnv, snap: WorldSnapshot): void;
  /** Reorder the world menu (see WorldMenuParts). */
  sortWorldMenu?(m: WorldMenuParts): void;
  /** Settings plugins. */
  readonly plugins?: readonly AddonPlugin[];
}
