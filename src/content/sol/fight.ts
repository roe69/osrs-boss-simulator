// The running Sol Heredit fight (docs/bosses/sol.md 14): Sol's state machine, sand, crystals, adds and modifiers.

import type { ActorRef, Area, EncounterContext, EncounterInstance, EncounterOptions, HitSpec, InputPacket, NpcController, NpcState, Tile } from '../../shared';
import {
  ADD_COMBAT, AOE_HIT, AOE_MAX, AOE_MIN, AOE_RING_DELAY, BEES, BEES_ID, BEES_SEQ, BLASPHEMY_DRAIN, COOLDOWN, CRYSTAL_CRAWL_EVERY,
  CRYSTAL_DESPAWN, CRYSTAL_ID, CRYSTAL_SEQ, CRYSTAL_SPAWNS, DEATH_LINES, DEATH_SAY_DELAY, DESPAWN_AFTER_DEATH, DOOM_LIMIT, EAGER_MESSAGE, EDGE_SPAN,
  PARRY_MESSAGE, defendMessage, grabMessage, killCountMessage,
  ENRAGE_PHASE, ENRAGE_SAND_EVERY, FIRST_CHARGE, GIB_ID, GRAPPLE_CALLS, GRAPPLE_MAX, GRAPPLE_RESOLVE, GRAPPLE_SEQ_DELAY, GRAPPLE_VARBIT,
  INJURED_MESSAGE, JUMP_LAND, JUMP_REMOVE, LAND_FACE, LAND_SAY, LAND_SPOT_DELAY, LASER_CHARGE_DELAY, LASER_CYCLE, LASER_FIRE, LASER_MAX,
  LASER_MIN, LOC, MOVE_LOCK, PARRY_BUFF_TICKS, PHASE_HP, PHASE_LINES, PLAYER_DEATH_LINES, PLAYER_START, RELENTLESS_BONUS,
  RUN_DISTANCE, SAND_AFTER_BEAM, SAND_BEAM_DELAY, SAND_BEAMS, SAND_MAX, SAND_MIN, SAND_RADIUS, SAY_ATTACK, SEATED_ID, SEQ,
  SOL_COMBAT, SOL_LAND, SOUND, SPECIAL_CHANCE, SPECIAL_MIN_REGULAR, SPECIAL_MIN_TICKS, SPOT, THRONE_TILE, TOTEM, TOTEM_ID,
  TOTEM_SEQ, TRANSITION_COOLDOWN, TRANSITION_FACE_TICKS, TRIPLE, VOLATILITY_MAX, VOLATILITY_MIN, addSpawn, arenaTiles, inArena, shieldRing, solSpawn,
  tierOf, EDGE_BEAM, LASER_HEIGHT, type Edge,
} from './data';
import { centreOf, cheb, directionOf, keyOf, patternTiles, type Style, type Variant } from './patterns';

const PLAYER: ActorRef = { kind: 'player', pid: 0 };
const refOf = (n: NpcState): ActorRef => ({ kind: 'npc', index: n.index });
const areaOf = (n: NpcState): Area => ({ ...n.tile, size: n.spawn.size });

/** Option values the fight reads (ids from the encounter info). */
export interface SolOptions {
  readonly intro: boolean;
  readonly attacks: boolean;
  readonly specials: boolean;
  readonly lasers: boolean;
  readonly sand: boolean;
  readonly style: 'Random' | 'Spear' | 'Shield';
  readonly relentless: 0 | 1 | 2 | 3;
  readonly blasphemy: 0 | 1 | 2 | 3;
  readonly doom: 0 | 1 | 2 | 3;
  readonly volatility: 0 | 1 | 2 | 3;
  readonly bees: 0 | 1 | 2 | 3;
  readonly totemic: boolean;
  readonly frailty: 0 | 1 | 2 | 3;
  readonly myopia: 0 | 1 | 2 | 3;
}

/** Frailty: base hitpoints -10 / 20 / 40%; Myopia: attack range -2 / 4 / 6 (wiki Fortis Colosseum modifiers). */
const FRAILTY_PERCENT = [0, 10, 20, 40] as const;
const MYOPIA_TILES = [0, 2, 4, 6] as const;

export function readOptions(o: EncounterOptions): SolOptions {
  const style = o.style === 'Spear' || o.style === 'Shield' ? o.style : 'Random';
  return {
    intro: o.intro !== false, attacks: o.solAttacks !== false, specials: o.specials !== false, lasers: o.lasers !== false,
    sand: o.sand !== false, style, relentless: tierOf(o.relentless), blasphemy: tierOf(o.blasphemy),
    doom: tierOf(o.doom), volatility: tierOf(o.volatility), bees: tierOf(o.bees), totemic: o.totemic === true,
    frailty: tierOf(o.frailty), myopia: tierOf(o.myopia),
  };
}

