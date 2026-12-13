// Shared test setup: the roof as an open walled square (plane 3), the fight on the real engine, its instance exposed.

import { Collision, type EncounterContext, type InputPacket, type NpcState, type TickReport } from '../../shared';
import { createCollisionMap, createEngine, createItemTables } from '../../engine';
import { NO_ASSETS } from '../../engine/state';
import { PLANE, X0, Y0 } from './data';
import { createFight, type DrakanInstance } from './fight';
import { drakanEncounter } from '.';

/** Roof floor x -1..16, y -1..17 local (A: every tile the player stood on), walls round it. */
export function roof() {
  const m = createCollisionMap(X0 - 16, Y0 - 16, 56, 56);
  for (let x = X0 - 16; x < X0 + 40; x++) {
    for (let y = Y0 - 16; y < Y0 + 40; y++) {
      const lx = x - X0, ly = y - Y0;
      if (lx < -1 || lx > 16 || ly < -1 || ly > 17) m.add(x, y, PLANE, Collision.Object);
    }
  }
  return m;
}

export interface Run {
  readonly engine: ReturnType<typeof createEngine>;
  readonly inst: () => DrakanInstance;
  readonly ctx: () => EncounterContext;
  tick(packets?: readonly InputPacket[]): TickReport;
}

/** The fight on the real engine; the engine's own ctx reaches every hook (no wrapper), `inst` is the live instance. */
export function start(options: Record<string, boolean | string> = {}, seed = 1): Run {
  let inst!: DrakanInstance;
  let ctx!: EncounterContext;
  const enc = { ...drakanEncounter, create: (c: EncounterContext) => ((ctx = c), (inst = createFight(c))) };
  const engine = createEngine();
  const loadout = { ...drakanEncounter.info.presets[1]!, equipment: { ...drakanEncounter.info.presets[1]!.equipment, weapon: { id: 22325, qty: 1 } } };
  engine.start({
    encounter: enc, options: { invincible: true, prepot: false, quickPrayersOn: false, ...options }, loadout, collision: roof(),
    items: createItemTables(), assets: NO_ASSETS, seed,
  });
  return { engine, inst: () => inst, ctx: () => ctx, tick: (p = []) => engine.runTick(p) };
}

export const bossOf = (r: Run): NpcState => r.inst().boss!;
export const walk = (x: number, y: number): InputPacket => ({ kind: 'walk', x, y, ctrl: false, t: 0, frameId: 0 });
