// Engine contract (docs/engine.md): the server half. Pure TypeScript, no DOM, no cache access.

import type { CombatStyle, ConsumableDef, EquipSlot, ItemCombatStats, ItemStack, Loadout, MeleeType, Prayer, SkillLevels } from './game';
import type { InputPacket } from './input';
import type { MapSquare } from './map';
import type { Assets } from './cache';
import type { LocDef } from './defs';
import type { PlayerAppearance, WorldSnapshot } from './scene';
import type { ActorKey, ActorRef, Area, Rng, TickNo, Tile } from './types';
import type { Encounter, EncounterOptions } from './encounter';
import type { SimAddon } from './addon';

/** CollisionDataFlag bits (RuneLite runelite-api CollisionDataFlag.java). */
export const Collision = {
  WallNorthWest: 0x1,
  WallNorth: 0x2,
  WallNorthEast: 0x4,
  WallEast: 0x8,
  WallSouthEast: 0x10,
  WallSouth: 0x20,
  WallSouthWest: 0x40,
  WallWest: 0x80,
  Object: 0x100,
  LosNorth: 0x400,
  LosEast: 0x1000,
  LosSouth: 0x4000,
  LosWest: 0x10000,
  LosFull: 0x20000,
  FloorDecoration: 0x40000,
  Floor: 0x200000,
  BlockMovementFull: 0x100 | 0x40000 | 0x200000,
} as const;

/** Per-tile collision flags of the loaded regions. */
export interface CollisionMap {
  readonly baseX: number;
  readonly baseY: number;
  readonly width: number;
  readonly height: number;
  /** Flags of a world tile; outside the map = fully blocked. */
  flags(x: number, y: number, plane: number): number;
  /** One step (dx, dy in -1..1) for a size-s actor at its SW tile (WorldArea.canTravelInDirection). */
  canStep(area: Area, dx: number, dy: number): boolean;
  /** WorldArea.hasLineOfSightTo. Not symmetric. */
  hasLineOfSight(from: Area, to: Area): boolean;
  /** One ray between the closest tiles of the two footprints, from `from` (rayLineOfSight). Not symmetric. */
  hasSightRay(from: Area, to: Area): boolean;
}

/** Builds collision from decoded map squares and loc defs (engine-owned). */
export type BuildCollision = (squares: readonly MapSquare[], loc: (id: number) => LocDef | undefined) => CollisionMap;

/** Combat numbers of an npc (encounter-supplied, from the def + wiki). */
export interface NpcCombat {
  readonly hitpoints: number;
  readonly attack: number;
  readonly strength: number;
  readonly defence: number;
  readonly ranged: number;
  readonly magic: number;
  readonly defenceBonus: { readonly stab: number; readonly slash: number; readonly crush: number; readonly magic: number; readonly ranged: number };
  readonly attackBonus: number;
  /**
   * Attack bonus per attack style (wiki "Aggressive stats": melee attack, magic attack, ranged attack); absent =
   * attackBonus for every style. The engine fills it from NPC_STATS when an encounter leaves it out.
   */
  readonly attackBonuses?: { readonly melee: number; readonly ranged: number; readonly magic: number };
  /** Ranged defence by the attacker's ammo class (2024 rebalance); absent = defenceBonus.ranged for all three. */
  readonly rangedDefence?: RangedDefence;
  /** Ticks between attacks (controllers may override per attack). */
  readonly attackSpeed: number;
  /** Lowest Defence level drains reach (Ocellus: 60% of base); absent = 0. Filled from NPC_STATS. */
  readonly defenceFloor?: number;
  /**
   * Flat armour: taken off every successful player melee or ranged hitsplat (negative adds), never magic, poison or
   * fixed damage [W Flat_armour 15428520]. Set by the encounter (NPC_STATS rows carry the wiki value); absent = 0.
   */
  readonly flatArmour?: number;
}

