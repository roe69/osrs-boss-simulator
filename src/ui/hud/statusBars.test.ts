import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type PlayerHud } from '../../shared';
import { BAR_COLORS, barRects, barSpec, fillHeight, fillRect } from './statusBars';
import { computeLayout } from './layout';

const hud = {
  skills: { hitpoints: { base: 99, current: 50 }, prayer: { base: 70, current: 35 } },
  prayerPoints: 35, activePrayers: [], runEnergy: 5000, specEnergy: 750,
} as unknown as PlayerHud;

describe('Status Bars', () => {
  it('is off by default with hitpoints on the left and prayer on the right, as in RuneLite', () => {
    expect(DEFAULT_SETTINGS.plugins.statusBars).toEqual({ on: false, counters: false, icons: true, left: 'hitpoints', right: 'prayer', barWidth: 20 });
  });

  it('reads each mode from the hud', () => {
    expect(barSpec('hitpoints', hud)).toMatchObject({ current: 50, max: 99, color: BAR_COLORS.health });
    expect(barSpec('prayer', hud)).toMatchObject({ current: 35, max: 70, color: BAR_COLORS.prayer });
    expect(barSpec('runEnergy', hud)).toMatchObject({ current: 50, max: 100 });
    expect(barSpec('specialAttack', hud)).toMatchObject({ current: 75, max: 100 });
    expect(barSpec('disabled', hud)).toBeNull();
  });

  it('tints hitpoints for poison and venom and prayer for an active prayer', () => {
    expect(barSpec('hitpoints', { ...hud, affliction: 'poison' })?.color).toBe(BAR_COLORS.poisoned);
    expect(barSpec('hitpoints', { ...hud, affliction: 'venom' })?.color).toBe(BAR_COLORS.venomed);
    expect(barSpec('prayer', { ...hud, activePrayers: ['protect_from_magic'] })?.color).toBe(BAR_COLORS.prayerActive);
  });

  it('browns the run bar while stamina runs', () => {
    expect(barSpec('runEnergy', { ...hud, timers: [{ id: 'stamina', ticksLeft: 50 }] })?.color).toBe(BAR_COLORS.stamina);
  });

  it('fills round(current / max * height) from the bottom and the whole bar at max', () => {
    expect(fillHeight(99, 50, 252)).toBe(127);
    expect(fillHeight(99, 120, 252)).toBe(252);
    const r = { x: 10, y: 20, w: 20, h: 252 };
    expect(fillRect(r, { current: 99, max: 99, color: '', icon: 0 })).toEqual({ x: 11, y: 21, w: 18, h: 250 });
    const half = fillRect(r, { current: 50, max: 100, color: '', icon: 0 });
    expect(half.y + half.h).toBe(r.y + r.h - 1);
  });

  it('sits on both sides of the content in fixed and classic, and left of the panel in modern, inside the screen', () => {
    for (const name of ['fixed', 'resizable-classic'] as const) {
      const L = computeLayout(name, 1280, 720, 1);
      const b = barRects(L, 20);
      expect(b.left.x + b.left.w).toBe(L.content.x);
      expect(b.right.x).toBe(L.content.x + L.content.w);
      expect([b.left.h, b.right.h]).toEqual([252, 252]);
      expect(b.right.x + b.right.w).toBeLessThanOrEqual(L.width);
    }
    const M = computeLayout('resizable-modern', 1280, 720, 1);
    for (const w of [3, 20, 40]) {
      const b = barRects(M, w);
      expect(b.left.x).toBeGreaterThanOrEqual(0);
      expect(b.left.x + b.left.w).toBeLessThanOrEqual(b.right.x);
      expect(b.right.x + b.right.w).toBeLessThanOrEqual(M.panel.x);
      expect(b.left.y + b.left.h).toBeLessThanOrEqual(M.height);
    }
  });
});
