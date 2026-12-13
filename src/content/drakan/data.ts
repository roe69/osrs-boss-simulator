// Lowerniel Drakan, the last fight of The Blood Moon Rises (roof of Castle Drakan in Vampyrium; docs/bosses/drakan.md).
// Sources: G = game cache (npc / seq / spotanim defs, dumped), W = OSRS wiki (Lowerniel Drakan oldid 15416151, The Blood
// Moon Rises quest guide), A = replays/community/quests/OSRS-TheBloodMoonRises-4272-rev239 (a lost attempt t16..1018 and
// a won fight t1188..2472, "A t<tick>"), B = replays/community/quests/OSRS-TheBloodMoonRises-4288-rev239 (four more
// attempts, t30890..34838), C = a third rev 239 recording of a full kill.
// Tiles below are local to the roof: x - 2496, y - 7830 (plane 3).

import type { NpcCombat, NpcSpawn, Tile } from '../../shared';

/** Map square of the roof (A: every tile of the fight is in it). */
export const REGION = 10106;
export const PLANE = 3;
export const X0 = 2496;
export const Y0 = 7830;

export const tile = (x: number, y: number): Tile => ({ x: X0 + x, y: Y0 + y, plane: PLANE });
export const local = (t: { readonly x: number; readonly y: number }): [number, number] => [t.x - X0, t.y - Y0];

/**
 * Npcs (G). The afterimage holder has no model: what players see of it is its spotanims. `dead` is his post-combat
 * form, the kill's transform (A t2472, C).
 */
export const NPC = { drakan: 16204, portal: 16206, afterimage: 16208, dead: 15935 } as const;
export const SIZE = 2; // G

/** Seqs (G names; A for use). */
export const SEQ = {
  stand: 14300, walk: 14302,
  deadStand: 14301, deadWalk: 14303, // G: npc 15935's stand and walk
  melee: 14309, // A t1211: his plain stab, lands the same tick
  magic: 14311, // A t1763: one blood bolt; also the blood strikes after each wave or lunge window (A t1674)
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
  obliterate: 14347, // A t1603: phase 2 starts
  strafe: 14239, // A t1196: the player's one-tile dodge (an exact move of 8 cycles)
  roll: 14238, // A t1302: the player's longer dodge (15 cycles in a combo, 3..25 through a wave or a lunge)
  portalSpawn: 14173, portalDespawn: 14175, portalStand: 14176,
} as const;

/** Spotanims (G names; A for use). */
export const SPOT = {
  // Arm particles calling each move of a combo: a left-arm particle calls a right jab and the other way round (A t1193).
  callLeft: 3909, callRight: 3910, callLeftSlow: 3919, callRightSlow: 3920,
  ready: 3933, glow: 3943, // A t1195: his red glow, the moment to click
  jabLeft: 3937, jabRight: 3935, spin: 3939,
  // A t1192: he turns a missed hit aside with a wing; a lunge's images show them by the way they sweep (A t2064).
  wingLeft: 3882, wingRight: 3883, wingBack: 3884,
  stab: 3892, // A t1361, delay 7
  lunge: 3893, // A t2066: on the afterimage as its lunge strikes
  phaseOut: 3929, phaseIn: 3930,
  boltImpact: 3881, // A t1677: on the player as blood bolts land
  dust: 2953, // A t1196: every struck tile of a jab, spin, stab, swipe and lunge
  poolSpawn: 3856, poolIdle: 3857, poolPop: 3859, poolDespawn: 3860, // B t31437: 3859 = a pool stepped on
  shadow: 1447, lightning: 1794, // A t2051: a shadow, then the bolt 120 cycles later on the same tile
} as const;