/** Ammo class a ranged attack rolls against (wiki Ranged): light darts/knives/thrown, standard arrows, heavy bolts. */
export type RangedClass = 'light' | 'standard' | 'heavy';
export type RangedDefence = { readonly [K in RangedClass]: number };

/** Spawn request from an encounter. */
export interface NpcSpawn {
  readonly npcId: number;
  /** An encounter-controlled actor that uses a player model. */
  readonly appearance?: PlayerAppearance;
  readonly name: string;
  readonly combatLevel: number;
  readonly tile: Tile;
  readonly size: number;
  readonly standSeq: number;
  readonly walkSeq: number;
  readonly orientation: number;
  readonly combat: NpcCombat;
  /** Shown in the boss bar. */
  readonly boss?: boolean;
  /** False = the player cannot attack it (no Attack op: the glyph, some adds); absent = attackable. */
  readonly attackable?: boolean;
  /** Starting hp below combat.hitpoints (the boss bar still counts the full pool); absent = full. */
  readonly hp?: number;
  /** Starting Defence level below combat.defence (drained by a team before this point); absent = full. */
  readonly defence?: number;
  /**
   * False = no entity clip: other npcs walk onto its tiles and it walks onto theirs (the server's per-npc flag,
   * not in the cache def); absent = it blocks and is blocked (docs/engine.md 4.1).
   */
  readonly blocksNpcs?: boolean;
  /** Ice spells can freeze it (stepToward stands still); absent = true, except a `boss` (false). */
  readonly freezable?: boolean;
  /**
   * Flying (wiki attribute): the player's melee is refused unless the weapon is a halberd or a salamander, magic
   * specials of melee weapons included (docs/combat.md 13). Absent = not flying.
   */
  readonly flying?: boolean;
}

/** What transformNpc may change: everything but the npc's place, facing and hit points (docs/engine.md 16). */
export type NpcTransform = Partial<Omit<NpcSpawn, 'tile' | 'orientation' | 'hp' | 'defence'>>;

/** Attack bonuses of the player's worn gear. */
export interface AttackBonuses {
  readonly stab: number;
  readonly slash: number;
  readonly crush: number;
  readonly magic: number;
  readonly ranged: number;
}

/** A hit about to land on an npc (NpcController.modifyIncoming). */
export interface IncomingHit {
  readonly source: ActorRef;
  readonly style: CombatStyle;
  readonly damage: number;
  /** Player melee hits: the attack type rolled (style button or special). */
  readonly meleeType?: MeleeType;
  /** Player weapon and spell hits: the worn attack bonuses when the attack fired. */
  readonly attackBonuses?: AttackBonuses;
  /** Player weapon and spell hits: the attack's max hit when it fired (a special's or a spell's own). */
  readonly maxHit?: number;
  /** Player weapon and spell hits: the accuracy roll ('miss' = a 0 that missed; a spell or staff miss never lands). */
  readonly accuracy?: 'hit' | 'miss';
}

/** The player's attack on an npc as the npc's controller sees it (refuseAttack, modifyPlayerAttack; docs/engine.md 18). */
export interface PlayerAttackInfo {
  readonly style: CombatStyle;
  /** Melee: the attack type (style button or special). */
  readonly meleeType?: MeleeType;
  /** Worn weapon obj id; absent = unarmed. */
  readonly weapon?: number;
  /** Weapon category ('polearm', 'salamander', 'unarmed', ...). */
  readonly category: string;
  /** Spell obj id of a cast (manual or autocast). */
  readonly spell?: number;
  /** A special attack is armed (weapon attacks only). */
  readonly special: boolean;
}

/** What an npc's controller changes in a player attack on it before the roll (NpcController.modifyPlayerAttack). */
export interface PlayerAttackMod {
  /** Multiplier on the player's attack roll (Royal Titans' 6x ranged); absent = 1. */
  readonly accuracy?: number;
  /** Every accuracy roll of the attack passes (no roll drawn). */
  readonly alwaysHit?: boolean;
  /** A hit deals its max: single-roll weapon attacks and spells (multi-hit specials roll as usual). */
  readonly maxHit?: boolean;
  /**
   * Only on the attack's target: more npcs the same swing or cast hits, each with one roll of its own against its
   * own Defence (their own modifyPlayerAttack accuracy / alwaysHit / maxHit apply) at the attack's max hit and delay.
   */
  readonly alsoHit?: readonly NpcState[];
}

