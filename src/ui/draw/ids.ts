// Sprite group ids in archive 8 and font ids in archive 13 the ui draws. Names are the cache's
// sprite names (gamevals); ids marked UNVERIFIED have not been checked against decoded pixels.

import type { EquipSlot, HitsplatKind, OverheadIcon, Prayer, SideTab, Skill } from '../../shared';
import { TIMER_SPRITES } from '../hud/timers';

/** Tab icons, sideicons_interface,N. */
export const TAB_ICON: Readonly<Record<SideTab, number>> = {
  combat: 774,
  skills: 775,
  inventory: 777,
  equipment: 778,
  prayer: 779,
  spellbook: 780,
  settings: 785,
};

/** Side panel backgrounds; selected tab stone (side_stone_highlights,4: the 33x36 middle stone). */
export const SIDE_PANEL_BG_RESIZABLE = 897;
export const SIDE_PANEL_BG_FIXED = 1031;
export const TAB_SELECTED = 1030;

/** Minimap frame and compass (ux.md 6). */
export const MINIMAP_FRAME_RESIZABLE = 1177;
export const MINIMAP_FRAME_FIXED = 1182;
export const COMPASS = 169;

/**
 * Orbs (interface 160): orb_frame,0 (57x34), orb_filler,N (26x26), orb_icon,N (26x26 boxes). `empty` is
 * orb_filler,0, the black cover the client grows from the top as the orb drains. Spec: orb_filler,9 (1607,
 * 160:38's default) normal and orb_filler,10 (1608, the lit one) while the special attack is on.
 */
export const ORB = {
  frame: 1071,
  empty: 1059,
  hp: 1060,
  prayer: 1063,
  prayerOn: 1066,
  run: 1064,
  runOn: 1065,
  spec: 1607,
  specOn: 1608,
  hpIcon: 1067,
  prayerIcon: 1068,
  runIcon: 1069,
  runIconOn: 1070,
  specIcon: 1610,
} as const;
/** World map orb (160:49): its 30x30 frame (160:54) and the 22x22 globe (160:55), checked by eye on cache 2746. */
export const WORLD_MAP_ORB = { frame: 1438, icon: 1439 } as const;

/** Chatbox (interface 162): background, button row, tab buttons, the red 79x22 end button (cache 2746). */
export const CHAT_BACKGROUND = 1017;
export const CHAT_STONES = 1018;
/** chat_tab_button,N: 0 normal, 1 hover, 2 selected, 3 selected hover. */
export const CHAT_TAB = { normal: 3051, hover: 3052, selected: 3053, selectedHover: 3054 } as const;
export const CHAT_RED = { normal: 3057, hover: 3058 } as const;
/** Chat scrollbars: transparent (arrows, dragger top / middle / bottom) and parchment (arrows, dragger, track). */
export const SCROLL_TRANS = { up: 1185, down: 1186, top: 1187, middle: 1188, bottom: 1189 } as const;
export const SCROLL_PARCHMENT = { up: 793, down: 794, top: 795, middle: 796, bottom: 797, track: 798 } as const;

/** XP counter (interface 122): its icon slot shows the overall skills icon (staticons2,7, the stats chart) for the total. */
export const XP_COUNTER_ICON = 222;

/**
 * Combat tab button boxes, drawn by scripts 835 (off) / 836 (on) as a 9-slice: corners 6x6, tiled edges
 * and centre, ids base+0..8 in the order TL, T, TR, L, C, R, BL, B, BR.
 */
export const COMBAT_BOX_OFF = 1141;
export const COMBAT_BOX_ON = 1150;
/** Auto retaliate icon (combat_autoretaliate,0 off / ,1 on; script 325). */
export const AUTO_RETALIATE = { off: 1748, on: 1749 } as const;

/**
 * Combat style buttons per weapon category (dbtable 78, read by script 7603 on cache 2746): the icon of
 * each style and the button slot it sits in (0 top left, 1 top right, 2 bottom left, 3 bottom right).
 */
export const COMBAT_STYLE_ICONS: Readonly<Record<string, { readonly icons: readonly number[]; readonly slots: readonly number[] }>> = (() => {
  const three = [0, 1, 3];
  const four = [0, 1, 2, 3];
  const t: Record<string, { icons: number[]; slots: number[] }> = {};
  const add = (cats: string, icons: number[], slots = icons.length === 4 ? four : three): void => {
    for (const c of cats.split(' ')) t[c] = { icons, slots };
  };
  add('unarmed', [247, 248, 249]);
  add('axe', [234, 235, 236, 233]);
  add('blunt bludgeon flail', [255, 256, 253]);
  add('crossbow', [268, 269, 270]);
  add('claw', [279, 278, 277, 280]);
  add('bow', [258, 259, 260]);
  add('salamander', [289, 290, 291], [0, 1, 2]);
  add('chinchompa', [288, 282, 281]);
  add('slash_sword', [239, 238, 240, 237]);
  add('2h_sword', [239, 238, 238, 237]);
  add('pickaxe', [274, 276, 275, 273]);
  add('polearm', [284, 285, 283]);
  add('polestaff staff bladed_staff', [266, 267, 252]);
  add('scythe', [272, 262, 271, 261]);
  add('spear banner', [241, 251, 242, 250]);
  add('spiked', [246, 244, 245, 243]);
  add('stab_sword partisan', [240, 239, 238, 237]);
  add('thrown', [263, 264, 265]);
  add('whip', [286, 287, 286]);
  add('powered_staff', [263, 263, 265]);
  add('bulwark', [254, 253], [0, 3]);
  return t;
})();

