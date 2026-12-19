// WorldSnapshot builder (docs/architecture.md "Per frame"): plain data with absolute cycles.

import {
  CYCLES_PER_TICK,
  KIT_WEARPOS,
  stepDirection,
  type ActorRef,
  type ActorView,
  type ChatLine,
  type HitsplatView,
  type HudTimer,
  type HudTimerId,
  type ItemTables,
  type MapAnimView,
  type OverheadIcon,
  type Prayer,
  type ProjectileView,
  type SoundView,
  type SpecHitView,
  type World,
  type WorldSnapshot,
} from '../shared';
import { combatLevel } from './combat';
import { ENHANCE_DURATION, OVERLOAD_DURATION, STAMINA_DURATION, SURGE_COOLDOWN } from './consumables';
import { itemName, type Bas } from './items/table';
import { STAT_TICKS, weaponOf, type NpcInternal, type PlayerInternal } from './state';

/** Health bar stays this long after a hit. UNVERIFIED (engine.md 11: decode the headbar config). */
export const HEALTH_BAR_CYCLES = 10 * CYCLES_PER_TICK;

export interface SnapshotLog {
  nextId: number;
  projectiles: ProjectileView[];
  mapAnims: MapAnimView[];
  hitsplats: HitsplatView[];
  sounds: SoundView[];
  chat: ChatLine[];
  /** Special attack hits landed this tick (WorldSnapshot.specHits). */
  specHits: SpecHitView[];
}

/** Default male kits by body part (head, jaw, torso, arms, hands, legs, feet). */
const DEFAULT_KITS = [0, 10, 18, 26, 33, 36, 42];
export { KIT_WEARPOS };
/** Wear position of each equipment slot, for worn items whose obj def is not loaded. */
const SLOT_WEARPOS: { readonly [slot: string]: number } = { head: 0, cape: 1, amulet: 2, weapon: 3, body: 4, shield: 5, legs: 7, hands: 9, feet: 10, ring: 12, ammo: 13 };

/** Wear positions an obj covers (wearPos1..3), or its slot's position when the def is not loaded. */
export type WearPositions = (objId: number, slot: string) => readonly number[];

/** Kits with every body part a worn item covers set to -1 (the client drops a kit under wearPos1/2/3). */
export function visibleKits(worn: { readonly [slot: string]: number | undefined }, wearPos: WearPositions): number[] {
  const covered = new Set<number>();
  for (const [slot, id] of Object.entries(worn)) if (id !== undefined) for (const w of wearPos(id, slot)) if (w >= 0) covered.add(w);
  return DEFAULT_KITS.map((k, i) => (covered.has(KIT_WEARPOS[i]!) ? -1 : k));
}

export const slotWearPos: WearPositions = (_id, slot) => (SLOT_WEARPOS[slot] !== undefined ? [SLOT_WEARPOS[slot]!] : []);

/**
 * The client's per-cycle walk seq (Actor movement, docs/facing.md 4): delta = target orientation - current
 * (drawn) orientation wrapped to -1024..1024; |delta| <= 256 forward, 256..768 right, -768..-256 left, else
 * back. Only the renderer knows the current orientation, so the engine sends the forward seq.
 */
export function walkSeqFor(bas: Bas, target: number, current: number): number {
  let d = (target - current) & 2047;
  if (d > 1024) d -= 2048;
  if (d >= -256 && d <= 256) return bas.walk;
  if (d >= 256 && d < 768) return bas.walkRight;
  if (d >= -768 && d <= -256) return bas.walkLeft;
  return bas.walkBack;
}

/** JAU11 orientation of a step (0 south, 512 west, 1024 north, 1536 east), from the client's 8-way table. */
export function orientationToward(dx: number, dy: number, fallback: number): number {
  return stepDirection(dx, dy, fallback);
}

function overheadOf(prayers: ReadonlySet<Prayer>): OverheadIcon | null {
  if (prayers.has('protect_from_melee')) return 'melee';
  if (prayers.has('protect_from_missiles')) return 'ranged';
  if (prayers.has('protect_from_magic')) return 'magic';
  if (prayers.has('retribution')) return 'retribution';
  if (prayers.has('smite')) return 'smite';
  if (prayers.has('redemption')) return 'redemption';
  return null;
}

const keyOf = (r: ActorRef | null): ActorView['facing'] => (r ? (r.kind === 'player' ? `p${r.pid}` : `n${r.index}`) : null);