/** A player attack as it fires (EncounterInstance.onPlayerAttack): the roll on its target, before it lands. */
export interface PlayerLaunch {
  readonly style: CombatStyle;
  readonly maxHit: number;
  /** Damage of every splat queued on the target, summed (0 on a miss or splash). */
  readonly damage: number;
  readonly accuracy: 'hit' | 'miss';
  /** Tick the first splat lands on the target. */
  readonly applyTick: TickNo;
}

/**
 * An npc hit's outcome on the player (HitSpec.onRoll at prayerTick, EncounterInstance.onPlayerHit at applyTick).
 * accuracy 'none' = no roll was made (a protection prayer blocked it fully); an 'always' hit reads 'hit'.
 */
export interface HitRoll {
  readonly prayed: Prayer | null;
  readonly accuracy: 'hit' | 'miss' | 'none';
  /** Damage rolled, after the cap at the player's hp (Power of Death and the bulwark cut it later, at landing). */
  readonly damage: number;
}

/** Live npc state. Encounters read it and change it only through EncounterContext. */
export interface NpcState {
  readonly index: number;
  readonly key: ActorKey;
  readonly spawn: NpcSpawn;
  readonly tile: Tile;
  readonly prevTile: Tile;
  readonly hp: number;
  readonly maxHp: number;
  /** Current Defence level (lowered by specs, never below combat.defenceFloor; setNpcDefence sets it). */
  readonly defence: number;
  /** Poison severity (a proc hits floor((s + 4) / 5)); 0 = not poisoned. */
  readonly poisonSeverity: number;
  /** Envenomed: the next venom proc's damage (6, +2 a proc, at most 20); absent = not envenomed. */
  readonly venomDamage?: number;
  readonly dead: boolean;
  readonly target: ActorRef | null;
  readonly spawnTick: TickNo;
  /** Encounter-private state bag (controller data). */
  readonly data: Record<string, unknown>;
}

/** Live local-player state. */
export interface PlayerState {
  readonly pid: number;
  readonly key: ActorKey;
  readonly tile: Tile;
  readonly prevTile: Tile;
  readonly skills: SkillLevels;
  readonly prayerPoints: number;
  readonly prayers: ReadonlySet<Prayer>;
  readonly runEnergy: number;
  readonly running: boolean;
  readonly specEnergy: number;
  readonly inventory: readonly (ItemStack | null)[];
  readonly equipment: { readonly [K in EquipSlot]?: ItemStack };
  readonly attackTimer: number;
  readonly foodTimer: number;
  readonly potionTimer: number;
  readonly comboTimer: number;
  /** Current interaction (attacking an npc), null = none. */
  readonly interaction: { readonly npcIndex: number; readonly op: number } | null;
  /** Remaining route checkpoints. */
  readonly route: readonly Tile[];
  readonly dead: boolean;
  /** Deaths the Invincible option turned into a reset to full hitpoints this run. */
  readonly deathsAvoided: number;
  /** Damage over time, immunities and the run lock (docs/engine.md 17); absent until an encounter or cure sets one. */
  readonly effects?: PlayerEffects;
  /**
   * Forced movement lock (forceMovePlayer, walkPlayer): through `until` move and attack clicks are refused and the
   * player does not attack; `run` = a forced walk runs. Absent until first used.
   */
  readonly lock?: { readonly until: TickNo; readonly run: boolean };
}

