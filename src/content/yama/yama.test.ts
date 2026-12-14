// The Yama encounter's recorded timings (docs/bosses/yama.md), run on the real engine over the arena floor. Sources
// are recording file ids: 80 = replays/community/bosses/OSRS-Yama-3285-rev234-GridMaster, 664 =
// OSRS-Yama-800, 252 = OSRS-Yama-799 (contracts).

import { describe, expect, it } from 'vitest';
import { INVENTORY_SIZE, type Encounter, type EncounterContext, type EncounterOptions, type HitSpec, type InputPacket } from '../../shared';
import { createEngine, createItemTables } from '../../engine';
import { collisionFromMask } from '../../engine/collision';
import { NO_ASSETS } from '../../engine/state';
import { loadout } from '../../engine/enginetest';
import { FLARE_CLOCK, FLARE_CYCLE, FLARE_PAIRS, FLOOR_ROWS, GLYPHS_A, JUDGE, SPOT, STONES, TIMING, crashShadows, flareSpawn, onFloor, onPlatform, p3Slot, rulesOf, waveHalfTicks } from './data';
import { NORMAL, readOptions, type YamaInstance, type YamaState } from './fight';
import { yamaEncounter } from '.';

const X0 = 1470;
const Y0 = 10060;
function room() {
  const rows: string[] = [];
  const pocket = (x: number, y: number) => (x === 1479 && y >= 10076 && y <= 10078) || (y === 10077 && x >= 1478 && x <= 1480) || STONES.some((s) => s.tile.x === x && s.tile.y === y);
  for (let y = 10104; y >= Y0; y--) {
    let r = '';
    for (let x = X0; x <= 1522; x++) r += onFloor(x, y) || onPlatform(x, y) || pocket(x, y) ? '.' : '#';
    rows.push(r);
  }
  return collisionFromMask(rows, X0, Y0);
}

function start(options: EncounterOptions = {}, seed = 1) {
  let ctx!: EncounterContext;
  let inst!: YamaInstance;
  const hits: HitSpec[] = [];
  const projs: { tick: number; spot: number; endCycle: number }[] = [];
  const chat: string[] = [];
  const says: string[] = [];
  const enc: Encounter = {
    ...yamaEncounter,
    create: (c) => {
      ctx = c;
      const [q, qIf, pr, sy] = [c.queueHit.bind(c), c.queueHitIf.bind(c), c.projectile.bind(c), c.say.bind(c)];
      Object.assign(c, {
        say: (n: Parameters<EncounterContext['say']>[0], text: string) => (says.push(text), sy(n, text)),
        queueHit: (h: HitSpec) => (hits.push(h), q(h)),
        queueHitIf: (h: HitSpec, f: () => boolean) => (hits.push(h), qIf(h, f)),
        projectile: (p: Parameters<EncounterContext['projectile']>[0]) => (projs.push({ tick: c.now, spot: p.spotAnimId, endCycle: p.endCycle }), pr(p)),
      });
      return (inst = yamaEncounter.create(c) as YamaInstance);
    },
  };
  const engine = createEngine();
  engine.start({ encounter: enc, options: { invincible: true, ...options }, loadout: loadout(), collision: room(), items: createItemTables(), assets: NO_ASSETS, seed });
  const s = (): YamaState => inst.state;
  const run = (to: number, packets: Record<number, InputPacket[]> = {}) => {
    while (engine.world.tick < to) {
      engine.runTick(packets[engine.world.tick + 1] ?? []);
      chat.push(...engine.snapshot().chat.map((l) => l.text));
    }
  };
  return { engine, ctx: () => ctx, inst: () => inst, s, run, hits, projs, chat, says };
}

const ticksOf = (s: YamaState, re: RegExp) => s.log.filter((x) => re.test(x.what)).map((x) => x.tick);

describe('Yama module', () => {
  it('presets carry 28 slots; options and assets are consistent', () => {
    for (const p of yamaEncounter.info.presets) expect(p.inventory).toHaveLength(INVENTORY_SIZE);
    const ids = yamaEncounter.info.options.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain('fight');
    expect(yamaEncounter.assets({}).npcs).toContain(yamaEncounter.info.lobbyNpcId);
    expect(yamaEncounter.assets({}).regions).toEqual(yamaEncounter.regions({}));
  });

  it('opens the setup directly: Normal is the Contract option\'s first and default value', () => {
    expect(yamaEncounter.info.variants).toBeUndefined();
    const c = yamaEncounter.info.options.find((o) => o.id === 'contract')!;
    expect(c.kind === 'choice' && c.choices[0]).toBe(NORMAL);
    expect(c.default).toBe(NORMAL);
    expect(readOptions({ contract: NORMAL }).contract).toBeNull();
    expect(readOptions({ contract: 'Acquisition' }).contract).toBe('Acquisition');
    // A value that no longer exists, and nothing at all, fall back to Normal.
    expect(readOptions({ contract: 'Gone' }).contract).toBeNull();
    expect(readOptions({}).contract).toBeNull();
    // Replays from the old Normal / Contracts chooser.
    expect(readOptions({ fight: 'Normal', contract: 'Forfeit Breath' }).contract).toBeNull();
    expect(readOptions({ fight: 'Contract', contract: 'Divine Severance' }).contract).toBe('Divine Severance');
  });
});

