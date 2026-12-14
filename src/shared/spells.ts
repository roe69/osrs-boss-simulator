// Spellbooks, combat spells and runes, shared by the engine (casting) and the ui (Magic tab, autocast).
// Book rows are cache 2746 facts: enum 1981 -> per-book enum (1982 standard, 1983 ancient, 1984 lunar, 1985
// arceuus) -> spell obj params 601 name, 604 level, 605 type, 597 / 598 sprite on / off, runes 365-370 and
// 606/607 (dumped 2026-10-29). Combat spell visuals UNVERIFIED except Ice
// Barrage checked against replays/bosses/tfa/OSRS-TFA-Played-Guardian-Bork-Dreadnoth-Xarth-Ocellus-4raids-02
// t4843. Max hits, xp and effects: the wiki spell pages cited per table.

import type { EquipSlot, ItemStack } from './game';

export type Spellbook = 'standard' | 'ancient' | 'lunar' | 'arceuus';
export const SPELLBOOKS: readonly Spellbook[] = ['standard', 'ancient', 'lunar', 'arceuus'];

/** One spellbook entry: spell obj id, name, Magic level, type (0 combat, 1 utility, 2 teleport), sprites, runes. */
export interface SpellRow {
  readonly id: number;
  readonly name: string;
  readonly level: number;
  readonly type: number;
  readonly sprite: number;
  readonly spriteOff: number;
  /** Rune (or wielded staff) id and count; a non-rune id is a staff the spell needs wielded. */
  readonly runes: readonly ItemStack[];
}

type RowTuple = readonly [number, string, number, number, number, number, readonly number[]];

