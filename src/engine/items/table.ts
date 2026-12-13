// Item tables. createItemTables(index) builds them from the cache item index (src/cache/items.ts, docs/items.md)
// for every item; with no index (tests, before the index loads) they cover the preset items below. The rows
// are cache 2746 obj params (docs/items.md 1: all of them match the cache). Consumable effects come from
// facts.ts in both cases. Weapon seqs, sounds and shots (WeaponExtra) are recordings, per weapon or per
// combat interface.

import type { EquipSlot, ItemTables, MeleeType, WeaponStyle } from '../../shared';
import { createItemCatalogue, type CatalogueEntry, type CatalogueIndex, type CatalogueItem, type ItemCatalogue } from './catalogue';
import { ammoShot, categoryRows, thrownShot, WEAPON_BAS, WEAPON_RULES, type WeaponKit } from './weapons';
import { weaponCategory } from './facts';

type Row = readonly [id: number, name: string, slot: EquipSlot, twoHanded: boolean, b: readonly number[]];

// b = stab, slash, crush, magic, ranged attack; stab, slash, crush, magic, ranged defence; strength, ranged
// strength, magic damage %, prayer.
const ROWS: readonly Row[] = [
  [20997, 'Twisted bow', 'weapon', true, [0, 0, 0, 0, 70, 0, 0, 0, 0, 0, 0, 20, 0, 0]],
  [12926, 'Toxic blowpipe', 'weapon', true, [0, 0, 0, 0, 30, 0, 0, 0, 0, 0, 0, 20, 0, 0]],
  [9185, 'Rune crossbow', 'weapon', false, [0, 0, 0, 0, 90, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
  [11785, 'Armadyl crossbow', 'weapon', false, [0, 0, 0, 0, 100, 0, 0, 0, 0, 0, 0, 0, 0, 1]],
  [21902, 'Dragon crossbow', 'weapon', false, [0, 0, 0, 0, 94, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
  // Wiki Zaryte crossbow combat stats (2026-10-28).
  [26374, 'Zaryte crossbow', 'weapon', false, [0, 0, 0, 0, 110, 14, 14, 12, 15, 16, 0, 0, 0, 1]],
  [25865, 'Bow of faerdhinen', 'weapon', true, [0, 0, 0, 0, 128, 0, 0, 0, 0, 0, 0, 106, 0, 0]],
  [12899, 'Trident of the swamp', 'weapon', false, [0, 0, 0, 25, 0, 2, 3, 1, 15, 0, 0, 0, 0, 0]],
  [22323, 'Sanguinesti staff', 'weapon', false, [0, 0, 0, 25, -4, 2, 3, 1, 15, 0, 0, 0, 0, 0]],
  [4151, 'Abyssal whip', 'weapon', false, [0, 82, 0, 0, 0, 0, 0, 0, 0, 0, 82, 0, 0, 0]],
  [11212, 'Dragon arrow', 'ammo', false, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 60, 0, 0]],
  [21326, 'Amethyst arrow', 'ammo', false, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 55, 0, 0]],
  [892, 'Rune arrow', 'ammo', false, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 49, 0, 0]],
  [9243, 'Diamond bolts (e)', 'ammo', false, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 105, 0, 0]],
  [9242, 'Ruby bolts (e)', 'ammo', false, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 103, 0, 0]],
  [27235, 'Masori mask (f)', 'head', false, [0, 0, 0, -1, 12, 8, 10, 12, 12, 9, 0, 2, 0, 1]],
  [27238, 'Masori body (f)', 'body', false, [0, 0, 0, -4, 43, 59, 52, 64, 74, 60, 0, 4, 0, 1]],
  [27241, 'Masori chaps (f)', 'legs', false, [0, 0, 0, -2, 27, 35, 30, 39, 46, 37, 0, 2, 0, 1]],
  [11826, 'Armadyl helmet', 'head', false, [-5, -5, -5, -5, 10, 6, 8, 10, 10, 8, 0, 0, 0, 1]],
  [11828, 'Armadyl chestplate', 'body', false, [-7, -7, -7, -15, 33, 56, 48, 61, 70, 57, 0, 0, 0, 1]],
  [11830, 'Armadyl chainskirt', 'legs', false, [-6, -6, -6, -10, 20, 32, 26, 34, 40, 33, 0, 0, 0, 1]],
  [19547, 'Necklace of anguish', 'amulet', false, [0, 0, 0, 0, 15, 0, 0, 0, 0, 0, 0, 5, 0, 2]],
  [22109, "Ava's assembler", 'cape', false, [0, 0, 0, 0, 8, 1, 1, 1, 8, 2, 0, 2, 0, 0]],
  [10499, "Ava's accumulator", 'cape', false, [0, 0, 0, 0, 4, 0, 1, 0, 4, 0, 0, 0, 0, 0]],
  [28951, "Dizana's quiver", 'cape', false, [0, 0, 0, 0, 18, 0, 0, 0, 0, 0, 0, 3, 0, 0]],
  [26235, 'Zaryte vambraces', 'hands', false, [-8, -8, -8, 0, 18, 8, 8, 8, 5, 8, 0, 2, 0, 1]],
  [13237, 'Pegasian boots', 'feet', false, [0, 0, 0, -12, 12, 5, 5, 5, 5, 5, 0, 1, 0, 0]],
  [28310, 'Venator ring', 'ring', false, [0, 0, 0, 0, 10, 0, 0, 0, 0, 0, 0, 2, 0, 0]],
  [21000, 'Twisted buckler', 'shield', false, [-7, -8, -7, -10, 18, 22, 24, 22, 26, 58, 0, 10, 0, 0]],
  [2503, "Black d'hide body", 'body', false, [0, 0, 0, -15, 30, 30, 38, 45, 45, 50, 0, 0, 0, 0]],
  [2497, "Black d'hide chaps", 'legs', false, [0, 0, 0, -10, 17, 18, 20, 26, 23, 26, 0, 0, 0, 0]],
  [2491, "Black d'hide vambraces", 'hands', false, [0, 0, 0, -10, 11, 4, 5, 5, 8, 0, 0, 0, 0, 0]],
  [6328, 'Snakeskin boots', 'feet', false, [0, 0, 0, -10, 3, 1, 1, 2, 1, 0, 0, 0, 0, 0]],
  [1169, 'Coif', 'head', false, [0, 0, 0, -1, 2, 4, 6, 8, 4, 4, 0, 0, 0, 0]],
  [1712, 'Amulet of glory(4)', 'amulet', false, [10, 10, 10, 10, 10, 3, 3, 3, 3, 3, 6, 0, 0, 3]],
  [11771, 'Archers ring (i)', 'ring', false, [0, 0, 0, 0, 8, 0, 0, 0, 0, 8, 0, 0, 0, 0]],
  [12610, 'Book of law', 'shield', false, [0, 0, 0, 0, 10, 0, 0, 0, 0, 0, 0, 0, 0, 5]],
  [7462, 'Barrows gloves', 'hands', false, [12, 12, 12, 6, 12, 12, 12, 12, 6, 12, 12, 0, 0, 0]],
  [11664, 'Void ranger helm', 'head', false, [0, 0, 0, 0, 0, 6, 6, 6, 6, 6, 0, 0, 0, 0]],
  [11663, 'Void mage helm', 'head', false, [0, 0, 0, 0, 0, 6, 6, 6, 6, 6, 0, 0, 0, 0]],
  [8839, 'Void knight top', 'body', false, [0, 0, 0, 0, 0, 45, 45, 45, 45, 45, 0, 0, 0, 0]],
  [8840, 'Void knight robe', 'legs', false, [0, 0, 0, 0, 0, 30, 30, 30, 30, 30, 0, 0, 0, 0]],
  [8842, 'Void knight gloves', 'hands', false, [0, 0, 0, 0, 0, 6, 6, 6, 4, 6, 0, 0, 0, 0]],
  [13072, 'Elite void top', 'body', false, [0, 0, 0, 0, 0, 45, 45, 45, 45, 45, 0, 0, 0, 3]],
  [13073, 'Elite void robe', 'legs', false, [0, 0, 0, 0, 0, 30, 30, 30, 30, 30, 0, 0, 0, 3]],
  [21018, 'Ancestral hat', 'head', false, [0, 0, 0, 8, -2, 12, 11, 13, 5, 0, 0, 0, 3, 0]],
  [21021, 'Ancestral robe top', 'body', false, [0, 0, 0, 35, -8, 42, 31, 51, 28, 0, 0, 0, 3, 0]],
  [21024, 'Ancestral robe bottom', 'legs', false, [0, 0, 0, 26, -7, 27, 24, 30, 20, 0, 0, 0, 3, 0]],
  [12002, 'Occult necklace', 'amulet', false, [0, 0, 0, 12, 0, 0, 0, 0, 0, 0, 0, 0, 5, 2]],
  [21791, 'Imbued saradomin cape', 'cape', false, [0, 0, 0, 15, 0, 3, 3, 3, 15, 0, 0, 0, 2, 0]],
  [19544, 'Tormented bracelet', 'hands', false, [0, 0, 0, 10, 0, 0, 0, 0, 0, 0, 0, 0, 5, 2]],
  [13235, 'Eternal boots', 'feet', false, [0, 0, 0, 8, 0, 5, 5, 5, 8, 5, 0, 0, 1, 0]],
  [27251, "Elidinis' ward (f)", 'shield', false, [0, 0, 0, 25, 0, 53, 55, 73, 2, 52, 0, 0, 5, 4]],
  [28313, 'Magus ring', 'ring', false, [0, 0, 0, 15, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0]],
  [11770, 'Seers ring (i)', 'ring', false, [0, 0, 0, 12, 0, 0, 0, 0, 12, 0, 0, 0, 0.5, 0]],
  // Sol melee presets: cache 2746 params, read 2026-10-28.
  [26382, 'Torva full helm', 'head', false, [0, 0, 0, -5, -5, 59, 60, 62, -2, 57, 8, 0, 0, 1]],
  [26384, 'Torva platebody', 'body', false, [0, 0, 0, -18, -14, 117, 111, 117, -11, 142, 6, 0, 0, 1]],
  [26386, 'Torva platelegs', 'legs', false, [0, 0, 0, -24, -11, 87, 78, 79, -9, 102, 4, 0, 0, 1]],
  [21295, 'Infernal cape', 'cape', false, [4, 4, 4, 1, 1, 12, 12, 12, 12, 12, 8, 0, 0, 2]],
  [19553, 'Amulet of torture', 'amulet', false, [15, 15, 15, 0, 0, 0, 0, 0, 0, 0, 10, 0, 0, 2]],
  [22325, 'Scythe of Vitur', 'weapon', true, [70, 125, 30, -6, 0, -2, 8, 10, 0, 0, 75, 0, 0, 0]],
  [22981, 'Ferocious gloves', 'hands', false, [16, 16, 16, -16, -16, 0, 0, 0, 0, 0, 14, 0, 0, 0]],
  [13239, 'Primordial boots', 'feet', false, [2, 2, 2, -4, -1, 22, 22, 22, 0, 0, 5, 0, 0, 0]],
  [28307, 'Ultor ring', 'ring', false, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 12, 0, 0, 0]],
  [13652, 'Dragon claws', 'weapon', true, [41, 57, -4, 0, 0, 13, 26, 7, 0, 0, 56, 0, 0, 0]],
  [23995, 'Blade of Saeldor', 'weapon', false, [55, 100, 0, 0, 0, 0, 0, 0, 0, 0, 93, 0, 0, 0]],
  [22322, 'Avernic defender', 'shield', false, [30, 29, 28, -5, -4, 30, 29, 28, -5, -4, 8, 0, 0, 0]],
  [11806, 'Saradomin godsword', 'weapon', true, [0, 132, 80, 0, 0, 0, 0, 0, 0, 0, 132, 0, 0, 8]],
  [10828, 'Helm of Neitiznot', 'head', false, [0, 0, 0, 0, 0, 31, 29, 34, 3, 30, 3, 0, 0, 3]],
  [6570, 'Fire cape', 'cape', false, [1, 1, 1, 1, 1, 11, 11, 11, 11, 11, 4, 0, 0, 2]],
  [11832, 'Bandos chestplate', 'body', false, [0, 0, 0, -15, -10, 98, 93, 105, -6, 133, 4, 0, 0, 1]],
  [12954, 'Dragon defender', 'shield', false, [25, 24, 23, -3, -2, 25, 24, 23, -3, -2, 6, 0, 0, 0]],
  [11834, 'Bandos tassets', 'legs', false, [0, 0, 0, -21, -7, 71, 63, 66, -4, 93, 2, 0, 0, 1]],
  [11840, 'Dragon boots', 'feet', false, [0, 0, 0, -3, -1, 16, 17, 18, 0, 0, 4, 0, 0, 0]],
  [11773, 'Berserker ring (i)', 'ring', false, [0, 0, 0, 0, 0, 0, 0, 8, 0, 0, 8, 0, 0, 0]],
  [13576, 'Dragon warhammer', 'weapon', false, [-4, -4, 95, -4, 0, 0, 0, 0, 0, 0, 85, 0, 0, 0]],
  // Ocellus wiki example setups: cache 2746 params, read 2026-10-29.
  [33639, 'Necklace of rupture', 'amulet', false, [0, 0, 0, 0, 20, 0, 0, 0, 0, 0, 0, 8, 0, 3]],
  [33595, 'Seeking dragon arrow', 'ammo', false, [0, 0, 0, 0, 20, 0, 0, 0, 0, 0, 0, 60, 0, 0]],
  [34696, 'Diamond ascension bolts (e)', 'ammo', false, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 58, 0, 0]],
  [21944, 'Ruby dragon bolts (e)', 'ammo', false, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 122, 0, 0]],
  [28922, 'Tonalztics of Ralos', 'weapon', false, [0, 0, 0, 0, 115, 0, 0, 0, 0, 0, 0, 55, 0, 2]],
  [25818, 'Book of the Dead', 'shield', false, [0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3]],
  [31097, 'Avernic treads (max)', 'feet', false, [5, 5, 5, 11, 15, 21, 25, 25, 10, 10, 6, 3, 2, 0]],
  [24419, "Inquisitor's great helm", 'head', false, [0, 0, 10, -5, -5, 19, 10, 21, 0, 12, 6, 0, 0, 1]],
  [24420, "Inquisitor's hauberk", 'body', false, [0, 0, 16, -11, -10, 67, 55, 71, 0, 35, 4, 0, 0, 2]],
  [24421, "Inquisitor's plateskirt", 'legs', false, [0, 0, 12, -9, -5, 42, 30, 49, 0, 22, 2, 0, 0, 2]],
  [24417, "Inquisitor's mace", 'weapon', false, [52, -4, 102, 0, 0, 0, 0, 0, 0, 0, 96, 0, 0, 2]],
  [25975, 'Lightbearer', 'ring', false, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
  [30750, 'Oathplate helm', 'head', false, [0, 10, 0, -2, -7, 50, 72, 45, 0, 50, 6, 0, 0, 0]],
  [30753, 'Oathplate chest', 'body', false, [0, 16, 0, -16, -18, 105, 128, 100, -5, 112, 4, 0, 0, 0]],
  [30756, 'Oathplate legs', 'legs', false, [0, 12, 0, -12, -14, 75, 100, 73, -3, 81, 2, 0, 0, 0]],
  [27229, 'Masori body', 'body', false, [0, 0, 0, -4, 43, 37, 35, 38, 25, 33, 0, 4, 0, 0]],
  [27232, 'Masori chaps', 'legs', false, [0, 0, 0, -2, 27, 26, 24, 29, 19, 22, 0, 2, 0, 0]],
  [29806, 'Aranea boots', 'feet', false, [0, 0, 0, 5, 6, 0, 0, 0, 0, 0, 4, 0, 0, 1]],
  [12931, 'Serpentine helm', 'head', false, [0, 0, 0, -5, -5, 52, 55, 58, 0, 50, 5, 0, 0, 0]],
  [29004, 'Eclipse Moon chestplate', 'body', false, [0, 0, 0, -15, 31, 15, 18, 57, 55, 32, 3, 0, 0, 0]],
  [29007, 'Eclipse Moon tassets', 'legs', false, [0, 0, 0, -15, 17, 9, 13, 37, 31, 17, 1, 0, 0, 0]],
  [11665, 'Void melee helm', 'head', false, [0, 0, 0, 0, 0, 6, 6, 6, 6, 6, 0, 0, 0, 0]],
  [34715, 'Obligator', 'weapon', true, [22, -8, 120, 0, 0, 0, 16, 0, 3, 8, 40, 0, 0, 3]],
  [34681, 'Ascension crossbows', 'weapon', true, [0, 0, 0, 3, 34, -7, -5, 0, 10, 0, 0, 0, 0, 0]],
  [29801, 'Amulet of rancour', 'amulet', false, [25, 25, 25, -6, -8, 0, 0, 0, 0, 0, 12, 0, 0, 2]],
  [33631, 'Crimson kisten', 'weapon', true, [0, 0, 80, 0, 0, 0, 0, 0, 0, 0, 56, 0, 0, 0]],
  [21003, 'Elder maul', 'weapon', true, [0, 0, 135, 0, 0, 0, 0, 0, 0, 0, 147, 0, 0, 0]],
  [28262, 'Ice ancient sceptre', 'weapon', false, [20, -1, 50, 20, 0, 2, 3, 1, 15, 0, 60, 0, 10, -1]],
  [31106, 'Confliction gauntlets', 'hands', false, [0, 0, 0, 20, -4, 15, 18, 7, 5, 5, 0, 0, 7, 2]],
  [26243, 'Virtus robe top', 'body', false, [0, 0, 0, 35, -11, 47, 36, 56, 31, 0, 0, 0, 2, 2]],
  [29589, 'Emberlight', 'weapon', false, [63, 70, 0, 0, 0, 0, 3, 2, 5, 0, 13, 0, 0, 0]],
  [29591, 'Scorching bow', 'weapon', true, [0, 0, 0, 0, 124, 0, 0, 0, 0, 0, 0, 40, 0, 0]],
  [24780, 'Amulet of blood fury', 'amulet', false, [10, 10, 10, 10, 10, 15, 15, 15, 15, 15, 8, 0, 0, 5]],
  [13263, 'Abyssal bludgeon', 'weapon', true, [0, 0, 102, 0, 0, 0, 0, 0, 0, 0, 85, 0, 0, 0]],
  [11889, 'Zamorakian hasta', 'weapon', false, [85, 65, 65, 0, 0, 13, 13, 12, 0, 13, 75, 0, 0, 2]],
];

