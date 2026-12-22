// Fortis Colosseum waves 1-11 (docs/bosses/colosseum.md). Every value names its source:
//   WIKI   oldschool.runescape.wiki Fortis_Colosseum (oldid 15404131), Fortis_Colosseum/Strategies (15429707),
//          Fortis_Colosseum/Modifiers (15163385) and the monster pages (Serpent_shaman, Jaguar_warrior,
//          Javelin_Colossus 15411467, Manticore 15200487, Shockwave_Colossus 15200488,
//          Minotaur_(Fortis_Colosseum) 15412054, Fremennik_warband_archer 15263423 / _seer 15200484 /
//          _berserker 15299774)
//   CACHE  the game cache (npc stats and ids, seq and spotanim ids, region 7216 collision)
//   REC    our recordings of real wave runs, checked by tick: replays/_transcripts/poh/
//          community_bosses_OSRS-Colosseum-1232-rev238-LeaguesVI.txt (waves 1-3) and ...-1239-rev238-... (waves 1-11);
//          "REC all" = counted over all 59 Colosseum transcripts there (451 wave starts)
//   UNVERIFIED  no source above says it: a guess, or a number from a third-party table / observation that neither the
//          wiki nor our recordings confirmed

import type { NpcCombat, NpcSpawn, Tile } from '../../shared';

/** Map square of the arena (28, 48), the same one Sol Heredit's wave 12 uses (CACHE). */
export const REGION = 7216;
const ORIGIN = { x: 28 * 64, y: 48 * 64 } as const;
/** A tile of the arena by its coordinates inside the map square. */
export const local = (x: number, y: number): Tile => ({ x: ORIGIN.x + x, y: ORIGIN.y + y, plane: 0 });
/** The coordinates inside the map square. */
export const localOf = (t: Tile): [number, number] => [t.x - ORIGIN.x, t.y - ORIGIN.y];

export type Kind = 'shaman' | 'jaguar' | 'javelin' | 'manticore' | 'shockwave' | 'minotaur' | 'berserker' | 'archer' | 'seer';
export type WaveKind = Exclude<Kind, 'berserker' | 'archer' | 'seer'>;
export type Style = 'melee' | 'ranged' | 'magic';

// ---- ids ----

export const MINIMUS = { npcId: 12808, stand: 11092, spawn: 10862 } as const;
export const BEES_ID = 12823;
export const BEES_SEQ = { spawn: 10821, attack: 10823, despawn: 10824 } as const;
export const SAND_LOC = 50746;

/**
 * Where the player stands when wave 1 starts (REC 1232 tick 31: (1824, 3101)). The player arrives at (32, 22) and walks
 * to Minimus, so the start tile is the player's own choice; this is the recorded one.
 */
export const PLAYER_START = local(32, 29);
/** Minimus before wave 1 (REC 1232 tick 19: (1824, 3106) saying the greeting). */
export const MINIMUS_START = local(32, 34);
export const GREETING = 'Let me know when you want to begin.';

// ---- timings ----

/** Monsters are placed 5 ticks after Minimus is gone (REC 1232: Minimus removed tick 26, "Wave: 1" and the adds tick 31; 1232 waves 2-3 the same). */
export const WAVE_START_DELAY = 5;
/** A monster cannot attack before the third tick after it was placed (REC 1232: the shaman's first cast on S+3 then every 5; 1239: a manticore's charge starts S+7 = first orb S+13). */
export const FIRST_ATTACK_DELAY = 3;
/** Reinforcements arrive 66 ticks after the monsters were placed (REC 1239 waves 2 and 3: jaguar +66 both; WIKI: after 40 seconds). */
export const REINFORCEMENT_DELAY = 66;
/** Ticks from the death seq until the npc is gone (REC all: 3 for the warband, shaman, jaguar, javelin in 2331 of 2331; 4 for the manticore 291, shockwave 100, minotaur 14). */
export const DEATH_TICKS: Record<Kind, number> = {
  shaman: 3, jaguar: 3, javelin: 3, manticore: 4, shockwave: 4, minotaur: 4, berserker: 3, archer: 3, seer: 3,
};
/** Ticks from "Wave N completed!" until Minimus appears (REC 1232: line tick 48, Minimus tick 51; waves 2 and 3 the same). */
export const INTERMISSION_DELAY = 3;
/** A warbander first steps two ticks after it appeared, every other monster one (REC all: 1494 of 1497 warbanders S+2; 1253 of 1260 others S+1). */
export const WARBAND_WALK_AFTER = 2;

