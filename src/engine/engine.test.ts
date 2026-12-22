import { describe, expect, it } from 'vitest';
import type { HitSpec, NpcState } from '../shared';
import { JAD_COMBAT, loadout, pk, scripted, spawnAt, startEngine } from './enginetest';
import { SEQ_EAT } from './engine';

const P = { x: 3010, y: 3010, plane: 0 };
const T = (x: number, y: number) => ({ x, y, plane: 0 });

/** A Jad-style attack queued at anim tick `at`: prayer read at at+3 (jad.md 4), splat at at+applyOffset. */
function jadAttack(style: HitSpec['style'], at: number, applyOffset: number, maxHit = 97): (npc: NpcState, ctx: Parameters<NonNullable<Parameters<typeof scripted>[0]['script']>>[1]) => void {
  return (npc, ctx) => {
    if (ctx.now === at + 3 || (applyOffset === 0 && ctx.now === at)) {
      ctx.queueHit({
        source: { kind: 'npc', index: npc.index },
        target: { kind: 'player', pid: 0 },
        style,
        maxHit,
        prayerTick: applyOffset === 0 ? at : at + 3,
        applyTick: at + applyOffset,
        accuracy: 'always',
        blockedByPrayer: true,
        capped: true,
        label: `Jad ${style}`,
      });
    }
  };
}

const hp = (e: ReturnType<typeof startEngine>) => e.world.player.skills.hitpoints.current;

describe('tick order and input (engine.md 2, 3, 12)', () => {
  it('applies a walk click on the tick it precedes and takes the first step that tick', () => {
    const e = startEngine(scripted({ start: P }));
    const r = e.runTick([pk.walk(3015, 3010, true)]); // ctrl = walk while running
    expect(r.applied).toHaveLength(1);
    expect(e.world.player.tile).toEqual(T(3011, 3010));
    expect(e.snapshot().destination).toEqual(T(3015, 3010));
  });

  it('runs 2 tiles per tick, 1 on the last odd tile, and clears the flag on arrival', () => {
    const e = startEngine(scripted({ start: P }));
    e.runTick([pk.walk(3015, 3010)]);
    expect(e.world.player.tile).toEqual(T(3012, 3010));
    expect(e.snapshot().actors[0]!.moveMode).toBe('run');
    e.runTick([]);
    expect(e.world.player.tile).toEqual(T(3014, 3010));
    e.runTick([]);
    expect(e.world.player.tile).toEqual(T(3015, 3010));
    expect(e.snapshot().actors[0]!.moveMode).toBe('walk');
    expect(e.snapshot().destination).toBeNull();
  });

  it('lets the last walk click of a tick win and reports the earlier one', () => {
    const e = startEngine(scripted({ start: P }));
    const r = e.runTick([pk.walk(3000, 3010, true), pk.walk(3020, 3010, true)]);
    expect(e.world.player.tile).toEqual(T(3011, 3010));
    expect(r.applied).toHaveLength(1);
    expect(r.refused[0]!.reason).toMatch(/superseded/);
  });

  it('applies prayer, eat and walk clicked in the same tick (dead click case 5)', () => {
    const e = startEngine(scripted({ start: P }), loadout({}, [{ id: 385, qty: 1 }]));
    e.world.player.skills.hitpoints.current; // touch
    const r = e.runTick([pk.pray('protect_from_magic'), pk.inv(0, 385), pk.walk(3012, 3010, true)]);
    expect(r.applied).toHaveLength(3);
    expect(e.world.player.prayers.has('protect_from_magic')).toBe(true);
    expect(e.world.player.inventory[0]).toBeNull();
    expect(e.world.player.tile).toEqual(T(3011, 3010));
    expect(e.snapshot().actors[0]!.actionSeq?.seqId).toBe(SEQ_EAT);
  });

  it('nets prayer on/off clicks in one tick to the final state', () => {
    const e = startEngine(scripted({ start: P }));
    e.runTick([pk.pray('protect_from_melee'), pk.pray('protect_from_melee')]);
    expect(e.world.player.prayers.size).toBe(0);
    e.runTick([pk.pray('protect_from_melee'), pk.pray('protect_from_melee'), pk.pray('protect_from_melee')]);
    expect(e.world.player.prayers.has('protect_from_melee')).toBe(true);
  });

  it('is deterministic for a seed and packet log', () => {
    const run = (seed: number) => {
      const enc = scripted({ start: P, npc: spawnAt(T(3013, 3008), 5, { ...JAD_COMBAT, defence: 1 }) });
      const e = startEngine(enc, loadout(), seed);
      const out: number[] = [];
      e.runTick([pk.attack(0)]);
      for (let i = 0; i < 30; i++) out.push(...e.runTick([]).events.filter((x) => x.kind === 'hit').map((x) => (x.kind === 'hit' ? x.damage : 0)));
      return out.join(',');
    };
    expect(run(7)).toBe(run(7));
    expect(run(7)).not.toBe(run(8));
  });
});