/** Ammo family a weapon fires, 'none' = needs no ammo (melee, staves, thrown, crystal bows). */
export type AmmoUse = 'arrow' | 'bolt' | 'javelin' | 'atlatl_dart' | 'none';

/** The player's movement seqs sent in the appearance block (recording [bas] lines). */
export interface Bas {
  readonly ready: number;
  readonly turn: number;
  readonly walk: number;
  readonly walkBack: number;
  readonly walkLeft: number;
  readonly walkRight: number;
  readonly run: number;
}

/**
 * A projectile family's wire shape (recorded local-player map_projanims): starts at `start`, ends at
 * start + base + perTile * d (d = footprint Chebyshev distance), heights in V2 units.
 */
export interface Flight {
  readonly start: number;
  readonly base: number;
  readonly perTile: number;
  readonly slope: number;
  readonly progress: number;
  readonly startHeight: number;
  readonly endHeight: number;
}

/** A spotanim with its height (local units). */
export interface Gfx {
  readonly id: number;
  readonly height: number;
}

/** What a shot looks like: projectile, launch gfx on the player, impact gfx on the target at the end cycle. */
export interface Shot {
  readonly flight: Flight;
  readonly projectile: number;
  readonly launch?: Gfx;
  readonly impact?: Gfx;
}

