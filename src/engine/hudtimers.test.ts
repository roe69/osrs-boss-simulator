// The snapshot's hud.timers (the Timers & Buffs plugin's feed): ticks left of what the engine runs.

import { describe, expect, it } from 'vitest';
import { hudTimers } from './snapshot';
import type { PlayerInternal } from './state';

const player = (o: object): PlayerInternal => ({ timed: [], deathChargeUntil: -1, deathChargeReadyTick: 0, thrall: null, thrallReadyTick: 0, ...o }) as unknown as PlayerInternal;

describe('hudTimers', () => {
  it('lists nothing for a player with nothing running', () => {
    expect(hudTimers(player({}), 50)).toEqual([]);
  });

  it('counts the timed potions down from their length', () => {
    const p = player({ timed: [{ potion: { kind: 'stamina' }, start: 10, prepot: false }, { potion: { kind: 'overload', percent: 15, flat: 5 }, start: 0, prepot: true }] });
    expect(hudTimers(p, 60)).toEqual([{ id: 'stamina', ticksLeft: 150 }, { id: 'overload', ticksLeft: 440 }]);
    expect(hudTimers(p, 300)).toEqual([{ id: 'overload', ticksLeft: 200 }]);
  });

  it('lists the immunities, Death Charge, the thrall and their cooldowns while they last', () => {
    const p = player({
      effects: { poisonImmuneUntil: 90, venomImmuneUntil: 40 },
      deathChargeUntil: 130, deathChargeReadyTick: 130, thrall: { until: 70 }, thrallReadyTick: 56,
    });
    expect(hudTimers(p, 50)).toEqual([
      { id: 'antipoison', ticksLeft: 40 },
      { id: 'deathCharge', ticksLeft: 80 }, { id: 'deathChargeCooldown', ticksLeft: 80 },
      { id: 'thrall', ticksLeft: 20 }, { id: 'thrallCooldown', ticksLeft: 6 },
    ]);
  });
});
