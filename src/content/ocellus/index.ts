// Ocellus, The Fractured Archive's final boss: Phase 1 and Phase 4 practice (docs/bosses/ocellus.md).
// The content module's export: ocellusEncounter.

import { INVENTORY_SIZE, type Encounter, type EquipSlot, type ItemStack, type Loadout, type Prayer } from '../../shared';
import { STAGE_SEQ, NPC, PLANE, REGION, SEQ, SOUND, SPOT } from './data';
import { createFight } from './fight';
import { OPTION_DEFS, P1_ONLY, P4_ONLY, PHASE_OPTION } from './options';
import { p4RoomLocIds } from './room';

const one = (id: number): ItemStack => ({ id, qty: 1 });
const ammo = (id: number): ItemStack => ({ id, qty: 500 });
const ALL_99 = { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, prayer: 99, hitpoints: 99, agility: 99 };

// Ids: brew 6685, super restore 3024, sanfew 10925, super combat 12695, ranging 2444, divine super combat 23685,
// divine ranging 23733, divine rune pouch 27281; runes blood 565, fire 554, death 560,
// aether 30843, soul 566, water 555, cosmic 564.
const BREW = 6685, RESTORE = 3024;
/**
 * The supplies block every setup ends with: brews and restores, rows 4-7, sanfew and a rune pouch last. `sanfew`
 * false leaves that slot free (nothing here poisons) so wielding a 2h has room for the worn shield.
 */
const SUPPLIES = (pouch: number, sanfew = true): number[] => [
  BREW, RESTORE, BREW, BREW, BREW, RESTORE, BREW, BREW, BREW, RESTORE, BREW, BREW, ...(sanfew ? [10925] : []), pouch,
];

// Spellbooks: Ice ancient sceptre setups are on the Ancient Magicks with Ice Barrage on autocast (offensive), so the
// sceptre casts it once wielded; Book of the Dead setups are on Arceuus (their thralls are not in the sim).
const BARRAGE = { spellbook: 'ancient', autocast: { spell: 4651, defensive: false } } as const;
const ARCEUUS = { spellbook: 'arceuus' } as const;

function setup(name: string, equipment: { [K in EquipSlot]?: ItemStack }, inv: readonly (number | ItemStack)[], runes: readonly number[], quickPrayers: Prayer[], styleIndex: number, magic: Pick<Loadout, 'spellbook' | 'autocast'>): Loadout {
  return {
    name, equipment, inventory: [...inv.map((s) => (typeof s === 'number' ? one(s) : s)), ...Array(INVENTORY_SIZE).fill(null)].slice(0, INVENTORY_SIZE),
    stats: ALL_99, unlocks: { deadeyeMysticVigour: false }, quickPrayers, styleIndex, runePouch: runes.map((id) => ({ id, qty: 16000 })), ...magic,
  };
}

// The five example setups of the wiki's The_Fractured_Archive/Strategies (oldid 15385350), left to right, as
// item ids: worn gear, inventory in slot order, rune pouch. The wiki names none; each is named by its weapons.
// Not modelled: Book of the Dead thralls and Death Charge; Tonalztics of Ralos attacks with unarmed animations;
// weapon specs other than the engine's (docs/engine.md) and the Obligator's passive.
const SETUPS: readonly Loadout[] = [
  setup('Tonalztics + Tbow', {
    head: one(27235), cape: one(28951), amulet: one(33639), ammo: ammo(33595), quiver: ammo(34696), weapon: one(28922),
    body: one(27238), shield: one(25818), legs: one(27241), hands: one(26235), feet: one(31097), ring: one(28307),
  }, [34715, 24419, 24420, 24421, 34681, 29801, 21295, 22981, 23685, 23733, 20997, 33631, 12695, 2444, ...SUPPLIES(27281, false)], [565, 554, 560, 30843], ['rigour'], 1, ARCEUUS),
  setup('Inquisitor + Tbow', {
    head: one(24419), cape: one(28951), amulet: one(33639), ammo: ammo(33595), weapon: one(24417),
    body: one(27238), shield: one(22322), legs: one(27241), hands: one(26235), feet: one(31097), ring: one(25975),
  }, [21003, 22981, 28262, 31106, 20997, 29801, 21295, 26243, 12695, 2444, 12926, 33631, 12695, 2444, ...SUPPLIES(27281)], [565, 566, 560, 555], ['piety'], 1, BARRAGE),
  setup('Oathplate + ACB', {
    head: one(30750), cape: one(28951), amulet: one(19547), ammo: ammo(21944), quiver: ammo(33595), weapon: one(11785),
    body: one(27229), shield: one(21000), legs: one(27232), hands: one(7462), feet: one(29806), ring: one(11773),
  }, [29589, 30753, 21295, 29591, 13576, 30756, 24780, 28262, 12695, 2444, 12926, 26243, 12695, 2444, ...SUPPLIES(27281)], [565, 566, 560, 555], ['rigour'], 1, BARRAGE),
  setup('Eclipse + ACB', {
    head: one(12931), cape: one(22109), amulet: one(19547), ammo: ammo(21944), weapon: one(11785),
    body: one(29004), shield: one(21000), legs: one(29007), hands: one(7462), feet: one(29806), ring: one(25975),
  }, [12926, 13263, 6570, 29591, 28262, 13576, 24780, ammo(11212), 12695, 2444, BREW, RESTORE, 12695, 2444, ...SUPPLIES(27281, false)], [565, 566, 560, 555], ['rigour'], 1, BARRAGE),
  setup('Void + DCB', {
    head: one(11664), cape: one(22109), amulet: one(19547), ammo: ammo(21944), weapon: one(21902),
    body: one(13072), shield: one(21000), legs: one(13073), hands: one(8842), feet: one(29806), ring: one(25975),
  }, [12926, 11889, 6570, 11665, 13576, 12954, 24780, 25818, 12695, 2444, BREW, RESTORE, 12695, 2444, ...SUPPLIES(27281)], [565, 554, 564], ['rigour'], 1, ARCEUUS),
];