/** A special attack the engine implements. */
export interface SpecDef {
  readonly name: string;
  /** Attack roll multiplier. */
  readonly accuracy: number;
  /** Max hit multiplier. */
  readonly damage: number;
  /** Share of the damage dealt healed to the player. */
  readonly heal?: number;
  /** The spec's own projectile, in place of the ammo's. */
  readonly shot?: Shot;
  /** Hit lands this many ticks after the attack, whatever the distance. */
  readonly fixedDelay?: number;
  /** Enchanted bolt effect guaranteed when the attack roll hits (Zaryte crossbow Evoke). */
  readonly guaranteedBolt?: boolean;
  /** Melee defence the spec rolls against, whatever the style (wiki Special_attacks "Defence roll"). */
  readonly meleeType?: MeleeType;
  /** Dragon claws Slice and Dice: up to four accuracy rolls, four hits in two ticks. */
  readonly claws?: boolean;
  /** Healing Blade: on a successful hit restore share x damage, rounded up (at least min), of hitpoints and prayer. */
  readonly restore?: { readonly hp: number; readonly minHp: number; readonly prayer: number; readonly minPrayer: number; readonly overflow?: boolean };
  /** Share of the target's current Defence removed when the hit deals damage (Smash). */
  readonly drainDefence?: number;
  /** Player seq in place of the attack seq, started `delay` cycles after the attack. */
  readonly anim?: { readonly seq: number; readonly delay: number };
  /** Spotanim on the player at the attack. */
  readonly gfx?: Gfx & { readonly delay: number };
  /** Spotanim on the target at the attack (Energy Drain). */
  readonly targetGfx?: Gfx;
  /** Synths in place of the attack sound, delays in cycles. */
  readonly sounds?: readonly { readonly id: number; readonly delay: number }[];
  /** Godsword specs: max x1.1 (floored) before `damage` [W Armadyl_godsword "Special attack"]. */
  readonly godsword?: boolean;
  /** Hits per attack, each with its own accuracy roll unless sharedRoll; extra ticks per hit in hitTicks. */
  readonly hits?: number;
  readonly sharedRoll?: boolean;
  readonly hitTicks?: readonly number[];
  /** Max of each hit as a share of the max, rounded up (Swarm 0.4). */
  readonly perHitMax?: number;
  /** Lowest and highest damage of a hit (dark bow); minHit lands even on a miss. */
  readonly minHit?: number;
  readonly capHit?: number;
  /** Always hits for floor(lo x max) .. floor(hi x max) (Disrupt 0.5 .. 1.5). */
  readonly alwaysHit?: readonly [lo: number, hi: number];
  /** Damage type of the hit when not the weapon's (Disrupt: magic). */
  readonly hitStyle?: 'magic';
  /** Max x (1 + share per missing prayer point) (Penance 0.005). */
  readonly prayerScale?: number;
  /** Defence levels removed per damaging hit: share of the target's Magic level (Division 1/8). */
  readonly drainDefenceOfMagic?: number;
  /** Defence lowered by the damage dealt (Warstrike). */
  readonly drainByDamage?: boolean;
  /** Osmumten's fang Eviscerate: rolls 15%..100% of the max instead of the passive's 85% cap. */
  readonly fangFull?: boolean;
  /** Halberd Sweep: a second hit on a target larger than 1x1, this accuracy factor. */
  readonly largeSecond?: number;
  /** Enchanted bolts cannot activate (Annihilate). */
  readonly noBolt?: boolean;
  /** Fires at once whatever the attack delay and leaves the delay as it was (Quick Smash). */
  readonly instant?: boolean;
  /** No attack: halves melee damage taken for 100 ticks while the staff is worn (Power of Death). */
  readonly meleeShield?: boolean;
  /** No attack: Attack, Defence, Ranged and Magic drop 10% and Strength rises by 10 + a quarter of the drain (Rampage). */
  readonly rampage?: boolean;
  /** Shove: no damage; refused on a target larger than 1x1 (no energy spent, a normal attack follows). */
  readonly shove?: boolean;
  /** A runeless magic hit: base max from the Magic level, cast from `range` tiles (Immolate). */
  readonly magicHit?: { readonly max: (magic: number) => number; readonly range: number };
  /** On a successful hit a second, magic splat of lo..hi on the same tick (Saradomin's Lightning). */
  readonly magicExtra?: readonly [lo: number, hi: number];
  /** Rolls against the target's magic defence (Saradomin's blessed sword). */
  readonly defenceStyle?: 'magic';
  /** Shield Bash: Pummel style only; also hits up to 9 other npcs within 5 tiles once, each draining its highest offensive level. */
  readonly shieldBash?: boolean;
  /** Burning barrage: three accuracy rolls, the first to land picks the damage range and split. */
  readonly burningClaws?: boolean;
  /** Behead: per soul stack +12% accuracy and +6% max and min hit, stacks consumed. */
  readonly soulStacks?: boolean;
  /** Powered staff base max multiplier, before magic damage bonuses (Soul Rend 1.3). */
  readonly staffDamage?: number;
  /** Attack delay of the spec in ticks, in place of the weapon's (Soul Rend 5). */
  readonly speed?: number;
  /** Damage dealt lowers the target's magic defence bonus (Soul Rend). */
  readonly drainMagicDefence?: boolean;
  /** Brutal Swing: four accuracy rolls; n landed = (50 + 20n)% .. (90 + 20n)% of the max. */
  readonly brutalSwing?: boolean;
  /** Zorya's flow: a successful hit stores ZORYA_FLOW.attacks boosted tome attacks. */
  readonly zoryaFlow?: boolean;
}

