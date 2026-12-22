// Mutable engine-side actor state. Exposed read-only through the World / NpcState / PlayerState contracts.

import {
  EQUIP_SLOTS,
  SKILLS,
  type AttackBonuses,
  type MeleeType,
  type Autocast,
  type Spellbook,
  type ActorKey,
  type ActorRef,
  type ActorSpotAnim,
  type Assets,
  type Bonuses,
  type EquipSlot,
  type ForceMove,
  type HitRoll,
  type HitSpec,
  type ItemStack,
  type ItemTables,
  type Loadout,
  type NpcCombat,
  type NpcSpawn,
  type OverheadIcon,
  type PlayerEffects,
  type Prayer,
  type SeqPlay,
  type Skill,
  type Tile,
  type TransparencyFade,
  type WeaponStyle,
} from '../shared';
import { ammoKind, itemName, UNARMED, VOID, weaponExtra, type WeaponExtra } from './items/table';
import type { VoidSet } from './combat';
import type { ActiveTimed } from './consumables';
import { VOID_MELEE_HELM } from './gear';

export type MutableSkills = { [K in Skill]: { base: number; current: number } };

/** Per-actor presentation state carried into the snapshot. */
export interface Presentation {
  actionSeq: SeqPlay | null;
  spotAnims: ActorSpotAnim[];
  orientation: number;
  facing: ActorRef | null;
  moveMode: 'none' | 'walk' | 'run' | 'teleport';
  healthUntil: number;
  /** Tiles stepped onto this tick, in order (ActorView.steps). */
  steps: Tile[];
}

export interface NpcInternal extends Presentation {
  readonly index: number;
  readonly key: ActorKey;
  /** Replaced whole by transformNpc / setNpcAttackable (the same npc in a new form). */
  spawn: NpcSpawn;
  tile: Tile;
  prevTile: Tile;
  hp: number;
  maxHp: number;
  defence: number;
  dead: boolean;
  target: ActorRef | null;
  readonly spawnTick: number;
  readonly data: Record<string, unknown>;
  removed: boolean;
  /** Overhead text (say) and the cycle it hides after. */
  overheadText: string | null;
  overheadUntil: number;
  /** Overhead prayer icon (setNpcOverhead), null = none. */
  overhead: OverheadIcon | null;
  /** Model transparency fade (fadeNpc), null = opaque. */
  transparency: TransparencyFade | null;
  /** Face coordinate (docs/facing.md 2): re-aimed whenever it stands; null = none. */
  faceCoord: Tile | null;
  /** Tick of the last instant face (snap, no turn). */
  instantTick: number;
  /** Frozen through this tick (ice spells); -1 = not frozen. */
  frozenUntil: number;
  /** No new freeze through this tick (5 ticks after a freeze ends). */
  freezeImmuneUntil: number;
  /** Current Attack level (Shadow spells drain it once). */
  attack: number;
  attackDrained: boolean;
  /** Poison severity (damage floor((s + 4) / 5), one less per proc); 0 = not poisoned. */
  poisonSeverity: number;
  /** Tick of the next poison or venom proc (every 30 ticks from the poisoning; one timer for both). */
  poisonNextTick: number;
  /** Magic defence bonus lowered by Soul Rend (never below 0 from a positive bonus). */
  magicDefenceDrain: number;
  /** Last forced movement (forceMoveNpc); absent until one is given, so old replays hash the same. */
  forceMove?: ForceMove;
  /** Envenomed (venomNpc): the next proc's damage; absent until used. */
  venomDamage?: number;
  /** The player stepped on this size-1 npc's tile: it stops blocking other npcs until it moves or a blocking npc's step covers its tile (docs/engine.md 4.1); absent otherwise. */
  blockCleared?: true;
}

