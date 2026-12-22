// The simulation (docs/engine.md 2, 13; docs/architecture.md "Per tick"). One runTick = one 600 ms game tick:
//   1 encounter.onTickStart
//   2 npcs in index order: player hits due on them, then their controller (AI, attacks, steps)
//   3 player: packets in order (walk/opnpc last wins), npc hits whose prayerTick is now (prayer read + roll +
//     cap), hits whose applyTick is now, attack, move (1 or 2 tiles), attack, prayer drain, energy, timers
//   4 snapshot

import {
  Collision,
  CYCLES_PER_TICK,
  INVENTORY_SIZE,
  locKey,
  protectionFor,
  type ActorKey,
  type ActorRef,
  type Area,
  type Assets,
  type CollisionMap,
  type CombatEvent,
  type CreateEngine,
  type Encounter,
  type EncounterContext,
  type EncounterInstance,
  type EngineStart,
  type EquipSlot,
  type HitSpec,
  type InputPacket,
  type ItemTables,
  type LocView,
  type OpLocView,
  type NpcCombat,
  type NpcState,
  type OverlayItem,
  type PlayerAttackInfo,
  type PlayerAttackMod,
  type PlayerState,
  type PoisonCure,
  type Prayer,
  type Rng,
  type Skill,
  type TickReport,
  type Tile,
  type World,
  type WeaponStyle,
  type WorldSnapshot,
  faceToward,
  npcHasAttribute,
  SETUP_OPTION,
  stepDirection,
  withNpcStats,
  npcStats,
  castProblem,
  COMBAT_SPELLS,
  payRunes,
  runeSupply,
  spellBaseMax,
  spellRow,
  BIND_IMMUNITY,
  SPELL_ATTACK_SPEED,
  SPLASH,
  type CombatSpell,
  wornOff,
} from '../shared';
import { addLoc as addLocCollision, areaDistance, createCollisionMap, inMeleeDistance, layeredCollision, meleeReach, rectReach, withNpcBlocks, type LayeredCollisionMap, type MutableCollisionMap } from './collision';
import {
  clawExpected,
  clawHits,
  drainedDefence,
  hitChance,
  meanHit,
  magicMaxHit,
  meanRoll,
  meleeMaxHit,
  mulFloor,
  npcAttackRoll,
  npcDefenceRoll,
  playerAttackRoll,
  playerDefenceRoll,
  playerHitDamage,
  playerHitDelay,
  rangedMaxHit,
  rollAccuracy,
  sweepCount,
  sweepExpected,
  sweepHits,
  twistedBow,
  type Attacker,
} from './combat';
import { consume, prepot, staminaActive, tickTimed } from './consumables';
import { crystalFactors, obsidianBonus, rangedClassOf, rubyCanFire, SANG_PROC, SANGUINESTI_STAFF, spellStages, specBoltChance, staffBaseMax, targetStages, TUMEKENS_SHADOW, TWINFLAME_SPEED, twinflameSecond, TWISTED_BOW } from './gear';
import { MAX_RUN_ENERGY, runDrain, runRegen, staminaDrain } from './energy';
import { HOME_TELE_SEQS, homeTeleStep } from './hometele';
import { BULWARK_BLOCK_DAMAGE, bulwarkBlocks, pummelStrength } from './items/facts';
import { ammoKind, ammoMismatch, attackSeqFor, blockSeqFor, boltEffect, FLIGHT, flightEnd, itemName, itemWeight, shotFor, ZORYA_FLOW, type Shot, type SpecDef } from './items/table';
import { specMax, weaponHits } from './weaponhits';
import {
  BOOK_OF_THE_DEAD, DEATH_CHARGE, DEATH_CHARGE_ENERGY, DEATH_CHARGE_TICKS, DEATH_CHARGE_XP_TENTHS, THRALL_ATTACK_SPEED, THRALL_CAST_SEQ, THRALL_COMBAT,
  THRALL_COOLDOWN, THRALL_FIRST_ATTACK, THRALL_IMMUNE, THRALL_MAX_HIT, THRALL_PRAYER, THRALL_XP_TENTHS, thrallFlightEnd, thrallHitDelay,
  THRALLS, thrallTicks,
} from './thrall';
import { accuracyFactor, canAutocast, drainShare, FREEZE_IMMUNITY, freezeTicks, healShare, multiTargets, POISON_INTERVAL, poisonDamage, poisonSeverity, SMOKE_POISON_CHANCE, SPELL_RANGE, SPELL_STYLE, SPELL_STYLE_DEFENSIVE, spellDamageXp } from './magic';
import { findPath, goalStep, naiveStep, routeTiles, sideGoal } from './pathfind';
import { activate, drainTick, magicDamagePercent, PRAYER_INFO, PRAYER_SOUND, SOUND_PRAYER_OFF, SOUND_PRAYER_OUT } from './prayer';
import { createRng } from './rng';
import { buildSnapshot, HEALTH_BAR_CYCLES, slotWearPos, type SnapshotLog, type WearPositions } from './snapshot';
import { frameSounds } from './seqsound';
import {
  createPlayer,
  currentStyle,
  NO_ASSETS,
  STAT_TICKS,
  voidSet,
  weaponOf,
  wornBonuses,
  type Approach,
  type NpcHit,
  type NpcInternal,
  type PlayerHit,
  type PlayerInternal,
  type WeaponView,
} from './state';

/** Seq ids the engine plays itself (seqtypes names: human_eat 829, human_death 836). */
export const SEQ_EAT = 829;
export const SEQ_DEATH = 836;
/** Synths on the consume tick (recordings, seq 829 ticks): eat 2393, drink 2401. */
export const SOUND_EAT = 2393;
export const SOUND_DRINK = 2401;
/** Synth on the local player's splat tick, delay 20 cycles (4591/4591 recorded): 511 on a 0, 518-521 on damage. */
export const SOUND_BLOCKED = 511;
export const SOUNDS_HIT = [518, 519, 520, 521] as const;
const HIT_SOUND_DELAY = 20;
/** Ticks between special attack regen steps (wiki: 10% per 30 s); stat steps are STAT_TICKS (state.ts). */
const SPEC_TICKS = 50;
/** Shield Bash: 9 others (10 with the target) within 5 tiles, -5% of the highest offensive level [W Dinh's_bulwark]. */
const DEMONBANE_REFUSAL = 'This spell can only be cast on demons.';
const SHIELD_BASH_OTHERS = 9;
const SHIELD_BASH_RADIUS = 5;
const SHIELD_BASH_DRAIN = 0.05;

const OP_DROP = 4;

interface Run {
  encounter: Encounter;
  instance: EncounterInstance;
  items: ItemTables;
  assets: Assets;
}

