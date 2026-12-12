import { describe, expect, it } from 'vitest';
import type { ActorKey, ActorView } from '../shared';
import { examineText, sceneNames, sharePoint, stageEntries, stageHits, type StageDefs } from './embedMenu';

const actor = (key: ActorKey, kind: 'npc' | 'player', extra: Partial<ActorView> = {}): ActorView =>
  ({ key, kind, name: '', combatLevel: 0, dead: false, ...extra }) as ActorView;

const defs: StageDefs = {
  npc: (id) => ({ 3127: { name: 'TzTok-Jad', combatLevel: 702 }, 5: { name: 'null', combatLevel: 0 }, 7: { name: 'Pet thing', combatLevel: 0 } })[id],
  obj: (id) => ({ 20997: { name: 'Twisted bow' } })[id],
  loc: (id) => ({ 9: { name: 'Gravestone' }, 10: { name: 'null' } })[id],
};

describe('stage menu', () => {
  const snap = {
    actors: [
      actor('n0', 'npc', { npcId: 3127 }),
      actor('n1', 'npc', { npcId: 5 }),
      actor('p100000', 'player'),
      actor('p100001', 'player'),
      actor('n2', 'npc', { npcId: 3127, dead: true }),
    ],
  };

  it('names what is under the pointer, front to back, and drops unnamed and repeated things', () => {
    const names = new Map<ActorKey, string>([['p100000', 'Roe']]);
    const hits = stageHits({ actors: ['p100000', 'n0', 'n1', 'n2', 'p100001', 'p9'], props: ['o20997', 'o20997', 'l9', 'l10', 'o1/7', 'o2'] }, snap, defs, names);
    expect(hits).toEqual([
      { kind: 'player', name: 'Roe' },
      { kind: 'npc', name: 'TzTok-Jad', level: 702 },
      { kind: 'player', name: 'Player' },
      { kind: 'item', name: 'Twisted bow' },
      { kind: 'loc', name: 'Gravestone' },
      { kind: 'item', name: 'Pet thing' },
    ]);
  });

  it('builds player names, then Examine on npcs, items and locs, then Cancel, with no Walk here', () => {
    const shown: string[] = [];
    const rows = stageEntries([
      { kind: 'loc', name: 'Gravestone' },
      { kind: 'npc', name: 'TzTok-Jad', level: 702 },
      { kind: 'player', name: 'Roe' },
      { kind: 'item', name: 'Twisted bow' },
    ], (t) => shown.push(t));
    expect(rows.map((r) => [r.option, r.target, r.targetColor, r.level])).toEqual([
      ['Roe', '', 'player', undefined],
      ['Examine', 'TzTok-Jad', 'npc', 702],
      ['Examine', 'Twisted bow', 'item', undefined],
      ['Examine', 'Gravestone', 'loc', undefined],
      ['Cancel', '', 'none', undefined],
    ]);
    rows.forEach((r) => r.select(0));
    expect(shown).toEqual(['TzTok-Jad (level-702).', 'Twisted bow.', 'Gravestone.']);
  });

  it('is only Cancel over empty floor', () => {
    const rows = stageEntries(stageHits({ actors: [], props: [] }, snap, defs, new Map()), () => {});
    expect(rows.map((r) => r.option)).toEqual(['Cancel']);
  });

  it('reads examine text, share points and scene names', () => {
    expect(examineText({ kind: 'item', name: 'Coins' })).toBe('Coins.');
    expect(sharePoint(0.5, 0.25, 800, 400)).toEqual({ x: 400, y: 100 });
    expect(sharePoint(1.5, 0, 800, 400)).toBeNull();
    expect(sharePoint('1', 0, 800, 400)).toBeNull();
    const keys = new Map<string, ActorKey>([['p0', 'p100000'], ['p1', 'p100001'], ['p2', 'p100002']]);
    const got = sceneNames([{ id: 'p0', name: ' Roe ' }, { id: 'p1', name: 'x'.repeat(40) }, { id: 'p2' }, { id: 'nope', name: 'A' }], keys);
    expect([...got]).toEqual([['p100000', 'Roe']]);
  });
});
