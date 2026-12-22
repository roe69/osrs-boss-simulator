// The player's presentation and wave-3 rules: xp in tenths, sounds, defend seq, shots, kits, BAS, specs.

import { describe, expect, it } from 'vitest';
import type { Assets, HitSpec, InputPacket, Loadout, ObjDef } from '../shared';
import { createEngine, SEQ_EAT } from './engine';
import { loadout, pk, scripted, spawnAt, startEngine, JAD_COMBAT, type Script } from './enginetest';
import { createCollisionMap } from './collision';
import { createItemTables, flightEnd, FLIGHT, BAS } from './items/table';
import { NO_ASSETS, xpForLevel } from './state';
import { visibleKits, walkSeqFor } from './snapshot';
import { playerAssets } from './assets';

const P = { x: 3010, y: 3010, plane: 0 };
const T = (x: number, y: number) => ({ x, y, plane: 0 });
const BIG = { ...JAD_COMBAT, hitpoints: 100000, defence: 1 };
const spec = (): InputPacket => ({ t: 0, frameId: 0, kind: 'spec' });

const tbow = { weapon: { id: 20997, qty: 1 }, ammo: { id: 11212, qty: 1000 } };
const acb = { weapon: { id: 11785, qty: 1 }, ammo: { id: 9243, qty: 1000 } };
const zcbRuby = { weapon: { id: 26374, qty: 1 }, ammo: { id: 9242, qty: 1000 } };
const blowpipe = { weapon: { id: 12926, qty: 1 } };
const trident = { weapon: { id: 12899, qty: 1 } };

/** An npc that queues a fixed hit on the player every `every` ticks from tick `from`. */
function hitter(maxHit: number, from = 1, every = 1000): Script {
  return (npc, ctx) => {
    if (ctx.now >= from && (ctx.now - from) % every === 0) {
      const h: HitSpec = {
        source: { kind: 'npc', index: npc.index }, target: { kind: 'player', pid: 0 }, style: 'magic', maxHit,
        prayerTick: ctx.now, applyTick: ctx.now, accuracy: 'always', blockedByPrayer: true, capped: true, label: 'x',
      };
      ctx.queueHit(h);
    }
  };
}

describe('weapon switches', () => {
  const fight = (distance: number) => startEngine(
    scripted({ start: P, npc: spawnAt(T(P.x + distance, P.y), 1, BIG) }),
    loadout({ equipment: { weapon: { id: 4151, qty: 1 }, ammo: acb.ammo } }, [acb.weapon]),
  );

  it('drops a chase without stopping the queued run or firing in crossbow range', () => {
    const e = fight(9);
    e.runTick([pk.attack(0)]);
    const p = e.world.player;
    expect(p.interaction?.npcIndex).toBe(0);
    const x = p.tile.x;
    e.runTick([pk.inv(0, acb.weapon.id)]);
    expect(p.equipment.weapon).toEqual(acb.weapon);
    expect(p.interaction).toBeNull();
    expect(p.tile.x).toBeGreaterThan(x);
    expect(p.attackTimer).toBe(0);
    e.runTick([pk.attack(0)]);
    expect(p.attackTimer).toBeGreaterThan(0);
  });

  it('keeps the swing delay and accepts an explicit attack after the switch', () => {
    const e = fight(1);
    e.runTick([pk.attack(0)]);
    const p = e.world.player;
    const delay = p.attackTimer;
    expect(delay).toBeGreaterThan(1);
    e.runTick([pk.inv(0, acb.weapon.id), pk.attack(0)]);
    expect(p.attackTimer).toBe(delay - 1);
    expect(p.interaction?.npcIndex).toBe(0);
  });
});

