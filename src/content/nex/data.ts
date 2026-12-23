// Nex, the Ancient Prison under the God Wars Dungeon (docs/bosses/nex.md). Every id, tile, stat and timing with its
// source: R6 = replays/community/bosses/gwd/OSRS-Nex-806-rev234-GridMaster.bin (12 solo kills), R7 / R8 = the -807 /
// -808 recordings (15 + 11 kills, some with a second player), C = the cache (OpenRS2 DEFAULT_CACHE_ID npc / seq /
// spotanim / loc defs, map square 45,81 collision), W = the OSRS wiki (Nex oldid 15395228, Nex/Strategies 15429987,
// Fumus 15365819, Umbra 15365825, Cruor 15365818, Glacies 15365820, Blood Reaver 15423769). Ticks "+n" count from
// the say or seq that starts the action. UNVERIFIED = neither a recording nor the wiki gives the number.

import type { NpcCombat, NpcSpawn, OverheadIcon, Tile } from '../../shared';

/** The chamber, map square 45,81 (C); plane 0. */
export const REGION = 11601;
export const PLANE = 0;
const t = (x: number, y: number): Tile => ({ x, y, plane: PLANE });

/**
 * The floor (C collision): a ring round four pits with a 3-wide cross of bridges, x 2913..2938, y 5190..5216. The
 * bridges are x 2924..2926 and y 5202..5204; the barrier the player walks in through is at (2909, 5202).
 */
export const ROOM = { x0: 2911, x1: 2938, y0: 5190, y1: 5216 } as const;

export const NPC = {
  nex: 11278, spawning: 11279, soulSplit: 11280, deflect: 11281, dying: 11282,
  fumus: 11283, umbra: 11284, cruor: 11285, glacies: 11286, reaver: 11294,
} as const;

/** Headicon each form's npc def carries (C op 102, all in headicons_prayer 440: frames 11, 15, 10). */
export const FORM_ICON: { readonly [id: number]: OverheadIcon } = {
  [NPC.soulSplit]: 'soul_split', [NPC.deflect]: 'deflect_melee', [NPC.dying]: 'wrath',
};

/** Nex seqs (C, all of the stand seq's framemap 1980; R ids on each action). */
export const SEQ = {
  stand: 9177, walk: 9175, dash: 9178, turmoil: 9179, melee: 9180, blast: 9182, siphon: 9183, death: 9184,
  smash: 9186, spin: 9187, castAlt: 9188, cast: 9189,
  /** Mages: human stand / walk 808 / 819 (C), cast 1979 and death 836 (R). */
  mageCast: 1979, mageDeath: 836, mageStand: 808, mageWalk: 819,
  /** Blood reaver (C stand 9195 / walk 9193; R attack 9194, death 9192). */
  reaverStand: 9195, reaverWalk: 9193, reaverAttack: 9194, reaverDeath: 9192,
  /** The player's levitate while dragged (R7 t5640). */
  dragged: 7208,
} as const;

export const SPOT = {
  smoke: 1997, smokeImpact: 1998, shadow: 1999, blood: 2000, bloodImpact: 2001, siphonProj: 2002, sacrificeImpact: 2003,
  ice: 2004, iceImpact: 2005, prisonProj: 2006, zaros: 2007, zarosImpact: 2008, soulSplit: 2009, leech: 2010,
  wrathProj: 2012, wrathCloud: 2013, wrathSmall: 2014, siphon: 2015, turmoil: 2016, summon: 2017,
  /** On the player with each cough of the virus (R spotanim 1103, height 160). */
  cough: 1103,
  /** Mage spells (R): smoke barrage 390 / 391, ice barrage 368 / 369, shadow 383 and blood 377 (impacts only). */
  smokeBarrage: 390, smokeBarrageImpact: 391, iceBarrage: 368, iceBarrageImpact: 369, shadowBarrageImpact: 383,
  bloodBarrageImpact: 377, mageTeleport: 409, reaverRush: 372, reaverRushImpact: 373,
} as const;

/** Runtime locs (R loc_add_change_v2, shape 10; C names and collision). */
export const LOC = { shadow: 42942, contain: 42943, prison: 42944, barrier: 42937 } as const;
/** The entrance's Ancient Barrier: the form its multiloc 42967 shows at varbit 13184 = 0 [C]. */
export const BARRIER = { id: LOC.barrier, tile: { x: 2909, y: 5202, plane: 0 }, rotation: 3 } as const;
export const LOC_SHAPE = 10;