/** The eight particles round him that call a spin, slow (phase 1) and fast (A t1216, t1854). */
export const SPIN_CALL_SLOW = [3921, 3922, 3923, 3924, 3925, 3926, 3927, 3928] as const;
export const SPIN_CALL_FAST = [3911, 3912, 3913, 3914, 3915, 3916, 3917, 3918] as const;
/** Blood bolt spawn spots on him, any of them per bolt (A t1674, t1763); a bolt's projectile is its spot + 7 (114 of 114). */
export const BOLT_SPAWN = [3867, 3868, 3869, 3870, 3871, 3872] as const;
export const BOLT_PROJ = [3874, 3875, 3876, 3877, 3878, 3879] as const;
export const BOLT_PROJ_OFFSET = 7;

/**
 * Wave projectiles (A t1620..1634). `hit` (G: drakan_blood_wave_despawn) is a lane that met the player, `end`
 * (G: ..._despawn_fast) a lane running out.
 */
export const WAVE_PROJ = { charge: 1784, move: 3975, hit: 3976, end: 3977, spawn: 3978 } as const;

/** Area sounds (A sound_area ids at the matching ticks). */
export const SOUND = {
  callLeft: 11756, callRight: 11753, callSpin: 11754, // A t1193, t1216: one per combo call, at the call's cycle
  ready: 11757, // A t1193: at the ready glow's cycle; also phase out / in at delay 6 (A t1608)
  pool: 11652, poolB: 11657, // A t2055: delay 66 with a pool spawn; 11652 also each portal's fade-in (A t1605)
  lightningA: 11979, lightningB: 11980, // A t2051: at the bolt's land
  bolts: 11764, // A t1674, t1763: with each blood bolt, delay 11 after its spawn spot
  waveHit: 11566, // A t1669: on the lane's tile when a wave meets the player
  poolHit: 8844, // B t31437
  charge: 11654, chargeEdge: 11982, // A t1620: a wave charges (delay 0 at a portal, 60 on the edge row)
  obliterate: 4384, open1: 8777, open2: 8840, // A t1603, t1608: phase 2 opens
  image: 6619, imageTail: 7073, imageDiag: 7148, imageLast: 6635, // A t2064: a lunge's three images
  lunge: 11799, lungeTail: 11749, // A t2066: the strike (with imageLast at delay 4)
} as const;

/**
 * Stats (G: 400 / 100 / 320 / 3000 / 320 / 320; W bonuses: +100 attack, +70 strength, +300 magic, +60 ranged, ranged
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
 * Attack clocks (A, B, C). Melee: phase 2 three ticks to his next attack above 1500 hp (51 of 53), five from 1500
 * (64 of 71); the last stand 4 or 5 (21 of 22). A single blood bolt: five (17 of 22). Phases 2-3: a combo, a wide
 * stab or a swipe holds the next attack until 9 ticks after its first tell. `open`: phase 1's first tell 5 ticks
 * after he appears (7 of 7).
 */
export const ATTACK = { meleeHigh: 3, meleeLow: 5, meleeFinal: [4, 5] as readonly number[], magic: 5, afterCombo: 9, open: 5 } as const;

/**
 * Phase 1 clock (A, B, C: 7 attempts), ticks from a sequence's last move to his next attack. A sequence is a combo, or
 * a wide stab or swipe with its follow-up jab; it is clean when nothing of it landed.
 * clean: 4 (3 jabs 20 of 24, spin 3rd of 4 moves 4 of 5), 5 for 4 moves with the spin 2nd (3 of 3).
 * hit: 7 (3 jabs 29 of 32; 3 moves with a spin: 7 in 9 of 17, else 8 or 9; stab / swipe and follow-up 26 of 34),
 * 8 for 4 moves with the spin 3rd (6 of 10), 9 with the spin 2nd (13 of 14).
 * melee: 5, at a clean streak of 3-5 sequences 4 (9 of 9), 6 or more 3 (2 of 2); `streak` = those cuts. A clean
 * combo taking the streak to 3+ comes a tick sooner too (4 of 6; UNVERIFIED beyond that, 5 samples).
 */
export const P1_CLOCK = {
  clean: 4, cleanSpin2: 5, hit: 7, hitSpin3: 8, hitSpin2: 9, melee: 5, streak: [3, 6] as readonly number[],
} as const;

