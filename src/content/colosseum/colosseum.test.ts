// The Colosseum waves (docs/bosses/colosseum.md) on the real engine over a mask of the arena.

import { describe, expect, it } from 'vitest';
import type { Area, CombatEvent, Encounter, EncounterContext, HitSpec, InputPacket, NpcController, NpcState, Tile, TickReport } from '../../shared';
import { createEngine, createItemTables } from '../../engine';
import { collisionFromMask } from '../../engine/collision';
import { createRng } from '../../engine/rng';
import { NO_ASSETS } from '../../engine/state';
import { SEQ as SOL_SEQ } from '../sol/data';
import {
  BEES, BLASPHEMY_DRAIN, DEATH_TICKS, FIRST_ATTACK_DELAY, INTERMISSION_DELAY, JAVELIN, LAST_WAVE, MANTICORE, MINIMUS, MINOTAUR, MONSTERS, PLAYER_START, monsterSpawn,
  REINFORCEMENT_DELAY, SHAMAN, SHOCKWAVE, SPAWN_POINTS, SPOT, WAVE_START_DELAY, WAVES, WARBAND, local, localOf, type Kind,
} from './data';
import { buildOffer, reinforcementKinds, reinforcementSpawns, waveKinds, waveSpawns } from './waves';
import type { ColosseumState } from './fight';
import { colosseumEncounter } from '.';

/** The arena floor: x 17..46, y 19..50 of the map square, four 3x3 pillars (CACHE collision dump of region 7216). */
function arena() {
  const rows: string[] = [];
  const pillar = (x: number, y: number): boolean => [24, 39].some((px) => x >= px && x <= px + 2) && [26, 41].some((py) => y >= py && y <= py + 2);
  for (let y = 56; y >= 14; y--) {
    let r = '';
    for (let x = 12; x <= 52; x++) r += x >= 17 && x <= 46 && y >= 19 && y <= 50 && !pillar(x, y) ? '.' : '#';
    rows.push(r);
  }
  return collisionFromMask(rows, local(12, 14).x, local(12, 14).y);
}

type Inst = ReturnType<Encounter['create']> & { state: ColosseumState };
type Queued = { tick: number; spec: HitSpec };

function start(options: Record<string, boolean | string | number> = {}, extra: Partial<EncounterContext> = {}, seed = 1, preset = 0) {
  let ctx!: EncounterContext;
  let inst!: Inst;
  const queued: Queued[] = [];
  const enc: Encounter = {
    ...colosseumEncounter,
    create: (c) => {
      ctx = new Proxy(c, {
        get(target, prop, recv) {
          if (prop === 'queueHit') return (hit: HitSpec) => (queued.push({ tick: target.now, spec: hit }), target.queueHit(hit));
          if (prop === 'queueHitIf') return (hit: HitSpec, f: () => boolean) => (queued.push({ tick: target.now, spec: hit }), target.queueHitIf(hit, f));
          if (prop in extra) return extra[prop as keyof EncounterContext];
          return Reflect.get(target, prop, recv);
        },
      });
      inst = colosseumEncounter.create(ctx) as Inst;
      const wrap = (ctl: NpcController | undefined): NpcController | undefined =>
        ctl && {
          ...ctl,
          tick: (n) => ctl.tick(n, ctx), onHit: (n, d, b, _c, src) => ctl.onHit?.(n, d, b, ctx, src), onDeath: (n) => ctl.onDeath?.(n, ctx),
        };
      return {
        ...inst, onTickStart: () => inst.onTickStart!(ctx), controller: (n: NpcState) => wrap(inst.controller(n)), status: () => inst.status(ctx),
        practice: (id: string) => inst.practice!(id, ctx), onPlayerHit: (d: number, l: string) => inst.onPlayerHit!(d, l, ctx),
      };
    },
  };
  const engine = createEngine();
  const loadout = colosseumEncounter.info.presets[preset]!;
  engine.start({ encounter: enc, options: { invincible: true, offers: false, ...options }, loadout, collision: arena(), items: createItemTables(), assets: NO_ASSETS, seed });
  const kinds = (): Kind[] => [...inst.state.mons.values()].map((m) => m.kind);
  return { engine, ctx: () => ctx, s: () => inst.state, inst: () => inst, queued, kinds };
}

const run = (e: ReturnType<typeof createEngine>, ticks: number): TickReport[] => Array.from({ length: ticks }, () => e.runTick([]));
const runTo = (e: ReturnType<typeof createEngine>, to: number): TickReport[] => {
  const out: TickReport[] = [];
  while (e.world.tick < to) out.push(e.runTick([]));
  return out;
};
const msgs = (e: ReturnType<typeof createEngine>) => e.snapshot().chat.map((c) => c.text);
const hitsOnPlayer = (rs: TickReport[]) =>
  rs.flatMap((r) => r.events).filter((ev): ev is Extract<CombatEvent, { kind: 'hit' }> => ev.kind === 'hit' && ev.target.kind === 'player');
const PLAYER = { kind: 'player', pid: 0 } as const;
const killAll = (s: ReturnType<typeof start>): void => {
  for (const m of [...s.s().mons.values()]) s.ctx().damageNpc(m.npc, m.npc.hp, PLAYER);
};
const byLabel = (q: Queued[], label: string) => q.filter((x) => x.spec.label === label);

