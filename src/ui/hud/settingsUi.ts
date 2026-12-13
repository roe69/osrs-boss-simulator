// Settings controls drawn the game's way (cache sprites, vector stand-ins until they load) and the press
// handling the Settings tab and the All Settings window share. Every control reads and writes the one
// settings store, so the tab, the window and the DOM drawers always show the same values.

import { type KeyAction, type SettingsSection, type SettingsStore } from '../../shared';
import { COMBAT_BOX_OFF, COMBAT_BOX_ON, SETTINGS, type FontName } from '../draw/ids';
import { chordLabel } from '../input/keys';
import type { Rect } from '../menu/contextMenu';
import { getPath, setPath } from '../settings/store';
import type { OsrsRow } from '../settings/osrs';
import type { SettingRow } from '../settings/schema';
import { COLORS, stoneBox, type HudEnv } from './env';
import { inside } from './layout';

export type ChoiceRow = Extract<SettingRow, { kind: 'choice' }>;
export type SliderRow = Extract<SettingRow, { kind: 'range' | 'number' }>;

/** A pressable part of a settings view. */
export interface Hit {
  readonly rect: Rect;
  readonly kind: 'toggle' | 'slider' | 'dropdown' | 'reset' | 'color' | 'keybind' | 'button';
  /** Mouse-over / menu text. */
  readonly label: string;
  readonly row?: OsrsRow;
  /** Swatch index of a 'colors' row. */
  readonly index?: number;
  /** Slider: the knob's travel box (16 px knob). */
  readonly track?: Rect;
  /** Buttons: what a press does. */
  readonly run?: () => void;
}

/** What the views need from the ui around them. */
export interface SettingsHooks {
  /** Open the system colour picker (needs the press's user activation). */
  pickColor?(current: string, done: (color: string) => void): void;
  /** Next key chord (null = cancelled); the view shows "Press a key" until it comes. */
  captureKey?(done: (chord: string | null) => void): void;
}

export function readValue(store: SettingsStore, path: string): unknown {
  return getPath(store.get(), path);
}

export function writeValue(store: SettingsStore, path: string, value: unknown): void {
  const [section, ...rest] = path.split('.') as [SettingsSection, ...string[]];
  const current = store.get()[section];
  store.set(section, rest.length ? setPath(current, rest.join('.'), value as never) : (value as typeof current));
}

export function isDefault(store: SettingsStore, path: string): boolean {
  return JSON.stringify(getPath(store.get(), path)) === JSON.stringify(getPath(store.defaults(), path));
}

// --- Sliders -----------------------------------------------------------------------------------------

export const KNOB = 16;

export function sliderFraction(row: SliderRow, v: number): number {
  return row.max > row.min ? Math.min(1, Math.max(0, (v - row.min) / (row.max - row.min))) : 0;
}

/** The step value nearest a fraction of the range. */
export function sliderValue(row: SliderRow, frac: number): number {
  const f = Math.min(1, Math.max(0, frac));
  const steps = Math.round(((row.max - row.min) * f) / row.step);
  return Number(Math.min(row.max, row.min + steps * row.step).toFixed(6));
}

/** Pointer x over a slider's knob box -> fraction (the knob's centre follows the pointer). */
export function trackFraction(track: Rect, x: number): number {
  return track.w > KNOB ? (x - track.x - KNOB / 2) / (track.w - KNOB) : 0;
}

/** The knob box of a slider drawn at (x, y) with `cells` 16 px cells (116:13: 9 cells, knob over cells 1..7). */
export function sliderTrack(x: number, y: number, cells: number): Rect {
  return { x: x + 16, y, w: (cells - 2) * 16, h: 16 };
}

export function valueText(row: OsrsRow, v: unknown): string {
  if (typeof v !== 'number') return '';
  if (row.kind === 'number') return String(v);
  if (row.kind !== 'range') return '';
  if (row.unit === '%') return `${Math.round(v * 100)}%`;
  if (row.unit === 'ms') return `${v} ms`;
  if (row.unit === 'px/s') return `${v} px/s`;
  return row.step >= 1 ? String(v) : v.toFixed(2);
}

export function choiceLabel(row: ChoiceRow, v: unknown): string {
  return row.choices.find((c) => c.value === v)?.label ?? String(v);
}

// --- Press handling ----------------------------------------------------------------------------------

export interface Dropdown {
  readonly row: ChoiceRow;
  readonly box: Rect;
}

export interface DropdownItem {
  readonly rect: Rect;
  readonly value: string | number;
  readonly label: string;
}

const ITEM_H = 16;

/** The open list under its box (above it when it would leave `bounds`). */
export function dropdownItems(d: Dropdown, bounds: Rect): { rect: Rect; items: DropdownItem[] } {
  const h = d.row.choices.length * ITEM_H + 4;
  const below = d.box.y + d.box.h;
  const y = below + h <= bounds.y + bounds.h ? below : Math.max(bounds.y, d.box.y - h);
  const rect = { x: d.box.x, y, w: d.box.w, h };
  const items = d.row.choices.map((c, i) => ({ rect: { x: rect.x + 2, y: y + 2 + i * ITEM_H, w: rect.w - 4, h: ITEM_H }, value: c.value, label: c.label }));
  return { rect, items };
}

