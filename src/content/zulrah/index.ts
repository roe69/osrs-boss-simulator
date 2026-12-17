// Zulrah, Zulrah's Shrine (docs/bosses/zulrah.md). The content module's export: zulrahEncounter.

import { INVENTORY_SIZE, SETUP_OPTIONS, type Encounter, type EquipSlot, type ItemStack, type Loadout, type Prayer } from '../../shared';
import { STAGE_SEQ, BAS, CLOUD_LOC, NPC, PROJ, REGIONS, ROTATION_CHOICES, ROTATION_OPTION, SEQ, SOUND } from './data';
import { CLOUDS_OPTION, SNAKELINGS_OPTION, createFight } from './fight';

const one = (id: number): ItemStack => ({ id, qty: 1 });
const ALL_99 = { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, prayer: 99, hitpoints: 99, agility: 99 };

// Item ids (engine items table): super restore 3024, anglerfish 13441, karambwan 3144, bastion 22461, magic potion 3040,
// toxic blowpipe 12926, ring of suffering (ri) 20657, twisted bow 20997 with dragon arrows 11212 in Dizana's quiver 28951.
// Zulrah is out of melee reach (wiki "Zulrah"), so every setup is ranged or magic; the wiki Strategies page's gear
// tiers: a twisted bow and Masori, a Shadow with the bow to swap, crystal and the Bow of Faerdhinen, and a blowpipe budget.
function preset(name: string, equipment: { [K in EquipSlot]?: ItemStack }, swaps: number[], boost: number, quickPrayers: Prayer[], styleIndex: number): Loadout {
  const inv: (ItemStack | null)[] = [
    ...swaps.map(one), one(boost), ...Array(4).fill(one(3024)), ...Array(14).fill(one(13441)), ...Array(4).fill(one(3144)),
  ];
  return { name, equipment, inventory: Array.from({ length: INVENTORY_SIZE }, (_, i) => inv[i] ?? null), stats: ALL_99, unlocks: { deadeyeMysticVigour: false }, quickPrayers, styleIndex };
}

const PRESETS: readonly Loadout[] = [
  preset('Twisted bow (Masori)', {
    head: one(27235), cape: one(28951), amulet: one(19547), weapon: one(20997), body: one(27238), legs: one(27241),
    hands: one(26235), feet: one(13237), ring: one(28310), ammo: { id: 11212, qty: 500 },
  }, [12926, 20657], 22461, ['rigour', 'protect_from_missiles'], 1),
  preset('Shadow and twisted bow', {
    head: one(21018), cape: one(21791), amulet: one(12002), weapon: one(27275), body: one(21021), legs: one(21024),
    hands: one(31106), feet: one(31097), ring: one(28313),
  }, [27235, 27238, 27241, 20997, 28951, 33639, 26235, 28310, 12926], 3040, ['augury', 'protect_from_magic'], 0),
  preset('Bow of Faerdhinen (crystal)', {
    head: one(23971), cape: one(22109), amulet: one(19547), weapon: one(25865), body: one(23975), legs: one(23979),
    hands: one(7462), feet: one(13237), ring: one(20657),
  }, [], 22461, ['rigour', 'protect_from_missiles'], 1),
  preset('Budget (blowpipe)', {
    head: one(1169), cape: one(10499), amulet: one(1712), weapon: one(12926), body: one(2503),
    legs: one(2497), hands: one(2491), feet: one(6328), ring: one(11771),
  }, [], 22461, ['eagle_eye', 'protect_from_missiles'], 1),
];

export const zulrahEncounter: Encounter = {
  info: {
    id: 'zulrah',
    name: 'Zulrah',
    subtitle: "Zulrah's Shrine",
    wikiUrl: 'https://oldschool.runescape.wiki/w/Zulrah',
    tags: ['Boss', 'Slayer', 'Available'],
    lobbyNpcId: NPC.serpentine,
    // Her west and east spots are 10 tiles off the centre one, in the swamp round the shrine.
    arenaReach: 14,
    showcase: { seqs: [SEQ.spit, SEQ.tailLeft, SEQ.tailRight], ...STAGE_SEQ },
    options: [
      ...SETUP_OPTIONS,
      { kind: 'choice', id: ROTATION_OPTION, section: 'mechanics', label: 'Rotation', help: 'Which of the four rotations the fight starts in (it picks another at random each time one ends).', choices: [...ROTATION_CHOICES], default: 'Random' },
      { kind: 'toggle', id: SNAKELINGS_OPTION, section: 'mechanics', label: 'Snakelings', help: 'His eggs hatch snakelings that attack you.', default: true },
      { kind: 'toggle', id: CLOUDS_OPTION, section: 'mechanics', label: 'Venom clouds', help: 'His volleys leave clouds that hurt every tick you stand in them.', default: true },    ],
    presets: PRESETS,
    practice: [
      { id: 'start', label: 'Start of the rotation', kind: 'phase' },
      { id: 'jad', label: 'Jad phase', kind: 'phase' },
      { id: 'next', label: 'Next phase', kind: 'action' },
    ],
  },
  regions: () => REGIONS,
  assets: () => ({
    npcs: [NPC.serpentine, NPC.magma, NPC.tanzanite, NPC.snakelingMelee, NPC.snakelingMagic],
    seqs: [...Object.values(SEQ), ...Object.values(BAS)],
    spotAnims: Object.values(PROJ).map((p) => p.spotAnimId),
    sounds: [SOUND.emerge[0], SOUND.rangedLaunch[0], SOUND.magicLaunch[0], SOUND.rangedHit, SOUND.magicHit, SOUND.cloudLaunch[0], SOUND.eggLaunch[0], SOUND.eggLand[0], SOUND.cloudLand[0], SOUND.snakelingSpit[0]],
    regions: [...REGIONS],
    locs: [CLOUD_LOC],
  }),
  create: (ctx) => createFight(ctx),
};
