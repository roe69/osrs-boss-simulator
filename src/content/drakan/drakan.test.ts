// Lowerniel Drakan on the real engine: each recorded timing pinned (docs/bosses/drakan.md).

import { describe, expect, it } from 'vitest';
import type { CombatEvent, EncounterContext, NpcState, Tile, TickReport } from '../../shared';
import {
  BLINK_TILE, BOLT_PROJ, HIT, NPC, PLAYER_CAP, PUNISH, SEQ, SPOT, STAB_DELAY, STRIKE, SWIPE_DELAY, WAVE_PROJ, WAVES, X0, Y0, tile,
} from './data';
import { DIRS, jabTiles, type Attack } from './fight';
import { bossOf, start, walk, type Run } from './testutil';

type Hit = Extract<CombatEvent, { kind: 'hit' }>;
const hits = (r: TickReport, label: string): Hit[] => r.events.filter((e): e is Hit => e.kind === 'hit' && e.label === label);

/** Spy every playSeq on the boss: [tick, seq]. */
function seqSpy(r: Run): [number, number][] {
  const out: [number, number][] = [];
  const c = r.ctx();
  const real = c.playSeq.bind(c);
  c.playSeq = (a, s, d) => {
    const b = r.inst().boss;
    if (a.kind === 'npc' && b && a.index === b.index) out.push([c.now, s]);
    real(a, s, d);
  };
  return out;
}

/** Player at local (12,8), him at (13,8) facing west, the attack started at tick 2. */
function scripted(attack: Attack, player = tile(12, 8)) {
  const r = start();
  r.ctx().placePlayer(player);
  r.inst().script = new Map([[2, { attack, at: tile(13, 8) }]]);
  const seqs = seqSpy(r);
  const reports: TickReport[] = [];
  for (let t = 1; t <= 14; t++) {
    Object.assign(r.engine.world.player.skills.hitpoints, { current: 99 });
    reports[t] = r.tick();
  }
  return { r, seqs, reports };
}