// ---- spawns ----

/** Where a wave's monsters can be placed, their south-west tile in map-square coordinates (REC all: 1144 of the 1171 non-warband adds on a wave's first tick stand on one of these twelve, no other tile more than 3 times). */
export const SPAWN_POINTS: readonly (readonly [number, number])[] = [
  [19, 32], [25, 34], [19, 37], [29, 37], [35, 37], [33, 42], [29, 31], [35, 31], [32, 27], [40, 35], [44, 37], [44, 32],
];
/** A spawn point within this many tiles of the player (Chebyshev) is not used (REC all: 1 of 1171 such spawns at 4 tiles, none nearer). */
export const SPAWN_EXCLUSION = 4;
/** The warband archer is placed on a random tile of this 7x7 square; seer +2,0; berserker +1,+1 (REC all: 322 of 322 waves with one of each; archer x 28-34, y 33-39). */
export const WARBAND_SQUARE = { minX: 28, minY: 33, size: 7 } as const;
export const WARBAND_OFFSETS: Record<'archer' | 'seer' | 'berserker', readonly [number, number]> = { archer: [0, 0], seer: [2, 0], berserker: [1, 1] };
/** Quartet's fourth warbander: one south-east of the archer, whatever its role (REC all: 129 of 129 waves with a doubled role). */
export const QUARTET_OFFSET = [1, -1] as const;
/**
 * Reinforcement row: the north gate (y 48) when the player stands at y >= 34 the tick before, else the south one (y 20); each
 * monster on its own x of 31-33, shuffled (REC all: 102 batches at S+66, player y <= 33 always south and >= 34 always north;
 * a lone jaguar or minotaur stood on each of the three x).
 */
export const REINFORCEMENT_ROW = { north: 48, south: 20, northFromPlayerY: 34, xs: [31, 32, 33] } as const;

// ---- waves (WIKI Strategies) ----

export interface WaveDef {
  readonly shaman?: number;
  readonly javelin?: number;
  readonly manticore?: number;
  readonly shockwave?: number;
  readonly reinforcements: readonly WaveKind[];
}
export const WAVES: readonly WaveDef[] = [
  { shaman: 1, reinforcements: ['jaguar'] },
  { shaman: 1, javelin: 1, reinforcements: ['jaguar'] },
  { shaman: 1, javelin: 2, reinforcements: ['jaguar'] },
  { shaman: 1, manticore: 1, reinforcements: ['shaman', 'jaguar'] },
  { shaman: 1, javelin: 1, manticore: 1, reinforcements: ['shaman', 'jaguar'] },
  { shaman: 1, javelin: 2, manticore: 1, reinforcements: ['shaman', 'jaguar'] },
  { javelin: 1, manticore: 1, shockwave: 1, reinforcements: ['minotaur'] },
  { javelin: 2, manticore: 1, shockwave: 1, reinforcements: ['minotaur'] },
  { javelin: 1, manticore: 2, reinforcements: ['minotaur'] },
  { javelin: 2, manticore: 2, reinforcements: ['minotaur', 'shaman'] },
  { javelin: 1, manticore: 2, shockwave: 1, reinforcements: ['minotaur', 'shaman'] },
];
export const LAST_WAVE = WAVES.length;
/** Kinds in the order a wave lists them before the shuffle. */
export const KIND_ORDER: readonly ('shaman' | 'javelin' | 'manticore' | 'shockwave')[] =['shaman', 'javelin', 'manticore', 'shockwave'];
/** Order the monsters take their turns in (npc index order = spawn order). Warband first (REC 1232: the warband adds come before the shaman's). */
export const TURN_ORDER: readonly Kind[] = ['berserker', 'archer', 'seer', 'manticore', 'shaman', 'javelin', 'shockwave', 'jaguar', 'minotaur'];

