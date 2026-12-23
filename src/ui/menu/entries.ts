// Context menu entries in OSRS order. The top entry is the left-click action.
// World (actors under the cursor, front to back): each npc's ops 1-5, then "Walk here", then each npc's
// "Examine", then "Cancel". Inventory: iop 0-2, "Use", iop 3-4, "Examine", "Cancel" (ux.md 4: Drink /
// Empty / Use / Drop). Selecting an entry enqueues its packet stamped with the selecting press's time.

import type {
  ActorKey,
  ActorView,
  EquipSlot,
  InputSink,
  ItemStack,
  LocDef,
  MenuContext,
  MenuEntry,
  NpcDef,
  ObjDef,
  Prayer,
  Tile,
  WorldMenuParts,
} from '../../shared';
import { colTag } from '../draw/tags';
import { RUNE_POUCH_IDS, spellRow } from '../../shared';
import { runeLabel } from '../screens/magicSetup';

export interface MenuDeps {
  readonly input: InputSink;
  npcDef(id: number): NpcDef | undefined;
  objDef(id: number): ObjDef | undefined;
  /** Loc defs (clickable locs' names and ops); absent = no loc entries. */
  locDef?(id: number): LocDef | undefined;
  /** Client-only chat line (examine). */
  message(text: string): void;
  /** Ctrl held at the selecting press (walk/run inversion). */
  ctrl(): boolean;
  /** frameId of the selecting press. */
  frameId(): number;
  /** Ground Markers plugin; absent or off = no tile entries. */
  readonly groundMarkers?: GroundMarkerMenu;
  /** The add-on's world menu reorder (src/shared/addon.ts); absent = none. */
  readonly sortWorldMenu?: (m: WorldMenuParts) => void;
}

/** What the Shift tile entries do (RuneLite GroundMarkerPlugin.onMenuEntryAdded). */
export interface GroundMarkerMenu {
  on(): boolean;
  marked(tile: Tile): boolean;
  toggle(tile: Tile): void;
  label(tile: Tile): void;
  color(tile: Tile): void;
}

/** Target of the ground marker entries; ui.ts skips click feedback for it. */
export const MARKER_TARGET = 'Tile';

/**
 * Shift held over a walkable tile: "Mark Tile" / "Unmark Tile" right under "Walk here" (Shift + right click marks),
 * then "Label Tile" and "Color Tile" on a marked tile (createMenuEntry -1, -2, -3). RuneLite's Color submenu is
 * one entry here that opens a picker.
 */
function markerEntries(ctx: MenuContext, deps: MenuDeps): MenuEntry[] {
  const gm = deps.groundMarkers;
  const tile = ctx.tile;
  if (!ctx.shift || !tile || !gm?.on()) return [];
  const entry = (option: string, fn: (t: Tile) => void): MenuEntry => ({ option, target: MARKER_TARGET, targetColor: 'none', select: () => fn(tile) });
  if (!gm.marked(tile)) return [entry('Mark', gm.toggle)];
  return [entry('Unmark', gm.toggle), entry('Label', gm.label), entry('Color', gm.color)];
}

/** OSRS npc "Attack" option setting: always left-click, or below "Walk here" for higher-level npcs. */
export type AttackOption = 'always' | 'depends';

const noop = (): void => {};
export const CANCEL: MenuEntry = { option: 'Cancel', target: '', targetColor: 'none', select: noop };

/** npc index of an actor key ("n12" -> 12), null for players. */
export function npcIndex(key: ActorKey): number | null {
  return key.startsWith('n') ? Number(key.slice(1)) : null;
}

/** Fallback ops when the def is not loaded: Attack as op 2 (index 1), as on most combat npcs. */
const DEFAULT_NPC_OPS: readonly (string | null)[] = [null, 'Attack', null, null, null];
const encounterTeammate = (actor: ActorView): boolean => actor.kind === 'npc' && actor.appearance !== undefined && actor.attackable === false;

