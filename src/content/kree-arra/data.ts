// Kree'arra numbers (docs/bosses/kree-arra.md). Sources: [OFF] = replays/bosses/OSRS-Kree-arra.bin (9 kills),
// [GM] = replays/community/bosses/gwd/OSRS-Kreearra-801-rev234-GridMaster.bin (80 kills), [CACHE] = cache 2746 dumps,
// [W page oldid] = the wiki as fetched 2026-12-10 (Kree'arra 15410457, Kree'arra/Strategies 15428651, Flight_Kilisa
// 15408817, Wingman_Skree 15408819, Flockleader_Geerin 15408820), [MAP] = collision built from the cache's region 11346
// plane 2. UNVERIFIED = neither recording nor wiki gives the number.

import type { NpcCombat, NpcSpawn, Tile } from '../../shared';
import { BIG_DOOR, type RoomLoc } from '../godwars';

/** The Armadyl general's chamber, map square (44 << 8 | 82) [CACHE]; the room is on plane 2. */
export const REGION = 11346;
export const PLANE = 2;

const t = (x: number, y: number): Tile => ({ x, y, plane: PLANE });

/** Clickable objects of the room, SW tile and rotation as the map places them [CACHE]: the south Big door and the Armadyl altar. */
export const ROOM_LOCS: readonly RoomLoc[] = [
  { id: BIG_DOOR, tile: t(2839, 5295), rotation: 3 },
  { id: 26365, tile: t(2821, 5301), rotation: 3 },
];

/**
 * The walkable floor [MAP]: x 2824..2842, y 5296..5308 (19 x 13). The door is on the south wall at (2839, 5295); the
 * player steps in onto (2839, 5296) [OFF t353, GM 80 entries].
 */
export const ROOM = { x0: 2824, x1: 2842, y0: 5296, y1: 5308 } as const;

export const NPC = { kree: 3162, skree: 3163, geerin: 3164, kilisa: 3165 } as const;

/** Seqs [CACHE names, OFF and GM]: stand, walk, wind attack (ranged and magic), claw (melee), defend, death. */
export const KREE_SEQ = { stand: 6976, walk: 6977, attack: 6980, claw: 6981, defend: 6978, death: 6979 } as const;
/** Bodyguards share stand 6952, walk 6953, defend 6958 and death 6959 [CACHE, OFF]; the attack seq is their own [OFF]. */
export const GUARD_SEQ = { stand: 6952, walk: 6953, defend: 6958, death: 6959, skree: 6955, geerin: 6956, kilisa: 6957 } as const;

/**
 * Spotanims [OFF, GM]: 1199 the grey tornado (ranged), 1200 the blue one (magic), 1194 Skree's cast on himself, 1201 his
 * bolt, 1192 Geerin's spear. On the player, sent on the attack tick: 160 a tornado that hit, 85 a miss (Kree and
 * Skree), 1195 a Skree bolt that hit (all height 124 but 1195 at 0, delay = flight end), 80 "stunned" on a knockback
 * (height 124, delay 0, in place of 160 / 85).
 */
export const SPOT = {
  ranged: 1199, magic: 1200, skreeCast: 1194, skreeBolt: 1201, skreeImpact: 1195, geerinSpear: 1192, hit: 160, splash: 85, stunned: 80,
} as const;
export const PLAYER_GFX_HEIGHT = 124;

/**
 * Area sounds [OFF, GM]: 3870 on every Kree attack (delay 20, from her tile), 3873 from her tile when a tornado's roll
 * hits (delay = flight end; OFF 138 / 224, none with a tornado miss), 3851 Skree's cast, 2699 Geerin's throw; on the
 * player's tile: 227 a miss (Kree and Skree, delay = flight end), 3863 a Skree hit (same delay), 2727 a knockback
 * (delay 0, the tile after the push: GM 137 of 137 moves). All range 10. Kree's hit / miss sound also comes on a
 * knockback tick (OFF 57 / 54 of 97, GM 51 / 108 of 140). Synths to the player on the death tick: 3839 Kree'arra
 * (9 of 9 [OFF], 80 of 80 [GM]), 3849 a bodyguard (26 of 26 [OFF]).
 */
export const SOUND = {
  attack: 3870, land: 3873, skree: 3851, geerin: 2699, splash: 227, skreeHit: 3863, knock: 2727, kreeDeath: 3839, guardDeath: 3849,
} as const;
export const SOUND_RANGE = 10;
export const ATTACK_SOUND_DELAY = 20;

export const SIZE = { kree: 5, guard: 2 } as const;

/** Levels [CACHE] = wiki; bonuses [W Kree'arra 15410457]. */
export const KREE_COMBAT: NpcCombat = {
  hitpoints: 255, attack: 300, strength: 200, defence: 260, ranged: 380, magic: 200,
  // Wiki "Aggressive stats": +136 attack, +120 ranged attack, +0 magic attack.
  attackBonus: 136, attackBonuses: { melee: 136, ranged: 120, magic: 0 },
  // Melee +180 each, magic +200, ranged +200 against light, standard and heavy.
  defenceBonus: { stab: 180, slash: 180, crush: 180, magic: 200, ranged: 200 },
  rangedDefence: { light: 200, standard: 200, heavy: 200 },
  attackSpeed: 3,
};