/** Passive hit rules a weapon applies on every attack (weaponhits.ts). */
export type WeaponPassive =
  /** Two accuracy rolls on stab styles, damage 15%..85% of max [W Osmumten's_fang "Passive effects"]. */
  | 'fang'
  /** Thrust: best of 2 damage rolls (+1 each for stab and slash defence above crush), +20% / +40% max on size 2 / 3+ [W Obligator]. */
  | 'obligator'
  /** Two hits (charged), each its own accuracy roll and 0..75% of max [W Tonalztics_of_Ralos]. */
  | 'tonalztics'
  /** One hit, 0..75% of max (uncharged Tonalztics). */
  | 'tonalztics_uncharged'
  /** Two hits a tick apart, max split floor / rest, the second only after the first hits [W Dual_macuahuitl]. */
  | 'macuahuitl'
  /** Soul stacks: +1 per attack up to 5, +6% Strength level each; Behead spends them [W Soulreaper_axe]. */
  | 'soulreaper'
  /** Stored Zorya's flow attacks: 2.5x accuracy, 1.6x damage, 2-tick delay [W Zorya's_tome]. */
  | 'zorya';

/**
 * Zorya's flow follow-ups [W Zorya's_tome; cache enum 1739]: 3 attacks stored on a
 * landed spec, kept 50 ticks (30 s), each at 2.5x accuracy, 1.6x damage and a 2-tick delay. The 1.6x is applied
 * to the tome's base max like Soul Rend's (UNVERIFIED).
 */
export const ZORYA_FLOW = { attacks: 3, ticks: 50, accuracy: 2.5, damage: 1.6, speed: 2 } as const;

/** Engine-side weapon data the contract does not carry (seqs, sounds, shots, ammo rules, spec, staff max hit). */
export interface WeaponExtra {
  readonly attackSeq: number;
  /** Attack seq per combat-tab button (index = style index); absent or short = attackSeq. */
  readonly styleSeqs?: readonly number[];
  /** Ammo family it fires; ranged strength of other ammo does not count. */
  readonly ammo: AmmoUse;
  /** Only ammo whose name matches fires (ascension crossbows: ascension bolts). */
  readonly ammoMatch?: RegExp;
  /** Enchanted bolt activation chance factor (ascension crossbows 0.5). */
  readonly boltChance?: number;
  /** Ranged max hit from the Strength level and melee strength bonus (eclipse atlatl). */
  readonly strengthRanged?: boolean;
  /** Hits every npc in the 3x3 around the target too (chinchompas). */
  readonly area?: boolean;
  readonly passive?: WeaponPassive;
  /** A second attack seq it alternates with (ascension crossbows fire left then right). */
  readonly altSeq?: number;
  /** Ranged strength of ammo it always uses (blowpipe: dragon darts, docs/ux.md 3). */
  readonly impliedAmmoStrength?: number;
  /** Powered staff base max hit from the visible Magic level. */
  readonly staffMax?: (magic: number) => number;  /** Synth sound on the attack tick, delay in cycles. */
  readonly attackSound: { readonly id: number; readonly delay: number };
  readonly bas: Bas;
  /** Defend seq when hit with no shield (a shield overrides it, see blockSeqFor). */
  readonly blockSeq: number;
  /** Own shot (bowfa, blowpipe, staves); absent = the ammo's shot or none (melee). */
  readonly shot?: Shot;
  /** Projectile arc for any ammo it fires (Zaryte crossbow); absent = the ammo's own. */
  readonly ammoFlight?: Flight;
  /** Zaryte crossbow passive: stronger enchanted bolt effects. */
  readonly zaryteBolts?: boolean;
  /** Ticks added to the hit delay (Tumeken's shadow lands 1 tick after other staves). */
  readonly hitDelayExtra?: number;
  /** Area sound at the target tile when the shot lands (Tumeken's shadow 1460). */
  readonly impactSound?: number;
  /** Scythe of Vitur: 2 hits on a size-2 target, 3 on size 3+, each max half the last, own accuracy rolls. */
  readonly sweep?: boolean;
  readonly spec?: SpecDef;
}

// Flights: recorded local-player projectiles (recording index projectile stats).
export const FLIGHT = {
  arrow: { start: 41, base: 5, perTile: 5, slope: 15, progress: 11, startHeight: 163, endHeight: 146 },
  bolt: { start: 41, base: 5, perTile: 5, slope: 5, progress: 11, startHeight: 155, endHeight: 146 },
  zaryteBolt: { start: 41, base: 5, perTile: 5, slope: 5, progress: 72, startHeight: 177, endHeight: 146 },
  /** Armadyl Eye and Evoke: end 75 at every distance (12/12 recorded acb_specialattack). */
  boltSpec: { start: 41, base: 34, perTile: 0, slope: 5, progress: 11, startHeight: 155, endHeight: 146 },
  dart: { start: 32, base: 0, perTile: 5, slope: 15, progress: 105, startHeight: 142, endHeight: 146 },
  /** Powered staves (proj 1040/1252/1539): 46 + 10d. */
  staff: { start: 51, base: -5, perTile: 10, slope: 16, progress: 64, startHeight: 92, endHeight: 60 },
} as const satisfies Record<string, Flight>;

/** End cycle of a flight at distance d, relative to the attack tick. */
export function flightEnd(f: Flight, d: number): number {
  return f.start + f.base + f.perTile * d;
}

// BAS from recording [bas] appearance lines per right-hand weapon. Crossbow set measured on the Zaryte
// crossbow; the other crossbows use it UNVERIFIED. Staff set measured on the blowpipe and Trident of the
// swamp; the Sanguinesti staff uses it UNVERIFIED.
const bas = (ready: number, turn: number, walk: number, walkBack: number, walkLeft: number, walkRight: number, run: number): Bas => ({ ready, turn, walk, walkBack, walkLeft, walkRight, run });
export const BAS = {
  human: bas(808, 823, 819, 820, 821, 822, 824),
  crossbow: bas(4591, 823, 4226, 4227, 821, 822, 4228),
  staff: bas(813, 1209, 1205, 1206, 1207, 1208, 1210),
  whip: bas(808, 823, 1660, 1660, 1660, 1660, 1661),
  // Tumeken's shadow: toa_sot_ready + the zamorakian spear moves, for male and female players alike (1276 appearance
  // lines, rev 239-242). The later human_toa_shadow_* seqs (15307-15318) are not in the sim's cache.
  shadow: bas(9494, 1702, 1703, 1704, 1706, 1705, 1707),
} as const;

// Attack sounds: the synth sent on the attack tick (recordings, same tick as the attack seq or the projectile):
// 426 -> 2700 (116551), 1887 -> 1352 (bowfa), 5061 -> 2696, 7552 -> 2695 delay 20, 1658 -> 2720, 422 -> 2566,
// 1167 staves -> 178 (the swamp trident's own sound is UNVERIFIED: 12 recorded shots).
const snd = (id: number, delay = 0) => ({ id, delay });