describe('Lowerniel Drakan', () => {
  it('starts with him across the roof and the player on its west side', () => {
    const r = start();
    expect(bossOf(r).spawn.npcId).toBe(NPC.drakan);
    expect(bossOf(r).hp).toBe(3000);
    expect(r.engine.world.player.tile).toEqual(tile(6, 8));
  });

  it('calls a slow combo over two tells, readies, then jabs one a tick (A t1193..1198)', () => {
    const { seqs } = scripted({ kind: 'combo', moves: ['R', 'L', 'R'], tempo: 'slow', facing: 512 });
    expect(seqs.filter(([t]) => t <= 7)).toEqual([[2, SEQ.tell], [3, SEQ.tell], [4, SEQ.ready], [5, SEQ.jabRight], [6, SEQ.jabLeft], [7, SEQ.jabRight]]);
  });

  it('jabs the two tiles in front and two more down the hand side, and hits a player who stays', () => {
    const { reports, r } = scripted({ kind: 'combo', moves: ['R'], tempo: 'slow', facing: 512 });
    const key = (t: { x: number; y: number }) => `${t.x},${t.y}`;
    expect(jabTiles(tile(13, 8), 512, 'R').map(key).sort()).toEqual([tile(12, 8), tile(12, 9), tile(11, 9), tile(10, 9)].map(key).sort());
    expect(hits(reports[5]!, 'Drakan jab')).toHaveLength(1);
    expect(r.inst().phase).toBe(1);
  });

  it('turns a click from his glow on into a one-tile strafe that dodges the jab (A t1196)', () => {
    const r = start();
    r.ctx().placePlayer(tile(12, 8));
    r.inst().script = new Map([[2, { attack: { kind: 'combo', moves: ['R'], tempo: 'slow', facing: 512 } as Attack, at: tile(13, 8) }]]);
    const ticks: TickReport[] = [];
    for (let t = 1; t <= 6; t++) ticks[t] = r.tick(t === 4 ? [walk(tile(11, 8).x, tile(11, 8).y)] : []);
    expect(r.engine.world.player.tile).toEqual(tile(11, 8));
    expect(hits(ticks[5]!, 'Drakan jab')).toHaveLength(0);
    expect(r.engine.snapshot().actors.find((a) => a.key.startsWith('p'))?.actionSeq?.seqId).toBe(SEQ.strafe);
  });

  it('rolls two tiles for a click two away and walks normally for a click during the tells', () => {
    const r = start();
    r.ctx().placePlayer(tile(12, 8));
    r.inst().script = new Map([[2, { attack: { kind: 'combo', moves: ['R', 'L'], tempo: 'slow', facing: 512 } as Attack, at: tile(13, 8) }]]);
    r.tick();
    r.tick([walk(tile(12, 7).x, tile(12, 7).y)]); // tick 2: a tell, so a plain walk
    expect(r.engine.world.player.tile).toEqual(tile(12, 7));
    r.tick();
    r.tick([walk(tile(10, 7).x, tile(10, 7).y)]); // tick 4: ready, dodged on tick 5
    r.tick();
    expect(r.engine.world.player.tile).toEqual(tile(10, 7));
  });

  it('strikes a spin ring and lands it a tick later on a player left in it (A t1220 / t1305)', () => {
    const r = start();
    r.ctx().placePlayer(tile(12, 8));
    r.inst().script = new Map([[2, { attack: { kind: 'combo', moves: ['R', 'S'], tempo: 'mid', facing: 512 } as Attack, at: tile(13, 8) }]]);
    const reports: TickReport[] = [];
    for (let t = 1; t <= 8; t++) {
      Object.assign(r.engine.world.player.skills.hitpoints, { current: 99 });
      reports[t] = r.tick();
      if (t === 6) {
        expect(r.inst().struck).toHaveLength(55);
        r.ctx().placePlayer(r.inst().struck[0]!);
      }
    }
    expect(hits(reports[6]!, 'Drakan spin')).toHaveLength(0);
    expect(hits(reports[7]!, 'Drakan spin')).toHaveLength(1);
  });

  it('stabs 4 ticks after its tell and follows up with a single jab (A t1357..1364)', () => {
    const { seqs } = scripted({ kind: 'stab', facing: 512, hand: 'L' });
    expect(seqs.find(([, s]) => s === SEQ.stab)?.[0]).toBe(2 + STAB_DELAY);
    expect(seqs.filter(([t]) => t > 2 + STAB_DELAY && t <= 2 + STAB_DELAY + 3)).toEqual([
      [3 + STAB_DELAY, SEQ.tell], [4 + STAB_DELAY, SEQ.ready], [5 + STAB_DELAY, SEQ.jabLeft],
    ]);
  });

  it('swipes 5 ticks after its tell (A t1426 -> 1431)', () => {
    const { seqs, reports } = scripted({ kind: 'swipe', facing: 512, hand: 'R' });
    expect(seqs.find(([, s]) => s === SEQ.swipe)?.[0]).toBe(2 + SWIPE_DELAY);
    expect(hits(reports[2 + SWIPE_DELAY]!, 'Drakan swipe')).toHaveLength(1);
  });

  it('heals half of every hit he lands', () => {
    const r = start();
    r.ctx().placePlayer(tile(12, 8));
    r.ctx().setNpcHp(bossOf(r), 2500);
    r.inst().script = new Map([[2, { attack: { kind: 'combo', moves: ['R'], tempo: 'slow', facing: 512 } as Attack, at: tile(13, 8) }]]);
    const reports: TickReport[] = [];
    for (let t = 1; t <= 5; t++) reports[t] = r.tick();
    const h = hits(reports[5]!, 'Drakan jab')[0]!;
    const heal = reports[5]!.events.find((e) => e.kind === 'heal' && e.target.kind === 'npc');
    expect(h.damage).toBeGreaterThanOrEqual(HIT.jab.min);
    expect(h.damage).toBeLessThanOrEqual(HIT.jab.max);
    expect(heal && heal.kind === 'heal' && heal.amount).toBe(Math.floor(h.damage / 2));
  });

  it('caps the player hits at 26-28', () => {
    const r = start();
    const b = bossOf(r);
    const ctl = r.inst().controller(b)!;
    for (let i = 0; i < 20; i++) {
      const d = ctl.modifyIncoming!(b, { source: { kind: 'player', pid: 0 }, style: 'melee', damage: 60 }, r.ctx());
      expect(d).toBeGreaterThanOrEqual(PLAYER_CAP.min);
      expect(d).toBeLessThanOrEqual(PLAYER_CAP.max);
    }
  });

  it('swings melee every 5 ticks in phase 1 when not using a special (A 17 of 21 gaps)', () => {
    const r = start({}, 3);
    const seqs = seqSpy(r);
    for (let t = 1; t <= 160; t++) {
      Object.assign(r.engine.world.player.skills.hitpoints, { current: 99 });
      const b = r.inst().boss;
      if (b) r.ctx().placePlayer({ ...b.tile, x: b.tile.x - 1 });
      r.tick();
    }
    const melee = seqs.filter(([, s]) => s === SEQ.melee).map(([t]) => t);
    expect(melee.length).toBeGreaterThan(3);
    const starts = seqs.filter(([, s], i) => s === SEQ.melee || (s === SEQ.tell && seqs[i - 1]?.[1] !== SEQ.tell) || s === SEQ.stabTell || s === SEQ.swipeTell).map(([t]) => t);
    for (const m of melee) {
      const next = starts.find((t) => t > m);
      if (next !== undefined) expect(next - m).toBeGreaterThanOrEqual(5);
    }
  });

  it('opens phase 2 below 2100: portals a tick later, gone at +6, the first wave charges at +17 (A t1603..1620)', () => {
    const r = start();
    const c: EncounterContext = r.ctx();
    const charges: number[] = [];
    const real = c.projectileToTile.bind(c);
    c.projectileToTile = (p) => {
      if (p.spotAnimId === 1784) charges.push(c.now);
      real(p);
    };
    const seqs = seqSpy(r);
    r.tick();
    r.inst().practice!('waves', c);
    let opened = -1;
    for (let t = 2; t <= 40; t++) {
      Object.assign(r.engine.world.player.skills.hitpoints, { current: 99 });
      r.tick();
      if (opened < 0 && seqs.some(([, s]) => s === SEQ.obliterate)) opened = c.now;
    }
    expect(opened).toBeGreaterThan(0);
    expect(r.engine.world.npcs.filter((n) => n.spawn.npcId === NPC.portal && !n.dead)).toHaveLength(12);
    expect(r.inst().boss).toBeNull();
    expect(r.inst().stage).toBe('waves');
    expect(charges[0]).toBe(opened + 17);
    expect(WAVES.length).toBe(22);
  });

  it('runs the whole fight, waves and lunges included, to his death', () => {
    const r = start({}, 7);
    const stages = new Set<string>();
    for (let t = 1; t <= 4000 && r.inst().stage !== 'dead'; t++) {
      Object.assign(r.engine.world.player.skills.hitpoints, { current: 99 });
      Object.assign(r.engine.world.player, { prayerPoints: 99 });
      const b = r.inst().boss;
      if (b && !b.dead && t % 3 === 0) r.ctx().damageNpc(b, 25, { kind: 'player', pid: 0 });
      r.tick();
      stages.add(`${r.inst().phase}:${r.inst().stage}`);
    }
    expect([...stages]).toEqual(expect.arrayContaining(['1:fight', '2:waves', '2:fight', '3:lunges', '3:final', '3:dead']));
  });

  it('opens phase 3 below 900 and strikes the first lunge 2 ticks after its images (A t2064..2066)', () => {
    const r = start();
    const c = r.ctx();
    r.tick();
    r.inst().practice!('lunges', c);
    let images = -1, struck = -1;
    for (let t = 2; t <= 40 && struck < 0; t++) {
      Object.assign(r.engine.world.player.skills.hitpoints, { current: 99 });
      r.tick();
      if (images < 0 && r.engine.world.npcs.some((n) => n.spawn.npcId === NPC.afterimage)) images = c.now;
      if (r.inst().struck.length === 15) struck = c.now;
    }
    expect(r.inst().phase).toBe(3);
    expect(images).toBeGreaterThan(0);
    expect(struck).toBe(images + 2);
  });
});

