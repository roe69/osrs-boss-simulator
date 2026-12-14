// Hand-written game facts the cache does not hold (docs/items.md 4, 7): which combat interface a weapon uses,
// each interface's buttons, ammo families and tiers, food heals and potion effects. Each table cites its
// source; nothing here is copied from a wiki table - rows are restated facts, one per line.

import type { ConsumableDef, Skill, WeaponStyle } from '../../shared';

// ---- weapon category (combat interface) ---------------------------------------------------------------

/**
 * Obj op 94 -> combat interface, for the op 94 values where one interface covers the whole category
 * [CACHE scan of cache 2746, 2026-10-28: names per value; docs/items.md 4.2]. 1 (staves), 15 (degradables)
 * and 26 (blunt) mix interfaces and are refined by WEAPON_NAME_RULES.
 */
export const CATEGORY_BY_OP94: { readonly [op94: number]: string } = {
  1: 'staff', 21: 'slash_sword', 24: 'thrown', 25: 'stab_sword', 26: 'blunt', 35: 'axe', 36: 'spear',
  37: 'crossbow', 39: 'spiked', 42: 'banner', 55: 'blunt', 61: '2h_sword', 64: 'bow', 65: 'claw', 66: 'polearm',
  67: 'pickaxe', 92: 'polestaff', 106: 'bow', 150: 'whip', 273: 'polearm', 567: 'crossbow', 572: 'chinchompa',
  586: 'salamander', 1014: 'bulwark', 2418: 'multi_melee', 1193: 'scythe', 1588: 'partisan', 2447: 'flail', 2543: 'obligator', 2544: 'powered_staff',
};

/**
 * Name rules, checked before CATEGORY_BY_OP94 (first match wins). Interfaces per each weapon's wiki page
 * (combat style in the infobox): Scythe_of_Vitur, Armadyl_godsword, Crystal_bow, Venator_bow, Crystal_halberd,
 * Abyssal_bludgeon, Trident_of_the_seas, Sanguinesti_staff, Tumeken's_shadow, Accursed_sceptre,
 * Thammaron's_sceptre, Warped_sceptre, Eye_of_Ayak, Dawnbringer, Crystal_staff, Staff_of_light,
 * Staff_of_the_dead, Toxic_staff_of_the_dead, Staff_of_balance, Verac's_flail, Dinh's_bulwark, Obligator.
 */
