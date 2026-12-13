// All Settings window (interface 134, 512x334, centred on the 3D view): steel border, title and close button,
// the category list on the left (134:16, 85 wide), "Search:" and its field along the top (134:10-13) and the
// rows with a scrollbar below it (134:14 397x256, 134:21 16 px). The rows are osrsCategories (settings/osrs.ts).

import type { MenuEntry, SimAddon } from '../../shared';
import { SCROLL_PARCHMENT, SETTINGS } from '../draw/ids';
import { rebind } from '../input/keys';
import type { Press, UiPanel } from '../input/layer';
import type { Rect } from '../menu/contextMenu';
import { CANCEL, simpleEntry } from '../menu/entries';
import { matchesSearch } from '../settings/schema';
import { OSRS_CATEGORIES, osrsCategories, type OsrsCategory, type OsrsRow } from '../settings/osrs';
import type { HudEnv } from './env';
import { inside } from './layout';
import {
  choiceLabel, createKeyCapture, dragHit, drawButton, drawCheckbox, drawDropdownBox, drawDropdownList, drawSlider, drawSwatch, drawText, dropdownItems,
  hitAt, insetBox, isDefault, keyCodeText, keyText, pressHit, readValue, sliderFraction, sliderTrack, TEXT, valueText, writeValue,
  type Dropdown, type Hit, type SettingsHooks,
} from './settingsUi';

export const WINDOW_W = 512;
export const WINDOW_H = 334;
const ROW_H = 24;
const HEAD_H = 22;
const SCROLL_W = 16;

export interface SettingsWindowHooks extends SettingsHooks {
  /** The window opened or closed (the ui pauses a fight while it is open). */
  toggled?(open: boolean): void;
}

export interface SettingsWindow extends UiPanel {
  readonly isOpen: boolean;
  readonly category: string;
  readonly search: string;
  readonly searchFocused: boolean;
  show(category?: string): void;
  close(): void;
  /** Wheel over the window: true when it scrolled (or would, at an end) so the camera does not zoom. */
  wheel(x: number, y: number, dy: number): boolean;
  /** A key while the search field has focus; true = consumed. */
  key(e: { readonly key: string; readonly ctrlKey?: boolean; readonly metaKey?: boolean; readonly altKey?: boolean }): boolean;
  /** Pressable parts this frame (tests). */
  hits(): readonly Hit[];
  /** Scroll so a row is in view (tests, search results). */
  reveal(path: string): void;
  /** Window box in ui units. */
  rect(): Rect;
}

type Line = { kind: 'head'; title: string } | { kind: 'row'; row: OsrsRow };

export function windowRect(L: { readonly viewport: Rect; readonly width: number; readonly height: number }): Rect {
  const v = L.viewport;
  const x = Math.max(0, Math.min(L.width - WINDOW_W, v.x + Math.round((v.w - WINDOW_W) / 2)));
  const y = Math.max(0, Math.min(L.height - WINDOW_H, v.y + Math.round((v.h - WINDOW_H) / 2)));
  return { x, y, w: WINDOW_W, h: WINDOW_H };
}

/** The window's parts for a window box (tests use the list box as the dropdown bounds). */
export function windowParts(w: Rect) {
  const list: Rect = { x: w.x + 92, y: w.y + 71, w: 397 - SCROLL_W, h: 256 };
  return {
    close: { x: w.x + w.w - 30, y: w.y + 7, w: 21, h: 21 },
    searchLabel: { x: w.x + 91, y: w.y + 36, w: 60, h: 35 },
    search: { x: w.x + 151, y: w.y + 41, w: 338, h: 25 },
    list,
    scroll: { x: list.x + list.w, y: list.y, w: SCROLL_W, h: list.h },
    category: (i: number): Rect => {
      const sim = OSRS_CATEGORIES[i]?.sim ? 8 : 0;
      return { x: w.x + 9, y: w.y + 40 + i * 26 + sim, w: 80, h: 24 };
    },
  };
}

