// Yama, the Master of Pacts (Yama's Domain, Chasm of Fire). Every value cites docs/bosses/yama.md by section;
// [REC] from the recordings listed there (file ids 80, 664, 321, 252, 226), [CACHE] from the npc / loc defs,
// [W] from the wiki (Yama oldid 15383867, Yama/Strategies oldid 15383867), [PL] from a client plugin,
// UNVERIFIED = no recording, wiki or plugin source.

import type { CombatStyle, NpcCombat, NpcSpawn, Tile } from '../../shared';

/** Map square 6045, plane 0 (yama.md 1). */
export const REGION = 6045;
const t = (x: number, y: number): Tile => ({ x, y, plane: 0 });

/** Npc ids [CACHE] (yama.md 0). */
export const NPC = { yama: 14176, throne: 124, flare: 14179, judge: 14180, fireSpell: 13507, meteor: 14182 } as const;

/** Seqs [REC] (yama.md 0). Yama stands 12140, walks 12141 [CACHE]. */
export const SEQ = {
  stand: 12140,
  walk: 12141,
  /** Ranged / magic attack (delay 30) and the snap that casts flares or a shadow crash (no delay). */
  cast: 12144,
  special: 12145,
  melee: 12146,
  portal: 12147,
  stomp: 12148,
  summon: 12156,
  despawn: 12161,
  flareStand: 12133,
  flareDie: 12134,
  flareSpawn: 12135,
  flareExplode: 12136,
  meteor: 12118,
  playerPortal: 12149,
  playerLand: 12152,
  playerHop: 12196,
  playerBlock: 424,
  judgeStand: 4675,
  judgeWalk: 4674,
  judgeAttack: 69,
  judgeDeath: 9042,
  fireSpell: 11456,
} as const;

/** Spotanims [REC] (yama.md 0). */
export const SPOT = {
  /** On Yama: ranged (shadow) / magic (fire) attack; on the player: their impacts. */
  rangedCast: 3243,
  rangedOnPlayer: 3244,
  magicCast: 3246,
  magicOnPlayer: 3247,
  fireSpecCast: 3253,
  fireSpecProj: 3254,
  fireSpecImpact: 3255,
  shadowSpecCast: 3256,
  shadowSpecProj: 3257,
  /** On the player as a shadow special lands [REC] (80 t4613, t4946: cast + 6). */
  shadowSpecImpact: 3258,
  meteorCast: 3270,
  meteorFall: 3272,
  stompCast: 3259,
  /** Shadow Stomp's projectile at cast + 2, end cycle 90 [REC] (80 t5069, t5133, t5506). */
  stompProj: 3260,
  stompOnPlayer: 3261,
  portal: 3276,
  portalPlayer: 3274,
  landPlayer: 3275,
  summon: 3279,
  despawn: 3284,
  fireImmune: 3280,
  shadowImmune: 3281,
  waveSw: 3265,
  waveSe: 3266,
  streak: 3267,
  crashBall: 3262,
  crashShadow: 3252,
  flareFireBlast: 3237,
  flareShadowBlast: 3238,
  flareFireOnPlayer: 3241,
  flareShadowOnPlayer: 3242,
  judgeBomb: 2855,
  judgeBombWarn: 1446,
  judgeBombLand: 2856,
} as const;

/** Glyph locs [CACHE]: 3x3, walkable (interact type 0); stand on the centre to absorb (yama.md 3). */
export const LOC = { shadow: 56335, fire: 56336, used: 56337, shadowFade: 56338, fireFade: 56339 } as const;
export const LOC_SHAPE = 10;
/** Glyph locs are added at rotation 2 [REC] (80 t4027 loc_add_change). */
export const LOC_ROTATION = 2;

/** Area sound of the meteor landing [REC] (yama.md 4.1). */
export const SOUND = { meteor: 156 } as const;

export type Element = 'fire' | 'shadow';
/** An element's auto attack: fire = magic, shadow = ranged [PL] (3247 -> magic, 3244 -> missiles). */
export const STYLE_OF: Readonly<Record<Element, CombatStyle>> = { fire: 'magic', shadow: 'ranged' };
export const other = (e: Element): Element => (e === 'fire' ? 'shadow' : 'fire');