// prettier-ignore
const BOOK_TUPLES: { readonly [K in Spellbook]: readonly RowTuple[] } = {
  standard: [
    [9712, 'Lumbridge Home Teleport', 0, 2, 356, 406, []],
    [33138, 'Minigame Teleport', 0, 2, 7479, 7504, []],
    [3273, 'Wind Strike', 1, 0, 15, 65, [558, 1, 556, 1]],
    [3274, 'Confuse', 3, 0, 16, 66, [559, 1, 555, 3, 557, 2]],
    [5000, 'Crossbow Bolt Enchantments', 4, 1, 358, 408, []],
    [3275, 'Water Strike', 5, 0, 17, 67, [558, 1, 555, 1, 556, 1]],
    [27089, 'Jewellery Enchantments', 7, 1, 366, 416, []],
    [3277, 'Earth Strike', 9, 0, 19, 69, [558, 1, 557, 2, 556, 1]],
    [3278, 'Weaken', 11, 0, 20, 70, [559, 1, 555, 3, 557, 2]],
    [3279, 'Fire Strike', 13, 0, 21, 71, [558, 1, 554, 3, 556, 2]],
    [3280, 'Bones to Bananas', 15, 1, 22, 72, [561, 1, 555, 2, 557, 2]],
    [3281, 'Wind Bolt', 17, 0, 23, 73, [562, 1, 556, 2]],
    [3282, 'Curse', 19, 0, 24, 74, [559, 1, 555, 2, 557, 3]],
    [3283, 'Bind', 20, 0, 319, 369, [561, 2, 555, 3, 557, 3]],
    [3284, 'Low Level Alchemy', 21, 1, 25, 75, [561, 1, 554, 3]],
    [3285, 'Water Bolt', 23, 0, 26, 76, [562, 1, 555, 2, 556, 2]],
    [3286, 'Varrock Teleport', 25, 2, 27, 77, [563, 1, 556, 3, 554, 1]],
    [3288, 'Earth Bolt', 29, 0, 29, 79, [562, 1, 557, 3, 556, 2]],
    [3289, 'Lumbridge Teleport', 31, 2, 30, 80, [563, 1, 556, 3, 557, 1]],
    [3290, 'Telekinetic Grab', 33, 1, 31, 81, [563, 1, 556, 1]],
    [3291, 'Fire Bolt', 35, 0, 32, 82, [562, 1, 554, 4, 556, 3]],
    [3292, 'Falador Teleport', 37, 2, 33, 83, [563, 1, 556, 3, 555, 1]],
    [3293, 'Crumble Undead', 39, 0, 34, 84, [562, 1, 557, 2, 556, 2]],
    [3294, 'Wind Blast', 41, 0, 35, 85, [560, 1, 556, 3]],
    [28180, 'Monster Inspect', 42, 1, 368, 418, [559, 2, 558, 2]],
    [3295, 'Superheat Item', 43, 1, 36, 86, [561, 1, 554, 4]],
    [3296, 'Camelot Teleport', 45, 2, 37, 87, [563, 1, 556, 5]],
    [3297, 'Water Blast', 47, 0, 38, 88, [560, 1, 555, 3, 556, 3]],
    [3299, 'Iban Blast', 50, 0, 53, 103, [1409, 1, 560, 1, 554, 5]],
    [3300, 'Snare', 50, 0, 320, 370, [561, 3, 555, 4, 557, 4]],
    [4176, 'Magic Dart', 50, 0, 324, 374, [4170, 1, 560, 1, 558, 4]],
    [3301, 'Ardougne Teleport', 51, 2, 54, 104, [563, 2, 555, 2]],
    [3302, 'Earth Blast', 53, 0, 40, 90, [560, 1, 557, 4, 556, 3]],
    [3303, 'High Level Alchemy', 55, 1, 41, 91, [561, 1, 554, 5]],
    [3304, 'Charge Water Orb', 56, 1, 42, 92, [564, 3, 555, 30, 567, 1]],
    [31714, 'Summon Boat', 56, 2, 6923, 6948, [563, 2, 557, 1, 555, 1]],
    [3306, 'Watchtower Teleport', 58, 2, 55, 105, [563, 2, 557, 2]],
    [3307, 'Fire Blast', 59, 0, 44, 94, [560, 1, 554, 5, 556, 4]],
    [3308, 'Charge Earth Orb', 60, 1, 45, 95, [564, 3, 557, 30, 567, 1]],
    [6884, 'Bones to Peaches', 60, 1, 354, 404, [561, 2, 555, 4, 557, 4]],
    [3311, 'Saradomin Strike', 60, 0, 61, 111, [2415, 1, 565, 2, 556, 4, 554, 2]],
    [3309, 'Claws of Guthix', 60, 0, 60, 110, [8843, 1, 565, 2, 556, 4, 554, 1]],
    [3310, 'Flames of Zamorak', 60, 0, 59, 109, [2417, 1, 565, 2, 556, 1, 554, 4]],
    [3312, 'Trollheim Teleport', 61, 2, 323, 373, [563, 2, 554, 2]],
    [3313, 'Wind Wave', 62, 0, 46, 96, [565, 1, 556, 5]],
    [3314, 'Charge Fire Orb', 63, 1, 47, 97, [564, 3, 554, 30, 567, 1]],
    [7619, 'Ape Atoll Teleport', 64, 2, 357, 407, [563, 2, 555, 2, 554, 2, 1963, 1]],
    [3315, 'Water Wave', 65, 0, 48, 98, [565, 1, 555, 7, 556, 5]],
    [3316, 'Charge Air Orb', 66, 1, 49, 99, [564, 3, 556, 30, 567, 1]],
    [3317, 'Vulnerability', 66, 0, 56, 106, [566, 1, 555, 5, 557, 5]],
    [8828, 'Teleport to House', 40, 2, 355, 405, [563, 1, 556, 1, 557, 1]],
    [31715, 'Teleport to Boat', 67, 2, 6922, 6947, [563, 2, 557, 2, 555, 2]],
    [21836, 'Kourend Castle Teleport', 48, 2, 360, 410, [563, 2, 555, 1, 554, 1]],
    [3319, 'Earth Wave', 70, 0, 51, 101, [565, 1, 557, 7, 556, 5]],
    [3320, 'Enfeeble', 73, 0, 57, 107, [566, 1, 555, 8, 557, 8]],
    [4553, 'Teleother Lumbridge', 74, 2, 349, 399, [563, 1, 566, 1, 557, 1]],
    [3321, 'Fire Wave', 75, 0, 52, 102, [565, 1, 554, 7, 556, 5]],
    [3322, 'Entangle', 79, 0, 321, 371, [561, 4, 555, 5, 557, 5]],
    [3324, 'Stun', 80, 0, 58, 108, [566, 1, 555, 12, 557, 12]],
    [3323, 'Charge', 80, 0, 322, 372, [565, 3, 556, 3, 554, 3]],
    [21876, 'Wind Surge', 81, 0, 362, 412, [21880, 1, 556, 7]],
    [4554, 'Teleother Falador', 82, 2, 350, 400, [563, 1, 566, 1, 555, 1]],
    [21877, 'Water Surge', 85, 0, 363, 413, [21880, 1, 555, 10, 556, 7]],
    [4555, 'Tele Block', 85, 0, 352, 402, [563, 1, 560, 1, 562, 1]],
    [17152, 'Teleport to Target', 85, 2, 359, 409, [563, 1, 560, 1, 562, 1]],
    [4556, 'Teleother Camelot', 90, 2, 351, 401, [563, 1, 566, 2]],
    [21878, 'Earth Surge', 90, 0, 364, 414, [21880, 1, 557, 10, 556, 7]],
    [21879, 'Fire Surge', 95, 0, 365, 415, [21880, 1, 554, 10, 556, 7]],
    [24612, 'Civitas illa Fortis Teleport', 54, 2, 367, 417, [563, 2, 557, 1, 554, 1]],
  ],
  ancient: [
    [11142, 'Edgeville Home Teleport', 0, 2, 356, 406, []],
    [33139, 'Minigame Teleport', 0, 2, 7479, 7504, []],
    [4629, 'Smoke Rush', 50, 0, 329, 379, [560, 2, 562, 2, 556, 1, 554, 1]],
    [4630, 'Shadow Rush', 52, 0, 337, 387, [560, 2, 562, 2, 566, 1, 556, 1]],
    [4631, 'Paddewwa Teleport', 54, 2, 341, 391, [563, 2, 556, 1, 554, 1]],
    [4632, 'Blood Rush', 56, 0, 333, 383, [560, 2, 562, 2, 565, 1]],
    [4633, 'Ice Rush', 58, 0, 325, 375, [560, 2, 562, 2, 555, 2]],
    [4634, 'Senntisten Teleport', 60, 2, 342, 392, [563, 2, 566, 1]],
    [4635, 'Smoke Burst', 62, 0, 330, 380, [560, 2, 562, 4, 556, 2, 554, 2]],
    [4636, 'Shadow Burst', 64, 0, 338, 388, [560, 2, 562, 4, 566, 2, 556, 1]],
    [4637, 'Kharyrll Teleport', 66, 2, 343, 393, [563, 2, 565, 1]],
    [4638, 'Blood Burst', 68, 0, 334, 384, [560, 2, 562, 4, 565, 2]],
    [4639, 'Ice Burst', 70, 0, 326, 376, [560, 2, 562, 4, 555, 4]],
    [4640, 'Lassar Teleport', 72, 2, 344, 394, [563, 2, 555, 4]],
    [4641, 'Smoke Blitz', 74, 0, 331, 381, [560, 2, 565, 2, 556, 2, 554, 2]],
    [4642, 'Shadow Blitz', 76, 0, 339, 389, [560, 2, 565, 2, 566, 2, 556, 2]],
    [4643, 'Dareeyak Teleport', 78, 2, 345, 395, [563, 2, 556, 2, 554, 3]],
    [4644, 'Blood Blitz', 80, 0, 335, 385, [560, 2, 565, 4]],
    [4645, 'Ice Blitz', 82, 0, 327, 377, [560, 2, 565, 2, 555, 3]],
    [4646, 'Carrallanger Teleport', 84, 2, 346, 396, [563, 2, 566, 2]],
    [17152, 'Teleport to Target', 85, 2, 359, 409, [563, 1, 560, 1, 562, 1]],
    [4647, 'Smoke Barrage', 86, 0, 332, 382, [560, 4, 565, 2, 556, 4, 554, 4]],
    [4648, 'Shadow Barrage', 88, 0, 340, 390, [560, 4, 565, 2, 566, 3, 556, 4]],
    [4649, 'Annakarl Teleport', 90, 2, 347, 397, [563, 2, 565, 2]],
    [4650, 'Blood Barrage', 92, 0, 336, 386, [560, 4, 565, 4, 566, 1]],
    [4651, 'Ice Barrage', 94, 0, 328, 378, [560, 4, 565, 2, 555, 6]],
    [4652, 'Ghorrock Teleport', 96, 2, 348, 398, [563, 2, 555, 8]],
  ],
  lunar: [
    [11143, 'Lunar Home Teleport', 0, 2, 356, 406, []],
    [33141, 'Minigame Teleport', 0, 2, 7479, 7504, []],
    [9107, 'Bake Pie', 65, 1, 543, 593, [9075, 1, 555, 4, 554, 5]],
    [9108, 'Cure Plant', 66, 1, 567, 617, [9075, 1, 557, 8]],
    [9109, 'Astral Contact', 67, 1, 568, 618, [9075, 1, 564, 1, 556, 2]],
    [9110, 'Cure Other', 68, 0, 559, 609, [9075, 1, 563, 1, 557, 10]],
    [9111, 'Moonclan Teleport', 69, 2, 544, 594, [563, 1, 9075, 2, 557, 2]],
    [9112, 'Tele Group Moonclan', 70, 2, 569, 619, [563, 1, 9075, 2, 557, 4]],
    [9113, 'Cure Me', 71, 0, 562, 612, [9075, 2, 564, 2, 563, 1]],
    [9114, 'Waterbirth Teleport', 72, 2, 545, 595, [563, 1, 9075, 2, 555, 1]],
    [9115, 'Tele Group Waterbirth', 73, 2, 570, 620, [563, 1, 9075, 2, 555, 5]],
    [9116, 'Cure Group', 74, 0, 565, 615, [9075, 2, 564, 2, 563, 2]],
    [11147, 'Stat Spy', 75, 0, 576, 626, [9075, 2, 564, 2, 559, 5]],
    [9117, 'Barbarian Teleport', 75, 2, 547, 597, [563, 2, 9075, 2, 554, 3]],
    [9118, 'Tele Group Barbarian', 76, 2, 571, 621, [563, 2, 9075, 2, 554, 6]],
    [20589, 'Spin Flax', 76, 1, 585, 635, [9075, 1, 561, 2, 556, 5]],
    [9119, 'Superglass Make', 77, 1, 548, 598, [9075, 2, 554, 6, 556, 10]],
    [1741, 'Tan Leather', 78, 1, 583, 633, [9075, 2, 561, 1, 554, 5]],
    [9120, 'Khazard Teleport', 78, 2, 549, 599, [563, 2, 9075, 2, 555, 4]],
    [9121, 'Tele Group Khazard', 79, 2, 572, 622, [563, 2, 9075, 2, 555, 8]],
    [9122, 'String Jewellery', 80, 1, 550, 600, [9075, 2, 555, 5, 557, 10]],
    [9123, 'Stat Restore Pot Share', 81, 0, 554, 604, [9075, 2, 555, 10, 557, 10]],
    [9124, 'Magic Imbue', 82, 1, 552, 602, [9075, 2, 555, 7, 554, 7]],
    [9125, 'Fertile Soil', 83, 1, 553, 603, [9075, 3, 561, 2, 557, 15]],
    [9126, 'Boost Potion Share', 84, 0, 551, 601, [9075, 3, 555, 10, 557, 12]],
    [9127, 'Fishing Guild Teleport', 85, 2, 555, 605, [563, 3, 9075, 3, 555, 10]],
    [9128, 'Tele Group Fishing Guild', 86, 2, 573, 623, [563, 3, 9075, 3, 555, 14]],
    [9129, 'Catherby Teleport', 87, 2, 556, 606, [563, 3, 9075, 3, 555, 10]],
    [9130, 'Tele Group Catherby', 88, 2, 574, 624, [563, 3, 9075, 3, 555, 15]],
    [2529, 'Recharge Dragonstone', 89, 1, 584, 634, [9075, 1, 566, 1, 555, 4]],
    [9131, 'Ice Plateau Teleport', 89, 2, 557, 607, [563, 3, 9075, 3, 555, 8]],
    [9132, 'Tele Group Ice Plateau', 90, 2, 575, 625, [563, 3, 9075, 3, 555, 16]],
    [9133, 'Energy Transfer', 91, 0, 558, 608, [9075, 3, 563, 2, 561, 1]],
    [9134, 'Heal Other', 92, 0, 560, 610, [9075, 3, 563, 3, 565, 1]],
    [9135, 'Vengeance Other', 93, 0, 561, 611, [9075, 3, 560, 2, 557, 10]],
    [9136, 'Vengeance', 94, 0, 564, 614, [9075, 4, 560, 2, 557, 10]],
    [9137, 'Heal Group', 95, 0, 566, 616, [9075, 4, 563, 6, 565, 3]],
    [11144, 'Monster Examine', 66, 0, 577, 627, [9075, 1, 564, 1, 558, 1]],
    [11145, 'Humidify', 68, 1, 578, 628, [9075, 1, 555, 3, 554, 1]],
    [20759, 'Ourania Teleport', 71, 2, 586, 636, [563, 1, 9075, 2, 557, 6]],
    [11146, 'Hunter Kit', 71, 1, 579, 629, [9075, 2, 557, 2]],
    [11148, 'Dream', 79, 0, 580, 630, [9075, 2, 564, 1, 559, 5]],
    [11149, 'Plank Make', 86, 1, 581, 631, [9075, 2, 561, 1, 557, 15]],
    [11150, 'Spellbook Swap', 96, 1, 582, 632, [9075, 3, 564, 2, 563, 1]],
    [6797, 'Geomancy', 65, 1, 563, 613, [9075, 3, 561, 3, 557, 8]],
    [17152, 'Teleport to Target', 85, 2, 359, 409, [563, 1, 560, 1, 562, 1]],
  ],
  arceuus: [
    [21835, 'Arceuus Home Teleport', 0, 2, 1251, 1276, []],
    [33140, 'Minigame Teleport', 0, 2, 7479, 7504, []],
    [11997, 'Basic Reanimation', 16, 1, 1247, 1272, [559, 4, 561, 2]],
    [2885, 'Adept Reanimation', 41, 1, 1248, 1273, [559, 4, 561, 3, 566, 1]],
    [6208, 'Expert Reanimation', 72, 1, 1249, 1274, [565, 1, 561, 3, 566, 2]],
    [6888, 'Master Reanimation', 90, 1, 1250, 1275, [565, 2, 561, 4, 566, 4]],
    [20409, 'Arceuus Library Teleport', 6, 2, 1252, 1277, [563, 1, 557, 2]],
    [20410, 'Draynor Manor Teleport', 17, 2, 1253, 1278, [563, 1, 555, 1, 557, 1]],
    [20411, 'Mind Altar Teleport', 28, 2, 1256, 1281, [563, 1, 558, 2]],
    [20412, 'Salve Graveyard Teleport', 40, 2, 1258, 1283, [563, 1, 566, 2]],
    [20413, 'Fenkenstrain\'s Castle Teleport', 48, 2, 1259, 1284, [563, 1, 566, 1, 557, 1]],
    [20414, 'West Ardougne Teleport', 61, 2, 1260, 1285, [563, 2, 566, 2]],
    [20419, 'Harmony Island Teleport', 65, 2, 1261, 1286, [563, 1, 566, 1, 561, 1]],
    [20420, 'Cemetery Teleport', 71, 2, 1264, 1289, [563, 1, 566, 1, 565, 1]],
    [20404, 'Barrows Teleport', 83, 2, 1262, 1287, [563, 2, 566, 2, 565, 1]],
    [20427, 'Ape Atoll Teleport', 90, 2, 1263, 1288, [563, 2, 566, 2, 565, 2]],
    [8092, 'Respawn Teleport', 34, 2, 1257, 1282, [563, 1, 566, 1]],
    [20391, 'Resurrect Crops', 78, 1, 1266, 1291, [566, 8, 561, 12, 565, 8, 557, 25]],
    [22779, 'Battlefront Teleport', 23, 2, 1255, 1280, [563, 1, 557, 1, 554, 1]],
    [20398, 'Inferior Demonbane', 44, 0, 1302, 1321, [562, 1, 554, 3]],
    [20399, 'Superior Demonbane', 62, 0, 1303, 1322, [566, 1, 554, 5]],
    [20400, 'Dark Demonbane', 82, 0, 1304, 1323, [566, 2, 554, 7]],
    [20392, 'Mark of Darkness', 59, 0, 1305, 1324, [566, 1, 564, 1]],
    [21826, 'Ghostly Grasp', 35, 0, 1267, 1292, [562, 1, 556, 4]],
    [21829, 'Skeletal Grasp', 56, 0, 1268, 1293, [560, 1, 557, 8]],
    [21832, 'Undead Grasp', 79, 0, 1269, 1294, [565, 1, 554, 12]],
    [20763, 'Ward of Arceuus', 73, 0, 1306, 1325, [566, 4, 561, 2, 564, 1]],
    [10511, 'Lesser Corruption', 64, 0, 1307, 1326, [560, 1, 566, 2]],
    [20762, 'Greater Corruption', 85, 0, 1308, 1327, [565, 1, 566, 3]],
    [15346, 'Demonic Offering', 84, 1, 1311, 1330, [566, 1, 21880, 1]],
    [8796, 'Sinister Offering', 92, 1, 1312, 1331, [565, 1, 21880, 1]],
    [15345, 'Degrime', 70, 1, 1318, 1337, [557, 4, 561, 2]],
    [15344, 'Shadow Veil', 47, 1, 1315, 1334, [557, 5, 554, 5, 564, 5]],
    [15304, 'Vile Vigour', 66, 1, 1317, 1336, [566, 1, 556, 3]],
    [15303, 'Dark Lure', 50, 0, 1316, 1335, [560, 1, 561, 1]],
    [15309, 'Death Charge', 80, 1, 1310, 1329, [560, 1, 565, 1, 566, 1]],
    [25511, 'Resurrect Lesser Ghost', 38, 0, 1270, 1295, [558, 5, 556, 10, 564, 1]],
    [25509, 'Resurrect Lesser Skeleton', 38, 0, 1271, 1296, [558, 5, 556, 10, 564, 1]],
    [25508, 'Resurrect Lesser Zombie', 38, 0, 1300, 1319, [558, 5, 556, 10, 564, 1]],
    [25506, 'Resurrect Superior Ghost', 57, 0, 2979, 2985, [560, 5, 557, 10, 564, 1]],
    [25512, 'Resurrect Superior Skeleton', 57, 0, 2981, 2987, [560, 5, 557, 10, 564, 1]],
    [25513, 'Resurrect Superior Zombie', 57, 0, 2983, 2989, [560, 5, 557, 10, 564, 1]],
    [25507, 'Resurrect Greater Ghost', 76, 0, 2980, 2986, [565, 5, 554, 10, 564, 1]],
    [25510, 'Resurrect Greater Skeleton', 76, 0, 2982, 2988, [565, 5, 554, 10, 564, 1]],
    [25514, 'Resurrect Greater Zombie', 76, 0, 2984, 2990, [565, 5, 554, 10, 564, 1]],
    [17152, 'Teleport to Target', 85, 2, 359, 409, [563, 1, 560, 1, 562, 1]],
  ],
};

