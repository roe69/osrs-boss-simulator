// Weapon seqs, sounds, shots, ammo rules, passives and specs for every combat interface and the named weapons
// the cache cannot describe (docs/combat.md 12). table.ts weaponExtra() joins them: an id's hand row (table.ts
// WEAPONS, recorded on the preset weapons) wins, then the first name rule here, over its interface's row.
// Sources per row: "rec" = the official replay index (the local player's seq / synth / projectile on
// its attack ticks, count/files), "cache" = the seq or spotanim the cache names for it (RuneLite gameval
// AnimationID / SpotanimID), "wiki" = that weapon's page. UNVERIFIED marks a pick no recording backs.

import type { AmmoUse, Bas, Flight, Shot, SpecDef, WeaponExtra, WeaponPassive } from './table';

/** What table.ts hands in (its flights and the human BAS), so this file has no value import from it. */
export interface WeaponKit {
  readonly flight: { readonly [k in 'arrow' | 'bolt' | 'dart' | 'staff' | 'boltSpec']: Flight };
  readonly human: Bas;
  readonly staff: Bas;
  readonly crossbow: Bas;
}

const bas = (ready: number, turn: number, walk: number, walkBack: number, walkLeft: number, walkRight: number, run: number): Bas => ({ ready, turn, walk, walkBack, walkLeft, walkRight, run });
const snd = (id: number, delay = 0) => ({ id, delay });

/** Spear Shove; seq 1064 UNVERIFIED (the wiki gives none). */
const SHOVE: SpecDef = { name: 'Shove', accuracy: 1, damage: 1, shove: true, anim: { seq: 1064, delay: 0 } };

// Movement sets, cache seq families (gameval AnimationID); the walk fills the back / side slots where the family
// has none, as live does for the bludgeon, elder maul and ballista. "rec" = the recordings' appearance [bas] lines.
export const WEAPON_BAS = {
  twoHand: bas(7053, 7044, 7052, 7052, 7048, 7047, 7043), // dh_sword_update_* (rec: BGS, SGS)
  scythe: bas(8057, 823, 819, 820, 821, 822, 824), // scythe_of_vitur_ready + the human moves (rec)
  dsReady: bas(809, 823, 819, 820, 821, 822, 824), // human_ds_ready + the human moves (rec: rapier, fang, Saeldor)
  zspear: bas(1713, 1702, 1703, 1704, 1706, 1705, 1707), // human_zamorakspear_*
  bludgeon: bas(1652, 823, 3293, 3293, 3293, 3293, 2847),
  granite: bas(1662, 823, 1663, 1663, 1663, 1663, 1664), // rec: granite maul (or)
  elderMaul: bas(7518, 823, 7520, 7520, 7520, 7520, 7519),
  soulreaper: bas(10169, 10169, 10170, 10170, 10170, 10170, 11170), // turn + run: 5/5 files, UNVERIFIED
  venator: bas(9857, 9863, 9859, 9859, 9861, 9862, 9860),
  chinchompa: bas(3175, 3177, 3177, 3177, 3177, 3177, 3178), // rec
  ballista: bas(7220, 823, 7223, 7223, 7223, 7223, 7221),
  obligator: bas(15118, 823, 15119, 15120, 15119, 15119, 15121),
  ascension: bas(15110, 823, 15111, 15111, 15111, 15111, 15112),
  hallowedFlail: bas(14248, 14258, 14245, 820, 821, 822, 14246), // rec: 2/2 BMR files
  banner: bas(1421, 1426, 1422, 1423, 1424, 1425, 1427),
  tome: bas(15135, 15136, 15136, 15137, 15136, 15136, 15138), // rec (its _female set 15142-15145 too)
  whip: bas(808, 823, 1660, 1660, 1660, 1660, 1661), // slayer_abyssal_whip_walk / _run (table.ts BAS.whip, rec)
} as const;

/** A combat interface's default row. Seqs per button are the cache's human_<interface>_* family unless rec. */
interface CategoryRow {
  readonly styleSeqs: readonly number[];
  readonly block: number;
  readonly sound: number;
  readonly bas?: Bas;
  readonly ammo?: AmmoUse;
}

/**
 * Per interface. rec: slash sword 390 -> 2500 (Emberlight 219/6), stab 386 -> 2549 (fang 2486/37), blunt
 * 401 -> 2567 (granite hammer 401/2), halberd swipe 440 -> 2524 (noxious 72/2), flail 8010 / 14244 -> 1713,
 * bludgeon 3298 -> 1309 (155/1) and defend 1666 (103/1), dragon claws 393 (5/5), 2h defend 7056 (BGS 44/6),
 * blunt defend 403 (DWH, crystal sceptre). Sound 2566 (the punch's) where no recording has one: UNVERIFIED.
 */
