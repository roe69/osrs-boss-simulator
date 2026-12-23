// The God Wars Dungeon rooms' doors and altars, and the Red-X stall (godwars.ts, docs/bosses/graardor.md 3).

import { describe, expect, it } from 'vitest';
import { Collision, type Encounter, type EncounterContext, type InputPacket, type Loadout, type NpcState, type Tile } from '../shared';
import { createCollisionMap, createEngine, createItemTables } from '../engine';
import { NO_ASSETS } from '../engine/state';
import { loadout } from '../engine/enginetest';
import { BIG_DOOR } from './godwars';
import { graardorEncounter } from './graardor';
import * as graardor from './graardor/data';
import { kreeArraEncounter } from './kree-arra';
import * as kree from './kree-arra/data';
import { krilEncounter } from './kril';
import * as kril from './kril/data';
import { nexEncounter } from './nex';
import * as nex from './nex/data';
import { zilyanaEncounter } from './zilyana';
import * as zilyana from './zilyana/data';

interface Room { readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number }

function start(enc: Encounter, room: Room, plane: number, seed = 1, lo: Loadout = loadout()) {
  let ctx!: EncounterContext;
  const col = createCollisionMap(room.x0 - 16, room.y0 - 16, room.x1 - room.x0 + 33, room.y1 - room.y0 + 33);
  for (let x = room.x0 - 16; x <= room.x1 + 16; x++) {
    for (let y = room.y0 - 16; y <= room.y1 + 16; y++) {
      if (x < room.x0 || x > room.x1 || y < room.y0 || y > room.y1) col.add(x, y, plane, Collision.Object);
    }
  }
  const engine = createEngine();
  engine.start({
    encounter: { ...enc, create: (c) => ((ctx = c), enc.create(c)) }, options: { invincible: true, bodyguards: false }, loadout: lo,
    collision: col, items: createItemTables(), assets: NO_ASSETS, seed,
  });
  return { engine, ctx: () => ctx, boss: () => engine.world.npcs.find((n) => n.spawn.boss)! };
}

const ROOMS = [
  ['graardor', graardorEncounter, graardor], ['kril', krilEncounter, kril], ['zilyana', zilyanaEncounter, zilyana], ['kree-arra', kreeArraEncounter, kree],
] as const;
const base = { t: 0, frameId: 0 } as const;
const under = (n: NpcState, p: Tile): boolean =>
  p.x >= n.tile.x && p.x < n.tile.x + n.spawn.size && p.y >= n.tile.y && p.y < n.tile.y + n.spawn.size;

describe('God Wars rooms: door and altar', () => {
  it.each(ROOMS)('%s: both are drawn and clickable, and a click walks the player beside the door', (_, enc, d) => {
    const r = start(enc, d.ROOM, d.PLANE);
    r.engine.runTick([]);
    const snap = r.engine.snapshot();
    const ids = d.ROOM_LOCS.map((l) => l.id);
    expect(ids[0]).toBe(BIG_DOOR);
    expect(snap.locs!.map((l) => l.id)).toEqual(ids);
    expect(snap.opLocs!.map((l) => l.id)).toEqual(ids);
    for (const id of ids) expect(enc.assets({}).locs).toContain(id);
    const door = d.ROOM_LOCS[0]!;
    // From away from the door: the click is taken and the walk ends on the tile inside it.
    r.ctx().placePlayer({ x: door.tile.x < d.ROOM.x0 ? d.ROOM.x0 + 4 : door.tile.x > d.ROOM.x1 ? d.ROOM.x1 - 4 : door.tile.x - 3, y: Math.min(d.ROOM.y1, Math.max(d.ROOM.y0, door.tile.y)), plane: d.PLANE });
    r.engine.runTick([{ ...base, kind: 'oploc', id: BIG_DOOR, x: door.tile.x, y: door.tile.y, op: 1 }]);
    for (let i = 0; i < 4; i++) r.engine.runTick([]);
    const p = r.engine.world.player.tile;
    expect(Math.abs(p.x - door.tile.x) + Math.abs(p.y - door.tile.y)).toBe(1);
  });

  it('nex: the entrance barrier is drawn and clickable', () => {
    const r = start(nexEncounter, { x0: 2910, x1: 2941, y0: 5190, y1: 5216 }, nex.PLANE);
    r.engine.runTick([]);
    const snap = r.engine.snapshot();
    expect(snap.locs!.map((l) => l.id)).toEqual([nex.BARRIER.id]);
    expect(snap.opLocs!.map((l) => l.id)).toEqual([nex.BARRIER.id]);
  });
});

