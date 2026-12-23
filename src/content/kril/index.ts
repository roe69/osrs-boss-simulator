// K'ril Tsutsaroth, Zamorak's Fortress (docs/bosses/kril.md). The content module's export: krilEncounter.

import {
  INVENTORY_SIZE, SETUP_OPTIONS, type Encounter, type EncounterOptionDef, type EquipSlot, type ItemStack,
  type Loadout, type Prayer,
} from '../../shared';
import { STAGE_SEQ, GUARD_SEQ, KRIL_SEQ, NPC, PLANE, REGION, ROOM_LOCS, SOUND, SPOT, START_MODES } from './data';
import { BODYGUARDS_OPTION, createFight, START_OPTION } from './fight';

const one = (id: number): ItemStack => ({ id, qty: 1 });
const ALL_99 = { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, prayer: 99, hitpoints: 99, agility: 99 };

// Ids (engine items table): anglerfish 13441, Saradomin brew 6685, super restore 3024, stamina 12625, super combat 12695,
// bastion 22461, divine rune pouch 27281, rune pouch 12791, toxic blowpipe 12926, Saradomin godsword 11806, blood 565,
// death 560, soul 566, water 555, antidote++(4) 5952, Emberlight 29589. The wiki K'ril_Tsutsaroth/Strategies setups
// (15426948), first item of each slot that fits; off task the slayer helm is left out, and items that do nothing here
// (teleports, keys) are one more anglerfish.
const BREW = 6685, RESTORE = 3024, ANGLER = 13441, STAMINA = 12625, SUPER_COMBAT = 12695, BASTION = 22461, ANTIDOTE = 5952;
const pouch = (ids: readonly number[]): ItemStack[] => ids.map((id) => ({ id, qty: 16000 }));

function inv(ids: readonly number[]): (ItemStack | null)[] {
  return [...ids.map(one), ...Array<null>(INVENTORY_SIZE).fill(null)].slice(0, INVENTORY_SIZE);
}

function setup(name: string, equipment: { [K in EquipSlot]?: ItemStack }, inventory: readonly number[], quickPrayers: Prayer[], styleIndex: number, magic: Pick<Loadout, 'runePouch' | 'spellbook' | 'autocast'>): Loadout {
  return { name, equipment, inventory: inv(inventory), stats: ALL_99, unlocks: { deadeyeMysticVigour: false }, quickPrayers, styleIndex, ...magic };
}

const PRESETS: readonly Loadout[] = [
  // Solo melee: Protect from Melee with magic-defence armour and the Emberlight (demonbane).
  setup('Melee (Emberlight)', {
    head: one(26382), cape: one(21295), amulet: one(24780), weapon: one(29589), body: one(27238), shield: one(22322), legs: one(27241),
    hands: one(7462), feet: one(31097), ring: one(25975), ammo: one(22947),
  }, [
    11806, 12791, SUPER_COMBAT, SUPER_COMBAT, SUPER_COMBAT, ...Array<number>(8).fill(RESTORE), ANTIDOTE, ...Array<number>(14).fill(ANGLER),
  ], ['piety', 'protect_from_melee'], 1, { runePouch: pouch([565, 560, 566]), spellbook: 'ancient' }),
  // Magic: Tumeken's shadow with ancestral, Protect from Missiles against Zakl'n.
  setup("Magic (Tumeken's shadow)", {
    head: one(21018), cape: one(21795), amulet: one(12002), weapon: one(27275), body: one(21021), legs: one(21024), hands: one(31106),
    feet: one(31097), ring: one(28313), ammo: one(22947),
  }, [
    27281, BREW, BREW, BREW, BREW, ...Array<number>(8).fill(RESTORE), STAMINA, ANTIDOTE, ...Array<number>(13).fill(ANGLER),
  ], ['augury', 'protect_from_missiles'], 0, { runePouch: pouch([566, 565, 560, 555]), spellbook: 'ancient' }),
  // Ranged: twisted bow with Masori (f), Protect from Melee.
  setup('Ranged (Twisted bow)', {
    head: one(27235), cape: one(28951), amulet: one(19547), weapon: one(20997), body: one(27238), legs: one(27241), hands: one(26235),
    feet: one(31097), ring: one(28310), ammo: one(11212),
  }, [
    12926, 27281, BASTION, BASTION, BASTION, ...Array<number>(9).fill(RESTORE), ANTIDOTE, ...Array<number>(13).fill(ANGLER),
  ], ['rigour', 'protect_from_melee'], 1, { runePouch: pouch([565, 560, 566]), spellbook: 'ancient' }),
];

const OPTIONS: readonly EncounterOptionDef[] = [
  ...SETUP_OPTIONS,
  { kind: 'choice', id: START_OPTION, section: 'mechanics', label: 'Start', help: 'Door: the tile inside the north door. South-east corner: the corner beside the altar.', choices: START_MODES, default: 'Door' },
  { kind: 'toggle', id: BODYGUARDS_OPTION, section: 'mechanics', label: 'Bodyguards', help: "Tstanon Karlak, Zakl'n Gritch and Balfrug Kreeyath fight beside him.", default: true },
];

export const krilEncounter: Encounter = {
  info: {
    id: 'kril',
    name: "K'ril Tsutsaroth",
    subtitle: "Zamorak's Fortress",
    wikiUrl: "https://oldschool.runescape.wiki/w/K'ril_Tsutsaroth",
    tags: ['Boss', 'Available'],
    lobbyNpcId: NPC.kril,
    showcase: { seqs: [KRIL_SEQ.attack, KRIL_SEQ.magic], ...STAGE_SEQ },
    options: OPTIONS,
    presets: PRESETS,
    practice: [
      { id: 'start', label: 'Back to the start', kind: 'phase' },
      { id: 'heal', label: "Heal K'ril Tsutsaroth", kind: 'action' },
      { id: 'smash', label: 'Prayer smash on his next attack', kind: 'action' },
    ],
  },
  regions: () => [REGION],
  planes: () => [PLANE],
  assets: () => ({
    npcs: [NPC.kril, NPC.tstanon, NPC.zakln, NPC.balfrug],
    seqs: [...Object.values(KRIL_SEQ), ...Object.values(GUARD_SEQ)],
    spotAnims: Object.values(SPOT),
    sounds: Object.values(SOUND),
    locs: ROOM_LOCS.map((l) => l.id),
    regions: [REGION],
  }),
  create: (ctx) => createFight(ctx),
};