export const MESSAGES = {
  fireSpec: '<col=ff8e32>Yama conjures a fire-based attack at you.',
  shadowSpec: '<col=a53fff>Yama launches a shadow-based attack at you.',
  shadowStomp: '<col=a53fff>Yama conjures a shadow-based attack at you.',
  absorb: (e: Element): string => (e === 'fire' ? '<col=ff8e32>You absorb a Glyph of Fire.' : '<col=a53fff>You absorb a Glyph of Shadow.'),
  absorbs: (e: Element): string => (e === 'fire' ? '<col=ff8e32>The Glyph of Fire absorbs the damage from the attack.' : '<col=a53fff>The Glyph of Shadow absorbs the damage from the attack.'),
  fades: (e: Element): string => `<col=ff3045>The Glyph of ${e === 'fire' ? 'Fire' : 'Shadow'} fades away.`,
  alight: '<col=ff8e32>You have been set alight!',
  /** Shown when a run toggle is refused during the meteor's run lock [REC] (80 t5104, one of 8 meteors). */
  noRun: "<col=ff3045>Yama's intimidating presence prevents you from running!",
  binds: 'Yama briefly binds you!',
  seared: "<col=ff0000>You've been seared to the ground!</col>",
  injured: "You've been injured and can't use protection prayers!",
  poisoned: 'You have been poisoned!',
  success: 'Your Yama success count is: <col=ff0000>1</col>.',
  /** As the fight starts and 5 ticks after Yama's death animation [REC] (rev 243 t183 / t1109, rev 235 t220). */
  burns: (name: string): string => `The <col=ff3045>Contract of ${name}</col> burns up and Yama breathes a contented sigh...`,
  fulfilled: (name: string): string => `<col=3366ff>Contract of ${name}, fulfilled.</col>`,
} as const;

/** Overhead lines [REC] (yama.md 0): portal, meteor, shadow stomp. */
export const SAY = {
  portal: ['Begone', 'Enough.', 'You bore me.'],
  meteor: ['Colabi, infernus', 'Ven, estella infernus', 'Colabesur infernus'],
  stomp: ['Ven, umbra eclipta', 'Umbra apprerendehe', 'Umbra, proriumpse'],
  /** The Voice of Yama / Yama greeting as the fight starts [REC] (msg, every kill). */
  /** Said over a player's death, once per tick for six ticks [REC] (rev 243 P1 / P2 deaths in four contract fights). */
  death: ['The deal is done.', 'Another day, perhaps.', 'Another day, another soul.', 'Your soul was always mine.'],
  start: ['Back again I see. I can see how you would find these bouts exhilarating, being such a feeble opponent.', 'You return once more. Excellent.', 'A victory earned. But there is room for improvement, is there not?', 'It is satisfying to taste revenge, is it not?'],
} as const;

// ---- arena (yama.md 1) ----

/** Walkable floor rows [CACHE] (map square 6045 collision): y -> [x0, x1] runs. Shadow waves cover exactly these. */
export const FLOOR_ROWS: readonly (readonly [number, readonly (readonly [number, number])[]])[] = [
  [10088, [[1498, 1507]]], [10087, [[1497, 1510]]], [10086, [[1492, 1492], [1495, 1515]]], [10085, [[1490, 1516]]],
  [10084, [[1491, 1516]]], [10083, [[1490, 1515]]], [10082, [[1490, 1515]]], [10081, [[1490, 1515]]],
  [10080, [[1491, 1515]]], [10079, [[1491, 1515]]], [10078, [[1491, 1514]]], [10077, [[1490, 1514]]],
  [10076, [[1490, 1514]]], [10075, [[1490, 1514]]], [10074, [[1489, 1516]]], [10073, [[1491, 1515]]],
  [10072, [[1490, 1514]]], [10071, [[1490, 1513]]], [10070, [[1490, 1513]]], [10069, [[1493, 1512]]],
  [10068, [[1500, 1506]]],
];
const FLOOR = new Set<string>(FLOOR_ROWS.flatMap(([y, runs]) => runs.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => `${a + i},${y}`))));
export const onFloor = (x: number, y: number): boolean => FLOOR.has(`${x},${y}`);
export const floorTiles = (): Tile[] => FLOOR_ROWS.flatMap(([y, runs]) => runs.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => t(a + i, y))));

/** Yama's SW tile (5x5, centre 1503,10078) in every phase [REC] (npc_add / npc_tele). */
export const YAMA_TILE = t(1501, 10076);
export const YAMA_SIZE = 5;
/** Where the player stands at the start [REC] (pos at summon). */
export const PLAYER_START = t(1504, 10086);
/** After each Judge the player lands on a random tile of x 1502..1504, y 10085..10087 [REC] (107 returns, every tile 7-16 times). */
export const RETURN_X = [1502, 1504] as const;
export const RETURN_Y = [10085, 10087] as const;