// ---- monsters ----

const stats = (hitpoints: number, attack: number, strength: number, defence: number, ranged: number, magic: number): Pick<NpcCombat, 'hitpoints' | 'attack' | 'strength' | 'defence' | 'ranged' | 'magic'> =>
  ({ hitpoints, attack, strength, defence, ranged, magic });

export interface MonsterDef {
  readonly npcId: number;
  readonly name: string;
  readonly combatLevel: number;
  readonly size: number;
  readonly stand: number;
  readonly walk: number;
  /** Ticks between attacks (the manticore: its charge). */
  readonly speed: number;
  /** Attack range in tiles (melee 1). */
  readonly range: number;
  readonly style: Style;
  readonly seq: { readonly attack?: number; readonly spawn?: number; readonly death: number; readonly extra?: number; readonly defend?: number };
  readonly combat: NpcCombat;
}

/** Levels: CACHE (and WIKI combat stats); bonuses and speed: WIKI infoboxes; the magic-defence of the manticore, shockwave, minotaur and warband: WIKI. */
export const MONSTERS: Record<Kind, MonsterDef> = {
  shaman: {
    npcId: 12811, name: 'Serpent shaman', combatLevel: 161, size: 1, stand: 813, walk: 1205, speed: 5, range: 10, style: 'magic',
    seq: { attack: 10859, spawn: 10861, death: 10860 },
    combat: { ...stats(125, 100, 90, 90, 160, 220), defenceBonus: { stab: 30, slash: 30, crush: 30, magic: 15, ranged: 50 }, attackBonus: 0, attackBonuses: { melee: 0, ranged: 0, magic: 50 }, attackSpeed: 5 },
  },
  jaguar: {
    npcId: 12810, name: 'Jaguar warrior', combatLevel: 234, size: 2, stand: 808, walk: 819, speed: 5, range: 1, style: 'melee',
    seq: { attack: 10847, spawn: 10862, death: 10849 },
    combat: { ...stats(125, 200, 330, 125, 160, 100), defenceBonus: { stab: 30, slash: 30, crush: 30, magic: 15, ranged: 45 }, attackBonus: 0, attackBonuses: { melee: 0, ranged: 0, magic: 0 }, attackSpeed: 5 },
  },
  javelin: {
    npcId: 12817, name: 'Javelin Colossus', combatLevel: 278, size: 3, stand: 10889, walk: 10879, speed: 5, range: 15, style: 'ranged',
    seq: { attack: 10892, extra: 10893, death: 10894 },
    combat: { ...stats(220, 200, 300, 190, 360, 225), defenceBonus: { stab: 15, slash: 15, crush: 15, magic: 20, ranged: 30 }, attackBonus: 0, attackBonuses: { melee: 0, ranged: 25, magic: 0 }, attackSpeed: 5 },
  },
  manticore: {
    npcId: 12818, name: 'Manticore', combatLevel: 320, size: 3, stand: 10863, walk: 10864, speed: 10, range: 15, style: 'ranged',
    seq: { spawn: 10871, extra: 10868, attack: 10869, death: 10866 },
    combat: { ...stats(250, 300, 300, 250, 350, 300), defenceBonus: { stab: 0, slash: 0, crush: 0, magic: 10, ranged: 25 }, attackBonus: 0, attackBonuses: { melee: 0, ranged: 0, magic: 0 }, attackSpeed: 10 },
  },
  shockwave: {
    npcId: 12819, name: 'Shockwave Colossus', combatLevel: 239, size: 3, stand: 10902, walk: 10881, speed: 5, range: 15, style: 'magic',
    seq: { attack: 10903, death: 10895 },
    combat: { ...stats(125, 120, 190, 150, 220, 350), defenceBonus: { stab: 15, slash: 15, crush: 15, magic: 5, ranged: 35 }, attackBonus: 0, attackBonuses: { melee: 0, ranged: 0, magic: 55 }, attackSpeed: 5 },
  },
  minotaur: {
    npcId: 12812, name: 'Minotaur', combatLevel: 318, size: 3, stand: 10840, walk: 10842, speed: 5, range: 1, style: 'melee',
    seq: { attack: 10843, extra: 10844, spawn: 10845, death: 10846 },
    combat: { ...stats(225, 300, 360, 190, 120, 250), defenceBonus: { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 12 }, attackBonus: 0, attackBonuses: { melee: 15, ranged: 0, magic: 0 }, attackSpeed: 5 },
  },
  berserker: {
    npcId: 12816, name: 'Fremennik warband berserker', combatLevel: 103, size: 1, stand: 808, walk: 819, speed: 6, range: 1, style: 'melee',
    seq: { attack: 10856, spawn: 10861, defend: 10857, death: 10858 },
    combat: { ...stats(48, 110, 110, 80, 110, 110), defenceBonus: { stab: 50, slash: 50, crush: 50, magic: 0, ranged: 75 }, attackBonus: 0, attackBonuses: { melee: 150, ranged: 0, magic: 150 }, attackSpeed: 6 },
  },
  archer: {
    npcId: 12814, name: 'Fremennik warband archer', combatLevel: 104, size: 1, stand: 808, walk: 819, speed: 6, range: 1, style: 'ranged',
    seq: { attack: 10850, spawn: 10861, defend: 10851, death: 10852 },
    combat: { ...stats(50, 110, 110, 80, 110, 110), defenceBonus: { stab: 0, slash: 0, crush: 0, magic: 75, ranged: 50 }, attackBonus: 0, attackBonuses: { melee: 150, ranged: 150, magic: 150 }, attackSpeed: 6 },
  },
  seer: {
    npcId: 12815, name: 'Fremennik warband seer', combatLevel: 104, size: 1, stand: 813, walk: 1205, speed: 6, range: 1, style: 'magic',
    seq: { attack: 10853, spawn: 10861, defend: 10854, death: 10855 },
    combat: { ...stats(50, 110, 110, 80, 110, 110), defenceBonus: { stab: 50, slash: 50, crush: 50, magic: 30, ranged: 0 }, attackBonus: 0, attackBonuses: { melee: 0, ranged: 0, magic: 150 }, attackSpeed: 6 },
  },
};

