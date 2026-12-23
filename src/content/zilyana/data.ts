// Commander Zilyana numbers (docs/bosses/zilyana.md). Sources: [REC] = two recordings: "GridMaster" =
// replays/community/bosses/gwd/OSRS-Kreearra-801-rev234-GridMaster (69 kills, t5181-6776; 166 of her attacks, 214 of
// Growler's and Bree's, 191 of Starlight's; no prayer, every magic splashed) and "Leagues" =
// replays/community/agility/BrimhavenArena/OSRS-Agility-BrimhavenArena-20241209T1036-rev227-Leagues (20 kills,
// t10037-11555; 223 of her attacks, Protect from Magic up), [CACHE] = cache dumps (npc defs, seq lengths, spotanim seqs, region 11602 map), [W page oldid] = the
// wiki as fetched 2026-12-10 (Commander_Zilyana 15410458, Commander_Zilyana/Strategies 15384275, Starlight 15298454,
// Growler 15298447, Bree 15298452, Flinching 15259611), [MAP] = collision built from the cache's region 11602 plane 0.
// One magic hit landed in all of it and no bodyguard died: what that hides is marked UNVERIFIED.

import type { NpcCombat, NpcSpawn, Tile } from '../../shared';
import { BIG_DOOR, type RoomLoc } from '../godwars';

/** Saradomin's Encampment boss room, map square (45 << 8 | 82) [CACHE]; the room is on plane 0. */
export const REGION = 11602;
export const PLANE = 0;

const t = (x: number, y: number): Tile => ({ x, y, plane: PLANE });

/** Clickable objects of the room, SW tile and rotation as the map places them [CACHE]: the east Big door and the Saradomin altar. */
export const ROOM_LOCS: readonly RoomLoc[] = [
  { id: BIG_DOOR, tile: t(2908, 5265), rotation: 2 },
  { id: 26364, tile: t(2885, 5267), rotation: 3 },
];

/**
 * The walkable floor [MAP]: x 2889..2907, y 5258..5275 (19 x 18). The Saradomin altar (loc 26364, 4x4) fills the west
 * wall at (2885..2888, 5267..5270); the entrance is the east doorway loc 26504 at (2908, 5265).
 */
export const ROOM = { x0: 2889, x1: 2907, y0: 5258, y1: 5275 } as const;

export const NPC = { zilyana: 2205, starlight: 2206, growler: 2207, bree: 2208 } as const;

/** Seqs [CACHE npc defs and gameval names]: stand, walk, melee, magic, defend, death. All on framemap 1574. */
export const ZILYANA_SEQ = { stand: 6966, walk: 6965, melee: 6967, magic: 6970, defend: 6969, death: 6968 } as const;
/** Starlight (unicorn) 6374 / 6373, attack 6376; Growler (lion) 7032 / 7033, magic 7037; Bree (centaur) 4311 / 4310, ranged 7026 [CACHE]. */
export const STARLIGHT_SEQ = { stand: 6374, walk: 6373, attack: 6376, defend: 6375, death: 6377 } as const;
export const GROWLER_SEQ = { stand: 7032, walk: 7033, attack: 7037, defend: 7035, death: 7034 } as const;
export const BREE_SEQ = { stand: 4311, walk: 4310, attack: 7026, defend: 7027, death: 7028 } as const;

/**
 * Spotanims [REC]: her magic sends the player 1221 at delay 30 on a splash (every splash whose gfx slot Growler's own
 * splash did not take, in both files) and 1196 at delay 30 on a hit (the one unprayed cast that hit, Leagues t10041); no
 * gfx on her. 1182 on Growler at height 30, his bolt 1183, 1185 on Bree at height 0, his arrow 1190, 85 the splash on
 * the player. 1184 Growler's impact [CACHE name]: UNVERIFIED, none of his bolts hit in either recording.
 */
export const SPOT = {
  zilyanaStrike: 1221, zilyanaHit: 1196, growlerCast: 1182, growlerBolt: 1183, growlerImpact: 1184, breeLaunch: 1185, breeArrow: 1190, splash: 85,
} as const;

/**
 * Sounds [REC]: melee 2503 to the player (82 of 82 swings), magic 3856 at her tile range 10 (84 of 84), its splash 227
 * at the player's tile range 2 and its hit 3887 there range 3 (Leagues t10041), both at delay 56; Growler's splash 227
 * range 10 at the flight end cycle; 3858 to the player for each of his hits on her (306 of 306 splats), 3860 on her
 * death tick (69 of 69); Starlight's swing 3888 to the player (191 of 191), Growler's cast 3890 at his tile range 10,
 * Bree's shot 2693 at his tile range 10 (214 of 214 each).
 */
export const SOUND = {
  melee: 2503, magic: 3856, magicHit: 3887, splash: 227, hurt: 3858, death: 3860, starlight: 3888, growler: 3890, bree: 2693,
} as const;
export const SOUND_RANGE = 10;
export const SPLASH_RANGE = 2;
export const MAGIC_HIT_RANGE = 3;
/** Splash gfx 85 height on the player [REC]. */
export const SPLASH_HEIGHT = 124;