function rowLines(categories: readonly OsrsCategory[], cat: OsrsCategory | undefined, search: string): Line[] {
  const out: Line[] = [];
  if (search.trim()) {
    for (const c of categories) {
      const rows = c.sections.flatMap((s) => s.rows).filter((r) => matchesSearch(r.label, search) || matchesSearch(`${c.title} ${r.label}`, search));
      if (!rows.length) continue;
      out.push({ kind: 'head', title: c.title });
      for (const r of rows) out.push({ kind: 'row', row: r });
    }
    return out;
  }
  for (const s of cat?.sections ?? []) {
    out.push({ kind: 'head', title: s.title });
    for (const r of s.rows) out.push({ kind: 'row', row: r });
  }
  return out;
}

const lineH = (l: Line): number => (l.kind === 'head' ? HEAD_H : ROW_H);

const OPTION: Readonly<Record<Hit['kind'], string>> = {
  toggle: 'Toggle', slider: 'Adjust', dropdown: 'Select', reset: 'Reset', color: 'Pick colour', keybind: 'Rebind', button: 'Select',
};

/** The control hits of one row whose top is at y. */
function rowHits(row: OsrsRow, list: Rect, y: number): Hit[] {
  const R = list.x + list.w - 6;
  const full: Rect = { x: list.x, y, w: list.w, h: ROW_H };
  switch (row.kind) {
    case 'toggle':
      return [{ rect: full, kind: 'toggle', label: row.label, row }];
    case 'range':
    case 'number': {
      const x = R - 144;
      return [{ rect: { x, y: y + 4, w: 144, h: 16 }, kind: 'slider', label: row.label, row, track: sliderTrack(x, y + 4, 9) }];
    }
    case 'choice':
      return [{ rect: { x: R - 170, y: y + 2, w: 170, h: 20 }, kind: 'dropdown', label: row.label, row }];
    case 'reset':
      return [{ rect: { x: R - 70, y: y + 2, w: 70, h: 20 }, kind: 'reset', label: row.label, row }];
    case 'color':
      return [{ rect: { x: R - 16, y: y + 4, w: 16, h: 16 }, kind: 'color', label: row.label, row }];
    case 'colors':
      return [0, 1, 2, 3, 4].map((i) => ({ rect: { x: R - 96 + i * 20, y: y + 4, w: 16, h: 16 }, kind: 'color' as const, label: `${row.label} ${i}`, row, index: i }));
    case 'keybind':
    case 'key':
      return [{ rect: { x: R - 100, y: y + 2, w: 100, h: 20 }, kind: 'keybind', label: row.label, row }];
  }
}

