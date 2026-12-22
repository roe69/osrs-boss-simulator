// The wave monsters' turns (docs/bosses/colosseum.md 3): walk into reach, then attack. One function per kind; the
// fight (fight.ts) owns spawning, deaths and modifiers and gives each turn a `Rules` view of them.

import { Collision, type ActorRef, type Area, type EncounterContext, type HitSpec, type NpcState, type Tile } from '../../shared';
import {
  FIRST_ATTACK_DELAY, JAGUAR, JAVELIN, MANTICORE, MINOTAUR, MONSTERS, RELENTLESS_BONUS, RELENTLESS_BYPASS, SHAMAN, SHOCKWAVE, SPOT, WARBAND, WARBAND_WALK_AFTER,
  type Kind, type Style, type Tier,
} from './data';

export const PLAYER: ActorRef = { kind: 'player', pid: 0 };
export const refOf = (n: NpcState): ActorRef => ({ kind: 'npc', index: n.index });
const areaOf = (n: NpcState): Area => ({ ...n.tile, size: n.spawn.size });
const playerArea = (c: EncounterContext): Area => ({ ...c.world.player.tile, size: 1 });

/** One live wave monster. */
export interface Mon {
  readonly npc: NpcState;
  readonly kind: Kind;
  readonly spawnTick: number;
  /** Warband slot key ('quartet' for Quartet's extra); undefined for the rest. */
  readonly role?: string;
  nextAttack: number;
  /** Tick the kill landed, -1 while alive. */
  deathTick: number;
  attacks: number;
  /** Manticore: orb order once set, ticks each held orb was first drawn, tick the first orb left. */
  order: readonly Style[] | null;
  shown: number[];
  volleyTick: number | null;
}

/** What a turn needs of the rest of the fight. */
export interface Rules {
  readonly relentless: Tier;
  readonly mantimayhem: Tier;
  /** Every live monster, in turn order. */
  mons(): readonly Mon[];
  /** A javelin thrown high this tick: the fight picks its tile and lands it (JAVELIN.aimTicks / landTicks). */
  highJavelin(c: EncounterContext): void;
}

const dist = (c: EncounterContext, m: Mon): number => c.world.distance(areaOf(m.npc), playerArea(c));

/** In reach: melee = a side touches the footprint; ranged = within range, not under it, in sight (WIKI). */
function inReach(c: EncounterContext, m: Mon, range = MONSTERS[m.kind].range): boolean {
  const me = areaOf(m.npc);
  const p = playerArea(c);
  if (range <= 1) return c.world.inMeleeRange(me, p);
  const d = c.world.distance(me, p);
  return d > 0 && d <= range && c.world.collision.hasSightRay(p, me);
}

/** One step toward the player's near side unless in reach; on its first turn it steps even in reach (UNVERIFIED, third-party observation). */
function walk(c: EncounterContext, m: Mon, steps = 1): void {
  const p = c.world.player;
  if (m.npc.dead || p.dead) return;
  const first = c.now === m.spawnTick + 1;
  if (!first && inReach(c, m)) return;
  for (let i = 0; i < steps; i++) if (!c.stepAgainst(m.npc, p.tile)) break;
}

interface Shot {
  readonly style: Style;
  readonly max: number;
  readonly label: string;
  readonly apply: number;
  readonly prayerAt?: number;
  readonly meleeType?: 'slash' | 'crush' | 'stab';
  /** A fixed chance of an accurate hit instead of the attack roll against the player's defence. */
  readonly hitChance?: number;
  /** Runs when the hit is rolled unless the accuracy roll missed (impact graphics: none on a miss). */
  readonly onLanded?: () => void;
}

