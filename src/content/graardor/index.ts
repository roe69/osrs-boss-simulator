// General Graardor, Bandos' Stronghold (docs/bosses/graardor.md). The content module's export: graardorEncounter.

import {
  INVENTORY_SIZE, SETUP_OPTIONS, type Encounter, type EncounterOptionDef, type EquipSlot, type ItemStack,
  type Loadout, type Prayer,
} from '../../shared';
import { STAGE_SEQ, GRAARDOR_SEQ, MINION_SEQ, NPC, PLANE, REGION, ROOM_LOCS, SOUND, SPOT, START_MODES } from './data';
import { BODYGUARDS_OPTION, createFight, START_OPTION } from './fight';

const one = (id: number): ItemStack => ({ id, qty: 1 });
const ALL_99 = { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, prayer: 99, hitpoints: 99, agility: 99 };

// Ids (engine items table): anglerfish 13441, Saradomin brew 6685, super restore 3024, stamina 12625, super combat 12695,
// bastion 22461, divine rune pouch 27281, rune pouch 12791, blood 565, death 560, soul 566, water 555. The wiki
// General_Graardor/Strategies setups, first item of each slot; off task the slayer helm is left out, and items that do
// nothing here (teleports, bones to peaches) are one more anglerfish.
const BREW = 6685, RESTORE = 3024, ANGLER = 13441, KARAMBWAN = 3144, SUPER_COMBAT = 12695, STAMINA = 12625, BASTION = 22461;
const pouch = (ids: readonly number[]): ItemStack[] => ids.map((id) => ({ id, qty: 16000 }));

function inv(ids: readonly number[]): (ItemStack | null)[] {
  return [...ids.map(one), ...Array<null>(INVENTORY_SIZE).fill(null)].slice(0, INVENTORY_SIZE);
}

function setup(name: string, equipment: { [K in EquipSlot]?: ItemStack }, inventory: readonly number[], quickPrayers: Prayer[], styleIndex: number, magic: Pick<Loadout, 'runePouch' | 'spellbook' | 'autocast'>): Loadout {
  return { name, equipment, inventory: inv(inventory), stats: ALL_99, unlocks: { deadeyeMysticVigour: false }, quickPrayers, styleIndex, ...magic };
}

const PRESETS: readonly Loadout[] = [
  setup('Ranged (Bow of Faerdhinen)', {
    head: one(23971), cape: one(28951), amulet: one(33639), weapon: one(25865), body: one(23975), legs: one(23979), hands: one(26235),
    feet: one(31097), ring: one(20657), ammo: one(20232),
  }, [
    21006, 12002, BASTION, BASTION, BREW, BREW, KARAMBWAN, KARAMBWAN, BREW, BREW, KARAMBWAN, KARAMBWAN,
    ...Array<number>(8).fill(RESTORE), RESTORE, RESTORE, STAMINA, ANGLER, 27281, 12926, ANGLER, ANGLER,
  ], ['rigour', 'protect_from_missiles'], 1, { runePouch: pouch([565, 560, 566]), spellbook: 'ancient' }),
  setup("Magic (Tumeken's shadow)", {
    head: one(21018), cape: one(21795), amulet: one(12002), weapon: one(27275), body: one(21021), legs: one(21024), hands: one(31106),
    feet: one(31097), ring: one(28313), ammo: one(20232),
  }, [
    21006, 12002, BREW, BREW, ...Array<number>(8).fill(ANGLER), ...Array<number>(11).fill(RESTORE), ANGLER, STAMINA, 27281, ANGLER, ANGLER,
  ], ['augury', 'protect_from_melee'], 0, { runePouch: pouch([566, 565, 560, 555]), spellbook: 'ancient' }),
  setup("Melee (Osmumten's fang)", {
    head: one(26382), cape: one(21295), amulet: one(24780), weapon: one(26219), body: one(26384), shield: one(34719), legs: one(26386),
    hands: one(7462), feet: one(31097), ring: one(25975), ammo: one(20223),
  }, [
    28260, 26243, 11806, 12791, SUPER_COMBAT, SUPER_COMBAT, SUPER_COMBAT, ...Array<number>(5).fill(RESTORE), ...Array<number>(8).fill(BREW),
    ...Array<number>(8).fill(ANGLER),
  ], ['piety', 'protect_from_melee'], 1, { runePouch: pouch([565, 560, 566]), spellbook: 'ancient' }),
];

const OPTIONS: readonly EncounterOptionDef[] = [
  ...SETUP_OPTIONS,
  { kind: 'choice', id: START_OPTION, section: 'mechanics', label: 'Start', help: 'Standard: inside the west door. Altar-Door: the southern tile of the altar lane with him lined up on it. 6:0: the south-east start tile.', choices: START_MODES, default: 'Standard' },
  { kind: 'toggle', id: BODYGUARDS_OPTION, section: 'mechanics', label: 'Bodyguards', help: 'Sergeants Strongstack, Steelwill and Grimspike stand with him.', default: true },];

export const graardorEncounter: Encounter = {
  info: {
    id: 'graardor',
    name: 'General Graardor',
    subtitle: "Bandos' Stronghold",
    wikiUrl: 'https://oldschool.runescape.wiki/w/General_Graardor',
    tags: ['Boss', 'Available'],
    lobbyNpcId: NPC.graardor,
    showcase: { seqs: [GRAARDOR_SEQ.melee, GRAARDOR_SEQ.ranged], ...STAGE_SEQ },
    options: OPTIONS,
    presets: PRESETS,
    practice: [
      { id: 'start', label: 'Back to the start', kind: 'phase' },
      { id: 'heal', label: 'Heal General Graardor', kind: 'action' },
    ],
  },
  regions: () => [REGION],
  planes: () => [PLANE],
  assets: () => ({
    npcs: [NPC.graardor, NPC.strongstack, NPC.steelwill, NPC.grimspike],
    seqs: [...Object.values(GRAARDOR_SEQ), ...Object.values(MINION_SEQ)],
    spotAnims: Object.values(SPOT),
    sounds: Object.values(SOUND),
    locs: ROOM_LOCS.map((l) => l.id),
    regions: [REGION],
  }),
  create: (ctx) => createFight(ctx),
};