export const createEngine: CreateEngine = (opts = {}) => {
  const addon = opts.addon ?? null;
  let tick = 0;
  /** The tick an attack click was last applied on (the route of a click reads the npc where it began the tick). */
  let clickedTick = -1;
  let rng: Rng = createRng(1);
  /** Picks that never change a game outcome (which hit sound), kept off the combat stream. */
  let cosmetic: Rng = createRng(2);
  let collision: LayeredCollisionMap = layeredCollision(createCollisionMap(0, 0, 0, 0));
  let player: PlayerInternal = createPlayer(emptyLoadout(), { x: 0, y: 0, plane: 0 });
  let npcs: NpcInternal[] = [];
  let nextNpcIndex = 0;
  let npcHits: NpcHit[] = [];
  let playerHits: PlayerHit[] = [];
  let run: Run | null = null;
  let log: SnapshotLog = emptyLog();
  let events: CombatEvent[] = [];
  let snap: WorldSnapshot | null = null;
  let status: TickReport['status'] = 'running';

  const cycleBase = (): number => tick * CYCLES_PER_TICK;
  const areaOf = (t: Tile, size: number): Area => ({ x: t.x, y: t.y, plane: t.plane, size });
  const playerArea = (): Area => areaOf(player.tile, 1);
  const npcArea = (n: NpcInternal): Area => areaOf(n.tile, n.spawn.size);
  const findNpc = (index: number): NpcInternal | undefined => npcs.find((n) => n.index === index && !n.removed);
  const refOf = (n: NpcInternal): ActorRef => ({ kind: 'npc', index: n.index });
  const PLAYER_REF: ActorRef = { kind: 'player', pid: 0 };
  /** Whether `n` is an npc other npcs are blocked by (docs/engine.md 4.1). */
  const blocksOthers = (n: NpcInternal): boolean => !n.dead && n.spawn.blocksNpcs !== false;
  /** A step of the player onto `tile` clears the block of each size-1 npc standing there (docs/engine.md 4.1). */
  const playerCrossed = (tile: Tile): void => {
    for (const o of npcs) {
      if (o.spawn.size === 1 && o.tile.x === tile.x && o.tile.y === tile.y && o.tile.plane === tile.plane && blocksOthers(o)) o.blockCleared = true;
    }
  };
  const covers = (origin: Tile, size: number, t: Tile): boolean =>
    t.plane === origin.plane && t.x >= origin.x && t.y >= origin.y && t.x < origin.x + size && t.y < origin.y + size;
  /** A blocking body clears the tiles it leaves, then flags its new footprint, in npc turn order. */
  const npcSettled = (n: NpcInternal, from?: Tile): void => {
    if (from && from.x === n.tile.x && from.y === n.tile.y && from.plane === n.tile.plane) return;
    if (n.blockCleared) delete n.blockCleared;
    if (!blocksOthers(n)) return;
    const size = n.spawn.size;
    for (const o of npcs) {
      if (o === n || o.spawn.size !== 1 || !blocksOthers(o)) continue;
      if (covers(n.tile, size, o.tile)) {
        if (o.blockCleared) delete o.blockCleared;
      } else if (from && covers(from, size, o.tile)) o.blockCleared = true;
    }
  };
  const setNpcTile = (n: NpcInternal, tile: Tile): void => {
    const from = n.tile;
    n.tile = tile;
    npcSettled(n, from);
  };
  /** Moves a live npc one step as picked by `pick` against the map with the other npcs that block (docs/engine.md 4.1). */
  const stepNpc = (index: number, pick: (col: CollisionMap, area: Area) => [number, number] | null): boolean => {
    const n = findNpc(index);
    if (!n || n.dead || tick <= n.frozenUntil) return false;
    // Npcs step one at a time in index order onto the others' current tiles (docs/engine.md 4.1).
    const blockers = n.spawn.blocksNpcs === false ? [] : npcs.filter((o) => o !== n && !o.blockCleared && blocksOthers(o)).map(npcArea);
    const step = pick(withNpcBlocks(collision, blockers), npcArea(n));
    if (!step) return false;
    setNpcTile(n, { x: n.tile.x + step[0], y: n.tile.y + step[1], plane: n.tile.plane });
    n.moveMode = n.moveMode === 'walk' ? 'run' : 'walk';
    n.steps.push(n.tile);
    if (!n.facing) n.orientation = n.faceCoord ? coordAngle(n, n.faceCoord) : stepDirection(step[0], step[1], n.orientation);
    return true;
  };
  const items = (): ItemTables => run?.items ?? { combat: () => undefined, consumable: () => undefined, ids: () => [] };
  /** An obj's wearPos1..3 from its def, else its slot's position. */
  const wearPos: WearPositions = (id, slot) => {
    const o = run?.assets.obj(id);
    return o ? [o.wearPos1, o.wearPos2, o.wearPos3] : slotWearPos(id, slot);
  };

  const world: World = {
    get tick() {
      return tick;
    },
    get collision() {
      return collision;
    },
    get player(): PlayerState {
      return player;
    },
    get npcs(): readonly NpcState[] {
      return npcs.filter((n) => !n.removed);
    },
    get rng() {
      return rng;
    },
    npc: (index) => findNpc(index),
    distance: areaDistance,
    inMeleeRange: inMeleeDistance,
  };

  // ---- encounter context ----

  const presentationOf = (ref: ActorRef): NpcInternal | PlayerInternal | undefined =>
    ref.kind === 'player' ? player : findNpc(ref.index);

  const ctx: EncounterContext = {
    world,
    get assets() {
      return run?.assets ?? NO_ASSETS;
    },
    get options() {
      return startOptions;
    },
    get now() {
      return tick;
    },
    spawnNpc(spawn) {
      const npc: NpcInternal = {
        index: nextNpcIndex++,
        key: `n${nextNpcIndex - 1}`,
        // Per-style attack bonuses and the ranged defence split from NPC_STATS where content left them out.
        spawn: { ...spawn, combat: withNpcStats(spawn.npcId, spawn.combat) },
        tile: spawn.tile,
        prevTile: spawn.tile,
        hp: Math.min(spawn.combat.hitpoints, spawn.hp ?? spawn.combat.hitpoints),
        maxHp: spawn.combat.hitpoints,
        defence: Math.min(spawn.combat.defence, spawn.defence ?? spawn.combat.defence),
        dead: false,
        target: null,
        spawnTick: tick,
        data: {},
        removed: false,
        actionSeq: null,
        spotAnims: [],
        orientation: spawn.orientation,
        facing: null,
        moveMode: 'teleport',
        healthUntil: -1,
        overheadText: null,
        overheadUntil: -1,
        overhead: null,
        transparency: null,
        steps: [],
        faceCoord: null,
        instantTick: -1,
        frozenUntil: -1,
        freezeImmuneUntil: -1,
        attack: spawn.combat.attack,
        attackDrained: false,
        poisonSeverity: 0,
        poisonNextTick: -1,
        magicDefenceDrain: 0,
      };
      npcSettled(npc);
      npcs.push(npc);
      return npc;
    },
    despawnNpc(npc) {
      const n = findNpc(npc.index);
      if (!n) return;
      if (player.interaction?.npcIndex === n.index) clearInteraction();
      n.removed = true;
      npcs = npcs.filter((x) => x !== n);
      npcHits = npcHits.filter((h) => h.npcIndex !== n.index);
    },
    transformNpc(npc, fields) {
      const n = findNpc(npc.index);
      if (!n) return;
      const next = { ...n.spawn, ...fields };
      n.spawn = { ...next, combat: withNpcStats(next.npcId, next.combat) };
      // A seq of the old form's skeleton tears the new model (the skill's xform trap).
      n.actionSeq = null;
      if (n.spawn.attackable === false) endAttackOn(n);
    },
    setNpcAttackable(npc, attackable) {
      const n = findNpc(npc.index);
      if (!n || (n.spawn.attackable !== false) === attackable) return;
      n.spawn = { ...n.spawn, attackable };
      if (!attackable) endAttackOn(n);
    },
    forceMoveNpc(npc, tile, delayCycles, durationCycles) {
      const n = findNpc(npc.index);
      if (!n) return;
      const start = cycleBase() + Math.max(0, delayCycles);
      n.forceMove = { from: n.tile, startCycle: start, endCycle: start + Math.max(0, durationCycles) };
      // The mover snaps to the end tile; the renderer draws the slide from forceMove.
      setNpcTile(n, tile);
      n.prevTile = tile;
      n.steps = [];
      n.moveMode = 'teleport';
      if (n.faceCoord) n.orientation = coordAngle(n, n.faceCoord);
    },
    placePlayer(tile) {
      player.tile = tile;
      player.prevTile = tile;
      player.steps = [];
      player.route = [];
      player.destination = null;
      player.moveMode = 'teleport';
    },
    playSeq(actor, seqId, delayCycles = 0) {
      const a = presentationOf(actor);
      if (a) a.actionSeq = { seqId, startCycle: cycleBase() + delayCycles };
    },
    spotAnim(actor, spotAnimId, height, delayCycles = 0, loopCycles) {
      const a = presentationOf(actor);
      const start = cycleBase() + delayCycles;
      if (a) a.spotAnims.push({ spotAnimId, height, startCycle: start, ...(loopCycles !== undefined ? { endCycle: start + loopCycles } : {}) });
    },
    mapAnim(tile, spotAnimId, height, delayCycles = 0, loopCycles) {
      const start = cycleBase() + delayCycles;
      log.mapAnims.push({ id: log.nextId++, spotAnimId, tile, height, startCycle: start, ...(loopCycles !== undefined ? { endCycle: start + loopCycles } : {}) });
    },
    stopSpotAnim(on, spotAnimId) {
      const ends = (s: { spotAnimId: number; endCycle?: number }): boolean => s.spotAnimId === spotAnimId && s.endCycle !== undefined;
      if ('kind' in on) {
        const a = presentationOf(on);
        if (a) a.spotAnims = a.spotAnims.filter((s) => !ends(s));
      } else log.mapAnims = log.mapAnims.filter((m) => !(ends(m) && m.tile.x === on.x && m.tile.y === on.y && m.tile.plane === on.plane));
    },
    projectile(p) {
      const target = presentationOf(p.target);
      pushProjectile(p, target?.key ?? null, target?.tile ?? p.sourceTile);
    },
    projectileToTile(p) {
      pushProjectile(p, null, p.targetTile);
    },
    sound(soundId, delayCycles = 0) {
      log.sounds.push({ soundId, startCycle: cycleBase() + delayCycles, loops: 1, tile: null });
    },
    soundAt(tile, soundId, range, delayCycles = 0) {
      log.sounds.push({ soundId, startCycle: cycleBase() + delayCycles, loops: 1, tile, range });
    },
    queueHit(hit) {
      queueHit(hit);
    },
    queueHitIf(hit, cancelIf) {
      queueHit(hit, cancelIf);
    },
    damageNpc(npc, amount, source, opts) {
      const n = findNpc(npc.index);
      if (n && !n.dead) landOnNpc(n, amount, source, 'typeless', 'fixed', undefined, false, opts?.splat === false ? 'none' : 'damage');
    },
    setNpcHp(npc, hp) {
      const n = findNpc(npc.index);
      if (n && !n.dead) n.hp = Math.max(0, Math.min(n.maxHp, Math.round(hp)));
    },
    setNpcMaxHp(npc, maxHp) {
      const n = findNpc(npc.index);
      if (!n) return;
      n.maxHp = Math.max(1, Math.round(maxHp));
      n.hp = Math.min(n.hp, n.maxHp);
    },
    setNpcDefence(npc, level) {
      const n = findNpc(npc.index);
      if (n) n.defence = Math.max(0, Math.floor(level));
    },
    poisonNpc(npc, damage) {
      const n = findNpc(npc.index);
      if (n && !n.dead && damage >= 1) poisonNpc(n, 5 * Math.floor(damage));
    },
    venomNpc(npc) {
      const n = findNpc(npc.index);
      if (!n || n.dead || n.venomDamage !== undefined) return;
      const row = npcStats(n.spawn.npcId);
      if (row?.immuneVenom) {
        poisonNpc(n, VENOM_AS_POISON);
        return;
      }
      if (poisonImmune(n)) return;
      // Venom takes over the one poison timer [W Venom "Notes"]; a running poison's next proc tick is kept (UNVERIFIED).
      if (n.poisonSeverity <= 0) n.poisonNextTick = tick + POISON_INTERVAL;
      n.poisonSeverity = 0;
      n.venomDamage = VENOM_FIRST;
    },
    moveNpc(npc, tile, mode) {
      const n = findNpc(npc.index);
      if (!n) return;
      const dx = Math.sign(tile.x - n.tile.x), dy = Math.sign(tile.y - n.tile.y);
      setNpcTile(n, tile);
      n.moveMode = mode;
      if (mode === 'teleport') {
        n.prevTile = tile;
        n.steps = [];
      } else {
        n.steps.push(tile);
        if (!n.facing) n.orientation = stepDirection(dx, dy, n.orientation);
      }
      if (n.faceCoord) n.orientation = coordAngle(n, n.faceCoord);
    },
    say(npc, text) {
      const n = findNpc(npc.index);
      if (!n) return;
      n.overheadText = text;
      n.overheadUntil = cycleBase() + OVERHEAD_TEXT_CYCLES;
      // The chat line drops the overhead's <col> tags.
      log.chat.push({ kind: 'npc', text: text.replace(/<[^>]*>/g, ''), tick, speaker: n.spawn.name });
    },
    healPlayer(amount, showSplat) {
      const hp = player.skills.hitpoints;
      const cap = hpCap ?? hp.base;
      if (hp.current < cap) hp.current = Math.min(cap, hp.current + amount);
      if (showSplat) log.hitsplats.push({ target: player.key, kind: 'heal', value: amount, mine: true, startCycle: cycleBase() });
      events.push({ kind: 'heal', tick, target: PLAYER_REF, amount });
    },
    drainPrayer(points) {
      player.prayerPoints = Math.max(0, player.prayerPoints - Math.max(0, points));
    },
    killPlayer(reason) {
      if (player.dead) return;
      const dmg = player.skills.hitpoints.current;
      player.skills.hitpoints.current = 0;
      log.hitsplats.push({ target: player.key, kind: 'damage', value: dmg, mine: true, startCycle: cycleBase() });
      events.push({ kind: 'hit', tick, source: PLAYER_REF, target: PLAYER_REF, style: 'typeless', damage: dmg, prayed: null, label: reason });
      if (!avertDeath()) die();
    },
    disablePrayer(prayer, untilTick, message) {
      disabledPrayers.set(prayer, { until: untilTick, message });
      if (player.prayers.delete(prayer)) {
        player.activatedThisTick.delete(prayer);
        sound(SOUND_PRAYER_OFF);
      }
    },
    boostNextPlayerHit(untilTick) {
      boostUntil = untilTick;
    },
    readyPlayerAttack() {
      player.attackTimer = 0;
    },
    holdPlayer(untilTick, stun) {
      player.heldUntil = untilTick;
      player.stunned = stun;
      player.route = [];
      player.destination = null;
      if (stun) clearInteraction();
    },
    modifyPlayer(m) {
      if (m.maxHitpoints !== undefined) {
        hpCap = Math.max(1, Math.floor(m.maxHitpoints));
        const hp = player.skills.hitpoints;
        hp.base = Math.min(hp.base, hpCap);
        hp.current = Math.min(hp.current, hpCap);
      }
      if (m.attackRangeDelta !== undefined) rangeDelta = m.attackRangeDelta;
      if (m.attackSpeedDelta !== undefined) speedDelta = m.attackSpeedDelta;
    },
    delayPlayerAttack(ticks) {
      player.attackTimer += Math.max(0, Math.floor(ticks));
    },
    setPlayerSkill(skill, level) {
      player.skills[skill].current = Math.max(0, Math.floor(level));
    },
    poisonPlayer(damage) {
      const e = effects();
      if (poisonProof() || tick <= (e.poisonImmuneUntil ?? -1) || e.venom) return;
      const severity = 5 * Math.max(0, Math.floor(damage));
      // A weaker poison than the running one does nothing; a new one procs 30 ticks on [W Poison "Mechanics"].
      if (severity <= 0 || (e.poison && poisonDamage(e.poison.severity) > poisonDamage(severity))) return;
      e.poison = { severity, nextTick: e.poison?.nextTick ?? tick + POISON_INTERVAL };
    },
    venomPlayer() {
      const e = effects();
      if (poisonProof() || tick <= (e.venomImmuneUntil ?? -1) || e.venom) return;
      // Venom replaces poison; 6 at the first hit 18 s on [W Venom "Venom damage"].
      delete e.poison;
      e.venom = { damage: VENOM_FIRST, nextTick: tick + POISON_INTERVAL };
    },
    burnPlayer(stacks, ticks = BURN_TICKS) {
      const e = effects();
      const held = e.burn ? [...e.burn.stacks] : [];
      // At most 5 stacks; further ones are discarded [W Burn].
      for (let i = 0; i < stacks && held.length < BURN_MAX_STACKS; i++) held.push(tick + ticks);
      if (held.length > 0) e.burn = { stacks: held, nextTick: e.burn?.nextTick ?? tick + BURN_EVERY };
    },
    bleedPlayer(damage, every, ticks = BLEED_TICKS) {
      // First hit next tick, then every `every`, over the next `ticks`: the one schedule that gives all three of the
      // wiki's totals (3 every 3 = 15, 3 every 5 = 9, 42 running) [W Bleed]; the first tick is UNVERIFIED.
      const step = Math.max(1, Math.floor(every));
      effects().bleed = { damage: Math.max(0, Math.floor(damage)), every: step, nextTick: tick + 1, from: tick + 1, until: tick + ticks };
    },
    drainRunEnergy(amount) {
      player.runEnergy = Math.max(0, player.runEnergy - Math.max(0, amount));
      if (player.runEnergy === 0) {
        player.running = false;
        player.routeRun = false;
      }
    },
    setPlayerRun(running, lockUntil) {
      player.running = running;
      player.routeRun = running;
      if (lockUntil !== undefined) effects().runLockedUntil = lockUntil;
    },
    sayPlayer(text) {
      player.overheadText = text;
      player.overheadUntil = cycleBase() + OVERHEAD_TEXT_CYCLES;
      // The client also prints the local player's forced chat as a public chat line.
      log.chat.push({ kind: 'npc', text: text.replace(/<[^>]*>/g, ''), tick, speaker: PLAYER_NAME });
    },
    restorePrayer(points) {
      const base = player.skills.prayer.base;
      player.prayerPoints = Math.max(player.prayerPoints, Math.min(base, player.prayerPoints + Math.max(0, points)));
    },
    restoreSpecEnergy(amount) {
      player.specEnergy = Math.min(1000, player.specEnergy + Math.max(0, amount));
    },
    playerBonuses() {
      return wornBonuses(player, items());
    },
    forceMovePlayer(tile, delayCycles, durationCycles, opts = {}) {
      const start = cycleBase() + Math.max(0, delayCycles);
      const end = start + Math.max(0, durationCycles);
      player.forceMove = { from: player.tile, startCycle: start, endCycle: end };
      ctx.placePlayer(tile);
      clearInteraction();
      // Locked through the tick the slide ends in, unless the encounter says (the game's lock per mechanic is UNVERIFIED).
      player.lock = { until: opts.lockUntil ?? tick + Math.max(0, Math.ceil((end - cycleBase()) / CYCLES_PER_TICK) - 1), run: false };
      if (opts.seq !== undefined) player.actionSeq = { seqId: opts.seq, startCycle: start };
    },
    walkPlayer(tile, untilTick, run = false) {
      clearInteraction();
      const r = findPath(collision, player.tile, { kind: 'tile', x: tile.x, y: tile.y });
      player.route = r.found ? r.checkpoints : [];
      player.destination = player.route[player.route.length - 1] ?? null;
      // A route left when the lock ends goes on at the same pace.
      player.routeRun = run;
      player.lock = { until: untilTick, run };
    },
    takeWorn(slot, into) {
      const it = player.equipment[slot];
      if (!it) return null;
      if (into === 'inventory') {
        const free = player.inventory.findIndex((s) => s === null);
        if (free < 0) return null;
        player.inventory[free] = it;
      }
      delete player.equipment[slot];
      if (slot === 'weapon') player.specArmed = false;
      return it;
    },
    giveWorn(item, slot) {
      const tables = items();
      const off = wornOff(player.equipment, item.id, slot, !!tables.combat(item.id)?.twoHanded, (id) => !!tables.combat(id)?.twoHanded);
      if (off !== 'stack' && off.every((s) => !player.equipment[s])) {
        player.equipment[slot] = { ...item };
        if (slot === 'weapon') {
          player.specArmed = false;
          player.styleIndex = Math.min(player.styleIndex, weaponOf(player, tables).styles.length - 1);
        }
        return 'worn';
      }
      const free = player.inventory.findIndex((s) => s === null);
      if (free < 0) return null;
      player.inventory[free] = { ...item };
      return 'inventory';
    },
    setBlocked(tile, blocked) {
      if (blocked) collision.add(tile.x, tile.y, tile.plane, Collision.Object);
      else collision.remove(tile.x, tile.y, tile.plane, Collision.BlockMovementFull);
    },
    addLoc(loc) {
      const k = locKey(loc.tile, loc.shape);
      removeLocAt(loc.tile, loc.shape, false);
      dynLocs.set(k, { ...loc, seq: null });
      addLocCollision(collision, loc.tile.x, loc.tile.y, loc.tile.plane, loc.shape, loc.rotation, run?.assets.loc(loc.id));
    },
    removeLoc(tile, shape) {
      removeLocAt(tile, shape, true);
    },
    locAnim(tile, seqId, delayCycles = 0) {
      for (const [k, l] of dynLocs) {
        if (l.tile.x === tile.x && l.tile.y === tile.y && l.tile.plane === tile.plane) dynLocs.set(k, { ...l, seq: { seqId, startCycle: cycleBase() + delayCycles } });
      }
    },
    setLocClickable(loc, clickable) {
      const k = opLocKey(loc.id, loc.tile);
      if (!clickable) {
        opLocs.delete(k);
        return;
      }
      // Footprint from the def, x / y swapped on a quarter turn (LocDef sizes); no def (unit tests) = 1x1.
      const def = run?.assets.loc(loc.id);
      const odd = ((loc.rotation ?? 0) & 1) === 1;
      const sx = def?.sizeX ?? 1, sy = def?.sizeY ?? 1;
      opLocs.set(k, { id: loc.id, tile: loc.tile, sizeX: odd ? sy : sx, sizeY: odd ? sx : sy });
    },
    giveItem(objId, qty = 1) {
      const inv = player.inventory;
      const n = Math.max(0, Math.floor(qty));
      if (n === 0) return true;
      if (run?.assets.obj(objId)?.stackable) {
        const at = inv.findIndex((s) => s?.id === objId);
        const slot = at >= 0 ? at : inv.findIndex((s) => s === null);
        if (slot < 0) return false;
        inv[slot] = { id: objId, qty: (inv[slot]?.qty ?? 0) + n };
        return true;
      }
      const free = inv.flatMap((s, i) => (s === null ? [i] : []));
      if (free.length < n) return false;
      for (const i of free.slice(0, n)) inv[i] = { id: objId, qty: 1 };
      return true;
    },
    takeItem(objId, qty = 1) {
      const inv = player.inventory;
      let left = Math.max(0, Math.floor(qty));
      for (let i = 0; i < inv.length && left > 0; i++) {
        const s = inv[i];
        if (s?.id !== objId) continue;
        const take = Math.min(left, s.qty);
        left -= take;
        inv[i] = s.qty > take ? { id: objId, qty: s.qty - take } : null;
      }
      return Math.max(0, Math.floor(qty)) - left;
    },
    setVarbit(id, value) {
      varbits.set(id, value);
    },
    setNpcOverhead(npc, icon) {
      const n = findNpc(npc.index);
      if (n) n.overhead = icon;
    },
    fadeNpc(npc, from, to, delayCycles, durationCycles) {
      const n = findNpc(npc.index);
      const start = cycleBase() + delayCycles;
      if (n) n.transparency = { from, to, startCycle: start, endCycle: start + durationCycles };
    },
    setBossBarExtra(extra) {
      bossBarExtra = extra;
    },
    setScreenDarkness(level, cycles) {
      screenDarkness = Math.max(0, Math.min(255, Math.round(level)));
      screenFade = cycles === undefined ? undefined : Math.max(0, Math.round(cycles));
    },
    heal(npc, amount, showSplat) {
      const n = findNpc(npc.index);
      if (!n || n.dead) return;
      const before = n.hp;
      n.hp = Math.min(n.maxHp, n.hp + amount);
      events.push({ kind: 'heal', tick, target: refOf(n), amount: n.hp - before });
      if (showSplat) log.hitsplats.push({ target: n.key, kind: 'heal', value: amount, mine: false, startCycle: cycleBase() });
    },
    stepToward(npc, tile) {
      return stepNpc(npc.index, (col, area) => naiveStep(col, area, tile.x, tile.y));
    },
    stepAgainst(npc, tile) {
      return stepNpc(npc.index, (col, area) => {
        const [gx, gy] = sideGoal(area.x, area.y, area.size, tile.x, tile.y);
        return goalStep(col, area, gx, gy);
      });
    },
    walkRoute(npc, tile, steps) {
      let route: Tile[] | null = null;
      let taken = 0;
      for (let i = 0; i < steps; i++) {
        const moved = stepNpc(npc.index, (col, area) => {
          route ??= routeTiles(col, { x: area.x, y: area.y, plane: area.plane }, { kind: 'tile', x: tile.x, y: tile.y }).tiles;
          const next = route[i];
          if (!next) return null;
          const dx = next.x - area.x, dy = next.y - area.y;
          return area.size === 1 || col.canStep(area, dx, dy) ? [dx, dy] : null;
        });
        if (!moved) break;
        taken++;
      }
      return taken;
    },
    face(npc, target) {
      const n = findNpc(npc.index);
      if (!n) return;
      // Reset (null) keeps the current angle: the last angle to the target, else what it holds now
      // (docs/facing.md 2 rule 5); never an older step direction.
      if (!target && n.facing) n.orientation = angleToRef(n.tile, n.spawn.size, n.facing, n.orientation);
      n.facing = target;
      n.faceCoord = null;
    },
    faceTile(npc, tile, instant = false) {
      const n = findNpc(npc.index);
      if (!n) return;
      n.facing = null;
      n.faceCoord = tile;
      n.orientation = coordAngle(n, tile);
      if (instant) n.instantTick = tick;
    },
    faceAngle(npc, angle, instant = false) {
      const n = findNpc(npc.index);
      if (!n) return;
      n.facing = null;
      n.faceCoord = null;
      n.orientation = angle & 2047;
      if (instant) n.instantTick = tick;
    },
    setTarget(npc, target) {
      const n = findNpc(npc.index);
      if (n) n.target = target;
    },
    message(text, kind = 'game', speaker) {
      log.chat.push({ kind, text, tick, ...(speaker !== undefined ? { speaker } : {}) });
    },
  };

  let startOptions: EngineStart['options'] = {};

  // ---- run-scoped encounter state (reset in start) ----
  let dynLocs = new Map<string, LocView>();
  let removedLocs = new Set<string>();
  /** Clickable locs (setLocClickable) by id and tile. */
  let opLocs = new Map<string, OpLocView>();
  let disabledPrayers = new Map<Prayer, { until: number; message: string }>();
  let boostUntil = -1;
  /** Which hand the ascension crossbows fired last. */
  let altHand = false;
  /** start()'s snapshot was read before tick 1. */
  let startSeen = false;
  let hpCap: number | null = null;
  let rangeDelta = 0;
  let speedDelta = 0;
  let varbits = new Map<number, number>();
  let bossBarExtra: { readonly value: number; readonly max: number } | null = null;
  let screenDarkness = 0;
  /** Client cycles the last setScreenDarkness change takes; undefined = the 1-per-cycle step. */
  let screenFade: number | undefined;

  function pushProjectile(p: Omit<Parameters<EncounterContext['projectileToTile']>[0], 'targetTile'>, target: ActorKey | null, targetTile: Tile): void {
    log.projectiles.push({
      id: log.nextId++,
      spotAnimId: p.spotAnimId,
      source: presentationOf(p.source)?.key ?? null,
      sourceTile: p.sourceTile,
      target,
      targetTile,
      startCycle: cycleBase() + p.startCycle,
      endCycle: cycleBase() + p.endCycle,
      startHeight: p.startHeight,
      endHeight: p.endHeight,
      slope: p.slope,
      progress: p.progress,
    });
  }

  /** Damage in min..max (min absent = 0). */
  const rollRange = (min: number | undefined, max: number): number => {
    const lo = Math.max(0, Math.min(min ?? 0, max));
    return lo + rng.int(max - lo);
  };

  function queueHit(hit: HitSpec, cancelIf?: () => boolean): void {
    const spec: HitSpec = { ...hit, prayerTick: Math.max(hit.prayerTick, tick), applyTick: Math.max(hit.applyTick, hit.prayerTick, tick) };
    const src = spec.source.kind === 'npc' ? findNpc(spec.source.index) : undefined;
    if (spec.target.kind === 'player') {
      // Attack as drained by a Shadow spell.
      const combat = src ? offenceNow(src) : null;
      playerHits.push({ spec, combat, resolved: false, damage: 0, prayed: null, accuracy: 'none', ...(cancelIf ? { cancelIf } : {}) });
      const chance = combat && spec.accuracy === 'roll' ? spec.hitChance ?? hitChance(attackRollOf(combat, spec), defenceRollOf(spec)) : 1;
      const lo = spec.minHit ?? 0;
      events.push({ kind: 'attack', tick, source: spec.source, target: spec.target, style: spec.style, maxHit: spec.maxHit, expected: (chance * (spec.maxHit + lo)) / 2 });
    } else {
      // npc-on-npc: no prayer, damage rolled now.
      npcHits.push({
        npcIndex: spec.target.index, damage: rollRange(spec.minHit, spec.maxHit), applyTick: spec.applyTick,
        source: spec.source, style: spec.style, label: spec.label, ...(spec.drainDefence !== undefined ? { drainDefence: spec.drainDefence } : {}),
      });
    }
  }

  /** Mean over accuracyStyles (typeless Zuk), else the hit's style. */
  function attackRollOf(combat: NpcCombat, spec: HitSpec): number {
    const styles = spec.accuracyStyles?.length ? spec.accuracyStyles : [spec.style];
    return meanRoll(styles, (st) => npcAttackRoll(combat, st));
  }
  function defenceRollOf(spec: HitSpec): number {
    const styles = spec.defenceStyle ? [spec.defenceStyle] : spec.accuracyStyles?.length ? spec.accuracyStyles : [spec.style];
    return meanRoll(styles, (st) => defenceRollVs({ style: st, ...(spec.meleeType ? { meleeType: spec.meleeType } : {}), ...(spec.defenceBypass ? { defenceBypass: spec.defenceBypass } : {}) }));
  }

  /** Angle from an npc's centre to the centre of a 1x1 face coordinate. */
  function coordAngle(n: NpcInternal, tile: Tile): number {
    return faceToward(n.tile, n.spawn.size, tile, 1, n.orientation);
  }

  /** Angle from a footprint to the centre of actor `ref`, or `fallback` when it is gone. */
  function angleToRef(from: Tile, size: number, ref: ActorRef, fallback: number): number {
    if (ref.kind === 'player') return faceToward(from, size, player.tile, 1, fallback);
    const t = findNpc(ref.index);
    return t ? faceToward(from, size, t.tile, t.spawn.size, fallback) : fallback;
  }

  /** Removes the loc at (tile, shape): an added one, or a map loc (from the static scene and collision). */
  function removeLocAt(tile: Tile, shape: number, always: boolean): void {
    const k = locKey(tile, shape);
    const clear: MutableCollisionMap = { ...collision, add: (x, y, p, f) => collision.remove(x, y, p, f) };
    const dyn = dynLocs.get(k);
    if (dyn) {
      dynLocs.delete(k);
      addLocCollision(clear, tile.x, tile.y, tile.plane, shape, dyn.rotation, run?.assets.loc(dyn.id));
      return;
    }
    if (removedLocs.has(k)) return;
    const region = ((tile.x >> 6) << 8) | (tile.y >> 6);
    const base = run?.assets.mapSquare(region)?.locs.find((l) => l.x === tile.x && l.y === tile.y && l.plane === tile.plane && l.shape === shape);
    // removeLoc records the slot even when the map is not loaded here (tests); addLoc only replaces a real one.
    if (base || always) removedLocs.add(k);
    if (base) addLocCollision(clear, tile.x, tile.y, tile.plane, shape, base.rotation, run?.assets.loc(base.id));
  }

  /** Invincible option: a death becomes a reset to full hitpoints (no death anim, the fight goes on). */
  function avertDeath(): boolean {
    if (startOptions[SETUP_OPTION.invincible] !== true) return false;
    const hp = player.skills.hitpoints;
    hp.current = hpCap ?? hp.base;
    player.deathsAvoided++;
    const n = player.deathsAvoided;
    log.chat.push({ kind: 'game', text: `Invincible: back to full hitpoints (${n} ${n === 1 ? 'death' : 'deaths'} avoided).`, tick });
    return true;
  }

  function die(): void {
    player.dead = true;
    player.route = [];
    clearInteraction();
    player.prayers = new Set();
    player.actionSeq = { seqId: SEQ_DEATH, startCycle: cycleBase() };
    events.push({ kind: 'death', tick, actor: PLAYER_REF });
  }

  function overlayNow(): OverlayItem[] {
    if (!run || !addon?.overlay) return [];
    const unreadHits = playerHits.filter((h) => !h.resolved).map((h) => h.spec);
    return [...addon.overlay({ encounterId: run.encounter.info.id, instance: run.instance, world, options: startOptions, unreadHits })];
  }

  function makeSnapshot(): WorldSnapshot {
    const s = buildSnapshot(world, player, npcs, log, items(), cycleBase(), wearPos);
    const bossBar = s.bossBar && bossBarExtra ? { ...s.bossBar, extra: bossBarExtra } : s.bossBar;
    // Seq frame sounds the client plays itself; tick 1 also covers tick 0's cycles (create() is never heard alone).
    const from = tick === 1 ? s.cycleBase - CYCLES_PER_TICK : s.cycleBase;
    const sounds = run ? [...s.sounds, ...frameSounds(s, run.assets, from)] : s.sounds;
    const practiceCue = run?.instance.practiceCue?.();
    const clickable = opLocs.size > 0 ? { opLocs: [...opLocs.values()] } : {};
    const dark = { ...(screenDarkness > 0 ? { screenDarkness } : {}), ...(screenFade !== undefined ? { screenFade } : {}) };
    return { ...s, bossBar, sounds, overlay: overlayNow(), locs: [...dynLocs.values()], removedLocs: [...removedLocs],
      ...(practiceCue ? { practiceCue } : {}), ...clickable, ...dark };
  }

  // ---- player helpers ----

  function clearInteraction(): void {
    // Keep facing where the target stood (docs/facing.md 5: the server sends that angle as a face angle).
    if (player.facing) player.orientation = angleToRef(player.tile, 1, player.facing, player.orientation);
    player.interaction = null;
    if (player.approach) delete player.approach;
    player.chaseTile = null;
    player.facing = null;
    player.cantReachSaid = false;
    player.castSpell = null;
  }

  /** The npc lost its Attack op: the player stops attacking it (UNVERIFIED: the game may let a started swing finish). */
  function endAttackOn(n: NpcInternal): void {
    if (player.interaction?.npcIndex === n.index) clearInteraction();
  }

  /** The spell the next attack casts: a manual cast, else an autocast the weapon allows; null = the weapon's attack. */
  function activeSpell(): CombatSpell | null {
    if (player.castSpell !== null) return COMBAT_SPELLS.get(player.castSpell) ?? null;
    const w = weaponOf(player, items());
    // The selection stays through weapon swaps and casts again on a weapon that can (wiki Autocast, 21 February 2019).
    return player.autocast && canAutocast(player.autocast, w.id, w.category, player.spellbook) ? COMBAT_SPELLS.get(player.autocast.spell) ?? null : null;
  }

  function defenceRollVs(spec: Pick<HitSpec, 'style' | 'meleeType' | 'defenceBypass'>): number {
    const w = weaponOf(player, items());
    const s = currentStyle(player, w);
    const lv = levels();
    const seen = spec.defenceBypass ? { ...lv, defence: Math.floor(lv.defence * (1 - spec.defenceBypass)) } : lv;
    return playerDefenceRoll(seen, player.prayers, wornBonuses(player, items()), s.stance, spec.style, spec.meleeType);
  }

  /** Why the worn weapon cannot fire (engine.md 7 ammo rules), or null. */
  function ammoProblem(): string | null {
    const w = weaponOf(player, items());
    if (w.extra.ammo === 'none' || activeSpell()) return null;
    const ammo = player.equipment.ammo;
    if (!ammo || ammo.qty <= 0) return 'There is no ammo left in your quiver.';
    if (ammoKind(ammo.id) !== w.extra.ammo) return `You can't use that ammo with your ${w.category === 'crossbow' ? 'crossbow' : 'bow'}.`;
    return ammoMismatch(w.extra, ammo.id);
  }

  /**
   * A flying npc refuses melee but halberds and salamanders, magic specials of melee weapons included [W Kree'arra
   * 15410457, Flying_(attribute) 15377914]. The line is the Aviansie's [W Aviansie] with the npc's name (UNVERIFIED for
   * other npcs); refused on the click's tick, before any walking (UNVERIFIED).
   */
  function flyingRefusal(target: NpcInternal): string | null {
    if (!target.spawn.flying || activeSpell()) return null;
    const w = weaponOf(player, items());
    if (currentStyle(player, w).style !== 'melee' || w.category === 'polearm' || w.category === 'salamander') return null;
    return `The ${target.spawn.name} is flying too high for you to attack using melee.`;
  }

  /** The attack the player would make now, as an npc controller sees it. */
  function attackInfo(w: WeaponView, style: WeaponStyle, spec: SpecDef | undefined, spell: number | undefined): PlayerAttackInfo {
    const meleeType = spec?.meleeType ?? style.meleeType;
    return {
      style: spell !== undefined ? 'magic' : style.style, category: w.category, special: spec !== undefined,
      ...(w.id !== undefined ? { weapon: w.id } : {}), ...(spell !== undefined ? { spell } : {}),
      ...(spell === undefined && style.style === 'melee' && meleeType ? { meleeType } : {}),
    };
  }

  /** The target's controller refuses the attack (NpcController.refuseAttack): its chat line, '' = silent, null = allowed. */
  function refusalOf(target: NpcInternal): string | null {
    const c = run?.instance.controller(target);
    if (!c?.refuseAttack) return null;
    const w = weaponOf(player, items());
    const spell = activeSpell();
    const spec = !spell && player.specArmed ? w.extra.spec : undefined;
    const style = spec?.magicHit ? CAST_STYLE : currentStyle(player, w);
    return c.refuseAttack(target, attackInfo(w, style, spec, spell?.id), ctx) ?? null;
  }

  /** The target's controller's change to this attack (NpcController.modifyPlayerAttack), or null. */
  function attackModOf(target: NpcInternal, info: PlayerAttackInfo): PlayerAttackMod | null {
    return run?.instance.controller(target)?.modifyPlayerAttack?.(target, info, ctx) ?? null;
  }

  /** Extra targets of a modifyPlayerAttack alsoHit: live, attackable, not the target, each once. */
  function alsoTargets(target: NpcInternal, mod: PlayerAttackMod | null): NpcInternal[] {
    const out: NpcInternal[] = [];
    for (const s of mod?.alsoHit ?? []) {
      const o = findNpc(s.index);
      if (o && o !== target && !o.dead && o.spawn.attackable !== false && !out.includes(o)) out.push(o);
    }
    return out;
  }

  /** Worn plus carried kg, floored to whole kg (rounding UNVERIFIED). */
  function carriedWeight(): number {
    // Summed in grams: 20 x 0.65 kg in floats is 12.999...
    let g = 0;
    for (const it of Object.values(player.equipment)) if (it) g += Math.round(itemWeight(it.id) * 1000);
    for (const it of player.inventory) if (it) g += Math.round(itemWeight(it.id) * 1000);
    return Math.floor(g / 1000);
  }

  function levels() {
    const k = player.skills;
    return { attack: k.attack.current, strength: k.strength.current, defence: k.defence.current, ranged: k.ranged.current, magic: k.magic.current };
  }

  /** Adds xp in tenths (the game's unit); the drop is the change in whole xp, so fractions carry over. */
  function addXpTenths(skill: Skill, tenths: number): void {
    const before = player.xpTenths[skill];
    player.xpTenths[skill] = before + Math.max(0, Math.floor(tenths));
    const whole = Math.floor(player.xpTenths[skill] / 10) - Math.floor(before / 10);
    if (whole > 0) player.xpDrops[skill] = (player.xpDrops[skill] ?? 0) + whole;
  }

  function sound(soundId: number, delayCycles = 0): void {
    log.sounds.push({ soundId, startCycle: cycleBase() + delayCycles, loops: 1, tile: null });
  }

  /** Seq length in cycles from its def; unknown defs count as two ticks. */
  function seqCycles(seqId: number): number {
    const def = run?.assets.seq(seqId);
    if (!def || def.frameLengths.length === 0) return 2 * CYCLES_PER_TICK;
    let c = 0;
    for (const l of def.frameLengths) c += l;
    return c;
  }

  /** The player's defend seq on a hit: only when no attack or eat seq is still playing. */
  function playBlock(): void {
    const cur = player.actionSeq;
    if (cur && cycleBase() < cur.startCycle + seqCycles(cur.seqId)) return;
    const w = weaponOf(player, items());
    player.actionSeq = { seqId: blockSeqFor(w.extra, player.equipment.shield?.id), startCycle: cycleBase() };
  }

  function canAttackFrom(target: NpcInternal): boolean {
    const me = playerArea();
    const them = npcArea(target);
    const w = weaponOf(player, items());
    const style = currentStyle(player, w);
    const d = areaDistance(me, them);
    if (activeSpell()) return d > 0 && d <= Math.max(1, SPELL_RANGE + rangeDelta) && collision.hasLineOfSight(me, them);
    const cast = player.specArmed ? w.extra.spec?.magicHit : undefined;
    if (cast) return d > 0 && d <= cast.range && collision.hasLineOfSight(me, them);
    if (style.style === 'melee') {
      return meleeReach(collision.flags, me, them);
    }
    const range = Math.max(1, Math.min(10, w.range + style.rangeDelta) + rangeDelta);
    return d > 0 && d <= range && collision.hasLineOfSight(me, them);
  }

  /** Fires an attack when the timer is ready (engine.md 6). Returns true if it attacked. */
  function tryAttack(target: NpcInternal): boolean {
    if (target.dead) return false;
    const it = items();
    const w = weaponOf(player, it);
    // Quick Smash fires whatever the attack delay (and leaves it as it was).
    const instant = player.specArmed && w.extra.spec?.instant === true && player.specEnergy >= specCostOf(w.id) * 10;
    if (player.attackTimer > 0 && !instant) return false;
    const spell = activeSpell();
    if (spell) return castOn(target, spell);
    if (bulwarkBlocks(w.category, currentStyle(player, w))) return false;
    // Special attack (armed bar): energy is checked when the attack fires.
    let spec = player.specArmed ? w.extra.spec : undefined;
    if (player.specArmed) {
      const cost = specCostOf(w.id) * 10;
      player.specArmed = false;
      if (!spec || player.specEnergy < cost) {
        if (spec) ctx.message('You do not have enough power left.');
        spec = undefined;
      } else if (spec.shove && target.spawn.size > 1) {
        // Refused: no energy spent, a normal attack follows [W Dragon_spear].
        ctx.message('That creature is too large to knock back!');
        spec = undefined;
      } else player.specEnergy -= cost;
    }
    // A runeless magic special (Immolate) casts whatever the combat tab says.
    const style = spec?.magicHit ? CAST_STYLE : currentStyle(player, w);
    // Shove on a 1x1 target: the push and stun are not modelled, so only the animation and the delay remain.
    if (spec?.shove && spec.anim) {
      player.actionSeq = { seqId: spec.anim.seq, startCycle: cycleBase() };
      player.facing = refOf(target);
      player.attackTimer = Math.max(1, w.speed + style.speedDelta + speedDelta);
      return true;
    }
    // Zorya's flow: a stored follow-up boosts this tome attack (a spec spends one too) [W Zorya's_tome].
    const zorya = w.extra.passive === 'zorya' && player.zoryaFlow > 0 && tick <= player.zoryaUntil;
    if (zorya) player.zoryaFlow--;
    const flow = zorya && !spec ? ZORYA_FLOW : undefined;
    // Soul stacks: +6% Strength level each, additive with prayers; Behead uses the unboosted max [W Soulreaper_axe].
    const stacks = w.extra.passive === 'soulreaper' ? player.soulStacks : 0;
    const worn0 = wornBonuses(player, it);
    const pummel = style.style === 'melee' ? pummelStrength(w.category, style, worn0.defence) : 0;
    const worn = pummel > 0 ? { ...worn0, strength: worn0.strength + pummel } : worn0;
    const shadow = w.id === TUMEKENS_SHADOW && style.style === 'magic';
    // Tumeken's shadow triples worn magic attack (combat.md 4).
    const bonuses = shadow ? { ...worn, attack: { ...worn.attack, magic: worn.attack.magic * 3 } } : worn;
    const tc = target.spawn.combat;
    const tb = w.id === TWISTED_BOW ? twistedBow(tc.magic, tc.attackBonuses?.magic ?? tc.attackBonus) : { accuracy: 1, damage: 1 };
    const crystal = style.style === 'ranged' ? crystalFactors(player.equipment) : { accuracy: 1, damage: 1 };
    const stages = style.style === 'typeless'
      ? { accuracy: [], damage: [], magicDamagePercent: 0 }
      : targetStages(player.equipment, style.style, npcHasAttribute(target.spawn.npcId, 'undead'), itemName, startOptions[SETUP_OPTION.onTask] === true);
    const obsidian = style.style === 'melee' ? obsidianBonus(player.equipment, itemName) : undefined;
    const attacker: Attacker = {
      levels: levels(), prayers: player.prayers, bonuses, style, voidSet: voidSet(player),
      gearAccuracy: tb.accuracy * crystal.accuracy, gearDamage: tb.damage * crystal.damage,
      accuracyStages: stages.accuracy, damageStages: stages.damage, ...(obsidian ? { obsidian } : {}),
      ...(stacks > 0 && !spec?.soulStacks ? { strengthBoost: 0.06 * stacks } : {}),
    };
    let max: number;
    // Eclipse atlatl: the ranged formula on the Strength level and melee strength bonus [W Eclipse_atlatl].
    if (style.style === 'ranged' && w.extra.strengthRanged) {
      max = rangedMaxHit({ ...attacker, levels: { ...attacker.levels, ranged: attacker.levels.strength }, bonuses: { ...attacker.bonuses, rangedStrength: attacker.bonuses.strength } });
    } else if (style.style === 'ranged') max = rangedMaxHit(attacker);
    else if (style.style === 'magic') {
      const m = player.skills.magic.current;
      const raw = Math.max(0, spec?.magicHit?.max(m) ?? staffBaseMax(w.id, m) ?? w.extra.staffMax?.(m) ?? 0);
      // Soul Rend / Zorya's flow scale the base max, before magic damage bonuses.
      const base = mulFloor(raw, spec?.staffDamage ?? flow?.damage ?? 1);
      // Elite void mage +5% (29 May 2024) and prayer % add outside the shadow's multiplier (combat.md 3.3).
      const eliteVoid = attacker.voidSet === 'elite_magic' ? 5 : 0;
      max = magicMaxHit(base, worn.magicDamage, eliteVoid + magicDamagePercent(player.prayers) + stages.magicDamagePercent, shadow ? 3 : 1, stages.damage);
    } else max = meleeMaxHit(attacker);
    const baseMax = max;
    if (spec) max = specMax(max, spec, player.skills.prayer.base - player.prayerPoints);
    const accuracy = (spec?.accuracy ?? flow?.accuracy ?? 1) * (spec?.soulStacks ? 1 + 0.12 * stacks : 1);
    const baseAtt = Math.floor(playerAttackRoll(attacker) * accuracy);
    const info = attackInfo(w, style, spec, undefined);
    const mod = attackModOf(target, info);
    // An always-hit attack rolls Infinity, which rollAccuracy passes without a draw.
    const att = mod?.alwaysHit ? Infinity : mod?.accuracy !== undefined ? Math.floor(baseAtt * mod.accuracy) : baseAtt;
    const rangedClass = style.rangedClass ?? rangedClassOf(w.category);
    // The roll uses the target's current (drained) Defence; a spec may roll a fixed melee defence or magic defence.
    const def = npcDefenceRoll(combatNow(target), spec?.defenceStyle ?? style.style, spec?.meleeType ?? style.meleeType, rangedClass);
    const claws = spec?.claws ? clawHits(rng, att, def, max) : null;
    const ammoId = player.equipment.ammo?.id;
    // Passives and multi-hit specs (weaponhits.ts); null = the single roll below.
    const special = claws ? null : weaponHits({
      rng, att, def, max, baseMax, style, extra: w.extra, spec, target: { size: target.spawn.size, combat: combatNow(target) },
      ...(ammoId !== undefined ? { ammoName: itemName(ammoId) ?? '' } : {}),
      ...(spec?.soulStacks ? { stacks } : {}),
    });
    const hit = claws ? claws.some((x) => x > 0) : special ? special.hit : rollAccuracy(rng, att, def);
    // Enchanted bolts: rolled on every crossbow shot; Evoke guarantees the effect when the roll hits, Armadyl
    // Eye doubles the chance, the ascension crossbows halve it, Annihilate never procs.
    const bolt = w.extra.ammo === 'bolt' && !spec?.noBolt && !special ? boltEffect(ammoId) : undefined;
    const hpNow = player.skills.hitpoints.current;
    const canProc = bolt !== undefined && (bolt.kind !== 'ruby' || rubyCanFire(hpNow));
    const chance = bolt ? bolt.chance * (spec ? specBoltChance(w.id) : 1) * (w.extra.boltChance ?? 1) : 0;
    const proc = canProc ? (spec?.guaranteedBolt && hit) || rng.next() < chance : false;
    const z = w.extra.zaryteBolts === true;
    let damage: number;
    let selfDamage = 0;
    let heal = 0;
    // A diamond proc is a guaranteed successful hit, so it is pushed up to 1 like any other.
    if (bolt && proc && bolt.kind === 'diamond') damage = playerHitDamage(rng, mulFloor(max, z ? bolt.zaryteMaxHit : bolt.maxHit));
    else if (bolt && proc && bolt.kind === 'ruby') {
      damage = Math.min(z ? bolt.zaryteCap : bolt.cap, Math.floor((target.hp * (z ? bolt.zarytePercent : bolt.percent)) / 100));
      selfDamage = Math.floor(hpNow / 10);
    } else damage = hit ? (tick <= boostUntil || mod?.maxHit ? max : playerHitDamage(rng, max)) : 0;
    boostUntil = -1;
    // Sanguinesti staff: 1 in 5 successful hits deal 8 more and heal half the damage dealt.
    if (hit && w.id === SANGUINESTI_STAFF && style.style === 'magic' && rng.next() < SANG_PROC.chance) {
      damage += SANG_PROC.extra;
      heal = Math.floor(damage / 2);
    }
    // Splats as [damage, extra ticks]: claws land 2 + 2 over two ticks (recorded), the scythe's on one tick.
    let splats: [number, number][] = [[damage, 0]];
    if (special) splats = special.splats.map((s) => [s.damage, s.extraTicks]);
    else if (claws) splats = claws.map((x, i) => [x, i < 2 ? 0 : 1]);
    else if (w.extra.sweep && style.style === 'melee') {
      splats.push(...sweepHits(rng, att, def, max, sweepCount(target.spawn.size)).map((x): [number, number] => [x, 0]));
    }
    const sweeps = !claws && w.extra.sweep && style.style === 'melee' ? sweepCount(target.spawn.size) : 1;
    if (splats.length > 1 || special) damage = splats.reduce((s, [x]) => s + x, 0);
    // Toxic Siphon heals half the rolled damage when the hit lands, even if the target has less hp [W Toxic_blowpipe].
    const landHeal = spec?.heal && damage > 0 ? Math.floor(damage * spec.heal) : 0;
    const d = areaDistance(playerArea(), npcArea(target));
    const delay = spec?.fixedDelay ?? playerHitDelay(w.category, d) + 1 + (w.extra.hitDelayExtra ?? 0);
    // A powered staff miss splashes like a spell: no hitsplat (see castOn).
    const splash = style.style === 'magic' && !hit;
    if (splash) splats = [];
    const meleeType = spec?.meleeType ?? style.meleeType;
    splats.forEach(([x, extra], i) => {
      const hitStyle = special?.splats[i]?.style ?? spec?.hitStyle ?? style.style;
      npcHits.push({
        npcIndex: target.index,
        damage: x,
        applyTick: tick + delay + extra,
        source: PLAYER_REF,
        style: hitStyle,
        label: 'player',
        attackBonuses: bonuses.attack,
        maxHit: max,
        accuracy: (i === 0 ? hit : x > 0) ? 'hit' : 'miss',
        ...(spec && w.id !== undefined ? { spec: w.id } : {}),
        ...(hitStyle === 'melee' && meleeType ? { meleeType } : {}),
        ...(i === 0 && bolt && proc ? { spot: bolt.spot } : {}),
        ...(i === 0 && spec?.drainDefence ? { drainDefence: spec.drainDefence } : {}),
        ...(i === 0 && spec?.drainMagicDefence ? { drainMagicDefence: true } : {}),
        ...(i === 0 && spec?.shieldBash ? { drainHighest: SHIELD_BASH_DRAIN } : {}),
        ...(i === 0 && landHeal > 0 ? { healPlayer: landHeal } : {}),
        ...(special?.splats[i]?.drainDefenceFlat ? { drainDefenceFlat: special.splats[i]!.drainDefenceFlat } : {}),
        ...(special?.splats[i]?.drainByDamage ? { drainByDamage: true } : {}),
      });
    });
    // Shield Bash: one hit on the nearest others within 5 tiles, each rolled on its own crush defence. Every arena
    // counts as multicombat (UNVERIFIED: the sim has no single-combat rule).
    if (spec?.shieldBash) {
      const me = playerArea();
      const others = npcs
        .filter((n) => n !== target && !n.dead && !n.removed && n.spawn.attackable !== false && areaDistance(me, npcArea(n)) <= SHIELD_BASH_RADIUS)
        .sort((a, b) => areaDistance(me, npcArea(a)) - areaDistance(me, npcArea(b)) || a.index - b.index)
        .slice(0, SHIELD_BASH_OTHERS);
      for (const o of others) {
        const dmg = rollAccuracy(rng, baseAtt, npcDefenceRoll(combatNow(o), 'melee', 'crush')) ? playerHitDamage(rng, max) : 0;
        npcHits.push({ npcIndex: o.index, damage: dmg, applyTick: tick + delay, source: PLAYER_REF, style: 'melee', label: 'player', drainHighest: SHIELD_BASH_DRAIN, meleeType: 'crush', attackBonuses: bonuses.attack, maxHit: max, accuracy: dmg > 0 ? 'hit' : 'miss' });
      }
    }
    // Chinchompas: every other npc in the 3x3 around the target rolls its own accuracy and damage.
    if (w.extra.area && style.style === 'ranged') {
      const live = npcs.filter((n) => !n.dead && !n.removed && n.spawn.attackable !== false);
      for (const o of multiTargets(target, live)) {
        const od = npcDefenceRoll({ ...o.spawn.combat, defence: o.defence }, 'ranged', undefined, rangedClass);
        const dmg = rollAccuracy(rng, baseAtt, od) ? playerHitDamage(rng, max) : 0;
        npcHits.push({ npcIndex: o.index, damage: dmg, applyTick: tick + delay, source: PLAYER_REF, style: 'ranged', label: 'player', attackBonuses: bonuses.attack, maxHit: max, accuracy: dmg > 0 ? 'hit' : 'miss' });
      }
    }
    // modifyPlayerAttack alsoHit: one roll per extra npc against its own Defence, at this attack's max and delay.
    for (const o of alsoTargets(target, mod)) {
      const om = attackModOf(o, info);
      const oAtt = om?.alwaysHit ? Infinity : om?.accuracy !== undefined ? Math.floor(baseAtt * om.accuracy) : baseAtt;
      const oHit = rollAccuracy(rng, oAtt, npcDefenceRoll(combatNow(o), spec?.defenceStyle ?? style.style, meleeType, rangedClass));
      if (splash && !oHit) continue;
      const oStyle = spec?.hitStyle ?? style.style;
      npcHits.push({
        npcIndex: o.index, damage: oHit ? (om?.maxHit ? max : playerHitDamage(rng, max)) : 0, applyTick: tick + delay, source: PLAYER_REF,
        style: oStyle, label: 'player', attackBonuses: bonuses.attack, maxHit: max, accuracy: oHit ? 'hit' : 'miss',
        ...(oStyle === 'melee' && meleeType ? { meleeType } : {}),
      });
    }
    // Healing Blade: half the damage as hitpoints (min 10) and a quarter as prayer (min 5) on a hit, "rounded up
    // in even intervals" [W Saradomin_godsword]: ceil, so a 21 heals 11.
    if (spec?.restore && hit) {
      const r = spec.restore;
      heal = Math.max(heal, Math.max(r.minHp, Math.ceil(damage * r.hp - 1e-9)));
      const pr = player.skills.prayer;
      const back = Math.max(r.minPrayer, Math.ceil(damage * r.prayer - 1e-9));
      // The Ancient mace may pass the base level by the amount restored [W Ancient_mace].
      player.prayerPoints = Math.max(player.prayerPoints, Math.min(r.overflow ? pr.base + back : pr.base, player.prayerPoints + back));
    }
    if (selfDamage > 0) {
      player.skills.hitpoints.current -= selfDamage;
      log.hitsplats.push({ target: player.key, kind: 'damage', value: selfDamage, mine: true, startCycle: cycleBase() });
    }
    if (heal > 0) healPlayer(heal);
    if (!spec?.instant) player.attackTimer = Math.max(1, (spec?.speed ?? flow?.speed ?? w.speed + style.speedDelta) + speedDelta);
    // Bloodrager (dual macuahuitl + Blood Moon set): a 0..99 roll of 32 or less per landed hit, the lower of two
    // when both land, makes the next attack a tick sooner [W Blood_Moon_armour].
    if (w.extra.passive === 'macuahuitl' && (special?.landed ?? 0) > 0 && bloodMoonSet()) {
      let r = rng.int(99);
      if (special!.landed! > 1) r = Math.min(r, rng.int(99));
      if (r <= 32) player.attackTimer = Math.max(1, player.attackTimer - 1);
    }
    if (w.extra.passive === 'soulreaper') {
      player.soulStacks = spec?.soulStacks ? 0 : Math.min(SOUL_STACKS_MAX, stacks + 1);
      player.soulTick = tick;
    }
    if (spec?.zoryaFlow && hit) {
      player.zoryaFlow += ZORYA_FLOW.attacks;
      player.zoryaUntil = tick + ZORYA_FLOW.ticks;
    }
    // The ascension crossbows alternate hands on every shot (wiki trivia, Mod Hend 17 October 2026).
    const seq = w.extra.altSeq !== undefined && (altHand = !altHand) ? w.extra.altSeq : attackSeqFor(w.extra, player.styleIndex);
    player.actionSeq = spec?.anim ? { seqId: spec.anim.seq, startCycle: cycleBase() + spec.anim.delay } : { seqId: seq, startCycle: cycleBase() };
    player.facing = refOf(target);
    player.predictedHit = damage;
    if (spec?.sounds) for (const s of spec.sounds) sound(s.id, s.delay);
    else sound(w.extra.attackSound.id, w.extra.attackSound.delay);
    if (spec?.gfx) player.spotAnims.push({ spotAnimId: spec.gfx.id, height: spec.gfx.height, startCycle: cycleBase() + spec.gfx.delay });
    if (spec?.targetGfx) target.spotAnims.push({ spotAnimId: spec.targetGfx.id, height: spec.targetGfx.height, startCycle: cycleBase() });
    const fired = spec?.shot ?? shotFor(w.extra, ammoId);
    const shot = splash && fired ? { ...fired, impact: { id: SPLASH.spot, height: SPLASH.height } } : fired;
    fireShot(shot, target, d);
    if (shot && splash) log.sounds.push({ soundId: SPLASH.sound, startCycle: cycleBase() + flightEnd(shot.flight, d), loops: 1, tile: target.tile, range: 10 });
    else if (shot && w.extra.impactSound !== undefined) {
      log.sounds.push({ soundId: w.extra.impactSound, startCycle: cycleBase() + flightEnd(shot.flight, d), loops: 1, tile: target.tile, range: 10 });
    }
    const p = hitChance(att, def);
    const expected = special ? special.expected : claws ? clawExpected(p, max) : sweepExpected(p, max, sweeps);
    events.push({ kind: 'attack', tick, source: PLAYER_REF, target: refOf(target), style: style.style, maxHit: max, expected });
    giveXp(style.style, style.stance, damage);
    run?.instance.onPlayerAttack?.(target, ctx, undefined, { style: spec?.hitStyle ?? style.style, maxHit: max, damage, accuracy: hit ? 'hit' : 'miss', applyTick: tick + delay });
    return true;
  }

  /**
   * One combat spell cast (manual or autocast): runes, then per target an accuracy roll against Magic defence,
   * the impact or splash at the projectile's end, freeze on the cast tick (npcs freeze on the
   * cast, players on landing; UNVERIFIED), and the hit 2 + floor((1 + d) / 3) ticks after the cast, every target at the
   * primary's delay (engine.md 6).
   */
  function castOn(target: NpcInternal, spell: CombatSpell): boolean {
    const manual = player.castSpell !== null;
    // Demonbane spells refuse a target that is not a demon, before any rune is spent; the line is UNVERIFIED (the
    // wiki gives none).
    if (spell.demonOnly && !npcHasAttribute(target.spawn.npcId, 'demon')) {
      ctx.message(DEMONBANE_REFUSAL);
      if (manual) player.castSpell = null;
      clearInteraction();
      return false;
    }
    const row = spellRow(spell.id);
    const supply = runeSupply(player.equipment, player.inventory, player.runePouch);
    const why = row ? castProblem(row, player.skills.magic.current, supply, player.equipment) : 'You can not cast that spell.';
    if (why || !row) {
      ctx.message(why ?? '');
      clearInteraction();
      return false;
    }
    payRunes(row, supply, player.inventory, player.runePouch);
    const it = items();
    const w = weaponOf(player, it);
    const worn = wornBonuses(player, it);
    const defensive = !manual && player.autocast?.defensive === true;
    const onTask = startOptions[SETUP_OPTION.onTask] === true;
    const gearStages = (t: NpcInternal) => {
      const s = targetStages(player.equipment, 'magic', npcHasAttribute(t.spawn.npcId, 'undead'), itemName, onTask);
      const sp = spellStages(player.equipment, spell, itemName);
      return { ...s, accuracy: [...s.accuracy, ...sp.accuracy], damage: [...s.damage, ...sp.damage] };
    };
    const attacker: Attacker = {
      levels: levels(), prayers: player.prayers, bonuses: worn, style: defensive ? SPELL_STYLE_DEFENSIVE : SPELL_STYLE,
      voidSet: voidSet(player), gearAccuracy: 1, gearDamage: 1,
    };
    const eliteVoid = attacker.voidSet === 'elite_magic' ? 5 : 0;
    const baseMax = spellBaseMax(spell, player.skills.magic.current);
    const maxFor = (t: NpcInternal): number => {
      const s = gearStages(t);
      const max = magicMaxHit(baseMax, worn.magicDamage, eliteVoid + magicDamagePercent(player.prayers) + s.magicDamagePercent, 1, s.damage);
      return max + Math.floor((baseMax * weaknessOf(t, spell)) / 100);
    };
    const max = maxFor(target);
    const d = areaDistance(playerArea(), npcArea(target));
    const delay = playerHitDelay('staff', d) + 1;
    const land = flightEnd(FLIGHT.staff, d);
    const live = npcs.filter((n) => !n.dead && !n.removed && n.spawn.attackable !== false);
    const info = attackInfo(w, SPELL_STYLE, undefined, spell.id);
    const mods = new Map<NpcInternal, PlayerAttackMod | null>([[target, attackModOf(target, info)]]);
    const area = spell.effect?.multi ? [target, ...multiTargets(target, live)] : [target];
    const targets = [...area, ...alsoTargets(target, mods.get(target)!).filter((o) => !area.includes(o))];
    let primaryHit = false;
    const freeze = freezeTicks(spell, w.id);
    const heal = healShare(spell, w.id);
    const drain = drainShare(spell, w.id);
    const poison = poisonSeverity(spell, w.id);
    let primary = 0;
    let expected = 0;
    for (const t of targets) {
      const freezable = t.spawn.freezable ?? t.spawn.boss !== true;
      const frozen = tick <= t.frozenUntil;
      const baseAtt = playerAttackRoll({ ...attacker, accuracyStages: gearStages(t).accuracy });
      const att0 = Math.floor(baseAtt * accuracyFactor(spell, w.id, freezable, frozen) * (spell.accuracy ?? 1));
      if (!mods.has(t)) mods.set(t, attackModOf(t, info));
      const m = mods.get(t)!;
      const att1 = Math.floor((att0 * (100 + weaknessOf(t, spell))) / 100);
      const att = m?.alwaysHit ? Infinity : m?.accuracy !== undefined ? Math.floor(att1 * m.accuracy) : att1;
      const def = npcDefenceRoll(combatNow(t), 'magic');
      const hit = rollAccuracy(rng, att, def);
      const tMax = t === target ? max : maxFor(t);
      const dmg = hit ? ((t === target && tick <= boostUntil) || m?.maxHit ? tMax : playerHitDamage(rng, tMax)) : 0;
      expected += hitChance(att, def) * meanHit(tMax);
      if (t === target) {
        primary = dmg;
        primaryHit = hit;
      }
      const at = cycleBase() + land;
      if (!hit) {
        // A splash: the cloud and its sound, no hitsplat.
        const miss = spell.miss ?? { id: SPLASH.spot, height: SPLASH.height };
        t.spotAnims.push({ spotAnimId: miss.id, height: miss.height, startCycle: at });
        log.sounds.push({ soundId: SPLASH.sound, startCycle: at, loops: 1, tile: t.tile, range: 10 });
        continue;
      }
      // Smoke: no roll on a poison-immune npc [W Smoke_Barrage update history].
      const poisons = poison > 0 && dmg > 0 && !poisonImmune(t) && rng.int(SMOKE_POISON_CHANCE - 1) === 0;
      npcHits.push({
        npcIndex: t.index, damage: dmg, applyTick: tick + delay, source: PLAYER_REF, style: 'magic', label: 'player', attackBonuses: worn.attack, maxHit: tMax, accuracy: 'hit',
        ...(heal > 0 ? { healShare: heal } : {}), ...(drain > 0 ? { drainAttack: drain } : {}), ...(poisons ? { poison } : {}),
      });
      // Twinflame staff: a second hit a tick later; no projectile, runes or xp of its own.
      const second = twinflameSecond(player.equipment, spell, itemName, dmg);
      if (second !== undefined) {
        npcHits.push({ npcIndex: t.index, damage: second, applyTick: tick + delay + 1, source: PLAYER_REF, style: 'magic', label: 'player', attackBonuses: worn.attack, accuracy: 'hit' });
      }
      t.spotAnims.push({ spotAnimId: spell.impact.id, height: spell.impact.height, startCycle: at });
      if (spell.impactSound !== undefined) log.sounds.push({ soundId: spell.impactSound, startCycle: at, loops: 1, tile: t.tile, range: 10 });
      if (freeze > 0 && freezable && !frozen && tick > t.freezeImmuneUntil) {
        t.frozenUntil = tick + freeze;
        t.freezeImmuneUntil = t.frozenUntil + FREEZE_IMMUNITY;
      }
      // Grasp: rolled on every roll that passed, binds like a short freeze with a 2-tick immunity.
      const bind = spell.effect?.bind;
      if (bind && rng.int(99) < bind.chance && freezable && !frozen && tick > t.freezeImmuneUntil) {
        t.frozenUntil = tick + bind.ticks;
        t.freezeImmuneUntil = t.frozenUntil + BIND_IMMUNITY;
      }
      const xp = spellDamageXp(dmg, defensive);
      addXpTenths('magic', xp.magic);
      addXpTenths('defence', xp.defence);
      addXpTenths('hitpoints', xp.hitpoints);
    }
    boostUntil = -1;
    addXpTenths('magic', spell.xpTenths);
    const castSpeed = w.id !== undefined && itemName(w.id)?.toLowerCase() === 'twinflame staff' ? TWINFLAME_SPEED : SPELL_ATTACK_SPEED;
    player.attackTimer = speedDelta === 0 ? castSpeed : Math.max(1, castSpeed + speedDelta);
    player.actionSeq = { seqId: spell.seq, startCycle: cycleBase() };
    if (spell.castGfx) player.spotAnims.push({ spotAnimId: spell.castGfx.id, height: spell.castGfx.height, startCycle: cycleBase() });
    sound(spell.castSound);
    const p = spell.projectile;
    if (p) {
      log.projectiles.push({
        id: log.nextId++, spotAnimId: p.id,
        source: p.fall ? target.key : player.key, sourceTile: p.fall ? target.tile : player.tile,
        target: target.key, targetTile: target.tile,
        startCycle: cycleBase() + FLIGHT.staff.start, endCycle: cycleBase() + land,
        startHeight: p.startHeight, endHeight: p.endHeight, slope: FLIGHT.staff.slope, progress: p.fall ? 0 : FLIGHT.staff.progress,
      });
    }
    player.predictedHit = primary;
    events.push({ kind: 'attack', tick, source: PLAYER_REF, target: refOf(target), style: 'magic', maxHit: max, expected });
    // A manual cast is one cast: with no autocast the player stops attacking, still facing the target.
    if (manual) {
      player.castSpell = null;
      const w2 = weaponOf(player, it);
      if (!player.autocast || !canAutocast(player.autocast, w2.id, w2.category, player.spellbook)) clearInteraction();
    }
    player.facing = refOf(target);
    run?.instance.onPlayerAttack?.(target, ctx, spell.id, { style: 'magic', maxHit: max, damage: primary, accuracy: primaryHit ? 'hit' : 'miss', applyTick: tick + delay });
    return true;
  }

  /** Heals up to the Hitpoints level, never lowering an overheal. */
  function healPlayer(amount: number): void {
    const hp = player.skills.hitpoints;
    hp.current = Math.max(hp.current, Math.min(hp.base, hp.current + amount));
  }

  function specCostOf(weaponId: number | undefined): number {
    return weaponId !== undefined ? items().combat(weaponId)?.weapon?.specCost ?? 0 : 0;
  }

  /** An npc's combat numbers now: drained Defence, and the magic defence bonus less Soul Rend (a positive bonus floors at 0). */
  function combatNow(n: NpcInternal): NpcCombat {
    const c = offenceNow(n);
    const m = c.defenceBonus.magic;
    const magic = m > 0 ? Math.max(0, m - n.magicDefenceDrain) : m;
    return { ...c, defence: n.defence, ...(magic !== m ? { defenceBonus: { ...c.defenceBonus, magic } } : {}) };
  }

  /** Levels Shield Bash took off an npc's Strength, Ranged and Magic by npc index (its Attack is `NpcInternal.attack`). */
  const levelDrain = new Map<number, { strength: number; ranged: number; magic: number }>();

  /** The npc's combat numbers with its drained offensive levels. */
  function offenceNow(n: NpcInternal): NpcCombat {
    const c = n.spawn.combat;
    const d = levelDrain.get(n.index);
    if (!d && n.attack === c.attack) return c;
    return { ...c, attack: n.attack, ...(d ? { strength: c.strength - d.strength, ranged: c.ranged - d.ranged, magic: c.magic - d.magic } : {}) };
  }

  /**
   * Shield Bash: the highest of Attack, Strength, Ranged and Magic loses `share` of its level (floored,
   * UNVERIFIED); on a tie Attack and Strength go first, then Ranged, then Magic [W Dinh's_bulwark].
   */
  function drainHighestOffensive(n: NpcInternal, share: number): void {
    const c = offenceNow(n);
    const d = levelDrain.get(n.index) ?? { strength: 0, ranged: 0, magic: 0 };
    const cut = (level: number): number => Math.floor(level * share + 1e-9);
    const top = Math.max(c.attack, c.strength, c.ranged, c.magic);
    if (c.attack === top || c.strength === top) {
      if (c.attack === top) n.attack -= cut(c.attack);
      if (c.strength === top) d.strength += cut(c.strength);
    } else if (c.ranged === top) d.ranged += cut(c.ranged);
    else d.magic += cut(c.magic);
    levelDrain.set(n.index, d);
  }

  /** Blood Moon helm, chestplate and tassets all worn (any charge state) [W Blood_Moon_armour]. */
  function bloodMoonSet(): boolean {
    const n = (s: EquipSlot): string => (player.equipment[s] ? itemName(player.equipment[s]!.id) ?? '' : '');
    return /^Blood Moon helm/i.test(n('head')) && /^Blood Moon chestplate/i.test(n('body')) && /^Blood Moon tassets/i.test(n('legs'));
  }

  /** Staff of the Dead family worn (Power of Death holds only while one is). */
  function powerOfDeathStaff(): boolean {
    return weaponOf(player, items()).extra.spec?.meleeShield === true;
  }

  /**
   * Rampage [W Dragon_battleaxe]: Attack, Defence, Ranged and Magic each drop 10% of their current level (floored,
   * UNVERIFIED rounding) and Strength rises to base + 10 + a quarter of the levels drained; a higher Strength stays.
   */
  function rampage(): void {
    let drained = 0;
    for (const k of ['attack', 'defence', 'ranged', 'magic'] as const) {
      const lvl = player.skills[k];
      const drop = Math.floor(lvl.current / 10);
      lvl.current -= drop;
      drained += drop;
    }
    const str = player.skills.strength;
    str.current = Math.max(str.current, str.base + 10 + Math.floor(drained / 4));
  }

  /** The player's projectile, launch gfx and impact gfx for one attack (recorded wire shapes). */
  function fireShot(shot: Shot | null, target: NpcInternal, d: number): void {
    if (!shot) return;
    const end = flightEnd(shot.flight, d);
    if (shot.launch) player.spotAnims.push({ spotAnimId: shot.launch.id, height: shot.launch.height, startCycle: cycleBase() });
    log.projectiles.push({
      id: log.nextId++,
      spotAnimId: shot.projectile,
      source: player.key,
      sourceTile: player.tile,
      target: target.key,
      targetTile: target.tile,
      startCycle: cycleBase() + shot.flight.start,
      endCycle: cycleBase() + end,
      startHeight: shot.flight.startHeight,
      endHeight: shot.flight.endHeight,
      slope: shot.flight.slope,
      progress: shot.flight.progress,
    });
    if (shot.impact) target.spotAnims.push({ spotAnimId: shot.impact.id, height: shot.impact.height, startCycle: cycleBase() + end });
  }

  /** Combat xp per damage, in tenths (wiki Combat: 4 per damage, 1.33 hitpoints, split styles). */
  function giveXp(style: string, stance: string, damage: number): void {
    if (damage <= 0) return;
    addXpTenths('hitpoints', (40 * damage) / 3);
    if (style === 'ranged') {
      if (stance === 'longrange') {
        addXpTenths('ranged', 20 * damage);
        addXpTenths('defence', 20 * damage);
      } else addXpTenths('ranged', 40 * damage);
    } else if (style === 'magic') {
      if (stance === 'longrange') {
        addXpTenths('magic', 15 * damage);
        addXpTenths('defence', 10 * damage);
      } else addXpTenths('magic', 20 * damage);
    } else {
      const skill: Skill = stance === 'aggressive' ? 'strength' : stance === 'defensive' ? 'defence' : 'attack';
      if (stance === 'controlled') {
        for (const s of ['attack', 'strength', 'defence'] as const) addXpTenths(s, (40 * damage) / 3);
      } else addXpTenths(skill, 40 * damage);
    }
  }

  // ---- packets ----

  /** The player's own move or attack click stops a home teleport cast and its animation. */
  function cancelHomeTele(): void {
    if (player.homeTele === null) return;
    player.homeTele = null;
    if (player.actionSeq && HOME_TELE_SEQS.includes(player.actionSeq.seqId)) player.actionSeq = null;
  }

  /**
   * A spell with no target: a Greater thrall or Death Charge (src/engine/thrall.ts). Combat goes on; the
   * refusal texts are UNVERIFIED against a recording.
   */
  function castSelf(spellId: number): string | null {
    const row = spellRow(spellId);
    const kind = THRALLS.get(spellId);
    if (!row || player.spellbook !== 'arceuus' || (!kind && spellId !== DEATH_CHARGE)) return 'not a spell the sim casts';
    const supply = runeSupply(player.equipment, player.inventory, player.runePouch);
    const why = castProblem(row, player.skills.magic.current, supply, player.equipment);
    if (why) return say(why);
    if (kind) {
      if (tick < player.thrallReadyTick) return say('You can only cast resurrection spells every 10 seconds.');
      const book = player.equipment.shield?.id === BOOK_OF_THE_DEAD || player.inventory.some((s) => s?.id === BOOK_OF_THE_DEAD);
      if (!book) return say('You must have a Book of the Dead in your possession to use this spell.');
      if (player.prayerPoints < THRALL_PRAYER) return say("You don't have enough Prayer points to cast that spell.");
      payRunes(row, supply, player.inventory, player.runePouch);
      player.prayerPoints -= THRALL_PRAYER;
      addXpTenths('magic', THRALL_XP_TENTHS);
      dismissThrall(true);
      const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const;
      const [dx, dy] = dirs[rng.int(dirs.length - 1)]!;
      const def = run?.assets.npc(kind.npcId);
      const npc = ctx.spawnNpc({
        npcId: kind.npcId, name: 'Thrall', combatLevel: 0, tile: { x: player.tile.x + dx, y: player.tile.y + dy, plane: player.tile.plane },
        size: 1, standSeq: def?.standSeq ?? -1, walkSeq: def?.walkSeq ?? -1, orientation: player.orientation, combat: THRALL_COMBAT, attackable: false, blocksNpcs: false,
      }) as NpcInternal;
      npc.actionSeq = { seqId: kind.spawnSeq, startCycle: cycleBase() };
      npc.spotAnims.push({ spotAnimId: kind.spawnGfx, height: 0, startCycle: cycleBase() });
      player.thrall = { npcIndex: npc.index, spell: spellId, until: tick + thrallTicks(player.skills.magic.current), nextAttack: tick + THRALL_FIRST_ATTACK, sayTick: tick + 3 };
      player.thrallReadyTick = tick + THRALL_COOLDOWN;
      player.spotAnims.push({ spotAnimId: kind.castGfx, height: 0, startCycle: cycleBase() });
    } else {
      if (tick < player.deathChargeReadyTick) return say('You can only cast Death Charge every 60 seconds.');
      payRunes(row, supply, player.inventory, player.runePouch);
      addXpTenths('magic', DEATH_CHARGE_XP_TENTHS);
      player.deathChargeUntil = tick + DEATH_CHARGE_TICKS;
      player.deathChargeReadyTick = tick + DEATH_CHARGE_TICKS;
    }
    player.actionSeq = { seqId: THRALL_CAST_SEQ, startCycle: cycleBase() };
    return null;
  }

  function say(text: string): string {
    ctx.message(text);
    return text;
  }

  /** The thrall goes back to the grave (recast, time up, player death). */
  function dismissThrall(message: boolean): void {
    const t = player.thrall;
    if (!t) return;
    player.thrall = null;
    const n = findNpc(t.npcIndex);
    if (n) ctx.despawnNpc(n);
    if (message) ctx.message(`<col=ef1020>Your ${THRALLS.get(t.spell)!.name} returns to the grave.</col>`);
  }

  /**
   * The thrall's turn in the npc phase: follow the player, or attack the player's target every 4 ticks from
   * range (ghost and skeleton 6, zombie beside it), 0..3 always hitting [W Thrall 15384891].
   */
  function thrallTurn(n: NpcInternal): void {
    const t = player.thrall!;
    const kind = THRALLS.get(t.spell)!;
    if (tick >= t.until || player.dead) return dismissThrall(tick >= t.until);
    if (tick === t.sayTick) ctx.message(`<col=ef1020>You resurrect a ${kind.name}.</col>`);
    const target = player.interaction ? findNpc(player.interaction.npcIndex) : undefined;
    if (!target || target.dead || target.spawn.attackable === false) {
      ctx.face(n, null);
      if (areaDistance(npcArea(n), playerArea()) > 1) ctx.stepToward(n, player.tile);
      return;
    }
    const d = areaDistance(npcArea(n), npcArea(target));
    const inRange = kind.range === 1 ? inMeleeDistance(npcArea(n), npcArea(target)) : d <= kind.range;
    if (!inRange) {
      ctx.stepToward(n, target.tile);
      return;
    }
    ctx.face(n, refOf(target));
    if (tick < t.nextAttack) return;
    t.nextAttack = tick + THRALL_ATTACK_SPEED;
    n.actionSeq = { seqId: kind.attackSeq, startCycle: cycleBase() };
    if (kind.projectile) {
      log.projectiles.push({
        id: log.nextId++, spotAnimId: kind.projectile.id, source: n.key, sourceTile: n.tile, target: target.key, targetTile: target.tile,
        startCycle: cycleBase() + kind.projectile.start, endCycle: cycleBase() + thrallFlightEnd(kind, d),
        startHeight: kind.projectile.startHeight, endHeight: kind.projectile.endHeight, slope: 15, progress: 0,
      });
    }
    const damage = THRALL_IMMUNE.has(target.spawn.npcId) ? 0 : rng.int(THRALL_MAX_HIT);
    npcHits.push({ npcIndex: target.index, damage, applyTick: tick + thrallHitDelay(kind, d), source: PLAYER_REF, style: kind.style, label: 'thrall' });
  }

  function applyPacket(p: InputPacket, isLastMove: boolean): string | null {
    if (player.dead) return 'player is dead';
    const move = isMovePacket(p);
    if (move && player.stunned && tick <= player.heldUntil) return 'stunned';
    if (move && locked()) return 'forced movement';
    switch (p.kind) {
      case 'spell':
        return castSelf(p.spell);
      case 'hometele': {
        if (player.homeTele !== null) return 'already casting the home teleport';
        clearInteraction();
        player.route = [];
        player.destination = null;
        player.homeTele = tick;
        return null;
      }
      case 'walk': {
        if (!isLastMove) return 'superseded by a later move or attack click this tick';
        cancelHomeTele();
        clearInteraction();
        const r = findPath(collision, player.tile, { kind: 'tile', x: p.x, y: p.y });
        if (!r.found) {
          player.route = [];
          player.destination = null;
          return 'no path';
        }
        player.route = r.checkpoints;
        player.routeRun = player.running !== p.ctrl;
        player.destination = r.checkpoints[r.checkpoints.length - 1] ?? null;
        return null;
      }
      case 'opnpc': {
        if (!isLastMove) return 'superseded by a later move or attack click this tick';
        const npc = findNpc(p.index);
        if (!npc || npc.dead) return 'no such npc';
        if (run?.instance.controller(npc)?.onOp && p.op !== attackOp(npc)) return approach({ kind: 'npc', npcIndex: npc.index, op: p.op });
        if (npc.spawn.attackable === false) return 'npc cannot be attacked';
        cancelHomeTele();
        // Re-clicking the npc being attacked keeps the timer and the path (engine.md 3.3).
        if (player.interaction?.npcIndex !== npc.index) {
          clearInteraction();
          player.route = [];
        }
        player.interaction = { npcIndex: npc.index, op: p.op };
        clickedTick = tick;
        if (player.approach) delete player.approach;
        player.castSpell = null;
        player.destination = null;
        player.facing = refOf(npc);
        return null;
      }
      case 'cast': {
        if (!isLastMove) return 'superseded by a later move or attack click this tick';
        const spell = COMBAT_SPELLS.get(p.spell);
        if (!spell || spell.book !== player.spellbook) return 'not a combat spell of this spellbook';
        const npc = findNpc(p.index);
        if (!npc || npc.dead) return 'no such npc';
        if (npc.spawn.attackable === false) return 'npc cannot be attacked';
        cancelHomeTele();
        if (player.interaction?.npcIndex !== npc.index) {
          clearInteraction();
          player.route = [];
        }
        player.interaction = { npcIndex: npc.index, op: 2 };
        clickedTick = tick;
        if (player.approach) delete player.approach;
        player.castSpell = p.spell;
        player.destination = null;
        player.facing = refOf(npc);
        return null;
      }
      case 'useonnpc': {
        if (!isLastMove) return 'superseded by a later move or attack click this tick';
        const npc = findNpc(p.index);
        if (!npc || npc.dead) return 'no such npc';
        if (player.inventory[p.slot]?.id !== p.obj) return 'item no longer in that slot';
        return approach({ kind: 'npc', npcIndex: npc.index, op: 0, item: { slot: p.slot, id: p.obj } });
      }
      case 'oploc': {
        if (!isLastMove) return 'superseded by a later move or attack click this tick';
        const loc = opLocs.get(opLocKey(p.id, { x: p.x, y: p.y, plane: player.tile.plane }));
        if (!loc) return 'no such clickable loc';
        return approach({ kind: 'loc', id: loc.id, tile: loc.tile, sizeX: loc.sizeX, sizeY: loc.sizeY, op: p.op });
      }
      case 'autocast': {
        if (p.spell === null) {
          player.autocast = null;
          return null;
        }
        const w = weaponOf(player, items());
        const a = { spell: p.spell, defensive: p.defensive };
        if (!canAutocast(a, w.id, w.category, player.spellbook)) return 'this weapon cannot autocast that spell';
        player.autocast = a;
        return null;
      }
      case 'prayer':
        return togglePrayer(p.prayer);
      case 'quickprayer': {
        if (player.quickPrayers.length === 0) {
          ctx.message("You haven't selected any quick-prayers.");
          return 'no quick prayers selected';
        }
        if (player.quickPrayersOn) {
          // Live: the orb switches every prayer off, not only the quick ones (UNVERIFIED).
          if (player.prayers.size > 0) sound(SOUND_PRAYER_OFF);
          player.prayers = new Set();
          player.activatedThisTick.clear();
          player.quickPrayersOn = false;
          return null;
        }
        if (player.prayerPoints <= 0) {
          ctx.message('You have run out of prayer points, you can recharge at an altar.');
          sound(SOUND_PRAYER_OUT);
          return 'no prayer points';
        }
        for (const q of player.quickPrayers) if (canUsePrayer(q) && !prayerDisabled(q)) turnOn(q);
        player.quickPrayersOn = true;
        return null;
      }
      case 'inv':
        return invOp(p.slot, p.obj, p.op);
      case 'invswap': {
        const inv = player.inventory;
        if (p.from < 0 || p.to < 0 || p.from >= INVENTORY_SIZE || p.to >= INVENTORY_SIZE) return 'bad slot';
        [inv[p.from], inv[p.to]] = [inv[p.to] ?? null, inv[p.from] ?? null];
        return null;
      }
      case 'unequip': {
        const it = player.equipment[p.slot];
        if (!it) return 'nothing worn there';
        const free = player.inventory.findIndex((s) => s === null);
        if (free < 0) {
          ctx.message("You don't have enough free space to do that.");
          return 'not enough inventory space';
        }
        player.inventory[free] = it;
        delete player.equipment[p.slot];
        if (p.slot === 'weapon') player.specArmed = false;
        return null;
      }
      case 'spec': {
        if (player.specArmed) {
          player.specArmed = false;
          return null;
        }
        const w = weaponOf(player, items());
        if (!w.extra.spec) return 'this weapon has no special attack in the sim';
        if (player.specEnergy < specCostOf(w.id) * 10) {
          ctx.message('You do not have enough power left.');
          return 'not enough special attack energy';
        }
        // Power of Death needs no target: it fires on the click.
        const s = w.extra.spec;
        if (s.meleeShield || s.rampage) {
          player.specEnergy -= specCostOf(w.id) * 10;
          if (s.rampage) rampage();
          else player.meleeShieldUntil = tick + POWER_OF_DEATH_TICKS;
          if (s.anim) player.actionSeq = { seqId: s.anim.seq, startCycle: cycleBase() + s.anim.delay };
          if (s.gfx) player.spotAnims.push({ spotAnimId: s.gfx.id, height: s.gfx.height, startCycle: cycleBase() + s.gfx.delay });
          for (const x of s.sounds ?? []) sound(x.id, x.delay);
          if (s.meleeShield) ctx.message(POWER_OF_DEATH_MESSAGE);
          return null;
        }
        player.specArmed = true;
        return null;
      }
      case 'run': {
        if (runLocked()) return 'run is locked';
        if (!player.running && player.runEnergy < 100) return 'not enough run energy';
        player.running = !player.running;
        player.routeRun = player.running;
        return null;
      }
      case 'combat': {
        if (p.styleIndex !== undefined) {
          const w = weaponOf(player, items());
          if (p.styleIndex < 0 || p.styleIndex >= w.styles.length) return 'no such style';
          player.styleIndex = p.styleIndex;
          // A style button replaces the autocast (one selection on the combat tab).
          player.autocast = null;
        }
        if (p.autoRetaliate !== undefined) player.autoRetaliate = p.autoRetaliate;
        return null;
      }
    }
  }

  function canUsePrayer(prayer: Prayer): boolean {
    if (player.skills.prayer.base < PRAYER_INFO[prayer].level) return false;
    if ((prayer === 'deadeye' || prayer === 'mystic_vigour') && !player.unlocks.deadeyeMysticVigour) return false;
    return true;
  }

  /** The refusal message while an encounter keeps this prayer off, else null. */
  function prayerDisabled(prayer: Prayer): string | null {
    const d = disabledPrayers.get(prayer);
    return d && tick <= d.until ? d.message : null;
  }

  function turnOn(prayer: Prayer): void {
    const before = player.prayers;
    player.prayers = activate(before, prayer);
    if (!before.has(prayer)) player.activatedThisTick.add(prayer);
  }

  function togglePrayer(prayer: Prayer): string | null {
    if (player.prayers.has(prayer)) {
      player.prayers.delete(prayer);
      player.activatedThisTick.delete(prayer);
      sound(SOUND_PRAYER_OFF);
      return null;
    }
    if (!canUsePrayer(prayer)) return 'prayer level or unlock missing';
    if (player.prayerPoints <= 0) return 'no prayer points';
    const off = prayerDisabled(prayer);
    if (off) {
      ctx.message(off);
      return 'prayer disabled by the encounter';
    }
    turnOn(prayer);
    sound(PRAYER_SOUND[prayer]);
    return null;
  }

  function invOp(slot: number, obj: number, op: number): string | null {
    const it = player.inventory[slot];
    if (!it || it.id !== obj) return 'item no longer in that slot';
    if (op === OP_DROP) {
      player.inventory[slot] = null;
      return null;
    }
    const tables = items();
    const food = tables.consumable(obj);
    if (food) {
      const why = consume(player, food, tick);
      if (why) {
        // A refusal for hitpoints is the game's own line.
        if (why === food.refuseAtHp?.message) ctx.message(why);
        return why;
      }
      showPotionDamage();
      if (food.cure) curePoison(food.cure);
      if (hpCap !== null) player.skills.hitpoints.current = Math.min(player.skills.hitpoints.current, hpCap);
      player.inventory[slot] = food.next >= 0 ? { id: food.next, qty: 1 } : null;
      player.actionSeq = { seqId: SEQ_EAT, startCycle: cycleBase() };
      sound(food.kind === 'potion' ? SOUND_DRINK : SOUND_EAT);
      return null;
    }
    const stats = tables.combat(obj);
    if (stats) return equip(slot, it, stats.slot, stats.twoHanded);
    return 'nothing interesting happens';
  }

  function equip(slot: number, it: { id: number; qty: number }, target: EquipSlot, twoHanded: boolean): string | null {
    const e = player.equipment;
    const tables = items();
    const off = wornOff(e, it.id, target, twoHanded, (id) => !!tables.combat(id)?.twoHanded);
    if (off === 'stack') {
      e.ammo = { id: it.id, qty: e.ammo!.qty + it.qty };
      player.inventory[slot] = null;
      return null;
    }
    const removed = off.map((s) => e[s]).filter((x): x is { id: number; qty: number } => !!x);
    const free = player.inventory.filter((s, i) => s === null && i !== slot).length + 1;
    if (removed.length > free) {
      // Text for a 2h over weapon + shield with a full inventory (UNVERIFIED).
      ctx.message("You don't have enough free inventory space to do that.");
      return 'not enough inventory space';
    }
    player.inventory[slot] = null;
    for (const s of off) delete e[s];
    e[target] = { ...it };
    for (const r of removed) {
      const at = player.inventory[slot] === null ? slot : player.inventory.findIndex((x) => x === null);
      player.inventory[at] = r;
    }
    if (target === 'weapon' || off.includes('weapon')) {
      player.specArmed = false;
      // A weapon change cancels combat but leaves the queued route and swing timer intact.
      clearInteraction();
    }
    if (target === 'weapon') {
      const w = weaponOf(player, tables);
      player.styleIndex = Math.min(player.styleIndex, w.styles.length - 1);
    }
    return null;
  }

  // ---- hits ----

  function resolvePlayerHits(): void {
    playerHits = playerHits.filter((h) => h.resolved || h.spec.prayerTick > tick || !h.cancelIf?.());
    for (const h of playerHits) {
      if (h.resolved || h.spec.prayerTick > tick) continue;
      h.resolved = true;
      const prot = protectionFor(h.spec.style);
      let range = { min: h.spec.minHit ?? 0, max: h.spec.maxHit };
      let attMul = 1;
      if (h.spec.blockedByPrayer && prot && player.prayers.has(prot)) {
        h.prayed = prot;
        if (!h.spec.prayed) {
          h.damage = 0;
          h.spec.onRoll?.({ prayed: prot, accuracy: 'none', damage: 0 });
          continue;
        }
        range = { min: h.spec.prayed.minHit, max: h.spec.prayed.maxHit };
        attMul = h.spec.prayedAccuracy ?? 1;
      }
      let hit = true;
      if (h.spec.accuracy === 'roll' && h.combat) {
        if (h.spec.hitChance !== undefined) {
          hit = rng.next() < h.spec.hitChance;
          rng.next(); // keep the second draw of a normal accuracy roll
        } else {
          hit = rollAccuracy(rng, Math.floor(attackRollOf(h.combat, h.spec) * attMul), defenceRollOf(h.spec));
        }
      }
      let dmg = hit ? rollRange(range.min, range.max) : 0;
      // A protection prayer on, but not this hit's (rounding UNVERIFIED: floor).
      if (h.spec.wrongPrayer !== undefined && dmg > 0 && PROTECTIONS.some((p) => p !== prot && player.prayers.has(p))) dmg = Math.floor(dmg * h.spec.wrongPrayer);
      if (h.spec.capped) dmg = Math.min(dmg, player.skills.hitpoints.current);
      h.damage = dmg;
      h.accuracy = hit ? 'hit' : 'miss';
      h.spec.onRoll?.({ prayed: h.prayed, accuracy: h.accuracy, damage: dmg });
    }
    const due = playerHits.filter((h) => h.resolved && h.spec.applyTick <= tick);
    playerHits = playerHits.filter((h) => !(h.resolved && h.spec.applyTick <= tick));
    for (const h of due) {
      if (player.dead) break;
      const hp = player.skills.hitpoints;
      // Power of Death: melee halved (floor, UNVERIFIED rounding) while the staff is worn; damage taken without it ends the effect.
      let taken = h.damage;
      if (tick <= player.meleeShieldUntil && taken > 0) {
        if (!powerOfDeathStaff()) player.meleeShieldUntil = -1;
        else if (h.spec.style === 'melee') taken = Math.floor(taken / 2);
      }
      // Dinh's bulwark in Block: 20% off what an npc deals.
      if (taken > 0 && h.spec.source.kind === 'npc') {
        const bw = weaponOf(player, items());
        if (bulwarkBlocks(bw.category, currentStyle(player, bw))) taken = Math.floor(taken * BULWARK_BLOCK_DAMAGE);
      }
      const dmg = Math.min(taken, hp.current);
      hp.current -= dmg;
      if (!(h.spec.hideMiss && h.accuracy === 'miss')) {
        log.hitsplats.push({ target: player.key, kind: dmg > 0 ? h.spec.splat ?? 'damage' : 'block', value: dmg, mine: true, startCycle: cycleBase() + (h.spec.splatDelay ?? 0) });
      }
      sound(dmg > 0 ? SOUNDS_HIT[cosmetic.int(SOUNDS_HIT.length - 1)]! : SOUND_BLOCKED, HIT_SOUND_DELAY);
      if (hp.current > 0) playBlock();
      player.healthUntil = cycleBase() + HEALTH_BAR_CYCLES;
      events.push({ kind: 'hit', tick, source: h.spec.source, target: PLAYER_REF, style: h.spec.style, damage: dmg, prayed: h.prayed, label: h.spec.label });
      if (hp.current <= 0 && !avertDeath()) die();
      else if (player.autoRetaliate && player.homeTele === null && !player.interaction && player.route.length === 0 && h.spec.source.kind === 'npc') {
        const src = findNpc(h.spec.source.index);
        if (src && !src.dead && src.spawn.attackable !== false) player.interaction = { npcIndex: src.index, op: 2 };
      }
      run?.instance.onPlayerHit?.(dmg, h.spec.label, ctx, { source: h.spec.source, style: h.spec.style, prayed: h.prayed, accuracy: h.accuracy, damage: h.damage });
    }
  }

  function applyNpcHits(npc: NpcInternal): void {
    const due = npcHits.filter((h) => h.npcIndex === npc.index && h.applyTick <= tick);
    if (due.length === 0) return;
    npcHits = npcHits.filter((h) => !due.includes(h));
    const armour = npc.spawn.combat.flatArmour ?? 0;
    for (const h of due) {
      if (npc.dead || npc.removed) return;
      // Flat armour: off each successful player melee / ranged splat, never below 0 [W Flat_armour 15428520].
      const armoured = armour !== 0 && h.source.kind === 'player' && h.accuracy === 'hit' && (h.style === 'melee' || h.style === 'ranged');
      const dealt = landOnNpc(npc, armoured ? Math.max(0, h.damage - armour) : h.damage, h.source, h.style, h.label, h.spot, true, 'damage', h);
      if (h.spec !== undefined) log.specHits.push({ target: npc.key, weapon: h.spec, damage: dealt });
      const drainDamage = h.source.kind === 'player' ? h.damage : dealt;
      if (h.drainDefence && drainDamage > 0) npc.defence = drainedDefence(npc.defence, h.drainDefence, npc.spawn.combat.defenceFloor);
      if (h.drainMagicDefence && dealt > 0) npc.magicDefenceDrain += dealt;
      const flat = h.damage > 0 ? (h.drainDefenceFlat ?? 0) + (h.drainByDamage ? h.damage : 0) : 0;
      if (flat > 0) npc.defence = Math.max(Math.min(npc.defence, npc.spawn.combat.defenceFloor ?? 0), npc.defence - flat);
      if (h.healPlayer) healPlayer(h.healPlayer);
      // Blood spells heal from the rolled damage, even past the target's hp [W Blood_Barrage].
      if (h.healShare) healPlayer(Math.floor(h.damage * h.healShare + 1e-9));
      if (h.drainHighest && h.damage > 0) drainHighestOffensive(npc, h.drainHighest);
      if (h.drainAttack && !npc.attackDrained) {
        npc.attack -= Math.floor(npc.attack * h.drainAttack + 1e-9);
        npc.attackDrained = true;
      }
      if (h.poison && dealt > 0) poisonNpc(npc, h.poison);
    }
  }

  const poisonImmune = (npc: NpcInternal): boolean => npcStats(npc.spawn.npcId)?.immunePoison === true;

  /** Elemental weakness percent a standard elemental spell of the npc's element gets (docs/combat.md 13), else 0. */
  function weaknessOf(npc: NpcInternal, spell: CombatSpell): number {
    const w = npcStats(npc.spawn.npcId)?.weakness;
    return w && spell.element === w.element ? w.percent : 0;
  }

  /** Poison an npc: a weaker poison than the running one does nothing; a new poison procs 30 ticks on. */
  function poisonNpc(npc: NpcInternal, severity: number): void {
    // Venom is not downgraded by a poison [W Venom "Changes", 24 April 2024].
    if (npc.venomDamage !== undefined || poisonImmune(npc) || poisonDamage(npc.poisonSeverity) > poisonDamage(severity)) return;
    if (npc.poisonSeverity <= 0) npc.poisonNextTick = tick + POISON_INTERVAL;
    npc.poisonSeverity = severity;
  }

  /** A due poison proc: a green splat of floor((s + 4) / 5), then one less severity [W Poison 15385381]; venom: its own splat, +2. */
  function tickPoison(npc: NpcInternal): void {
    if (npc.venomDamage !== undefined && tick >= npc.poisonNextTick && !npc.dead) {
      const d = npc.venomDamage;
      npc.venomDamage = Math.min(VENOM_MAX, d + VENOM_STEP);
      npc.poisonNextTick = tick + POISON_INTERVAL;
      landOnNpc(npc, d, PLAYER_REF, 'typeless', 'venom', undefined, true, 'venom');
      return;
    }
    if (npc.poisonSeverity <= 0 || tick < npc.poisonNextTick || npc.dead) return;
    landOnNpc(npc, poisonDamage(npc.poisonSeverity), PLAYER_REF, 'typeless', 'poison', undefined, true, 'poison');
    npc.poisonSeverity--;
    npc.poisonNextTick = tick + POISON_INTERVAL;
  }

  /** One hit landing on an npc now: modifyIncoming, hp, splat, onHit, death. */
  function landOnNpc(
    npc: NpcInternal, damage: number, source: ActorRef, style: HitSpec['style'], label: string, spot: number | undefined, modify: boolean,
    splat: 'damage' | 'poison' | 'venom' | 'none' = 'damage', from?: Pick<NpcHit, 'meleeType' | 'attackBonuses' | 'maxHit' | 'accuracy'>,
  ): number {
    const controller = run?.instance.controller(npc);
    const before = npc.hp;
    const incoming = {
      source, style, damage,
      ...(from?.meleeType ? { meleeType: from.meleeType } : {}), ...(from?.attackBonuses ? { attackBonuses: from.attackBonuses } : {}),
      ...(from?.maxHit !== undefined ? { maxHit: from.maxHit } : {}), ...(from?.accuracy ? { accuracy: from.accuracy } : {}),
    };
    const raw = modify && controller?.modifyIncoming ? controller.modifyIncoming(npc, incoming, ctx) : damage;
    const dmg = Math.max(0, Math.min(raw, npc.hp));
    npc.hp -= dmg;
    const mine = source.kind === 'player';
    if (splat !== 'none') log.hitsplats.push({ target: npc.key, kind: dmg > 0 ? splat : 'block', value: dmg, mine, startCycle: cycleBase() });
    if (spot !== undefined) npc.spotAnims.push({ spotAnimId: spot, height: 0, startCycle: cycleBase() });
    npc.healthUntil = cycleBase() + HEALTH_BAR_CYCLES;
    events.push({ kind: 'hit', tick, source, target: refOf(npc), style, damage: dmg, prayed: null, label });
    controller?.onHit?.(npc, dmg, before, ctx, source);
    if (npc.hp <= 0 && !npc.dead) {
      npc.dead = true;
      // Death Charge: the player's killing blow within its minute gives 15% spec once [W Death_Charge 15384888].
      if (mine && tick <= player.deathChargeUntil) {
        player.specEnergy = Math.min(1000, player.specEnergy + DEATH_CHARGE_ENERGY);
        player.deathChargeUntil = -1;
      }
      // Death resets its face, keeping the angle (Jad, Zuk's Jad, Sol, Ocellus P4 recordings).
      ctx.face(npc, null);
      events.push({ kind: 'death', tick, actor: refOf(npc) });
      if (player.interaction?.npcIndex === npc.index) clearInteraction();
      controller?.onDeath?.(npc, ctx);
    }
    return dmg;
  }

  // ---- player status effects (docs/engine.md 17) ----

  /** The player's effects record, made on first use (absent before, so old replays hash the same). */
  function effects(): NonNullable<PlayerInternal['effects']> {
    return (player.effects ??= {});
  }

  const runLocked = (): boolean => tick <= (player.effects?.runLockedUntil ?? -1);
  /** Under forced movement (forceMovePlayer / walkPlayer). */
  const locked = (): boolean => tick <= (player.lock?.until ?? -1);

  /** A charged serpentine helm (or its recolours) is worn: no poison or venom takes hold [W Poison "Curing poison"]. */
  function poisonProof(): boolean {
    const head = player.equipment.head ? itemName(player.equipment.head.id) ?? '' : '';
    return /^(serpentine|tanzanite|magma) helm$/i.test(head);
  }

  /**
   * An antipoison dose [W Venom "Curing venom", W Antipoison]: one that does not cure venom turns it into poison
   * starting at the venom's next damage and grants nothing; otherwise poison and venom end and the immunities run
   * (a dose never shortens a running immunity).
   */
  function curePoison(cure: PoisonCure): void {
    const e = player.effects;
    if (e?.venom && !cure.venom) {
      e.poison = { severity: 5 * e.venom.damage, nextTick: e.venom.nextTick };
      delete e.venom;
      return;
    }
    const f = effects();
    delete f.poison;
    delete f.venom;
    f.poisonImmuneUntil = Math.max(f.poisonImmuneUntil ?? -1, tick + cure.poisonImmunity);
    if (cure.venomImmunity) f.venomImmuneUntil = Math.max(f.venomImmuneUntil ?? -1, tick + cure.venomImmunity);
  }

  /** Damage over time on the player now: no roll, prayer or onPlayerHit; Invincible applies. */
  function damageOverTime(amount: number, kind: 'poison' | 'venom' | 'burn' | 'bleed', label: string): void {
    const hp = player.skills.hitpoints;
    const dmg = Math.min(Math.max(0, amount), hp.current);
    if (dmg <= 0) return;
    hp.current -= dmg;
    log.hitsplats.push({ target: player.key, kind, value: dmg, mine: true, startCycle: cycleBase() });
    player.healthUntil = cycleBase() + HEALTH_BAR_CYCLES;
    events.push({ kind: 'hit', tick, source: PLAYER_REF, target: PLAYER_REF, style: 'typeless', damage: dmg, prayed: null, label });
    if (hp.current <= 0 && !avertDeath()) die();
  }

  /** The effects' procs this tick, after movement (a bleed also hits on a tick the player ran). */
  function tickEffects(): void {
    const e = player.effects;
    if (!e) return;
    if (e.poison && tick >= e.poison.nextTick) {
      const s = e.poison.severity;
      if (s - 1 > 0) e.poison = { severity: s - 1, nextTick: tick + POISON_INTERVAL };
      else delete e.poison;
      damageOverTime(poisonDamage(s), 'poison', 'Poison');
    }
    if (e.venom && tick >= e.venom.nextTick && !player.dead) {
      const d = e.venom.damage;
      e.venom = { damage: Math.min(VENOM_MAX, d + VENOM_STEP), nextTick: tick + POISON_INTERVAL };
      damageOverTime(d, 'venom', 'Venom');
    }
    if (e.burn && tick >= e.burn.nextTick && !player.dead) {
      const held = e.burn.stacks.filter((until) => until >= tick);
      if (held.length > 0) e.burn = { stacks: held, nextTick: tick + BURN_EVERY };
      else delete e.burn;
      damageOverTime(held.length, 'burn', 'Burn');
    }
    if (e.bleed && !player.dead) {
      const b = e.bleed;
      if (tick > b.until) delete e.bleed;
      else if (tick >= b.nextTick || (tick >= b.from && player.moveMode === 'run')) {
        if (tick >= b.nextTick) e.bleed = { ...b, nextTick: b.nextTick + b.every };
        damageOverTime(b.damage, 'bleed', 'Bleed');
      }
    }
  }

  // ---- movement ----

  /** One step along the route; false when blocked or done. */
  function stepPlayer(): boolean {
    const next = player.route[0];
    if (!next) return false;
    const step = naiveStep(collision, playerArea(), next.x, next.y);
    if (!step) {
      player.route = [];
      player.destination = null;
      return false;
    }
    player.tile = { x: player.tile.x + step[0], y: player.tile.y + step[1], plane: player.tile.plane };
    player.steps.push(player.tile);
    playerCrossed(player.tile);
    if (!player.facing) player.orientation = stepDirection(step[0], step[1], player.orientation);
    if (player.tile.x === next.x && player.tile.y === next.y) player.route.shift();
    return true;
  }

  function chase(target: NpcInternal): void {
    const moved = player.chaseTile && (player.chaseTile.x !== target.tile.x || player.chaseTile.y !== target.tile.y);
    if (player.route.length > 0 && !(moved && player.route.length <= 1)) return;
    // A click is read before the NPCs move, so its route goes to where the npc began the tick; a follow routes to where it stands now.
    const tile = clickedTick === tick ? target.prevTile : target.tile;
    const r = findPath(collision, player.tile, { kind: 'area', area: areaOf(tile, target.spawn.size) });
    player.chaseTile = tile;
    player.route = r.found ? r.checkpoints : [];
    if (!r.found || (r.checkpoints.length === 0 && !r.reached)) {
      if (!player.cantReachSaid) ctx.message("I can't reach that!");
      player.cantReachSaid = true;
    }
  }

  /** The npc's Attack op (1..5): its def's, else 2 as on most combat npcs. */
  function attackOp(n: NpcInternal): number {
    const i = run?.assets.npc(n.spawn.npcId)?.ops.indexOf('Attack') ?? -1;
    return i >= 0 ? i + 1 : 2;
  }

  /** Start walking to a loc or npc for an op or item use (the encounter is told on arrival). */
  function approach(a: Approach): string | null {
    cancelHomeTele();
    clearInteraction();
    player.route = [];
    player.destination = null;
    if (a.kind === 'loc') {
      const r = findPath(collision, player.tile, { kind: 'rect', rect: { ...a.tile, sizeX: a.sizeX, sizeY: a.sizeY } });
      player.route = r.found ? r.checkpoints : [];
      player.routeRun = player.running;
      player.destination = player.route[player.route.length - 1] ?? null;
    } else player.facing = { kind: 'npc', index: a.npcIndex };
    player.approach = a;
    return null;
  }

  function approachReached(a: Approach): boolean {
    if (a.kind === 'loc') return rectReach(collision.flags, player.tile, { ...a.tile, sizeX: a.sizeX, sizeY: a.sizeY });
    const n = findNpc(a.npcIndex);
    return !!n && meleeReach(collision.flags, playerArea(), npcArea(n));
  }

  /** Arrived: the op or item use goes to the encounter once (docs/engine.md 19). */
  function arrive(a: Approach): void {
    delete player.approach;
    player.route = [];
    player.destination = null;
    if (a.kind === 'loc') {
      player.orientation = faceToward(player.tile, 1, a.tile, Math.min(a.sizeX, a.sizeY), player.orientation);
      run?.instance.onLocOp?.({ id: a.id, tile: a.tile }, a.op, ctx);
      return;
    }
    const n = findNpc(a.npcIndex);
    const c = n ? run?.instance.controller(n) : undefined;
    if (!n || n.dead) return;
    if (!a.item) c?.onOp?.(n, a.op, ctx);
    else if (player.inventory[a.item.slot]?.id !== a.item.id) return;
    else if (c?.onItemUse) c.onItemUse(n, a.item, ctx);
    else ctx.message('Nothing interesting happens.');
  }

  function playerCombatAndMove(): void {
    let target = player.interaction ? findNpc(player.interaction.npcIndex) : undefined;
    if (player.interaction && (!target || target.dead)) {
      clearInteraction();
      target = undefined;
    }
    let attacked = false;
    // holdPlayer: rooted (web) = no steps; stunned (slam) = no attack either.
    if (tick <= player.heldUntil) {
      player.route = [];
      player.destination = null;
      if (player.stunned) target = undefined;
    }
    const forced = locked();
    if (forced) target = undefined;
    if (target) {
      const why = ammoProblem() ?? flyingRefusal(target) ?? refusalOf(target);
      if (why !== null) {
        if (why) ctx.message(why);
        clearInteraction();
        target = undefined;
      }
    }
    if (target) {
      if (canAttackFrom(target)) {
        player.route = [];
        attacked = tryAttack(target);
      } else if (tick > player.heldUntil) chase(target);
    }
    // An op or item use: told on arrival, before or after this tick's steps.
    let ap = !target && !forced ? player.approach : undefined;
    if (ap?.kind === 'npc') {
      const n = findNpc(ap.npcIndex);
      if (!n || n.dead) {
        clearInteraction();
        ap = undefined;
      } else if (!approachReached(ap) && tick > player.heldUntil) chase(n);
    }
    if (ap && approachReached(ap)) {
      arrive(ap);
      ap = undefined;
    }
    const running = forced ? player.lock!.run : target || runLocked() ? player.running : player.routeRun;
    const wantSteps = running && player.runEnergy > 0 ? 2 : 1;
    let steps = 0;
    while (steps < wantSteps && player.route.length > 0) {
      if (ap && approachReached(ap)) break;
      if (!stepPlayer()) break;
      steps++;
    }
    if (ap && player.approach === ap && approachReached(ap)) arrive(ap);
    if (player.route.length === 0) player.destination = null;
    if (steps > 0) player.moveMode = steps === 2 ? 'run' : 'walk';
    if (target && !attacked && steps > 0 && canAttackFrom(target)) {
      player.route = [];
      tryAttack(target);
    }
    // Energy (engine.md 10): only 2-tile ticks drain, faster with carried weight.
    const agility = player.skills.agility.current;
    if (steps === 2) {
      const drain = runDrain(carriedWeight(), agility);
      player.runEnergy = Math.max(0, player.runEnergy - (staminaActive(player) ? staminaDrain(drain) : drain));
      if (player.runEnergy === 0) {
        player.running = false;
        player.routeRun = false;
      }
    } else player.runEnergy = Math.min(MAX_RUN_ENERGY, player.runEnergy + runRegen(agility));
  }

  /** The hitsplat of hitpoints a potion took (a divine potion, an overload hit). */
  function showPotionDamage(): void {
    if (player.selfDamage <= 0) return;
    log.hitsplats.push({ target: player.key, kind: 'damage', value: player.selfDamage, mine: true, startCycle: cycleBase() });
    player.selfDamage = 0;
  }

  function endOfTickTimers(): void {
    const bonus = wornBonuses(player, items()).prayer;
    const d = drainTick(player.drainCounter, player.prayers, player.activatedThisTick, bonus);
    player.drainCounter = d.counter;
    player.prayerPoints = Math.max(0, player.prayerPoints - d.lost);
    if (player.prayerPoints === 0 && player.prayers.size > 0) {
      player.prayers = new Set();
      player.quickPrayersOn = false;
      sound(SOUND_PRAYER_OUT);
      ctx.message('You have run out of prayer points, you can recharge at an altar.');
    }
    player.attackTimer = Math.max(0, player.attackTimer - 1);
    player.foodTimer = Math.max(0, player.foodTimer - 1);
    player.potionTimer = Math.max(0, player.potionTimer - 1);
    player.comboTimer = Math.max(0, player.comboTimer - 1);
    if (!player.dead) {
      tickTimed(player, tick);
      showPotionDamage();
      tickEffects();
    } else player.timed = [];
    if (player.soulStacks > 0) {
      const worn = weaponOf(player, items()).extra.passive === 'soulreaper';
      if (tick - player.soulTick >= (worn ? SOUL_DECAY_WORN : SOUL_DECAY_OFF)) {
        player.soulStacks--;
        player.soulTick = tick;
      }
    }
    if (++player.specTicks >= SPEC_TICKS) {
      player.specTicks = 0;
      player.specEnergy = Math.min(1000, player.specEnergy + 100);
    }
    if (++player.statTicks >= STAT_TICKS) {
      player.statTicks = 0;
      for (const k of Object.keys(player.skills) as Skill[]) {
        if (k === 'prayer') continue;
        const s = player.skills[k];
        if (s.current < s.base) s.current++;
        else if (s.current > s.base) s.current--;
      }
    }
  }

  // ---- tick ----

  function runTick(packets: readonly InputPacket[]): TickReport {
    tick++;
    events = [];
    // Tick 1 keeps what encounter.create() logged; start()'s snapshot may never have been drawn.
    if (tick > 1) log = { ...log, hitsplats: [], sounds: [], chat: [], specHits: [] };
    // Chat already shown from the start snapshot (the countdown draws it) must not repeat on tick 1.
    else if (startSeen) log = { ...log, chat: [] };
    const cb = cycleBase();
    // Keep projectiles until they land and anims for a few ticks; the renderer ends seqs by their length.
    log.projectiles = log.projectiles.filter((p) => p.endCycle >= cb);
    log.mapAnims = log.mapAnims.filter((m) => m.startCycle >= cb - KEEP_CYCLES || (m.endCycle ?? -1) >= cb);
    for (const a of [player, ...npcs]) {
      a.prevTile = a.tile;
      a.moveMode = 'none';
      a.steps = [];
      a.spotAnims = a.spotAnims.filter((s) => s.startCycle >= cb - KEEP_CYCLES || (s.endCycle ?? -1) >= cb);
    }
    player.activatedThisTick = new Set();
    player.xpDrops = {};
    player.predictedHit = null;
    const applied: InputPacket[] = [];
    const refused: { packet: InputPacket; reason: string }[] = [];

    if (run) {
      run.instance.onTickStart?.(ctx);
      // 2. npcs in index order (a copy: controllers may spawn or despawn).
      for (const npc of [...npcs]) {
        if (npc.removed) continue;
        tickPoison(npc);
        applyNpcHits(npc);
        if (npc.removed) continue;
        if (player.thrall?.npcIndex === npc.index) thrallTurn(npc);
        else run.instance.controller(npc)?.tick(npc, ctx);
      }
    }

    // 3. player: packets in arrival order; only the last walk/opnpc sets the route or interaction.
    let lastMove = -1;
    packets.forEach((p, i) => {
      if (isMovePacket(p)) lastMove = i;
    });
    const dropped = (p: InputPacket): boolean =>
      !!run && addon?.consumePacket?.({ encounterId: run.encounter.info.id, instance: run.instance, world, options: startOptions }, p) === true;
    packets.forEach((p, i) => {
      if (!player.dead && (dropped(p) || run?.instance.onPacket?.(p, ctx))) {
        applied.push(p);
        return;
      }
      const why = applyPacket(p, i === lastMove);
      if (why) refused.push({ packet: p, reason: why });
      else applied.push(p);
    });
    resolvePlayerHits();
    if (!player.dead) {
      playerCombatAndMove();
      endOfTickTimers();
    }
    run?.instance.afterPlayer?.(ctx);
    let homeTeleport = false;
    if (player.homeTele !== null && !player.dead) {
      const step = homeTeleStep(tick - player.homeTele);
      if (step.stage) {
        player.actionSeq = { seqId: step.stage.seq, startCycle: cycleBase() };
        if (step.stage.spot >= 0) player.spotAnims.push({ spotAnimId: step.stage.spot, height: 0, startCycle: cycleBase() });
      }
      if (step.done) {
        player.homeTele = null;
        homeTeleport = true;
      }
    }

    status = player.dead ? 'lost' : run ? run.instance.status(ctx) : 'running';
    snap = makeSnapshot();
    return homeTeleport ? { tick, applied, refused, events, status, homeTeleport } : { tick, applied, refused, events, status };
  }

  return {
    world,
    start(s) {
      tick = 0;
      clickedTick = -1;
      rng = createRng(s.seed);
      cosmetic = createRng((s.seed ^ 0x5eed) >>> 0 || 1);
      collision = layeredCollision(s.collision);
      dynLocs = new Map();
      removedLocs = new Set();
      opLocs = new Map();
      disabledPrayers = new Map();
      boostUntil = -1;
      startSeen = false;
      hpCap = null;
      rangeDelta = 0;
      speedDelta = 0;
      varbits = new Map();
      bossBarExtra = null;
      screenDarkness = 0;
      screenFade = undefined;
      npcs = [];
      nextNpcIndex = 0;
      npcHits = [];
      playerHits = [];
      events = [];
      log = emptyLog();
      startOptions = s.options;
      player = createPlayer(s.loadout, { x: collision.baseX + (collision.width >> 1), y: collision.baseY + (collision.height >> 1), plane: 0 });
      if (s.options[SETUP_OPTION.prepot] === true) prepot(player, player.inventory, (id) => s.items.consumable(id));
      run = { encounter: s.encounter, instance: undefined as unknown as EncounterInstance, items: s.items, assets: s.assets };
      run.instance = s.encounter.create(ctx);
      // After create, so prayers the encounter disables stay off.
      if (s.options[SETUP_OPTION.quickPrayers] === true && player.quickPrayers.length > 0) {
        for (const q of player.quickPrayers) if (canUsePrayer(q) && !prayerDisabled(q)) turnOn(q);
        player.quickPrayersOn = player.prayers.size > 0;
      }
      status = 'running';
      snap = makeSnapshot();
    },
    runTick,
    snapshot() {
      if (tick === 0) startSeen = true;
      return snap ?? makeSnapshot();
    },
    cameraTarget: () => run?.instance.cameraTarget?.() ?? null,
  };
};