function npcEntries(actor: ActorView, deps: MenuDeps): { ops: MenuEntry[]; examine: MenuEntry } | null {
  const index = npcIndex(actor.key);
  if (index === null) return null;
  const def = actor.npcId !== undefined ? deps.npcDef(actor.npcId) : undefined;
  const ops = encounterTeammate(actor) ? [] : def?.ops ?? DEFAULT_NPC_OPS;
  const base = { target: actor.name, targetColor: 'npc' as const, level: actor.combatLevel > 0 ? actor.combatLevel : undefined };
  const out: MenuEntry[] = [];
  ops.forEach((op, i) => {
    if (!op || op === 'Examine') return;
    out.push({ ...base, option: op, select: (t) => deps.input.push({ kind: 'opnpc', index, op: i + 1, t, frameId: deps.frameId() }) });
  });
  const lvl = base.level ? ` (level-${base.level})` : '';
  return { ops: out, examine: { ...base, option: 'Examine', select: () => deps.message(`${actor.name}${lvl}.`) } };
}

/**
 * Ops of the clickable locs (snapshot opLocs) under the cursor: a runtime loc by its model, as the client picks
 * them, and any by a footprint that holds the tile under the cursor (a map loc is clicked on its base).
 */
function locEntries(ctx: MenuContext, deps: MenuDeps): { ops: MenuEntry[]; examines: MenuEntry[] } {
  const ops: MenuEntry[] = [];
  const examines: MenuEntry[] = [];
  const t = ctx.tile;
  const locs = ctx.snapshot.opLocs ?? [];
  for (const l of locs) {
    const onTile = !!t && t.plane === l.tile.plane && t.x >= l.tile.x && t.y >= l.tile.y && t.x < l.tile.x + l.sizeX && t.y < l.tile.y + l.sizeY;
    // A model pick names the loc id only, so it counts where that id is a single clickable loc.
    const onModel = !!ctx.props?.includes(`l${l.id}`) && locs.every((o) => o === l || o.id !== l.id);
    if (!onTile && !onModel) continue;
    const def = deps.locDef?.(l.id);
    if (!def) continue;
    const base = { target: def.name, targetColor: 'loc' as const };
    def.ops.forEach((op, i) => {
      if (!op || op === 'Examine') return;
      ops.push({ ...base, option: op, select: (tt) => deps.input.push({ kind: 'oploc', id: l.id, x: l.tile.x, y: l.tile.y, op: i + 1, t: tt, frameId: deps.frameId() }) });
    });
    examines.push({ ...base, option: 'Examine', select: () => deps.message(`${def.name}.`) });
  }
  return { ops, examines };
}

/** Right-click menu for the 3D view. */
export function buildWorldMenu(ctx: MenuContext, deps: MenuDeps, attackOption: AttackOption = 'always'): MenuEntry[] {
  const byKey = new Map(ctx.snapshot.actors.map((a) => [a.key, a]));
  const playerLevel = ctx.snapshot.hud.combatLevel;
  const top: MenuEntry[] = [];
  const low: MenuEntry[] = [];
  const examines: MenuEntry[] = [];
  const attackers = new Set<ActorKey>();
  for (const key of ctx.actors) {
    const actor = byKey.get(key);
    if (!actor || actor.dead || actor.kind !== 'npc') continue;
    const e = npcEntries(actor, deps);
    if (!e) continue;
    for (const op of e.ops) {
      const deprioritise = attackOption === 'depends' && op.option === 'Attack' && actor.combatLevel > playerLevel;
      if (op.option === 'Attack') attackers.add(key);
      (deprioritise ? low : top).push(op);
    }
    examines.push(e.examine);
  }
  deps.sortWorldMenu?.({ ctx, top, low, attackers, tile: ctx.tile, npcOps: (a) => npcEntries(a, deps)?.ops ?? [] });
  const locs = locEntries(ctx, deps);
  const walk: MenuEntry[] = [];
  const tile = ctx.tile;
  if (tile) {
    walk.push({
      option: 'Walk here',
      target: '',
      targetColor: 'none',
      select: (t) => deps.input.push({ kind: 'walk', x: tile.x, y: tile.y, ctrl: deps.ctrl(), t, frameId: deps.frameId() }),
    });
  }
  // Shift held: "Walk here" on top, so Shift + left click walks to the tile under an npc or a loc.
  if (ctx.shift) return [...walk, ...markerEntries(ctx, deps), ...top, ...locs.ops, ...low, ...examines, ...locs.examines, CANCEL];
  return [...top, ...locs.ops, ...walk, ...low, ...examines, ...locs.examines, CANCEL];
}