/** Glyph SW tiles [REC] (loc_add at summon + 5): set A (3) and set B (2); A holds the first special's element. */
export const GLYPHS_A: readonly Tile[] = [t(1497, 10084), t(1507, 10084), t(1502, 10072)];
export const GLYPHS_B: readonly Tile[] = [t(1495, 10077), t(1509, 10077)];

/** Void flare spawn tiles (2x2) in the two recorded pairs [REC] (yama.md 5): P1 takes either, P2 the other. */
export const FLARE_PAIRS: readonly (readonly [Tile, Tile])[] = [
  [t(1510, 10081), t(1498, 10073)],
  [t(1495, 10081), t(1507, 10073)],
];
/** Bloodied Blows' phase 3 pairs [REC] (rev 243 t2899 / 2934 / 2969 / 3004): west, east, west, east. */
export const FLARE_PAIRS_BB: readonly (readonly [Tile, Tile])[] = [
  [t(1495, 10081), t(1498, 10073)],
  [t(1507, 10073), t(1510, 10081)],
];
/** Contract flares every 20 ticks come one at a time round the four tiles in this order [REC] (yama.md 7). */
export const FLARE_CYCLE: readonly Tile[] = [t(1495, 10081), t(1507, 10073), t(1510, 10081), t(1498, 10073)];

// ---- Judge of Yama (yama.md 6) ----

/** Player's landing stone (west pocket), the stones hopped on the recorded ticks, and the platform [REC] (file 80 t4108-4122). */
export const JUDGE_LAND = t(1479, 10077);
export const STONES: readonly { readonly at: number; readonly tile: Tile }[] = [
  { at: 4, tile: t(1479, 10079) }, { at: 6, tile: t(1480, 10082) }, { at: 7, tile: t(1479, 10085) },
  { at: 9, tile: t(1479, 10088) }, { at: 10, tile: t(1480, 10091) }, { at: 11, tile: t(1479, 10094) },
  { at: 14, tile: t(1479, 10096) },
];
export const JUDGE_TILE = t(1478, 10098);
export const JUDGE_CENTRE = t(1479, 10099);
/** The judge platform's floor [CACHE] (x 1476..1482, y 10095..10101 minus its corners). */
export const PLATFORM_ROWS: readonly (readonly [number, number, number])[] = [
  [10101, 1478, 1480], [10100, 1477, 1481], [10099, 1476, 1482], [10098, 1476, 1482], [10097, 1476, 1482], [10096, 1477, 1481], [10095, 1478, 1480],
];
export const onPlatform = (x: number, y: number): boolean => PLATFORM_ROWS.some(([yy, a, b]) => yy === y && x >= a && x <= b);
/** Columns the fire spells fall down while the player hops [REC] (npc_add 13507 at y 10097, x 1477..1481). */
export const SPELL_COLUMNS = [1477, 1478, 1479, 1480, 1481] as const;
export const SPELL_TOP = 10097;
export const SPELL_BOTTOM = 10070;

export const JUDGE = {
  /** Wiki: 400 hitpoints (the recorded hits on it sum to 400); levels [CACHE]. */
  hitpoints: 400,
  /** Attacks: land + 1, then every 4 ticks three times, then every 5 [REC] (seq 69: 4109, 4113, 4117, 4121, 4126 ...). */
  firstAttack: 1,
  earlyEvery: 4,
  earlyCount: 4,
  every: 5,
  /**
   * Contracts: attacks every 3 ticks from land + 1, spells while you hop as in Normal, then two bombs each: one on your
   * tile (the one you ended the tick before on, 134 of 143), the other on a random tile within 2 of it (any of 25,
   * your own too: 9 of 143) [REC] (rev 243: 15 Judge phases, 286 bombs). Never clipped to the platform (18 of 286 off it).
   */
  contractEvery: 3,
  bombSpread: 2,
  /** A contract's cavern shake comes with every 5th attack (attacks 5, 10, 15 in 15 Judge phases) [REC]. */
  contractShakeEvery: 5,
  /** Bomb flight: projectile et 120 = 4 ticks [REC]; warning mapanim 1446 delay 30, landing 2856 delay 120. */
  bombTicks: 4,
  /** Wiki: "around 20 damage" UNVERIFIED max. */
  bombMax: 20,
  /** Cavern shake 5-7 on its 5th and 13th attack [W]; the splat 2 ticks after that attack [REC] (80 t4126 -> 6 at t4128). */
  shake: [5, 7] as const,
  shakeOn: [5, 13] as const,
  shakeAfter: 2,
  /** A fire spell waits 2 ticks on its spawn tile, then falls a tile a tick [REC] (80 t4109 add, first step t4111). */
  spellWait: 2,
  /** Death seq to despawn; Yama back on his tile at +5; the player lands back at +9 [REC] (t4150 / 4155 / 4159). */
  despawnAfter: 5,
  returnAfter: 9,
} as const;