type Action = 'spear' | 'shield' | 'triple' | 'grapple';

interface Crystal {
  npc: NpcState;
  edge: Edge;
  /** 0..3: which charge / attack mapanim set it uses. */
  k: number;
  dir: 1 | -1;
  spawnTick: number;
  beams: Tile[];
}

interface Grapple {
  tick: number;
  call: (typeof GRAPPLE_CALLS)[number];
  worn: number | undefined;
  defended: 'none' | 'early' | 'perfect';
  done: boolean;
}

interface Add {
  npc: NpcState;
  next: number;
}

/** Everything the tests read; the fight keeps no other state. */
export interface SolFightState {
  sol: NpcState | null;
  landTick: number;
  phase: number;
  nextAction: number;
  moveLockUntil: number;
  prev: { style: Style; variant: Variant } | null;
  forceSpear: boolean;
  forced: Action | null;
  regularsSinceSpecial: number;
  specialsDone: number;
  lastSpecialTick: number;
  grapple: Grapple | null;
  sand: Map<string, Tile>;
  /** Tick each sand tile appeared (absent = earlier); it burns from the tick after. */
  sandAt: Map<string, number>;
  pendingSand: Set<string>;
  /** Sand beams still falling: the tile and the tick it turns to sand. */
  sandFalls: { tile: Tile; at: number }[];
  /** Ticks the current triple attack's hits land on. */
  tripleHits: number[];
  /** A spear / shield attack whose hit tiles are still decided by the player's tile. */
  pendingAoe: { tick: number; style: Style; variant: Variant } | null;
  crystals: Crystal[];
  nextCharge: number;
  fireTick: number;
  enrageFrom: number;
  deathTick: number;
  gone: boolean;
  doomStacks: number;
  totem: Add | null;
  totemRespawn: number;
  bees: Add[];
  /** Last regular attack's hit tiles. */
  lastTiles: Tile[];
  log: { tick: number; action: Action | 'transition'; variant?: Variant }[];
}