describe('waves (wiki Fortis_Colosseum/Strategies)', () => {
  it('has the eleven compositions and reinforcements of the wiki', () => {
    expect(LAST_WAVE).toBe(11);
    const counts = (w: number) => Object.fromEntries(['shaman', 'javelin', 'manticore', 'shockwave'].map((k) => [k, waveKinds(w).filter((x) => x === k).length]));
    expect(counts(1)).toEqual({ shaman: 1, javelin: 0, manticore: 0, shockwave: 0 });
    expect(counts(3)).toEqual({ shaman: 1, javelin: 2, manticore: 0, shockwave: 0 });
    expect(counts(4)).toEqual({ shaman: 1, javelin: 0, manticore: 1, shockwave: 0 });
    expect(counts(6)).toEqual({ shaman: 1, javelin: 2, manticore: 1, shockwave: 0 });
    expect(counts(7)).toEqual({ shaman: 0, javelin: 1, manticore: 1, shockwave: 1 });
    expect(counts(9)).toEqual({ shaman: 0, javelin: 1, manticore: 2, shockwave: 0 });
    expect(counts(11)).toEqual({ shaman: 0, javelin: 1, manticore: 2, shockwave: 1 });
    expect(reinforcementKinds(1)).toEqual(['jaguar']);
    expect(reinforcementKinds(4)).toEqual(['shaman', 'jaguar']);
    expect(reinforcementKinds(7)).toEqual(['minotaur']);
    expect(reinforcementKinds(11)).toEqual(['minotaur', 'shaman']);
  });

  it('Dynamic Duo doubles the shockwave colossus', () => {
    expect(waveKinds(7, true).filter((k) => k === 'shockwave')).toHaveLength(2);
    expect(waveKinds(9, true).filter((k) => k === 'shockwave')).toHaveLength(0);
  });

  it('places the warband by the recorded offsets and keeps monsters off spawn points near the player', () => {
    const rng = createRng(7);
    const player = PLAYER_START;
    for (let w = 1; w <= LAST_WAVE; w++) {
      const placed = waveSpawns(w, player, rng, { warband: true, quartet: false, dynamicDuo: false });
      const a = localOf(placed.find((p) => p.kind === 'archer')!.tile);
      const se = localOf(placed.find((p) => p.kind === 'seer')!.tile);
      const b = localOf(placed.find((p) => p.kind === 'berserker')!.tile);
      expect(se).toEqual([a[0] + 2, a[1]]);
      expect(b).toEqual([a[0] + 1, a[1] + 1]);
      expect(a[0] >= 28 && a[0] <= 34 && a[1] >= 33 && a[1] <= 39).toBe(true);
      const [px, py] = localOf(player);
      for (const p of placed.filter((x) => !['archer', 'seer', 'berserker'].includes(x.kind))) {
        const [x, y] = localOf(p.tile);
        expect(SPAWN_POINTS.some(([sx, sy]) => sx === x && sy === y)).toBe(true);
        expect(Math.max(Math.abs(x - px), Math.abs(y - py))).toBeGreaterThan(4);
      }
      expect(placed).toHaveLength(3 + waveKinds(w).length);
    }
  });

  it('Quartet adds a fourth warbander one south-east of the archer', () => {
    const placed = waveSpawns(1, PLAYER_START, createRng(3), { warband: true, quartet: true, dynamicDuo: false });
    const band = placed.filter((p) => ['archer', 'seer', 'berserker'].includes(p.kind));
    expect(band).toHaveLength(4);
    const a = localOf(placed.find((p) => p.kind === 'archer' && p.role === 'archer')!.tile);
    expect(localOf(placed.find((p) => p.role === 'quartet')!.tile)).toEqual([a[0] + 1, a[1] - 1]);
  });

  it('reinforcements stand in the north row (y 48) from y >= 34, else the south row; each on its own x of 31-33', () => {
    const xs = new Set<number>();
    for (let seed = 1; seed <= 30; seed++) {
      const north = reinforcementSpawns(10, local(23, 34), createRng(seed));
      const tiles = north.map((p) => localOf(p.tile));
      expect(tiles.every(([, y]) => y === 48)).toBe(true);
      expect(new Set(tiles.map(([x]) => x)).size).toBe(2);
      for (const [x] of tiles) xs.add(x);
    }
    expect([...xs].sort()).toEqual([31, 32, 33]);
    expect(localOf(reinforcementSpawns(10, local(23, 33), createRng(1))[0]!.tile)[1]).toBe(20);
  });
});

describe('a wave run (wave 1)', () => {
  it('places the monsters WAVE_START_DELAY ticks after the start, with the warband', () => {
    const s = start();
    runTo(s.engine, WAVE_START_DELAY - 1);
    expect(s.engine.world.npcs.filter((n) => n.spawn.npcId !== MINIMUS.npcId)).toHaveLength(0);
    runTo(s.engine, WAVE_START_DELAY);
    expect(s.s().wave).toBe(1);
    expect(s.kinds().sort()).toEqual(['archer', 'berserker', 'seer', 'shaman']);
    expect(s.engine.world.player.tile).toEqual(PLAYER_START);
    expect(msgs(s.engine)).toContain('<col=ff3045>Wave: 1</col>');
  });

  it('a shaman casts no sooner than 3 ticks after it was placed; the hit lands 3 ticks later (4 from 9 tiles)', () => {
    const s = start({ warband: false, startWave: 1 });
    runTo(s.engine, WAVE_START_DELAY + 40);
    const casts = byLabel(s.queued, 'Serpent shaman magic');
    expect(casts.length).toBeGreaterThan(2);
    expect(casts[0]!.tick).toBeGreaterThanOrEqual(WAVE_START_DELAY + FIRST_ATTACK_DELAY);
    for (const c of casts) {
      expect(c.spec.maxHit).toBe(SHAMAN.maxHit);
      expect(c.spec.style).toBe('magic');
      expect(c.spec.prayerTick).toBe(c.tick);
      expect([3, 4]).toContain(c.spec.applyTick - c.tick);
    }
    for (let i = 1; i < casts.length; i++) expect(casts[i]!.tick - casts[i - 1]!.tick).toBe(MONSTERS.shaman.speed);
    expect(SHAMAN.delay(8)).toBe(3);
    expect(SHAMAN.delay(9)).toBe(4);
  });

  it('reinforcements arrive REINFORCEMENT_DELAY ticks after the monsters, a jaguar claws three times a turn', () => {
    const s = start({ warband: false });
    runTo(s.engine, WAVE_START_DELAY + REINFORCEMENT_DELAY - 1);
    expect(s.kinds()).not.toContain('jaguar');
    runTo(s.engine, WAVE_START_DELAY + REINFORCEMENT_DELAY);
    expect(s.kinds()).toContain('jaguar');
    expect(s.engine.world.npcs.find((n) => n.spawn.npcId === MONSTERS.jaguar.npcId)!.tile.y).toBe(local(0, 20).y);
    s.ctx().placePlayer(local(33, 40));
    runTo(s.engine, WAVE_START_DELAY + REINFORCEMENT_DELAY + 40);
    const claws = byLabel(s.queued, 'Jaguar warrior slash');
    expect(claws.length).toBeGreaterThanOrEqual(3);
    expect(claws.length % 3).toBe(0);
    expect(new Set(claws.map((c) => c.tick)).size).toBe(claws.length / 3);
    expect(claws.every((c) => c.spec.maxHit === 47 && c.spec.applyTick === c.tick && c.spec.meleeType === 'slash')).toBe(true);
  });

  it('a cleared wave ends 1 tick after the last monster is gone, and the next is placed 3 + 5 ticks after the line', () => {
    const s = start({ warband: false, reinforcements: false });
    runTo(s.engine, WAVE_START_DELAY + 1);
    const k = s.engine.world.tick;
    killAll(s);
    runTo(s.engine, k + DEATH_TICKS.shaman);
    expect(s.s().phase).toBe('wave');
    expect(s.s().mons.size).toBe(0);
    runTo(s.engine, k + DEATH_TICKS.shaman + 1);
    expect(s.s().phase).toBe('between');
    expect(s.s().clearedTick).toBe(k + DEATH_TICKS.shaman + 1);
    // 5 ticks since the monsters were placed = 3.0 s (REC 1232: 17 ticks read "0:10.20").
    expect(msgs(s.engine)).toContain('Wave 1 completed! Wave duration: <col=ff3045>0:03.00</col>');
    runTo(s.engine, s.s().clearedTick + INTERMISSION_DELAY + WAVE_START_DELAY - 1);
    expect(s.s().wave).toBe(1);
    runTo(s.engine, s.s().clearedTick + INTERMISSION_DELAY + WAVE_START_DELAY);
    expect(s.s().wave).toBe(2);
    expect(s.kinds().sort()).toEqual(['javelin', 'shaman']);
  });
});

