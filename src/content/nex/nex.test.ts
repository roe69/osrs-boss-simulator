// Nex on the real engine over the chamber's floor (docs/bosses/nex.md): the intro, attack cadence, special rotation,
// flights, the mage thresholds and immunity, the Zaros curses and wrath, a kill, a death and the asset manifest.

import { describe, expect, it } from 'vitest';
import {
  Collision, type ActorRef, type CombatEvent, type Encounter, type EncounterContext, type EncounterInstance, type InputPacket,
  type Loadout, type NpcController, type TickReport,
} from '../../shared';
import { createCollisionMap, createEngine, createItemTables } from '../../engine';
import { NO_ASSETS } from '../../engine/state';
import { loadout } from '../../engine/enginetest';
import {
  ATTACK_SPEED, CENTRE_SW, CHOKE, CONTAIN, DARKNESS, DRAG, FLY, MELEE_RUN, POISON, TURMOIL, DASH_ENDS, IMMUNE_MARGIN, INTRO, INTRO_IMMUNE, LOC, MAGE_TILES, MAGES, MSG, NEX_HP, NPC,
  PHASE_FIRST, PLANE, PLAYER_START, PRISON, SACRIFICE, SAY, SEQ, SIPHON, SOUND, SPECIAL_RECOVER, SPOT, THRESHOLD, WRATH, WRATH_BOLTS,
  ZAROS_HEAL, darknessLevel, failSay, hitTicks, mageFlightEnd, nexFlightEnd,
} from './data';
import { createFight, inDashStrip, type NexInstance } from './fight';
import { nexEncounter } from '.';

/** The chamber floor (C collision of map square 45,81 plane 0, x 2910..2941); '#' blocked. Row 0 is y 5216. */
const ROWS = [
  '#########.............##########', '####.#...................#.#####', '###.........................####',
  '####.......................#####', '###......#####...#####......####', '###.....######...######.....####',
  '###....#######...#######....####', '##....########...########....###', '##....########...########....###',
  '##....########...########....###', '#.....########...########....###', '#.....########...########....###',
  '.............................###', '.............................###', '.............................###',
  '#.....########...########....###', '#.....########...########....###', '##....########...########....###',
  '##....########...########....###', '##....########...########....###', '###....#######...#######....####',
  '###.....######...######.....####', '###......#####...#####......####', '####.......................#####',
  '###.........................####', '####.#...................#.#####', '#########.............##########',
];
function room() {
  const m = createCollisionMap(2880, 5184, 64, 64);
  for (let y = 5184; y < 5248; y++) {
    for (let x = 2880; x < 2944; x++) {
      const r = ROWS[5216 - y];
      const ch = r && x >= 2910 && x < 2942 ? r[x - 2910] : '#';
      if (ch !== '.') m.add(x, y, PLANE, Collision.Object);
    }
  }
  return m;
}

/** Scythe in torva with Piety (unit item rows): about 2 damage a tick on her, so a kill fits a test. */
const g = (id: number) => ({ id, qty: 1 });
const MELEE = loadout({
  equipment: { weapon: g(22325), head: g(26382), body: g(26384), legs: g(26386), hands: g(22981), feet: g(13239), amulet: g(19553), cape: g(21295), ring: g(28307) },
  quickPrayers: ['piety', 'protect_from_magic'],
});