/** A player hit on an npc, rolled at the attack, landing in the npc phase of applyTick. */
export interface NpcHit {
  readonly npcIndex: number;
  readonly damage: number;
  readonly applyTick: number;
  readonly source: ActorRef;
  readonly style: HitSpec['style'];
  readonly label: string;
  /** Spotanim shown on the npc when it lands (enchanted bolt effect). */
  readonly spot?: number;
  /** Share of the npc's current Defence removed when this hit deals damage (dragon warhammer). */
  readonly drainDefence?: number;
  /** Defence levels removed when this hit deals damage (Division). */
  readonly drainDefenceFlat?: number;
  /** Defence lowered by the damage dealt (Warstrike). */
  readonly drainByDamage?: boolean;
  /** Item id of the weapon whose special attack rolled this hit (WorldSnapshot.specHits); absent = a normal attack. */
  readonly spec?: number;
  /** Hitpoints the player heals when this hit lands (Toxic Siphon). */
  readonly healPlayer?: number;
  /** Share of the damage dealt the player heals when it lands (Blood spells). */
  readonly healShare?: number;
  /** Share of the npc's Attack drained when it lands, once per npc (Shadow spells). */
  readonly drainAttack?: number;
  /** Poison severity applied when it lands for damage (Smoke spells, rolled at the cast). */
  readonly poison?: number;
  /** Lowers the npc's magic defence bonus by the damage dealt (Soul Rend). */
  readonly drainMagicDefence?: boolean;
  /** Share removed from the npc's highest offensive level when it lands for damage (Shield Bash). */
  readonly drainHighest?: number;
  /** Player melee: the attack type rolled (IncomingHit.meleeType). */
  readonly meleeType?: MeleeType;
  /** Player attacks: worn attack bonuses when it fired (IncomingHit.attackBonuses). */
  readonly attackBonuses?: AttackBonuses;
  /** Player attacks: the attack's max hit (IncomingHit.maxHit). */
  readonly maxHit?: number;
  /** Player attacks: the accuracy roll (IncomingHit.accuracy). */
  readonly accuracy?: 'hit' | 'miss';
}

/** An npc hit on the player: prayer + roll at prayerTick, damage at applyTick. */
export interface PlayerHit {
  readonly spec: HitSpec;
  /** Attacker numbers captured when queued (the npc may be gone by the roll). */
  readonly combat: NpcCombat | null;
  /** Dropped at prayerTick when this returns true (queueHitIf). */
  readonly cancelIf?: () => boolean;
  resolved: boolean;
  damage: number;
  prayed: Prayer | null;
  /** The accuracy roll at prayerTick ('none' = blocked by prayer, no roll). */
  accuracy: HitRoll['accuracy'];
}

export interface PlayerInternal extends Presentation {
  readonly pid: number;
  readonly key: ActorKey;
  tile: Tile;
  prevTile: Tile;
  skills: MutableSkills;
  prayerPoints: number;
  prayers: Set<Prayer>;
  runEnergy: number;
  running: boolean;
  specEnergy: number;
  inventory: (ItemStack | null)[];
  equipment: { [K in EquipSlot]?: ItemStack };
  attackTimer: number;
  foodTimer: number;
  potionTimer: number;
  comboTimer: number;
  /** Running timed potions and the hitpoints a potion took since its hitsplat was drawn (consumables.ts). */
  timed: ActiveTimed[];
  selfDamage: number;
  interaction: { npcIndex: number; op: number } | null;
  route: Tile[];
  dead: boolean;
  deathsAvoided: number;
  // Engine-only.
  styleIndex: number;
  autoRetaliate: boolean;
  drainCounter: number;
  activatedThisTick: Set<Prayer>;
  quickPrayers: Prayer[];
  quickPrayersOn: boolean;
  destination: Tile | null;
  routeRun: boolean;
  /** Target tile the chase path was computed for. */
  chaseTile: Tile | null;
  cantReachSaid: boolean;
  unlocks: Loadout['unlocks'];
  /** Whole xp gained this tick. */
  xpDrops: { [K in Skill]?: number };
  /** Total xp per skill in tenths, as the game stores it. */
  xpTenths: { [K in Skill]: number };
  predictedHit: number | null;
  specArmed: boolean;
  specTicks: number;
  /** Tick the home teleport was cast, null when not casting. */
  homeTele: number | null;
  /** Rooted through this tick (EncounterContext.holdPlayer: web, stun); -1 = free. */
  heldUntil: number;
  /** The hold is a stun: no attacks or move / attack clicks either. */
  stunned: boolean;
  statTicks: number;
  spellbook: Spellbook;
  autocast: Autocast | null;
  runePouch: ItemStack[];
  /** Spell of a manual cast (spell on npc) waiting on the interaction, null = none. */
  castSpell: number | null;
  /** The summoned thrall (an engine-owned npc), null = none (src/engine/thrall.ts). */
  thrall: { npcIndex: number; spell: number; until: number; nextAttack: number; sayTick: number } | null;
  /** No resurrection cast before this tick. */
  thrallReadyTick: number;
  /** Death Charge armed through this tick (-1 = not), and the next tick it can be cast. */
  deathChargeUntil: number;
  deathChargeReadyTick: number;
  /** Power of Death halves melee damage taken through this tick (-1 = off). */
  meleeShieldUntil: number;
  /** Soulreaper axe soul stacks (0..5) and the tick of the last attack or decay. */
  soulStacks: number;
  soulTick: number;
  /** Zorya's flow attacks stored and the last tick they keep. */
  zoryaFlow: number;
  zoryaUntil: number;
  // Optional and unset until first used, so old replays hash the same (stateHash walks every key).
  /** Poison, venom, burn, bleed, immunities, run lock (docs/engine.md 17). */
  effects?: { -readonly [K in keyof PlayerEffects]: PlayerEffects[K] };
  /** Forced chat (sayPlayer) and the cycle it hides after. */
  overheadText?: string;
  overheadUntil?: number;
  /** Last exact move (forceMovePlayer) and the forced movement lock (PlayerState.lock). */
  forceMove?: ForceMove;
  lock?: { until: number; run: boolean };
  /** Walking to a clickable loc or to an npc for a non-Attack op / an item use; absent until used. */
  approach?: Approach;
}