/**
 * One attack list per hp band, the same in every attempt; only the hands and stab or swipe vary. M = melee, Mg = blood
 * bolt, C2 = fast two-jab combo (one tell), C3 = three jabs over two tells (the first two alternate hands), C3f = three
 * jabs on one tell, C3S = two jabs round a spin 2nd or 3rd, C4 = four moves with a spin 2nd (C4a) or 3rd (C4b), hands
 * alternating, S = wide stab or swipe, ST / SW = a stab / a swipe, X = swipe or stab 5 : 3; a stab or swipe brings its
 * follow-up jabs. Each inner list is a unit; the band is read when one ends, moves only down, and a new band starts at
 * its first entry. `then` = the list that follows when one runs out (else it repeats).
 * Phase 1 (A, B, C: 7 attempts), read at every pick: open then band1 from 2700 hp up (A2, B1, B3, B4, C exactly; A1
 * and B2, untouched at 3000 on the second pick, swung a melee there: UNVERIFIED), band2 below 2700, band3 below 2400
 * (7 of 7 each).
 * high: above 1500 (UNVERIFIED which units: every C2 follows two melees, 12 of 12; bolt placement varies).
 * midFirst: from the first attack below 1500 (5 of 5), then mid until below 1200 (A, B 3 of 5 exactly).
 * low: below 1200 (every attempt). final: the last stand after phase 3's blink (A, C identical; looped UNVERIFIED).
 */
export type RotEntry = 'M' | 'Mg' | 'C2' | 'C3' | 'C3f' | 'C3S' | 'C4' | 'C4a' | 'C4b' | 'S' | 'ST' | 'SW' | 'X';
export type RotKey = 'open' | 'band1' | 'band2' | 'band3' | 'high' | 'midFirst' | 'mid' | 'low' | 'final';
const each = (l: readonly RotEntry[]): readonly (readonly RotEntry[])[] => l.map((e) => [e]);
export const ROTATION: Readonly<Record<RotKey, readonly (readonly RotEntry[])[]>> = {
  open: each(['C3', 'C3', 'M', 'C3S', 'M', 'M']),
  band1: each(['C3', 'C3', 'C3', 'M', 'C3S', 'M', 'M']),
  band2: each(['C3S', 'M', 'C4', 'M', 'M', 'C4', 'M', 'ST', 'M', 'C4']),
  band3: each(['SW', 'M', 'ST', 'M', 'SW', 'M', 'X', 'C2', 'M']),
  high: [['M', 'M', 'M', 'Mg'], ['M', 'M', 'C2']],
  midFirst: [['M', 'C4a'], ['M', 'C4b'], ['M', 'M', 'C2', 'C3', 'C2']],
  mid: [['M', 'C4a'], ['M', 'C4b'], ['M', 'M', 'C4a']],
  low: [['M', 'S'], ['M', 'S'], ['C3', 'C4'], ['M', 'M', 'C4']],
  final: [['C3', 'M', 'C4', 'C4', 'C4', 'M', 'M', 'C4', 'M', 'C3', 'M', 'M', 'C3', 'C2', 'M', 'C2', 'C3f', 'M', 'C3', 'M', 'M', 'C4', 'C4', 'M', 'C3', 'C2', 'C2', 'C3f']],
};
export const ROTATION_THEN: Partial<Record<RotKey, RotKey>> = { open: 'band1', midFirst: 'mid' };
/** Rank of each list: a band change only ever moves to a higher one. */
export const ROTATION_RANK: Readonly<Record<RotKey, number>> = { open: 0, band1: 0, band2: 1, band3: 2, high: 3, midFirst: 4, mid: 4, low: 5, final: 6 };
/**
 * Band edges. Phase 1 (A, B, C 7 of 7): band2 below 2700 (B t31104 at 2700 still band1), band3 below 2400 (B t32877 at
 * 2400 still band2). Phase 2 (A, B, C: first attack below 1500 / 1200 starts mid / low; W says 1250).
 */
