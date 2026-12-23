// Commander Zilyana and her three bodyguards in Saradomin's Encampment (docs/bosses/zilyana.md).

import type { ActorRef, EncounterContext, EncounterInstance, EncounterOptions, NpcController, NpcState, Tile, World } from '../../shared';
import {
  ATTACK_SPEED, BREE_FLIGHT, CAST_HEIGHT, COMBAT_TICKS, DESPAWN, GROWLER_FLIGHT, GUARD_INFO, GUARD_RANGE, GUARDS, MAGIC_DELAY, MAGIC_HIT_RANGE,
  MAGIC_IMPACT_CYCLES, MAGIC_MIN_HIT, MAGIC_ONE_IN, MAX_HIT, ROOM_LOCS, SOUND, SOUND_RANGE, SPLASH_HEIGHT, SPLASH_RANGE, SPOT, STARTS, STRIKE_DELAY_CYCLES,
  ZILYANA_SEQ, flightEnd, flightTicks, guardSpawn, retaliationDelay, zilyanaSpawn, type Guard, type StartMode,
} from './data';
import { addRoomLocs } from '../godwars';

const PLAYER: ActorRef = { kind: 'player', pid: 0 };
const refOf = (n: NpcState): ActorRef => ({ kind: 'npc', index: n.index });

/** Option ids (index.ts lists them). */
export const START_OPTION = 'start';
export const BODYGUARDS_OPTION = 'bodyguards';

export interface ZilyanaOptions { readonly start: StartMode; readonly bodyguards: boolean }

/** A missing value is the default, so tests start plain. */
export function readOptions(o: EncounterOptions): ZilyanaOptions {
  return { start: o[START_OPTION] === 'North-east' ? 'North-east' : 'Door', bodyguards: o[BODYGUARDS_OPTION] !== false };
}

export type Who = 'zilyana' | Guard;
/** One attack: the tick it was made and the tick it lands. */
export interface AttackLog { readonly tick: number; readonly land: number; readonly who: Who; readonly kind: 'melee' | 'ranged' | 'magic' }

export interface ZilyanaState {
  boss: NpcState | null;
  minions: NpcState[];
  /** Tick each npc index died. */
  deaths: Map<number, number>;
  attacks: AttackLog[];
  /** Tick Zilyana next attacks, and the end of her combat timer. */
  nextAttack: number;
  combatUntil: number;
  /** Practice: her next attack is the magic one. */
  forceMagic: boolean;
}

export interface ZilyanaInstance extends EncounterInstance { readonly state: ZilyanaState }

const footprint = (n: NpcState) => ({ ...n.tile, size: n.spawn.size });
const playerArea = (w: World) => ({ ...w.player.tile, size: 1 });

/** Player tile inside the npc's footprint: no attack from under it. */
function under(n: NpcState, p: Tile): boolean {
  const s = n.spawn.size;
  return p.x >= n.tile.x && p.x < n.tile.x + s && p.y >= n.tile.y && p.y < n.tile.y + s;
}

