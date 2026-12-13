// Overlays on the 3D view, in game-canvas CSS px: tile indicators, health bars, overhead prayers,
// hitsplats at the renderer's anchors, click crosses and (drawn last) the mouse-over text.

import type { ActorAnchor, ActorView, HitsplatView, MenuEntry, Renderer, Settings, Tile, TileQuad, TileStyle, WorldSnapshot } from '../../shared';
import { CROSS, HEADICONS_PRAYER, HITMARK, HITMARK_OTHER, OVERHEAD_FRAME, SKILL_ICON } from '../draw/ids';
import type { SpriteCache } from '../draw/sprites';
import { mouseoverJitter } from '../draw/tags';
import type { TextRenderer } from '../draw/text';
import { menuText } from '../menu/entries';

/** Hitsplat life in client cycles (HITSPLAT config default duration). */
export const HITSPLAT_CYCLES = 70;
/** OSRS splat slots around the centre anchor: centre, up, lower left, lower right. */
export const SPLAT_SLOTS: readonly (readonly [number, number])[] = [[0, 0], [0, -20], [-15, -10], [15, -10]];
/** Text badge while the headicon sprite is not loaded. */
const OVERHEAD_LABEL: Readonly<Record<NonNullable<ActorView['overhead']>, string>> = {
  melee: 'Me', ranged: 'Ra', magic: 'Ma', retribution: 'Re', smite: 'Sm', redemption: 'Rd',
  ranged_magic: 'RM', ranged_melee: 'RMe', magic_melee: 'MMe', ranged_magic_melee: 'All',
  wrath: 'Wr', soul_split: 'SS', deflect_melee: 'DMe',
};

export interface ClickCross {
  readonly x: number;
  readonly y: number;
  readonly kind: 'walk' | 'act';
  readonly t: number;
}

/** Hitsplats alive at a cycle, newest per slot (max 4 per actor). */
export function liveSplats(splats: readonly HitsplatView[], cycle: number): Map<string, HitsplatView[]> {
  const out = new Map<string, HitsplatView[]>();
  for (const s of splats) {
    if (cycle < s.startCycle || cycle >= s.startCycle + HITSPLAT_CYCLES) continue;
    const list = out.get(s.target) ?? [];
    list.push(s);
    out.set(s.target, list);
  }
  for (const [k, list] of out) out.set(k, list.slice(-SPLAT_SLOTS.length));
  return out;
}

export interface WorldOverlay {
  /** Take this snapshot's new splats (call once per new tick). */
  ingest(snap: WorldSnapshot): void;
  addCross(c: ClickCross): void;
  /** Client map flag shown until the server's destination replaces it. */
  setPendingFlag(tile: Tile | null, tick: number): void;
  draw(ctx: CanvasRenderingContext2D, args: WorldDrawArgs): void;
  /** Mouse-over text; call last, after the HUD panels. */
  drawHover(ctx: CanvasRenderingContext2D, args: WorldDrawArgs): void;
}

export interface WorldDrawArgs {
  readonly snapshot: WorldSnapshot;
  readonly anchors: ReadonlyMap<string, ActorAnchor>;
  readonly cycle: number;
  readonly now: number;
  readonly settings: Settings;
  readonly hoverTile: Tile | null;
  readonly mouse: { readonly x: number; readonly y: number } | null;
  readonly hoverEntries: readonly MenuEntry[];
  readonly menuOpen: boolean;
  /** The 3D view in css px; tiles, bars and splats stay inside it, the mouse-over text does not. */
  readonly clip?: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  /** Mouse-over text baseline start (css px); default the top left of the clip. */
  readonly hoverAt?: { readonly x: number; readonly y: number };
}

