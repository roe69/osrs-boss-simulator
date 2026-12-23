// General Graardor numbers (docs/bosses/graardor.md). Sources: [REC] = replays/community/bosses/OSRS-Vorkath-3279-rev234-
// GridMaster (14 kills, t2516..3854; despite the name it holds his room) and [REC2] = replays/community/bosses/
// OSRS-Hespori-3282-rev234-GridMaster, [CACHE] = cache 2746 dumps, [W page oldid] = the wiki as fetched 2026-12-10
// (General_Graardor 15410456, Flinching 15259611), [MAP] = collision built from the cache's region 11347 plane 2.
// UNVERIFIED = neither recording nor wiki gives it.

import type { NpcCombat, NpcSpawn, Tile } from '../../shared';
import { BIG_DOOR, type RoomLoc } from '../godwars';

/** Bandos' Stronghold, map square (44 << 8 | 83) [CACHE]; the room is on plane 2. */
export const REGION = 11347;
export const PLANE = 2;

const t = (x: number, y: number): Tile => ({ x, y, plane: PLANE });

/** Clickable objects of the room, SW tile and rotation as the map places them [CACHE]: the west Big door and the Bandos altar. */
export const ROOM_LOCS: readonly RoomLoc[] = [
  { id: BIG_DOOR, tile: t(2863, 5354), rotation: 0 },
  { id: 26366, tile: t(2869, 5370), rotation: 0 },
];

/** The walkable floor of the room [MAP]: x 2864..2876, y 5351..5369. The Big door is the loc at (2863, 5354). */
export const ROOM = { x0: 2864, x1: 2876, y0: 5351, y1: 5369 } as const;

export const NPC = { graardor: 2215, strongstack: 2216, steelwill: 2217, grimspike: 2218 } as const;

/** Seqs [CACHE]: stand, walk, melee punch, ground slam (ranged), defend, death. */
export const GRAARDOR_SEQ = { stand: 7017, walk: 7016, melee: 7018, ranged: 7021, defend: 7019, death: 7020 } as const;
/** Bodyguards share stand 6153, walk 6152, defend 6155 and death 6156 [CACHE]; the attack seq is their own. */
export const MINION_SEQ = { stand: 6153, walk: 6152, defend: 6155, death: 6156, strongstack: 6154, steelwill: 7071, grimspike: 7073 } as const;

/**
 * Spotanims [REC]: 1203 on Graardor as he slams (height 30, 33 of 36; the rest overwritten by the player's own gfx), 1202
 * the shockwave; 1216 on Steelwill as he casts (height 30, 189 of 191), 1217 his bolt; 1219 on Grimspike as he throws
 * (height 0, 224 of 224), 1220 his axe. On the player, sent at the cast with delay = the flight's end cycle: a landed
 * shockwave 160, a landed bolt 166, either one missing 85 (all height 124).
 */
export const SPOT = {
  shockwave: 1202, slam: 1203, steelwillCast: 1216, steelwillBolt: 1217, grimspikeCast: 1219, grimspikeAxe: 1220,
  shockwaveHit: 160, boltHit: 166, splash: 85,
} as const;
export const CAST_HEIGHT = { graardor: 30, steelwill: 30, grimspike: 0 } as const;
export const IMPACT_HEIGHT = 124;

/**
 * Sounds [REC]. Synths to the player: Graardor's melee 3871 (78 of 78, none on the slam), Strongstack's attack 469
 * (214 of 214), Graardor hurt 3867 on each of his splats (212 of 212), a bodyguard hurt 472 (323 of 323), deaths 3838
 * (14 of 14) and 471 (34 of 34). Area sounds, range 10: Steelwill's cast 3868 at his tile (191 of 191), Grimspike's
 * throw 3841 at his (224 of 224); at the target tile with delay = end cycle, a landed bolt 3873, a missed bolt or
 * shockwave 227 (a landed shockwave has none).
 */
export const SOUND = {
  graardorMelee: 3871, strongstack: 469, graardorHurt: 3867, minionHurt: 472, graardorDeath: 3838, minionDeath: 471,
  steelwillCast: 3868, grimspikeThrow: 3841, boltHit: 3873, splash: 227,
} as const;
export const SOUND_RANGE = 10;

export const SIZE = { graardor: 4, minion: 1 } as const;

