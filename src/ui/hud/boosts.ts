// Boosts Information plugin (RuneLite boosts): an infobox per boosted or drained skill (its icon, the level or the
// boost) and the countdown to the next stat step. RuneLite's panel is not offered, nor its threshold notification.

import type { PlayerHud, Settings, Skill } from '../../shared';
import { SKILL_ICON } from '../draw/ids';

type Options = Settings['plugins']['boosts'];

/** BOOSTABLE_COMBAT_SKILLS and the non-combat boostable skills the sim has (agility). */
const COMBAT: readonly Skill[] = ['attack', 'strength', 'defence', 'ranged', 'magic'];
const NON_COMBAT: readonly Skill[] = ['agility'];

/** Ticks between the engine's stat steps (one level back toward base). */
export const STAT_STEP_TICKS = 100;

export interface BoostBox {
  /** Small text above the value when there is no icon. */
  readonly label: string;
  readonly value: string;
  readonly color: string;
  readonly icon?: number;
}

/** Skills the setting shows. */
export function boostSkills(mode: Options['displayBoosts']): readonly Skill[] {
  return mode === 'none' ? [] : mode === 'combat' ? COMBAT : mode === 'nonCombat' ? NON_COMBAT : [...COMBAT, ...NON_COMBAT];
}

/** BoostIndicator.getTextColor: red below the level, yellow up to the threshold, else green. */
export function boostColor(boosted: number, real: number, threshold: number): string {
  if (boosted < real) return '#ee3333';
  return boosted - real <= threshold ? '#ffff00' : '#00ff00';
}

/** BoostIndicator.getText: the level, or the boost with a plus sign when relative. */
export function boostText(boosted: number, real: number, relative: boolean): string {
  if (!relative) return String(boosted);
  const d = boosted - real;
  return d > 0 ? `+${d}` : String(d);
}

/** The infoboxes for a hud: a box per shown skill whose level is not its base. */
export function boostBoxes(h: PlayerHud, o: Options): BoostBox[] {
  const out: BoostBox[] = [];
  if (!o.on) return out;
  if (o.displayInfoboxes) {
    for (const skill of boostSkills(o.displayBoosts)) {
      const lv = h.skills[skill];
      if (lv.current === lv.base) continue;
      out.push({ label: '', value: boostText(lv.current, lv.base, o.relativeBoost), color: boostColor(lv.current, lv.base, o.boostThreshold), icon: SKILL_ICON[skill] });
    }
  }
  const left = h.nextStatChange;
  if (left !== undefined) {
    const shown = boostSkills(o.displayBoosts);
    const buffed = shown.some((s) => h.skills[s].current > h.skills[s].base);
    const debuffed = shown.some((s) => h.skills[s].current < h.skills[s].base);
    // StatChangeIndicator: the seconds to the step, red under 10 ticks.
    const seconds = String(Math.floor(left * 0.6)).padStart(2, '0');
    const color = left < 10 ? '#ff0000' : '#ffffff';
    if (o.nextBuffChange === 'always' || (o.nextBuffChange === 'boosted' && buffed)) out.push({ label: 'Buff', value: seconds, color });
    if (o.nextDebuffChange === 'always' || (o.nextDebuffChange === 'boosted' && debuffed)) out.push({ label: 'Debuff', value: seconds, color });
  }
  return out;
}
