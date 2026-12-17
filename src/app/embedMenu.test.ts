import { describe, expect, it } from 'vitest';
import type { ActorKey, ActorView, MenuEntry } from '../shared';
import { examineText, sceneNames, sharePoint, stageEntries, stageHits, type StageActions, type StageDefs, type StageHit } from './embedMenu';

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
      { kind: 'player', name: 'Roe', key: 'p100000' },
      { kind: 'npc', name: 'TzTok-Jad', key: 'n0', level: 702 },
      { kind: 'player', name: 'Player', key: 'p100001' },
      { kind: 'item', name: 'Twisted bow' },
      { kind: 'loc', name: 'Gravestone' },
      { kind: 'item', name: 'Pet thing' },
    ]);
  });

  const hits: StageHit[] = [
    { kind: 'loc', name: 'Gravestone' },
    { kind: 'npc', name: 'Jal-MejJak', key: 'n100003', level: 250 },
    { kind: 'npc', name: 'TzTok-Jad', key: 'n0', level: 702 },
    { kind: 'player', name: 'Roe', key: 'p100000' },
    { kind: 'item', name: 'Twisted bow' },
  ];
  const rowsOf = (rows: MenuEntry[]) => rows.map((r) => [r.option, r.target, r.targetColor, r.level]);

  it('with no single player: Examine on npcs, players, items and locs, then Cancel', () => {
    const shown: string[] = [];
    const rows = stageEntries(hits, (t) => shown.push(t), null);
    expect(rowsOf(rows)).toEqual([
      ['Examine', 'Jal-MejJak', 'npc', 250],
      ['Examine', 'TzTok-Jad', 'npc', 702],
      ['Examine', 'Roe', 'player', undefined],
      ['Examine', 'Twisted bow', 'item', undefined],
      ['Examine', 'Gravestone', 'loc', undefined],
      ['Cancel', '', 'none', undefined],
    ]);
    rows.forEach((r) => r.select(0));
    expect(shown).toEqual(['Jal-MejJak (level-250).', 'TzTok-Jad (level-702).', 'Roe.', 'Twisted bow.', 'Gravestone.']);
  });

  it('with a player: Attack on what he fights, then Walk here, then the Examine rows, and each runs its action', () => {
    const done: string[] = [];
    const act: StageActions = { attackable: (k) => k === 'n0', walk: () => done.push('walk'), attack: (k) => done.push(`attack ${k}`) };
    const rows = stageEntries(hits, (t) => done.push(t), act);
    expect(rowsOf(rows)).toEqual([
      ['Attack', 'TzTok-Jad', 'npc', 702],
      ['Walk here', '', 'none', undefined],
      ['Examine', 'Jal-MejJak', 'npc', 250],
      ['Examine', 'TzTok-Jad', 'npc', 702],
      ['Examine', 'Roe', 'player', undefined],
      ['Examine', 'Twisted bow', 'item', undefined],
      ['Examine', 'Gravestone', 'loc', undefined],
      ['Cancel', '', 'none', undefined],
    ]);
    rows[0]!.select(0);
    rows[1]!.select(0);
    rows[7]!.select(0);
    expect(done).toEqual(['attack n0', 'walk']);
  });

  it('over empty floor: Walk here on top with a player, else only Cancel', () => {
    const empty = stageHits({ actors: [], props: [] }, snap, defs, new Map());
    expect(stageEntries(empty, () => {}).map((r) => r.option)).toEqual(['Cancel']);
    const act: StageActions = { attackable: () => true, walk: () => {}, attack: () => {} };
    expect(stageEntries(empty, () => {}, act).map((r) => r.option)).toEqual(['Walk here', 'Cancel']);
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