/** A hit on the player; Relentless adds its bonus and, at III, skips the accuracy roll. */
function hit(c: EncounterContext, m: Mon, r: Rules, s: Shot, cancelIf?: () => boolean): void {
  const landed = s.onLanded;
  const spec: HitSpec = {
    source: refOf(m.npc), target: PLAYER, style: s.style, ...(s.meleeType ? { meleeType: s.meleeType } : {}),
    maxHit: s.max + RELENTLESS_BONUS[r.relentless], prayerTick: s.prayerAt ?? c.now, applyTick: s.apply,
    accuracy: r.relentless === 3 ? 'always' : 'roll', ...(RELENTLESS_BYPASS[r.relentless] ? { defenceBypass: RELENTLESS_BYPASS[r.relentless] } : {}), ...(s.hitChance !== undefined ? { hitChance: s.hitChance } : {}), blockedByPrayer: true, capped: true, label: s.label,
    // A prayed hit is not rolled by the engine; the game still shows its impact (on an accurate roll), so it counts as landed.
    ...(landed ? { onRoll: (roll) => void (roll.accuracy !== 'miss' && landed()) } : {}),
  };
  if (cancelIf) c.queueHitIf(spec, cancelIf);
  else c.queueHit(spec);
}

const steps = (c: EncounterContext, m: Mon): number => dist(c, m);

function shaman(c: EncounterContext, m: Mon, r: Rules): void {
  walk(c, m);
  if (c.now < m.nextAttack || !inReach(c, m)) return;
  const n = steps(c, m);
  const delay = SHAMAN.delay(n);
  const end = SHAMAN.projectile.start + Math.max(SHAMAN.projectile.least, SHAMAN.projectile.perTile * n);
  c.playSeq(refOf(m.npc), MONSTERS.shaman.seq.attack!);
  c.spotAnim(refOf(m.npc), SPOT.shaman.cast, SHAMAN.cast.height);
  c.projectile({
    spotAnimId: SPOT.shaman.projectile, source: refOf(m.npc), sourceTile: m.npc.tile, target: PLAYER, startCycle: SHAMAN.projectile.start, endCycle: end,
    startHeight: SHAMAN.projectile.startHeight, endHeight: SHAMAN.projectile.endHeight, slope: SHAMAN.projectile.slope, progress: 0,
  });
  hit(c, m, r, {
    style: 'magic', max: SHAMAN.maxHit, label: 'Serpent shaman magic', apply: c.now + delay,
    onLanded: () => {
      c.spotAnim(PLAYER, SPOT.shaman.impact, SHAMAN.impact.height, end);
      c.sound(SHAMAN.sound, end);
    },
  });
  m.nextAttack = c.now + MONSTERS.shaman.speed;
}

function jaguar(c: EncounterContext, m: Mon, r: Rules): void {
  walk(c, m);
  if (c.now < m.nextAttack || !inReach(c, m)) return;
  c.playSeq(refOf(m.npc), MONSTERS.jaguar.seq.attack!);
  for (let i = 0; i < JAGUAR.hits; i++) hit(c, m, r, { style: 'melee', meleeType: 'slash', max: JAGUAR.maxHit, label: 'Jaguar warrior slash', apply: c.now });
  m.nextAttack = c.now + MONSTERS.jaguar.speed;
}

function javelin(c: EncounterContext, m: Mon, r: Rules): void {
  walk(c, m);
  if (c.now < m.nextAttack || !inReach(c, m)) return;
  m.attacks++;
  m.nextAttack = c.now + MONSTERS.javelin.speed;
  if (m.attacks % JAVELIN.every === 0) {
    c.playSeq(refOf(m.npc), MONSTERS.javelin.seq.extra!);
    c.spotAnim(refOf(m.npc), SPOT.javelinHigh.launch, 0, JAVELIN.cycles.launch);
    r.highJavelin(c);
    return;
  }
  const f = JAVELIN.projectile;
  c.playSeq(refOf(m.npc), MONSTERS.javelin.seq.attack!);
  c.sound(JAVELIN.sound, JAVELIN.soundDelay);
  c.projectile({
    spotAnimId: SPOT.javelin, source: refOf(m.npc), sourceTile: m.npc.tile, target: PLAYER, startCycle: f.start, endCycle: f.end,
    startHeight: f.startHeight, endHeight: f.endHeight, slope: f.slope, progress: 0,
  });
  hit(c, m, r, { style: 'ranged', max: JAVELIN.maxHit, label: 'Javelin Colossus ranged', apply: c.now + JAVELIN.delay });
}