describe('xp in tenths (the game stores xp * 10)', () => {
  it('reports whole-xp drops and running totals; hitpoints fractions carry over', () => {
    const e = startEngine(scripted({ start: P, npc: spawnAt(T(3015, 3010), 5, BIG) }), loadout({ equipment: tbow, styleIndex: 1 }), 3);
    const tenths = { hitpoints: 10 * xpForLevel(99), ranged: 10 * xpForLevel(99) };
    let sumHp = 0;
    for (let i = 0; i < 60; i++) {
      e.runTick([pk.attack(0)]);
      const hud = e.snapshot().hud;
      for (const v of Object.values(hud.xpDrops)) expect(Number.isInteger(v)).toBe(true);
      sumHp += hud.xpDrops.hitpoints ?? 0;
      if (hud.predictedHit !== null) {
        tenths.hitpoints += Math.floor((40 * hud.predictedHit) / 3);
        tenths.ranged += 40 * hud.predictedHit;
      }
      expect(hud.xpTotals!.hitpoints).toBe(Math.floor(tenths.hitpoints / 10));
      expect(hud.xpTotals!.ranged).toBe(Math.floor(tenths.ranged / 10));
    }
    expect(sumHp).toBe(Math.floor(tenths.hitpoints / 10) - xpForLevel(99));
    expect(sumHp).toBeGreaterThan(0);
  });

  it('starts every total at the xp of the base level', () => {
    const e = startEngine(scripted({ start: P }), loadout({ stats: { attack: 1, strength: 50, defence: 99, ranged: 70, magic: 1, prayer: 43, hitpoints: 10, agility: 1 } }));
    const t = e.snapshot().hud.xpTotals!;
    expect(t.hitpoints).toBe(1154);
    expect(t.defence).toBe(13034431);
    expect(t.attack).toBe(0);
  });
});

describe('player sounds (recorded synth ids)', () => {
  const ids = (e: ReturnType<typeof startEngine>) => e.snapshot().sounds.map((s) => [s.soundId, s.startCycle - e.snapshot().cycleBase]);

  it('plays the weapon sound on the attack tick (tbow 2700; crossbow 2695 at delay 20)', () => {
    const e = startEngine(scripted({ start: P, npc: spawnAt(T(3015, 3010), 5, BIG) }), loadout({ equipment: tbow }));
    e.runTick([pk.attack(0)]);
    expect(ids(e)).toContainEqual([2700, 0]);
    const x = startEngine(scripted({ start: P, npc: spawnAt(T(3015, 3010), 5, BIG) }), loadout({ equipment: acb }));
    x.runTick([pk.attack(0)]);
    expect(ids(x)).toContainEqual([2695, 20]);
  });

  it('plays the prayer sound on, 2663 off, 2672 when points run out', () => {
    const e = startEngine(scripted({ start: P }));
    e.runTick([pk.pray('protect_from_magic')]);
    expect(ids(e)).toEqual([[2675, 0]]);
    e.runTick([pk.pray('protect_from_magic')]);
    expect(ids(e)).toEqual([[2663, 0]]);
    (e.world.player as { prayerPoints: number }).prayerPoints = 1;
    e.runTick([pk.pray('piety')]);
    let out = false;
    for (let i = 0; i < 10 && !out; i++) {
      e.runTick([]);
      out = ids(e).some(([id]) => id === 2672);
    }
    expect(out).toBe(true);
  });

  it('plays eat 2393 and drink 2401 on the consume tick', () => {
    const e = startEngine(scripted({ start: P }), loadout({}, [{ id: 385, qty: 1 }, { id: 2434, qty: 1 }]));
    e.runTick([pk.inv(0, 385), pk.inv(1, 2434)]);
    expect(ids(e)).toEqual([[2393, 0], [2401, 0]]);
  });

  it('plays 511 on a 0 hit and one of 518-521 on damage, 20 cycles into the splat tick', () => {
    const zero = startEngine(scripted({ start: P, npc: spawnAt(T(3020, 3020)), script: hitter(0) }));
    zero.runTick([]);
    expect(ids(zero)).toEqual([[511, 20]]);
    const dmg = startEngine(scripted({ start: P, npc: spawnAt(T(3020, 3020)), script: hitter(1) }), loadout(), 4);
    dmg.runTick([]);
    const seen = dmg.snapshot().sounds.filter((s) => s.startCycle === dmg.snapshot().cycleBase + 20).map((s) => s.soundId);
    const hit = dmg.snapshot().hitsplats[0]!;
    if (hit.value > 0) expect([518, 519, 520, 521]).toContain(seen[0]);
    else expect(seen[0]).toBe(511);
  });

  it('lists every player seq, spotanim and sound for the boot manifest', () => {
    const a = playerAssets();
    expect(a.sounds).toEqual(expect.arrayContaining([2700, 2695, 2696, 2720, 2566, 511, 518, 2675, 2663, 2672, 2393, 2401]));
    expect(a.seqs).toEqual(expect.arrayContaining([7552, 426, 424, 1659, 1156, 4591, 1660, SEQ_EAT]));
    expect(a.spotAnims).toEqual(expect.arrayContaining([27, 1120, 1116, 1122, 1040, 665, 1042, 301, 1995, 1043, 758, 754]));
  });
});