describe('the monsters (wiki monster pages, recordings per data.ts)', () => {
  it('javelin: ranged 48 landing 3 ticks later; every fifth attack lands on the thrown-at tile 6 ticks later ignoring prayer', () => {
    const s = start({ warband: false, startWave: 2, reinforcements: false });
    runTo(s.engine, WAVE_START_DELAY + 60);
    const throws = byLabel(s.queued, 'Javelin Colossus ranged');
    expect(throws.length).toBeGreaterThan(3);
    for (const t of throws) {
      expect(t.spec.maxHit).toBe(JAVELIN.maxHit);
      expect(t.spec.style).toBe('ranged');
      expect(t.spec.applyTick - t.tick).toBe(3);
    }
    const high = byLabel(s.queued, 'Javelin Colossus javelin');
    expect(high.length).toBeGreaterThanOrEqual(1);
    // Queued when the tile is picked, 2 ticks after the throw.
    expect(high[0]!.spec.applyTick - high[0]!.tick).toBe(JAVELIN.landTicks - JAVELIN.aimTicks);
    expect(high[0]!.spec.style).toBe('typeless');
    expect(high[0]!.spec.blockedByPrayer).toBe(false);
    // 4 plain throws, then the high one (WIKI: every fifth attack).
    const all = s.queued.filter((q) => q.spec.label.startsWith('Javelin Colossus')).sort((a, b) => a.tick - b.tick);
    expect(all.slice(0, 5).map((q) => q.spec.label)).toEqual(Array(4).fill('Javelin Colossus ranged').concat(['Javelin Colossus javelin']));
  });

  it('manticore: three orbs on consecutive ticks, ranged / magic then melee, 10 ticks apart, prayer read as they leave', () => {
    const s = start({ warband: false, startWave: 4, reinforcements: false });
    runTo(s.engine, WAVE_START_DELAY + 40);
    const orbs = s.queued.filter((q) => q.spec.label.startsWith('Manticore')).sort((a, b) => a.tick - b.tick);
    expect(orbs.length).toBeGreaterThanOrEqual(6);
    const v1 = orbs.slice(0, 3);
    expect(v1.map((q) => q.tick - v1[0]!.tick)).toEqual([0, 1, 2]);
    expect(v1[2]!.spec.label).toBe('Manticore melee');
    expect(['Manticore ranged', 'Manticore magic']).toContain(v1[0]!.spec.label);
    expect(new Set(v1.map((q) => q.spec.label)).size).toBe(3);
    for (const q of v1) {
      expect(q.spec.prayerTick).toBe(q.tick);
      expect(q.spec.applyTick).toBe(q.tick + MANTICORE.delay);
      expect(q.spec.maxHit).toBe(MANTICORE.max[q.spec.style as 'melee' | 'ranged' | 'magic']);
    }
    // First orb 10 ticks after the charge began, the charge no sooner than S+3 (REC: S+13).
    expect(v1[0]!.tick).toBeGreaterThanOrEqual(WAVE_START_DELAY + FIRST_ATTACK_DELAY + MANTICORE.charge);
    expect(orbs[3]!.tick - v1[0]!.tick).toBe(MANTICORE.charge);
    expect(orbs.slice(3, 6).map((q) => q.spec.label)).toEqual(v1.map((q) => q.spec.label));
  });

  it('shockwave colossus: magic 56, flight 76 + 8 x centre distance, landing floor(flight / 30) ticks after the clap', () => {
    expect([2, 5, 6, 9, 10, 12, 13, 16].map(SHOCKWAVE.delay)).toEqual([3, 3, 4, 4, 5, 5, 6, 6]);
    expect([2, 11, 16].map(SHOCKWAVE.end)).toEqual([92, 164, 204]);
    const s = start({ warband: false, startWave: 7, reinforcements: false });
    runTo(s.engine, WAVE_START_DELAY + 40);
    const claps = byLabel(s.queued, 'Shockwave Colossus magic');
    expect(claps.length).toBeGreaterThan(2);
    for (const c of claps) {
      expect(c.spec.maxHit).toBe(SHOCKWAVE.maxHit);
      expect(c.spec.applyTick - c.tick).toBeGreaterThanOrEqual(2);
    }
    for (let i = 1; i < claps.length; i++) expect(claps[i]!.tick - claps[i - 1]!.tick).toBe(MONSTERS.shockwave.speed);
  });

  it('minotaur: crush 74, hit one tick after the swing with the prayer read then', () => {
    const s = start({ warband: false, startWave: 7, reinforcements: true });
    runTo(s.engine, WAVE_START_DELAY + 1);
    s.ctx().placePlayer(local(33, 40));
    runTo(s.engine, WAVE_START_DELAY + REINFORCEMENT_DELAY);
    for (const o of [...s.s().mons.values()]) if (o.kind !== 'minotaur') s.ctx().damageNpc(o.npc, o.npc.hp, PLAYER);
    runTo(s.engine, WAVE_START_DELAY + REINFORCEMENT_DELAY + 40);
    const m = [...s.s().mons.values()].find((x) => x.kind === 'minotaur')!;
    expect(m).toBeDefined();
    const swings = byLabel(s.queued, 'Minotaur crush');
    expect(swings.length).toBeGreaterThanOrEqual(1);
    for (const w of swings) {
      expect(w.spec.maxHit).toBe(MINOTAUR.maxHit);
      expect(w.spec.applyTick).toBe(w.tick + 1);
      expect(w.spec.prayerTick).toBe(w.tick + 1);
      expect(w.spec.meleeType).toBe('crush');
    }
  });

  it('minotaur heals a monster below 75% to full while the player is out of its melee reach', () => {
    const s = start({ warband: false, startWave: 7, reinforcements: false });
    runTo(s.engine, WAVE_START_DELAY);
    const ctx = s.ctx();
    const minotaur = ctx.spawnNpc({ ...{ npcId: MONSTERS.minotaur.npcId, name: 'Minotaur', combatLevel: 318, size: 3, standSeq: -1, walkSeq: -1, orientation: 0, combat: MONSTERS.minotaur.combat }, tile: local(36, 43) });
    s.s().mons.set(minotaur.index, { npc: minotaur, kind: 'minotaur', spawnTick: s.engine.world.tick, nextAttack: s.engine.world.tick, deathTick: -1, attacks: 0, order: null, shown: [], volleyTick: null });
    const other = [...s.s().mons.values()].find((m) => m.kind === 'javelin')!;
    ctx.moveNpc(other.npc, local(33, 44), 'teleport');
    ctx.setNpcHp(other.npc, 40);
    runTo(s.engine, s.engine.world.tick + 3);
    expect(s.engine.world.npc(other.npc.index)!.hp).toBe(other.npc.maxHp);
  });

  it('warband: attack ticks 3 (berserker), 4 (seer), 5 (archer) after the spawn and every 6, hits land one tick later, max 29 / 12 / 14', () => {
    expect(WARBAND.first).toMatchObject({ berserker: 3, seer: 4, archer: 5 });
    expect(WARBAND.every).toBe(6);
    const s = start({ reinforcements: false });
    runTo(s.engine, WAVE_START_DELAY + 40);
    const first: Record<string, number> = { 'Fremennik warband berserker': 3, 'Fremennik warband seer': 4, 'Fremennik warband archer': 5 };
    const max: Record<string, number> = { 'Fremennik warband berserker': 29, 'Fremennik warband seer': 12, 'Fremennik warband archer': 14 };
    const band = s.queued.filter((q) => q.spec.label.startsWith('Fremennik warband'));
    expect(band.length).toBeGreaterThan(3);
    for (const q of band) {
      expect((q.tick - WAVE_START_DELAY - first[q.spec.label]!) % 6).toBe(0);
      expect(q.spec.applyTick).toBe(q.tick + 1);
      expect(q.spec.maxHit).toBe(max[q.spec.label]);
      expect(q.spec).toMatchObject({ accuracy: 'roll', hitChance: WARBAND.hitChance });
    }
  });

  it('a monster stays DEATH_TICKS after its kill and the manticore one tick longer', () => {
    expect(DEATH_TICKS.manticore).toBe(DEATH_TICKS.shaman + 1);
    const s = start({ warband: false, startWave: 4, reinforcements: false });
    runTo(s.engine, WAVE_START_DELAY + 2);
    const m = [...s.s().mons.values()].find((x) => x.kind === 'manticore')!;
    const k = s.engine.world.tick;
    s.ctx().damageNpc(m.npc, m.npc.hp, PLAYER);
    runTo(s.engine, k + DEATH_TICKS.manticore - 1);
    expect(s.engine.world.npc(m.npc.index)).toBeDefined();
    runTo(s.engine, k + DEATH_TICKS.manticore);
    expect(s.engine.world.npc(m.npc.index)).toBeUndefined();
  });

  it('wave monsters block each other, warbanders neither block nor are blocked', () => {
    const s = start({ warband: false, reinforcements: false });
    const c = s.ctx();
    c.spawnNpc(monsterSpawn('jaguar', local(30, 30)));
    const shaman = c.spawnNpc(monsterSpawn('shaman', local(28, 30)));
    const seer = c.spawnNpc(monsterSpawn('seer', local(28, 33)));
    c.spawnNpc(monsterSpawn('jaguar', local(30, 33)));
    for (let i = 0; i < 3; i++) {
      c.stepToward(shaman, local(34, 30));
      c.stepToward(seer, local(34, 33));
    }
    expect(shaman.tile).toEqual(local(29, 30));
    expect(seer.tile).toEqual(local(31, 33));
  });

  it('a warbander walks to its slot even when another monster stands on it', () => {
    const s = start({ reinforcements: false });
    runTo(s.engine, WAVE_START_DELAY + 1);
    const p = s.engine.world.player.tile;
    const [sx, sy] = WARBAND.slot.berserker!;
    const slot = { x: p.x + sx, y: p.y + sy, plane: p.plane };
    const squatter = s.ctx().spawnNpc(monsterSpawn('shaman', slot));
    runTo(s.engine, WAVE_START_DELAY + 20);
    const berserker = [...s.s().mons.values()].find((m) => m.kind === 'berserker')!;
    expect(squatter.tile).toEqual(slot);
    expect(berserker.npc.tile).toEqual(slot);
  });

  it('a size 3 monster walks to the side of the player it is on and stops with its footprint against the player', () => {
    const s = start({ warband: false, reinforcements: false });
    const c = s.ctx();
    const p = s.engine.world.player.tile;
    const minotaur = c.spawnNpc(monsterSpawn('minotaur', { x: p.x + 4, y: p.y + 9, plane: p.plane }));
    for (let i = 0; i < 12; i++) c.stepAgainst(minotaur, p);
    expect(minotaur.tile).toEqual({ x: p.x, y: p.y + 1, plane: p.plane });
    expect(c.stepAgainst(minotaur, p)).toBe(false);
  });

  it('a warbander runs two tiles a tick along the route a player click takes: straight steps before diagonals', () => {
    const s = start({ warband: false, reinforcements: false });
    const c = s.ctx();
    const berserker = c.spawnNpc(monsterSpawn('berserker', local(35, 39)));
    // 13 tiles south and 3 east of its slot it goes south first
    expect(c.walkRoute(berserker, local(38, 26), 2)).toBe(2);
    expect(berserker.tile).toEqual(local(35, 37));
    const next = c.spawnNpc(monsterSpawn('seer', local(38, 27)));
    expect(c.walkRoute(next, local(38, 26), 2)).toBe(1);
    expect(c.walkRoute(next, local(38, 26), 2)).toBe(0);
  });

  it('a monster sights the player along one ray from the player to its footprint, not by the tile pair search', () => {
    const s = start({ warband: false, reinforcements: false });
    const col = s.engine.world.collision as { hasLineOfSight: (a: Area, b: Area) => boolean; hasSightRay: (a: Area, b: Area) => boolean };
    const rays: [Area, Area][] = [];
    col.hasLineOfSight = () => false;
    col.hasSightRay = (from, to) => (rays.push([from, to]), true);
    runTo(s.engine, WAVE_START_DELAY + 40);
    expect(byLabel(s.queued, 'Serpent shaman magic').length).toBeGreaterThan(0);
    expect(rays.length).toBeGreaterThan(0);
    for (const [from] of rays) expect(from).toMatchObject({ ...s.engine.world.player.tile, size: 1 });
  });
});