/** A warbander neither blocks nor is blocked by other monsters; the wave's own monsters block each other. */
export function monsterSpawn(kind: Kind, tile: Tile): NpcSpawn {
  const m = MONSTERS[kind];
  return {
    npcId: m.npcId, name: m.name, combatLevel: m.combatLevel, tile, size: m.size, standSeq: m.stand, walkSeq: m.walk, orientation: 0, combat: m.combat,
    blocksNpcs: !(kind in WARBAND_OFFSETS),
  };
}

// ---- attacks ----

/**
 * Serpent shaman: 28 max (WIKI main page and monster page; the strategy page says 27), reach 10; first cast S+3 then every 5
 * (REC 1232). Flight 67 -> max(80, 67 + 4 x tiles) (REC all: 1907 of 1907), hit 3 ticks after the cast, 4 from 9 tiles
 * (REC all: splats at +3 / +4). Impact graphic and synth 8339 (delayed by the flight) only on an accurate roll (REC all: both on
 * 1171 casts, neither on 726 whose splat read 0 in 608).
 */
export const SHAMAN = { maxHit: 28, delay: (steps: number): number => (steps >= 9 ? 4 : 3), projectile: { start: 67, perTile: 4, least: 13, slope: 14, startHeight: 172, endHeight: 146 }, cast: { height: 92 }, impact: { height: 124 }, sound: 8339 } as const;
/** Jaguar warrior: three slash hits of up to 47, each with its own rolls (WIKI), all on the attack tick (REC all: three splats on the seq tick in 112 of 147). */
export const JAGUAR = { maxHit: 47, hits: 3 } as const;
/** Javelin colossus (WIKI): 48 max ranged; every fifth attack a javelin lands on the player's tile, ignoring prayer. */
export const JAVELIN = {
  /** Spearhead 58 -> 90 (REC all: 2695 of 2695), splat 3 ticks after the throw (REC all: 2665 of 2695); synth 8348 delayed 90 (REC all: 1139). */
  maxHit: 48, delay: 3, every: 5, projectile: { start: 58, end: 90, slope: 16, startHeight: 200, endHeight: 138 }, sound: 8348, soundDelay: 90,
  /**
   * The high throw (seq at T): launch graphic delayed 60 on the colossus (REC 1232 ticks 83 and 130); the target tile is the
   * player's at the end of T+1 (REC all: 444 of 448); shadow and falling javelin there at T+3, delayed 30, with synth 8356
   * (REC all: 438 / 398 of 416); the blast and the hit at T+6 (REC all: 433).
   */
  aimTicks: 2, markTicks: 3, markDelay: 30, landTicks: 6, cycles: { launch: 60 }, landSound: 8356,
  /** Damage of the high javelin: 15 up (REC all: 102 of 104 on-tile landings took 15-45, Relentless included), 40 max (WIKI); a player off the tile takes nothing (REC all). */
  highMin: 15, highMax: 40,
} as const;
/**
 * Manticore: orbs ranged / magic (either order) then melee; 36 / 31 / 31 max (WIKI). Charge seq 4 ticks after a throw, the
 * next throw 6 later (REC 1239 / all: 640 clean charges); orbs leave 1 tick apart (0 -> 30, REC all 2262), splat 1 tick later
 * (REC all: +1 / +2 / +3), prayer read as they leave. Mantimayhem's extra projectile per orb starts at cycle 5 (REC all: 1125
 * of them). Synth 8382 on the throw tick (REC all: 758 of 758), 599 with the death seq (REC all: 284 of 291).
 */
