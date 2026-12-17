// The Great Olm (Chambers of Xeric): every id, tile and timing the fight uses, with its source
// (docs/bosses/olm.md). Recordings: replays/bosses/cox/OSRS-COX-CM.bin and OSRS-COX-CM2.bin (official, trio CM),
// replays/community/bosses/cox/OSRS-CoX-820-rev234-GridMaster.bin and OSRS-CoX-843-rev234-GridMaster.bin (normal),
// from the recording index. Ticks are relative to the event named; "n/N" = held on n of N recorded cases.
// Wiki: Great_Olm oldid 15372769.

import type { NpcCombat, NpcSpawn, Tile } from '../../shared';

const t = (x: number, y: number): Tile => ({ x, y, plane: 0 });

/** Template region of the Olm room ((3200 >> 6) << 8 | (5696 >> 6)), plane 0. */
export const REGION = 12889;

/** Chamber floor the player stands on (olm.md 1); rows 5730 and 5748 are only partly open. */
export const CHAMBER = { minX: 3228, maxX: 3237, minY: 5730, maxY: 5748 } as const;
/** Tiles the random-tile attacks pick from (acid spray, bombs, portals, siphon, rain). */
export const RANDOM_AREA = { minX: 3228, maxX: 3237, minY: 5731, maxY: 5747 } as const;
/** Player start: inside the chamber just past the barrier (recorded players walk in from y 5729). */
export const PLAYER_START = t(3233, 5732);
/** Reward chest after the kill: loc 30028 shape 10 rot 0 (7/7). */
export const CHEST = { id: 30028, tile: t(3233, 5751) } as const;

export type Side = 'W' | 'E';
export type Part = 'head' | 'left' | 'right';

/** Loc tiles (shape 10, rot 3 west / 1 east) and npc SW tiles per side (olm.md 1, 27/27 rises). */
export const PARTS: { readonly [S in Side]: { readonly rot: number; readonly loc: { readonly [P in Part]: Tile }; readonly npc: { readonly [P in Part]: Tile } } } = {
  W: { rot: 3, loc: { head: t(3220, 5738), left: t(3220, 5743), right: t(3220, 5733) }, npc: { head: t(3222, 5738), left: t(3223, 5743), right: t(3222, 5733) } },
  E: { rot: 1, loc: { head: t(3238, 5738), left: t(3238, 5733), right: t(3238, 5743) }, npc: { head: t(3239, 5738), left: t(3238, 5733), right: t(3239, 5743) } },
};

/** Loc ids: spawning, alive, cave (after the fall). */
export const LOC = {
  head: { spawning: 29880, alive: 29881, cave: 29882 },
  left: { spawning: 29883, alive: 29884, cave: 29885 },
  right: { spawning: 29886, alive: 29887, cave: 29888 },
  acidPool: 30032, burstSmall: 30033, burstLarge: 30034, bomb: 29766,
} as const;
/** Pools sit on the ground-decoration slot so a crystal or bomb (shape 10) on the same tile does not replace them. */
export const POOL_SHAPE = 22;

/** Npc ids (olm.md 2). The npcs carry hits and headbars only: their model 32709 is a box of 254-alpha faces. */
export const NPC = {
  headSpawning: 7551, head: 7554, leftSpawning: 7552, left: 7555, leftDying: 7557,
  rightSpawning: 7550, right: 7553, rightDying: 7556, fire: 7558,
} as const;
/** Boss select: the head npc (an invisible 5x5 pick box) with the alive head loc (sizeX 5, sizeY 8) drawn over it. */
export const LOBBY = {
  npc: NPC.head, loc: LOC.head.alive,
  // The claws stand beside the head as in the room (PARTS: the head's width, 5 tiles, apart at the same depth); facing
  // south the Olm's left is east.
  claws: [{ id: LOC.left.alive, dx: 5, dy: 0 }, { id: LOC.right.alive, dx: -5, dy: 0 }],
  // Head projectiles start on SOURCE's front tile (E: 3238,5740), 3 tiles in front of the head npc's centre (3241.5).
  shotFrom: { x: 0, y: -3 },
} as const;

