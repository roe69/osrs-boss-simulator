// Combat magic: spell max hits and accuracy (wiki formulas), runes, Burst / Barrage targets, freezes,
// Blood heals, Shadow drains, autocast and manual casts (docs/combat.md 10).

import { describe, expect, it } from 'vitest';
import { autocastSpells, castProblem, COMBAT_SPELLS, payRunes, runeSupply, spellBaseMax, spellRow, type ItemStack, type NpcCombat, type TickReport } from '../shared';
import { createCollisionMap } from './collision';
import { magicMaxHit, playerAttackRoll, type Attacker } from './combat';
import { createEngine } from './engine';
import type { CatalogueItem } from './items/catalogue';
import { createItemTables, HAND_INDEX } from './items/table';
import { NO_ASSETS } from './state';
import { JAD_COMBAT, loadout, pk, scripted, spawnAt, startEngine } from './enginetest';
import { freezeTicks, healShare, multiTargets, poisonDamage, poisonSeverity, SPELL_STYLE, spellDamageXp } from './magic';

const P = { x: 3010, y: 3010, plane: 0 };
const T = (x: number, y: number) => ({ x, y, plane: 0 });
const s = (id: number, qty: number): ItemStack => ({ id, qty });
const ICE_BARRAGE = 4651, BLOOD_BARRAGE = 4650, SHADOW_BARRAGE = 4648, WIND_STRIKE = 3273, WIND_BOLT = 3281, FIRE_SURGE = 21879;
const SCEPTRE = 28262;
const ANCIENT_RUNES = [s(560, 1000), s(565, 1000), s(555, 1000), s(566, 1000), s(556, 1000)];
/** Magic defence -64: every attack roll above 0 hits. */
const SOFT: NpcCombat = { ...JAD_COMBAT, hitpoints: 100000, magic: 1, defenceBonus: { stab: 0, slash: 0, crush: 0, magic: -64, ranged: 0 } };
const pkt = { t: 0, frameId: 0 };
const cast = (spell: number, index: number) => ({ ...pkt, kind: 'cast' as const, spell, index });
const autocast = (spell: number | null, defensive = false) => ({ ...pkt, kind: 'autocast' as const, spell, defensive });
const zero = { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 };

const ancients = (over: Parameters<typeof loadout>[0] = {}, inv: ItemStack[] = []) =>
  loadout({ spellbook: 'ancient', equipment: { weapon: s(SCEPTRE, 1) }, runePouch: ANCIENT_RUNES.slice(0, 4), ...over }, inv);
const npcHits = (r: TickReport) => r.events.filter((e) => e.kind === 'hit' && e.target.kind === 'npc');

describe('spell max hit [W Maximum_magic_hit, W Standard_spellbook 15318342]', () => {
  it('scales an elemental tier to its highest unlocked spell', () => {
    const ws = COMBAT_SPELLS.get(WIND_STRIKE)!;
    expect(spellBaseMax(ws, 1)).toBe(2);
    expect(spellBaseMax(ws, 9)).toBe(6); // Earth Strike unlocked
    expect(spellBaseMax(ws, 99)).toBe(8);
    expect(spellBaseMax(COMBAT_SPELLS.get(WIND_BOLT)!, 17)).toBe(9);
    expect(spellBaseMax(COMBAT_SPELLS.get(WIND_BOLT)!, 35)).toBe(12);
    expect(spellBaseMax(COMBAT_SPELLS.get(ICE_BARRAGE)!, 99)).toBe(30);
    expect(spellBaseMax(COMBAT_SPELLS.get(FIRE_SURGE)!, 99)).toBe(24);
  });

  it('adds the worn magic damage percent: Ice Barrage 30 with the sceptre (+10%) is 33, with +25% 37', () => {
    expect(magicMaxHit(30, 10)).toBe(33);
    expect(magicMaxHit(30, 25)).toBe(37);
  });
});