export function categoryRows(k: WeaponKit): { readonly [category: string]: CategoryRow } {
  return {
    unarmed: { styleSeqs: [422, 423, 422], block: 424, sound: 2566 },
    slash_sword: { styleSeqs: [390, 390, 386, 390], block: 388, sound: 2500 },
    stab_sword: { styleSeqs: [386, 386, 390, 386], block: 388, sound: 2549 },
    '2h_sword': { styleSeqs: [7046, 7045, 7054, 7045], block: 7056, sound: 2566, bas: WEAPON_BAS.twoHand },
    axe: { styleSeqs: [393, 395, 396, 393], block: 397, sound: 2566 },
    blunt: { styleSeqs: [401, 401, 401], block: 403, sound: 2567 },
    spiked: { styleSeqs: [401, 401, 400, 401], block: 403, sound: 2567 },
    pickaxe: { styleSeqs: [400, 400, 401, 400], block: 403, sound: 2567 },
    spear: { styleSeqs: [382, 380, 381, 382], block: 384, sound: 2566 },
    polearm: { styleSeqs: [428, 440, 428], block: 430, sound: 2524, bas: k.staff },
    claw: { styleSeqs: [393, 393, 393, 393], block: 397, sound: 2566 },
    // rec: 1658 -> 2720, defend 1659 (the whip's hand row).
    whip: { styleSeqs: [1658, 1658, 1658], block: 1659, sound: 2720, bas: WEAPON_BAS.whip },
    staff: { styleSeqs: [414, 414, 414], block: 415, sound: 2566, bas: k.staff },
    bladed_staff: { styleSeqs: [414, 414, 414], block: 415, sound: 2566, bas: k.staff },
    polestaff: { styleSeqs: [414, 414, 414], block: 415, sound: 2566, bas: k.staff },
    banner: { styleSeqs: [1428, 1428, 1428, 1428], block: 1429, sound: 2566, bas: WEAPON_BAS.banner },
    partisan: { styleSeqs: [386, 386, 401, 386], block: 388, sound: 2549 },
    flail: { styleSeqs: [8010, 8010, 8010], block: 403, sound: 1713 },
    bulwark: { styleSeqs: [7511, 7511], block: 7512, sound: 2566 },
    // Cache human_infernal_tecpatl_attack 13763 for every style; block and sound the unarmed ones (UNVERIFIED).
    multi_melee: { styleSeqs: [13763, 13763, 13763, 13763], block: 424, sound: 2566 },
    bludgeon: { styleSeqs: [3298, 3298, 3298], block: 1666, sound: 1309, bas: WEAPON_BAS.bludgeon },
    // Thrust = tfa_human_obligator_multihit, Smash = _attack (cache-seq; which is which UNVERIFIED).
    obligator: { styleSeqs: [15123, 15123, 15122], block: 15133, sound: 2566, bas: WEAPON_BAS.obligator },
    salamander: { styleSeqs: [5247, 5247, 5247], block: 424, sound: 2566 },
    // Darts: ii_human_dart_throw_pvn; other thrown items take their own row below.
    thrown: { styleSeqs: [7554, 7554, 7554], block: 424, sound: 2696, ammo: 'none' },
    chinchompa: { styleSeqs: [7618, 7618, 7618], block: 3176, sound: 2566, bas: WEAPON_BAS.chinchompa, ammo: 'none' },
    powered_staff: { styleSeqs: [1167, 1167, 1167], block: 420, sound: 178, bas: k.staff, ammo: 'none' },
  };
}

// ---- thrown items and ammo shots by material (cache SpotanimID <material>_<kind>_TRAVEL / _LAUNCH) ---------

const MATERIALS = ['bronze', 'iron', 'steel', 'black', 'mithril', 'adamant', 'rune', 'dragon', 'amethyst'] as const;
type Material = (typeof MATERIALS)[number];
const materialOf = (name: string): Material | undefined => MATERIALS.find((m) => new RegExp(`^${m}\\b`, 'i').test(name));

/** [travel, launch] per material. */
const DART: Partial<Record<Material, readonly [number, number]>> = {
  bronze: [226, 232], iron: [227, 233], steel: [228, 234], black: [34, 273], mithril: [229, 235], adamant: [230, 236],
  rune: [231, 237], dragon: [1122, 1123], amethyst: [1936, 1937],
};
const KNIFE: Partial<Record<Material, readonly [number, number]>> = {
  bronze: [212, 219], iron: [213, 220], steel: [214, 221], black: [215, 222], mithril: [216, 223], adamant: [217, 224],
  rune: [218, 225], dragon: [28, 1630],
};
const THROWNAXE: Partial<Record<Material, readonly [number, number]>> = {
  bronze: [36, 43], iron: [35, 42], steel: [37, 44], mithril: [38, 45], adamant: [39, 46], rune: [41, 48], dragon: [1319, 1320],
};
const JAVELIN: Partial<Record<Material, number>> = {
  bronze: 200, iron: 201, steel: 202, mithril: 203, adamant: 204, rune: 205, dragon: 1301, amethyst: 1386,
};
const ARROW: Partial<Record<Material, readonly [number, number]>> = {
  bronze: [10, 19], iron: [9, 18], steel: [11, 20], black: [14, 23], mithril: [12, 21], adamant: [13, 22], rune: [15, 24],
  dragon: [1120, 1116], amethyst: [1384, 1385],
};