// ---- timings (yama.md 2) ----

export const TIMING = {
  /** Summon to the glyphs (5) and the first attack (8) [REC] every kill. */
  glyphsAfterSummon: 5,
  firstSlotP1: 8,
  /** Landing back to the glyphs (3) and the first attack / crash (6) [REC]. */
  glyphsAfterLand: 3,
  firstSlotLater: 6,
  /** Portal to the player's teleport [REC] (12147 -> tele +6), glyphs fade at +2. */
  portalTele: 6,
  portalFade: 2,
  /** Auto attack: spot on the player now, hit + prayer read 3 ticks later [REC] (478 autos, all +3) [PL] (ticks 3). */
  autoHit: 3,
  /** Melee hit the tick after the swing [REC] (file 80 t4293/4300/4307 -> +1). */
  meleeHit: 1,
  /** P1 special: projectile et 180 = 6 ticks (contracts et 150 = 5) [REC] (82 specials). */
  specLand: 6,
  specLandContract: 5,
  /** P2 meteor: npc at +2, damage at +6; shadow stomp damage and bind at +5 [REC] (a3.py, 15 of each). */
  meteorNpc: 2,
  meteorHit: 6,
  meteorGone: 8,
  stompHit: 5,
  /**
   * Glyph immunity 10 ticks [REC] (absorb 4035 -> fades 4045; rev 243 Divine Severance 11 of 11 fade at +10); Glyphic
   * Attenuation 2 [REC] (the fade line at +2 in 12 of 12 absorbs, a block still at +2; the wiki says 3).
   */
  glyphImmunity: 10,
  glyphImmunityGlyphic: 2,
  /** A used glyph comes back 63 ticks after it was taken, in every contract [REC] (rev 243: 63 in 35 of 35 respawns). */
  glyphRespawn: 63,
  /** The meteor turns your run off when its npc appears (cast + 2) and gives it back at cast + 6 [REC] (7 of 8 in 80, 2 of 2 in 664, 22 in rev 243). */
  meteorRunOff: 2,
  meteorRunBack: 6,
  /**
   * Void flares: spawn 2 ticks after the cast; a snap pair explodes 26 ticks after spawning (8 of 10 P1 / P2 explosions),
   * the 20-tick contract flares 25, P3 pairs 25 and the P3 melee flare 17 [REC] (80 t4072 +26, t4335 pair +25 / melee +17).
   */
  flareAfterCast: 2,
  flareFuse: 26,
  flareFuseEvery: 25,
  flareFuseP3Pair: 25,
  flareFuseP3Melee: 17,
  /**
   * Hazards lead the special they come before, by the slot speed: waves speed + 2 (P2's second wave speed - 2),
   * streaks speed + 1 [REC] (normal: waves -10 / -6, streaks -9 in all 36 wave / streak starts of 80 / 664; contracts at 7: -9 / -5 / -8,
   * the official-world contract recording). Sent two slots ahead, so a flare that restarts the count moves the special.
   */
  waveLead: 2,
  secondWaveLead: -2,
  thirdWaveLead: -6,
  streakLead: 1,
  /** Shadow crash: fireballs at cast + 2, + 5, + 8; shadows and damage 3 ticks after each [REC] (file 80 t5211-5223). */
  crashFirst: 2,
  crashEvery: 3,
  crashShadow: 3,
} as const;