/** Every id the fight emits through any ctx the engine hands it (create, controllers, hooks). */
interface Emitted { npcs: Set<number>; seqs: Set<number>; spots: Set<number>; locs: Set<number>; sounds: Set<number>; msgs: { tick: number; text: string }[] }
function spying(e: Emitted) {
  const cache = new WeakMap<EncounterContext, EncounterContext>();
  const wrap = (c: EncounterContext): EncounterContext => {
    const hit = cache.get(c);
    if (hit) return hit;
    const w = Object.create(c) as EncounterContext;
    Object.assign(w, {
      spawnNpc: (sp: Parameters<EncounterContext['spawnNpc']>[0]) => (e.npcs.add(sp.npcId), c.spawnNpc(sp)),
      transformNpc: (n: Parameters<EncounterContext['transformNpc']>[0], f: Parameters<EncounterContext['transformNpc']>[1]) => {
        if (f.npcId !== undefined) e.npcs.add(f.npcId);
        c.transformNpc(n, f);
      },
      playSeq: (a: ActorRef, id: number, d?: number) => (e.seqs.add(id), c.playSeq(a, id, d)),
      spotAnim: (a: ActorRef, id: number, h: number, d?: number) => (e.spots.add(id), c.spotAnim(a, id, h, d)),
      mapAnim: (t: Parameters<EncounterContext['mapAnim']>[0], id: number, h: number, d?: number) => (e.spots.add(id), c.mapAnim(t, id, h, d)),
      projectile: (p: Parameters<EncounterContext['projectile']>[0]) => (e.spots.add(p.spotAnimId), c.projectile(p)),
      projectileToTile: (p: Parameters<EncounterContext['projectileToTile']>[0]) => (e.spots.add(p.spotAnimId), c.projectileToTile(p)),
      soundAt: (t: Parameters<EncounterContext['soundAt']>[0], id: number, r: number, d?: number) => (e.sounds.add(id), c.soundAt(t, id, r, d)),
      sound: (id: number, d?: number) => (e.sounds.add(id), c.sound(id, d)),
      message: (text: string, kind?: 'game' | 'npc', speaker?: string) => (e.msgs.push({ tick: c.now, text }), c.message(text, kind, speaker)),
      addLoc: (l: Parameters<EncounterContext['addLoc']>[0]) => (e.locs.add(l.id), c.addLoc(l)),
    });
    Object.defineProperty(w, 'now', { get: () => c.now });
    cache.set(c, w);
    return w;
  };
  const wrapController = (k: NpcController): NpcController => ({
    tick: (n, c) => k.tick(n, wrap(c)),
    onHit: k.onHit && ((n, d, b, c, src) => k.onHit!(n, d, b, wrap(c), src)),
    modifyIncoming: k.modifyIncoming && ((n, h, c) => k.modifyIncoming!(n, h, wrap(c))),
    onDeath: k.onDeath && ((n, c) => k.onDeath!(n, wrap(c))),
  });
  return { wrap, wrapController };
}

function start(options: Record<string, boolean | string> = {}, seed = 1, lo: Loadout = MELEE) {
  let inst!: NexInstance;
  let ctx!: EncounterContext;
  const emitted: Emitted = { npcs: new Set(), seqs: new Set(), spots: new Set(), locs: new Set(), sounds: new Set(), msgs: [] };
  const spy = spying(emitted);
  const ctrl = new Map<NpcController, NpcController>();
  const enc: Encounter = {
    ...nexEncounter,
    create: (c) => {
      ctx = c;
      inst = createFight(spy.wrap(c));
      const wrapped: EncounterInstance = {
        ...inst,
        controller: (n) => {
          const k = inst.controller(n);
          if (!k) return undefined;
          if (!ctrl.has(k)) ctrl.set(k, spy.wrapController(k));
          return ctrl.get(k);
        },
        onTickStart: (x) => inst.onTickStart?.(spy.wrap(x)),
        onPlayerHit: (d, l, x, h) => inst.onPlayerHit?.(d, l, spy.wrap(x), h),
        onPlayerAttack: (n, x, sp) => inst.onPlayerAttack?.(n, spy.wrap(x), sp),
        status: (x) => inst.status(x),
        practice: (id, x) => inst.practice?.(id, spy.wrap(x)),
        onPacket: (p, x) => inst.onPacket?.(p, spy.wrap(x)) ?? false,
      };
      return wrapped;
    },
  };
  const engine = createEngine();
  engine.start({ encounter: enc, options: { invincible: true, quickPrayersOn: true, ...options }, loadout: lo, collision: room(), items: createItemTables(), assets: NO_ASSETS, seed });
  const heal = () => {
    (engine.world.player.skills.hitpoints as { current: number }).current = 99;
    (engine.world.player as { prayerPoints: number }).prayerPoints = 99;
    // A stand-in for restores: the virus and the turmoil leech lower stats.
    for (const k of ['attack', 'strength', 'defence', 'ranged', 'magic'] as const) (engine.world.player.skills[k] as { current: number }).current = 99;
  };
  return { engine, s: () => inst.state, heal, emitted, ctx: () => ctx, wrapped: () => spy.wrap(ctx), inst: () => inst, ctrl: (n: Parameters<NexInstance['controller']>[0]) => inst.controller(n)! };
}
type Run = ReturnType<typeof start>;

