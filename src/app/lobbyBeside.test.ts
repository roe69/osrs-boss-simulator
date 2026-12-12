import { describe, expect, it } from 'vitest';
import type { NpcSpawn } from '../shared';
import { olmEncounter } from '../content/olm';
import { lobbyBesideLocs, lobbyBesideOffsets, lobbyLoc } from './lobby';

const spawn = { tile: { x: 6400, y: 6400, plane: 0 }, size: 5, orientation: 0 } as unknown as NpcSpawn;
const defs: Record<number, { sizeX: number; sizeY: number }> = { 29881: { sizeX: 5, sizeY: 8 }, 29884: { sizeX: 5, sizeY: 8 }, 29887: { sizeX: 5, sizeY: 8 } };
const def = (id: number) => defs[id];

describe('locs beside the lobby loc (the Olm claws)', () => {
  it('stands each claw a head width to its side, turning about the head centre', () => {
    const info = olmEncounter.info;
    const head = lobbyLoc(spawn, info.lobbyLocId!, defs[29881]!);
    const claws = lobbyBesideLocs({ ...spawn, orientation: 512 }, info, def);
    expect(claws.map((c) => c.id)).toEqual([29884, 29887]);
    expect(claws.map((c) => c.tile.x - head.tile.x)).toEqual([5, -5]);
    expect(claws.every((c) => c.tile.y === head.tile.y && c.orientation === 512)).toBe(true);
    expect(claws[0]!.pivot).toEqual({ x: head.tile.x + 2.5, y: head.tile.y + 4 });
  });

  it('measures the claws at 5 tiles either side of the head axis', () => {
    expect(lobbyBesideOffsets(spawn, olmEncounter.info, def).map((o) => o.x)).toEqual([640, -640]);
  });

  it('leaves a claw with no def out and other bosses alone', () => {
    expect(lobbyBesideLocs(spawn, olmEncounter.info, (id) => (id === 29884 ? defs[id] : id === 29881 ? defs[id] : undefined)).map((c) => c.id)).toEqual([29884]);
    expect(lobbyBesideLocs(spawn, { ...olmEncounter.info, lobbyLocId: undefined }, def)).toEqual([]);
  });
});