/** Sizes [CACHE] = wiki infoboxes. */
export const SIZE = { zilyana: 2, starlight: 2, growler: 3, bree: 2 } as const;

/** Levels [CACHE] = wiki; bonuses [W Commander_Zilyana 15410458]. */
export const ZILYANA_COMBAT: NpcCombat = {
  hitpoints: 255, attack: 280, strength: 196, defence: 300, ranged: 250, magic: 300,
  // Wiki "Aggressive stats": +195 attack, +20 strength, +200 magic attack.
  attackBonus: 195, attackBonuses: { melee: 195, ranged: 0, magic: 200 },
  // Melee +100 each, magic +100, ranged +100 light / +100 standard / +75 heavy (lowered 29 May 2024).
  defenceBonus: { stab: 100, slash: 100, crush: 100, magic: 100, ranged: 100 },
  rangedDefence: { light: 100, standard: 100, heavy: 75 },
  attackSpeed: 2,
};

/** Bodyguard rows: levels [CACHE] = wiki; bonuses [W Starlight / Growler / Bree]. */
export const STARLIGHT_COMBAT: NpcCombat = {
  hitpoints: 160, attack: 120, strength: 125, defence: 120, ranged: 1, magic: 125,
  attackBonus: 60, attackBonuses: { melee: 60, ranged: 0, magic: 0 },
  defenceBonus: { stab: 12, slash: 14, crush: 13, magic: 5, ranged: 13 },
  rangedDefence: { light: 13, standard: 13, heavy: 13 },
  attackSpeed: 5,
};
export const GROWLER_COMBAT: NpcCombat = {
  hitpoints: 146, attack: 100, strength: 101, defence: 120, ranged: 1, magic: 150,
  // Wiki lists +10 attack, +0 magic attack.
  attackBonus: 10, attackBonuses: { melee: 10, ranged: 0, magic: 0 },
  defenceBonus: { stab: 12, slash: 14, crush: 14, magic: 18, ranged: 5 },
  rangedDefence: { light: 5, standard: 5, heavy: 5 },
  attackSpeed: 5,
};
export const BREE_COMBAT: NpcCombat = {
  hitpoints: 162, attack: 110, strength: 80, defence: 130, ranged: 150, magic: 80,
  // Wiki lists +10 attack, +0 ranged attack.
  attackBonus: 10, attackBonuses: { melee: 10, ranged: 0, magic: 0 },
  defenceBonus: { stab: 12, slash: 14, crush: 14, magic: 18, ranged: 5 },
  rangedDefence: { light: 5, standard: 5, heavy: 5 },
  attackSpeed: 5,
};

/** Max hits [W]: Zilyana 27 melee (crush), 20 magic; Starlight 15 crush, Growler 16 magic, Bree 16 ranged. */
export const MAX_HIT = { melee: 27, magic: 20, starlight: 15, growler: 16, bree: 16 } as const;
/** Her magic hit is at least 10 once it hits [W Commander_Zilyana, Strategies: "10-20"]. */
export const MAGIC_MIN_HIT = 10;
/**
 * Share of her attacks that are magic, made only from melee range [W]: 84 of 166 [REC] (every one of the 166 from a
 * tile beside her), so an even pick; 1 in 3 would give 55 +- 6.
 */
export const MAGIC_ONE_IN = 2;

/** Attack speeds [W infoboxes] = [REC]: Zilyana 2 (97 of 97 gaps), bodyguards 5. */
export const ATTACK_SPEED = { zilyana: 2, guard: 5 } as const;
/** Tiles a ranged or magic bodyguard attacks from (edge to edge, line of sight). UNVERIFIED, as for Graardor. */
export const GUARD_RANGE = 16;

/** Flinching [W Flinching 15259611]: a hit on an out-of-combat npc delays its attack by floor(speed / 2); combat timer 8 ticks. */
export const COMBAT_TICKS = 8;
export const retaliationDelay = (speed: number): number => Math.floor(speed / 2);

/**
 * Her magic [REC]: rolled and prayed on the cast tick - the splash (gfx 85, sound 227 at delay 56) or hit gfx is sent
 * then, Protect from Magic up on the cast tick splashes it (109 of 109), and the one unprayed hit (Leagues t10041, 10
 * damage) landed 2 ticks later with the prayer switched on in between. UNVERIFIED: the 2-tick delay rests on that one hit.
 */
export const MAGIC_DELAY = 2;
export const STRIKE_DELAY_CYCLES = 30;
export const MAGIC_IMPACT_CYCLES = 56;