/** Prayer reads per style (yama.md 2.2): blocked fully except melee (6) and P3 pierce [W]. */
export const DAMAGE = {
  auto: 46,
  autoContract: 53,
  meleePrayed: 6,
  meleePrayedP3: 22,
  autoPrayedP3: 3,
  /** A contract's melee through Protect from Melee, P1 / P2 [REC] (Glyphic Attenuation: 24 prayed hits, max 7 seen 8 times). */
  meleePrayedContract: 7,
  /** P1 special unprotected: no unprotected hit in normal recordings. Contracts: 49, 70 and 84 recorded (the 84 in Glyphic Attenuation) UNVERIFIED max. */
  special: 60,
  specialContract: 84,
  /** Meteor by distance from its centre [W]: <= 1 kills (121), 2 -> 80, 3 -> 40. */
  meteor: [121, 121, 80, 40] as const,
  /** Shadow stomp up to 60 [W], prayer drain UNVERIFIED. */
  stomp: 60,
  stompDrain: 10,
  /** Shadow wave up to 20 [W]; contracts 26-35 [REC] (25 contract wave hits in rev 243, none below 26). */
  wave: 20,
  waveContract: 35,
  waveContractMin: 26,
  /** Shadow crash up to 20 per explosion [W]; contracts up to 34 [REC] (252 t3902 / t5155 34, 29-31 elsewhere). */
  crash: 20,
  crashContract: 34,
  /** Fire streak: no normal number recorded or on the wiki: UNVERIFIED. Contracts 24-31 [REC] (29, 31 rev 243; 24, 30 in 252). */
  streak: 15,
  streakContract: 31,
  streakContractMin: 24,
  /**
   * Void flare explosion: 0.3 of its health left + 0..2, Yama healed by that health [W] (42-44 at full) [REC]
   * (80 t4098: heal 42, hit 14; P3 heals 61 / 66 / 72 with hits 20 / 22 / 23). Exact law UNVERIFIED.
   */
  flareShare: 0.3,
  flareRoll: 2,
  /** Burn after the meteor: 1 every 4 ticks, 11 hits [REC] (80 t4180-4220 and t5479-5519, 11 each). */
  burnEvery: 4,
  burnHits: 11,
  /** Glyph penalty by Yama's distance: >= 4 -> 2, 3 -> 6, 2 -> 9, <= 1 -> 12 [W]. */
  glyph: [12, 12, 9, 6, 2] as const,
} as const;

// ---- contracts (yama.md 7) ----

export const CONTRACTS = ['Forfeit Breath', 'Glyphic Attenuation', 'Sensory Clouding', 'Divine Severance', 'Bloodied Blows', 'Acquisition', 'Familiar Acquisition'] as const;
export type Contract = (typeof CONTRACTS)[number];

export interface ContractRules {
  readonly hitpoints: number;
  /** Ticks between attacks in P1 / P2. */
  readonly speed: number;
  /** Attack slots per special cycle (normal: special + 3 autos; contracts: special + 2). */
  readonly cycle: number;
  /** Flares per summon in P1 / P2 (two of them at half health when 4). */
  readonly flares: number;
  /** Flares spawn every this many ticks all fight (0 = only on summons). */
  readonly flareEvery: number;
  readonly flareHp: number | null;
  readonly flareLethal: boolean;
  /** Max hit of a standard attack through the matching protection prayer, phases 1 and 2 (0 = blocked). */
  readonly prayedMax: number;
  /** The same in phase 3 when it differs from `prayedMax`. */
  readonly prayedMaxP3?: number;
  readonly alwaysMelee: boolean;
  readonly glyphImmunity: number;
  readonly glyphPenalty: number;
  /** Shadow crash after each ranged / magic attack in P1 / P2 (one set) and five sets in P3. */
  readonly crashAfterAuto: boolean;
  readonly prayerSevered: boolean;
  /** Forfeit Breath: run energy drains and zero kills you. */
  readonly runDrain: boolean;
  /** Phase 3 flares come in pairs every 5 slots from slot 3 (Bloodied Blows) instead of every 10 from slot 8. */
  readonly flaresEvery5: boolean;
  readonly blockConsumables: boolean;
  readonly wretched: boolean;
  readonly rangeDelta: number;
  readonly crushOnly: boolean;
}

const NORMAL_RULES: ContractRules = {
  hitpoints: 2500, speed: 8, cycle: 4, flares: 2, flareEvery: 0, flareHp: null, flareLethal: false, prayedMax: 0, alwaysMelee: false,
  glyphImmunity: TIMING.glyphImmunity, glyphPenalty: 1, crashAfterAuto: false, prayerSevered: false, runDrain: false, flaresEvery5: false,
  blockConsumables: false, wretched: false, rangeDelta: 0, crushOnly: false,
};
/** Every contract [W Strategies, Contracts]: 7-tick attacks, special + 2 autos, faster specials, 75% / 50% thresholds. */
const CONTRACT_BASE: ContractRules = { ...NORMAL_RULES, speed: 7, cycle: 3 };