/** The window; `addon` adds its plugins' sections (the page passes its own). */
export function createSettingsWindow(env: HudEnv, hooks: SettingsWindowHooks = {}, addon: SimAddon | null = null): SettingsWindow {
  const CATEGORIES = osrsCategories(addon);
  const store = env.settings;
  let open = false;
  let category = CATEGORIES[0]!.id;
  let search = '';
  let focused = false;
  let scroll = 0;
  let drop: Dropdown | null = null;
  let drag: Hit | null = null;
  let scrollDrag: { y0: number; s0: number } | null = null;
  const capture = createKeyCapture(store, hooks, rebind);

  const win = (): Rect => windowRect(env.layout());
  const cat = (): OsrsCategory | undefined => CATEGORIES.find((c) => c.id === category);
  const lines = (): Line[] => rowLines(CATEGORIES, cat(), search);
  const total = (): number => lines().reduce((n, l) => n + lineH(l), 0) + 4;
  const maxScroll = (): number => Math.max(0, total() - windowParts(win()).list.h);
  const clampScroll = (): void => void (scroll = Math.min(maxScroll(), Math.max(0, scroll)));

  /** Rows on screen with their tops. */
  const laidOut = (): { line: Line; y: number }[] => {
    const P = windowParts(win());
    const out: { line: Line; y: number }[] = [];
    let y = P.list.y + 2 - scroll;
    for (const line of lines()) {
      const h = lineH(line);
      if (y + h > P.list.y && y < P.list.y + P.list.h) out.push({ line, y });
      y += h;
    }
    return out;
  };

  const hits = (): Hit[] => {
    if (!open) return [];
    const w = win();
    const P = windowParts(w);
    const out: Hit[] = [{ rect: P.close, kind: 'button', label: 'Close', run: () => api.close() }];
    CATEGORIES.forEach((c, i) => out.push({ rect: P.category(i), kind: 'button', label: c.title, run: () => selectCategory(c.id) }));
    for (const { line, y } of laidOut()) {
      if (line.kind !== 'row') continue;
      for (const h of rowHits(line.row, P.list, y)) {
        const cy = h.rect.y + h.rect.h / 2;
        if (cy >= P.list.y && cy <= P.list.y + P.list.h) out.push(h);
      }
    }
    return out;
  };

  const selectCategory = (id: string): void => {
    category = id;
    search = '';
    scroll = 0;
    drop = null;
  };

  const act = (h: Hit, x: number): void => {
    if (h.kind === 'keybind' && h.row?.kind === 'keybind') return capture.start(h.row.action);
    if (h.kind === 'keybind' && h.row?.kind === 'key') return capture.startPath(h.row.path);
    const r = pressHit(h, x, store, hooks);
    drag = r.drag ?? null;
    drop = r.dropdown ?? null;
  };

  const scrollPress = (p: Press): void => {
    const s = windowParts(win()).scroll;
    const shown = s.h - 2 * SCROLL_W;
    const d = dragger(s);
    if (p.y < s.y + SCROLL_W) scroll -= ROW_H;
    else if (p.y >= s.y + s.h - SCROLL_W) scroll += ROW_H;
    else if (inside(d, p.x, p.y)) scrollDrag = { y0: p.y, s0: scroll };
    else scroll += p.y < d.y ? -shown : shown;
    clampScroll();
  };

  const dragger = (s: Rect): Rect => {
    const trackH = s.h - 2 * SCROLL_W;
    const t = total();
    const h = Math.max(10, Math.round((trackH * Math.min(1, s.h / Math.max(1, t)))));
    const m = maxScroll();
    const y = s.y + SCROLL_W + (m > 0 ? Math.round(((trackH - h) * scroll) / m) : 0);
    return { x: s.x, y, w: s.w, h };
  };

  const api: SettingsWindow = {
    id: 'allSettings',
    get isOpen() {
      return open;
    },
    get category() {
      return category;
    },
    get search() {
      return search;
    },
    get searchFocused() {
      return focused;
    },
    rect: win,
    hits,
    show(c) {
      if (c) selectCategory(c);
      if (!open) {
        open = true;
        hooks.toggled?.(true);
      }
    },
    close() {
      if (!open) return;
      open = false;
      focused = false;
      drop = null;
      drag = null;
      hooks.toggled?.(false);
    },
    reveal(path) {
      const c = CATEGORIES.find((k) => k.sections.some((s) => s.rows.some((r) => r.path === path)));
      if (c && !search) category = c.id;
      let y = 2;
      for (const l of lines()) {
        if (l.kind === 'row' && l.row.path === path) break;
        y += lineH(l);
      }
      const h = windowParts(win()).list.h;
      if (y < scroll) scroll = y;
      else if (y + ROW_H > scroll + h) scroll = y + ROW_H - h;
      clampScroll();
    },
    contains(x, y) {
      return open && inside(win(), x, y);
    },
    pointerDown: () => true,
    press(p) {
      if (p.button !== 0) return false;
      const P = windowParts(win());
      if (drop) {
        const it = dropdownItems(drop, P.list).items.find((i) => inside(i.rect, p.x, p.y));
        if (it) writeValue(store, drop.row.path, it.value);
        drop = null;
        return true;
      }
      focused = inside(P.search, p.x, p.y);
      if (inside(P.scroll, p.x, p.y)) {
        scrollPress(p);
        return true;
      }
      const h = hitAt(hits(), p.x, p.y);
      if (h) act(h, p.x);
      return true;
    },
    move(x, y) {
      if (drag) dragHit(drag, x, store);
      if (scrollDrag) {
        const s = windowParts(win()).scroll;
        const d = dragger(s);
        const room = s.h - 2 * SCROLL_W - d.h;
        scroll = scrollDrag.s0 + (room > 0 ? ((y - scrollDrag.y0) * maxScroll()) / room : 0);
        clampScroll();
      }
    },
    release() {
      drag = null;
      scrollDrag = null;
    },
    cancel() {
      drag = null;
      scrollDrag = null;
    },
    entriesAt(x, y): readonly MenuEntry[] {
      if (drop) return [];
      const h = hitAt(hits(), x, y);
      if (!h) return [];
      if (h.kind === 'button') return [simpleEntry(h.label, () => h.run?.()), CANCEL];
      return [simpleEntry(OPTION[h.kind], () => act(h, h.rect.x + h.rect.w / 2), h.label), CANCEL];
    },
    wheel(x, y, dy) {
      if (!open || !inside(win(), x, y)) return false;
      if (!drop) {
        scroll += Math.sign(dy) * ROW_H * 2;
        clampScroll();
      }
      return true;
    },
    key(e) {
      if (!open || !focused) return false;
      if (e.key === 'Escape' || e.key === 'Enter') focused = false;
      else if (e.key === 'Backspace') search = search.slice(0, -1);
      else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) search = (search + e.key).slice(0, 40);
      else return e.key !== 'Tab';
      scroll = 0;
      return true;
    },
    draw(ctx) {
      if (!open) return;
      clampScroll();
      draw(ctx);
    },
  };

  const draw = (ctx: CanvasRenderingContext2D): void => {
    const w = win();
    const P = windowParts(w);
    const mouse = env.mouse?.() ?? null;
    const over = (r: Rect): boolean => !!mouse && !drop && inside(r, mouse.x, mouse.y);
    const sp = env.sprites;
    // Frame: background, steel edges and corners, the title bar divider.
    if (!sp.tile(ctx, SETTINGS.background, w.x + 4, w.y + 4, w.w - 8, w.h - 8)) {
      ctx.fillStyle = '#3e3529';
      ctx.fillRect(w.x, w.y, w.w, w.h);
    }
    const [tl, tr, bl, br] = SETTINGS.frame;
    sp.tile(ctx, SETTINGS.edgeH, w.x + 25, w.y, w.w - 50, 6);
    sp.tile(ctx, SETTINGS.edgeH, w.x + 25, w.y + w.h - 6, w.w - 50, 6);
    sp.tile(ctx, SETTINGS.edgeV, w.x, w.y + 30, 6, w.h - 60);
    sp.tile(ctx, SETTINGS.edgeV, w.x + w.w - 6, w.y + 30, 6, w.h - 60);
    sp.draw(ctx, tl!, w.x, w.y);
    sp.draw(ctx, tr!, w.x + w.w - 25, w.y);
    sp.draw(ctx, bl!, w.x, w.y + w.h - 30);
    sp.draw(ctx, br!, w.x + w.w - 25, w.y + w.h - 30);
    sp.tile(ctx, SETTINGS.divider, w.x + 6, w.y + 30, w.w - 12, 6);
    drawText(ctx, env, 'Settings', w.x + w.w / 2, w.y + 22, TEXT.orange, 'b12', 'center');
    if (!sp.draw(ctx, over(P.close) ? SETTINGS.closeHover : SETTINGS.close, P.close.x, P.close.y)) drawText(ctx, env, 'X', P.close.x + 10, P.close.y + 15, TEXT.orange, 'b12', 'center');

    // Categories.
    CATEGORIES.forEach((c, i) => {
      const r = P.category(i);
      const sel = !search && c.id === category;
      insetBox(ctx, r, over(r) || sel);
      if (sel) {
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
      }
      drawText(ctx, env, c.title, r.x + r.w / 2, r.y + 16, sel ? TEXT.white : over(r) ? TEXT.yellow : TEXT.orange, 'p12', 'center');
    });

    // Search.
    drawText(ctx, env, 'Search:', P.searchLabel.x + P.searchLabel.w / 2, P.searchLabel.y + 22, TEXT.orange, 'p12', 'center');
    insetBox(ctx, P.search, focused || over(P.search));
    const caret = focused && Math.floor(performance.now() / 500) % 2 === 0 ? '|' : '';
    const shown = search || focused ? `${search}${caret}` : '';
    drawText(ctx, env, shown || 'Type to search', P.search.x + 6, P.search.y + 17, shown ? TEXT.white : TEXT.dim);

    // Rows.
    const L = P.list;
    ctx.save();
    ctx.beginPath();
    ctx.rect(L.x, L.y, L.w, L.h);
    ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(L.x, L.y, L.w, L.h);
    let alt = 0;
    for (const { line, y } of laidOut()) {
      if (line.kind === 'head') {
        drawText(ctx, env, line.title, L.x + 6, y + 16, TEXT.orange, 'b12');
        ctx.fillStyle = '#5a4e3c';
        ctx.fillRect(L.x + 4, y + HEAD_H - 2, L.w - 8, 1);
        alt = 0;
        continue;
      }
      const r = line.row;
      const box: Rect = { x: L.x, y, w: L.w, h: ROW_H };
      ctx.fillStyle = over(box) ? 'rgba(255,255,255,0.07)' : alt++ % 2 ? 'rgba(0,0,0,0.18)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(box.x + 2, box.y, box.w - 4, box.h);
      drawText(ctx, env, r.label, L.x + 8, y + 16, TEXT.orange);
      drawRow(ctx, r, rowHits(r, L, y), over);
    }
    ctx.restore();
    drawScroll(ctx, P.scroll);
    if (drop) drawDropdownList(ctx, env, drop, L, readValue(store, drop.row.path), mouse);
  };

  const drawRow = (ctx: CanvasRenderingContext2D, r: OsrsRow, hs: Hit[], over: (r: Rect) => boolean): void => {
    const v = readValue(store, r.path);
    const h = hs[0]!;
    switch (r.kind) {
      case 'toggle':
        return drawCheckbox(ctx, env, { x: h.rect.x + h.rect.w - 22, y: h.rect.y + 4, w: 16, h: 16 }, v === true, over(h.rect));
      case 'range':
      case 'number':
        drawText(ctx, env, valueText(r, v), h.rect.x - 6, h.rect.y + 12, TEXT.white, 'p11', 'right');
        return drawSlider(ctx, env, h.rect.x, h.rect.y, 9, sliderFraction(r, Number(v)));
      case 'choice':
        return drawDropdownBox(ctx, env, h.rect, choiceLabel(r, v), over(h.rect));
      case 'reset':
        return drawButton(ctx, env, h.rect, r.button, false, over(h.rect) && !isDefault(store, r.path));
      case 'color':
        return drawSwatch(ctx, h.rect, String(v), over(h.rect));
      case 'colors':
        return hs.forEach((s, i) => drawSwatch(ctx, s.rect, (v as string[])[i] ?? '#ffffff', over(s.rect)));
      case 'keybind':
        insetBox(ctx, h.rect, over(h.rect) || capture.waiting === r.action);
        drawText(ctx, env, keyText(store, r.action, capture.waiting), h.rect.x + h.rect.w / 2, h.rect.y + 15, capture.waiting === r.action ? TEXT.yellow : TEXT.white, 'p12', 'center');
        return;
      case 'key': {
        const waiting = capture.waitingPath === r.path;
        insetBox(ctx, h.rect, over(h.rect) || waiting);
        drawText(ctx, env, keyCodeText(v, waiting), h.rect.x + h.rect.w / 2, h.rect.y + 15, waiting ? TEXT.yellow : TEXT.white, 'p12', 'center');
      }
    }
  };

  const drawScroll = (ctx: CanvasRenderingContext2D, s: Rect): void => {
    const sp = env.sprites;
    const d = dragger(s);
    if (!sp.tile(ctx, SCROLL_PARCHMENT.track, s.x, s.y + SCROLL_W, s.w, s.h - 2 * SCROLL_W)) {
      ctx.fillStyle = '#2b251d';
      ctx.fillRect(s.x, s.y, s.w, s.h);
      ctx.fillStyle = '#6b5e49';
      ctx.fillRect(d.x + 2, d.y, d.w - 4, d.h);
      return;
    }
    sp.draw(ctx, SCROLL_PARCHMENT.up, s.x, s.y);
    sp.draw(ctx, SCROLL_PARCHMENT.down, s.x, s.y + s.h - SCROLL_W);
    const ch = sp.sprite(SCROLL_PARCHMENT.top)?.maxHeight ?? 5;
    sp.draw(ctx, SCROLL_PARCHMENT.top, s.x + 1, d.y);
    sp.tile(ctx, SCROLL_PARCHMENT.middle, s.x + 1, d.y + ch, s.w - 2, d.h - 2 * ch);
    sp.draw(ctx, SCROLL_PARCHMENT.bottom, s.x + 1, d.y + d.h - ch);
  };

  return api;
}
