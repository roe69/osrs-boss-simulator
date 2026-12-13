// Combat stats of the sim's bosses and their adds, per npc form (docs/combat.md 5). Levels are the cache npc
// def's (ops 74..79, cache 2746); bonuses, max hits and speeds are server values from the wiki infoboxes, which
// the cache does not carry. Sources per row: [W page oldid] as fetched 2026-10-28.

import type { NpcCombat, RangedDefence } from './engine';

export interface NpcStatRow {
  readonly name: string;
  readonly hitpoints: number;
  readonly attack: number;
  readonly strength: number;
  readonly defence: number;
  readonly ranged: number;
  readonly magic: number;
  /** Attack bonus per style; absent = not on the wiki (keep the encounter's). */
  readonly attackBonuses?: { readonly melee: number; readonly ranged: number; readonly magic: number };
  readonly defenceBonus?: { readonly stab: number; readonly slash: number; readonly crush: number; readonly magic: number; readonly ranged: number };
  readonly rangedDefence?: RangedDefence;
  /** Wiki max hit per attack style (data for the encounter's HitSpec; the engine does not apply it). */
  readonly maxHit: { readonly melee?: number; readonly ranged?: number; readonly magic?: number; readonly typeless?: number };
  readonly attackSpeed?: number;
  /** Lowest Defence level drains reach; absent = 0. */
  readonly defenceFloor?: number;
  /** Infobox Immunities, poison 100% resistance (fetched 2026-10-30, Ocellus 15385501); absent = 0%, poisonable. */
  readonly immunePoison?: boolean;
  /**
   * Infobox Immunities, venom "100% resistance" or "Converts to poison": venomNpc poisons it at severity 26 instead,
   * unless it is poison immune too [W Poison 15421204 note 5]; absent = venomable.
   */
  readonly immuneVenom?: boolean;
  /** Infobox flat armour [W Flat_armour 15428520]: data for the encounter's NpcCombat.flatArmour (not filled in). */
  readonly flatArmour?: number;
  /**
   * Infobox elemental weakness: standard elemental spells of this element get +percent% accuracy and
   * floor(base max x percent / 100) damage [W Elemental_weakness 15424726]; absent = none.
   */
  readonly weakness?: { readonly element: 'air' | 'water' | 'earth' | 'fire'; readonly percent: number };
}

/** Rows list rangedDefence only where the three differ; absent = defenceBonus.ranged for all three. */
const NO_DEF = { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 } as const;

/** [W TzTok-Jad 15373735]: magic attack +60, all defence 0. */
const TZTOK_JAD: NpcStatRow = {
  name: 'TzTok-Jad', hitpoints: 250, attack: 640, strength: 960, defence: 480, ranged: 960, magic: 480,
  attackBonuses: { melee: 0, ranged: 0, magic: 60 }, defenceBonus: NO_DEF,
  maxHit: { melee: 97, ranged: 97, magic: 95 }, attackSpeed: 8, immuneVenom: true,
};
/** [W JalTok-Jad 15316953]: magic +100, ranged +80 (magic strength +75 does not change the listed max). */
const JALTOK_JAD: NpcStatRow = {
  name: 'JalTok-Jad', hitpoints: 350, attack: 750, strength: 1020, defence: 480, ranged: 1020, magic: 510,
  attackBonuses: { melee: 0, ranged: 80, magic: 100 }, defenceBonus: NO_DEF,
  maxHit: { melee: 113, ranged: 113, magic: 113 }, attackSpeed: 8, immunePoison: true,
};
/** Inferno Yt-HurKot: levels [CACHE]; bonuses are not in the wiki text read (left to the encounter). */
const INFERNO_HURKOT: NpcStatRow = {
  name: 'Yt-HurKot', hitpoints: 90, attack: 165, strength: 125, defence: 100, ranged: 150, magic: 150,
  maxHit: { melee: 18 }, attackSpeed: 4,
};

/** Poison and venom immune (infobox 100% resistance to both). */
const IMM = { immunePoison: true, immuneVenom: true } as const;