export function buildSnapshot(
  world: World,
  p: PlayerInternal,
  npcs: readonly NpcInternal[],
  log: SnapshotLog,
  items: ItemTables,
  cycleBase: number,
  wearPos: WearPositions = slotWearPos,
): WorldSnapshot {
  const col = world.collision;
  const k = p.skills;
  const stats = Object.fromEntries(Object.entries(k).map(([s, v]) => [s, v.base])) as Record<keyof typeof k, number>;
  const worn = Object.fromEntries(Object.entries(p.equipment).map(([slot, it]) => [slot, it!.id]));
  const hp = k.hitpoints;
  const bas = weaponOf(p, items).extra.bas;
  // Forward walk / run: once the model has turned to its target the client plays the forward seq, also when
  // it faces an entity while stepping sideways (docs/facing.md 4); side and back seqs only show during a turn,
  // which the renderer sees (walkSeqFor with its drawn orientation).
  const baseSeq = p.moveMode === 'run' ? bas.run : p.moveMode === 'walk' ? bas.walk : bas.ready;
  const playerView: ActorView = {
    key: p.key,
    kind: 'player',
    appearance: {
      female: false,
      kits: visibleKits(worn, wearPos),
      worn,
      colors: [0, 0, 0, 0, 0],
      standSeq: bas.ready,
      walkSeq: bas.walk,
      runSeq: bas.run,
      turnSeq: bas.turn,
      walkBackSeq: bas.walkBack,
      walkLeftSeq: bas.walkLeft,
      walkRightSeq: bas.walkRight,
    },
    name: 'You',
    combatLevel: combatLevel(stats),
    size: 1,
    prevTile: p.prevTile,
    tile: p.tile,
    moveMode: p.moveMode,
    orientation: p.orientation,
    facing: keyOf(p.facing),
    ...(p.steps.length > 0 ? { steps: [...p.steps] } : {}),
    baseSeq,
    actionSeq: p.actionSeq,
    spotAnims: p.spotAnims,
    health: p.healthUntil >= cycleBase ? Math.max(0, hp.current) / Math.max(1, hp.base) : null,
    healthUntil: p.healthUntil,
    overhead: overheadOf(p.prayers),
    dead: p.dead,
    tint: null,
    ...(p.overheadText !== undefined && (p.overheadUntil ?? -1) >= cycleBase ? { overheadText: p.overheadText } : {}),
    ...(p.forceMove && p.forceMove.endCycle >= cycleBase ? { forceMove: p.forceMove } : {}),
  };
  const npcViews: ActorView[] = npcs
    .filter((n) => !n.removed)
    .map((n) => ({
      key: n.key,
      kind: 'npc',
      npcId: n.spawn.npcId,
      ...(n.spawn.appearance ? { appearance: n.spawn.appearance } : {}),
      name: n.spawn.name,
      combatLevel: n.spawn.combatLevel,
      size: n.spawn.size,
      prevTile: n.prevTile,
      tile: n.tile,
      moveMode: n.moveMode,
      orientation: n.orientation,
      facing: keyOf(n.facing),
      ...(n.steps.length > 0 ? { steps: [...n.steps] } : {}),
      // Spawned or faced instantly this tick: target and drawn orientation are set at once.
      ...(n.spawnTick === world.tick || n.instantTick === world.tick ? { instantTurn: true } : {}),
      baseSeq: n.moveMode === 'run' && n.spawn.appearance ? n.spawn.appearance.runSeq
        : n.moveMode === 'none' || n.moveMode === 'teleport' ? n.spawn.standSeq : n.spawn.walkSeq,
      actionSeq: n.actionSeq,
      spotAnims: n.spotAnims,
      health: n.healthUntil >= cycleBase ? n.hp / Math.max(1, n.maxHp) : null,
      healthUntil: n.healthUntil,
      hpRatio: n.hp / Math.max(1, n.maxHp),
      ...(n.defence < n.spawn.combat.defence ? { defence: { base: n.spawn.combat.defence, current: n.defence } } : {}),
      overhead: n.overhead,
      dead: n.dead,
      ...(n.spawn.boss ? { boss: true as const } : {}),
      tint: null,
      ...(n.transparency ? { transparency: n.transparency } : {}),
      ...(n.forceMove && n.forceMove.endCycle >= cycleBase ? { forceMove: n.forceMove } : {}),
      ...(n.overheadText !== null && n.overheadUntil >= cycleBase ? { overheadText: n.overheadText } : {}),
      ...(n.spawn.attackable === false ? { attackable: false } : {}),
    }));
  const boss = npcs.find((n) => !n.removed && n.spawn.boss);
  const w = weaponOf(p, items);
  const specCost = w.id !== undefined ? items.combat(w.id)?.weapon?.specCost : undefined;
  return {
    tick: world.tick,
    cycleBase,
    baseX: col.baseX,
    baseY: col.baseY,
    localPlayer: p.key,
    actors: [playerView, ...npcViews],
    projectiles: [...log.projectiles],
    mapAnims: [...log.mapAnims],
    hitsplats: log.hitsplats,
    sounds: log.sounds,
    chat: log.chat,
    ...(log.specHits.length > 0 ? { specHits: log.specHits } : {}),
    destination: p.destination,
    hud: {
      skills: structuredCloneSkills(k),
      prayerPoints: p.prayerPoints,
      activePrayers: [...p.prayers],
      quickPrayers: [...p.quickPrayers],
      quickPrayersOn: p.quickPrayersOn,
      runEnergy: p.runEnergy,
      running: p.running,
      specEnergy: p.specEnergy,
      inventory: p.inventory.map((s) => (s ? { ...s } : null)),
      equipment: Object.fromEntries(Object.entries(p.equipment).map(([s, it]) => [s, { ...it! }])),
      weaponName: w.id === undefined ? 'Unarmed' : itemName(w.id) ?? `Item ${w.id}`,
      combatLevel: playerView.combatLevel,
      styles: w.styles.map((s) => s.name),
      ...(specCost ? { specCost } : {}),
      styleIndex: p.styleIndex,
      autoRetaliate: p.autoRetaliate,
      attackTimer: p.attackTimer,
      xpDrops: { ...p.xpDrops },
      xpTotals: Object.fromEntries(Object.entries(p.xpTenths).map(([s, t]) => [s, Math.floor(t / 10)])),
      specArmed: p.specArmed,
      nextStatChange: STAT_TICKS - p.statTicks,
      ...(hudTimers(p, world.tick).length > 0 ? { timers: hudTimers(p, world.tick) } : {}),
      ...(p.effects?.venom ? { affliction: 'venom' as const } : p.effects?.poison ? { affliction: 'poison' as const } : {}),
      predictedHit: p.predictedHit,
      unlocks: { ...p.unlocks },
      ...(p.deathsAvoided > 0 ? { deathsAvoided: p.deathsAvoided } : {}),
      spellbook: p.spellbook,
      ...(p.autocast ? { autocast: { ...p.autocast } } : {}),
      ...(p.runePouch.length > 0 ? { runePouch: p.runePouch.map((s) => ({ ...s })) } : {}),
    },
    bossBar: boss ? { name: boss.spawn.name, hp: boss.hp, maxHp: boss.maxHp } : null,
  };
}