/** Head loc seqs, normal and enraged (last rise + final stand, 7/7 vs 20/20). */
export const HEAD_SEQ = {
  normal: { spawn: 7335, idle: { F: 7336, L: 7338, R: 7337 }, attack: { F: 7345, L: 7347, R: 7346 }, turn: { FL: 7341, LF: 7342, FR: 7339, RF: 7340, LR: 7343, RL: 7344 } },
  enraged: { spawn: 7383, idle: { F: 7374, L: 7375, R: 7376 }, attack: { F: 7371, L: 7372, R: 7373 }, turn: { FL: 7377, LF: 7378, FR: 7381, RF: 7382, LR: 7379, RL: 7380 } },
  fall: 7348,
} as const;
/** Claw loc seqs. `grip*`: the left claw once the right claw is dead (7363 right died unclenched 3/3, 7364 clenched 4/4). */
export const CLAW_SEQ = {
  right: { spawn: 7350, idle: 7351, death: 7352 },
  left: {
    spawn: 7354, idle: 7355, burst: 7356, lightning: 7358, swap: 7359, heal: 7357, clench: 7360, clenchedIdle: 7361, unclench: 7362, death: 7370,
    gripSpawn: 7363, gripSpawnClenched: 7364, gripIdle: 7365, gripBurst: 7366, gripLightning: 7368, gripSwap: 7369,
  },
} as const;
/** Idle loc seqs loop 99 times (cache: frameStep = frame count, maxLoops 99, 60 cycles): re-sent before they stop. */
export const IDLE_REFRESH = 90;

/** Spotanims (olm.md 2). */
export const SPOT = {
  magic: 1339, ranged: 1340, sphereMagic: 1341, sphereRanged: 1343, sphereMelee: 1345,
  sphereHitMagic: 1342, sphereHitRanged: 1344, sphereHitMelee: 1346,
  fireCast: 1347, fireSpread: 1348, burn: 1349, burnSpread: 1350, burnOn: 1351, fallingCrystal: 1352, fallingShatter: 1353,
  acid: 1354, siphon: 1355, lightning: 1356, crystalRock: 1357, rainExplode: 1358, portal: 1359, siphonPool: 1363,
  rainShadow: 1447, burstShatter: 1338, teleport: 1039, targetGlow: 246, bombExplode: 40, exitShatter: 1337,
} as const;
/**
 * Spot and mapanim heights (transcripts: map_anim height=, spotanim height): falling shatter 10 (264/264), rain explode
 * 20 (1563/1563), bomb explode 40 (89/89), sphere impacts 64 on the impact tick (7/7), deep burn on you 110 (64/64).
 */
export const SPOT_HEIGHT = { fallingShatter: 10, rainExplode: 20, bombExplode: 40, sphereHit: 64, burnOn: 110 } as const;
/** Player seq when a lightning bolt hits (19/19). */
export const ELECTROCUTED_SEQ = 3170;
/** Fire wall npc stand seq (cache def of 7558). */
export const FIRE_SEQ = 6646;

/**
 * Area sounds (rq sound_area on the event's tick, olm windows of 7 files): magic 3749 (378/378); 1784 with every
 * other head projectile - ranged 290/290, spheres 74/74, acid 65/65, siphon 5/5; an acid pool appearing 3308
 * (116/117); fire 3750 (19/19), burn 585 (22/22).
 */
export const SOUND = {
  magic: 3749, ranged: 1784, riseFall: 3405, sign: 1551, lightning: 3887, shatter: 3821, explode: 1021, rain: 3834,
  swap: 200, burn: 585, fireWall: 3750, pool: 3308, cry: 324, bombTick: 3120,
} as const;
/**
 * Area sound ranges (sound_area range=, 4 files): pool 3 (320), lightning 3 (9,944), falling-crystal shatter 3
 * (242 = 22 drops x 11), burst shatter 2 (306), rain explosion 4 (1,222), bomb explosion and bomb tick 10 (105, 88).
 */
export const SOUND_RANGE = { pool: 3, lightning: 3, fallingShatter: 3, burstShatter: 2, rainExplode: 4, bomb: 10 } as const;
/** Head projectile sounds start 12 cycles in (378/378 magic, 290/290 ranged). */
export const LAUNCH_SOUND_DELAY = 12;

// ---- phases ----