export const NPC_STATS: { readonly [npcId: number]: NpcStatRow } = {
  3127: TZTOK_JAD,
  /** [W Yt-HurKot 15363464] Fight Caves form. */
  3128: {
    name: 'Yt-HurKot', hitpoints: 60, attack: 140, strength: 100, defence: 60, ranged: 120, magic: 120,
    attackBonuses: { melee: 0, ranged: 0, magic: 0 }, defenceBonus: { stab: 0, slash: 0, crush: 0, magic: 100, ranged: 100 },
    maxHit: { melee: 14 }, attackSpeed: 4,
  },
  7700: JALTOK_JAD,
  7704: JALTOK_JAD,
  10623: JALTOK_JAD,
  7701: INFERNO_HURKOT,
  7705: INFERNO_HURKOT,
  10624: INFERNO_HURKOT,
  /**
   * [W TzKal-Zuk 15316929]: magic and ranged attack +550 each (melee attack 0); one typeless roll averaging the
   * ranged and magic rolls, damage 0..148 (Mod Ash, 10 July 2022 and 27 September 2023).
   */
  7706: {
    name: 'TzKal-Zuk', hitpoints: 1200, attack: 350, strength: 600, defence: 260, ranged: 400, magic: 150,
    attackBonuses: { melee: 0, ranged: 550, magic: 550 }, defenceBonus: { stab: 0, slash: 0, crush: 0, magic: 350, ranged: 100 },
    maxHit: { typeless: 148 }, attackSpeed: 10, immunePoison: true,
  },
  /** [W Ancestral_Glyph 15350504]. */
  7707: { name: 'Ancestral Glyph', hitpoints: 600, attack: 1, strength: 1, defence: 50, ranged: 1, magic: 0, maxHit: {} },
  /** [W Jal-MejJak 15316954]: rocks 5..10 that roll no accuracy. */
  7708: {
    name: 'Jal-MejJak', hitpoints: 75, attack: 1, strength: 1, defence: 100, ranged: 1, magic: 1,
    attackBonuses: { melee: 0, ranged: 0, magic: 0 }, defenceBonus: NO_DEF, maxHit: { typeless: 10 }, attackSpeed: 3, immunePoison: true,
  },
  /** [W Jal-Xil 15316952]: ranged attack +40. */
  7702: {
    name: 'Jal-Xil', hitpoints: 125, attack: 140, strength: 180, defence: 60, ranged: 250, magic: 90,
    attackBonuses: { melee: 0, ranged: 40, magic: 0 }, defenceBonus: NO_DEF, maxHit: { ranged: 46, melee: 19 }, attackSpeed: 4,
  },
  /** [W Jal-Zek 15363202]: magic attack +80. */
  7703: {
    name: 'Jal-Zek', hitpoints: 220, attack: 370, strength: 510, defence: 260, ranged: 510, magic: 300,
    attackBonuses: { melee: 0, ranged: 0, magic: 80 }, defenceBonus: NO_DEF, maxHit: { magic: 70, melee: 52 }, attackSpeed: 4,
  },
  /**
   * [W Ocellus 15383967] phase 1 (hp for 1-2 players; the encounter scales it). Defence drains stop at 60% of
   * base, 129 (21 October 2026 hotfix; P3 150, P2 0).
   */
  16674: {
    name: 'Ocellus', hitpoints: 2500, attack: 1, strength: 1, defence: 215, ranged: 250, magic: 350,
    attackBonuses: { melee: 1, ranged: 150, magic: 150 }, defenceBonus: { stab: 150, slash: 95, crush: 60, magic: 100, ranged: 50 },
    rangedDefence: { light: 50, standard: 135, heavy: 50 }, maxHit: { magic: 24, ranged: 24 }, attackSpeed: 5, defenceFloor: 129, immunePoison: true,
  },
  /**
   * Phase 2. The cache def decodes with the P3 levels, and the recorded HUD base hp (varbit 6100) jumps at the
   * P1 -> P2 transform by the factor 5250 / 2500 (3630 -> 7610, 5730 -> 12020 x2 fights): P2 shares the P3/P4
   * pool and levels, not the wiki's 1000 hp P2 row. Defence bonuses are the wiki P2 row (UNVERIFIED).
   */
  16675: {
    name: 'Ocellus', hitpoints: 5250, attack: 325, strength: 250, defence: 250, ranged: 300, magic: 300,
    attackBonuses: { melee: 0, ranged: 0, magic: 0 }, defenceBonus: { stab: 150, slash: 120, crush: 10, magic: 100, ranged: 110 },
    rangedDefence: { light: 100, standard: 110, heavy: 80 }, maxHit: { magic: 24, ranged: 24 }, immunePoison: true,
  },
  /** [W Ocellus 15383967] phases 3 and 4 (the cache combat level 1197, the wiki 1601). */
  16677: {
    name: 'Ocellus', hitpoints: 5250, attack: 325, strength: 250, defence: 250, ranged: 300, magic: 300,
    attackBonuses: { melee: 150, ranged: 0, magic: 350 }, defenceBonus: { stab: 150, slash: 100, crush: 30, magic: 200, ranged: 250 },
    maxHit: { magic: 24, ranged: 24 }, attackSpeed: 6, defenceFloor: 150, immunePoison: true,
  },
  /** [W Sol_Heredit 15379686]: melee attack +250, ranged +150. */
  12821: {
    name: 'Sol Heredit', hitpoints: 1500, attack: 350, strength: 400, defence: 200, ranged: 350, magic: 300,
    attackBonuses: { melee: 250, ranged: 150, magic: 0 }, defenceBonus: { stab: 65, slash: 5, crush: 30, magic: 750, ranged: 825 },
    maxHit: { typeless: 44 }, immunePoison: true,
  },
  /** [W Xarpus 15315550] combat form, normal / entry / hard (hp scales with the party; the encounter sets it). */
  8340: XARPUS(5000, 250, 220, 100, 160),
  10768: XARPUS(3400, 100, 80, 50, 100),
  10772: XARPUS(6000, 200, 220, 100, 160),
  // Rows below carry levels, max hits and poison immunity only (bonuses stay the encounter's data.ts); infobox
  // Immunities "Poison 100% resistance", fetched 2026-12-10. Venom resistance and the elemental weakness (its
  // element from the page's update history or the Elemental_weakness 15424726 lists) are the same infoboxes.
  /** [W Cerberus 15419104]. */
  5862: { ...IMMUNE('Cerberus', 600, 220, 220, 100, 220, 220, { melee: 23, ranged: 23, magic: 23 }, 6), ...WEAK('water', 40, true) },
  /** [W Kree'arra 15410457]. */
  3162: { ...IMMUNE("Kree'arra", 255, 300, 200, 260, 380, 200, { melee: 25, ranged: 69, magic: 21 }, 3), ...WEAK('air', 30, true) },
  /** [W Sarachnis 15398565]. */
  8713: { ...IMMUNE('Sarachnis', 400, 200, 240, 150, 300, 150, { melee: 31, ranged: 31 }, 4), ...WEAK('fire', 40, true) },
  /** [W Amoxliatl 15401516] (the unstable ice 13688 has no immunity listed). */
  13685: { ...IMMUNE('Amoxliatl', 520, 0, 0, 80, 0, 170, { magic: 22, typeless: 34 }, 8), ...WEAK('fire', 30, true), flatArmour: -2 },
  /** [W The_Hueycoatl 15383996]: head, shielded head, tail and body share levels; max hit 14 (infobox). */
  14009: { ...IMMUNE('The Hueycoatl', 2500, 150, 50, 125, 50, 50, { typeless: 14 }), ...WEAK('earth', 60, true) },
  14011: { ...IMMUNE('The Hueycoatl', 2500, 150, 50, 125, 50, 50, { typeless: 14 }), ...WEAK('earth', 60, true) },
  14014: { ...IMMUNE('Hueycoatl tail', 300, 150, 50, 125, 50, 50, { typeless: 14 }), ...WEAK('earth', 60, true) },
  14017: { ...IMMUNE('Hueycoatl body', 250, 150, 50, 125, 50, 50, { typeless: 14 }), ...WEAK('earth', 60, true) },
  /** [W Bork 15419408]. */
  16640: { ...IMMUNE('Bork', 1650, 200, 200, 300, 200, 90, { melee: 52 }), ...WEAK('earth', 40, true) },
  /** [W Dreadnoth_the_Jellied 15419411] (venom "?" on the page; the Jelly's lists no immunity). */
  16665: { ...IMMUNE('Dreadnoth the Jellied', 2100, 280, 285, 125, 250, 220, { melee: 45 }, 4), ...WEAK('fire', 85, false) },
  /** [W Xarth 15424371]. */
  16684: { ...IMMUNE('Xarth', 2450, 250, 225, 170, 220, 350, { melee: 34, ranged: 34, magic: 36 }, 4), ...WEAK('water', 85, true) },
  // Rows below: cache levels (att, def, str, hp, rng, mag; the Chambers of Xeric npcs carry 1s, the raid scales
  // them and each encounter's data.ts holds its numbers), no max hits; immunities and weaknesses from the wiki
  // infoboxes as each boss doc cites them (fetched 2026-12-10).
  // Chambers of Xeric: Tekton 7540-7545, Vasa 7566-7568, Vanguards 7525-7529, Muttadiles 7562-7563, Vespula and her
  // portal and soldiers, Lizardman shamans 7573-7574.
  ...cacheRows([7540, 7541, 7542, 7545], 'Tekton', [1, 1, 1, 1, 1, 1], IMM),
  ...cacheRows([7543, 7544], 'Tekton (enraged)', [1, 1, 1, 1, 1, 1], IMM),
  ...cacheRows([7566, 7567], 'Vasa Nistirio', [1, 1, 1, 1, 1, 1], IMM),
  7568: cacheRow('Glowing crystal', [1, 1, 1, 1, 1, 1], IMM),
  ...cacheRows([7525, 7526, 7527, 7528, 7529], 'Vanguard', [1, 1, 1, 1, 1, 1], IMM),
  ...cacheRows([7562, 7563], 'Muttadile', [1, 1, 1, 1, 1, 1], IMM),
  ...cacheRows([7530, 7531, 7532], 'Vespula', [1, 1, 1, 1, 1, 1], { ...IMM, ...WEAK('fire', 50, true) }),
  7533: cacheRow('Abyssal portal', [1, 1, 1, 1, 1, 1], IMM),
  ...cacheRows([7538, 7539], 'Vespine soldier', [1, 1, 1, 1, 1, 1], IMM),
  ...cacheRows([7573, 7574], 'Lizardman shaman', [1, 1, 1, 1, 1, 1], IMM),
  // Theatre of Blood: the Maiden (normal / hard forms, Matomenos, blood spawns), Bloat, Nylocas Vasilias, Sotetseg.
  ...cacheRows([8360, 8361, 8362, 8363, 8364, 8365, 10822, 10823, 10824, 10825, 10826, 10827], 'The Maiden of Sugadinti', [350, 200, 350, 3500, 350, 350], IMM),
  ...cacheRows([8366, 10828], 'Nylocas Matomenos', [100, 100, 100, 100, 100, 100], IMM),
  ...cacheRows([8367, 10829], 'Blood spawn', [1, 0, 1, 120, 1, 0], IMM),
  8359: cacheRow('Pestilent Bloat', [250, 100, 340, 2000, 180, 150], IMM),
  10813: cacheRow('Pestilent Bloat', [250, 100, 340, 2400, 180, 150], IMM),
  ...cacheRows([8354, 8355, 8356, 8357], 'Nylocas Vasilias', [400, 50, 350, 2500, 350, 50], { ...IMM, ...WEAK('fire', 15, true) }),
  ...cacheRows([8387, 8388], 'Sotetseg', [250, 200, 250, 4000, 250, 250], IMM),
  ...cacheRows([10867, 10868], 'Sotetseg', [350, 200, 250, 4000, 250, 250], IMM),
  // Tombs of Amascut: Akkha, Ba-Ba, Kephri.
  ...cacheRows([11789, 11790, 11791, 11792, 11793, 11794, 11795], 'Akkha', [100, 80, 140, 400, 100, 100], IMM),
  ...cacheRows([11778, 11780], 'Ba-Ba', [150, 80, 160, 380, 0, 100], IMM),
  11779: cacheRow('Ba-Ba', [200, 100, 220, 380, 0, 100], IMM),
  ...cacheRows([11719, 11720], 'Kephri', [0, 80, 0, 150, 0, 125], { ...IMM, ...WEAK('fire', 40, true) }),
  11721: cacheRow('Kephri', [0, 80, 0, 80, 0, 125], { ...IMM, ...WEAK('fire', 40, true) }),
  // God Wars Dungeon: Nex and her four mages, Commander Zilyana, K'ril and his bodyguards, Kree'arra's bodyguards.
  ...cacheRows([11278, 11279, 11280, 11281, 11282], 'Nex', [315, 260, 200, 3400, 350, 230], IMM),
  ...cacheRows([11283, 11284, 11285, 11286], 'Nex mage', [1, 200, 1, 500, 1, 200], IMM),
  2205: cacheRow('Commander Zilyana', [280, 300, 196, 255, 250, 300], IMM),
  3129: cacheRow("K'ril Tsutsaroth", [340, 270, 300, 255, 1, 200], { ...IMM, ...WEAK('water', 30, true) }),
  3130: cacheRow('Tstanon Karlak', [124, 125, 118, 142, 50, 50], WEAK('water', 40, false)),
  3131: cacheRow("Zakl'n Gritch", [83, 127, 76, 150, 150, 50], WEAK('water', 40, false)),
  3132: cacheRow('Balfrug Kreeyath', [115, 153, 60, 161, 1, 150], WEAK('water', 25, false)),
  3163: cacheRow('Wingman Skree', [80, 160, 50, 121, 100, 150], WEAK('air', 30, false)),
  3164: cacheRow('Flockleader Geerin', [80, 175, 80, 132, 150, 50], WEAK('air', 30, false)),
  3165: cacheRow('Flight Kilisa', [124, 175, 118, 133, 169, 50], WEAK('air', 30, false)),
  // Other bosses.
  // Venom "Converts to poison" (immuneVenom) for the DKs, the Mole, the gorillas, the Kalphite Queen, the Chaos
  // Elemental, Jad, Kraken and Moia: [W Venom 15403615 "non-raid bosses immune to venom but susceptible to poison"].
  2265: cacheRow('Dagannoth Supreme', [255, 128, 255, 255, 254, 255], WEAK('earth', 35, true)),
  2266: cacheRow('Dagannoth Prime', [255, 255, 255, 255, 0, 254], WEAK('earth', 35, true)),
  2267: cacheRow('Dagannoth Rex', [255, 255, 255, 255, 255, 0], WEAK('earth', 35, true)),
  5779: cacheRow('Giant Mole', [200, 200, 200, 200, 1, 200], WEAK('earth', 50, true)),
  7286: cacheRow('Skotizo', [240, 200, 250, 450, 1, 280], { ...IMM, ...WEAK('water', 40, true) }),
  7287: cacheRow('Reanimated demon spawn', [80, 71, 70, 85, 1, 1], IMM),
  7296: cacheRow('Dark Ankou', [100, 100, 70, 60, 1, 1], IMM),
  ...cacheRows([7288, 7290, 7292, 7294], 'Awakened Altar', [1, 1, 1, 100, 1, 1], IMM),
  ...cacheRows([7289, 7291, 7293, 7295], 'Altar', [1, 1, 1, 1, 1, 1], IMM),
  ...cacheRows([7144, 7145, 7146], 'Demonic gorilla', [205, 200, 195, 380, 195, 195], WEAK('water', 35, true)),
  1672: cacheRow('Ahrim the Blighted', [1, 100, 1, 100, 1, 100], WEAK('air', 50, false)),
  1673: cacheRow('Dharok the Wretched', [100, 100, 100, 100, 1, 1], WEAK('air', 50, false)),
  1674: cacheRow('Guthan the Infested', [100, 100, 100, 100, 1, 1], WEAK('air', 50, false)),
  1675: cacheRow('Karil the Tainted', [1, 100, 1, 100, 100, 1], WEAK('air', 50, false)),
  1676: cacheRow('Torag the Corrupted', [100, 100, 100, 100, 1, 1], WEAK('air', 50, false)),
  1677: cacheRow('Verac the Defiled', [100, 100, 100, 100, 1, 1], WEAK('air', 50, false)),
  7416: cacheRow('Obor', [90, 60, 100, 120, 120, 1], { ...IMM, ...WEAK('earth', 20, true) }),
  8195: cacheRow('Bryophyta', [130, 100, 100, 115, 1, 90], WEAK('fire', 50, false)),
  8194: cacheRow('Growthling', [40, 40, 38, 10, 1, 1], IMM),
  8583: cacheRow('Hespori', [1, 120, 1, 300, 150, 126], { ...IMM, ...WEAK('fire', 100, true) }),
  14860: cacheRow('Shellbane gryphon', [160, 120, 210, 400, 150, 100], { ...IMM, ...WEAK('air', 50, true) }),
  15626: cacheRow('Brutus', [12, 10, 25, 58, 1, 8], WEAK('earth', 25, false)),
  15627: cacheRow('Brutus', [15, 10, 30, 60, 1, 1], WEAK('earth', 25, false)),
  ...cacheRows([963, 965], 'Kalphite Queen', [300, 300, 300, 255, 1, 150], WEAK('fire', 40, true)),
  // Rows each boss doc asks for: Immunities from its own wiki read, weaknesses from Elemental_weakness 15424726
  // (fetched 2026-12-11; percent and element per npc there).
  2054: cacheRow('Chaos Elemental', [270, 270, 270, 250, 270, 270], WEAK('air', 50, true)),
  499: cacheRow('Thermonuclear smoke devil', [230, 360, 220, 240, 310, 1], { ...IMM, ...WEAK('air', 20, true) }),
  ...cacheRows([13599, 13600], 'Tormented Demon', [255, 150, 255, 600, 255, 255], WEAK('water', 30, false)),
  319: cacheRow('Corporeal Beast', [320, 310, 320, 2000, 150, 350], { ...IMM, ...WEAK('earth', 10, true) }),
  6609: cacheRow('Callisto', [350, 225, 300, 1000, 200, 140], { ...IMM, ...WEAK('fire', 30, true) }),
  11992: cacheRow('Artio', [250, 150, 270, 450, 120, 90], IMM),
  6610: cacheRow('Venenatis', [300, 321, 200, 850, 350, 300], { ...IMM, ...WEAK('fire', 40, true) }),
  11998: cacheRow('Spindel', [200, 225, 130, 515, 286, 235], { ...IMM, ...WEAK('fire', 25, true) }),
  6615: cacheRow('Scorpia', [250, 180, 150, 200, 1, 1], WEAK('fire', 35, false)),
  6616: cacheRow("Scorpia's offspring", [1, 1, 1, 2, 30, 1], WEAK('fire', 35, false)),
  6617: cacheRow("Scorpia's guardian", [1, 60, 1, 70, 30, 30], WEAK('fire', 35, false)),
  11246: cacheRow('Revenant maledictus', [106, 90, 126, 1200, 130, 130], IMM),
  7858: cacheRow('Justiciar Zachariah', [500, 100, 250, 320, 1, 180], IMM),
  7859: cacheRow('Derwen', [250, 100, 150, 320, 1, 180], IMM),
  7860: cacheRow('Porazdir', [250, 100, 150, 320, 1, 180], IMM),
  16667: cacheRow('Moia', [1, 195, 1, 1900, 200, 350], WEAK('air', 80, true)), // [W Moia 15419410] venom converts
  16670: cacheRow('Undead binder', [1, 225, 170, 95, 1, 50], WEAK('fire', 80, false)),
  ...cacheRows([16643, 16645, 16647], "Dagon'hai", [1, 100, 1, 640, 260, 290], IMM),
  ...cacheRows([16644, 16646, 16648], "Dagon'hai (weakened)", [1, 100, 1, 7, 260, 290], IMM),
  16650: cacheRow('Imp', [250, 50, 195, 44, 66, 125], WEAK('water', 50, false)),
  ...cacheRows([9021, 9022, 9023], 'Crystalline Hunllef', [240, 240, 240, 600, 240, 240], IMM),
  8633: cacheRow('The Mimic', [185, 120, 120, 230, 1, 60], IMM),
  14779: cacheRow('Gemstone Crab', [1, 1, 1, 300, 1, 1], IMM),
  16212: cacheRow('Wyrd', [250, 180, 250, 1100, 250, 250], IMM),
  // [W Lowerniel_Drakan 15416151] poison / venom 200% resistance, no elemental weakness.
  16204: cacheRow('Lowerniel Drakan', [400, 100, 320, 3000, 320, 320], IMM),
  // Wiki levels (the infobox, not the cache): [W Archive_Guardian 15429633] flying / grounded, [W Inert_Guardian
  // 15429564] the batteries (flat armour -4), [W Kraken 15429704] (venom converts); weaknesses per Elemental_weakness
  // 15424726 (fire 80%, earth 100%, earth 50%).
  16659: cacheRow('Archive Guardian', [250, 260, 240, 550, 280, 250], { ...IMM, ...WEAK('fire', 80, true) }),
  16660: cacheRow('Archive Guardian', [250, 260, 240, 1100, 280, 250], { ...IMM, ...WEAK('fire', 80, true) }),
  16662: cacheRow('Inert Guardian', [1, 50, 1, 150, 1, 50], { ...IMM, ...WEAK('earth', 100, true), flatArmour: -4 }),
  494: cacheRow('Kraken', [1, 1, 1, 255, 1, 1], WEAK('earth', 50, true)),
};