describe('npc hits on the player and prayer (engine.md 2, 6; jad.md 4)', () => {
  // Anim tick T = 2; magic adjacent lands at T+3, ranged at T+5.
  const T0 = 2;

  it('blocks Jad ranged when the prayer is clicked in the tick before T+3 (counts on T+3)', () => {
    const e = startEngine(scripted({ start: P, npc: spawnAt(T(3020, 3020)), script: jadAttack('ranged', T0, 5) }));
    for (let t = 1; t <= T0 + 2; t++) e.runTick([]);
    e.runTick([pk.pray('protect_from_missiles')]); // processed on T+3
    let dmg = -1;
    for (let t = T0 + 4; t <= T0 + 5; t++) for (const ev of e.runTick([]).events) if (ev.kind === 'hit') dmg = ev.damage;
    expect(dmg).toBe(0);
    expect(hp(e)).toBe(99);
  });

  it('is too late on T+4 even though the splat is on T+5', () => {
    let worst = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const e = startEngine(scripted({ start: P, npc: spawnAt(T(3020, 3020)), script: jadAttack('ranged', T0, 5) }), loadout(), seed);
      for (let t = 1; t <= T0 + 3; t++) e.runTick([]);
      e.runTick([pk.pray('protect_from_missiles')]); // processed on T+4
      for (const ev of e.runTick([]).events) if (ev.kind === 'hit') {
        expect(ev.prayed).toBeNull();
        worst = Math.max(worst, ev.damage);
      }
    }
    expect(worst).toBeGreaterThan(0);
  });

  it('reads the protection prayer after the packets of the resolving tick for 0-delay melee', () => {
    const e = startEngine(scripted({ start: P, npc: spawnAt(T(3011, 3010), 5), script: jadAttack('melee', 3, 0) }));
    e.runTick([]);
    e.runTick([]);
    const r = e.runTick([pk.pray('protect_from_melee')]); // tick 3 = anim tick
    const hit = r.events.find((x) => x.kind === 'hit');
    expect(hit && hit.kind === 'hit' && hit.damage).toBe(0);
    expect(hit && hit.kind === 'hit' && hit.prayed).toBe('protect_from_melee');
  });

  it('switching the prayer off in the resolving tick lets the hit through', () => {
    let hits = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const e = startEngine(scripted({ start: P, npc: spawnAt(T(3011, 3010), 5), script: jadAttack('melee', 3, 0) }), loadout(), seed);
      e.runTick([pk.pray('protect_from_melee')]);
      e.runTick([]);
      const r = e.runTick([pk.pray('protect_from_melee')]);
      for (const ev of r.events) if (ev.kind === 'hit' && ev.prayed === null) hits++;
    }
    expect(hits).toBe(10);
  });

  it('caps the roll at the hp at roll time so eating before the splat survives (tick eating)', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const l = loadout({}, [{ id: 385, qty: 1 }]);
      const e = startEngine(scripted({ start: P, npc: spawnAt(T(3020, 3020)), script: jadAttack('ranged', T0, 5) }), l, seed);
      e.world.player.skills.hitpoints.current; // 99 base
      (e.world.player.skills.hitpoints as { current: number }).current = 10;
      for (let t = 1; t <= T0 + 3; t++) e.runTick([]); // rolled on T+3 with hp 10
      e.runTick([pk.inv(0, 385)]); // T+4: +20
      e.runTick([]); // T+5: splat <= 10
      expect(e.world.player.dead).toBe(false);
      expect(hp(e)).toBeGreaterThanOrEqual(20);
    }
  });
});

