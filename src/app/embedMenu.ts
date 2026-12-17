// Stage embed right-click menu (docs/embed.md "Right-click menu"): the game's "Choose Option" menu over the stage,
// in the game's order: "Attack" on what the scene's one player fights and "Walk here" (both only in a scene with one
// player, stageClick.ts), then Examine on each thing under the pointer, then Cancel. Examine shows a chat-style line
// over the stage for a few seconds. Opened by a right click in the frame, or by the host's
// sim:menu (a host that keeps pointer events off its frame forwards the press and the moves while it is open). A left
// click with no menu open is handed on (click to walk, stageClick.ts); a host forwards those as sim:click.

import type { ActorKey, Assets, MenuEntry, PickResult, Renderer, WorldSnapshot } from '../shared';
import { CANCEL } from '../ui/menu/entries';
import { createContextMenu, drawContextMenu } from '../ui/menu/contextMenu';
import { createTextRenderer } from '../ui/draw/text';
import { trackDevicePixels } from '../shared/pixels';
import type { Rect } from './lobby';

/** One thing under the pointer. */
export interface StageHit {
  readonly kind: 'npc' | 'player' | 'item' | 'loc';
  readonly name: string;
  /** Actors: the drawn actor's key. */
  readonly key?: ActorKey;
  /** Npcs: combat level, absent when 0. */
  readonly level?: number;
}

export interface StageDefs {
  npc(id: number): { readonly name: string; readonly combatLevel: number } | undefined;
  obj(id: number): { readonly name: string } | undefined;
  loc(id: number): { readonly name: string } | undefined;
}

/** The menu's level colours are against a maxed viewer (the stage has no player of its own). */
export const VIEWER_LEVEL = 126;
/** How long an examine line stays, ms. */
export const EXAMINE_MS = 5000;

/** Cache names of things the game never lists ("null", empty). */
const shown = (name: string | undefined): name is string => !!name && name !== 'null';

/**
 * What is under the pointer, front to back, from a pick and the snapshot drawn: npcs by their def name and level,
 * scene players by `names` (a scene actor's `name`) else "Player", items and locs by their def name. Repeats dropped.
 */
