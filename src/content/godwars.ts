// What the God Wars Dungeon boss rooms share: the entrance door, the god's altar and the Red-X rule
// (docs/bosses/graardor.md 1 and 3).

import type { EncounterContext, InputPacket, NpcState, Tile } from '../shared';

/**
 * The entrance "Big door" [CACHE]. The map places a multiloc (26502 Armadyl, 26503 Bandos, 26504 Saradomin, 26505
 * Zamorak; varbit 11708) with no model of its own; this is the form it shows at 0: ops Open and Peek.
 */
export const BIG_DOOR = 40419;

export interface RoomLoc { readonly id: number; readonly tile: Tile; readonly rotation: number }

/** Doors and altars are centrepieces. */
const SHAPE = 10;

/** Put the room's door and altar in as runtime locs, so they are drawn, picked by their model and clickable. */
export function addRoomLocs(ctx: EncounterContext, locs: readonly RoomLoc[]): void {
  for (const l of locs) {
    ctx.addLoc({ ...l, shape: SHAPE });
    ctx.setLocClickable(l, true);
  }
}

/**
 * Whether the player's last click was a Red-X one (an object, npc or item, not the ground) after this packet. [W Red-X]:
 * a monster with a player under it does not path to them while their last interaction was one.
 */
export function redXAfter(packet: InputPacket, before: boolean): boolean {
  switch (packet.kind) {
    case 'walk':
      return false;
    case 'oploc':
    case 'opnpc':
    case 'cast':
    case 'useonnpc':
      return true;
    default:
      return before;
  }
}

const STRAIGHT = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;

/** The player is under the npc: it walks one tile in a random straight direction (UNVERIFIED), or stays if that way is shut. */
export function stepOffPlayer(n: NpcState, c: EncounterContext): void {
  const [dx, dy] = STRAIGHT[c.world.rng.int(STRAIGHT.length - 1)]!;
  if (!c.world.collision.canStep({ ...n.tile, size: n.spawn.size }, dx, dy)) return;
  c.moveNpc(n, { ...n.tile, x: n.tile.x + dx, y: n.tile.y + dy }, 'walk');
}