export const MANTICORE = {
  max: { ranged: 36, magic: 31, melee: 31 } as Record<Style, number>, charge: 10, delay: 1, copyRange: 15, heldBack: 5,
  flight: { cycles: 30, slope: 127, endHeight: 50, extraStart: 5 }, heights: [300, 400, 500] as const, impactHeight: 100, sound: 8382, deathSound: 599,
  /** The charge animation starts 6 ticks before the first orb leaves (REC 1239 wave 4: spawn tick 335, charge seq 10868 tick 342). */
  chargeClipLeft: 6,
  orders: [['ranged', 'magic', 'melee'], ['magic', 'ranged', 'melee']] as readonly (readonly Style[])[],
  anyOrders: [['ranged', 'magic', 'melee'], ['magic', 'ranged', 'melee'], ['ranged', 'melee', 'magic'], ['magic', 'melee', 'ranged'], ['melee', 'ranged', 'magic'], ['melee', 'magic', 'ranged']] as readonly (readonly Style[])[],
} as const;
/**
 * Shockwave colossus (WIKI): 56 max magic. Flight 50 -> 76 + 8 x the Chebyshev distance from its centre tile to the player
 * (REC all: 753 of 753), the hit floor(end / 30) ticks after the clap (REC all: the splat peaks there for every flight).
 * Synth 5774 delayed by the flight on every clap; the impact graphic only on an accurate roll (REC all: 593 with, 160 without, 134 of those splats 0).
 */
export const SHOCKWAVE = {
  maxHit: 56, end: (centreDistance: number): number => 76 + 8 * centreDistance, delay: (centreDistance: number): number => Math.floor((76 + 8 * centreDistance) / 30),
  projectile: { start: 50, startHeight: 158, endHeight: 100, slope: 0 }, impactHeight: 64, sound: 5774,
} as const;
/**
 * Minotaur (WIKI): 74 max crush, the hit lands a tick after the swing (REC all: 63 of 64) and the prayer is read then (WIKI;
 * REC all: 4 swings prayed only on the next tick took 0, 1 took 24 - unsettled). Heals a monster below 75% hp whose centre is
 * within 7 tiles and in sight while the player is not in melee reach; the heal graphic sits at height 64 on the shaman, 128 on
 * the colossi (REC all: 4 / 23; the jaguar's UNVERIFIED), the heal splat on the seq tick (REC all: 28 of 28).
 */