/** Pressing a hit: what it changes, and whether a slider drag or a dropdown follows. */
export function pressHit(hit: Hit, x: number, store: SettingsStore, hooks: SettingsHooks): { drag?: Hit; dropdown?: Dropdown } {
  const row = hit.row;
  switch (hit.kind) {
    case 'button':
      hit.run?.();
      return {};
    case 'toggle':
      if (row) writeValue(store, row.path, readValue(store, row.path) !== true);
      return {};
    case 'slider':
      if (row && (row.kind === 'range' || row.kind === 'number') && hit.track) writeValue(store, row.path, sliderValue(row, trackFraction(hit.track, x)));
      return { drag: hit };
    case 'dropdown':
      return row && row.kind === 'choice' ? { dropdown: { row, box: hit.rect } } : {};
    case 'reset':
      if (row) store.reset(row.path);
      return {};
    case 'color': {
      if (!row || !hooks.pickColor) return {};
      const path = row.path;
      const i = hit.index;
      const cur = readValue(store, path);
      const now = i === undefined ? String(cur) : ((cur as string[])[i] ?? '#ffffff');
      hooks.pickColor(now, (c) => {
        if (i === undefined) return writeValue(store, path, c);
        const list = [...((readValue(store, path) as string[]) ?? [])];
        list[i] = c;
        writeValue(store, path, list);
      });
      return {};
    }
    case 'keybind':
      return {};
  }
}

/** Slider drag: the value under the pointer. */
export function dragHit(hit: Hit, x: number, store: SettingsStore): void {
  const row = hit.row;
  if (row && (row.kind === 'range' || row.kind === 'number') && hit.track) writeValue(store, row.path, sliderValue(row, trackFraction(hit.track, x)));
}

export function hitAt(hits: readonly Hit[], x: number, y: number): Hit | undefined {
  for (let i = hits.length - 1; i >= 0; i--) if (inside(hits[i]!.rect, x, y)) return hits[i];
  return undefined;
}

/** Keybind capture shared by the views: the action waiting for a key, if any. */
export function createKeyCapture(store: SettingsStore, hooks: SettingsHooks, rebind: (kb: ReturnType<SettingsStore['get']>['keybinds'], a: KeyAction, chord: string) => ReturnType<SettingsStore['get']>['keybinds']) {
  let waiting: KeyAction | null = null;
  let waitingPath: string | null = null;
  return {
    get waiting(): KeyAction | null {
      return waiting;
    },
    /** The `key` row (a plugin's remapped key) waiting for a press. */
    get waitingPath(): string | null {
      return waitingPath;
    },
    /** Capture a bare key code (modifiers dropped, Backspace clears) into a `key` row's path. */
    startPath(path: string): void {
      if (!hooks.captureKey) return;
      waitingPath = path;
      hooks.captureKey((chord) => {
        waitingPath = null;
        if (chord !== null) writeValue(store, path, chord === 'Backspace' ? '' : (chord.split('+').at(-1) ?? ''));
      });
    },
    start(a: KeyAction): void {
      if (!hooks.captureKey) return;
      waiting = a;
      hooks.captureKey((chord) => {
        const action = waiting;
        waiting = null;
        if (chord !== null && action) store.set('keybinds', rebind(store.get().keybinds, action, chord === 'Backspace' ? '' : chord));
      });
    },
  };
}

// --- Drawing -----------------------------------------------------------------------------------------

export const TEXT = { orange: COLORS.orange, white: COLORS.white, yellow: COLORS.yellow, dim: '#9f9f9f' } as const;

export function drawText(ctx: CanvasRenderingContext2D, env: HudEnv, text: string, x: number, y: number, color: string = TEXT.orange, font: FontName = 'p12', align: 'left' | 'center' | 'right' = 'left'): void {
  env.text.draw(ctx, text, x, y, color, { font, align });
}

export function drawCheckbox(ctx: CanvasRenderingContext2D, env: HudEnv, r: Rect, on: boolean, hover: boolean): void {
  const id = on ? (hover ? SETTINGS.checkOnHover : SETTINGS.checkOn) : hover ? SETTINGS.checkOffHover : SETTINGS.checkOff;
  if (env.sprites.draw(ctx, id, r.x, r.y)) return;
  ctx.fillStyle = '#1e1a15';
  ctx.fillRect(r.x + 1, r.y + 1, 14, 14);
  ctx.strokeStyle = hover ? '#9a8a6c' : '#6b5e49';
  ctx.strokeRect(r.x + 1.5, r.y + 1.5, 13, 13);
  if (on) {
    ctx.strokeStyle = '#1fbf2b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(r.x + 4, r.y + 8);
    ctx.lineTo(r.x + 7, r.y + 11);
    ctx.lineTo(r.x + 12, r.y + 4);
    ctx.stroke();
    ctx.lineWidth = 1;
  }
}