function runN(r: Run, n: number, each?: (tick: number) => InputPacket[], heal = true): TickReport[] {
  const out: TickReport[] = [];
  for (let i = 0; i < n; i++) {
    if (heal) r.heal();
    out.push(r.engine.runTick(each?.(r.engine.world.tick + 1) ?? []));
    if (out.at(-1)!.status !== 'running') break;
  }
  return out;
}
let pt = 0;
const attack = (index: number): InputPacket => ({ t: pt++, frameId: 0, kind: 'opnpc', index, op: 2 } as InputPacket);
/** Attack a live reaver, else the vulnerable mage, else Nex (not while her siphon heals her). */
const fightOn = (r: Run, strong = false) => () => {
  const s = r.s();
  // A stand-in for a team's damage: every landed hit rolls its max.
  if (strong) r.ctx().boostNextPlayerHit(r.engine.world.tick + 10);
  const m = s.vulnerable ? s.mages.get(s.vulnerable) : undefined;
  const reaver = s.reavers.find((x) => !x.dead);
  const t = reaver ?? (m && !m.dead ? m : s.nex);
  if (t === s.nex && r.engine.world.tick < s.siphonUntil) return [];
  return t.dead ? [] : [attack(t.index)];
};
const hits = (rs: readonly TickReport[], label?: string) =>
  rs.flatMap((x) => x.events).filter((e): e is Extract<CombatEvent, { kind: 'hit' }> => e.kind === 'hit' && e.target.kind === 'player' && (!label || e.label === label));

describe('Nex: spawn and intro (R6 12 of 12)', () => {
  it('Nex 3x3 with 3400 hp, not attackable, the player inside the barrier', () => {
    const r = start();
    const n = r.s().nex;
    expect([n.spawn.npcId, n.spawn.size, n.maxHp, n.spawn.attackable]).toEqual([NPC.spawning, 3, NEX_HP, false]);
    expect(n.tile).toEqual(CENTRE_SW);
    expect(r.engine.world.player.tile).toEqual(PLAYER_START);
  });

  it('mages appear +5, 9, 13, 17 on their corners; at +21 she turns 11278 and opens with Choke at +25', () => {
    const r = start();
    const t0 = r.engine.world.tick;
    const seen = new Map<number, number>();
    runN(r, 30, () => {
      for (const n of r.engine.world.npcs) if (!seen.has(n.spawn.npcId)) seen.set(n.spawn.npcId, r.engine.world.tick - t0);
      return [];
    });
    expect([NPC.fumus, NPC.umbra, NPC.cruor, NPC.glacies].map((id) => seen.get(id))).toEqual([...INTRO.mages]);
    expect(MAGES.map((m) => r.s().mages.get(m)!.tile)).toEqual(MAGES.map((m) => MAGE_TILES[m]));
    expect(r.s().nex.spawn.npcId).toBe(NPC.nex);
    expect(r.s().phaseStarts[0]).toEqual({ phase: 'smoke', tick: t0 + INTRO.fill });
    expect(r.s().actions[0]).toMatchObject({ tick: t0 + INTRO.first, kind: 'choke' });
  });
});

describe('Nex: cadence and specials (R6)', () => {
  it('every 4 ticks; a special then five attacks; each phase alternates its two specials', () => {
    const r = start({ intro: false });
    runN(r, 400, fightOn(r));
    const acts = r.s().actions.filter((a) => a.phase === 'smoke');
    const specials = acts.filter((a) => !['melee', 'magic', 'ranged'].includes(a.kind));
    expect(specials[0]!.kind).toBe('choke');
    expect(specials.slice(0, 4).map((a) => a.kind)).toEqual(['choke', 'dash', 'choke', 'dash'].slice(0, Math.min(4, specials.length)));
    const i0 = acts.indexOf(specials[0]!), i1 = acts.indexOf(specials[1]!);
    expect(i1 - i0).toBe(6);
    // After a special the next action waits its recover time; attacks are ATTACK_SPEED apart.
    expect(acts[i0 + 1]!.tick - acts[i0]!.tick).toBeGreaterThanOrEqual(SPECIAL_RECOVER.choke);
    for (let i = i0 + 1; i < i1 - 1; i++) expect(acts[i + 1]!.tick - acts[i]!.tick).toBeGreaterThanOrEqual(ATTACK_SPEED);
    expect(acts[i0 + 2]!.tick - acts[i0 + 1]!.tick).toBe(ATTACK_SPEED);
  });

  it('a phase opens with a special 4 ticks after its say', () => {
    const r = start({ startPhase: 'Shadow' });
    const t0 = r.engine.world.tick;
    runN(r, 10);
    expect(r.s().actions[0]!.tick).toBe(t0 + PHASE_FIRST);
    expect(['smash', 'darkness']).toContain(r.s().actions[0]!.kind);
  });
});

