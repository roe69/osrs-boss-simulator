// The HUD as the client's interfaces lay it out (160 orbs, 161/164 minimap group, 548 fixed), plugin
// overlays moved with Alt + drag, and the top layer that keeps the mouse-over text above the panels.

import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type Settings, type SettingsStore } from '../../shared';
import { fakeSnapshot } from '../dev/fakes';
import { ORB, SKILL_ICON, XP_COUNTER_ICON } from '../draw/ids';
import { boxTextOrigin } from '../draw/text';
import { CSS } from '../screens/dom';
import { computeLayout, inOrb, orbCircle, ORB_TEXT, OVERLAY_PARTS } from './layout';
import { orbCover, orbViews } from './minimap';
import { createHudMover, parsePositions, screenKey } from './move';
import { createHudPredictor } from './predict';
import { TOP_LAYER_STYLE } from './top';

function store(): SettingsStore {
  let s: Settings = DEFAULT_SETTINGS;
  return {
    get: () => s,
    set: (section, patch) => void (s = { ...s, [section]: { ...s[section], ...patch } }),
    reset: () => void (s = DEFAULT_SETTINGS),
    defaults: () => DEFAULT_SETTINGS,
    subscribe: () => () => {},
  };
}

describe('orbs (interface 160)', () => {
  it('resizable: hp, prayer, run, spec and the world map orb sit where 164:33 places 160', () => {
    const W = 1600;
    const L = computeLayout('resizable-modern', W, 900, 1);
    // Root at the minimap group's left (W - 211), y 10; children 7, 18, 26, 34 and 49.
    expect(L.orbs.hp).toEqual({ x: W - 211, y: 47, w: 57, h: 34 });
    expect(L.orbs.prayer).toEqual({ x: W - 211, y: 81, w: 57, h: 34 });
    expect(L.orbs.run).toEqual({ x: W - 201, y: 113, w: 57, h: 34 });
    expect(L.orbs.spec).toEqual({ x: W - 179, y: 138, w: 57, h: 34 });
    expect(L.worldMap).toEqual({ x: W - 34, y: 147, w: 30, h: 30 });
    expect(L.compass).toEqual({ x: W - 179, y: 3, w: 36, h: 36 });
    expect([L.minimap.cx, L.minimap.cy]).toEqual([W - 82, 84]);
  });

  it('fixed: the orbs root is 548:25 at 516,4 in the frame', () => {
    const L = computeLayout('fixed', 765, 503, 1);
    expect(L.orbs.hp).toEqual({ x: 516, y: 41, w: 57, h: 34 });
    expect(L.orbs.spec).toEqual({ x: 548, y: 132, w: 57, h: 34 });
    expect(L.worldMap).toEqual({ x: 722, y: 107, w: 30, h: 30 });
  });

  it('the filler circle is the 26x26 box at 27,4 and the button box takes presses', () => {
    const r = { x: 100, y: 200, w: 57, h: 34 };
    expect(orbCircle(r)).toEqual({ x: 140, y: 217, r: 13 });
    expect(inOrb(r, 103, 205)).toBe(true);
    expect(inOrb(r, 102, 205)).toBe(false);
  });

  it('the number is centred in its 23x13 box with the p11 font (baseline 26 px down the orb)', () => {
    // p11: 10 px above the baseline, 2 below (cache 2746 glyphs); "99" is 14 px wide.
    expect(boxTextOrigin({ x: ORB_TEXT.x, y: ORB_TEXT.y, w: ORB_TEXT.w, h: ORB_TEXT.h }, 14, { up: 10, down: 2 }, 1, 1)).toEqual({ x: 8, y: 26 });
  });

  it('spec is lit only while the special attack is on, and drains from the top', () => {
    const hud = createHudPredictor(() => 0).apply({ ...fakeSnapshot().hud, specEnergy: 500 });
    expect(orbViews({ ...hud, specArmed: false }).spec).toMatchObject({ filler: ORB.spec, value: 50, fraction: 0.5 });
    expect(orbViews({ ...hud, specArmed: true }).spec.filler).toBe(ORB.specOn);
    expect([ORB.spec, ORB.specOn]).toEqual([1607, 1608]);
    expect([orbCover(1), orbCover(0.5), orbCover(0)]).toEqual([0, 13, 26]);
  });
});

