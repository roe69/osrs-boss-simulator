import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../shared';
import { remapCode, remapKey } from './keyRemap';
import { chordOf, resolveAction } from './keys';

const base = DEFAULT_SETTINGS.plugins.keyRemapping;
const on = { ...base, on: true };
const key = (code: string, extra: object = {}) => ({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...extra });

describe('Key Remapping', () => {
  it('is off by default, as in RuneLite', () => {
    expect(base.on).toBe(false);
    expect(remapCode('Digit1', { ...base, remapFKeys: true }, false)).toBe('Digit1');
  });

  it('turns WASD into the arrow keys, F keys off', () => {
    expect(remapCode('KeyW', on, false)).toBe('ArrowUp');
    expect(remapCode('KeyS', on, false)).toBe('ArrowDown');
    expect(remapCode('KeyA', on, false)).toBe('ArrowLeft');
    expect(remapCode('KeyD', on, false)).toBe('ArrowRight');
    expect(remapCode('Digit1', on, false)).toBe('Digit1');
  });

  it('maps 1..0 - = to F1..F12 and the Esc key to Escape when F-key remapping is on', () => {
    const f = { ...on, remapFKeys: true, esc: 'Backquote' };
    const codes = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal'];
    expect(codes.map((c) => remapCode(c, f, false))).toEqual(Array.from({ length: 12 }, (_, i) => `F${i + 1}`));
    expect(remapCode('Backquote', f, false)).toBe('Escape');
  });

  it('leaves the camera keys alone in a replay (arrows step it)', () => {
    expect(remapCode('KeyA', on, true)).toBe('KeyA');
  });

  it('skips a remap with no key and a camera remap that is switched off', () => {
    expect(remapCode('KeyW', { ...on, remapCamera: false }, false)).toBe('KeyW');
    expect(remapCode('', { ...on, up: '' }, false)).toBe('');
  });

  it('keeps the modifiers, so Shift+1 acts as Shift+F1, and the keybinds then find the action', () => {
    const e = remapKey(key('Digit3', { shiftKey: true }), { ...on, remapFKeys: true }, false);
    expect(chordOf(e)).toBe('Shift+F3');
    const f = remapKey(key('Digit3'), { ...on, remapFKeys: true }, false);
    expect(resolveAction(DEFAULT_SETTINGS.keybinds, chordOf(f)!, false)).toBe('tab.inventory');
  });
});