const NO_DEF = { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 } as const;

/** Bodyguard rows [CACHE levels = W pages]; the three have no defence bonuses. */
export const KILISA_COMBAT: NpcCombat = {
  hitpoints: 133, attack: 124, strength: 118, defence: 175, ranged: 169, magic: 50,
  attackBonus: 0, attackBonuses: { melee: 0, ranged: 0, magic: 0 }, defenceBonus: NO_DEF, attackSpeed: 5,
};
export const SKREE_COMBAT: NpcCombat = {
  hitpoints: 121, attack: 80, strength: 50, defence: 160, ranged: 100, magic: 150,
  // Wiki: +45 attack, +0 magic attack.
  attackBonus: 45, attackBonuses: { melee: 45, ranged: 0, magic: 0 }, defenceBonus: NO_DEF, attackSpeed: 5,
};
export const GEERIN_COMBAT: NpcCombat = {
  hitpoints: 132, attack: 80, strength: 80, defence: 175, ranged: 150, magic: 50,
  // Wiki: +60 ranged attack.
  attackBonus: 0, attackBonuses: { melee: 0, ranged: 60, magic: 0 }, defenceBonus: NO_DEF, attackSpeed: 5,
};

/**
 * Max hits [W]: Kree'arra 69 ranged, 21 magic, 25 melee (the infobox; the Strategies page says 26); Kilisa 15 slash,
 * Skree 16 magic, Geerin 25 ranged. Recorded: magic hits up to 21 through Protect from Missiles [OFF].
 */
export const MAX_HIT = { ranged: 69, magic: 21, melee: 25, kilisa: 15, skree: 16, geerin: 25 } as const;

/** Attack speeds [OFF 213 of 215 Kree gaps 3; 239 / 198 / 177 bodyguard gaps 5; GM the same]. */
export const ATTACK_SPEED = { kree: 3, guard: 5 } as const;

/**
 * After the player steps into the room [GM 80 of 80 entries, OFF t353]: Kree'arra is there and throws a tornado at +3
 * whether or not she is the player's target (OFF t356 and t1076, before the player's first click on her). The
 * bodyguards appear on their spawn tiles at +5 and act from +6: Skree and Geerin attack (Geerin after a step when the
 * player is out of range), Kilisa starts walking and swings on the tick she arrives (+9..12).
 */
export const FIRST_ATTACK = { kree: 3, guard: 6 } as const;
export const GUARD_SPAWN_DELAY = 5;

/** Ranged (1199) or magic (1200) is a coin flip: 108 / 116 [OFF], 152 / 161 [GM]; repeats 50% of the time. */
export const MAGIC_CHANCE = 0.5;

/**
 * Kree'arra's tornadoes [OFF 224, GM 313]: launch cycle 51, heights 172 -> 124, slope 15, progress 64, end = 68 + 8 per
 * tile of edge distance from her 5x5 (d 2 -> 84 ... d 8 -> 132). The hitsplat is on the tick the end cycle falls in:
 * attack + floor(end / 30) (2 ticks at d 2, 3 at d 3..6, 4 at d 7..8): magic tornadoes shown as hits (gfx 160) splat
 * there 9 of 9 at end 116 [GM], 6 of 6 at 132 [OFF]. The roll is made on the attack tick: its hit / miss gfx is sent
 * then, also under Protect from Missiles for the ranged one (160 / 85: 37 / 9 [OFF], 34 / 39 [GM]), so the prayer
 * zeroes the damage after a roll. UNVERIFIED: the prayer is read on the attack tick too (always on in both recordings).
 */
export const KREE_FLIGHT = { start: 51, base: 68, perTile: 8, startHeight: 172, endHeight: 124, slope: 15, progress: 64 } as const;
export const kreeFlightEnd = (d: number): number => KREE_FLIGHT.base + KREE_FLIGHT.perTile * d;

/**
 * Skree's bolt [OFF 249, GM 309]: launch 31, heights 400 -> 124, slope 16, progress 64, end = 46 + 10 per tile of edge
 * distance from his 2x2 (OFF 249 of 249; from his SW tile only 246). Geerin's spear [OFF 218, GM 730]: launch 41, heights 250 -> 146, slope 15, progress 11, end = 46 + 5 per tile from his SW tile (OFF 218 of 218, GM 527 of 527; edge distance 152 / 71).
 * Geerin's hitsplat is on attack + floor(end / 30) like hers (end 56 -> +1 52 of 52 [OFF], 66 -> +2, 101 -> +3 [GM]).
 * Skree's hit lands on his cast tick: a bolt shown as a hit (1195) splats then 20 of 20 [OFF] and 53 of 54 [GM], and
 * the hitpoints stat drops that tick [OFF t642]; the game draws the splat after the flight, the sim at once.
 * Under Protect from Magic his bolt always shows the miss gfx 85 (93 of 93 [OFF]): the prayer is read on the cast tick.
 */