export function createFight(ctx: EncounterContext): EncounterInstance & { readonly state: SolFightState } {
  const opts = readOptions(ctx.options);
  const rel = RELENTLESS_BONUS[opts.relentless];
  const s: SolFightState = {
    sol: null, landTick: -1, phase: 0, nextAction: Infinity, moveLockUntil: Infinity, prev: null, forceSpear: false, forced: null,
    regularsSinceSpecial: 0, specialsDone: 0, lastSpecialTick: -Infinity, grapple: null, sand: new Map(), sandAt: new Map(), pendingSand: new Set(), sandFalls: [], tripleHits: [], pendingAoe: null,
    crystals: [], nextCharge: -1, fireTick: -1, enrageFrom: -1, deathTick: -1, gone: false, doomStacks: 0, totem: null,
    totemRespawn: -1, bees: [], lastTiles: [], log: [],
  };
  const schedule: { tick: number; run: (c: EncounterContext) => void }[] = [];
  const at = (tick: number, run: (c: EncounterContext) => void): void => void schedule.push({ tick, run });
  const alive = (): boolean => !!s.sol && !s.sol.dead;
  let playerDeathSaid = false;
  if (opts.frailty > 0) {
    const base = ctx.world.player.skills.hitpoints.base;
    ctx.modifyPlayer({ maxHitpoints: Math.floor((base * (100 - FRAILTY_PERCENT[opts.frailty])) / 100) });
  }
  if (opts.myopia > 0) ctx.modifyPlayer({ attackRangeDelta: -MYOPIA_TILES[opts.myopia] });

  const say = (c: EncounterContext, n: NpcState, text: string): void => c.say(n, text);

  /** Typeless (or melee) hit on the player now. */
  const hitNow = (c: EncounterContext, label: string, min: number, max: number, over: Partial<HitSpec> = {}): HitSpec => {
    const spec: HitSpec = {
      source: s.sol ? refOf(s.sol) : PLAYER, target: PLAYER, style: 'typeless', maxHit: max, minHit: min, prayerTick: c.now,
      applyTick: c.now, accuracy: 'always', blockedByPrayer: false, capped: false, label, ...over,
    };
    c.queueHit(spec);
    return spec;
  };

  // ---- spawn ----

  const land = (c: EncounterContext): void => {
    const sol = c.spawnNpc(solSpawn(SOL_LAND, SOL_COMBAT.hitpoints));
    s.sol = sol;
    s.landTick = c.now;
    c.playSeq(refOf(sol), SEQ.land);
    c.spotAnim(refOf(sol), SPOT.land, 0, LAND_SPOT_DELAY);
    c.sound(SOUND.land);
    c.setTarget(sol, PLAYER);
    // Lands facing (1825, 3106) at once, then turns to the player the next tick (Colosseum recording 2471-2472).
    c.faceTile(sol, LAND_FACE, true);
    at(c.now + 1, (cc) => alive() && cc.face(s.sol!, PLAYER));
    shieldRing().forEach((r, i) => c.addLoc({ id: LOC.shields[i % LOC.shields.length]!, tile: r.tile, shape: 10, rotation: r.rotation }));
    s.nextAction = c.now + LAND_SAY + SAY_ATTACK;
    s.forceSpear = true; // the fight opens with Spear 1
    s.moveLockUntil = c.now + MOVE_LOCK.land;
    at(c.now + LAND_SAY, (cc) => alive() && say(cc, s.sol!, PHASE_LINES[0]));
    if (opts.bees > 0) {
      at(c.now + BEES.first, (cc) => {
        spawnBee(cc, BEES.tile);
        for (let i = 1; i < opts.bees; i++) spawnBee(cc, randomArenaTile(cc));
      });
    }
  };

  ctx.placePlayer(PLAYER_START);
  if (opts.intro) {
    const seated = ctx.spawnNpc(addSpawn(SEATED_ID, 'Sol Heredit', THRONE_TILE, 5, SEQ.seated));
    ctx.playSeq(refOf(seated), SEQ.jump);
    at(ctx.now + JUMP_REMOVE, (c) => {
      c.despawnNpc(seated);
      c.addLoc({ id: LOC.throne, tile: THRONE_TILE, shape: 10, rotation: 0 });
    });
    at(ctx.now + JUMP_LAND, land);
  } else land(ctx);

  const randomArenaTile = (c: EncounterContext): Tile => {
    const all = arenaTiles();
    return all[c.world.rng.int(all.length - 1)]!;
  };

  // ---- regular attacks ----

  const cooldown = (pair: readonly [number, number]): number => pair[s.phase >= 2 ? 1 : 0];

  const regular = (c: EncounterContext, sol: NpcState, style: Style): void => {
    const variant: Variant = s.prev && s.prev.style === style ? (s.prev.variant === 1 ? 2 : 1) : 1;
    s.prev = { style, variant };
    s.regularsSinceSpecial++;
    s.log.push({ tick: c.now, action: style, variant });
    c.playSeq(refOf(sol), style === 'spear' ? SEQ.spear : SEQ.shield);
    s.nextAction = c.now + cooldown(style === 'spear' ? COOLDOWN.spear : COOLDOWN.shield);
    s.moveLockUntil = c.now + (style === 'spear' ? MOVE_LOCK.spear : MOVE_LOCK.shield);
    // T..T+1: the hit tiles follow the player's tile after each tick; T+3 hits the real ones.
    s.pendingAoe = { tick: c.now, style, variant };
    at(c.now + AOE_HIT, (cc) => resolveAoe(cc, style, variant));
  };

  /** T+3: tiles and damage from the player's tile at the end of T+2 (this tick's packets are not applied yet). */
  const resolveAoe = (c: EncounterContext, style: Style, variant: Variant): void => {
    if (!alive()) return;
    const sol = s.sol!;
    const p = c.world.player.tile;
    const tiles = patternTiles(style, variant, sol.tile, directionOf(sol.tile, p));
    s.lastTiles = tiles;
    s.pendingAoe = null;
    const centre = centreOf(sol.tile);
    for (const t of tiles) c.mapAnim(t, SPOT.aoe[c.world.rng.int(SPOT.aoe.length - 1)]!, 0, AOE_RING_DELAY * cheb(t, centre));
    if (!c.world.player.dead && tiles.some((t) => t.x === p.x && t.y === p.y)) {
      hitNow(c, style === 'spear' ? 'Sol Heredit spear' : 'Sol Heredit shield', AOE_MIN, AOE_MAX + rel);
    }
  };

  // ---- specials ----

  const specialDue = (c: EncounterContext): boolean => {
    if (!opts.specials || s.phase < 1) return false;
    const min = s.specialsDone === 0 ? SPECIAL_MIN_REGULAR.first : s.phase <= 2 ? SPECIAL_MIN_REGULAR.high : SPECIAL_MIN_REGULAR.low;
    if (s.regularsSinceSpecial < min) return false;
    if (c.now - s.lastSpecialTick < (s.phase === 1 ? SPECIAL_MIN_TICKS.phase1 : SPECIAL_MIN_TICKS.later)) return false;
    return (s.specialsDone > 0 && s.regularsSinceSpecial >= SPECIAL_MIN_REGULAR.max) || c.world.rng.next() < SPECIAL_CHANCE;
  };

  const startSpecial = (c: EncounterContext): void => {
    s.regularsSinceSpecial = 0;
    s.specialsDone++;
    s.lastSpecialTick = c.now;
    s.prev = null;
  };

  const triple = (c: EncounterContext, sol: NpcState): void => {
    startSpecial(c);
    const kind = s.phase <= 2 ? TRIPLE.short : TRIPLE.long;
    s.log.push({ tick: c.now, action: 'triple' });
    c.playSeq(refOf(sol), kind.seq);
    c.spotAnim(refOf(sol), kind.spot, 0);
    s.nextAction = c.now + cooldown(s.phase <= 2 ? COOLDOWN.tripleShort : COOLDOWN.tripleLong);
    s.moveLockUntil = c.now + MOVE_LOCK.triple;
    s.tripleHits = kind.offsets.map((off) => c.now + off);
    kind.offsets.forEach((off, i) => at(c.now + off, (cc) => tripleHit(cc, kind.damage[i]! + rel)));
  };

  /**
   * Hit tick H, npc phase: the prayer seen here is the one on at the end of H-1. On = eager (switched off, the hit
   * cannot be blocked); off = blocked iff a click this tick turns it on (the engine reads prayer after the packets).
   */
  const tripleHit = (c: EncounterContext, damage: number): void => {
    if (!alive() || c.world.player.dead) return;
    const eager = c.world.player.prayers.has('protect_from_melee');
    if (eager) {
      c.message(EAGER_MESSAGE);
      c.disablePrayer('protect_from_melee', c.now, INJURED_MESSAGE);
    }
    hitNow(c, 'Sol Heredit triple', damage, damage, { style: 'melee', meleeType: 'stab', blockedByPrayer: !eager });
  };

  const grapple = (c: EncounterContext, sol: NpcState): void => {
    startSpecial(c);
    const call = GRAPPLE_CALLS[c.world.rng.int(GRAPPLE_CALLS.length - 1)]!;
    s.log.push({ tick: c.now, action: 'grapple' });
    c.playSeq(refOf(sol), SEQ.grapple, GRAPPLE_SEQ_DELAY);
    const overhead = `<col=ff0000>${call.call.replace(call.part, `<col=ffffff>${call.part}<col=FF0000>`)}`;
    c.say(sol, overhead);
    c.setVarbit(GRAPPLE_VARBIT, 1);
    s.grapple = { tick: c.now, call, worn: c.world.player.equipment[call.slot]?.id, defended: 'none', done: false };
    s.nextAction = c.now + cooldown(COOLDOWN.grapple);
    s.moveLockUntil = c.now + MOVE_LOCK.grapple;
    at(c.now + GRAPPLE_RESOLVE, resolveGrapple);
  };

  /** A defend click processed on tick `tick` (T+1..T+3 defend, T+4 perfect parry). */
  const defend = (c: EncounterContext, tick: number): boolean => {
    const g = s.grapple;
    if (!g || g.done || g.defended !== 'none' || g.worn === undefined) return false;
    const off = tick - g.tick;
    if (off < 1 || off > GRAPPLE_RESOLVE) return false;
    if (off === GRAPPLE_RESOLVE) {
      g.defended = 'perfect';
      c.message(PARRY_MESSAGE);
      c.playSeq(PLAYER, SEQ.parry);
      c.boostNextPlayerHit(tick + PARRY_BUFF_TICKS);
    } else {
      g.defended = 'early';
      c.message(defendMessage(g.call.name));
    }
    return true;
  };

  const grappleDamage = (c: EncounterContext, g: Grapple): void => {
    const item = g.worn !== undefined ? c.assets.obj(g.worn)?.name : undefined;
    c.message(grabMessage(item ?? g.call.name));
  };

  /** T+4: the hit lands unless this tick's click parries (queueHitIf reads it after the tick's packets). */
  const resolveGrapple = (c: EncounterContext): void => {
    const g = s.grapple;
    if (!g || g.done) return;
    if (!alive()) {
      g.done = true; // no damage once his hp is 0 (sol.md 10)
      c.setVarbit(GRAPPLE_VARBIT, 0);
      return;
    }
    const spec: HitSpec = {
      source: refOf(s.sol!), target: PLAYER, style: 'typeless', maxHit: GRAPPLE_MAX + rel, minHit: 0, prayerTick: c.now,
      applyTick: c.now, accuracy: 'always', blockedByPrayer: false, capped: false, label: 'Sol Heredit grapple',
    };
    c.queueHitIf(spec, () => g.defended !== 'none');
    // Open for this tick's parry click; closed from T+5. The message comes with the hit on T+4 (onPlayerHit).
    at(c.now + 1, (cc) => {
      g.done = true;
      cc.setVarbit(GRAPPLE_VARBIT, 0);
    });
  };

  // ---- phases, sand, crystals ----

  const transition = (c: EncounterContext, sol: NpcState): void => {
    s.phase++;
    s.log.push({ tick: c.now, action: 'transition' });
    say(c, sol, PHASE_LINES[s.phase]!);
    // With the line he faces the player's tile and stops tracking until TRANSITION_FACE_TICKS later.
    c.faceTile(sol, { ...c.world.player.tile });
    at(c.now + TRANSITION_FACE_TICKS, (cc) => alive() && cc.face(s.sol!, PLAYER));
    s.nextAction = c.now + TRANSITION_COOLDOWN;
    s.moveLockUntil = c.now + MOVE_LOCK.transition;
    s.forceSpear = true;
    const phase = s.phase;
    if (opts.sand) at(c.now + 1, (cc) => alive() && sandBeams(cc, SAND_BEAMS, true));
    if (phase < ENRAGE_PHASE && opts.lasers) at(c.now + 2, (cc) => alive() && spawnCrystal(cc));
    if (phase === ENRAGE_PHASE && opts.sand) s.enrageFrom = c.now + TRANSITION_COOLDOWN;
  };

  /** Beams on free tiles in the player's 9x9 (the player's own tile first when `onPlayer`); sand 5 ticks later. */
  const sandBeams = (c: EncounterContext, count: number, onPlayer: boolean): Tile[] => {
    const p = c.world.player.tile;
    const free = (t: Tile): boolean => inArena(t.x, t.y) && !s.sand.has(keyOf(t)) && !s.pendingSand.has(keyOf(t));
    const pool = arenaTiles().filter((t) => cheb(t, p) <= SAND_RADIUS && free(t) && !(t.x === p.x && t.y === p.y));
    const picked: Tile[] = [];
    if (onPlayer && free(p)) picked.push({ x: p.x, y: p.y, plane: p.plane });
    while (picked.length < count && pool.length > 0) picked.push(pool.splice(c.world.rng.int(pool.length - 1), 1)[0]!);
    for (const t of picked) {
      s.pendingSand.add(keyOf(t));
      s.sandFalls.push({ tile: t, at: c.now + SAND_AFTER_BEAM });
      c.mapAnim(t, SPOT.sandBeam, 0, SAND_BEAM_DELAY);
      at(c.now + SAND_AFTER_BEAM, (cc) => {
        s.pendingSand.delete(keyOf(t));
        s.sandFalls = s.sandFalls.filter((f) => f.at > cc.now);
        s.sand.set(keyOf(t), t);
        s.sandAt.set(keyOf(t), cc.now);
        cc.addLoc({ id: LOC.sand, tile: t, shape: 10, rotation: cc.world.rng.int(3) });
      });
    }
    return picked;
  };

  const laserCycle = (c: EncounterContext): number => {
    const [a, b] = s.phase >= ENRAGE_PHASE ? LASER_CYCLE.enrage : LASER_CYCLE.normal;
    return a + c.world.rng.int(b - a);
  };

  const spawnCrystal = (c: EncounterContext): void => {
    const used = new Set(s.crystals.map((x) => x.edge));
    const edges = (Object.keys(CRYSTAL_SPAWNS) as Edge[]).filter((e) => !used.has(e));
    if (edges.length === 0) return;
    const edge = edges[c.world.rng.int(edges.length - 1)]!;
    const spots = CRYSTAL_SPAWNS[edge];
    const tile = spots[c.world.rng.int(spots.length - 1)]!;
    const npc = c.spawnNpc({ ...addSpawn(CRYSTAL_ID, 'Light beam crystal', tile, 1, CRYSTAL_SEQ.idle), attackable: false });
    c.playSeq(refOf(npc), CRYSTAL_SEQ.spawn);
    s.crystals.push({ npc, edge, k: s.crystals.length, dir: 1, spawnTick: c.now, beams: [] });
    // The first charge at spawn + 8; a later crystal pushes a sooner charge back to its spawn + 8 (data FIRST_CHARGE).
    if (s.nextCharge < c.now + FIRST_CHARGE) s.nextCharge = c.now + FIRST_CHARGE;
  };

  /** Its whole row or column across the arena, not its own tile; the far tile is last. */
  const beamTiles = (cr: Crystal, tile: Tile): Tile[] => {
    const out: Tile[] = [];
    const vertical = cr.edge === 'north' || cr.edge === 'south';
    const sign = cr.edge === 'north' || cr.edge === 'east' ? -1 : 1;
    for (let d = 1; d <= 13; d++) {
      const x = vertical ? tile.x : tile.x + sign * d;
      const y = vertical ? tile.y + sign * d : tile.y;
      if (inArena(x, y)) out.push({ x, y, plane: tile.plane });
    }
    return out;
  };

  const crystalTile = (c: EncounterContext, cr: Crystal): Tile => c.world.npc(cr.npc.index)?.tile ?? cr.npc.tile;

  const crawl = (c: EncounterContext, cr: Crystal): void => {
    if (c.now <= cr.spawnTick || (c.now - cr.spawnTick) % CRYSTAL_CRAWL_EVERY !== 0) return;
    if (c.now === s.nextCharge || (s.fireTick >= 0 && c.now <= s.fireTick)) return; // stopped while charging
    const t = crystalTile(c, cr);
    const vertical = cr.edge === 'north' || cr.edge === 'south';
    const pos = vertical ? t.x : t.y;
    const [lo, hi] = vertical ? [EDGE_SPAN.min, EDGE_SPAN.max] : [EDGE_SPAN.minY, EDGE_SPAN.maxY];
    if (pos + cr.dir > hi || pos + cr.dir < lo) cr.dir = cr.dir === 1 ? -1 : 1;
    const next: Tile = vertical ? { ...t, x: t.x + cr.dir } : { ...t, y: t.y + cr.dir };
    c.stepToward(cr.npc, next);
  };

  const lasers = (c: EncounterContext): void => {
    const live = s.crystals.filter((cr) => !cr.npc.dead && c.world.npc(cr.npc.index));
    if (live.length === 0) return;
    if (c.now === s.nextCharge) {
      for (const cr of live) {
        const t = crystalTile(c, cr);
        cr.beams = beamTiles(cr, t);
        c.playSeq(refOf(cr.npc), CRYSTAL_SEQ.charge);
        for (const b of cr.beams) c.mapAnim(b, SPOT.crystalCharge[EDGE_BEAM[cr.edge]]!, LASER_HEIGHT, LASER_CHARGE_DELAY * cheb(b, t));
      }
      s.fireTick = c.now + LASER_FIRE;
      s.nextCharge = c.now + laserCycle(c);
    }
    if (c.now === s.fireTick) {
      for (const cr of live) {
        const t = crystalTile(c, cr);
        c.playSeq(refOf(cr.npc), CRYSTAL_SEQ.attack);
        for (const b of cr.beams) c.mapAnim(b, SPOT.crystalAttack[EDGE_BEAM[cr.edge]]!, LASER_HEIGHT, LASER_CHARGE_DELAY * cheb(b, t));
        // The impact on the wall tile past the last beam tile, with that tile's delay [REC].
        const far = cr.beams[cr.beams.length - 1];
        if (far) {
          const vertical = cr.edge === 'north' || cr.edge === 'south', sign = cr.edge === 'north' || cr.edge === 'east' ? -1 : 1;
          const wall = { ...far, x: far.x + (vertical ? 0 : sign), y: far.y + (vertical ? sign : 0) };
          c.mapAnim(wall, SPOT.crystalImpact, LASER_HEIGHT, LASER_CHARGE_DELAY * cheb(far, t));
        }
      }
      c.sound(SOUND.laser);
      // On a beam tile at the end of fire-1 -> hit on fire (sol.md 7, deciding tick UNVERIFIED).
      const p = c.world.player.tile;
      if (!c.world.player.dead && live.some((cr) => cr.beams.some((b) => b.x === p.x && b.y === p.y))) hitNow(c, 'Light beam', LASER_MIN, LASER_MAX);
    }
  };

  // ---- adds (modifiers) ----

  const spawnTotem = (c: EncounterContext): void => {
    if (!alive()) return;
    const sol = s.sol!;
    const npc = c.spawnNpc(addSpawn(TOTEM_ID, 'Healing totem', { x: sol.tile.x - 1, y: sol.tile.y - 1, plane: sol.tile.plane }, 1, -1));
    s.totem = { npc, next: c.now + TOTEM.every }; // first attack UNVERIFIED
  };

  const totemTick = (c: EncounterContext): void => {
    const tm = s.totem;
    if (!tm || tm.npc.dead || !alive() || c.now < tm.next) return;
    tm.next = c.now + TOTEM.every;
    c.playSeq(refOf(tm.npc), TOTEM_SEQ.attack);
    c.projectile({
      spotAnimId: SPOT.totemProjectile, source: refOf(tm.npc), sourceTile: tm.npc.tile, target: refOf(s.sol!), startCycle: 0,
      endCycle: TOTEM.travel * 30, startHeight: 64, endHeight: 64, slope: 16, progress: 0, // heights UNVERIFIED
    });
    at(c.now + TOTEM.travel, (cc) => {
      if (tm.npc.dead || !alive() || !cc.world.npc(tm.npc.index)) return; // destroyed before it lands: no heal
      cc.heal(s.sol!, TOTEM.heal, true);
    });
  };

  const spawnBee = (c: EncounterContext, tile: Tile): void => {
    if (!alive()) return;
    // Shares tiles with Sol and the player's way (no entity clip). UNVERIFIED.
    const npc = c.spawnNpc({ ...addSpawn(BEES_ID, 'Bee swarm', tile, 2, -1), blocksNpcs: false });
    c.playSeq(refOf(npc), BEES_SEQ.spawn);
    s.bees.push({ npc, next: c.now + BEES.moveEvery });
  };

  const beesTick = (c: EncounterContext): void => {
    const p = c.world.player.tile;
    for (const b of s.bees) {
      if (b.npc.dead || !c.world.npc(b.npc.index)) continue;
      const t = b.npc.tile;
      if (!c.world.player.dead && p.x >= t.x && p.x <= t.x + 1 && p.y >= t.y && p.y <= t.y + 1) {
        c.playSeq(refOf(b.npc), BEES_SEQ.attack);
        hitNow(c, 'Bee swarm', 0, BEES.max); // the poison it applies needs an engine hook
      }
      if (c.now >= b.next) {
        b.next = c.now + BEES.moveEvery;
        c.stepToward(b.npc, p);
      }
    }
  };

  // ---- death ----

  const volatility = (c: EncounterContext, sol: NpcState): void => {
    const gib = c.spawnNpc({ ...addSpawn(GIB_ID, '', sol.tile, 5, -1), attackable: false, blocksNpcs: false });
    c.playSeq(refOf(gib), SEQ.gib);
    const centre = centreOf(sol.tile);
    c.mapAnim(centre, SPOT.explosion, 0);
    c.sound(SOUND.explosion);
    const r = 2 + opts.volatility;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) c.mapAnim({ x: centre.x + dx, y: centre.y + dy, plane: centre.plane }, SPOT.explosionTile, 0);
    const p = c.world.player.tile;
    if (!c.world.player.dead && cheb(p, centre) <= r) hitNow(c, 'Volatility', VOLATILITY_MIN, VOLATILITY_MAX);
    if (opts.volatility >= 3) c.addLoc({ id: LOC.pool, tile: centre, shape: 10, rotation: 0 });
  };

  // ---- controllers ----

  const act = (c: EncounterContext, sol: NpcState): void => {
    // Practice pick, then the opening / post-transition spear (unless shields are forced), then specials.
    let a: Action;
    if (s.forced) a = s.forced;
    else if (s.forceSpear && opts.style !== 'Shield') a = 'spear';
    else if (specialDue(c)) a = s.phase >= 2 && c.world.rng.int(1) === 0 ? 'grapple' : 'triple';
    else if (opts.style === 'Spear') a = 'spear';
    else if (opts.style === 'Shield') a = 'shield';
    else a = c.world.rng.int(1) === 0 ? 'spear' : 'shield';
    s.forced = null;
    s.forceSpear = false;
    if (a === 'triple') triple(c, sol);
    else if (a === 'grapple') grapple(c, sol);
    else regular(c, sol, a);
  };

  const chase = (c: EncounterContext, sol: NpcState): void => {
    const p = c.world.player.tile;
    if (!c.stepToward(sol, p)) return;
    const now = c.world.npc(sol.index) ?? sol;
    if (c.world.distance(areaOf(now), { ...p, size: 1 }) > RUN_DISTANCE) c.stepToward(sol, p);
  };

  const solController: NpcController = {
    tick(n, c) {
      if (n.dead || c.world.player.dead) return;
      const d = c.world.distance(areaOf(n), { ...c.world.player.tile, size: 1 });
      if (c.now >= s.nextAction) {
        if (s.phase < PHASE_HP.length && n.hp < PHASE_HP[s.phase]!) {
          transition(c, n); // replaces the action, whatever the player's position
          return;
        }
        // An attack needs the player adjacent (or under him) at the start of the tick (sol.md 3).
        if (d <= 1 && opts.attacks) {
          act(c, n);
          return;
        }
      }
      if (c.now >= s.moveLockUntil && d > 1) chase(c, n);
    },
    onHit(n, _dmg, hpBefore, c) {
      if (opts.totemic && !s.totem && s.totemRespawn < 0 && hpBefore >= TOTEM.hp && n.hp < TOTEM.hp && n.hp > 0) spawnTotem(c);
    },
    onDeath(n, c) {
      s.deathTick = c.now;
      c.playSeq(refOf(n), SEQ.death);
      c.spotAnim(refOf(n), SPOT.death, 0);
      c.message(killCountMessage(1));
      const line = DEATH_LINES[c.world.rng.int(DEATH_LINES.length - 1)]!;
      at(c.now + DEATH_SAY_DELAY, (cc) => say(cc, n, line));
      for (const cr of s.crystals) c.playSeq(refOf(cr.npc), CRYSTAL_SEQ.despawn);
      at(c.now + CRYSTAL_DESPAWN, (cc) => s.crystals.forEach((cr) => cc.despawnNpc(cr.npc)));
      at(c.now + DESPAWN_AFTER_DEATH, (cc) => {
        cc.despawnNpc(n);
        if (s.totem) cc.despawnNpc(s.totem.npc);
        for (const b of s.bees) cc.despawnNpc(b.npc);
        if (opts.volatility > 0) volatility(cc, n);
        s.gone = true;
      });
    },
  };

  const addController: NpcController = {
    tick() {},
    onDeath(n, c) {
      if (s.totem && n.index === s.totem.npc.index) {
        s.totemRespawn = c.now + TOTEM.respawn;
        c.despawnNpc(n);
      }
      const bee = s.bees.find((b) => b.npc.index === n.index);
      if (bee) {
        c.despawnNpc(n);
        s.bees = s.bees.filter((b) => b !== bee);
        at(c.now + BEES.respawn, (cc) => spawnBee(cc, randomArenaTile(cc)));
      }
    },
  };

  return {
    state: s,
    onTickStart(c) {
      for (const e of schedule.filter((x) => x.tick === c.now)) e.run(c);
      for (let i = schedule.length - 1; i >= 0; i--) if (schedule[i]!.tick <= c.now) schedule.splice(i, 1);
      if (c.world.player.dead) {
        if (!playerDeathSaid && alive()) say(c, s.sol!, PLAYER_DEATH_LINES[c.world.rng.int(PLAYER_DEATH_LINES.length - 1)]!);
        playerDeathSaid = true;
        return;
      }
      if (!alive()) return;
      // Standing on sand at the end of the previous tick (sol.md 8).
      const p = c.world.player.tile;
      const k = keyOf(p);
      if (s.sand.has(k) && (s.sandAt.get(k) ?? -Infinity) < c.now) hitNow(c, 'Molten sand', SAND_MIN, SAND_MAX);
      if (s.enrageFrom >= 0 && c.now >= s.enrageFrom && (c.now - s.enrageFrom) % ENRAGE_SAND_EVERY === 0) sandBeams(c, 1, false);
      for (const cr of s.crystals) crawl(c, cr);
      if (opts.lasers) lasers(c);
      if (opts.totemic && !s.totem && s.totemRespawn >= 0 && c.now >= s.totemRespawn) {
        s.totemRespawn = -1;
        spawnTotem(c);
      } else if (s.totem && s.totem.npc.dead) s.totem = null;
      totemTick(c);
      beesTick(c);
    },
    controller(n) {
      if (s.sol && n.index === s.sol.index) return solController;
      return n.spawn.combat === ADD_COMBAT ? addController : undefined;
    },
    status: () => (s.gone ? 'won' : 'running'),
    practice(id, c) {
      if (id === 'nextSpear') s.forced = 'spear';
      if (id === 'nextShield') s.forced = 'shield';
      if (id === 'nextTriple') s.forced = 'triple';
      if (id === 'nextGrapple') s.forced = 'grapple';
      const m = /^phase([1-5])$/.exec(id);
      if (m && alive()) {
        const before = s.sol!.hp;
        c.setNpcHp(s.sol!, PHASE_HP[Number(m[1]) - 1]! - 1);
        // setNpcHp skips onHit, which spawns the totem below 750.
        if (opts.totemic && !s.totem && s.totemRespawn < 0 && before >= TOTEM.hp && s.sol!.hp < TOTEM.hp) spawnTotem(c);
      }
    },
    onPacket(packet: InputPacket, c) {
      const g = s.grapple;
      if (packet.kind !== 'unequip' || !g || packet.slot !== g.call.slot) return false;
      return defend(c, c.now);
    },
    onPlayerHit(damage, label, c) {
      if (label === 'Sol Heredit grapple' && s.grapple) grappleDamage(c, s.grapple);
      if (damage <= 0) return;
      if (opts.blasphemy > 0) c.drainPrayer(Math.floor(damage * BLASPHEMY_DRAIN[opts.blasphemy])); // rounding UNVERIFIED
      if (opts.doom > 0) {
        s.doomStacks++;
        if (s.doomStacks >= DOOM_LIMIT[opts.doom]) c.killPlayer('Doom');
      }
    },
  };
}