describe('defend seq when hit', () => {
  it('plays 424 on an idle unarmed player, 1156 with a shield', () => {
    const e = startEngine(scripted({ start: P, npc: spawnAt(T(3020, 3020)), script: hitter(0) }));
    e.runTick([]);
    expect(e.snapshot().actors[0]!.actionSeq).toEqual({ seqId: 424, startCycle: 30 });
    const s = startEngine(scripted({ start: P, npc: spawnAt(T(3020, 3020)), script: hitter(0) }), loadout({ equipment: { shield: { id: 21000, qty: 1 } } }));
    s.runTick([]);
    expect(s.snapshot().actors[0]!.actionSeq?.seqId).toBe(1156);
  });

  it('keeps an attack seq that is still playing', () => {
    const e = startEngine(scripted({ start: P, npc: spawnAt(T(3015, 3010), 5, BIG), script: hitter(0, 2) }), loadout({ equipment: tbow }));
    e.runTick([pk.attack(0)]);
    e.runTick([]);
    expect(e.snapshot().actors[0]!.actionSeq).toEqual({ seqId: 426, startCycle: 30 });
  });
});

describe('player shots (recorded projectile shapes)', () => {
  it('fires dragon arrows from the tbow: launch 1116 on the player, projectile 1120 ending at 46 + 5d', () => {
    const e = startEngine(scripted({ start: P, npc: spawnAt(T(3015, 3010), 5, BIG) }), loadout({ equipment: tbow }));
    e.runTick([pk.attack(0)]);
    const s = e.snapshot();
    const p = s.projectiles[0]!;
    expect([p.spotAnimId, p.source, p.target, p.startCycle - s.cycleBase, p.endCycle - s.cycleBase]).toEqual([1120, 'p0', 'n0', 41, 46 + 5 * 5]);
    expect(s.actors[0]!.spotAnims).toContainEqual({ spotAnimId: 1116, height: 96, startCycle: s.cycleBase });
  });

  it('fires a bolt from the crossbow, a dart from the blowpipe and the swamp trident bolt with its impact', () => {
    const fire = (eq: Loadout['equipment']) => {
      const e = startEngine(scripted({ start: P, npc: spawnAt(T(3013, 3010), 5, BIG) }), loadout({ equipment: eq }));
      e.runTick([pk.attack(0)]);
      return e.snapshot();
    };
    expect(fire(acb).projectiles[0]!.spotAnimId).toBe(27);
    expect(fire(blowpipe).projectiles[0]!.spotAnimId).toBe(1122);
    const t = fire(trident);
    const p = t.projectiles[0]!;
    expect([p.spotAnimId, p.endCycle - t.cycleBase]).toEqual([1040, flightEnd(FLIGHT.staff, 3)]);
    expect(t.actors[0]!.spotAnims.map((x) => x.spotAnimId)).toContain(665);
    expect(t.actors[1]!.spotAnims).toContainEqual({ spotAnimId: 1042, height: 92, startCycle: p.endCycle });
  });
});

