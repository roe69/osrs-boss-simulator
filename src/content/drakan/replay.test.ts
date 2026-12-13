// Replay check (docs/bosses/drakan.md 8): phase 1 of the won fight re-driven with the player's recorded tiles and his
// recorded attack picks (recorded.ts); each attack's seqs, struck tiles and his steps are compared with the recording
// tick by tick. His choice of attack is the recording's; their timing, tiles and movement are the fight's.
// Phases 2 and 3 (recorded23.ts) the same way: the player's tile at each tick start and after its move, his recorded
// hp, and his recorded choices (window lengths, return tiles, combo hands, lunge directions) scripted.

import { describe, expect, it } from 'vitest';
import type { InputPacket, NpcState } from '../../shared';
import { X0, Y0, tile } from './data';
import { nextRotEntry, rotationBand, type Attack, type Move, type RotState, type ScriptEntry } from './fight';
import { ATTACKS, BOSS_TILES, PLAYER_TILES, SEQS, STRUCK, TICKS } from './recorded';
import { CLICKS, ENDS, EXACT, JAB_HITS, JAB_TICKS } from './recordedClicks';
import { PICKS } from './recordedPicks';
import { PHASE2, PHASE3, type RecordedWindow } from './recorded23';
import { start, walk } from './testutil';

const BOSS_SEQS = new Set([14309, 14317, 14319, 14321, 14323, 14325, 14327, 14329, 14333, 14335]);

