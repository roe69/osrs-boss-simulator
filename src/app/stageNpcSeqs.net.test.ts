// Network check (SIM_NET=1): every seq an `npc:<id>` stage slot plays (stageNpcSeqs.ts) animates that npc's own
// skeleton - its stand seq's, or the encounter's lobbyStand when the npc has no stand seq of its own.

import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_CACHE_ID, DEFAULT_OPENRS2_BASE, type SeqDef } from '../shared';
import { createAssets } from '../cache';
import { ENCOUNTERS } from '../content';
import { NPC_ARENAS } from './stageNpcArenas';
import { NPC_SEQS_LIKE, NPC_SEQS_OWN, npcShowcase } from './stageNpcSeqs';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const NET = env.SIM_NET === '1';

if (NET) {
  const net = (await import('node:' + 'net')) as { setDefaultAutoSelectFamilyAttemptTimeout(ms: number): void };
  net.setDefaultAutoSelectFamilyAttemptTimeout(5000);
}

describe.skipIf(!NET)('stage npc slot seqs on OpenRS2', () => {
  const assets = createAssets({ cacheId: DEFAULT_CACHE_ID, baseUrl: DEFAULT_OPENRS2_BASE, concurrency: 12, useIndexedDb: false });
  const infos = ENCOUNTERS.map((e) => e.info);
  const ids = [...new Set([...Object.keys(NPC_ARENAS), ...Object.keys(NPC_SEQS_LIKE), ...Object.keys(NPC_SEQS_OWN)].map(Number))].filter((id) => npcShowcase(id, infos));
  const standOf = (id: number): number => {
    const own = assets.npc(id)?.standSeq ?? -1;
    return own >= 0 ? own : infos.find((e) => e.lobbyNpcId === id)?.lobbyStand?.standSeq ?? -1;
  };

  beforeAll(async () => {
    await assets.require({ npcs: ids, regions: [], textures: false });
    await assets.require({ seqs: ids.flatMap((id) => { const s = npcShowcase(id, infos)!; return [standOf(id), ...s.seqs, ...(s.despawn !== undefined ? [s.despawn] : [])]; }).filter((s) => s >= 0) });
  }, 600_000);

  const skeleton = (s: SeqDef | undefined): string => {
    if (!s) return 'missing';
    if (s.animMayaId >= 0) return `skeletal ${assets.skeletalHeader(s.animMayaId)?.skeletonId ?? '?'}`;
    return `framemap ${assets.frame(s.frameIds[0]!)?.framemapId ?? '?'}`;
  };

  it('has slots to check', () => expect(ids.length).toBeGreaterThan(30));

  it.each(ids.map((id) => [id] as const))('npc %i', (id) => {
    const want = skeleton(assets.seq(standOf(id)));
    expect(want).not.toBe('missing');
    const s = npcShowcase(id, infos)!;
    for (const seq of [...s.seqs, ...(s.despawn !== undefined ? [s.despawn] : [])]) expect(skeleton(assets.seq(seq)), `seq ${seq}`).toBe(want);
  });
});