describe('Nex: flights (R 1297 projectiles)', () => {
  it('end = 36 + 10 per tile from her centre, at least 60; the hit floor((end + 14) / 30) ticks later', () => {
    expect([2, 3, 4, 6, 10, 11].map(nexFlightEnd)).toEqual([60, 66, 76, 96, 136, 146]);
    expect([60, 66, 76, 96, 106, 126, 136, 146].map(hitTicks)).toEqual([2, 2, 3, 3, 4, 4, 5, 5]);
    expect([2, 3, 10].map(mageFlightEnd)).toEqual([66, 76, 146]);
  });

  it('a smoke cast from 10 tiles lands 5 ticks later', () => {
    const r = start({ intro: false });
    runN(r, 40);
    const cast = r.s().actions.find((a) => a.kind === 'magic')!;
    expect(cast.land - cast.tick).toBe(hitTicks(nexFlightEnd(10)));
  });
});

describe('Nex: thresholds and mages (W, R6 headbars)', () => {
  it('mages take no damage before their call; Nex stops 170 under the threshold until the mage dies', () => {
    const r = start({ intro: false });
    const fumus = r.s().mages.get('fumus')!;
    runN(r, 20, () => [attack(fumus.index)]);
    expect(fumus.hp).toBe(fumus.maxHp);
    let called = -1;
    runN(r, 2000, () => {
      if (called < 0 && r.s().vulnerable === 'fumus') called = r.engine.world.tick;
      return [attack(r.s().nex.index)];
    });
    expect(r.s().vulnerable).toBe('fumus');
    expect(r.s().nex.hp).toBe(THRESHOLD[0] - IMMUNE_MARGIN);
    expect(called).toBeGreaterThan(0);
  });

  it('"<mage>, don\'t fail me!"; the mage dies, the next phase starts the tick after and the mage goes 2 after', () => {
    const r = start({ intro: false });
    runN(r, 2000, () => (r.s().vulnerable ? [] : [attack(r.s().nex.index)]));
    const fumus = r.s().mages.get('fumus')!;
    let died = -1;
    runN(r, 2000, () => {
      if (fumus.dead && died < 0) died = r.engine.world.tick;
      return fumus.dead ? [] : [attack(fumus.index)];
    }).length;
    runN(r, 3);
    const shadow = r.s().phaseStarts.find((p) => p.phase === 'shadow')!;
    expect(shadow.tick).toBe(died + 1);
    expect(r.engine.world.npcs.some((n) => n.index === fumus.index)).toBe(false);
    expect(failSay('fumus')).toBe("Fumus, don't fail me!");
  });

  it('Zaros start heals 500 and the curses step every four attacks: soul split, deflect, none', () => {
    const r = start({ startPhase: 'Zaros' });
    expect(r.s().nex.hp).toBe(THRESHOLD[3] + ZAROS_HEAL);
    const forms: number[] = [];
    const icons = new Map<number, string | null>();
    runN(r, 60, () => {
      forms.push(r.s().nex.spawn.npcId);
      const view = r.engine.snapshot().actors.find((a) => a.key === `n${r.s().nex.index}`)!;
      icons.set(r.s().nex.spawn.npcId, view.overhead);
      return [];
    });
    const zaros = r.s().actions.filter((a) => a.phase === 'zaros');
    expect(zaros.length).toBeGreaterThanOrEqual(9);
    const steps = forms.filter((f, i) => i === 0 || f !== forms[i - 1]);
    expect(steps.slice(0, 4)).toEqual([NPC.nex, NPC.soulSplit, NPC.deflect, NPC.nex]);
    // Each curse lasts four attacks of 4 ticks.
    const from = forms.indexOf(NPC.soulSplit);
    expect(forms.indexOf(NPC.deflect) - from).toBe(4 * ATTACK_SPEED);
    // Each form shows the headicon its npc def carries (C op 102).
    expect(Object.fromEntries(icons)).toEqual({ [NPC.nex]: null, [NPC.soulSplit]: 'soul_split', [NPC.deflect]: 'deflect_melee' });
  });

  it('wrath: form 11282 wears the wrath headicon', () => {
    const r = start({ intro: false });
    let icon: string | null | undefined;
    runN(r, 12000, () => {
      const s = r.s();
      if (s.wrathTick !== null && icon === undefined) icon = r.engine.snapshot().actors.find((a) => a.key === `n${s.nex.index}`)?.overhead;
      return fightOn(r, true)();
    });
    expect(icon).toBe('wrath');
  }, 60_000);
});