describe('the modifier offer (wiki Fortis_Colosseum/Modifiers)', () => {
  it('wave 1 offers Blasphemy, Relentless and Frailty; picking one places the wave 5 ticks later', () => {
    const s = start({ offers: true });
    expect(s.s().phase).toBe('offer');
    expect(s.s().offer.map((o) => o.id)).toEqual(['blasphemy', 'relentless', 'frailty']);
    expect(msgs(s.engine).some((m) => m.startsWith('1. Blasphemy'))).toBe(true);
    runTo(s.engine, 10);
    expect(s.s().wave).toBe(0);
    s.inst().practice!('pick2', s.ctx());
    const k = s.engine.world.tick;
    expect(s.s().levels.relentless).toBe(1);
    expect(s.s().levels.blasphemy).toBe(0);
    runTo(s.engine, k + WAVE_START_DELAY - 1);
    expect(s.s().wave).toBe(0);
    runTo(s.engine, k + WAVE_START_DELAY);
    expect(s.s().wave).toBe(1);
  });

  it('later offers lead with upgrades of what was taken, then new ones; Dynamic Duo only from wave 7', () => {
    const levels = { blasphemy: 1, relentless: 2, frailty: 0, doom: 0, myopia: 0, volatility: 0, bees: 0, quartet: 0, mantimayhem: 0, reentry: 0, dynamicduo: 0 };
    const rng = createRng(5);
    for (let i = 0; i < 20; i++) {
      const offer = buildOffer(levels, 2, rng);
      expect(offer).toHaveLength(3);
      expect(offer.slice(0, 2).map((o) => o.id).sort()).toEqual(['blasphemy', 'relentless']);
      expect(offer.find((o) => o.id === 'relentless')!.level).toBe(3);
      expect(offer.some((o) => o.id === 'dynamicduo')).toBe(false);
    }
    const seen = new Set<string>();
    for (let i = 0; i < 80; i++) buildOffer(levels, 7, rng).forEach((o) => seen.add(o.id));
    expect(seen.has('dynamicduo')).toBe(true);
  });

  it('Minimus appears 3 ticks after the line, north of the player', () => {
    const s = start({ offers: true, startWave: 1 });
    s.inst().practice!('pick1', s.ctx());
    runTo(s.engine, s.engine.world.tick + WAVE_START_DELAY);
    killAll(s);
    const k = s.engine.world.tick;
    runTo(s.engine, k + DEATH_TICKS.shaman + 1 + 20);
    expect(s.s().phase).toBe('offer');
    const m = s.engine.world.npcs.find((n) => n.spawn.npcId === MINIMUS.npcId)!;
    expect(m.tile).toEqual({ ...s.engine.world.player.tile, y: s.engine.world.player.tile.y + 1 });
    expect(s.s().log.find((l) => l.what === 'offer 2')!.tick).toBe(s.s().clearedTick + INTERMISSION_DELAY);
  });
});