/** What the player walks to before the encounter is told (onLocOp, onOp, onItemUse). */
export type Approach =
  | { readonly kind: 'loc'; readonly id: number; readonly tile: Tile; readonly sizeX: number; readonly sizeY: number; readonly op: number }
  | { readonly kind: 'npc'; readonly npcIndex: number; readonly op: number; readonly item?: { readonly slot: number; readonly id: number } };

/** Ticks between natural stat restore / hp regen steps (wiki: 60 s). */
export const STAT_TICKS = 100;

export function createPlayer(loadout: Loadout, tile: Tile): PlayerInternal {
  const skills = Object.fromEntries(SKILLS.map((s) => [s, { base: loadout.stats[s], current: loadout.stats[s] }])) as MutableSkills;
  const equipment: { [K in EquipSlot]?: ItemStack } = {};
  for (const slot of EQUIP_SLOTS) {
    const it = loadout.equipment[slot];
    if (it) equipment[slot] = { ...it };
  }
  return {
    pid: 0,
    key: 'p0',
    tile,
    prevTile: tile,
    skills,
    prayerPoints: loadout.stats.prayer,
    prayers: new Set(),
    runEnergy: 10000,
    running: true,
    specEnergy: 1000,
    inventory: loadout.inventory.map((s) => (s ? { ...s } : null)),
    equipment,
    attackTimer: 0,
    foodTimer: 0,
    potionTimer: 0,
    comboTimer: 0,
    timed: [],
    selfDamage: 0,
    interaction: null,
    route: [],
    dead: false,
    deathsAvoided: 0,
    styleIndex: Math.max(0, loadout.styleIndex ?? 0),
    autoRetaliate: false,
    drainCounter: 0,
    activatedThisTick: new Set(),
    quickPrayers: [...new Set(loadout.quickPrayers ?? [])],
    quickPrayersOn: false,
    destination: null,
    routeRun: true,
    chaseTile: null,
    cantReachSaid: false,
    unlocks: loadout.unlocks,
    xpDrops: {},
    xpTenths: Object.fromEntries(SKILLS.map((s) => [s, 10 * xpForLevel(loadout.stats[s])])) as { [K in Skill]: number },
    predictedHit: null,
    specArmed: false,
    specTicks: 0,
    homeTele: null,
    heldUntil: -1,
    stunned: false,
    statTicks: 0,
    spellbook: loadout.spellbook ?? 'standard',
    autocast: loadout.autocast ? { ...loadout.autocast } : null,
    runePouch: (loadout.runePouch ?? []).map((s) => ({ ...s })),
    castSpell: null,
    thrall: null,
    thrallReadyTick: 0,
    deathChargeUntil: -1,
    deathChargeReadyTick: 0,
    meleeShieldUntil: -1,
    soulStacks: 0,
    soulTick: 0,
    zoryaFlow: 0,
    zoryaUntil: -1,
    actionSeq: null,
    spotAnims: [],
    orientation: 0,
    facing: null,
    moveMode: 'none',
    healthUntil: -1,
    steps: [],
  };
}

/** Experience at the start of a level (wiki Experience formula). */
export function xpForLevel(level: number): number {
  let points = 0;
  for (let l = 1; l < level; l++) points += Math.floor(l + 300 * 2 ** (l / 7));
  return Math.floor(points / 4);
}