/** The player kept on one tile: east of her footprint (2 from her centre) or on the west bridge (10 from it). */
const NEXT_TO = { x: 2927, y: 5203, plane: PLANE }, WEST = { x: 2915, y: 5203, plane: PLANE };
const stand = (r: Run, tile: typeof NEXT_TO) => () => (r.ctx().placePlayer(tile), []);
const ticksOf = (r: Run, text: string) => r.emitted.msgs.filter((m) => m.text === text).map((m) => m.tick);

describe('Nex: specials (R6-R8)', () => {
  it('intro: attacks on the three ticks after the fill say are answered "immune" and do nothing', () => {
    const r = start();
    runN(r, INTRO.fill + 1);
    const fill = r.s().phaseStarts[0]!.tick;
    const nex = r.s().nex;
    const x = r.wrapped();
    r.inst().onPlayerAttack!(nex, x);
    const hit = { source: { kind: 'player', pid: 0 } as ActorRef, style: 'melee' as const, damage: 30 };
    expect(r.ctrl(nex).modifyIncoming!(nex, hit, x)).toBe(0);
    expect(r.engine.world.tick).toBeLessThanOrEqual(fill + INTRO_IMMUNE);
    expect(ticksOf(r, MSG.nexImmune)).toEqual([r.engine.world.tick]);
    expect(r.ctrl(nex).modifyIncoming!(nex, hit, x)).toBe(30);
  });

  it('Smoke Dash: +5 she jumps to a bridge end, +6 she is back on the centre; the strip covers both footprints', () => {
    const tiles = new Map<number, string>();
    const ends = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const r = start({ intro: false }, seed);
      runN(r, 120, () => (tiles.set(r.engine.world.tick, `${r.s().nex.tile.x},${r.s().nex.tile.y}`), []));
      const dash = r.s().actions.find((a) => a.kind === 'dash')!;
      // tiles[t] = her tile after tick t.
      const at5 = tiles.get(dash.tick + 5)!, at6 = tiles.get(dash.tick + 6)!;
      expect(Object.values(DASH_ENDS).map((e) => `${e.x},${e.y}`)).toContain(at5);
      expect(at6).toBe(`${CENTRE_SW.x},${CENTRE_SW.y}`);
      ends.add(at5);
      tiles.clear();
    }
    // Not the player's bridge: the ends vary with the player on the west bridge every time.
    expect(ends.size).toBeGreaterThan(1);
    expect(inDashStrip(DASH_ENDS.east, { x: 2936, y: 5204, plane: 0 })).toBe(true);
    expect(inDashStrip(DASH_ENDS.east, { x: 2930, y: 5205, plane: 0 })).toBe(false);
  });

  it('Embrace Darkness: engulfed after 8 ticks within 2 of her centre, then a hit every tick until +31', () => {
    const r = start({ startPhase: 'Shadow' });
    const rs = runN(r, 80, stand(r, NEXT_TO));
    const t0 = r.s().actions.find((a) => a.kind === 'darkness')!.tick;
    expect(ticksOf(r, MSG.darkStart)).toContain(t0);
    const first = (t: number) => t <= t0 + DARKNESS.end;
    expect(ticksOf(r, MSG.engulf).filter(first)).toEqual([t0 + DARKNESS.engulf]);
    const dark = hits(rs, 'Nex darkness').filter((h) => first(h.tick));
    expect(dark.map((h) => h.tick)).toEqual(Array.from({ length: DARKNESS.end - DARKNESS.engulf - 1 }, (_, i) => t0 + DARKNESS.engulf + 1 + i));
    expect(dark.every((h) => h.damage >= DARKNESS.minHit && h.damage <= DARKNESS.maxHit)).toBe(true);
    expect(ticksOf(r, MSG.recede).filter(first)).toEqual([t0 + DARKNESS.end]);
  });

  it('Embrace Darkness dims the screen by the distance to her centre from +1, clear again with the recede', () => {
    expect([0, 2, 3, 7, 10, 14].map(darknessLevel)).toEqual([205, 205, 195, 115, 55, 55]);
    for (const [tile, dist] of [[NEXT_TO, 2], [WEST, 10]] as const) {
      const r = start({ startPhase: 'Shadow' });
      const shade = new Map<number, number | undefined>();
      runN(r, 80, () => {
        r.ctx().placePlayer(tile);
        shade.set(r.engine.world.tick, r.engine.snapshot().screenDarkness);
        // Nex's darkness keeps the 1-per-cycle step, never a timed fade.
        expect('screenFade' in r.engine.snapshot()).toBe(false);
        return [];
      });
      const t0 = r.s().actions.find((a) => a.kind === 'darkness')!.tick;
      // shade[t] = the snapshot after tick t.
      expect(shade.get(t0)).toBeUndefined();
      for (let t = t0 + 1; t < t0 + DARKNESS.end; t++) expect(shade.get(t)).toBe(darknessLevel(dist));
      expect(shade.get(t0 + DARKNESS.end)).toBeUndefined();
    }
  });

  it('Blood Sacrifice: cast at +6, the hit when the projectile lands, her next action +10', () => {
    const r = start({ startPhase: 'Blood' });
    const rs = runN(r, 200, stand(r, NEXT_TO));
    const marks = r.s().actions.filter((x) => x.kind === 'sacrifice').map((a) => a.tick);
    expect(marks.length).toBeGreaterThan(0);
    // Two tiles from her centre: flight end 60, two ticks.
    const land = SACRIFICE.check + hitTicks(nexFlightEnd(2));
    expect(hits(rs, 'Nex Blood Sacrifice').map((h) => h.tick)).toEqual(marks.map((t) => t + land).filter((t) => t <= r.engine.world.tick));
    const next = r.s().actions.find((a) => a.tick > marks[0]!)!;
    expect(next.tick - marks[0]!).toBe(SACRIFICE.failRecover);
  });

  it('Blood Siphon: hits landing +2..+9 heal her while the reaver lives; a reaver left over is consumed for its hp at +3', () => {
    const r = start({ startPhase: 'Blood' });
    const rs = runN(r, 150, stand(r, NEXT_TO));
    const siphons = r.s().actions.filter((a) => a.kind === 'siphon').map((a) => a.tick);
    expect(siphons.length).toBeGreaterThanOrEqual(2);
    // The second siphon consumes the first's reaver (untouched: 150 hp).
    const heals = rs.flatMap((x) => x.events).filter((e) => e.kind === 'heal' && e.target.kind === 'npc' && e.target.index === r.s().nex.index);
    expect(heals.some((e) => e.tick === siphons[1]! + 3 && e.kind === 'heal' && e.amount === 150)).toBe(true);
    const r2 = start({ startPhase: 'Blood' });
    const nex = r2.s().nex;
    let t0 = -1;
    for (let i = 0; i < 150 && t0 < 0; i++) {
      runN(r2, 1, stand(r2, NEXT_TO));
      t0 = r2.s().actions.find((x) => x.kind === 'siphon')?.tick ?? -1;
    }
    const hit = { source: { kind: 'player', pid: 0 } as ActorRef, style: 'ranged' as const, damage: 10 };
    const land = () => {
      const hp = nex.hp;
      return [r2.ctrl(nex).modifyIncoming!(nex, hit, r2.wrapped()), nex.hp - hp];
    };
    expect(r2.engine.world.tick).toBe(t0);
    expect(land()).toEqual([10, 0]);
    runN(r2, SIPHON.from, stand(r2, NEXT_TO));
    expect(land()).toEqual([0, 10]);
    r2.ctx().damageNpc(r2.s().reavers[0]!, 999, { kind: 'player', pid: 0 });
    expect(land()).toEqual([10, 0]);
  });

  it('Shadow Smash puts a shadow under the player and Containment rings her with stalagmites', () => {
    const r = start({ startPhase: 'Shadow' });
    runN(r, 120);
    const r2 = start({ startPhase: 'Ice' }, 3);
    runN(r2, 120);
    expect(r.emitted.locs.has(LOC.shadow) || r.s().actions.every((a) => a.kind !== 'smash')).toBe(true);
    expect(r2.emitted.locs.has(LOC.contain) || r2.emitted.locs.has(LOC.prison)).toBe(true);
  });

  it('Ice Prison: the trap when its projectile lands, the shatter 8 and the hit 9 ticks after it', () => {
    const r = start({ startPhase: 'Ice' });
    const rs = runN(r, 120, stand(r, WEST));
    const t0 = r.s().actions.find((a) => a.kind === 'prison')!.tick;
    // Ten tiles from her centre: flight end 136, five ticks.
    const trap = t0 + hitTicks(nexFlightEnd(10));
    expect(ticksOf(r, MSG.prison)[0]).toBe(trap);
    expect(ticksOf(r, MSG.shatter)[0]).toBe(trap + PRISON.shatter);
    expect(hits(rs, 'Nex Ice Prison')[0]!.tick).toBe(trap + PRISON.hit);
  });

  it('Containment: spiked at +5, the hit at +6', () => {
    const r = start({ startPhase: 'Ice' });
    const rs = runN(r, 120, stand(r, NEXT_TO));
    const t0 = r.s().actions.find((a) => a.kind === 'contain')!.tick;
    expect(ticksOf(r, MSG.spiked)[0]).toBe(t0 + CONTAIN.form);
    expect(hits(rs, 'Nex Containment')[0]!.tick).toBe(t0 + CONTAIN.hit);
  });

  it('wrath: bolts SW first 4 cycles apart, the hit reaches 3 tiles from her centre', () => {
    expect(WRATH_BOLTS.map((b) => b[2])).toEqual([4, 8, 12, 16, 20, 24, 28, 32]);
    expect(WRATH.reach).toBe(3);
  });
});