describe('modifiers', () => {
  it('Relentless adds its max hit bonus to every monster attack and III skips the accuracy roll', () => {
    const base = start({ warband: false, mod_relentless: 'Off' });
    runTo(base.engine, WAVE_START_DELAY + 30);
    expect(byLabel(base.queued, 'Serpent shaman magic')[0]!.spec).toMatchObject({ maxHit: 28, accuracy: 'roll' });
    const r3 = start({ warband: false, mod_relentless: 'III' });
    runTo(r3.engine, WAVE_START_DELAY + 30);
    expect(byLabel(r3.queued, 'Serpent shaman magic')[0]!.spec).toMatchObject({ maxHit: 34, accuracy: 'always' });
    const r2 = start({ warband: false, mod_relentless: 'II' });
    runTo(r2.engine, WAVE_START_DELAY + 30);
    expect(byLabel(r2.queued, 'Serpent shaman magic')[0]!.spec).toMatchObject({ maxHit: 31, defenceBypass: 0.66 });
    const r1 = start({ warband: false, mod_relentless: 'I' });
    runTo(r1.engine, WAVE_START_DELAY + 30);
    expect(byLabel(r1.queued, 'Serpent shaman magic')[0]!.spec).toMatchObject({ maxHit: 29, defenceBypass: 0.33 });
    expect(byLabel(base.queued, 'Serpent shaman magic')[0]!.spec.defenceBypass).toBeUndefined();
    expect(byLabel(r3.queued, 'Serpent shaman magic')[0]!.spec.defenceBypass).toBeUndefined();
  });

  it('Blasphemy drains its level in prayer points per 5 damage of a hit', () => {
    const drained: number[] = [];
    const s = start({ mod_blasphemy: 'II' }, { drainPrayer: (n: number) => void drained.push(n) });
    runTo(s.engine, WAVE_START_DELAY + 1);
    s.inst().onPlayerHit!(14, 'x', s.ctx());
    s.inst().onPlayerHit!(50, 'x', s.ctx());
    expect(drained).toEqual([2 * 2, 2 * 10]);
    expect(BLASPHEMY_DRAIN).toEqual([0, 1, 2, 3]);
  });

  it('Doom kills at its stack limit and the stacks reset when the wave is cleared', () => {
    const reasons: string[] = [];
    const s = start({ mod_doom: 'III', warband: false, reinforcements: false }, { killPlayer: (r: string) => void reasons.push(r) });
    runTo(s.engine, WAVE_START_DELAY + 1);
    for (let i = 0; i < 4; i++) s.inst().onPlayerHit!(5, 'x', s.ctx());
    expect(reasons).toEqual([]);
    expect(s.s().doomStacks).toBe(4);
    s.inst().onPlayerHit!(0, 'x', s.ctx());
    expect(s.s().doomStacks).toBe(4);
    s.inst().onPlayerHit!(5, 'x', s.ctx());
    expect(reasons).toEqual(['Doom']);
    killAll(s);
    runTo(s.engine, s.engine.world.tick + DEATH_TICKS.shaman + 1);
    expect(s.s().doomStacks).toBe(0);
  });

  it('Frailty and Myopia change the player at the start of the run', () => {
    const mods: { maxHitpoints?: number; attackRangeDelta?: number }[] = [];
    start({ mod_frailty: 'II', mod_myopia: 'III' }, { modifyPlayer: (m: { maxHitpoints?: number; attackRangeDelta?: number }) => void mods.push(m) });
    expect(mods).toEqual([{ maxHitpoints: 79 }, { attackRangeDelta: -6 }]);
  });

  it('Volatility: a dead monster explodes on the tick it is gone, hurting 16-25 within 1 tile (2 at level II)', () => {
    const s = start({ warband: false, reinforcements: false, mod_volatility: 'I' });
    runTo(s.engine, WAVE_START_DELAY + 1);
    const m = [...s.s().mons.values()][0]!;
    const k = s.engine.world.tick;
    s.ctx().moveNpc(m.npc, { x: s.engine.world.player.tile.x + 1, y: s.engine.world.player.tile.y, plane: 0 }, 'teleport');
    s.ctx().damageNpc(m.npc, m.npc.hp, PLAYER);
    runTo(s.engine, k + DEATH_TICKS.shaman - 1);
    expect(byLabel(s.queued, 'Volatility')).toHaveLength(0);
    runTo(s.engine, k + DEATH_TICKS.shaman);
    const v = byLabel(s.queued, 'Volatility');
    expect(v).toHaveLength(1);
    expect(v[0]!.tick).toBe(k + DEATH_TICKS.shaman);
    expect(v[0]!.spec).toMatchObject({ minHit: 16, maxHit: 25, style: 'typeless', blockedByPrayer: false });
    expect(s.engine.snapshot().mapAnims.some((a) => a.spotAnimId === SPOT.explosion.human)).toBe(true);
  });

  it('Mantimayhem I fires two hits per orb', () => {
    const s = start({ warband: false, startWave: 4, reinforcements: false, mod_mantimayhem: 'I' });
    runTo(s.engine, WAVE_START_DELAY + 30);
    const orbs = s.queued.filter((q) => q.spec.label.startsWith('Manticore'));
    expect(orbs.length % 6).toBe(0);
    expect(new Set(orbs.slice(0, 2).map((q) => q.tick)).size).toBe(1);
  });

  it('Quartet adds a fourth warbander to the wave; Dynamic Duo a second shockwave colossus', () => {
    const q = start({ mod_quartet: true, reinforcements: false });
    runTo(q.engine, WAVE_START_DELAY);
    expect(q.kinds().filter((k) => ['archer', 'seer', 'berserker'].includes(k))).toHaveLength(4);
    const d = start({ startWave: 7, mod_dynamicduo: true, reinforcements: false });
    runTo(d.engine, WAVE_START_DELAY);
    expect(d.kinds().filter((k) => k === 'shockwave')).toHaveLength(2);
  });

  it('Bees! spawn one swarm per level, 15-20 unblockable under the player', () => {
    const s = start({ warband: false, reinforcements: false, mod_bees: 'II' });
    runTo(s.engine, WAVE_START_DELAY);
    const bees = s.engine.world.npcs.filter((n) => n.spawn.name === 'Bee swarm');
    expect(bees).toHaveLength(2);
    s.ctx().moveNpc(bees[0]!, s.engine.world.player.tile, 'teleport');
    runTo(s.engine, s.engine.world.tick + 1);
    const sting = byLabel(s.queued, 'Bee swarm');
    expect(sting[0]!.spec).toMatchObject({ minHit: BEES.min, maxHit: BEES.max, blockedByPrayer: false });
  });

  it('Reentry: the javelin thrown high leaves molten sand that burns 6-8 from the next tick', () => {
    const s = start({ warband: false, startWave: 2, reinforcements: false, mod_reentry: 'I' });
    runTo(s.engine, WAVE_START_DELAY + 60);
    expect(s.s().log.length).toBeGreaterThan(0);
    const burns = byLabel(s.queued, 'Molten sand');
    expect(burns.length).toBeGreaterThan(0);
    expect(burns[0]!.spec).toMatchObject({ minHit: 6, maxHit: 8, blockedByPrayer: false });
  });
});