/** Rises: 3 + floor(scaled party / 8) - a solo fight has 3 (5/5); the last is the claw phase with all powers. */
export const RISES = 3;
export type Power = 'acid' | 'flame' | 'crystal';
export const POWERS: readonly Power[] = ['acid', 'flame', 'crystal'];
/** Power message on the rise tick S of every rise but the last, the first included (official CM3 / solo 3/3). */
export const POWER_MESSAGE: { readonly [P in Power]: string } = {
  acid: 'The Great Olm rises with the power of <col=00ff00>acid</col>.',
  flame: 'The Great Olm rises with the power of <col=ff0000>flame</col>.',
  crystal: 'The Great Olm rises with the power of <col=ff00ff>crystal</col>.',
};
/** First rise this many ticks after the start (recorded 7-10 after the barrier, 4 solo files). */
export const FIRST_RISE = 8;
/** From the rise tick S (27/27): spawn anims on S+1 (18/27; S+2 9/27), fight npcs and alive locs on S+6. */
export const RISE = { anim: 1, xform: 6 } as const;
/** First head action after S: S+7 on the first rise (7/7), S+10 later (20/20). */
export const FIRST_ACTION = { first: 7, later: 10 } as const;
/** Head action grid: every 4 ticks from the first action (all 27 rises). */
export const SLOT = 4;
/** Claw death D: cave loc D+2, npc gone D+3 (all). */
export const CLAW_DEATH = { cave: 2, remove: 3 } as const;
/** Head fall 3 (11/20) or 4 (9/20) ticks after the last claw death; cave loc fall+2; next rise fall+34 (20/20). */
export const FALL = { after: [3, 4], cave: 2, nextRise: 34 } as const;
/** Crystal rain from fall+6 to the next rise (20/20). */
export const FALL_RAIN_FROM = 6;
/** Last rise: the first claw down regrows unless the other dies within 30 ticks (headbar endtime 900 cycles, 7/7). */
export const REGROW_TICKS = 30;
/** Final stand message on the second claw death + 3 (5/5, +3/+4). */
export const FINAL_STAND_AFTER = 3;
export const MSG = {
  finalStand: 'The Great Olm is giving its all. This is its final stand.',
  collapse: 'As the Great Olm collapses, the crystal blocking your exit has been shattered.',
  clench: "The Great Olm's left claw clenches to protect itself temporarily.",
  protected: 'The Great Olm is currently protecting its left claw! You cannot see a way to attack it successfully.',
} as const;
/** Head kill K: cave loc and exit message on K+2 (5/5). */
export const KILL_EXIT = 2;
/**
 * On the exit message the exit crystal shatters: mapanim 1337 on (3233,5751) delayed 5 cycles (7/7) with sound 3821
 * from (3232,5749); the chest appears 4 ticks after the message (5/5).
 */
export const EXIT = { tile: t(3233, 5751), soundTile: t(3232, 5749), delay: 5, chestAfter: 4 } as const;

// ---- combat ----

const combat = (c: Omit<NpcCombat, 'attackSpeed' | 'strength' | 'attack'> & { attack?: number }): NpcCombat => ({ attack: 250, strength: 250, attackSpeed: 4, ...c });
/** Wiki infobox (oldid 15372769). Solo hp: claws 600 (18/18), head 800 (3/3 kills). */
export const COMBAT = {
  head: combat({ hitpoints: 800, defence: 150, ranged: 250, magic: 250, attackBonus: 60, attackBonuses: { melee: 0, ranged: 60, magic: 60 }, defenceBonus: { stab: 200, slash: 200, crush: 200, magic: 200, ranged: 50 } }),
  left: combat({ hitpoints: 600, defence: 175, ranged: 250, magic: 175, attackBonus: 0, defenceBonus: { stab: 50, slash: 50, crush: 50, magic: 200, ranged: 200 } }),
  right: combat({ hitpoints: 600, defence: 175, ranged: 250, magic: 87, attackBonus: 0, defenceBonus: { stab: 200, slash: 200, crush: 200, magic: 50, ranged: 200 } }),
} as const;
export const LEVEL = { head: 1043, left: 750, right: 549 } as const;
/** Wiki "damage mitigation": 66% off the head's non-ranged, the left claw's non-melee, the right claw's non-magic hits. */
export const MITIGATION = 0.66;
export const MITIGATED_BY: { readonly [P in Part]: 'ranged' | 'melee' | 'magic' } = { head: 'ranged', left: 'melee', right: 'magic' };
/** Head damage outside the final stand heals back in one splat 1-6 ticks after the last hit (4/4); 3 is UNVERIFIED. */
export const HEAD_HEAL_AFTER = 3;