const ZERO = { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 };

/** Worn bonuses; ammo ranged strength counts only for the ammo the weapon fires (docs/engine.md 7). */
export function wornBonuses(p: PlayerInternal, items: ItemTables): Bonuses {
  const att = { ...ZERO };
  const def = { ...ZERO };
  let strength = 0, rangedStrength = 0, magicDamage = 0, prayer = 0;
  const extra = weaponExtra(p.equipment.weapon?.id);
  for (const slot of EQUIP_SLOTS) {
    const it = p.equipment[slot];
    const stats = it ? items.combat(it.id) : undefined;
    if (!it || !stats) continue;
    const b = stats.bonuses;
    for (const k of ['stab', 'slash', 'crush', 'magic', 'ranged'] as const) {
      att[k] += b.attack[k];
      def[k] += b.defence[k];
    }
    strength += b.strength;
    magicDamage += b.magicDamage;
    prayer += b.prayer;
    if (slot === 'ammo') {
      if (extra.ammo !== 'none' && ammoKind(it.id) === extra.ammo) rangedStrength += b.rangedStrength;
    } else rangedStrength += b.rangedStrength;
  }
  rangedStrength += extra.impliedAmmoStrength ?? 0;
  // Charged Dizana's quiver: +10 ranged attack, +1 ranged strength for arrows and bolts it fires [W Dizana's_quiver "Charging"].
  const cape = p.equipment.cape ? itemName(p.equipment.cape.id) ?? '' : '';
  const fired = p.equipment.ammo ?? p.equipment.quiver;
  if (/dizana's quiver/i.test(cape) && !/uncharged/i.test(cape) && (extra.ammo === 'arrow' || extra.ammo === 'bolt') && fired && ammoKind(fired.id) === extra.ammo) {
    att.ranged += 10;
    rangedStrength += 1;
  }
  return { attack: att, defence: def, strength, rangedStrength, magicDamage, prayer };
}

export interface WeaponView {
  readonly id: number | undefined;
  readonly speed: number;
  readonly range: number;
  readonly category: string;
  readonly styles: readonly WeaponStyle[];
  readonly extra: WeaponExtra;
}

export function weaponOf(p: PlayerInternal, items: ItemTables): WeaponView {
  const id = p.equipment.weapon?.id;
  const w = id !== undefined ? items.combat(id)?.weapon : undefined;
  if (!w) return { id: undefined, ...UNARMED };
  return { id, speed: w.speed, range: w.range, category: w.category, styles: w.styles, extra: weaponExtra(id) };
}

export function currentStyle(p: PlayerInternal, w: WeaponView): WeaponStyle {
  return w.styles[Math.min(p.styleIndex, w.styles.length - 1)] ?? UNARMED.styles[0]!;
}

export function voidSet(p: PlayerInternal): VoidSet {
  const e = p.equipment;
  const top = e.body?.id;
  const legs = e.legs?.id;
  const full =
    e.hands?.id === VOID.gloves && top !== undefined && (VOID.tops as readonly number[]).includes(top) && legs !== undefined && (VOID.robes as readonly number[]).includes(legs);
  if (!full) return 'none';
  const elite = top === VOID.eliteTop && legs === VOID.eliteRobe;
  if (e.head?.id === VOID.rangedHelm) return elite ? 'elite_ranged' : 'ranged';
  if (e.head?.id === VOID.mageHelm) return elite ? 'elite_magic' : 'magic';
  // Void melee: x1.1 accuracy and strength (combat.md 1.4).
  if (e.head?.id === VOID_MELEE_HELM) return 'melee';
  return 'none';
}

/** Empty Assets for engine tests. */
export const NO_ASSETS: Assets = {
  cacheId: 0,
  require: async () => {},
  npc: () => undefined,
  seq: () => undefined,
  spotAnim: () => undefined,
  obj: () => undefined,
  loc: () => undefined,
  kit: () => undefined,
  underlay: () => undefined,
  overlay: () => undefined,
  hitsplat: () => undefined,
  healthbar: () => undefined,
  model: () => undefined,
  frame: () => undefined,
  framemap: () => undefined,
  skeletalHeader: () => undefined,
  texture: () => undefined,
  textures: () => [],
  sprite: () => undefined,
  font: () => undefined,
  mapSquare: () => undefined,
  soundBytes: () => undefined,
};
