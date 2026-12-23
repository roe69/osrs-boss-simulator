// Kree'arra, the Armadyl general's chamber (docs/bosses/kree-arra.md). The content module's export: kreeArraEncounter.

import {
  INVENTORY_SIZE, SETUP_OPTIONS, type Encounter, type EncounterOptionDef, type EquipSlot, type ItemStack,
  type Loadout, type Prayer,
} from '../../shared';
import { STAGE_SEQ, GUARD_SEQ, KREE_SEQ, NPC, PLANE, REGION, ROOM_LOCS, SOUND, SPOT, START_MODES } from './data';
import { BODYGUARDS_OPTION, createFight, KNOCKBACK_OPTION, START_OPTION } from './fight';

const one = (id: number): ItemStack => ({ id, qty: 1 });
const ALL_99 = { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, prayer: 99, hitpoints: 99, agility: 99 };

// Ids (engine items table): anglerfish 13441, Saradomin brew 6685, super restore 3024, stamina 12625, bastion 22461,
// divine rune pouch 27281, toxic blowpipe 12926, Rada's blessing 4 22947, blood 565, death 560,
// soul 566, water 555. The wiki Kree'arra/Strategies setups (15428651), first item of each slot; off task the slayer
// helm is left out, and items that do nothing here (teleports, keys, bones to peaches) are one more anglerfish.
const BREW = 6685, RESTORE = 3024, ANGLER = 13441, STAMINA = 12625, BASTION = 22461;
const pouch = (ids: readonly number[]): ItemStack[] => ids.map((id) => ({ id, qty: 16000 }));

function inv(ids: readonly number[]): (ItemStack | null)[] {
  return [...ids.map(one), ...Array<null>(INVENTORY_SIZE).fill(null)].slice(0, INVENTORY_SIZE);
}

function setup(name: string, equipment: { [K in EquipSlot]?: ItemStack }, inventory: readonly number[], quickPrayers: Prayer[], styleIndex: number, magic: Pick<Loadout, 'runePouch' | 'spellbook' | 'autocast'>): Loadout {
  return { name, equipment, inventory: inv(inventory), stats: ALL_99, unlocks: { deadeyeMysticVigour: false }, quickPrayers, styleIndex, ...magic };
}

const PRESETS: readonly Loadout[] = [
  // Recommended magic equipment: ancestral, occult, imbued Zamorak cape, Tumeken's shadow, confliction gauntlets.
  setup("Magic (Tumeken's shadow)", {
    head: one(21018), cape: one(21795), amulet: one(12002), weapon: one(27275), body: one(21021), legs: one(21024), hands: one(31106),
    feet: one(31097), ring: one(28313), ammo: one(22947),
  }, [
    12926, 27281, BREW, BREW, BREW, BREW, ...Array<number>(7).fill(RESTORE), STAMINA, ...Array<number>(14).fill(ANGLER),
  ], ['augury', 'protect_from_missiles'], 0, { runePouch: pouch([566, 565, 560, 555]), spellbook: 'ancient' }),
  // The chinchompa setup's armour with the Bow of Faerdhinen it carries to hit her directly.
  setup('Ranged (Bow of Faerdhinen)', {
    head: one(27235), cape: one(28951), amulet: one(33639), weapon: one(25865), body: one(27238), legs: one(27241), hands: one(26235),
    feet: one(31097), ring: one(20657), ammo: one(22947),
  }, [
    12926, 27281, BASTION, BASTION, ...Array<number>(6).fill(BREW), ...Array<number>(11).fill(RESTORE), STAMINA, ...Array<number>(6).fill(ANGLER),
  ], ['rigour', 'protect_from_missiles'], 1, { runePouch: pouch([565, 560, 566]), spellbook: 'ancient' }),
];

const OPTIONS: readonly EncounterOptionDef[] = [
  ...SETUP_OPTIONS,
  { kind: 'choice', id: START_OPTION, section: 'mechanics', label: 'Start', help: 'Door: the tile inside the south door. South-west corner: the corner where her tornadoes cannot knock you back.', choices: START_MODES, default: 'Door' },
  { kind: 'toggle', id: BODYGUARDS_OPTION, section: 'mechanics', label: 'Bodyguards', help: 'Flight Kilisa, Wingman Skree and Flockleader Geerin fight beside her.', default: true },
  { kind: 'toggle', id: KNOCKBACK_OPTION, section: 'mechanics', label: 'Knockback', help: 'A tornado can push you one tile away from her unless you stand in a corner.', default: true },
];

export const kreeArraEncounter: Encounter = {
  info: {
    id: 'kree-arra',
    name: "Kree'arra",
    subtitle: "Armadyl's Eyrie",
    wikiUrl: "https://oldschool.runescape.wiki/w/Kree'arra",
    tags: ['Boss'],
    lobbyNpcId: NPC.kree,
    showcase: { seqs: [KREE_SEQ.attack, KREE_SEQ.claw], ...STAGE_SEQ },
    options: OPTIONS,
    presets: PRESETS,
    practice: [
      { id: 'start', label: 'Back to the start', kind: 'phase' },
      { id: 'heal', label: "Heal Kree'arra", kind: 'action' },
      { id: 'knock', label: 'Knock back on the next tornado', kind: 'action' },
    ],
  },
  regions: () => [REGION],
  planes: () => [PLANE],
  assets: () => ({
    npcs: [NPC.kree, NPC.kilisa, NPC.skree, NPC.geerin],
    seqs: [...Object.values(KREE_SEQ), ...Object.values(GUARD_SEQ)],
    spotAnims: Object.values(SPOT),
    sounds: Object.values(SOUND),
    locs: ROOM_LOCS.map((l) => l.id),
    regions: [REGION],
  }),
  create: (ctx) => createFight(ctx),
};
