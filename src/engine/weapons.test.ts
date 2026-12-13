// Weapon passives, specs, ammo rules and seqs (items/weapons.ts, weaponhits.ts; wiki pages cited there).

import { afterAll, describe, expect, it } from 'vitest';
import type { CombatEvent, Loadout, NpcCombat, Rng } from '../shared';
import { createCollisionMap } from './collision';
import { createEngine } from './engine';
import { JAD_COMBAT, loadout, pk, scripted, spawnAt } from './enginetest';
import type { CatalogueItem } from './items/catalogue';
import { ammoMismatch, attackSeqFor, createItemTables, HAND_INDEX, shotFor, weaponBasOf, weaponExtra } from './items/table';
import { NO_ASSETS, wornBonuses, type PlayerInternal } from './state';
import { obligatorMax, obligatorRolls, specMax, weaponHits } from './weaponhits';

const P = { x: 3010, y: 3010, plane: 0 };
const T = (x: number, y: number) => ({ x, y, plane: 0 });
const one = (id: number) => ({ id, qty: 1 });
const SOFT: NpcCombat = { ...JAD_COMBAT, hitpoints: 1e7, defenceBonus: { stab: -64, slash: -64, crush: -64, magic: -64, ranged: -64 } };

// Cache 2746 rows (obj params, read 2026-10-30) for weapons the offline index does not carry.
const row = (id: number, name: string, slot: number, op94: number, speed: number, range: number, b: number[], o: Partial<CatalogueItem> = {}): CatalogueItem => ({
  id, name, kind: 'equip', slot, twoHanded: false, bonuses: b, speed, range, category: op94, specCost: 0, reqs: [], weight: 0, members: true,
  stackable: false, tradeable: true, ammoFamily: 0, ammoTier: 0, potionFamily: 0, aliases: [], ...o,
});
const EXTRA: CatalogueItem[] = [
  row(27690, 'Voidwaker', 3, 21, 4, 1, [70, 80, -2, 5, 0, 0, 1, 0, 2, 0, 80, 0, 0, 0], { specCost: 50 }),
  row(28997, 'Dual macuahuitl', 3, 39, 4, 1, [115, -4, 121, -4, 0, 0, 0, 0, 0, 0, 81, 0, 0, 0], { twoHanded: true, specCost: 25 }),
  row(29000, 'Eclipse atlatl', 3, 64, 4, 6, [0, 0, 0, 0, 87, 0, 0, 0, 0, 0, 40, 0, 0, 0], { twoHanded: true, specCost: 50, ammoFamily: -8, ammoTier: 75 }),
  row(28991, 'Atlatl dart', 13, 1915, 0, 0, [], { stackable: true, ammoFamily: -8, ammoTier: 75 }),
  row(34684, 'Ascension bolts', 13, 2542, 0, 0, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 53, 0, 0], { stackable: true, ammoFamily: 5, ammoTier: 80 }),
  row(21905, 'Dragon bolts', 13, 63, 0, 0, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 122, 0, 0], { stackable: true, ammoFamily: 5, ammoTier: 64 }),
  row(11804, 'Bandos godsword', 3, 61, 6, 1, [0, 132, 80, 0, 0, 0, 0, 0, 0, 0, 132, 0, 0, 8], { twoHanded: true, specCost: 50 }),
  row(11959, 'Black chinchompa', 3, 572, 4, 9, [0, 0, 0, 0, 80, 0, 0, 0, 0, 0, 0, 30, 0, 0], { stackable: true }),
  row(26219, "Osmumten's fang", 3, 25, 5, 1, [105, 75, 0, 0, 0, 0, 0, 0, 0, 0, 103, 0, 0, 0], { specCost: 25 }),
  row(11230, 'Dragon dart', 3, 24, 3, 3, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 35, 0, 0], { stackable: true }),
];
const tables = () => createItemTables({ cacheId: 1, items: [...HAND_INDEX.items, ...EXTRA] });
afterAll(() => createItemTables());

function start(l: Loadout, npc = spawnAt(T(3011, 3008), 5, SOFT), seed = 1) {
  const e = createEngine();
  e.start({ encounter: scripted({ start: P, npc }), options: {}, loadout: l, collision: createCollisionMap(3000, 3000, 64, 64), items: tables(), assets: NO_ASSETS, seed });
  return e;
}

