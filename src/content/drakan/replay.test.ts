// Replay check (docs/bosses/drakan.md 9): phase 1 of the won fight re-driven with the player's recorded tiles and his
// recorded attack picks (recorded.ts); each attack's seqs, struck tiles and his steps are compared with the recording
// tick by tick. His choice of attack is the recording's; their timing, tiles and movement are the fight's.

import { describe, expect, it } from 'vitest';
import type { NpcState } from '../../shared';
import { X0, Y0, tile } from './data';
import type { Attack, Move } from './fight';
import { ATTACKS, BOSS_TILES, PLAYER_TILES, SEQS, STRUCK, TICKS } from './recorded';
import { start } from './testutil';

const BOSS_SEQS = new Set([14309, 14317, 14319, 14321, 14323, 14325, 14327, 14329, 14333, 14335]);

function replay() {
  const r = start();
  const script = new Map<number, { attack: Attack; at: ReturnType<typeof tile> }>();
  const k0 = 1; // recorded tick k runs as sim tick k + k0 (sim tick 0 is the setup)
  for (const a of ATTACKS) {
    const at = tile(a[2][0], a[2][1]);
    const attack: Attack = a[1] === 'melee' ? { kind: 'melee' }
      : a[1] === 'combo' ? { kind: 'combo', moves: [...a[4]] as Move[], tempo: a[5], facing: a[3] }
      : { kind: a[1], facing: a[3], hand: a[4] };
    script.set(a[0] + k0, { attack, at });
  }
  r.inst().script = script;
  const seqs: [number, number][] = [];
  const struck = new Map<number, string>();
  const tiles = new Map<number, string>();
  let boss: NpcState | null = null;
  const ctx = r.ctx();
  const playSeq = ctx.playSeq.bind(ctx);
  ctx.playSeq = (a, s, d) => {
    if (a.kind === 'npc' && boss && a.index === boss.index && BOSS_SEQS.has(s)) seqs.push([ctx.now - k0, s]);
    playSeq(a, s, d);
  };
  for (let k = 0; k < TICKS; k++) {
    const pt = PLAYER_TILES.find((p) => p[0] === k);
    if (pt) ctx.placePlayer(tile(pt[1], pt[2]));
    Object.assign(r.engine.world.player.skills.hitpoints, { current: 99 });
    boss = r.inst().boss;
    r.tick();
    boss = r.inst().boss;
    const s = r.inst().struck.map((t) => `${t.x - X0},${t.y - Y0}`);
    if (s.length) struck.set(k, [...new Set(s)].sort().join(' '));
    if (boss) tiles.set(k, `${boss.tile.x - X0},${boss.tile.y - Y0}`);
  }
  return { seqs, struck, tiles };
}

describe('Drakan replay check: phase 1 of the won fight', () => {
  const run = replay();
  // Combo, stab and swipe windows (his own steps); a melee turn's step-in is checked by its struck tick only.
  const inAttack = (k: number) => ATTACKS.some((a) => a[1] !== 'melee' && k >= a[0] && k <= a[0] + (a[1] === 'combo' ? 2 + a[4].length : 8));

  it('plays every recorded seq of his attacks on its tick', () => {
    const want = SEQS.filter(([k]) => k < TICKS - 8).map(([k, s]) => `${k}:${s}`);
    const got = new Set(run.seqs.map(([k, s]) => `${k}:${s}`));
    const missing = want.filter((w) => !got.has(w));
    expect(missing, 'recorded seqs the fight did not play').toEqual([]);
  });

  it('strikes the recorded tiles on every recorded tick', () => {
    let match = 0;
    const bad: string[] = [];
    for (const [k, list] of STRUCK) {
      if (k >= TICKS - 8) continue;
      const want = [...new Set(list.map(([x, y]) => `${x},${y}`))].sort().join(' ');
      if (run.struck.get(k) === want) match++;
      else bad.push(`${k}`);
    }
    expect(bad, `struck tiles differ at ticks ${bad.join(' ')}`).toEqual([]);
    expect(match).toBeGreaterThan(60);
  });

  it('stands and steps on the recorded tiles through every attack', () => {
    const bad = BOSS_TILES.filter(([k]) => inAttack(k) && k < TICKS - 8).filter(([k, x, y]) => run.tiles.get(k) !== `${x},${y}`);
    expect(bad.map(([k]) => k), 'ticks where his tile differs').toEqual([]);
  });
});