const toRow = ([id, name, level, type, sprite, spriteOff, r]: RowTuple): SpellRow => {
  const runes: ItemStack[] = [];
  for (let i = 0; i + 1 < r.length; i += 2) runes.push({ id: r[i]!, qty: r[i + 1]! });
  return { id, name, level, type, sprite, spriteOff, runes };
};

/** Every book in its game order. */
export const SPELLBOOK_ROWS: { readonly [K in Spellbook]: readonly SpellRow[] } = {
  standard: BOOK_TUPLES.standard.map(toRow),
  ancient: BOOK_TUPLES.ancient.map(toRow),
  lunar: BOOK_TUPLES.lunar.map(toRow),
  arceuus: BOOK_TUPLES.arceuus.map(toRow),
};

const ROW_BY_ID = new Map<number, SpellRow>();
for (const b of SPELLBOOKS) for (const r of SPELLBOOK_ROWS[b]) if (!ROW_BY_ID.has(r.id)) ROW_BY_ID.set(r.id, r);
export const spellRow = (id: number): SpellRow | undefined => ROW_BY_ID.get(id);

// ---- combat spells --------------------------------------------------------------------------------------

/** A shot drawn for a spell. `fall`: drawn from above the target onto it (Ice Barrage 368: sh 172 -> 0). */
export interface SpellProjectile {
  readonly id: number;
  readonly startHeight: number;
  readonly endHeight: number;
  readonly fall?: boolean;
}

