// The running Colosseum fight (docs/bosses/colosseum.md 2): waves 1-11, the modifier offer between them, then Sol
// Heredit's own fight (src/content/sol) takes over.

import { Collision, type EncounterContext, type EncounterInstance, type EncounterOptions, type NpcController, type NpcState, type Tile } from '../../shared';
import { createFight as createSolFight } from '../sol/fight';
import { SOL_COMBAT } from '../sol/data';
import {
  BEES, BEES_ID, BEES_SEQ, BLASPHEMY_DRAIN, DEATH_TICKS, DOOM_LIMIT, FRAILTY_PERCENT, GREETING, INTERMISSION_DELAY, JAVELIN, LAST_WAVE, MANTICORE,
  MINIMUS, MINIMUS_START, MODIFIERS, MONSTERS, MYOPIA_TILES, PLAYER_START, REENTRY_EXTRA, REINFORCEMENT_DELAY, SAND, SAND_LOC, SPOT, TIERS,
  VOLATILITY, WAVE_START_DELAY, local, monsterSpawn, tierOf, type Kind, type ModifierId, type Tier,
} from './data';
import { PLAYER, firstAttackTick, refOf, takeTurn, type Mon, type Rules } from './monsters';
import { buildOffer, reinforcementSpawns, waveSpawns, type Offer, type Placed } from './waves';

/** Option ids a setup, a test or a replay can start with a modifier already taken ("mod_<id>": a tier or true). */
export const MOD_OPTION = (id: ModifierId): string => `mod_${id}`;

export interface ColosseumOptions {
  readonly intro: boolean;
  readonly warband: boolean;
  readonly reinforcements: boolean;
  readonly offers: boolean;
  /** Wave to start on (hidden option, absent = 1). */
  readonly startWave: number;
}

export function readOptions(o: EncounterOptions): ColosseumOptions {
  const w = Number(o.startWave);
  return {
    intro: o.intro !== false, warband: o.warband !== false, reinforcements: o.reinforcements !== false, offers: o.offers !== false,
    startWave: Number.isInteger(w) && w >= 1 && w <= LAST_WAVE + 1 ? w : 1,
  };
}

type Phase = 'wave' | 'between' | 'offer' | 'sol';

/** Everything the tests read; the fight keeps no other state. */
export interface ColosseumState {
  phase: Phase;
  /** The wave on now, or the one just cleared (0 before the first). */
  wave: number;
  /** Tick the wave's monsters were placed. */
  placedTick: number;
  clearedTick: number;
  levels: Record<ModifierId, number>;
  offer: Offer[];
  doomStacks: number;
  mons: Map<number, Mon>;
  log: { tick: number; what: string }[];
  /** High javelins thrown: the tile each lands on and its landing tick. */
  javelins: { tile: Tile; land: number }[];
  sol: (EncounterInstance & { readonly state: unknown }) | null;
  /** The options Sol's fight runs with (the setup's plus the modifiers taken), from the hand-over. */
  solOptions: EncounterOptions | null;
}

const ARENA_BOX = { x0: 18, x1: 45, y0: 20, y1: 49 } as const;
const key = (t: { x: number; y: number }): string => `${t.x},${t.y}`;

