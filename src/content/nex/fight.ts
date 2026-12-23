// Nex and her four mages in the Ancient Prison (docs/bosses/nex.md). Solo: one player; what grows with the team (reaver
// count, targeting) is listed there as UNVERIFIED.

import {
  Collision, type ActorRef, type EncounterContext, type EncounterInstance, type EncounterOptions, type NpcController, type NpcState,
  type Prayer, type Tile, type World,
} from '../../shared';
import {
  ATTACK_SPEED, ATTACKS_PER_SPECIAL, CENTRE_SW, CHOKE, CONSUME, CONTAIN, CURSE_ATTACKS, CURSE_ORDER, DARKNESS, DASH, DASH_ENDS,
  DASH_FACE, DEFLECT_BACK, DRAG, FLY, FREEZE, MELEE_RUN, IMMUNE_MARGIN, POISON, TURMOIL, TURMOIL_SKILLS, INTRO, INTRO_FACE,
  BARRIER, INTRO_IMMUNE, LEECH, LOC, LOC_SHAPE, MAGE_DESPAWN, MAGE_FIRST,
  MAGE_NO_PROJ_TICKS, MAGES, MAX_HIT, MSG, NEX_FLIGHT, NEX_HEIGHTS, NEXT_PHASE_DELAY, NPC, PHASE_FIRST, PHASE_SPECIALS, PHASES,
  PLAYER_START, PRAYED_KEEP, PRISON, REAVER_DESPAWN, REAVER_FIRST, REAVER_FLIGHT, REAVER_REACH, SACRIFICE, SAY, SEQ, SIPHON, SMASH,
  SOUL_SPLIT_DELAY, SOUND, SOUND_DELAY, SPECIAL_RECOVER, SPOT, THRESHOLD, WRATH, WRATH_BOLTS, WRATH_CLOUDS, WRATH_SLOPE,
  ZAROS_EXTRA, ZAROS_HEAL, MAGE_FLIGHT, FORM_ICON, darknessLevel, failSay, hitTicks, mageFlightEnd, mageSpawn, nexFlightEnd, nexSpawn, reaverSpawn,
  type Curse, type MageId, type Phase, type Special,
} from './data';
import { addRoomLocs } from '../godwars';

const PLAYER: ActorRef = { kind: 'player', pid: 0 };
const refOf = (n: NpcState): ActorRef => ({ kind: 'npc', index: n.index });
const footprint = (n: NpcState) => ({ ...n.tile, size: n.spawn.size });
const playerArea = (w: World) => ({ ...w.player.tile, size: 1 });
const centreOf = (n: NpcState): Tile => ({ x: n.tile.x + 1, y: n.tile.y + 1, plane: n.tile.plane });
const cheb = (a: Tile, b: Tile) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const PROTECT: readonly Prayer[] = ['protect_from_melee', 'protect_from_missiles', 'protect_from_magic'];

/** Option ids (index.ts lists them). */
export const START_OPTION = 'startPhase';
export const INTRO_OPTION = 'intro';
export const START_CHOICES = ['Smoke', 'Shadow', 'Blood', 'Ice', 'Zaros'] as const;

export interface NexOptions { readonly start: Phase; readonly intro: boolean }

/** A missing value is the default (Smoke, with the intro), so tests start plain. */
export function readOptions(o: EncounterOptions): NexOptions {
  const i = START_CHOICES.indexOf(o[START_OPTION] as (typeof START_CHOICES)[number]);
  return { start: PHASES[Math.max(0, i)]!, intro: o[INTRO_OPTION] !== false };
}

export type ActionKind = 'melee' | 'magic' | 'ranged' | Special;
export interface ActionLog { readonly tick: number; readonly phase: Phase; readonly kind: ActionKind; readonly land: number }

export interface NexState {
  nex: NpcState;
  mages: Map<MageId, NpcState>;
  reavers: NpcState[];
  phase: Phase | 'intro';
  /** Mage made attackable by "<mage>, don't fail me!". */
  vulnerable: MageId | null;
  nextAction: number;
  /** Attacks since the last special (a phase opens with a special). */
  sinceSpecial: number;
  /** Which of the phase's two specials comes next. */
  specialIndex: number;
  /** Damage on Nex heals her from siphonFrom through siphonUntil while a reaver lives (Blood Siphon). */
  siphonFrom: number;
  siphonUntil: number;
  /** Nex is immune through this tick (Smoke Dash). */
  immuneUntil: number;
  /** Attacks made in the intro's immune ticks whose hits still have to land as 0. */
  immuneHits: number;
  /** Embrace Darkness runs through this tick (-1 = off); darkCharge 0..9 builds next to her. */
  darkUntil: number;
  darkCharge: number;
  engulfed: boolean;
  chokeUntil: number;
  curse: Curse;
  zarosAttacks: number;
  /** Melee swings in a row (the next attack is a cast after MELEE_RUN.max). */
  meleeRun: number;
  /** Tick she said "Taste my wrath!", and the tick the fight ended. */
  wrathTick: number | null;
  wonTick: number | null;
  actions: ActionLog[];
  phaseStarts: { phase: Phase; tick: number }[];
  /** Practice: the next action is the phase's next special. */
  forceSpecial: boolean;
  /** Her last attack, special, phase say or fly (the fly comes FLY.idle ticks after it). */
  lastAction: number;
  /** Ticks she flew on, and the drags. */
  flies: number[];
  drags: number[];
  /** The smoke phase's drag roll is due on this tick (-1 = none). */
  dragAt: number;
  /** The live Ice Prison's stalagmites (clickable). */
  prison: Tile[];
}

export interface NexInstance extends EncounterInstance { readonly state: NexState }

function walkable(w: World, x: number, y: number, plane: number): boolean {
  return (w.collision.flags(x, y, plane) & Collision.BlockMovementFull) === 0;
}

/** The 3-wide strip of a bridge from its end to the centre (both 3x3 footprints included). */
export function inDashStrip(end: Tile, p: Tile): boolean {
  const x0 = Math.min(end.x, CENTRE_SW.x), x1 = Math.max(end.x, CENTRE_SW.x) + 2;
  const y0 = Math.min(end.y, CENTRE_SW.y), y1 = Math.max(end.y, CENTRE_SW.y) + 2;
  return p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
}

