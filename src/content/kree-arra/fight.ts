// Kree'arra and her three bodyguards in the Armadyl general's chamber (docs/bosses/kree-arra.md).

import type { ActorRef, EncounterContext, EncounterInstance, EncounterOptions, HitRoll, NpcController, NpcState, Tile, World } from '../../shared';
import {
  ATTACK_SOUND_DELAY, ATTACK_SPEED, FIRST_ATTACK, GEERIN_COMBAT, GEERIN_FLIGHT, GUARD_DESPAWN, GUARD_RANGE, GUARD_SEQ, GUARD_SPAWN_DELAY,
  KILISA_COMBAT, KNOCKBACK_CHANCE, KREE_DESPAWN, KREE_FLIGHT, KREE_SEQ, MAGIC_CHANCE, MAX_HIT, NPC, PLAYER_GFX_HEIGHT, SKREE_COMBAT,
  SKREE_FLIGHT, ROOM_LOCS, SOUND, SOUND_RANGE, SPAWN, SPOT, STARTS, flightEnd, guardSpawn, kreeFlightEnd, kreeSpawn, landTicks, type StartMode,
} from './data';
import { addRoomLocs } from '../godwars';

const PLAYER: ActorRef = { kind: 'player', pid: 0 };
const refOf = (n: NpcState): ActorRef => ({ kind: 'npc', index: n.index });

/** Option ids (index.ts lists them). */
export const START_OPTION = 'start';
export const BODYGUARDS_OPTION = 'bodyguards';
export const KNOCKBACK_OPTION = 'knockback';

export interface KreeOptions { readonly start: StartMode; readonly bodyguards: boolean; readonly knockback: boolean }

/** A missing value is the default, so tests start plain. */
export function readOptions(o: EncounterOptions): KreeOptions {
  return {
    start: o[START_OPTION] === 'South-west corner' ? 'South-west corner' : 'Door',
    bodyguards: o[BODYGUARDS_OPTION] !== false,
    knockback: o[KNOCKBACK_OPTION] !== false,
  };
}

export type Who = 'kree' | 'kilisa' | 'skree' | 'geerin';
/** One attack: the tick it was made, and the tick it lands. */
export interface AttackLog { readonly tick: number; readonly land: number; readonly who: Who; readonly kind: 'melee' | 'ranged' | 'magic' }
/** A knockback: `to` is null when the player was walled in (a corner). */
export interface KnockLog { readonly tick: number; readonly from: Tile; readonly to: Tile | null }

export interface KreeState {
  boss: NpcState | null;
  minions: NpcState[];
  /** Tick each npc index died. */
  deaths: Map<number, number>;
  attacks: AttackLog[];
  knockbacks: KnockLog[];
  /** Tick Kree'arra next attacks. */
  nextAttack: number;
  /** Practice: the next tornado knocks the player back whatever the roll. */
  forceKnock: boolean;
}

export interface KreeInstance extends EncounterInstance { readonly state: KreeState }

const footprint = (n: NpcState) => ({ ...n.tile, size: n.spawn.size });
const playerArea = (w: World) => ({ ...w.player.tile, size: 1 });

/** Player tile inside the npc's footprint. */
function under(n: NpcState, p: Tile): boolean {
  const s = n.spawn.size;
  return p.x >= n.tile.x && p.x < n.tile.x + s && p.y >= n.tile.y && p.y < n.tile.y + s;
}

/** The knockback tile: one step away from her centre, diagonal first, then x, then y; null when walled in (a corner). */
export function knockTile(w: World, kree: NpcState): Tile | null {
  const p = w.player.tile;
  const half = (kree.spawn.size - 1) / 2;
  const dx = Math.sign(p.x - (kree.tile.x + half));
  const dy = Math.sign(p.y - (kree.tile.y + half));
  const area = { ...p, size: 1 };
  const tries: [number, number][] = [];
  if (dx !== 0 && dy !== 0) tries.push([dx, dy]);
  if (dx !== 0) tries.push([dx, 0]);
  if (dy !== 0) tries.push([0, dy]);
  for (const [x, y] of tries) if (w.collision.canStep(area, x, y)) return { x: p.x + x, y: p.y + y, plane: p.plane };
  return null;
}

