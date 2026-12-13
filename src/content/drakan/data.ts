// Lowerniel Drakan, the last fight of The Blood Moon Rises (roof of Castle Drakan in Vampyrium; docs/bosses/drakan.md).
// Sources: C = game cache (npc / seq / spotanim defs, dumped), W = OSRS wiki (Lowerniel Drakan oldid 15416151, The Blood
// Moon Rises quest guide), A = replays/community/quests/OSRS-TheBloodMoonRises-4272-rev239 (one won fight, final attempt
// t1192..2472, "A t<tick>"), B = replays/community/quests/OSRS-TheBloodMoonRises-4288-rev239 (four more attempts, t30890..34838).
// Tiles below are local to the roof: x - 2496, y - 7830 (plane 3).

import type { NpcCombat, NpcSpawn, Tile } from '../../shared';

/** Map square of the roof (A: every tile of the fight is in it). */
export const REGION = 10106;
export const PLANE = 3;
export const X0 = 2496;
export const Y0 = 7830;

export const tile = (x: number, y: number): Tile => ({ x: X0 + x, y: Y0 + y, plane: PLANE });
export const local = (t: { readonly x: number; readonly y: number }): [number, number] => [t.x - X0, t.y - Y0];

/** Npcs (C). The afterimage holder has no model: what players see of it is its spotanims. */
export const NPC = { drakan: 16204, portal: 16206, afterimage: 16208 } as const;
export const SIZE = 2; // C

/** Seqs (C names; A for use). */
export const SEQ = {
  stand: 14300, walk: 14302,
  melee: 14309, // A t1211: his plain stab, lands the same tick
  magic: 14311, // A t1763: one blood bolt; also the blood strikes after each wave or lunge set (A t1674)
  phaseOut: 14313, // A t1608: then he leaves the roof the next tick
  phaseIn: 14314, // A t1673: back on the roof
  tell: 14317, // A t1193: the combo tell, sent once or twice before ready
  ready: 14319, // A t1195
  jabLeft: 14321, // A t1197
  jabRight: 14323, // A t1196
  spin: 14325, // A t1220
  stabTell: 14327, // A t1357: the wide stab 4 ticks later
  stab: 14329, // A t1361
  swipeTell: 14333, // A t1426: the swipe 5 ticks later
  swipe: 14335, // A t1431
  death: 14339, // C
  obliterate: 14347, // A t1603: phase 2 starts
  strafe: 14239, // A t1196: the player's one-tile dodge (an exact move of 8 cycles)
  roll: 14238, // A t1302: the player's longer dodge (15 cycles in a combo, 25 through a wave or a lunge)
  portalSpawn: 14173, portalDespawn: 14175, portalStand: 14176,
} as const;

/** Spotanims (C names; A for use). */
export const SPOT = {
  // Arm particles calling each move of a combo: a left-arm particle calls a right jab and the other way round (A t1193).
  callLeft: 3909, callRight: 3910, callLeftSlow: 3919, callRightSlow: 3920,
  ready: 3933, glow: 3943, // A t1195: his red glow, the moment to click
  jabLeft: 3937, jabRight: 3935, spin: 3939,
  wingLeft: 3882, wingRight: 3883, wingBack: 3884, // A t1192: he turns a missed hit aside with a wing
  stab: 3892, // A t1361, delay 7
  lunge: 3893, // A t2066: on the afterimage as its lunge strikes
  phaseOut: 3929, phaseIn: 3930,
  boltImpact: 3881, // A t1677: on the player as blood bolts land
  dust: 2953, // A t1196: every struck tile of a jab, spin, stab, swipe and lunge
  poolSpawn: 3856, poolIdle: 3857, poolDespawn: 3860,
  shadow: 1447, lightning: 1794, // A t2051: a shadow, then the bolt 120 cycles later on the same tile
} as const;

/** The eight particles round him that call a spin, slow (phase 1) and fast (A t1216, t1854). */
export const SPIN_CALL_SLOW = [3921, 3922, 3923, 3924, 3925, 3926, 3927, 3928] as const;
export const SPIN_CALL_FAST = [3911, 3912, 3913, 3914, 3915, 3916, 3917, 3918] as const;
/** Blood bolt spawn spots on him (A t1674) and their projectiles (left 01-03, right 01-03). */
export const BOLT_SPAWN = [3867, 3868, 3869, 3870, 3871, 3872] as const;
export const BOLT_PROJ = [3874, 3875, 3876, 3877, 3878, 3879] as const;