export const SKREE_FLIGHT = { start: 31, base: 46, perTile: 10, startHeight: 400, endHeight: 124, slope: 16, progress: 64 } as const;
export const GEERIN_FLIGHT = { start: 41, base: 46, perTile: 5, startHeight: 250, endHeight: 146, slope: 15, progress: 11 } as const;
export const flightEnd = (f: { readonly base: number; readonly perTile: number }, d: number): number => f.base + f.perTile * d;
/** Ticks from the attack to the hit for a flight ending on cycle `end` (never the attack tick itself). */
export const landTicks = (end: number): number => Math.max(1, Math.floor(end / 30));

/**
 * Knockback [OFF, GM]: on a tornado's attack tick (not its landing) the player gets the "stunned" gfx 80 and sound 2727
 * and is moved one tile away from her (a 1-tile teleport); the tornado still flies and hits. Away = the sign of player -
 * her centre per axis; the diagonal is tried first, then x, then y [recorded: on the south wall the push went along it,
 * west at (2829, 5296) and east at (2839..2841, 5296)]. In a corner the gfx and sound come but nothing moves (OFF 96 in
 * the south-west corner, GM 3 in the south-east one). Chance by sound 2727: 97 of 224 attacks [OFF], 140 of 313 [GM];
 * ranged 116 / 260, magic 121 / 277. UNVERIFIED: a flat chance (the hit / miss rate is the same with or without it).
 * The push takes effect after the other npcs act that tick: Geerin aims at the tile before it (end 101 from (2828,
 * 5299) to (2839, 5296), GM t1034; 45 of 45 throws on a push tick).
 */
export const KNOCKBACK_CHANCE = 237 / 537;

/**
 * Skree and Geerin attack within 10 tiles (edge distance, line of sight) and step toward the player otherwise, attacking
 * on the step's tick when it brings them in range: Skree walked only from 11..15 (37 steps [OFF]), Geerin stepped from
 * 11 to 10 and threw at once [GM t1009, t1034].
 */
export const GUARD_RANGE = 10;

/**
 * Death: removed 4 ticks after Kree'arra's death seq (9 of 9 [OFF], 80 of 80 [GM]) and 2 after a bodyguard's (27 of 27
 * [OFF]); the seqs are longer (426 / 167 cycles [CACHE]). Killing Kree'arra wins the fight with bodyguards alive.
 */
export const KREE_DESPAWN = 4;
export const GUARD_DESPAWN = 2;

export type StartMode = 'Door' | 'South-west corner';
export const START_MODES: readonly StartMode[] = ['Door', 'South-west corner'];
/** Door: the tile inside the door [OFF t353, GM]. South-west corner: the tile the OFF player held for most kills (616 ticks). */
export const STARTS: { readonly [M in StartMode]: Tile } = { Door: t(2839, 5296), 'South-west corner': t(2824, 5296) };

/**
 * Spawns (SW tiles) and facing (JAU11, 0 south): the room's spawn on every instance entry [GM 80 of 80, OFF t358]:
 * Kree'arra (2832, 5302) facing south, Kilisa (2833, 5297) south, Skree (2840, 5303) south, Geerin (2828, 5299) west.
 */
export const SPAWN = {
  kree: { tile: t(2832, 5302), facing: 0 },
  kilisa: { tile: t(2833, 5297), facing: 0 },
  skree: { tile: t(2840, 5303), facing: 0 },
  geerin: { tile: t(2828, 5299), facing: 512 },
} as const;

/** All four are flying: melee only with a halberd or salamander [W Kree'arra 15410457]. */
export function kreeSpawn(): NpcSpawn {
  return {
    npcId: NPC.kree, name: "Kree'arra", combatLevel: 580, tile: SPAWN.kree.tile, size: SIZE.kree,
    standSeq: KREE_SEQ.stand, walkSeq: KREE_SEQ.walk, orientation: SPAWN.kree.facing, combat: KREE_COMBAT, boss: true, flying: true,
  };
}

/** Bodyguards fly over each other (the wiki stacks Kilisa with Kree'arra for chinchompas), so they do not block npcs. */
export function guardSpawn(id: number, name: string, level: number, tile: Tile, facing: number, combat: NpcCombat): NpcSpawn {
  return {
    npcId: id, name, combatLevel: level, tile, size: SIZE.guard, standSeq: GUARD_SEQ.stand, walkSeq: GUARD_SEQ.walk,
    orientation: facing, combat, blocksNpcs: false, flying: true,
  };
}

/** Stage embed: the seqs it appears / leaves with (cache seqtypes 6979 GODWARS_ARMADYL_AVATAR_DEATH). */
export const STAGE_SEQ = { despawn: 6979 } as const;
