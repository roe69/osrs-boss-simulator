// Network check (SIM_NET=1): every npc arena (stageNpcArenas.ts) against the cache: the patch's map squares exist,
// the boss's footprint is on drawn floor (not void) inside the patch, and the room round it is mostly floor. Prints
// an ASCII grid of each patch on the boss's plane and the named locs in it (`--silent=false` shows them).

import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_CACHE_ID, DEFAULT_OPENRS2_BASE, Collision, regionIdOf, regionsUnder, tileIndex } from '../shared';
import { createAssets } from '../cache';
import { buildCollision } from '../engine';
import { NPC_ARENAS, npcArenaOf } from './stageNpcArenas';
import type { StageArena } from './stageArena';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const NET = env.SIM_NET === '1';

if (NET) {
  const net = (await import('node:' + 'net')) as { setDefaultAutoSelectFamilyAttemptTimeout(ms: number): void };
  net.setDefaultAutoSelectFamilyAttemptTimeout(5000);
}

const IDS = Object.keys(NPC_ARENAS).map(Number);

describe.skipIf(!NET)('npc arenas on OpenRS2', () => {
  const assets = createAssets({ cacheId: DEFAULT_CACHE_ID, baseUrl: DEFAULT_OPENRS2_BASE, concurrency: 12, useIndexedDb: false });
  const arenas = new Map<number, StageArena>();

  beforeAll(async () => {
    await assets.require({ npcs: IDS, textures: false });
    for (const id of IDS) arenas.set(id, npcArenaOf(id, assets.npc(id)?.size ?? 1)!);
    await assets.require({ places: [...arenas.values()].map((a) => a.place), textures: false });
  }, 900_000);

  it('stands every boss on its lair floor', () => {
    const bad: string[] = [];
    for (const id of IDS) {
      const def = assets.npc(id);
      const a = arenas.get(id)!;
      const p = a.place;
      const squares = regionsUnder(p.from, p.w, p.h).map((r) => assets.mapSquare(r));
      if (!def || squares.some((s) => !s)) {
        bad.push(`${id} ${def ? 'missing map square' : 'no npc def'}`);
        continue;
      }
      const col = buildCollision(squares.map((s) => s!), (l) => assets.loc(l));
      // Drawn floor: an underlay or overlay on any plane the patch draws.
      const floor = (x: number, y: number): boolean => {
        const sq = assets.mapSquare(regionIdOf(x, y));
        if (!sq) return false;
        const lx = x - sq.baseX, ly = y - sq.baseY;
        return (p.planes ?? [p.from.plane]).some((z) => sq.underlays[tileIndex(z, lx, ly)]! > 0 || sq.overlays[tileIndex(z, lx, ly)]! !== 0);
      };
      const inFoot = (x: number, y: number): boolean => x >= a.tile.x && y >= a.tile.y && x < a.tile.x + a.size && y < a.tile.y + a.size;
      const rows: string[] = [];
      let floorTiles = 0, open = 0;
      for (let y = p.from.y + p.h - 1; y >= p.from.y; y--) {
        let row = '';
        for (let x = p.from.x; x < p.from.x + p.w; x++) {
          const f = col.flags(x, y, a.tile.plane);
          const drawn = floor(x, y);
          if (drawn) floorTiles++;
          if (drawn && !(f & Collision.BlockMovementFull)) open++;
          row += inFoot(x, y) ? 'B' : !drawn ? ' ' : f & Collision.BlockMovementFull ? '#' : f & 0xff ? '|' : '.';
        }
        rows.push(row);
      }
      const names = new Map<string, number>();
      for (const sq of squares) for (const l of sq!.locs) {
        if (l.x < p.from.x || l.y < p.from.y || l.x >= p.from.x + p.w || l.y >= p.from.y + p.h || l.plane > p.from.plane) continue;
        const n = assets.loc(l.id)?.name;
        if (n && n !== 'null') names.set(n, (names.get(n) ?? 0) + 1);
      }
      console.log(`${id} ${def.name} size ${a.size} tile ${a.tile.x},${a.tile.y},${a.tile.plane} view ${a.view} patch ${p.from.x},${p.from.y} ${p.w}x${p.h} planes ${(p.planes ?? []).join('/')} floor ${floorTiles}/${p.w * p.h} open ${open}\n${rows.join('\n')}\n  locs: ${[...names].map(([n, c]) => `${n} x${c}`).join(', ')}`);
      const foot: [number, number][] = [];
      for (let dx = 0; dx < a.size; dx++) for (let dy = 0; dy < a.size; dy++) foot.push([a.tile.x + dx, a.tile.y + dy]);
      if (!foot.every(([x, y]) => floor(x, y))) bad.push(`${id} footprint on void`);
      // A bridge column (plane above's settings bit 2) draws that plane's floor and locs over the boss's: listed.
      const bridged = foot.some(([x, y]) => {
        const sq = assets.mapSquare(regionIdOf(x, y))!;
        return a.tile.plane < 3 && (sq.settings[tileIndex(a.tile.plane + 1, x - sq.baseX, y - sq.baseY)]! & 2) === 2;
      });
      if (bridged && !(p.planes ?? []).includes(a.tile.plane + 1)) bad.push(`${id} bridge plane not drawn`);
      if (a.tile.x <= p.from.x || a.tile.y <= p.from.y || a.tile.x + a.size >= p.from.x + p.w || a.tile.y + a.size >= p.from.y + p.h) bad.push(`${id} footprint at the patch edge`);
      if (floorTiles < p.w * p.h * 0.4) bad.push(`${id} patch mostly void`);
    }
    expect(bad).toEqual([]);
  });
});