export interface SpellEffect {
  /** Burst / Barrage: up to 9 targets, the 3x3 around the primary target's tile [W Ice_Barrage 15351509]. */
  readonly multi?: boolean;
  /** Ice spells: freeze ticks on a successful hit [W Freeze 15367871]: 8 per tier, 5 ticks immunity after. */
  readonly freeze?: number;
  /** Blood spells: share of the damage dealt healed [W Blood_Barrage 15020225]. */
  readonly heal?: number;
  /** Shadow spells: share of the target's Attack drained, once [W Shadow_Barrage 15358570]. */
  readonly drainAttack?: number;
  /** Smoke spells: poison severity a damaging hit applies at a 1/8 chance [W Poison 15385381]. */
  readonly poison?: number;
  /** Grasp spells: on a successful hit, `chance` percent to bind the target `ticks` ticks [W Grasp_spells 15393916]. */
  readonly bind?: { readonly chance: number; readonly ticks: number };
}

export interface CombatSpell {
  readonly id: number;
  readonly book: Spellbook;
  /** Base max hit at the spell's own level. */
  readonly maxHit: number;
  /** Standard elemental tier: every spell of a tier hits like the highest one unlocked [W Standard_spellbook 15318342]. */
  readonly tier?: 'strike' | 'bolt' | 'blast' | 'wave' | 'surge';
  /** Standard elemental spells only: the element a tome of that element boosts. */
  readonly element?: 'air' | 'water' | 'earth' | 'fire';
  readonly seq: number;
  readonly castGfx?: { readonly id: number; readonly height: number };
  readonly projectile?: SpellProjectile;
  readonly impact: { readonly id: number; readonly height: number };
  /** Synth on the cast tick. */
  readonly castSound: number;
  /** Area sound at the target tile when it lands (cast tick, delay = impact cycle); absent = none known. */
  readonly impactSound?: number;
  /** Base Magic xp in tenths. */
  readonly xpTenths: number;
  readonly effect?: SpellEffect;
  /** Castable only on demons (Demonbane spells) [W Demonbane_spells 15148993]. */
  readonly demonOnly?: boolean;
  /** Attack roll multiplier (Demonbane +20% accuracy [W Demonbane_spells]); absent = 1. */
  readonly accuracy?: number;
  /** Spotanim on the target in place of the splash when the roll fails (Grasp spells). */
  readonly miss?: { readonly id: number; readonly height: number };
}