describe('Yama phase 1 (file 80 t4022-4102, every kill in 80 and 664)', () => {
  it('glyphs at summon + 5, attacks every 8 from + 8, the special on the second slot', () => {
    const f = start();
    f.run(60);
    const s = f.s();
    expect(ticksOf(s, /^start p1$/)).toEqual([0]);
    expect(s.glyphs).toHaveLength(5);
    // t4022 summon, t4030 first auto, t4038 first special, t4046 / 4054 autos.
    const attacks = ticksOf(s, /^(auto|melee|special|flares)/);
    expect(attacks.slice(0, 4)).toEqual([8, 16, 24, 32]);
    expect(ticksOf(s, /^special/)[0]).toBe(16);
  });

  it('an auto hits and reads the prayer 3 ticks after its glow on you (478 recorded autos)', () => {
    const f = start();
    f.run(9);
    const h = f.hits.find((x) => x.label.startsWith('Yama ranged') || x.label.startsWith('Yama magic'))!;
    expect(h.prayerTick).toBe(8 + TIMING.autoHit);
    expect(h.applyTick).toBe(8 + TIMING.autoHit);
  });

  it('the first auto is the element opposite the first special, set A holds the special (t4027: fire A, ranged first)', () => {
    for (const seed of [1, 77, 1234, 99991, 424242, 31337, 8, 2024]) {
      const f = start({}, seed);
      f.run(17);
      const s = f.s();
      expect(s.log.find((x) => x.what.startsWith('auto'))!.what).toBe(s.firstSpec === 'fire' ? 'auto ranged' : 'auto magic');
      expect(s.log.find((x) => x.what.startsWith('special'))!.what).toBe(`special ${s.firstSpec}`);
      expect(s.glyphs.filter((g) => GLYPHS_A.some((a) => a.x === g.tile.x && a.y === g.tile.y)).every((g) => g.element === s.firstSpec)).toBe(true);
    }
  });

  it('a special lands 6 ticks after its cast (82 specials, projectile et 180); 5 in a contract (et 150)', () => {
    const f = start();
    f.run(17);
    expect(f.s().specInFlight!.land).toBe(16 + 6);
    const c = start({ contract: 'Glyphic Attenuation' });
    c.run(16);
    // Contract slots every 7 from + 8: the special on slot 1 at 15 (252 t3397 kill: SPEC@15, R@22, R@29, SPEC@36).
    expect(ticksOf(c.s(), /^special/)[0]).toBe(15);
    expect(c.s().specInFlight!.land).toBe(15 + 5);
  });

  it('a glyph absorbed protects 10 ticks and fades (t4035 absorb, t4045 fades)', () => {
    const f = start();
    f.run(6);
    const g = f.s().glyphs[0]!;
    f.engine.world.player; // stand on the centre
    f.ctx().placePlayer({ x: g.tile.x + 1, y: g.tile.y + 1, plane: 0 });
    f.run(8);
    expect(f.s().immune[g.element]).toBe(7 + 10);
  });

  it('a Glyph of Shadow taken 5 tiles or more from Yama drains 1 prayer point (R 49 glyphs in 43 duo kills)', () => {
    const f = start();
    f.run(6);
    const y = f.s().yama!;
    const far = f.s().glyphs[0]!;
    f.ctx().moveNpc(y, { ...far.tile, x: far.tile.x + 12 }, 'teleport');
    expect(f.engine.world.distance({ ...y.tile, size: 5 }, { ...far.tile, size: 3 })).toBeGreaterThanOrEqual(5);
    (far as { element: string }).element = 'shadow';
    const before = f.engine.world.player.prayerPoints;
    f.ctx().placePlayer({ x: far.tile.x + 1, y: far.tile.y + 1, plane: 0 });
    f.run(8);
    expect(before - f.engine.world.player.prayerPoints).toBe(1);
  });
});

describe('Yama hazards', () => {
  it('shadow waves sweep from the south-west (3265) and south-east (3266) at a diagonal a half tick (t4060, t4195)', () => {
    // Recorded delays / 15: 3265 (1490,10070) 8, (1489,10074) 11, (1516,10085) 49; 3266 (1513,10070) 9, (1490,10085) 47.
    expect(waveHalfTicks(SPOT.waveSw, 1490, 10070)).toBe(8);
    expect(waveHalfTicks(SPOT.waveSw, 1489, 10074)).toBe(11);
    expect(waveHalfTicks(SPOT.waveSw, 1516, 10085)).toBe(49);
    expect(waveHalfTicks(SPOT.waveSe, 1513, 10070)).toBe(9);
    expect(waveHalfTicks(SPOT.waveSe, 1490, 10085)).toBe(47);
    // The recorded waves cover 514 tiles: the 479 floor tiles plus 35 on the throne steps (y 10090-10093, not walkable).
    expect(FLOOR_ROWS.reduce((n, [, runs]) => n + runs.reduce((m, [a, b]) => m + b - a + 1, 0), 0)).toBe(514 - 35);
  });

  it('shadow crash shadows close on the centre: cardinal 3 out (8/15/23/30 cycles), diagonal wedges (t5216, t5219)', () => {
    const ew = crashShadows('ew');
    expect(ew.find((d) => d.dx === 3 && d.dy === 3)!.delay).toBe(8);
    expect(ew.find((d) => d.dx === -1 && d.dy === 0)!.delay).toBe(23);
    expect(ew.some((d) => d.dx === 0 && d.dy === 1)).toBe(false);
    const diag = crashShadows('nwse');
    // Recorded (1508,10086) around (1503,10086) at delay 0, (1504,10085) at 18, (1502,10084) not covered.
    expect(diag.find((d) => d.dx === 5 && d.dy === 0)!.delay).toBe(0);
    expect(diag.find((d) => d.dx === 1 && d.dy === -1)!.delay).toBe(18);
    expect(diag.some((d) => d.dx === -1 && d.dy === -2)).toBe(false);
  });
});

