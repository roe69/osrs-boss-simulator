// Non-clickable HUD text: tick counter + boost infoboxes, boss bar, XP counter + drops, the add-on's HUD, FPS.
// Each plugin overlay draws at its layout.overlays spot (Alt + drag moves it) and reports the box it drew.

import type { Settings, SimAddon, Skill, WorldSnapshot } from '../../shared';
import type { Rect } from '../menu/contextMenu';
import { SKILL_ICON, XP_COUNTER_ICON } from '../draw/ids';
import { stoneBox, type HudEnv } from './env';
import { defenceColor } from './world';
import type { OverlayPart } from './layout';
import { boostBoxes } from './boosts';
import { timerBoxes } from './timers';
import { createDpsCounter, drawDpsCounter } from './dpsCounter';
import { createSpecialCounter, type SpecialCount } from './specialCounter';
import { counterNumber, counterText, createXpTracker } from './xp';

const SHORT: Readonly<Record<Skill, string>> = { attack: 'Att', strength: 'Str', defence: 'Def', ranged: 'Rng', magic: 'Mag', prayer: 'Pra', hitpoints: 'HP', agility: 'Agi' };

/** Tick counter value shown on a tick: 1..cycleLength. */
export function tickCounterValue(tick: number, cycleLength: number): number {
  return (tick % Math.max(1, cycleLength)) + 1;
}

/** Colour for a counter value: colors[0] is "all", colors[n] the n-th tick (ux.md 6). */
export function tickCounterColor(value: number, colors: readonly string[]): string {
  return colors[value] ?? colors[0] ?? '#ffffff';
}

/** One drop line: skill icons then the whole-xp text. */
export interface XpDropLine {
  readonly skills: readonly Skill[];
  readonly text: string;
}

/** Drop lines for one tick's whole-xp gains (settings: group, predicted hit; icons decide the label). */
export function xpDropLines(gained: Partial<Record<Skill, number>>, hit: number | null, p: Settings['plugins']['xpDrops']): XpDropLine[] {
  const entries = (Object.entries(gained) as [Skill, number][]).filter(([, v]) => v > 0);
  if (entries.length === 0) return [];
  const tail = p.predictedHit && hit !== null ? ` (${hit})` : '';
  if (p.group) return [{ skills: entries.map(([s]) => s), text: `${entries.reduce((n, [, v]) => n + v, 0)}${tail}` }];
  return entries.map(([s, v]) => ({ skills: [s], text: p.icons ? `${v}${tail}` : `${SHORT[s]} ${v}${tail}` }));
}

interface XpDrop extends XpDropLine {
  readonly t: number;
}

/** Distance a drop rises from its start to the counter, ui px. */
const DROP_TRAVEL = 110;

/** Boxes the overlays drew last frame (only the ones on screen), for the Alt outline and hit test. */
export type DrawnOverlays = ReadonlyMap<OverlayPart, Rect>;

export interface Infoboxes {
  ingest(snap: WorldSnapshot, now: number): void;
  draw(ctx: CanvasRenderingContext2D, snap: WorldSnapshot, now: number, fps: number): void;
  drawn(): DrawnOverlays;
}