/** Splash on a miss: spotanim 85 failedspell_impact h124 and area sound 227 (recorded, t4843 above). */
export const SPLASH = { spot: 85, height: 124, sound: 227 } as const;

// Cast seqs: 711 human_caststrike, 727 human_castwave, 7855 human_cast_surge, 10091 / 10092
// zaros_(vertical_)casting_walkmerge (rev 234+ recordings; 1978/1979 before).
const STRIKE = 711, WAVE = 727, SURGE = 7855, ZAROS = 10091, ZAROS_V = 10092;
const fly = (id: number): SpellProjectile => ({ id, startHeight: 172, endHeight: 124 });
const fall = (id: number): SpellProjectile => ({ id, startHeight: 172, endHeight: 0, fall: true });

type Std = [id: number, max: number, tier: NonNullable<CombatSpell['tier']>, seq: number, cast: number, proj: number, impact: number, sound: number, xp: number];
// Standard elementals [xp RuneLite MagicAction, BSD-2; visuals UNVERIFIED]: cast gfx h92, impact h124.
const STANDARD: readonly Std[] = [
  [3273, 2, 'strike', STRIKE, 90, 91, 92, 220, 55], [3275, 4, 'strike', STRIKE, 93, 94, 95, 211, 75],
  [3277, 6, 'strike', STRIKE, 96, 97, 98, 132, 95], [3279, 8, 'strike', STRIKE, 99, 100, 101, 160, 115],
  [3281, 9, 'bolt', STRIKE, 117, 118, 119, 218, 135], [3285, 10, 'bolt', STRIKE, 120, 121, 122, 209, 165],
  [3288, 11, 'bolt', STRIKE, 123, 124, 125, 130, 195], [3291, 12, 'bolt', STRIKE, 126, 127, 128, 157, 225],
  [3294, 13, 'blast', STRIKE, 132, 133, 134, 216, 255], [3297, 14, 'blast', STRIKE, 135, 136, 137, 207, 285],
  [3302, 15, 'blast', STRIKE, 138, 139, 140, 128, 315], [3307, 16, 'blast', STRIKE, 129, 130, 131, 155, 345],
  [3313, 17, 'wave', WAVE, 158, 159, 160, 222, 360], [3315, 18, 'wave', WAVE, 161, 162, 163, 213, 375],
  [3319, 19, 'wave', WAVE, 164, 165, 166, 134, 400], [3321, 20, 'wave', WAVE, 155, 156, 157, 162, 425],
  [21876, 21, 'surge', SURGE, 1455, 1456, 1457, 4028, 445], [21877, 22, 'surge', SURGE, 1458, 1459, 1460, 4030, 465],
  [21878, 23, 'surge', SURGE, 1461, 1462, 1463, 4025, 485], [21879, 24, 'surge', SURGE, 1464, 1465, 1466, 4032, 505],
];