/** Player status effects (docs/engine.md 17). Ticks are inclusive. */
export interface PlayerEffects {
  /** Poison: severity (damage floor((s + 4) / 5), one less per proc) and the next proc tick. */
  readonly poison?: { readonly severity: number; readonly nextTick: TickNo };
  /** Venom: the next proc's damage (6, +2 a proc, at most 20) and its tick. */
  readonly venom?: { readonly damage: number; readonly nextTick: TickNo };
  readonly poisonImmuneUntil?: TickNo;
  readonly venomImmuneUntil?: TickNo;
  /** Burn: one expiry tick per stack (at most 5) and the next burn tick. */
  readonly burn?: { readonly stacks: readonly TickNo[]; readonly nextTick: TickNo };
  /** Bleed: damage every `every` ticks and on every tick the player runs, from `from` through `until`. */
  readonly bleed?: { readonly damage: number; readonly every: number; readonly nextTick: TickNo; readonly from: TickNo; readonly until: TickNo };
  /** The run toggle is refused through this tick (EncounterContext.setPlayerRun). */
  readonly runLockedUntil?: TickNo;
}

/** Read-only world view for encounters, ui and debug. */
export interface World {
  readonly tick: TickNo;
  readonly collision: CollisionMap;
  readonly player: PlayerState;
  /** Npcs in index order (processing order). */
  readonly npcs: readonly NpcState[];
  readonly rng: Rng;
  npc(index: number): NpcState | undefined;
  /** Chebyshev distance between two footprints, edge to edge (WorldArea.distanceTo2D). */
  distance(a: Area, b: Area): number;
  /** Footprints touch on a side (WorldArea.isInMeleeDistance). */
  inMeleeRange(a: Area, b: Area): boolean;
}

/** Hitsplat kinds a damaging hit may show on the player. */
export type PlayerSplat = 'damage' | 'poison' | 'venom' | 'burn' | 'bleed';

/**
 * An attack on an actor (docs/engine.md 6, 13). The engine resolves prayer and the roll at prayerTick in the
 * player phase, after that tick's packets, then applies the damage at applyTick.
 */
export interface HitSpec {
  readonly source: ActorRef;
  readonly target: ActorRef;
  readonly style: CombatStyle;
  /** Defence bonus a melee hit rolls against; absent = stab. */
  readonly meleeType?: MeleeType;
  /** Share (0..1) of the player's Defence level the accuracy roll ignores (Colosseum Relentless I / II); absent = none. */
  readonly defenceBypass?: number;
  readonly maxHit: number;
  /** Lowest damage when it hits (minHit..maxHit; equal = fixed); absent = 0. */
  readonly minHit?: number;
  /** With the matching protection prayer on at prayerTick, roll this range instead of blocking. */
  readonly prayed?: { readonly minHit: number; readonly maxHit: number };
  /**
   * Typeless accuracy: the attack roll and the player's defence roll are each the mean over these styles
   * (TzKal-Zuk: ranged and magic). Absent = `style` alone.
   */
  readonly accuracyStyles?: readonly CombatStyle[];
  /** Tick the protection prayer is read and the damage rolled (>= now). */
  readonly prayerTick: TickNo;
  /** Tick the hitsplat lands (>= prayerTick). */
  readonly applyTick: TickNo;
  /** 'roll' = npc attack roll vs player defence; 'always' = no accuracy check. */
  readonly accuracy: 'roll' | 'always';
  /** With accuracy 'roll': a fixed chance (0..1) instead of both rolls. Attack-roll modifiers such as prayedAccuracy do not apply. */
  readonly hitChance?: number;
  /** Protection prayer blocks it fully (false for prayer-ignoring attacks). */
  readonly blockedByPrayer: boolean;
  /** Cap the roll at the target's hp at prayerTick (tick-eating survives); false for uncapped attacks. */
  readonly capped: boolean;
  /** Fraction of current Defence drained when this hit damages an NPC. */
  readonly drainDefence?: number;
  /** Label in the damage-taken table ("TzTok-Jad magic"). */
  readonly label: string;
  /** Hitsplat a damaging hit shows on the player; absent = damage (Olm's acid pools: poison, hitsplat 65). */
  readonly splat?: PlayerSplat;
  /** Called at prayerTick right after the prayer read and the roll (an impact or splash gfx sent at the cast). */
  readonly onRoll?: (roll: HitRoll) => void;
  /**
   * The player's defence roll is this style's, the attack roll stays `style`'s (magical ranged: style 'ranged',
   * defenceStyle 'magic', the Thermonuclear smoke devil's infobox style). Replaces accuracyStyles on the defence side.
   */
  readonly defenceStyle?: CombatStyle;
  /** Multiplier on the npc's attack roll while the matching protection prayer is on (with `prayed`); absent = 1. */
  readonly prayedAccuracy?: number;
  /**
   * Damage multiplier (floored) while a protection prayer other than the matching one is on (the Nightmare's melee:
   * 1.2, "120% of her base damage if using the incorrect protection prayer" [W The_Nightmare 15429050]).
   */
  readonly wrongPrayer?: number;
  /** A missed roll shows no hitsplat (an npc spell's splash); the hit event and onPlayerHit still come. */
  readonly hideMiss?: boolean;
  /** The hitsplat shows this many client cycles after applyTick starts (a splat at the projectile's end); damage lands at applyTick. */
  readonly splatDelay?: number;
}

