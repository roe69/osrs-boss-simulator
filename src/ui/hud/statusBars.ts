// Status Bars plugin (RuneLite statusbars): two vertical bars beside the side panel. Shapes, colours and text
// offsets are the plugin's (StatusBarsOverlay / BarRenderer); "Show restores" and "Hide after combat delay" are not
// offered (they need the hovered item's restore and a combat timer). The run bar turns brown with stamina running.

import type { BarModeSetting, PlayerHud, Settings } from '../../shared';
import { ORB, SKILL_ICON } from '../draw/ids';
import type { Rect } from '../menu/contextMenu';
import type { HudEnv } from './env';
import type { HudLayout } from './layout';

export type BarMode = BarModeSetting;

/** One bar's numbers: fill = current / max. */
export interface BarSpec {
  readonly current: number;
  readonly max: number;
  /** CSS colour of the fill. */
  readonly color: string;
  /** Sprite id of its icon. */
  readonly icon: number;
}

/** BarRenderer.BACKGROUND (black, alpha 150). */
export const BAR_BACKGROUND = 'rgba(0, 0, 0, 0.588)';

// The plugin's java.awt.Color constants (alpha 0..255 as a CSS fraction).
const rgba = (r: number, g: number, b: number, a: number): string => `rgba(${r}, ${g}, ${b}, ${+(a / 255).toFixed(3)})`;
export const BAR_COLORS = {
  health: rgba(225, 35, 0, 125),
  poisoned: rgba(0, 145, 0, 150),
  venomed: rgba(0, 65, 0, 150),
  prayer: rgba(50, 200, 200, 175),
  prayerActive: rgba(57, 255, 186, 225),
  energy: rgba(199, 174, 0, 220),
  stamina: rgba(160, 124, 72, 255),
  special: rgba(3, 153, 0, 195),
} as const;

/** The bar a mode draws for a hud, or null when the mode is disabled. */
export function barSpec(mode: BarMode, h: PlayerHud): BarSpec | null {
  switch (mode) {
    case 'hitpoints': {
      const hp = h.skills.hitpoints;
      const color = h.affliction === 'venom' ? BAR_COLORS.venomed : h.affliction === 'poison' ? BAR_COLORS.poisoned : BAR_COLORS.health;
      return { current: hp.current, max: hp.base, color, icon: ORB.hpIcon };
    }
    case 'prayer':
      return { current: h.prayerPoints, max: h.skills.prayer.base, color: h.activePrayers.length > 0 ? BAR_COLORS.prayerActive : BAR_COLORS.prayer, icon: SKILL_ICON.prayer };
    case 'runEnergy':
      return { current: Math.floor(h.runEnergy / 100), max: 100, color: h.timers?.some((t) => t.id === 'stamina') ? BAR_COLORS.stamina : BAR_COLORS.energy, icon: ORB.runIcon };
    case 'specialAttack':
      return { current: Math.floor(h.specEnergy / 10), max: 100, color: BAR_COLORS.special, icon: ORB.specIcon };
    case 'disabled':
      return null;
  }
}

/** getBarHeight: round(current / max * height), the whole height at or over max. */
export function fillHeight(max: number, current: number, height: number): number {
  const f = current / max;
  return f >= 1 ? height : Math.round(f * height);
}

/**
 * Where the left and right bars go. Fixed and classic: 20 x 252 on either side of the 190-wide content, 4 px down.
 * Modern: both left of the side panel, `width` wide and 272 high, level with its top.
 */
export function barRects(L: Pick<HudLayout, 'layout' | 'content' | 'panel'>, barWidth: number): { readonly left: Rect; readonly right: Rect } {
  if (L.layout === 'resizable-modern') {
    const extra = barWidth - 20;
    const y = L.panel.y;
    return {
      left: { x: L.panel.x + 10 - 61 - 2 * extra, y, w: barWidth, h: 272 },
      right: { x: L.panel.x + 10 - 35 - extra, y, w: barWidth, h: 272 },
    };
  }
  const c = L.content;
  return { left: { x: c.x - 20, y: c.y + 4, w: 20, h: 252 }, right: { x: c.x + c.w, y: c.y + 4, w: 20, h: 252 } };
}

/** The bar's fill box inside its frame (BarRenderer: 1 px in on every side, bottom-up). */
export function fillRect(r: Rect, spec: BarSpec): Rect {
  const h = fillHeight(spec.max, spec.current, r.h);
  return { x: r.x + 1, y: r.y + 1 + (r.h - h), w: r.w - 2, h: h - 2 };
}

function drawBar(ctx: CanvasRenderingContext2D, env: HudEnv, r: Rect, spec: BarSpec, o: Settings['plugins']['statusBars']): void {
  ctx.fillStyle = BAR_BACKGROUND;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.strokeStyle = BAR_BACKGROUND;
  ctx.lineWidth = 1;
  ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
  const f = fillRect(r, spec);
  if (f.h > 0) {
    ctx.fillStyle = spec.color;
    ctx.fillRect(f.x, f.y, f.w, f.h);
  }
  if (r.w < 16) return;
  const icon = o.icons ? env.sprites.sprite(spec.icon) : undefined;
  if (icon) env.sprites.draw(ctx, spec.icon, r.x + Math.floor(r.w / 2 - icon.maxWidth / 2), r.y + 4);
  if (o.counters) {
    const text = String(spec.current);
    env.text.draw(ctx, text, r.x + Math.floor(r.w / 2 - env.text.width(text, 'p11') / 2), r.y + (o.icons ? 35 : 18), '#ffffff', { font: 'p11', shadow: true });
  }
}

/** Draw the plugin over the side panel (only while the panel is open, as the widget it hangs on). */
export function drawStatusBars(ctx: CanvasRenderingContext2D, env: HudEnv, h: PlayerHud): void {
  const o = env.settings.get().plugins.statusBars;
  if (!o.on || !env.tabs.open) return;
  const rects = barRects(env.layout(), o.barWidth);
  const left = barSpec(o.left, h);
  const right = barSpec(o.right, h);
  if (left) drawBar(ctx, env, rects.left, left, o);
  if (right) drawBar(ctx, env, rects.right, right, o);
}
