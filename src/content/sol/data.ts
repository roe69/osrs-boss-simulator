// Sol Heredit (Fortis Colosseum wave 12) numbers. Every value cites docs/bosses/sol.md by section.

import type { EquipSlot, NpcCombat, NpcSpawn, Tile } from '../../shared';

export const REGION = 7216;

const t = (x: number, y: number): Tile => ({ x, y, plane: 0 });

/** Npc ids (sol.md 1). */
export const SOL_ID = 12821;
export const SEATED_ID = 12827;
export const GIB_ID = 12832;
export const CRYSTAL_ID = 12824;
export const FLARE_ID = 12826;
export const TOTEM_ID = 12825;
export const BEES_ID = 12823;

/** Sol seqs (sol.md 1, 11); parry is the player's (6.2). */
export const SEQ = {
  stand: 10874,
  walk: 10878,
  seated: 10875,
  jump: 10876,
  land: 10877,
  spear: 10883,
  grapple: 10884,
  shield: 10885,
  tripleLong: 10886,
  tripleShort: 10887,
  death: 10888,
  gib: 10836,
  parry: 4177,
} as const;

export const CRYSTAL_SEQ = { spawn: 10798, idle: 10799, despawn: 10800, charge: 10801, attack: 10802 } as const;
export const TOTEM_SEQ = { attack: 10828 } as const;
export const BEES_SEQ = { spawn: 10821, attack: 10823, despawn: 10824 } as const;

/** Spotanims and mapanims (sol.md 4.1, 5.2, 6.1, 7, 9, 10). */
export const SPOT = {
  land: 2666,
  tripleLong: 2667,
  tripleShort: 2668,
  aoe: [2669, 2670, 2671] as const,
  death: 2680,
  sandBeam: 2698,
  /** Beams by the edge their crystal stands on, north / east / south / west: the seq of each points the shared model along its row or column. */
  crystalCharge: [2689, 2690, 2691, 2692] as const,
  crystalAttack: [2693, 2694, 2695, 2696] as const,
  crystalImpact: 2697,
  explosion: 2724,
  /** Volatility explosion tiles [REC 7 fights: one mapanim 131 per tile of the blast square]. */
  explosionTile: 131,
  totemProjectile: 2687,
} as const;

/** Land spotanim delay, cycles (sol.md 3). */
export const LAND_SPOT_DELAY = 15;
/** Sand beam mapanim delay, cycles (sol.md 5.2). */
export const SAND_BEAM_DELAY = 30;
/** Grapple seq packet delay, cycles (sol.md 6.2). */
export const GRAPPLE_SEQ_DELAY = 30;

/** Synth sounds: land 3825 (sol.md 3), laser fire 8230 (7), Volatility explosion 7992 [REC rsprox-4140 t1220]. */
export const SOUND = { land: 3825, laser: 8230, explosion: 7992 } as const;

/** Locs (sol.md 1, 2, 8, 10). Shield ring ids 50753-50758 are spread over the 48 tiles; the per-tile id is UNVERIFIED. */
export const LOC = {
  throne: 52514,
  sand: 50746,
  pool: 50743,
  shields: [50753, 50754, 50755, 50756, 50757, 50758] as const,
  reward: 50741,
} as const;

// ---- arena (sol.md 2) ----

export const ARENA = { x0: 1818, x1: 1831, y0: 3100, y1: 3113 } as const;

/** The 192 walkable tiles: the 14x14 square minus its 4 corners. */
export function inArena(x: number, y: number): boolean {
  if (x < ARENA.x0 || x > ARENA.x1 || y < ARENA.y0 || y > ARENA.y1) return false;
  const cx = x === ARENA.x0 || x === ARENA.x1;
  const cy = y === ARENA.y0 || y === ARENA.y1;
  return !(cx && cy);
}

export function arenaTiles(): Tile[] {
  const out: Tile[] = [];
  for (let y = ARENA.y0; y <= ARENA.y1; y++) for (let x = ARENA.x0; x <= ARENA.x1; x++) if (inArena(x, y)) out.push(t(x, y));
  return out;
}

/** The 48 shield_combatant loc tiles added on Sol's spawn tick (sol.md 2), with a rotation facing the arena (UNVERIFIED). */
export function shieldRing(): { tile: Tile; rotation: number }[] {
  const out: { tile: Tile; rotation: number }[] = [];
  for (let y = 3101; y <= 3112; y++) {
    out.push({ tile: t(1817, y), rotation: 2 });
    out.push({ tile: t(1832, y), rotation: 0 });
  }
  for (let x = 1819; x <= 1830; x++) {
    out.push({ tile: t(x, 3099), rotation: 1 });
    out.push({ tile: t(x, 3114), rotation: 3 });
  }
  return out;
}

