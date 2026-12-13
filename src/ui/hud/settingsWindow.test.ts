// Settings tab (116) + All Settings window (134): every setting is reachable from the side panel, each control
// writes the one store, and both views fit the fixed and resizable layouts.

import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, KEY_ACTIONS, type Settings } from '../../shared';
import type { SpriteCache } from '../draw/sprites';
import type { TextRenderer } from '../draw/text';
import type { Press } from '../input/layer';
import type { Rect } from '../menu/contextMenu';
import { OSRS_CATEGORIES, osrsRowPaths } from '../settings/osrs';
import { allRowPaths } from '../settings/schema';
import { getPath, makeSettingsStore } from '../settings/store';
import type { HudEnv } from './env';
import { computeLayout, type Layout } from './layout';
import { createHudPredictor } from './predict';
import { allSettingsRect, createSettingsTab, pageButtonRect, SETTINGS_PAGES, TAB_PATHS } from './settingsTab';
import { dropdownItems, readValue, type Hit } from './settingsUi';
import { createSettingsWindow, windowParts, WINDOW_H, WINDOW_W } from './settingsWindow';
import { createSidePanel } from './sidePanel';

const sprites = { frame: () => null, sprite: () => undefined, draw: () => false, drawIn: () => false, tile: () => false, nineSlice: () => false } as SpriteCache;
const text = { width: (s: string) => s.length * 6, draw: () => 0, drawInBox: () => 0 } as TextRenderer;
/** A 2D context that accepts every call (draw smoke tests). */
const ctx = new Proxy({}, { get: () => () => undefined, set: () => true }) as unknown as CanvasRenderingContext2D;

function setup(layoutName: Layout = 'resizable-modern', w = 1280, h = 720) {
  const store = makeSettingsStore('test', null);
  const layout = computeLayout(layoutName, w, h, 1);
  const env = {
    settings: store, layout: () => layout, tabs: { active: 'settings', open: true }, sprites, text, predict: createHudPredictor(),
    snapshot: () => null, mouse: () => null,
  } as unknown as HudEnv;
  let captured: ((chord: string | null) => void) | null = null;
  const hooks = { pickColor: (_c: string, done: (c: string) => void) => done('#123456'), captureKey: (d: (c: string | null) => void) => void (captured = d) };
  const win = createSettingsWindow(env, hooks);
  const side = createSidePanel(env, { ...hooks, openAll: (c?: string) => win.show(c) });
  const press = (x: number, y: number): Press => ({ x, y, button: 0, shift: false, ctrl: false, t: 1 });
  const at = (r: Rect, fx = 0.5): Press => press(r.x + r.w * fx, r.y + r.h / 2);
  return { store, layout, env, win, side, press, at, key: () => captured };
}

const get = (s: Settings, path: string): unknown => getPath(s, path);

/** Show the row's category and scroll until its control is on screen. */
function find(s: ReturnType<typeof setup>, path: string): Hit[] {
  const cat = OSRS_CATEGORIES.find((c) => c.sections.some((sec) => sec.rows.some((r) => r.path === path)))!;
  const button = s.win.hits().find((h) => h.kind === 'button' && h.label === cat.title)!;
  s.win.press!(s.at(button.rect));
  const w = s.win.rect();
  for (let i = 0; i < 60; i++) {
    const hs = s.win.hits().filter((h) => h.row?.path === path);
    if (hs.length) return hs;
    s.win.wheel(w.x + 200, w.y + 200, 1);
  }
  return [];
}

describe('All Settings categories', () => {
  it('hold every schema setting and every keybind exactly once', () => {
    const paths = osrsRowPaths();
    expect(new Set(paths).size).toBe(paths.length);
    const want = [...allRowPaths(), ...KEY_ACTIONS.map((a) => `keybinds.${a}`)].sort();
    expect([...paths].sort()).toEqual(want);
  });

  it('follow the game order, with the sim-only categories last', () => {
    expect(OSRS_CATEGORIES.map((c) => c.title)).toEqual(['Activities', 'Audio', 'Controls', 'Display', 'Interfaces', 'Simulator', 'Plugins']);
    expect(OSRS_CATEGORIES.filter((c) => c.sim).map((c) => c.id)).toEqual(['simulator', 'plugins']);
  });
});