/** A slider of `cells` 16 px cells at (x, y) with its knob at `frac`. */
export function drawSlider(ctx: CanvasRenderingContext2D, env: HudEnv, x: number, y: number, cells: number, frac: number, knob: number = SETTINGS.knobBlue): void {
  const sp = env.sprites;
  const pattern = SETTINGS.slider;
  let ok = true;
  for (let i = 0; i < cells; i++) {
    const id = i === 0 ? pattern[0]! : i === cells - 1 ? pattern[8]! : cells === 9 ? pattern[i]! : i % 3 === 0 ? pattern[4]! : SETTINGS.sliderMid;
    ok = sp.draw(ctx, id, x + i * 16, y) && ok;
  }
  const t = sliderTrack(x, y, cells);
  const kx = Math.round(t.x + frac * (t.w - KNOB));
  if (ok && sp.draw(ctx, knob, kx, y)) return;
  ctx.fillStyle = '#2a241c';
  ctx.fillRect(x + 2, y + 5, cells * 16 - 4, 6);
  ctx.strokeStyle = '#5a4e3c';
  ctx.strokeRect(x + 2.5, y + 5.5, cells * 16 - 5, 5);
  ctx.fillStyle = knob === SETTINGS.knobGreen ? '#2fae3a' : '#3d64c8';
  ctx.beginPath();
  ctx.arc(kx + 8, y + 8, 6, 0, Math.PI * 2);
  ctx.fill();
}

/** A dark inset box (dropdowns, the search field, keybind buttons). */
export function insetBox(ctx: CanvasRenderingContext2D, r: Rect, hover = false): void {
  ctx.fillStyle = hover ? '#3a3227' : '#2b251d';
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.strokeStyle = '#0e0c09';
  ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
  ctx.strokeStyle = hover ? '#776a55' : '#4e4434';
  ctx.strokeRect(r.x + 1.5, r.y + 1.5, r.w - 3, r.h - 3);
}

export function drawDropdownBox(ctx: CanvasRenderingContext2D, env: HudEnv, r: Rect, text: string, hover: boolean): void {
  insetBox(ctx, r, hover);
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w - 18, r.h);
  ctx.clip();
  drawText(ctx, env, text, r.x + 5, r.y + Math.round(r.h / 2) + 5, TEXT.orange);
  ctx.restore();
  const ay = r.y + Math.round((r.h - 16) / 2);
  if (!env.sprites.draw(ctx, SETTINGS.arrowDown, r.x + r.w - 17, ay)) {
    ctx.fillStyle = TEXT.orange;
    ctx.beginPath();
    ctx.moveTo(r.x + r.w - 13, ay + 6);
    ctx.lineTo(r.x + r.w - 5, ay + 6);
    ctx.lineTo(r.x + r.w - 9, ay + 11);
    ctx.fill();
  }
}

export function drawDropdownList(ctx: CanvasRenderingContext2D, env: HudEnv, d: Dropdown, bounds: Rect, current: unknown, mouse: { x: number; y: number } | null): void {
  const { rect, items } = dropdownItems(d, bounds);
  if (!env.sprites.tile(ctx, SETTINGS.listBackground, rect.x, rect.y, rect.w, rect.h)) {
    ctx.fillStyle = '#2b251d';
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  }
  ctx.strokeStyle = '#0e0c09';
  ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);
  ctx.strokeStyle = '#776a55';
  ctx.strokeRect(rect.x + 1.5, rect.y + 1.5, rect.w - 3, rect.h - 3);
  for (const it of items) {
    const hover = !!mouse && inside(it.rect, mouse.x, mouse.y);
    if (hover) {
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(it.rect.x, it.rect.y, it.rect.w, it.rect.h);
    }
    drawText(ctx, env, it.label, it.rect.x + 4, it.rect.y + 12, it.value === current ? TEXT.white : hover ? TEXT.yellow : TEXT.orange);
  }
}

/** The stone button (combat tab box), red while `on`. */
export function drawButton(ctx: CanvasRenderingContext2D, env: HudEnv, r: Rect, text: string, on = false, hover = false): void {
  if (!env.sprites.nineSlice(ctx, on ? COMBAT_BOX_ON : COMBAT_BOX_OFF, r.x, r.y, r.w, r.h)) stoneBox(ctx, r, 1, on);
  drawText(ctx, env, text, r.x + r.w / 2, r.y + Math.round(r.h / 2) + 5, hover ? TEXT.white : TEXT.orange, 'p12', 'center');
}

export function drawSwatch(ctx: CanvasRenderingContext2D, r: Rect, color: string, hover: boolean): void {
  ctx.fillStyle = '#0e0c09';
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = /^#[0-9a-f]{6}$/i.test(color) ? color : '#ffffff';
  ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
  if (hover) {
    ctx.strokeStyle = TEXT.white;
    ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
  }
}

/** Button text of a `key` row: the key's label, or "Press a key" while it captures. */
export function keyCodeText(code: unknown, waiting: boolean): string {
  return waiting ? 'Press a key' : chordLabel(typeof code === 'string' ? code : '');
}

export function keyText(store: SettingsStore, a: KeyAction, waiting: KeyAction | null): string {
  return waiting === a ? 'Press a key' : chordLabel(store.get().keybinds[a]);
}
