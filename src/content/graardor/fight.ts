// General Graardor and his three bodyguards in Bandos' Stronghold (docs/bosses/graardor.md).

import type { ActorRef, EncounterContext, EncounterInstance, EncounterOptions, HitRoll, NpcController, NpcState, Tile, World } from '../../shared';
import {
  ATTACK_SPEED, CAST_HEIGHT, COMBAT_TICKS, GRAARDOR_DESPAWN, GRAARDOR_SEQ, GRIMSPIKE_COMBAT, GRIMSPIKE_FLIGHT, IMPACT_HEIGHT, MAX_HIT, MINION_DESPAWN,
  MINION_RANGE, MINION_SEQ, NPC, RANGED_MIN_HIT, RANGED_ONE_IN, SHOCKWAVE, SHOUT_EVERY, SHOUTS, ROOM_LOCS, SOUND, SOUND_RANGE, SPOT, STARTS, STEELWILL_COMBAT,
  STEELWILL_FLIGHT, STEELWILL_TILE, STRONGSTACK_COMBAT, STRONGSTACK_TILE, flightEnd, graardorSpawn, landTicks, minionSpawn, retaliationDelay,
  type StartMode,
} from './data';
import { addRoomLocs, redXAfter, stepOffPlayer } from '../godwars';

const PLAYER: ActorRef = { kind: 'player', pid: 0 };
const refOf = (n: NpcState): ActorRef => ({ kind: 'npc', index: n.index });

/** Option ids (index.ts lists them). */
export const START_OPTION = 'start';
export const BODYGUARDS_OPTION = 'bodyguards';

export interface GraardorOptions { readonly start: StartMode; readonly bodyguards: boolean }

/** A missing value is the default, so tests start plain. */
export function readOptions(o: EncounterOptions): GraardorOptions {
  const start = o[START_OPTION];
  return {
    start: start === 'Altar-Door' || start === '6:0' ? start : 'Standard',
    bodyguards: o[BODYGUARDS_OPTION] !== false,
  };
}

/** One attack for the tests. */
export interface AttackLog { readonly tick: number; readonly who: 'graardor' | 'strongstack' | 'steelwill' | 'grimspike'; readonly kind: 'melee' | 'ranged' | 'magic' }

export interface GraardorState {
  boss: NpcState | null;
  minions: NpcState[];
  /** Tick each npc index died. */
  deaths: Map<number, number>;
  attacks: AttackLog[];
  /** Tick Graardor next attacks, and the end of his 8-tick combat timer. */
  nextAttack: number;
  combatUntil: number;
  /** The player's last click was on an object, npc or item: he does not step off them (godwars.ts). */
  redX: boolean;
}

export interface GraardorInstance extends EncounterInstance { readonly state: GraardorState }

const footprint = (n: NpcState) => ({ ...n.tile, size: n.spawn.size });
const playerArea = (w: World) => ({ ...w.player.tile, size: 1 });

/** Player tile inside the npc's footprint: he cannot attack from under him (Red-X, Dancing). */
function under(n: NpcState, p: Tile): boolean {
  const s = n.spawn.size;
  return p.x >= n.tile.x && p.x < n.tile.x + s && p.y >= n.tile.y && p.y < n.tile.y + s;
}