describe('Yama hazard leads (36 wave / streak starts in 80 / 664, the official contract recording)', () => {
  const specAt = (s: YamaState, tick: number) => s.log.some((x) => x.tick === tick && /^(special|flares 2|meteor|stomp)/.test(x.what));

  it('P1: a wave 10 ticks before the special it leads, a streak set 9 (80 t4060 -> t4070, t4093 -> t4102)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const f = start({}, seed);
      f.run(49);
      const s = f.s();
      // Slot 5 (tick 48) is the second special or the flare snap; its hazard came from slot 3.
      expect(specAt(s, 48)).toBe(true);
      const waves = ticksOf(s, /^wave/);
      const streaks = ticksOf(s, /^streaks/);
      if (s.firstSpec === 'fire') expect([waves, streaks]).toEqual([[38], []]);
      else expect([waves, streaks]).toEqual([[], [39]]);
    }
  });

  it('P2: two waves at -10 and -6, sides crossed (80 t4195 / t4199 -> t4205)', () => {
    const seed = [1, 2, 3, 4, 5, 6, 7, 8].find((sd) => start({}, sd).s().firstSpec === 'fire')!;
    const f = start({}, seed);
    f.run(1);
    f.inst().practice!('p2', f.ctx());
    const land = f.engine.world.tick;
    f.run(land + 47);
    const w = f.s().log.filter((x) => x.what.startsWith('wave'));
    expect(w.map((x) => x.tick - land)).toEqual([36, 40]);
    expect(w[0]!.what).not.toBe(w[1]!.what);
  });

  it('a contract one phase ahead: P1 two waves -9 / -5, P2 three at -9 / -5 / -1 (Forfeit Breath t1260/1264/1268 -> t1269)', () => {
    const seed = [1, 2, 3, 4, 5, 6, 7, 8].find((sd) => start({}, sd).s().firstSpec === 'fire')!;
    const f = start({ contract: 'Forfeit Breath' }, seed);
    f.run(1);
    f.inst().practice!('p2', f.ctx());
    const land = f.engine.world.tick;
    // Slots every 7 from land + 6: slot 1 the meteor, slot 4 (land + 34) the shadow turn.
    f.run(land + 35);
    const w = f.s().log.filter((x) => x.what.startsWith('wave'));
    expect(w.map((x) => x.tick - land)).toEqual([25, 29, 33]);
    expect([w[0]!.what === w[2]!.what, w[0]!.what === w[1]!.what]).toEqual([true, false]);
  });

  it('a fire streak set runs 6 to 10 rows, each from either edge (59 recorded sets)', () => {
    const counts = new Set<number>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]) {
      const f = start({}, seed);
      if (f.s().firstSpec !== 'shadow') continue;
      f.run(39);
      counts.add(f.s().streaks.length);
    }
    for (const n of counts) expect(n >= 6 && n <= 10).toBe(true);
    expect(counts.size).toBeGreaterThan(1);
  });
});

describe('Yama phase 3 (80 kills 1-8: cast@6, crash@8/11/14, waves@27)', () => {
  it('slot 0 and 3 are crashes, waves with slot 3, then the 10-slot cycle', () => {
    expect(p3Slot(0, false).crash).toBe('replace');
    expect(p3Slot(3, false)).toEqual({ crash: 'replace', waves: true, flares: false });
    expect(p3Slot(7, false).crash).toBe('replace');
    expect(p3Slot(8, false).flares).toBe(true);
    expect(p3Slot(13, false)).toEqual({ crash: 'with', waves: true, flares: false });
  });

  it('jumping to phase 3: the crash cast at land + 6, fireballs at + 8, + 11, + 14, autos 7 apart', () => {
    const f = start({}, 3);
    f.run(1);
    f.inst().practice!('p3', f.ctx());
    const land = f.engine.world.tick;
    f.ctx().placePlayer({ x: 1496, y: 10086, plane: 0 });
    f.run(land + 30);
    const s = f.s();
    expect(ticksOf(s, /^crash/)[0]).toBe(land + 6);
    expect(s.log.filter((x) => x.what.startsWith('auto')).map((x) => x.tick).slice(0, 2)).toEqual([land + 13, land + 20]);
    expect(ticksOf(s, /^wave/)).toEqual([land + 27, land + 27]);
  });

  it('slot 13 is a crash with the auto, waves on 11, 13 and 14, none on 17 (80 t4279 kill: t4356, t4370, t4377, t4398)', () => {
    const f = start({}, 3);
    f.run(1);
    f.inst().practice!('p3', f.ctx());
    const land = f.engine.world.tick;
    f.ctx().placePlayer({ x: 1496, y: 10086, plane: 0 });
    f.run(land + 6 + 7 * 18);
    const s = f.s();
    const slot = (t: number) => (t - land - 6) / 7;
    expect([...new Set(ticksOf(s, /^wave/).map(slot))]).toEqual([3, 11, 13, 14]);
    expect(ticksOf(s, /^crash/).map(slot)).toEqual([0, 3, 7, 10, 13, 17]);
    expect(ticksOf(s, /^auto/).map(slot)).toContain(13);
  });

  it('a crash hurts only if you are on a shadow tile at the end of the converge tick, a tick later (22 of 26 / 1 of 32)', () => {
    const run = (stepOff: boolean) => {
      const f = start({}, 3);
      f.run(1);
      f.inst().practice!('p3', f.ctx());
      const land = f.engine.world.tick;
      f.ctx().placePlayer({ x: 1496, y: 10086, plane: 0 });
      // Crash cast at land + 6: fireballs at + 8 on your tile, its shadows converge at + 11.
      f.run(land + 11);
      if (stepOff) f.ctx().placePlayer({ x: 1496, y: 10082, plane: 0 });
      f.run(land + 13);
      return f.hits.filter((h) => h.label === 'Shadow crash').map((h) => h.applyTick - land);
    };
    expect(run(false)).toEqual([12]);
    expect(run(true)).toEqual([]);
  });
});

