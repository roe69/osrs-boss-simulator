// DPS Counter plugin (RuneLite dpscounter), solo: the damage the player deals to npcs, the DPS over the time since the
// first hit and the fight time in a tooltip. Time is game ticks (0.6 s), so pausing the fight or changing the speed
// does not skew it. RuneLite's Reset / Pause overlay menu and its party rows are not here.

import type { ActorView, HitsplatView, Settings } from '../../shared';
import type { Rect } from '../menu/contextMenu';
import type { HudEnv } from './env';

const TICK_SECONDS = 0.6;

type Options = Settings['plugins']['dpsCounter'];

export interface DpsView {
  readonly name: string;
  readonly damage: number;
  /** damage / whole seconds since the first hit, 0 before one full second. */
  readonly dps: number;
  readonly paused: boolean;
  /** Seconds since the first hit (to the pause when paused). */
  readonly seconds: number;
}

export interface DpsCounter {
  /** One tick's snapshot: hitsplats on npcs, and whether a boss died. */
  ingest(snap: { readonly tick: number; readonly hitsplats: readonly HitsplatView[]; readonly actors: readonly Pick<ActorView, 'key' | 'kind' | 'dead' | 'boss' | 'name'>[]; readonly localPlayer: string }, o: Options): void;
  /** What the overlay shows at `tick`, or null while there is nothing counted. */
  view(tick: number): DpsView | null;
}

/** RuneLite's DPS_FORMAT "#0.0". */
export const formatDps = (v: number): string => v.toFixed(1);
/** QuantityFormatter.formatNumber: thousands separated by commas. */
export const formatDamage = (v: number): string => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** DpsOverlay.onMouseOver: m:ss, h:mm:ss from an hour. */
export function formatElapsed(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n: number): string => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

export function createDpsCounter(): DpsCounter {
  let name = 'You';
  let damage = 0;
  let start: number | null = null;
  let end: number | null = null;
  let last = -1;
  const dead = new Set<string>();
  const reset = (): void => {
    damage = 0;
    start = null;
    end = null;
  };
  return {
    ingest(snap, o) {
      if (snap.tick < last) {
        reset();
        dead.clear();
      }
      last = snap.tick;
      const npcs = new Map(snap.actors.filter((a) => a.kind === 'npc').map((a) => [a.key, a]));
      name = snap.actors.find((a) => a.key === snap.localPlayer)?.name ?? name;
      for (const h of snap.hitsplats) {
        if (!h.mine || (h.kind !== 'damage' && h.kind !== 'block')) continue;
        const npc = npcs.get(h.target);
        if (!npc || (o.bossDamage && !npc.boss)) continue;
        if (start === null) start = snap.tick;
        // A hit after a pause carries on from where it stopped.
        else if (end !== null) start += snap.tick - end;
        end = null;
        damage += h.value;
      }
      for (const a of npcs.values()) {
        if (!a.boss || !a.dead || dead.has(a.key)) continue;
        dead.add(a.key);
        if (o.autoReset) reset();
        else if (o.autoPause && start !== null && end === null) end = snap.tick;
      }
    },
    view(tick) {
      if (start === null) return null;
      const seconds = ((end ?? tick) - start) * TICK_SECONDS;
      const whole = Math.floor(seconds);
      return { name, damage, dps: whole === 0 ? 0 : damage / whole, paused: end !== null, seconds };
    },
  };
}

/** The panel's size for a view: RuneLite's text width (129 minimum) plus 10. */
export function panelWidth(width: (s: string) => number, v: DpsView, o: Options): number {
  const value = o.showDamage ? formatDamage(v.damage) : formatDps(v.dps);
  return Math.max(129, width(v.name) + width(value) + 10) + 10;
}

/** Draw the overlay at its spot (returns the box drawn, or null). Hovering it shows the fight time. */
export function drawDpsCounter(ctx: CanvasRenderingContext2D, env: HudEnv, c: DpsCounter, tick: number, at: Rect): Rect | null {
  const o = env.settings.get().plugins.dpsCounter;
  const v = o.on ? c.view(tick) : null;
  if (!v) return null;
  const w = panelWidth((s) => env.text.width(s, 'p12'), v, o);
  const box = { x: at.x, y: at.y, w, h: at.h };
  ctx.fillStyle = 'rgba(70, 61, 50, 0.61)';
  ctx.fillRect(box.x, box.y, box.w, box.h);
  env.text.draw(ctx, `${o.showDamage ? 'Damage' : 'DPS'}${v.paused ? ' (paused)' : ''}`, box.x + box.w / 2, box.y + 17, '#ffffff', { font: 'p12', align: 'center', shadow: true });
  env.text.draw(ctx, v.name, box.x + 5, box.y + 35, '#ffffff', { font: 'p12', shadow: true });
  env.text.draw(ctx, o.showDamage ? formatDamage(v.damage) : formatDps(v.dps), box.x + box.w - 5, box.y + 35, '#ffffff', { font: 'p12', align: 'right', shadow: true });
  const m = env.mouse?.();
  if (m && m.x >= box.x && m.x < box.x + box.w && m.y >= box.y && m.y < box.y + box.h) {
    const text = `Elapsed time: ${formatElapsed(v.seconds)}`;
    const tw = env.text.width(text, 'p12') + 8;
    const tx = Math.min(m.x + 12, env.layout().width - tw - 2);
    ctx.fillStyle = 'rgba(70, 61, 50, 0.9)';
    ctx.fillRect(tx, m.y + 12, tw, 18);
    ctx.strokeStyle = '#000000';
    ctx.strokeRect(tx + 0.5, m.y + 12.5, tw - 1, 17);
    env.text.draw(ctx, text, tx + 4, m.y + 25, '#ffffff', { font: 'p12' });
  }
  return box;
}
