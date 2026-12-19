// The running Great Olm fight (docs/bosses/olm.md 9): rises, the 4-tick head clock with its turns and catch-up,
// autos, spheres, phase specials, claw specials, the clench, crystal rain, the final stand and the kill.

import type {
  ActorRef, CombatStyle, EncounterContext, EncounterInstance, EncounterOptions, HitSpec, InputPacket, NpcController, NpcState, Prayer, Tile,
} from '../../shared';
import {
  ACID_DRIP, ACID_POOL, ACID_SPRAY, AUTO_PROJ, BOMB, BURN_MSG, BURST, BURST_MSG, CHAMBER, CHEST, CLAW_DEATH, CLAW_SEQ, CLENCH,
  DEEP_BURN, DRIP_MSG, ELECTROCUTED_SEQ, FALL, FALLING, FALLING_MSG, FALL_RAIN_FROM, FINAL_STAND_AFTER, FIRE_MSG, FIRE_WALL,
  FIRST_ACTION, FIRST_RISE, HEAD_HEAL_AFTER, HEAD_SEQ, HEAL_SIGN, IDLE_REFRESH, KILL_EXIT, LIGHTNING, LIGHTNING_MSG, LOC,
  MAX_HIT, MITIGATED_BY, MITIGATION, MSG, PARTS, PHASE_SPECIAL, PLAYER_START, POOL_SHAPE, POWERS, POWER_MESSAGE, PRAYED_SHARE,
  RAIN, RANDOM_AREA, REGROW_TICKS, RISE, RISES, ROTATION, ROTATION_LAST, SIGN_IDLE, SIPHON, SIPHON_MSG, SLOT, SOUND, SOURCE,
  SPHERE, SPHERE_CHANCE, SPHERE_FLIGHTS, SPOT, SPOT_HEIGHT, START_HEIGHT, STYLE_SWITCH, SWAP, SWAP_MSG, AROUND, EXIT,
  LAUNCH_SOUND_DELAY, SOUND_RANGE, cheb, dyingSpawn, fireSpawn, fireSpreadSlope,
  inChamber, partSpawn, splatDelay, zoneRange, type ClawSpecial, type Facing, type Part, type Power, type Side,
} from './data';
import { FINISH_TOGETHER_HP, acrossTile, flankFor, mageTankTile, meleeThumb, northFlank, roleFor, roleTile, runnerFacing, spawnTeam, teamTurn, type Teammate } from './trio';

const PLAYER: ActorRef = { kind: 'player', pid: 0 };
/** Projectile source with no actor: the renderer draws it from sourceTile (the recorded launch tile). */
const NO_ACTOR: ActorRef = { kind: 'npc', index: -1 };
const CLAW_NAME: Record<ClawSpecial, string> = { burst: 'Crystal burst', lightning: 'Lightning', swap: 'Portals', heal: 'Healing hand' };
const refOf = (n: NpcState): ActorRef => ({ kind: 'npc', index: n.index });
const same = (a: Tile, b: Tile): boolean => a.x === b.x && a.y === b.y && a.plane === b.plane;
const keyOf = (p: Tile): string => `${p.x},${p.y}`;
const PROTECT: readonly Prayer[] = ['protect_from_magic', 'protect_from_missiles', 'protect_from_melee'];
type OlmTarget = NpcState | 'player';
const targetRef = (target: OlmTarget): ActorRef => target === 'player' ? PLAYER : refOf(target);
const targetTile = (c: EncounterContext, target: OlmTarget): Tile => target === 'player' ? c.world.player.tile : target.tile;

export type PhaseSpecial = 'acidSpray' | 'acidDrip' | 'fireWall' | 'deepBurn' | 'fallingCrystals' | 'crystalBombs' | 'siphon';
const POWER_SPECIALS: { readonly [P in Power]: readonly PhaseSpecial[] } = {
  acid: ['acidSpray', 'acidDrip'], flame: ['fireWall', 'deepBurn'], crystal: ['fallingCrystals', 'crystalBombs'],
};

export interface OlmOptions {
  readonly autos: boolean;
  readonly clawSpecials: boolean;
  readonly phaseSpecials: boolean;
  readonly spheres: boolean;
  readonly rain: boolean;
  readonly clench: boolean;
  readonly firstSide: 'Random' | 'West' | 'East';
  readonly firstPower: 'Random' | 'Acid' | 'Flame' | 'Crystal';
}

export function readOptions(o: EncounterOptions): OlmOptions {
  const side = o.firstSide === 'Random' || o.firstSide === 'East' ? o.firstSide : 'West';
  const power = o.firstPower === 'Acid' || o.firstPower === 'Flame' || o.firstPower === 'Crystal' ? o.firstPower : 'Random';
  return {
    autos: o.olmAutos !== false, clawSpecials: o.clawSpecials !== false, phaseSpecials: o.phaseSpecials !== false,
    spheres: o.spheres !== false, rain: o.crystalRain !== false, clench: o.clench !== false, firstSide: side, firstPower: power,
  };
}

export interface Bolt { readonly tiles: readonly Tile[]; readonly start: number; readonly first: number }
export interface Timed { readonly tile: Tile; readonly at: number }

/** Everything the tests read. */
export interface OlmState {
  /** 0-based rise; RISES - 1 = the last claw phase (then the final stand). */
  rise: number;
  side: Side;
  /** This rise's power; null = all (last rise and final stand). */
  power: Power | null;
  riseTick: number;
  /** First head action; slot k = firstAction + 4k. */
  firstAction: number;
  stage: 'waiting' | 'rising' | 'fight' | 'fallen' | 'final' | 'dead';
  head: NpcState | null;
  left: NpcState | null;
  right: NpcState | null;
  leftDead: boolean;
  rightDead: boolean;
  facing: Facing;
  /** Side of the auto immediately before a claw special. */
  trioSet: Facing;
  /** The skipper leaves this zone after the auto has launched. */
  trioSkip: Facing;
  teamSwap: { pair: readonly OlmTarget[]; meet: Tile; at: number } | null;
  style: 'magic' | 'ranged';
  catchUp: boolean;
  rotation: number;
  nextSpecialSlot: number;
  specialWaiting: boolean;
  clench: { start: number } | null;
  leftHits: { tick: number; damage: number }[];
  clawHit: { left: boolean; right: boolean };
  attacks: number;
  sinceSpecial: number;
  used: Set<PhaseSpecial>;
  lastSphere: boolean;
  headPending: number;
  lastHeadHit: number;
  heal: { from: number; until: number } | null;
  regrow: { part: 'left' | 'right'; at: number; dying: NpcState | null } | null;
  won: boolean;
  wonTick: number;
  forced: 'sphere' | 'phase' | null;
  lastAnim: { [P in Part]: number };
  // hazards
  pools: Map<string, { tile: Tile; from: number; until: number }>;
  bursts: { tile: Tile; large: number }[];
  bolts: Bolt[];
  portal: { tile: Tile; from: number; at: number } | null;
  burn: { start: number; count: number } | null;
  drip: { until: number; target: OlmTarget } | null;
  falling: Timed[];
  fallingTarget: number;
  rain: Timed[];
  bombs: { tile: Tile; land: number; at: number }[];
  siphon: { tiles: Tile[]; at: number } | null;
  fires: NpcState[];
  fireTrap: { row: number; until: number } | null;
  /** Fire wall tiles blocked (from the wall tick to its end). */
  walls: Tile[];
  /** Pending hits on the player: the tick their prayer is read. */
  prayers: { tick: number; prayer: Prayer }[];
  log: { tick: number; what: string }[];
}