export function createFight(ctx: EncounterContext): KreeInstance {
  const o = readOptions(ctx.options);
  const startTile = STARTS[o.start];
  const t0 = ctx.now;
  ctx.placePlayer(startTile);
  addRoomLocs(ctx, ROOM_LOCS);
  const s: KreeState = {
    boss: null, minions: [], deaths: new Map(), attacks: [], knockbacks: [], nextAttack: t0 + FIRST_ATTACK.kree, forceKnock: false,
  };

  const boss = ctx.spawnNpc(kreeSpawn());
  s.boss = boss;
  ctx.setTarget(boss, PLAYER);
  const nextGuard = new Map<number, number>();
  const controllers = new Map<number, NpcController>();

  /**
   * Knockback roll on the attack tick: the stunned gfx at once, the push (and its sound on the new tile) in the player
   * phase, after the other npcs have aimed at the old tile (a queueHitIf that always cancels). True = knocked.
   */
  function knockback(c: EncounterContext): boolean {
    const forced = s.forceKnock;
    s.forceKnock = false;
    if (!o.knockback && !forced) return false;
    const roll = c.world.rng.next();
    if (!forced && roll >= KNOCKBACK_CHANCE) return false;
    c.spotAnim(PLAYER, SPOT.stunned, PLAYER_GFX_HEIGHT, 0);
    const tick = c.now;
    c.queueHitIf({
      source: refOf(boss), target: PLAYER, style: 'ranged', maxHit: 0, prayerTick: tick, applyTick: tick, accuracy: 'always',
      blockedByPrayer: false, capped: true, label: "Kree'arra knockback",
    }, () => {
      const w = c.world;
      if (w.player.dead) return true;
      const from = w.player.tile;
      const to = knockTile(w, boss);
      s.knockbacks.push({ tick, from, to });
      if (to) c.placePlayer(to);
      c.soundAt(w.player.tile, SOUND.knock, SOUND_RANGE, 0);
      return true;
    });
    return true;
  }

  function tornado(n: NpcState, c: EncounterContext) {
    const magic = c.world.rng.next() < MAGIC_CHANCE;
    const end = kreeFlightEnd(c.world.distance(footprint(n), playerArea(c.world)));
    const at = c.now + landTicks(end);
    const aimed = c.world.player.tile;
    c.playSeq(refOf(n), KREE_SEQ.attack);
    c.soundAt(n.tile, SOUND.attack, SOUND_RANGE, ATTACK_SOUND_DELAY);
    c.projectile({
      spotAnimId: magic ? SPOT.magic : SPOT.ranged, source: refOf(n), sourceTile: n.tile, target: PLAYER, startCycle: KREE_FLIGHT.start,
      endCycle: end, startHeight: KREE_FLIGHT.startHeight, endHeight: KREE_FLIGHT.endHeight, slope: KREE_FLIGHT.slope, progress: KREE_FLIGHT.progress,
    });
    const knocked = knockback(c);
    // Magic is "ranged magic" [W Strategies]: Protect from Magic blocks it, its accuracy rolls on ranged. Rolled on the
    // attack tick even when prayed (the game sends the hit / miss gfx then), so a prayer zeroes it instead of skipping the roll.
    // The outcome sound (3873 at her tile on a hit, 227 at the aimed tile on a miss) comes on knockback ticks too; only
    // the gfx gives way to the stunned one.
    c.queueHit({
      source: refOf(n), target: PLAYER, style: magic ? 'magic' : 'ranged', maxHit: magic ? MAX_HIT.magic : MAX_HIT.ranged,
      ...(magic ? { accuracyStyles: ['ranged'] as const } : {}), prayed: { minHit: 0, maxHit: 0 },
      prayerTick: c.now, applyTick: at, accuracy: 'roll', blockedByPrayer: true, capped: true, label: magic ? "Kree'arra magic" : "Kree'arra ranged",
      onRoll: (r) => {
        const hit = r.accuracy === 'hit';
        if (hit) c.soundAt(n.tile, SOUND.land, SOUND_RANGE, end);
        else c.soundAt(aimed, SOUND.splash, SOUND_RANGE, end);
        if (!knocked) c.spotAnim(PLAYER, hit ? SPOT.hit : SPOT.splash, PLAYER_GFX_HEIGHT, end);
      },
    });
    s.attacks.push({ tick: c.now, land: at, who: 'kree', kind: magic ? 'magic' : 'ranged' });
  }

  function claw(n: NpcState, c: EncounterContext) {
    c.playSeq(refOf(n), KREE_SEQ.claw);
    // "Magical melee" [W infobox]: Protect from Melee blocks it, the roll is on magic (UNVERIFIED, unrecorded).
    c.queueHit({
      source: refOf(n), target: PLAYER, style: 'melee', meleeType: 'slash', accuracyStyles: ['magic'], maxHit: MAX_HIT.melee,
      prayerTick: c.now, applyTick: c.now, accuracy: 'roll', blockedByPrayer: true, capped: true, label: "Kree'arra melee",
    });
    s.attacks.push({ tick: c.now, land: c.now, who: 'kree', kind: 'melee' });
  }

  const bossController: NpcController = {
    tick(n, c) {
      if (n.dead) {
        if (c.now >= (s.deaths.get(n.index) ?? Infinity) + KREE_DESPAWN) c.despawnNpc(n);
        return;
      }
      const p = c.world.player;
      if (p.dead || under(n, p.tile)) return;
      // The first attack is a tornado whatever the player does [OFF t356, t1076]; after it, not her target she flies to
      // the player (every recorded walk) to claw [W Kree'arra, Strategies]; targeted, she stays and throws tornadoes.
      const first = !s.attacks.some((a) => a.who === 'kree');
      const targeted = first || p.interaction?.npcIndex === n.index;
      let melee = c.world.inMeleeRange(footprint(n), playerArea(c.world));
      if (!targeted && !melee) {
        c.stepToward(n, p.tile);
        melee = c.world.inMeleeRange(footprint(n), playerArea(c.world));
        if (!melee) return;
      }
      if (c.now < s.nextAttack) return;
      s.nextAttack = c.now + ATTACK_SPEED.kree;
      if (targeted) tornado(n, c);
      else claw(n, c);
    },
    onHit(n, _damage, _before, c) {
      if (n.hp > 0 && s.attacks.at(-1)?.tick !== c.now) c.playSeq(refOf(n), KREE_SEQ.defend);
    },
    onDeath(n, c) {
      s.deaths.set(n.index, c.now);
      c.playSeq(refOf(n), KREE_SEQ.death);
      c.sound(SOUND.kreeDeath);
    },
  };
  controllers.set(boss.index, bossController);

  function guardController(who: 'kilisa' | 'skree' | 'geerin'): NpcController {
    const melee = who === 'kilisa';
    return {
      tick(n, c) {
        if (n.dead) {
          if (c.now >= (s.deaths.get(n.index) ?? Infinity) + GUARD_DESPAWN) c.despawnNpc(n);
          return;
        }
        const p = c.world.player;
        if (p.dead || c.now < t0 + FIRST_ATTACK.guard) return;
        const inRange = () => melee
          ? c.world.inMeleeRange(footprint(n), playerArea(c.world))
          : c.world.distance(footprint(n), playerArea(c.world)) <= GUARD_RANGE && c.world.collision.hasLineOfSight(footprint(n), playerArea(c.world));
        // A step that brings it in range attacks on the same tick [OFF t1086 Kilisa, t1087 Skree; GM t1009 Geerin].
        if (!inRange()) {
          if (!under(n, p.tile)) c.stepToward(n, p.tile);
          if (!inRange()) return;
        }
        if (c.now < (nextGuard.get(n.index) ?? 0)) return;
        nextGuard.set(n.index, c.now + ATTACK_SPEED.guard);
        c.playSeq(refOf(n), GUARD_SEQ[who]);
        if (melee) {
          c.queueHit({
            source: refOf(n), target: PLAYER, style: 'melee', meleeType: 'slash', maxHit: MAX_HIT.kilisa,
            prayerTick: c.now, applyTick: c.now, accuracy: 'roll', blockedByPrayer: true, capped: true, label: 'Kilisa melee',
          });
          s.attacks.push({ tick: c.now, land: c.now, who, kind: 'melee' });
          return;
        }
        const magic = who === 'skree';
        const f = magic ? SKREE_FLIGHT : GEERIN_FLIGHT;
        // Skree's flight counts from his 2x2 edge (OFF 249 of 249; from the SW tile 246), Geerin's from the SW tile [OFF, GM].
        const d = magic ? c.world.distance(footprint(n), playerArea(c.world)) : Math.max(Math.abs(p.tile.x - n.tile.x), Math.abs(p.tile.y - n.tile.y));
        const end = flightEnd(f, d);
        const aimed = p.tile;
        if (magic) c.spotAnim(refOf(n), SPOT.skreeCast, 0);
        c.soundAt(n.tile, magic ? SOUND.skree : SOUND.geerin, SOUND_RANGE);
        c.projectile({
          spotAnimId: magic ? SPOT.skreeBolt : SPOT.geerinSpear, source: refOf(n), sourceTile: n.tile, target: PLAYER,
          startCycle: f.start, endCycle: end, startHeight: f.startHeight, endHeight: f.endHeight, slope: f.slope, progress: f.progress,
        });
        // Skree's hit and prayer read are on the cast tick, Geerin's on floor(end / 30) (data.ts).
        const at = magic ? c.now : c.now + landTicks(end);
        c.queueHit({
          source: refOf(n), target: PLAYER, style: magic ? 'magic' : 'ranged', maxHit: magic ? MAX_HIT.skree : MAX_HIT.geerin,
          prayerTick: at, applyTick: at, accuracy: 'roll', blockedByPrayer: true, capped: true, label: magic ? 'Skree magic' : 'Geerin ranged',
          ...(magic ? {
            onRoll: (r: HitRoll) => {
              const hit = r.accuracy === 'hit';
              c.spotAnim(PLAYER, hit ? SPOT.skreeImpact : SPOT.splash, hit ? 0 : PLAYER_GFX_HEIGHT, end);
              c.soundAt(aimed, hit ? SOUND.skreeHit : SOUND.splash, SOUND_RANGE, end);
            },
          } : {}),
        });
        s.attacks.push({ tick: c.now, land: at, who, kind: magic ? 'magic' : 'ranged' });
      },
      onHit(n, _damage, _before, c) {
        if (n.hp > 0) c.playSeq(refOf(n), GUARD_SEQ.defend);
      },
      onDeath(n, c) {
        s.deaths.set(n.index, c.now);
        c.playSeq(refOf(n), GUARD_SEQ.death);
        c.sound(SOUND.guardDeath);
      },
    };
  }

  const guards: [number, string, number, Tile, number, typeof KILISA_COMBAT, 'kilisa' | 'skree' | 'geerin'][] = [
    [NPC.kilisa, 'Flight Kilisa', 159, SPAWN.kilisa.tile, SPAWN.kilisa.facing, KILISA_COMBAT, 'kilisa'],
    [NPC.skree, 'Wingman Skree', 143, SPAWN.skree.tile, SPAWN.skree.facing, SKREE_COMBAT, 'skree'],
    [NPC.geerin, 'Flockleader Geerin', 149, SPAWN.geerin.tile, SPAWN.geerin.facing, GEERIN_COMBAT, 'geerin'],
  ];
  /** The bodyguards appear 5 ticks after the player steps in [GM 80 of 80, OFF t358]. */
  function spawnGuards(c: EncounterContext) {
    for (const [id, name, level, tile, facing, combat, who] of guards) {
      const m = c.spawnNpc(guardSpawn(id, name, level, tile, facing, combat));
      c.setTarget(m, PLAYER);
      s.minions.push(m);
      nextGuard.set(m.index, t0 + FIRST_ATTACK.guard);
      controllers.set(m.index, guardController(who));
    }
  }

  return {
    state: s,
    controller: (n) => controllers.get(n.index),
    onTickStart(c) {
      if (o.bodyguards && s.minions.length === 0 && c.now >= t0 + GUARD_SPAWN_DELAY && !s.deaths.has(boss.index)) spawnGuards(c);
    },
    status(c) {
      if (c.world.player.dead) return 'lost';
      const d = s.deaths.get(boss.index);
      return d !== undefined && c.now >= d + KREE_DESPAWN ? 'won' : 'running';
    },
    practice(id, c) {
      if (id === 'start') c.placePlayer(startTile);
      if (id === 'heal' && !boss.dead) c.setNpcHp(boss, boss.maxHp);
      if (id === 'knock') s.forceKnock = true;
    },
  };
}