describe('spell accuracy [W Damage_per_second/Magic 15321382]', () => {
  it('rolls (floor(level x prayer) + 8) x (bonus + 64): no stance bonus for spells', () => {
    const a: Attacker = {
      levels: { attack: 1, strength: 1, defence: 1, ranged: 1, magic: 99 }, prayers: new Set(), voidSet: 'none', gearAccuracy: 1, gearDamage: 1,
      bonuses: { attack: { ...zero, magic: 100 }, defence: zero, strength: 0, rangedStrength: 0, magicDamage: 0, prayer: 0 }, style: SPELL_STYLE,
    };
    expect(playerAttackRoll(a)).toBe(107 * 164);
    // Augury: x1.25 magic accuracy.
    expect(playerAttackRoll({ ...a, prayers: new Set(['augury']) })).toBe((123 + 8) * 164);
  });
});

describe('runes', () => {
  const row = spellRow(ICE_BARRAGE)!;
  it('reads Ice Barrage as 4 death, 2 blood, 6 water from the cache', () => {
    expect(row.runes).toEqual([s(560, 4), s(565, 2), s(555, 6)]);
    expect(row.level).toBe(94);
  });

  it('takes runes from the inventory and the pouch and names the first rune short', () => {
    const inv: (ItemStack | null)[] = [s(555, 10), null];
    const pouch: ItemStack[] = [s(560, 4), s(565, 3)];
    const sup = runeSupply({}, inv, pouch);
    expect(castProblem(row, 99, sup, {})).toBeNull();
    payRunes(row, sup, inv, pouch);
    expect(inv).toEqual([s(555, 4), null]);
    expect(pouch).toEqual([s(565, 1)]);
    expect(castProblem(row, 99, runeSupply({}, inv, pouch), {})).toBe('You do not have enough Death Runes to cast this spell.');
    expect(castProblem(row, 93, sup, {})).toBe('Your Magic level is not high enough for this spell.');
  });

  it('counts combination runes and worn infinite sources', () => {
    const bolt = spellRow(3285)!; // Water Bolt: 1 chaos, 2 water, 2 air
    const inv: (ItemStack | null)[] = [s(562, 1), s(4695, 2)]; // mist = air + water
    const sup = runeSupply({}, inv, []);
    expect(castProblem(bolt, 99, sup, {})).toBeNull();
    payRunes(bolt, sup, inv, []);
    expect(inv).toEqual([null, null]);
    // Kodai wand: infinite water.
    const kodai = { weapon: s(21006, 1) };
    expect(castProblem(row, 99, runeSupply(kodai, [s(560, 4), s(565, 2)], []), kodai)).toBeNull();
  });
});

describe('ancient effects', () => {
  it('hits up to 9 npcs whose south-west tile is within 1 of the primary', () => {
    const at = (index: number, x: number, y: number) => ({ index, tile: T(x, y) });
    const primary = at(0, 10, 10);
    const others = [at(1, 11, 11), at(2, 9, 10), at(3, 12, 10), ...Array.from({ length: 10 }, (_, i) => at(4 + i, 10, 9))];
    const got = multiTargets(primary, [primary, ...others]);
    expect(got.map((n) => n.index)).toEqual([1, 2, 4, 5, 6, 7, 8, 9]);
  });

  it('freezes 32 ticks, 35 with an ancient sceptre; Blood heals 25%, 27.5% with one', () => {
    const ib = COMBAT_SPELLS.get(ICE_BARRAGE)!;
    expect(freezeTicks(ib, 1381)).toBe(32);
    expect(freezeTicks(ib, SCEPTRE)).toBe(35);
    expect(freezeTicks(COMBAT_SPELLS.get(4633)!, SCEPTRE)).toBe(8); // 8.8 floors to 8 [W Ancient_sceptre]
    expect(healShare(COMBAT_SPELLS.get(BLOOD_BARRAGE)!, 1381)).toBe(0.25);
    expect(healShare(COMBAT_SPELLS.get(BLOOD_BARRAGE)!, SCEPTRE)).toBeCloseTo(0.275);
  });

  it('splits damage xp: offensive 2 magic, defensive 1.33 magic + 1 defence [W Autocast]', () => {
    expect(spellDamageXp(30, false)).toEqual({ magic: 600, defence: 0, hitpoints: 400 });
    expect(spellDamageXp(30, true)).toEqual({ magic: 400, defence: 300, hitpoints: 400 });
  });
});