describe('recorded details (docs/bosses/colosseum.md 3)', () => {
  type Rec = { tick: number; what: string; args: unknown[] };
  /** Render-only ctx calls recorded with their tick (and not drawn). */
  function recording(options: Record<string, boolean | string | number>, seed = 1) {
    const log: Rec[] = [];
    let now = 0;
    const rec = (what: string) => (...args: unknown[]) => void log.push({ tick: now, what, args });
    const s = start(options, { sound: rec('sound'), projectile: rec('projectile'), spotAnim: rec('spotAnim'), mapAnim: rec('mapAnim') } as Partial<EncounterContext>, seed);
    const step = (to: number): void => {
      while (s.engine.world.tick < to) {
        now = s.engine.world.tick + 1;
        s.engine.runTick([]);
      }
    };
    return { ...s, log, step };
  }
  const centreDistance = (n: NpcState, t: Tile): number => Math.max(Math.abs(t.x - (n.tile.x + 1)), Math.abs(t.y - (n.tile.y + 1)));

  it('shockwave flight and synth from its centre tile: 76 + 8 x distance, splat floor(end / 30) later', () => {
    const r = recording({ warband: false, startWave: 7, reinforcements: false });
    const claps: { tick: number; end: number; d: number }[] = [];
    while (r.engine.world.tick < WAVE_START_DELAY + 40) {
      const before = r.log.length;
      r.step(r.engine.world.tick + 1);
      const sw = [...r.s().mons.values()].find((m) => m.kind === 'shockwave');
      for (const e of r.log.slice(before)) {
        const p = e.args[0] as { spotAnimId?: number; endCycle?: number };
        if (e.what === 'projectile' && p.spotAnimId === SPOT.shockwave && sw) claps.push({ tick: e.tick, end: p.endCycle!, d: centreDistance(sw.npc, r.engine.world.player.tile) });
      }
    }
    expect(claps.length).toBeGreaterThan(2);
    for (const c of claps) {
      expect(c.end).toBe(76 + 8 * c.d);
      expect(r.log.some((e) => e.what === 'sound' && e.tick === c.tick && e.args[0] === SHOCKWAVE.sound && e.args[1] === c.end)).toBe(true);
    }
    for (const q of byLabel(r.queued, 'Shockwave Colossus magic')) expect(q.spec.applyTick - q.tick).toBe(Math.floor(claps.find((c) => c.tick === q.tick)!.end / 30));
  });

  it('shaman: impact and synth 8339 (delayed by the flight) come only with an accurate roll', () => {
    const always = recording({ warband: false, reinforcements: false, mod_relentless: 'III' });
    always.step(WAVE_START_DELAY + 40);
    const casts = byLabel(always.queued, 'Serpent shaman magic').length;
    const sounds = always.log.filter((e) => e.what === 'sound' && e.args[0] === SHAMAN.sound);
    expect(casts).toBeGreaterThan(3);
    expect(sounds).toHaveLength(casts);
    expect(always.log.filter((e) => e.what === 'spotAnim' && e.args[1] === SPOT.shaman.impact)).toHaveLength(casts);
    for (const snd of sounds) expect([80, 83, 87, 91, 95, 99, 103, 107]).toContain(snd.args[1]);
  });

  it('high javelin: aimed at the tile the player held at the end of the next tick, marked 3 ticks after the throw, lands at 6', () => {
    const r = recording({ warband: false, startWave: 2, reinforcements: false });
    const a = local(30, 24);
    const b = local(31, 24);
    let thrown = -1;
    while (thrown < 0 && r.engine.world.tick < WAVE_START_DELAY + 80) {
      r.step(r.engine.world.tick + 1);
      if (r.log.some((e) => e.what === 'spotAnim' && e.tick === r.engine.world.tick && e.args[1] === SPOT.javelinHigh.launch)) thrown = r.engine.world.tick;
      else r.ctx().placePlayer(local(30, 25));
    }
    expect(thrown).toBeGreaterThan(0);
    r.ctx().placePlayer(a);
    r.step(thrown + 1);
    r.ctx().placePlayer(b);
    r.step(thrown + JAVELIN.landTicks);
    expect(r.s().javelins.at(-1)).toEqual({ tile: b, land: thrown + JAVELIN.landTicks });
    const at = (what: string, id: number) => r.log.filter((e) => e.what === what && (e.args[1] === id || e.args[0] === id)).map((e) => e.tick);
    expect(at('mapAnim', SPOT.javelinHigh.shadow)).toEqual([thrown + 3]);
    expect(at('mapAnim', SPOT.javelinHigh.falling)).toEqual([thrown + 3]);
    expect(at('sound', JAVELIN.landSound)).toEqual([thrown + 3]);
    expect(at('mapAnim', SPOT.javelinHigh.blast)).toEqual([thrown + 6]);
    const high = byLabel(r.queued, 'Javelin Colossus javelin').at(-1)!;
    expect(high.spec).toMatchObject({ applyTick: thrown + 6, minHit: 15, maxHit: 40 });
  });

  it('manticore: held orbs re-sent every tick of the charge, two on the throw tick; a Mantimayhem copy leaves at cycle 5', () => {
    const r = recording({ warband: false, startWave: 4, reinforcements: false, mod_mantimayhem: 'I' });
    r.step(WAVE_START_DELAY + 40);
    const m = [...r.s().mons.values()].find((x) => x.kind === 'manticore')!;
    const orbIds = Object.values(SPOT.orb);
    const held = (t: number) => r.log.filter((e) => e.what === 'spotAnim' && e.tick === t && (e.args[0] as { index?: number }).index === m.npc.index && orbIds.includes(e.args[1] as number)).length;
    const throws = r.log.filter((e) => e.what === 'sound' && e.args[0] === MANTICORE.sound).map((e) => e.tick);
    expect(throws.length).toBeGreaterThanOrEqual(2);
    const t = throws[1]!;
    expect([t - 5, t - 4, t - 3, t - 2, t - 1, t].map(held)).toEqual([1, 2, 3, 3, 3, 2]);
    const first = r.log.filter((e) => e.what === 'projectile' && e.tick === t && orbIds.includes((e.args[0] as { spotAnimId: number }).spotAnimId));
    expect(first.map((e) => (e.args[0] as { startCycle: number }).startCycle)).toEqual([0, MANTICORE.flight.extraStart]);
  });

  it('a Quartet extra attacks on its own role tick; the minotaur heal graphic sits at 64 on a shaman', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s = start({ mod_quartet: true, reinforcements: false }, {}, seed);
      runTo(s.engine, WAVE_START_DELAY + 40);
      const first: Record<string, number> = { 'Fremennik warband berserker': 3, 'Fremennik warband seer': 4, 'Fremennik warband archer': 5 };
      for (const q of s.queued.filter((x) => x.spec.label.startsWith('Fremennik warband'))) expect((q.tick - WAVE_START_DELAY - first[q.spec.label]!) % 6).toBe(0);
    }
    expect(MINOTAUR.healHeight(1)).toBe(64);
    expect(MINOTAUR.healHeight(3)).toBe(128);
    expect(DEATH_TICKS.shockwave).toBe(4);
  });

  it('lists every synth the waves send in the manifest', () => {
    expect(colosseumEncounter.assets({}).sounds).toEqual(expect.arrayContaining([8339, 8348, 8356, 8382, 599, 5774, 7961]));
  });
});

