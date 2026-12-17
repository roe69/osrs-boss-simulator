import { describe, expect, it } from 'vitest';
import { ENCOUNTERS } from '../content';
import { startOptions } from '../shared';
import { arenaOf, sideOf } from './stageArena';

describe('stage boss arenas', () => {
  it('finds where each boss stands in its own fight, round its footprint', () => {
    const none: string[] = [];
    for (const e of ENCOUNTERS) {
      const a = arenaOf(e);
      if (!a) {
        none.push(e.info.id);
        continue;
      }
      const p = a.place;
      // The boss's footprint inside the patch, a ring of arena round it.
      expect(a.tile.x - p.from.x, e.info.id).toBeGreaterThan(0);
      expect(p.from.x + p.w - (a.tile.x + a.size), e.info.id).toBeGreaterThan(0);
      expect(p.w).toBeLessThanOrEqual(48);
      expect(p.planes ?? [], e.info.id).toContain(p.from.plane);
    }
    expect(none).toEqual([]);
  });

  it('takes the side a tile stands on by its larger offset from the footprint centre', () => {
    const b = { x: 10, y: 10, plane: 0 };
    expect(sideOf(b, 3, { x: 11, y: 5, plane: 0 })).toBe(0);
    expect(sideOf(b, 3, { x: 4, y: 12, plane: 0 })).toBe(1);
    expect(sideOf(b, 3, { x: 11, y: 20, plane: 0 })).toBe(2);
    expect(sideOf(b, 3, { x: 20, y: 9, plane: 0 })).toBe(3);
    expect(sideOf(b, 3, { x: 11, y: 11, plane: 0 })).toBe(0);
  });

  it('looks from the players\' side of the room', () => {
    const view = (id: string): number | undefined => arenaOf(ENCOUNTERS.find((e) => e.info.id === id)!)?.view;
    // Zebak in his pool west of the platform, the Olm on the west wall, the Wardens with the players north of them.
    expect(view('zebak')).toBe(3);
    expect(view('olm')).toBe(3);
    expect(view('wardens')).toBe(2);
    expect(view('vorkath')).toBe(0);
    expect(view('graardor')).toBe(1);
    // The Hueycoatl's player starts east of the head at the mountain's foot; the head is fought from the south.
    expect(view('hueycoatl')).toBe(0);
  });

  it('draws every plane the fight draws, not only the boss\'s', () => {
    // Zebak stands in his plane-0 pool; the players' platform is plane 1 (bridge tiles) and must show.
    const a = arenaOf(ENCOUNTERS.find((e) => e.info.id === 'zebak')!)!;
    expect(a.tile.plane).toBe(0);
    expect(a.place.planes).toEqual([0, 1]);
    for (const e of ENCOUNTERS) {
      const p = arenaOf(e)?.place;
      for (const pl of e.planes?.(startOptions(e.info, null)) ?? []) expect(p?.planes, e.info.id).toContain(pl);
    }
  });

  it('puts the Wardens in their P3 / P4 room', () => {
    const a = arenaOf(ENCOUNTERS.find((e) => e.info.id === 'wardens')!)!;
    // Region 15696 (wardens.md), plane 1.
    expect(((a.tile.x >> 6) << 8) | (a.tile.y >> 6)).toBe(15696);
    expect(a.place.from.plane).toBe(1);
  });
});