/** Wiki max hit per rise (27 / 28 / 29 "phase 4"); solo GM recordings saw 13-21 unprayed (boosted players). */
export const MAX_HIT = [27, 28, 29] as const;
/** Protection prayer cuts an auto by about 75-80% (wiki; prayed magic mean 4.4 max 12 of 209 recorded). */
export const PRAYED_SHARE = 0.25;
/** 1/5 chance to switch style after each head attack (wiki, Mod Ash; 151 of 624 recorded autos switched). */
export const STYLE_SWITCH = 0.2;

/** Auto projectile: start 32, end 46 + 5 x chebyshev from the source tile (1,606/1,606), angle 5, progress 0, end height 160. */
export const AUTO_PROJ = { start: 32, endBase: 46, perTile: 5, slope: 5, progress: 0, endHeight: 160 } as const;
/** Start height of every head projectile by facing: front 340, left 355, right 360 (2,321 of 2,321, both walls). */
export const START_HEIGHT: { readonly [F in 'F' | 'L' | 'R']: number } = { F: 340, L: 355, R: 360 };
/** Hitsplat on launch + (end - 1) div 30 ticks (399/405). */
export const splatDelay = (endCycle: number): number => Math.floor((endCycle - 1) / 30);

export type Facing = 'F' | 'L' | 'R';
/** Projectile source tiles per side and facing (olm.md 5.5). */
export const SOURCE: { readonly [S in Side]: { readonly [F in Facing]: Tile } } = {
  E: { F: t(3238, 5740), L: t(3238, 5738), R: t(3238, 5742) },
  W: { F: t(3227, 5740), L: t(3227, 5742), R: t(3227, 5738) },
};

// ---- phase specials (olm.md 6) ----

/**
 * Never in the first 3 head attacks of a phase (27/27), then at least 2 head attacks between two (spheres count):
 * the next comes 3 attacks on in 49 of 135, 4 in 26, never sooner (life siphons aside: 1-3 after the last, 5/5).
 */
export const PHASE_SPECIAL = { firstAfter: 3, gap: 2, chance: 1 / 3, chanceLast: 1 / 2 } as const;
/** Spheres: 38 of 628 normal-phase head attacks (6%), never two in a row (0 of 27 phases). */
export const SPHERE_CHANCE = 0.06;
/**
 * Sphere flight: end 180 (impact +6, damage +7) on the first target of a cast; a second target in the same cast gets
 * 120 (+4, +5). Every one-sphere cast flew 180 (25/25); every later sphere of a cast 120 (22/22, party of 4).
 */
export const SPHERE_FLIGHTS = [{ end: 180, impact: 6, hit: 7 }, { end: 120, impact: 4, hit: 5 }] as const;
export const SPHERE = {
  magic: { spot: SPOT.sphereMagic, impact: SPOT.sphereHitMagic, style: 'magic', msg: '<col=3366ff>The Great Olm fires a sphere of magical power your way.</col> Your prayers have been sapped.' },
  ranged: { spot: SPOT.sphereRanged, impact: SPOT.sphereHitRanged, style: 'ranged', msg: '<col=229628>The Great Olm fires a sphere of accuracy and dexterity your way.</col> Your prayers have been sapped.' },
  melee: { spot: SPOT.sphereMelee, impact: SPOT.sphereHitMelee, style: 'melee', msg: '<col=ff3045>The Great Olm fires a sphere of aggression your way.</col> Your prayers have been sapped.' },
} as const;

/** Acid spray: 7-15 pools on random tiles, never the player's (35/35); pool on launch + ceil(end / 30); end 46 + 10d. */
export const ACID_SPRAY = { min: 7, max: 15, endBase: 46, perTile: 10 } as const;
/** Pools last 14 (361) or 15 (359) ticks; 3-6 a tick to a player on one (279 ticks). */
export const ACID_POOL = { last: [14, 15], min: 3, max: 6 } as const;
/** Acid drip: end 46 + 5d at the player; pools under them from launch + 1 for 20 + flight ticks (recorded up to +28). */
export const ACID_DRIP = { endBase: 46, perTile: 5, ticks: 20 } as const;
export const DRIP_MSG = '<col=ff0000>The Great Olm has smothered you in acid. It starts to drip off slowly.';