export const THRONE_TILE = t(1823, 3123);
export const SOL_LAND = t(1823, 3108);
export const PLAYER_START = t(1825, 3103);
/** Sol lands facing (1825,3106) = south; JAU 0 = south. */
export const LAND_ORIENTATION = 0;
export const LAND_FACE = t(1825, 3106);
/** A phase line faces the player's tile; he faces the player again 5 ticks later (5 of 5). */
export const TRANSITION_FACE_TICKS = 5;

// ---- spawn and movement (sol.md 3) ----

/** Ticks from the jump seq: seated npc removed at J+4, Sol added at J+6. */
export const JUMP_REMOVE = 4;
export const JUMP_LAND = 6;
/** First say at land+3, first attack (always Spear 1) at say+2. */
export const LAND_SAY = 3;
export const SAY_ATTACK = 2;
/** Earliest step after an action (ticks after T). Triple: moves from T+0. Phase line: S+5 (53 of 57 first steps, none sooner). */
export const MOVE_LOCK = { spear: 6, shield: 4, grapple: 5, triple: 0, land: 6, transition: 5 } as const;
/** A second step this tick when still farther than this (walk vs run rule UNVERIFIED, sol.md 3). */
export const RUN_DISTANCE = 2;

// ---- regular attacks (sol.md 4) ----

/** Mapanims and the hit land at T+3; the tile is the player's at the end of T+2. */
export const AOE_HIT = 3;
export const AOE_MAX = 44;
/** Typeless, recorded 1..45 (spear) and 3..44 (shield). */
export const AOE_MIN = 1;
/** Mapanim delay = 2 cycles per Chebyshev ring from the centre. */
export const AOE_RING_DELAY = 2;

// ---- cadence (sol.md 5.1) ----

/** [phases 0-1, phases 2-5]. */
export const COOLDOWN = {
  spear: [7, 6],
  shield: [6, 5],
  grapple: [7, 7],
  tripleShort: [12, 11],
  tripleLong: [12, 12],
} as const;
export const TRANSITION_COOLDOWN = 7;

// ---- phases (sol.md 5.2) ----

/** Sol enters phase i + 1 when his hp is below PHASE_HP[i]. */
export const PHASE_HP = [1350, 1125, 750, 375, 150] as const;
export const PHASE_LINES = [
  "Let's start by testing your footwork.",
  "Not bad. Let's try something else...",
  "Impressive. Let's see how you handle this...",
  "You can't win!",
  'Ralos guides my hand!',
  "LET'S END THIS!",
] as const;
export const ENRAGE_PHASE = 5;
/** Verbatim [REC 15 kills: say + chat line]; said the tick after the death seq (13 of 14). */
export const DEATH_LINES = ['A worthy... opponent...', 'My compliments, champion...', 'Your light shines... brightly...', 'Ralos has smiled upon you...'] as const;
export const DEATH_SAY_DELAY = 1;
/** Verbatim [REC 3 player deaths]. */
export const PLAYER_DEATH_LINES = ['Pathetic, really...', 'You had me excited for a moment.', 'Your lack of coordination is concerning.'] as const;

// ---- sand (sol.md 5.2, 8) ----

export const SAND_BEAMS = 6;
/** Sand appears 5 ticks after its beam; transition beams at S+1, so sand at S+6. */
export const SAND_AFTER_BEAM = 5;
/** Beams land within this Chebyshev radius of the player (9x9). */
export const SAND_RADIUS = 4;
/** Enrage: one beam every 3 ticks from S+7. */
export const ENRAGE_SAND_EVERY = 3;
/**
 * Sand on the tile at the end of t-1 (added on t-1 or earlier) -> 6..8 on t, every tick while Sol is alive [REC 15 fights:
 * every such tick splats 6 / 7 / 8 (28 / 18 / 17); the only dry runs come after his death seq].
 */
export const SAND_MIN = 6;
export const SAND_MAX = 8;

// ---- specials (sol.md 5.3, 6) ----

/**
 * Regular attacks between specials: at least 4 in phases 1-2, 3 below 50%; the fight's first after 5 counted from the
 * start. Forced after 11 between specials (max seen 11); the first is never forced (seen after 5..17, 4 of 17 above 11).
 */