/** Wave projectiles (A t1620..1630). */
export const WAVE_PROJ = { charge: 1784, move: 3975, stop: 3976, despawn: 3977, spawn: 3978 } as const;

/** Sounds (A sound_area ids at the matching ticks). */
export const SOUND = {
  call: 11756, call2: 11753, call3: 11757, // A t1193: delays 0 / 20 / 40 / 60 with the tell
  poolA: 11652, poolB: 11657, // A t2055: delay 66 with a pool spawn
  strikeA: 11979, strikeB: 11980, // A t2051: at the bolt's land
  bolts: 11764, // A t2105: six, with the blood strikes
} as const;

/**
 * Stats (C: 400 / 100 / 320 / 3000 / 320 / 320; W bonuses: +100 attack, +70 strength, +300 magic, +60 ranged, ranged
 * defence +150, other defences +0). Attack speed 4 is the wiki's; the recorded clocks are in ATTACK below.
 */
export const COMBAT: NpcCombat = {
  hitpoints: 3000, attack: 400, strength: 320, defence: 100, ranged: 320, magic: 320,
  defenceBonus: { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 150 },
  attackBonus: 100,
  attackBonuses: { melee: 100, ranged: 60, magic: 300 },
  attackSpeed: 4,
};

/** Arena: the player starts on the west of the roof facing him (A t1188 / t1192). */
export const PLAYER_START = tile(6, 8);
export const DRAKAN_START = tile(15, 8);

export function drakanSpawn(at: Tile = DRAKAN_START, hp?: number): NpcSpawn {
  return {
    npcId: NPC.drakan, name: 'Lowerniel Drakan', combatLevel: 1063, tile: at, size: SIZE, standSeq: SEQ.stand,
    walkSeq: SEQ.walk, orientation: 512, combat: COMBAT, boss: true, freezable: false, ...(hp === undefined ? {} : { hp }),
  };
}

/** Phase thresholds (W: below 2100 and below 900; A t1603 at 2053, t2050 at 899). */
export const PHASE2_HP = 2100;
export const PHASE3_HP = 900;

/**
 * Attack clocks (A, B). Melee: phase 1 five ticks between attacks (17 of 21 gaps in A, 4 in the rest; UNVERIFIED which
 * rule picks 4), phase 2 three (A t1785..1817), phase 3 five (A t2313, 2318). A combo, a wide stab or a swipe holds the
 * next attack until 9 ticks after its first tell (A: 9 after 34 of 41 tells when he stood in reach).
 */
export const ATTACK = { melee: [5, 3, 5] as readonly number[], afterCombo: 9 } as const;

/**
 * Combo tempo (A): tell ticks before ready and the cycles each call is sent at. slow = phase 1's opening (t1193:
 * calls at 0 / 20 / 40), mid = phase 1 later and phase 3 (t1247: 15 / 30 / 45), fast = one tell tick, two calls,
 * ready glow sent with them (t1501: 0 / 15, glow at 30).
 */
export const TEMPO = {
  slow: { tellTicks: 2, calls: [0, 20, 40] as readonly number[], tellDelay: [20, 10] as readonly number[] },
  mid: { tellTicks: 2, calls: [15, 30, 45] as readonly number[], tellDelay: [15, 15] as readonly number[] },
  fast: { tellTicks: 1, calls: [0, 15] as readonly number[], tellDelay: [15] as readonly number[] },
  // The jabs after a wide stab or swipe: one tell tick, ready glow on the ready tick (A t1362, t1979).
  follow: { tellTicks: 1, calls: [0, 10] as readonly number[], tellDelay: [0] as readonly number[] },
} as const;
export type Tempo = keyof typeof TEMPO;

/**
 * A jab strikes the two tiles in front of him and two more beyond them on that hand's row (A: every jab of t1192..2472),
 * measured from his footprint after that tick's step: [ahead, lane], ahead 1 = the row touching his front, lane 0 =
 * the jabbing hand's lane, 1 = the other. Facing west the right hand is the north lane (A t1196).
 */
export const JAB_TILES: readonly (readonly [number, number])[] = [[1, 0], [1, 1], [2, 0], [3, 0]];

