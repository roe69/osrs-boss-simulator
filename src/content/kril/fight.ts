// K'ril Tsutsaroth and his three bodyguards in Zamorak's Fortress (docs/bosses/kril.md).

import type { ActorRef, EncounterContext, EncounterInstance, EncounterOptions, HitRoll, NpcCombat, NpcController, NpcState, Tile, World } from '../../shared';
import {
  ATTACK_SPEED, BALFRUG_COMBAT, CAST_HEIGHT, CAST_SOUND_DELAY, COMBAT_TICKS, DEMONBANE, FLIGHT, POISON_START, GUARD_DESPAWN, GUARD_RANGE, GUARD_SEQ, GUARD_SPAWN_DELAY,
  GUARD_DEATH_DELAY, KRIL_DESPAWN, KRIL_MAGIC_LAND, KRIL_SEQ, MAGIC_ONE_IN, MAX_HIT, MIN_HIT, NPC, SIZE, SMASH_DRAIN, SMASH_MESSAGE, SMASH_ONE_IN, SMASH_YELL, ROOM_LOCS, SOUND, SOUND_RANGE, SPAWN,
  SPECTRAL, SPLASH_HEIGHT, SPOT, STARTS, TSTANON_COMBAT, ZAKLN_COMBAT, flightEnd, guardSpawn, krilSpawn, landTicks, retaliationDelay,
  type StartMode,
} from './data';
import { addRoomLocs, redXAfter, stepOffPlayer } from '../godwars';

const PLAYER: ActorRef = { kind: 'player', pid: 0 };
const refOf = (n: NpcState): ActorRef => ({ kind: 'npc', index: n.index });

/** Option ids (index.ts lists them). */
export const START_OPTION = 'start';
export const BODYGUARDS_OPTION = 'bodyguards';

export interface KrilOptions { readonly start: StartMode; readonly bodyguards: boolean }

/** A missing value is the default, so tests start plain. */
export function readOptions(o: EncounterOptions): KrilOptions {
  return {
    start: o[START_OPTION] === 'South-east corner' ? 'South-east corner' : 'Door',
    bodyguards: o[BODYGUARDS_OPTION] !== false,
  };
}

export type Who = 'kril' | 'tstanon' | 'zakln' | 'balfrug';
/** One attack: the tick it was made and the tick it lands. */
export interface AttackLog { readonly tick: number; readonly land: number; readonly who: Who; readonly kind: 'melee' | 'magic' | 'ranged' | 'smash' }

export interface KrilState {
  boss: NpcState | null;
  minions: NpcState[];
  /** Tick each npc index died. */
  deaths: Map<number, number>;
  attacks: AttackLog[];
  /** Prayer points each smash drained. */
  drains: number[];
  /** Tick K'ril next attacks, and the end of his 8-tick combat timer. */
  nextAttack: number;
  combatUntil: number;
  /** The player's last click was on an object, npc or item: he does not step off them (godwars.ts). */
  redX: boolean;
  /** Practice: his next attack is the prayer smash whatever the roll or the prayer. */
  forceSmash: boolean;
  /** Ticks a melee swing poisoned the player. */
  poisons: number[];
}

export interface KrilInstance extends EncounterInstance { readonly state: KrilState }

const footprint = (n: NpcState) => ({ ...n.tile, size: n.spawn.size });
const playerArea = (w: World) => ({ ...w.player.tile, size: 1 });

/** Player tile inside the npc's footprint: he cannot attack from under him. */
function under(n: NpcState, p: Tile): boolean {
  const s = n.spawn.size;
  return p.x >= n.tile.x && p.x < n.tile.x + s && p.y >= n.tile.y && p.y < n.tile.y + s;
}

/** Points the smash drains: half (a quarter with a Spectral spirit shield) of the current points, rounded down. */
export function smashDrain(w: World): number {
  const f = w.player.equipment.shield?.id === SPECTRAL ? SMASH_DRAIN.spectral : SMASH_DRAIN.base;
  return Math.floor(w.player.prayerPoints * f);
}