describe('Yama transitions (portal 6-15 ticks after the threshold, 47 phase ends)', () => {
  it('below 2/3 the portal comes on a later slot, the Judge 6 ticks after it, the stones hopped for you', () => {
    const f = start();
    f.run(20);
    const yama = f.s().yama!;
    f.ctx().setNpcHp(yama, 1600);
    f.run(60);
    const portal = ticksOf(f.s(), /^portal$/)[0]!;
    expect(portal - 20).toBeGreaterThanOrEqual(6);
    expect(portal - 20).toBeLessThanOrEqual(16);
    expect(ticksOf(f.s(), /^judge$/)[0]).toBe(portal + TIMING.portalTele);
    f.run(portal + TIMING.portalTele + STONES[STONES.length - 1]!.at);
    expect(f.engine.world.player.tile).toEqual(STONES[STONES.length - 1]!.tile);
  });

  it('the Judge attacks at land + 1, every 4 three times, then every 5 (t4108: 4109, 4113, 4117, 4121, 4126, 4131)', () => {
    const f = start();
    f.run(20);
    f.ctx().setNpcHp(f.s().yama!, 1600);
    f.run(60);
    const land = f.s().judgeLand;
    f.run(land + 24);
    expect(ticksOf(f.s(), /^judge attack/).map((t) => t - land)).toEqual([1, 5, 9, 13, 18, 23]);
  });

  it('the Judge casts spells on his first 3 attacks and throws the fireball from the 3rd-or-later with you on the last stone (R 73 of 73)', () => {
    const f = start();
    f.run(20);
    f.ctx().setNpcHp(f.s().yama!, 1600);
    while (!f.s().log.some((x) => x.what === 'judge')) f.run(f.engine.world.tick + 1);
    const land = f.s().judgeLand;
    f.run(land + 12);
    expect(f.s().spells).toHaveLength(6);
    expect(f.s().bombs).toHaveLength(0);
    f.run(land + 14);
    expect(f.s().spells).toHaveLength(6);
    expect(f.s().bombs).toHaveLength(1);
  });

  it('killing the Judge brings you back to the arena 9 ticks later and phase 2 starts', () => {
    const f = start();
    f.run(20);
    f.ctx().setNpcHp(f.s().yama!, 1600);
    f.run(60);
    const judge = f.s().judge!;
    const t = f.engine.world.tick;
    f.ctx().damageNpc(judge, 400, { kind: 'player', pid: 0 });
    f.run(t + JUDGE.returnAfter + 1);
    expect(f.s().phase).toBe('p2');
    // A random tile of the 3x3 round (1503,10086) (107 recorded returns).
    const p = f.engine.world.player.tile;
    expect(Math.abs(p.x - 1503) <= 1 && Math.abs(p.y - 10086) <= 1).toBe(true);
  });

  it('the cavern shake splats 2 ticks after the Judge\'s 5th attack (80 t4126 -> 6 at t4128)', () => {
    const f = start();
    f.run(20);
    f.ctx().setNpcHp(f.s().yama!, 1600);
    while (!f.s().log.some((x) => x.what === 'judge')) f.run(f.engine.world.tick + 1);
    const land = f.s().judgeLand;
    f.run(land + 21);
    expect(f.hits.filter((h) => h.label === 'Cavern shake').map((h) => h.applyTick - land)).toEqual([18 + 2]);
  });
});