export function createFight(ctx: EncounterContext): NexInstance {
  const o = readOptions(ctx.options);
  ctx.placePlayer(PLAYER_START);
  addRoomLocs(ctx, [BARRIER]);
  const nex = ctx.spawnNpc(nexSpawn());
  const s: NexState = {
    nex, mages: new Map(), reavers: [], phase: 'intro', vulnerable: null, nextAction: Infinity, sinceSpecial: 0, specialIndex: 0,
    siphonFrom: -1, siphonUntil: -1, immuneUntil: -1, immuneHits: 0, darkUntil: -1, darkCharge: 0, engulfed: false, chokeUntil: -1,
    curse: 'none', zarosAttacks: 0, wrathTick: null, wonTick: null, actions: [], phaseStarts: [], forceSpecial: false,
    meleeRun: 0, lastAction: ctx.now, flies: [], drags: [], dragAt: -1, prison: [],
  };
  /** The intro's last immune tick (attacks made through it do no damage). */
  let introImmuneUntil = -1;
  const controllers = new Map<number, NpcController>();
  const mageNext = new Map<number, number>();
  const reaverNext = new Map<number, number>();
  const deaths = new Map<number, number>();

  // Scheduled events (onTickStart runs and drops every entry <= now; one made for this tick is run directly).
  let queue: { tick: number; fn: (c: EncounterContext) => void }[] = [];
  const at = (c: EncounterContext, tick: number, fn: (c: EncounterContext) => void) => {
    if (tick <= c.now) fn(c);
    else queue.push({ tick, fn });
  };

  const phaseIndex = (p: Phase) => PHASES.indexOf(p);
  const mageOf = (p: Phase): MageId | null => (p === 'zaros' ? null : MAGES[phaseIndex(p)]!);

  /** A random free 2x2 spot whose centre is within REAVER_REACH of hers, off her footprint (UNVERIFIED pick). */
  function reaverTile(c: EncounterContext): Tile {
    const ctr = centreOf(nex);
    const plane = nex.tile.plane;
    for (let i = 0; i < 40; i++) {
      const x = ctr.x - REAVER_REACH + c.world.rng.int(2 * REAVER_REACH - 1);
      const y = ctr.y - REAVER_REACH + c.world.rng.int(2 * REAVER_REACH - 1);
      const over = x + 1 >= nex.tile.x && x <= nex.tile.x + 2 && y + 1 >= nex.tile.y && y <= nex.tile.y + 2;
      const free = [[0, 0], [1, 0], [0, 1], [1, 1]].every(([dx, dy]) => walkable(c.world, x + dx!, y + dy!, plane));
      if (!over && free) return { x, y, plane };
    }
    return { x: nex.tile.x, y: nex.tile.y - 3, plane };
  }

  function spawnMage(c: EncounterContext, m: MageId) {
    const n = c.spawnNpc(mageSpawn(m));
    s.mages.set(m, n);
    controllers.set(n.index, mageController(m));
    return n;
  }

  function leech(c: EncounterContext, m: NpcState) {
    c.playSeq(refOf(m), SEQ.mageCast);
    c.projectile({
      spotAnimId: SPOT.leech, source: refOf(m), sourceTile: m.tile, target: refOf(nex), startCycle: LEECH.start, endCycle: LEECH.end,
      startHeight: LEECH.startHeight, endHeight: LEECH.endHeight, slope: LEECH.slope, progress: 0,
    });
    c.soundAt(m.tile, SOUND.leech[0], SOUND.leech[1], SOUND_DELAY.leech);
  }

  /** A freeze through `until`, unless one is running or ended under FREEZE.immune ticks ago. */
  let frozenUntil = -Infinity;
  function freeze(c: EncounterContext, until: number) {
    if (c.now <= frozenUntil + FREEZE.immune) return;
    frozenUntil = until;
    c.holdPlayer(until, false);
  }

  /** Every Nex heal splat comes with sound 5281 on her centre (R). */
  function healNex(c: EncounterContext, amount: number) {
    if (amount <= 0 || nex.dead) return;
    c.heal(nex, amount, true);
    c.soundAt(centreOf(nex), SOUND.heal[0], SOUND.heal[1]);
  }

  /** Reavers left over: a new siphon consumes them (heal their hp), a phase change just removes them. */
  function killReavers(c: EncounterContext, consume: boolean) {
    const t0 = c.now;
    for (const r of s.reavers) {
      if (r.dead) continue;
      if (!consume) {
        c.despawnNpc(r);
        continue;
      }
      controllers.delete(r.index);
      c.setNpcAttackable(r, false);
      c.projectile({
        spotAnimId: SPOT.soulSplit, source: refOf(r), sourceTile: r.tile, target: refOf(nex), startCycle: CONSUME.start, endCycle: CONSUME.end,
        startHeight: CONSUME.startHeight, endHeight: CONSUME.endHeight, slope: CONSUME.slope, progress: 0,
      });
      c.soundAt(r.tile, SOUND.consume[0], SOUND.consume[1], SOUND_DELAY.consume);
      at(c, t0 + CONSUME.death, (x) => {
        x.playSeq(refOf(r), SEQ.reaverDeath);
        x.soundAt(r.tile, SOUND.reaverDeath[0], SOUND.reaverDeath[1]);
      });
      at(c, t0 + CONSUME.heal, (x) => healNex(x, r.hp));
      at(c, t0 + CONSUME.gone, (x) => x.despawnNpc(r));
    }
    s.reavers = [];
  }

  function endDarkness(c: EncounterContext) {
    if (s.darkUntil < 0) return;
    s.darkUntil = -1;
    s.darkCharge = 0;
    s.engulfed = false;
    c.message(MSG.recede);
    c.setScreenDarkness(0);
  }

  /** A form change; the headicon is the one the form's npc def carries. */
  function form(c: EncounterContext, npcId: number) {
    c.transformNpc(nex, { npcId });
    c.setNpcOverhead(nex, FORM_ICON[npcId] ?? null);
  }

  function startPhase(c: EncounterContext, p: Phase) {
    s.phase = p;
    s.vulnerable = null;
    s.sinceSpecial = ATTACKS_PER_SPECIAL;
    s.specialIndex = p === 'smoke' ? 0 : c.world.rng.int(1);
    endDarkness(c);
    s.nextAction = c.now + PHASE_FIRST;
    s.lastAction = c.now;
    s.dragAt = -1;
    s.phaseStarts.push({ phase: p, tick: c.now });
    c.say(nex, SAY.fill[p]);
    killReavers(c, false);
    const m = mageOf(p);
    if (m) {
      const n = s.mages.get(m);
      if (n && !n.dead) leech(c, n);
      return;
    }
    // NOW, THE POWER OF ZAROS!
    c.playSeq(refOf(nex), SEQ.turmoil);
    c.spotAnim(refOf(nex), SPOT.turmoil, 0);
    healNex(c, ZAROS_HEAL);
    s.curse = 'none';
    s.zarosAttacks = 0;
  }

  function makeVulnerable(c: EncounterContext, m: MageId) {
    s.vulnerable = m;
    c.say(nex, failSay(m));
    if (m === 'fumus') s.dragAt = c.now + DRAG.after;
    const n = s.mages.get(m);
    if (n) {
      mageNext.set(n.index, c.now + MAGE_FIRST);
      c.setTarget(n, PLAYER);
    }
  }

  // ---- Nex's attacks ----

  function nexMagic(c: EncounterContext, p: Phase) {
    const d = cheb(centreOf(nex), c.world.player.tile);
    const end = nexFlightEnd(d);
    const land = c.now + hitTicks(end) + (p === 'zaros' ? ZAROS_EXTRA : 0);
    const ranged = p === 'shadow';
    const spot = { smoke: SPOT.smoke, shadow: SPOT.shadow, blood: SPOT.blood, ice: SPOT.ice, zaros: SPOT.zaros }[p];
    const heights = NEX_HEIGHTS[p];
    c.playSeq(refOf(nex), p === 'blood' || p === 'ice' ? SEQ.castAlt : SEQ.cast);
    const snd = SOUND[p];
    c.soundAt(centreOf(nex), snd[0], snd[1]);
    c.projectile({
      spotAnimId: spot, source: refOf(nex), sourceTile: nex.tile, target: PLAYER, startCycle: NEX_FLIGHT.start, endCycle: end,
      startHeight: heights[0], endHeight: heights[1], slope: NEX_FLIGHT.slope, progress: NEX_FLIGHT.progress,
    });
    const impact = { smoke: SPOT.smokeImpact, shadow: -1, blood: SPOT.bloodImpact, ice: SPOT.iceImpact, zaros: SPOT.zarosImpact }[p];
    if (impact >= 0) c.spotAnim(PLAYER, impact, 0, end);
    // Shadow shots hit harder the closer (W); UNVERIFIED: 60 at melee range, 5 less per tile of edge distance, at least 10.
    const edge = c.world.distance(footprint(nex), playerArea(c.world));
    const maxHit = ranged ? Math.max(10, MAX_HIT.ranged - 5 * Math.max(0, edge - 1)) : MAX_HIT.magic;
    const keep = ranged ? PRAYED_KEEP.ranged : p === 'blood' ? PRAYED_KEEP.magicBlood : PRAYED_KEEP.magic;
    c.queueHit({
      source: refOf(nex), target: PLAYER, style: ranged ? 'ranged' : 'magic', maxHit, prayed: { minHit: 0, maxHit: Math.floor(maxHit * keep) },
      prayerTick: land, applyTick: land, accuracy: 'roll', blockedByPrayer: true, capped: true, label: `Nex ${p}`,
      onRoll: (roll) => {
        if (roll.damage <= 0) return;
        if (p === 'smoke') c.poisonPlayer(POISON.nex);
        if (p === 'blood') healNex(c, Math.floor(roll.damage * SIPHON.barrageHeal));
        if (p === 'ice') {
          c.drainPrayer(Math.floor(roll.damage / 2));
          if (roll.prayed !== 'protect_from_magic') freeze(c, land + FREEZE.nex);
        }
        if (p === 'zaros') c.drainPrayer(5);
      },
    });
    s.actions.push({ tick: c.now, phase: p, kind: ranged ? 'ranged' : 'magic', land });
  }

  function nexMelee(c: EncounterContext, p: Phase) {
    c.playSeq(refOf(nex), SEQ.melee);
    const keep = p === 'zaros' ? PRAYED_KEEP.meleeZaros : PRAYED_KEEP.melee;
    c.queueHit({
      source: refOf(nex), target: PLAYER, style: 'melee', meleeType: 'crush', maxHit: MAX_HIT.melee,
      prayed: { minHit: 0, maxHit: Math.floor(MAX_HIT.melee * keep) },
      prayerTick: c.now, applyTick: c.now, accuracy: 'roll', blockedByPrayer: true, capped: true, label: 'Nex melee',
      onRoll: (roll) => {
        if (p === 'zaros' && roll.damage > 0 && c.world.rng.int(TURMOIL.chance - 1) === 0) turmoilLeech(c);
      },
    });
    s.actions.push({ tick: c.now, phase: p, kind: 'melee', land: c.now });
  }

  /** The Zaros turmoil leech: her projectile 2010 to the player, five stats 2 lower the tick after. */
  function turmoilLeech(c: EncounterContext) {
    c.projectile({
      spotAnimId: SPOT.leech, source: refOf(nex), sourceTile: nex.tile, target: PLAYER, startCycle: TURMOIL.start, endCycle: TURMOIL.end,
      startHeight: TURMOIL.startHeight, endHeight: TURMOIL.endHeight, slope: TURMOIL.slope, progress: 0,
    });
    at(c, c.now + TURMOIL.delay, (x) => {
      if (x.world.player.dead) return;
      for (const k of TURMOIL_SKILLS) x.setPlayerSkill(k, x.world.player.skills[k].current - TURMOIL.drain);
    });
  }

  /** The drag: pulled 2 tiles out from her centre toward where the player stood, a hit, protection prayers off at +1. */
  function drag(c: EncounterContext) {
    const ctr = centreOf(nex);
    const pt = c.world.player.tile;
    const dx = pt.x - ctr.x, dy = pt.y - ctr.y;
    const d = Math.max(Math.abs(dx), Math.abs(dy), 1);
    const dest = { x: ctr.x + Math.round((dx * DRAG.pull) / d), y: ctr.y + Math.round((dy * DRAG.pull) / d), plane: pt.plane };
    if (!walkable(c.world, dest.x, dest.y, dest.plane)) return;
    const t0 = c.now;
    s.drags.push(t0);
    c.message(MSG.drag);
    c.forceMovePlayer(dest, 0, DRAG.slide, { seq: SEQ.dragged, lockUntil: t0 + DRAG.lock });
    c.sound(SOUND.drag[0]);
    c.queueHit({
      source: refOf(nex), target: PLAYER, style: 'typeless', maxHit: DRAG.maxHit, prayerTick: t0, applyTick: t0,
      accuracy: 'always', blockedByPrayer: false, capped: true, label: 'Nex drag',
    });
    at(c, t0 + 1, (x) => {
      if (x.world.player.dead) return;
      for (const pr of PROTECT) x.disablePrayer(pr, t0 + DRAG.prayerOff, MSG.noProtect);
      x.message(MSG.noProtect);
    });
  }

  /** The smoke phase's one drag roll: within 6 tiles of her centre, 1 in 4 (1 in 8 with Protect from Magic) (W). */
  function rollDrag(c: EncounterContext) {
    s.dragAt = -1;
    const p = c.world.player;
    if (p.dead || cheb(centreOf(nex), p.tile) > DRAG.range) return;
    const odds = p.prayers.has('protect_from_magic') ? DRAG.chancePrayed : DRAG.chance;
    if (c.world.rng.int(odds - 1) === 0) drag(c);
  }

  /** A free 3x3 SW tile whose footprint is FLY.near..FLY.far tiles from the player (random pick, UNVERIFIED). */
  function flyTile(c: EncounterContext): Tile | null {
    const pt = c.world.player.tile;
    const spots: Tile[] = [];
    for (let x = pt.x - FLY.far - 2; x <= pt.x + FLY.far; x++) {
      for (let y = pt.y - FLY.far - 2; y <= pt.y + FLY.far; y++) {
        const t = { x, y, plane: pt.plane };
        const gap = c.world.distance({ ...t, size: 3 }, playerArea(c.world));
        if (gap < FLY.near || gap > FLY.far) continue;
        let free = true;
        for (let i = 0; i < 3 && free; i++) for (let j = 0; j < 3 && free; j++) free = walkable(c.world, x + i, y + j, pt.plane);
        if (free) spots.push(t);
      }
    }
    return spots.length ? spots[c.world.rng.int(spots.length - 1)]! : null;
  }

  /** The fly: an exact move over 30 cycles with seq 9187, to the player, or off them to the centre / a bridge. */
  function fly(c: EncounterContext, under: boolean) {
    const atCentre = nex.tile.x === CENTRE_SW.x && nex.tile.y === CENTRE_SW.y;
    const dest = !under ? flyTile(c)
      : !atCentre ? CENTRE_SW
        : Object.values(DASH_ENDS)[c.world.rng.int(3)]!;
    s.lastAction = c.now;
    if (!dest) return;
    s.flies.push(c.now);
    c.forceMoveNpc(nex, dest, 0, FLY.slide);
    c.playSeq(refOf(nex), SEQ.spin);
    c.face(nex, PLAYER);
    // W: the player's attack stops and must be clicked again; hits in flight do nothing.
    c.setNpcAttackable(nex, false);
    c.setNpcAttackable(nex, true);
    s.immuneUntil = Math.max(s.immuneUntil, c.now);
  }

  function setCurse(c: EncounterContext, curse: Curse) {
    if (curse === s.curse) return;
    s.curse = curse;
    form(c, curse === 'soulSplit' ? NPC.soulSplit : curse === 'deflect' ? NPC.deflect : NPC.nex);
    c.soundAt(centreOf(nex), SOUND.curse[0], SOUND.curse[1]);
  }

  // ---- specials ----

  function special(c: EncounterContext, p: Exclude<Phase, 'zaros'>): number {
    const kind = PHASE_SPECIALS[p][s.specialIndex % 2]!;
    s.specialIndex++;
    const t0 = c.now;
    const me = refOf(nex);
    const say = { choke: SAY.choke, dash: SAY.dash, smash: SAY.smash, darkness: SAY.darkness, sacrifice: SAY.sacrifice, siphon: SAY.siphon, contain: SAY.contain, prison: SAY.prison }[kind];
    c.say(nex, say);
    switch (kind) {
      case 'choke':
        c.playSeq(me, SEQ.castAlt);
        c.soundAt(centreOf(nex), SOUND.choke[0], SOUND.choke[1]);
        at(c, t0 + CHOKE.on, (x) => {
          x.message(MSG.smokeOn);
          s.chokeUntil = t0 + CHOKE.on + CHOKE.ticks;
        });
        // A cough every 3 ticks while the smoke lasts: 4 Prayer and 4 Ranged off.
        for (let k = CHOKE.on + 1; k < CHOKE.on + CHOKE.ticks; k += CHOKE.coughEvery) {
          at(c, t0 + k, (x) => {
            if (x.world.player.dead) return;
            x.drainPrayer(CHOKE.drain);
            x.setPlayerSkill('ranged', x.world.player.skills.ranged.current - CHOKE.drain);
            x.sayPlayer(SAY.cough);
            x.spotAnim(PLAYER, SPOT.cough, 160);
            x.sound(SOUND.cough[0]);
          });
        }
        at(c, t0 + CHOKE.on + CHOKE.ticks, (x) => x.message(MSG.smokeOff));
        break;
      case 'dash': {
        const side = (['east', 'west', 'north', 'south'] as const)[c.world.rng.int(3)]!;
        const end = DASH_ENDS[side];
        c.playSeq(me, SEQ.dash, 80);
        s.immuneUntil = t0 + DASH.move + 2;
        at(c, t0 + DASH.face, (x) => x.faceTile(nex, { x: end.x + 1, y: end.y + 1, plane: end.plane }));
        at(c, t0 + DASH.jump, (x) => {
          x.say(nex, SAY.dash2);
          x.moveNpc(nex, end, 'teleport');
          x.faceAngle(nex, DASH_FACE[side], true);
        });
        at(c, t0 + DASH.move, (x) => {
          x.forceMoveNpc(nex, CENTRE_SW, 0, DASH.slide);
          x.soundAt(centreOf(nex), SOUND.dash[0], SOUND.dash[1]);
          if (!x.world.player.dead && inDashStrip(end, x.world.player.tile)) {
            x.queueHit({
              source: me, target: PLAYER, style: 'typeless', maxHit: MAX_HIT.dash, prayerTick: x.now, applyTick: x.now,
              accuracy: 'always', blockedByPrayer: false, capped: true, label: 'Nex Smoke Dash',
            });
          }
        });
        break;
      }
      case 'smash': {
        const tile = c.world.player.tile;
        c.playSeq(me, SEQ.smash);
        c.addLoc({ id: LOC.shadow, tile, shape: LOC_SHAPE, rotation: 0 });
        at(c, t0 + SMASH.burst, (x) => {
          x.removeLoc(tile, LOC_SHAPE);
          x.mapAnim(tile, SPOT.shadowBarrageImpact, 0);
          x.soundAt(tile, SOUND.smashBurst[0], SOUND.smashBurst[1]);
          const p2 = x.world.player.tile;
          if (!x.world.player.dead && p2.x === tile.x && p2.y === tile.y) {
            x.message(MSG.consumes);
            x.queueHit({
              source: me, target: PLAYER, style: 'typeless', maxHit: MAX_HIT.smash, prayerTick: x.now, applyTick: x.now,
              accuracy: 'always', blockedByPrayer: false, capped: true, label: 'Nex Shadow Smash',
            });
          }
        });
        break;
      }
      case 'darkness':
        c.playSeq(me, SEQ.blast);
        c.soundAt(centreOf(nex), SOUND.darkness[0], SOUND.darkness[1]);
        c.message(MSG.darkStart);
        s.darkUntil = t0 + DARKNESS.end - 1;
        s.darkCharge = 0;
        s.engulfed = false;
        at(c, t0 + DARKNESS.end, (x) => {
          if (s.darkUntil === t0 + DARKNESS.end - 1) endDarkness(x);
        });
        break;
      case 'sacrifice':
        c.message(MSG.marked);
        c.soundAt(centreOf(nex), SOUND.sacrifice[0], SOUND.sacrifice[1]);
        at(c, t0 + SACRIFICE.check, (x) => {
          if (x.world.player.dead || nex.dead) return;
          if (x.world.distance(footprint(nex), playerArea(x.world)) >= SACRIFICE.escape) {
            x.message(MSG.escaped);
            return;
          }
          x.message(MSG.failed);
          x.playSeq(me, SEQ.castAlt);
          x.soundAt(centreOf(nex), SOUND.sacrificeHit[0], SOUND.sacrificeHit[1]);
          s.nextAction = t0 + SACRIFICE.failRecover;
          const end = nexFlightEnd(cheb(centreOf(nex), x.world.player.tile));
          const land = x.now + hitTicks(end);
          x.projectile({
            spotAnimId: SPOT.siphonProj, source: me, sourceTile: nex.tile, target: PLAYER, startCycle: NEX_FLIGHT.start, endCycle: end,
            startHeight: NEX_HEIGHTS.siphon[0], endHeight: NEX_HEIGHTS.siphon[1], slope: NEX_FLIGHT.slope, progress: NEX_FLIGHT.progress,
          });
          x.spotAnim(PLAYER, SPOT.sacrificeImpact, 0, end);
          x.queueHit({
            source: me, target: PLAYER, style: 'magic', maxHit: MAX_HIT.sacrifice, prayerTick: land, applyTick: land,
            accuracy: 'always', blockedByPrayer: false, capped: true, label: 'Nex Blood Sacrifice',
            onRoll: (roll) => {
              if (roll.damage > 0) healNex(x, Math.floor(roll.damage * SACRIFICE.heal));
              x.drainPrayer(Math.floor(x.world.player.prayerPoints * SACRIFICE.prayerDrain));
            },
          });
        });
        break;
      case 'siphon': {
        c.playSeq(me, SEQ.siphon);
        c.spotAnim(me, SPOT.siphon, 0);
        killReavers(c, true);
        s.siphonFrom = t0 + SIPHON.from;
        s.siphonUntil = t0 + SIPHON.until;
        for (let i = 0; i < SIPHON.reavers; i++) {
          const r = c.spawnNpc(reaverSpawn(reaverTile(c)));
          c.spotAnim(refOf(r), SPOT.summon, 0);
          // R 40 of 43: sound 4497 on the new reaver's tile.
          c.soundAt(r.tile, SOUND.siphon[0], SOUND.siphon[1]);
          c.setTarget(r, PLAYER);
          s.reavers.push(r);
          reaverNext.set(r.index, t0 + REAVER_FIRST);
          controllers.set(r.index, reaverController());
        }
        break;
      }
      case 'contain': {
        c.playSeq(me, SEQ.smash);
        at(c, t0 + CONTAIN.form, (x) => {
          if (nex.dead) return;
          const placed: Tile[] = [];
          for (let dx = -1; dx <= 3; dx++) {
            for (let dy = -1; dy <= 3; dy++) {
              if (dx >= 0 && dx <= 2 && dy >= 0 && dy <= 2) continue;
              const tile = { x: nex.tile.x + dx, y: nex.tile.y + dy, plane: nex.tile.plane };
              if (!walkable(x.world, tile.x, tile.y, tile.plane)) continue;
              const pt = x.world.player.tile;
              if (pt.x === tile.x && pt.y === tile.y) continue;
              x.addLoc({ id: LOC.contain, tile, shape: LOC_SHAPE, rotation: x.world.rng.int(3) });
              placed.push(tile);
            }
          }
          x.soundAt(centreOf(nex), SOUND.icicles[0], SOUND.icicles[1]);
          if (!x.world.player.dead && x.world.distance(footprint(nex), playerArea(x.world)) <= 1) {
            const land = t0 + CONTAIN.hit;
            x.queueHit({
              source: me, target: PLAYER, style: 'ranged', maxHit: MAX_HIT.contain, prayed: { minHit: 0, maxHit: Math.floor(MAX_HIT.contain * PRAYED_KEEP.ice) },
              prayerTick: land, applyTick: land, accuracy: 'always', blockedByPrayer: true, capped: true, label: 'Nex Containment',
            });
            x.message(MSG.spiked);
            for (const pr of PROTECT) x.disablePrayer(pr, land, MSG.noProtect);
            x.holdPlayer(t0 + CONTAIN.clear - 1, false);
          }
          at(x, t0 + CONTAIN.clear, (y) => placed.forEach((tile) => y.removeLoc(tile, LOC_SHAPE)));
        });
        break;
      }
      case 'prison': {
        const d = cheb(centreOf(nex), c.world.player.tile);
        const end = nexFlightEnd(d);
        c.playSeq(me, SEQ.castAlt);
        c.soundAt(centreOf(nex), SOUND.prison[0], SOUND.prison[1]);
        c.projectile({
          spotAnimId: SPOT.prisonProj, source: me, sourceTile: nex.tile, target: PLAYER, startCycle: NEX_FLIGHT.start, endCycle: end,
          startHeight: NEX_HEIGHTS.prison[0], endHeight: NEX_HEIGHTS.prison[1], slope: NEX_FLIGHT.slope, progress: NEX_FLIGHT.progress,
        });
        const trap = t0 + hitTicks(end);
        at(c, trap, (x) => {
          if (x.world.player.dead) return;
          const pt = x.world.player.tile;
          const placed: Tile[] = [];
          for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
              if (dx === 0 && dy === 0) continue;
              const tile = { x: pt.x + dx, y: pt.y + dy, plane: pt.plane };
              if (!walkable(x.world, tile.x, tile.y, tile.plane)) continue;
              const rotation = x.world.rng.int(3);
              x.addLoc({ id: LOC.prison, tile, shape: LOC_SHAPE, rotation });
              // Clickable, but the one trapped cannot break their own prison (R6-R8 12 of 12 clicks, see onPacket).
              x.setLocClickable({ id: LOC.prison, tile, rotation }, true);
              placed.push(tile);
            }
          }
          s.prison = placed;
          x.soundAt(pt, SOUND.icicles[0], 8);
          x.message(MSG.prison);
          x.message(MSG.noProtect);
          x.holdPlayer(trap + PRISON.shatter - 1, false);
          // UNVERIFIED: protection prayers stay off 5 ticks, so Protect from Missiles can be back on for the shatter (W).
          for (const pr of PROTECT) x.disablePrayer(pr, x.now + 4, MSG.noProtect);
          at(x, trap + PRISON.shatter, (y) => {
            placed.forEach((tile) => {
              y.setLocClickable({ id: LOC.prison, tile }, false);
              y.removeLoc(tile, LOC_SHAPE);
            });
            if (s.prison === placed) s.prison = [];
            y.message(MSG.shatter);
          });
          const land = trap + PRISON.hit;
          x.queueHit({
            source: me, target: PLAYER, style: 'ranged', maxHit: MAX_HIT.prison, prayed: { minHit: 0, maxHit: Math.floor(MAX_HIT.prison * PRAYED_KEEP.ice) },
            prayerTick: land, applyTick: land, accuracy: 'roll', blockedByPrayer: true, capped: true, label: 'Nex Ice Prison',
          });
        });
        break;
      }
    }
    s.actions.push({ tick: t0, phase: p, kind, land: t0 });
    s.lastAction = t0;
    s.meleeRun = 0;
    return SPECIAL_RECOVER[kind];
  }

  // ---- controllers ----

  function chase(c: EncounterContext) {
    const p = c.world.player;
    for (let i = 0; i < 2; i++) {
      if (c.world.distance(footprint(nex), playerArea(c.world)) <= 1) return;
      if (!c.stepToward(nex, p.tile)) return;
    }
  }

  function wrath(c: EncounterContext) {
    const t0 = c.now;
    s.wrathTick = t0;
    killReavers(c, false);
    form(c, NPC.dying);
    c.say(nex, SAY.wrath);
    at(c, t0 + WRATH.seq, (x) => x.playSeq(refOf(nex), SEQ.death));
    at(c, t0 + WRATH.cloud, (x) => {
      const ctr = centreOf(nex);
      x.mapAnim(ctr, SPOT.wrathCloud, 0);
      for (const [dx, dy, delay] of WRATH_BOLTS) {
        const tile = { x: ctr.x + dx, y: ctr.y + dy, plane: ctr.plane };
        if (!walkable(x.world, tile.x, tile.y, tile.plane)) continue;
        x.projectileToTile({
          spotAnimId: SPOT.wrathProj, source: refOf(nex), sourceTile: nex.tile, targetTile: tile, startCycle: 0, endCycle: delay,
          startHeight: 0, endHeight: 0, slope: WRATH_SLOPE, progress: 0,
        });
        x.mapAnim(tile, SPOT.wrathSmall, 0, delay);
      }
      for (const [dx, dy, delay] of WRATH_CLOUDS) {
        const tile = { x: ctr.x + dx, y: ctr.y + dy, plane: ctr.plane };
        if (walkable(x.world, tile.x, tile.y, tile.plane)) x.mapAnim(tile, SPOT.wrathSmall, 0, delay);
      }
      x.soundAt(ctr, SOUND.wrath1[0], SOUND.wrath1[1], SOUND_DELAY.wrath1);
      x.soundAt(ctr, SOUND.wrath2[0], SOUND.wrath2[1], SOUND_DELAY.wrath2);
    });
    at(c, t0 + WRATH.hit, (x) => {
      if (!x.world.player.dead && cheb(centreOf(nex), x.world.player.tile) <= WRATH.reach) {
        x.queueHit({
          source: refOf(nex), target: PLAYER, style: 'typeless', maxHit: MAX_HIT.wrath, prayerTick: x.now, applyTick: x.now,
          accuracy: 'always', blockedByPrayer: false, capped: true, label: 'Nex wrath',
        });
      }
      x.despawnNpc(nex);
      for (const m of s.mages.values()) if (!m.dead) x.despawnNpc(m);
      s.wonTick = x.now;
    });
  }

  const nexController: NpcController = {
    tick(n, c) {
      if (n.dead || s.wrathTick !== null || s.phase === 'intro') return;
      const p = c.world.player;
      if (p.dead) return;
      const phase = s.phase;
      // Embrace Darkness: the charge builds within 2 tiles of her centre; engulfed at 8, then a hit each tick at 8+.
      if (s.darkUntil >= c.now) {
        const near = cheb(centreOf(n), p.tile) <= DARKNESS.reach;
        c.setScreenDarkness(darknessLevel(cheb(centreOf(n), p.tile)));
        s.darkCharge = near ? Math.min(DARKNESS.cap, s.darkCharge + 1) : Math.max(0, s.darkCharge - 1);
        if (s.darkCharge >= DARKNESS.engulf) {
          if (!s.engulfed) {
            s.engulfed = true;
            c.message(MSG.engulf);
          } else {
            c.queueHit({
              source: refOf(n), target: PLAYER, style: 'typeless', minHit: DARKNESS.minHit, maxHit: DARKNESS.maxHit, prayerTick: c.now,
              applyTick: c.now, accuracy: 'always', blockedByPrayer: false, capped: true, label: 'Nex darkness',
            });
          }
        }
      }
      if (phase === 'smoke' && s.dragAt === c.now) rollDrag(c);
      const edge = c.world.distance(footprint(n), playerArea(c.world));
      const inRange = edge >= 1 && edge <= 10 && c.world.collision.hasLineOfSight(footprint(n), playerArea(c.world));
      if (!inRange && c.now - s.lastAction >= FLY.idle && c.now > s.immuneUntil && c.now > s.siphonUntil) {
        fly(c, edge === 0);
        return;
      }
      if (c.now < s.nextAction) {
        if (!inRange && c.now > s.immuneUntil && c.now > s.siphonUntil) chase(c);
        return;
      }
      if (phase !== 'zaros' && (s.sinceSpecial >= ATTACKS_PER_SPECIAL || s.forceSpecial)) {
        s.forceSpecial = false;
        s.sinceSpecial = 0;
        c.face(n, PLAYER);
        s.nextAction = c.now + special(c, phase);
        return;
      }
      if (!inRange) {
        chase(c);
        return;
      }
      c.face(n, PLAYER);
      if (phase === 'zaros') {
        setCurse(c, CURSE_ORDER[Math.floor(s.zarosAttacks / CURSE_ATTACKS) % CURSE_ORDER.length]!);
        s.zarosAttacks++;
      }
      // Three melees in a row, then a cast; a stall of MELEE_RUN.stall ticks after the last one resets the count.
      if (c.now - s.lastAction >= MELEE_RUN.stall) s.meleeRun = 0;
      if (c.world.inMeleeRange(footprint(n), playerArea(c.world)) && s.meleeRun < MELEE_RUN.max) {
        nexMelee(c, phase);
        s.meleeRun++;
      } else {
        nexMagic(c, phase);
        s.meleeRun = 0;
      }
      s.lastAction = c.now;
      s.sinceSpecial++;
      s.nextAction = c.now + ATTACK_SPEED;
    },
    modifyIncoming(n, hit, c) {
      if (s.phase === 'intro' || s.wrathTick !== null || c.now <= s.immuneUntil) return 0;
      if (s.immuneHits > 0 && hit.source.kind === 'player') {
        s.immuneHits--;
        return 0;
      }
      if (c.now >= s.siphonFrom && c.now <= s.siphonUntil && s.reavers.some((r) => !r.dead)) {
        healNex(c, hit.damage);
        return 0;
      }
      if (s.phase === 'zaros') {
        if (s.curse === 'deflect' && hit.style === 'melee') {
          const back = Math.floor(hit.damage * DEFLECT_BACK);
          if (back > 0) {
            c.queueHit({
              source: refOf(n), target: PLAYER, style: 'typeless', minHit: back, maxHit: back, prayerTick: c.now, applyTick: c.now,
              accuracy: 'always', blockedByPrayer: false, capped: true, label: 'Nex deflect',
            });
          }
          return 0;
        }
        return hit.damage;
      }
      const i = phaseIndex(s.phase);
      const floor = THRESHOLD[i]! - IMMUNE_MARGIN;
      const room = Math.max(0, n.hp - floor);
      if (room === 0) c.message(MSG.nexImmune);
      return Math.min(hit.damage, room);
    },
    onHit(n, _damage, _before, c) {
      if (s.phase === 'intro' || s.phase === 'zaros' || s.vulnerable !== null) return;
      const i = phaseIndex(s.phase);
      if (n.hp <= THRESHOLD[i]!) makeVulnerable(c, MAGES[i]!);
    },
    onDeath(_n, c) {
      wrath(c);
    },
  };

  function mageController(m: MageId): NpcController {
    return {
      tick(n, c) {
        if (n.dead) {
          if (c.now >= (deaths.get(n.index) ?? Infinity) + MAGE_DESPAWN) c.despawnNpc(n);
          return;
        }
        if (s.vulnerable !== m || c.world.player.dead) return;
        if (c.now < (mageNext.get(n.index) ?? Infinity)) return;
        mageNext.set(n.index, c.now + n.spawn.combat.attackSpeed);
        c.face(n, PLAYER);
        c.playSeq(refOf(n), SEQ.mageCast);
        const snd = SOUND[m];
        c.soundAt(n.tile, snd[0], snd[1]);
        const d = cheb(n.tile, c.world.player.tile);
        let land = c.now + MAGE_NO_PROJ_TICKS;
        if (m === 'fumus' || m === 'glacies') {
          const end = mageFlightEnd(d);
          land = c.now + hitTicks(end);
          c.projectile({
            spotAnimId: m === 'fumus' ? SPOT.smokeBarrage : SPOT.iceBarrage, source: refOf(n), sourceTile: n.tile, target: PLAYER,
            startCycle: MAGE_FLIGHT.start, endCycle: end, startHeight: MAGE_FLIGHT.startHeight, endHeight: m === 'glacies' ? 0 : MAGE_FLIGHT.endHeight,
            slope: MAGE_FLIGHT.slope, progress: MAGE_FLIGHT.progress,
          });
        } else {
          c.spotAnim(PLAYER, m === 'umbra' ? SPOT.shadowBarrageImpact : SPOT.bloodBarrageImpact, 0, 60);
        }
        c.queueHit({
          source: refOf(n), target: PLAYER, style: 'magic', maxHit: MAX_HIT.mage, prayerTick: land, applyTick: land, accuracy: 'roll',
          blockedByPrayer: true, capped: true, label: `${n.spawn.name} barrage`,
          onRoll: (roll) => {
            if (m === 'glacies' && roll.accuracy !== 'miss') freeze(c, land + FREEZE.glacies);
            if (m === 'fumus' && roll.damage > 0) c.poisonPlayer(POISON.fumus);
          },
        });
      },
      modifyIncoming(n, hit, c) {
        if (s.vulnerable === m) return hit.damage;
        c.message(MSG.mageImmune(m));
        return 0;
      },
      onDeath(n, c) {
        deaths.set(n.index, c.now);
        c.playSeq(refOf(n), SEQ.mageDeath);
        endDarkness(c);
        const next = PHASES[phaseIndex(s.phase as Phase) + 1]!;
        s.vulnerable = null;
        s.nextAction = Infinity;
        at(c, c.now + NEXT_PHASE_DELAY, (x) => startPhase(x, next));
      },
    };
  }

  function reaverController(): NpcController {
    return {
      tick(n, c) {
        if (n.dead) {
          if (c.now >= (deaths.get(n.index) ?? Infinity) + REAVER_DESPAWN) c.despawnNpc(n);
          return;
        }
        if (c.world.player.dead || c.now < (reaverNext.get(n.index) ?? Infinity)) return;
        reaverNext.set(n.index, c.now + n.spawn.combat.attackSpeed);
        c.face(n, PLAYER);
        c.playSeq(refOf(n), SEQ.reaverAttack);
        const end = Math.max(REAVER_FLIGHT.min, REAVER_FLIGHT.base + REAVER_FLIGHT.perTile * cheb(n.tile, c.world.player.tile));
        c.projectile({
          spotAnimId: SPOT.reaverRush, source: refOf(n), sourceTile: n.tile, target: PLAYER, startCycle: REAVER_FLIGHT.start, endCycle: end,
          startHeight: REAVER_FLIGHT.startHeight, endHeight: REAVER_FLIGHT.endHeight, slope: REAVER_FLIGHT.slope, progress: REAVER_FLIGHT.progress,
        });
        const land = c.now + hitTicks(end);
        c.queueHit({
          source: refOf(n), target: PLAYER, style: 'magic', maxHit: MAX_HIT.reaver, prayerTick: land, applyTick: land, accuracy: 'roll',
          blockedByPrayer: true, capped: true, label: 'Blood Reaver',
        });
      },
      // W: hitting a reaver Nex summoned heals the player half the damage.
      onHit(_n, damage, _before, c) {
        if (damage > 1) c.healPlayer(Math.floor(damage / 2), false);
      },
      onDeath(n, c) {
        deaths.set(n.index, c.now);
        c.playSeq(refOf(n), SEQ.reaverDeath);
        c.soundAt(n.tile, SOUND.reaverDeath[0], SOUND.reaverDeath[1]);
        s.reavers = s.reavers.filter((r) => r !== n);
      },
    };
  }

  controllers.set(nex.index, nexController);

  // ---- start ----

  function jumpTo(c: EncounterContext, p: Phase) {
    queue = [];
    for (const tile of s.prison) {
      c.setLocClickable({ id: LOC.prison, tile }, false);
      c.removeLoc(tile, LOC_SHAPE);
    }
    s.prison = [];
    killReavers(c, false);
    s.wrathTick = null;
    const i = phaseIndex(p);
    for (const [k, m] of [...s.mages]) {
      if (MAGES.indexOf(k) < i) {
        if (!m.dead) c.despawnNpc(m);
        s.mages.delete(k);
      }
    }
    MAGES.forEach((m, k) => {
      if (k >= i && !s.mages.has(m)) spawnMage(c, m);
    });
    if (nex.spawn.npcId !== NPC.nex) form(c, NPC.nex);
    s.curse = 'none';
    c.setNpcAttackable(nex, true);
    c.moveNpc(nex, CENTRE_SW, 'teleport');
    c.setTarget(nex, PLAYER);
    c.setNpcHp(nex, i === 0 ? nex.maxHp : THRESHOLD[i - 1]!);
    startPhase(c, p);
  }

  function intro(c: EncounterContext) {
    const t0 = c.now;
    c.say(nex, SAY.atLast);
    c.playSeq(refOf(nex), SEQ.blast);
    c.soundAt(centreOf(nex), SOUND.atLast[0], SOUND.atLast[1]);
    MAGES.forEach((m, k) => {
      at(c, t0 + INTRO.mages[k]!, (x) => {
        x.say(nex, `${mageSpawn(m).name}!`);
        x.faceAngle(nex, INTRO_FACE[k]!);
        x.playSeq(refOf(nex), k % 2 === 0 ? SEQ.cast : SEQ.castAlt);
        const snd = k % 2 === 0 ? SOUND.introCast : SOUND.introCastAlt;
        x.soundAt(centreOf(nex), snd[0], snd[1]);
        const n = spawnMage(x, m);
        x.spotAnim(refOf(n), SPOT.mageTeleport, 0);
        x.soundAt(n.tile, SOUND.mageSpawn[0], SOUND.mageSpawn[1]);
        leech(x, n);
      });
    });
    at(c, t0 + INTRO.fill, (x) => {
      form(x, NPC.nex);
      x.setNpcAttackable(nex, true);
      x.setTarget(nex, PLAYER);
      x.face(nex, PLAYER);
      introImmuneUntil = x.now + INTRO_IMMUNE;
      startPhase(x, 'smoke');
    });
  }

  if (o.start === 'smoke' && o.intro) intro(ctx);
  else jumpTo(ctx, o.start);

  return {
    state: s,
    controller: (n) => controllers.get(n.index),
    onTickStart(c) {
      const due = queue.filter((e) => e.tick <= c.now).sort((a, b) => a.tick - b.tick);
      queue = queue.filter((e) => e.tick > c.now);
      for (const e of due) e.fn(c);
    },
    onPlayerHit(damage, _label, c, hit) {
      const fromNex = hit?.source.kind === 'npc' && hit.source.index === nex.index;
      if (fromNex && damage > 0 && s.phase === 'zaros' && s.curse === 'soulSplit' && !nex.dead) {
        soulSplitProjectile(c, nex);
        at(c, c.now + SOUL_SPLIT_DELAY, (x) => healNex(x, damage));
      }
    },
    onPlayerAttack(target, c) {
      if (target === nex && c.now <= introImmuneUntil) {
        s.immuneHits++;
        c.message(MSG.nexImmune);
      }
    },
    onPacket(packet, c) {
      // The trapped player clicking their own prison: refused, nothing breaks (solo, every click is the victim's).
      if (packet.kind !== 'oploc' || packet.id !== LOC.prison) return false;
      if (s.prison.some((t) => t.x === packet.x && t.y === packet.y)) c.message(MSG.frozenStuck);
      return true;
    },
    status(c) {
      if (c.world.player.dead) return 'lost';
      return s.wonTick !== null && c.now >= s.wonTick ? 'won' : 'running';
    },
    practice(id, c) {
      if (id === 'special') s.forceSpecial = true;
      else if (id === 'heal' && !nex.dead) c.setNpcHp(nex, nex.maxHp);
      else if (id === 'drag' && !nex.dead && s.phase !== 'intro' && s.wrathTick === null) drag(c);
      else if ((PHASES as readonly string[]).includes(id)) {
        c.placePlayer(PLAYER_START);
        jumpTo(c, id as Phase);
      }
    },
  };
}

/** Soul split's projectile from the player to her (R 2009: cycles 0 -> 60, heights 120 -> 190, slope 5). */
function soulSplitProjectile(c: EncounterContext, nex: NpcState): void {
  c.projectile({
    spotAnimId: SPOT.soulSplit, source: PLAYER, sourceTile: c.world.player.tile, target: refOf(nex), startCycle: 0, endCycle: 60,
    startHeight: 120, endHeight: 190, slope: 5, progress: 0,
  });
}