export function createFight(ctx: EncounterContext): GraardorInstance {
  const o = readOptions(ctx.options);
  const start = STARTS[o.start];
  ctx.placePlayer(start.player);
  addRoomLocs(ctx, ROOM_LOCS);
  const s: GraardorState = { boss: null, minions: [], deaths: new Map(), attacks: [], nextAttack: ctx.now, combatUntil: -1, redX: false };

  const spawnTick = ctx.now;
  const boss = ctx.spawnNpc(graardorSpawn(start.graardor, start.facing));
  s.boss = boss;
  ctx.setTarget(boss, PLAYER);
  const guards: [number, string, number, Tile, number, typeof STRONGSTACK_COMBAT][] = [
    [NPC.strongstack, 'Sergeant Strongstack', 141, STRONGSTACK_TILE, 1024, STRONGSTACK_COMBAT],
    [NPC.steelwill, 'Sergeant Steelwill', 142, STEELWILL_TILE, 1024, STEELWILL_COMBAT],
    [NPC.grimspike, 'Sergeant Grimspike', 142, start.grimspike, 0, GRIMSPIKE_COMBAT],
  ];
  if (o.bodyguards) {
    for (const [id, name, level, tile, facing, combat] of guards) {
      const m = ctx.spawnNpc(minionSpawn(id, name, level, tile, facing, combat));
      ctx.setTarget(m, PLAYER);
      s.minions.push(m);
    }
  }
  const nextMinion = new Map<number, number>(s.minions.map((m) => [m.index, ctx.now]));

  /** Chebyshev edge distance from a bodyguard to the player. */
  const dist = (c: EncounterContext, n: NpcState) => c.world.distance(footprint(n), playerArea(c.world));

  const bossController: NpcController = {
    tick(n, c) {
      if (n.dead) {
        if (c.now >= (s.deaths.get(n.index) ?? Infinity) + GRAARDOR_DESPAWN) c.despawnNpc(n);
        return;
      }
      const since = c.now - spawnTick;
      if (since > 0 && since % SHOUT_EVERY === 0) c.say(n, SHOUTS[c.world.rng.int(SHOUTS.length - 1)]!);
      const p = c.world.player;
      if (p.dead) return;
      // The Red-X stall: under him he holds still after an object click, else he steps off the player.
      if (under(n, p.tile)) {
        if (!s.redX) stepOffPlayer(n, c);
        return;
      }
      if (!c.world.inMeleeRange(footprint(n), playerArea(c.world))) {
        c.stepToward(n, p.tile);
        return;
      }
      if (c.now < s.nextAttack) return;
      const ranged = c.world.rng.int(RANGED_ONE_IN - 1) === 0;
      c.playSeq(refOf(n), ranged ? GRAARDOR_SEQ.ranged : GRAARDOR_SEQ.melee);
      if (ranged) {
        // A ranged hit rolls 15..35 once it lands; the shockwave only fires from melee range (data.ts SHOCKWAVE).
        c.spotAnim(refOf(n), SPOT.slam, CAST_HEIGHT.graardor);
        const end = SHOCKWAVE.end;
        c.projectile({
          spotAnimId: SPOT.shockwave, source: refOf(n), sourceTile: n.tile, target: PLAYER, startCycle: SHOCKWAVE.start, endCycle: end,
          startHeight: SHOCKWAVE.startHeight, endHeight: SHOCKWAVE.endHeight, slope: SHOCKWAVE.slope, progress: SHOCKWAVE.progress,
        });
        const aimed = c.world.player.tile;
        // The game sends the hit / miss gfx with the slam, so the roll is made then; the prayer read with it is UNVERIFIED.
        c.queueHit({
          source: refOf(n), target: PLAYER, style: 'ranged', minHit: RANGED_MIN_HIT, maxHit: MAX_HIT.ranged,
          prayerTick: c.now, applyTick: c.now + landTicks(end), accuracy: 'roll', blockedByPrayer: true, capped: true, label: 'Graardor ranged',
          onRoll: (r: HitRoll) => impact(c, r, SPOT.shockwaveHit, null, aimed, end),
        });
      } else {
        c.sound(SOUND.graardorMelee);
        c.queueHit({
          source: refOf(n), target: PLAYER, style: 'melee', meleeType: 'crush', maxHit: MAX_HIT.melee,
          prayerTick: c.now, applyTick: c.now, accuracy: 'roll', blockedByPrayer: true, capped: true, label: 'Graardor melee',
        });
      }
      s.attacks.push({ tick: c.now, who: 'graardor', kind: ranged ? 'ranged' : 'melee' });
      s.nextAttack = c.now + ATTACK_SPEED.graardor;
      s.combatUntil = c.now + ATTACK_SPEED.graardor + COMBAT_TICKS;
    },
    onHit(n, _damage, _before, c, source) {
      if (source.kind === 'player') c.sound(SOUND.graardorHurt);
      // Flinching: a hit while out of combat delays his first retaliation by half his attack speed.
      if (c.now > s.combatUntil) {
        s.nextAttack = Math.max(s.nextAttack, c.now + retaliationDelay(ATTACK_SPEED.graardor));
        s.combatUntil = s.nextAttack + COMBAT_TICKS;
      }
      if (n.hp > 0 && s.attacks.at(-1)?.tick !== c.now) c.playSeq(refOf(n), GRAARDOR_SEQ.defend);
    },
    onDeath(n, c) {
      s.deaths.set(n.index, c.now);
      c.playSeq(refOf(n), GRAARDOR_SEQ.death);
      c.sound(SOUND.graardorDeath);
    },
  };

  /** Hit / miss gfx on the player at the flight's end, and its sound at the aimed tile (data.ts SPOT, SOUND). */
  function impact(c: EncounterContext, r: HitRoll, hitSpot: number, hitSound: number | null, aimed: Tile, end: number) {
    const hit = r.accuracy === 'hit';
    c.spotAnim(PLAYER, hit ? hitSpot : SPOT.splash, IMPACT_HEIGHT, end);
    const sound = hit ? hitSound : SOUND.splash;
    if (sound !== null) c.soundAt(aimed, sound, SOUND_RANGE, end);
  }

  function minionController(who: 'strongstack' | 'steelwill' | 'grimspike'): NpcController {
    const melee = who === 'strongstack';
    return {
      tick(n, c) {
        if (n.dead) {
          if (c.now >= (s.deaths.get(n.index) ?? Infinity) + MINION_DESPAWN) c.despawnNpc(n);
          return;
        }
        const p = c.world.player;
        if (p.dead) return;
        const me = footprint(n);
        const d = dist(c, n);
        const inRange = melee ? c.world.inMeleeRange(me, playerArea(c.world)) : d <= MINION_RANGE && c.world.collision.hasLineOfSight(me, playerArea(c.world));
        if (!inRange) {
          if (!under(n, p.tile)) c.stepToward(n, p.tile);
          return;
        }
        if (c.now < (nextMinion.get(n.index) ?? 0)) return;
        nextMinion.set(n.index, c.now + ATTACK_SPEED.minion);
        c.playSeq(refOf(n), MINION_SEQ[who]);
        if (melee) {
          c.sound(SOUND.strongstack);
          c.queueHit({
            source: refOf(n), target: PLAYER, style: 'melee', meleeType: 'crush', maxHit: MAX_HIT.strongstack,
            prayerTick: c.now, applyTick: c.now, accuracy: 'roll', blockedByPrayer: true, capped: true, label: 'Strongstack melee',
          });
          s.attacks.push({ tick: c.now, who, kind: 'melee' });
          return;
        }
        const magic = who === 'steelwill';
        const f = magic ? STEELWILL_FLIGHT : GRIMSPIKE_FLIGHT;
        c.spotAnim(refOf(n), magic ? SPOT.steelwillCast : SPOT.grimspikeCast, CAST_HEIGHT[who]);
        c.soundAt(n.tile, magic ? SOUND.steelwillCast : SOUND.grimspikeThrow, SOUND_RANGE);
        const end = flightEnd(f, d);
        c.projectile({
          spotAnimId: magic ? SPOT.steelwillBolt : SPOT.grimspikeAxe, source: refOf(n), sourceTile: n.tile, target: PLAYER,
          startCycle: f.start, endCycle: end, startHeight: f.startHeight, endHeight: f.endHeight, slope: f.slope, progress: f.progress,
        });
        const at = c.now + landTicks(end);
        const aimed = c.world.player.tile;
        // Steelwill's hit / miss gfx go out with the cast, so his roll is made then (prayer read with it UNVERIFIED);
        // Grimspike sends none and rolls on landing.
        c.queueHit({
          source: refOf(n), target: PLAYER, style: magic ? 'magic' : 'ranged', maxHit: magic ? MAX_HIT.steelwill : MAX_HIT.grimspike,
          prayerTick: magic ? c.now : at, applyTick: at, accuracy: 'roll', blockedByPrayer: true, capped: true, label: magic ? 'Steelwill magic' : 'Grimspike ranged',
          ...(magic ? { onRoll: (r: HitRoll) => impact(c, r, SPOT.boltHit, SOUND.boltHit, aimed, end) } : {}),
        });
        s.attacks.push({ tick: c.now, who, kind: magic ? 'magic' : 'ranged' });
      },
      onHit(n, _damage, _before, c, source) {
        if (source.kind === 'player') c.sound(SOUND.minionHurt);
        if (n.hp > 0) c.playSeq(refOf(n), MINION_SEQ.defend);
      },
      onDeath(n, c) {
        s.deaths.set(n.index, c.now);
        c.playSeq(refOf(n), MINION_SEQ.death);
        c.sound(SOUND.minionDeath);
      },
    };
  }
  const controllers = new Map<number, NpcController>([[boss.index, bossController]]);
  for (const m of s.minions) {
    const who = m.spawn.npcId === NPC.strongstack ? 'strongstack' : m.spawn.npcId === NPC.steelwill ? 'steelwill' : 'grimspike';
    controllers.set(m.index, minionController(who));
  }

  return {
    state: s,
    controller: (n) => controllers.get(n.index),
    onPacket(packet) {
      s.redX = redXAfter(packet, s.redX);
      return false;
    },
    status(c) {
      if (c.world.player.dead) return 'lost';
      const d = s.deaths.get(boss.index);
      return d !== undefined && c.now >= d + GRAARDOR_DESPAWN ? 'won' : 'running';
    },
    practice(id, c) {
      if (id === 'start') c.placePlayer(start.player);
      if (id === 'heal' && !boss.dead) c.setNpcHp(boss, boss.maxHp);
    },
  };
}
