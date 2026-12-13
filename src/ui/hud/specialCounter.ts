// Special Attack Counter plugin (RuneLite specialcounter): one infobox per special attack weapon, counting its
// special attacks on the npc (hits for most weapons, damage for the ones RuneLite's SpecialWeapon table marks so).
// Cleared when a fight restarts or when an npc it counted dies. Drain-percentage infoboxes, spec drops over the
// player and threshold notifications are not offered.

import type { ActorView, SpecHitView, WorldSnapshot } from '../../shared';

export interface SpecialWeaponRow {
  readonly name: string;
  /** Every item id the weapon comes as (the icon is the first). */
  readonly ids: readonly number[];
  /** Counts the damage dealt; otherwise 1 per special attack that dealt damage. */
  readonly damage: boolean;
}

/** SpecialWeapon of RuneLite's client, in its order (item ids from the game's item table). */
export const SPECIAL_WEAPONS: readonly SpecialWeaponRow[] = [
  { name: 'Dragon Warhammer', ids: [13576, 28035], damage: false },
  { name: 'Arclight', ids: [19675], damage: false },
  { name: 'Darklight', ids: [6746], damage: false },
  { name: 'Bandos Godsword', ids: [11804, 20370], damage: true },
  { name: 'Barrelchest Anchor', ids: [10887], damage: true },
  { name: 'Bone Dagger', ids: [8872, 8874, 8876, 8878], damage: true },
  { name: 'Dorgeshuun Crossbow', ids: [8880], damage: true },
  { name: "Dinh's Bulwark", ids: [21015], damage: false },
  { name: 'Accursed Sceptre', ids: [27665, 27679], damage: false },
  { name: 'Tonalztics of Ralos', ids: [28922], damage: true },
  { name: 'Elder Maul', ids: [21003, 27100], damage: false },
  { name: 'Seercull', ids: [6724], damage: true },
  { name: 'Emberlight', ids: [29589], damage: false },
  { name: 'Eye of Ayak', ids: [31113], damage: true },
];

export const specialWeaponOf = (itemId: number): SpecialWeaponRow | undefined => SPECIAL_WEAPONS.find((w) => w.ids.includes(itemId));

/** What an infobox shows: the weapon and its count. */
export interface SpecialCount {
  readonly weapon: SpecialWeaponRow;
  readonly count: number;
}

export interface SpecialCounter {
  /** One tick's snapshot (the hits it carries, the npcs still alive). */
  ingest(snap: Pick<WorldSnapshot, 'tick' | 'specHits'> & { readonly actors: readonly Pick<ActorView, 'key' | 'kind' | 'dead'>[] }): void;
  /** The infoboxes, in the weapon table's order. */
  counts(): SpecialCount[];
}

export function createSpecialCounter(): SpecialCounter {
  const totals = new Map<SpecialWeaponRow, number>();
  const targets = new Set<string>();
  let last = -1;
  const clear = (): void => {
    totals.clear();
    targets.clear();
  };
  return {
    ingest(snap) {
      if (snap.tick < last) clear();
      last = snap.tick;
      // Every hit of one weapon on one npc this tick is one special attack.
      const sums = new Map<string, { weapon: SpecialWeaponRow; target: string; damage: number }>();
      for (const h of snap.specHits ?? ([] as readonly SpecHitView[])) {
        const weapon = specialWeaponOf(h.weapon);
        if (!weapon) continue;
        const key = `${weapon.name}|${h.target}`;
        const cur = sums.get(key) ?? { weapon, target: h.target, damage: 0 };
        cur.damage += h.damage;
        sums.set(key, cur);
      }
      for (const s of sums.values()) {
        totals.set(s.weapon, (totals.get(s.weapon) ?? 0) + (s.weapon.damage ? s.damage : Math.min(s.damage, 1)));
        targets.add(s.target);
      }
      // An npc the counters were taken on dying (or leaving) ends them, as RuneLite removes them on its despawn.
      for (const a of snap.actors) if (a.kind === 'npc' && a.dead && targets.has(a.key)) return clear();
      if (targets.size > 0 && ![...targets].some((t) => snap.actors.some((a) => a.key === t))) clear();
    },
    counts: () => SPECIAL_WEAPONS.flatMap((weapon) => (totals.has(weapon) ? [{ weapon, count: totals.get(weapon)! }] : [])),
  };
}