/** The orb order a manticore settles on: another one within 15 tiles and in sight is copied (WIKI). */
function chooseOrder(c: EncounterContext, m: Mon, r: Rules): readonly Style[] {
  for (const o of r.mons()) {
    if (o === m || o.kind !== 'manticore' || !o.order || o.npc.dead) continue;
    const me = areaOf(m.npc);
    const there = areaOf(o.npc);
    if (c.world.distance(me, there) <= MANTICORE.copyRange && c.world.collision.hasLineOfSight(me, there)) return o.order;
  }
  const orders = r.mantimayhem >= 3 ? MANTICORE.anyOrders : MANTICORE.orders;
  return orders[c.world.rng.int(orders.length - 1)]!;
}

function throwOrb(c: EncounterContext, m: Mon, r: Rules, i: number): void {
  const style = m.order![i]!;
  const f = MANTICORE.flight;
  const hits = r.mantimayhem >= 1 ? 2 : 1;
  for (let k = 0; k < hits; k++) {
    c.projectile({
      spotAnimId: SPOT.orb[style], source: refOf(m.npc), sourceTile: m.npc.tile, target: PLAYER, startCycle: k === 0 ? 0 : f.extraStart, endCycle: f.cycles,
      startHeight: MANTICORE.heights[i]!, endHeight: f.endHeight, slope: f.slope, progress: 0,
    });
  }
  c.spotAnim(PLAYER, SPOT.orbImpact[style], MANTICORE.impactHeight, f.cycles);
  for (let k = 0; k < hits; k++) {
    hit(c, m, r, {
      style, max: MANTICORE.max[style], label: `Manticore ${style}`, apply: c.now + MANTICORE.delay, ...(style === 'melee' ? { meleeType: 'crush' as const } : {}),
    });
  }
}

/** Held orbs over the manticore while it charges: orb i appears with 5 - i ticks of the charge left and every shown orb is re-sent each tick (REC all: 640 of 640 charges). */
function drawHeld(c: EncounterContext, m: Mon): void {
  const left = m.nextAttack - c.now;
  while (m.shown.length < 3 && left <= 5 - m.shown.length) m.shown.push(c.now);
  m.shown.forEach((_t, i) => c.spotAnim(refOf(m.npc), SPOT.orb[m.order![i]!], MANTICORE.heights[i]!));
}

function manticore(c: EncounterContext, m: Mon, r: Rules): void {
  walk(c, m);
  if (c.world.player.dead) return;
  if (m.volleyTick !== null) {
    const i = c.now - m.volleyTick;
    if (i >= 2) m.volleyTick = null;
    if (i === 1 || i === 2) {
      throwOrb(c, m, r, i);
      return;
    }
  }
  const sight = inReach(c, m);
  if (!m.order) {
    // The charge starts on the first turn it may attack with the player in reach; the first orb leaves 10 ticks later (REC 1239: charge animation S+7 = first orb S+13).
    if (sight && c.now >= m.nextAttack) {
      m.order = chooseOrder(c, m, r);
      m.nextAttack = c.now + MANTICORE.charge;
    }
    return;
  }
  const left = m.nextAttack - c.now;
  if (left === MANTICORE.chargeClipLeft) c.playSeq(refOf(m.npc), MONSTERS.manticore.seq.extra!);
  if (left > 0 || !sight) {
    drawHeld(c, m);
    return;
  }
  m.nextAttack = c.now + MANTICORE.charge;
  for (const o of r.mons()) if (o !== m && o.kind === 'manticore' && o.order && c.now >= o.nextAttack) o.nextAttack = c.now + MANTICORE.heldBack;
  m.volleyTick = c.now;
  m.shown = [];
  c.playSeq(refOf(m.npc), MONSTERS.manticore.seq.attack!);
  c.sound(MANTICORE.sound);
  // The throw tick still re-sends the two orbs not yet thrown (REC all: 640 of 640).
  for (const i of [1, 2]) c.spotAnim(refOf(m.npc), SPOT.orb[m.order![i]!], MANTICORE.heights[i]!);
  throwOrb(c, m, r, 0);
}