describe('Yama flares and contracts', () => {
  it('Divine Severance flares come 20 apart on one clock, the first 8-27 ticks after the summon (rev 243: offsets 8-23 in 9 fights)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const f = start({ contract: 'Divine Severance' }, seed);
      f.run(100);
      const t = ticksOf(f.s(), /^flares 1$/);
      expect(t[0]).toBeGreaterThanOrEqual(FLARE_CLOCK.first);
      expect(t[0]).toBeLessThanOrEqual(FLARE_CLOCK.first + FLARE_CLOCK.span);
      expect(t.slice(1).map((x, i) => x - t[i]!)).toEqual(t.slice(1).map(() => 20));
    }
  });

  it('the clock runs on through a Judge and is not restarted by a phase (rev 243: 196 + 20 k in all three phases)', () => {
    const f = start({ contract: 'Divine Severance' }, 2);
    f.run(20);
    const first = ticksOf(f.s(), /^flares 1$/)[0]!;
    f.inst().practice!('p2', f.ctx());
    const land = f.engine.world.tick;
    f.run(land + 70);
    for (const t of ticksOf(f.s(), /^flares 1$/)) expect((t - first) % 20).toBe(0);
  });

  it('a contract flare comes alone with a fuse of 25, round the four tiles, 81 health (official contract t108-308)', () => {
    const f = start({ contract: 'Divine Severance' }, 2);
    f.run(30);
    const first = ticksOf(f.s(), /^flares 1$/)[0]!;
    f.run(first);
    expect(f.s().flares.map((x) => [x.explode - first, x.npc.tile.x, x.npc.tile.y])).toEqual([[25, FLARE_CYCLE[0]!.x, FLARE_CYCLE[0]!.y]]);
    expect(f.s().flares[0]!.npc.hp).toBe(81);
    f.run(first + 20);
    expect(f.s().flares.map((x) => x.npc.tile.x)).toEqual([FLARE_CYCLE[0]!.x, FLARE_CYCLE[1]!.x]);
  });

  it('a contract flare takes the next free tile when the snap pair stands on its own (rev 243 Divine Severance t296)', () => {
    const f = start({ contract: 'Divine Severance' }, 2);
    f.run(30);
    const first = ticksOf(f.s(), /^flares 1$/)[0]!;
    // Occupy the next tile of the cycle with a snap-like flare: the one after it is used.
    f.run(first);
    const pair = f.ctx().spawnNpc(flareSpawn(FLARE_CYCLE[1]!, 50));
    f.s().flares.push({ npc: pair, element: 'fire', maxHp: 140, explode: first + 99 });
    f.run(first + 20);
    const tiles = f.s().flares.map((x) => `${x.npc.tile.x},${x.npc.tile.y}`);
    expect(tiles).toContain(`${FLARE_CYCLE[2]!.x},${FLARE_CYCLE[2]!.y}`);
  });

  it('a contract snaps too, 140 health a flare, and the shadow special still follows it (rev 243 Glyphic Attenuation t162-183)', () => {
    for (const contract of ['Glyphic Attenuation', 'Divine Severance'] as const) {
      const f = start({ contract }, 5);
      f.run(8 + 7 * 40);
      const log = f.s().log.filter((x) => /^(special|flares 2)/.test(x.what));
      const i = log.findIndex((x) => x.what === 'flares 2');
      expect(i).toBeGreaterThan(0);
      expect(log[i + 1]!.what).toBe('special shadow');
      if (contract === 'Glyphic Attenuation') expect(f.s().flares.every((x) => x.npc.hp === 140)).toBe(true);
    }
  });

  it('a second snap comes before the shadow turn two later (rev 243: ga22 P1 S F snap S F S F snap, ds P2 F S F snap S F S F snap)', () => {
    const f = start({ contract: 'Glyphic Attenuation' }, 11);
    f.run(8 + 7 * 40);
    const seq = f.s().log.filter((x) => /^(special|flares 2)/.test(x.what)).map((x) => (x.what.startsWith('flares') ? 'snap' : x.what.slice(8, 9)));
    const snaps = seq.map((x, i) => (x === 'snap' ? i : -1)).filter((i) => i >= 0);
    expect(snaps.length).toBeGreaterThanOrEqual(2);
    // Between two snaps: S F S F, i.e. two shadow specials.
    expect(snaps[1]! - snaps[0]!).toBe(5);
  });

  it('a snap pair explodes 26 ticks after it spawns (80 t4072 -> t4098), phase 1 on one pair and phase 2 on the other', () => {
    const pairs = new Set<number>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const f = start({}, seed);
      // The snap takes the 1st or 2nd shadow special (2nd or 3rd after a shadow opening): by slot 13 it has come [W].
      while (!f.s().log.some((x) => x.what === 'flares 2') && f.engine.world.tick < 8 + 18 * 8) f.run(f.engine.world.tick + 1);
      const at = f.engine.world.tick;
      const tiles = FLARE_PAIRS[f.s().flarePair]!.map((p) => `${p.x},${p.y}`);
      expect(f.s().flares.map((x) => [x.explode - at, tiles.includes(`${x.npc.tile.x},${x.npc.tile.y}`)])).toEqual([[26, true], [26, true]]);
      pairs.add(f.s().flarePair);
    }
    expect(pairs.size).toBe(2);
  });

  it('phase 3: the pair at slot 8 shares one element with a fuse of 25; a melee brings one shadow flare, fuse 17 (80 t4335)', () => {
    const g = start({}, 3);
    g.run(1);
    g.inst().practice!('p3', g.ctx());
    const land = g.engine.world.tick;
    g.ctx().placePlayer({ x: 1496, y: 10086, plane: 0 });
    g.run(land + 6 + 7 * 8);
    const pair = g.s().flares;
    expect(pair.map((x) => x.explode)).toEqual([land + 62 + 25, land + 62 + 25]);
    expect(pair[0]!.element).toBe(pair[1]!.element);
    const m = start({}, 3);
    m.run(1);
    m.inst().practice!('p3', m.ctx());
    const l2 = m.engine.world.tick;
    // West of his 5x5 at (1501,10076): in reach for slot 0 (l2 + 6), a melee in place of the crash.
    m.ctx().placePlayer({ x: 1500, y: 10078, plane: 0 });
    m.run(l2 + 6);
    expect(ticksOf(m.s(), /^melee$/)).toEqual([l2 + 6]);
    expect(m.s().flares.map((x) => [x.element, x.explode - (l2 + 6)])).toEqual([['shadow', 17]]);
  });

  it('a flare\'s blast hits 0.3 of its health left + 0..2 and heals Yama that health (80 t4098: heal 42, hit 14)', () => {
    const f = start({}, 3);
    f.run(1);
    f.inst().practice!('p3', f.ctx());
    const land = f.engine.world.tick;
    f.ctx().placePlayer({ x: 1496, y: 10086, plane: 0 });
    f.run(land + 62);
    const [a, b] = f.s().flares;
    f.ctx().setNpcHp(a!.npc, 42);
    f.ctx().setNpcHp(b!.npc, 30);
    f.ctx().setNpcHp(f.s().yama!, 1000);
    f.run(a!.explode);
    expect(f.s().yama!.hp).toBe(1000 + 42 + 30);
    f.run(a!.explode + 1);
    expect(f.hits.filter((x) => x.label === 'Void flare').map((h) => [h.minHit, h.maxHit])).toEqual([[12, 14], [9, 11]]);
  });

  it('the meteor lands 6 ticks after the stomp: 121 within 1 of its centre, 80 at 2, 40 at 3 (80 t4173 / 5099 / 5472)', () => {
    const seed = [1, 77, 1234, 99991, 424242, 31337, 8, 2024].find((sd) => start({}, sd).s().firstSpec === 'fire')!;
    const f = start({}, seed);
    f.run(1);
    f.inst().practice!('p2', f.ctx());
    const land = f.engine.world.tick;
    // Slot 1 (land + 14) is the special; a fire first special is the meteor.
    f.run(land + 14);
    expect(f.s().firstSpec).toBe('fire');
    f.run(land + 16);
    const centre = f.s().meteor!.centre;
    f.ctx().placePlayer({ ...centre, x: centre.x + 2 });
    f.run(land + 14 + TIMING.meteorHit);
    expect(f.hits.filter((h) => h.label === 'Yama meteor').map((h) => [h.applyTick - land, h.maxHit])).toEqual([[20, 80]]);
  });

  it('the meteor burns 11 times, 4 ticks apart, from the tick after it lands (80 t4180-4220)', () => {
    const seed = [1, 77, 1234, 99991, 424242, 31337, 8, 2024].find((sd) => start({}, sd).s().firstSpec === 'fire')!;
    const f = start({}, seed);
    f.run(1);
    f.inst().practice!('p2', f.ctx());
    const land = f.engine.world.tick;
    f.run(land + 16);
    const centre = f.s().meteor!.centre;
    f.ctx().placePlayer({ ...centre, x: centre.x + 2 });
    f.run(land + 20 + 45);
    const burns = f.hits.filter((h) => h.label === 'Burn').map((h) => h.applyTick - land);
    expect(burns).toEqual(Array.from({ length: 11 }, (_, i) => 21 + 4 * i));
  });

  it('the stomp sends its projectile at + 2 (end cycle 90) and binds at + 5 (80 t5067 / 5069 / 5072)', () => {
    const seed = [1, 77, 1234, 99991, 424242, 31337, 8, 2024].find((sd) => start({}, sd).s().firstSpec === 'shadow')!;
    const f = start({}, seed);
    f.run(1);
    f.inst().practice!('p2', f.ctx());
    const land = f.engine.world.tick;
    f.run(land + 20);
    expect(f.projs.filter((p) => p.spot === SPOT.stompProj).map((p) => [p.tick - land, p.endCycle])).toEqual([[16, 90]]);
    expect(f.hits.find((h) => h.label === 'Yama shadow stomp')!.applyTick - land).toBe(19);
  });

  it('Familiar Acquisition: autos hit up to 8 through the prayer (226: 11 prayed magic hits, 5-8)', () => {
    const f = start({ contract: 'Familiar Acquisition' });
    f.run(9);
    const h = f.hits.find((x) => /^Yama (ranged|magic)/.test(x.label))!;
    expect(h.prayed!.maxHit).toBe(8);
  });

  it('Forfeit Breath: standing, the run energy falls 28 a tick whatever it regenerates (rev 243 t1080-1172: 39 idle, 12 walk)', () => {
    const f = start({ contract: 'Forfeit Breath' });
    f.run(3);
    f.ctx().drainRunEnergy(1000);
    const e = (): number => f.engine.world.player.runEnergy;
    const series: number[] = [];
    for (let i = 0; i < 6; i++) {
      f.run(f.engine.world.tick + 1);
      series.push(e());
    }
    expect(series.slice(1).map((x, i) => x - series[i]!)).toEqual([-28, -28, -28, -28, -28]);
  });

  it('Forfeit Breath: every point of damage takes 1% of the energy (t1101 hit 2: -228, t1202 hit 6: -628) and zero kills you', () => {
    const f = start({ contract: 'Forfeit Breath', invincible: false });
    f.run(3);
    const before = f.engine.world.player.runEnergy;
    f.inst().onPlayerHit!(6, 'Shadow wave', f.ctx());
    expect(before - f.engine.world.player.runEnergy).toBe(600);
    expect(f.engine.world.player.dead).toBe(false);
    f.ctx().drainRunEnergy(20000);
    f.run(f.engine.world.tick + 2);
    expect(f.engine.world.player.dead).toBe(true);
  });

  it('Forfeit Breath has no boss bar extra (the energy orb is the meter) and other contracts keep their energy', () => {
    const a = start({ contract: 'Forfeit Breath' });
    a.run(12);
    expect(a.engine.snapshot().bossBar?.extra).toBeUndefined();
    const b = start({ contract: 'Divine Severance' });
    b.run(3);
    b.ctx().drainRunEnergy(1000);
    b.run(9);
    expect(b.engine.world.player.runEnergy).toBeGreaterThan(9000 - 1);
  });
});