/** Level and bonus rows: levels [CACHE] = wiki; bonuses [W General_Graardor 15410456 and the three sergeants' pages]. */
export const GRAARDOR_COMBAT: NpcCombat = {
  hitpoints: 255, attack: 280, strength: 350, defence: 250, ranged: 350, magic: 80,
  // Wiki "Aggressive stats": +120 attack, +100 ranged attack, +0 magic attack.
  attackBonus: 120, attackBonuses: { melee: 120, ranged: 100, magic: 0 },
  // Melee +90 each, magic +298, ranged +90 against light, standard and heavy.
  defenceBonus: { stab: 90, slash: 90, crush: 90, magic: 298, ranged: 90 },
  rangedDefence: { light: 90, standard: 90, heavy: 90 },
  attackSpeed: 6,
};

const NO_DEF = { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 } as const;

export const STRONGSTACK_COMBAT: NpcCombat = {
  hitpoints: 128, attack: 124, strength: 118, defence: 125, ranged: 50, magic: 50,
  attackBonus: 0, attackBonuses: { melee: 0, ranged: 0, magic: 0 }, defenceBonus: NO_DEF, attackSpeed: 5,
};
export const STEELWILL_COMBAT: NpcCombat = {
  hitpoints: 127, attack: 80, strength: 50, defence: 150, ranged: 1, magic: 150,
  attackBonus: 0, attackBonuses: { melee: 0, ranged: 0, magic: 0 }, defenceBonus: NO_DEF, attackSpeed: 5,
};
export const GRIMSPIKE_COMBAT: NpcCombat = {
  hitpoints: 146, attack: 80, strength: 80, defence: 132, ranged: 150, magic: 50,
  // Wiki: +20 ranged attack.
  attackBonus: 0, attackBonuses: { melee: 0, ranged: 20, magic: 0 }, defenceBonus: NO_DEF, attackSpeed: 5,
};

/** Max hits [W]: Graardor 60 melee and 35 ranged; Strongstack 15, Steelwill 15, Grimspike 21. [REC] landed shockwaves 16..34 (23). */
export const MAX_HIT = { melee: 60, ranged: 35, strongstack: 15, steelwill: 15, grimspike: 21 } as const;
/** Graardor's ranged hit rolls 15..35 with equal chances once it hits [W, Mod Ash 23 Oct 2018]. */
export const RANGED_MIN_HIT = 15;
/**
 * One attack in three is the ranged one, and only from melee range [W, Mod Ash 17 Jan 2016]; [REC] 36 slams in 114
 * attacks, all 114 from melee range ([REC2] 26 in 64, all in melee range).
 */
export const RANGED_ONE_IN = 3;

/** [REC] Graardor 100 of 100 gaps 6 ticks; Steelwill 177 of 177 and Grimspike 215 of 215 gaps 5; Strongstack 5 (186 of 203, the rest chasing). */
export const ATTACK_SPEED = { graardor: 6, minion: 5 } as const;
/** Tiles a ranged or magic bodyguard attacks from (edge to edge, line of sight). UNVERIFIED: the wiki says only "across the chamber". */
export const MINION_RANGE = 16;

/** Flinching [W Flinching 15259611]: a hit on an out-of-combat npc delays its attack by floor(speed / 2); the combat timer is 8 ticks. */
export const COMBAT_TICKS = 8;
export const retaliationDelay = (speed: number): number => Math.floor(speed / 2);

/**
 * Death: seq 7020 to removal is 8 ticks for Graardor (14 of 14 [REC], 62 of 62 [REC2]) and 4 for a bodyguard (34 of 34
 * [REC]). Killing Graardor wins the fight with bodyguards still alive.
 */
export const GRAARDOR_DESPAWN = 8;
export const MINION_DESPAWN = 4;

/**
 * Projectile flights [REC], cycles from the attack tick; d = Chebyshev edge distance to the player.
 * Shockwave 1202: launch 31, end 70, heights 0 -> 0, progress 200 (36 of 36; [REC2] 26 of 26). Only fired from melee
 * range, so only d 1 is recorded. Its slope varies 8..23 per slam; 16 is used.
 * Steelwill 1217: launch 30, end 46 + 10d (d 1..10, 191 of 191), heights 90 -> 124, slope 16, progress 64.
 * Grimspike 1220: launch 30, end 46 + 5d (d 1..10, 224 of 224), heights 120 -> 146, slope 15, progress 11.
 */
