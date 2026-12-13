// The snapshot's specHits (the Special Attack Counter plugin's feed): a special attack's hits, not a normal attack's.

import { afterAll, describe, expect, it } from 'vitest';
import type { NpcCombat } from '../shared';
import { createCollisionMap } from './collision';
import { createEngine } from './engine';
import { JAD_COMBAT, loadout, pk, scripted, spawnAt } from './enginetest';
import type { CatalogueItem } from './items/catalogue';
import { createItemTables, HAND_INDEX } from './items/table';
import { NO_ASSETS } from './state';

const EYE = 31113;
const SOFT: NpcCombat = { ...JAD_COMBAT, hitpoints: 1e7 };
const SPEC = { t: 0, frameId: 0, kind: 'spec' } as const;
const eye: CatalogueItem = {
  id: EYE, name: 'Eye of Ayak', kind: 'equip', slot: 3, twoHanded: false, bonuses: [0, 0, 0, 30, 0, 1, 5, 5, 10, 0, 0, 0, 0, 2], speed: 3, range: 6, category: 1,
  specCost: 50, reqs: [], weight: 0, members: true, stackable: false, tradeable: true, ammoFamily: 0, ammoTier: 0, potionFamily: 0, aliases: [],
};
afterAll(() => createItemTables());

function specHitsOver(packets: Record<number, Parameters<ReturnType<typeof createEngine>['runTick']>[0]>, ticks: number) {
  const e = createEngine();
  const P = { x: 3010, y: 3010, plane: 0 };
  const enc = scripted({ start: P, npc: spawnAt({ x: 3011, y: 3008, plane: 0 }, 5, SOFT) });
  e.start({
    encounter: enc, options: {}, loadout: loadout({ equipment: { weapon: { id: EYE, qty: 1 } } }), collision: createCollisionMap(3000, 3000, 64, 64),
    items: createItemTables({ cacheId: 1, items: [...HAND_INDEX.items, eye] }), assets: NO_ASSETS, seed: 1,
  });
  const seen: { tick: number; weapon: number; target: string }[] = [];
  for (let i = 0; i < ticks; i++) {
    e.runTick(packets[i] ?? []);
    for (const h of e.snapshot().specHits ?? []) seen.push({ tick: e.world.tick, weapon: h.weapon, target: h.target });
  }
  return seen;
}

describe('snapshot specHits', () => {
  it('lists the hit of a special attack with its weapon, and none for a normal attack', () => {
    const special = specHitsOver({ 0: [SPEC, pk.attack(0)] }, 8);
    expect(special.length).toBeGreaterThanOrEqual(1);
    expect(special.every((h) => h.weapon === EYE && h.target.startsWith('n'))).toBe(true);
    expect(specHitsOver({ 0: [pk.attack(0)] }, 8)).toEqual([]);
  });
});