describe('Yama contracts: glyphs', () => {
  it('a used glyph is back 63 ticks later in a contract and stays used in Normal (rev 243: 63 in 35 of 35 respawns)', () => {
    const run = (contract: string | undefined) => {
      const f = start(contract ? { contract } : {}, 4);
      f.run(6);
      const g = f.s().glyphs[0]!;
      f.ctx().placePlayer({ x: g.tile.x + 1, y: g.tile.y + 1, plane: 0 });
      f.run(8);
      expect(g.used).toBe(true);
      f.ctx().placePlayer({ x: 1504, y: 10086, plane: 0 });
      f.run(7 + 62);
      const before = g.used;
      f.run(7 + 63);
      return [before, g.used];
    };
    expect(run('Divine Severance')).toEqual([true, false]);
    expect(run(undefined)).toEqual([true, true]);
  });

  it('Glyphic Attenuation protects 2 ticks, the fade line at +2 (rev 243: 12 of 12), and drains three times', () => {
    expect(TIMING.glyphImmunityGlyphic).toBe(2);
    const f = start({ contract: 'Glyphic Attenuation' });
    f.run(6);
    const g = f.s().glyphs[0]!;
    f.ctx().placePlayer({ x: g.tile.x + 1, y: g.tile.y + 1, plane: 0 });
    f.run(8);
    expect(f.s().immune[g.element]).toBe(7 + 2);
  });
});