const NAMED_THROWN: readonly (readonly [RegExp, number, number?])[] = [
  [/^Holy water/i, 192, 193],
  [/^Toktz-xil-ul/i, 442],
  [/^Morrigan's throwing axe/i, 1623, 1624],
  [/^Morrigan's javelin/i, 1620, 1619],
  // Sage's axe = gameval league_executioner_weapon: the executioners_taxe pair (UNVERIFIED by a recording).
  [/^Sage's axe/i, 2600, 2601],
  [/^Hunter's spear/i, 2661, 2660],
  [/^Blisterwood stake/i, 3987, 3989],
  [/^Spine$/i, 3988, 3990],
];

/** A thrown weapon's own projectile, by name; undefined when the cache names none for it. */
export function thrownShot(k: WeaponKit, name: string): Shot | undefined {
  const m = materialOf(name);
  const pick = (t: Partial<Record<Material, readonly [number, number]>>): Shot | undefined => {
    const p = m ? t[m] : undefined;
    return p ? { flight: k.flight.dart, projectile: p[0], launch: { id: p[1], height: 96 } } : undefined;
  };
  if (/\bdart\b/i.test(name)) return pick(DART);
  if (/\bknife\b/i.test(name)) return pick(KNIFE);
  if (/thrownaxe/i.test(name)) return pick(THROWNAXE);
  // Named thrown weapons [travel, launch] (cache SpotanimID names; recorded for
  // the stake and the Spine, a venator talon): toktz-xil-ul has no launch spot.
  const own = NAMED_THROWN.find(([re]) => re.test(name));
  if (own) return { flight: k.flight.dart, projectile: own[1], ...(own[2] !== undefined ? { launch: { id: own[2], height: 96 } } : {}) };
  if (/chinchompa/i.test(name)) {
    const id = /^red/i.test(name) ? 909 : /^black/i.test(name) ? 1272 : 908;
    return { flight: k.flight.arrow, projectile: id };
  }
  return undefined;
}

/** The projectile of fired ammo by name (arrows, bolts, javelins, atlatl darts); undefined when unnamed. */
export function ammoShot(k: WeaponKit, name: string, family: AmmoUse): Shot | undefined {
  const m = materialOf(name);
  if (family === 'arrow') {
    const p = m ? ARROW[m] : undefined;
    return p ? { flight: k.flight.arrow, projectile: p[0], launch: { id: p[1], height: 96 } } : undefined;
  }
  if (family === 'bolt') {
    if (/ascension/i.test(name)) return { flight: k.flight.bolt, projectile: /onyx/i.test(name) ? 4438 : /diamond/i.test(name) ? 4439 : 4437 };
    return { flight: k.flight.bolt, projectile: m === 'dragon' || /dragon bolts/i.test(name) ? 1468 : 27 };
  }
  if (family === 'javelin') {
    const p = m ? JAVELIN[m] : undefined;
    return p !== undefined ? { flight: k.flight.bolt, projectile: p } : undefined;
  }
  if (family === 'atlatl_dart') return { flight: k.flight.dart, projectile: 2795, impact: { id: 2796, height: 96 } };
  return undefined;
}

// ---- named weapons ---------------------------------------------------------------------------------------

/** Overrides one or more weapons get by name (first matching rule wins). */
export interface WeaponRule {
  readonly name: RegExp;
  readonly extra: (base: WeaponExtra, k: WeaponKit, name: string) => Partial<WeaponExtra>;
}

const GODSWORD = (name: string, seq: number, gfx: number, damage: number, more: Partial<SpecDef> = {}): SpecDef => ({
  name, accuracy: 2, damage, godsword: true, meleeType: 'slash', anim: { seq, delay: 0 }, gfx: { id: gfx, height: 0, delay: 0 }, ...more,
});

/**
 * Specs and passives [W Special_attacks and each weapon's page, 2026-10-30]; seq / spotanim ids from the cache
 * names. Spec sounds are the attack's unless recorded.
 */
export const WEAPON_RULES: readonly WeaponRule[] = [
  {
    // rec: charged throw seq 10914 + projectile 2727 + synths 7945 / 2706 on 234 attacks in 19 files (the cache
    // names these "special"; the recordings fire them on every throw). Division: 1.5x accuracy, Defence -1/8 of Magic.
    name: /^Tonalztics of Ralos$/i,
    extra: (_b, k) => ({
      attackSeq: 10914, styleSeqs: [], ammo: 'none', passive: 'tonalztics', attackSound: snd(7945),
      shot: { flight: k.flight.dart, projectile: 2727 },
      spec: { name: 'Division', accuracy: 1.5, damage: 1, drainDefenceOfMagic: 1 / 8, anim: { seq: 10923, delay: 0 }, shot: { flight: k.flight.dart, projectile: 2729 } },
    }),
  },
  {
    // rec: uncharged throw seq 10922 + projectile 2730 + synth 7940 (14/1).
    name: /^Tonalztics of Ralos \(uncharged\)$/i,
    extra: (_b, k) => ({
      attackSeq: 10922, styleSeqs: [], ammo: 'none', passive: 'tonalztics_uncharged', attackSound: snd(7940),
      shot: { flight: k.flight.dart, projectile: 2730 },
      spec: { name: 'Division', accuracy: 1.5, damage: 1, drainDefenceOfMagic: 1 / 8, anim: { seq: 10916, delay: 0 } },
    }),
  },
  {
    // wiki: fires only ascension bolts, enchanted bolt chance halved, no special; seqs fire_left_pvn /
    // fire_right_pvn alternate (cache); sound the crossbow's 2695 UNVERIFIED.
    name: /^Ascension crossbows/i,
    extra: (_b, k) => ({
      attackSeq: 15114, altSeq: 15116, styleSeqs: [], ammo: 'bolt', ammoMatch: /ascension bolts/i, boltChance: 0.5,
      bas: WEAPON_BAS.ascension, blockSeq: 424, attackSound: snd(2695, 20), ammoFlight: k.flight.bolt,
    }),
  },
  { name: /^Obligator/i, extra: () => ({ passive: 'obligator' }) },
  {
    // rec: 3298 abyssal_bludgeon_crush -> 1309; Penance +0.5% damage per missing prayer point (wiki).
    name: /^Abyssal bludgeon/i,
    extra: () => ({
      spec: { name: 'Penance', accuracy: 1, damage: 1, prayerScale: 0.005, anim: { seq: 3299, delay: 0 }, targetGfx: { id: 1284, height: 0 } },
    }),
  },
  {
    // cache: human_zamorakspear_* (the Sunspear renders as bas.zamorakian_spear in 16/17 files); the hasta moves
    // with the staff set (rec).
    // Shove [W Dragon_spear]: a push and a stun (not modelled, bosses ignore it), refused on a target over 1x1.
    name: /^Zamorakian (hasta|spear)/i,
    extra: (_b, k, name) => ({ styleSeqs: [1711, 1712, 1710, 1711], blockSeq: 1709, bas: /hasta/i.test(name) ? k.staff : WEAPON_BAS.zspear, spec: SHOVE }),
  },
  { name: /^Sunspear/i, extra: () => ({ bas: WEAPON_BAS.zspear }) }, // rec
  { name: /^Keris partisan/i, extra: (_b, k) => ({ bas: k.staff }) }, // rec
  { name: /^(Saradomin|Guthix|Zamorak) staff$/i, extra: (_b, k) => ({ bas: k.human }) }, // rec
  // rec: the orb staves defend with 420 human_stafforb_block, not the staff row's 415 (Staff of air, Staff of fire,
  // no shield worn); water and earth UNVERIFIED.
  { name: /^Staff of (air|water|earth|fire)$/i, extra: () => ({ blockSeq: 420 }) },
  { name: /^Dragon spear/i, extra: () => ({ spec: SHOVE }) },
  {
    // rec: 7516 -> synth 3454 on every style, Block included (varp 43 = 3: 56 attacks in
    // replays/community/slayer/OSRS-WgsSkeleton2-481-rev233); 7517 is the defend, on the ticks he is hit (synth 776).
    // Pulverize: 1.25x accuracy, -35% current Defence on a hit (wiki); spec seq 11124 (rec 28/7).
    name: /^Elder maul/i,
    extra: () => ({
      attackSeq: 7516, styleSeqs: [7516, 7516, 7516], blockSeq: 7517, bas: WEAPON_BAS.elderMaul, attackSound: snd(3454),
      spec: { name: 'Pulverize', accuracy: 1.25, damage: 1, drainDefence: 0.35, meleeType: 'crush', anim: { seq: 11124, delay: 0 }, gfx: { id: 2804, height: 0, delay: 0 }, targetGfx: { id: 2805, height: 0 } },
    }),
  },
  // rec: 4503 human_inquisitors_mace_crush -> 2508 (222/3). The Inquisitor's armour set bonus is not modelled.
  { name: /^Inquisitor's mace/i, extra: () => ({ styleSeqs: [4503, 4503, 4503, 4503], attackSound: snd(2508) }) },
  {
    // rec: 10989 pmoon_macuahuitl_crush (1527/3) -> 7930 (1561/3). The Blood Moon set effect (Bloodrager) is in engine.ts tryAttack; the spec is not modelled.
    name: /^Dual macuahuitl/i,
    extra: () => ({ styleSeqs: [10989, 10989, 10989, 10989], attackSound: snd(7930), blockSeq: 424, passive: 'macuahuitl' }),
  },
  {
    // rec: Chop / Hack 10172 (996/10) -> 1321, Smash 10171 (45/1) -> 1316. Soul stacks and Behead [W Soulreaper_axe];
    // Behead seq 10173 + spot 2430 + synth 7019 (UNVERIFIED).
    name: /^Soulreaper axe/i,
    extra: () => ({
      styleSeqs: [10172, 10172, 10171, 10172], attackSound: snd(1321), blockSeq: 424, bas: WEAPON_BAS.soulreaper, passive: 'soulreaper',
      spec: { name: 'Behead', accuracy: 1, damage: 1, soulStacks: true, anim: { seq: 10173, delay: 0 }, gfx: { id: 2430, height: 0, delay: 0 }, sounds: [snd(7019)] },
    }),
  },
  {
    // rec: 390 -> 2500 (178/17), spec 11275 (79/21). Disrupt: magic damage 50-150% of the melee max, always hits.
    name: /voidwaker/i,
    extra: () => ({
      spec: { name: 'Disrupt', accuracy: 1, damage: 1, alwaysHit: [0.5, 1.5], hitStyle: 'magic', anim: { seq: 11275, delay: 0 }, targetGfx: { id: 2834, height: 0 } },
    }),
  },
  { name: /^Ghrazi rapier/i, extra: () => ({ bas: WEAPON_BAS.dsReady }) },
  {
    // rec: 9471 human_osmumtens_fang -> 2549 (2486/37), defend 388 (88/9); Eviscerate 1.5x accuracy, full max
    // (wiki), seq 11222 (rec 36/8) + spotanim 2833.
    name: /^Osmumten's fang/i,
    extra: () => ({
      styleSeqs: [9471, 9471, 9471, 9471], passive: 'fang', bas: WEAPON_BAS.dsReady,
      spec: { name: 'Eviscerate', accuracy: 1.5, damage: 1, fangFull: true, anim: { seq: 11222, delay: 0 }, gfx: { id: 2833, height: 0, delay: 0 } },
    }),
  },
  {
    // rec: 426 + projectile 2282 + synth 2693 (53/2); Swarm: 4 hits, 2x accuracy, each up to 40% of max rounded
    // up (wiki), seq 9964 (rec 6/2), launch / impact 2354 / 2355; the splat spacing (2 + 2) is UNVERIFIED.
    name: /^Webweaver bow$/i,
    extra: (_b, k) => ({
      attackSeq: 426, ammo: 'none', attackSound: snd(2693), shot: { flight: k.flight.arrow, projectile: 2282, launch: { id: 2283, height: 96 } },
      spec: {
        name: 'Swarm', accuracy: 2, damage: 1, hits: 4, perHitMax: 0.4, hitTicks: [0, 0, 1, 1], anim: { seq: 9964, delay: 0 },
        shot: { flight: k.flight.arrow, projectile: 2282, launch: { id: 2354, height: 96 }, impact: { id: 2355, height: 96 } },
      },
    }),
  },
  {
    // rec: 9858 human_weapon_bow_venator01_shoot (1274/13); echo bow projectile 3201 (309/4). The bounce to
    // other targets is multi-combat only and not modelled. Sound the bow's 2700 UNVERIFIED.
    name: /venator bow/i,
    extra: (_b, k) => ({
      attackSeq: 9858, styleSeqs: [], bas: WEAPON_BAS.venator,
      shot: { flight: k.flight.arrow, projectile: 2291, launch: { id: 2289, height: 96 } },
    }),
  },
  {
    // cache: human_atlatl_attack_ranged_01 11057, projectile 2795, impact 2796; max hit from melee Strength (wiki).
    // The Eclipse Moon set burn is not modelled (no burns in the sim).
    name: /^Eclipse atlatl/i,
    extra: (_b, k) => ({ attackSeq: 11057, styleSeqs: [], ammo: 'atlatl_dart', strengthRanged: true, ammoFlight: k.flight.dart }),
  },
  {
    // rec: 5061 / 10656 (blazing) + 1122 + 2696; the other blowpipes' seqs are the cache's <wood>_blowpipe_attack.
    name: /blowpipe/i,
    extra: (_b, k, name) => {
      const seq = /^blazing/i.test(name) ? 10656 : /^drygore/i.test(name) ? 11938 : /^rosewood/i.test(name) ? 13144 : /^ironwood/i.test(name) ? 13143 : /^camphor/i.test(name) ? 13142 : 5061;
      return {
        attackSeq: seq, styleSeqs: [], ammo: 'none', impliedAmmoStrength: 35, attackSound: snd(2696), bas: k.staff, blockSeq: 430,
        shot: { flight: k.flight.dart, projectile: 1122 },
        spec: { name: 'Toxic Siphon', accuracy: 2, damage: 1.5, heal: 0.5, shot: { flight: k.flight.dart, projectile: 1043 }, sounds: [snd(2696), snd(800)] },
      };
    },
  },
  {
    // cache: ballista_attack_pvn 7555, special 7556, defend 7219; fires javelins; rec Silvthrill 7555 -> 11985.
    // Concentrated Shot 1.25x accuracy and damage (wiki).
    name: /ballista/i,
    extra: () => ({
      attackSeq: 7555, styleSeqs: [], ammo: 'javelin', bas: WEAPON_BAS.ballista, blockSeq: 7219, attackSound: snd(11985),
      spec: { name: 'Concentrated Shot', accuracy: 1.25, damage: 1.25, anim: { seq: 7556, delay: 0 }, targetGfx: { id: 344, height: 96 } },
    }),
  },
  {
    // Cache slice_player_mace_special_attack 6147. Favour of the War God [W Ancient_mace]: an ordinary hit that
    // restores Prayer by the damage dealt, up to that much over the base level. UNVERIFIED gap: the hit also
    // ignores npc protection prayers (no sim boss reads one).
    name: /^Ancient mace/i,
    extra: () => ({ spec: { name: 'Favour of the War God', accuracy: 1, damage: 1, restore: { hp: 0, minHp: 0, prayer: 1, minPrayer: 0, overflow: true }, anim: { seq: 6147, delay: 0 } } }),
  },
  {
    // rec: 8010 ivandis / 14244 hallowed -> 1713; hallowed render set from 2/2 files.
    name: /^Hallowed flail/i,
    extra: () => ({ styleSeqs: [14244, 14244, 14244], blockSeq: 14247, bas: WEAPON_BAS.hallowedFlail }),
  },
  {
    // Burning barrage [W Burning_claws]: seq 11140 (rec 63/10 worn) + spot 2814; synth 2537 (UNVERIFIED). The burn
    // it may inflict is not modelled.
    name: /^Burning claws/i,
    extra: () => ({
      styleSeqs: [393, 393, 393, 393],
      spec: { name: 'Burning barrage', accuracy: 1, damage: 1, burningClaws: true, anim: { seq: 11140, delay: 0 }, gfx: { id: 2814, height: 0, delay: 0 }, sounds: [snd(2537)] },
    }),
  },
  {
    // Quick Smash [W Granite_maul]: no accuracy or damage bonus, fires at once and keeps the attack delay; seq 1667,
    // spot 340 at 96, synth 2715 (UNVERIFIED). Energy per id from the cache (60 / 50).
    name: /^Granite maul/i,
    extra: () => ({ bas: WEAPON_BAS.granite, spec: { name: 'Quick Smash', accuracy: 1, damage: 1, instant: true, anim: { seq: 1667, delay: 0 }, gfx: { id: 340, height: 96, delay: 0 }, sounds: [snd(2715)] } }),
  },
  {
    // Sever [W Dragon_scimitar]: 1.25x accuracy against slash; the prayer block is PvP only. Seq 1872, spot 347,
    // synth 2540 (UNVERIFIED).
    name: /^Dragon scimitar/i,
    extra: () => ({ spec: { name: 'Sever', accuracy: 1.25, damage: 1, meleeType: 'slash', anim: { seq: 1872, delay: 0 }, gfx: { id: 347, height: 100, delay: 0 }, sounds: [snd(2540)] } }),
  },
  {
    // Shield Bash [W Dinh's_bulwark "Special attack"]: Pummel only, +20% accuracy rolled against crush, the target
    // hit twice and up to 9 others once, each hit one's highest offensive level -5%. Seq 7511 (the Pummel swing);
    // no spot or synth of its own is known (UNVERIFIED).
    name: /^Dinh's (blazing )?bulwark/i,
    extra: () => ({ spec: { name: 'Shield Bash', accuracy: 1.2, damage: 1, meleeType: 'crush', hits: 2, shieldBash: true, anim: { seq: 7511, delay: 0 } } }),
  },
  {
    // Saradomin's Lightning [W Saradomin_sword]: x1.1 melee rolled against slash, and 1-16 magic damage when it hits;
    // seq 1132, spot 1213, target spot 1196, synths 3869 / 3887 (UNVERIFIED).
    name: /^Saradomin sword$/i,
    extra: () => ({
      spec: {
        name: "Saradomin's Lightning", accuracy: 1, damage: 1.1, meleeType: 'slash', magicExtra: [1, 16], anim: { seq: 1132, delay: 0 },
        gfx: { id: 1213, height: 0, delay: 0 }, targetGfx: { id: 1196, height: 0 }, sounds: [snd(3869), snd(3887)],
      },
    }),
  },
  {
    // Saradomin's Lightning [W Saradomin's_blessed_sword]: x1.25 max, rolled against magic defence; seq 1133 (UNVERIFIED).
    name: /^(Saradomin's|Sara's) blessed sword/i,
    extra: () => ({
      spec: {
        name: "Saradomin's Lightning", accuracy: 1, damage: 1.25, defenceStyle: 'magic', anim: { seq: 1133, delay: 0 },
        gfx: { id: 1213, height: 0, delay: 0 }, targetGfx: { id: 1196, height: 0 }, sounds: [snd(3869), snd(3887)],
      },
    }),
  },
  {
    // Power of Death [W Staff_of_the_Dead]: melee damage taken halved for 100 ticks. Seqs / spots: sotd_special
    // 7083 + 1229, toxic 1720 + 1228 (uncharged 1719), staff of light 7967 + 1517, staff of balance
    // 7967 + its own staff_of_balance_special_extra 1734 (cache name, UNVERIFIED); synth 1595 (UNVERIFIED).
    name: /^(Toxic )?Staff of the Dead|^Toxic staff|^Staff of (Light|Balance)/i,
    extra: (_b, _k, name) => {
      const [seq, gfx] = /balance/i.test(name) ? [7967, 1734] : /light/i.test(name) ? [7967, 1517] : /^toxic/i.test(name) ? [/uncharged/i.test(name) ? 1719 : 1720, 1228] : [7083, 1229];
      return { spec: { name: 'Power of Death', accuracy: 1, damage: 1, meleeShield: true, anim: { seq, delay: 0 }, gfx: { id: gfx, height: 300, delay: 0 }, sounds: [snd(1595)] } };
    },
  },
  {
    // Immolate [W Volatile_nightmare_staff]: 55%, a runeless magic hit, 50% more accuracy, base max
    // min(floor(58 x Magic / 99) + 1, 58), cast from 10 tiles. UNVERIFIED: the hit 2 ticks after the cast and the
    // Eldritch staff's seq 8532 (the wiki names neither).
    name: /^Volatile nightmare staff/i,
    extra: () => ({
      spec: {
        name: 'Immolate', accuracy: 1.5, damage: 1, fixedDelay: 2, anim: { seq: 8532, delay: 0 },
        magicHit: { max: (m) => Math.min(Math.floor((58 * m) / 99) + 1, 58), range: 10 },
      },
    }),
  },
  {
    // Rampage [W Dragon_battleaxe]: 100%, no attack. Seq 1056 (cache name UNVERIFIED).
    name: /^Dragon battleaxe/i,
    extra: () => ({ spec: { name: 'Rampage', accuracy: 1, damage: 1, rampage: true, anim: { seq: 1056, delay: 0 } } }),
  },
  {
    // Duality [W Dragon_knife]: two knives, each its own roll. Seq 8194 / 8195 poisoned (UNVERIFIED), projectile
    // dragon_tknife_travel_spec 699 / _p 1629 (cache names).
    name: /^Dragon knife/i,
    extra: (_b, k, name) => {
      const p = /\(p/i.test(name);
      return { spec: { name: 'Duality', accuracy: 1, damage: 1, hits: 2, hitTicks: [0, 0], anim: { seq: p ? 8195 : 8194, delay: 0 }, shot: { flight: k.flight.dart, projectile: p ? 1629 : 699 } } };
    },
  },
  {
    // Brutal Swing [W Crimson_kisten]: crush, seq 14255, spot 3908.
    name: /^Crimson kisten/i,
    extra: () => ({ spec: { name: 'Brutal Swing', accuracy: 1, damage: 1, brutalSwing: true, meleeType: 'crush', anim: { seq: 14255, delay: 0 }, gfx: { id: 3908, height: 0, delay: 0 } } }),
  },
  {
    // Base max 18 [W Zorya's_tome] (its scaling with Magic UNVERIFIED); seqs tfa_human_zorya_tome_attack 15139 /
    // _special_attack 15140, spots vfx_zorya_tome_* (cache names; no recording).
    // Zorya's flow: 2.5x accuracy, 1.6x damage, then ZORYA_FLOW follow-ups on a hit.
    name: /^Zorya's tome/i,
    extra: (_b, k) => ({
      attackSeq: 15139, styleSeqs: [], staffMax: () => 18, bas: WEAPON_BAS.tome, passive: 'zorya',
      shot: { flight: k.flight.staff, projectile: 4427, launch: { id: 4433, height: 0 }, impact: { id: 4429, height: 124 } },
      spec: {
        name: "Zorya's flow", accuracy: 2.5, damage: 1, staffDamage: 1.6, zoryaFlow: true, anim: { seq: 15140, delay: 0 }, gfx: { id: 4432, height: 0, delay: 0 },
        shot: { flight: k.flight.staff, projectile: 4428, impact: { id: 4430, height: 124 } },
      },
    }),
  },
  {
    // Max floor((floor(Magic / 3) - 2) / 2), at least 2 [W Dawnbringer]; spots dawnbringer_casting / _projectile /
    // _impact 1543-1545 (UNVERIFIED). Pulsate (Verzik only) is not modelled.
    name: /^Dawnbringer/i,
    extra: (_b, k) => ({
      staffMax: (m: number) => Math.max(2, Math.floor((Math.floor(m / 3) - 2) / 2)),
      shot: { flight: k.flight.staff, projectile: 1544, launch: { id: 1543, height: 92 }, impact: { id: 1545, height: 124 } },
    }),
  },
  {
    // Charge copies fight as the charged trident (the sim keeps no charges): seas / swamp values of table.ts WEAPONS.
    name: /^Uncharged (toxic )?trident/i,
    extra: (_b, k, name) => {
      const swamp = /toxic/i.test(name);
      return {
        attackSeq: 1167, styleSeqs: [], staffMax: (m: number) => Math.floor(m / 3) - (swamp ? 2 : 5), attackSound: snd(178),
        shot: swamp
          ? { flight: k.flight.staff, projectile: 1040, launch: { id: 665, height: 92 }, impact: { id: 1042, height: 92 } }
          : { flight: k.flight.staff, projectile: 1252, launch: { id: 1251, height: 92 }, impact: { id: 1253, height: 124 } },
      };
    },
  },
  // Godswords [W Armadyl_godsword, Bandos_godsword, Zamorak_godsword]: 2x accuracy, x1.1 then x1.25 / x1.1 / x1.
  { name: /^Armadyl godsword/i, extra: () => ({ spec: GODSWORD('The Judgement', 7644, 1211, 1.25) }) },
  { name: /^Bandos godsword/i, extra: () => ({ spec: GODSWORD('Warstrike', 7642, 1212, 1, { drainByDamage: true }) }) },
  { name: /^Zamorak godsword/i, extra: () => ({ spec: GODSWORD('Ice Cleave', 7638, 1210, 1) }) },
  // Blood Sacrifice's delayed 25 is not modelled: the hit is the godsword part only.
  { name: /^Ancient godsword/i, extra: () => ({ spec: GODSWORD('Blood Sacrifice', 9171, 1996, 1) }) },
  {
    // Puncture: 2 hits, 1.15x accuracy and damage each, slash defence [W Dragon_dagger]; seq puncture 1062, spot 252.
    name: /^Dragon dagger/i,
    extra: () => ({ spec: { name: 'Puncture', accuracy: 1.15, damage: 1.15, hits: 2, meleeType: 'slash', anim: { seq: 1062, delay: 0 }, gfx: { id: 252, height: 92, delay: 0 } } }),
  },
  {
    // Abyssal Puncture: 2 hits on one roll, 1.25x accuracy, 0.85x damage [W Abyssal_dagger]; seq 3300, spot 1283.
    name: /^Abyssal dagger/i,
    extra: () => ({ spec: { name: 'Abyssal Puncture', accuracy: 1.25, damage: 0.85, hits: 2, sharedRoll: true, meleeType: 'slash', anim: { seq: 3300, delay: 0 }, gfx: { id: 1283, height: 0, delay: 0 } } }),
  },
  // Shatter 1.25x / 1.5x, crush [W Dragon_mace]; seq shatter 1060, spot 251 UNVERIFIED.
  { name: /^Dragon mace/i, extra: () => ({ spec: { name: 'Shatter', accuracy: 1.25, damage: 1.5, meleeType: 'crush', anim: { seq: 1060, delay: 0 } } }) },
  // Cleave +25% max, slash [W Dragon_longsword]; seq cleave 1058.
  { name: /^Dragon longsword/i, extra: () => ({ spec: { name: 'Cleave', accuracy: 1, damage: 1.25, meleeType: 'slash', anim: { seq: 1058, delay: 0 } } }) },
  {
    // Sweep: x1.1, a second hit at 0.75x accuracy on a target larger than 1x1, slash [W Crystal_halberd]; seq 1203 (rec 153/6).
    name: /^(Dragon|Crystal) halberd/i,
    extra: () => ({ spec: { name: 'Sweep', accuracy: 1, damage: 1.1, largeSecond: 0.75, meleeType: 'slash', anim: { seq: 1203, delay: 0 } } }),
  },
  // Annihilate: x1.2 on the primary, no enchanted bolt effect [W Dragon_crossbow].
  { name: /^Dragon crossbow/i, extra: () => ({ spec: { name: 'Annihilate', accuracy: 1, damage: 1.2, noBolt: true } }) },
  {
    // Descent of Darkness: 2 arrows, x1.3, at least 5 each; dragon arrows x1.5, at least 8, at most 48 (engine) [W Dark_bow].
    name: /^Dark bow/i,
    extra: () => ({ spec: { name: 'Descent of Darkness', accuracy: 1, damage: 1.3, hits: 2, minHit: 5, hitTicks: [0, 0] } }),
  },
  // Snapshot: 2 arrows, 10/7 accuracy [W Magic_shortbow]; its own max formula is not modelled (normal max).
  { name: /^Magic shortbow/i, extra: () => ({ spec: { name: 'Snapshot', accuracy: 10 / 7, damage: 1, hits: 2, anim: { seq: 1074, delay: 0 } } }) },
  // Condemn: 1.5x accuracy and max, -15% Defence on a hit; max floor(Magic / 3) - 6 [W Accursed_sceptre]; rec seq
  // 9961 + proj 2339 (28/5, likely specs). Normal cast: spells_vetion01_travel 2337 + synth 5046
  // (no recording here, UNVERIFIED).
  {
    name: /^Accursed sceptre/i,
    extra: (_b, k) => ({
      staffMax: (m: number) => Math.floor(m / 3) - 6, attackSound: snd(5046), shot: { flight: k.flight.staff, projectile: 2337 },
      spec: { name: 'Condemn', accuracy: 1.5, damage: 1.5, drainDefence: 0.15, anim: { seq: 9961, delay: 0 }, shot: { flight: k.flight.staff, projectile: 2339 } },
    }),
  },
  // Max floor(Magic / 3) - 8 [W Thammaron's_sceptre]; spells_thammaron01_travel01 2340 + synth 5046 (UNVERIFIED).
  { name: /^Thammaron's sceptre/i, extra: (_b, k) => ({ staffMax: (m: number) => Math.floor(m / 3) - 8, attackSound: snd(5046), shot: { flight: k.flight.staff, projectile: 2340 } }) },
  {
    // Max floor(Magic / 3) - 6 [W Eye_of_Ayak]; rec seq 12397 + proj 3367 + synth 178 (710/9). Soul Rend: 2x
    // accuracy, 1.3x the base max, a 5-tick attack, magic defence bonus lowered by the damage [W Eye_of_Ayak];
    // seq 12394 + spot 3364 (6/6 files), impact 3365, the normal projectile (no spec one).
    name: /^Eye of Ayak/i,
    extra: (_b, k) => ({
      attackSeq: 12397, styleSeqs: [], staffMax: (m: number) => Math.floor(m / 3) - 6, shot: { flight: k.flight.staff, projectile: 3367 },
      spec: {
        name: 'Soul Rend', accuracy: 2, damage: 1, staffDamage: 1.3, speed: 5, drainMagicDefence: true, anim: { seq: 12394, delay: 0 },
        gfx: { id: 3364, height: 0, delay: 0 }, shot: { flight: k.flight.staff, projectile: 3367, impact: { id: 3365, height: 124 } },
      },
    }),
  },
  {
    // Fixed max 23 / 31 / 39 by tier [W Crystal_staff_(basic) / (attuned) / (perfected)]; rec perfected proj 1720
    // (crystal, 41/1) and 1723 (corrupted, 79/1). Every tier casts the same crystal_staff_* / _hm spotanims (cache
    // names; UNVERIFIED: cast 1719 / 1722 at 92, impact 1721 / 1724 at 60).
    name: /^(Crystal|Corrupted) staff \((basic|attuned|perfected)\)$/i,
    extra: (_b, k, name) => {
      const max = /basic/i.test(name) ? 23 : /attuned/i.test(name) ? 31 : 39;
      const c = /^corrupted/i.test(name) ? 3 : 0;
      return { staffMax: () => max, shot: { flight: k.flight.staff, projectile: 1720 + c, launch: { id: 1719 + c, height: 92 }, impact: { id: 1721 + c, height: 60 } } };
    },
  },
];

export type { WeaponPassive };