export function rulesOf(contract: Contract | null): ContractRules {
  switch (contract) {
    case null: return NORMAL_RULES;
    // Through the prayer in phase 3: autos up to 6 [REC] (rev 243: 22 prayed hits, max 6, none through in P1 / P2).
    case 'Forfeit Breath': return { ...CONTRACT_BASE, runDrain: true, prayedMaxP3: 6 };
    // Prayed phase 3 autos up to 4 [REC] (30 hits).
    case 'Glyphic Attenuation': return { ...CONTRACT_BASE, hitpoints: 2875, glyphImmunity: TIMING.glyphImmunityGlyphic, glyphPenalty: 3, crushOnly: true, prayedMaxP3: 4 };
    // "Weapon attack ranges are halved": a 10-tile weapon reached 5 and no further [REC] (rev 243: target distance 1-5 here,
    // 1-10 in the other contracts); a flat -5, UNVERIFIED for shorter weapons. Standard attacks pierce prayers: up to 3 in
    // phases 1 and 2 (14 hits) and 9 in phase 3 (29 hits) [REC].
    case 'Sensory Clouding': return { ...CONTRACT_BASE, alwaysMelee: true, prayedMax: 3, prayedMaxP3: 9, flareLethal: true, rangeDelta: -5 };
    // Flares every 20 ticks [REC] (file 252 t2362-2604: summons 20 ticks apart), 81 hp [W] [REC] (killing hits of 81).
    case 'Divine Severance': return { ...CONTRACT_BASE, prayerSevered: true, flareEvery: 20, flareHp: 81, flareLethal: true };
    // Phase 3 flares: 2 every 5 slots [REC] (rev 243 t2899-3004, 71 hp each). Phases 1 and 2 held no flares in the one
    // official kill (its snap was preempted by the portal), so 4 per snap stays the wiki's.
    case 'Bloodied Blows': return { ...CONTRACT_BASE, hitpoints: 3000, flares: 4, wretched: true, flaresEvery5: true, prayedMaxP3: 5 };
    case 'Acquisition': return { ...CONTRACT_BASE, flares: 4, crashAfterAuto: true };
    // "More damage through prayers": up to 8 through Protect from Magic [REC] (226: 11 prayed magic hits, 5-8).
    case 'Familiar Acquisition': return { ...CONTRACT_BASE, prayedMax: 8, flareEvery: 20, flareHp: 81, blockConsumables: true };
  }
}

/** Phase thresholds as hp shares: normal 2/3 and 1/3, contracts 3/4 and 1/2 [W Strategies] [REC] (portal 6-15 ticks after). */
export const thresholds = (contract: Contract | null): readonly [number, number] => (contract ? [3 / 4, 1 / 2] : [2 / 3, 1 / 3]);

/**
 * Forfeit Breath is the run energy orb (no boss bar extra): standing or walking it fell 28 a tick, the regeneration
 * gone (net of the +22 regen, 50 a tick drained), running the usual -70; 100 (1%) per damage point taken: -228 for 2,
 * -628 for 6 [REC] (rev 243 t1080-1172, 92 ticks; hits t1101 / t1143 / t1202 / t1217). Zero kills you [W].
 */
export const RUN_DRAIN = { perTick: 28, perDamage: 100 } as const;

/**
 * The contract flare clock every 20 ticks runs on its own clock through all phases (rev 243: every spawn of three
 * fights is 20 apart across Judges and landings, never restarted by a phase; rev 235: 13 mod 20 across six kills).
 * The first comes 8-27 ticks after the summon (offsets 8, 8, 11, 11, 16, 18, 19, 21, 23 in 9 fights); one that would
 * fall on the tick a phase opens is skipped. A flare takes the next free tile of FLARE_CYCLE.
 */
export const FLARE_CLOCK = { first: 8, span: 19, every: 20 } as const;
/** A contract's phase 3 snap pair has 71 health, not the 70 of half [REC] (rev 243: 31 killing hits capped at 71). */
export const FLARE_HP_P3_CONTRACT = 71;

/** Food, brews and restores the Familiar contract refuses (the presets' consumables). */
export const CONSUMABLES = new Set<number>([13441, 3144, 385, 6685, 6687, 6689, 6691, 3024, 3026, 3028, 3030, 2434, 139, 141, 143, 23685, 23688, 23691, 23694, 22461, 22464, 22467, 22470, 3040, 3042, 3044, 3046]);

