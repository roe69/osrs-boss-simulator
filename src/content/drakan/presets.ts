// Loadouts. The quest's guide asks for the best melee setup with the hallowed flail (W The Blood Moon Rises); the first is
// what A's player wore (A t0 worn inventory). The Vampyrium supplies have no item rows: brews, restores and a super combat
// stand in for the rancid slimy, foul chunky and rank frothy potions (W: "equivalent to").

import { INVENTORY_SIZE, type EquipSlot, type ItemStack, type Loadout } from '../../shared';

const one = (id: number): ItemStack => ({ id, qty: 1 });
const ALL_99 = { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, prayer: 99, hitpoints: 99, agility: 99 };

const HALLOWED_FLAIL = 33718;
const BREW = 6685;
const RESTORE = 3024;
const SUPER_COMBAT = 12695;

function setup(name: string, equipment: { [K in EquipSlot]?: ItemStack }): Loadout {
  const inv = [SUPER_COMBAT, SUPER_COMBAT, RESTORE, RESTORE, RESTORE, RESTORE, ...Array.from({ length: 22 }, () => BREW)];
  return {
    name, equipment, inventory: [...inv.map(one), ...Array(INVENTORY_SIZE).fill(null)].slice(0, INVENTORY_SIZE), stats: ALL_99,
    unlocks: { deadeyeMysticVigour: false }, quickPrayers: ['protect_from_melee', 'piety'],
  };
}

export const PRESETS: readonly Loadout[] = [
  setup('Hallowed flail (Bandos)', {
    head: one(19641), cape: one(13342), amulet: one(24780), weapon: one(HALLOWED_FLAIL), body: one(11832), shield: one(22322),
    legs: one(11834), hands: one(22981), feet: one(13239), ring: one(20657),
  }),
  setup('Hallowed flail (Torva)', {
    head: one(26382), cape: one(21295), amulet: one(29801), weapon: one(HALLOWED_FLAIL), body: one(26384), shield: one(22322),
    legs: one(26386), hands: one(22981), feet: one(13239), ring: one(28307),
  }),
];