describe('player model and movement seqs', () => {
  it('drops the kits a worn item covers (wearPos1..3 from the obj def, slot fallback without it)', () => {
    const worn = { head: 11826, body: 11828, legs: 11830, hands: 26235, feet: 13237 };
    expect(visibleKits(worn, (_id, slot) => ({ body: [4], legs: [7], hands: [9], feet: [10] })[slot] ?? [])).toEqual([0, 10, -1, 26, -1, -1, -1]);
    const defs: Record<number, [number, number, number]> = { 11826: [0, 8, 11], 11828: [4, 6, -1], 11830: [7, -1, -1], 26235: [9, -1, -1], 13237: [10, -1, -1] };
    expect(visibleKits(worn, (id) => defs[id]!)).toEqual([-1, -1, -1, -1, -1, -1, -1]);
    const assets = { ...NO_ASSETS, obj: (id: number) => (defs[id] ? ({ wearPos1: defs[id][0], wearPos2: defs[id][1], wearPos3: defs[id][2] } as unknown as ObjDef) : undefined) } as Assets;
    const e = createEngine();
    const equipment = Object.fromEntries(Object.entries({ head: 11826, body: 11828 }).map(([k, id]) => [k, { id, qty: 1 }]));
    e.start({ encounter: scripted({ start: P }), options: {}, loadout: loadout({ equipment }), collision: createCollisionMap(3000, 3000, 64, 64), items: createItemTables(), assets, seed: 1 });
    expect(e.snapshot().actors[0]!.appearance!.kits).toEqual([-1, -1, -1, -1, 33, 36, 42]);
  });

  it('takes stand / walk / run from the weapon BAS (whip 808/1660/1661, crossbow 4591/4226/4228)', () => {
    const whip = startEngine(scripted({ start: P }), loadout({ equipment: { weapon: { id: 4151, qty: 1 } } }));
    const a = whip.snapshot().actors[0]!.appearance!;
    expect([a.standSeq, a.walkSeq, a.runSeq]).toEqual([808, 1660, 1661]);
    whip.runTick([pk.walk(3011, 3010, true)]);
    expect(whip.snapshot().actors[0]!.baseSeq).toBe(1660);
    const xb = startEngine(scripted({ start: P }), loadout({ equipment: acb }));
    expect(xb.snapshot().actors[0]!.baseSeq).toBe(4591);
    xb.runTick([pk.walk(3014, 3010)]);
    expect(xb.snapshot().actors[0]!.baseSeq).toBe(4228);
  });

  it('picks walk back / left / right by step direction against the facing (client rule)', () => {
    const b = BAS.crossbow;
    expect(walkSeqFor(b, 1024, 1024)).toBe(b.walk);
    expect(walkSeqFor(b, 0, 1024)).toBe(b.walkBack);
    expect(walkSeqFor(b, 1536, 1024)).toBe(b.walkRight);
    expect(walkSeqFor(b, 512, 1024)).toBe(b.walkLeft);
  });

  it('starts on the loadout combat style', () => {
    const e = startEngine(scripted({ start: P }), loadout({ equipment: tbow, styleIndex: 1 }));
    expect(e.snapshot().hud.styleIndex).toBe(1);
  });
});

