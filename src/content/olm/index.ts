// The Great Olm, Chambers of Xeric's final boss (docs/bosses/olm.md). The content module's export: olmEncounter.

import { INVENTORY_SIZE, SETUP_OPTIONS, type Encounter, type EquipSlot, type ItemStack, type Loadout, type Prayer } from '../../shared';
import { STAGE_SEQ, CHEST, CLAW_SEQ, ELECTROCUTED_SEQ, FIRE_SEQ, HEAD_SEQ, LOBBY, LOC, NPC, REGION, SOUND, SPOT } from './data';
import { createFight } from './fight';
import { DRAGON_WARHAMMER, TRIO_ASSETS, TRIO_ROLES, roleFor } from './trio';

const one = (id: number): ItemStack => ({ id, qty: 1 });
const ALL_99 = { attack: 99, strength: 99, defence: 99, ranged: 99, magic: 99, prayer: 99, hitpoints: 99, agility: 99 };

// Ids: brew 6685, super restore 3024, divine super combat 23685, divine ranging 23733, anglerfish 13441.
// Solo Olm takes all three styles: ranged on the head, magic on the right (mage) claw, melee on the left claw,
// each hand taking 66% less from the other styles (wiki). Each setup wears one style and carries the other two.
const SUPPLIES = [23685, 23733, ...Array(8).fill(6685), ...Array(6).fill(3024), 13441, 13441];
const DRAGON_ARROWS = { id: 11212, qty: 500 };
const RANGED = { head: one(27235), cape: one(28951), amulet: one(19547), weapon: one(20997), body: one(27238), legs: one(27241), hands: one(26235), feet: one(13237), ring: one(28310), ammo: DRAGON_ARROWS };
const MAGIC = { head: one(21018), cape: one(21791), amulet: one(12002), weapon: one(22323), body: one(21021), shield: one(27251), legs: one(21024), hands: one(19544), feet: one(13235), ring: one(28313), ammo: DRAGON_ARROWS };
const MELEE = { head: one(26382), cape: one(21295), amulet: one(19553), weapon: one(22325), body: one(26384), legs: one(26386), hands: one(22981), feet: one(13239), ring: one(28307), ammo: DRAGON_ARROWS };

function setup(name: string, equipment: { [K in EquipSlot]?: ItemStack }, switches: number[], quickPrayers: Prayer[], styleIndex: number): Loadout {
  const inv = [...switches, ...SUPPLIES].slice(0, INVENTORY_SIZE).map(one);
  while (inv.length < INVENTORY_SIZE) inv.push(one(6685));
  return { name, equipment, inventory: inv, stats: ALL_99, unlocks: { deadeyeMysticVigour: false }, quickPrayers, styleIndex };
}

const PRESETS: readonly Loadout[] = [
  setup('Twisted bow (ranged)', RANGED, [22323, 21018, 21021, 21024, 12002, 19544, 22325, 22981, 19553, 21295], ['rigour'], 1),
  setup('Sanguinesti staff (magic)', MAGIC, [20997, 27235, 27238, 27241, 19547, 26235, 22325, 22981, 19553, 21295], ['augury'], 0),
  setup('Scythe of Vitur (melee)', MELEE, [20997, 27235, 27238, 27241, 19547, 26235, 22323, 21018, 21021, 12002], ['piety'], 1),
];
const [trioRanged, trioMagic, trioMelee] = PRESETS.map((preset) => {
  const brew = preset.inventory.findIndex((item) => item?.id === 6685);
  return { ...preset, inventory: preset.inventory.map((item, index) => index === brew ? one(DRAGON_WARHAMMER) : item) };
});
const ROLE_HELP = {
  'Head Runner': 'Turn Olm between the hands while your teammates attack.',
  Mage: 'Attack the mage hand. Cross after the second auto if Mage is the skipping role.',
  Melee: 'Cast from the melee side in phases 1 and 2. Cross after the second auto if Melee is the skipping role.',
};

const mech = (id: string, label: string, help?: string) => ({ kind: 'toggle', id, section: 'mechanics', label, ...(help ? { help } : {}), default: true }) as const;

const seqsOf = (o: object): number[] => Object.values(o).flatMap((v) => (typeof v === 'number' ? [v] : seqsOf(v as object)));