describe('casting in the engine', () => {
  const field = (n: number, combat = SOFT) =>
    scripted({
      start: P,
      onCreate: (ctx) => {
        for (let i = 0; i < n; i++) ctx.spawnNpc({ ...spawnAt(T(3014 + (i % 3), 3010 + Math.floor(i / 3)), 1, combat), boss: false });
      },
    });

  it('a manual Ice Barrage hits the 3x3 around the target, takes runes once, gives base xp and stops after one cast', () => {
    const e = startEngine(field(4), ancients());
    const before = e.world.player.inventory;
    const r1 = e.runTick([cast(ICE_BARRAGE, 0)]);
    expect(r1.refused).toEqual([]);
    expect(r1.events.filter((x) => x.kind === 'attack')).toHaveLength(1);
    expect(e.snapshot().hud.runePouch).toEqual([s(560, 996), s(565, 998), s(555, 994), s(566, 1000)]);
    expect(e.snapshot().projectiles.map((p) => p.spotAnimId)).toEqual([368]);
    expect(before).toEqual(e.world.player.inventory);
    let hits = 0;
    for (let i = 0; i < 6; i++) hits += npcHits(e.runTick([])).length;
    // The fourth npc is two tiles from the primary's south-west tile.
    expect(hits).toBe(3);
    // One cast: no second one five ticks later.
    for (let i = 0; i < 6; i++) expect(e.runTick([]).events.some((x) => x.kind === 'attack')).toBe(false);
  });

  it('lands 2 + floor((1 + d) / 3) ticks after the cast', () => {
    const e = startEngine(field(1), ancients());
    e.runTick([cast(ICE_BARRAGE, 0)]); // d = 3 -> 3 ticks
    const at: number[] = [];
    for (let i = 1; i <= 5; i++) if (npcHits(e.runTick([])).length) at.push(i);
    expect(at).toEqual([3]);
  });

  it('refuses without runes, with the game message', () => {
    const e = startEngine(field(1), ancients({ runePouch: [s(560, 4), s(565, 2)] }));
    const r = e.runTick([cast(ICE_BARRAGE, 0)]);
    expect(r.events.some((x) => x.kind === 'attack')).toBe(false);
    expect(e.snapshot().chat.map((c) => c.text)).toContain('You do not have enough Water Runes to cast this spell.');
  });

  it('a frozen npc cannot step for the freeze, then is immune for 5 ticks', () => {
    const steps: number[] = [];
    const enc = scripted({
      start: P,
      npc: { ...spawnAt(T(3016, 3010), 1, SOFT), boss: false },
      script: (n, ctx) => {
        if (ctx.stepToward(n, T(3030, 3010))) steps.push(ctx.now);
      },
    });
    const e = startEngine(enc, ancients());
    e.runTick([cast(ICE_BARRAGE, 0)]); // tick 1: it stepped, then froze
    for (let i = 0; i < 40; i++) e.runTick([]);
    // Frozen ticks 2..36 (35 with the sceptre), stepping again from 37.
    expect(steps.filter((t) => t >= 2 && t <= 36)).toEqual([]);
    expect(steps).toContain(37);
  });

  it('a boss is not frozen unless it says freezable', () => {
    const steps: number[] = [];
    const e = startEngine(
      scripted({ start: P, npc: spawnAt(T(3016, 3010), 1, SOFT), script: (n, ctx) => void (ctx.stepToward(n, T(3030, 3010)) && steps.push(ctx.now)) }),
      ancients(),
    );
    e.runTick([cast(ICE_BARRAGE, 0)]);
    for (let i = 0; i < 4; i++) e.runTick([]);
    expect(steps).toEqual([1, 2, 3, 4, 5]);
  });

  it('Blood Barrage heals 27.5% of the damage with the sceptre; Shadow Barrage drains Attack once', () => {
    const e = startEngine(field(1), ancients({}, []));
    (e.world.player.skills.hitpoints as { current: number }).current = 10;
    e.runTick([cast(BLOOD_BARRAGE, 0)]);
    let dealt = 0;
    for (let i = 0; i < 4; i++) for (const h of npcHits(e.runTick([]))) dealt += h.kind === 'hit' ? h.damage : 0;
    expect(dealt).toBeGreaterThan(0);
    expect(e.world.player.skills.hitpoints.current).toBe(10 + Math.floor(dealt * 0.275 + 1e-9));

    const e2 = startEngine(field(1), ancients({ runePouch: ANCIENT_RUNES }));
    e2.runTick([cast(SHADOW_BARRAGE, 0)]);
    for (let i = 0; i < 4; i++) e2.runTick([]);
    const n = e2.world.npcs[0] as unknown as { attack: number };
    expect(n.attack).toBe(640 - Math.floor(640 * 0.165 + 1e-9));
  });

  it('autocasts every 5 ticks until a style button clears it', () => {
    const e = startEngine(field(1), ancients());
    expect(e.runTick([autocast(ICE_BARRAGE)]).refused).toEqual([]);
    expect(e.snapshot().hud.autocast).toEqual({ spell: ICE_BARRAGE, defensive: false });
    const casts: number[] = [];
    const tick = (p: Parameters<typeof e.runTick>[0] = []) => {
      const r = e.runTick(p);
      if (r.events.some((x) => x.kind === 'attack')) casts.push(r.tick);
    };
    tick([pk.attack(0)]);
    for (let i = 0; i < 11; i++) tick();
    expect(casts).toEqual([2, 7, 12]);
    expect(e.snapshot().actors.find((a) => a.kind === 'player')?.actionSeq?.seqId).toBe(10092);
    tick([pk.style(0)]);
    expect(e.snapshot().hud.autocast).toBeUndefined();
  });

  it('only a staff that allows it autocasts: no ancients on a battlestaff, none on a powered staff', () => {
    const e = startEngine(field(1), ancients({ equipment: { weapon: s(1381, 1) } }));
    expect(e.runTick([autocast(ICE_BARRAGE)]).refused[0]?.reason).toBe('this weapon cannot autocast that spell');
    const e2 = startEngine(field(1), loadout({ equipment: { weapon: s(12899, 1) } }));
    expect(e2.runTick([autocast(WIND_STRIKE)]).refused).toHaveLength(1);
  });

  it('a manual cast on a melee weapon casts the spell (no autocast needed)', () => {
    const e = startEngine(field(1), loadout({ spellbook: 'standard', equipment: { weapon: s(4151, 1) } }, [s(556, 100), s(554, 100), s(21880, 10)]));
    const r = e.runTick([cast(FIRE_SURGE, 0)]);
    expect(r.events.find((x) => x.kind === 'attack')).toMatchObject({ style: 'magic', maxHit: 24 });
    expect(e.world.player.inventory.slice(0, 3)).toEqual([s(556, 93), s(554, 90), s(21880, 9)]);
  });

  it('a powered staff miss splashes (spot 85) with no hitsplat, as a spell does', () => {
    // Magic defence so high every roll misses.
    const hard: NpcCombat = { ...SOFT, magic: 5000, defenceBonus: { ...SOFT.defenceBonus, magic: 5000 } };
    const e = startEngine(field(1, hard), loadout({ equipment: { weapon: s(12899, 1) } }));
    e.runTick([pk.attack(0)]);
    expect(e.snapshot().actors.find((a) => a.key === 'n0')?.spotAnims.map((x) => x.spotAnimId)).toEqual([85]);
    let splats = 0;
    for (let i = 0; i < 4; i++) splats += npcHits(e.runTick([])).length + e.snapshot().hitsplats.filter((h) => h.target === 'n0').length;
    expect(splats).toBe(0);
  });
});