/** Area sounds [id, range] (R sound_area on the same tick as each action). */
export const SOUND = {
  atLast: [5303, 15], introCast: [5275, 15], introCastAlt: [5211, 15], mageSpawn: [198, 13], leech: [5286, 13],
  smoke: [5256, 15], shadow: [5200, 15], blood: [5302, 15], ice: [171, 15], zaros: [5285, 15],
  choke: [5211, 15], dash: [2549, 7], smashBurst: [5220, 4], darkness: [5240, 15], sacrifice: [5223, 15],
  sacrificeHit: [5182, 15], siphon: [4497, 8], icicles: [5199, 12], prison: [5244, 15],
  wrath1: [5236, 15], wrath2: [5241, 15], fumus: [183, 12], umbra: [178, 12], cruor: [106, 12], glacies: [171, 12],
  /** R: 5206 on a reaver's tile as it dies, 5237 (delay 30) as a siphon consumes it, 5281 on her centre with every heal splat, 5214 with each Zaros form change. */
  reaverDeath: [5206, 10], consume: [5237, 8], heal: [5281, 9], curse: [5214, 15],
  /** The player's own sound with each cough (R synth 5213); range 0 = played to the player only. */
  cough: [5213, 0],
  /** The player's own sound when dragged (R7 t5640 synth 3537). */
  drag: [3537, 0],
} as const;
/** Delays in cycles of the sounds sent with one (R): the leech 30, the wrath's two 60 and 90, the consume 30. */
export const SOUND_DELAY = { leech: 30, wrath1: 60, wrath2: 90, consume: 30 } as const;

// ---- stats ----

/** Nex (C levels att 315, def 260, str 200, hp 3400, rng 350, mag 230 = W; W bonuses). */
export const NEX_HP = 3400;
export const NEX_COMBAT: NpcCombat = {
  hitpoints: NEX_HP, attack: 315, strength: 200, defence: 260, ranged: 350, magic: 230,
  // W "Aggressive stats": +200 melee, +100 magic, +150 ranged attack.
  attackBonus: 200, attackBonuses: { melee: 200, ranged: 150, magic: 100 },
  defenceBonus: { stab: 40, slash: 140, crush: 35, magic: 300, ranged: 190 },
  rangedDefence: { light: 190, standard: 190, heavy: 150 },
  attackSpeed: 4,
};

/** The four mages: hp 500, def 200, mag 200 (C = W), +25 magic damage, speed 5 (W); their melee / ranged defence differ (W). */
const mage = (stab: number, slash: number, crush: number, ranged: number): NpcCombat => ({
  hitpoints: 500, attack: 1, strength: 1, defence: 200, ranged: 1, magic: 200,
  attackBonus: 0, attackBonuses: { melee: 0, ranged: 0, magic: 0 },
  defenceBonus: { stab, slash, crush, magic: 150, ranged }, attackSpeed: 5,
});
export const MAGE_COMBAT = {
  fumus: mage(25, 100, 100, 50), umbra: mage(100, 100, 100, 25), cruor: mage(100, 25, 100, 50), glacies: mage(100, 100, 25, 50),
} as const;

/** Nex's blood reaver 11294: hp 150, def 100, mag 190, level 161 (C); W defences, speed 5, max 20. */
export const REAVER_COMBAT: NpcCombat = {
  hitpoints: 150, attack: 1, strength: 1, defence: 100, ranged: 1, magic: 190,
  attackBonus: 0, attackBonuses: { melee: 0, ranged: 0, magic: 0 },
  defenceBonus: { stab: 20, slash: 80, crush: 120, magic: 300, ranged: 55 }, attackSpeed: 5,
};

/**
 * Max hits (W infobox): magic 33, ranged 60, melee 27, Smoke Dash 50, Shadow Smash 50, Containment 60, Ice Prison 75;
 * Blood Sacrifice 50 (W Strategies; the infobox says 80); wrath 50 (W). Mages 29, the reaver 20 (W).
 */