const top = (r: Run) => {
  Object.assign(r.engine.world.player.skills.hitpoints, { current: 99 });
  Object.assign(r.engine.world.player, { prayerPoints: 99 });
};

/** Run until `done`, his hp held at `hp` whenever he is on the roof in `stage` (practice jump `jump` at tick 1). */
function drive(jump: 'waves' | 'lunges', hp: number, stage: string, done: (r: Run) => boolean, seed = 5): Run {
  const r = start({}, seed);
  r.tick();
  r.inst().practice!(jump, r.ctx());
  for (let t = 0; t < 400 && !done(r); t++) {
    top(r);
    const b = r.inst().boss;
    if (b && r.inst().stage === stage && b.hp !== hp && r.inst().phase > 1) r.ctx().setNpcHp(b, hp);
    r.tick();
  }
  return r;
}

/** Attack units from his seqs: M, Mg, S, and combos as C2 / C3 / C3f / C4a / C4b (a stab's or swipe's follow-up skipped). */
function units(seqs: [number, number][]): string[] {
  const out: string[] = [];
  let followUntil = -1;
  const moveOf = (s: number) => (s === SEQ.jabLeft ? 'L' : s === SEQ.jabRight ? 'R' : s === SEQ.spin ? 'S' : null);
  for (let i = 0; i < seqs.length; i++) {
    const [t, s] = seqs[i]!;
    if (s === SEQ.melee) out.push('M');
    else if (s === SEQ.magic) out.push('Mg');
    else if (s === SEQ.stabTell || s === SEQ.swipeTell) {
      out.push('S');
      followUntil = t + 8;
    } else if (s === SEQ.tell && seqs[i - 1]?.[1] !== SEQ.tell && t > followUntil) {
      const tells = seqs[i + 1]?.[1] === SEQ.tell ? 2 : 1;
      const moves: string[] = [];
      for (let j = i + tells + 1; j < seqs.length && moveOf(seqs[j]![1]); j++) moves.push(moveOf(seqs[j]![1])!);
      out.push(moves.length === 4 ? (moves.indexOf('S') === 1 ? 'C4a' : 'C4b') : moves.length === 2 ? 'C2' : tells === 1 ? 'C3f' : 'C3');
    }
  }
  return out;
}