/** The player's running timers with the ticks left (the Timers & Buffs plugin's feed). */
export function hudTimers(p: PlayerInternal, tick: number): HudTimer[] {
  const out: HudTimer[] = [];
  const add = (id: HudTimerId, left: number): void => void (left > 0 && out.push({ id, ticksLeft: left }));
  const length = { stamina: STAMINA_DURATION, overload: OVERLOAD_DURATION, prayer_enhance: ENHANCE_DURATION, surge: SURGE_COOLDOWN } as const;
  const id = { stamina: 'stamina', overload: 'overload', prayer_enhance: 'prayerEnhance', surge: 'surge' } as const;
  for (const t of p.timed) {
    const kind = t.potion.kind;
    if (kind in length) add(id[kind as keyof typeof id], length[kind as keyof typeof length] - (tick - t.start));
  }
  add('antipoison', (p.effects?.poisonImmuneUntil ?? 0) - tick);
  add('antivenom', (p.effects?.venomImmuneUntil ?? 0) - tick);
  if (p.deathChargeUntil >= 0) add('deathCharge', p.deathChargeUntil - tick);
  add('deathChargeCooldown', p.deathChargeReadyTick - tick);
  if (p.thrall) add('thrall', p.thrall.until - tick);
  add('thrallCooldown', p.thrallReadyTick - tick);
  return out;
}

function structuredCloneSkills(k: PlayerInternal['skills']): PlayerInternal['skills'] {
  return Object.fromEntries(Object.entries(k).map(([s, v]) => [s, { ...v }])) as PlayerInternal['skills'];
}