describe('settings tab -> All Settings', () => {
  it('the tab button opens the window', () => {
    const s = setup();
    expect(s.win.isOpen).toBe(false);
    s.side.press!(s.at(allSettingsRect(s.layout.content)));
    expect(s.win.isOpen).toBe(true);
  });

  it('every setting is reachable from the side panel and its control writes the store', () => {
    const s = setup();
    s.side.press!(s.at(allSettingsRect(s.layout.content)));
    let notified = 0;
    s.store.subscribe(() => notified++);
    for (const path of osrsRowPaths()) {
      const hs = find(s, path);
      expect(hs.length, path).toBeGreaterThan(0);
      const h = hs[0]!;
      const row = h.row!;
      const before = notified;
      switch (row.kind) {
        case 'toggle': {
          const v = get(s.store.get(), path);
          s.win.press!(s.at(h.rect));
          expect(get(s.store.get(), path), path).toBe(!v);
          break;
        }
        case 'range':
        case 'number':
          s.win.press!(s.at(h.track!, 1));
          expect(get(s.store.get(), path), path).toBe(row.max);
          s.win.release!(s.at(h.track!, 1));
          s.win.press!(s.at(h.track!, 0));
          expect(get(s.store.get(), path), path).toBe(row.min);
          break;
        case 'choice': {
          s.win.press!(s.at(h.rect));
          const items = dropdownItems({ row, box: h.rect }, windowParts(s.win.rect()).list).items;
          const last = items[items.length - 1]!;
          s.win.press!(s.at(last.rect));
          expect(get(s.store.get(), path), path).toBe(last.value);
          break;
        }
        case 'reset':
          s.store.set('interface', { hudPositions: '{"x":1}' });
          s.win.press!(s.at(h.rect));
          expect(get(s.store.get(), path)).toBe('');
          break;
        case 'color':
          s.win.press!(s.at(h.rect));
          expect(get(s.store.get(), path), path).toBe('#123456');
          break;
        case 'colors':
          s.win.press!(s.at(hs[2]!.rect));
          expect((get(s.store.get(), path) as string[])[2], path).toBe('#123456');
          break;
        case 'key':
          s.win.press!(s.at(h.rect));
          s.key()!('Shift+KeyJ');
          expect(get(s.store.get(), path), path).toBe('KeyJ'); // the bare key, modifiers dropped
          break;
        case 'keybind':
          s.win.press!(s.at(h.rect));
          s.key()!('KeyJ');
          // Keybind paths hold dotted action names: read them by action.
          expect(s.store.get().keybinds[row.action], path).toBe('KeyJ');
          break;
      }
      expect(notified, path).toBeGreaterThan(before);
    }
  });

  it('a slider follows the pointer while held', () => {
    const s = setup();
    s.win.show('audio');
    const h = s.win.hits().find((x) => x.row?.path === 'audio.master')!;
    s.win.press!(s.at(h.track!, 0));
    s.win.move!(h.track!.x + h.track!.w, h.track!.y, 2, false);
    expect(s.store.get().audio.master).toBe(1);
    s.win.release!(s.at(h.track!, 1));
    s.win.move!(h.track!.x, h.track!.y, 3, false);
    expect(s.store.get().audio.master).toBe(1);
  });

  it('search finds a row across categories, even with a typo', () => {
    const s = setup();
    s.win.show('audio');
    const field = windowParts(s.win.rect()).search;
    s.win.press!(s.at(field));
    expect(s.win.searchFocused).toBe(true);
    for (const k of 'brigtness') expect(s.win.key({ key: k })).toBe(true);
    expect(s.win.hits().some((h) => h.row?.path === 'graphics.brightness')).toBe(true);
    expect(s.win.hits().some((h) => h.row?.path === 'audio.master')).toBe(false);
    s.win.key({ key: 'Escape' });
    expect(s.win.key({ key: 'a' })).toBe(false);
  });

  it('closes from its close button', () => {
    const s = setup();
    s.win.show();
    s.win.press!(s.at(windowParts(s.win.rect()).close));
    expect(s.win.isOpen).toBe(false);
  });
});