/** Something that happened this tick (death screen table, stats, practice panel). */
export type CombatEvent =
  | { readonly kind: 'hit'; readonly tick: TickNo; readonly source: ActorRef; readonly target: ActorRef; readonly style: CombatStyle; readonly damage: number; readonly prayed: Prayer | null; readonly label: string }
  | { readonly kind: 'heal'; readonly tick: TickNo; readonly target: ActorRef; readonly amount: number }
  | { readonly kind: 'death'; readonly tick: TickNo; readonly actor: ActorRef }
  | { readonly kind: 'attack'; readonly tick: TickNo; readonly source: ActorRef; readonly target: ActorRef; readonly style: CombatStyle; readonly maxHit: number; readonly expected: number };

/** What one tick did. */
export interface TickReport {
  readonly tick: TickNo;
  /** Packets applied this tick, in order (debug overlay "no dead clicks"). */
  readonly applied: readonly InputPacket[];
  /** Packets that had no effect, with the game rule that refused them. */
  readonly refused: readonly { readonly packet: InputPacket; readonly reason: string }[];
  readonly events: readonly CombatEvent[];
  readonly status: 'running' | 'won' | 'lost';
  /** The home teleport finished this tick: the app returns to the boss select screen. */
  readonly homeTeleport?: true;
}

/** Data tables the engine needs that are not in the cache contract. */
export interface ItemTables {
  combat(objId: number): ItemCombatStats | undefined;
  consumable(objId: number): ConsumableDef | undefined;
  /** Every obj id with combat or consumable data (the modal's item picker). */
  ids(): readonly number[];
}

/** Factory src/engine exports as createItemTables. */
export type CreateItemTables = () => ItemTables;

/** Start parameters for one run. */
export interface EngineStart {
  readonly encounter: Encounter;
  readonly options: EncounterOptions;
  readonly loadout: Loadout;
  readonly collision: CollisionMap;
  readonly items: ItemTables;
  /** Becomes EncounterContext.assets. */
  readonly assets: Assets;
  readonly seed: number;
}

/** The simulation. One tick = one runTick call; deterministic for a seed + packet log. */
export interface Engine {
  readonly world: World;
  start(start: EngineStart): void;
  /** Run one tick with the packets stamped before its boundary (InputQueue.take). */
  runTick(packets: readonly InputPacket[]): TickReport;
  /** Output of the last tick. */
  snapshot(): WorldSnapshot;
  /** The running encounter's start camera target while it has no npc up (EncounterInstance.cameraTarget). */
  cameraTarget(): { readonly tile: Tile; readonly size: number; readonly height?: number } | null;
}

/** Factory src/engine exports as createEngine; the add-on builds each snapshot's overlay list (src/shared/addon.ts). */
export type CreateEngine = (opts?: { readonly addon?: SimAddon | null }) => Engine;