export const BAND = { two: 2700, three: 2400, mid: 1500, low: 1200 } as const;
/** X in band3: a swipe 5 times in 8 (A2 twice, B2, B4, C), else a stab (A1, B1, B3). */
export const X_SWIPE = [5, 8] as const;

/**
 * Combo tempo (A): tell ticks before ready and the cycles each call is sent at. slow = phase 1's opening and every
 * combo after blood strikes (t1193: calls at 0 / 20 / 40), mid = two tells (t1247: 15 / 30 / 45; a fourth move adds
 * 0), fast = one tell tick, ready glow sent with the calls at 30 (t1501: 0 / 15; three moves 0 / 7 / 15, A t2385),
 * follow = the jabs after a wide stab or swipe: one tell tick, calls 0 (one jab, A t1362) or 0 / 10 with the tell at
 * 10 (two jabs, A t1979). Phase 1 (A, B, C): three jabs and 3-move spin combos are slow (three jabs 44 of 56, the
 * rest mid after another combo with no rule found; spins 33 of 33), 4-move combos mid (0 / 15 / 30 / 45, 33 of 33).
 */
export const TEMPO = {
  slow: { tellTicks: 2, calls: [0, 20, 40] as readonly number[], tellDelay: [20, 10] as readonly number[] },
  mid: { tellTicks: 2, calls: [15, 30, 45] as readonly number[], tellDelay: [15, 15] as readonly number[] },
  fast: { tellTicks: 1, calls: [0, 15] as readonly number[], tellDelay: [15] as readonly number[] },
  fast3: { tellTicks: 1, calls: [0, 7, 15] as readonly number[], tellDelay: [15] as readonly number[] },
  follow: { tellTicks: 1, calls: [0, 10] as readonly number[], tellDelay: [0, 10] as readonly number[] },
} as const;
export type Tempo = keyof typeof TEMPO;
/** Spin call sound: 3 cycles before the call with the fast particles (A: 12 of 27), at it with the slow ones. */
export const SPIN_SOUND_EARLY = 3;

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
/** The follow-up's tell, ticks after the stab (phase 1: 1, A t1362; phases 2-3: 2, 10 of 10) or the swipe (1, 8 of 8). */
export const FOLLOW_AFTER = { stab: [1, 2], swipe: 1 } as const;
/** Dust delays, cycles (A): jab, swipe and the stab's front 10, the stab's back 17, a spin's ring 15. */
export const DUST_DELAY = { strike: 10, back: 17, spin: 15 } as const;
/** His model fades to 122 over 3 cycles and back the next tick: on a missed player hit at 15 (224 of 224), on the stab at 7 (28 of 28). */
export const FADE = { to: 122, cycles: 3, miss: 15, stab: 7 } as const;

/** Damage (A, B, C hitsplats on the player; prayer read from the recorded protect varbits). */
export const HIT = {
  // 293 under Protect from Melee: 0 x123, 2 x76, 3 x94, never 1 (a miss 0, a hit 2-3); unprayed 29, 29, 0 (range UNVERIFIED)
  melee: { max: 29, prayedMin: 2, prayedMax: 3 },
  jab: { min: 8, max: 25, prayedMax: 20 }, // 246 under Protect from Melee, max 20; 29 under Protect from Magic, max 25
  spin: { min: 10, max: 17 }, // 3 hits, 12 / 12 / 17 (UNVERIFIED range)
  stab: { min: 15, max: 24 }, // 12 hits, 16-24
  swipe: { min: 15, max: 24 }, // 27 hits, 20-24 the top
  lunge: { min: 24, max: 32 }, // 22 hits, 24-32, any prayer
  magic: { max: 19 }, // 7 unprayed 16-19; 11 under Protect from Magic all 0
  bolt: { max: 20 }, // blood strikes: six bolts, 0-20 each unprayed (B t31457, t32326), 0 under Protect from Magic (14 of 14)
  wave: { min: 14, max: 17 }, // 27 hits, 14-17
  pool: { min: 16, max: 29 }, // 6 hits, 16-29, one per pool
  lightning: { min: 4, max: 5 }, // UNVERIFIED range: 2 hits (A t2369, t2402)
} as const;

