// Lowerniel Drakan on the real engine: each recorded timing pinned (docs/bosses/drakan.md).

import { describe, expect, it } from 'vitest';
import type { CombatEvent, EncounterContext, TickReport } from '../../shared';
import { HIT, NPC, PLAYER_CAP, SEQ, STAB_DELAY, SWIPE_DELAY, WAVES_FIRST, tile } from './data';
import { jabTiles, type Attack } from './fight';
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
    expect(WAVES_FIRST.length).toBe(21);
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