export const MAX_HIT = {
  magic: 33, ranged: 60, melee: 27, dash: 50, smash: 50, sacrifice: 50, contain: 60, prison: 75, wrath: 50, mage: 29, reaver: 20,
} as const;
/**
 * Through the matching protection prayer (W Strategies): melee keeps 20% (34% in the Zaros phase), magic 50% (34% in
 * the blood phase), the shadow phase's ranged 50%, Ice Prison and Containment 50% under Protect from Missiles.
 */
export const PRAYED_KEEP = { melee: 0.2, meleeZaros: 0.34, magic: 0.5, magicBlood: 0.34, ranged: 0.5, ice: 0.5 } as const;

// ---- phases ----

export type Phase = 'smoke' | 'shadow' | 'blood' | 'ice' | 'zaros';
export const PHASES: readonly Phase[] = ['smoke', 'shadow', 'blood', 'ice', 'zaros'];
export type MageId = 'fumus' | 'umbra' | 'cruor' | 'glacies';
export const MAGES: readonly MageId[] = ['fumus', 'umbra', 'cruor', 'glacies'];
export const MAGE_NAMES: { readonly [M in MageId]: string } = { fumus: 'Fumus', umbra: 'Umbra', cruor: 'Cruor', glacies: 'Glacies' };

/**
 * Nex's hp at which each phase's mage becomes attackable (W: 80 / 60 / 40 / 20%); R6 headbars cross 96 / 72 / 48 / 24
 * of 120 on the "<mage>, don't fail me!" tick.
 */
export const THRESHOLD = [2720, 2040, 1360, 680] as const;
/**
 * Below the threshold Nex takes this much more and is then immune until the mage dies (W Nex changes: "up to 170
 * extra damage"; R6-R8 "Nex is immune" messages at headbar 90 / 66-69 / 42-45 / 18-21 of 120).
 */
export const IMMUNE_MARGIN = 170;
/** NOW, THE POWER OF ZAROS! heals her 500 (R6 hitsplat 500 on that tick, headbar 22 -> 40; W). */
export const ZAROS_HEAL = 500;

export const SAY = {
  atLast: 'AT LAST!', fill: { smoke: 'Fill my soul with smoke!', shadow: 'Darken my shadow!', blood: 'Flood my lungs with blood!', ice: 'Infuse me with the power of ice!', zaros: 'NOW, THE POWER OF ZAROS!' },
  choke: 'Let the virus flow through you!', dash: 'There is...', dash2: 'NO ESCAPE!', smash: 'Fear the shadow!', darkness: 'Embrace darkness!',
  sacrifice: 'I demand a blood sacrifice!', siphon: 'A siphon will solve this!', contain: 'Contain this!', prison: 'Die now, in a prison of ice!',
  wrath: 'Taste my wrath!',
  /** The infected player's forced chat with each cough (R7 t5579, t5582, t5585). */
  cough: '*Cough*',
} as const;
export const failSay = (m: MageId): string => `${MAGE_NAMES[m]}, don't fail me!`;

export const MSG = {
  smokeOn: '<col=a53fff>You become surrounded by smoke clouds!</col>', smokeOff: '<col=229628>The smoke clouds around you dissipate.</col>',
  darkStart: '<col=ff289d>Darkness begins to surround Nex.</col>', recede: '<col=229628>The darkness recedes.</col>',
  consumes: "<col=a53fff>Nex's shadow consumes you!</col>",
  engulf: '<col=ff289d>The darkness starts to engulf you!</col>', marked: '<col=ff3045>Nex has marked you for a blood sacrifice! RUN!</col>',
  escaped: "<col=229628>You managed to escape from Nex's blood sacrifice.</col>", failed: "<col=ff3045>You failed to escape from Nex's blood sacrifice!</col>",
  prison: "<col=ff289d>You've been trapped in an ice prison!</col>", noProtect: "You've been injured and can't use protection prayers!",
  shatter: '<col=ff289d>The ice prison shatters and pierces your flesh!</col>', spiked: "<col=a53fff>Nex's icicles spike you to the spot!</col>",
  frozenStuck: "<col=ff289d>You're frozen and unable to free yourself!</col>", drag: '<col=ff3045>Nex draws you in...</col>',
  nexImmune: 'Nex is immune to your attacks!', mageImmune: (m: MageId) => `${MAGE_NAMES[m]} is currently immune to your attacks.`,
} as const;

