// The Hueycoatl, the serpent boss of the Darkfrost in Varlamore (docs/bosses/hueycoatl.md). The content module's
// export: hueycoatlEncounter, a solo fight.

import { INVENTORY_SIZE, SETUP_OPTIONS, type Encounter, type EquipSlot, type ItemStack, type Loadout, type Prayer } from '../../shared';
import { AREA_SOUND, HURT_SOUND, LOC, NPC, RAIN_SOUND, REGION, SEQ, SOUND, SPOT, WAVE_SPOT, IMPACT_OFFSET } from './data';
import { createFight } from './fight';

const one = (id: number): ItemStack => ({ id, qty: 1 });
const ALL_99 = { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, prayer: 99, hitpoints: 99, agility: 99 };

// Item ids (OpenRS2 cache names checked, all in the engine's item table): divine super combat 23685, prayer potion
// 2434, super restore 3024, anglerfish 13441. W The Hueycoatl/Strategies "Equipment" and "Inventory": melee with
// the strongest crush or dragonbane weapon, prayer potions and food; its auto-attacks barely hurt.
const ANGLER = 13441;
const PRAYER_POT = 2434;
const RESTORE = 3024;

function setup(name: string, equipment: { [K in EquipSlot]?: ItemStack }, quickPrayers: Prayer[]): Loadout {
  const inv = [23685, ...Array(6).fill(PRAYER_POT), ...Array(2).fill(RESTORE), ...Array(19).fill(ANGLER)];
  return {
    name, equipment, inventory: [...inv.map(one), ...Array(INVENTORY_SIZE).fill(null)].slice(0, INVENTORY_SIZE),
    stats: ALL_99, unlocks: { deadeyeMysticVigour: false }, quickPrayers,
  };
}

const PRESETS: readonly Loadout[] = [
  setup('Scythe of vitur (Torva)', {
    head: one(26382), cape: one(21295), amulet: one(19553), weapon: one(22325), body: one(26384),
    legs: one(26386), hands: one(22981), feet: one(13239), ring: one(28307),
  }, ['piety']),
  setup("Inquisitor's mace (Inquisitor's)", {
    head: one(24419), cape: one(21295), amulet: one(19553), weapon: one(24417), body: one(24420), shield: one(22322),
    legs: one(24421), hands: one(22981), feet: one(13239), ring: one(28307),
  }, ['piety']),
  setup('Abyssal bludgeon (Bandos)', {
    head: one(26382), cape: one(21295), amulet: one(19553), weapon: one(13263), body: one(11832),
    legs: one(11834), hands: one(22981), feet: one(13239), ring: one(28307),
  }, ['piety']),
];

/** Every map anim the shockwave can use: the eight directions and their impacts. */
const WAVES = Object.values(WAVE_SPOT).flatMap((id) => [id, id + IMPACT_OFFSET]);

export const hueycoatlEncounter: Encounter = {
  info: {
    id: 'hueycoatl',
    name: 'The Hueycoatl',
    subtitle: 'The Darkfrost - Varlamore',
    wikiUrl: 'https://oldschool.runescape.wiki/w/The_Hueycoatl',
    tags: ['Boss', 'Varlamore', 'Available'],
    lobbyNpcId: NPC.head,
    // The head faces south (S t1 add) and never turns (turn speed 0, C); players fight it from the summit south of it.
    arenaView: 0,
    showcase: { seqs: [SEQ.attackRanged, SEQ.attackMagic, SEQ.attackMelee, SEQ.screech] },
    options: [...SETUP_OPTIONS],
    presets: PRESETS,
    practice: [
      { id: 'body', label: 'Body segments', kind: 'phase' },
      { id: 'summit', label: 'The head', kind: 'phase' },
      { id: 'shielded', label: 'Shielded: break the tail', kind: 'phase' },
      { id: 'final', label: 'Final stand', kind: 'phase' },
      { id: 'lightning', label: 'Glowing symbols now', kind: 'action' },
      { id: 'rain', label: 'Rain fire now', kind: 'action' },
      { id: 'slam', label: 'Tail slam now', kind: 'action' },
    ],
  },
  regions: () => [REGION],
  assets: () => ({
    npcs: Object.values(NPC),
    seqs: Object.values(SEQ),
    spotAnims: [...Object.values(SPOT), ...WAVES],
    sounds: [
      ...Object.values(SOUND), ...Object.values(RAIN_SOUND.launch), ...Object.values(RAIN_SOUND.land), HURT_SOUND.part, HURT_SOUND.head,
      ...AREA_SOUND.lightningCast.map(([id]) => id), AREA_SOUND.lightningStrike, AREA_SOUND.slam, AREA_SOUND.rumble,
    ],
    regions: [REGION],
    locs: Object.values(LOC),
  }),
  create: (ctx) => createFight(ctx),
};
