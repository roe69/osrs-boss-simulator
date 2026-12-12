// Stage embed `npc:<id>` slots (docs/embed.md): the seqs such a boss plays - its attacks (a scene's step seq
// 'attack', and the idle showcase) and its death (step seq 'death'). An npc that is an encounter's boss, or another
// form of it on the same skeleton, plays that encounter's showcase seqs; the rest are listed here from the cache's
// seq names. Every seq is checked against the npc's own skeleton by stageNpcSeqs.net.test.ts (a seq of another
// skeleton tears the model apart).

import type { EncounterInfo, ShowcaseInfo } from '../shared';
import { NPC_ARENAS } from './stageNpcArenas';

/** Npc id -> the encounter whose boss it is another form of, where NPC_ARENAS names none. */
export const NPC_SEQS_LIKE: Readonly<Record<number, string>> = {
  11992: 'callisto', // Artio
  11993: 'vetion', // Calvar'ion
  11998: 'venenatis', // Spindel
};

/** Npc id -> its own seqs: an npc with no encounter, an older model of one, or one boss of a shared encounter. */
export const NPC_SEQS_OWN: Readonly<Record<number, ShowcaseInfo>> = {
  // The Dagannoth Kings: each its own attack (the encounter's list is all three).
  2267: { seqs: [2853], despawn: 2856 }, // Rex, melee
  2266: { seqs: [2854], despawn: 2856 }, // Prime, magic
  2265: { seqs: [2855], despawn: 2856 }, // Supreme, ranged
  // The older Callisto and Venenatis models (the encounters draw the reworked ones, on other skeletons).
  6503: { seqs: [4925], despawn: 4929 }, // bear_rework_attack / death
  6504: { seqs: [5319, 5322], despawn: 5321 }, // spider_update_attack_large, casting_large / death_large
  13528: { seqs: [11354, 11355], despawn: 11360 }, // Balance Elemental (fire form): attack, special / death
  8095: { seqs: [7900, 7901, 7912], despawn: 7915 }, // Galvek grounded: slash, breath, stomp / death
  8917: { seqs: [8379, 8376, 8380], despawn: 8384 }, // Fragment of Seren: melee, ranged, power blast / death
};

/** The seqs an npc slot plays, undefined when it has none (a skilling boss, an npc nothing is known about). */
export function npcShowcase(npcId: number, encounters: readonly EncounterInfo[]): ShowcaseInfo | undefined {
  const own = NPC_SEQS_OWN[npcId];
  if (own) return own;
  const id = NPC_SEQS_LIKE[npcId] ?? NPC_ARENAS[npcId]?.enc;
  const s = (id !== undefined ? encounters.find((e) => e.id === id) : encounters.find((e) => e.lobbyNpcId === npcId && e.lobbyLocId === undefined))?.showcase;
  return s && { seqs: s.seqs, ...(s.despawn !== undefined ? { despawn: s.despawn } : {}) };
}