// Block seqs on hit ticks (recordings): 424 human_unarmedblock for bows and crossbows, 1659 whip; blowpipe 430 and
// powered staves 420 UNVERIFIED.
export const SEQ_BLOCK_UNARMED = 424;
const SEQ_BLOCK_SHIELD = 1156;
const SEQ_BLOCK_BOOK = 420;
/** Books block with the staff/orb seq (UNVERIFIED). */
const BOOKS: ReadonlySet<number> = new Set([12610]);
/** Defenders: warguild_parry_defend (rec: whip 554/1, fang 2356/34 worn with a defender). */
const SEQ_BLOCK_DEFENDER = 4177;

const STAFF_SHOT = (cast: number, proj: number, impact: number, impactHeight: number): Shot => ({
  flight: FLIGHT.staff,
  projectile: proj,
  launch: { id: cast, height: 92 },
  impact: { id: impact, height: impactHeight },
});

export const UNARMED_STYLES: readonly WeaponStyle[] = [
  { name: 'Punch', style: 'melee', meleeType: 'crush', stance: 'accurate', speedDelta: 0, rangeDelta: 0 },
  { name: 'Kick', style: 'melee', meleeType: 'crush', stance: 'aggressive', speedDelta: 0, rangeDelta: 0 },
  { name: 'Block', style: 'melee', meleeType: 'crush', stance: 'defensive', speedDelta: 0, rangeDelta: 0 },
];

// Speed / range: wiki weapon_attack_speed / weapon_attack_range. Seqs: 426 human_bow, 7552
// xbows_human_fire_and_reload_pvn (11687 recorded PvM shots; 4230 is the PvP seq), 5061
// snakeboss_blowpipe_attack, 422 human_unarmedpunch, 1167 human_castwave_staff, 1658 slayer_abyssal_whip_attack.
// Specs (wiki): Armadyl Eye 50% x2 accuracy, own bolt 301, hit delay 2 (+1
// npc processing); Evoke 75% x2 accuracy, bolt 1995, guaranteed bolt effect on a hit; Toxic Siphon 50% x2
// accuracy, x1.5 damage, heals half the damage, dart 1043.
// SPEC_*: local-player spec ticks (recording index): claws seq 7514 + spot 1171 both delay 10, area sounds 4138/
// 4140/4141/4141 at 10/30/42/60 (ToB hmt_kev, Pest Control rsprox-4014); SGS seq 7640 + spot 1209, area sound
// 3869 (Colosseum, 2 specs; wiki "godwars_godsword_special_attack 3869"); DWH seq 1378 + spot 1292, synth 2520
// (ToB, MadAngel2); whip seq 1658 as usual + spot 341 h96 on the target, sound 2720 as usual (rsprox-4014);
// blowpipe seq 5061 as usual, synths 2696 + 800 (rsprox-4121, 2 specs); ZCB seq 9168 on every shot (1276 events
// in 24 files, not 7552), spec synth 5306 (Maggot, 2 specs). ACB: no local spec recorded, attack seq kept.
const SEQ_ZCB = 9168;
const XBOW = { attackSeq: 7552, ammo: 'bolt', attackSound: snd(2695, 20), bas: BAS.crossbow, blockSeq: SEQ_BLOCK_UNARMED } as const;