export const SPECIAL_MIN_REGULAR = { high: 4, low: 3, first: 5, max: 11 } as const;
/** Ticks between specials: phase 1 >= 38, phases 2-5 >= 29. */
export const SPECIAL_MIN_TICKS = { phase1: 38, later: 29 } as const;
/** Chance a regular slot becomes a special once the minimums pass (UNVERIFIED model, sol.md 5.3). */
export const SPECIAL_CHANCE = 1 / 3;

/** Triple hits (ticks after T) and fixed damage (sol.md 6.1). */
export const TRIPLE = {
  short: { seq: SEQ.tripleShort, spot: SPOT.tripleShort, offsets: [3, 6, 9], damage: [15, 25, 35] },
  long: { seq: SEQ.tripleLong, spot: SPOT.tripleLong, offsets: [3, 6, 10], damage: [15, 30, 45] },
} as const;
/** As the game sends it (sol.md 6); the chat box renders the tag. */
export const EAGER_MESSAGE = "<col=ff3045>Sol Heredit doesn't take kindly to your eager prayer.</col>";
/** Grapple messages, verbatim [REC]: perfect parry (9), defend (1), grab (16: item name, or the part on an empty slot). */
export const PARRY_MESSAGE = "<col=229628>You perfectly parry Sol Heredit's grapple!";
export const defendMessage = (part: string): string => `<col=229628>You successfully defend your ${part} from Sol Heredit's grapple!</col>`;
export const grabMessage = (item: string): string =>
  `<col=ff3045>Sol Heredit grabs hold of your <col=00e6e6>${item}</col> <col=ff3045>and deals massive damage!</col>`;
/** [REC 16 kills] the count is red. */
export const killCountMessage = (n: number): string => `Your Sol Heredit kill count is: <col=ff0000>${n}</col>.`;
export const INJURED_MESSAGE = "You've been injured and can't use that prayer!";

/** Grapple calls, the equipment slot that defends it and the worn-items component (sol.md 6.2; feet UNVERIFIED). */
export const GRAPPLE_CALLS: readonly { readonly slot: EquipSlot; readonly part: string; readonly name: string; readonly call: string; readonly component: number }[] = [
  { slot: 'body', part: 'BODY', name: 'Body', call: "I'LL CRUSH YOUR BODY!", component: 19 },
  { slot: 'cape', part: 'BACK', name: 'Back', call: "I'LL BREAK YOUR BACK!", component: 16 },
  { slot: 'hands', part: 'HANDS', name: 'Hands', call: "I'LL TWIST YOUR HANDS OFF!", component: 22 },
  { slot: 'legs', part: 'LEGS', name: 'Legs', call: "I'LL BREAK YOUR LEGS!", component: 21 },
  { slot: 'feet', part: 'FEET', name: 'Feet', call: "I'LL CUT YOUR FEET OFF!", component: 23 },
];
/** Defend clicks on T+1..T+3, perfect parry on T+4; the hit (if not defended) on T+4. */
export const GRAPPLE_RESOLVE = 4;
export const GRAPPLE_MAX = 44;
/** The player's next attack within 5 ticks of a perfect parry hits max. */
export const PARRY_BUFF_TICKS = 5;
export const GRAPPLE_VARBIT = 9800;

// ---- crystals (sol.md 7) ----

export type Edge = 'north' | 'south' | 'west' | 'east';
/** An edge's index into SPOT.crystalCharge / crystalAttack [REC 1195-1197: 2689 / 2693 from north crystals, 2690 east, 2691 south, 2692 west]. */
export const EDGE_BEAM: Readonly<Record<Edge, number>> = { north: 0, east: 1, south: 2, west: 3 };
/** Beam and impact height [REC: every crystal mapanim]. */
export const LASER_HEIGHT = 128;
/** Spawn tiles per edge. */
export const CRYSTAL_SPAWNS: Readonly<Record<Edge, readonly Tile[]>> = {
  north: [t(1819, 3113), t(1820, 3113), t(1821, 3113)],
  south: [t(1819, 3100), t(1820, 3100), t(1821, 3100)],
  west: [t(1818, 3101), t(1818, 3102), t(1818, 3103)],
  east: [t(1831, 3101), t(1831, 3102), t(1831, 3103)],
};
/** Crawl span along each edge (the row or column inside the corners). */
export const EDGE_SPAN = { min: 1819, max: 1830, minY: 3101, maxY: 3112 } as const;
export const CRYSTAL_CRAWL_EVERY = 2;
/** Charge to charge: phases 1-4 30..48, enrage 11..19. */
export const LASER_CYCLE = { normal: [30, 48], enrage: [11, 19] } as const;
/**
 * A new crystal's first charge comes no sooner than this after its spawn [REC: the fight's first crystal +8 in 18 of
 * 20 (+9, +10 once); a later crystal never charges sooner than +8 (45 of 45) and exactly +8 in 14, so the running
 * cycle is pushed back to spawn + 8 when it would come earlier].
 */