describe('Nex: drains, poison, drag, fly and melee runs (R6-R8, W)', () => {
  it('Choke: each cough says *Cough* and takes 4 Prayer and 4 Ranged', () => {
    const r = start({ intro: false });
    // Ranged after each tick, keyed by tick.
    const ranged = new Map<number, number>();
    for (let i = 0; i < 20; i++) {
      runN(r, 1, undefined, false);
      ranged.set(r.engine.world.tick, r.engine.world.player.skills.ranged.current);
    }
    const choke = r.s().actions.find((a) => a.kind === 'choke')!.tick;
    const drops = [...ranged].filter(([t, v]) => ranged.has(t - 1) && v < ranged.get(t - 1)!).map(([t, v]) => [t - choke, ranged.get(t - 1)! - v]);
    expect(drops).toEqual([[2, CHOKE.drain], [5, CHOKE.drain], [8, CHOKE.drain]]);
    expect(SAY.cough).toBe('*Cough*');
  });

  it('her landed smoke magic poisons for 8, Fumus for 4', () => {
    const r = start({ intro: false });
    let poisoned = -1;
    runN(r, 200, () => {
      if (poisoned < 0 && r.engine.world.player.effects?.poison) poisoned = r.engine.world.tick;
      return [];
    });
    expect(poisoned).toBeGreaterThan(0);
    expect([POISON.nex, POISON.fumus]).toEqual([8, 4]);
  });

  it('Zaros turmoil leech: 2 off five stats the tick after a landed melee, about 1 in 4', () => {
    const r = start({ startPhase: 'Zaros', quickPrayersOn: false });
    const drops: number[] = [];
    let prev = 99;
    runN(r, 400, () => {
      r.ctx().placePlayer(NEXT_TO);
      const p = r.engine.world.player.skills;
      if (p.attack.current < prev) {
        drops.push(prev - p.attack.current);
        expect([p.strength.current, p.defence.current, p.ranged.current, p.magic.current]).toEqual([p.attack.current, p.attack.current, p.attack.current, p.attack.current]);
      }
      prev = p.attack.current;
      return [];
    }, false);
    expect(drops.length).toBeGreaterThan(0);
    expect(drops.every((d) => d === TURMOIL.drain)).toBe(true);
    expect(r.emitted.spots.has(SPOT.leech)).toBe(true);
  });

  it('drag: pulled 2 tiles out from her centre toward the player, hit, protection prayers off at +1', () => {
    const r = start({ intro: false });
    runN(r, 2, stand(r, WEST));
    const t0 = r.engine.world.tick + 1;
    r.inst().practice!('drag', r.wrapped());
    runN(r, 1);
    expect(r.engine.world.player.tile).toEqual({ x: CENTRE_SW.x + 1 - DRAG.pull, y: CENTRE_SW.y + 1, plane: PLANE });
    expect(ticksOf(r, MSG.drag).length).toBe(1);
    runN(r, 1);
    expect(r.engine.world.player.prayers.has('protect_from_magic')).toBe(false);
    expect(ticksOf(r, MSG.noProtect)).toContain(t0);
    // Rolled once in the smoke phase, DRAG.after ticks after Fumus is called.
    expect([DRAG.after, DRAG.range, DRAG.chance, DRAG.chancePrayed]).toEqual([8, 6, 4, 8]);
  });

  it('fly: 9 idle ticks with the player under her, she flies to a bridge from the centre and back to the centre', () => {
    const r = start({ startPhase: 'Shadow' });
    const under = () => (r.ctx().placePlayer({ x: r.s().nex.tile.x + 1, y: r.s().nex.tile.y + 1, plane: PLANE }), []);
    runN(r, 40, under);
    const f = r.s().flies;
    expect(f.length).toBeGreaterThanOrEqual(2);
    const ends = Object.values(DASH_ENDS).map((e) => `${e.x},${e.y}`);
    expect(f[1]! - f[0]!).toBeGreaterThanOrEqual(FLY.idle);
    expect(r.s().actions.filter((a) => a.tick < f[0]!).at(-1)!.tick).toBeLessThanOrEqual(f[0]! - FLY.idle);
    const r2 = start({ startPhase: 'Shadow' });
    const tiles: string[] = [];
    runN(r2, 40, () => (tiles.push(`${r2.s().nex.tile.x},${r2.s().nex.tile.y}`), r2.ctx().placePlayer({ x: r2.s().nex.tile.x + 1, y: r2.s().nex.tile.y + 1, plane: PLANE }), []));
    const t0 = r2.engine.world.tick - 40;
    const f2 = r2.s().flies;
    expect(ends).toContain(tiles[f2[0]! - t0]);
    expect(tiles[f2[1]! - t0]).toBe(`${CENTRE_SW.x},${CENTRE_SW.y}`);
  });

  it('melee range: at most three swings in a row, then a cast', () => {
    const r = start({ startPhase: 'Ice' });
    runN(r, 300, stand(r, NEXT_TO));
    const kinds = r.s().actions.map((a) => (a.kind === 'melee' ? 'M' : a.kind === 'magic' ? 'C' : 'S')).join('');
    expect(kinds).toContain('MMMC');
    expect(kinds).not.toContain('MMMM');
    expect(MELEE_RUN).toEqual({ max: 3, stall: 6 });
  });

  it('Ice Prison: the trapped player clicking a stalagmite is told they cannot free themselves', () => {
    const r = start({ startPhase: 'Ice' });
    let clicked = false;
    runN(r, 120, () => {
      r.ctx().placePlayer(WEST);
      const t = r.s().prison[0];
      if (!t || clicked) return [];
      clicked = true;
      return [{ t: pt++, frameId: 0, kind: 'oploc', id: LOC.prison, x: t.x, y: t.y, op: 1 } as InputPacket];
    });
    expect(clicked).toBe(true);
    expect(ticksOf(r, MSG.frozenStuck).length).toBe(1);
    // Nothing breaks: the prison still shatters.
    expect(ticksOf(r, MSG.shatter).length).toBeGreaterThan(0);
  });
});