function shockwave(c: EncounterContext, m: Mon, r: Rules): void {
  walk(c, m);
  if (c.now < m.nextAttack || !inReach(c, m)) return;
  const centre = centreOf(m.npc);
  const p = c.world.player.tile;
  const n = Math.max(Math.abs(p.x - centre.x), Math.abs(p.y - centre.y));
  const f = SHOCKWAVE.projectile;
  const end = SHOCKWAVE.end(n);
  c.playSeq(refOf(m.npc), MONSTERS.shockwave.seq.attack!);
  c.projectile({
    spotAnimId: SPOT.shockwave, source: refOf(m.npc), sourceTile: m.npc.tile, target: PLAYER, startCycle: f.start, endCycle: end,
    startHeight: f.startHeight, endHeight: f.endHeight, slope: f.slope, progress: 0,
  });
  c.sound(SHOCKWAVE.sound, end);
  hit(c, m, r, {
    style: 'magic', max: SHOCKWAVE.maxHit, label: 'Shockwave Colossus magic', apply: c.now + SHOCKWAVE.delay(n),
    onLanded: () => c.spotAnim(PLAYER, SPOT.shockwaveImpact, SHOCKWAVE.impactHeight, end),
  });
  m.nextAttack = c.now + MONSTERS.shockwave.speed;
}

const centreOf = (n: NpcState): Tile => ({ x: n.tile.x + Math.floor(n.spawn.size / 2), y: n.tile.y + Math.floor(n.spawn.size / 2), plane: n.tile.plane });

function minotaur(c: EncounterContext, m: Mon, r: Rules): void {
  walk(c, m);
  if (c.world.player.dead || c.now < m.nextAttack) return;
  if (inReach(c, m)) {
    c.playSeq(refOf(m.npc), MONSTERS.minotaur.seq.attack!);
    // Damage is calculated one tick after the swing, so the prayer that counts is the one up then (WIKI).
    hit(c, m, r, { style: 'melee', meleeType: 'crush', max: MINOTAUR.maxHit, label: 'Minotaur crush', apply: c.now + MINOTAUR.delay, prayerAt: c.now + MINOTAUR.delay });
    m.nextAttack = c.now + MONSTERS.minotaur.speed;
    return;
  }
  // Out of melee reach (diagonals count as in reach: WIKI "including diagonally"): heal a wounded monster in sight.
  if (dist(c, m) <= 1) return;
  const me = centreOf(m.npc);
  for (const o of r.mons()) {
    if (o === m || o.npc.dead || o.npc.hp >= o.npc.maxHp * MINOTAUR.healBelow) continue;
    const there = centreOf(o.npc);
    if (Math.max(Math.abs(there.x - me.x), Math.abs(there.y - me.y)) > MINOTAUR.healRange) continue;
    if (!c.world.collision.hasLineOfSight({ ...me, size: 1 }, { ...there, size: 1 })) continue;
    c.playSeq(refOf(m.npc), MONSTERS.minotaur.seq.extra!);
    c.spotAnim(refOf(o.npc), SPOT.heal, MINOTAUR.healHeight(o.npc.spawn.size));
    c.heal(o.npc, o.npc.maxHp - o.npc.hp, true);
    m.nextAttack = c.now + MONSTERS.minotaur.speed;
    return;
  }
}

const SLOT_FOR = (m: Mon): readonly [number, number] => WARBAND.slot[m.role ?? m.kind]!;