describe('Red-X: a player under Graardor or K\'ril', () => {
  const STALL = [['graardor', graardorEncounter, graardor], ['kril', krilEncounter, kril]] as const;

  it.each(STALL)('%s holds still after an object click and steps off after a walk click', (_, enc, d) => {
    const r = start(enc, d.ROOM, d.PLANE);
    const boss = r.boss();
    const at = boss.tile;
    const inside = { x: at.x + 1, y: at.y + 1, plane: d.PLANE };
    const door = d.ROOM_LOCS[0]!;
    // Rooted, so the click is all that counts, not the walk it starts. Npcs act before the tick's clicks.
    r.ctx().holdPlayer(r.engine.world.tick + 50, false);
    r.engine.runTick([{ ...base, kind: 'oploc', id: BIG_DOOR, x: door.tile.x, y: door.tile.y, op: 1 }]);
    r.ctx().moveNpc(boss, at, 'teleport');
    r.ctx().placePlayer(inside);
    for (let i = 0; i < 12; i++) r.engine.runTick([]);
    expect(boss.tile).toEqual(at);
    const walk: InputPacket = { ...base, kind: 'walk', x: inside.x, y: inside.y, ctrl: false };
    r.engine.runTick([walk]);
    for (let i = 0; i < 100 && under(boss, r.engine.world.player.tile); i++) {
      const before = boss.tile;
      r.engine.runTick([]);
      // One straight tile at a time.
      expect(Math.abs(boss.tile.x - before.x) + Math.abs(boss.tile.y - before.y)).toBeLessThanOrEqual(1);
    }
    expect(under(boss, r.engine.world.player.tile)).toBe(false);
  });

  /** The altar-door cycle on the middle row's markers [W Module:Tile_markers/General_Graardor_altar-door.json]; clicks after a shot are the altar / door or plain walks. */
  function altarDoor(redX: boolean, seed: number) {
    const r = start(graardorEncounter, graardor.ROOM, graardor.PLANE, seed, graardorEncounter.info.presets[0]!);
    const boss = r.boss();
    const [door, altar] = graardor.ROOM_LOCS;
    const x = 2870;
    const stops = [5354, 5360, 5366, 5369, 5363, 5357];
    r.ctx().placePlayer({ x, y: stops[0]!, plane: graardor.PLANE });
    let k = 0;
    let phase: 'shoot' | 'leave' | 'go' = 'shoot';
    let attacks = 0;
    for (let i = 0; i < 200 && !boss.dead; i++) {
      const p = r.engine.world.player;
      const packets: InputPacket[] = [];
      const walk = (): InputPacket => ({ ...base, kind: 'walk', x, y: stops[k % 6]!, ctrl: false });
      const click = redX ? (k % 6 === 0 ? altar : k % 6 === 3 ? door : undefined) : undefined;
      if (phase === 'go' && p.tile.y === stops[k % 6]) phase = 'shoot';
      if (phase === 'shoot' && (p as unknown as { attackTimer: number }).attackTimer <= 0) {
        packets.push({ ...base, kind: 'opnpc', index: boss.index, op: 2 });
        phase = 'leave';
      } else if (phase === 'leave') {
        k++;
        packets.push(click ? { ...base, kind: 'oploc', id: click.id, x: click.tile.x, y: click.tile.y, op: 1 } : walk());
        phase = 'go';
      }
      (p.skills.hitpoints as { current: number }).current = 99;
      attacks += r.engine.runTick(packets).events.filter((e) => e.kind === 'hit' && e.target.kind === 'player').length;
    }
    return { dead: boss.dead, attacks };
  }

  it('the altar-door cycle kills Graardor without one attack from him [W Strategies]; the same walk without the clicks does not', () => {
    for (const seed of [1, 2, 3]) expect(altarDoor(true, seed)).toEqual({ dead: true, attacks: 0 });
    expect(altarDoor(false, 1).attacks).toBeGreaterThan(0);
  });
});