/** Player hit splats on npcs per tick, plus the attacks' max hits. */
function fight(e: ReturnType<typeof start>, ticks: number, packets = [pk.attack(0)]) {
  const hits = new Map<number, number[]>();
  const maxes: number[] = [];
  const seqs: number[] = [];
  let first = true;
  for (let i = 0; i < ticks; i++) {
    const r = e.runTick(first ? packets : []);
    first = false;
    for (const ev of r.events as CombatEvent[]) {
      if (ev.kind === 'hit' && ev.target.kind === 'npc' && ev.source.kind === 'player') hits.set(ev.tick, [...(hits.get(ev.tick) ?? []), ev.damage]);
      if (ev.kind === 'attack' && ev.source.kind === 'player') {
        maxes.push(ev.maxHit);
        const me = e.snapshot().actors.find((a) => a.kind === 'player');
        if (me?.actionSeq) seqs.push(me.actionSeq.seqId);
      }
    }
  }
  return { hits, maxes, seqs };
}

/** Queued ints / floats, then 0 (int) and 0 (next). */
function seqRng(ints: number[]): Rng {
  return { int: () => ints.shift() ?? 0, next: () => 0, state: () => 0 };
}

describe('Tonalztics of Ralos (wiki: two hits, each 0-75% of the max; Division)', () => {
  it('throws twice per attack, each up to 75% of the max, with its recorded seq and projectile', () => {
    const { hits, maxes, seqs } = fight(start(loadout({ equipment: { weapon: one(28922) } })), 300);
    const groups = [...hits.values()];
    expect(groups.length).toBeGreaterThan(20);
    // Old code: one splat per throw, punching (seq 422).
    expect(groups.every((g) => g.length === 2)).toBe(true);
    const cap = Math.floor(maxes[0]! * 0.75);
    expect(Math.max(...groups.flat())).toBeLessThanOrEqual(cap);
    expect(seqs.every((s) => s === 10914)).toBe(true);
    expect(shotFor(weaponExtra(28922), undefined)?.projectile).toBe(2727);
  });

  it('Division drains Defence by 1/8 of the Magic level per damaging hit', () => {
    const r = weaponHits({
      rng: seqRng([5, 3, 5, 3]), att: 100, def: 0, max: 40, baseMax: 40, style: { name: 'Accurate', style: 'ranged', stance: 'accurate', speedDelta: 0, rangeDelta: 0 },
      extra: weaponExtra(28922), spec: weaponExtra(28922).spec, target: { size: 1, combat: { ...SOFT, magic: 200 } },
    })!;
    expect(r.splats.map((s) => s.drainDefenceFlat)).toEqual([25, 25]);
  });
});

describe('Obligator (wiki: thrust picks the best of 2-4 damage rolls, +20% / +40% on size 2 / 3+)', () => {
  it('rolls 2, +1 per stab / slash defence above crush, and scales the max by size', () => {
    expect(obligatorRolls({ ...SOFT, defenceBonus: { stab: 10, slash: 10, crush: 10, magic: 0, ranged: 0 } })).toBe(2);
    expect(obligatorRolls({ ...SOFT, defenceBonus: { stab: 50, slash: 60, crush: 10, magic: 0, ranged: 0 } })).toBe(4);
    expect([1, 2, 3, 5].map((s) => obligatorMax(50, s))).toEqual([50, 60, 70, 70]);
  });

  it('thrust hits a size-5 target above the plain max, higher on average than one roll; smash attacks every 3 ticks', () => {
    tables();
    const e = start(loadout({ equipment: { weapon: one(34715) } }));
    const { hits, maxes, seqs } = fight(e, 400);
    const all = [...hits.values()].flat();
    expect(Math.max(...all)).toBeGreaterThan(maxes[0]!);
    expect(Math.max(...all)).toBeLessThanOrEqual(obligatorMax(maxes[0]!, 5));
    // Best of 2+ rolls: mean above 1.4 x max / 2.
    expect(all.reduce((a, b) => a + b, 0) / all.length).toBeGreaterThan((obligatorMax(maxes[0]!, 5) / 2) * 1.2);
    expect(seqs[0]).toBe(15123);
    const s = start(loadout({ equipment: { weapon: one(34715) } }));
    const smash = fight(s, 61, [pk.style(2), pk.attack(0)]);
    expect(smash.maxes.length).toBeGreaterThanOrEqual(19);
    expect(smash.seqs[0]).toBe(15122);
  });
});