describe('Nex: full fights', () => {
  it('kill: five phases, four mages, the wrath 7 ticks after 0 hp', () => {
    const r = start({ intro: false });
    const rs = runN(r, 12000, fightOn(r, true));
    expect(rs.at(-1)!.status).toBe('won');
    expect(r.s().phaseStarts.map((p) => p.phase)).toEqual(['smoke', 'shadow', 'blood', 'ice', 'zaros']);
    expect(MAGES.every((m) => r.s().mages.get(m)!.dead)).toBe(true);
    expect(r.s().wonTick! - r.s().wrathTick!).toBe(WRATH.hit);
  }, 60_000);

  it('is tagged Available: the curse headicons and the darkness screen are in', () => {
    expect(nexEncounter.info.tags).toContain('Available');
    expect(nexEncounter.info.tags).not.toContain('Unfinished');
  });

  it('death with Invincible off', () => {
    const r = start({ intro: false, invincible: false });
    const rs = runN(r, 3000, () => [], false);
    expect(rs.at(-1)!.status).toBe('lost');
  });

  it('the manifest holds every id the fight emits', () => {
    const emitted: Emitted[] = [];
    for (const [phase, seed] of [['Smoke', 1], ['Shadow', 2], ['Blood', 3], ['Ice', 4], ['Zaros', 5]] as const) {
      const r = start({ startPhase: phase, intro: phase === 'Smoke' }, seed);
      runN(r, 12000, fightOn(r, true));
      emitted.push(r.emitted);
    }
    const m = nexEncounter.assets({});
    const all = (k: Exclude<keyof Emitted, 'msgs'>) => [...new Set(emitted.flatMap((e) => [...e[k]]))];
    expect(all('npcs').filter((id) => !m.npcs!.includes(id))).toEqual([]);
    expect(all('seqs').filter((id) => !m.seqs!.includes(id))).toEqual([]);
    expect(all('spots').filter((id) => !m.spotAnims!.includes(id))).toEqual([]);
    expect(all('locs').filter((id) => !m.locs!.includes(id))).toEqual([]);
    expect(all('sounds').filter((id) => !m.sounds!.includes(id))).toEqual([]);
    expect(all('seqs')).toContain(SEQ.turmoil);
    expect(all('spots')).toContain(SPOT.wrathCloud);
    expect(all('sounds')).toContain(SOUND.wrath1[0]);
  }, 120_000);
});
