// Lowerniel Drakan, the last fight of The Blood Moon Rises (docs/bosses/drakan.md). The content module's export:
// drakanEncounter.

import { SETUP_OPTIONS, type Encounter } from '../../shared';
import { BOLT_PROJ, BOLT_SPAWN, NPC, PLANE, REGION, SEQ, SOUND, SPIN_CALL_FAST, SPIN_CALL_SLOW, SPOT, WAVE_PROJ } from './data';
import { createFight } from './fight';
import { PRESETS } from './presets';

export const drakanEncounter: Encounter = {
  info: {
    id: 'drakan',
    name: 'Lowerniel Drakan',
    subtitle: 'The Blood Moon Rises',
    wikiUrl: 'https://oldschool.runescape.wiki/w/Lowerniel_Drakan',
    tags: ['Boss', 'Available'],
    lobbyNpcId: NPC.drakan,
    showcase: { seqs: [SEQ.jabRight, SEQ.spin, SEQ.swipe, SEQ.stab] },
    options: [...SETUP_OPTIONS],
    presets: PRESETS,
    practice: [
      { id: 'waves', label: 'Blood waves (hp 2100)', kind: 'phase' },
      { id: 'lunges', label: 'Lunges (hp 900)', kind: 'phase' },
    ],
  },
  regions: () => [REGION],
  planes: () => [0, 1, 2, PLANE],
  assets: () => ({
    npcs: Object.values(NPC),
    seqs: Object.values(SEQ),
    spotAnims: [...Object.values(SPOT), ...SPIN_CALL_SLOW, ...SPIN_CALL_FAST, ...BOLT_SPAWN, ...BOLT_PROJ, ...Object.values(WAVE_PROJ)],
    sounds: [...new Set(Object.values(SOUND))],
    regions: [REGION],
  }),
  create: (ctx) => createFight(ctx),
};