// ---- stats (yama.md 1) ----

/** Yama [W infobox] / [CACHE stats 320,225,350,2500,210,250]; contract levels 400 / 402 / 247 / 275 / 241 [W]. */
export function yamaCombat(contract: Contract | null, p3: boolean): NpcCombat {
  const r = rulesOf(contract);
  const lv = contract ? { attack: 400, strength: 402, defence: 247, ranged: 275, magic: 241 } : { attack: 320, strength: 350, defence: 225, ranged: 210, magic: 250 };
  const def = r.crushOnly
    ? { stab: 666, slash: 666, crush: p3 ? 108 : 80, magic: 666, ranged: 666 }
    : p3 ? { stab: 135, slash: 108, crush: 449, magic: 81, ranged: 449 } : { stab: 100, slash: 80, crush: 333, magic: 60, ranged: 333 };
  return {
    hitpoints: r.hitpoints, ...lv, defenceBonus: def,
    rangedDefence: r.crushOnly ? { light: 666, standard: 666, heavy: 666 } : p3 ? { light: 449, standard: 297, heavy: 449 } : { light: 333, standard: 220, heavy: 333 },
    attackBonus: 100, attackBonuses: { melee: 100, ranged: 80, magic: 65 }, attackSpeed: p3 ? 7 : r.speed,
  };
}

export function yamaSpawn(contract: Contract | null, hp: number): NpcSpawn {
  return {
    npcId: NPC.yama, name: 'Yama', combatLevel: 1238, tile: YAMA_TILE, size: YAMA_SIZE, standSeq: SEQ.stand, walkSeq: SEQ.walk,
    orientation: 0, combat: yamaCombat(contract, false), boss: true, hp, freezable: false,
  };
}

/** Void flare [CACHE] (size 2, 140 hp, defence 100, magic 200); P3 half health [W]. */
export function flareSpawn(tile: Tile, hp: number): NpcSpawn {
  return {
    npcId: NPC.flare, name: 'Void Flare', combatLevel: 130, tile, size: 2, standSeq: SEQ.flareStand, walkSeq: SEQ.flareStand, orientation: 0,
    combat: { hitpoints: 140, attack: 1, strength: 1, defence: 100, ranged: 1, magic: 200, defenceBonus: { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 }, attackBonus: 0, attackSpeed: 99 },
    hp, freezable: false,
  };
}
export const FLARE_HP = 140;

export function judgeSpawn(): NpcSpawn {
  return {
    npcId: NPC.judge, name: 'Judge of Yama', combatLevel: 168, tile: JUDGE_TILE, size: 3, standSeq: SEQ.judgeStand, walkSeq: SEQ.judgeWalk, orientation: 0,
    combat: { hitpoints: JUDGE.hitpoints, attack: 200, strength: 200, defence: 150, ranged: 200, magic: 250, defenceBonus: { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 }, attackBonus: 0, attackSpeed: 5 },
    freezable: false,
  };
}

export function spellSpawn(x: number): NpcSpawn {
  return {
    npcId: NPC.fireSpell, name: 'Fire spell', combatLevel: 0, tile: t(x, SPELL_TOP), size: 1, standSeq: SEQ.fireSpell, walkSeq: SEQ.fireSpell, orientation: 0,
    combat: { hitpoints: 16, attack: 1, strength: 1, defence: 1, ranged: 1, magic: 1, defenceBonus: { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 }, attackBonus: 0, attackSpeed: 99 },
    attackable: false, blocksNpcs: false,
  };
}

export function meteorSpawn(centre: Tile): NpcSpawn {
  return {
    npcId: NPC.meteor, name: 'Meteor', combatLevel: 1, tile: t(centre.x - 3, centre.y - 3), size: 7, standSeq: 12117, walkSeq: 12117, orientation: 0,
    combat: { hitpoints: 1, attack: 1, strength: 1, defence: 1, ranged: 1, magic: 1, defenceBonus: { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 }, attackBonus: 0, attackSpeed: 99 },
    attackable: false, blocksNpcs: false,
  };
}

// ---- hazards (yama.md 4) ----

/**
 * Shadow wave arrival in half ticks from its spawn [REC] (mapanim delays / 15, file 80 t4060 and t4195, all 514
 * tiles): 3265 sweeps from the south-west, 3266 from the south-east.
 */