// Melee weapons by combat interface. Scythe: 8056 scythe_of_vitur_attack and 435 human_scythe_block are the
// player's seqs in 80 / 82 recordings with the scythe worn (recording index, inv 94 slot 3 = 22325). The others are the
// cache seq names for that interface (390 human_sword_slash, 386 human_sword_stab, 393 human_axe_chop, 7045
// dh_sword_update_slash, 401 human_blunt_pound; blocks 388 human_sword_def, 397 human_axe_block): UNVERIFIED
// against a recording, as are the BAS (human; the scythe's and 2h swords' are recorded) and the attack sound (the
// punch's 2566).
const melee = (attackSeq: number, blockSeq: number): WeaponExtra => ({ attackSeq, ammo: 'none', attackSound: snd(2566), bas: BAS.human, blockSeq });
const MELEE_EXTRA: { readonly [category: string]: WeaponExtra } = {
  scythe: { ...melee(8056, 435), bas: WEAPON_BAS.scythe },
  slash_sword: melee(390, 388),
  stab_sword: melee(386, 388),
  claw: melee(393, 397),
  axe: melee(393, 397),
  // Defends as recorded (weapons.ts categoryRows): 7056 dh_sword_update_defend (BGS, SGS), 403 human_blunt_block (DWH).
  '2h_sword': { ...melee(7045, 7056), bas: WEAPON_BAS.twoHand },
  blunt: melee(401, 403),
  spiked: melee(401, SEQ_BLOCK_UNARMED),
  obligator: melee(401, SEQ_BLOCK_UNARMED),
};
/** Extras for a catalogue weapon with no per-id row: ranged launchers reuse the measured bow / crossbow sets. */
const CATEGORY_EXTRA: { readonly [category: string]: WeaponExtra } = {
  ...MELEE_EXTRA,
  bow: { attackSeq: 426, ammo: 'arrow', attackSound: snd(2700), bas: BAS.human, blockSeq: SEQ_BLOCK_UNARMED },
  crossbow: XBOW,
};
const BOLT_SPEC_DELAY = 3;
// speed / range / spec cost: cache params 14 / 13 and enum 906; op94 = obj op 94 (combat interface via facts.ts);
// ammo = params 1562 / 1563 [CACHE]. Used only when no cache index is loaded; extra is used in both cases.
interface HandWeapon {
  readonly speed: number;
  readonly range: number;
  readonly op94: number;
  readonly specCost?: number;
  readonly ammo?: readonly [family: number, tier: number];
  /** Absent = its combat interface's (CATEGORY_EXTRA), as with the cache index. */
  readonly extra?: WeaponExtra;
}
const WEAPONS: { readonly [id: number]: HandWeapon } = {
  20997: { speed: 6, range: 10, op94: 64, ammo: [3, 75], extra: { attackSeq: 426, ammo: 'arrow', attackSound: snd(2700), bas: BAS.human, blockSeq: SEQ_BLOCK_UNARMED } },
  25865: {
    speed: 5, range: 10, op94: 106, ammo: [3, 0],
    extra: { attackSeq: 426, ammo: 'none', attackSound: snd(1352), bas: BAS.human, blockSeq: SEQ_BLOCK_UNARMED, shot: { flight: FLIGHT.arrow, projectile: 1887, launch: { id: 1888, height: 96 } } },
  },
  12926: {
    speed: 3, range: 5, op94: 24, specCost: 50,
    extra: {
      attackSeq: 5061, ammo: 'none', impliedAmmoStrength: 35, attackSound: snd(2696), bas: BAS.staff, blockSeq: 430,
      shot: { flight: FLIGHT.dart, projectile: 1122 },
      spec: { name: 'Toxic Siphon', accuracy: 2, damage: 1.5, heal: 0.5, shot: { flight: FLIGHT.dart, projectile: 1043 }, sounds: [snd(2696), snd(800)] },
    },
  },
  9185: { speed: 6, range: 7, op94: 37, ammo: [5, 61], extra: XBOW },
  11785: {
    speed: 6, range: 8, op94: 37, specCost: 50, ammo: [5, 70],
    extra: { ...XBOW, spec: { name: 'Armadyl Eye', accuracy: 2, damage: 1, shot: { flight: FLIGHT.boltSpec, projectile: 301 }, fixedDelay: BOLT_SPEC_DELAY } },
  },
  26374: {
    speed: 6, range: 8, op94: 37, specCost: 75, ammo: [5, 80],
    extra: {
      ...XBOW, attackSeq: SEQ_ZCB, ammoFlight: FLIGHT.zaryteBolt, zaryteBolts: true,
      spec: {
        name: 'Evoke', accuracy: 2, damage: 1, shot: { flight: { ...FLIGHT.boltSpec, progress: 72, startHeight: 177 }, projectile: 1995 }, fixedDelay: BOLT_SPEC_DELAY, guaranteedBolt: true,
        sounds: [snd(5306)],
      },
    },
  },
  21902: { speed: 6, range: 7, op94: 37, specCost: 60, ammo: [5, 64], extra: XBOW },
  // Wiki Trident of the swamp / Sanguinesti staff: max floor(Magic / 3) - 2 / - 1.
  12899: {
    speed: 4, range: 7, op94: 1,
    extra: { attackSeq: 1167, ammo: 'none', staffMax: (m) => Math.floor(m / 3) - 2, attackSound: snd(178), bas: BAS.staff, blockSeq: SEQ_BLOCK_BOOK, shot: STAFF_SHOT(665, 1040, 1042, 92) },
  },
  22323: {
    speed: 4, range: 7, op94: 1,
    extra: { attackSeq: 1167, ammo: 'none', staffMax: (m) => Math.floor(m / 3) - 1, attackSound: snd(178), bas: BAS.staff, blockSeq: SEQ_BLOCK_BOOK, shot: STAFF_SHOT(1540, 1539, 1541, 60) },
  },
  // Powered staves not in a preset (max from gear.ts staffBaseMax): seqs, gfx and sounds UNVERIFIED;
  // flights from recorded projectile stats (1252: 46 + 10d; 2569: st 46, 46 + 10d, sh 200 eh 124 ang 2; 2126: st 56, sh 250
  // eh 124 ang 32, end 72 + 10d). BAS and block seq as the swamp trident, UNVERIFIED.
  11905: { speed: 4, range: 7, op94: 1, extra: { attackSeq: 1167, ammo: 'none', staffMax: (m) => Math.floor(m / 3) - 5, attackSound: snd(178), bas: BAS.staff, blockSeq: SEQ_BLOCK_BOOK, shot: STAFF_SHOT(1251, 1252, 1253, 124) } },
  27275: {
    speed: 5, range: 7, op94: 1,
    extra: {
      attackSeq: 9493, ammo: 'none', staffMax: (m) => Math.floor(m / 3) + 1, attackSound: snd(6410), bas: BAS.shadow, blockSeq: SEQ_BLOCK_BOOK, hitDelayExtra: 1, impactSound: 1460,
      shot: { flight: { start: 56, base: 16, perTile: 10, slope: 32, progress: 64, startHeight: 250, endHeight: 124 }, projectile: 2126, launch: { id: 2125, height: 92 }, impact: { id: 2127, height: 124 } },
    },
  },
  28585: {
    speed: 4, range: 7, op94: 1,
    extra: {
      attackSeq: 10501, ammo: 'none', staffMax: (m) => Math.floor((8 * m + 96) / 37), attackSound: snd(178), bas: BAS.staff, blockSeq: SEQ_BLOCK_BOOK,
      shot: { flight: { start: 46, base: 0, perTile: 10, slope: 2, progress: 64, startHeight: 200, endHeight: 124 }, projectile: 2569, launch: { id: 2567, height: 92 }, impact: { id: 2568, height: 100 } },
    },
  },
  // Melee specs [W Special_attacks 15376316, Dragon_claws 15362682, Saradomin_godsword 15373602,
  // Dragon_warhammer 15362680, Abyssal_whip 15326130]; the scythe sweep [W Scythe_of_Vitur 15383921].
  // Spec seq, gfx and sounds as recorded on the local player (see the SPEC_* comment above).
  4151: {
    speed: 4, range: 1, op94: 150, specCost: 50,
    extra: {
      attackSeq: 1658, ammo: 'none', attackSound: snd(2720), bas: BAS.whip, blockSeq: 1659,
      spec: { name: 'Energy Drain', accuracy: 1.25, damage: 1, meleeType: 'slash', targetGfx: { id: 341, height: 96 } },
    },
  },
  22325: { speed: 5, range: 1, op94: 1193, extra: { ...MELEE_EXTRA.scythe!, sweep: true } },
  13652: {
    speed: 4, range: 1, op94: 65, specCost: 50,
    extra: {
      ...MELEE_EXTRA.claw!,
      spec: {
        name: 'Slice and Dice', accuracy: 1, damage: 1, meleeType: 'slash', claws: true,
        anim: { seq: 7514, delay: 10 }, gfx: { id: 1171, height: 0, delay: 10 }, sounds: [snd(4138, 10), snd(4140, 30), snd(4141, 42), snd(4141, 60)],
      },
    },
  },
  23995: { speed: 4, range: 1, op94: 21, extra: { ...MELEE_EXTRA.slash_sword!, bas: WEAPON_BAS.dsReady } },
  11806: {
    speed: 6, range: 1, op94: 61, specCost: 50,
    extra: {
      ...MELEE_EXTRA['2h_sword']!,
      spec: {
        name: 'Healing Blade', accuracy: 2, damage: 1.1, meleeType: 'slash', restore: { hp: 0.5, minHp: 10, prayer: 0.25, minPrayer: 5 },
        anim: { seq: 7640, delay: 0 }, gfx: { id: 1209, height: 0, delay: 0 }, sounds: [snd(3869)],
      },
    },
  },
  13576: {
    speed: 6, range: 1, op94: 26, specCost: 50,
    extra: {
      ...MELEE_EXTRA.blunt!,
      spec: {
        name: 'Smash', accuracy: 1, damage: 1.5, meleeType: 'crush', drainDefence: 0.3,
        anim: { seq: 1378, delay: 0 }, gfx: { id: 1292, height: 0, delay: 0 }, sounds: [snd(2520)],
      },
    },
  },
  // Ocellus wiki example setups, cache params only (no extra: specs and passives are not modelled).
  28922: { speed: 7, range: 7, op94: 24, specCost: 50 },
  24417: { speed: 4, range: 1, op94: 39 },
  34715: { speed: 5, range: 1, op94: 2543 },
  34681: { speed: 3, range: 6, op94: 37, ammo: [5, 80] },
  33631: { speed: 4, range: 1, op94: 39, specCost: 50 },
  21003: { speed: 6, range: 1, op94: 26, specCost: 50 },
  28262: { speed: 4, range: 1, op94: 1 },
  29589: { speed: 4, range: 1, op94: 21, specCost: 50 },
  29591: { speed: 5, range: 10, op94: 64, specCost: 25 },
  13263: { speed: 4, range: 1, op94: 26, specCost: 50 },
  11889: { speed: 4, range: 1, op94: 36, specCost: 25 },
};

const AMMO_KIND: { readonly [id: number]: 'arrow' | 'bolt' } = { 11212: 'arrow', 21326: 'arrow', 892: 'arrow', 9243: 'bolt', 9242: 'bolt' };

/** Ammo projectiles and launch gfx (recordings: spot on the player and proj from the player on the attack tick). */
const AMMO_SHOT: { readonly [id: number]: Shot } = {
  11212: { flight: FLIGHT.arrow, projectile: 1120, launch: { id: 1116, height: 96 } },
  21326: { flight: FLIGHT.arrow, projectile: 1384, launch: { id: 1385, height: 96 } },
  892: { flight: FLIGHT.arrow, projectile: 15, launch: { id: 24, height: 96 } },
  9243: { flight: FLIGHT.bolt, projectile: 27 },
  9242: { flight: FLIGHT.bolt, projectile: 27 },
};

/**
 * Enchanted bolt effects (wiki Diamond bolts (e), Ruby bolts (e); no diary chance boost; Zaryte crossbow
 * passive values). Diamond: hits regardless of accuracy, max hit x1.15 (Zaryte x1.26). Ruby: 20% of the
 * target's hp, cap 100 (Zaryte 22%, cap 110), costs the player 10% of their hp. Spot on the target: 758
 * xbows_diamond_tips_spotanim, 754 xbows_blood_sacrifice_spot_anim.
 */
export type BoltEffect =
  | { readonly kind: 'diamond'; readonly chance: number; readonly spot: number; readonly maxHit: number; readonly zaryteMaxHit: number }
  | { readonly kind: 'ruby'; readonly chance: number; readonly spot: number; readonly percent: number; readonly cap: number; readonly zarytePercent: number; readonly zaryteCap: number };