export const olmEncounter: Encounter = {
  info: {
    id: 'olm',
    name: 'Great Olm',
    subtitle: 'Chambers of Xeric',
    wikiUrl: 'https://oldschool.runescape.wiki/w/Great_Olm',
    tags: ['Boss', 'Raid'],
    lobbyNpcId: LOBBY.npc,
    lobbyLocId: LOBBY.loc,
    lobbyLocsBeside: LOBBY.claws,
    lobbyShotFrom: LOBBY.shotFrom,
    showcase: { seqs: [HEAD_SEQ.normal.attack.F, HEAD_SEQ.enraged.attack.F], pitch: 1300, ...STAGE_SEQ },
    options: [
      ...SETUP_OPTIONS,
      { kind: 'choice', id: 'trioSet', section: 'preparation', label: 'Skipping role', help: 'Choose who crosses to skip claw specials in all three hand phases. The AI takes that job when you play another role.', choices: ['Mage', 'Melee'], default: 'Mage' },
      { kind: 'toggle', id: 'skipOverlay', section: 'preparation', label: 'Skip practice overlay', help: 'Show the next Olm action and mark where and when to move to skip claw specials.', default: false },
      { kind: 'choice', id: 'firstSide', section: 'preparation', label: 'First rise', help: 'The wall Olm rises from first (west in 6 of 7 recordings); it swaps every rise.', choices: ['West', 'East', 'Random'], default: 'West' },
      { kind: 'choice', id: 'firstPower', section: 'preparation', label: 'First power', help: 'The power of the first phase; each later phase takes another.', choices: ['Random', 'Acid', 'Flame', 'Crystal'], default: 'Random' },
      mech('olmAutos', 'Olm attacks', 'Magic and ranged autos from the head.'),
      mech('spheres', 'Spheres', 'Sap your prayer; only the matching protection prayer stops them.'),
      mech('phaseSpecials', 'Phase specials', 'Acid, flame and crystal attacks in place of an auto.'),
      mech('clawSpecials', 'Claw specials', 'Crystal burst, lightning, swap and heal on every fourth slot.'),
      mech('clench', 'Left claw clench', 'A heavy hit on the left claw (1/20 of its hp) makes it clench for 44 ticks.'),
      mech('crystalRain', 'Falling crystals', 'Between phases and in the final stand.'),
    ],
    presets: PRESETS,
    variants: {
      optionId: 'role', title: 'Choose Solo or a Trio role',
      list: [
        { key: 'S', value: 'Solo', label: 'Solo', subtitle: 'Chambers of Xeric - Solo', presets: PRESETS, hide: ['trioSet', 'skipOverlay'] },
        ...TRIO_ROLES.map((role, i) => ({
          key: String(i + 1), value: role, label: role, subtitle: `Normal Trio - ${role}`,
          help: ROLE_HELP[role],
          presets: role === 'Melee' ? [trioMagic!, trioMelee!, trioRanged!] : [trioMagic!, trioRanged!, trioMelee!],
        })),
      ],
    },
    practice: [
      { id: 'rise1', label: 'Phase 1', kind: 'phase' },
      { id: 'rise2', label: 'Phase 2', kind: 'phase' },
      { id: 'last', label: 'Last phase', kind: 'phase' },
      { id: 'final', label: 'Final stand', kind: 'phase' },
      { id: 'killLeft', label: 'Kill the left claw', kind: 'action' },
      { id: 'killRight', label: 'Kill the right claw', kind: 'action' },
      { id: 'sphere', label: 'Next attack: sphere', kind: 'action' },
      { id: 'phaseSpecial', label: 'Next attack: phase special', kind: 'action' },
    ],
  },
  regions: () => [REGION],
  assets: (options) => ({
    ...(roleFor(options) ? { kits: TRIO_ASSETS.kits, objs: TRIO_ASSETS.objs } : {}),
    npcs: Object.values(NPC),
    seqs: [...seqsOf(HEAD_SEQ), ...seqsOf(CLAW_SEQ), ELECTROCUTED_SEQ, FIRE_SEQ, ...(roleFor(options) ? TRIO_ASSETS.seqs : [])],
    spotAnims: [...Object.values(SPOT), ...(roleFor(options) ? TRIO_ASSETS.spotAnims : [])],
    sounds: Object.values(SOUND),
    regions: [REGION],
    locs: [...seqsOf(LOC), CHEST.id],
  }),
  create: (ctx) => createFight(ctx),
};