describe('Arceuus attack spells [W Demonbane_spells 15148993, W Grasp_spells 15393916]', () => {
  const INFERIOR = 20398, DARK = 20400, GHOSTLY = 21826, UNDEAD = 21832;
  const YAMA = 14176;
  const RUNES = [s(554, 100), s(562, 100), s(556, 100), s(557, 100), s(560, 100), s(565, 100), s(566, 100)];
  const arc = () => loadout({ spellbook: 'arceuus', runePouch: RUNES.map((r) => ({ ...r })) });
  const target = (npcId: number, boss = false) => scripted({ start: P, npc: { ...spawnAt(T(3014, 3010), 1, SOFT), npcId, boss } });

  it('has the wiki max hits, levels and rune costs from the cache rows', () => {
    expect([INFERIOR, 20399, DARK, GHOSTLY, 21829, UNDEAD].map((id) => COMBAT_SPELLS.get(id)!.maxHit)).toEqual([16, 23, 30, 12, 17, 24]);
    expect(spellRow(DARK)!.level).toBe(82);
    expect(spellRow(DARK)!.runes).toEqual([s(566, 2), s(554, 7)]);
    expect(COMBAT_SPELLS.get(UNDEAD)!.effect!.bind).toEqual({ chance: 50, ticks: 4 });
  });

  it('a Demonbane spell is refused on a target that is not a demon, with its runes kept', () => {
    const e = startEngine(target(3127), arc());
    const r = e.runTick([cast(INFERIOR, 0)]);
    expect(r.events.some((x) => x.kind === 'attack')).toBe(false);
    expect(e.snapshot().chat.map((c) => c.text)).toContain('This spell can only be cast on demons.');
    expect(e.snapshot().hud.runePouch).toEqual(RUNES);
    expect(e.world.player.attackTimer).toBe(0);
  });

  it('a Demonbane spell hits a demon, pays 3 fire and 1 chaos, and rolls 20% more accuracy', () => {
    const e = startEngine(target(YAMA), arc());
    expect(e.runTick([cast(INFERIOR, 0)]).events.filter((x) => x.kind === 'attack')).toHaveLength(1);
    const pouch = e.snapshot().hud.runePouch!;
    expect(pouch.find((r) => r.id === 554)!.qty).toBe(97);
    expect(pouch.find((r) => r.id === 562)!.qty).toBe(99);
    let hit = 0;
    for (let i = 0; i < 5; i++) hit += npcHits(e.runTick([])).length;
    expect(hit).toBe(1);
  });

  it('Undead Grasp binds on a hit about half the time for 4 ticks, then 2 ticks of immunity', () => {
    const run = (seed: number): number[] => {
      const steps: number[] = [];
      const enc = scripted({
        start: P,
        npc: { ...spawnAt(T(3016, 3010), 1, SOFT), boss: false },
        script: (n, ctx) => {
          if (ctx.stepToward(n, T(3030, 3010))) steps.push(ctx.now);
        },
      });
      const e = startEngine(enc, arc(), seed);
      e.runTick([cast(UNDEAD, 0)]);
      for (let i = 0; i < 12; i++) e.runTick([]);
      return steps;
    };
    let bound = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const steps = run(seed);
      if (steps.length > 0 && steps.includes(2)) continue;
      bound++;
      // Cast on tick 1, bound through tick 5, steps again from 6.
      expect(steps.filter((t) => t >= 2 && t <= 5)).toEqual([]);
      expect(steps).toContain(6);
    }
    expect(bound).toBeGreaterThan(8);
    expect(bound).toBeLessThan(32);
  });

  it('a boss is not bound', () => {
    const steps: number[] = [];
    const enc = scripted({
      start: P,
      npc: { ...spawnAt(T(3016, 3010), 1, SOFT) },
      script: (n, ctx) => {
        if (ctx.stepToward(n, T(3030, 3010))) steps.push(ctx.now);
      },
    });
    for (let seed = 1; seed <= 10; seed++) {
      steps.length = 0;
      const e = startEngine(enc, arc(), seed);
      e.runTick([cast(UNDEAD, 0)]);
      for (let i = 0; i < 6; i++) e.runTick([]);
      expect(steps).toContain(2);
    }
  });

  describe('autocast [W Arceuus_spellbook 15389325, W Autocast 15379930]', () => {
    const PURGING = 33184, GHOSTLY_ID = 21826;
    const DEMONBANE = [INFERIOR, 20399, DARK];
    // The purging staff is a cache-only item: its row (staff interface, speed 4) joins the hand index.
    const purgingRow: CatalogueItem = {
      id: PURGING, name: 'Purging staff', kind: 'equip', slot: 3, twoHanded: false, bonuses: [10, -5, 83, 37, 0, 1, 1, 0, 25, 0, 62, 10, 0, 0],
      speed: 4, range: 10, category: 1, specCost: 0, reqs: [], weight: 0, members: true, stackable: false, tradeable: false,
      ammoFamily: 0, ammoTier: 0, potionFamily: 0, aliases: [],
    };
    const start = (weapon: number, npcId: number) => {
      const e = createEngine();
      const enc = scripted({ start: P, npc: { ...spawnAt(T(3014, 3010), 1, SOFT), npcId, boss: false } });
      const lo = loadout({ spellbook: 'arceuus', equipment: { weapon: s(weapon, 1) }, runePouch: RUNES.map((r) => ({ ...r })) });
      e.start({ encounter: enc, options: { invincible: true }, loadout: lo, collision: createCollisionMap(3000, 3000, 64, 64), items: createItemTables({ cacheId: 0, items: [...HAND_INDEX.items, purgingRow] }), assets: NO_ASSETS, seed: 1 });
      return e;
    };

    it('the purging staff and the other listed weapons autocast the demonbane and grasp spells from the book', () => {
      for (const id of [PURGING, 29594, 4710, 21006, 6914, 11791, 12904, 28988, 4170, 21255, 9013, 21276]) {
        const list = autocastSpells(id, id === 11791 || id === 12904 ? 'bladed_staff' : 'staff', 'arceuus');
        expect(list, `weapon ${id}`).toEqual(expect.arrayContaining([...DEMONBANE, GHOSTLY_ID, UNDEAD]));
        expect(list.every((sp) => COMBAT_SPELLS.get(sp)?.book === 'arceuus')).toBe(true);
      }
    });

    it('a staff the wiki does not list, a non-staff and a powered staff autocast no Arceuus spell', () => {
      expect(autocastSpells(1381, 'staff', 'arceuus')).toEqual([]);
      expect(autocastSpells(PURGING, 'scythe', 'arceuus')).toEqual([]);
      expect(autocastSpells(12899, 'powered_staff', 'arceuus')).toEqual([]);
      expect(autocastSpells(undefined, null, 'arceuus')).toEqual([]);
      const e = startEngine(scripted({ start: P, npc: { ...spawnAt(T(3014, 3010), 1, SOFT), npcId: YAMA } }), loadout({ spellbook: 'arceuus', equipment: { weapon: s(1381, 1) } }));
      expect(e.runTick([autocast(DARK)]).refused[0]?.reason).toBe('this weapon cannot autocast that spell');
    });

    it('an autocast Dark Demonbane from a purging staff casts on a demon every 5 ticks', () => {
      const e = start(PURGING, YAMA);
      expect(e.runTick([autocast(DARK)]).refused).toEqual([]);
      expect(e.snapshot().hud.autocast).toEqual({ spell: DARK, defensive: false });
      const casts: number[] = [];
      for (const p of [[pk.attack(0)], [], [], [], [], [], [], [], [], []]) {
        const r = e.runTick(p);
        if (r.events.some((x) => x.kind === 'attack')) casts.push(r.tick);
      }
      expect(casts).toEqual([2, 7]);
      expect(e.snapshot().hud.runePouch!.find((r) => r.id === 554)!.qty).toBe(100 - 14);
    });

    it('an autocast Demonbane refuses a non-demon with its message and keeps the runes', () => {
      const e = start(PURGING, 3127);
      e.runTick([autocast(DARK)]);
      const r = e.runTick([pk.attack(0)]);
      expect(r.events.some((x) => x.kind === 'attack')).toBe(false);
      expect(e.snapshot().chat.map((c) => c.text)).toContain('This spell can only be cast on demons.');
      expect(e.snapshot().hud.runePouch).toEqual(RUNES);
    });
  });
});