/** A row of cache levels, in the cache's order (attack, defence, strength, hitpoints, ranged, magic). */
function cacheRow(name: string, s: readonly [number, number, number, number, number, number], flags: Partial<NpcStatRow> = {}): NpcStatRow {
  return { name, attack: s[0], defence: s[1], strength: s[2], hitpoints: s[3], ranged: s[4], magic: s[5], maxHit: {}, ...flags };
}

/** The same row for several npc forms. */
function cacheRows(ids: readonly number[], name: string, s: readonly [number, number, number, number, number, number], flags: Partial<NpcStatRow> = {}): Record<number, NpcStatRow> {
  return Object.fromEntries(ids.map((id) => [id, cacheRow(name, s, flags)]));
}

/** An elemental weakness, and venom immunity when the infobox says 100% resistance or "Converts to poison". */
function WEAK(element: NonNullable<NpcStatRow['weakness']>['element'], percent: number, immuneVenom: boolean): Pick<NpcStatRow, 'weakness' | 'immuneVenom'> {
  return { weakness: { element, percent }, ...(immuneVenom ? { immuneVenom } : {}) };
}

/** A poison-immune npc's levels and max hits (bonuses left to the encounter). */
function IMMUNE(
  name: string, hitpoints: number, attack: number, strength: number, defence: number, ranged: number, magic: number,
  maxHit: NpcStatRow['maxHit'], attackSpeed?: number,
): NpcStatRow {
  return { name, hitpoints, attack, strength, defence, ranged, magic, maxHit, ...(attackSpeed ? { attackSpeed } : {}), immunePoison: true };
}