const BOLT_EFFECT: { readonly [id: number]: BoltEffect } = {
  9243: { kind: 'diamond', chance: 0.1, spot: 758, maxHit: 1.15, zaryteMaxHit: 1.26 },
  9242: { kind: 'ruby', chance: 0.06, spot: 754, percent: 20, cap: 100, zarytePercent: 22, zaryteCap: 110 },
};
export function boltEffect(ammoId: number | undefined): BoltEffect | undefined {
  return ammoId !== undefined ? BOLT_EFFECT[ammoId] : undefined;
}

export const UNARMED = {
  speed: 4,
  range: 1,
  category: 'unarmed',
  styles: UNARMED_STYLES,
  extra: { attackSeq: 422, ammo: 'none', attackSound: snd(2566), bas: BAS.human, blockSeq: SEQ_BLOCK_UNARMED } as WeaponExtra,
};

/** The shot a weapon fires with the worn ammo, null for melee or a weapon with no visible shot. */
export function shotFor(extra: WeaponExtra, ammoId: number | undefined): Shot | null {
  if (extra.shot) return extra.shot;
  if (extra.ammo === 'none' || ammoId === undefined) return null;
  const s = AMMO_SHOT[ammoId] ?? ammoShot(KIT, itemName(ammoId) ?? '', extra.ammo);
  if (!s) return null;
  return extra.ammoFlight ? { ...s, flight: extra.ammoFlight } : s;
}

/** Defend seq: a shield overrides the weapon (book -> 420, any other shield -> 1156; UNVERIFIED). */
export function blockSeqFor(extra: WeaponExtra, shieldId: number | undefined): number {
  if (shieldId !== undefined && /defender$/i.test(itemName(shieldId) ?? '')) return SEQ_BLOCK_DEFENDER;
  if (shieldId !== undefined) return BOOKS.has(shieldId) ? SEQ_BLOCK_BOOK : SEQ_BLOCK_SHIELD;
  return extra.blockSeq;
}

// Weight in kg (cache op 75 grams / 1000; the first rows were read from the wiki and match it). Ammo weighs 0.
const WEIGHT: { readonly [id: number]: number } = {
  20997: 1.814, 12926: 0.5, 9185: 6, 11785: 6, 26374: 6, 21902: 6, 25865: 1.5, 12899: 1.814, 22323: 1.5, 4151: 0.453,
  27235: 1.5, 27238: 10, 27241: 8.5, 11826: 0.5, 11828: 4, 11830: 1, 19547: 0.01, 22109: 5.896, 10499: 4.535,
  28951: 0.453, 26235: 1, 13237: 1.814, 28310: 0.012, 21000: 5.443, 2503: 6.803, 2497: 5.443, 2491: 0.283,
  6328: 0.34, 1169: 0.907, 1712: 0.01, 11771: 0.004, 12610: 1, 7462: 0.226, 11664: 0.453, 11663: 0.453,
  8839: 6.803, 8840: 8.164, 8842: 0.453, 13072: 6.803, 13073: 8.164, 21018: 0.453, 21021: 2.721, 21024: 1.814,
  12002: 0.005, 21791: 0.453, 19544: 0.25, 13235: 1.814, 27251: 3.708, 28313: 0.012, 11770: 0.004,
  385: 0.65, 391: 0.4, 3144: 0.65,
  6685: 0.035, 6687: 0.03, 6689: 0.025, 6691: 0.02, 3024: 0.035, 3026: 0.03, 3028: 0.025, 3030: 0.02,
  2434: 0.035, 139: 0.03, 141: 0.025, 143: 0.02, 2444: 0.035, 169: 0.03, 171: 0.025, 173: 0.02,
  22461: 0.135, 22464: 0.03, 22467: 0.03, 22470: 0.03, 3040: 0.035, 3042: 0.03, 3044: 0.025, 3046: 0.02,
  26382: 2.721, 26384: 9.979, 26386: 9.071, 21295: 1.814, 19553: 0.01, 22325: 3.175, 22981: 0.226, 13239: 1.814,
  28307: 0.012, 13652: 0.907, 23995: 1.814, 22322: 0.453, 11806: 10, 10828: 2.267, 6570: 1.814, 11832: 12,
  12954: 0.453, 11834: 8, 11840: 1, 11773: 0.004, 13576: 2, 13441: 0.4, 23685: 0.035, 10925: 0.035,
  33639: 0.01, 33595: 0.016, 34696: 0.018, 21944: 0.018, 28922: 3, 25818: 0.2, 31097: 1.814, 24419: 2.721, 24420: 9.979,
  24421: 9.071, 24417: 1.814, 25975: 0.05, 30750: 2.721, 30753: 9.979, 30756: 9.071, 27229: 8, 27232: 7, 29806: 1,
  12931: 0.9, 29004: 3, 29007: 1, 11665: 0.453, 34715: 4.989, 34681: 6, 29801: 0.012, 33631: 2.825, 21003: 5.443,
  28262: 2.267, 31106: 0.226, 26243: 2.895, 29589: 0.907, 29591: 1.814, 24780: 0.02, 13263: 6, 11889: 3, 12695: 0.035,
  23733: 0.035,
};

/** Offline consumables: names as in the cache, effects from facts.ts. */
const HAND_CONSUMABLES: readonly (readonly [kind: 'food' | 'potion', name: string, ids: readonly number[]])[] = [
  ['food', 'Shark', [385]],
  ['food', 'Manta ray', [391]],
  ['food', 'Cooked karambwan', [3144]],
  ['food', 'Anglerfish', [13441]],
  ['potion', 'Saradomin brew', [6685, 6687, 6689, 6691]],
  ['potion', 'Super restore', [3024, 3026, 3028, 3030]],
  ['potion', 'Prayer potion', [2434, 139, 141, 143]],
  ['potion', 'Ranging potion', [2444, 169, 171, 173]],
  ['potion', 'Bastion potion', [22461, 22464, 22467, 22470]],
  ['potion', 'Magic potion', [3040, 3042, 3044, 3046]],
  ['potion', 'Divine super combat potion', [23685, 23688, 23691, 23694]],
  ['potion', 'Sanfew serum', [10925, 10927, 10929, 10931]],
  ['potion', 'Super combat potion', [12695, 12697, 12699, 12701]],
  ['potion', 'Divine ranging potion', [23733, 23736, 23739, 23742]],
];

/** Ammo family / tier params for the offline ammo rows [CACHE]. */
const HAND_AMMO: { readonly [id: number]: readonly [number, number] } = { 11212: [3, 60], 21326: [3, 50], 892: [3, 40], 9243: [5, 46], 9242: [5, 46], 33595: [3, 60], 34696: [5, 80], 21944: [5, 64] };

const handItem = (id: number, name: string, kind: CatalogueItem['kind'], slot: number, rest: Partial<CatalogueItem> = {}): CatalogueItem => ({
  id, name, kind, slot, twoHanded: false, bonuses: [], speed: 0, range: 0, category: -1, specCost: 0, reqs: [], weight: WEIGHT[id] ?? 0,
  members: true, stackable: false, tradeable: true, ammoFamily: 0, ammoTier: 0, potionFamily: 0, aliases: [], ...rest,
});
const WEARPOS: { readonly [s in EquipSlot]: number } = { head: 0, cape: 1, amulet: 2, weapon: 3, body: 4, shield: 5, legs: 7, hands: 9, feet: 10, ring: 12, ammo: 13, quiver: 13 };

/** The offline index: ROWS, WEAPONS and HAND_CONSUMABLES in the cache record shape. */
export const HAND_INDEX: CatalogueIndex = {
  cacheId: 0,
  items: [
    ...ROWS.map(([id, name, slot, twoHanded, b]) => {
      const w = WEAPONS[id];
      const ammo = w?.ammo ?? HAND_AMMO[id];
      return handItem(id, name, 'equip', WEARPOS[slot], {
        twoHanded, bonuses: b,
        ...(w ? { speed: w.speed, range: w.range, category: w.op94, specCost: w.specCost ?? 0 } : {}),
        ...(ammo ? { ammoFamily: ammo[0], ammoTier: ammo[1] } : {}),
      });
    }),
    ...HAND_CONSUMABLES.flatMap(([kind, name, ids]) =>
      ids.map((id, i) => handItem(id, ids.length > 1 ? `${name}(${ids.length - i})` : name, kind, -1)),
    ),
  ],
};