/**
 * His melee, jabs, spins, stabs, swipes and single blood bolts heal him by half (A: hit6 splats, 13 -> 6, 15 -> 7,
 * 3 -> 1, 2 -> 1; B t34361 16 -> 8). The blood strike volley does not (B t31457, t32326, A t1011).
 */
export const HEAL_SHARE = 0.5;

/** The player's hits on him are capped at 24-28 (A, B, C phase 1, 435 hits: 24-28 each 28-49 times, none above 28; W says 26-28). */
export const PLAYER_CAP = { min: 24, max: 28 } as const;

/**
 * Dodges (A, B, C: 466 combo dodges, 162 wave rolls, 17 lunge rolls), all exact moves on the tick the click is
 * processed, never buffered (a click a tick late, 11-13% of each kind, is the same lateness as plain walks).
 * combo: on a jab tick only, a click on the other lane's tile 2 or 3 rows out (after his step), 1 tile away = strafe
 * (0..8 cycles), 2 = roll (0..15), landing on it (466 of 466); any other click walks.
 * wave: a click whose main axis is a head-on wave's (toward it or away), front 1-5 tiles away at the tick start, in
 * that wave's lanes (156 of 167 such clicks rolled; 6+ tiles, no such wave or equal x and y offsets: a run, 81 of 83),
 * rolls 3 tiles on that axis, 3..25 cycles (162 of 162).
 * lunge: on the strike tick, a click 2+ tiles sideways of the lunge and more sideways than along it rolls onto it,
 * 3..25 cycles (17 of 17; reach 6 the most recorded, the "more than along" part from 3 refusals: UNVERIFIED).
 */
export const DODGE = {
  safe: [2, 3] as readonly number[], strafe: 8, roll: 15,
  wave: { near: [1, 5] as readonly number[], tiles: 3, delay: 3, end: 25 },
  lunge: { side: 2, reach: 6, delay: 3, end: 25 },
} as const;
/**
 * Punish after the combo after blood strikes is dodged in full: the player's next hit deals this, then he leaves the
 * next tick (A t630, t2254; C 3 times: 80 each, out at the hit + 1). 155 (W) after phase 2's first window: UNVERIFIED
 * (no recorded clean first-window combo).
 */
export const PUNISH = { first: 155, later: 80 } as const;

/** Blood strikes (A t1673..1689): back on the roof, the cast a tick later, 6 bolts landing 4 ticks on, a combo, out. */
export const STRIKE = {
  boltDelays: [0, 3, 9, 12, 15, 18] as readonly number[], // spawn spots on him (A t1674)
  boltStart: 47, // cycles after its spawn spot's (A: 114 of 114)
  boltEnd: 118, // the i-th bolt lands at 118 + i cycles (A t1674)
  land: 4, // ticks after the cast (A t1674 -> 1678, t2105 -> 2109)
  sacrifice: { hits: 4, min: 18, max: 22, firstMin: 36, firstMax: 40 }, // later strikes 18-22 each; the fight's first 36-40 (B t33077)
  comboAfter: 5, // the combo's first tell, ticks after the cast (A 4 of 4)
  leaveAfter: 10, // phase-out, ticks after that tell when no punish landed (A 12 of 12)
  firstHand: 85, // percent: the combo is L R L (17 of 20), else R L R; never a spin
  chase: [1, 1, 2, 2, 2] as readonly number[], // steps a tick from the cast on (A t1674..1676: walk, walk, run)
} as const;
/** Single blood bolt (A t1763): start 47, lands at 90 cycles (+3 ticks). */
export const BOLT = { start: 47, end: 90, land: 3 } as const;
/** Bolt flight shape (A: heights 0 -> 40, angle 127). */
export const BOLT_FLIGHT = { startHeight: 0, endHeight: 40, slope: 127 } as const;