export const MINOTAUR = { maxHit: 74, delay: 1, healBelow: 0.75, healRange: 7, healHeight: (size: number): number => (size === 1 ? 64 : 128) } as const;
/** Warband: attack ticks after the spawn berserker 3, seer 4, archer 5, then every 6, a Quartet extra on its role's (REC all: 2716 of 2716 attack seqs), hits landing 1 tick later (REC all: 827 of 887 berserker swings); max 29 / 12 / 14 and attack speed 6 (WIKI). The seer's synth 7961 on every cast (REC all: 964). */
export const WARBAND = {
  first: { berserker: 3, seer: 4, archer: 5 } as Record<string, number>, every: 6, delay: 1, seerSound: 7961,
  max: { berserker: 29, seer: 12, archer: 14 } as Record<string, number>,
  /**
   * Chance a warband hit is accurate, whatever the player's defence (WIKI Strategies: "very accurate regardless of the player's defensive gear";
   * REC all: 881 of 964 seer casts show their impact, 111 of 119 unprotected attacks hit, across the three roles).
   */
  hitChance: 0.92,
  /** Slot beside the player: berserker north, archer west, seer east, the fourth south; south is every role's fallback (REC all: 2706 of 2716 attacks from the own side or south). */
  slot: { berserker: [0, 1], archer: [-1, 0], seer: [1, 0], quartet: [0, -1] } as Record<string, readonly [number, number]>,
  fallback: [0, -1] as readonly [number, number],
  flight: { archer: { start: 10, end: 30, slope: 15, startHeight: 163, endHeight: 146 }, seer: { start: 10, end: 30, slope: 16, startHeight: 172, endHeight: 124 } },
} as const;

export const SPOT = {
  shaman: { cast: 1458, projectile: 1459, impact: 1460 },
  javelin: 2673,
  javelinHigh: { launch: 2676, shadow: 1446, falling: 2674, blast: 2265 },
  orb: { ranged: 2683, magic: 2681, melee: 2685 } as Record<Style, number>,
  orbImpact: { ranged: 2684, magic: 2682, melee: 2686 } as Record<Style, number>,
  shockwave: 2520,
  shockwaveImpact: 2254,
  heal: 444,
  arrow: 9,
  fireblast: 130,
  fireblastImpact: 131,
  /** Volatility explosions by monster family, on the tick the dead monster is gone (REC all: 2713 human at death + 3 in 114, 2721 manticore + 4 in 54, 2722 colossus + 3 / + 4). */
  explosion: { human: 2713, manticore: 2721, colossus: 2722, minotaur: 2723 },
  /** Per-tile fire of the blast (the same mapanim Sol's blast uses). */
  explosionTile: 131,
} as const;

// ---- modifiers ----

export const TIERS = ['Off', 'I', 'II', 'III'] as const;
export type Tier = 0 | 1 | 2 | 3;
export function tierOf(v: unknown): Tier {
  const i = TIERS.indexOf(v as (typeof TIERS)[number]);
  return (i < 0 ? 0 : i) as Tier;
}

