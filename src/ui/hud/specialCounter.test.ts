import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../shared';
import { createSpecialCounter, SPECIAL_WEAPONS, specialWeaponOf } from './specialCounter';

const DWH = 13576;
const BGS = 11804;
type Key = `n${number}`;
const live: { key: Key; kind: 'npc'; dead: boolean }[] = [{ key: 'n1', kind: 'npc', dead: false }];
const tickOf = (tick: number, specHits: { target: Key; weapon: number; damage: number }[] = [], actors: typeof live = live) => ({ tick, specHits, actors });

describe('Special Attack Counter', () => {
  it('is off by default with the infobox on, as in RuneLite', () => {
    expect(DEFAULT_SETTINGS.plugins.specialCounter).toEqual({ on: false, infobox: true });
  });

  it('knows the RuneLite weapons and their item ids', () => {
    expect(SPECIAL_WEAPONS).toHaveLength(14);
    expect(specialWeaponOf(28035)?.name).toBe('Dragon Warhammer');
    expect(specialWeaponOf(20370)?.name).toBe('Bandos Godsword');
    expect(specialWeaponOf(4151)).toBeUndefined();
  });

  it('counts a hit weapon once per special attack that deals damage and a damage weapon by its damage', () => {
    const c = createSpecialCounter();
    c.ingest(tickOf(1, [{ target: 'n1', weapon: DWH, damage: 40 }]));
    c.ingest(tickOf(2, [{ target: 'n1', weapon: DWH, damage: 0 }]));
    c.ingest(tickOf(3, [{ target: 'n1', weapon: BGS, damage: 31 }]));
    c.ingest(tickOf(4, [{ target: 'n1', weapon: BGS, damage: 0 }]));
    c.ingest(tickOf(5, [{ target: 'n1', weapon: BGS, damage: 20 }]));
    expect(c.counts().map((x) => [x.weapon.name, x.count])).toEqual([['Dragon Warhammer', 1], ['Bandos Godsword', 51]]);
  });

  it('adds the hits of one tick on one npc into one special attack', () => {
    const c = createSpecialCounter();
    c.ingest(tickOf(1, [{ target: 'n1', weapon: DWH, damage: 10 }, { target: 'n1', weapon: DWH, damage: 12 }]));
    expect(c.counts()[0]?.count).toBe(1);
  });

  it('ignores weapons outside the table', () => {
    const c = createSpecialCounter();
    c.ingest(tickOf(1, [{ target: 'n1', weapon: 4151, damage: 30 }]));
    expect(c.counts()).toEqual([]);
  });

  it('clears when a counted npc dies or leaves, and when the fight restarts', () => {
    const c = createSpecialCounter();
    c.ingest(tickOf(5, [{ target: 'n1', weapon: BGS, damage: 30 }]));
    c.ingest(tickOf(6));
    expect(c.counts()).toHaveLength(1);
    c.ingest(tickOf(7, [], [{ key: 'n1', kind: 'npc', dead: true }]));
    expect(c.counts()).toEqual([]);
    c.ingest(tickOf(8, [{ target: 'n1', weapon: BGS, damage: 30 }]));
    c.ingest(tickOf(9, [], []));
    expect(c.counts()).toEqual([]);
    c.ingest(tickOf(10, [{ target: 'n1', weapon: BGS, damage: 30 }]));
    c.ingest(tickOf(1));
    expect(c.counts()).toEqual([]);
  });
});