export const WEAPON_NAME_RULES: readonly (readonly [RegExp, string])[] = [
  [/scythe of vitur/i, 'scythe'],
  [/godsword/i, '2h_sword'],
  [/^(new )?crystal bow|venator bow/i, 'bow'],
  [/^(new )?crystal halberd/i, 'polearm'],
  [/bulwark/i, 'bulwark'],
  [/bludgeon/i, 'bludgeon'],
  [/trident|sanguinesti staff|tumeken's shadow|accursed sceptre|thammaron's sceptre|warped sceptre|eye of ayak|dawnbringer|^(corrupted|crystal) staff \(/i, 'powered_staff'],
  [/staff of (light|the dead|balance)|toxic staff/i, 'bladed_staff'],
  [/flail/i, 'flail'],
  [/^obligator$/i, 'obligator'],
  [/^(dramen|lunar) staff|staff of collection|nutcracker staff|hiking staff/i, 'staff'],
];

/** Combat interface of a weapon from its name and op 94; null = unknown (fights unarmed). */
export function weaponCategory(name: string, op94: number): string | null {
  for (const [re, cat] of WEAPON_NAME_RULES) if (re.test(name)) return cat;
  return CATEGORY_BY_OP94[op94] ?? null;
}

/**
 * Dinh's bulwark [W Dinh's_bulwark]: "while the Block style is chosen, players lose the ability to attack"; it cuts
 * damage taken by 20% (floored, UNVERIFIED rounding) and Pummel adds
 * max(0, floor((stab + slash + crush + ranged defence - 800) / 12 - 38)) to the melee strength bonus.
 */
export const BULWARK_BLOCK_DAMAGE = 0.8;
export function bulwarkBlocks(category: string, style: WeaponStyle): boolean {
  return category === 'bulwark' && style.stance === 'defensive';
}
export function pummelStrength(category: string, style: WeaponStyle, def: { readonly stab: number; readonly slash: number; readonly crush: number; readonly ranged: number }): number {
  if (category !== 'bulwark' || style.stance === 'defensive') return 0;
  return Math.max(0, Math.floor((def.stab + def.slash + def.crush + def.ranged - 800) / 12 - 38));
}

// ---- interface buttons ---------------------------------------------------------------------------------

type Stance = 'accurate' | 'aggressive' | 'controlled' | 'defensive' | 'rapid' | 'longrange';
const m = (name: string, meleeType: 'stab' | 'slash' | 'crush', stance: Stance): WeaponStyle => ({ name, style: 'melee', meleeType, stance, speedDelta: 0, rangeDelta: 0 });
const r = (name: string, stance: Stance): WeaponStyle => ({
  name, style: 'ranged', stance, speedDelta: stance === 'rapid' ? -1 : 0, rangeDelta: stance === 'longrange' ? 2 : 0,
});
const g = (name: string, stance: Stance): WeaponStyle => ({ name, style: 'magic', stance, speedDelta: 0, rangeDelta: stance === 'longrange' ? 2 : 0 });

/**
 * Buttons per interface [WIKI Weapons/Types 15378242; rapid -1 tick per WIKI Attack_speed 15379352,
 * longrange +2 tiles]. Autocast on staves: `autocastSpells` (shared/spells.ts), picked on the combat tab.
 */
export const STYLES_BY_CATEGORY: { readonly [category: string]: readonly WeaponStyle[] } = {
  unarmed: [m('Punch', 'crush', 'accurate'), m('Kick', 'crush', 'aggressive'), m('Block', 'crush', 'defensive')],
  blunt: [m('Pound', 'crush', 'accurate'), m('Pummel', 'crush', 'aggressive'), m('Block', 'crush', 'defensive')],
  bludgeon: [m('Pound', 'crush', 'aggressive'), m('Pummel', 'crush', 'aggressive'), m('Smash', 'crush', 'aggressive')],
  staff: [m('Bash', 'crush', 'accurate'), m('Pound', 'crush', 'aggressive'), m('Focus', 'crush', 'defensive')],
  bladed_staff: [m('Jab', 'stab', 'accurate'), m('Swipe', 'slash', 'aggressive'), m('Fend', 'crush', 'defensive')],
  polestaff: [m('Bash', 'crush', 'accurate'), m('Pound', 'crush', 'aggressive'), m('Block', 'crush', 'defensive')],
  powered_staff: [g('Accurate', 'accurate'), g('Accurate', 'accurate'), g('Longrange', 'longrange')],
  stab_sword: [m('Stab', 'stab', 'accurate'), m('Lunge', 'stab', 'aggressive'), m('Slash', 'slash', 'aggressive'), m('Block', 'stab', 'defensive')],
  slash_sword: [m('Chop', 'slash', 'accurate'), m('Slash', 'slash', 'aggressive'), m('Lunge', 'stab', 'controlled'), m('Block', 'slash', 'defensive')],
  '2h_sword': [m('Chop', 'slash', 'accurate'), m('Slash', 'slash', 'aggressive'), m('Smash', 'crush', 'aggressive'), m('Block', 'slash', 'defensive')],
  axe: [m('Chop', 'slash', 'accurate'), m('Hack', 'slash', 'aggressive'), m('Smash', 'crush', 'aggressive'), m('Block', 'slash', 'defensive')],
  pickaxe: [m('Spike', 'stab', 'accurate'), m('Impale', 'stab', 'aggressive'), m('Smash', 'crush', 'aggressive'), m('Block', 'stab', 'defensive')],
  spear: [m('Lunge', 'stab', 'controlled'), m('Swipe', 'slash', 'controlled'), m('Pound', 'crush', 'controlled'), m('Block', 'stab', 'defensive')],
  polearm: [m('Jab', 'stab', 'controlled'), m('Swipe', 'slash', 'aggressive'), m('Fend', 'stab', 'defensive')],
  spiked: [m('Pound', 'crush', 'accurate'), m('Pummel', 'crush', 'aggressive'), m('Spike', 'stab', 'controlled'), m('Block', 'crush', 'defensive')],
  claw: [m('Chop', 'slash', 'accurate'), m('Slash', 'slash', 'aggressive'), m('Lunge', 'stab', 'controlled'), m('Block', 'slash', 'defensive')],
  whip: [m('Flick', 'slash', 'accurate'), m('Lash', 'slash', 'controlled'), m('Deflect', 'slash', 'defensive')],
  scythe: [m('Reap', 'slash', 'accurate'), m('Chop', 'slash', 'aggressive'), m('Jab', 'crush', 'aggressive'), m('Block', 'slash', 'defensive')],
  banner: [m('Lunge', 'stab', 'accurate'), m('Swipe', 'slash', 'aggressive'), m('Pound', 'crush', 'controlled'), m('Block', 'stab', 'defensive')],
  partisan: [m('Stab', 'stab', 'accurate'), m('Lunge', 'stab', 'aggressive'), m('Pound', 'crush', 'aggressive'), m('Block', 'stab', 'defensive')],
  flail: [m('Pound', 'crush', 'accurate'), m('Pummel', 'crush', 'controlled'), m('Block', 'crush', 'defensive')],
  // [W Infernal_tecpatl]: Poke stab, Slash, Pound crush, Block slash; the stances are UNVERIFIED.
  multi_melee: [m('Poke', 'stab', 'accurate'), m('Slash', 'slash', 'aggressive'), m('Pound', 'crush', 'aggressive'), m('Block', 'slash', 'defensive')],
  bulwark: [m('Pummel', 'crush', 'accurate'), m('Block', 'crush', 'defensive')],
  // [WIKI Obligator 2026-10-29]: Smash attacks in 3 ticks, not 5; the thrust's reach and extra rolls are not modelled.
  obligator: [m('Thrust', 'crush', 'accurate'), m('Thrust', 'crush', 'aggressive'), { ...m('Smash', 'crush', 'aggressive'), speedDelta: -2 }],
  bow: [r('Accurate', 'accurate'), r('Rapid', 'rapid'), r('Longrange', 'longrange')],
  crossbow: [r('Accurate', 'accurate'), r('Rapid', 'rapid'), r('Longrange', 'longrange')],
  thrown: [r('Accurate', 'accurate'), r('Rapid', 'rapid'), r('Longrange', 'longrange')],
  chinchompa: [r('Short fuse', 'accurate'), r('Medium fuse', 'rapid'), r('Long fuse', 'longrange')],
  salamander: [m('Scorch', 'slash', 'aggressive'), r('Flare', 'accurate'), g('Blaze', 'defensive')],
};

// ---- ammo ----------------------------------------------------------------------------------------------

export type AmmoFamily = 'arrow' | 'bolt' | 'javelin' | 'bolt_rack' | 'atlatl_dart';

/** Param 1562 values [CACHE, docs/items.md 3.2]. */
export const AMMO_FAMILY_PARAM: { readonly [p: number]: AmmoFamily } = { 3: 'arrow', 5: 'bolt', [-6]: 'javelin', [-7]: 'bolt_rack', [-8]: 'atlatl_dart' };
/** Ammo op 94 values [CACHE scan 2026-10-28: 62/701 arrows, 63/2542 bolts, 601 javelins, 38 bolt racks, 1915 atlatl darts]. */
export const AMMO_FAMILY_OP94: { readonly [op94: number]: AmmoFamily } = { 62: 'arrow', 701: 'arrow', 63: 'bolt', 2542: 'bolt', 601: 'javelin', 38: 'bolt_rack', 1915: 'atlatl_dart' };

/**
 * Ammo tier by material when param 1563 is absent. Arrows: the Ranged level of the lowest bow that fires them
 * [WIKI Arrows]; param 1563 agrees where present (adamant 30, rune 40, amethyst 50, dragon 60). Bolts: the
 * crossbow's level [WIKI Bolts]; param agrees (mithril 36, adamant 46, runite 61, dragon 64). Gem bolts take
 * their base bolt's tier (opal bronze ... onyx runite) [WIKI Bolts]. Checked in order: "dragon" before gems.
 */
export const ARROW_TIERS: readonly (readonly [RegExp, number])[] = [
  [/dragon/i, 60], [/amethyst/i, 50], [/rune/i, 40], [/adamant/i, 30], [/mithril/i, 20], [/steel/i, 5], [/./, 1],
];
export const BOLT_TIERS: readonly (readonly [RegExp, number])[] = [
  [/dragon bolts|dragon\b/i, 64], [/runite|dragonstone|onyx/i, 61], [/adamant|ruby|diamond/i, 46],
  [/mithril|sapphire|emerald/i, 36], [/steel|topaz/i, 31], [/iron|pearl/i, 26], [/blurite|jade/i, 16], [/./, 1],
];

export function tierByName(family: AmmoFamily, name: string): number {
  const rules = family === 'arrow' ? ARROW_TIERS : family === 'bolt' ? BOLT_TIERS : null;
  if (!rules) return 0;
  for (const [re, t] of rules) if (re.test(name)) return t;
  return 0;
}

// ---- food ----------------------------------------------------------------------------------------------

/**
 * Heal per bite, single-bite foods only [WIKI Food 15373716; RL ItemStatChanges food(n)]. Karambwan is combo
 * food (attack delay 2, eaten in the same tick as other food) [WIKI Cooked_karambwan 15364632].
 * Anglerfish is formula food: see anglerfishHeal. Gauntlet fish: paddlefish 20, crystal / corrupted paddlefish 16
 * and combo food like karambwan [WIKI Paddlefish 15352020, Crystal_paddlefish 15190373, Corrupted_paddlefish 15190372].
 */
export const FOOD_HEALS: { readonly [name: string]: number } = {
  Shrimps: 3, Anchovies: 1, Sardine: 4, Herring: 5, Mackerel: 6, Trout: 7, Cod: 7, Pike: 8, Salmon: 9, Tuna: 10,
  Lobster: 12, Bass: 13, Swordfish: 14, Monkfish: 16, Shark: 20, 'Sea turtle': 21, 'Manta ray': 22, 'Dark crab': 22,
  'Tuna potato': 22, 'Potato with cheese': 16, 'Potato with butter': 14, 'Cooked karambwan': 18,
  Paddlefish: 20, 'Crystal paddlefish': 16, 'Corrupted paddlefish': 16,
};
export const COMBO_FOOD: ReadonlySet<string> = new Set(['Cooked karambwan', 'Crystal paddlefish', 'Corrupted paddlefish']);

/**
 * Anglerfish heal at Hitpoints level x: floor(x/10) + 2 floor(x/25) + 5 floor(x/93) + 2; it may heal above the
 * level by that amount (121 at 99) [WIKI Anglerfish "Healing"].
 */
export function anglerfishHeal(x: number): number {
  return Math.floor(x / 10) + 2 * Math.floor(x / 25) + 5 * Math.floor(x / 93) + 2;
}

// ---- potions -------------------------------------------------------------------------------------------

/** Effect per dose; extra fields the engine does not apply yet are kept on the def for the ui and later use. */
export interface PotionFact {
  readonly boosts?: ConsumableDef['boosts'];
  readonly restorePrayer?: ConsumableDef['restorePrayer'];
  readonly restoreStats?: ConsumableDef['restoreStats'];
  readonly restoreEnergy?: number;
  readonly restoreSpec?: number;
  readonly cure?: ConsumableDef['cure'];
  /** Divine: costs 10 hitpoints on drink, boost held for 500 ticks [WIKI Divine_potion 15203520]. */
  readonly divine?: boolean;
  /** Short ui description ("+5+15% Att/Str/Def"). */
  readonly label: string;
}

const b = (skill: Skill, flat: number, percent: number) => ({ skill, flat, percent });
const STR3 = (s: Skill) => b(s, 3, 10);
const SUP = (s: Skill) => b(s, 5, 15);

/**
 * Per dose, by base name (dose suffix stripped). Sources: [WIKI Attack_potion], [WIKI Super_combat_potion
 * 15281186] (+5 + 15%), [WIKI Ranging_potion 15293943] (+4 + 10%), [WIKI Magic_potion 15247721] (+4),
 * [WIKI Bastion_potion 15293966], [WIKI Battlemage_potion], [WIKI Saradomin_brew 15322175], [WIKI
 * Super_restore 15183989], [WIKI Prayer_potion 15374387], [WIKI Sanfew_serum 15236706], [WIKI
 * Restore_potion] (+10 + 30%, not prayer). Barbarian mixes share their potion's effect and heal 6 on the food
 * timer [WIKI Prayer_potion 15374387].
 */
export const POTIONS: { readonly [base: string]: PotionFact } = {
  'Attack potion': { boosts: [STR3('attack')], label: '+3+10% Attack' },
  'Strength potion': { boosts: [STR3('strength')], label: '+3+10% Strength' },
  'Defence potion': { boosts: [STR3('defence')], label: '+3+10% Defence' },
  'Combat potion': { boosts: [STR3('attack'), STR3('strength')], label: '+3+10% Att/Str' },
  'Super attack': { boosts: [SUP('attack')], label: '+5+15% Attack' },
  'Super strength': { boosts: [SUP('strength')], label: '+5+15% Strength' },
  'Super defence': { boosts: [SUP('defence')], label: '+5+15% Defence' },
  'Super combat potion': { boosts: [SUP('attack'), SUP('strength'), SUP('defence')], label: '+5+15% Att/Str/Def' },
  'Ranging potion': { boosts: [b('ranged', 4, 10)], label: '+4+10% Ranged' },
  'Magic potion': { boosts: [b('magic', 4, 0)], label: '+4 Magic' },
  'Bastion potion': { boosts: [b('ranged', 4, 10), b('defence', 5, 15)], label: '+4+10% Ranged, +5+15% Def' },
  'Battlemage potion': { boosts: [b('magic', 4, 0), b('defence', 5, 15)], label: '+4 Magic, +5+15% Def' },
  'Saradomin brew': {
    boosts: [b('hitpoints', 2, 15), b('defence', 2, 20), b('attack', -2, -10), b('strength', -2, -10), b('ranged', -2, -10), b('magic', -2, -10)],
    label: 'Heals 15%+2, +20%+2 Def',
  },
  'Super restore': { restorePrayer: { flat: 8, percent: 25 }, restoreStats: { flat: 8, percent: 25 }, label: 'Restores 8+25%' },
  'Restore potion': { restoreStats: { flat: 10, percent: 30 }, label: 'Restores stats 10+30%' },
  'Prayer potion': { restorePrayer: { flat: 7, percent: 25 }, label: 'Prayer 7+25%' },
  // Cures poison and turns venom into poison; 6 minutes of poison immunity [WIKI Sanfew_serum, Poison "Curing poison"].
  'Sanfew serum': {
    restorePrayer: { flat: 4, percent: 30 }, restoreStats: { flat: 4, percent: 30 }, cure: { venom: false, poisonImmunity: 600 },
    label: 'Restores 4+30%, cures poison',
  },
};

/** "Divine X potion" = X with the divine rule [WIKI Divine_potion 15203520]; the name maps to its base potion. */
export const DIVINE_BASE: { readonly [divine: string]: string } = {
  'Divine super attack potion': 'Super attack',
  'Divine super strength potion': 'Super strength',
  'Divine super defence potion': 'Super defence',
  'Divine super combat potion': 'Super combat potion',
  'Divine ranging potion': 'Ranging potion',
  'Divine magic potion': 'Magic potion',
  'Divine bastion potion': 'Bastion potion',
  'Divine battlemage potion': 'Battlemage potion',
};

/** Barbarian mix name -> its potion [WIKI Barbarian_mix]; heal 6 on the food timer. */
export const MIX_BASE: { readonly [mix: string]: string } = {
  'Attack mix': 'Attack potion', 'Strength mix': 'Strength potion', 'Defence mix': 'Defence potion',
  'Combat mix': 'Combat potion', 'Superattack mix': 'Super attack', 'Super str. mix': 'Super strength',
  'Super def. mix': 'Super defence', 'Ranging mix': 'Ranging potion', 'Magic mix': 'Magic potion',
  'Prayer mix': 'Prayer potion', 'Super restore mix': 'Super restore', 'Restore mix': 'Restore potion',
};
export const MIX_HEAL = 6;