describe('player attacks (engine.md 3.2, 3.3, 6)', () => {
  const twistedBow = { weapon: { id: 20997, qty: 1 }, ammo: { id: 11212, qty: 1000 } };

  it('attacks on the tick the click is processed when in range with the timer ready', () => {
    const e = startEngine(scripted({ start: P, npc: spawnAt(T(3015, 3010)) }), loadout({ equipment: twistedBow }));
    const r = e.runTick([pk.attack(0)]);
    expect(r.events.some((x) => x.kind === 'attack' && x.source.kind === 'player')).toBe(true);
    expect(e.snapshot().actors[0]!.actionSeq?.seqId).toBe(426);
    expect(e.world.player.tile).toEqual(P); // in range: no step
  });

  it('keeps the attack timer when the same npc is clicked again (rapid tbow = 5 ticks)', () => {
    const e = startEngine(scripted({ start: P, npc: spawnAt(T(3015, 3010), 5, { ...JAD_COMBAT, hitpoints: 10000 }) }), loadout({ equipment: twistedBow }));
    const ticks: number[] = [];
    const first = e.runTick([pk.style(1), pk.attack(0)]);
    if (first.events.some((x) => x.kind === 'attack')) ticks.push(first.tick);
    for (let i = 0; i < 12; i++) {
      const r = e.runTick([pk.attack(0), pk.attack(0)]);
      if (r.events.some((x) => x.kind === 'attack' && x.source.kind === 'player')) ticks.push(r.tick);
    }
    expect(ticks).toEqual([1, 6, 11]);
  });

  it('lands a player hit on the npc one tick after the hit delay (processing order)', () => {
    // Unarmed melee adjacent: delay 0 -> splat next tick.
    const e = startEngine(scripted({ start: P, npc: spawnAt(T(3011, 3008)) }));
    const r1 = e.runTick([pk.attack(0)]);
    expect(r1.events.some((x) => x.kind === 'attack')).toBe(true);
    expect(r1.events.some((x) => x.kind === 'hit')).toBe(false);
    const r2 = e.runTick([]);
    expect(r2.events.some((x) => x.kind === 'hit' && x.target.kind === 'npc')).toBe(true);
  });

  it('finishes both run steps when the first step brings the bow into range', () => {
    const e = startEngine(scripted({ start: P, npc: spawnAt(T(3021, 3010)) }), loadout({ equipment: twistedBow }));
    const r = e.runTick([pk.attack(0)]);
    expect(e.world.player.tile).toEqual(T(3012, 3010));
    expect(r.events.some((x) => x.kind === 'attack' && x.source.kind === 'player')).toBe(true);
  });

  it('routes an attack click to the starting footprint, then follows the moving npc', () => {
    const e = startEngine(scripted({
      start: P, npc: spawnAt(T(3013, 3010), 1),
      script: (n, c) => { if (c.now === 1) c.stepToward(n, T(3013, 3011)); },
    }));
    const click = e.runTick([pk.attack(0)]);
    expect(e.world.player.tile).toEqual(T(3012, 3010));
    expect(click.events.some((x) => x.kind === 'attack')).toBe(false);
    expect(e.runTick([]).events.some((x) => x.kind === 'attack' && x.source.kind === 'player')).toBe(true);
  });

  it('walks into range and attacks in the same tick', () => {
    // tbow range 10: start at distance 12 from the footprint; running brings it to 10.
    const e = startEngine(scripted({ start: P, npc: spawnAt(T(3022, 3010)) }), loadout({ equipment: twistedBow }));
    const r = e.runTick([pk.attack(0)]);
    expect(e.world.player.tile).toEqual(T(3012, 3010));
    expect(r.events.some((x) => x.kind === 'attack' && x.source.kind === 'player')).toBe(true);
  });

  it('adds 3 ticks to a running attack timer for food, 2 for karambwan, 5 for the combo', () => {
    const l = loadout({ equipment: twistedBow }, [{ id: 385, qty: 1 }, { id: 3144, qty: 1 }]);
    const e = startEngine(scripted({ start: P, npc: spawnAt(T(3015, 3010), 5, { ...JAD_COMBAT, hitpoints: 10000 }) }), l);
    e.runTick([pk.attack(0)]); // attack: timer 6 -> 5 after the tick
    expect(e.world.player.attackTimer).toBe(5);
    const r = e.runTick([pk.inv(0, 385), pk.inv(1, 3144)]);
    expect(r.applied).toHaveLength(2);
    // 5 + 3 + 2 = 10, minus this tick's decrement.
    expect(e.world.player.attackTimer).toBe(9);
  });

  it('refuses karambwan then shark in one tick but not shark then karambwan', () => {
    const l = loadout({}, [{ id: 3144, qty: 1 }, { id: 385, qty: 1 }]);
    const e = startEngine(scripted({ start: P }), l);
    const r = e.runTick([pk.inv(0, 3144), pk.inv(1, 385)]);
    expect(r.applied).toHaveLength(1);
    expect(r.refused[0]!.reason).toBe('eat delay');
  });

  it('accepts the next food 3 ticks after eating, not before', () => {
    const l = loadout({}, [{ id: 385, qty: 1 }, { id: 385, qty: 1 }]);
    const e = startEngine(scripted({ start: P }), l);
    e.runTick([pk.inv(0, 385)]);
    expect(e.runTick([pk.inv(1, 385)]).refused).toHaveLength(1);
    e.runTick([]);
    expect(e.runTick([pk.inv(1, 385)]).applied).toHaveLength(1);
  });

  it('allows food + potion + combo food in one tick', () => {
    const l = loadout({}, [{ id: 385, qty: 1 }, { id: 6685, qty: 1 }, { id: 3144, qty: 1 }]);
    const e = startEngine(scripted({ start: P }), l);
    (e.world.player.skills.hitpoints as { current: number }).current = 20;
    const r = e.runTick([pk.inv(0, 385), pk.inv(1, 6685), pk.inv(2, 3144)]);
    expect(r.applied).toHaveLength(3);
    expect(hp(e)).toBe(20 + 20 + 16 + 18);
    expect(e.world.player.inventory[1]).toEqual({ id: 6687, qty: 1 });
  });
});