/**
 * Leaving windows (A, B, C). At the phase-out after blood strikes, phase 2 runs another wave window while his hp is
 * 1800 or more and blinks below it (12 of 12, between 1799 and 1811); phase 3 another lunge window at 600 or more,
 * else the blink (5 of 5, between 528 and 612). The wiki's "up to three" is not the rule.
 */
export const WINDOW_HP = { p2: 1800, p3: 600 } as const;
/** The closing blink: out T, gone T + 1, back at (16,9) T + 3 (7 of 7); first attack 6..9 after (phase 3: a combo at 6). */
export const BLINK = { back: 3, firstP2: [6, 9] as readonly number[], firstP3: 6 } as const;
export const BLINK_TILE = tile(16, 9);

/**
 * Phase 2 opening (A t1603..1620): portals rise over three ticks, the east side floods from +2 to +14, he leaves at +5,
 * the first wave charges at +17.
 */
export const PHASE2 = { out: 5, flood: [2, 14] as readonly number[], floodSkip: 6 } as const;
/** Portals added per tick from +1: 5 or 7, then 2-4, then the rest (A, B, C); each fades in a tick later at 0..29 cycles. */
export const PORTAL_BATCH = { first: [5, 7] as readonly number[] } as const;

/**
 * Wave windows, OUT to IN: 65..74 ticks for the first, 36..39 for later ones (A, B, C 14 windows). Charges follow one
 * script from OUT + 12 (first) or OUT + 8 (later) and stop 5 ticks before he comes back. Each entry: tick offset, from
 * (N = north portals, the wave runs south; S runs north; E runs west); nothing past 54 is recorded.
 */
export const WAVE_WINDOW = { first: [65, 74] as readonly number[], later: [36, 39] as readonly number[], firstCharge: 12, laterCharge: 8, stopBefore: 5 } as const;
export const WAVES: readonly (readonly [number, 'N' | 'S' | 'E'])[] = [
  [0, 'N'], [2, 'S'], [5, 'E'], [6, 'N'], [10, 'S'], [12, 'N'], [16, 'E'], [18, 'N'], [18, 'S'],
  [24, 'N'], [26, 'S'], [27, 'E'], [30, 'N'], [34, 'S'], [36, 'N'], [38, 'E'], [42, 'N'], [42, 'S'], [48, 'N'], [49, 'E'], [50, 'S'], [54, 'N'],
];
/** A wave: charged from its portals, it appears 3 ticks later and runs 3 tiles a tick over 6 steps (A t1620..1629). */
export const WAVE = { appear: 3, steps: 6, stride: 3, span: [-1, 14] as readonly [number, number], spanE: [0, 15] as readonly [number, number] } as const;
/** Front row (N wave: y; S: y; E: x) after each step, local (A). */
export const WAVE_ROWS = { N: [14, 11, 8, 5, 2, -1], S: [2, 5, 8, 11, 14, 17], E: [14, 11, 8, 5, 2, -1] } as const;
/** Lanes that run out a step early, one tile on (A t1628, t1630, t1666: every wave). */
export const WAVE_SHORT: Readonly<Record<'N' | 'S' | 'E', readonly number[]>> = { N: [3, 4, 12, 13], S: [1, 2, 3, 4, 12, 13], E: [3, 4, 12, 13] };
/** Flights (A): charge 1784 0..90 heights 155 -> 0; steps 0..30; lane ends 0..10; returns 1784 to the far portals 10..50, 50 -> 155. */
export const WAVE_FLIGHT = { slope: 127, end: 10, hit: 29, back: { start: 10, end: 50, from: 50, to: 155, slope: 100 } } as const;
/** Portals (A t1604..1607): SW tiles, local; north row, south row, east column. */
export const PORTALS = { N: [[0, 20], [4, 20], [8, 20], [12, 20]], S: [[0, -5], [4, -5], [8, -5], [12, -5]], E: [[19, 2], [19, 6], [19, 10], [19, 14]] } as const;
/** Flooded east side during the waves (A, B, C: the same 134 tiles each time), x from..to per row y, local. */
export const FLOOD: readonly (readonly [number, number, number])[] = [
  [23, 15, 18], [22, 15, 18], [21, 15, 18], [20, 15, 18],
  [19, 15, 18], [18, 15, 18], [17, 15, 18], [16, 14, 18], [15, 14, 17], [14, 14, 17], [13, 13, 15], [12, 13, 15], [11, 13, 17], [10, 12, 17], [9, 12, 17],
  [8, 12, 17], [7, 12, 17], [6, 12, 17], [5, 13, 17], [4, 13, 15], [3, 13, 15], [2, 14, 17], [1, 14, 17], [0, 14, 18], [-1, 15, 18], [-2, 15, 18],
  [-3, 15, 18], [-4, 15, 18], [-5, 15, 18], [-6, 15, 18], [-7, 15, 18],
];