export function createFight(ctx: EncounterContext): EncounterInstance & { readonly state: OlmState } {
  const opts = readOptions(ctx.options);
  const role = roleFor(ctx.options);
  const skippingFlank = ctx.options.trioSet === 'Melee' || (ctx.options.trioSet !== 'Mage' && role === 'Melee') ? 'L' : 'R';
  const s: OlmState = {
    rise: 0, side: 'W', power: null, riseTick: -1, firstAction: Infinity, stage: 'waiting', head: null, left: null, right: null,
    leftDead: false, rightDead: false, facing: 'F', trioSet: 'F', trioSkip: 'F', teamSwap: null, style: 'magic', catchUp: false, rotation: 0, nextSpecialSlot: 3,
    specialWaiting: false, clench: null, leftHits: [], clawHit: { left: false, right: false }, attacks: 0, sinceSpecial: 0,
    used: new Set(), lastSphere: false, headPending: 0, lastHeadHit: -1, heal: null, regrow: null, won: false, wonTick: -1,
    forced: null, lastAnim: { head: -1, left: -1, right: -1 }, pools: new Map(), bursts: [], bolts: [], portal: null, burn: null,
    drip: null, falling: [], fallingTarget: -1, rain: [], bombs: [], siphon: null, fires: [], fireTrap: null, walls: [], prayers: [], log: [],
  };
  let team: Teammate[] = [];
  let gen = 0;
  let schedule: { tick: number; gen: number; run: (c: EncounterContext) => void }[] = [];
  const at = (tick: number, run: (c: EncounterContext) => void): void => void schedule.push({ tick, gen, run });
  /** Every npc this fight spawned (practice jumps remove them all). */
  const mine = new Set<NpcState>();
  const spawn = (c: EncounterContext, sp: Parameters<EncounterContext['spawnNpc']>[0]): NpcState => {
    const n = c.spawnNpc(sp);
    mine.add(n);
    return n;
  };
  const rng = (): number => ctx.world.rng.next();
  const pickInt = (n: number): number => ctx.world.rng.int(n);
  const last = (): boolean => s.rise === RISES - 1;
  const enraged = (): boolean => last() || s.stage === 'final';
  const headSeq = () => (enraged() ? HEAD_SEQ.enraged : HEAD_SEQ.normal);
  const playerIn = (c: EncounterContext): boolean => !c.world.player.dead && inChamber(c.world.player.tile);
  const live = (n: NpcState | null): n is NpcState => !!n && !n.dead;
  const allies = () => team.filter(({ npc }) => live(npc) && inChamber(npc.tile));
  const targets = (c: EncounterContext): OlmTarget[] => [
    ...(playerIn(c) ? ['player' as const] : []), ...allies().map(({ npc }) => npc),
  ];
  const targetIn = (c: EncounterContext, target: OlmTarget): boolean => target === 'player' ? playerIn(c) : live(target) && inChamber(target.tile);
  const moveTarget = (c: EncounterContext, target: OlmTarget, tile: Tile): void =>
    target === 'player' ? c.placePlayer(tile) : c.moveNpc(target, tile, 'teleport');
  const log = (c: EncounterContext, what: string): void => void s.log.push({ tick: c.now, what });

  const anim = (c: EncounterContext, part: Part, seq: number, side: Side = s.side): void => {
    c.locAnim(PARTS[side].loc[part], seq);
    s.lastAnim[part] = c.now;
  };
  const placeLoc = (c: EncounterContext, part: Part, id: number, side: Side = s.side): void =>
    c.addLoc({ id, tile: PARTS[side].loc[part], shape: 10, rotation: PARTS[side].rot });
  const leftIdle = (): number => (s.rightDead ? CLAW_SEQ.left.gripIdle : CLAW_SEQ.left.idle);
  const idleOf = (part: Part): number => (part === 'head' ? headSeq().idle[s.facing] : part === 'left' ? leftIdle() : CLAW_SEQ.right.idle);

  /** A typeless hit now (prayer cannot touch it). */
  const hitNow = (c: EncounterContext, label: string, min: number, max: number, splat: HitSpec['splat'] = 'damage', target: OlmTarget = 'player'): void => {
    const src = live(s.head) ? refOf(s.head) : NO_ACTOR;
    c.queueHit({ source: src, target: targetRef(target), style: 'typeless', maxHit: max, minHit: min, prayerTick: c.now, applyTick: c.now, accuracy: 'always', blockedByPrayer: false, capped: false, label, splat });
  };
  const randomTile = (c: EncounterContext, avoid: Tile | null): Tile => {
    for (;;) {
      const p = { x: RANDOM_AREA.minX + pickInt(RANDOM_AREA.maxX - RANDOM_AREA.minX), y: RANDOM_AREA.minY + pickInt(RANDOM_AREA.maxY - RANDOM_AREA.minY), plane: 0 };
      if (!avoid || !same(p, avoid)) return p;
    }
  };
  const sourceTile = (): Tile => SOURCE[s.side][s.facing];
  /** Start height of a head projectile (by facing) and its launch sound. */
  const lift = (): number => START_HEIGHT[s.facing];
  const launchSound = (c: EncounterContext, id: number): void => c.sound(id, LAUNCH_SOUND_DELAY);
  /** One of the 8 tiles around a target, where a falling rock or crystal starts. */
  const aroundOf = (p: Tile): Tile => {
    const [dx, dy] = AROUND[pickInt(AROUND.length - 1)]!;
    return { x: p.x + dx, y: p.y + dy, plane: p.plane };
  };

  // ---- rises ----

  const clearHazards = (c: EncounterContext): void => {
    for (const p of s.pools.values()) c.removeLoc(p.tile, POOL_SHAPE);
    for (const b of s.bursts) c.removeLoc(b.tile, 10);
    for (const b of s.bombs) c.removeLoc(b.tile, 10);
    for (const f of s.fires) if (!f.dead) c.despawnNpc(f);
    for (const t of s.walls) c.setBlocked(t, false);
    s.pools.clear(); s.bursts = []; s.bolts = []; s.portal = null; s.burn = null; s.drip = null; s.falling = []; s.rain = [];
    s.bombs = []; s.siphon = null; s.fires = []; s.fireTrap = null; s.walls = []; s.prayers = []; s.teamSwap = null;
  };

  const resetPhase = (): void => {
    s.facing = 'F'; s.catchUp = false; s.rotation = 0; s.nextSpecialSlot = 3; s.specialWaiting = false; s.clench = null;
    s.trioSet = s.trioSkip = 'F';
    s.leftHits = []; s.clawHit = { left: false, right: false }; s.attacks = 0; s.sinceSpecial = 0; s.used = new Set();
    s.lastSphere = false; s.headPending = 0; s.heal = null; s.regrow = null; s.leftDead = false; s.rightDead = false;
  };

  const pickPower = (c: EncounterContext, prev: Power | null): Power => {
    if (prev === null && opts.firstPower !== 'Random') return opts.firstPower.toLowerCase() as Power;
    const choices = POWERS.filter((p) => p !== prev);
    return choices[pickInt(choices.length - 1)]!;
  };

  const spawnPart = (c: EncounterContext, part: Part, side: Side, spawning: boolean, attackable: boolean): NpcState => {
    const base = partSpawn(part, side, spawning, attackable);
    // Trio trial HP uses +50% of solo base per teammate. Other combat levels use the existing normal profile.
    return spawn(c, role ? { ...base, combat: { ...base.combat, hitpoints: base.combat.hitpoints * 2 } } : base);
  };

  const startRise = (c: EncounterContext, rise: number, side: Side, prevPower: Power | null): void => {
    s.rise = rise;
    s.side = side;
    s.power = last() ? null : pickPower(c, prevPower);
    s.riseTick = c.now;
    s.stage = 'rising';
    s.firstAction = c.now + (rise === 0 ? FIRST_ACTION.first : FIRST_ACTION.later);
    resetPhase();
    log(c, `rise ${rise} ${side} ${s.power ?? 'all'}`);
    // First rise too (official CM3 and solo, 3/3); the claw phase has no power and no line.
    if (s.power) c.message(POWER_MESSAGE[s.power]);
    placeLoc(c, 'head', LOC.head.spawning);
    placeLoc(c, 'left', LOC.left.spawning);
    placeLoc(c, 'right', LOC.right.spawning);
    const spawning = (['head', 'left', 'right'] as const).map((p) => spawnPart(c, p, side, true, false));
    at(c.now + RISE.anim, (cc) => {
      anim(cc, 'head', headSeq().spawn);
      anim(cc, 'left', CLAW_SEQ.left.spawn);
      anim(cc, 'right', CLAW_SEQ.right.spawn);
      cc.sound(SOUND.riseFall);
      // Protect from Magic queued for 4 ticks on each rise anim.
      s.prayers.push({ tick: cc.now + 4, prayer: 'protect_from_magic' });
    });
    at(c.now + RISE.xform, (cc) => {
      for (const n of spawning) cc.despawnNpc(n);
      s.head = spawnPart(cc, 'head', side, false, true);
      s.left = spawnPart(cc, 'left', side, false, true);
      s.right = spawnPart(cc, 'right', side, false, true);
      s.head.data.part = 'head';
      s.left.data.part = 'left';
      s.right.data.part = 'right';
      placeLoc(cc, 'head', LOC.head.alive);
      placeLoc(cc, 'left', LOC.left.alive);
      placeLoc(cc, 'right', LOC.right.alive);
      for (const p of ['head', 'left', 'right'] as const) anim(cc, p, idleOf(p));
      s.stage = 'fight';
    });
  };

  const nextSide = (): Side => (s.side === 'W' ? 'E' : 'W');

  const startFinalStand = (c: EncounterContext): void => {
    s.stage = 'final';
    s.power = null;
    c.message(MSG.finalStand);
    log(c, 'final stand');
    if (live(s.head)) c.setNpcHp(s.head, s.head.hp + s.headPending);
    s.headPending = 0;
    if (opts.rain) rainLoop(c, c.now, () => s.stage === 'final');
  };

  // ---- the head clock ----

  const inZone = (tile: Tile, f: Facing): boolean => {
    const [lo, hi] = zoneRange(s.side, f);
    return tile.y >= lo && tile.y <= hi;
  };
  const facingTargets = (c: EncounterContext): OlmTarget[] => targets(c).filter((t) => inZone(targetTile(c, t), s.facing));
  const zoneHas = (c: EncounterContext, f: Facing): boolean =>
    (playerIn(c) && inZone(c.world.player.tile, f)) || allies().some(({ npc }) => inZone(npc.tile, f));

  /** Zone pick (olm.md 5.5): middle vs the south / north halves, +1 to the half of a claw hit since the last slot. */
  const pickZone = (c: EncounterContext): Facing => {
    if (role) {
      const counts = { F: 0, L: 0, R: 0 };
      const north = northFlank(s.side);
      const south = north === 'L' ? 'R' : 'L';
      const positions = allies().map(({ npc }) => npc.tile);
      if (playerIn(c)) positions.push(c.world.player.tile);
      for (const { y } of positions) counts[y < 5740 ? south : y > 5740 ? north : 'F']++;
      const max = Math.max(counts.F, counts.L, counts.R);
      if (counts[s.facing] === max && s.facing !== 'F') return s.facing;
      const hitSide = s.clawHit.left === s.clawHit.right ? skippingFlank : s.clawHit.left ? 'L' : 'R';
      if (counts[hitSide] === max) return hitSide;
      return counts.F === max ? 'F' : counts.L > counts.R ? 'L' : 'R';
    }
    let middle = 0, south = 0, north = 0;
    if (playerIn(c)) {
      const y = c.world.player.tile.y;
      if (y > 5734 && y < 5746) middle++;
      if (y < 5740) south++;
      if (y > 5740) north++;
    }
    const leftSouth = s.side === 'E';
    if (s.clawHit.left) leftSouth ? south++ : north++;
    if (s.clawHit.right) leftSouth ? north++ : south++;
    const southFacing: Facing = leftSouth ? 'L' : 'R';
    const northFacing: Facing = leftSouth ? 'R' : 'L';
    if (middle >= south && middle >= north) return 'F';
    if (south === north) return s.facing === 'F' ? southFacing : s.facing;
    return south > north ? southFacing : northFacing;
  };

  const turn = (c: EncounterContext, to: Facing): void => {
    const seq = headSeq().turn[`${s.facing}${to}` as keyof ReturnType<typeof headSeq>['turn']];
    s.facing = to;
    anim(c, 'head', seq);
    log(c, `turn ${to}`);
    at(c.now + 2, (cc) => s.stage !== 'fallen' && anim(cc, 'head', idleOf('head')));
  };

  const slot = (c: EncounterContext): void => {
    const k = (c.now - s.firstAction) / SLOT;
    const kind = k % 2 === 0 ? 'auto' : 'odd';
    clenchCheck(c);
    const pick = pickZone(c);
    let attack = false;
    if (kind === 'auto') {
      if (zoneHas(c, s.facing)) attack = true;
      else {
        if (pick !== s.facing) turn(c, pick);
        s.catchUp = true;
      }
      if (role && s.stage === 'fight' && live(s.left) && (k + 1 === s.nextSpecialSlot || s.specialWaiting) && !s.clench) {
        s.trioSkip = attack && s.facing === skippingFlank ? skippingFlank : 'F';
        if (attack && s.facing !== s.trioSet) {
          s.trioSet = s.facing;
          log(c, s.facing === 'L' ? 'melee set' : s.facing === 'R' ? 'mage set' : 'middle set');
        }
      }
    } else {
      const turning = pick !== s.facing;
      const due = k === s.nextSpecialSlot || s.specialWaiting;
      if (due && s.stage === 'fight') clawSpecialSlot(c, k, turning && !zoneHas(c, s.facing));
      if (due) s.trioSkip = 'F';
      if (turning) turn(c, pick);
      attack = s.catchUp;
      s.catchUp = false;
    }
    if (attack) headAttack(c);
    s.clawHit = { left: false, right: false };
  };

  // ---- head attacks ----

  const phasePool = (): PhaseSpecial[] => {
    const all = s.power ? [...POWER_SPECIALS[s.power]] : POWERS.flatMap((p) => POWER_SPECIALS[p]);
    if (s.stage === 'final') all.push('siphon');
    return all;
  };

  const headAttack = (c: EncounterContext): void => {
    if (!live(s.head) || !zoneHas(c, s.facing)) return;
    const head = s.head;
    const forced = s.forced;
    s.forced = null;
    const lastChance = enraged() ? PHASE_SPECIAL.chanceLast : PHASE_SPECIAL.chance;
    const phaseOk = opts.phaseSpecials && s.attacks >= PHASE_SPECIAL.firstAfter && s.sinceSpecial >= PHASE_SPECIAL.gap;
    s.attacks++;
    s.sinceSpecial++;
    anim(c, 'head', headSeq().attack[s.facing]);
    at(c.now + 2, (cc) => s.stage !== 'fallen' && s.stage !== 'dead' && anim(cc, 'head', idleOf('head')));
    if (forced === 'phase' || (forced === null && phaseOk && rng() < lastChance)) {
      const pool = phasePool();
      let options = pool.filter((p) => !s.used.has(p));
      if (options.length === 0) {
        s.used.clear();
        options = pool;
      }
      const which = options[pickInt(options.length - 1)]!;
      s.used.add(which);
      s.sinceSpecial = 0;
      s.lastSphere = false;
      log(c, which);
      const eligible = facingTargets(c);
      const target = eligible.length > 1 ? eligible[pickInt(eligible.length - 1)]! : eligible[0]!;
      PHASE[which](c, head, target);
    } else if (forced === 'sphere' || (forced === null && opts.spheres && !s.lastSphere && rng() < SPHERE_CHANCE)) {
      s.lastSphere = true;
      sphere(c, head);
    } else {
      s.lastSphere = false;
      if (opts.autos) standardAuto(c, head);
    }
    if (rng() < STYLE_SWITCH) s.style = s.style === 'magic' ? 'ranged' : 'magic';
  };

  const maxHit = (): number => MAX_HIT[Math.min(s.rise, MAX_HIT.length - 1)]!;

  const standardAuto = (c: EncounterContext, head: NpcState): void => {
    const from = sourceTile();
    const style = s.style;
    log(c, `auto ${style}`);
    const max = maxHit();
    const protectedMax = Math.floor(max * PRAYED_SHARE);
    for (const target of facingTargets(c)) {
      const end = AUTO_PROJ.endBase + AUTO_PROJ.perTile * cheb(from, targetTile(c, target));
      c.projectile({ spotAnimId: style === 'magic' ? SPOT.magic : SPOT.ranged, source: NO_ACTOR, sourceTile: from, target: targetRef(target), startCycle: AUTO_PROJ.start, endCycle: end, startHeight: lift(), endHeight: AUTO_PROJ.endHeight, slope: AUTO_PROJ.slope, progress: AUTO_PROJ.progress });
      const apply = c.now + splatDelay(end);
      // UNVERIFIED which tick's prayer decides (2 recorded flips): read on the splat tick.
      c.queueHit({
        source: refOf(head), target: targetRef(target), style, maxHit: target === 'player' ? max : protectedMax,
        prayed: { minHit: 0, maxHit: protectedMax }, prayerTick: apply, applyTick: apply, accuracy: 'roll',
        blockedByPrayer: true, capped: false, label: `Great Olm ${style}`,
      });
      if (target === 'player') s.prayers.push({ tick: apply, prayer: style === 'magic' ? 'protect_from_magic' : 'protect_from_missiles' });
    }
    launchSound(c, style === 'magic' ? SOUND.magic : SOUND.ranged);
  };

  const sphereAt = (c: EncounterContext, head: NpcState, target: OlmTarget, index: number): void => {
    const kinds = ['magic', 'ranged', 'melee'] as const;
    const kind = kinds[pickInt(2)]!;
    const sp = SPHERE[kind];
    const flight = SPHERE_FLIGHTS[index === 0 ? 0 : 1];
    log(c, `sphere ${kind}`);
    const ref = targetRef(target);
    c.projectile({ spotAnimId: sp.spot, source: NO_ACTOR, sourceTile: sourceTile(), target: ref, startCycle: AUTO_PROJ.start, endCycle: flight.end, startHeight: lift(), endHeight: AUTO_PROJ.endHeight, slope: AUTO_PROJ.slope, progress: AUTO_PROJ.progress });
    launchSound(c, SOUND.ranged);
    at(c.now + flight.impact, (cc) => targetIn(cc, target) && cc.spotAnim(ref, sp.impact, SPOT_HEIGHT.sphereHit));
    if (target !== 'player') return;
    c.message(sp.msg);
    // Every overhead off on the cast tick (13/13), prayer halved when a protection prayer was up (85 -> 43).
    const pl = c.world.player;
    if (PROTECT.some((p) => pl.prayers.has(p))) c.drainPrayer(Math.floor(pl.prayerPoints / 2));
    for (const p of PROTECT) if (pl.prayers.has(p)) c.disablePrayer(p, c.now - 1, '');
    const dmg = Math.floor(pl.skills.hitpoints.current / 2);
    const apply = c.now + flight.hit;
    c.queueHit({ source: refOf(head), target: PLAYER, style: sp.style as CombatStyle, maxHit: dmg, minHit: dmg, prayerTick: apply, applyTick: apply, accuracy: 'always', blockedByPrayer: true, capped: false, label: `Great Olm ${kind} sphere` });
    s.prayers.push({ tick: apply, prayer: sp.style === 'magic' ? 'protect_from_magic' : sp.style === 'ranged' ? 'protect_from_missiles' : 'protect_from_melee' });
  };

  const sphere = (c: EncounterContext, head: NpcState): void => {
    for (const [index, target] of facingTargets(c).entries()) sphereAt(c, head, target, index);
  };

  // ---- phase specials (olm.md 6) ----

  const addPool = (c: EncounterContext, tile: Tile): void => {
    if (!inChamber(tile)) return;
    const k = keyOf(tile);
    const until = c.now + ACID_POOL.last[pickInt(1)]!;
    c.addLoc({ id: LOC.acidPool, tile, shape: POOL_SHAPE, rotation: 0 });
    c.soundAt(tile, SOUND.pool, SOUND_RANGE.pool);
    s.pools.set(k, { tile, from: c.now, until });
  };

  const PHASE: { readonly [K in PhaseSpecial]: (c: EncounterContext, head: NpcState, target: OlmTarget) => void } = {
    acidSpray(c, _head, target) {
      const from = sourceTile();
      const n = ACID_SPRAY.min + pickInt(ACID_SPRAY.max - ACID_SPRAY.min);
      const avoid = targetTile(c, target);
      const tiles = new Map<string, Tile>();
      while (tiles.size < n) {
        const p = randomTile(c, avoid);
        tiles.set(keyOf(p), p);
      }
      launchSound(c, SOUND.ranged);
      for (const p of tiles.values()) {
        const end = ACID_SPRAY.endBase + ACID_SPRAY.perTile * cheb(from, p);
        c.projectileToTile({ spotAnimId: SPOT.acid, source: NO_ACTOR, sourceTile: from, targetTile: p, startCycle: AUTO_PROJ.start, endCycle: end, startHeight: lift(), endHeight: 0, slope: AUTO_PROJ.slope, progress: AUTO_PROJ.progress });
        at(c.now + Math.ceil(end / 30), (cc) => addPool(cc, p));
      }
    },
    acidDrip(c, _head, target) {
      const from = sourceTile();
      const end = ACID_DRIP.endBase + ACID_DRIP.perTile * cheb(from, targetTile(c, target));
      c.projectile({ spotAnimId: SPOT.acid, source: NO_ACTOR, sourceTile: from, target: targetRef(target), startCycle: AUTO_PROJ.start, endCycle: end, startHeight: lift(), endHeight: 160, slope: 0, progress: AUTO_PROJ.progress });
      if (target === 'player') c.message(DRIP_MSG);
      launchSound(c, SOUND.ranged);
      s.drip = { until: c.now + ACID_DRIP.ticks + splatDelay(end), target };
    },
    fireWall(c, _head, target) {
      const { y } = targetTile(c, target);
      if (role && y === 5740) return;
      const rows = [y - 1, y + 1].filter((r) => r >= CHAMBER.minY && r <= CHAMBER.maxY);
      const head = sourceTile();
      const farX = s.side === 'W' ? CHAMBER.maxX : CHAMBER.minX;
      const toward = s.side === 'W' ? -1 : 1;
      launchSound(c, SOUND.fireWall);
      const span = CHAMBER.maxX - CHAMBER.minX;
      for (const r of rows) {
        const far = { x: farX, y: r, plane: 0 };
        c.projectileToTile({ spotAnimId: SPOT.fireCast, source: NO_ACTOR, sourceTile: head, targetTile: far, startCycle: AUTO_PROJ.start, endCycle: FIRE_WALL.castEnd, startHeight: lift(), endHeight: 0, slope: AUTO_PROJ.slope, progress: 0 });
        for (let i = 1; i <= span; i++) {
          const to = { x: farX + toward * i, y: r, plane: 0 };
          c.projectileToTile({ spotAnimId: SPOT.fireSpread, source: NO_ACTOR, sourceTile: far, targetTile: to, startCycle: FIRE_WALL.spreadStart, endCycle: FIRE_WALL.spreadEnd, startHeight: 0, endHeight: 0, slope: fireSpreadSlope(i, span), progress: 0 });
        }
      }
      const wall = c.now + (rng() < FIRE_WALL.wallOdds ? FIRE_WALL.wall[0] : FIRE_WALL.wall[1]);
      const trap = { row: y, until: wall + FIRE_WALL.end };
      s.fireTrap = trap;
      const tiles = rows.flatMap((r) => Array.from({ length: span + 1 }, (_, i) => ({ x: CHAMBER.minX + i, y: r, plane: 0 })));
      at(wall, (cc) => {
        for (const victim of targets(cc)) {
          const tile = targetTile(cc, victim);
          if (!rows.includes(tile.y)) continue;
          // Out a row, away from the trapped row (2/2).
          const out = { ...tile, y: tile.y + (tile.y < y ? -1 : 1) };
          if (victim === 'player') cc.message(FIRE_MSG.leap);
          hitNow(cc, 'Great Olm fire wall', FIRE_WALL.leap[0], FIRE_WALL.leap[1], 'damage', victim);
          if (inChamber(out)) moveTarget(cc, victim, out);
        }
        for (const t of tiles) cc.setBlocked(t, true);
        s.walls.push(...tiles);
      });
      at(wall + FIRE_WALL.fires, (cc) => {
        for (const t of tiles) s.fires.push(spawn(cc, fireSpawn(t)));
      });
      at(wall + FIRE_WALL.end, (cc) => {
        for (const victim of targets(cc)) {
          if (rows.length !== 2 || targetTile(cc, victim).y !== y) continue;
          if (victim === 'player') cc.message(FIRE_MSG.scorch);
          hitNow(cc, 'Great Olm fire wall', FIRE_WALL.scorchMin, FIRE_WALL.scorchMax, 'damage', victim);
        }
        for (const f of s.fires) if (!f.dead) cc.despawnNpc(f);
        for (const t of s.walls) cc.setBlocked(t, false);
        s.fires = [];
        if (s.fireTrap === trap) s.fireTrap = null;
        s.walls = [];
      });
    },
    deepBurn(c, _head, target) {
      const from = sourceTile();
      const end = DEEP_BURN.endBase + DEEP_BURN.perTile * cheb(from, targetTile(c, target));
      const land = c.now + Math.max(1, splatDelay(end));
      const ref = targetRef(target);
      c.projectile({ spotAnimId: SPOT.burn, source: NO_ACTOR, sourceTile: from, target: ref, startCycle: AUTO_PROJ.start, endCycle: end, startHeight: lift(), endHeight: 160, slope: 0, progress: AUTO_PROJ.progress });
      c.sound(SOUND.burn);
      // The burn counts 45 + flight from the cast.
      if (target === 'player') {
        s.burn = { start: c.now, count: 45 + (land - c.now) };
        at(land, (cc) => cc.message(BURN_MSG.on));
        at(land + DEEP_BURN.every * (DEEP_BURN.times - 1), (cc) => cc.message(BURN_MSG.off));
      }
      for (let i = 0; i < DEEP_BURN.times; i++) {
        at(land + DEEP_BURN.every * i, (cc) => cc.spotAnim(ref, SPOT.burnOn, SPOT_HEIGHT.burnOn));
        at(land + DEEP_BURN.every * i + 1, (cc) => hitNow(cc, 'Great Olm deep burn', DEEP_BURN.damage, DEEP_BURN.damage, 'damage', target));
      }
    },
    fallingCrystals(c, _head, target) {
      launchSound(c, SOUND.cry);
      c.message(FALLING_MSG.cry);
      if (target === 'player') c.message(FALLING_MSG.target);
      const first = 1 + pickInt(1);
      if (target === 'player') s.fallingTarget = c.now + 23;
      for (let g = 0; g <= 22; g += 2) at(c.now + g, (cc) => cc.spotAnim(targetRef(target), SPOT.targetGlow, 0));
      for (let i = 0; i < FALLING.drops; i++) {
        at(c.now + first + FALLING.every * i, (cc) => {
          if (!targetIn(cc, target)) return;
          const tile = targetTile(cc, target);
          cc.projectileToTile({ spotAnimId: SPOT.fallingCrystal, source: NO_ACTOR, sourceTile: aroundOf(tile), targetTile: tile, startCycle: 0, endCycle: FALLING.endCycle, startHeight: FALLING.startHeight, endHeight: 0, slope: FALLING.slope, progress: FALLING.progress });
          const landAt = cc.now + FALLING.land;
          s.falling.push({ tile, at: landAt });
          at(landAt, (c3) => {
            c3.mapAnim(tile, SPOT.fallingShatter, SPOT_HEIGHT.fallingShatter);
            c3.soundAt(tile, SOUND.shatter, SOUND_RANGE.fallingShatter);
            s.falling = s.falling.filter((f) => !(f.at === landAt && same(f.tile, tile)));
            for (const victim of targets(c3)) {
              if (!same(targetTile(c3, victim), tile)) continue;
              if (victim === 'player') c3.message(FALLING_MSG.hit);
              hitNow(c3, 'Great Olm falling crystal', FALLING.min, FALLING.max, 'damage', victim);
            }
          });
        });
      }
    },
    crystalBombs(c, _head, target) {
      const from = sourceTile();
      const n = BOMB.min + pickInt(BOMB.max - BOMB.min);
      const avoid = targetTile(c, target);
      const explode = c.now + BOMB.explode;
      for (let i = 0; i < n; i++) {
        const p = randomTile(c, avoid);
        const end = BOMB.endBase + BOMB.perTile * cheb(from, p);
        const land = c.now + Math.ceil(end / 30);
        c.projectileToTile({ spotAnimId: SPOT.crystalRock, source: NO_ACTOR, sourceTile: from, targetTile: p, startCycle: AUTO_PROJ.start, endCycle: end, startHeight: lift(), endHeight: 0, slope: AUTO_PROJ.slope, progress: AUTO_PROJ.progress });
        c.soundAt(p, SOUND.bombTick, SOUND_RANGE.bomb, end);
        s.bombs.push({ tile: p, land, at: explode });
        at(land, (cc) => cc.addLoc({ id: LOC.bomb, tile: p, shape: 10, rotation: 0 }));
        at(explode, (cc) => {
          cc.removeLoc(p, 10);
          cc.mapAnim(p, SPOT.bombExplode, SPOT_HEIGHT.bombExplode);
          cc.soundAt(p, SOUND.explode, SOUND_RANGE.bomb);
          s.bombs = s.bombs.filter((b) => !(b.at === explode && same(b.tile, p)));
          for (const victim of targets(cc)) {
            const d = cheb(targetTile(cc, victim), p);
            if (d > BOMB.radius) continue;
            const dmg = BOMB.perRing * (BOMB.radius + 1 - d);
            hitNow(cc, 'Great Olm crystal bomb', dmg, dmg, 'damage', victim);
          }
        });
      }
    },
    siphon(c, head) {
      c.message(SIPHON_MSG.cast);
      const from = sourceTile();
      const a = randomTile(c, null);
      let b = randomTile(c, a);
      while (same(a, b)) b = randomTile(c, a);
      const tiles = [a, b];
      const sap = c.now + SIPHON.sap;
      s.siphon = { tiles, at: sap };
      launchSound(c, SOUND.ranged);
      const repeats = SIPHON.repeats[pickInt(1)]!;
      for (const p of tiles) {
        const end = SIPHON.endBase + SIPHON.perTile * cheb(from, p);
        c.projectileToTile({ spotAnimId: SPOT.siphon, source: NO_ACTOR, sourceTile: from, targetTile: p, startCycle: AUTO_PROJ.start, endCycle: end, startHeight: lift(), endHeight: 0, slope: AUTO_PROJ.slope, progress: AUTO_PROJ.progress });
        c.mapAnim(p, SPOT.siphonPool, 0, end);
        for (const d of repeats) at(c.now + d, (cc) => cc.mapAnim(p, SPOT.siphonPool, 0));
      }
      at(sap, (cc) => {
        s.siphon = null;
        let total = 0;
        for (const victim of targets(cc)) {
          if (tiles.some((t) => same(t, targetTile(cc, victim)))) continue;
          const dmg = SIPHON.min + pickInt(SIPHON.max - SIPHON.min);
          if (victim === 'player') cc.message(SIPHON_MSG.sap);
          hitNow(cc, 'Great Olm life siphon', dmg, dmg, 'damage', victim);
          total += dmg;
        }
        if (total > 0 && live(head)) cc.heal(head, SIPHON.heal * total, true);
      });
    },
  };

  // ---- claw specials (olm.md 7) ----

  const rotation = (): readonly ClawSpecial[] => (last() ? ROTATION_LAST : ROTATION);

  /** A special slot (or the next odd slot of a waiting special). `consumed`: the head turns away from an empty zone. */
  const clawSpecialSlot = (c: EncounterContext, k: number, consumed: boolean): void => {
    if (!live(s.left) || s.leftDead) return;
    if (s.clench) {
      s.specialWaiting = true;
      return;
    }
    const which = rotation()[s.rotation % rotation().length]!;
    s.rotation++;
    s.specialWaiting = false;
    s.nextSpecialSlot = k + 4;
    if (consumed) {
      log(c, `${which} consumed`);
      return;
    }
    log(c, which);
    if (opts.clawSpecials) CLAW[which](c);
  };

  const sign = (c: EncounterContext, normal: number, grip: number, hold = SIGN_IDLE): void => {
    anim(c, 'left', s.rightDead ? grip : normal);
    c.sound(SOUND.sign);
    at(c.now + hold, (cc) => live(s.left) && !s.clench && anim(cc, 'left', leftIdle()));
  };

  const shove = (c: EncounterContext, p: Tile, target: OlmTarget): void => {
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
    const start = pickInt(3);
    for (let i = 0; i < 4; i++) {
      const [dx, dy] = dirs[(start + i) % 4]!;
      const to = { x: p.x + dx, y: p.y + dy, plane: p.plane };
      if (inChamber(to) && c.world.collision.canStep({ ...p, size: 1 }, dx, dy)) {
        moveTarget(c, target, to);
        return;
      }
    }
  };

  const CLAW: { readonly [K in ClawSpecial]: (c: EncounterContext) => void } = {
    burst(c) {
      sign(c, CLAW_SEQ.left.burst, CLAW_SEQ.left.gripBurst);
      const tiles = new Map(targets(c).map((target) => {
        const tile = targetTile(c, target);
        return [keyOf(tile), tile];
      }));
      for (const p of tiles.values()) {
        const large = c.now + BURST.large[pickInt(1)]!;
        c.addLoc({ id: LOC.burstSmall, tile: p, shape: 10, rotation: 0 });
        s.bursts.push({ tile: p, large });
        at(large, (cc) => {
          cc.addLoc({ id: LOC.burstLarge, tile: p, shape: 10, rotation: 0 });
          for (const victim of targets(cc)) {
            if (!same(targetTile(cc, victim), p)) continue;
            if (victim === 'player') cc.message(BURST_MSG);
            hitNow(cc, 'Great Olm crystal burst', BURST.min, BURST.max, 'damage', victim);
            shove(cc, p, victim);
          }
        });
        at(large + 1, (cc) => {
          cc.removeLoc(p, 10);
          cc.mapAnim(p, SPOT.burstShatter, 0);
          cc.soundAt(p, SOUND.shatter, SOUND_RANGE.burstShatter);
          s.bursts = s.bursts.filter((b) => !(b.large === large && same(b.tile, p)));
        });
      }
    },
    lightning(c) {
      sign(c, CLAW_SEQ.left.lightning, CLAW_SEQ.left.gripLightning);
      const n = LIGHTNING.min + pickInt(LIGHTNING.max - LIGHTNING.min);
      const cols: number[] = [];
      while (cols.length < n) {
        const x = CHAMBER.minX + pickInt(CHAMBER.maxX - CHAMBER.minX);
        if (!cols.includes(x)) cols.push(x);
      }
      for (const x of cols) {
        const north = pickInt(1) === 1;
        const startY = north ? CHAMBER.maxY - pickInt(1) : CHAMBER.minY + pickInt(1);
        const tiles: Tile[] = [];
        for (let y = startY; north ? y >= CHAMBER.minY : y <= CHAMBER.maxY; y += north ? -1 : 1) tiles.push({ x, y, plane: 0 });
        const bolt: Bolt = { tiles, start: c.now, first: 1 + pickInt(1) };
        s.bolts.push(bolt);
        const ticks = tiles.length - bolt.first + 1;
        for (let j = 0; j < ticks; j++) {
          at(c.now + j, (cc) => {
            const now = j === 0 ? tiles.slice(0, bolt.first) : [tiles[bolt.first + j - 1]!];
            for (const t of now) {
              cc.mapAnim(t, SPOT.lightning, 0);
              cc.soundAt(t, SOUND.lightning, SOUND_RANGE.lightning);
              if (same(cc.world.player.tile, t) && !cc.world.player.dead) electrocute(cc);
              for (const mate of allies()) {
                if (!same(mate.npc.tile, t)) continue;
                mate.boundUntil = cc.now + LIGHTNING.lock;
                cc.playSeq(refOf(mate.npc), ELECTROCUTED_SEQ);
                hitNow(cc, 'Great Olm lightning', 0, LIGHTNING.maxHit, 'damage', mate.npc);
              }
            }
            if (j === ticks - 1) s.bolts = s.bolts.filter((b) => b !== bolt);
          });
        }
      }
    },
    swap(c) {
      sign(c, CLAW_SEQ.left.swap, CLAW_SEQ.left.gripSwap);
      if (role && targets(c).length > 1) {
        pairedSwap(c);
        return;
      }
      if (!playerIn(c)) return;
      c.message(SWAP_MSG.start);
      const portal = role ? meleeThumb(s.side) : randomTile(c, null);
      const tp = c.now + SWAP.teleport;
      s.portal = { tile: portal, from: c.now + SWAP.portalFrom, at: tp };
      for (let i = 0; i <= SWAP.teleport; i += 2) at(c.now + i, (cc) => cc.spotAnim(PLAYER, SPOT.portal, 0));
      for (let i = SWAP.portalFrom; i <= SWAP.teleport; i += 2) at(c.now + i, (cc) => cc.mapAnim(portal, SPOT.portal, 0));
      at(tp, (cc) => {
        s.portal = null;
        const p = cc.world.player.tile;
        if (cc.world.player.dead) return;
        if (same(p, portal)) {
          cc.message(SWAP_MSG.none);
          return;
        }
        const moved = cheb(p, portal);
        cc.message(SWAP_MSG.moved);
        cc.placePlayer(portal);
        cc.spotAnim(PLAYER, SPOT.teleport, 0);
        cc.sound(SOUND.swap);
        const dmg = Math.min(SWAP.maxDamage, SWAP.perTile * moved);
        at(tp + 1, (c3) => hitNow(c3, 'Great Olm swap', dmg, dmg));
      });
    },
    heal(c) {
      sign(c, CLAW_SEQ.left.heal, CLAW_SEQ.left.heal, HEAL_SIGN);
      s.heal = { from: c.now + 1, until: c.now + HEAL_SIGN };
    },
  };

  const pairedSwap = (c: EncounterContext): void => {
    const candidates = targets(c);
    const first = candidates.splice(pickInt(candidates.length - 1), 1)[0]!;
    const second = candidates[pickInt(candidates.length - 1)]!;
    const pair = [first, second];
    const meet = meleeThumb(s.side);
    const teleport = c.now + SWAP.teleport;
    s.teamSwap = { pair, meet, at: teleport };
    if (pair.includes('player')) c.message('Meet your portal partner at the melee thumb.');
    for (let i = 0; i <= SWAP.teleport; i += 2) {
      at(c.now + i, (cc) => {
        for (const target of pair) cc.spotAnim(targetRef(target), SPOT.portal, 0);
      });
    }
    at(teleport, (cc) => {
      s.teamSwap = null;
      if (!targetIn(cc, first) || !targetIn(cc, second)) return;
      const a = targetTile(cc, first);
      const b = targetTile(cc, second);
      if (same(a, b)) {
        if (pair.includes('player')) cc.message(SWAP_MSG.none);
        return;
      }
      moveTarget(cc, first, b);
      moveTarget(cc, second, a);
      cc.sound(SOUND.swap);
      const damage = Math.min(SWAP.maxDamage, SWAP.perTile * cheb(a, b));
      for (const target of pair) {
        cc.spotAnim(targetRef(target), SPOT.teleport, 0);
        at(cc.now + 1, (c3) => hitNow(c3, 'Great Olm swap', damage, damage, 'damage', target));
      }
    });
  };

  const electrocute = (c: EncounterContext): void => {
    c.message(LIGHTNING_MSG.hit);
    c.message(LIGHTNING_MSG.injured);
    hitNow(c, 'Great Olm lightning', 0, LIGHTNING.maxHit);
    c.playSeq(PLAYER, ELECTROCUTED_SEQ);
    // UNVERIFIED lengths: refusals were recorded up to +7; 8 ticks assumed.
    for (const p of PROTECT) c.disablePrayer(p, c.now + LIGHTNING.lock, LIGHTNING_MSG.refuse);
    c.holdPlayer(c.now + LIGHTNING.bind, false);
  };

  // ---- clench (olm.md 7.5) ----

  const clenchCheck = (c: EncounterContext): void => {
    if (!opts.clench || s.clench || last() || s.stage !== 'fight' || !live(s.left) || !live(s.right) || s.rightDead) return;
    s.leftHits = s.leftHits.filter((h) => h.tick > c.now - CLENCH.window);
    const sum = s.leftHits.reduce((a, h) => a + h.damage, 0);
    if (sum < Math.ceil(s.left.maxHp * CLENCH.share)) return;
    const clench = { start: c.now };
    s.clench = clench;
    log(c, 'clench');
    anim(c, 'left', CLAW_SEQ.left.clench);
    c.message(MSG.clench);
    at(c.now + CLENCH.clenchedIdle, (cc) => s.clench === clench && anim(cc, 'left', CLAW_SEQ.left.clenchedIdle));
    at(c.now + CLENCH.unclench, (cc) => s.clench === clench && anim(cc, 'left', CLAW_SEQ.left.unclench));
    at(c.now + CLENCH.idle, (cc) => {
      if (s.clench !== clench) return;
      s.clench = null;
      s.leftHits = [];
      if (live(s.left)) anim(cc, 'left', leftIdle());
    });
  };

  // ---- crystal rain (olm.md 8) ----

  const rainDrop = (c: EncounterContext, tile: Tile): void => {
    c.mapAnim(tile, SPOT.rainShadow, 0);
    c.projectileToTile({ spotAnimId: SPOT.crystalRock, source: NO_ACTOR, sourceTile: aroundOf(tile), targetTile: tile, startCycle: 0, endCycle: RAIN.endCycle, startHeight: RAIN.startHeight, endHeight: 0, slope: RAIN.slope, progress: RAIN.progress });
    c.sound(SOUND.rain);
    const land = c.now + RAIN.land;
    s.rain.push({ tile, at: land });
    at(land, (cc) => {
      cc.mapAnim(tile, SPOT.rainExplode, SPOT_HEIGHT.rainExplode);
      cc.soundAt(tile, SOUND.explode, SOUND_RANGE.rainExplode);
      s.rain = s.rain.filter((r) => !(r.at === land && same(r.tile, tile)));
      for (const victim of targets(cc)) {
        const d = cheb(targetTile(cc, victim), tile);
        if (d === 0) hitNow(cc, 'Great Olm falling crystal', RAIN.direct[0], RAIN.direct[1], 'damage', victim);
        else if (d === 1) hitNow(cc, 'Great Olm falling crystal', RAIN.splash[0], RAIN.splash[1], 'damage', victim);
      }
    });
  };

  /** Drops every 2 ticks from `from` while `until()` holds: the player's tile, then random tiles, alternating. */
  const rainLoop = (c: EncounterContext, from: number, until: () => boolean): void => {
    let aimed = true;
    const step = (tick: number): void => at(tick, (cc) => {
      if (!until()) return;
      if (aimed) {
        const eligible = targets(cc);
        if (eligible.length) {
          const target = eligible.length > 1 ? eligible[pickInt(eligible.length - 1)]! : eligible[0]!;
          rainDrop(cc, targetTile(cc, target));
        }
      } else {
        for (let i = 0; i < RAIN.random; i++) rainDrop(cc, randomTile(cc, null));
      }
      aimed = !aimed;
      step(tick + RAIN.every);
    });
    step(from);
  };

  // ---- deaths ----

  const fall = (c: EncounterContext): void => {
    s.stage = 'fallen';
    log(c, 'fall');
    anim(c, 'head', HEAD_SEQ.fall);
    c.sound(SOUND.riseFall);
    if (s.head) c.despawnNpc(s.head);
    s.head = null;
    s.prayers = [];
    const side = s.side;
    const fallTick = c.now;
    at(fallTick + FALL.cave, (cc) => placeLoc(cc, 'head', LOC.head.cave, side));
    if (opts.rain) {
      const endAt = fallTick + FALL.nextRise;
      rainLoop(c, fallTick + FALL_RAIN_FROM, () => s.stage === 'fallen' && ctx.world.tick <= endAt);
    }
    const power = s.power;
    at(fallTick + FALL.nextRise, (cc) => startRise(cc, s.rise + 1, nextSide(), power));
  };

  const clawDied = (c: EncounterContext, part: 'left' | 'right', npc: NpcState): void => {
    const side = s.side;
    if (part === 'left') s.leftDead = true;
    else s.rightDead = true;
    log(c, `${part} dies`);
    anim(c, part, part === 'left' ? CLAW_SEQ.left.death : CLAW_SEQ.right.death);
    at(c.now + CLAW_DEATH.cave, (cc) => placeLoc(cc, part, part === 'left' ? LOC.left.cave : LOC.right.cave, side));
    at(c.now + CLAW_DEATH.remove, (cc) => cc.despawnNpc(npc));
    const bothDead = s.leftDead && s.rightDead;
    if (part === 'left') {
      s.clench = null;
    } else if (!bothDead && live(s.left)) {
      // The left claw holds alone: gripping set (7364 ends a clench at once, 4/4).
      const clenched = s.clench !== null;
      s.clench = null;
      at(c.now + CLAW_DEATH.remove, (cc) => {
        if (!live(s.left)) return;
        anim(cc, 'left', clenched ? CLAW_SEQ.left.gripSpawnClenched : CLAW_SEQ.left.gripSpawn);
        at(cc.now + 2, (c3) => live(s.left) && anim(c3, 'left', CLAW_SEQ.left.gripIdle));
      });
    }
    if (bothDead) {
      s.regrow = null;
      if (last()) at(c.now + FINAL_STAND_AFTER, startFinalStand);
      else at(c.now + FALL.after[pickInt(1)]!, fall);
      return;
    }
    if (last()) {
      // The first claw down regrows unless the other dies within 30 ticks (UNVERIFIED: never recorded).
      const regrowAt = c.now + CLAW_DEATH.remove + REGROW_TICKS;
      const r: NonNullable<OlmState['regrow']> = { part, at: regrowAt, dying: null };
      s.regrow = r;
      at(c.now + CLAW_DEATH.remove, (cc) => s.regrow === r && (r.dying = spawn(cc, dyingSpawn(part, side))));
      at(regrowAt, (cc) => {
        if (s.regrow !== r || s.stage !== 'fight') return;
        s.regrow = null;
        if (r.dying) cc.despawnNpc(r.dying);
        const n = spawnPart(cc, part, side, false, true);
        n.data.part = part;
        if (part === 'left') { s.left = n; s.leftDead = false; } else { s.right = n; s.rightDead = false; }
        placeLoc(cc, part, part === 'left' ? LOC.left.alive : LOC.right.alive, side);
        anim(cc, part, idleOf(part));
        log(cc, `${part} regrows`);
      });
    }
  };

  const headDied = (c: EncounterContext): void => {
    s.stage = 'dead';
    log(c, 'head dies');
    anim(c, 'head', HEAD_SEQ.fall);
    c.sound(SOUND.riseFall);
    const side = s.side;
    at(c.now + KILL_EXIT, (cc) => {
      placeLoc(cc, 'head', LOC.head.cave, side);
      cc.message(MSG.collapse);
      cc.mapAnim(EXIT.tile, SPOT.exitShatter, 0, EXIT.delay);
      cc.soundAt(EXIT.soundTile, SOUND.shatter, 10, EXIT.delay);
      at(cc.now + EXIT.chestAfter, (c3) => c3.addLoc({ id: CHEST.id, tile: CHEST.tile, shape: 10, rotation: 0 }));
      s.won = true;
      s.wonTick = cc.now;
    });
  };

  // ---- per-npc hooks ----

  const partOf = (n: NpcState): Part | null => (n.data.part as Part | undefined) ?? null;
  const controller: NpcController = {
    tick() {},
    modifyIncoming(npc, hit, c) {
      const part = partOf(npc);
      if (!part) return hit.damage;
      let dmg = hit.damage;
      if (hit.style !== 'typeless' && hit.style !== MITIGATED_BY[part]) dmg = Math.floor(dmg * (1 - MITIGATION));
      if (part === 'left') {
        if (s.clench) {
          if (hit.source.kind === 'player') c.message(MSG.protected);
          return 0;
        }
        if (s.heal && c.now >= s.heal.from && c.now <= s.heal.until && dmg > 0) {
          c.heal(npc, dmg, true);
          return 0;
        }
      }
      if (part === 'head' && s.stage !== 'final') {
        dmg = Math.min(dmg, npc.hp - 1);
        s.headPending += Math.max(0, dmg);
        s.lastHeadHit = c.now;
      }
      const source = hit.source;
      if (role && last() && part !== 'head' && source.kind === 'npc' && team.some(({ npc: mate }) => mate.index === source.index)) {
        const other = part === 'left' ? s.right : s.left;
        if (live(other) && other.hp > FINISH_TOGETHER_HP) dmg = Math.min(dmg, Math.max(0, npc.hp - FINISH_TOGETHER_HP));
      }
      return dmg;
    },
    onHit(npc, damage, _before, c) {
      const part = partOf(npc);
      if (part === 'left') {
        s.clawHit.left = true;
        if (damage > 0) s.leftHits.push({ tick: c.now, damage });
      } else if (part === 'right') s.clawHit.right = true;
    },
    onDeath(npc, c) {
      const part = partOf(npc);
      if (part === 'head') headDied(c);
      else if (part === 'left' || part === 'right') clawDied(c, part, npc);
    },
  };

  // ---- the tick ----

  const tickHazards = (c: EncounterContext): void => {
    for (const [k, p] of s.pools) {
      if (c.now >= p.until) {
        c.removeLoc(p.tile, POOL_SHAPE);
        s.pools.delete(k);
      }
    }
    if (s.drip) {
      if (c.now > s.drip.until) s.drip = null;
      else {
        const tile = targetTile(c, s.drip.target);
        if (targetIn(c, s.drip.target) && !s.pools.has(keyOf(tile))) addPool(c, tile);
      }
    }
    for (const target of targets(c)) {
      const pool = s.pools.get(keyOf(targetTile(c, target)));
      if (pool && pool.from < c.now) hitNow(c, 'Great Olm acid', ACID_POOL.min, ACID_POOL.max, 'poison', target);
    }
    if (s.burn && c.now - s.burn.start >= s.burn.count) s.burn = null;
    if (s.heal && c.now > s.heal.until) s.heal = null;
    s.prayers = s.prayers.filter((p) => p.tick > c.now);
  };

  const refreshIdles = (c: EncounterContext): void => {
    if (s.stage !== 'fight' && s.stage !== 'final') return;
    if (live(s.head) && c.now - s.lastAnim.head >= IDLE_REFRESH) anim(c, 'head', idleOf('head'));
    if (live(s.left) && !s.clench && c.now - s.lastAnim.left >= IDLE_REFRESH) anim(c, 'left', leftIdle());
    if (live(s.right) && c.now - s.lastAnim.right >= IDLE_REFRESH) anim(c, 'right', CLAW_SEQ.right.idle);
  };

  const begin = (c: EncounterContext, rise: number): void => {
    gen++;
    schedule = [];
    clearHazards(c);
    for (const n of mine) if (c.world.npc(n.index)) c.despawnNpc(n);
    mine.clear();
    s.head = s.left = s.right = null;
    s.forced = null;
    for (const side of ['W', 'E'] as const) for (const p of ['head', 'left', 'right'] as const) c.removeLoc(PARTS[side].loc[p], 10);
    const side: Side = rise % 2 === 0 ? firstSide : firstSide === 'W' ? 'E' : 'W';
    if (role) {
      for (const { npc } of team) c.despawnNpc(npc);
      team = spawnTeam(c, role, side, skippingFlank, rise);
      c.placePlayer(roleTile(side, role, skippingFlank));
    }
    startRise(c, rise, side, null);
  };

  // First side: west in 6 of 7 recordings.
  const firstSide: Side = opts.firstSide === 'East' ? 'E' : opts.firstSide === 'West' ? 'W' : ctx.world.rng.int(1) === 0 ? 'W' : 'E';
  if (role) team = spawnTeam(ctx, role, firstSide, skippingFlank, 0);
  ctx.placePlayer(role ? roleTile(firstSide, role, skippingFlank) : PLAYER_START);
  at(ctx.now + FIRST_RISE, (c) => startRise(c, 0, firstSide, null));

  return {
    state: s,
    practiceCue() {
      if (!role || ctx.options.skipOverlay !== true || !opts.clawSpecials || s.stage !== 'fight'
        || !live(s.head) || ctx.world.player.dead) return;
      const swap = s.teamSwap;
      const portal = swap?.pair.includes('player') ? { tile: swap.meet, at: swap.at } : s.portal;
      if (portal) return {
        text: 'Meet at thumb', tile: portal.tile,
        clock: { actor: s.head.key, action: 'Teleport', ticks: portal.at - ctx.world.tick, special: true },
      };
      if (!live(s.left)) return;
      const nextSlot = Math.max(0, Math.floor((ctx.world.tick - s.firstAction) / SLOT) + 1);
      const due = nextSlot % 2 === 1 && (nextSlot === s.nextSpecialSlot || s.specialWaiting);
      const special = due && !s.clench;
      const names = rotation();
      const action = special ? CLAW_NAME[names[s.rotation % names.length]!]
        : due ? 'Claw clenched' : nextSlot % 2 === 0 ? 'Auto slot' : 'Turn slot';
      const clock = { actor: s.head.key, action, ticks: s.firstAction + nextSlot * SLOT - ctx.world.tick, special };
      if (role === 'Head Runner') {
        const text = s.trioSet === skippingFlank ? 'Run here' : skippingFlank === 'R' ? 'Hold mage side' : 'Hold melee side';
        return { text, tile: roleTile(s.side, role, skippingFlank, runnerFacing(s, skippingFlank)), clock };
      }
      const home = roleTile(s.side, role, skippingFlank);
      const flank = flankFor(role);
      if (s.trioSkip === flank) return { text: 'Cross now', tile: acrossTile(home, s.side, flank), ready: true, clock };
      const tank = role === 'Mage' && skippingFlank === 'R' && opts.phaseSpecials ? mageTankTile(s, ctx.world.tick, home) : undefined;
      if (tank) return { text: 'Hold middle', tile: tank, clock };
      return { text: role === 'Mage' ? 'Hold mage side' : 'Hold melee side', tile: home, clock };
    },
    onTickStart(c) {
      const due = schedule.filter((e) => e.tick <= c.now);
      while (due.length > 0) {
        schedule = schedule.filter((e) => e.tick > c.now);
        for (const e of due) if (e.gen === gen) e.run(c);
        due.length = 0;
        due.push(...schedule.filter((e) => e.tick <= c.now));
      }
      tickHazards(c);
      if (live(s.head) && s.stage === 'fight' && s.headPending > 0 && c.now - s.lastHeadHit >= HEAD_HEAL_AFTER) {
        c.heal(s.head, s.headPending, true);
        s.headPending = 0;
      }
      if ((s.stage === 'fight' || s.stage === 'final') && live(s.head) && c.now >= s.firstAction && (c.now - s.firstAction) % SLOT === 0) slot(c);
      refreshIdles(c);
    },
    afterPlayer(c) {
      if (!c.world.player.dead) for (const mate of team) teamTurn(c, s, mate, skippingFlank);
    },
    controller: (n) => (partOf(n) ? controller : undefined),
    status(c) {
      if (c.world.player.dead) return 'lost';
      return s.won ? 'won' : 'running';
    },
    practice(id, c) {
      if (id === 'rise1') begin(c, 0);
      else if (id === 'rise2') begin(c, 1);
      else if (id === 'last') begin(c, RISES - 1);
      else if (id === 'final') {
        begin(c, RISES - 1);
        // Both claws down as soon as they spawn: the final stand follows (+3).
        at(c.now + RISE.xform, (cc) => {
          for (const n of [s.left, s.right]) if (live(n)) cc.damageNpc(n, n.hp, PLAYER);
        });
      } else if (id === 'killLeft' && live(s.left)) c.damageNpc(s.left, s.left.hp, PLAYER);
      else if (id === 'killRight' && live(s.right)) c.damageNpc(s.right, s.right.hp, PLAYER);
      else if (id === 'sphere') s.forced = 'sphere';
      else if (id === 'phaseSpecial') s.forced = 'phase';
    },
    onPacket(packet: InputPacket, c) {
      // Clicking the clenched claw is refused with the game's line (the attack never starts).
      if (packet.kind === 'opnpc' && s.clench && live(s.left) && packet.index === s.left.index) {
        c.message(MSG.protected);
        return true;
      }
      return false;
    },
    // The start camera faces the first rise's head before it rises (no npc yet); the head loc stands 669 units
    // tall (model 32523).
    cameraTarget: () => ({ tile: PARTS[firstSide].npc.head, size: partSpawn('head', firstSide, false, false).size, height: 680 }),
  };
}

/** A hit spec type re-export for tests. */
export type { HitSpec };