export function createFight(ctx: EncounterContext): ZilyanaInstance {
  const o = readOptions(ctx.options);
  const startTile = STARTS[o.start];
  ctx.placePlayer(startTile);
  addRoomLocs(ctx, ROOM_LOCS);
  const s: ZilyanaState = { boss: null, minions: [], deaths: new Map(), attacks: [], nextAttack: ctx.now, combatUntil: -1, forceMagic: false };

  const boss = ctx.spawnNpc(zilyanaSpawn());
  s.boss = boss;
  ctx.setTarget(boss, PLAYER);
  const who = new Map<number, Guard>();
  if (o.bodyguards) {
    for (const g of GUARDS) {
      const m = ctx.spawnNpc(guardSpawn(g));
      ctx.setTarget(m, PLAYER);
      s.minions.push(m);
      who.set(m.index, g);
    }
  }
  const nextGuard = new Map<number, number>(s.minions.map((m) => [m.index, ctx.now]));

  const bossController: NpcController = {
    tick(n, c) {
      if (n.dead) {
        if (c.now >= (s.deaths.get(n.index) ?? Infinity) + DESPAWN.zilyana) c.despawnNpc(n);
        return;
      }
      const p = c.world.player;
      if (p.dead || under(n, p.tile)) return;
      // Both her attacks are made from melee range only [W].
      if (!c.world.inMeleeRange(footprint(n), playerArea(c.world))) {
        c.stepToward(n, p.tile);
        return;
      }
      if (c.now < s.nextAttack) return;
      const magic = c.world.rng.int(MAGIC_ONE_IN - 1) === 0 || s.forceMagic;
      s.forceMagic = false;
      if (magic) {
        c.playSeq(refOf(n), ZILYANA_SEQ.magic);
        c.soundAt(n.tile, SOUND.magic, SOUND_RANGE);
        const at = c.now + MAGIC_DELAY;
        const aimed = p.tile;
        // Rolled and prayed on the cast tick: a prayed or missed cast splashes, with no splat.
        c.queueHit({
          source: refOf(n), target: PLAYER, style: 'magic', minHit: MAGIC_MIN_HIT, maxHit: MAX_HIT.magic,
          prayerTick: c.now, applyTick: at, accuracy: 'roll', blockedByPrayer: true, capped: true, label: 'Zilyana magic',
          onRoll: (r) => {
            if (r.accuracy === 'hit') {
              c.spotAnim(PLAYER, SPOT.zilyanaHit, 0, STRIKE_DELAY_CYCLES);
              c.soundAt(aimed, SOUND.magicHit, MAGIC_HIT_RANGE, MAGIC_IMPACT_CYCLES);
              return;
            }
            c.spotAnim(PLAYER, SPOT.zilyanaStrike, 0, STRIKE_DELAY_CYCLES);
            c.mapAnim(aimed, SPOT.splash, SPLASH_HEIGHT, MAGIC_IMPACT_CYCLES);
            c.soundAt(aimed, SOUND.splash, SPLASH_RANGE, MAGIC_IMPACT_CYCLES);
          },
        });
        s.attacks.push({ tick: c.now, land: at, who: 'zilyana', kind: 'magic' });
      } else {
        c.playSeq(refOf(n), ZILYANA_SEQ.melee);
        c.sound(SOUND.melee);
        c.queueHit({
          source: refOf(n), target: PLAYER, style: 'melee', meleeType: 'crush', maxHit: MAX_HIT.melee,
          prayerTick: c.now, applyTick: c.now, accuracy: 'roll', blockedByPrayer: true, capped: true, label: 'Zilyana melee',
        });
        s.attacks.push({ tick: c.now, land: c.now, who: 'zilyana', kind: 'melee' });
      }
      s.nextAttack = c.now + ATTACK_SPEED.zilyana;
      s.combatUntil = c.now + ATTACK_SPEED.zilyana + COMBAT_TICKS;
    },
    onHit(n, _damage, _before, c) {
      // Flinching: a hit while out of combat delays her next attack by half her speed.
      if (c.now > s.combatUntil) {
        s.nextAttack = Math.max(s.nextAttack, c.now + retaliationDelay(ATTACK_SPEED.zilyana));
        s.combatUntil = s.nextAttack + COMBAT_TICKS;
      }
      c.sound(SOUND.hurt);
      if (n.hp > 0 && s.attacks.at(-1)?.tick !== c.now) c.playSeq(refOf(n), ZILYANA_SEQ.defend);
    },
    onDeath(n, c) {
      s.deaths.set(n.index, c.now);
      c.playSeq(refOf(n), ZILYANA_SEQ.death);
      c.sound(SOUND.death);
    },
  };

  function guardController(g: Guard): NpcController {
    const seq = GUARD_INFO[g].seq;
    const melee = g === 'starlight';
    return {
      tick(n, c) {
        if (n.dead) {
          if (c.now >= (s.deaths.get(n.index) ?? Infinity) + DESPAWN[g]) c.despawnNpc(n);
          return;
        }
        const p = c.world.player;
        if (p.dead) return;
        const me = footprint(n);
        const d = c.world.distance(me, playerArea(c.world));
        const inRange = melee
          ? c.world.inMeleeRange(me, playerArea(c.world))
          : d <= GUARD_RANGE && c.world.collision.hasLineOfSight(me, playerArea(c.world));
        if (!inRange) {
          if (!under(n, p.tile)) c.stepToward(n, p.tile);
          return;
        }
        if (c.now < (nextGuard.get(n.index) ?? 0)) return;
        nextGuard.set(n.index, c.now + ATTACK_SPEED.guard);
        c.playSeq(refOf(n), seq.attack);
        if (melee) {
          c.sound(SOUND.starlight);
          c.queueHit({
            source: refOf(n), target: PLAYER, style: 'melee', meleeType: 'crush', maxHit: MAX_HIT.starlight,
            prayerTick: c.now, applyTick: c.now, accuracy: 'roll', blockedByPrayer: true, capped: true, label: 'Starlight melee',
          });
          s.attacks.push({ tick: c.now, land: c.now, who: g, kind: 'melee' });
          return;
        }
        const magic = g === 'growler';
        const f = magic ? GROWLER_FLIGHT : BREE_FLIGHT;
        const end = flightEnd(f, d);
        c.spotAnim(refOf(n), magic ? SPOT.growlerCast : SPOT.breeLaunch, magic ? CAST_HEIGHT.growler : CAST_HEIGHT.bree);
        c.soundAt(n.tile, magic ? SOUND.growler : SOUND.bree, SOUND_RANGE);
        c.projectile({
          spotAnimId: magic ? SPOT.growlerBolt : SPOT.breeArrow, source: refOf(n), sourceTile: n.tile, target: PLAYER,
          startCycle: f.start, endCycle: end, startHeight: f.startHeight, endHeight: f.endHeight, slope: f.slope, progress: f.progress,
        });
        const at = c.now + flightTicks(f, d);
        const aimed = p.tile;
        // Rolled and prayed on the attack tick: the splash (or the player's block seq) is sent then, timed to the end cycle.
        c.queueHit({
          source: refOf(n), target: PLAYER, style: magic ? 'magic' : 'ranged', maxHit: magic ? MAX_HIT.growler : MAX_HIT.bree,
          prayerTick: c.now, applyTick: at, accuracy: 'roll', blockedByPrayer: true, capped: true, label: magic ? 'Growler magic' : 'Bree ranged',
          onRoll: magic ? (r) => {
            if (r.accuracy === 'hit') {
              c.spotAnim(PLAYER, SPOT.growlerImpact, 0, end);
              return;
            }
            c.spotAnim(PLAYER, SPOT.splash, SPLASH_HEIGHT, end);
            c.soundAt(aimed, SOUND.splash, SOUND_RANGE, end);
          } : undefined,
        });
        s.attacks.push({ tick: c.now, land: at, who: g, kind: magic ? 'magic' : 'ranged' });
      },
      onHit(n, _damage, _before, c) {
        if (n.hp > 0) c.playSeq(refOf(n), seq.defend);
      },
      onDeath(n, c) {
        s.deaths.set(n.index, c.now);
        c.playSeq(refOf(n), seq.death);
      },
    };
  }
  const controllers = new Map<number, NpcController>([[boss.index, bossController]]);
  for (const m of s.minions) controllers.set(m.index, guardController(who.get(m.index)!));

  return {
    state: s,
    controller: (n) => controllers.get(n.index),
    status(c) {
      if (c.world.player.dead) return 'lost';
      const d = s.deaths.get(boss.index);
      return d !== undefined && c.now >= d + DESPAWN.zilyana ? 'won' : 'running';
    },
    practice(id, c) {
      if (id === 'start') c.placePlayer(startTile);
      if (id === 'heal' && !boss.dead) c.setNpcHp(boss, boss.maxHp);
      if (id === 'magic') s.forceMagic = true;
    },
  };
}