export const FIRST_CHARGE = 8;
export const LASER_FIRE = 4;
export const LASER_CHARGE_DELAY = 3;
export const LASER_MIN = 65;
export const LASER_MAX = 75;
/** Crystal removal after Sol dies, ticks (UNVERIFIED). */
export const CRYSTAL_DESPAWN = 2;

// ---- death (sol.md 10) ----

export const DESPAWN_AFTER_DEATH = 9;

// ---- modifiers (sol.md 9) ----

export const RELENTLESS_BONUS = [0, 1, 3, 6] as const;
export const BLASPHEMY_DRAIN = [0, 0.2, 0.4, 0.6] as const;
export const DOOM_LIMIT = [0, 15, 10, 5] as const;
export const FRAILTY_HP = [0, 0.1, 0.2, 0.4] as const;
export const MYOPIA_RANGE = [0, 2, 4, 6] as const;
/** Volatility: the blast square reaches size/2 + tier tiles from the centre [REC: 7x7 and 9x9 tile sets]. */
export const VOLATILITY_MIN = 15;
/** Recorded blast splats 15, 17, 20 (n 3); the max is UNVERIFIED. */
export const VOLATILITY_MAX = 20;
/** Totem: spawns at Sol SW - (1,1) when he drops below 750, attacks every 6 ticks, heals +75 six ticks later. */
export const TOTEM = { hp: 750, every: 6, heal: 75, travel: 6, respawn: 200 } as const;
/** Bees: first swarm at land+8 on (1820,3112) [REC official]; 1 tile per 12 ticks, up to 10 per tick beneath, respawn 30 s [WIKI]. */
export const BEES = { first: 8, tile: t(1820, 3112), moveEvery: 12, max: 10, respawn: 50 } as const;
/** Solarflare orbs [REC]; the orbit and damage are UNVERIFIED (sol.md 9). */
export const FLARE_TILES: readonly Tile[] = [t(1823, 3105), t(1823, 3108), t(1826, 3105), t(1826, 3108)];

export const TIERS = ['Off', 'I', 'II', 'III'] as const;
export function tierOf(v: unknown): 0 | 1 | 2 | 3 {
  const i = TIERS.indexOf(v as (typeof TIERS)[number]);
  return (i < 0 ? 0 : i) as 0 | 1 | 2 | 3;
}

// ---- npc stats ----

/** Wiki Sol Heredit (sol.md 1). */
export const SOL_COMBAT: NpcCombat = {
  hitpoints: 1500,
  attack: 350,
  strength: 400,
  defence: 200,
  ranged: 350,
  magic: 300,
  defenceBonus: { stab: 65, slash: 5, crush: 30, magic: 750, ranged: 825 },
  attackBonus: 250,
  attackSpeed: 7,
};

/** Adds never fight back with numbers the engine rolls; 1 hp so they can be killed. */
export const ADD_COMBAT: NpcCombat = {
  hitpoints: 1, attack: 1, strength: 1, defence: 1, ranged: 1, magic: 1,
  defenceBonus: { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 }, attackBonus: 0, attackSpeed: 6,
};

export function solSpawn(tile: Tile, hp = SOL_COMBAT.hitpoints): NpcSpawn {
  return {
    npcId: SOL_ID, name: 'Sol Heredit', combatLevel: 1563, tile, size: 5, standSeq: SEQ.stand, walkSeq: SEQ.walk,
    orientation: LAND_ORIENTATION, combat: { ...SOL_COMBAT, hitpoints: hp }, boss: true,
  };
}

export function addSpawn(npcId: number, name: string, tile: Tile, size: number, standSeq: number): NpcSpawn {
  return { npcId, name, combatLevel: 0, tile, size, standSeq, walkSeq: standSeq, orientation: 0, combat: ADD_COMBAT };
}

/** Stage embed: the seqs it appears / leaves with (cache seqtypes 10877 NPC_COLOSSI_FINALBOSS_01_ARENA_LAND, 10888 NPC_COLOSSI_FINALBOSS_01_DEATH). */
export const STAGE_SEQ = { spawn: 10877, despawn: 10888 } as const;