/** The tile a warbander wants: its slot beside the player, else the south one (WIKI: they route to the player; the slots are UNVERIFIED, third-party observation). */
function slotTile(c: EncounterContext, m: Mon): Tile {
  const p = c.world.player.tile;
  // Warbanders pass through other monsters, so only terrain makes a slot unusable.
  const free = (dx: number, dy: number): boolean => (c.world.collision.flags(p.x + dx, p.y + dy, p.plane) & Collision.BlockMovementFull) === 0;
  const [sx, sy] = SLOT_FOR(m);
  if (free(sx, sy) || (p.x + sx === m.npc.tile.x && p.y + sy === m.npc.tile.y)) return { x: p.x + sx, y: p.y + sy, plane: p.plane };
  return { x: p.x + WARBAND.fallback[0], y: p.y + WARBAND.fallback[1], plane: p.plane };
}

function warband(c: EncounterContext, m: Mon, r: Rules): void {
  const p = c.world.player;
  if (p.dead || c.now < m.spawnTick + WARBAND_WALK_AFTER) return;
  const slot = slotTile(c, m);
  c.walkRoute(m.npc, slot, 2);
  // A Quartet extra keeps its own role's attack tick.
  const since = c.now - m.spawnTick - WARBAND.first[m.kind]!;
  if (since < 0 || since % WARBAND.every !== 0) return;
  // Only from its slot, judged on the tile it stood on when the tick began (it does not attack on a tick it moved).
  const from = m.npc.prevTile;
  const dx = from.x - p.tile.x;
  const dy = from.y - p.tile.y;
  const ok = (dx === SLOT_FOR(m)[0] && dy === SLOT_FOR(m)[1]) || (dx === WARBAND.fallback[0] && dy === WARBAND.fallback[1]);
  if (!ok || from.x !== m.npc.tile.x || from.y !== m.npc.tile.y) return;
  const kind = m.kind as 'berserker' | 'archer' | 'seer';
  c.playSeq(refOf(m.npc), MONSTERS[kind].seq.attack!);
  if (kind !== 'berserker') {
    const f = WARBAND.flight[kind];
    c.projectile({
      spotAnimId: kind === 'archer' ? SPOT.arrow : SPOT.fireblast, source: refOf(m.npc), sourceTile: m.npc.tile, target: PLAYER, startCycle: f.start, endCycle: f.end,
      startHeight: f.startHeight, endHeight: f.endHeight, slope: f.slope, progress: 0,
    });
    if (kind === 'seer') c.sound(WARBAND.seerSound);
  }
  const style: Style = kind === 'berserker' ? 'melee' : kind === 'archer' ? 'ranged' : 'magic';
  const shot: Shot = {
    style, max: WARBAND.max[kind]!, hitChance: WARBAND.hitChance, label: MONSTERS[kind].name, apply: c.now + WARBAND.delay, ...(style === 'melee' ? { meleeType: 'stab' as const } : {}),
    // The seer's impact only on an accurate roll (REC all: 881 with, 83 without).
    ...(kind === 'seer' ? { onLanded: () => c.spotAnim(PLAYER, SPOT.fireblastImpact, 124, WARBAND.flight.seer.end) } : {}),
  };
  // A berserker's blow is cancelled when it dies before it lands (UNVERIFIED, inferred from the arrow / spell persisting).
  hit(c, m, r, shot, kind === 'berserker' ? () => m.npc.dead : undefined);
}

/** One turn of a live monster. */
export function takeTurn(c: EncounterContext, m: Mon, r: Rules): void {
  // A monster takes its first turn on the tick after it was placed (REC 1232: the shaman's first step S+1).
  if (m.npc.dead || c.now <= m.spawnTick) return;
  switch (m.kind) {
    case 'shaman': return shaman(c, m, r);
    case 'jaguar': return jaguar(c, m, r);
    case 'javelin': return javelin(c, m, r);
    case 'manticore': return manticore(c, m, r);
    case 'shockwave': return shockwave(c, m, r);
    case 'minotaur': return minotaur(c, m, r);
    default: return warband(c, m, r);
  }
}

export const firstAttackTick = (spawnTick: number): number => spawnTick + FIRST_ATTACK_DELAY;