/** An inventory item picked with Use, waiting for a target click (client state). */
export interface UseTarget {
  selected: { readonly slot: number; readonly obj: number } | null;
}

/**
 * World menu with an item selected: "Use <item> -> <npc>" for each npc under the cursor, then Cancel; choosing
 * any entry drops the selection (the client's item target mode; items on locs and players are not modelled).
 */
export function buildUseMenu(ctx: MenuContext, deps: MenuDeps, use: UseTarget): MenuEntry[] {
  const sel = use.selected;
  const name = sel ? deps.objDef(sel.obj)?.name ?? `Item ${sel.obj}` : 'Item';
  const byKey = new Map(ctx.snapshot.actors.map((a) => [a.key, a]));
  const out: MenuEntry[] = [];
  for (const key of ctx.actors) {
    const a = byKey.get(key);
    const index = a && !a.dead && a.kind === 'npc' ? npcIndex(key) : null;
    if (!a || index === null || !sel || encounterTeammate(a)) continue;
    out.push({
      option: 'Use', target: `${name}${colTag('#ffffff')} -> ${colTag('#ffff00')}${a.name}`, targetColor: 'item',
      level: a.combatLevel > 0 ? a.combatLevel : undefined,
      select: (t) => {
        use.selected = null;
        deps.input.push({ kind: 'useonnpc', slot: sel.slot, obj: sel.obj, index, t, frameId: deps.frameId() });
      },
    });
  }
  return [...out, { ...CANCEL, select: () => (use.selected = null) }];
}

/**
 * World menu with a spell selected: "Cast <spell> -> <npc>" for each attackable npc under the cursor, then
 * Cancel; choosing any entry drops the selection (the client's spell target mode).
 */
export function buildCastMenu(ctx: MenuContext, deps: MenuDeps, target: { selected: number | null }): MenuEntry[] {
  const spell = target.selected;
  const name = spell !== null ? spellRow(spell)?.name ?? 'Spell' : 'Spell';
  const byKey = new Map(ctx.snapshot.actors.map((a) => [a.key, a]));
  const out: MenuEntry[] = [];
  for (const key of ctx.actors) {
    const a = byKey.get(key);
    const index = a && !a.dead && a.kind === 'npc' ? npcIndex(key) : null;
    if (!a || index === null || spell === null || encounterTeammate(a)) continue;
    const ops = (a.npcId !== undefined ? deps.npcDef(a.npcId)?.ops : undefined) ?? DEFAULT_NPC_OPS;
    if (!ops.includes('Attack')) continue;
    out.push({
      option: 'Cast', target: `${name}${colTag('#ffffff')} -> ${colTag('#ffff00')}${a.name}`, targetColor: 'spell',
      level: a.combatLevel > 0 ? a.combatLevel : undefined,
      select: (t) => {
        target.selected = null;
        deps.input.push({ kind: 'cast', spell, index, t, frameId: deps.frameId() });
      },
    });
  }
  return [...out, { ...CANCEL, select: () => (target.selected = null) }];
}

/** Chat lines for a pouch's runes ("Open" shows its storage; the wiki lists up to 16,000 of each rune). */
export function pouchLines(pouch: readonly ItemStack[], deps: Pick<MenuDeps, 'objDef'>): string[] {
  if (pouch.length === 0) return ['Your rune pouch is empty.'];
  return pouch.map((s) => `${s.qty.toLocaleString('en-US')} x ${deps.objDef(s.id)?.name ?? runeLabel(s.id)}`);
}