/** Spin (A, B: 96 spins): struck ring relative to his SW tile, by his facing (JAU11). The front arc sits a tile closer. */
export const SPIN_RING: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  1536: [[-4, -1], [-4, 0], [-4, 1], [-4, 2], [-3, -2], [-3, -1], [-3, 0], [-3, 1], [-3, 2], [-3, 3], [-2, -3], [-2, -2], [-2, -1], [-2, 0], [-2, 1], [-2, 2], [-2, 3], [-2, 4], [-1, -4], [-1, -3], [-1, -2], [-1, 4], [-1, 5], [0, -4], [0, -3], [0, -2], [0, 3], [0, 4], [0, 5], [1, -4], [1, -3], [1, -2], [1, 3], [1, 4], [1, 5], [2, -4], [2, -3], [2, -2], [2, 3], [2, 4], [2, 5], [3, -3], [3, -2], [3, -1], [3, 0], [3, 1], [3, 2], [3, 3], [3, 4], [4, -2], [4, -1], [4, 0], [4, 1], [4, 2], [4, 3]],
  512: [[-3, -2], [-3, -1], [-3, 0], [-3, 1], [-3, 2], [-3, 3], [-2, -3], [-2, -2], [-2, -1], [-2, 0], [-2, 1], [-2, 2], [-2, 3], [-2, 4], [-1, -4], [-1, -3], [-1, -2], [-1, 3], [-1, 4], [-1, 5], [0, -4], [0, -3], [0, -2], [0, 3], [0, 4], [0, 5], [1, -4], [1, -3], [1, -2], [1, 3], [1, 4], [1, 5], [2, -4], [2, -3], [2, 3], [2, 4], [2, 5], [3, -3], [3, -2], [3, -1], [3, 0], [3, 1], [3, 2], [3, 3], [3, 4], [4, -2], [4, -1], [4, 0], [4, 1], [4, 2], [4, 3], [5, -1], [5, 0], [5, 1], [5, 2]],
  0: [[-4, -1], [-4, 0], [-4, 1], [-4, 2], [-3, -2], [-3, -1], [-3, 0], [-3, 1], [-3, 2], [-3, 3], [-2, -3], [-2, -2], [-2, -1], [-2, 0], [-2, 1], [-2, 2], [-2, 3], [-2, 4], [-1, -3], [-1, -2], [-1, 3], [-1, 4], [-1, 5], [0, -3], [0, -2], [0, 3], [0, 4], [0, 5], [1, -3], [1, -2], [1, 3], [1, 4], [1, 5], [2, -3], [2, -2], [2, 3], [2, 4], [2, 5], [3, -3], [3, -2], [3, -1], [3, 0], [3, 1], [3, 3], [3, 4], [4, -2], [4, -1], [4, 0], [4, 1], [4, 2], [4, 3], [5, -1], [5, 0], [5, 1], [5, 2]],
  1024: [[-4, -1], [-4, 0], [-4, 1], [-4, 2], [-3, -2], [-3, -1], [-3, 0], [-3, 1], [-3, 2], [-3, 3], [-2, -3], [-2, -2], [-2, 0], [-2, 1], [-2, 2], [-2, 3], [-2, 4], [-1, -4], [-1, -3], [-1, -2], [-1, 3], [-1, 4], [0, -4], [0, -3], [0, -2], [0, 3], [0, 4], [1, -4], [1, -3], [1, -2], [1, 3], [1, 4], [2, -4], [2, -3], [2, -2], [2, 3], [2, 4], [3, -3], [3, -2], [3, -1], [3, 0], [3, 1], [3, 2], [3, 3], [3, 4], [4, -2], [4, -1], [4, 0], [4, 1], [4, 2], [4, 3], [5, -1], [5, 0], [5, 1], [5, 2]],
};

/**
 * Swipe and wide stab tiles as [ahead, lane] toward the side he faced at the tell: ahead 1 = the row touching his front,
 * 0 and -1 = his own rows; lane 0..1 = his own columns (A t1361..1977, every swipe and stab of the final attempt).
 * Swipe: 22 tiles round his front half, the sides reaching a row past his back (A t1431).
 */
