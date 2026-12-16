// A player's body colours (PlayerAppearance.colors: hair, torso, legs, feet, skin): the game's palettes. Colour 0
// of each part is the colour its kit models already carry; a nonzero index repaints the faces of that default.
// Hair and torso also have a second shade (the kit's highlight) repainted with them.

import type { ModelData } from '../shared';
import { recolorModel } from './lighting';

/** The colour each part's models carry (HSL 16-bit). */
const BASE = [6798, 8741, 25238, 4626, 4550];
const PALETTE: readonly (readonly number[])[] = [
  [6798, 107, 10283, 16, 4797, 7744, 5799, 4634, -31839, 22433, 2983, -11343, 8, 5281, 10438, 3650, -27322, -21845, 200, 571, 908, 21830, 28946, -15701, -14010, -22122, 937, 8130, -13422, 30385],
  [8741, 12, -1506, -22374, 7735, 8404, 1701, -27106, 24094, 10153, -8915, 4783, 1341, 16578, -30533, 25239, 8, 5281, 10438, 3650, -27322, -21845, 200, 571, 908, 21830, 28946, -15701, -14010],
  [25238, 8742, 12, -1506, -22374, 7735, 8404, 1701, -27106, 24094, 10153, -8915, 4783, 1341, 16578, -30533, 8, 5281, 10438, 3650, -27322, -21845, 200, 571, 908, 21830, 28946, -15701, -14010],
  [4626, 11146, 6439, 12, 4758, 10270],
  [4550, 4537, 5681, 5673, 5790, 6806, 8076, 4574, 17050, 0, 127, -31821, -17991, 918],
];
/** The second shade: hair and torso only. */
const BASE2 = [-10304, 9104];
const PALETTE2: readonly (readonly number[])[] = [
  [6554, 115, 10304, 28, 5702, 7756, 5681, 4510, -31835, 22437, 2859, -11339, 16, 5157, 10446, 3658, -27314, -21965, 472, 580, 784, 21966, 28950, -15697, -14002, -22116, 945, 8144, -13414, 30389],
  [9104, 10275, 7595, 3610, 7975, 8526, 918, -26734, 24466, 10145, -6882, 5027, 1457, 16565, -30545, 25486, 24, 5392, 10429, 3673, -27335, -21957, 192, 687, 412, 21821, 28835, -15460, -14019],
];
/** Colours per part: hair, torso, legs, feet, skin. */
export const BODY_COLOR_COUNTS: readonly number[] = PALETTE.map((p) => p.length);

const u16 = (v: number): number => v & 0xffff;

/** The model with every nonzero body colour (and hair colour 0's second shade) applied; else the same model. */
export function applyBodyColors(m: ModelData, colors: readonly number[]): ModelData {
  const find: number[] = [], replace: number[] = [];
  for (let i = 0; i < PALETTE.length; i++) {
    const c = colors[i] ?? 0;
    if (c > 0 && c < PALETTE[i]!.length) {
      find.push(u16(BASE[i]!));
      replace.push(u16(PALETTE[i]![c]!));
    }
    const p2 = PALETTE2[i];
    // Colour 0 repaints the second shade too where it differs: the later hair kits carry a magenta placeholder there.
    const shade0 = c === 0 && p2 !== undefined && p2[0] !== BASE2[i] && m.faceColors?.includes(u16(BASE2[i]!));
    if (p2 && (c > 0 || shade0) && c < p2.length) {
      find.push(u16(BASE2[i]!));
      replace.push(u16(p2[c]!));
    }
  }
  return find.length ? recolorModel(m, { recolor: { find, replace } }) : m;
}