/** Packets that set the route or the interaction: only the last one of a tick counts. */
const isMovePacket = (p: InputPacket): boolean => p.kind === 'walk' || p.kind === 'opnpc' || p.kind === 'cast' || p.kind === 'oploc' || p.kind === 'useonnpc';
/** Key of a clickable loc: its id and SW tile. */
const opLocKey = (id: number, t: Tile): string => `${id}@${t.x},${t.y},${t.plane}`;

/** Overhead text shows for 150 client cycles (5 ticks): the game client's forced chat timer. UNVERIFIED for npc say. */
const OVERHEAD_TEXT_CYCLES = 5 * CYCLES_PER_TICK;
/** The local player's name in the snapshot and chat. */
const PLAYER_NAME = 'You';
/** Venom: 6, then 2 more a hit, at most 20 [W Venom "Venom damage"]. */
const VENOM_FIRST = 6;
const VENOM_STEP = 2;
const VENOM_MAX = 20;
const PROTECTIONS: readonly Prayer[] = ['protect_from_melee', 'protect_from_missiles', 'protect_from_magic'];
/** Venom on a venom-immune, poisonable npc is poison of severity 26 (6 a proc) [W Poison 15421204 "Venom converted to poison"]. */
const VENOM_AS_POISON = 26;
/** Burn: a hit every 4 ticks of the stacks held, a stack lasts 40 ticks, at most 5 [W Burn]. */
const BURN_EVERY = 4;
const BURN_TICKS = 40;
const BURN_MAX_STACKS = 5;
/** Bleed lasts 14 ticks [W Bleed]. */
const BLEED_TICKS = 14;