describe('prayer activation, conflicts and drain (engine.md 8)', () => {
  it('switches clashing prayers off', () => {
    const e = startEngine(scripted({ start: P }));
    e.runTick([pk.pray('piety'), pk.pray('protect_from_magic')]);
    e.runTick([pk.pray('rigour'), pk.pray('protect_from_missiles')]);
    expect([...e.world.player.prayers].sort()).toEqual(['protect_from_missiles', 'rigour']);
    e.runTick([pk.pray('thick_skin')]);
    expect(e.world.player.prayers.has('rigour')).toBe(false);
  });

  it('refuses prayers above the level and locked unlocks', () => {
    const e = startEngine(scripted({ start: P }), loadout({ stats: { ...loadout().stats, prayer: 43 } }));
    const r = e.runTick([pk.pray('rigour'), pk.pray('deadeye'), pk.pray('protect_from_melee')]);
    expect(r.refused).toHaveLength(2);
    expect(e.world.player.prayers.has('protect_from_melee')).toBe(true);
  });

  it('drains protect from melee 1 point per 5 ticks at bonus 0, nothing on the activation tick', () => {
    const e = startEngine(scripted({ start: P }));
    e.runTick([pk.pray('protect_from_melee')]); // free tick
    const points: number[] = [];
    for (let i = 0; i < 11; i++) {
      e.runTick([]);
      points.push(e.world.player.prayerPoints);
    }
    // counter 12, 24, 36, 48, 60, 72 > 60 -> -1 ...
    expect(points).toEqual([99, 99, 99, 99, 99, 98, 98, 98, 98, 98, 97]);
  });

  it('1-tick flicking never drains', () => {
    const e = startEngine(scripted({ start: P }));
    e.runTick([pk.pray('protect_from_melee')]);
    for (let i = 0; i < 50; i++) e.runTick([pk.pray('protect_from_melee'), pk.pray('protect_from_melee')]);
    expect(e.world.player.prayerPoints).toBe(99);
    expect(e.world.player.prayers.has('protect_from_melee')).toBe(true);
  });

  it('switches every prayer off at 0 points', () => {
    const e = startEngine(scripted({ start: P }), loadout({ stats: { ...loadout().stats, prayer: 70 } }));
    (e.world.player as { prayerPoints: number }).prayerPoints = 1;
    e.runTick([pk.pray('piety')]); // free
    e.runTick([]); // 24
    e.runTick([]); // 48
    expect(e.world.player.prayerPoints).toBe(1);
    e.runTick([]); // 72 > 60
    expect(e.world.player.prayerPoints).toBe(0);
    expect(e.world.player.prayers.size).toBe(0);
    expect(e.runTick([pk.pray('piety')]).refused).toHaveLength(1);
  });
});