export const SWIPE_TILES: readonly (readonly [number, number])[] = [
  [2, -1], [2, 0], [2, 1], [2, 2], [1, -2], [1, -1], [1, 0], [1, 1], [1, 2], [1, 3],
  ...[0, -1, -2].flatMap((a) => [-2, -1, 2, 3].map((c) => [a, c] as const)),
];
export const SWIPE_DELAY = 5; // A: 14333 -> 14335 five ticks on (7 of 7)
/** Wide stab: a line along the tell's facing, 3 tiles out in front, and from his back row 3 tiles behind. */
export const STAB_FRONT: readonly (readonly [number, number])[] = [[1, 0], [1, 1], [2, 0], [2, 1], [3, 0], [3, 1]];
export const STAB_BACK: readonly (readonly [number, number])[] = [[-1, 0], [-1, 1], [-2, 0], [-2, 1], [-3, 0], [-3, 1]];
export const STAB_DELAY = 4; // A: 14327 -> 14329 four ticks on (4 of 4)
/** Dust delays, cycles (A): jab, swipe and the stab's front 10, the stab's back 17, a spin's ring 15. */
export const DUST_DELAY = { strike: 10, back: 17, spin: 15 } as const;

/** Damage (A, B hitsplats on the player; prayer read from the recorded protect varbits). */
export const HIT = {
  melee: { max: 29, prayedMax: 3 }, // 244 under Protect from Melee all 0-3; 3 unprayed, 29 the most
  jab: { min: 8, max: 25, prayedMax: 20 }, // 246 under Protect from Melee, max 20; 29 under Protect from Magic, max 25
  spin: { min: 10, max: 17 }, // 3 hits, 12 / 12 / 17 (UNVERIFIED range)
  stab: { min: 15, max: 24 }, // 12 hits, 16-24
  swipe: { min: 15, max: 24 }, // 27 hits, 20-24 the top
  lunge: { min: 24, max: 32 }, // 17 hits, 24-32, any prayer
  magic: { max: 19 }, // 7 unprayed 16-19; 11 under Protect from Magic all 0
  bolt: { max: 20 }, // blood strikes: six bolts, 0-20 each unprayed (B t31457, t32326), 0 under Protect from Magic (13 of 13)
  wave: { min: 14, max: 17 }, // 25 hits, 14-17
  pool: { min: 16, max: 28 }, // 5 hits, 16-28
  lightning: { min: 10, max: 20 }, // UNVERIFIED: no recorded hit (W: it disables overhead prayers)
} as const;

/** Every hit he lands on the player heals him by half of it (A: hit6 splats, 13 -> 6, 15 -> 7, 3 -> 1, 2 -> 1). */
export const HEAL_SHARE = 0.5;

/** The player's hits on him are capped (W: "capped between 26-28 damage per hit"; A: none above 28). */
export const PLAYER_CAP = { min: 26, max: 28 } as const;
/** Punish after a combo dodged in full right after blood strikes (W): the next hit deals this. */
export const PUNISH = [0, 155, 80] as const;

/** Blood strikes (A t1673..1678): back on the tick after phase-in, 6 bolts landing 4 ticks later; self damage 4 hits. */
export const STRIKE = {
  boltDelays: [0, 3, 9, 12, 15, 18] as readonly number[], // spawn spots on him (A t1674)
  land: 4, // ticks after the cast (A t1674 -> 1678, t2105 -> 2109)
  sacrifice: { hits: 4, min: 18, max: 22, firstMin: 36, firstMax: 39 }, // A t1727 / t2105 / t2184 / t2242 18-22 each; the fight's first strikes 36-39 (A t561, t1674; B t31453)
  comboAfter: 5, // the combo's first tell, ticks after the cast (A 4 of 4)
  leaveAfter: 10, // phase-out, ticks after that tell (A t1679 -> 1689, t1732 -> 1742, t2110 -> 2120, t2189 -> 2199)
} as const;

/** Phase 2 opening (A t1603..1620): portals rise, the east side floods, he leaves, the first wave charges. */
export const PHASE2 = { portals: 1, flood: 2, out: 5, gone: 6, firstWave: 17, nextSet: 7 } as const;

/**
 * Wave sets (A, B: 6 recorded sets). Each entry: tick offset, from (N = north portals, the wave runs south; S runs
 * north; E runs west). The first set is 19 waves (B t31393, t32262, t33019, t34167); the later ones 9.
 */