export type ModifierId = 'blasphemy' | 'relentless' | 'frailty' | 'doom' | 'myopia' | 'volatility' | 'bees' | 'quartet' | 'mantimayhem' | 'reentry' | 'dynamicduo';
export const MODIFIERS: readonly { readonly id: ModifierId; readonly name: string; readonly levels: number; readonly text: readonly string[]; readonly fromWave?: number }[] = [
  { id: 'blasphemy', name: 'Blasphemy', levels: 3, text: ['Prayer is drained by 20% of damage received.', 'Prayer is drained by 40% of damage received.', 'Prayer is drained by 60% of damage received.'] },
  { id: 'relentless', name: 'Relentless', levels: 3, text: ['Enemies ignore 33% of your defence and hit an extra 1 damage.', 'Enemies ignore 66% of your defence and hit an extra 3 damage.', 'Enemies ignore all defence and hit an extra 6 damage.'] },
  { id: 'frailty', name: 'Frailty', levels: 3, text: ['Your maximum HP is reduced by 10%.', 'Your maximum HP is reduced by 20%.', 'Your maximum HP is reduced by 40%.'] },
  { id: 'doom', name: 'Doom', levels: 3, text: ['Certain death at 15 stacks of Doom. Resets each wave.', 'Certain death at 10 stacks of Doom. Resets each wave.', 'Certain death at 5 stacks of Doom. Resets each wave.'] },
  { id: 'myopia', name: 'Myopia', levels: 3, text: ['Your range is reduced by 2 tiles.', 'Your range is reduced by 4 tiles.', 'Your range is reduced by 6 tiles.'] },
  { id: 'volatility', name: 'Volatility', levels: 3, text: ['Enemies explode on death.', 'Enemies explode in a large radius on death.', 'Enemies explode in a large radius on death and leave molten sand.'] },
  { id: 'bees', name: 'Bees!', levels: 3, text: ['A swarm of angry bees drifts around the arena.', 'Two swarms of angry bees drift around the arena.', 'Three swarms of angry bees drift around the arena.'] },
  { id: 'quartet', name: 'Quartet', levels: 1, text: ['An extra random Fremennik warbander spawns every wave.'] },
  { id: 'mantimayhem', name: 'Mantimayhem', levels: 3, text: ['Manticores fire an additional projectile per orb.', 'Manticores fire an additional projectile per orb (the venom of this level is not simulated).', 'Manticore orbs can come in any order.'] },
  { id: 'reentry', name: 'Reentry', levels: 3, text: ['Javelins leave a temporary pool of molten sand where they land.', 'Javelins leave a big permanent pool of molten sand.', 'Javelins leave a very big permanent pool of molten sand.'] },
  { id: 'dynamicduo', name: 'Dynamic Duo', levels: 1, text: ['Shockwave Colossi always spawn in pairs.'], fromWave: 7 },
];
/** The first wave always offers these three (WIKI Strategies). */
export const FIRST_OFFER: readonly ModifierId[] = ['blasphemy', 'relentless', 'frailty'];

/** Relentless: max hit +1 / +3 / +6 (WIKI); level III skips the accuracy roll. */
export const RELENTLESS_BONUS = [0, 1, 3, 6] as const;
/** Relentless: the share of the player's Defence level enemy attacks bypass (WIKI Fortis_Colosseum/Modifiers: 33% and 66%). */
export const RELENTLESS_BYPASS = [0, 0.33, 0.66, 0] as const;
/** Blasphemy: prayer points drained per 5 full points of damage in one hit, by level. */
export const BLASPHEMY_DRAIN = [0, 1, 2, 3] as const;
export const DOOM_LIMIT = [0, 15, 10, 5] as const;
export const FRAILTY_PERCENT = [0, 10, 20, 40] as const;
export const MYOPIA_TILES = [0, 2, 4, 6] as const;
/** Volatility: blast reaches 1 tile round the footprint, 2 at levels II and III; 16-25 damage (UNVERIFIED: two third-party samples, 16 and 25). */
export const VOLATILITY = { radius: [0, 1, 2, 2] as const, min: 16, max: 25 } as const;
/** Molten sand: 6-8 a tick, unblockable (the numbers recorded for Sol's sand; UNVERIFIED for the waves). */
export const SAND = { min: 6, max: 8 } as const;
/** Reentry II / III also cover the tiles SW and W of that (WIKI). */
export const REENTRY_EXTRA: readonly (readonly [number, number])[] = [[-1, -1], [-2, -1]];
/** Bees (WIKI Strategies): 15-20 damage unblockable while under the player, move every 12 ticks, 1 hp, respawn after 30 s. */
export const BEES = { min: 15, max: 20, moveEvery: 12, respawn: 50 } as const;

/** Stage embed: the seqs it appears / leaves with (cache seqtypes 10845 NPC_MINOTAUR_BOSS_SPAWN, 10846 NPC_MINOTAUR_BOSS_DEATH). */
export const STAGE_SEQ = { spawn: 10845, despawn: 10846 } as const;