export const waveHalfTicks = (spot: number, x: number, y: number): number => (spot === SPOT.waveSw ? 8 + (x - 1490) + (y - 10070) : 9 + (1513 - x) + (y - 10070));

/**
 * Shadow crash shapes around the centre fireball [REC] (file 80 t5213-5222): side fireballs 3 tiles out on a
 * cardinal line or 2 out on a diagonal, and the shadows each spawns, with their delays in cycles.
 */
export type CrashLine = 'ew' | 'ns' | 'nesw' | 'nwse';
export function crashSides(line: CrashLine): readonly [number, number][] {
  switch (line) {
    case 'ew': return [[3, 0], [-3, 0]];
    case 'ns': return [[0, 3], [0, -3]];
    case 'nwse': return [[2, -2], [-2, 2]];
    case 'nesw': return [[2, 2], [-2, -2]];
  }
}
export function crashShadows(line: CrashLine): { dx: number; dy: number; delay: number }[] {
  const out: { dx: number; dy: number; delay: number }[] = [{ dx: 0, dy: 0, delay: 30 }];
  const cardinal = [8, 15, 23];
  if (line === 'ew' || line === 'ns') {
    for (let a = 1; a <= 3; a++) for (let b = -a; b <= a; b++) for (const s of [1, -1]) {
      const [dx, dy] = line === 'ew' ? [s * a, b] : [b, s * a];
      out.push({ dx, dy, delay: cardinal[3 - a]! });
    }
    return out;
  }
  // Diagonal: a wedge per side, |dx| + |dy| <= 5 [REC] (delays 24, 18, 12, 6, 0 from the centre out).
  const sx = line === 'nwse' ? 1 : 1;
  const sy = line === 'nwse' ? -1 : 1;
  for (let dx = 0; dx <= 5; dx++) for (let dy = 0; dx + dy <= 5; dy++) {
    if (dx + dy === 0) continue;
    const d = 30 - 6 * (dx + dy);
    out.push({ dx: sx * dx, dy: sy * dy, delay: d });
    out.push({ dx: -sx * dx, dy: -sy * dy, delay: d });
  }
  return out;
}

/**
 * Phase 3 slot script [REC] (yama.md 2.4; file 80 kills 1-8, 664): slots 7 ticks apart from the landing + 6.
 * Slots 0-6 open, then a 10-slot cycle repeats from slot 7.
 */
export interface P3Slot {
  readonly crash: 'replace' | 'with' | null;
  readonly waves: boolean;
  /** Contracts: the two waves of the set leave 1 or 2 ticks after the slot, each its own, so they cross a column off [REC]. */
  readonly spread?: boolean;
  readonly flares: boolean;
}
/**
 * A contract differs [REC] (rev 243, 5 contracts, 150 slots): slot 3 is an auto with a crash (not the crash cast), waves
 * also on slots 1 and 4, those on 3, 4, 13, 14, 23, 24 ... spread over 1-2 ticks (slots 1, 11, 21 ... leave together).
 */
export function p3Slot(i: number, contract: boolean, flaresEvery5 = false): P3Slot {
  if (i < 7) {
    if (!contract) return { crash: i === 0 || i === 3 ? 'replace' : null, waves: i === 3, flares: false };
    return { crash: i === 0 ? 'replace' : i === 3 ? 'with' : null, waves: i === 1 || i === 3 || i === 4, ...(i === 3 || i === 4 ? { spread: true } : {}), flares: flaresEvery5 && i === 3 };
  }
  const c = (i - 7) % 10;
  const crash = c === 0 || c === 3 ? 'replace' : c === 6 ? 'with' : null;
  return { crash, waves: c === 4 || c === 6 || c === 7, ...(contract && (c === 6 || c === 7) ? { spread: true } : {}), flares: c === 1 || (flaresEvery5 && c === 6) };
}

/**
 * A fire streak set runs along 6-10 random floor rows, each from a random edge [REC] (59 sets in 80 / 664 / 321 / 252
 * and the official contract recording: 6 rows 7, 7 19, 8 22, 9 9, 10 2; 80 t4093: sides mixed, not alternating).
 */
export const STREAK_ROWS = [6, 10] as const;
/** Streak: 3 ticks on its edge tile, then 1 tile, then 2 a tick [REC] (file 80 t4093-4109). */
export const STREAK_WAIT = 3;

/** Stage embed: the seqs it appears / leaves with (cache seqtypes 12161 NPC_YAMA01_DESPAWN01). */
export const STAGE_SEQ = { despawn: 12161 } as const;