const STANDARD_ELEMENTS = ['air', 'water', 'earth', 'fire'] as const;

type Anc = [id: number, max: number, seq: number, proj: SpellProjectile | null, impact: number, height: number, sound: number, xp: number, effect: SpellEffect];
const rush = (e: SpellEffect): SpellEffect => e;
const burst = (e: SpellEffect): SpellEffect => ({ ...e, multi: true });
// Ancient Magicks [max / xp per the wiki spell pages; visuals UNVERIFIED]. Heals: 25% [W Blood_Barrage];
// drains 10% rush / burst, 15% blitz / barrage [W Shadow_Barrage]; freezes 8 / 16 / 24 / 32 [W Freeze]; poison
// severity 10 rush / burst, 20 blitz / barrage [W Smoke_Rush 14938734, Smoke_Barrage 15132555].
const ANCIENT: readonly Anc[] = [
  [4629, 13, ZAROS, fly(384), 385, 0, 183, 300, rush({ poison: 10 })],
  [4630, 14, ZAROS, fly(378), 379, 0, 178, 310, rush({ drainAttack: 0.1 })],
  [4632, 15, ZAROS, null, 373, 0, 106, 330, rush({ heal: 0.25 })],
  [4633, 16, ZAROS, fall(360), 361, 0, 171, 340, rush({ freeze: 8 })],
  [4635, 17, ZAROS_V, fly(388), 389, 0, 183, 360, burst({ poison: 10 })],
  [4636, 18, ZAROS_V, null, 382, 0, 178, 370, burst({ drainAttack: 0.1 })],
  [4638, 21, ZAROS_V, null, 376, 0, 469, 390, burst({ heal: 0.25 })],
  [4639, 22, ZAROS_V, fall(366), 367, 0, 171, 400, burst({ freeze: 16 })],
  [4641, 23, ZAROS, fly(386), 387, 124, 183, 420, rush({ poison: 20 })],
  [4642, 24, ZAROS, fall(380), 381, 0, 178, 430, rush({ drainAttack: 0.15 })],
  [4644, 25, ZAROS, fall(374), 375, 0, 106, 450, rush({ heal: 0.25 })],
  [4645, 26, ZAROS, null, 363, 0, 171, 460, rush({ freeze: 24 })],
  [4647, 27, ZAROS_V, fly(390), 391, 124, 183, 480, burst({ poison: 20 })],
  [4648, 28, ZAROS_V, null, 383, 0, 178, 490, burst({ drainAttack: 0.15 })],
  [4650, 29, ZAROS_V, null, 377, 0, 106, 510, burst({ heal: 0.25 })],
  [4651, 30, ZAROS_V, fall(368), 369, 0, 171, 520, burst({ freeze: 32 })],
];
type Arc = [id: number, max: number, seq: number, cast: number, hit: number, miss: number, castSound: number, hitSound: number, xp: number, extra: Partial<CombatSpell>];
// Arceuus attack spells: max, xp and rune costs per the wiki spell pages (Inferior / Superior / Dark Demonbane, Ghostly /
// Skeletal / Undead Grasp, oldids 15353560 / 15353559 / 15353558 / 15394298 / 15394299 / 15395454); seqs 8977 / 8972,
// spotanims and synths are the cache's (RuneLite gameval AnimationID / SpotanimID / SoundEffectID). They have no
// projectile. Heights UNVERIFIED (0). Bind chance 10 / 25 / 50% for 2 / 3 / 4 ticks [W Grasp_spells 15393916]; Mark of
// Darkness, Ward of Arceuus and Undead Grasp's fixed hit delay are not modelled.
const DEMONBANE = { demonOnly: true, accuracy: 1.2 } as const;
const ARCEUUS: readonly Arc[] = [
  [20398, 16, 8977, 1865, 1866, 0, 5038, 5036, 270, DEMONBANE],
  [20399, 23, 8977, 1867, 1868, 0, 5027, 5060, 360, DEMONBANE],
  [20400, 30, 8977, 1869, 1870, 0, 5053, 5035, 435, DEMONBANE],
  [21826, 12, 8972, 1856, 1857, 1858, 5042, 5029, 225, { effect: { bind: { chance: 10, ticks: 2 } } }],
  [21829, 17, 8972, 1859, 1860, 1861, 5026, 5050, 330, { effect: { bind: { chance: 25, ticks: 3 } } }],
  [21832, 24, 8972, 1862, 1863, 1864, 5030, 5055, 465, { effect: { bind: { chance: 50, ticks: 4 } } }],
];
/** Ticks a bound target cannot be bound again after the bind ends [W Grasp_spells 15393916: "immunity period of 2 ticks"]. */
export const BIND_IMMUNITY = 2;