export function createFight(ctx: EncounterContext): KrilInstance {
  const o = readOptions(ctx.options);
  const startTile = STARTS[o.start];
  ctx.placePlayer(startTile);
  addRoomLocs(ctx, ROOM_LOCS);
  const t0 = ctx.now;
  const s: KrilState = { boss: null, minions: [], deaths: new Map(), attacks: [], drains: [], nextAttack: t0, combatUntil: -1, redX: false, forceSmash: false, poisons: [] };

  const boss = ctx.spawnNpc(krilSpawn());
  s.boss = boss;
  ctx.setTarget(boss, PLAYER);
  const nextGuard = new Map<number, number>();
  const actFrom = new Map<number, number>();
  const controllers = new Map<number, NpcController>();

  /**
   * Sent on the cast tick for the flight's end: a prayed or missed cast splashes (85 on the player, 227 at the aimed
   * tile) [REC], a landed one puts 157 and 3875 there [REC2].
   */
  function splashOn(c: EncounterContext, aimed: Tile, end: number) {
    return (r: HitRoll) => {
      const landed = !r.prayed && r.accuracy === 'hit';
      c.spotAnim(PLAYER, landed ? SPOT.impact : SPOT.splash, SPLASH_HEIGHT, end);
      c.soundAt(aimed, landed ? SOUND.impact : SOUND.splash, SOUND_RANGE, end);
    };
  }

  function magic(n: NpcState, c: EncounterContext) {
    const f = FLIGHT.kril;
    const end = flightEnd(f, c.world.distance(footprint(n), playerArea(c.world)));
    const at = c.now + KRIL_MAGIC_LAND;
    c.playSeq(refOf(n), KRIL_SEQ.magic);
    c.spotAnim(refOf(n), SPOT.magicCast, CAST_HEIGHT.kril);
    c.soundAt(n.tile, SOUND.cast, SOUND_RANGE, CAST_SOUND_DELAY);
    c.projectile({
      spotAnimId: SPOT.magicProj, source: refOf(n), sourceTile: n.tile, target: PLAYER, startCycle: f.start, endCycle: end,
      startHeight: f.startHeight, endHeight: f.endHeight, slope: f.slope, progress: f.progress,
    });
    // The splash gfx is sent on the cast tick [REC 20 of 20 prayed], so the prayer is read then.
    c.queueHit({
      source: refOf(n), target: PLAYER, style: 'magic', minHit: MIN_HIT.magic, maxHit: MAX_HIT.magic,
      prayerTick: c.now, applyTick: at, accuracy: 'roll', blockedByPrayer: true, capped: true, label: "K'ril magic",
      onRoll: splashOn(c, c.world.player.tile, end),
    });
    s.attacks.push({ tick: c.now, land: at, who: 'kril', kind: 'magic' });
  }

  function smash(n: NpcState, c: EncounterContext) {
    c.playSeq(refOf(n), KRIL_SEQ.attack);
    c.sound(SOUND.krilMelee);
    c.say(n, SMASH_YELL);
    // Through prayer, always 35..49; the drain reads the points left after this tick's clicks.
    c.queueHit({
      source: refOf(n), target: PLAYER, style: 'melee', meleeType: 'slash', minHit: MIN_HIT.smash, maxHit: MAX_HIT.smash,
      prayerTick: c.now, applyTick: c.now, accuracy: 'always', blockedByPrayer: false, capped: true, label: "K'ril prayer smash",
      onRoll: () => {
        const drain = smashDrain(c.world);
        s.drains.push(drain);
        if (drain > 0) c.drainPrayer(drain);
        c.message(SMASH_MESSAGE);
      },
    });
    s.attacks.push({ tick: c.now, land: c.now, who: 'kril', kind: 'smash' });
  }

  /** Demonbane bonus of the last player attack on each npc index, read by its hit as it lands. */
  const baneOf = new Map<number, number>();
  const demonbane: Pick<NpcController, 'modifyPlayerAttack' | 'modifyIncoming'> = {
    modifyPlayerAttack(n, a) {
      const b = a.spell === undefined && a.weapon !== undefined ? DEMONBANE[a.weapon] : undefined;
      if (b === undefined) {
        baneOf.delete(n.index);
        return null;
      }
      baneOf.set(n.index, b);
      return { accuracy: 1 + b };
    },
    // The max hit grows by the bonus: an accurate hit is rolled again over 0..floor(max x (1 + bonus)).
    modifyIncoming(n, h, c) {
      const b = baneOf.get(n.index);
      if (b === undefined || h.source.kind !== 'player' || h.style === 'magic' || h.maxHit === undefined || h.accuracy !== 'hit') return h.damage;
      return c.world.rng.int(Math.floor(h.maxHit * (1 + b)));
    },
  };

  const bossController: NpcController = {
    ...demonbane,
    tick(n, c) {
      if (n.dead) {
        if (c.now >= (s.deaths.get(n.index) ?? Infinity) + KRIL_DESPAWN) c.despawnNpc(n);
        return;
      }
      const p = c.world.player;
      if (p.dead) return;
      // The Red-X stall: under him he holds still after an object click, else he steps off the player.
      if (under(n, p.tile)) {
        if (!s.redX) stepOffPlayer(n, c);
        return;
      }
      // Melee and magic alike only from melee range [W Strategies; REC]. Walking at the player he is in combat; a step
      // that brings him into reach of the player's tile swings on the same tick [REC 64 of 64].
      if (!c.world.inMeleeRange(footprint(n), playerArea(c.world))) {
        c.stepToward(n, p.tile);
        s.combatUntil = Math.max(s.combatUntil, c.now + COMBAT_TICKS);
        if (!c.world.inMeleeRange(footprint(n), playerArea(c.world))) return;
      }
      if (c.now < s.nextAttack) return;
      s.nextAttack = c.now + ATTACK_SPEED.kril;
      s.combatUntil = c.now + ATTACK_SPEED.kril + COMBAT_TICKS;
      const forced = s.forceSmash;
      s.forceSmash = false;
      const rng = c.world.rng;
      if (!forced && rng.int(MAGIC_ONE_IN - 1) === 0) {
        magic(n, c);
        return;
      }
      if (forced || (p.prayers.has('protect_from_melee') && rng.int(SMASH_ONE_IN - 1) === 0)) {
        smash(n, c);
        return;
      }
      c.playSeq(refOf(n), KRIL_SEQ.attack);
      c.sound(SOUND.krilMelee);
      // The prayed range of 0 keeps the accuracy roll under Protect from Melee: an accurate swing poisons either way.
      c.queueHit({
        source: refOf(n), target: PLAYER, style: 'melee', meleeType: 'slash', maxHit: MAX_HIT.melee,
        prayerTick: c.now, applyTick: c.now, accuracy: 'roll', blockedByPrayer: true, prayed: { minHit: 0, maxHit: 0 },
        capped: true, label: "K'ril melee",
        onRoll: (r) => {
          if (r.accuracy !== 'hit') return;
          c.poisonPlayer(POISON_START);
          s.poisons.push(c.now);
        },
      });
      s.attacks.push({ tick: c.now, land: c.now, who: 'kril', kind: 'melee' });
    },
    onHit(n, _damage, _before, c) {
      // Flinching: a hit while out of combat delays his next attack by half his speed.
      if (c.now > s.combatUntil) {
        s.nextAttack = Math.max(s.nextAttack, c.now + retaliationDelay(ATTACK_SPEED.kril));
        s.combatUntil = s.nextAttack + COMBAT_TICKS;
      }
      if (n.hp > 0) c.sound(SOUND.krilHurt);
      if (n.hp > 0 && s.attacks.at(-1)?.tick !== c.now) c.playSeq(refOf(n), KRIL_SEQ.defend);
    },
    onDeath(n, c) {
      s.deaths.set(n.index, c.now);
      c.playSeq(refOf(n), KRIL_SEQ.death);
      c.sound(SOUND.krilDeath);
    },
  };
  controllers.set(boss.index, bossController);

  function guardController(who: 'tstanon' | 'zakln' | 'balfrug'): NpcController {
    const melee = who === 'tstanon';
    return {
      ...demonbane,
      tick(n, c) {
        if (n.dead) {
          const died = s.deaths.get(n.index) ?? Infinity;
          if (c.now === died + GUARD_DEATH_DELAY) c.playSeq(refOf(n), melee ? GUARD_SEQ.tstanonDeath : GUARD_SEQ.death);
          if (c.now >= died + GUARD_DEATH_DELAY + GUARD_DESPAWN) c.despawnNpc(n);
          return;
        }
        const p = c.world.player;
        // Nothing on the tick it appears: Tstanon's first step and the others' first attack are the next tick [REC].
        if (p.dead || c.now < (actFrom.get(n.index) ?? 0)) return;
        const inRange = () => melee
          ? c.world.inMeleeRange(footprint(n), playerArea(c.world))
          : c.world.distance(footprint(n), playerArea(c.world)) <= GUARD_RANGE && c.world.collision.hasLineOfSight(footprint(n), playerArea(c.world));
        // A step that brings him in range attacks on the same tick [REC Tstanon 63 of 64].
        if (!inRange()) {
          if (!under(n, p.tile)) c.stepToward(n, p.tile);
          if (!inRange()) return;
        }
        if (c.now < (nextGuard.get(n.index) ?? 0)) return;
        nextGuard.set(n.index, c.now + ATTACK_SPEED.guard);
        c.playSeq(refOf(n), GUARD_SEQ[who]);
        if (melee) {
          c.sound(SOUND.tstanon);
          c.queueHit({
            source: refOf(n), target: PLAYER, style: 'melee', meleeType: 'crush', maxHit: MAX_HIT.tstanon,
            prayerTick: c.now, applyTick: c.now, accuracy: 'roll', blockedByPrayer: true, capped: true, label: 'Tstanon melee',
          });
          s.attacks.push({ tick: c.now, land: c.now, who, kind: 'melee' });
          return;
        }
        const fire = who === 'balfrug';
        const f = FLIGHT[who];
        const end = flightEnd(f, c.world.distance(footprint(n), playerArea(c.world)));
        c.spotAnim(refOf(n), fire ? SPOT.balfrugCast : SPOT.zaklnCast, CAST_HEIGHT[who]);
        if (fire) c.soundAt(n.tile, SOUND.cast, SOUND_RANGE, CAST_SOUND_DELAY);
        c.projectile({
          spotAnimId: fire ? SPOT.balfrugProj : SPOT.zaklnProj, source: refOf(n), sourceTile: n.tile, target: PLAYER,
          startCycle: f.start, endCycle: end, startHeight: f.startHeight, endHeight: f.endHeight, slope: f.slope, progress: f.progress,
        });
        // Balfrug's damage lands on the attack tick, before his fireball arrives [W Balfrug_Kreeyath]; his splash gfx
        // waits for the flight [REC].
        const at = fire ? c.now : c.now + landTicks(end);
        c.queueHit({
          source: refOf(n), target: PLAYER, style: fire ? 'magic' : 'ranged', maxHit: fire ? MAX_HIT.balfrug : MAX_HIT.zakln,
          prayerTick: at, applyTick: at, accuracy: 'roll', blockedByPrayer: true, capped: true, label: fire ? 'Balfrug magic' : "Zakl'n ranged",
          ...(fire ? { onRoll: splashOn(c, p.tile, end) } : {}),
        });
        s.attacks.push({ tick: c.now, land: at, who, kind: fire ? 'magic' : 'ranged' });
      },
      onHit(n, _damage, _before, c) {
        if (n.hp > 0) c.playSeq(refOf(n), GUARD_SEQ.defend);
      },
      onDeath(n, c) {
        s.deaths.set(n.index, c.now);
      },
    };
  }

  const guards: [number, string, number, Tile, number, NpcCombat, 'tstanon' | 'zakln' | 'balfrug'][] = [
    [NPC.tstanon, 'Tstanon Karlak', 145, SPAWN.tstanon, SIZE.tstanon, TSTANON_COMBAT, 'tstanon'],
    [NPC.zakln, "Zakl'n Gritch", 142, SPAWN.zakln, SIZE.zakln, ZAKLN_COMBAT, 'zakln'],
    [NPC.balfrug, 'Balfrug Kreeyath', 151, SPAWN.balfrug, SIZE.balfrug, BALFRUG_COMBAT, 'balfrug'],
  ];
  /** The bodyguards appear 5 ticks after K'ril and act from their first tick [REC 64 of 64]. */
  function spawnGuards(c: EncounterContext) {
    for (const [id, name, level, tile, size, combat, who] of guards) {
      const m = c.spawnNpc(guardSpawn(id, name, level, tile, size, combat));
      c.setTarget(m, PLAYER);
      s.minions.push(m);
      nextGuard.set(m.index, c.now + 1);
      actFrom.set(m.index, c.now + 1);
      controllers.set(m.index, guardController(who));
    }
  }

  return {
    state: s,
    controller: (n) => controllers.get(n.index),
    onPacket(packet) {
      s.redX = redXAfter(packet, s.redX);
      return false;
    },
    onTickStart(c) {
      if (o.bodyguards && s.minions.length === 0 && c.now >= t0 + GUARD_SPAWN_DELAY && !s.deaths.has(boss.index)) spawnGuards(c);
    },
    status(c) {
      if (c.world.player.dead) return 'lost';
      const d = s.deaths.get(boss.index);
      return d !== undefined && c.now >= d + KRIL_DESPAWN ? 'won' : 'running';
    },
    practice(id, c) {
      if (id === 'start') c.placePlayer(startTile);
      if (id === 'heal' && !boss.dead) c.setNpcHp(boss, boss.maxHp);
      if (id === 'smash') s.forceSmash = true;
    },
  };
}
