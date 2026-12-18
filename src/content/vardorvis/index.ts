// Vardorvis, Desert Treasure II, Awakened and Normal (docs/bosses/vardorvis.md). The content module's export:
// vardorvisEncounter.

import { INVENTORY_SIZE, SETUP_OPTIONS, type Encounter, type EquipSlot, type ItemStack, type Loadout } from '../../shared';
import { STAGE_SEQ, AREA_SOUND, BAS, MODE_OPTION, NPC, REGION, RING_LOC, SEQ, SOUND, SPOT } from './data';
import { CAPTCHA_OPTION, createFight } from './fight';

const one = (id: number): ItemStack => ({ id, qty: 1 });
const ALL_99 = { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, prayer: 99, hitpoints: 99, agility: 99 };

// Item ids (engine items table): divine super combat 23685, brew 6685, super restore 3024, anglerfish 13441,
// karambwan 3144, dragon claws 13652. W Vardorvis/Strategies: slash melee, Protect from Melee; the soulreaper axe
// is not in the sim's item table, so Saeldor and the scythe stand in. styleIndex 1 = the slash style.
function preset(name: string, equipment: { [K in EquipSlot]?: ItemStack }): Loadout {
  const inv: (ItemStack | null)[] = [one(23685), one(13652), ...Array(8).fill(one(6685)), ...Array(6).fill(one(3024)), ...Array(8).fill(one(13441)), ...Array(4).fill(one(3144))];
  return { name, equipment, inventory: inv.slice(0, INVENTORY_SIZE), stats: ALL_99, unlocks: { deadeyeMysticVigour: false }, quickPrayers: ['piety'], styleIndex: 1 };
}

const PRESETS: readonly Loadout[] = [
  preset('Blade of Saeldor (Oathplate)', {
    head: one(30750), cape: one(21295), amulet: one(29801), weapon: one(23995), body: one(30753), shield: one(22322),
    legs: one(30756), hands: one(22981), feet: one(31097), ring: one(28307),
  }),
  preset('Scythe (Torva)', {
    head: one(26382), cape: one(21295), amulet: one(19553), weapon: one(22325), body: one(26384), legs: one(26386),
    hands: one(22981), feet: one(13239), ring: one(28307),
  }),
  preset('Budget (Whip)', {
    head: one(10828), cape: one(6570), amulet: one(1712), weapon: one(4151), body: one(11832), shield: one(12954),
    legs: one(11834), hands: one(7462), feet: one(11840), ring: one(11773),
  }),
];

export const vardorvisEncounter: Encounter = {
  info: {
    id: 'vardorvis',
    name: 'Vardorvis',
    subtitle: 'Desert Treasure II - Stranglewood Ritual Site',
    wikiUrl: 'https://oldschool.runescape.wiki/w/Vardorvis',
    tags: ['Boss', 'Available'],
    lobbyNpcId: NPC.boss,
    // The room's rim, its ring of trees and monuments stand 9-14 tiles out from him.
    arenaReach: 14,
    showcase: { seqs: [SEQ.melee, SEQ.dash], ...STAGE_SEQ },
    options: [
      ...SETUP_OPTIONS,
      { kind: 'toggle', id: CAPTCHA_OPTION, section: 'mechanics', label: 'Blood captcha', help: 'Auto: the strangle spores are destroyed for you. Off: the tendrils tighten (the sim has no spore screen).', default: true },
    ],
    presets: PRESETS,
    practice: [
      { id: 'start', label: 'Start the fight', kind: 'phase' },
      { id: 'specials', label: 'Heads (hp 79%)', kind: 'phase' },
      { id: 'pairs', label: 'Head pairs (awakened, hp 48%)', kind: 'phase' },
      { id: 'enrage', label: 'Enrage (hp 31%)', kind: 'phase' },
      { id: 'axes', label: 'Axe set now', kind: 'action' },
      { id: 'strangle', label: 'Strangle next', kind: 'action' },
    ],
    variants: {
      optionId: MODE_OPTION,
      title: 'Choose a mode',
      list: [
        { value: 'Awakened', label: 'Awakened', key: 'a', subtitle: 'Desert Treasure II - Awakened', help: 'More axes every 8 ticks, magic heads and pairs.', presets: PRESETS },
        { value: 'Normal', label: 'Normal', key: 'n', subtitle: 'Desert Treasure II - Post-quest', help: 'Axes every 13 ticks until he enrages at 33%.', presets: PRESETS },
      ],
    },
  },
  regions: () => [REGION],
  assets: () => ({
    npcs: Object.values(NPC),
    seqs: [...Object.values(SEQ), ...Object.values(BAS)],
    spotAnims: Object.values(SPOT),
    sounds: [...Object.values(SOUND), ...Object.values(AREA_SOUND).map((a) => a[0])],
    regions: [REGION],
    locs: Object.values(RING_LOC),
  }),
  create: (ctx) => createFight(ctx),
};