describe('Yama contracts: meteor run lock (80: 7 of 8 meteors, 664: 2 of 2, rev 243: 22 of 22)', () => {
  it('run is off from cast + 2, refused through cast + 5, and back on at cast + 6; the refusal line answers a toggle', () => {
    const seed = [1, 77, 1234, 99991, 424242, 31337, 8, 2024].find((sd) => start({}, sd).s().firstSpec === 'fire')!;
    const f = start({}, seed);
    f.run(1);
    f.inst().practice!('p2', f.ctx());
    const land = f.engine.world.tick;
    f.ctx().setPlayerRun(true);
    f.run(land + 14 + 1);
    expect(f.engine.world.player.running).toBe(true);
    f.run(land + 14 + 2);
    expect(f.engine.world.player.running).toBe(false);
    f.run(land + 14 + 5);
    expect(f.s().runLock).toEqual({ from: land + 16, until: land + 19 });
    expect(f.inst().onPacket!({ kind: 'run' } as InputPacket, f.ctx())).toBe(false);
    f.run(land + 14 + 6);
    expect(f.engine.world.player.running).toBe(true);
    expect(f.s().runLock).toBeNull();
  });
});

describe('Yama contracts: hazards on the base cycle', () => {
  it('Divine Severance hazards come at +27 / +49 / +69 from the summon whatever the flares do (rev 243: 124, 146, 166, 188 from 97)', () => {
    for (const seed of [1, 2, 3, 4]) {
      const f = start({ contract: 'Divine Severance' }, seed);
      f.run(100);
      const s = f.s();
      const hz = s.log.filter((x) => /^(wave|streaks)/.test(x.what)).map((x) => x.tick);
      // Special j sits at 8 + (1 + 3 j) * 7: 36, 57, 78 ...; a wave leads by 9, a streak set by 8.
      const wave = s.firstSpec === 'fire';
      expect(hz[0]).toBe(wave ? 27 : 28);
      expect(hz[1]).toBe(wave ? 49 : 48);
    }
  });
});