/**
 * Overhead prayer icons: headicons_prayer frames 0-5, checked by eye on cache 2746; the combined npc icons 6-9
 * (ranged + magic, ranged + melee, magic + melee, all three) checked by eye on the 2026-12-10 live cache. The
 * curses are the frames Nex's npc defs name (op 102: 11282 wrath 10, 11280 soul split 11, 11281 deflect melee 15),
 * checked by eye on the DEFAULT_CACHE_ID sheet.
 */
export const HEADICONS_PRAYER = 440;
export const OVERHEAD_FRAME: Readonly<Record<OverheadIcon, number>> = {
  melee: 0,
  ranged: 1,
  magic: 2,
  retribution: 3,
  smite: 4,
  redemption: 5,
  ranged_magic: 6,
  ranged_melee: 7,
  magic_melee: 8,
  ranged_magic_melee: 9,
  wrath: 10,
  soul_split: 11,
  deflect_melee: 15,
};

/**
 * Classic hitmarks (hitmark,N), checked by eye: 1358 blue, 1359 red, 1360 green, 1629 purple, 1632 teal;
 * 1630 / 1631 are the dark blue / red splats of other players' hits. The HITSPLAT configs (archive 2
 * group 32) name the real per-type sprites; no decoder for them yet.
 */
export const HITMARK: Readonly<Record<HitsplatKind, number>> = {
  block: 1358,
  damage: 1359,
  poison: 1360,
  venom: 1632,
  heal: 1629,
  // The background sprites of hitsplat configs 74 (burn) and 67 (bleed) on cache 2746; not checked by eye.
  burn: 4767,
  bleed: 4564,
};
export const HITMARK_OTHER: Readonly<Partial<Record<HitsplatKind, number>>> = { block: 1630, damage: 1631 };

/** Combat tab special attack bar button. */
export const SPEC_BUTTON = 657;
/** The defensive autocast button's shield (interface 593:26). */
export const AUTOCAST_SHIELD = 760;

/**
 * Prayer book icons: prayeron,N (usable) and prayeroff,N (level too low), checked by eye on cache 2746
 * with src/ui/dev/sheet.html. Rigour/Augury vs Deadeye/Mystic Vigour among 1420-1423 is by look.
 * `level` is the wiki Prayer requirement.
 */
export const PRAYER_ICON: Readonly<Record<Prayer, { on: number; off: number; level: number }>> = {
  thick_skin: { on: 115, off: 135, level: 1 },
  burst_of_strength: { on: 116, off: 136, level: 4 },
  clarity_of_thought: { on: 117, off: 137, level: 7 },
  sharp_eye: { on: 133, off: 153, level: 8 },
  mystic_will: { on: 134, off: 154, level: 9 },
  rock_skin: { on: 118, off: 138, level: 10 },
  superhuman_strength: { on: 119, off: 139, level: 13 },
  improved_reflexes: { on: 120, off: 140, level: 16 },
  rapid_restore: { on: 121, off: 141, level: 19 },
  rapid_heal: { on: 122, off: 142, level: 22 },
  protect_item: { on: 123, off: 143, level: 25 },
  hawk_eye: { on: 502, off: 506, level: 26 },
  mystic_lore: { on: 503, off: 507, level: 27 },
  steel_skin: { on: 124, off: 144, level: 28 },
  ultimate_strength: { on: 125, off: 145, level: 31 },
  incredible_reflexes: { on: 126, off: 146, level: 34 },
  protect_from_magic: { on: 127, off: 147, level: 37 },
  protect_from_missiles: { on: 128, off: 148, level: 40 },
  protect_from_melee: { on: 129, off: 149, level: 43 },
  eagle_eye: { on: 504, off: 508, level: 44 },
  mystic_might: { on: 505, off: 509, level: 45 },
  retribution: { on: 131, off: 151, level: 46 },
  redemption: { on: 130, off: 150, level: 49 },
  smite: { on: 132, off: 152, level: 52 },
  preserve: { on: 947, off: 951, level: 55 },
  chivalry: { on: 945, off: 949, level: 60 },
  piety: { on: 946, off: 950, level: 70 },
  rigour: { on: 1420, off: 1424, level: 74 },
  augury: { on: 1421, off: 1425, level: 77 },
  deadeye: { on: 1422, off: 1426, level: 62 },
  mystic_vigour: { on: 1423, off: 1427, level: 63 },
};

/** Lit prayer button backing (prayerglow,0, 34x34; drawn by script 547). */
export const PRAYER_GLOW = 4892;