describe('special attacks', () => {
  it('arms the bar, then the next attack spends the energy and disarms (Armadyl Eye: bolt 301, splat 3 ticks later)', () => {
    const e = startEngine(scripted({ start: P, npc: spawnAt(T(3015, 3010), 5, BIG) }), loadout({ equipment: acb }));
    const r0 = e.runTick([spec()]);
    expect(r0.refused).toHaveLength(0);
    expect(e.snapshot().hud.specArmed).toBe(true);
    const r1 = e.runTick([pk.attack(0)]);
    expect(r1.events.some((x) => x.kind === 'attack')).toBe(true);
    const s = e.snapshot();
    expect(s.hud.specArmed).toBe(false);
    expect(s.hud.specEnergy).toBe(500);
    expect([s.projectiles[0]!.spotAnimId, s.projectiles[0]!.endCycle - s.cycleBase]).toEqual([301, 75]);
    e.runTick([]);
    const r3 = e.runTick([]);
    expect(r3.events.some((x) => x.kind === 'hit')).toBe(false);
    const r4 = e.runTick([]);
    expect(r4.events.some((x) => x.kind === 'hit' && x.target.kind === 'npc')).toBe(true);
  });

  it('refuses to arm without enough energy, and a second click disarms', () => {
    const e = startEngine(scripted({ start: P }), loadout({ equipment: acb }));
    e.runTick([spec(), spec()]);
    expect(e.snapshot().hud.specArmed).toBe(false);
    (e.world.player as { specEnergy: number }).specEnergy = 400;
    const r = e.runTick([spec()]);
    expect(r.refused[0]!.reason).toMatch(/energy/);
    expect(e.snapshot().chat.map((c) => c.text)).toContain('You do not have enough power left.');
  });

  it('Toxic Siphon heals half the damage dealt when the dart lands', () => {
    let healed = false;
    for (let seed = 1; seed < 40 && !healed; seed++) {
      const e = startEngine(scripted({ start: P, npc: spawnAt(T(3013, 3010), 5, BIG) }), loadout({ equipment: blowpipe }), seed);
      (e.world.player.skills.hitpoints as { current: number }).current = 50;
      e.runTick([spec()]);
      e.runTick([pk.attack(0)]);
      const dmg = e.snapshot().hud.predictedHit!;
      expect(e.snapshot().projectiles[0]!.spotAnimId).toBe(1043);
      expect(e.world.player.skills.hitpoints.current).toBe(50);
      // Blowpipe at distance 3: hit delay 1 + 1 (npc processing).
      e.runTick([]);
      e.runTick([]);
      expect(e.world.player.skills.hitpoints.current).toBe(Math.min(99, 50 + Math.floor(dmg / 2)));
      healed = dmg > 1;
    }
    expect(healed).toBe(true);
  });

  it('Evoke with ruby bolts (e) deals 22% of the target hp (cap 110) whenever the roll hits', () => {
    const target = { ...JAD_COMBAT, hitpoints: 400, defence: 1 };
    let landed = 0;
    for (let seed = 1; seed < 20; seed++) {
      const e = startEngine(scripted({ start: P, npc: spawnAt(T(3015, 3010), 5, target) }), loadout({ equipment: zcbRuby }), seed);
      e.runTick([spec()]);
      e.runTick([pk.attack(0)]);
      const dmg = e.snapshot().hud.predictedHit!;
      expect(e.snapshot().projectiles[0]!.spotAnimId).toBe(1995);
      if (dmg === 88) landed++;
    }
    expect(landed).toBeGreaterThan(10);
  });
});

describe('quick prayers', () => {
  it('turning the orb off switches every prayer off; none selected says so', () => {
    const e = startEngine(scripted({ start: P }), loadout({ quickPrayers: ['protect_from_magic'] }));
    e.runTick([pk.quick(), pk.pray('rigour')]);
    expect([...e.world.player.prayers].sort()).toEqual(['protect_from_magic', 'rigour']);
    e.runTick([pk.quick()]);
    expect(e.world.player.prayers.size).toBe(0);
    expect(e.snapshot().sounds.map((s) => s.soundId)).toContain(2663);
    const n = startEngine(scripted({ start: P }));
    n.runTick([pk.quick()]);
    expect(n.snapshot().chat.map((c) => c.text)).toContain("You haven't selected any quick-prayers.");
  });
});

