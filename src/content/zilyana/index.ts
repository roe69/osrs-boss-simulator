// Commander Zilyana, Saradomin's Encampment (docs/bosses/zilyana.md). The content module's export: zilyanaEncounter.

import {
  INVENTORY_SIZE, SETUP_OPTIONS, type Encounter, type EncounterOptionDef, type EquipSlot, type ItemStack,
  type Loadout, type Prayer,
} from '../../shared';
import { STAGE_SEQ, BREE_SEQ, GROWLER_SEQ, NPC, PLANE, REGION, ROOM_LOCS, SOUND, SPOT, STARLIGHT_SEQ, START_MODES, ZILYANA_SEQ } from './data';
import { BODYGUARDS_OPTION, createFight, START_OPTION } from './fight';

const one = (id: number): ItemStack => ({ id, qty: 1 });
const ALL_99 = { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, prayer: 99, hitpoints: 99, agility: 99 };

// Ids (engine items table): anglerfish 13441, Saradomin brew 6685, super restore 3024, stamina 12625, bastion 22461,
// divine rune pouch 27281, toxic blowpipe 12926, Rada's blessing 4 22947, blood 565, death 560, soul 566, water 555.
// The wiki Commander_Zilyana/Strategies setups (15384275), first item of each slot; off task the slayer helm is left
// out, and items that do nothing here (teleports, keys, bones to peaches) are one more anglerfish.
const BREW = 6685, RESTORE = 3024, ANGLER = 13441, STAMINA = 12625, BASTION = 22461;
const pouch = (ids: readonly number[]): ItemStack[] => ids.map((id) => ({ id, qty: 16000 }));

function inv(ids: readonly number[]): (ItemStack | null)[] {
  return [...ids.map(one), ...Array<null>(INVENTORY_SIZE).fill(null)].slice(0, INVENTORY_SIZE);
}

function setup(name: string, equipment: { [K in EquipSlot]?: ItemStack }, inventory: readonly number[], quickPrayers: Prayer[], styleIndex: number, magic: Pick<Loadout, 'runePouch' | 'spellbook' | 'autocast'>): Loadout {
  return { name, equipment, inventory: inv(inventory), stats: ALL_99, unlocks: { deadeyeMysticVigour: false }, quickPrayers, styleIndex, ...magic };
}

const PRESETS: readonly Loadout[] = [
  // Bow of Faerdhinen with crystal armour (the wiki's kiting setup), Protect from Magic against Growler.
  setup('Ranged (Bow of Faerdhinen)', {
    head: one(23971), cape: one(28951), amulet: one(33639), weapon: one(25865), body: one(23975), legs: one(23979), hands: one(26235),
    feet: one(31097), ring: one(20657), ammo: one(22947),
  }, [
    12926, 27281, BASTION, BASTION, ...Array<number>(9).fill(BREW), ...Array<number>(9).fill(RESTORE), STAMINA, STAMINA, ...Array<number>(4).fill(ANGLER),
  ], ['rigour', 'protect_from_magic'], 1, { runePouch: pouch([565, 560, 566]), spellbook: 'ancient' }),
  // Recommended magic equipment: ancestral, occult, imbued Saradomin cape, Tumeken's shadow, confliction gauntlets.
  setup("Magic (Tumeken's shadow)", {
    head: one(21018), cape: one(21791), amulet: one(12002), weapon: one(27275), body: one(21021), legs: one(21024), hands: one(31106),
    feet: one(31097), ring: one(28313), ammo: one(22947),
  }, [
    12926, 27281, BREW, BREW, BREW, BREW, ...Array<number>(10).fill(RESTORE), STAMINA, ...Array<number>(11).fill(ANGLER),
  ], ['augury', 'protect_from_missiles'], 0, { runePouch: pouch([566, 565, 560, 555]), spellbook: 'ancient' }),
];

const OPTIONS: readonly EncounterOptionDef[] = [
  ...SETUP_OPTIONS,
  { kind: 'choice', id: START_OPTION, section: 'mechanics', label: 'Start', help: 'Door: the tile inside the east doorway. North-east: the first tile of the common kiting route.', choices: START_MODES, default: 'Door' },
  { kind: 'toggle', id: BODYGUARDS_OPTION, section: 'mechanics', label: 'Bodyguards', help: 'Starlight, Growler and Bree fight beside her.', default: true },
];

export const zilyanaEncounter: Encounter = {
  info: {
    id: 'zilyana',
    name: 'Commander Zilyana',
    subtitle: "Saradomin's Encampment",
    wikiUrl: 'https://oldschool.runescape.wiki/w/Commander_Zilyana',
    tags: ['Boss', 'Available'],
    lobbyNpcId: NPC.zilyana,
    showcase: { seqs: [ZILYANA_SEQ.melee, ZILYANA_SEQ.magic], ...STAGE_SEQ },
    options: OPTIONS,
    presets: PRESETS,
    practice: [
      { id: 'start', label: 'Back to the start', kind: 'phase' },
      { id: 'heal', label: 'Heal Commander Zilyana', kind: 'action' },
      { id: 'magic', label: 'Magic on her next attack', kind: 'action' },
    ],
  },
  regions: () => [REGION],
  planes: () => [PLANE],
  assets: () => ({
    npcs: Object.values(NPC),
    seqs: [...Object.values(ZILYANA_SEQ), ...Object.values(STARLIGHT_SEQ), ...Object.values(GROWLER_SEQ), ...Object.values(BREE_SEQ)],
    spotAnims: Object.values(SPOT),
    sounds: Object.values(SOUND),
    locs: ROOM_LOCS.map((l) => l.id),
    regions: [REGION],
  }),
  create: (ctx) => createFight(ctx),
};