describe('module', () => {
  it('has 28-slot presets, and its lobby npc, arena and every monster in the asset manifest', () => {
    for (const p of colosseumEncounter.info.presets) expect(p.inventory).toHaveLength(28);
    const a = colosseumEncounter.assets({});
    expect(a.npcs).toContain(colosseumEncounter.info.lobbyNpcId);
    expect(a.npcs).toEqual(expect.arrayContaining(Object.values(MONSTERS).map((m) => m.npcId)));
    expect(a.regions).toContain(7216);
    expect(colosseumEncounter.regions({})).toEqual([7216]);
  });
});

describe('Sol Heredit takes over after wave 11', () => {
  it('a pick after wave 11 hands over to his fight with the run modifiers as his tiers', () => {
    const s = start({ offers: true, startWave: 12, mod_relentless: 'II' });
    expect(s.s().phase).toBe('sol');
    const names = s.engine.world.npcs.map((n) => n.spawn.name);
    expect(names).toContain('Sol Heredit');
    expect(s.engine.world.npcs.some((n) => n.spawn.npcId === MONSTERS.shaman.npcId)).toBe(false);
  });

  it('runs every wave to a kill, takes a modifier between them and ends with Sol dead (won)', () => {
    const s = start({ offers: true, intro: false });
    for (let w = 1; w <= LAST_WAVE; w++) {
      expect(s.s().phase).toBe('offer');
      s.inst().practice!('pick1', s.ctx());
      runTo(s.engine, s.engine.world.tick + WAVE_START_DELAY);
      expect(s.s().wave).toBe(w);
      killAll(s);
      let guard = 0;
      while (s.s().phase !== 'offer' && s.s().phase !== 'sol' && guard++ < 40) run(s.engine, 1);
    }
    expect(s.s().phase).toBe('offer');
    s.inst().practice!('pick1', s.ctx());
    expect(s.s().phase).toBe('sol');
    const sol = s.engine.world.npcs.find((n) => n.spawn.name === 'Sol Heredit')!;
    expect(sol).toBeDefined();
    run(s.engine, 8);
    s.ctx().damageNpc(sol, sol.hp, PLAYER);
    let last: TickReport | undefined;
    for (let i = 0; i < 30 && last?.status !== 'won'; i++) last = s.engine.runTick([]);
    expect(last!.status).toBe('won');
    expect((s.s().sol as unknown as { state: { deathTick: number } }).state.deathTick).toBeGreaterThan(0);
    expect(SOL_SEQ.death).toBe(10888);
  });
});