/**
 * Fire wall cast T: rows yP-1 and yP+1 (19 casts). The walls' collision loc lands on W = T+1 (12/19) or T+2 (7/19);
 * a player on a wall row on W leaps out a row (2/2, 7 and 9); the fire npcs show on W+2 (17/17); all gone on W+9
 * (19/19), when a player still between is scorched (1 sample 49; wiki 50-65). The spread from the far tile to the
 * tile d along arcs floor((n + 1 - d) * 50 / n) with n = 9 tiles (342/342).
 */
export const FIRE_WALL = { wall: [1, 2], wallOdds: 12 / 19, fires: 2, end: 9, leap: [7, 9], scorchMin: 50, scorchMax: 65, castEnd: 60, spreadStart: 60, spreadEnd: 90 } as const;
export const fireSpreadSlope = (d: number, n: number): number => Math.floor(((n + 1 - d) * 50) / n);
export const FIRE_MSG = { leap: 'You leap away from the flame, getting slightly scorched in the process.', scorch: 'You are scorched by the imbued flames.' } as const;

/** Deep burn: end 46 + 10d; on landing L every 8 ticks to L+40 (9/9), 5 damage the tick after each. */
export const DEEP_BURN = { endBase: 46, perTile: 10, every: 8, times: 6, damage: 5 } as const;
export const BURN_MSG = { on: 'The Great Olm infects you with a burning overwhelming power.', off: 'You feel the deep burning inside dissipate.' } as const;

/**
 * Falling crystals: 11 drops every 2 ticks from T+1 (10/19) or T+2 (9/19), each landing 2 ticks later. Each drop
 * falls from one of the 8 tiles around its target, height 1000 -> 0, angle 10, progress 64, end 60 (264/264).
 */
export const FALLING = { drops: 11, every: 2, land: 2, min: 15, max: 20, endCycle: 60, startHeight: 1000, slope: 10, progress: 64 } as const;
export const FALLING_MSG = {
  cry: 'The Great Olm sounds a cry...',
  target: '<col=ff0000>The Great Olm has chosen you as its target - watch out!</col>',
  hit: 'The falling crystal shatters into you.',
} as const;

/**
 * Crystal bombs: 1-2 solo (wiki: two for smaller groups; CM trio 1-2 in 7 casts), explode on launch + 10 (89/89);
 * 15 per tile closer within 3 (wiki, UNVERIFIED). Each bomb's cast carries sound 3120 at its tile, delayed to the
 * landing, loops 5 (87/87; the sim plays it once).
 */
export const BOMB = { min: 1, max: 2, explode: 10, endBase: 46, perTile: 10, radius: 3, perRing: 15 } as const;

/**
 * Life siphon (final stand): two head projectiles end 46 + 10d (10/10); each pool's mapanim on the cast tick delayed
 * to the landing, again on +2 and +5 (3/5) or +3 and +6 (2/5); sap on +8 (3/3) for 9-24, the head heals 5x (wiki).
 */
export const SIPHON = { repeats: [[2, 5], [3, 6]], sap: 8, min: 9, max: 24, heal: 5, endBase: 46, perTile: 10 } as const;
export const SIPHON_MSG = { cast: 'The Great Olm prepares to absorb energy from anyone unprotected...', sap: 'Your health is sapped!' } as const;

// ---- claw specials (olm.md 7) ----

export type ClawSpecial = 'burst' | 'lightning' | 'swap' | 'heal';
/** Rotation on the special slots; the last rise adds the heal (infinity) sign. */
export const ROTATION: readonly ClawSpecial[] = ['burst', 'lightning', 'swap'];
export const ROTATION_LAST: readonly ClawSpecial[] = ['burst', 'lightning', 'swap', 'heal'];
/** Sign anims go back to idle 2 ticks later; the heal sign holds 16. */
export const SIGN_IDLE = 2;
export const HEAL_SIGN = 16;

/** Crystal burst: large crystal T+3 (53) or T+4 (58), shatter one tick later; 17-34 and a shove if still on it. */
export const BURST = { large: [3, 4], min: 17, max: 34 } as const;
export const BURST_MSG = 'The crystal beneath your feet grows rapidly and shunts you to the side.';

/** Lightning: 4-5 bolts in distinct columns, one tile a tick (2 on the sign tick), 0-17 on a hit (19/19). */
export const LIGHTNING = { min: 4, max: 5, maxHit: 17, lock: 8, bind: 8 } as const;
export const LIGHTNING_MSG = {
  hit: "<col=ff0000>You've been electrocuted to the spot!</col>",
  injured: "You've been injured and can't use protection prayers!",
  refuse: "You've been injured and can't use that prayer!",
} as const;