export function createFight(ctx: EncounterContext): EncounterInstance & { readonly state: ColosseumState } {
  const o = readOptions(ctx.options);
  const levels = Object.fromEntries(MODIFIERS.map((m) => {
    const v = ctx.options[MOD_OPTION(m.id)];
    return [m.id, typeof v === 'string' ? Math.min(m.levels, tierOf(v)) : v === true ? 1 : 0];
  })) as Record<ModifierId, number>;
  const s: ColosseumState = { phase: 'between', wave: 0, placedTick: -1, clearedTick: -1, levels, offer: [], doomStacks: 0, mons: new Map(), log: [], javelins: [], sol: null, solOptions: null };
  const baseHp = ctx.world.player.skills.hitpoints.base;

  let gen = 0;
  const schedule: { tick: number; gen: number; run: (c: EncounterContext) => void }[] = [];
  const at = (tick: number, run: (c: EncounterContext) => void): void => void schedule.push({ tick, gen, run });
  const note = (c: EncounterContext, what: string): void => void s.log.push({ tick: c.now, what });

  let minimus: NpcState | null = null;
  const bees: { npc: NpcState; next: number }[] = [];
  /** Molten sand tiles and the tick each appeared (it burns from the tick after). */
  const sand = new Map<string, { tile: Tile; at: number; permanent: boolean }>();

  const lv = (id: ModifierId): Tier => Math.min(3, s.levels[id]) as Tier;
  const rules: Rules = {
    get relentless() { return lv('relentless'); },
    get mantimayhem() { return lv('mantimayhem'); },
    mons: () => [...s.mons.values()],
    highJavelin: (c) => highJavelin(c),
  };

  const applyLevels = (c: EncounterContext): void => {
    if (lv('frailty') > 0) c.modifyPlayer({ maxHitpoints: Math.floor((baseHp * (100 - FRAILTY_PERCENT[lv('frailty')])) / 100) });
    if (lv('myopia') > 0) c.modifyPlayer({ attackRangeDelta: -MYOPIA_TILES[lv('myopia')] });
  };
  applyLevels(ctx);

  /** Typeless hazard hit on the player now. */
  const hazard = (c: EncounterContext, label: string, min: number, max: number): void => {
    c.queueHit({
      source: PLAYER, target: PLAYER, style: 'typeless', maxHit: max, minHit: min, prayerTick: c.now, applyTick: c.now,
      accuracy: 'always', blockedByPrayer: false, capped: false, label,
    });
  };

  const blocked = (c: EncounterContext, t: Tile): boolean => (c.world.collision.flags(t.x, t.y, t.plane) & Collision.BlockMovementFull) !== 0;
  const randomFloor = (c: EncounterContext): Tile => {
    for (let i = 0; i < 40; i++) {
      const t = local(ARENA_BOX.x0 + c.world.rng.int(ARENA_BOX.x1 - ARENA_BOX.x0), ARENA_BOX.y0 + c.world.rng.int(ARENA_BOX.y1 - ARENA_BOX.y0));
      if (!blocked(c, t)) return t;
    }
    return PLAYER_START;
  };

  // ---- monsters ----

  const spawnMon = (c: EncounterContext, p: Placed): void => {
    const npc = c.spawnNpc(monsterSpawn(p.kind, p.tile));
    const def = MONSTERS[p.kind];
    if (def.seq.spawn !== undefined) c.playSeq(refOf(npc), def.seq.spawn);
    c.setTarget(npc, PLAYER);
    c.face(npc, PLAYER);
    s.mons.set(npc.index, {
      npc, kind: p.kind, spawnTick: c.now, ...(p.role !== undefined ? { role: p.role } : {}), nextAttack: firstAttackTick(c.now), deathTick: -1,
      attacks: 0, order: null, shown: [], volleyTick: null,
    });
  };

  const explosion = (c: EncounterContext, kind: Kind, tile: Tile, size: number): void => {
    const family = kind === 'manticore' ? 'manticore' : kind === 'minotaur' ? 'minotaur' : kind === 'javelin' || kind === 'shockwave' ? 'colossus' : 'human';
    const r = VOLATILITY.radius[lv('volatility')];
    const centre = { x: tile.x + Math.floor((size - 1) / 2), y: tile.y + Math.floor((size - 1) / 2), plane: tile.plane };
    c.mapAnim(centre, SPOT.explosion[family], 0);
    let hurt = false;
    const p = c.world.player.tile;
    for (let y = tile.y - r; y < tile.y + size + r; y++) {
      for (let x = tile.x - r; x < tile.x + size + r; x++) {
        const t = { x, y, plane: tile.plane };
        if (blocked(c, t)) continue;
        c.mapAnim(t, SPOT.explosionTile, 0, 2 * Math.max(Math.abs(x - centre.x), Math.abs(y - centre.y)));
        if (x === p.x && y === p.y) hurt = true;
      }
    }
    if (hurt && !c.world.player.dead) hazard(c, 'Volatility', VOLATILITY.min, VOLATILITY.max);
    if (lv('volatility') >= 3) coverSand(c, centre);
  };

  /** A dead monster is gone 3-4 ticks after the kill; with Volatility it explodes on that tick. */
  const remove = (c: EncounterContext, m: Mon): void => {
    s.mons.delete(m.npc.index);
    const tile = m.npc.tile;
    c.despawnNpc(m.npc);
    if (lv('volatility') > 0) explosion(c, m.kind, tile, m.npc.spawn.size);
  };

  const monCtl: NpcController = {
    modifyPlayerAttack(n, attack) {
      if (attack.special) return;
      const kind = s.mons.get(n.index)?.kind;
      if ((kind === 'archer' && attack.style === 'melee') ||
          (kind === 'seer' && attack.style === 'ranged') ||
          (kind === 'berserker' && attack.style === 'magic')) {
        return { alwaysHit: true, maxHit: true };
      }
    },
    tick(n, c) {
      const m = s.mons.get(n.index);
      if (m && s.phase === 'wave') takeTurn(c, m, rules);
    },
    onHit(n, _d, _before, c) {
      const m = s.mons.get(n.index);
      const defend = m && MONSTERS[m.kind].seq.defend;
      if (m && defend !== undefined && n.hp > 0) c.playSeq(refOf(n), defend);
    },
    onDeath(n, c) {
      const m = s.mons.get(n.index);
      if (!m) return;
      m.deathTick = c.now;
      c.playSeq(refOf(n), MONSTERS[m.kind].seq.death);
      if (m.kind === 'manticore') c.sound(MANTICORE.deathSound);
      at(c.now + DEATH_TICKS[m.kind], (cc) => remove(cc, m));
    },
  };

  // ---- sand, javelins, bees ----

  const coverSand = (c: EncounterContext, t: Tile): void => {
    const permanent = lv('reentry') >= 2;
    if (blocked(c, t) || (sand.has(key(t)) && !permanent)) return;
    sand.set(key(t), { tile: t, at: c.now, permanent });
    c.addLoc({ id: SAND_LOC, tile: t, shape: 10, rotation: c.world.rng.int(3) });
  };

  const clearSand = (c: EncounterContext, all: boolean): void => {
    for (const [k, v] of [...sand]) {
      if (v.permanent && !all) continue;
      c.removeLoc(v.tile, 10);
      sand.delete(k);
    }
  };

  /** Thrown at `c.now`: aimed at the player's tile 2 ticks later (where they stood at the end of the next tick), marked at +3, lands at +6. */
  const highJavelin = (c: EncounterContext): void => {
    const wave = s.wave;
    const thrown = c.now;
    const landTick = thrown + JAVELIN.landTicks;
    const live = (): boolean => s.phase === 'wave' && s.wave === wave;
    at(thrown + JAVELIN.aimTicks, (ca) => {
      if (!live()) return;
      const tile = { ...ca.world.player.tile };
      s.javelins = [...s.javelins.filter((j) => j.land >= ca.now), { tile, land: landTick }];
      const on = (cc: EncounterContext): boolean => cc.world.player.tile.x === tile.x && cc.world.player.tile.y === tile.y;
      // Ignores prayer (WIKI); a player off the tile takes nothing.
      ca.queueHitIf({
        source: PLAYER, target: PLAYER, style: 'typeless', maxHit: JAVELIN.highMax, minHit: JAVELIN.highMin, prayerTick: landTick, applyTick: landTick,
        accuracy: 'always', blockedByPrayer: false, capped: false, label: 'Javelin Colossus javelin',
      }, () => !live() || !on(ctx));
      at(thrown + JAVELIN.markTicks, (cm) => {
        if (!live()) return;
        cm.mapAnim(tile, SPOT.javelinHigh.shadow, 0, JAVELIN.markDelay);
        cm.mapAnim(tile, SPOT.javelinHigh.falling, 0, JAVELIN.markDelay);
        cm.sound(JAVELIN.landSound);
      });
      at(landTick, (cl) => {
        if (!live()) return;
        cl.mapAnim(tile, SPOT.javelinHigh.blast, 0);
        if (lv('reentry') === 0) return;
        coverSand(cl, tile);
        for (const [dx, dy] of REENTRY_EXTRA.slice(0, lv('reentry') - 1)) coverSand(cl, { x: tile.x + dx, y: tile.y + dy, plane: tile.plane });
      });
    });
  };

  const spawnBee = (c: EncounterContext, tile: Tile): void => {
    if (s.phase !== 'wave') return;
    const npc = c.spawnNpc({
      npcId: BEES_ID, name: 'Bee swarm', combatLevel: 0, tile, size: 2, standSeq: -1, walkSeq: -1, orientation: 0, blocksNpcs: false,
      combat: { ...SOL_COMBAT, hitpoints: 1, attack: 1, strength: 1, defence: 1, ranged: 1, magic: 1, defenceBonus: { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 }, attackBonus: 0, attackSpeed: 6 },
    });
    c.playSeq(refOf(npc), BEES_SEQ.spawn);
    bees.push({ npc, next: c.now + BEES.moveEvery });
  };

  const beesTick = (c: EncounterContext): void => {
    const p = c.world.player.tile;
    for (const b of bees) {
      if (b.npc.dead) continue;
      const t = b.npc.tile;
      if (!c.world.player.dead && p.x >= t.x && p.x <= t.x + 1 && p.y >= t.y && p.y <= t.y + 1) {
        c.playSeq(refOf(b.npc), BEES_SEQ.attack);
        hazard(c, 'Bee swarm', BEES.min, BEES.max);
      }
      if (c.now >= b.next) {
        b.next = c.now + BEES.moveEvery;
        c.stepToward(b.npc, p);
      }
    }
  };

  const beeCtl: NpcController = {
    tick() {},
    onDeath(n, c) {
      const i = bees.findIndex((b) => b.npc.index === n.index);
      if (i < 0) return;
      bees.splice(i, 1);
      c.despawnNpc(n);
      const wave = s.wave;
      at(c.now + BEES.respawn, (cc) => s.phase === 'wave' && s.wave === wave && spawnBee(cc, randomFloor(cc)));
    },
  };

  const clearBees = (c: EncounterContext): void => {
    for (const b of bees.splice(0)) c.despawnNpc(b.npc);
  };

  // ---- waves ----

  const say = (c: EncounterContext, text: string): void => c.message(text);

  const placeWave = (c: EncounterContext, n: number): void => {
    s.wave = n;
    s.phase = 'wave';
    s.placedTick = c.now;
    s.clearedTick = -1;
    s.doomStacks = 0;
    note(c, `wave ${n}`);
    say(c, `<col=ff3045>Wave: ${n}</col>`);
    for (const p of waveSpawns(n, c.world.player.tile, c.world.rng, { warband: o.warband, quartet: lv('quartet') > 0, dynamicDuo: lv('dynamicduo') > 0 })) spawnMon(c, p);
    for (let i = 0; i < lv('bees'); i++) spawnBee(c, randomFloor(c));
    if (o.reinforcements) {
      at(c.now + REINFORCEMENT_DELAY, (cc) => {
        if (s.phase !== 'wave' || s.wave !== n || s.clearedTick >= 0) return;
        note(cc, 'reinforcements');
        for (const p of reinforcementSpawns(n, cc.world.player.tile, cc.world.rng)) spawnMon(cc, p);
      });
    }
  };

  /** "m:ss.ss" from the ticks since the monsters were placed (REC 1232: 17 ticks = 0:10.20). */
  const duration = (ticks: number): string => {
    const secs = ticks * 0.6;
    const m = Math.floor(secs / 60);
    return `${m}:${(secs - m * 60).toFixed(2).padStart(5, '0')}`;
  };

  const waveCleared = (c: EncounterContext): void => {
    s.clearedTick = c.now;
    s.phase = 'between';
    note(c, `cleared ${s.wave}`);
    say(c, `Wave ${s.wave} completed! Wave duration: <col=ff3045>${duration(c.now - s.placedTick)}</col>`);
    s.doomStacks = 0;
    clearBees(c);
    clearSand(c, false);
    at(c.now + INTERMISSION_DELAY, intermission);
  };

  // ---- modifier offer ----

  const spawnMinimus = (c: EncounterContext, tile: Tile): NpcState => {
    const npc = c.spawnNpc({
      npcId: MINIMUS.npcId, name: 'Minimus', combatLevel: 0, tile, size: 1, standSeq: MINIMUS.stand, walkSeq: MINIMUS.stand, orientation: 0, attackable: false,
      combat: { ...SOL_COMBAT, hitpoints: 1, defenceBonus: { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 } },
    });
    minimus = npc;
    return npc;
  };

  const intermission = (c: EncounterContext): void => {
    const next = s.wave + 1;
    if (next > LAST_WAVE && !o.offers) return handover(c);
    if (!o.offers) return placeNext(c, next);
    const p = c.world.player.tile;
    const m = spawnMinimus(c, { x: p.x, y: p.y + 1, plane: p.plane });
    c.playSeq(refOf(m), MINIMUS.spawn);
    startOffer(c, next);
  };

  const startOffer = (c: EncounterContext, next: number): void => {
    s.phase = 'offer';
    s.offer = buildOffer(s.levels, next, c.world.rng);
    note(c, `offer ${next}`);
    if (s.offer.length === 0) return void pick(c, -1);
    say(c, `Minimus offers a modifier before ${next > LAST_WAVE ? 'Sol Heredit' : `wave ${next}`}. Choose one in the Actions menu:`);
    s.offer.forEach((x, i) => say(c, `${i + 1}. ${x.label}: ${x.text}`));
  };

  const placeNext = (c: EncounterContext, next: number): void => {
    if (next > LAST_WAVE) return handover(c);
    s.phase = 'between';
    at(c.now + WAVE_START_DELAY, (cc) => placeWave(cc, next));
  };

  /** Take offer i (-1 = nothing to take) and go on to the next wave. */
  const pick = (c: EncounterContext, i: number): void => {
    if (s.phase !== 'offer') return say(c, 'Minimus has no modifier to offer.');
    const choice = s.offer[i];
    if (i >= 0 && !choice) return;
    if (choice) {
      s.levels[choice.id] = choice.level;
      applyLevels(c);
      note(c, `pick ${choice.id} ${choice.level}`);
      say(c, `You take ${choice.label}.`);
    }
    s.offer = [];
    if (minimus) c.despawnNpc(minimus);
    minimus = null;
    placeNext(c, s.wave + 1);
  };

  // ---- Sol Heredit ----

  /** The options Sol's fight reads: the run's modifiers as tiers (Frailty and Myopia are already applied to the player). */
  const solOptions = (): EncounterOptions => {
    const tier = (id: ModifierId): string => TIERS[lv(id)]!;
    return { ...ctx.options, relentless: tier('relentless'), blasphemy: tier('blasphemy'), doom: tier('doom'), volatility: tier('volatility'), bees: tier('bees'), frailty: 'Off', myopia: 'Off', totemic: false };
  };

  function handover(c: EncounterContext): void {
    gen++;
    for (const m of s.mons.values()) c.despawnNpc(m.npc);
    s.mons.clear();
    clearBees(c);
    clearSand(c, true);
    if (minimus) c.despawnNpc(minimus);
    minimus = null;
    s.phase = 'sol';
    s.wave = LAST_WAVE + 1;
    note(c, 'sol');
    s.solOptions = solOptions();
    const derived = Object.create(c, { options: { value: s.solOptions } }) as EncounterContext;
    s.sol = createSolFight(derived);
  }

  // ---- start ----

  ctx.placePlayer(PLAYER_START);
  if (o.startWave > LAST_WAVE) {
    handover(ctx);
  } else {
    const m = spawnMinimus(ctx, MINIMUS_START);
    ctx.say(m, GREETING);
    if (o.offers && o.startWave === 1) {
      ctx.playSeq(refOf(m), MINIMUS.spawn);
      startOffer(ctx, 1);
    } else {
      ctx.despawnNpc(m);
      minimus = null;
      placeNext(ctx, o.startWave);
    }
  }

  const practiceJump = (c: EncounterContext, n: number): void => {
    if (s.phase === 'sol') return;
    gen++;
    for (const m of s.mons.values()) c.despawnNpc(m.npc);
    s.mons.clear();
    clearBees(c);
    clearSand(c, true);
    s.offer = [];
    if (minimus) c.despawnNpc(minimus);
    minimus = null;
    s.wave = n - 1;
    s.phase = 'between';
    if (n > LAST_WAVE) return handover(c);
    at(c.now + 1, (cc) => placeWave(cc, n));
  };

  const solInst = (): (EncounterInstance & { readonly state: unknown }) | null => s.sol;

  return {
    state: s,
    onTickStart(c) {
      const sol = solInst();
      if (sol) return sol.onTickStart?.(c);
      // A cleared wave is seen on the tick after its last monster went (UNVERIFIED, third-party observation: 4 ticks after a shaman's kill).
      if (s.phase === 'wave' && s.placedTick >= 0 && c.now > s.placedTick && s.mons.size === 0) waveCleared(c);
      for (const e of schedule.filter((x) => x.tick === c.now && x.gen === gen)) e.run(c);
      for (let i = schedule.length - 1; i >= 0; i--) if (schedule[i]!.tick <= c.now) schedule.splice(i, 1);
      if (s.phase !== 'wave' || c.world.player.dead) return;
      const k = key(c.world.player.tile);
      const sandHere = sand.get(k);
      if (sandHere && sandHere.at < c.now) hazard(c, 'Molten sand', SAND.min, SAND.max);
      beesTick(c);
    },
    controller(n) {
      const sol = solInst();
      if (s.mons.has(n.index)) return monCtl;
      if (bees.some((b) => b.npc.index === n.index)) return beeCtl;
      return sol ? sol.controller(n) : undefined;
    },
    status: (c) => (s.sol ? s.sol.status(c) : c.world.player.dead ? 'lost' : 'running'),
    practice(id, c) {
      if (s.sol) return s.sol.practice?.(id, c);
      const w = /^wave(\d+)$/.exec(id);
      if (w) return practiceJump(c, Number(w[1]));
      if (id === 'sol') return practiceJump(c, LAST_WAVE + 1);
      const p = /^pick([1-3])$/.exec(id);
      if (p) pick(c, Number(p[1]) - 1);
    },
    onPacket: (packet, c) => s.sol?.onPacket?.(packet, c) ?? false,
    onPlayerHit(damage, label, c) {
      if (s.sol) return s.sol.onPlayerHit?.(damage, label, c);
      if (damage <= 0 || s.phase !== 'wave') return;
      if (lv('blasphemy') > 0) c.drainPrayer(Math.floor(damage / 5) * BLASPHEMY_DRAIN[lv('blasphemy')]);
      if (lv('doom') > 0) {
        s.doomStacks++;
        if (s.doomStacks >= DOOM_LIMIT[lv('doom')]) c.killPlayer('Doom');
      }
    },
    onPlayerAttack: (target, c, spell) => s.sol?.onPlayerAttack?.(target, c, spell),
  };
}