describe('warband weakness (wiki Fremennik_warband_archer / _seer / _berserker)', () => {
  /** The damage of every player hit on the first warband member of `kind`, attacking it until it dies. */
  const hitsOn = (preset: number, kind: Kind, seed: number): number[] => {
    const s = start({ startWave: 1, reinforcements: false }, {}, seed, preset);
    runTo(s.engine, s.engine.world.tick + WAVE_START_DELAY);
    const idx = [...s.s().mons.values()].find((m) => m.kind === kind)!.npc.index;
    const out: number[] = [];
    for (let i = 0; i < 200 && out.length < 12; i++) {
      const target = s.engine.world.npcs.find((n) => n.index === idx);
      if (!target || target.dead) break;
      const packets: InputPacket[] = s.engine.world.player.interaction?.npcIndex !== idx ? [{ kind: 'opnpc', index: idx, op: 2, t: 0, frameId: 0 }] : [];
      for (const ev of s.engine.runTick(packets).events) if (ev.kind === 'hit' && ev.source.kind === 'player' && ev.target.kind === 'npc' && ev.target.index === idx) out.push(ev.damage);
    }
    return out;
  };

  it('the archer takes the largest melee hit every time, the seer the largest ranged hit', () => {
    const meleeOnArcher = [1, 2, 3, 4, 5, 6].map((seed) => hitsOn(2, 'archer', seed)[0]!);
    expect(new Set(meleeOnArcher).size).toBe(1);
    expect(meleeOnArcher[0]).toBeGreaterThan(0);
    const rangedOnSeer = [1, 2, 3, 4, 5, 6].map((seed) => hitsOn(0, 'seer', seed)[0]!);
    expect(new Set(rangedOnSeer).size).toBe(1);
    expect(rangedOnSeer[0]).toBeGreaterThan(0);
  });

  it('a style that is not its weakness rolls as usual', () => {
    const rangedOnArcher = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((seed) => hitsOn(0, 'archer', seed));
    expect(new Set(rangedOnArcher).size).toBeGreaterThan(1);
  });

  it('each member has one weakness style; specials and other styles are left to the roll', () => {
    const s = start({ startWave: 1, reinforcements: false });
    runTo(s.engine, s.engine.world.tick + WAVE_START_DELAY);
    const attack = (kind: Kind, style: 'melee' | 'ranged' | 'magic', special = false) => {
      const npc = [...s.s().mons.values()].find((m) => m.kind === kind)!.npc;
      return s.inst().controller(npc)?.modifyPlayerAttack?.(npc, { style, special } as never, s.ctx());
    };
    expect(attack('berserker', 'magic')).toEqual({ alwaysHit: true, maxHit: true });
    expect(attack('berserker', 'melee')).toBeUndefined();
    expect(attack('berserker', 'magic', true)).toBeUndefined();
    expect(attack('seer', 'ranged')).toEqual({ alwaysHit: true, maxHit: true });
    expect(attack('archer', 'melee')).toEqual({ alwaysHit: true, maxHit: true });
    expect(attack('archer', 'magic')).toBeUndefined();
  });
});