export const SHOCKWAVE = { start: 31, end: 70, startHeight: 0, endHeight: 0, slope: 16, progress: 200 } as const;
export const STEELWILL_FLIGHT = { start: 30, base: 46, perTile: 10, startHeight: 90, endHeight: 124, slope: 16, progress: 64 } as const;
export const GRIMSPIKE_FLIGHT = { start: 30, base: 46, perTile: 5, startHeight: 120, endHeight: 146, slope: 15, progress: 11 } as const;
export const flightEnd = (f: { readonly base: number; readonly perTile: number }, d: number): number => f.base + f.perTile * d;
/**
 * Ticks from the attack to the splat: floor(end / 30) [REC]: a landed shockwave (end 70) splats at +2 11 of 11, a landed
 * bolt at +floor 70 of 71 (end 56 -> +1 ... 146 -> +4), never at +ceil.
 */
export const landTicks = (end: number): number => Math.max(1, Math.floor(end / 30));

/** He shouts a random line of these every 15 ticks from his spawn while alive (26 of 26 gaps, all 10 lines heard) [REC]. */
export const SHOUT_EVERY = 15;
export const SHOUTS = [
  'Death to our enemies!', 'Brargh!', 'Break their bones!', 'For the glory of the Big High War God!', 'Split their skulls!',
  'We feast on the bones of our enemies tonight!', 'CHAAARGE!', 'Crush them underfoot!', 'All glory to Bandos!', 'GRRRAAAAAR!',
] as const;

export type StartMode = 'Standard' | 'Altar-Door' | '6:0';
export const START_MODES: readonly StartMode[] = ['Standard', 'Altar-Door', '6:0'];

/**
 * Starts (world tiles, SW tile of Graardor). Standard: the player inside the west Big door [W Strategies; tiles from the
 * strategy page's marker export, region 11347 local (x, y) + (2816, 5312)] and the room's spawns: Graardor (2872, 5358)
 * 13 of 13 respawns, Strongstack (2866, 5358), Steelwill (2872, 5352), Grimspike (2868, 5362) [REC].
 * Altar-Door: the player on the southern Shoot-Altar tile on x 2870, Graardor and Grimspike lined up on that lane.
 * 6:0: the player on its "start" marker with the normal spawns. UNVERIFIED: the Graardor and Grimspike Altar-Door tiles
 * are placed so his 4x4 is centred on the lane.
 */
export interface Start { readonly player: Tile; readonly graardor: Tile; readonly grimspike: Tile; readonly facing: number }
export const STARTS: { readonly [M in StartMode]: Start } = {
  Standard: { player: t(2864, 5354), graardor: t(2872, 5358), grimspike: t(2868, 5362), facing: 512 },
  'Altar-Door': { player: t(2870, 5354), graardor: t(2868, 5362), grimspike: t(2866, 5362), facing: 1024 },
  '6:0': { player: t(2873, 5352), graardor: t(2872, 5358), grimspike: t(2868, 5362), facing: 512 },
};
export const STRONGSTACK_TILE = t(2866, 5358);
export const STEELWILL_TILE = t(2872, 5352);

export function graardorSpawn(tile: Tile, facing: number): NpcSpawn {
  return {
    npcId: NPC.graardor, name: 'General Graardor', combatLevel: 624, tile, size: SIZE.graardor,
    standSeq: GRAARDOR_SEQ.stand, walkSeq: GRAARDOR_SEQ.walk, orientation: facing, combat: GRAARDOR_COMBAT, boss: true,
  };
}

/** Bodyguards stack on one tile in the game (the wiki's Blood Barrage stack), so they do not block each other. */
export function minionSpawn(id: number, name: string, level: number, tile: Tile, facing: number, combat: NpcCombat): NpcSpawn {
  return {
    npcId: id, name, combatLevel: level, tile, size: SIZE.minion, standSeq: MINION_SEQ.stand, walkSeq: MINION_SEQ.walk,
    orientation: facing, combat, blocksNpcs: false,
  };
}

/** Stage embed: the seqs it appears / leaves with (cache seqtypes 7020 GODWARS_BANDOS_DEATH). */
export const STAGE_SEQ = { despawn: 7020 } as const;