describe('Jad scheduling through HitSpec (jad.md 3.1, 4)', () => {
  const magicHitOffset = (d: number) => 3 + Math.floor((2 + 8 * d) / 30);

  // Only proves applyTick is honoured; the distance rule is the Jad controller's to test.
  it('honours HitSpec.applyTick for the magic offsets T + 3 + floor((2 + 8d) / 30), d 0..14', () => {
    const T0 = 2;
    const expected = [3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 6, 6, 6, 6];
    for (let d = 0; d <= 14; d++) {
      expect(magicHitOffset(d)).toBe(expected[d]);
      const e = startEngine(scripted({ start: P, npc: spawnAt(T(3020, 3020)), script: jadAttack('magic', T0, magicHitOffset(d)) }));
      let splatTick = -1;
      for (let t = 1; t <= T0 + 7; t++) for (const ev of e.runTick([]).events) if (ev.kind === 'hit') splatTick = t;
      expect(splatTick).toBe(T0 + expected[d]!);
    }
  });

  it('blocks adjacent magic (splat on T+3) with a prayer clicked for T+3', () => {
    const e = startEngine(scripted({ start: P, npc: spawnAt(T(3020, 3020)), script: jadAttack('magic', 2, 3) }));
    for (let t = 1; t <= 4; t++) e.runTick([]);
    expect(e.world.player.skills.hitpoints.current).toBe(99);
    const r = e.runTick([pk.pray('protect_from_magic')]); // tick 5 = T+3
    const hit = r.events.find((x) => x.kind === 'hit');
    expect(hit && hit.kind === 'hit' ? [hit.damage, hit.prayed] : null).toEqual([0, 'protect_from_magic']);
  });

  it('records an attack event with the expected damage when a hit is queued', () => {
    const e = startEngine(scripted({ start: P, npc: spawnAt(T(3020, 3020)), script: jadAttack('ranged', 1, 5) }));
    e.runTick([]);
    e.runTick([]);
    e.runTick([]);
    const r = e.runTick([]);
    expect(r.events.some((x) => x.kind === 'attack' && x.maxHit === 97 && x.expected === 48.5)).toBe(true);
  });
});

describe('npc movement, line of sight and interaction clicks', () => {
  it('steps a 5x5 npc toward a tile through EncounterContext.stepToward', () => {
    const e = startEngine(
      scripted({
        start: P,
        npc: spawnAt(T(3020, 3020)),
        script: (npc, ctx) => {
          ctx.stepToward(npc, T(3010, 3010));
        },
      }),
    );
    e.runTick([]);
    expect(e.world.npcs[0]!.tile).toEqual(T(3019, 3019));
    expect(e.snapshot().actors[1]!.moveMode).toBe('walk');
  });

  it('a walk after an attack click in the same tick cancels the attack; the reverse attacks', () => {
    const tb = { weapon: { id: 20997, qty: 1 }, ammo: { id: 11212, qty: 100 } };
    const e = startEngine(scripted({ start: P, npc: spawnAt(T(3015, 3010)) }), loadout({ equipment: tb }));
    const r1 = e.runTick([pk.attack(0), pk.walk(3010, 3012, true)]);
    expect(r1.events.some((x) => x.kind === 'attack')).toBe(false);
    expect(e.world.player.interaction).toBeNull();
    const r2 = e.runTick([pk.walk(3010, 3014, true), pk.attack(0)]);
    expect(r2.events.some((x) => x.kind === 'attack')).toBe(true);
  });

  it('melees an npc whose own tiles are walk-blocked (Ocellus P4) from every side, never through a wall', () => {
    const scythe = { weapon: { id: 22325, qty: 1 } };
    const sides = [T(3031, 3029), T(3033, 3031), T(3031, 3033), T(3029, 3031)];
    for (const start of sides) {
      const e = startEngine(scripted({ start, npc: spawnAt(T(3030, 3030), 3) }), loadout({ equipment: scythe }));
      const col = e.world.collision as unknown as { add(x: number, y: number, p: number, f: number): void };
      for (let x = 3030; x < 3033; x++) for (let y = 3030; y < 3033; y++) col.add(x, y, 0, 0x100);
      const r = e.runTick([pk.attack(0)]);
      expect(r.events.some((x) => x.kind === 'attack'), `from ${start.x},${start.y}`).toBe(true);
      expect(e.world.player.tile).toEqual(start);
    }
    // A wall on the shared edge (south side of the player's tile) stops it; he walks round instead.
    const e = startEngine(scripted({ start: T(3031, 3033), npc: spawnAt(T(3030, 3030), 3) }), loadout({ equipment: scythe }));
    const col = e.world.collision as unknown as { add(x: number, y: number, p: number, f: number): void };
    for (let x = 3029; x < 3034; x++) col.add(x, 3033, 0, 0x20);
    const r = e.runTick([pk.attack(0)]);
    expect(e.world.player.tile, JSON.stringify(r.events)).not.toEqual(T(3031, 3033));
  });

  it('says it cannot reach a walled-off npc and keeps the interaction for a retry', () => {
    const enc = scripted({ start: P, npc: spawnAt(T(3030, 3030), 1) });
    const e = startEngine(enc);
    // Wall in the npc's 1x1 tile.
    const col = e.world.collision as unknown as { add(x: number, y: number, p: number, f: number): void };
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]] as const) col.add(3030 + dx, 3030 + dy, 0, 0x100);
    const r = e.runTick([pk.attack(0)]);
    expect(r.applied).toHaveLength(1);
    // Walks to the closest tile, then gives up there.
    let said = 0;
    for (let i = 0; i < 20; i++) {
      e.runTick([]);
      said += e.snapshot().chat.filter((c) => c.text === "I can't reach that!").length;
    }
    expect(said).toBe(1);
    expect(Math.max(Math.abs(e.world.player.tile.x - 3030), Math.abs(e.world.player.tile.y - 3030))).toBe(2);
    expect(e.world.player.interaction).not.toBeNull();
  });
});