/**
 * Phase 3 lunges (A, B, C: 40 lunges in 8 windows). A window (OUT to IN) is 42..67 ticks; the first lunge 12..14
 * after OUT, then one every 4..13 ticks, none in the last 7. Images round the player's tile at the end of the image
 * tick: 3 tiles out on a cardinal, the diagonal at (2,2), 3 out on the next cardinal; the striker 2 tiles out on the
 * last side of the player's tile a tick later, striking a 3 x 5 strip toward it a tick after that.
 */
export const LUNGE = {
  window: [42, 67] as readonly number[], first: [12, 14] as readonly number[], gap: [4, 13] as readonly number[], lastBeforeIn: 7,
  imageDelays: [5, 13, 21] as readonly number[], dustAfter: 5, // spot delays of the three images, their dust 5 later (A t2064)
  imageRange: 3, diagRange: 2, strikeRange: 2, width: 3, length: 5, move: 10, // the striker's exact move, cycles
  flank: { delay: 21, cycles: 9 }, // the two arm-particle holders beside image 3 step one tile out (A t2064)
} as const;

/**
 * Phase 3 hazards (A, B, C: 916 ticks). Pools: 0 / 1 / 2 spawned a tick (481 / 371 / 64), 1 in 6 within 1..4 tiles of
 * the player (never under them) lasting 6..10 ticks, the rest anywhere lasting 19..23; spawn spot at 14 cycles, the idle
 * from 2 ticks on. Lightning: 0 / 1 / 2 shadows a tick (275 / 581 / 60), about 1 in 6 within 2 tiles of the player,
 * the bolt 120 cycles after its shadow.
 */
export const POOL = { perTick: [481, 371, 64] as readonly number[], near: 4, nearLife: [6, 10] as readonly number[], life: [19, 23] as readonly number[], spawnDelay: 14, idleAfter: 2 } as const;
export const LIGHTNING = { perTick: [275, 581, 60] as readonly number[], near: 2, land: 4 } as const;
/**
 * Area hazards fall in, local (A, B, C: pools x -1..18, y -6..22; bolts x -1..18, y -7..23; 9 in 10 within y -1..17,
 * which the sim keeps to).
 */
export const HAZARD_AREA = { x0: -1, x1: 18, y0: -1, y1: 17 } as const;
/** Death (A t2471..2474, C t1137..1140): the post-combat form a tick after the kill, the cutscene 3 ticks after it. */
export const DEATH = { transform: 1, end: 3 } as const;
/**
 * The game's fade overlay (A t14..21, t1186..1193, B t30885..30895): black from 2 ticks before his spawn tick T, fading in over 50 client cycles on T+2;
 * to black over 50 cycles on the kill-transform tick (A t2472).
 */
export const FADE_OVERLAY = { inTick: 2, cycles: 50 } as const;
