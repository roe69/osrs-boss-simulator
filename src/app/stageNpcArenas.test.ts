import { describe, expect, it } from 'vitest';
import { ENCOUNTERS } from '../content';
import { startOptions } from '../shared';
import { arenaOf } from './stageArena';
import { NPC_ARENAS, npcArenaOf } from './stageNpcArenas';

describe('stage npc arenas', () => {
  it('has one well formed spot per npc id', () => {
    for (const [key, s] of Object.entries(NPC_ARENAS)) {
      expect(String(Number(key)), key).toBe(key);
      expect([0, 1, 2, 3], key).toContain(s.view);
      expect([0, 1, 2, 3], key).toContain(s.tile.plane);
      expect(s.planes.length, key).toBeGreaterThan(0);
      for (const p of s.planes) expect([0, 1, 2, 3], key).toContain(p);
      if (s.regions) expect(s.regions, key).toContain(((s.tile.x >> 6) << 8) | (s.tile.y >> 6));
    }
  });

  it('builds the arena round the footprint like an encounter arena', () => {
    for (const key of Object.keys(NPC_ARENAS)) {
      const a = npcArenaOf(Number(key), 3)!;
      const p = a.place;
      expect(a.tile.x - p.from.x, key).toBeGreaterThan(0);
      expect(p.from.x + p.w - (a.tile.x + a.size), key).toBeGreaterThan(0);
      expect(a.tile.y - p.from.y, key).toBeGreaterThan(0);
      expect(p.from.y + p.h - (a.tile.y + a.size), key).toBeGreaterThan(0);
      expect(p.planes ?? [], key).toContain(p.from.plane);
      for (const pl of NPC_ARENAS[Number(key)]!.planes) expect(p.planes, key).toContain(pl);
    }
    expect(npcArenaOf(1, 1)).toBeNull();
  });

  it('agrees with the encounter it names: same lair, regions and planes, the boss inside its arena', () => {
    for (const [key, s] of Object.entries(NPC_ARENAS)) {
      if (!s.enc) continue;
      const e = ENCOUNTERS.find((x) => x.info.id === s.enc);
      expect(e, key).toBeDefined();
      const a = arenaOf(e!)!;
      const o = startOptions(e!.info, null);
      expect([...(s.regions ?? [])].sort(), key).toEqual([...e!.regions(o)].sort());
      for (const pl of e!.planes?.(o) ?? [0]) expect(s.planes, key).toContain(pl);
      expect(s.tile.plane, key).toBe(a.tile.plane);
      expect(Math.abs(s.tile.x - a.tile.x) < 16 && Math.abs(s.tile.y - a.tile.y) < 16, key).toBe(true);
    }
  });
});