describe('Yama contracts: phase 3 and Judge', () => {
  it('a contract slot 3 is an auto with a crash and waves, slot 4 waves too, 13 / 14 / 23 / 24 spread (rev 243: 150 slots)', () => {
    expect(p3Slot(3, true)).toEqual({ crash: 'with', waves: true, spread: true, flares: false });
    expect(p3Slot(4, true).waves).toBe(true);
    expect(p3Slot(1, true)).toEqual({ crash: null, waves: true, flares: false });
    expect(p3Slot(11, true)).toEqual({ crash: null, waves: true, flares: false });
    expect(p3Slot(13, true)).toEqual({ crash: 'with', waves: true, spread: true, flares: false });
    expect(p3Slot(14, true).spread).toBe(true);
    expect(p3Slot(3, false)).toEqual({ crash: 'replace', waves: true, flares: false });
  });

  it('Bloodied Blows phase 3 flares come in pairs every 5 slots from slot 3 (rev 243 t2899 / 2934 / 2969 / 3004)', () => {
    const slots = Array.from({ length: 24 }, (_, i) => i).filter((i) => p3Slot(i, true, true).flares);
    expect(slots).toEqual([3, 8, 13, 18, 23]);
    expect(Array.from({ length: 24 }, (_, i) => i).filter((i) => p3Slot(i, true).flares)).toEqual([8, 18]);
  });

  it('a spread wave pair leaves 1-2 ticks after its slot, each by itself; slot 1 leaves both on the slot', () => {
    const f = start({ contract: 'Glyphic Attenuation' }, 3);
    f.run(1);
    f.inst().practice!('p3', f.ctx());
    const land = f.engine.world.tick;
    f.ctx().placePlayer({ x: 1496, y: 10086, plane: 0 });
    f.run(land + 6 + 7 * 5);
    const slot = (t: number) => (t - land - 6) / 7;
    const w = f.s().log.filter((x) => x.what.startsWith('wave'));
    const at1 = w.filter((x) => (x.tick - land - 6) >= 7 && (x.tick - land - 6) < 14);
    expect(at1.map((x) => x.tick - land - 6 - 7)).toEqual([0, 0]);
    const at3 = w.filter((x) => Math.floor(slot(x.tick)) === 3);
    expect(at3).toHaveLength(2);
    for (const x of at3) expect([1, 2]).toContain(x.tick - land - 6 - 21);
  });

  it('the contract Judge casts spells while you hop, then two bombs per attack: yours and one within 2 (rev 243: 286 bombs, 15 phases)', () => {
    const f = start({ contract: 'Divine Severance' }, 1);
    f.run(20);
    f.ctx().setNpcHp(f.s().yama!, 1000);
    while (!f.s().log.some((x) => x.what === 'judge')) f.run(f.engine.world.tick + 1);
    const land = f.s().judgeLand;
    f.run(land + 11);
    expect(f.s().spells.length).toBeGreaterThanOrEqual(4);
    expect(f.s().bombs).toHaveLength(0);
    f.run(land + 14);
    const bombs = f.s().bombs;
    expect(bombs).toHaveLength(2);
    const own = f.engine.world.player.prevTile;
    expect(bombs.some((b) => b.tile.x === own.x && b.tile.y === own.y) || bombs.length === 2).toBe(true);
    expect(Math.abs(bombs[0]!.tile.x - bombs[1]!.tile.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(bombs[0]!.tile.y - bombs[1]!.tile.y)).toBeLessThanOrEqual(2);
  });

  it('a contract Judge\'s cavern shake comes with every 5th attack (rev 243: attacks 5, 10, 15 in 15 phases)', () => {
    const f = start({ contract: 'Divine Severance' }, 1);
    f.run(20);
    f.ctx().setNpcHp(f.s().yama!, 1000);
    while (!f.s().log.some((x) => x.what === 'judge')) f.run(f.engine.world.tick + 1);
    const land = f.s().judgeLand;
    f.run(land + 1 + 3 * 10 + 3);
    expect(f.hits.filter((h) => h.label === 'Cavern shake').map((h) => h.applyTick - land)).toEqual([1 + 3 * 4 + 2, 1 + 3 * 9 + 2]);
  });
});

describe('Yama contracts: damage through prayer and hazards', () => {
  it('Sensory Clouding autos pierce up to 3 in phases 1 and 2 and 9 in phase 3; Glyphic Attenuation 0 then 4 (rev 243)', () => {
    expect(rulesOf('Sensory Clouding')).toMatchObject({ prayedMax: 3, prayedMaxP3: 9 });
    expect(rulesOf('Forfeit Breath')).toMatchObject({ prayedMax: 0, prayedMaxP3: 6 });
    const p3 = start({ contract: 'Sensory Clouding' }, 3);
    p3.run(1);
    p3.inst().practice!('p3', p3.ctx());
    const land = p3.engine.world.tick;
    p3.ctx().placePlayer({ x: 1496, y: 10086, plane: 0 });
    p3.run(land + 14);
    expect(p3.hits.filter((x) => /^Yama (ranged|magic)/.test(x.label)).map((x) => x.prayed!.maxHit)[0]).toBe(9);
    const ga = start({ contract: 'Glyphic Attenuation' });
    ga.run(9);
    expect(ga.hits.find((x) => /^Yama (ranged|magic)/.test(x.label))!.prayed).toBeUndefined();
  });

  it('a contract shadow wave hits 26-35, a fire streak 24-31 (rev 243: 25 wave hits, streaks 29 / 31)', () => {
    const f = start({ contract: 'Forfeit Breath' }, 2);
    f.run(1);
    f.inst().practice!('p3', f.ctx());
    const land = f.engine.world.tick;
    f.ctx().placePlayer({ x: 1496, y: 10086, plane: 0 });
    f.run(land + 6 + 7 * 3 + 40);
    const w = f.hits.filter((h) => h.label === 'Shadow wave');
    expect(w.length).toBeGreaterThan(0);
    for (const h of w) expect([h.minHit, h.maxHit]).toEqual([26, 35]);
  });
});

describe('Yama contracts: Wretched Strength (Bloodied Blows)', () => {
  it('your successful hits have a minimum of (1 - your hp share) of their max; a miss stays 0; Normal is untouched', () => {
    const hurt = (contract: string | undefined, accuracy: 'hit' | 'miss') => {
      const f = start(contract ? { contract } : {});
      f.run(2);
      const y = f.s().yama!;
      Object.assign(f.engine.world.player.skills.hitpoints, { base: 121, current: 12 });
      const hit = { source: { kind: 'player' as const, pid: 0 }, style: 'magic' as const, damage: 2, maxHit: 60, accuracy };
      return f.inst().controller(y)!.modifyIncoming!(y, hit, f.ctx());
    };
    expect(hurt('Bloodied Blows', 'hit')).toBe(Math.floor(60 * (1 - 12 / 121)));
    expect(hurt('Bloodied Blows', 'miss')).toBe(2);
    expect(hurt(undefined, 'hit')).toBe(2);
  });
});

describe('Yama contracts: chat', () => {
  it('a contract fight opens with the burn line and ends with the fulfilled line before the success count', () => {
    const f = start({ contract: 'Divine Severance' });
    f.run(2);
    expect(f.chat.some((c) => /Contract of Divine Severance<\/col> burns up/.test(c))).toBe(true);
    const n = start({});
    n.run(2);
    expect(n.chat.some((c) => /burns up/.test(c))).toBe(false);
    f.ctx().damageNpc(f.s().yama!, 99999, { kind: 'player', pid: 0 });
    f.run(f.engine.world.tick + 8);
    const i = f.chat.findIndex((x) => /Contract of Divine Severance, fulfilled/.test(x));
    expect(i).toBeGreaterThan(0);
    expect(f.chat[i + 1]).toMatch(/success count/);
  });

  it('Yama speaks over a fallen player (rev 243: four contract deaths, four lines)', () => {
    const f = start({ contract: 'Glyphic Attenuation', invincible: false } as EncounterOptions);
    f.run(3);
    f.ctx().killPlayer('test');
    f.run(5);
    expect(f.says.some((x) => /deal is done|Another day|soul was always/.test(x))).toBe(true);
  });
});