describe('Ascension crossbows (wiki: ascension bolts only, alternate hands)', () => {
  it('refuse other bolts and fire ascension bolts, alternating the left and right seqs', () => {
    tables();
    expect(ammoMismatch(weaponExtra(34681), 21905)).not.toBeNull();
    expect(ammoMismatch(weaponExtra(34681), 34684)).toBeNull();
    const bad = fight(start(loadout({ equipment: { weapon: one(34681), ammo: { id: 21905, qty: 500 } } })), 30);
    expect(bad.maxes.length).toBe(0);
    const ok = fight(start(loadout({ equipment: { weapon: one(34681), ammo: { id: 34684, qty: 500 } } })), 30);
    expect(ok.maxes.length).toBeGreaterThanOrEqual(8);
    expect(ok.seqs.slice(0, 4)).toEqual([15116, 15114, 15116, 15114]);
    expect(shotFor(weaponExtra(34681), 34684)?.projectile).toBe(4437);
  });
});

describe('Dual macuahuitl (wiki: max split in two, the second only after the first hits)', () => {
  it('lands two splats a tick apart, the second at most the remainder', () => {
    const { hits, maxes } = fight(start(loadout({ equipment: { weapon: one(28997) } })), 200);
    const ticks = [...hits.keys()].sort((a, b) => a - b);
    expect(ticks.length).toBeGreaterThan(40);
    const max = maxes[0]!;
    const firsts = ticks.filter((t) => hits.has(t + 1)).map((t) => hits.get(t)![0]!);
    const seconds = ticks.filter((t) => hits.has(t - 1)).map((t) => hits.get(t)![0]!);
    expect(Math.max(...firsts)).toBeLessThanOrEqual(Math.floor(max / 2));
    expect(Math.max(...seconds)).toBeLessThanOrEqual(max - Math.floor(max / 2));
  });
});

describe("Osmumten's fang (wiki: 15%..85% of max, Eviscerate to 100%)", () => {
  it('rolls between 15% and 85% of the max', () => {
    const { hits, maxes } = fight(start(loadout({ equipment: { weapon: one(26219) } })), 400);
    const all = [...hits.values()].flat();
    expect(Math.min(...all)).toBeGreaterThanOrEqual(Math.floor(maxes[0]! * 0.15));
    expect(Math.max(...all)).toBeLessThanOrEqual(Math.floor(maxes[0]! * 0.85));
  });
});

describe('Voidwaker Disrupt (wiki: always hits for 50-150% of the melee max, magic damage)', () => {
  it('hits within the range on a target it could never hit', () => {
    const HARD: NpcCombat = { ...SOFT, defence: 5000, defenceBonus: { stab: 5000, slash: 5000, crush: 5000, magic: 5000, ranged: 5000 } };
    const r = weaponHits({
      rng: seqRng([7]), att: 10, def: 1e9, max: 40, baseMax: 40, style: { name: 'Slash', style: 'melee', meleeType: 'slash', stance: 'aggressive', speedDelta: 0, rangeDelta: 0 },
      extra: weaponExtra(27690), spec: weaponExtra(27690).spec, target: { size: 1, combat: HARD },
    })!;
    expect(r.hit).toBe(true);
    expect(r.splats[0]!.damage).toBe(27);
    expect(weaponExtra(27690).spec?.hitStyle).toBe('magic');
  });
});

describe('godsword specs and Warstrike', () => {
  it('floors x1.1 before the godsword multiplier; Warstrike drains by damage', () => {
    tables();
    expect(specMax(50, weaponExtra(11804).spec, 0)).toBe(Math.floor(Math.floor(50 * 1.1) * 1));
    expect(specMax(60, { name: 'x', accuracy: 2, damage: 1.25, godsword: true }, 0)).toBe(82);
    expect(specMax(40, weaponExtra(13263).spec, 40)).toBe(48);
    expect(weaponExtra(11804).spec?.drainByDamage).toBe(true);
  });
});

describe('Eclipse atlatl and Dizana\'s quiver', () => {
  it('the atlatl fires atlatl darts with a max from Strength and the melee strength bonus', () => {
    tables();
    const l = loadout({ equipment: { weapon: one(29000), ammo: { id: 28991, qty: 500 } } });
    const strong = fight(start({ ...l, stats: { ...l.stats, strength: 99, ranged: 1 } }), 20);
    const weak = fight(start({ ...l, stats: { ...l.stats, strength: 1, ranged: 99 } }), 20);
    expect(strong.maxes.length).toBeGreaterThan(0);
    expect(strong.maxes[0]!).toBeGreaterThan(weak.maxes[0]!);
    expect(strong.seqs[0]).toBe(11057);
  });

  it('a charged quiver adds +10 ranged attack and +1 ranged strength to arrows a bow fires', () => {
    tables();
    const p = (cape: number | undefined) =>
      ({ equipment: { weapon: one(20997), ammo: { id: 11212, qty: 100 }, ...(cape ? { cape: one(cape) } : {}) } }) as unknown as PlayerInternal;
    const a = wornBonuses(p(undefined), tables());
    const b = wornBonuses(p(28951), tables());
    expect(b.attack.ranged - a.attack.ranged).toBe(18 + 10);
    expect(b.rangedStrength - a.rangedStrength).toBe(3 + 1);
  });
});