describe('settings tab pages', () => {
  it('each page control writes the same store the window reads', () => {
    const s = setup();
    const tab = createSettingsTab(s.env, { openAll: (c) => s.win.show(c) });
    const c = s.layout.content;
    const seen = new Set<string>();
    SETTINGS_PAGES.forEach((p, i) => {
      tab.press(c, s.at(pageButtonRect(c, i)));
      expect(tab.page).toBe(p);
      for (const h of tab.hits(c)) {
        if (!h.row) continue;
        seen.add(h.row.path);
        expect(getPath(DEFAULT_SETTINGS, h.row.path), h.row.path).not.toBeUndefined();
        if (h.kind === 'slider') {
          tab.press(c, s.at(h.track!, 1));
          tab.release();
          expect(readValue(s.store, h.row.path)).toBe(h.row.kind === 'range' || h.row.kind === 'number' ? h.row.max : NaN);
        } else if (h.kind === 'toggle') {
          const v = readValue(s.store, h.row.path);
          tab.press(c, s.at(h.rect));
          expect(readValue(s.store, h.row.path)).toBe(!v);
        }
      }
    });
    expect([...seen].sort()).toEqual([...TAB_PATHS].sort());
    // The window shows the tab's value: one store.
    s.win.show('display');
    const fps = s.win.hits().find((h) => h.row?.path === 'graphics.fpsCap');
    expect(fps).toBeDefined();
  });

  it('the layout dropdown sets Fixed from the display page', () => {
    const s = setup();
    const tab = createSettingsTab(s.env, {});
    const c = s.layout.content;
    tab.press(c, s.at(pageButtonRect(c, 2)));
    const h = tab.hits(c).find((x) => x.row?.path === 'interface.layout')!;
    tab.press(c, s.at(h.rect));
    const fixed = dropdownItems({ row: h.row as never, box: h.rect }, c).items.find((i) => i.value === 'fixed')!;
    tab.press(c, s.at(fixed.rect));
    expect(s.store.get().interface.layout).toBe('fixed');
  });

  it('a volume icon mutes and unmutes its slider', () => {
    const s = setup();
    const tab = createSettingsTab(s.env, {});
    const c = s.layout.content;
    tab.press(c, s.at(pageButtonRect(c, 1)));
    const icon = (): Hit => tab.hits(c).find((h) => h.kind === 'button' && h.label.endsWith('Master volume'))!;
    const before = s.store.get().audio.master;
    tab.press(c, s.at(icon().rect));
    expect(s.store.get().audio.master).toBe(0);
    expect(icon().label).toBe('Unmute Master volume');
    tab.press(c, s.at(icon().rect));
    expect(s.store.get().audio.master).toBe(before);
  });
});

describe('layouts', () => {
  for (const [name, w, h] of [['fixed', 1280, 720], ['resizable-classic', 1280, 720], ['resizable-modern', 1280, 720], ['resizable-modern', 765, 503]] as const) {
    it(`${name} ${w}x${h}: the window fits the 3D view, the tab its content box, and both draw`, () => {
      const s = setup(name, w, h);
      const c = s.layout.content;
      const tab = createSettingsTab(s.env, {});
      SETTINGS_PAGES.forEach((_, i) => {
        tab.press(c, s.at(pageButtonRect(c, i)));
        for (const hit of tab.hits(c)) {
          expect(hit.rect.x, hit.label).toBeGreaterThanOrEqual(c.x);
          expect(hit.rect.y, hit.label).toBeGreaterThanOrEqual(c.y);
          expect(hit.rect.x + hit.rect.w, hit.label).toBeLessThanOrEqual(c.x + c.w);
          expect(hit.rect.y + hit.rect.h, hit.label).toBeLessThanOrEqual(c.y + c.h);
        }
        tab.draw(ctx, c);
      });
      s.win.show();
      const r = s.win.rect();
      expect([r.w, r.h]).toEqual([WINDOW_W, WINDOW_H]);
      if (name === 'fixed') expect(r).toEqual({ x: s.layout.viewport.x, y: s.layout.viewport.y, w: 512, h: 334 });
      expect(r.x + r.w).toBeLessThanOrEqual(s.layout.width);
      expect(r.y + r.h).toBeLessThanOrEqual(s.layout.height);
      for (const cat of OSRS_CATEGORIES) {
        s.win.show(cat.id);
        s.win.draw(ctx, {} as never);
      }
    });
  }
});