/** How long spotanims and mapanims stay in the snapshot after they start (the renderer ends them earlier). */
const KEEP_CYCLES = 10 * CYCLES_PER_TICK;
/** Soul stacks cap and decay: one stack 50 ticks after the last axe attack, then every 50; 20 with the axe off [W Soulreaper_axe]. */
const SOUL_STACKS_MAX = 5;
const SOUL_DECAY_WORN = 50;
const SOUL_DECAY_OFF = 20;
/** The combat style of a runeless magic special. */
const CAST_STYLE: WeaponStyle = { name: 'Cast', style: 'magic', stance: 'accurate', speedDelta: 0, rangeDelta: 0 };
/** Power of Death lasts one minute [W Staff_of_the_Dead]. */
const POWER_OF_DEATH_TICKS = 100;
const POWER_OF_DEATH_MESSAGE = '<col=00ff00>Spirits of deceased evildoers offer you their protection.</col>';

function emptyLog(): SnapshotLog {
  return { nextId: 1, projectiles: [], mapAnims: [], hitsplats: [], sounds: [], chat: [], specHits: [] };
}

function emptyLoadout() {
  return {
    name: '',
    equipment: {},
    inventory: new Array<null>(INVENTORY_SIZE).fill(null),
    stats: { attack: 1, strength: 1, defence: 1, ranged: 1, magic: 1, prayer: 1, hitpoints: 10, agility: 1 },
    unlocks: { deadeyeMysticVigour: false },
  };
}