export function stageHits(
  pick: Pick<PickResult, 'actors' | 'props'>, snap: Pick<WorldSnapshot, 'actors'>, defs: StageDefs, names: ReadonlyMap<ActorKey, string>,
): StageHit[] {
  const byKey = new Map(snap.actors.map((a) => [a.key, a]));
  const out: StageHit[] = [];
  const seen = new Set<string>();
  const add = (h: StageHit): void => {
    const k = `${h.kind}:${h.name}:${h.level ?? 0}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push(h);
  };
  for (const key of pick.actors) {
    const a = byKey.get(key);
    if (!a || a.dead) continue;
    if (a.kind === 'player') {
      add({ kind: 'player', name: names.get(key) ?? 'Player', key });
      continue;
    }
    const def = a.npcId !== undefined ? defs.npc(a.npcId) : undefined;
    const name = def?.name ?? a.name;
    if (!shown(name)) continue;
    const level = def?.combatLevel || a.combatLevel;
    add({ kind: 'npc', name, key, ...(level > 0 ? { level } : {}) });
  }
  for (const p of pick.props ?? []) {
    if (p[0] === 'l') {
      const name = defs.loc(Number(p.slice(1)))?.name;
      if (shown(name)) add({ kind: 'loc', name });
    } else if (p[0] === 'o') {
      const [item, npc] = p.slice(1).split('/').map(Number);
      const name = defs.obj(item!)?.name ?? (npc !== undefined ? defs.npc(npc)?.name : undefined);
      if (shown(name)) add({ kind: 'item', name });
    }
  }
  return out;
}

/** The examine line for a hit: the name, with the level on an npc (the cache holds no examine text). */
export function examineText(h: StageHit): string {
  return h.level ? `${h.name} (level-${h.level}).` : `${h.name}.`;
}

/** What the scene's one player can be told from the menu (stageClick.ts). */
export interface StageActions {
  /** Whether the scene has him attack this actor. */
  attackable(key: ActorKey): boolean;
  /** Walk to the tile under the menu's point. */
  walk(): void;
  /** Attack the actor. */
  attack(key: ActorKey): void;
}

/**
 * Menu rows for the hits in the game's order (the top row is the left-click action): "Attack" on each npc he fights,
 * "Walk here", then Examine on each npc, player, item and loc in that order, then Cancel. With no actions (no single
 * player in the scene) only the Examine rows and Cancel.
 */
export function stageEntries(hits: readonly StageHit[], examine: (text: string) => void, act?: StageActions | null): MenuEntry[] {
  const attacks: MenuEntry[] = !act ? [] : hits.filter((h) => h.kind === 'npc' && h.key !== undefined && act.attackable(h.key)).map((h): MenuEntry => ({
    option: 'Attack', target: h.name, targetColor: 'npc', ...(h.level ? { level: h.level } : {}), select: () => act.attack(h.key!),
  }));
  const walk: MenuEntry[] = act ? [{ option: 'Walk here', target: '', targetColor: 'none', select: () => act.walk() }] : [];
  const color = { npc: 'npc', player: 'player', item: 'item', loc: 'loc' } as const;
  const examines: MenuEntry[] = (['npc', 'player', 'item', 'loc'] as const).flatMap((kind) => hits.filter((h) => h.kind === kind).map((h): MenuEntry => ({
    option: 'Examine', target: h.name, targetColor: color[kind], ...(h.level ? { level: h.level } : {}), select: () => examine(examineText(h)),
  })));
  return [...attacks, ...walk, ...examines, CANCEL];
}

/** Point in a frame from shares of its width and height (sim:menu / sim:pointer), null when not two numbers 0..1. */
export function sharePoint(x: unknown, y: unknown, w: number, h: number): { x: number; y: number } | null {
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
  return ok(x) && ok(y) ? { x: x * w, y: y * h } : null;
}

export interface EmbedMenuDeps {
  readonly renderer: Pick<Renderer, 'pick'>;
  readonly assets: Pick<Assets, 'npc' | 'obj' | 'loc' | 'font'>;
  /** The snapshot on screen. */
  snapshot(): WorldSnapshot;
  /** Scene player names by actor key. */
  names(): ReadonlyMap<ActorKey, string>;
  /** The stage rect (CSS px): the examine line sits at its bottom left. */
  stage(): Rect;
  toHost(msg: object): void;
  /** A left click on the stage with no menu open (frame px): click to walk. */
  click?(x: number, y: number): void;
  /**
   * The scene player's actions for a menu opened at `at` (frame px); `cross()` is where the choosing press was (the
   * walk / action cross is drawn there, as in the game). Null = no single player.
   */
  actions?(at: { x: number; y: number }, cross: () => { x: number; y: number }): StageActions | null;
}

/** Wire the menu: its own canvas over the stage, the frame's own pointer events and the host's sim:menu / sim:pointer. */
export function createEmbedMenu(d: EmbedMenuDeps): void {
  const layer = document.createElement('canvas');
  layer.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none';
  document.body.appendChild(layer);
  const pixels = trackDevicePixels(layer);
  const text = createTextRenderer(d.assets, null);
  const menu = createContextMenu((s) => text.width(s, 'b12'));
  let hovered = -1;
  let line: { text: string; until: number } | null = null;
  let lineTimer = 0;
  /** The press that chose a row. */
  let pressAt = { x: 0, y: 0 };

  const paint = (): void => {
    const px = pixels();
    if (layer.width !== px.w || layer.height !== px.h) {
      layer.width = px.w;
      layer.height = px.h;
    }
    const g = layer.getContext('2d');
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, layer.width, layer.height);
    const k = layer.width / Math.max(1, layer.clientWidth || innerWidth);
    g.setTransform(k, 0, 0, k, 0, 0);
    g.imageSmoothingEnabled = false;
    if (line && performance.now() < line.until) {
      const s = d.stage();
      text.draw(g, line.text, Math.round(s.x + 8), Math.round(s.y + s.h - 12), '#ffffff', { font: 'p12', shadow: true });
    }
    drawContextMenu(g, menu, hovered, VIEWER_LEVEL, {
      width: (t) => text.width(t, 'b12'),
      draw: (c, t, x, y, color, shadow) => text.draw(c, t, x, y, color, { font: 'b12', shadow }),
    });
  };
  menu.onChange((open) => {
    if (!open) hovered = -1;
    d.toHost({ type: 'sim:menu', open });
    paint();
  });
  const examine = (t: string): void => {
    line = { text: t, until: performance.now() + EXAMINE_MS };
    clearTimeout(lineTimer);
    lineTimer = window.setTimeout(paint, EXAMINE_MS + 20);
  };

  const open = (x: number, y: number): void => {
    const hits = stageHits(d.renderer.pick({ x, y }), d.snapshot(), {
      npc: (id) => d.assets.npc(id), obj: (id) => d.assets.obj(id), loc: (id) => d.assets.loc(id),
    }, d.names());
    menu.setBounds(innerWidth, innerHeight);
    hovered = -1;
    menu.show(x, y, stageEntries(hits, examine, d.actions?.({ x, y }, () => pressAt) ?? null));
    paint();
  };
  const move = (x: number, y: number): void => {
    if (!menu.open) return;
    const row = menu.pointerMove(x, y);
    if (row !== hovered) {
      hovered = row;
      paint();
    }
  };
  /** A left press: the row under it runs, anywhere else just closes. */
  const press = (x: number, y: number): void => {
    if (!menu.open) return;
    const row = menu.rowAt(x, y);
    const e = row >= 0 ? menu.entries[row] : undefined;
    pressAt = { x, y };
    menu.close();
    e?.select(performance.now());
    paint();
  };

  // Events that reach the frame itself. The ui already keeps the browser menu off the game canvas; nothing here
  // stops the wheel or a touch from doing what they do.
  addEventListener('contextmenu', (e) => {
    e.preventDefault();
    open(e.clientX, e.clientY);
  });
  addEventListener('pointermove', (e) => move(e.clientX, e.clientY), { passive: true });
  addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (menu.open) press(e.clientX, e.clientY);
    else d.click?.(e.clientX, e.clientY);
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => menu.close());
  addEventListener('wheel', () => menu.close(), { passive: true });
  addEventListener('blur', () => menu.close());
  addEventListener('keydown', (e) => e.key === 'Escape' && menu.close());

  // The host's forwarded pointer: shares of the frame's width and height.
  addEventListener('message', (e) => {
    if (e.source !== window.parent || window.parent === window) return;
    const m = e.data as { type?: unknown; x?: unknown; y?: unknown; down?: unknown; close?: unknown } | null;
    if (!m || typeof m !== 'object') return;
    const p = sharePoint(m.x, m.y, innerWidth, innerHeight);
    if (m.type === 'sim:menu') {
      if (m.close === true || !p) menu.close();
      else open(p.x, p.y);
    } else if (m.type === 'sim:click') {
      // A host's forwarded left click: closes an open menu (running the row under it), else walks.
      if (!p) return;
      if (menu.open) press(p.x, p.y);
      else d.click?.(p.x, p.y);
    } else if (m.type === 'sim:pointer') {
      if (!p) menu.close();
      else if (m.down === true) press(p.x, p.y);
      else move(p.x, p.y);
    }
  });
}

/** Scene player names by actor key: a scene actor's `name` (1-32 printable characters), through the scene's keys. */
export function sceneNames(actors: readonly unknown[] | undefined, keys: ReadonlyMap<string, ActorKey> | undefined): Map<ActorKey, string> {
  const out = new Map<ActorKey, string>();
  for (const a of actors ?? []) {
    const { id, name } = (a ?? {}) as { id?: unknown; name?: unknown };
    const key = typeof id === 'string' ? keys?.get(id) : undefined;
    if (key && typeof name === 'string' && /^[\x20-\x7e]{1,32}$/.test(name) && name.trim()) out.set(key, name.trim());
  }
  return out;
}