/** Skill icons (staticons,N; order per RuneLite SpriteID SKILL_*), skills tab and xp drops. */
export const SKILL_ICON: Readonly<Record<Skill, number>> = {
  attack: 197,
  strength: 198,
  defence: 199,
  ranged: 200,
  prayer: 201,
  magic: 202,
  hitpoints: 203,
  agility: 204,
};

/** Empty equipment slot outlines (wornicons,N; RuneLite SpriteID EQUIPMENT_SLOT_*); quiver 167 is UNVERIFIED. */
export const WORN_ICON: Readonly<Record<EquipSlot, number>> = {
  head: 156,
  cape: 157,
  amulet: 158,
  weapon: 159,
  ring: 160,
  body: 161,
  shield: 162,
  legs: 163,
  hands: 164,
  feet: 165,
  ammo: 166,
  quiver: 167,
};
/** Equipment slot tile (miscgraphics,0). */
export const EQUIP_SLOT_TILE = 170;

/** Click cross (sprite "cross", 8 frames: 0-3 yellow walk, 4-7 red interact). */
export const CROSS = 299;

/**
 * Settings tab (interface 116) and All Settings window (134), cache 2746. Static parts read from the iftypes:
 * tab pieces 6329/6330 (fill) + 2283/2284 (outline; right piece = left flipped), tab icons 116:65/75/82, the
 * 9 x 16 px slider cells 116:14-22 with the knob in a 112 px area at x 16, row icons 116:11 (sun) / 116:44 (zoom).
 * The rest is built by scripts; the sprites below are picked by name and checked by eye.
 */
export const SETTINGS = {
  tabFill: 6329, tabFillMid: 6330, tabEdge: 2283, tabEdgeMid: 2284,
  iconControls: 2410, iconAudio: 911, iconDisplay: 2932,
  slider: [2852, 2853, 2861, 2862, 2854, 2861, 2862, 2854, 2857] as readonly number[],
  sliderMid: 2855, knobBlue: 2858, knobGreen: 2860,
  /** checkbox,0 / ,2 and the hovered ,3 / ,5. */
  checkOff: 1215, checkOn: 1217, checkOffHover: 1218, checkOnHover: 1220,
  /** options_boxes: grey button, red when on (the tab's bottom buttons). */
  boxOff: 761, boxOn: 762,
  sun: 659, music: 660, sound: 661, area: 673, master: 1661, mouse: 663, monitor: 1084, zoom: 1162, keys: 1161,
  camera: 1073, tooltip: 1163, shift: 1165, disabled: 7426,
  /** steelborder corners TL, TR, BL, BR (25x30), top/bottom edge 36x6, side edge 6x36; close button + hover. */
  frame: [310, 311, 312, 313] as readonly number[], edgeH: 314, edgeV: 315, close: 1731, closeHover: 1732,
  /** Window and dropdown list backgrounds (tiled), the divider line, the dropdown arrow box. */
  background: 297, listBackground: 1040, divider: 2546, arrowDown: 788,
} as const;
const SETTINGS_IDS: readonly number[] = Object.values(SETTINGS).flatMap((v) => (typeof v === 'number' ? [v] : [...v]));

/** Fonts (archive 13 / sprite names p11_full, p12_full, b12_full, q8_full). */
export const FONT = { p11: 494, p12: 495, b12: 496, q8: 497 } as const;
export type FontName = keyof typeof FONT;

/** Everything the ui asks the cache for at start. */
export function uiSpriteIds(): number[] {
  const ids = new Set<number>([
    ...Object.values(TAB_ICON),
    SIDE_PANEL_BG_RESIZABLE, SIDE_PANEL_BG_FIXED, TAB_SELECTED,
    MINIMAP_FRAME_RESIZABLE, MINIMAP_FRAME_FIXED, COMPASS,
    ...Object.values(ORB), ...Object.values(WORLD_MAP_ORB), CHAT_BACKGROUND, CHAT_STONES, ...Object.values(CHAT_TAB), ...Object.values(CHAT_RED),
    ...Object.values(SCROLL_TRANS), ...Object.values(SCROLL_PARCHMENT), XP_COUNTER_ICON,
    ...Array.from({ length: 9 }, (_, i) => COMBAT_BOX_OFF + i), ...Array.from({ length: 9 }, (_, i) => COMBAT_BOX_ON + i),
    ...Object.values(AUTO_RETALIATE), ...Object.values(COMBAT_STYLE_ICONS).flatMap((c) => c.icons), HEADICONS_PRAYER, ...Object.values(HITMARK), ...Object.values(HITMARK_OTHER), SPEC_BUTTON, AUTOCAST_SHIELD,
    PRAYER_GLOW, ...TIMER_SPRITES, ...Object.values(SKILL_ICON), ...Object.values(WORN_ICON), EQUIP_SLOT_TILE, CROSS, ...SETTINGS_IDS,
  ]);
  for (const p of Object.values(PRAYER_ICON)) ids.add(p.on).add(p.off);
  return [...ids].sort((a, b) => a - b);
}