/** In phase 2's fight (after the blink), hp held at `hp`, the player beside him: his attacks over `ticks`. */
function rotation(hp: number, ticks: number): { order: string[]; seqs: [number, number][] } {
  const r = drive('waves', 1700, 'waves', (x) => x.inst().phase === 2 && x.inst().stage === 'fight');
  const seqs = seqSpy(r);
  for (let t = 0; t < ticks; t++) {
    top(r);
    const b = r.inst().boss;
    if (b) {
      if (b.hp !== hp) r.ctx().setNpcHp(b, hp);
      r.ctx().placePlayer({ ...b.tile, x: b.tile.x - 1 });
    }
    r.tick();
  }
  return { order: units(seqs), seqs };
}

describe('Lowerniel Drakan phases 2 and 3 (recorded rules)', () => {
  it('runs his phase 2 list above 1500: three melees and a bolt, two melees and a fast combo, melee every 3 ticks', () => {
    const { order, seqs } = rotation(1700, 60);
    expect(order.slice(0, 11)).toEqual(['M', 'M', 'M', 'Mg', 'M', 'M', 'C2', 'M', 'M', 'M', 'Mg']);
    const starts = seqs.filter(([, s], i) => s === SEQ.melee || s === SEQ.magic || (s === SEQ.tell && seqs[i - 1]?.[1] !== SEQ.tell)).map(([t]) => t);
    const meleeTicks = seqs.filter(([, s]) => s === SEQ.melee).map(([t]) => t);
    for (const m of meleeTicks.slice(0, 4)) expect(starts.find((t) => t > m)! - m).toBe(3);
  });

  it('starts the below-1500 list on its first attack there, then the mid list, melee every 5 ticks (A, B, C 5 of 5)', () => {
    const { order } = rotation(1400, 110);
    expect(order.slice(0, 13)).toEqual(['M', 'C4a', 'M', 'C4b', 'M', 'M', 'C2', 'C3', 'C2', 'M', 'C4a', 'M', 'C4b']);
  });

  it('runs the below-1200 list: melee and a stab or swipe twice, then C3, C4, two melees and a C4', () => {
    const { order } = rotation(1100, 110);
    expect(order.slice(0, 9).map((u) => u.replace(/C4[ab]/, 'C4'))).toEqual(['M', 'S', 'M', 'S', 'C3', 'C4', 'M', 'M', 'C4']);
  });

  it('follows a stab with its two jabs 2 ticks after it in phase 2 (A, B, C: 10 of 10)', () => {
    const r = drive('waves', 1700, 'waves', (x) => x.inst().phase === 2 && x.inst().stage === 'fight');
    const b = r.inst().boss!;
    const t0 = r.ctx().now + 1;
    r.ctx().placePlayer({ ...b.tile, x: b.tile.x - 1 });
    r.inst().script = new Map([[t0, { attack: { kind: 'stab', facing: 512, hand: 'L' } as Attack }]]);
    const seqs = seqSpy(r);
    for (let t = 0; t < 12; t++) {
      top(r);
      r.tick();
    }
    const stab = seqs.find(([, s]) => s === SEQ.stab)![0];
    expect(stab).toBe(t0 + STAB_DELAY);
    expect(seqs.filter(([t]) => t > stab && t <= stab + 5)).toEqual([[stab + 2, SEQ.tell], [stab + 3, SEQ.ready], [stab + 4, SEQ.jabLeft], [stab + 5, SEQ.jabLeft]]);
  });

  it('runs the last stand list after phase 3 blinks out below 600 (A, C identical)', () => {
    const r = drive('lunges', 500, 'lunges', (x) => x.inst().stage === 'final');
    expect(r.inst().boss!.tile).toEqual(BLINK_TILE);
    const seqs = seqSpy(r);
    for (let t = 0; t < 90; t++) {
      top(r);
      const b = r.inst().boss;
      if (b) r.ctx().placePlayer({ ...b.tile, x: b.tile.x - 1 });
      r.tick();
    }
    expect(units(seqs).slice(0, 8).map((u) => u.replace(/C4[ab]/, 'C4'))).toEqual(['C3', 'M', 'C4', 'C4', 'C4', 'M', 'M', 'C4']);
  });

  it('ends phase 2 waves by his hp at the phase-out after strikes: 1800 or more another window, below it the blink', () => {
    // Below 1800: out, back at (16,9) 3 ticks later.
    const low = start({}, 5);
    const seqs = seqSpy(low);
    low.tick();
    low.inst().practice!('waves', low.ctx());
    let backAt = -1;
    for (let t = 0; t < 200 && backAt < 0; t++) {
      top(low);
      const b = low.inst().boss;
      if (b && low.inst().stage === 'waves') low.ctx().setNpcHp(b, 1799);
      low.tick();
      const nb = low.inst().boss;
      if (low.inst().stage === 'fight' && nb) backAt = low.ctx().now;
    }
    const outs = seqs.filter(([, s]) => s === SEQ.phaseOut).map(([t]) => t);
    expect(outs).toHaveLength(2);
    expect(backAt).toBe(outs[1]! + 3);
    expect(low.inst().boss!.tile).toEqual(BLINK_TILE);
    // 1800: another window, its first wave charging 8 ticks after the phase-out.
    const high = start({}, 5);
    const c = high.ctx();
    const charges: number[] = [];
    const real = c.projectileToTile.bind(c);
    c.projectileToTile = (p) => {
      if (p.spotAnimId === WAVE_PROJ.charge && p.startHeight === 155) charges.push(c.now);
      real(p);
    };
    const hseqs = seqSpy(high);
    high.tick();
    high.inst().practice!('waves', c);
    for (let t = 0; t < 140; t++) {
      top(high);
      const b = high.inst().boss;
      if (b && high.inst().stage === 'waves') c.setNpcHp(b, 1800);
      high.tick();
    }
    const hout = hseqs.filter(([, s]) => s === SEQ.phaseOut).map(([t]) => t);
    expect(high.inst().stage).toBe('waves');
    expect(charges).toContain(hout[1]! + 8);
  });

  it('punishes a clean combo after blood strikes with 80 on the next hit and leaves the tick after (A t630, C)', () => {
    const r = start({}, 5);
    const c = r.ctx();
    const seqs = seqSpy(r);
    r.tick();
    r.inst().practice!('waves', c);
    let strikes = 0, armed = -1;
    for (let t = 0; t < 260 && armed < 0; t++) {
      top(r);
      const b = r.inst().boss;
      if (b && r.inst().stage === 'waves') {
        c.setNpcHp(b, 1900);
        // Stand well away from him so no jab lands.
        const lx = b.tile.x - X0;
        c.placePlayer(tile(lx >= 8 ? lx - 8 : lx + 9, Math.max(0, Math.min(15, b.tile.y - Y0))));
      }
      r.tick();
      strikes = seqs.filter(([, s]) => s === SEQ.phaseIn).length;
      const tells = seqs.filter(([t, s], i) => s === SEQ.tell && seqs[i - 1]?.[1] !== SEQ.tell && t > 0);
      // The second strikes window's combo: armed a tick after its last jab (tell + 2 + 3).
      if (strikes === 2 && tells.length === 2 && c.now === tells[1]![0] + 6) armed = c.now;
    }
    expect(armed).toBeGreaterThan(0);
    const b = r.inst().boss!;
    const ctl = r.inst().controller(b)!;
    expect(ctl.modifyIncoming!(b, { source: { kind: 'player', pid: 0 }, style: 'melee', damage: 27 }, c)).toBe(PUNISH.later);
    expect(ctl.modifyIncoming!(b, { source: { kind: 'player', pid: 0 }, style: 'melee', damage: 60 }, c)).toBeLessThanOrEqual(PLAYER_CAP.max);
    const hitAt = c.now;
    r.tick();
    expect(seqs.filter(([, s]) => s === SEQ.phaseOut).map(([t]) => t)).toContain(hitAt + 1);
  });

  it('flies the blood strike bolts from 47 cycles after each spawn spot to 118..123, and does not heal on them', () => {
    const r = start({}, 5);
    const c = r.ctx();
    const flights: { id: number; start: number; end: number; slope: number; h: number; tick: number }[] = [];
    const real = c.projectile.bind(c);
    c.projectile = (p) => {
      flights.push({ id: p.spotAnimId, start: p.startCycle, end: p.endCycle, slope: p.slope, h: p.startHeight, tick: c.now });
      real(p);
    };
    r.tick();
    r.inst().practice!('waves', c);
    const reports: TickReport[] = [];
    for (let t = 0; t < 120 && flights.length === 0; t++) {
      top(r);
      reports.push(r.tick());
    }
    expect(flights.map((f) => [f.start, f.end])).toEqual(STRIKE.boltDelays.map((d, i) => [47 + d, STRIKE.boltEnd + i]));
    expect(flights.every((f) => (BOLT_PROJ as readonly number[]).includes(f.id) && f.slope === 127 && f.h === 0)).toBe(true);
    for (let t = 0; t < 6; t++) {
      top(r);
      reports.push(r.tick());
    }
    const landed = reports.flatMap((rep) => hits(rep, 'Drakan blood strike'));
    expect(landed.length).toBe(6);
    const heals = reports.slice(-6).flatMap((rep) => rep.events.filter((e) => e.kind === 'heal' && e.target.kind === 'npc'));
    expect(heals).toEqual([]);
  });

  it('flies a single blood bolt from 47 to 90 cycles (A t1763)', () => {
    const r = drive('waves', 1700, 'waves', (x) => x.inst().phase === 2 && x.inst().stage === 'fight');
    const c = r.ctx();
    const flights: [number, number][] = [];
    const real = c.projectile.bind(c);
    c.projectile = (p) => {
      flights.push([p.startCycle, p.endCycle]);
      real(p);
    };
    for (let t = 0; t < 40 && flights.length === 0; t++) {
      top(r);
      const b = r.inst().boss;
      if (b) r.ctx().placePlayer({ ...b.tile, x: b.tile.x - 1 });
      r.tick();
    }
    expect(flights).toEqual([[47, 90]]);
  });

  describe('a blood wave (A, B, C rolls and stands)', () => {
    /** Phase 2 opens at tick 2; its first wave (north, running south) steps 11 -> 8 at tick 24. */
    function wave(at: Tile, click?: Tile) {
      const r = start({}, 5);
      const c = r.ctx();
      const lanes: string[] = [];
      const real = c.projectileToTile.bind(c);
      c.projectileToTile = (p) => {
        if (p.spotAnimId === WAVE_PROJ.hit) lanes.push(`${c.now}:${p.sourceTile.x - X0}`);
        real(p);
      };
      r.tick();
      r.inst().practice!('waves', c);
      const reports: TickReport[] = [];
      for (let t = 2; t <= 25; t++) {
        top(r);
        if (t === 24) c.placePlayer(at);
        reports[t] = r.tick(t === 24 && click ? [walk(click.x, click.y)] : []);
      }
      return { reports, lanes, r };
    }
    const waveHits = (rep: TickReport) => hits(rep, 'Blood wave').length;

    it('hits a player standing 1 or 2 rows past the step start that tick', () => {
      const { reports, lanes } = wave(tile(5, 9));
      expect(waveHits(reports[24]!)).toBe(1);
      expect(lanes).toEqual(['24:5']);
    });

    it('stops on a player standing on the new front row and splats a tick later', () => {
      const { reports, lanes } = wave(tile(5, 8));
      expect([waveHits(reports[24]!), waveHits(reports[25]!)]).toEqual([0, 1]);
      expect(lanes).toEqual(['24:5']);
    });

    it('hits a roll that ends one row behind the front next tick, its lane stopping then', () => {
      const { reports, lanes, r } = wave(tile(5, 6), tile(5, 12));
      expect(r.engine.world.player.tile).toEqual(tile(5, 9));
      expect([waveHits(reports[24]!), waveHits(reports[25]!)]).toEqual([0, 1]);
      expect(lanes).toEqual(['25:5']);
    });

    it('lets a roll that ends two rows behind the front through', () => {
      const { reports, r } = wave(tile(5, 7), tile(5, 12));
      expect(r.engine.world.player.tile).toEqual(tile(5, 10));
      expect([waveHits(reports[24]!), waveHits(reports[25]!)]).toEqual([0, 0]);
    });
  });

  it('pops a flood pool on the first hit: one hit, nothing for standing on (B t31437, C t414)', () => {
    const r = start({}, 5);
    const c = r.ctx();
    const pops: string[] = [];
    const real = c.mapAnim.bind(c);
    c.mapAnim = (t, id, h, d, l) => {
      if (id === SPOT.poolPop) pops.push(`${t.x - X0},${t.y - Y0}`);
      real(t, id, h, d, l);
    };
    r.tick();
    r.inst().practice!('waves', c);
    let n = 0;
    for (let t = 2; t <= 23; t++) {
      top(r);
      if (t === 18) c.placePlayer(tile(13, 8));
      n += hits(r.tick(), 'Blood pool').length;
    }
    expect(n).toBe(1);
    expect(pops).toEqual(['13,8']);
  });

  describe('a lunge (A, B, C: 40 lunges)', () => {
    /** Phase 3 from tick 2, the player on local (8,8); at the image tick + 1 moved a tile east; `then` at T + 2. */
    function lunge(then?: (r: Run, striker: NpcState, anchor: Tile) => void) {
      const r = start({}, 5);
      const c = r.ctx();
      const spots: [number, number, number][] = [];
      const real = c.spotAnim.bind(c);
      c.spotAnim = (a, id, h, d, l) => {
        if (a.kind === 'npc') spots.push([a.index, id, d ?? 0]);
        real(a, id, h, d, l);
      };
      r.tick();
      r.inst().practice!('lunges', c);
      const P = tile(8, 8), P1 = tile(9, 8);
      let T = -1;
      const imgs = () => r.engine.world.npcs.filter((n) => n.spawn.npcId === NPC.afterimage && r.engine.world.npc(n.index) === n);
      for (let t = 0; t < 40 && T < 0; t++) {
        top(r);
        c.placePlayer(P);
        r.tick();
        if (imgs().length) T = c.now;
      }
      const shown = imgs();
      const atT = { shown, spots: spots.filter(([i]) => shown.some((n) => n.index === i)) };
      top(r);
      c.placePlayer(P1);
      r.tick();
      const striker = imgs().find((n) => !shown.includes(n))!;
      const from = striker.tile;
      then?.(r, striker, P1);
      top(r);
      const rep = r.tick();
      return { r, T, P, P1, atT, striker, from, rep };
    }

    it('shows three images sweeping 90 degrees round the player, wings by the turn, and two arm holders beside the last', () => {
      const { atT, P } = lunge();
      expect(atT.shown).toHaveLength(5);
      const off = (n: NpcState) => [n.tile.x - P.x, n.tile.y - P.y] as const;
      const wingOf = (n: NpcState) => atT.spots.find(([i, id]) => i === n.index && [SPOT.wingLeft, SPOT.wingRight, SPOT.wingBack].includes(id as 3882));
      const i1 = atT.shown.find((n) => wingOf(n)?.[2] === 5)!, i2 = atT.shown.find((n) => wingOf(n)?.[2] === 13)!, i3 = atT.shown.find((n) => wingOf(n)?.[2] === 21)!;
      const d1 = DIRS.findIndex(([x, y]) => x * 3 === off(i1)[0] && y * 3 === off(i1)[1]);
      const d2 = DIRS.findIndex(([x, y]) => x * 2 === off(i2)[0] && y * 2 === off(i2)[1]);
      const d3 = DIRS.findIndex(([x, y]) => x * 3 === off(i3)[0] && y * 3 === off(i3)[1]);
      expect(d1 % 2).toBe(0);
      const turn = (d2 - d1 + 8) % 8 === 1 ? 1 : -1;
      expect((d1 + 2 * turn + 8) % 8).toBe(d3);
      expect(wingOf(i1)![1]).toBe(turn > 0 ? SPOT.wingLeft : SPOT.wingRight);
      expect(wingOf(i3)![1]).toBe(SPOT.wingBack);
      const flank = atT.shown.filter((n) => ![i1, i2, i3].includes(n));
      expect(flank.map((n) => Math.max(Math.abs(n.tile.x - i3.tile.x), Math.abs(n.tile.y - i3.tile.y)))).toEqual([1, 1]);
      expect(atT.spots.filter(([i]) => flank.some((n) => n.index === i)).map(([, id, d]) => [id, d]).sort()).toEqual([[SPOT.callLeft, 21], [SPOT.callRight, 21]]);
    });

    it('anchors the striker on the player\'s tile a tick after the images and strikes a 3 x 5 strip toward it', () => {
      const { r, striker, from, P1, rep, T } = lunge();
      const dx = Math.sign(from.x - P1.x), dy = Math.sign(from.y - P1.y);
      expect(Math.abs(from.x - P1.x) + Math.abs(from.y - P1.y)).toBe(2);
      expect(r.ctx().now).toBe(T + 2);
      // It lunges onto that tile (an exact move of 10 cycles).
      expect(striker.tile).toEqual(P1);
      expect(r.inst().struck).toHaveLength(15);
      expect(r.inst().struck.some((t) => t.x === P1.x + 2 * dx && t.y === P1.y + 2 * dy)).toBe(true);
      expect(hits(rep, 'Drakan lunge')).toHaveLength(1);
    });

    it('still hits a player running out of the strip on the strike tick (B t34827, C t895)', () => {
      const { rep } = lunge((r, _s, P1) => r.ctx().walkPlayer({ ...P1, y: P1.y + 3 }, r.ctx().now + 1, true));
      expect(hits(rep, 'Drakan lunge')).toHaveLength(1);
    });

    it('misses a player who rolls out of the strip (17 of 17)', () => {
      const { rep, r } = lunge((rr, s, P1) => {
        const across = s.tile.x === P1.x ? { ...P1, x: P1.x + 3 } : { ...P1, y: P1.y + 3 };
        rr.tick([walk(across.x, across.y)]);
      });
      expect(r.engine.world.player.tile).not.toEqual(tile(9, 8));
      expect(hits(rep, 'Drakan lunge')).toHaveLength(0);
    });
  });

  it('dies into his post-combat form a tick after the kill and ends the fight 3 ticks after it (A t2471..2474)', () => {
    const r = start({}, 5);
    const seqs = seqSpy(r);
    r.tick();
    const b = bossOf(r);
    r.ctx().damageNpc(b, 3000, { kind: 'player', pid: 0 });
    const K = r.ctx().now;
    const rep1 = r.tick();
    expect(b.spawn.npcId).toBe(NPC.dead);
    expect(r.engine.snapshot().screenDarkness).toBe(255);
    expect(rep1.status).toBe('running');
    r.tick();
    const rep3 = r.tick();
    expect(r.ctx().now).toBe(K + 3);
    expect(rep3.status).toBe('won');
    expect(r.engine.world.npc(b.index) === b).toBe(false);
    expect(seqs.some(([, s]) => s === 14339)).toBe(false);
  });
});