/** Impact area sounds [168 recorded on the TFA cast above; 102 UNVERIFIED]. */
const IMPACT_SOUND: { readonly [id: number]: number } = { 4650: 102, 4651: 168 };

export const COMBAT_SPELLS: ReadonlyMap<number, CombatSpell> = new Map<number, CombatSpell>([
  ...STANDARD.map(([id, maxHit, tier, seq, cast, proj, impact, castSound, xpTenths], i): [number, CombatSpell] => [
    // Each tier lists wind, water, earth, fire in that order.
    id, { id, book: 'standard', maxHit, tier, element: STANDARD_ELEMENTS[i % 4]!, seq, castGfx: { id: cast, height: 92 }, projectile: fly(proj), impact: { id: impact, height: 124 }, castSound, xpTenths },
  ]),
  ...ANCIENT.map(([id, maxHit, seq, proj, impact, height, castSound, xpTenths, effect]): [number, CombatSpell] => [
    id, {
      id, book: 'ancient', maxHit, seq, impact: { id: impact, height }, castSound, xpTenths, effect,
      ...(proj ? { projectile: proj } : {}), ...(IMPACT_SOUND[id] !== undefined ? { impactSound: IMPACT_SOUND[id] } : {}),
    },
  ]),
  ...ARCEUUS.map(([id, maxHit, seq, cast, hit, miss, castSound, impactSound, xpTenths, extra]): [number, CombatSpell] => [
    id, {
      id, book: 'arceuus', maxHit, seq, castGfx: { id: cast, height: 0 }, impact: { id: hit, height: 0 }, castSound, impactSound, xpTenths,
      ...(miss > 0 ? { miss: { id: miss, height: 0 } } : {}), ...extra,
    },
  ]),
]);

/** Spells the sim casts with no target: Resurrect Greater Ghost / Skeleton / Zombie and Death Charge (engine thrall.ts). */
export const SELF_CAST_SPELLS: ReadonlySet<number> = new Set([25507, 25510, 25514, 15309]);

/** Spell base max hit at a Magic level: an elemental tier takes the max of its highest unlocked spell. */
export function spellBaseMax(spell: CombatSpell, magicLevel: number): number {
  if (!spell.tier) return spell.maxHit;
  let max = spell.maxHit;
  for (const s of COMBAT_SPELLS.values()) {
    if (s.tier === spell.tier && s.maxHit > max && (spellRow(s.id)?.level ?? 99) <= magicLevel) max = s.maxHit;
  }
  return max;
}

/** Ticks between casts (5, wiki Attack_speed: "Spells ... 3 seconds"). */
export const SPELL_ATTACK_SPEED = 5;

// ---- runes ----------------------------------------------------------------------------------------------

export const RUNE = {
  fire: 554, water: 555, air: 556, earth: 557, mind: 558, body: 559, death: 560, nature: 561, chaos: 562,
  law: 563, cosmic: 564, blood: 565, soul: 566, astral: 9075, wrath: 21880,
} as const;
const RUNE_NAMES: { readonly [id: number]: string } = {
  554: 'Fire', 555: 'Water', 556: 'Air', 557: 'Earth', 558: 'Mind', 559: 'Body', 560: 'Death', 561: 'Nature',
  562: 'Chaos', 563: 'Law', 564: 'Cosmic', 565: 'Blood', 566: 'Soul', 9075: 'Astral', 21880: 'Wrath',
};
/** "Water" for the refusal "You do not have enough Water Runes to cast this spell." (recorded text). */
export const runeName = (id: number): string => RUNE_NAMES[id] ?? 'Unknown';
export const isRune = (id: number): boolean => RUNE_NAMES[id] !== undefined;

/**
 * Combination runes count as each of their runes [W Combination_runes 15362826]: steam 4694, mist 4695, dust
 * 4696, smoke 4697, mud 4698, lava 4699; aether 30843 = soul + cosmic; sunfire 28929 = fire.
 */
export const COMBINATION_RUNES: { readonly [id: number]: readonly number[] } = {
  4694: [555, 554], 4695: [556, 555], 4696: [556, 557], 4697: [556, 554], 4698: [555, 557], 4699: [557, 554],
  30843: [566, 564], 28929: [554],
};

const A = 556, W = 555, E = 557, F = 554;
/**
 * Worn items that supply a rune without limit (wiki staff and tome pages): elemental staves, battlestaves and
 * mystic staves, combination battlestaves, Kodai wand (water) and the charged tomes of fire / water / earth.
 */
export const INFINITE_RUNES: { readonly [itemId: number]: readonly number[] } = {
  1381: [A], 1397: [A], 1405: [A], 1383: [W], 1395: [W], 1403: [W], 1385: [E], 1399: [E], 1407: [E],
  1387: [F], 1393: [F], 1401: [F], 3053: [E, F], 3054: [E, F], 6562: [W, E], 6563: [W, E],
  11787: [W, F], 11789: [W, F], 11998: [A, F], 12000: [A, F], 20730: [A, W], 20733: [A, W],
  20736: [A, E], 20739: [A, E], 21006: [W], 20714: [F], 25574: [W], 30064: [E],
};

