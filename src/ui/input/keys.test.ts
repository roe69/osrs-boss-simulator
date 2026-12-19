import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../shared';
import { actionFor, chordLabel, chordOf, isTyping, keybindLabel, keyPlan, rebind, resolveAction, shouldPreventDefault } from './keys';

const key = (code: string, mods: Partial<{ ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }> = {}) => ({
  code,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods,
});

describe('chords', () => {
  it('build in Ctrl, Alt, Shift order from the physical code', () => {
    expect(chordOf(key('F1'))).toBe('F1');
    expect(chordOf(key('KeyR', { ctrlKey: true }))).toBe('Ctrl+KeyR');
    expect(chordOf(key('KeyR', { metaKey: true }))).toBe('Ctrl+KeyR');
    expect(chordOf(key('KeyZ', { shiftKey: true, altKey: true, ctrlKey: true }))).toBe('Ctrl+Alt+Shift+KeyZ');
    expect(chordOf(key('ShiftLeft', { shiftKey: true }))).toBeNull();
  });

  it('label for the keybind list', () => {
    expect(chordLabel('Ctrl+KeyR')).toBe('Ctrl+R');
    expect(chordLabel('ArrowLeft')).toBe('Left');
    expect(chordLabel('Escape')).toBe('Esc');
    expect(chordLabel('')).toBe('None');
  });

  it('lists the number shortcut only when available alongside the tab binding', () => {
    const defaults = DEFAULT_SETTINGS.keybinds;
    expect(keybindLabel(defaults, 'tab.combat')).toBe('F1 / 1');
    expect(keybindLabel(rebind(defaults, 'camera.left', 'Digit1'), 'tab.combat')).toBe('F1');
    expect(keybindLabel(rebind(defaults, 'tab.combat', 'Digit1'), 'tab.combat')).toBe('1');
  });
});

describe('default keybinds (ux.md 7)', () => {
  const kb = DEFAULT_SETTINGS.keybinds;
  it('map F-keys to tabs', () => {
    expect(actionFor(kb, 'F1')).toBe('tab.combat');
    expect(actionFor(kb, 'F2')).toBe('tab.skills');
    expect(actionFor(kb, 'F3')).toBe('tab.inventory');
    expect(actionFor(kb, 'F4')).toBe('tab.equipment');
    expect(actionFor(kb, 'F5')).toBe('tab.prayer');
    expect(actionFor(kb, 'F6')).toBe('tab.spellbook');
    expect(actionFor(kb, 'F11')).toBe('tab.settings');
    expect(actionFor(kb, 'F7')).toBeNull();
  });
  it.each([
    ['Digit1', 'tab.combat'],
    ['Digit2', 'tab.skills'],
    ['Digit3', 'tab.inventory'],
    ['Digit4', 'tab.equipment'],
    ['Digit5', 'tab.prayer'],
    ['Digit6', 'tab.spellbook'],
    ['Digit7', 'tab.settings'],
  ])('uses %s for %s alongside its F-key', (code, action) => {
    expect(resolveAction(kb, chordOf(key(code))!, false)).toBe(action);
  });
  it('leaves modified and unused digits free', () => {
    expect(resolveAction(kb, 'Shift+Digit1', false)).toBeNull();
    expect(resolveAction(kb, 'Ctrl+Digit1', false)).toBeNull();
    expect(resolveAction(kb, 'Digit8', false)).toBeNull();
  });
  it('map the sim keys', () => {
    expect(actionFor(kb, 'Ctrl+KeyR')).toBe('sim.restart');
    expect(actionFor(kb, 'Ctrl+KeyK')).toBe('sim.quickSearch');
    expect(actionFor(kb, 'Escape')).toBe('sim.close');
    expect(actionFor(kb, 'KeyA')).toBe('camera.left');
    expect(actionFor(kb, 'Space')).toBe('replay.playPause');
  });
});

describe('rebinding', () => {
  it('moves a chord and unbinds its old owner', () => {
    const kb = rebind(DEFAULT_SETTINGS.keybinds, 'tab.prayer', 'F1');
    expect(kb['tab.prayer']).toBe('F1');
    expect(kb['tab.combat']).toBe('');
    expect(actionFor(kb, 'F1')).toBe('tab.prayer');
    expect(actionFor(kb, 'F5')).toBeNull();
  });
  it('gives an explicitly bound number priority over a tab shortcut', () => {
    const kb = rebind(DEFAULT_SETTINGS.keybinds, 'camera.left', 'Digit1');
    expect(resolveAction(kb, 'Digit1', false)).toBe('camera.left');
    expect(resolveAction(kb, 'F1', false)).toBe('tab.combat');
  });
  it('keeps the number shortcut when a tab is moved to another F-key', () => {
    const kb = rebind(DEFAULT_SETTINGS.keybinds, 'tab.inventory', 'F8');
    expect(resolveAction(kb, 'F8', false)).toBe('tab.inventory');
    expect(resolveAction(kb, 'Digit3', false)).toBe('tab.inventory');
    expect(resolveAction(kb, 'F3', false)).toBeNull();
  });
  it('drops the number shortcut when the tab binding is cleared', () => {
    const kb = rebind(DEFAULT_SETTINGS.keybinds, 'tab.combat', '');
    expect(resolveAction(kb, 'Digit1', false)).toBeNull();
  });
  it('blocks the browser on F-keys and bound chords only', () => {
    expect(shouldPreventDefault('F5', false)).toBe(true);
    expect(shouldPreventDefault('KeyQ', false)).toBe(false);
    expect(shouldPreventDefault('KeyQ', true)).toBe(true);
    expect(shouldPreventDefault('Ctrl+Shift+KeyR', false)).toBe(false);
  });
});

describe('keys with a focused control', () => {
  it('only text fields count as typing', () => {
    expect(isTyping({ tagName: 'INPUT', type: 'checkbox' })).toBe(false);
    expect(isTyping({ tagName: 'INPUT', type: 'range' })).toBe(false);
    expect(isTyping({ tagName: 'BUTTON' })).toBe(false);
    expect(isTyping({ tagName: 'INPUT', type: 'search' })).toBe(true);
    expect(isTyping({ tagName: 'INPUT', type: 'number' })).toBe(true);
    expect(isTyping({ tagName: 'TEXTAREA' })).toBe(true);
    expect(isTyping(null)).toBe(false);
  });
  it('F-keys and Ctrl+R never reach the browser, even while typing', () => {
    expect(keyPlan('F5', true, true)).toEqual({ prevent: true, act: false });
    expect(keyPlan('F11', true, false)).toEqual({ prevent: true, act: true });
    expect(keyPlan('Ctrl+KeyR', true, true)).toEqual({ prevent: true, act: false });
    expect(keyPlan('F7', false, true)).toEqual({ prevent: true, act: false });
  });
  it('a text field keeps plain keys; Escape still closes', () => {
    expect(keyPlan('KeyA', true, true)).toEqual({ prevent: false, act: false });
    expect(keyPlan('KeyA', true, false)).toEqual({ prevent: true, act: true });
    expect(keyPlan('Escape', true, true).act).toBe(true);
  });
  it('leaves the number key available for typing even with a tab shortcut', () => {
    const chord = 'Digit3';
    const bound = resolveAction(DEFAULT_SETTINGS.keybinds, chord, false) !== null;
    expect(keyPlan(chord, bound, true)).toEqual({ prevent: false, act: false });
    expect(keyPlan(chord, bound, false)).toEqual({ prevent: true, act: true });
  });
});