// The catalogue the last createItemTables call built; the module-level lookups below read it.
let active: ItemCatalogue = createItemCatalogue(HAND_INDEX);

/**
 * Item tables over the cache index (src/cache loadItemIndex), or the offline preset set with no index. The
 * result also drives itemName / itemWeight / ammoKind / weaponExtra, so build it once per page.
 */
export function createItemTables(index?: CatalogueIndex): ItemCatalogue & ItemTables {
  active = createItemCatalogue(index ?? HAND_INDEX);
  builtExtra.clear();
  handByBase = null;
  return active;
}

export function itemName(id: number): string | undefined {
  return active.name(id);
}

/** Kg of one item (worn or carried); 0 when unknown. */
export function itemWeight(id: number): number {
  return active.weight(id);
}

const KIT: WeaponKit = { flight: FLIGHT, human: BAS.human, staff: BAS.staff, crossbow: BAS.crossbow };
let categoryRowsCache: ReturnType<typeof categoryRows> | null = null;
/** Built extras per catalogue entry id; cleared with each createItemTables. */
const builtExtra = new Map<number, WeaponExtra>();

/** A combat interface's extra: the measured CATEGORY_EXTRA set, else weapons.ts categoryRows. */
function categoryExtra(category: string): WeaponExtra | undefined {
  const rows = (categoryRowsCache ??= categoryRows(KIT));
  const row = rows[category];
  const own = CATEGORY_EXTRA[category];
  if (!row) return own;
  if (own) return { ...own, bas: row.bas ?? own.bas, styleSeqs: category === 'bow' || category === 'crossbow' || category === 'scythe' ? [] : row.styleSeqs };
  return { attackSeq: row.styleSeqs[0]!, styleSeqs: row.styleSeqs, ammo: row.ammo ?? 'none', attackSound: snd(row.sound), bas: row.bas ?? BAS.human, blockSeq: row.block };
}

function buildExtra(e: Pick<CatalogueEntry, 'name' | 'weaponCategory' | 'ammo'>): WeaponExtra {
  const cat = e.weaponCategory ?? '';
  let base = categoryExtra(cat) ?? UNARMED.extra;
  if (cat === 'bow' && e.ammo === 'none') base = WEAPONS[25865]!.extra!; // crystal bows fire their own arrow
  if (cat === 'thrown' || cat === 'chinchompa') {
    const shot = thrownShot(KIT, e.name);
    // Knives, thrownaxes and javelins: human_stake2_pvn (rec: Blisterwood stake 259/2), UNVERIFIED for the others.
    const knife = /knife|thrownaxe|throwing axe|javelin|stake|spine/i.test(e.name);
    base = { ...base, ...(shot ? { shot } : {}), ...(knife ? { attackSeq: 7617, styleSeqs: [] } : {}), ...(cat === 'chinchompa' ? { area: true } : {}) };
  }
  const base0 = weaponBaseName(e.name);
  const rule = WEAPON_RULES.find((r) => r.name.test(e.name)) ?? WEAPON_RULES.find((r) => r.name.test(base0));
  return rule ? { ...base, ...rule.extra(base, KIT, e.name) } : base;
}

/** Name without ornament / charge tags and recolour prefixes: "Holy sanguinesti staff (uncharged)" -> "sanguinesti staff". */
export function weaponBaseName(name: string): string {
  let n = name.toLowerCase().trim();
  for (let prev = ''; prev !== n; ) {
    prev = n;
    n = n.replace(/\s*\([^()]*\)\s*$/, '').replace(/^(corrupted|holy|sanguine|frozen|volcanic) /, '');
  }
  return n;
}
let handByBase: Map<string, WeaponExtra> | null = null;

export function weaponExtra(id: number | undefined): WeaponExtra {
  if (id === undefined) return UNARMED.extra;
  const e = active.entry(id);
  const own = WEAPONS[e?.id ?? id]?.extra;
  // A hand row without a spec takes its name rule's (Dragon crossbow Annihilate).
  if (own && (own.spec || !e)) return own;
  if (own && e) {
    let x = builtExtra.get(e.id);
    if (!x) {
      const spec = WEAPON_RULES.find((r) => r.name.test(e.name))?.extra(own, KIT, e.name).spec;
      builtExtra.set(e.id, (x = spec ? { ...own, spec } : own));
    }
    return x;
  }
  if (!e || e.equipSlot !== 'weapon') return UNARMED.extra;
  let x = builtExtra.get(e.id);
  if (!x) {
    x = handRowByName(e.name) ?? buildExtra(e);
    builtExtra.set(e.id, x);
  }
  return x;
}

/** Ornament, charge and recolour copies of a hand row take its extra (Abyssal whip (or), Holy sanguinesti staff). */
function handRowByName(name: string): WeaponExtra | undefined {
  if (!handByBase) {
    handByBase = new Map();
    for (const [wid, w] of Object.entries(WEAPONS)) {
      const n = active.name(Number(wid));
      if (w.extra && n && !handByBase.has(weaponBaseName(n))) handByBase.set(weaponBaseName(n), w.extra);
    }
  }
  return handByBase.get(weaponBaseName(name));
}

/**
 * A worn weapon's movement set when the tables may lack it (the stage embed loads no item index): its row when they
 * have one, else as weaponExtra would build it from its cache name and combat interface (obj op 94).
 */
export function weaponBasOf(id: number, name: string, op94: number): Bas {
  if (active.entry(id) || WEAPONS[id]) return weaponExtra(id).bas;
  let x = builtExtra.get(id);
  if (!x) builtExtra.set(id, (x = handRowByName(name) ?? buildExtra({ name, weaponCategory: weaponCategory(name, op94), ammo: null })));
  return x.bas;
}

/** Attack seq of a style button (WeaponExtra.styleSeqs, else attackSeq). */
export function attackSeqFor(extra: WeaponExtra, styleIndex: number): number {
  return extra.styleSeqs?.[styleIndex] ?? extra.attackSeq;
}

/** Every weapon's extra data plus unarmed, and the ammo shots and bolt effects (asset manifest). */
export function allWeaponData(): { extras: WeaponExtra[]; shots: Shot[]; boltSpots: number[]; shieldBlocks: number[] } {
  return {
    extras: [...new Set([UNARMED.extra, ...Object.values(WEAPONS).flatMap((w) => (w.extra ? [w.extra] : [])),...Object.values(CATEGORY_EXTRA)])],
    shots: Object.values(AMMO_SHOT),
    boltSpots: Object.values(BOLT_EFFECT).map((b) => b.spot),
    shieldBlocks: [SEQ_BLOCK_SHIELD, SEQ_BLOCK_BOOK, SEQ_BLOCK_DEFENDER],
  };
}

/** Ammo family for the ammo checks of WeaponExtra.ammo; bolt racks and non-ammo are undefined. */
export function ammoKind(id: number): Exclude<AmmoUse, 'none'> | undefined {
  const f = active.ammoFamily(id) ?? AMMO_KIND[id];
  return f === 'arrow' || f === 'bolt' || f === 'javelin' || f === 'atlatl_dart' ? f : undefined;
}

/** Why this ammo cannot be fired by this weapon (ammoMatch), or null. */
export function ammoMismatch(extra: WeaponExtra, ammoId: number): string | null {
  if (!extra.ammoMatch || extra.ammoMatch.test(itemName(ammoId) ?? '')) return null;
  return 'You can only use ascension bolts with these crossbows.';
}

/** Void sets (docs/engine.md 7): helm + top + robe + gloves; elite pieces count. */
export const VOID = {
  rangedHelm: 11664,
  mageHelm: 11663,
  tops: [8839, 13072],
  robes: [8840, 13073],
  gloves: 8842,
  eliteTop: 13072,
  eliteRobe: 13073,
} as const;