describe('every weapon gets an attack seq, a shot when ranged and per-style seqs', () => {
  it('no catalogue weapon of a known interface punches', () => {
    const t = tables();
    for (const id of t.ids()) {
      const c = t.combat(id);
      if (c?.slot !== 'weapon' || !c.weapon || c.weapon.category === 'unarmed') continue;
      expect([id, attackSeqFor(weaponExtra(id), 0)]).not.toEqual([id, 422]);
    }
    expect(weaponExtra(11959).area).toBe(true);
    expect(shotFor(weaponExtra(11959), undefined)?.projectile).toBe(1272);
  });
  // A recording's defend seq comes on the ticks the player is hit; read as a style's attack it made the elder maul
  // swing its block on Block style.
  it('no style attacks with its own defend seq', () => {
    const t = tables();
    for (const id of t.ids()) {
      const c = t.combat(id);
      if (c?.slot !== 'weapon' || !c.weapon) continue;
      const x = weaponExtra(id);
      for (let i = 0; i < c.weapon.styles.length; i++) expect([id, i, attackSeqFor(x, i)]).not.toEqual([id, i, x.blockSeq]);
    }
  });
  it('elder maul: 7516 on Pound, Pummel and Block, 7517 only to defend (rec)', () => {
    tables();
    expect([0, 1, 2].map((i) => attackSeqFor(weaponExtra(21003), i))).toEqual([7516, 7516, 7516]);
    expect(weaponExtra(21003).blockSeq).toBe(7517);
  });
  it('defends as recorded: godswords 7056, blunt 403, orb staves 420', () => {
    createItemTables({ cacheId: 1, items: [...HAND_INDEX.items, ...EXTRA, row(1387, 'Staff of fire', 3, 1, 5, 1, [0, 0, 0, 0, 0, 10, 0, 0, 0, 0, 0, 0, 0, 0])] });
    expect(weaponExtra(11804).blockSeq).toBe(7056);
    expect(weaponExtra(11806).blockSeq).toBe(7056);
    expect(weaponExtra(13576).blockSeq).toBe(403);
    expect(weaponExtra(1387).blockSeq).toBe(420);
    expect(weaponExtra(4151).blockSeq).toBe(1659);
  });
});

describe('movement sets (BAS) as the recordings\' appearance lines send them', () => {
  const set = (id: number) => {
    const b = weaponExtra(id).bas;
    return [b.ready, b.turn, b.walk, b.walkBack, b.walkLeft, b.walkRight, b.run];
  };
  it("Tumeken's shadow: toa_sot_ready and the zamorakian spear moves", () => {
    tables();
    expect(set(27275)).toEqual([9494, 1702, 1703, 1704, 1706, 1705, 1707]);
  });
  it('scythe, godswords, the ds ready swords, chinchompas', () => {
    tables();
    expect(set(22325)).toEqual([8057, 823, 819, 820, 821, 822, 824]);
    // BGS by its 2h interface row, SGS by its hand row.
    expect(set(11804)).toEqual([7053, 7044, 7052, 7052, 7048, 7047, 7043]);
    expect(set(11806)).toEqual([7053, 7044, 7052, 7052, 7048, 7047, 7043]);
    expect(set(26219)[0]).toBe(809);
    expect(set(23995)[0]).toBe(809);
    expect(set(11959)).toEqual([3175, 3177, 3177, 3177, 3177, 3177, 3178]);
    expect(set(4151)).toEqual([808, 823, 1660, 1660, 1660, 1660, 1661]);
    expect(set(12899)).toEqual([813, 1209, 1205, 1206, 1207, 1208, 1210]);
    expect(set(20997)).toEqual([808, 823, 819, 820, 821, 822, 824]);
  });
  it('with no item index (the stage embed), by the cache name and combat interface', () => {
    createItemTables();
    const b = (id: number, name: string, op94: number) => Object.values(weaponBasOf(id, name, op94));
    expect(b(11804, 'Bandos godsword', 61)).toEqual([7053, 7044, 7052, 7052, 7048, 7047, 7043]);
    expect(b(4153, 'Granite maul', 0)[0]).toBe(1662);
    expect(b(26219, "Osmumten's fang", 25)[0]).toBe(809);
    expect(b(27275, "Tumeken's shadow", 1)[0]).toBe(9494);
  });
});