export function createWorldOverlay(renderer: Renderer, sprites: SpriteCache, text: TextRenderer): WorldOverlay {
  let splats: HitsplatView[] = [];
  let crosses: ClickCross[] = [];
  let pending: { tile: Tile; tick: number } | null = null;
  let dark = { shown: 0, at: 0 };
  /** The timed fade in progress (snapshot screenFade), keyed by its target and length. */
  let fade: { from: number; to: number; cycles: number; start: number } | null = null;

  const quadFor = (tile: Tile, size: number): TileQuad | null => {
    if (size <= 1) return renderer.projectTile(tile);
    const n = size - 1;
    const sw = renderer.projectTile(tile);
    const se = renderer.projectTile({ ...tile, x: tile.x + n });
    const ne = renderer.projectTile({ ...tile, x: tile.x + n, y: tile.y + n });
    const nw = renderer.projectTile({ ...tile, y: tile.y + n });
    return sw && se && ne && nw ? [sw[0], se[1], ne[2], nw[3]] : null;
  };

  const outline = (ctx: CanvasRenderingContext2D, q: TileQuad | null, style: TileStyle): void => {
    if (!q || !style.on) return;
    ctx.strokeStyle = style.color;
    ctx.lineWidth = style.width;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = q[i]!;
      const b = q[(i + 1) % 4]!;
      if (style.cornersOnly) {
        const k = 0.25;
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k);
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x + (a.x - b.x) * k, b.y + (a.y - b.y) * k);
      } else {
        if (i === 0) ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
    }
    ctx.stroke();
  };

  const drawHealth = (ctx: CanvasRenderingContext2D, a: ActorView, anchor: ActorAnchor, cycle: number, always: boolean): number => {
    const ratio = healthRatio(a, cycle, always);
    if (ratio === null || a.dead) return anchor.head.y;
    const w = 30;
    const x = Math.round(anchor.head.x - w / 2);
    const y = Math.round(anchor.head.y - 10);
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(x, y, w, 5);
    ctx.fillStyle = '#00ff00';
    ctx.fillRect(x, y, Math.round(w * Math.max(0, Math.min(1, ratio))), 5);
    return y;
  };

  /** The Defence an npc has left, above its health bar; returns the new top. */
  const drawDefence = (ctx: CanvasRenderingContext2D, a: ActorView, x: number, top: number): number => {
    if (!a.defence) return top;
    const label = defenceText(a.defence);
    const icon = sprites.sprite(SKILL_ICON.defence);
    const w = text.width(label, 'b12') + (icon ? icon.maxWidth + 2 : 0);
    let left = x - w / 2;
    if (icon) {
      sprites.draw(ctx, SKILL_ICON.defence, left, top - 4 - icon.maxHeight);
      left += icon.maxWidth + 2;
    }
    text.draw(ctx, label, left, top - 4, defenceColor(a.defence), { font: 'b12' });
    return top - 16;
  };

  const drawOverhead = (ctx: CanvasRenderingContext2D, a: ActorView, x: number, top: number): number => {
    if (!a.overhead) return top;
    const frame = OVERHEAD_FRAME[a.overhead];
    const sprite = sprites.sprite(HEADICONS_PRAYER);
    const f = sprite?.frames[frame];
    if (sprite && f) {
      sprites.draw(ctx, HEADICONS_PRAYER, x - sprite.maxWidth / 2, top - sprite.maxHeight - 2, frame);
      return top - sprite.maxHeight - 2;
    }
    const label = OVERHEAD_LABEL[a.overhead];
    ctx.fillStyle = 'rgba(220, 220, 220, 0.9)';
    ctx.beginPath();
    ctx.arc(x, top - 14, 11, 0, Math.PI * 2);
    ctx.fill();
    text.draw(ctx, label, x, top - 10, '#1b1712', { font: 'p11', align: 'center', shadow: false });
    return top - 26;
  };

  const drawSplat = (ctx: CanvasRenderingContext2D, s: HitsplatView, x: number, y: number): void => {
    const id = (!s.mine && HITMARK_OTHER[s.kind]) || HITMARK[s.kind];
    const sp = sprites.sprite(id);
    if (sp) sprites.draw(ctx, id, x - sp.maxWidth / 2, y - sp.maxHeight / 2);
    else {
      const fill = { damage: '#b8150d', block: '#2a5cb8', heal: '#8a2ab8', poison: '#2a9a2a', venom: '#3a6a28', burn: '#d06a10', bleed: '#7a0a0a' }[s.kind];
      ctx.fillStyle = s.mine ? fill : `${fill}99`;
      ctx.beginPath();
      ctx.arc(x, y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    text.draw(ctx, String(s.value), x, y + 5, '#ffffff', { font: 'p11', align: 'center' });
  };

  return {
    ingest(snap) {
      const cutoff = snap.cycleBase - HITSPLAT_CYCLES;
      splats = [...splats.filter((s) => s.startCycle >= cutoff), ...snap.hitsplats];
      if (pending && snap.tick > pending.tick) pending = null;
    },
    addCross(c) {
      crosses.push(c);
    },
    setPendingFlag(tile, tick) {
      pending = tile ? { tile, tick } : null;
    },
    draw(ctx, a) {
      const p = a.settings.plugins;
      const snap = a.snapshot;
      const me = snap.actors.find((x) => x.key === snap.localPlayer);
      ctx.save();
      if (a.clip) {
        ctx.beginPath();
        ctx.rect(a.clip.x, a.clip.y, a.clip.w, a.clip.h);
        ctx.clip();
      }
      // Over the scene, under bars, splats and icons.
      const target = snap.screenDarkness ?? 0;
      const cycles = snap.screenFade;
      if (cycles === undefined) {
        fade = null;
        dark = { shown: easeDarkness(dark.shown, target, Math.min(1000, a.now - dark.at)), at: a.now };
      } else {
        if (!fade || fade.to !== target || fade.cycles !== cycles) fade = { from: dark.shown, to: target, cycles, start: a.now };
        dark = { shown: fadeDarkness(fade.from, target, cycles, a.now - fade.start), at: a.now };
      }
      if (dark.shown > 0) {
        const r = a.clip ?? { x: 0, y: 0, w: ctx.canvas.width, h: ctx.canvas.height };
        ctx.fillStyle = `rgba(0,0,0,${dark.shown / 256})`;
        ctx.fillRect(r.x, r.y, r.w, r.h);
      }
      if (p.tileGrid.on && me) {
        ctx.save();
        ctx.globalAlpha = p.tileGrid.opacity;
        const style = { on: true, color: p.tileGrid.color, width: p.tileGrid.width, cornersOnly: false };
        for (let dx = -12; dx <= 12; dx++) for (let dy = -12; dy <= 12; dy++) outline(ctx, renderer.projectTile({ ...me.tile, x: me.tile.x + dx, y: me.tile.y + dy }), style);
        ctx.restore();
      }
      if (p.npcHighlight.on && p.npcHighlight.trueTile) {
        for (const n of snap.actors) {
          if (n.kind === 'npc' && !n.dead) outline(ctx, quadFor(n.tile, n.size), { on: true, color: '#00ffff', width: 1, cornersOnly: false });
        }
      }
      if (p.tileIndicators.on) {
        const dest = pending?.tile ?? snap.destination;
        if (dest) outline(ctx, renderer.projectTile(dest), p.tileIndicators.destinationTile);
        if (a.hoverTile && !a.menuOpen) outline(ctx, renderer.projectTile(a.hoverTile), p.tileIndicators.hoverTile);
        if (me) outline(ctx, renderer.projectTile(me.tile), p.tileIndicators.trueTile);
      }

      const live = liveSplats(splats, a.cycle);
      for (const actor of snap.actors) {
        const anchor = a.anchors.get(actor.key);
        if (!anchor || !anchor.visible) continue;
        const barTop = drawHealth(ctx, actor, anchor, a.cycle, a.settings.interface.alwaysShowNpcHealth);
        const defTop = p.defenceTracker.on && p.defenceTracker.overhead ? drawDefence(ctx, actor, anchor.head.x, barTop) : barTop;
        const iconTop = drawOverhead(ctx, actor, anchor.head.x, defTop);
        if (p.tickCounter.on && p.tickCounter.aboveHead && actor.key === snap.localPlayer) {
          const n = (snap.tick % p.tickCounter.cycleLength) + 1;
          text.draw(ctx, String(n), anchor.head.x, iconTop - 4, p.tickCounter.colors[Math.min(n, 4)] ?? '#ffffff', { font: 'b12', align: 'center' });
        }
        (live.get(actor.key) ?? []).forEach((s, i) => {
          const [ox, oy] = SPLAT_SLOTS[i] ?? [0, 0];
          drawSplat(ctx, s, anchor.centre.x + ox, anchor.centre.y + oy);
        });
      }

      ctx.restore();
      // The client keeps one cross (a new click replaces it), drawn at the click point - 8 plus the frame's offsets.
      const c = crosses.at(-1);
      const frame = c ? crossFrame(c.kind, c.t, a.now) : null;
      if (!c || frame === null) crosses = [];
      else sprites.draw(ctx, CROSS, Math.round(c.x) - 8, Math.round(c.y) - 8, frame);
    },
    drawHover(ctx, a) {
      const label = hoverLabel(a.hoverEntries, a.menuOpen, a.snapshot.hud.combatLevel);
      if (!a.mouse || !label) return;
      // The client draws mouse-over text at the top left of the 3D view, over everything, in b12 with a
      // black shadow and its random alpha / spacing seeded by cycle / 1000.
      const at = a.hoverAt ?? (a.clip ? { x: a.clip.x + 4, y: a.clip.y + 15 } : { x: 4, y: 15 });
      const jitter = mouseoverJitter(Math.floor(a.now / CLIENT_CYCLE_MS / 1000), label.length);
      text.draw(ctx, label, at.x, at.y, '#ffffff', { font: 'b12', alpha: jitter.alpha, offsets: jitter.offsets });
      const tip = a.settings.plugins.mouseTooltips.on ? tooltipText(a.hoverEntries, a.menuOpen, a.snapshot.hud.combatLevel) : null;
      if (tip) drawTooltip(ctx, text, tip, a.mouse, ctx.canvas.width / (globalThis.devicePixelRatio || 1), ctx.canvas.height / (globalThis.devicePixelRatio || 1));
    },
  };
}

/**
 * The health bar fill: the last hit's (while it shows), else with the always-show setting the npc's hitpoints now;
 * null = no bar. Npcs the player cannot attack never get the always-on bar.
 */
export function healthRatio(a: ActorView, cycle: number, always: boolean): number | null {
  if (a.health !== null && cycle <= a.healthUntil) return a.health;
  return always && a.kind === 'npc' && a.attackable !== false && a.hpRatio !== undefined ? a.hpRatio : null;
}

/** "Current/spawn (-drain)" of a drained Defence. */
export function defenceText(d: { readonly base: number; readonly current: number }): string {
  return `${d.current}/${d.base} (-${d.base - d.current})`;
}

/** Defence text colour: white while there is room to drain, red at 0. */
export function defenceColor(d: { readonly current: number }): string {
  return d.current <= 0 ? '#ff5050' : '#ffffff';
}

/**
 * Mouse-over text: the top entry's tagged text plus "<col=ffffff> / N more
 * options" (always plural) when the menu has more than 2 entries; nothing with fewer than 2 (Cancel only).
 */
export function hoverLabel(entries: readonly MenuEntry[], menuOpen: boolean, playerLevel = 3): string | null {
  const top = entries[0];
  if (!top || menuOpen || entries.length < 2) return null;
  const more = entries.length - 2;
  return menuText(top, playerLevel) + (more > 0 ? `<col=ffffff> / ${more} more options` : '');
}

/** Options RuneLite's Mouse Tooltips leaves out (MouseHighlightOverlay). */
const TOOLTIP_SKIP: ReadonlySet<string> = new Set(['Walk here', 'Cancel', 'Continue', 'Set heading', 'Move']);

/** RuneLite Mouse Tooltips text: the top entry's option and target, none for the trivial options. */
export function tooltipText(entries: readonly MenuEntry[], menuOpen: boolean, playerLevel = 3): string | null {
  const top = entries[0];
  if (!top || menuOpen || !top.option || TOOLTIP_SKIP.has(top.option)) return null;
  return menuText(top, playerLevel);
}

/** Tooltip box under the cursor: RuneLite's overlay background, 4 px padding, kept inside the canvas. */
export function tooltipRect(textW: number, mouse: { x: number; y: number }, w: number, h: number): { x: number; y: number; w: number; h: number } {
  const bw = textW + 2 * TOOLTIP_PAD;
  const bh = TOOLTIP_LINE + 2 * TOOLTIP_PAD;
  const x = Math.max(0, Math.min(mouse.x, w - bw));
  const below = mouse.y + TOOLTIP_OFFSET_Y;
  const y = below + bh <= h ? below : Math.max(0, mouse.y - bh);
  return { x, y, w: bw, h: bh };
}

const TOOLTIP_PAD = 4;
const TOOLTIP_LINE = 14;
const TOOLTIP_OFFSET_Y = 24;

function drawTooltip(ctx: CanvasRenderingContext2D, text: TextRenderer, tip: string, mouse: { x: number; y: number }, w: number, h: number): void {
  const r = tooltipRect(text.width(tip, 'p12'), mouse, w, h);
  // ComponentConstants.STANDARD_BACKGROUND_COLOR (70, 61, 50, 156) with BackgroundComponent's two strokes.
  ctx.fillStyle = 'rgba(70,61,50,0.612)';
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(56,48,40,0.855)';
  ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
  ctx.strokeStyle = 'rgba(84,73,60,0.855)';
  ctx.strokeRect(r.x + 1.5, r.y + 1.5, r.w - 3, r.h - 3);
  text.draw(ctx, tip, r.x + TOOLTIP_PAD, r.y + TOOLTIP_PAD + 11, '#ffffff', { font: 'p12', shadow: true });
}

/** Client cycle, ms. */
const CLIENT_CYCLE_MS = 20;

/**
 * Screen darkness shown after `ms` more: the game's darkness layer steps its transparency 1 toward the server's
 * value per run of its handler (clientscript 5312), taken here as once per client cycle.
 */
export function easeDarkness(shown: number, target: number, ms: number): number {
  const step = Math.max(0, ms) / CLIENT_CYCLE_MS;
  return shown < target ? Math.min(target, shown + step) : Math.max(target, shown - step);
}

/** Screen darkness `ms` into a linear fade from `from` to `target` over `cycles` client cycles (the fade overlay). */
export function fadeDarkness(from: number, target: number, cycles: number, ms: number): number {
  const t = cycles <= 0 ? 1 : Math.min(1, Math.max(0, ms) / (cycles * CLIENT_CYCLE_MS));
  return from + (target - from) * t;
}
/** Click cross: +20 per client cycle, gone at 400, frame state / 100 (+4 for red). */
const CROSS_STEP = 20;
const CROSS_END = 400;

/**
 * Cross sprite frame for a click at `t` drawn at `now` (ms, same clock): 0-3 yellow (walk), 4-7 red
 * (interact), null once gone. The state counts whole client cycles since the click, so each frame holds for
 * 5 cycles (100 ms) and the cross lasts 20 cycles; no fade, no scaling.
 */
export function crossFrame(kind: ClickCross['kind'], t: number, now: number): number | null {
  const cycles = Math.floor(now / CLIENT_CYCLE_MS) - Math.floor(t / CLIENT_CYCLE_MS);
  const state = Math.max(0, cycles) * CROSS_STEP;
  if (state >= CROSS_END) return null;
  return Math.floor(state / 100) + (kind === 'act' ? 4 : 0);
}