export function createInfoboxes(env: HudEnv, addon: SimAddon | null = null): Infoboxes {
  let drops: XpDrop[] = [];
  const xp = createXpTracker();
  const specs = createSpecialCounter();
  const dps = createDpsCounter();
  let lastTick = -1;
  let drawn = new Map<OverlayPart, Rect>();

  return {
    ingest(snap, now) {
      if (snap.tick < lastTick) {
        xp.reset(); // restart: a new run
        drops = [];
      }
      lastTick = snap.tick;
      if (env.settings.get().plugins.specialCounter.on) specs.ingest(snap);
      if (env.settings.get().plugins.dpsCounter.on) dps.ingest(snap, env.settings.get().plugins.dpsCounter);
      const gained = xp.ingest(snap.hud);
      const p = env.settings.get().plugins.xpDrops;
      if (!p.on) return;
      for (const line of xpDropLines(gained, snap.hud.predictedHit, p)) drops.push({ ...line, t: now });
    },
    drawn: () => drawn,
    draw(ctx, snap, now, fps) {
      const L = env.layout();
      const s = env.settings.get();
      drawn = new Map();
      drawInfoRow(ctx, env, snap, s, drawn, s.plugins.specialCounter.on && s.plugins.specialCounter.infobox ? specs.counts() : []);
      if (s.plugins.bossHealthBar.on && snap.bossBar) drawn.set('bossBar', drawBossBar(ctx, env, snap, s));
      const dpsBox = drawDpsCounter(ctx, env, dps, snap.tick, L.overlays.dpsCounter);
      if (dpsBox) drawn.set('dpsCounter', dpsBox);
      const corner = addon?.drawHud?.(ctx, env, snap);
      if (corner) drawn.set('chatCorner', corner);
      const p = s.plugins.xpDrops;
      if (p.on) {
        const c = L.overlays.xpCounter;
        drawn.set('xpCounter', c);
        stoneBox(ctx, c, 0.85);
        // Interface 122: the 25x25 icon slot at x 2 shows the overall skills icon for the total; the number fills the rest.
        const icon = env.sprites.sprite(XP_COUNTER_ICON);
        if (icon) env.sprites.draw(ctx, XP_COUNTER_ICON, c.x + 2 + Math.floor((25 - icon.maxWidth) / 2), c.y + Math.floor((c.h - icon.maxHeight) / 2));
        env.text.draw(ctx, icon ? counterNumber(xp.total()) : counterText(xp.total()), c.x + c.w - 6, c.y + c.h / 2 + 5, '#ffffff', { font: 'p12', align: 'right' });
        // Drops rise from below the counter and vanish at it; newer drops stack under older ones.
        drops = drops.filter((d) => ((now - d.t) / 1000) * p.speed < DROP_TRAVEL);
        ctx.save();
        ctx.beginPath();
        ctx.rect(c.x - 200, c.y + c.h, c.w + 200, DROP_TRAVEL + 20);
        ctx.clip();
        for (const d of drops) {
          const y = c.y + c.h + DROP_TRAVEL + 12 - ((now - d.t) / 1000) * p.speed;
          let x = c.x + c.w - 4;
          x -= env.text.width(d.text, 'b12');
          env.text.draw(ctx, d.text, x, y, '#ffffff', { font: 'b12' });
          if (!p.icons) continue;
          for (const skill of [...d.skills].reverse()) {
            const icon = env.sprites.sprite(SKILL_ICON[skill]);
            if (!icon) continue;
            x -= icon.maxWidth + 2;
            env.sprites.draw(ctx, SKILL_ICON[skill], x, y - 4 - icon.maxHeight / 2);
          }
        }
        ctx.restore();
      }
      env.text.draw(ctx, `${Math.round(fps)} FPS`, L.fps.x, L.fps.y, '#ffff00', { font: 'p11', align: 'right', shadow: true });
    },
  };
}