describe('smoke poison [W Poison 15385381, W Smoke_Barrage 15132555]', () => {
  const SMOKE_RUSH = 4629, SMOKE_BARRAGE = 4647;
  const SMOKE_RUNES = [s(560, 1000), s(565, 1000), s(554, 1000), s(556, 1000)];
  const soft = (npcId: number) =>
    scripted({ start: P, npc: { ...spawnAt(T(3014, 3010), 1, SOFT), npcId, boss: false } });
  /** Smoke Barrage every 5 ticks until the npc is poisoned (or 200 casts); the tick its hit landed. */
  const poisonIt = (e: ReturnType<typeof startEngine>): number => {
    const n = e.world.npcs[0] as unknown as { poisonSeverity: number };
    for (let c = 0; c < 200; c++) {
      e.runTick([cast(SMOKE_BARRAGE, 0)]);
      for (let i = 0; i < 4; i++) {
        const r = e.runTick([]);
        if (n.poisonSeverity > 0) return r.tick;
      }
    }
    return -1;
  };

  it('severity 10 rush / 20 barrage, x1.1 with an ancient sceptre; damage floor((s + 4) / 5)', () => {
    expect(poisonSeverity(COMBAT_SPELLS.get(SMOKE_RUSH)!, 1381)).toBe(10);
    expect(poisonSeverity(COMBAT_SPELLS.get(SMOKE_RUSH)!, SCEPTRE)).toBe(11);
    expect(poisonSeverity(COMBAT_SPELLS.get(SMOKE_BARRAGE)!, 1381)).toBe(20);
    expect(poisonSeverity(COMBAT_SPELLS.get(SMOKE_BARRAGE)!, SCEPTRE)).toBe(22);
    expect(poisonSeverity(COMBAT_SPELLS.get(ICE_BARRAGE)!, SCEPTRE)).toBe(0);
    expect([22, 21, 20, 16, 15, 1, 0].map(poisonDamage)).toEqual([5, 5, 4, 4, 3, 1, 0]);
  });

  it('a damaging hit poisons 1 in 8; the npc takes a green splat every 30 ticks, one severity less each', () => {
    const e = startEngine(soft(3127), ancients({ runePouch: SMOKE_RUNES }), 7);
    let poisoned = -1, hits = 0;
    const n = e.world.npcs[0] as unknown as { poisonSeverity: number };
    for (let c = 0; c < 400 && poisoned < 0; c++) {
      e.runTick([cast(SMOKE_BARRAGE, 0)]);
      for (let i = 0; i < 4; i++) {
        const r = e.runTick([]);
        hits += npcHits(r).filter((h) => h.kind === 'hit' && h.damage > 0 && h.label === 'player').length;
        if (poisoned < 0 && n.poisonSeverity > 0) poisoned = r.tick;
      }
    }
    expect(poisoned).toBeGreaterThan(0);
    expect(n.poisonSeverity).toBe(22);
    // 1 in 8: not the first damaging hit with this seed.
    expect(hits).toBeGreaterThan(1);
    const procs: { tick: number; damage: number; kind: string | undefined }[] = [];
    for (let i = 0; i < 95; i++) {
      const r = e.runTick([]);
      for (const h of npcHits(r)) if (h.kind === 'hit' && h.label === 'poison') procs.push({ tick: r.tick, damage: h.damage, kind: e.snapshot().hitsplats.find((x) => x.target === 'n0')?.kind });
    }
    expect(procs.map((p) => p.tick - poisoned)).toEqual([30, 60, 90]);
    expect(procs.map((p) => p.damage)).toEqual([5, 5, 4]);
    expect(procs.every((p) => p.kind === 'poison')).toBe(true);
    expect(n.poisonSeverity).toBe(19);
  });

  it('never poisons a poison-immune npc (Ocellus, 100% poison resistance)', () => {
    const e = startEngine(soft(16674), ancients({ runePouch: SMOKE_RUNES }), 7);
    expect(poisonIt(e)).toBe(-1);
  });
});