// ---- timing ----

/**
 * The intro (R6 12 of 12, R7 / R8 the same): AT LAST! +0 (seq 9182); Fumus! +5, Umbra! +9, Cruor! +13, Glacies! +17 (each
 * mage appears that tick, Nex casts 9189 / 9188 alternately facing it); Fill my soul with smoke! +21, when she becomes
 * attackable; her first action (Choke) +25.
 */
export const INTRO = { mages: [5, 9, 13, 17], fill: 21, first: 25 } as const;
/**
 * After the fill say she is attackable but answers "Nex is immune to your attacks!" to attacks made on +1..+3 (R6-R8
 * 43 messages, all at +1..+3); her first damage splat is +6, from an attack on +4.
 */
export const INTRO_IMMUNE = 3;
/** Nex's facing on each mage's call (R: 768, 1280, 1792, 256) and at spawn (R: west, 512). */
export const INTRO_FACE = [768, 1280, 1792, 256] as const;
export const SPAWN_FACE = 512;

/** One action every 4 ticks (W; R6 gaps 4 between casts and melee swings). */
export const ATTACK_SPEED = 4;
/**
 * In melee range she swings at most three times in a row, then casts (R6-R8 melee runs between other actions: 87 of 1,
 * 60 of 2, 76 of 3, 2 longer; after a run of 3 a cast 55 times, a special 21). W: a stall of 6 ticks or more after the
 * third swing skips the cast ("mage skip"). UNVERIFIED against the older solo Leagues kills (R9, see the doc), where
 * runs of 4..12 swings 4 ticks apart occur.
 */
export const MELEE_RUN = { max: 3, stall: 6 } as const;
/** A special is every sixth action: special, five attacks, special (R6 every phase of 12 kills, e.g. 25 CHOKE, 29..45, 49 DASH). */
export const ATTACKS_PER_SPECIAL = 5;
/** First action of each phase after its say: +4 (R6-R8: 4 in 113 of 148 phase starts, 5-10 in most of the rest). */
export const PHASE_FIRST = 4;
/** Next phase's say the tick after the mage's death seq (R6 12 of 12 per mage); the mage is removed 2 ticks after it dies. */
export const NEXT_PHASE_DELAY = 1;
export const MAGE_DESPAWN = 2;
/** The mage's first cast after "don't fail me" (R6 kill 1: fail +50, casts +53, 58, 63 ...). */
export const MAGE_FIRST = 3;

/**
 * Ticks from a special to Nex's next action (R6 medians): Choke 4 (a cast seq with no projectile), Smoke Dash 12, Shadow
 * Smash 8, Embrace Darkness 4, Blood Sacrifice 7, Blood Siphon 10, Containment 7, Ice Prison 8.
 */
export const SPECIAL_RECOVER = { choke: 4, dash: 12, smash: 8, darkness: 4, sacrifice: 7, siphon: 10, contain: 7, prison: 8 } as const;
export type Special = keyof typeof SPECIAL_RECOVER;
/** Each phase's two specials alternate (R6); smoke always opens with Choke, the others with either (R6). */
export const PHASE_SPECIALS: { readonly [P in Exclude<Phase, 'zaros'>]: readonly [Special, Special] } = {
  smoke: ['choke', 'dash'], shadow: ['smash', 'darkness'], blood: ['sacrifice', 'siphon'], ice: ['prison', 'contain'],
};

/**
 * Nex's attack projectiles (R, 1297 at the player): launch cycle 46, slope 5, progress 84; end cycle = 36 + 10 per tile of
 * Chebyshev distance from her centre tile, at least 60 (d 2 -> 60, d 3 -> 66 ... d 11 -> 146). Heights per phase.
 */
export const NEX_FLIGHT = { start: 46, slope: 5, progress: 84, base: 36, perTile: 10, min: 60 } as const;
export const NEX_HEIGHTS = {
  smoke: [100, 96], shadow: [140, 130], blood: [50, 40], ice: [60, 50], zaros: [100, 96], prison: [30, 20], siphon: [50, 40],
} as const;
export const nexFlightEnd = (d: number): number => Math.max(NEX_FLIGHT.min, NEX_FLIGHT.base + NEX_FLIGHT.perTile * d);
/** Ticks from a cast to its hit for a flight ending on `end` (R: 60 / 66 -> 2, 76..96 -> 3, 106..126 -> 4, 136 / 146 -> 5). */
export const hitTicks = (end: number): number => Math.floor((end + 14) / 30);
/** The Zaros phase's magic lands one tick later than the others (R: 60 -> 3, 76 -> 4, 136 -> 6). */
export const ZAROS_EXTRA = 1;