/** `clicks`: the recorded walk clicks of each tick sent as walk packets (recordedClicks.ts). */
function replay(clicks = false) {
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
  const exact: string[] = [];
  const ends = new Map<number, string>();
  const jabHits: number[] = [];
  const forceMove = ctx.forceMovePlayer.bind(ctx);
  ctx.forceMovePlayer = (t, d, n, o) => {
    exact.push(`${ctx.now - k0}:${o?.seq}:${t.x - X0},${t.y - Y0}`);
    forceMove(t, d, n, o);
  };
  for (let k = 0; k < TICKS; k++) {
    const pt = PLAYER_TILES.find((p) => p[0] === k);
    if (pt) ctx.placePlayer(tile(pt[1], pt[2]));
    Object.assign(r.engine.world.player.skills.hitpoints, { current: 99 });
    boss = r.inst().boss;
    const cl = clicks ? CLICKS.find((c) => c[0] === k) : undefined;
    const packets: InputPacket[] = [];
    for (let i = 1; cl && i < cl.length; i += 2) packets.push(walk(tile(cl[i]!, cl[i + 1]!).x, tile(cl[i]!, cl[i + 1]!).y));
    const rep = r.tick(packets);
    if (rep.events.some((e) => e.kind === 'hit' && e.label === 'Drakan jab' && e.damage > 0)) jabHits.push(k);
    if (cl) ends.set(k, `${r.engine.world.player.tile.x - X0},${r.engine.world.player.tile.y - Y0}`);
    boss = r.inst().boss;
    const s = r.inst().struck.map((t) => `${t.x - X0},${t.y - Y0}`);
    if (s.length) struck.set(k, [...new Set(s)].sort().join(' '));
    if (boss) tiles.set(k, `${boss.tile.x - X0},${boss.tile.y - Y0}`);
  }
  return { seqs, struck, tiles, exact, ends, jabHits };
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

describe('Drakan replay check: the recorded clicks of phase 1 of the won fight', () => {
  // The player's recorded tile at each tick start, their recorded walk clicks sent that tick, his recorded picks.
  const run = replay(true);

  it('strafes and rolls on the recorded ticks onto the recorded tiles, and on no other tick', () => {
    const want = EXACT.filter(([k]) => k < TICKS - 8).map(([k, s, x, y]) => `${k}:${s}:${x},${y}`);
    expect(run.exact.filter((e) => Number(e.split(':')[0]) < TICKS - 8)).toEqual(want);
  });

  it('lands the recorded jabs and no others', () => {
    expect(run.jabHits.filter((k) => k < TICKS - 8)).toEqual(JAB_HITS.filter((k) => k < TICKS - 8));
    expect(JAB_TICKS.length).toBeGreaterThan(50);
  });

  it('ends every clicked tick on the recorded tile', () => {
    const bad = ENDS.filter(([k]) => k < TICKS - 8).filter(([k, x, y]) => run.ends.get(k) !== `${x},${y}`).map(([k, x, y]) => `${k}: ${run.ends.get(k)} vs ${x},${y}`);
    expect(bad).toEqual([]);
  });
});

describe('Drakan phase 1 attack order: the unscripted rotation fed the recorded hp (A, B, C)', () => {
  /** His entries for one attempt's picks; X (swipe or stab) is matched by either. */
  const order = (picks: readonly (readonly [number, string])[]) => {
    const rot: RotState = { key: 'open', u: 0, i: 0 };
    return picks.map(([hp, kind]) => {
      const e = nextRotEntry(rot, rotationBand(1, 'fight', hp));
      return e === 'X' && (kind === 'ST' || kind === 'SW') ? kind : e;
    });
  };

  it.each(['A2', 'B1', 'B3', 'B4', 'C1'])('picks every recorded attack of %s in order', (name) => {
    const picks = PICKS[name]!;
    expect(order(picks)).toEqual(picks.map(([, k]) => k));
  });

  it.each(['A1', 'B2'])('picks every recorded attack of %s from its first one below 2700', (name) => {
    const picks = PICKS[name]!.slice(PICKS[name]!.findIndex(([hp]) => hp < 2700));
    expect(order(picks)).toEqual(picks.map(([, k]) => k));
  });
});

const LATE_SEQS =new Set([14309, 14311, 14313, 14314, 14317, 14319, 14321, 14323, 14325, 14327, 14329, 14333, 14335, 14347]);
const WAVE_IDS = new Set([3975, 3976, 3977, 3978]);

/**
 * Re-drive a recorded phase 2 or 3 window: recorded tick k runs as sim tick k + 2, opened by the practice jump at
 * tick 1 with him on his recorded tile and hp. Each tick: the player on the tile they ended the tick before, the
 * recorded roll clicks sent, the tile they ended this tick on placed before his after-move reads, his hp set to the
 * recording's at the tick start.
 */
function replayWindow(w: RecordedWindow, practice: 'waves' | 'lunges') {
  const r = start({}, 3);
  const ctx = r.ctx();
  const inst = r.inst();
  const k0 = 2;
  const script = new Map<number, ScriptEntry>();
  for (const s of w.SCRIPT) {
    const e: ScriptEntry = {
      ...(s.at ? { at: tile(s.at[0], s.at[1]) } : {}),
      ...(s.window !== undefined ? { window: s.window } : {}),
      ...(s.lunge ? { lunge: s.lunge } : {}),
      ...(s.moves ? { attack: { kind: 'combo', moves: [...s.moves] as Move[], tempo: 'slow' } as Attack } : {}),
    };
    script.set(s.k + k0, e);
  }
  inst.script = script;
  const at = (k: number) => w.PLAYER.find((p) => p[0] === k);
  const hpAt = (k: number) => w.HP.find((h) => h[0] === k)?.[1];
  r.tick();
  inst.practice!(practice, ctx);
  const b0 = inst.boss!;
  const first = w.BOSS.find((b) => b[0] === 0)!;
  ctx.moveNpc(b0, tile(first[1], first[2]), 'teleport');
  ctx.setNpcHp(b0, hpAt(0)!);
  const realStart = inst.onTickStart!.bind(inst);
  const realAfter = inst.afterPlayer!.bind(inst);
  let k = 0;
  inst.onTickStart = (c) => {
    const b = inst.boss;
    const hp = hpAt(k - 1);
    if (b && !b.dead && hp !== undefined && k > 0) {
      if (hp < b.hp) c.damageNpc(b, b.hp - hp, { kind: 'player', pid: 0 }, { splat: false });
      else if (hp > b.hp) c.setNpcHp(b, hp);
    }
    realStart(c);
  };
  inst.afterPlayer = (c) => {
    const p = at(k);
    if (p) c.placePlayer(tile(p[1], p[2]));
    realAfter(c);
  };
  const seqs = new Map<number, Set<number>>();
  const lanes = new Map<number, string[]>();
  const struck = new Map<number, string>();
  const tiles = new Map<number, string>();
  const playSeq = ctx.playSeq.bind(ctx);
  ctx.playSeq = (a, s, d) => {
    const b = inst.boss;
    if (a.kind === 'npc' && b && a.index === b.index && LATE_SEQS.has(s)) seqs.set(k, (seqs.get(k) ?? new Set()).add(s));
    playSeq(a, s, d);
  };
  const toTile = ctx.projectileToTile.bind(ctx);
  ctx.projectileToTile = (p) => {
    if (WAVE_IDS.has(p.spotAnimId)) {
      const [sx, sy, ex, ey] = [p.sourceTile.x - X0, p.sourceTile.y - Y0, p.targetTile.x - X0, p.targetTile.y - Y0];
      (lanes.get(k) ?? lanes.set(k, []).get(k)!).push(sx === ex ? `${p.spotAnimId} y${sx}:${sy}>${ey}` : `${p.spotAnimId} x${sy}:${sx}>${ex}`);
    }
    toTile(p);
  };
  for (k = 0; k < w.TICKS; k++) {
    const p = at(k - 1);
    if (p) ctx.placePlayer(tile(p[1], p[2]));
    Object.assign(r.engine.world.player.skills.hitpoints, { current: 99 });
    const roll = w.ROLLS.find((x) => x[0] === k);
    const packets: InputPacket[] = roll ? [walk(tile(roll[1], roll[2]).x, tile(roll[1], roll[2]).y)] : [];
    r.tick(packets);
    const s = inst.struck.map((t) => `${t.x - X0},${t.y - Y0}`);
    if (s.length) struck.set(k, [...new Set(s)].sort().join(' '));
    const b = inst.boss;
    if (b) tiles.set(k, `${b.tile.x - X0},${b.tile.y - Y0}`);
  }
  return { seqs, lanes, struck, tiles };
}

const recordedSeqs = (w: RecordedWindow) => w.SEQS.map(([k, s]) => `${k}:${s}`);
const simSeqs = (seqs: Map<number, Set<number>>) => [...seqs].flatMap(([k, set]) => [...set].map((s) => `${k}:${s}`));

describe('Drakan replay check: phase 2 of the won fight (opening, two wave windows, blood strikes, the blink)', () => {
  const run = replayWindow(PHASE2, 'waves');

  it('plays his recorded seqs on their ticks and nothing else', () => {
    expect(simSeqs(run.seqs).sort()).toEqual(recordedSeqs(PHASE2).sort());
  });

  it('runs the recorded wave lanes every tick, the lane that met the player included', () => {
    const bad: string[] = [];
    for (const [k, want] of PHASE2.LANES) {
      const got = (run.lanes.get(k) ?? []).sort().join(' ');
      if (got !== want) bad.push(`${k}`);
    }
    for (const k of run.lanes.keys()) if (!PHASE2.LANES.some(([kk]) => kk === k)) bad.push(`${k} (extra)`);
    expect(bad, 'ticks whose wave lanes differ').toEqual([]);
  });

  it('strikes the recorded tiles and stands on the recorded tiles at each return, cast and combo', () => {
    const bad = PHASE2.STRUCK.filter(([k, list]) => run.struck.get(k) !== list.map(([x, y]) => `${x},${y}`).sort().join(' '));
    expect(bad.map(([k]) => k), 'struck tiles differ').toEqual([]);
    const ins = PHASE2.SCRIPT.filter((s) => s.at).map((s) => s.k);
    const want = PHASE2.BOSS.filter(([k]) => ins.includes(k));
    expect(want.filter(([k, x, y]) => run.tiles.get(k) !== `${x},${y}`).map(([k]) => k), 'return tiles differ').toEqual([]);
  });
});

describe('Drakan replay check: phase 3 of the won fight (opening, a lunge window, blood strikes)', () => {
  const run = replayWindow(PHASE3, 'lunges');

  it('plays his recorded seqs on their ticks and nothing else', () => {
    expect(simSeqs(run.seqs).sort()).toEqual(recordedSeqs(PHASE3).sort());
  });

  it('strikes every recorded lunge strip and combo jab on its tick', () => {
    const want = new Map(PHASE3.STRUCK.map(([k, list]) => [k, list.map(([x, y]) => `${x},${y}`).sort().join(' ')]));
    expect([...run.struck].sort(([a], [b]) => a - b)).toEqual([...want].sort(([a], [b]) => a - b));
  });
});