const range = (a: number, b: number): number[] => Array.from({ length: b - a + 1 }, (_, i) => a + i);

export const ocellusEncounter: Encounter = {
  info: {
    id: 'ocellus',
    name: 'Ocellus',
    subtitle: 'The Fractured Archive - Phase 1 and Phase 4',
    wikiUrl: 'https://oldschool.runescape.wiki/w/Ocellus',
    tags: ['Boss', 'Available'],
    lobbyNpcId: NPC.p1,
    // His floor is big objects (9 x 12 quadrant slices, 3 x 11 arms) whose SW tiles lie up to 12 tiles off his P1
    // spawn: a patch that leaves out a SW tile leaves out that whole piece of floor.
    arenaReach: 12,
    // The cross's arms (3 x 11, 103 units at their raised edge) are the floor in front of him.
    arenaFloor: [62927, 62928, 62950],
    showcase: { seqs: [SEQ.volley, SEQ.charge, SEQ.explode, SEQ.expend], ...STAGE_SEQ },
    options: OPTION_DEFS,
    presets: SETUPS,
    practice: [
      { id: 'p1TwoThirds', label: 'P1: the 2/3 middle (hp to 2/3)', kind: 'phase' },
      { id: 'p1Quarter', label: 'P1: the 1/4 middle (hp to 1/4)', kind: 'phase' },
      { id: 'p1End', label: 'P1: the end and the transform', kind: 'phase' },
      { id: 'forceMiddle', label: 'P1: next volley is a middle set', kind: 'action' },
      { id: 'spawnRift', label: 'P4: spawn a Void Rift', kind: 'action' },
    ],
    variants: {
      optionId: PHASE_OPTION,
      title: 'Choose a phase',
      list: [
        { value: 'Phase 1', label: 'Phase 1', key: '1', subtitle: 'The Fractured Archive - Phase 1', help: 'Corners, charges, middle sets and the expend.', presets: SETUPS, hide: P4_ONLY },
        { value: 'Phase 4', label: 'Phase 4', key: '4', subtitle: 'The Fractured Archive - Phase 4', help: 'The last quadrant after "End...": wind, explosions, rifts.', presets: SETUPS, hide: P1_ONLY },
      ],
    },
  },
  regions: () => [REGION],
  planes: () => [PLANE],
  assets: () => ({
    npcs: [NPC.p1, NPC.p2, NPC.p3, NPC.rift],
    seqs: Object.values(SEQ),
    // Every spotanim plus the crack lines (4236-4259), explosion floors (4262-4265) and P4 arenas (4349-4372).
    spotAnims: [...new Set([...Object.values(SPOT), ...range(4236, 4259), ...range(4262, 4265), ...range(4349, 4372)])],
    sounds: Object.values(SOUND),
    regions: [REGION],
    // The P4 room's collapsed cross, destroyed quadrants and barriers (room.ts).
    locs: p4RoomLocIds(),
  }),
  create: (ctx) => createFight(ctx),
};