/** Mage barrages (R): launch 51, heights 172 -> 124 (ice 172 -> 0), slope 16, progress 64, end = 46 + 10 per tile, at least 60. */
export const MAGE_FLIGHT = { start: 51, slope: 16, progress: 64, base: 46, perTile: 10, min: 60, startHeight: 172, endHeight: 124 } as const;
export const mageFlightEnd = (d: number): number => Math.max(MAGE_FLIGHT.min, MAGE_FLIGHT.base + MAGE_FLIGHT.perTile * d);
/** Umbra and Cruor send no projectile: the impact spotanim (delay 60) and the hit 2 ticks after the cast (R6). */
export const MAGE_NO_PROJ_TICKS = 2;
/** The reaver's rush (R 142): launch 42, heights 0 -> 10, slope 4, progress 64, end = 42 + 10 per tile, at least 60. */
export const REAVER_FLIGHT = { start: 42, slope: 4, progress: 64, base: 42, perTile: 10, min: 60, startHeight: 0, endHeight: 10 } as const;
/** The mage leech to Nex at each phase start (R): from the mage, cycles 30 -> 120, heights 140 -> 190, slope 3. */
export const LEECH = { start: 30, end: 120, startHeight: 140, endHeight: 190, slope: 3 } as const;

// ---- specials ----

/**
 * Choke: 10 ticks of smoke (R6 +1 "surrounded" .. +11 "dissipate"), a cough every 3 ticks (R6 *Cough* +2, +5, +8), each
 * with "*Cough*" over the player, spotanim 1103 and sound 5213 on the player and 4 Prayer and 4 Ranged off (R7 t123,
 * t525, t901, t1260: prayer and ranged levels drop 4 on every cough).
 */
export const CHOKE = { on: 1, ticks: 10, coughEvery: 3, drain: 4 } as const;

/**
 * Poison: her smoke magic poisons for 8 (W infobox "Poisonous Yes (8)"; R7 t144, t3897 "You have been poisoned!" with
 * the poison varp 0 -> 40 = severity 5 x 8 on a landed smoke hit), Fumus' smoke barrage for 4 (W Fumus infobox).
 */
export const POISON = { nex: 8, fumus: 4 } as const;

/**
 * Zaros turmoil leech: on a landed Zaros melee hit, 1 in 4 (R6-R8: 22 of 92 landed Zaros melees, none of her magic or
 * blocked melee), projectile 2010 from her to the player (cycles 0 -> 30, heights 190 -> 120, slope 3) and the tick
 * after Attack, Strength, Defence, Ranged and Magic each 2 lower (R7 t3769, t4195, t4199, t5939, t7267, R8 t3704).
 */
export const TURMOIL = { chance: 4, drain: 2, delay: 1, start: 0, end: 30, startHeight: 190, endHeight: 120, slope: 3 } as const;
export const TURMOIL_SKILLS = ['attack', 'strength', 'defence', 'ranged', 'magic'] as const;

/**
 * The drag (R7 t5640, the one recorded case, 8 ticks after "Fumus, don't fail me!" with the player 6 tiles from her
 * centre): "Nex draws you in...", the player moved to the tile 2 out from her centre on the line to them (2915,5211 ->
 * 2914,5207 with her centre at 2914,5205) by an exact move over 30 cycles with seq 7208 and their sound 3537, a hit (11
 * through Protect from Magic); +1 protection prayers off ("You've been injured and can't use protection prayers!"); a
 * walk click on +2 was refused, the player's attacks went on from +3; Protect from Magic worked again when clicked on
 * +6. W: within 6 tiles, 1 in 4 without Protect from Magic, 1 in 8 with it. UNVERIFIED: when it is rolled (here once
 * per smoke phase, 8 ticks after the call), the 15 max hit and the prayer lock through +5.
 */
