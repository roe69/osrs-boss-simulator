// Key Remapping plugin (RuneLite keyremapping): a pressed key that is a remap source acts as the key it replaces,
// before the keybinds are looked up. The sim has no chat typing, so the remaps apply whenever the plugin is on;
// text fields keep their keys (the caller skips them). Space and Control are not offered: the sim has no dialogs
// to replace space in and no Control-click.

import type { KeyRemapping } from '../../shared';
import type { KeyLike } from './keys';

/** [source code, the code it acts as] for every remap the settings turn on. */
export function remapPairs(o: KeyRemapping, replay: boolean): [string, string][] {
  const out: [string, string][] = [];
  // In a replay the arrow keys step the replay, so the camera keys stay as they are.
  if (o.remapCamera && !replay) out.push([o.up, 'ArrowUp'], [o.down, 'ArrowDown'], [o.left, 'ArrowLeft'], [o.right, 'ArrowRight']);
  if (o.remapFKeys) {
    const f = [o.f1, o.f2, o.f3, o.f4, o.f5, o.f6, o.f7, o.f8, o.f9, o.f10, o.f11, o.f12];
    f.forEach((src, i) => out.push([src, `F${i + 1}`]));
    out.push([o.esc, 'Escape']);
  }
  return out.filter(([src]) => src !== '');
}

/** The key code a press acts as. */
export function remapCode(code: string, o: KeyRemapping, replay: boolean): string {
  if (!o.on) return code;
  return remapPairs(o, replay).find(([src]) => src === code)?.[1] ?? code;
}

/** The key event as the keybinds see it (modifiers kept, as RuneLite's modifierless keybinds match). */
export function remapKey(e: KeyLike, o: KeyRemapping, replay: boolean): KeyLike {
  const code = remapCode(e.code, o, replay);
  return code === e.code ? e : { code, ctrlKey: e.ctrlKey, altKey: e.altKey, shiftKey: e.shiftKey, metaKey: e.metaKey };
}