describe('xp counter', () => {
  it('shows the overall skills icon (staticons2,7), not the XP orb', () => {
    expect(XP_COUNTER_ICON).toBe(222);
    expect(Object.values(SKILL_ICON)).not.toContain(XP_COUNTER_ICON);
  });
});

describe('plugin overlays move with Alt + drag', () => {
  it('every overlay follows its offset, in fixed mode too', () => {
    for (const mode of ['resizable-modern', 'fixed'] as const) {
      const base = computeLayout(mode, 1280, 720, 1);
      for (const part of OVERLAY_PARTS) {
        const moved = computeLayout(mode, 1280, 720, 1, { [part]: { dx: 40, dy: 30 } });
        expect(moved.overlays[part]).toEqual({ ...base.overlays[part], x: base.overlays[part].x + 40, y: base.overlays[part].y + 30 });
      }
    }
  });

  it('a drag on the tick counter saves its spot and Alt + right-click resets it', () => {
    const s = store();
    const m = createHudMover(s, () => {});
    const key = screenKey('resizable-modern', 1280, 720);
    const L = computeLayout('resizable-modern', 1280, 720, 1);
    const box = L.overlays.tickCounter;
    const drawn = new Map([['tickCounter', box] as const]);
    expect(m.press(L, L, key, box.x + 5, box.y + 5, 0, drawn)).toBe(true);
    m.move(box.x - 295, box.y - 195);
    m.release();
    expect(parsePositions(s.get().interface.hudPositions)[key]?.tickCounter).toEqual({ dx: -300, dy: -200 });
    const moved = computeLayout('resizable-modern', 1280, 720, 1, m.offsets(key));
    expect(moved.overlays.tickCounter).toMatchObject({ x: box.x - 300, y: box.y - 200 });
    // Clamped on screen by the drawn box.
    expect(m.press(L, moved, key, moved.overlays.tickCounter.x + 1, moved.overlays.tickCounter.y + 1, 0, new Map([['tickCounter', moved.overlays.tickCounter] as const]))).toBe(true);
    m.move(-5000, -5000);
    m.release();
    expect(computeLayout('resizable-modern', 1280, 720, 1, m.offsets(key)).overlays.tickCounter).toMatchObject({ x: 0, y: 0 });
    const at = computeLayout('resizable-modern', 1280, 720, 1, m.offsets(key)).overlays.tickCounter;
    expect(m.press(L, L, key, at.x + 1, at.y + 1, 2, new Map([['tickCounter', at] as const]))).toBe(true);
    expect(s.get().interface.hudPositions).toBe('');
  });

  it('an overlay not on screen is not taken', () => {
    const m = createHudMover(store(), () => {});
    const L = computeLayout('resizable-modern', 1280, 720, 1);
    const b = L.overlays.bossBar;
    expect(m.press(L, L, 'k', b.x + 5, b.y + 5, 0, new Map())).toBe(false);
  });
});

describe('top layer', () => {
  it('lets presses through and sits above the panels but under the menu and setup backdrops', () => {
    expect(TOP_LAYER_STYLE).toContain('pointer-events:none');
    const z = Number(/z-index:(\d+)/.exec(TOP_LAYER_STYLE)?.[1]);
    // The floating Plugins panel and Practice panel (which covered the mouse-over text) set no z-index.
    for (const cls of ['.rl-drawer', '.rl-drawer.floating', '.rl-practice']) {
      const rule = new RegExp(`${cls.replace(/\./g, '\\.')} \\{([^}]*)\\}`).exec(CSS)?.[1];
      expect(rule).toBeDefined();
      expect(rule).not.toMatch(/z-index/);
    }
    expect(z).toBeGreaterThan(5);
    expect(z).toBeLessThan(15);
  });
});