export const DRAG = { after: 8, range: 6, chance: 4, chancePrayed: 8, pull: 2, slide: 30, lock: 2, maxHit: 15, prayerOff: 5 } as const;

/**
 * The fly (R6-R8 42 cases, R9 16 more): when she has not acted (attack, special, phase say) for 9 ticks or more (9..20,
 * never fewer in 58; W "not in combat for at least 8 ticks"), she teleports with an exact move over 30 cycles and seq 9187 next to
 * her target (0..4 tiles from the recorder after it). With the player under her she flies to the centre (R6 t2828,
 * 8 ticks under her from the edge; W) and, already on the centre, to a bridge (W). UNVERIFIED: the landing tile (here a
 * random free spot 1..3 tiles from the player) and the hits she ignores during it (W "immune to any hits in process").
 */
export const FLY = { idle: 9, slide: 30, near: 1, far: 3 } as const;

/**
 * Smoke Dash (R6-R8 37 dashes): say +0 with seq 9178 (delay 80), +2 she faces the bridge, +5 "NO ESCAPE!" and she
 * jumps to that bridge's end (her SW tile 10 tiles from the centre) facing back in, +6 she slides back to the centre over
 * 60 cycles (exact_move). The bridge is not the player's: E 13, S 9, N 8, W 7 of 37, with the player on the west bridge
 * in most of them, so one is picked at random. UNVERIFIED: the hit (no recorded one): everyone on that bridge, the 3-wide
 * strip from the end to the centre.
 */
export const DASH = { face: 2, jump: 5, move: 6, slide: 60 } as const;
export const CENTRE_SW = t(2924, 5202);
export const DASH_ENDS = { east: t(2934, 5202), west: t(2914, 5202), north: t(2924, 5212), south: t(2924, 5192) } as const;
/** Her facing on the jump, back toward the centre (R every dash): east end 512, west 1536, north 0, south 1024. */
export const DASH_FACE = { east: 512, west: 1536, north: 0, south: 1024 } as const;

/**
 * Shadow Smash (R6-R8 39): a Shadow loc 42942 (1x1) under the player at +0, at +4 it goes, shadow barrage impact 383 and
 * sound 5220 on its tile, and a player who started +4 on it is hit with "Nex's shadow consumes you!" (R6-R8 5 of 5 hits,
 * 33-41, all on the loc's tile; R7 t265 the player stepped off on +4 and was still hit).
 */
export const SMASH = { burst: 4 } as const;

/**
 * Embrace Darkness (R6-R8 37): "Darkness begins to surround Nex." with the say. From +1 a charge goes up 1 each tick the
 * player starts within 2 tiles (Chebyshev) of her centre and down 1 otherwise, 0..9; reaching 8 the first time prints
 * "The darkness starts to engulf you!" (no hit that tick), after that every tick at 8 or more hits 9-17 through prayer
 * (R6 t250, t2062, t4402, R7 t223, t3545, R8 t1180: every engulf and splat fits). It ends at +31 "The darkness recedes."
 * (13 of 37) or on the tick Umbra dies (23 of the other 24; the last on the next phase's say).
 * Screen: from +1 each tick sets the darkness layer's transparency to 20 per tile of Chebyshev distance from the
 * player's tile at the tick start to her centre, held to 50..200, and 255 (clear) with the recede (R6-R10 707 ticks,
 * 613 exact, the rest one tile off; the layer is godwars_overlay's black DARKNESS rectangle, live-cache
 * clientscripts 5313 / 5312).
 */
export const DARKNESS = {
  reach: 2, engulf: 8, cap: 9, minHit: 9, maxHit: 17, end: 31, transPerTile: 20, transMin: 50, transMax: 200,
} as const;

/** Black opacity (255 - the game's transparency) of the Embrace Darkness screen at a distance from her centre. */
export function darknessLevel(distance: number): number {
  return 255 - Math.max(DARKNESS.transMin, Math.min(DARKNESS.transMax, DARKNESS.transPerTile * distance));
}

/**
 * Blood Sacrifice (R6-R8 27): mark +0, at +6 the player escapes when 7 or more tiles from her footprint (edge to edge)
 * as they stood at the end of +5 (27 of 27); else at +6 cast 9188, sound 5182 and projectile 2002 (her flight, heights
 * 50 -> 40) with impact 2003 at its end, the hit hitTicks(end) later (R6 t297 end 106 -> +10, t2117 96 -> +9, t3679 60 ->
 * +8), healing her 1.5x the damage (R6 24 -> 36, 30 -> 45); her next action +10 (13 of 13), +7 after an escape.
 * W: drains a third of the prayer points; ignores Protect from Magic.
 */
