// Stage embed arenas for `npc:<id>` slots (docs/embed.md "Arenas"): where each boss stands in its own lair. Bosses
// with an encounter take its arena (tile, planes, side and regions as `arenaOf` finds them, `enc` names it);
// instanced lairs are the map copy the instance is built from (recordings carry those template tiles).
// Every entry is checked against the cache by stageNpcArenas.net.test.ts.

import type { Tile } from '../shared';
import { arenaAround, type StageArena } from './stageArena';

/** Where an npc boss stands in its lair. */
export interface NpcArenaSpot {
  /** The boss's SW tile. */
  readonly tile: Tile;
  /** Planes the fight draws (every plane under them is drawn too). */
  readonly planes: readonly number[];
  /** The side players fight from: 0 south, 1 west, 2 north, 3 east. */
  readonly view: number;
  /** The patch stays inside these regions' box (the map past them is not the lair or does not exist). */
  readonly regions?: readonly number[];
  /** The encounter whose arena this is, when there is one. */
  readonly enc?: string;
}

const t = (x: number, y: number, plane = 0): Tile => ({ x, y, plane });

/** Npc id -> its lair spot. Sources beside each entry: an encounter id, a recording or a wiki page (oldid). */
export const NPC_ARENAS: Readonly<Record<number, NpcArenaSpot>> = {
  // Abyssal Sire (sleeping form): the abyssal-sire encounter's lair copy; its floor is plane 1 bridge tiles, drawn.
  5887: { tile: t(3107, 4791), planes: [0, 1], view: 0, regions: [12362], enc: 'abyssal-sire' },
  // Artio, Hunter's End: 132 of 156 adds on this tile, replays/community/bosses/OSRS-Callisto-829-rev234-GridMaster;
  // players mostly north of her there. Wiki Artio oldid 15358758 (entrance pin 3116,3679).
  11992: { tile: t(1756, 11538), planes: [0], view: 2 },
  // Nex (and the awakened Nex): the nex encounter.
  11278: { tile: t(2924, 5202), planes: [0], view: 1, regions: [11601], enc: 'nex' },
  // Balance Elemental, Ancient Guthixian Temple: replays/community/quests/OSRS-WhileGuthixSleeps-1696-rev226 (players
  // east of it). Wiki Ancient Guthixian Temple oldid 15404462 (pin 4097,4419).
  13528: { tile: t(4132, 4382), planes: [0], view: 3 },
  // Brutus, and Demonic Brutus in the same pen (wiki Demonic Brutus oldid 15384017: the hard mode is entered at
  // Brutus' gate with an abyssal potato): the brutus encounter.
  15626: { tile: t(3261, 3287), planes: [0], view: 2, regions: [12850, 12851, 13106, 13107], enc: 'brutus' },
  15628: { tile: t(3261, 3287), planes: [0], view: 2, regions: [12850, 12851, 13106, 13107], enc: 'brutus' },
  8195: { tile: t(3220, 9933), planes: [0], view: 1, regions: [12955], enc: 'bryophyta' },
  // Callisto (the older id): Callisto's den, the callisto encounter.
  6503: { tile: t(3356, 10322), planes: [0], view: 2, regions: [13473], enc: 'callisto' },
  // Calvar'ion, Skeletal Tomb: replays/community/skills/slayer/OSRS-Slayer-3403-rev235-GridMaster (8 of 8 adds).
  11993: { tile: t(1886, 11545, 1), planes: [1], view: 0 },
  2054: { tile: t(3260, 3928), planes: [0], view: 0, regions: [12861, 13117], enc: 'chaos-elemental' },
  6619: { tile: t(2979, 3844), planes: [0], view: 2, regions: [11836, 11835], enc: 'chaos-fanatic' },
  2205: { tile: t(2897, 5269), planes: [0], view: 3, regions: [11602], enc: 'zilyana' },
  319: { tile: t(2993, 4254, 2), planes: [2], view: 1, regions: [11842], enc: 'corporeal-beast' },
  6618: { tile: t(2977, 3702), planes: [0], view: 3, regions: [11833, 11834], enc: 'crazy-archaeologist' },
  // Crystalline Hunllef: the crystalline-hunllef encounter (its id 9022; 9021 is the same boss's other form).
  9021: { tile: t(1910, 5686, 1), planes: [1], view: 0, regions: [7512], enc: 'crystalline-hunllef' },
  // The three Dagannoth Kings share their lair, each on its own spawn tile: Rex from the dagannoth-kings encounter,
  // Prime (129 of 180 adds) and Supreme (132 of 187) from replays/community/bosses/OSRS-DagannothKings-3433-rev235-
  // GridMaster and the other DK recordings, each seen from the side players stand on most there.
  2267: { tile: t(2913, 4445), planes: [0], view: 1, regions: [11589], enc: 'dagannoth-kings' },
  2266: { tile: t(2911, 4451), planes: [0], view: 0, regions: [11589] },
  2265: { tile: t(2906, 4448), planes: [0], view: 3, regions: [11589] },
  7806: { tile: t(3683, 3706), planes: [0], view: 2, regions: [14649, 14650], enc: 'deranged-archaeologist' },
  5779: { tile: t(1759, 5189), planes: [0], view: 0, regions: [6992, 6993], enc: 'giant-mole' },
  // Grotesque Guardians (Dusk): the grotesque-guardians encounter's rooftop; Dusk's own spawn tile (40 adds in the
  // indexed recordings), seen from the side players stand on most there (north).
  7888: { tile: t(1694, 4575), planes: [0, 1], view: 2, regions: [6727], enc: 'grotesque-guardians' },
  // Hallowed Sepulchre grand coffin: wiki Grand Hallowed Coffin oldid 15416960 (pin 2272,5853), the middle of a
  // 7x7 dais in a pillared hall whose open end is south (cache map).
  12111: { tile: t(2272, 5853), planes: [0], view: 0 },
  8583: { tile: t(1246, 10086), planes: [0], view: 0, regions: [5021], enc: 'hespori' },
  3129: { tile: t(2925, 5322, 2), planes: [2], view: 2, regions: [11603], enc: 'kril' },
  239: { tile: t(2269, 4697), planes: [0], view: 0, regions: [9033], enc: 'kbd' },
  494: { tile: t(2280, 10036), planes: [0], view: 0, regions: [9116], enc: 'kraken' },
  8633: { tile: t(2717, 4319, 1), planes: [1], view: 0, regions: [10819], enc: 'mimic' },
  // Moons of Peril (Blood Moon): the moons encounter's 5x5 at 1390,9630; the slot's def is size 1, so its tile is
  // that footprint's centre.
  13011: { tile: t(1392, 9632), planes: [0], view: 2, regions: [5526], enc: 'moons' },
  9425: { tile: t(3870, 9949, 3), planes: [0, 1, 2, 3], view: 0, regions: [15515], enc: 'nightmare' },
  7416: { tile: t(3092, 9799), planes: [0], view: 2, regions: [12441], enc: 'obor' },
  12077: { tile: t(2844, 4258), planes: [0], view: 3, regions: [11330], enc: 'phantom-muspah' },
  // Royal Titans (Branda): the royal-titans encounter.
  12596: { tile: t(2906, 9566), planes: [0], view: 2, regions: [11669], enc: 'royal-titans' },
  6615: { tile: t(3231, 10339), planes: [0], view: 0, regions: [12961], enc: 'scorpia' },
  14860: { tile: t(3178, 8874), planes: [0], view: 1, regions: [12682], enc: 'shellbane-gryphon' },
  7286: { tile: t(2272, 5669), planes: [0], view: 0, regions: [9048], enc: 'skotizo' },
  // Spindel, Silk Chasm: replays/community/bosses/OSRS-Venenatis-3366-rev235-GridMaster (29 of 41 adds).
  11998: { tile: t(1629, 11546, 2), planes: [2], view: 0 },
  // Tempoross: the fight's template copy, 58 of 58 adds on this tile, replays/community/bosses/OSRS-Nightmare-552-
  // rev227-LeaguesV and two more; players north of it, on plane 1 bridge tiles. Wiki Tempoross oldid 15424375
  // (cove pin 3035,2850).
  10572: { tile: t(3043, 2973), planes: [0, 1], view: 2 },
  499: { tile: t(2360, 9452), planes: [0], view: 3, regions: [9363, 9619], enc: 'smoke-devil' },
  // Venenatis (the older id): the venenatis encounter.
  6504: { tile: t(3421, 10202, 2), planes: [2], view: 2, regions: [13727], enc: 'venenatis' },
  6611: { tile: t(3294, 10201, 1), planes: [1], view: 2, regions: [13215], enc: 'vetion' },
  // Wintertodt (Pyromancer): the south-east brazier's pyromancer, 22 of 32 adds, replays/community/minigames/
  // OSRS-Wintertodt-3254-rev233; players south of him. Wiki Pyromancer oldid 15239732 (pin 1630,4009). The camp
  // floor and braziers are plane 1 bridge tiles.
  7371: { tile: t(1641, 3996), planes: [0, 1], view: 0 },
  9049: { tile: t(3031, 6048), planes: [0], view: 2, regions: [12126], enc: 'zalcano' },
};

/** The arena of an `npc:<id>` slot standing `size` tiles, or null for an npc the table does not place. */
export function npcArenaOf(npcId: number, size: number): StageArena | null {
  const s = NPC_ARENAS[npcId];
  return s ? arenaAround(s.tile, size, s.planes, s.view, s.regions) : null;
}