function drawInfoRow(ctx: CanvasRenderingContext2D, env: HudEnv, snap: WorldSnapshot, s: Settings, drawn: Map<OverlayPart, Rect>, specs: readonly SpecialCount[]): void {
  const L = env.layout();
  const outline = s.interface.infoboxOutline;
  const box = (x: number, y: number, label: string, value: string, color: string, iconId?: number, itemId?: number): void => {
    const r = { x, y, w: 32, h: 32 };
    stoneBox(ctx, r, 0.75);
    const item = itemId !== undefined ? env.renderer.itemIcon(itemId, 1) : null;
    if (item) {
      // An item icon (36 x 32) centred in the box, the count at the bottom.
      ctx.drawImage(item, r.x + Math.floor((32 - item.width) / 2), r.y);
      env.text.draw(ctx, value, r.x + 16, r.y + 28, color, { font: 'p11', align: 'center', shadow: true });
      return;
    }
    const icon = iconId !== undefined ? env.sprites.sprite(iconId) : undefined;
    if (icon && iconId !== undefined) {
      env.sprites.draw(ctx, iconId, r.x + Math.floor((32 - icon.maxWidth) / 2), r.y + 2);
      env.text.draw(ctx, value, r.x + 16, r.y + 28, color, { font: 'p11', align: 'center', shadow: outline });
      return;
    }
    if (label) env.text.draw(ctx, label, r.x + 16, r.y + 12, '#c8b591', { font: 'p11', align: 'center', shadow: outline });
    env.text.draw(ctx, value, r.x + 16, r.y + (label ? 27 : 21), color, { font: label ? 'p11' : 'b12', align: 'center', shadow: outline });
  };
  // The tick counter is its own overlay; the other infoboxes make a row that starts after it while both
  // sit at the shared default spot.
  const tc = s.plugins.tickCounter;
  const t = L.overlays.tickCounter;
  const row = L.overlays.infobox;
  let shared = false;
  if (tc.on && tc.infobox) {
    const v = tickCounterValue(snap.tick, tc.cycleLength);
    box(t.x, t.y, '', String(v), tickCounterColor(v, tc.colors));
    drawn.set('tickCounter', t);
    shared = t.x === row.x && t.y === row.y;
  }
  const items: [string, string, string, number?, number?][] = [];
  // Defence tracker: each npc whose Defence a drain holds down, the level now beside the skill icon.
  const dt = s.plugins.defenceTracker;
  if (dt.on && dt.infobox) {
    for (const a of snap.actors) if (a.kind === 'npc' && !a.dead && a.defence) items.push(['', String(a.defence.current), defenceColor(a.defence), SKILL_ICON.defence]);
  }
  const at = s.plugins.attackTimer;
  if (at.on && at.cooldownTicks) items.push(['Atk', String(snap.hud.attackTimer), snap.hud.attackTimer === 0 ? '#00ff00' : '#ffffff']);
  for (const sp of specs) items.push(['', String(sp.count), '#ffffff', undefined, sp.weapon.ids[0]]);
  for (const b of boostBoxes(snap.hud, s.plugins.boosts)) items.push([b.label, b.value, b.color, b.icon]);
  for (const t of timerBoxes(snap.hud, s.plugins.timers)) items.push([t.label, t.value, t.color, t.sprite, t.item]);
  if (!items.length) return;
  const x0 = row.x + (shared ? 34 : 0);
  items.forEach(([label, value, color, icon, item], i) => box(x0 + i * 34, row.y, label, value, color, icon, item));
  drawn.set('infobox', { x: x0, y: row.y, w: items.length * 34 - 2, h: 32 });
}

function drawBossBar(ctx: CanvasRenderingContext2D, env: HudEnv, snap: WorldSnapshot, s: Settings): Rect {
  const R = env.layout().overlays.bossBar;
  const bar = snap.bossBar;
  if (!bar) return R;
  const o = s.plugins.bossHealthBar;
  const { x, y, w } = R;
  ctx.fillStyle = 'rgba(14, 12, 10, 0.85)';
  ctx.fillRect(x, y, w, 40);
  ctx.strokeStyle = '#3a3226';
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, 39);
  const pct = bar.maxHp > 0 ? bar.hp / bar.maxHp : 0;
  const parts: string[] = [];
  if (o.hitpoints) parts.push(`${bar.hp} / ${bar.maxHp}`);
  if (o.percent) parts.push(`${(pct * 100).toFixed(1)}%`);
  const right = parts.join('  ');
  if (o.name) {
    // Long names are cut to the room left of the hp text.
    const room = w - 16 - (right ? env.text.width(right, 'p11') + 8 : 0);
    let name = bar.name;
    if (env.text.width(name, 'b12') > room) {
      while (name.length > 1 && env.text.width(`${name}...`, 'b12') > room) name = name.slice(0, -1);
      name = `${name.trimEnd()}...`;
    }
    env.text.draw(ctx, name, x + 8, y + 17, '#d8c8a8', { font: 'b12' });
  }
  env.text.draw(ctx, right, x + w - 8, y + 17, '#d8c8a8', { font: 'p11', align: 'right' });
  ctx.fillStyle = '#3c1410';
  ctx.fillRect(x + 8, y + 26, w - 16, 6);
  ctx.fillStyle = '#5fa055';
  ctx.fillRect(x + 8, y + 26, Math.round((w - 16) * Math.max(0, Math.min(1, pct))), 6);
  if (bar.extra) {
    // The game's extra bar (Ocellus' charge meter); colour is ours.
    const e = bar.extra.max > 0 ? bar.extra.value / bar.extra.max : 0;
    ctx.fillStyle = '#1c1430';
    ctx.fillRect(x + 8, y + 34, w - 16, 3);
    ctx.fillStyle = '#9a6ad8';
    ctx.fillRect(x + 8, y + 34, Math.round((w - 16) * Math.max(0, Math.min(1, e))), 3);
  }
  return R;
}