export const SACRIFICE = { check: 6, escape: 7, heal: 1.5, prayerDrain: 1 / 3, failRecover: 10 } as const;

/**
 * Blood Siphon (R6-R8 43): seq 9183 and spotanim 2015 on her, one reaver per siphon solo and duo (R6-R8 43 of 43; W: up
 * to eight with team size, UNVERIFIED scaling) with spotanim 2017, sound 4497. Player hits landing +2..+9 heal her
 * instead (R6-R8: 0 damage and 36 heal splats on +2..+6, 7 damage and 11 heals on +7..+9, 3 of those damage after the
 * reaver died, mostly damage from +10; +0 / +1 mostly damage), and hits before that land
 * normally; it stops when the reaver dies (R7 t1444, R8 t1271: reaver gone by +4, damage on +7 / +8). Her blood barrage
 * heals her 1.15x the damage (R6 33 of 33 hits, floored).
 */
export const SIPHON = { from: 2, until: 9, reavers: 1, barrageHeal: 1.15 } as const;
/**
 * A reaver still alive at the next siphon is consumed (R7 t1444, t4039, t5798, t7147): projectile 2009 (cycles 30 -> 90,
 * heights 50 -> 190, slope 5) to her and sound 5237 (delay 30) with the say, death seq 9192 and sound 5206 at +2, its hp
 * (all four 150) healed at +3, gone +5. W: a reaver alive at a phase change heals her too (UNVERIFIED there).
 */
export const CONSUME = { start: 30, end: 90, startHeight: 50, endHeight: 190, slope: 5, death: 2, heal: 3, gone: 5 } as const;
/**
 * The reaver appears on a random tile near her: its centre 0.5..9.5 tiles (Chebyshev) from hers in 43 of 43 (R6-R8),
 * not by the player (0..19 tiles from them). UNVERIFIED: the distribution (uniform within 9 here).
 */
export const REAVER_REACH = 9;
/** Reaver attacks: first +1 after the summon, then every 5 (R6 t328: summon, attacks t329, 334, 339); a dead one goes +3 (R7 t4039, R8 t1271). */
export const REAVER_FIRST = 1;
export const REAVER_DESPAWN = 3;

/**
 * Containment (R6-R8 47): seq 9186, at +5 stalagmites 42943 round her and "Nex's icicles spike you to the spot!" with
 * protection prayers off for a player within one tile of her footprint (the 5x5), the hit at +6 (6 of 6, 33-49); the
 * stalagmites go at +15 and the caught player's first step is +15..+17 (6 of 6), so they are held through +14.
 */
export const CONTAIN = { form: 5, hit: 6, clear: 15 } as const;

/**
 * Ice Prison (R6-R8 46): cast 9188 with projectile 2006 at the player; when it lands (hitTicks of its end, +2..+5)
 * stalagmites 42944 on the 8 tiles round the player, the player frozen and protection prayers off, 8 ticks later they
 * shatter and 9 ticks later the hit (R6-R8 38 traps: trap +2 -> shatter +10, hit +11; trap +5 -> +13, +14).
 */
export const PRISON = { shatter: 8, hit: 9 } as const;

/**
 * Freezes (W): Nex's ice barrage 15 ticks without Protect from Magic, Glacies 6 ticks even through it; no new freeze
 * while frozen or for 5 ticks after one ends (W Freeze "Immunity": 5 ticks for every freeze but Grasp spells).
 */
export const FREEZE = { nex: 15, glacies: 6, immune: 5 } as const;

/**
 * Zaros phase (R6-R8 37): turmoil seq 9179 and spotanim 2016 with the say; soul split (form 11280) from her first attack
 * (+4..7), deflect melee (11281) four attacks later, none (11278) four after that, repeating (W; R6 16-tick steps).
 */