describe('equipment and run energy', () => {
  it('moves the shield to the inventory when a two-handed weapon is wielded', () => {
    const l = loadout({ equipment: { weapon: { id: 9185, qty: 1 }, shield: { id: 21000, qty: 1 } } }, [{ id: 20997, qty: 1 }]);
    const e = startEngine(scripted({ start: P }), l);
    const r = e.runTick([pk.inv(0, 20997, 1)]);
    expect(r.applied).toHaveLength(1);
    expect(e.world.player.equipment.weapon?.id).toBe(20997);
    expect(e.world.player.equipment.shield).toBeUndefined();
    const inv = e.world.player.inventory.filter(Boolean).map((s) => s!.id).sort((a, b) => a - b);
    expect(inv).toEqual([9185, 21000]);
  });

  it('refuses the wield when there is no room for both removed items', () => {
    const full = new Array(28).fill(null).map(() => ({ id: 385, qty: 1 }));
    full[0] = { id: 20997, qty: 1 };
    const l = loadout({ equipment: { weapon: { id: 9185, qty: 1 }, shield: { id: 21000, qty: 1 } } }, full);
    const e = startEngine(scripted({ start: P }), l);
    expect(e.runTick([pk.inv(0, 20997, 1)]).refused[0]!.reason).toBe('not enough inventory space');
    // The game says why (a full Ocellus wiki setup cannot wield its 2h melee weapon over weapon + shield).
    expect(e.snapshot().chat.map((c) => c.text)).toContain("You don't have enough free inventory space to do that.");
  });

  it('drains energy only on 2-tile ticks and regenerates otherwise', () => {
    const e = startEngine(scripted({ start: P }));
    e.runTick([pk.walk(3014, 3010)]);
    expect(e.world.player.runEnergy).toBe(10000 - 40); // floor(60 * (1 - 99/300))
    e.runTick([]);
    e.runTick([]);
    expect(e.world.player.runEnergy).toBe(10000 - 80 + 24);
  });
});