/** Xarpus: attack and strength 1, typeless spits, poison immune; ranged defence by mode. */
function XARPUS(hitpoints: number, defence: number, magic: number, ranged: number, rangedDefence: number): NpcStatRow {
  return {
    name: 'Xarpus', hitpoints, attack: 1, strength: 1, defence, ranged, magic, attackBonuses: { melee: 0, ranged: 0, magic: 0 },
    defenceBonus: { stab: 0, slash: 0, crush: 0, magic: 0, ranged: rangedDefence }, maxHit: { typeless: 11 }, attackSpeed: 4, immunePoison: true,
  };
}

/** Infobox "Attribute" tags the gear and spell rules read; only these two are modelled. */
export type NpcAttribute = 'demon' | 'undead';

const DEMON = ['demon'] as const;
const UNDEAD = ['undead'] as const;
/**
 * Npcs with an attribute (wiki infoboxes fetched 2026-12-10: Duke Sucellus 15429910, Yama, Judge of Yama, Void
 * Flare, Ocellus). The wiki lists none for the other bosses and adds: Jad, Zuk and the Inferno / Caves
 * npcs, Sol Heredit, Xarpus, Verzik, Vardorvis, the Leviathan, the Whisperer. The Great Olm's "Draconic" is not
 * modelled (no rule reads it).
 */