export const CURSE_ATTACKS = 4;
export type Curse = 'soulSplit' | 'deflect' | 'none';
export const CURSE_ORDER: readonly Curse[] = ['soulSplit', 'deflect', 'none'];
/**
 * Soul split: projectile 2009 from the player (cycles 0 -> 60, heights 120 -> 190) and a heal the tick after each of her
 * hits that lands, the size of the damage (R6-R8 131 projectiles; pairs 6 -> 7, 7 -> 8, 11 -> 12, 13 -> 15: the boosted
 * recorder's splats read 1-2 under the heal, so the rule is UNVERIFIED to the point).
 */
export const SOUL_SPLIT_DELAY = 1;
/** Deflect melee (W): melee does her no damage and a tenth comes back at the player. UNVERIFIED: the fraction. */
export const DEFLECT_BACK = 0.1;

/**
 * Wrath (R6-R8 36): at 0 hp she says "Taste my wrath!" and turns 11282; +1 death seq 9184, +4 the cloud 2013 on her
 * centre and sounds 5236 / 5241, +7 she is gone and the hit lands on a player within 3 tiles of her centre (R6-R8 25
 * of 25 hits at distance 2 and 3, 26-43; none of 11 at 4 or more).
 */
export const WRATH = { seq: 1, cloud: 4, hit: 7, reach: 3 } as const;
/**
 * The wrath's small clouds [dx, dy, delay] from her centre (R6-R8 36 deaths): bolt 2012 (cycles 0 -> delay, slope 32,
 * heights 0) and cloud 2014 at that delay on the 8 tiles 3 out, SW first, 4 cycles apart; clouds alone (delay 36) on the
 * 4 diagonals 2 out. A tile off the floor gets neither.
 */
export const WRATH_BOLTS = [[-3, -3, 4], [0, -3, 8], [3, -3, 12], [-3, 0, 16], [3, 0, 20], [-3, 3, 24], [0, 3, 28], [3, 3, 32]] as const;
export const WRATH_CLOUDS = [[-2, -2, 36], [2, -2, 36], [-2, 2, 36], [2, 2, 36]] as const;
export const WRATH_SLOPE = 32;

// ---- spawns ----

/** Nex's SW tile, the centre of the cross (R every kill), and the mages' corners (R; C 1x1). */
export const NEX_TILE = CENTRE_SW;
export const MAGE_TILES: { readonly [M in MageId]: Tile } = {
  fumus: t(2913, 5215), umbra: t(2937, 5215), cruor: t(2937, 5191), glacies: t(2913, 5191),
};
/** Mage facing at spawn (R face_angle): Fumus 1792, Umbra 256, Cruor 768, Glacies 1280. */
export const MAGE_FACE: { readonly [M in MageId]: number } = { fumus: 1792, umbra: 256, cruor: 768, glacies: 1280 };
/** The player's tile when Nex spawns (R6 kill 1, inside the barrier). */
export const PLAYER_START = t(2914, 5203);

export function nexSpawn(): NpcSpawn {
  return {
    npcId: NPC.spawning, name: 'Nex', combatLevel: 1001, tile: NEX_TILE, size: 3, standSeq: SEQ.stand, walkSeq: SEQ.walk,
    orientation: SPAWN_FACE, combat: NEX_COMBAT, boss: true, attackable: false,
  };
}

/** Mages stand still (W "immobile") on their corner; they block nothing the player uses. */
export function mageSpawn(m: MageId): NpcSpawn {
  const id = { fumus: NPC.fumus, umbra: NPC.umbra, cruor: NPC.cruor, glacies: NPC.glacies }[m];
  return {
    npcId: id, name: MAGE_NAMES[m], combatLevel: 285, tile: MAGE_TILES[m], size: 1, standSeq: SEQ.mageStand, walkSeq: SEQ.mageWalk,
    orientation: MAGE_FACE[m], combat: MAGE_COMBAT[m], blocksNpcs: false,
  };
}

export function reaverSpawn(tile: Tile): NpcSpawn {
  return {
    npcId: NPC.reaver, name: 'Blood Reaver', combatLevel: 161, tile, size: 2, standSeq: SEQ.reaverStand, walkSeq: SEQ.reaverWalk,
    orientation: 0, combat: REAVER_COMBAT, blocksNpcs: false,
  };
}

/** Stage embed: the seqs it appears / leaves with (cache seqtypes 9184 NEX_DEATH). */
export const STAGE_SEQ = { despawn: 9184 } as const;
