import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type PlayerHud } from '../../shared';
import { SKILL_ICON } from '../draw/ids';
import { boostBoxes, boostColor, boostSkills, boostText } from './boosts';

const base = DEFAULT_SETTINGS.plugins.boosts;
const lv = (b: number, c = b) => ({ base: b, current: c });
const hud = (over: Record<string, { base: number; current: number }> = {}, next?: number) =>
  ({ skills: { attack: lv(99), strength: lv(99), defence: lv(99), ranged: lv(99), magic: lv(99), prayer: lv(99), hitpoints: lv(99), agility: lv(70), ...over }, nextStatChange: next }) as unknown as PlayerHud;

describe('Boosts Information', () => {
  it('is on by default for the combat skills with infoboxes, as in RuneLite', () => {
    expect(base).toEqual({ on: true, displayBoosts: 'combat', relativeBoost: false, displayInfoboxes: true, nextBuffChange: 'boosted', nextDebuffChange: 'never', boostThreshold: 0 });
    expect(boostSkills('combat')).toEqual(['attack', 'strength', 'defence', 'ranged', 'magic']);
    expect(boostSkills('none')).toEqual([]);
  });

  it('shows a box with the skill icon only for a skill off its base level', () => {
    expect(boostBoxes(hud(), base)).toEqual([]);
    const b = boostBoxes(hud({ ranged: lv(99, 112), defence: lv(99, 90), hitpoints: lv(99, 150) }), base);
    expect(b).toEqual([
      { label: '', value: '90', color: '#ee3333', icon: SKILL_ICON.defence },
      { label: '', value: '112', color: '#00ff00', icon: SKILL_ICON.ranged },
    ]);
  });

  it('colours by the threshold and writes relative boosts with a sign', () => {
    expect(boostColor(103, 99, 4)).toBe('#ffff00');
    expect(boostColor(104, 99, 4)).toBe('#00ff00');
    expect(boostColor(98, 99, 4)).toBe('#ee3333');
    expect(boostText(112, 99, true)).toBe('+13');
    expect(boostText(90, 99, true)).toBe('-9');
    expect(boostText(90, 99, false)).toBe('90');
  });

  it('follows the display options', () => {
    const h = hud({ agility: lv(70, 75), attack: lv(99, 110) });
    expect(boostBoxes(h, { ...base, displayBoosts: 'nonCombat' }).map((x) => x.value)).toEqual(['75']);
    expect(boostBoxes(h, { ...base, displayBoosts: 'both' }).map((x) => x.value)).toEqual(['110', '75']);
    expect(boostBoxes(h, { ...base, displayInfoboxes: false })).toEqual([]);
    expect(boostBoxes(h, { ...base, on: false })).toEqual([]);
  });

  it('adds the next buff change in seconds when a boosted skill is up, red under 10 ticks', () => {
    const h = hud({ attack: lv(99, 110) }, 50);
    expect(boostBoxes(h, base).at(-1)).toEqual({ label: 'Buff', value: '30', color: '#ffffff' });
    expect(boostBoxes(hud({ attack: lv(99, 110) }, 9), base).at(-1)).toMatchObject({ value: '05', color: '#ff6464' });
    expect(boostBoxes(hud({}, 50), base)).toEqual([]);
    expect(boostBoxes(hud({ attack: lv(99, 90) }, 50), { ...base, nextDebuffChange: 'boosted' }).at(-1)).toMatchObject({ label: 'Debuff' });
    expect(boostBoxes(h, { ...base, nextBuffChange: 'never' }).some((x) => x.label === 'Buff')).toBe(false);
  });
});
