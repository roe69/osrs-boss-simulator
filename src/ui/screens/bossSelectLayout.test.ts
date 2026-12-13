import { describe, expect, it } from 'vitest';
import { TOP_BAR_H } from '../hud/layout';
import { savedBoss } from './bossSelect';
import {
  CHEVRON, CHEVRON_AT, DOCK, HERO, chevronLayout, dockLayout, estimateLabel, stageLayout,
  type DockGroupSpec, type DockLayout,
} from './bossSelectLayout';

/** Today's dock: the LOBBY_GROUPS names and sizes (src/app/lobby.ts; lobby.test.ts checks they match). */
const GROUPS = [
  ['Chambers of Xeric', 9], ['Theatre of Blood', 6], ['Tombs of Amascut', 5], ['The Fractured Archive', 8], ['God Wars Dungeon', 5],
  ['Desert Treasure II', 4], ['Inferno and Fight Caves', 2], ['Fortis Colosseum', 2], ['Slayer bosses', 9], ['Kourend and Kebos', 5],
  ['Varlamore', 5], ['World bosses', 10], ['Wilderness bosses', 9], ['Quest bosses', 6], ['Minigames', 5], ['Free-to-play bosses', 4],
  ['Practice', 1],
] as const;
const SPECS = GROUPS.map(([name, count]) => ({ count, label: estimateLabel(name) }));
const SIZES = [[1000, 720], [1280, 720], [1600, 900], [1920, 1080]] as const;

/**
 * Every card inside the window and its group's box, groups on a line left to right one groupGap apart, lines
 * top to bottom, no two cards overlapping, labels never cut, nothing past the dock's edges.
 */
function checkDock(d: DockLayout, specs: readonly DockGroupSpec[], width: number, what: string): void {
  const total = specs.reduce((a, g) => a + g.count, 0);
  expect(d.cards).toHaveLength(total);
  expect(d.card, what).toBeLessThanOrEqual(DOCK.maxCard);
  let k = 0;
  d.groups.forEach((g, i) => {
    const before = d.groups[i - 1];
    expect(g.w, `${what}: group ${i} label`).toBeGreaterThanOrEqual(specs[i]!.label);
    expect(g.x, what).toBeGreaterThanOrEqual(DOCK.pad);
    expect(g.x + g.w, what).toBeLessThanOrEqual(width - DOCK.pad + 1e-9);
    if (before && before.y === g.y) expect(g.x - (before.x + before.w), `${what}: groups ${i - 1} / ${i}`).toBe(DOCK.groupGap);
    else if (before) expect(g.y, what).toBeGreaterThan(before.y);
    for (let j = 0; j < specs[i]!.count; j++, k++) {
      const c = d.cards[k]!;
      expect(c.x, what).toBeGreaterThanOrEqual(g.x);
      expect(c.x + d.card, what).toBeLessThanOrEqual(g.x + g.w + 1e-9);
      expect(c.y, what).toBeGreaterThanOrEqual(g.y + DOCK.label);
      expect(c.y + d.card, what).toBeLessThanOrEqual(d.view - DOCK.pad + 1e-9);
    }
  });
  for (let i = 0; i < d.cards.length; i++) {
    for (let j = i + 1; j < d.cards.length; j++) {
      const a = d.cards[i]!, b = d.cards[j]!;
      const apart = Math.abs(a.x - b.x) >= d.card + DOCK.gap - 1e-9 || Math.abs(a.y - b.y) >= d.card + DOCK.gap - 1e-9;
      expect(apart, `${what}: cards ${i} / ${j}`).toBe(true);
    }
  }
}