/** Swap (solo): spotanim on you every 2 ticks T..T+8, portal from T+2; teleport T+8, damage T+9 = 5 a tile moved. */
export const SWAP = { portalFrom: 2, teleport: 8, perTile: 5, maxDamage: 95 } as const;
export const SWAP_MSG = {
  start: 'The Great Olm had no one to pair you with! The magical power will enact soon...',
  none: 'The teleport attack has no effect!',
  moved: 'As you had no pairing... you are taken to a random spot.',
} as const;

/** Clench: 1/20 of the left claw's hp landed in the last 8 ticks (wiki, Mod Ash; 10/10 recorded >= 37 in 8). */
export const CLENCH = { share: 1 / 20, window: 8, clenchedIdle: 2, unclench: 44, idle: 46 } as const;

/**
 * Crystal rain every 2 ticks: one at the player's tile (102/102 solo), then 3 random tiles (solo and trio, 155/155
 * ticks). Each rock falls from one of the 8 tiles around its target, height 1000 -> 0, angle 10, progress 64, end 120
 * (1,551/1,551); the shadow shows on launch, the explosion on launch + 3 (official 366/366; Grid Master 3 or 4).
 * Damage 16-25 under it, 10-16 next to it (wiki).
 */
export const RAIN = { every: 2, random: 3, endCycle: 120, startHeight: 1000, slope: 10, progress: 64, land: 3, direct: [16, 25], splash: [10, 16] } as const;
/** The 8 tiles around a target a falling rock or crystal starts over. */
export const AROUND: readonly (readonly [number, number])[] = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

// ---- zones (olm.md 5.5, 1,656 autos) ----

/** Facing zones by y; for the east head left = south, for the west head left = north. */
export const ZONE = { front: [5735, 5745], south: [5730, 5740], north: [5740, 5748] } as const;
export const zoneRange = (side: Side, f: Facing): readonly [number, number] =>
  f === 'F' ? ZONE.front : (f === 'L') === (side === 'E') ? ZONE.south : ZONE.north;

const npc = (npcId: number, name: string, level: number, tile: Tile, c: NpcCombat, extra: Partial<NpcSpawn> = {}): NpcSpawn => ({
  npcId, name, combatLevel: level, tile, size: 5, standSeq: -1, walkSeq: -1, orientation: 0, combat: c, freezable: false, ...extra,
});
export const partSpawn = (part: Part, side: Side, spawning: boolean, attackable: boolean): NpcSpawn => {
  const tile = PARTS[side].npc[part];
  if (part === 'head') return npc(spawning ? NPC.headSpawning : NPC.head, 'Great Olm', LEVEL.head, tile, COMBAT.head, { boss: true, attackable: !spawning && attackable });
  if (part === 'left') return npc(spawning ? NPC.leftSpawning : NPC.left, 'Great Olm (Left claw)', LEVEL.left, tile, COMBAT.left, { attackable: !spawning });
  return npc(spawning ? NPC.rightSpawning : NPC.right, 'Great Olm (Right claw)', LEVEL.right, tile, COMBAT.right, { attackable: !spawning });
};
export const dyingSpawn = (part: 'left' | 'right', side: Side): NpcSpawn =>
  npc(part === 'left' ? NPC.leftDying : NPC.rightDying, 'Great Olm', 1, PARTS[side].npc[part], { ...COMBAT[part], hitpoints: 1 }, { attackable: false });
export const fireSpawn = (tile: Tile): NpcSpawn => ({
  npcId: NPC.fire, name: 'Fire', combatLevel: 0, tile, size: 1, standSeq: FIRE_SEQ, walkSeq: -1, orientation: 0, attackable: false,
  blocksNpcs: false, freezable: false, combat: { ...COMBAT.left, hitpoints: 1 },
});

export const inChamber = (p: Tile): boolean => p.x >= CHAMBER.minX && p.x <= CHAMBER.maxX && p.y >= CHAMBER.minY && p.y <= CHAMBER.maxY;
export const cheb = (a: Tile, b: Tile): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
export const tileAt = t;

/** Stage embed: the seqs it appears / leaves with (cache seqtypes 7335 OLM_HEAD_SPAWN, 7348 OLM_HEAD_DEATH_FRONT). */
export const STAGE_SEQ = { spawn: 7335, despawn: 7348 } as const;