/** Inventory slot menu; `pouch` = the rune pouch's runes, shown by a pouch's "Open" instead of a packet. */
export function buildInventoryMenu(
  slot: number, stack: ItemStack, deps: MenuDeps, onUse: (slot: number) => void = noop, pouch: readonly ItemStack[] = [],
): MenuEntry[] {
  const def = deps.objDef(stack.id);
  const name = def?.name ?? `Item ${stack.id}`;
  const iops = def?.iops ?? [null, null, null, null, 'Drop'];
  const base = { target: name, targetColor: 'item' as const };
  const op = (i: number): MenuEntry[] => {
    const label = iops[i];
    if (!label) return [];
    if (label === 'Open' && RUNE_POUCH_IDS.has(stack.id)) {
      return [{ ...base, option: label, select: () => pouchLines(pouch, deps).forEach((l) => deps.message(l)) }];
    }
    return [{ ...base, option: label, select: (t) => deps.input.push({ kind: 'inv', slot, obj: stack.id, op: i, t, frameId: deps.frameId() }) }];
  };
  const use: MenuEntry = { ...base, option: 'Use', select: () => onUse(slot) };
  const examine: MenuEntry = { ...base, option: 'Examine', select: () => deps.message(`${name}.`) };
  return [...op(0), ...op(1), ...op(2), use, ...op(3), ...op(4), examine, CANCEL];
}

/** Worn item menu (equipment tab). */
export function buildEquipmentMenu(slot: EquipSlot, stack: ItemStack, deps: MenuDeps): MenuEntry[] {
  const name = deps.objDef(stack.id)?.name ?? `Item ${stack.id}`;
  const base = { target: name, targetColor: 'item' as const };
  return [
    { ...base, option: 'Remove', select: (t) => deps.input.push({ kind: 'unequip', slot, t, frameId: deps.frameId() }) },
    { ...base, option: 'Examine', select: () => deps.message(`${name}.`) },
    CANCEL,
  ];
}

/** "protect_from_magic" -> "Protect from Magic". */
export function prayerName(p: Prayer): string {
  const small = new Set(['from', 'of']);
  return p
    .split('_')
    .map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

/** Prayer book button menu. */
export function buildPrayerMenu(prayer: Prayer, active: boolean, deps: MenuDeps): MenuEntry[] {
  return [
    {
      option: active ? 'Deactivate' : 'Activate',
      target: prayerName(prayer),
      targetColor: 'item',
      select: (t) => deps.input.push({ kind: 'prayer', prayer, t, frameId: deps.frameId() }),
    },
    CANCEL,
  ];
}

/** A one-option entry for client buttons and orbs. */
export function simpleEntry(option: string, select: (t: number) => void, target = ''): MenuEntry {
  return { option, target, targetColor: target ? 'item' : 'none', select };
}

/** OSRS combat level colour of an npc relative to the player (green lower, yellow equal, red higher). */
export function levelColor(playerLevel: number, npcLevel: number): string {
  const d = npcLevel - playerLevel;
  if (d > 9) return '#ff0000';
  if (d > 6) return '#ff3000';
  if (d > 3) return '#ff7000';
  if (d > 0) return '#ffb000';
  if (d === 0) return '#ffff00';
  if (d >= -3) return '#c0ff00';
  if (d >= -6) return '#80ff00';
  if (d >= -9) return '#40ff00';
  return '#00ff00';
}

/** Colour of a menu target. */
export const TARGET_COLORS: Readonly<Record<MenuEntry['targetColor'], string>> = {
  npc: '#ffff00',
  item: '#ff9040',
  player: '#ffffff',
  spell: '#00ff00',
  loc: '#00ffff',
  none: '#ffffff',
};

/** "Attack TzTok-Jad  (level-702)" without colours (the client puts two spaces before the level). */
export function entryText(e: MenuEntry): string {
  return [e.option, e.target].filter(Boolean).join(' ') + (e.level ? `  (level-${e.level})` : '');
}

/**
 * The client's menu option text with colour tags: option (drawn in the row colour), then the target in its
 * colour and the level in the combat-difference colour (name + levelTag + " " + " (level-N)").
 */
export function menuText(e: MenuEntry, playerLevel: number): string {
  if (!e.target) return e.option;
  const level = e.level ? `${colTag(levelColor(playerLevel, e.level))}  (level-${e.level})` : '';
  return `${e.option} ${colTag(TARGET_COLORS[e.targetColor])}${e.target}${level}`;
}