/**
 * Bodyguard projectiles [REC], cycles from the attack tick, d = tiles between the footprints' edges. Growler's bolt
 * 1183: start 35, end 46 + 10 d (d 3 / 4 / 5 / 6 / 8 -> 76 / 86 / 96 / 106 / 126, 214 of 214), slope 5, progress 100,
 * heights 50 -> 70. Bree's arrow 1190: start 30, end 91 at d 9 (214 of 214, all from one distance: 46 + 5 d fits it,
 * the per-tile step is UNVERIFIED), slope 15, progress 150, heights 240 -> 146. The hit lands on the tick the end
 * cycle falls in: 83 of 118 attacks with her dead show the player's splat at +3 (end 91 / 96), none at +4.
 */
export const GROWLER_FLIGHT = { start: 35, base: 46, perTile: 10, slope: 5, progress: 100, startHeight: 50, endHeight: 70 } as const;
export const BREE_FLIGHT = { start: 30, base: 46, perTile: 5, slope: 15, progress: 150, startHeight: 240, endHeight: 146 } as const;
/** Cast spot heights on the guard [REC]: Growler 1182 at 30, Bree 1185 at 0. */
export const CAST_HEIGHT = { growler: 30, bree: 0 } as const;
type Flight = typeof GROWLER_FLIGHT | typeof BREE_FLIGHT;
export const flightEnd = (f: Flight, d: number): number => f.base + f.perTile * d;
export const flightTicks = (f: Flight, d: number): number => Math.floor(flightEnd(f, d) / 30);

/**
 * Death: Zilyana is removed 5 ticks after her death seq 6968 [REC 69 of 69; the kill message comes the same tick].
 * Bodyguards: when the death seq ends [CACHE lengths at 30 cycles a tick, rounded up]: Starlight 6377 472 cycles = 16,
 * Growler 7034 394 = 14, Bree 7028 492 = 17, UNVERIFIED (no bodyguard died in the recording). Killing Zilyana wins
 * the fight with bodyguards alive.
 */
export const DESPAWN = { zilyana: 5, starlight: 16, growler: 14, bree: 17 } as const;

export type StartMode = 'Door' | 'North-east';
export const START_MODES: readonly StartMode[] = ['Door', 'North-east'];
/**
 * Door: the tile inside the east doorway [MAP]. North-east: tile 1 of the wiki's Bow of Faerdhinen kiting markers
 * (region local (27, 24)) [W Strategies tile markers].
 */
export const STARTS: { readonly [M in StartMode]: Tile } = { Door: t(2907, 5265), 'North-east': t(2907, 5272) };

/**
 * Spawns (SW tiles, JAU11 facing, 0 south) [REC]: the same four tiles at each of the 69 respawns; spawn angle south in
 * most (Zilyana 41, Starlight 44, Growler 39, Bree 46 of 69, the rest west / south-west).
 */
export const SPAWN = {
  zilyana: { tile: t(2897, 5269), facing: 0 },
  starlight: { tile: t(2903, 5261), facing: 0 },
  growler: { tile: t(2896, 5264), facing: 0 },
  bree: { tile: t(2902, 5274), facing: 0 },
} as const;

/**
 * Bodyguards and boss do not block each other: Starlight moves randomly while under Zilyana [W Starlight], so npcs
 * stand on each other's tiles here.
 */
export function zilyanaSpawn(): NpcSpawn {
  return {
    npcId: NPC.zilyana, name: 'Commander Zilyana', combatLevel: 596, tile: SPAWN.zilyana.tile, size: SIZE.zilyana,
    standSeq: ZILYANA_SEQ.stand, walkSeq: ZILYANA_SEQ.walk, orientation: SPAWN.zilyana.facing, combat: ZILYANA_COMBAT, boss: true,
    blocksNpcs: false,
  };
}

export type Guard = 'starlight' | 'growler' | 'bree';
export const GUARDS: readonly Guard[] = ['starlight', 'growler', 'bree'];
export interface GuardSeqs { readonly stand: number; readonly walk: number; readonly attack: number; readonly defend: number; readonly death: number }
export const GUARD_INFO: { readonly [G in Guard]: { readonly id: number; readonly name: string; readonly level: number; readonly combat: NpcCombat; readonly seq: GuardSeqs } } = {
  starlight: { id: NPC.starlight, name: 'Starlight', level: 149, combat: STARLIGHT_COMBAT, seq: STARLIGHT_SEQ },
  growler: { id: NPC.growler, name: 'Growler', level: 139, combat: GROWLER_COMBAT, seq: GROWLER_SEQ },
  bree: { id: NPC.bree, name: 'Bree', level: 146, combat: BREE_COMBAT, seq: BREE_SEQ },
};

export function guardSpawn(g: Guard): NpcSpawn {
  const i = GUARD_INFO[g];
  return {
    npcId: i.id, name: i.name, combatLevel: i.level, tile: SPAWN[g].tile, size: SIZE[g], standSeq: i.seq.stand, walkSeq: i.seq.walk,
    orientation: SPAWN[g].facing, combat: i.combat, blocksNpcs: false,
  };
}

/** Stage embed: the seqs it appears / leaves with (cache seqtypes 6968 GODWARS_SARADOMIN_DEATH). */
export const STAGE_SEQ = { despawn: 6968 } as const;
