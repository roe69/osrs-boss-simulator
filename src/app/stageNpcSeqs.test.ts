import { describe, expect, it } from 'vitest';
import type { EncounterInfo } from '../shared';
import { npcShowcase } from './stageNpcSeqs';

const info = (id: string, lobbyNpcId: number, seqs: number[], despawn?: number): EncounterInfo => ({
  id, name: id, subtitle: '', wikiUrl: '', tags: [], lobbyNpcId, options: [], presets: [], practice: [],
  showcase: { seqs, spawn: 1, ...(despawn !== undefined ? { despawn } : {}) },
});
const ENC = [info('brutus', 15626, [13783, 13785], 13788), info('callisto', 6609, [10012]), info('graardor', 2215, [7018], 7020), info('dagannoth-kings', 2267, [2853, 2854, 2855])];

describe('npc slot seqs', () => {
  it('an npc of an encounter plays its attacks and death, not its spawn', () => {
    expect(npcShowcase(15626, ENC)).toEqual({ seqs: [13783, 13785], despawn: 13788 });
    // Demonic Brutus: the same pen and skeleton.
    expect(npcShowcase(15628, ENC)).toEqual({ seqs: [13783, 13785], despawn: 13788 });
  });

  it('another form of a boss plays that boss, an older model its own seqs', () => {
    expect(npcShowcase(11992, ENC)).toEqual({ seqs: [10012] });
    expect(npcShowcase(6503, ENC)).toEqual({ seqs: [4925], despawn: 4929 });
  });

  it('each Dagannoth King has its own attack', () => {
    expect(npcShowcase(2267, ENC)!.seqs).toEqual([2853]);
    expect(npcShowcase(2266, ENC)!.seqs).toEqual([2854]);
  });

  it('an npc that is an encounter lobby npc with no arena entry still finds it; an unknown one has none', () => {
    expect(npcShowcase(2215, ENC)).toEqual({ seqs: [7018], despawn: 7020 });
    expect(npcShowcase(1, ENC)).toBeUndefined();
  });
});