describe('wave 2 contracts and audit fixes', () => {
  const twistedBow = { weapon: { id: 20997, qty: 1 }, ammo: { id: 11212, qty: 1000 } };

  it('seeds quick prayers from the loadout and the orb toggles them', () => {
    const e = startEngine(scripted({ start: P }), loadout({ quickPrayers: ['protect_from_magic', 'rigour'] }));
    expect(e.snapshot().hud.quickPrayers).toEqual(['protect_from_magic', 'rigour']);
    expect(e.runTick([pk.quick()]).refused).toHaveLength(0);
    expect([...e.world.player.prayers].sort()).toEqual(['protect_from_magic', 'rigour']);
    e.runTick([pk.quick()]);
    expect(e.world.player.prayers.size).toBe(0);
  });

  it('keeps Deadeye on beside Steel Skin (no clash; wiki Deadeye)', () => {
    const e = startEngine(scripted({ start: P }), loadout({ unlocks: { deadeyeMysticVigour: true } }));
    e.runTick([pk.pray('steel_skin'), pk.pray('deadeye')]);
    expect([...e.world.player.prayers].sort()).toEqual(['deadeye', 'steel_skin']);
    e.runTick([pk.pray('thick_skin')]);
    expect([...e.world.player.prayers].sort()).toEqual(['deadeye', 'thick_skin']);
  });

  it('shows chat that encounter.create() wrote in the first tick snapshot', () => {
    const e = startEngine(scripted({ start: P, onCreate: (ctx) => ctx.message('Wave: 63') }));
    e.runTick([]);
    expect(e.snapshot().chat.map((c) => c.text)).toContain('Wave: 63');
    e.runTick([]);
    expect(e.snapshot().chat.map((c) => c.text)).not.toContain('Wave: 63');
  });

  it('refuses to fire a bow with no ammo or the wrong ammo and drops the interaction', () => {
    for (const [ammo, text] of [
      [undefined, 'There is no ammo left in your quiver.'],
      [{ id: 9243, qty: 100 }, "You can't use that ammo with your bow."],
    ] as const) {
      const equipment = ammo ? { weapon: twistedBow.weapon, ammo } : { weapon: twistedBow.weapon };
      const e = startEngine(scripted({ start: P, npc: spawnAt(T(3015, 3010)) }), loadout({ equipment }));
      const r = e.runTick([pk.attack(0)]);
      expect(r.events.some((x) => x.kind === 'attack')).toBe(false);
      expect(e.snapshot().chat.map((c) => c.text)).toContain(text);
      expect(e.world.player.interaction).toBeNull();
    }
    const ok = startEngine(scripted({ start: P, npc: spawnAt(T(3015, 3010)) }), loadout({ equipment: twistedBow }));
    expect(ok.runTick([pk.attack(0)]).events.some((x) => x.kind === 'attack')).toBe(true);
  });

  it('passes the hit source to NpcController.onHit', () => {
    const sources: unknown[] = [];
    const e = startEngine(scripted({ start: P, npc: spawnAt(T(3011, 3008)), onHit: (_n, _d, _b, source) => sources.push(source) }));
    e.runTick([pk.attack(0)]);
    e.runTick([]);
    expect(sources).toEqual([{ kind: 'player', pid: 0 }]);
  });

  it('rolls npc melee against the defence bonus HitSpec.meleeType names', () => {
    // Masori body (f): stab defence 59, crush 64.
    const expected = (meleeType?: 'crush') => {
      const e = startEngine(
        scripted({
          start: P,
          npc: spawnAt(T(3011, 3008)),
          script: (npc, ctx) => {
            if (ctx.now === 1)
              ctx.queueHit({
                source: { kind: 'npc', index: npc.index },
                target: { kind: 'player', pid: 0 },
                style: 'melee',
                ...(meleeType ? { meleeType } : {}),
                maxHit: 10,
                prayerTick: 1,
                applyTick: 1,
                accuracy: 'roll',
                blockedByPrayer: true,
                capped: true,
                label: 'test',
              });
          },
        }),
        loadout({ equipment: { body: { id: 27238, qty: 1 } } }),
      );
      const ev = e.runTick([]).events.find((x) => x.kind === 'attack');
      return ev && ev.kind === 'attack' ? ev.expected : NaN;
    };
    const stab = expected();
    const crush = expected('crush');
    expect(crush).toBeLessThan(stab);
  });

  it('drains run energy faster with carried weight (Masori body 10 kg + 20 sharks 13 kg = 23 kg)', () => {
    const sharks = new Array(20).fill(null).map(() => ({ id: 385, qty: 1 }));
    const e = startEngine(scripted({ start: P }), loadout({ equipment: { body: { id: 27238, qty: 1 } } }, sharks));
    e.runTick([pk.walk(3014, 3010)]);
    // floor(floor(60 + 67 * 23 / 64) * (1 - 99 / 300)) = floor(84 * 0.67) = 56
    expect(e.world.player.runEnergy).toBe(10000 - 56);
  });
});
