// Key chords and bindings. A chord is "Ctrl+Shift+KeyR" style: modifiers in a fixed order, then
// KeyboardEvent.code, so a binding survives keyboard layouts.

import { KEY_ACTIONS, type KeyAction, type KeyChord, type Settings } from '../../shared';

/** The KeyboardEvent fields a chord is made from. */
export interface KeyLike {
  readonly code: string;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
  readonly metaKey: boolean;
}

const MODIFIER_CODES = new Set(['ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight']);

const NUMBER_TAB_SHORTCUTS: Partial<Record<KeyAction, KeyChord>> = {
  'tab.combat': 'Digit1',
  'tab.skills': 'Digit2',
  'tab.inventory': 'Digit3',
  'tab.equipment': 'Digit4',
  'tab.prayer': 'Digit5',
  'tab.spellbook': 'Digit6',
  'tab.settings': 'Digit7',
};

/** Chord of a key event; null for a bare modifier press. Meta counts as Ctrl (macOS Cmd). */
export function chordOf(e: KeyLike): KeyChord | null {
  if (!e.code || MODIFIER_CODES.has(e.code)) return null;
  const mods: string[] = [];
  if (e.ctrlKey || e.metaKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  return [...mods, e.code].join('+');
}

/** Short label for a chord: "Ctrl+KeyR" -> "Ctrl+R", "ArrowLeft" -> "Left", "" -> "None". */
export function chordLabel(chord: KeyChord): string {
  if (!chord) return 'None';
  return chord
    .split('+')
    .map((p) => p.replace(/^Key([A-Z])$/, '$1').replace(/^Digit(\d)$/, '$1').replace(/^Arrow/, '').replace('Escape', 'Esc'))
    .join('+');
}

/** Action explicitly bound to a chord, or the number shortcut for a tab with a binding. */
export function actionFor(keybinds: Settings['keybinds'], chord: KeyChord): KeyAction | null {
  for (const a of KEY_ACTIONS) if (keybinds[a] === chord) return a;
  for (const a of KEY_ACTIONS) if (NUMBER_TAB_SHORTCUTS[a] === chord && keybinds[a]) return a;
  return null;
}

/** Shortcut sheet label, including the number shortcut when it is available. */
export function keybindLabel(keybinds: Settings['keybinds'], action: KeyAction): string {
  const chord = keybinds[action];
  const number = NUMBER_TAB_SHORTCUTS[action];
  if (number && number !== chord && actionFor(keybinds, number) === action) {
    return `${chordLabel(chord)} / ${chordLabel(number)}`;
  }
  return chordLabel(chord);
}

/** Keybinds after binding chord to action; any other action holding that chord is unbound (""). */
export function rebind(keybinds: Settings['keybinds'], action: KeyAction, chord: KeyChord): Settings['keybinds'] {
  const out: Record<KeyAction, KeyChord> = { ...keybinds };
  for (const a of KEY_ACTIONS) if (a !== action && out[a] === chord) out[a] = '';
  out[action] = chord;
  return out;
}

/** Keys the browser would otherwise act on (F5 reload, F11 fullscreen, Ctrl+R, Ctrl+K). */
export function shouldPreventDefault(chord: KeyChord, bound: boolean): boolean {
  return bound || /^F\d+$/.test(chord) || chord === 'Ctrl+KeyR' || chord === 'Ctrl+KeyK';
}

const TEXT_INPUTS = new Set(['', 'text', 'search', 'number', 'email', 'password', 'url', 'tel']);

/** True when keys go to a text field (checkboxes, sliders and buttons do not count). */
export function isTyping(el: { readonly tagName: string; readonly type?: string } | null): boolean {
  if (!el) return false;
  if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  return el.tagName === 'INPUT' && TEXT_INPUTS.has((el.type ?? '').toLowerCase());
}

/**
 * What a keydown does: `prevent` keeps it from the browser, `act` runs the bound action. F-keys, Ctrl+R/K
 * and bound Ctrl chords never reach the browser, even from a focused field; in a text field only Escape acts.
 */
export function keyPlan(chord: KeyChord, bound: boolean, typing: boolean): { prevent: boolean; act: boolean } {
  const browserKey = shouldPreventDefault(chord, false) || (bound && chord.startsWith('Ctrl+'));
  return { prevent: browserKey || (bound && !typing), act: bound && (!typing || chord === 'Escape') };
}

/** The live client's default camera keys; they turn the camera alongside the bound keys. */
export const ARROW_CAMERA: Readonly<Record<string, KeyAction>> = {
  ArrowLeft: 'camera.left',
  ArrowRight: 'camera.right',
  ArrowUp: 'camera.up',
  ArrowDown: 'camera.down',
};

/** Action for a chord: the binding, except that outside a replay a bare arrow key turns the camera. */
export function resolveAction(keybinds: Settings['keybinds'], chord: KeyChord, replay: boolean): KeyAction | null {
  const bound = actionFor(keybinds, chord);
  const arrow = ARROW_CAMERA[chord];
  if (arrow && !replay && (bound === null || bound.startsWith('replay.'))) return arrow;
  return bound;
}

/** Whether a key-up code releases a held action (its binding's key, or its arrow key). */
export function releases(keybinds: Settings['keybinds'], action: KeyAction, code: string): boolean {
  return keybinds[action].split('+').at(-1) === code || ARROW_CAMERA[code] === action;
}

/** Camera actions are held: they act per frame while down. */
export const HELD_ACTIONS: ReadonlySet<KeyAction> = new Set<KeyAction>(['camera.left', 'camera.right', 'camera.up', 'camera.down']);