const NPC_ATTRIBUTES: { readonly [npcId: number]: readonly NpcAttribute[] } = {
  12167: DEMON, 12191: DEMON, 12192: DEMON, // Duke Sucellus: asleep, awake, dead
  14176: DEMON, 14179: DEMON, 14180: DEMON, // Yama, Void Flare, Judge of Yama
  16674: DEMON, 16675: DEMON, 16677: DEMON, // Ocellus P1 / P2 / P3-P4
  // Cerberus 15419104, Dreadnoth the Jellied 15419411 and its Jelly 15400501, Xarth 15424371 (fetched 2026-12-10).
  5862: DEMON, 16665: DEMON, 16666: DEMON, 16684: DEMON,
  // K'ril and his bodyguards, Nex's blood reaver, Skotizo and his spawn, demonic gorillas (each boss doc's wiki read).
  3129: DEMON, 3130: DEMON, 3131: DEMON, 3132: DEMON, 11294: DEMON, 7286: DEMON, 7287: DEMON, 7144: DEMON, 7145: DEMON, 7146: DEMON,
  // Undead: Pestilent Bloat, the skeletal mystics, the dark ankou.
  8359: UNDEAD, 10813: UNDEAD, 7604: UNDEAD, 7605: UNDEAD, 7606: UNDEAD, 7296: UNDEAD,
  // Tormented Demon 15387439 (demon), Revenant maledictus (undead; its spectral tag is not modelled).
  13599: DEMON, 13600: DEMON, 11246: UNDEAD,
};

export const npcHasAttribute = (npcId: number, attribute: NpcAttribute): boolean => NPC_ATTRIBUTES[npcId]?.includes(attribute) === true;

export function npcStats(npcId: number): NpcStatRow | undefined {
  return NPC_STATS[npcId];
}

/**
 * The encounter's numbers with the per-style attack bonuses and the ranged defence split filled in from
 * NPC_STATS where the encounter left them out. Levels, hp, defence bonuses and speed stay the encounter's.
 */
export function withNpcStats(npcId: number, combat: NpcCombat): NpcCombat {
  const row = NPC_STATS[npcId];
  if (!row) return combat;
  const attackBonuses = combat.attackBonuses ?? row.attackBonuses;
  const rangedDefence = combat.rangedDefence ?? row.rangedDefence;
  const defenceFloor = combat.defenceFloor ?? row.defenceFloor;
  return {
    ...combat,
    ...(attackBonuses ? { attackBonuses } : {}),
    ...(rangedDefence ? { rangedDefence } : {}),
    ...(defenceFloor !== undefined ? { defenceFloor } : {}),
  };
}