export const WAVES_FIRST: readonly (readonly [number, 'N' | 'S' | 'E'])[] = [
  [0, 'N'], [2, 'S'], [5, 'E'], [6, 'N'], [10, 'S'], [12, 'N'], [16, 'E'], [18, 'N'], [18, 'S'],
  [24, 'N'], [26, 'S'], [27, 'E'], [30, 'N'], [34, 'S'], [36, 'N'], [38, 'E'], [42, 'N'], [42, 'S'], [48, 'N'], [49, 'E'], [50, 'S'],
];
export const WAVES_LATER: readonly (readonly [number, 'N' | 'S' | 'E'])[] = [
  [0, 'N'], [2, 'S'], [5, 'E'], [6, 'N'], [10, 'S'], [12, 'N'], [16, 'E'], [18, 'N'], [18, 'S'], [24, 'N'],
];
/** Blood strikes after a set, ticks after its first charge (B 58 / 59 after a first set; A, B 30 after the later ones). */
export const STRIKES_AFTER = { first: 58, later: 30 } as const;
/** Up to three sets (W); a combo dodged in full after the strikes ends them (W). */
export const WAVE_SETS = 3;
/** A wave: charged from its portals, it appears 3 ticks later and runs 3 tiles a tick over 6 steps (A t1620..1629). */
export const WAVE = { appear: 3, steps: 6, stride: 3, span: [-1, 14] as readonly [number, number], spanE: [0, 15] as readonly [number, number] } as const;
/** Front row (N wave: y; S: y; E: x) after each step, local (A). */
export const WAVE_ROWS = { N: [14, 11, 8, 5, 2, -1], S: [2, 5, 8, 11, 14, 17], E: [14, 11, 8, 5, 2, -1] } as const;
/** Portals (A t1604..1607): SW tiles, local; north row, south row, east column. */
export const PORTALS = { N: [[0, 20], [4, 20], [8, 20], [12, 20]], S: [[0, -5], [4, -5], [8, -5], [12, -5]], E: [[19, 2], [19, 6], [19, 10], [19, 14]] } as const;
/** Flooded east side during the waves (A t1605..1617: 134 pool tiles), x from..to per row y, local. */
export const FLOOD: readonly (readonly [number, number, number])[] = [
  [19, 15, 18], [18, 15, 18], [17, 15, 18], [16, 14, 18], [15, 14, 17], [14, 14, 17], [13, 13, 15], [12, 13, 15], [11, 13, 17], [10, 12, 17], [9, 12, 17],
  [8, 12, 17], [7, 12, 17], [6, 12, 17], [5, 13, 17], [4, 13, 15], [3, 13, 15], [2, 14, 17], [1, 14, 17], [0, 14, 18], [-1, 15, 18], [-2, 15, 18],
  [-3, 15, 18], [-4, 15, 18], [-5, 15, 18], [-6, 15, 18], [-7, 15, 18],
];

/**
 * Phase 3 lunges (A t2064..2183): images round the player at 3 tiles, 90 degrees apart over 3 calls, then the strike
 * from the last side at 2 tiles, 2 ticks after the first image; 5 lunges a set, 3 sets, blood strikes and a combo after
 * each. Gaps between lunges 5-11 ticks (A: 7, 5, 8, 8 and 10, 11, 10, 10; W: "inconsistent intervals").
 */
export const LUNGE = {
  perSet: 5, sets: 3, first: 13, gapMin: 5, gapMax: 11, strikesAfter: 10,
  imageDelays: [5, 13, 21] as readonly number[], // spot delays of the three images (A t2064)
  strike: 2, width: 3, length: 5, imageRange: 3, strikeRange: 2,
} as const;

/** Phase 3 hazards (A t2051..2470). Pools last 20 ticks (A: 10 of 12), one every LIGHTNING.every-ish ticks. */
export const POOL = { every: 2, lasts: 20, spawnDelay: 14 } as const;
/** Lightning: a shadow on a tile, the bolt 4 ticks later (120 cycles); about one a tick over the roof (A t2051..2119). */
export const LIGHTNING = { land: 4, perTick: 1 } as const;
/** Area hazards fall in, local (A: pools and bolts land in x -2..18, y -6..23; most on the roof). */
export const HAZARD_AREA = { x0: -1, x1: 16, y0: -1, y1: 17 } as const;
/** Overhead prayers stay off this long after a wave, pool or bolt (UNVERIFIED: W says only "disable"). */
export const PRAYER_OFF = 3;
/** Death: the death seq, then the npc is gone (UNVERIFIED: A cuts to a cutscene on the kill tick). */
export const DESPAWN_AFTER_DEATH = 4;