/** Runes on hand: worn infinite sources, then inventory and rune pouch stacks (combination runes split). */
export interface RuneSupply {
  readonly infinite: ReadonlySet<number>;
  /** Count per base rune, combination runes counted toward each of theirs. */
  readonly counts: ReadonlyMap<number, number>;
}

type Equipment = { readonly [K in EquipSlot]?: ItemStack };

export function runeSupply(equipment: Equipment, inventory: readonly (ItemStack | null)[], pouch: readonly ItemStack[]): RuneSupply {
  const infinite = new Set<number>();
  for (const it of Object.values(equipment)) for (const r of (it && INFINITE_RUNES[it.id]) || []) infinite.add(r);
  const counts = new Map<number, number>();
  const add = (s: ItemStack | null): void => {
    if (!s || s.qty <= 0) return;
    for (const r of COMBINATION_RUNES[s.id] ?? (isRune(s.id) ? [s.id] : [])) counts.set(r, (counts.get(r) ?? 0) + s.qty);
  };
  inventory.forEach(add);
  pouch.forEach(add);
  return { infinite, counts };
}

/**
 * Why a spell cannot be cast with these runes and this Magic level, or null. Runes are checked in the cache
 * order; the first short one names the message. A staff requirement (a non-rune id) must be worn.
 */
export function castProblem(row: SpellRow, magicLevel: number, supply: RuneSupply, equipment: Equipment): string | null {
  if (magicLevel < row.level) return 'Your Magic level is not high enough for this spell.';
  for (const c of row.runes) {
    if (!isRune(c.id)) {
      if (!Object.values(equipment).some((it) => it?.id === c.id)) return 'You need to wield the right staff to cast this spell.';
      continue;
    }
    if (supply.infinite.has(c.id)) continue;
    if ((supply.counts.get(c.id) ?? 0) < c.qty) return `You do not have enough ${runeName(c.id)} Runes to cast this spell.`;
  }
  return null;
}

/**
 * Takes a spell's runes from the inventory, then the pouch; a base rune before a combination rune holding
 * it (the order between them is UNVERIFIED). Call only after castProblem returned null.
 */
export function payRunes(row: SpellRow, supply: RuneSupply, inventory: (ItemStack | null)[], pouch: ItemStack[]): void {
  for (const c of row.runes) {
    if (!isRune(c.id) || supply.infinite.has(c.id)) continue;
    let need = c.qty;
    const take = (pred: (id: number) => boolean): void => {
      for (const list of [inventory, pouch] as (ItemStack | null)[][]) {
        for (let i = 0; i < list.length && need > 0; i++) {
          const s = list[i];
          if (!s || !pred(s.id)) continue;
          const n = Math.min(need, s.qty);
          need -= n;
          list[i] = s.qty - n > 0 ? { id: s.id, qty: s.qty - n } : null;
        }
      }
    };
    take((id) => id === c.id);
    take((id) => COMBINATION_RUNES[id]?.includes(c.id) === true);
    for (let i = pouch.length - 1; i >= 0; i--) if (!pouch[i]) pouch.splice(i, 1);
  }
}

// ---- autocast -------------------------------------------------------------------------------------------

/**
 * Weapons that autocast the Ancient Magicks as well as standard spells [W Autocast 15379930]: ancient staff,
 * ancient sceptres, Thammaron's / accursed sceptre (a), Ahrim's staff, master wand, Kodai wand, nightmare
 * staves. Every other staff, battlestaff and wand autocasts standard elemental spells only.
 */
export const ANCIENT_AUTOCAST: ReadonlySet<number> = new Set([
  4675, 27624, 28260, 28262, 28264, 28266, 27785, 27788, 27676, 27679, 4710, 6914, 21006, 24422, 24423, 24424, 24425,
]);
/**
 * Weapons that autocast the offensive Arceuus spells (demonbane, grasp) [W Arceuus_spellbook 15389325, Autocast
 * 15379930]: Ahrim's staff (and its degraded forms), Blue Moon spear, Kodai wand, master wand, purging staff,
 * skull sceptre (and imbued), Slayer's staff (and enchanted), Staff of the Dead, Toxic Staff of the Dead.
 */
export const ARCEUUS_AUTOCAST: ReadonlySet<number> = new Set([
  4710, 4862, 4863, 4864, 4865, 28988, 21006, 6914, 29594, 33184, 9013, 21276, 4170, 21255, 11791, 12904,
]);
/** Ancient sceptres: Ancient Magicks effects +10% (heal 27.5%, freeze x1.1 floored) [W Ancient_sceptre 15338578]. */
export const ANCIENT_SCEPTRES: ReadonlySet<number> = new Set([27624, 28260, 28262, 28264, 28266]);

/** Weapon categories with the autocast buttons (staves and bladed staves; powered staves cast their own). */
export const AUTOCAST_CATEGORIES: ReadonlySet<string> = new Set(['staff', 'bladed_staff']);

/** The book a spell is in (combat spells only). */
export const spellBook = (id: number): Spellbook | undefined => COMBAT_SPELLS.get(id)?.book;

/** Combat spells this weapon can autocast from a book, in book order. */
export function autocastSpells(weaponId: number | undefined, category: string | null, book: Spellbook): number[] {
  if (weaponId === undefined || !category || !AUTOCAST_CATEGORIES.has(category)) return [];
  if (book === 'ancient' && !ANCIENT_AUTOCAST.has(weaponId)) return [];
  if (book === 'arceuus' && !ARCEUUS_AUTOCAST.has(weaponId)) return [];
  if (book !== 'standard' && book !== 'ancient' && book !== 'arceuus') return [];
  return SPELLBOOK_ROWS[book].filter((r) => COMBAT_SPELLS.get(r.id)?.book === book).map((r) => r.id);
}