describe('boss select dock', () => {
  it('shows every card at once, with no scrolling, in at most 40% of the window at every size', () => {
    for (const [w, h] of SIZES) {
      const d = dockLayout(w, h, SPECS);
      checkDock(d, SPECS, w, `${w}x${h}`);
      expect(d.view).toBeLessThanOrEqual(Math.floor(h * DOCK.maxFrac));
      expect(d.card).toBeGreaterThanOrEqual(DOCK.minCard);
      // Today's 94 bosses need more than one line of groups.
      expect(d.lines).toBeGreaterThan(1);
    }
  });

  it('gives a window too small for it the smallest cards and a taller dock, still every card', () => {
    const d = dockLayout(640, 400, SPECS);
    checkDock(d, SPECS, 640, '640x400');
    expect(d.card).toBe(DOCK.minCard);
    expect(d.view).toBeGreaterThan(Math.floor(400 * DOCK.maxFrac));
  });

  it('fits a small roster on one centred line at the biggest cards, in one row', () => {
    const few = [{ count: 3, label: 60 }, { count: 2, label: 60 }];
    const d = dockLayout(1600, 900, few);
    checkDock(d, few, 1600, 'few');
    expect(d.card).toBe(DOCK.maxCard);
    expect(d.rows).toBe(1);
    expect(d.lines).toBe(1);
    const left = d.groups[0]!.x, right = 1600 - (d.groups[1]!.x + d.groups[1]!.w);
    expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
  });

  it('takes two card rows per group when that gives bigger cards than one', () => {
    // One row of 24 across 800 px would need cards under minCard; two rows of 12 fit at over twice that.
    const mid = [{ count: 24, label: 60 }];
    const d = dockLayout(800, 900, mid);
    checkDock(d, mid, 800, 'mid');
    expect(d.card).toBeGreaterThan(48);
    expect(d.rows).toBe(2);
  });

  it('keeps the hero text and the stage clear of the top bar, each other and the dock, the stage at least 45% of the height', () => {
    for (const [w, h] of SIZES) {
      const d = dockLayout(w, h, SPECS);
      const { text, stage } = stageLayout(w, h, d.view);
      expect(text.x).toBe(HERO.pad);
      expect(text.w).toBeGreaterThanOrEqual(HERO.minW);
      expect(text.y).toBeGreaterThan(TOP_BAR_H);
      expect(stage.y).toBeGreaterThan(TOP_BAR_H);
      // Centred on the window, so the front boss stands in the middle of the screen.
      expect(stage.x + stage.w / 2).toBe(w / 2);
      expect(stage.x + stage.w).toBeLessThanOrEqual(w);
      expect(stage.y + stage.h).toBeLessThanOrEqual(h - d.view);
      expect(stage.w).toBeGreaterThan(w * 0.5);
      expect(stage.h).toBeGreaterThan(h * 0.45);
    }
  });

  it('puts the previous / next buttons inside the stage at its left and right edges, below its middle', () => {
    for (const [w, h] of SIZES) {
      const { stage } = stageLayout(w, h, dockLayout(w, h, SPECS).view);
      const { prev, next } = chevronLayout(stage);
      expect(prev.x).toBe(stage.x + CHEVRON.inset);
      expect(next.x + next.w).toBe(stage.x + stage.w - CHEVRON.inset);
      for (const b of [prev, next]) {
        expect(Math.abs(b.y + b.h / 2 - (stage.y + stage.h * CHEVRON_AT))).toBeLessThanOrEqual(0.5);
        // Clear of the hero text's buttons, which end about 215 px under the stage's top.
        expect(b.y).toBeGreaterThan(stage.y + 225);
        expect(b.y).toBeGreaterThanOrEqual(stage.y);
        expect(b.y + b.h).toBeLessThanOrEqual(stage.y + stage.h);
      }
      expect(next.x - (prev.x + prev.w)).toBeGreaterThan(stage.w * 0.8);
    }
  });
});

describe('savedBoss', () => {
  it('keeps a saved boss that is still selectable, else the first; storage errors fall back too', () => {
    expect(savedBoss(['jad', 'zuk'], () => 'zuk')).toBe('zuk');
    expect(savedBoss(['jad', 'zuk'], () => 'gone')).toBe('jad');
    expect(savedBoss(['jad', 'zuk'], () => null)).toBe('jad');
    expect(savedBoss(['jad', 'zuk'], () => {
      throw new Error('blocked');
    })).toBe('jad');
  });
});
