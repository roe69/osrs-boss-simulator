import { describe, expect, it } from 'vitest';
import { angleTo, type ActorView, type Tile, type WorldSnapshot } from '../shared';
import { Motion, Mover, advance, cycleStep, inferSteps, moveSpeed, waypointDirection as stepDirection, type MoveSeqs, type MoverInfo } from './motion';

const SEQS: MoveSeqs = {
  stand: 808, walk: 819, back: 820, left: 821, right: 822, run: 824, runBack: -1, runLeft: -1, runRight: -1,
  turnLeft: 823, turnRight: 823,
};
const info = (over: Partial<MoverInfo> = {}): MoverInfo => ({ seqs: SEQS, turnSpeed: 32, rotates: true, action: () => null, ...over });
const npcSeqs: MoveSeqs = { ...SEQS, turnLeft: 901, turnRight: 902 };
const tile = (x: number, y: number): Tile => ({ x, y, plane: 0 });

/** One client cycle: the frame's movement, then the per-cycle logic. */
function tick(m: Mover, inf: MoverInfo, cycle: number, faceAngle: number, faceAt: [number, number] | null = null): void {
  advance(m, inf, 1, inf.action(cycle));
  cycleStep(m, inf, cycle, faceAt, faceAngle);
}

describe('turning', () => {
  it('turns 32 per cycle: 90 degrees in 16 cycles, snapping the last step', () => {
    const m = new Mover(64, 64, tile(0, 0), 0, SEQS.stand);
    for (let c = 1; c <= 15; c++) tick(m, info(), c, 512);
    expect(m.current).toBe(480);
    tick(m, info(), 16, 512);
    expect(m.current).toBe(512);
    const n = new Mover(64, 64, tile(0, 0), 0, SEQS.stand);
    tick(n, info(), 1, 40);
    expect(n.current).toBe(32);
    tick(n, info(), 2, 40);
    expect(n.current).toBe(40);
  });

  it('a half turn goes the positive way round, lower angles turn the negative way', () => {
    const m = new Mover(64, 64, tile(0, 0), 0, SEQS.stand);
    tick(m, info(), 1, 1024);
    expect(m.current).toBe(32);
    const n = new Mover(64, 64, tile(0, 0), 0, SEQS.stand);
    tick(n, info(), 1, 1536);
    expect(n.current).toBe(2016);
  });

  it('uses the def turn speed; 0 never turns', () => {
    const m = new Mover(64, 64, tile(0, 0), 0, SEQS.stand);
    tick(m, info({ turnSpeed: 64 }), 1, 512);
    expect(m.current).toBe(64);
    const z = new Mover(64, 64, tile(0, 0), 0, SEQS.stand);
    for (let c = 1; c <= 40; c++) tick(z, info({ turnSpeed: 0 }), c, 512);
    expect(z.current).toBe(0);
    expect(z.seq).toBe(SEQS.stand);
  });

  it('plays the turn seq while standing and still turning, by direction; not on the snapping cycle', () => {
    const inf = info({ seqs: npcSeqs });
    const r = new Mover(64, 64, tile(0, 0), 0, SEQS.stand);
    tick(r, inf, 1, 512);
    expect(r.seq).toBe(902);
    const l = new Mover(64, 64, tile(0, 0), 0, SEQS.stand);
    tick(l, inf, 1, 1536);
    expect(l.seq).toBe(901);
    const s = new Mover(64, 64, tile(0, 0), 0, SEQS.stand);
    tick(s, inf, 1, 20);
    expect(s.current).toBe(20);
    expect(s.seq).toBe(SEQS.stand);
  });
});

describe('directions and facing', () => {
  it('steps face one of 8 directions', () => {
    const at = (dx: number, dy: number): number => stepDirection(0, 0, dx, dy);
    expect([at(0, -1), at(-1, -1), at(-1, 0), at(-1, 1), at(0, 1), at(1, 1), at(1, 0), at(1, -1)]).toEqual([
      0, 256, 512, 768, 1024, 1280, 1536, 1792,
    ]);
    expect(at(0, 0)).toBe(-1);
  });

  it('truncates the angle like the client: player facing size-5 Sol gives the recorded fallback 703', () => {
    // docs/facing.md 1: player (1828,3103), Sol SW (1823,3103) size 5, centre (1825,3105).
    const px = 1828 * 128 + 64, py = 3103 * 128 + 64, sx = 1823 * 128 + 5 * 64, sy = 3103 * 128 + 5 * 64;
    expect(angleTo(px, py, sx, sy)).toBe(703);
  });

  it('a size-5 npc faces from its centre (Motion uses footprint centres)', () => {
    const motion = new Motion();
    const player = actor('p0', tile(1828, 3103), tile(1828, 3103), 1, null);
    const sol = actor('n1', tile(1823, 3103), tile(1823, 3103), 5, 'p0');
    const me = actor('p0', tile(1828, 3103), tile(1828, 3103), 1, 'n1');
    motion.update(snapshot(1, [player, sol]), 30, 0, 0, () => info());
    motion.update(snapshot(2, [me, sol]), 60, 0, 0, () => info());
    for (let c = 61; c <= 200; c++) motion.update(snapshot(2, [me, sol]), c, 0, 0, () => info());
    expect(motion.get('p0')!.current).toBe(703);
    expect(motion.get('n1')!.current).toBe(angleTo(1823 * 128 + 320, 3103 * 128 + 320, 1828 * 128 + 64, 3103 * 128 + 64));
  });
});

describe('walking', () => {
  it('walks a tile in 32 cycles at speed 4, faster with a queue, x2 running', () => {
    const m = new Mover(64, 64, tile(0, 0), 1536, SEQS.stand);
    m.push(192, 64, false, tile(1, 0));
    for (let c = 1; c <= 31; c++) tick(m, info(), c, 1536);
    expect(m.path.length).toBe(1);
    tick(m, info(), 32, 1536);
    expect(m.path.length).toBe(0);
    expect(m.x).toBe(192);
    const r = new Mover(64, 64, tile(0, 0), 1536, SEQS.stand);
    r.push(192, 64, true, tile(1, 0));
    expect(moveSpeed(r, info())).toBe(8);
    for (let k = 0; k < 3; k++) r.push(192 + 128 * (k + 1), 64, false, tile(2 + k, 0));
    expect(moveSpeed(r, info())).toBe(16);
  });

  it('walks at half speed while turning toward a new step (no entity faced)', () => {
    const m = new Mover(64, 64, tile(0, 0), 0, SEQS.stand);
    m.push(192, 64, false, tile(1, 0));
    cycleStep(m, info(), 1, null, 0);
    expect(m.target).toBe(1536);
    expect(m.current).not.toBe(1536);
    expect(moveSpeed(m, info())).toBe(2);
    m.facingEntity = true;
    expect(moveSpeed(m, info())).toBe(4);
  });

  it('picks the walk seq from target minus current: side walk while turning, forward once turned', () => {
    const m = new Mover(64, 64, tile(0, 0), 0, SEQS.stand);
    m.push(64, -64, false, tile(0, -1));
    // Facing an entity due west while stepping south: turns to 512, plays the right-hand side walk until turned.
    cycleStep(m, info(), 1, [-1e6, m.y], 0);
    expect(m.seq).toBe(SEQS.right);
    for (let c = 2; c <= 20; c++) tick(m, info(), c, 0, [-1e6, m.y]);
    expect(m.current).toBe(512);
    expect(m.seq).toBe(SEQS.walk);
  });

  it('turns at the corner of a two-tile run tick, not along the chord', () => {
    const motion = new Motion();
    const seen: number[] = [];
    motion.update(snapshot(1, [actor('p0', tile(10, 10), tile(10, 10), 1, null, 1280)]), 59.5, 0, 0, () => info());
    const run = snapshot(2, [actor('p0', tile(10, 10), tile(12, 11), 1, null, 1536, 'run')]);
    for (let c = 60; c <= 100; c++) {
      motion.update(run, c, 0, 0, () => info());
      seen.push(motion.get('p0')!.target);
    }
    expect(seen[1]).toBe(1280);
    expect(seen.at(-1)).toBe(1536);
    const m = motion.get('p0')!;
    expect([m.x, m.y]).toEqual([12 * 128 + 64, 11 * 128 + 64]);
  });

  it('an action seq that freezes movement holds the walk, then catches up at speed 8', () => {
    let playing = true;
    const inf = info({ action: () => (playing ? [10, 0, 0] : null) });
    const m = new Mover(64, 64, tile(0, 0), 1536, SEQS.stand);
    m.push(192, 64, false, tile(1, 0));
    m.push(320, 64, false, tile(2, 0));
    for (let c = 1; c <= 5; c++) tick(m, inf, c, 1536);
    expect(m.x).toBe(64);
    expect(m.held).toBe(5);
    expect(m.seq).toBe(SEQS.stand);
    playing = false;
    expect(moveSpeed(m, inf)).toBe(8);
  });

  it('walks the snapshot steps in order when given (straight then diagonal)', () => {
    const motion = new Motion();
    motion.update(snapshot(1, [actor('p0', tile(10, 10), tile(10, 10), 1, null, 1536)]), 59.5, 0, 0, () => info());
    const run = snapshot(2, [{ ...actor('p0', tile(10, 10), tile(12, 11), 1, null, 1280, 'run'), steps: [tile(11, 10), tile(12, 11)] }]);
    const seen: number[] = [];
    for (let c = 60; c <= 100; c++) {
      motion.update(run, c, 0, 0, () => info());
      seen.push(motion.get('p0')!.target);
    }
    expect(seen[1]).toBe(1536);
    expect(seen.at(-1)).toBe(1280);
  });

  it('instantTurn snaps the drawn orientation, without it the actor turns', () => {
    const motion = new Motion();
    motion.update(snapshot(1, [actor('n1', tile(5, 5), tile(5, 5), 1, null, 0)]), 30, 0, 0, () => info());
    motion.update(snapshot(2, [{ ...actor('n1', tile(5, 5), tile(5, 5), 1, null, 1024), instantTurn: true }]), 60, 0, 0, () => info());
    expect(motion.get('n1')!.current).toBe(1024);
    motion.update(snapshot(3, [actor('n1', tile(5, 5), tile(5, 5), 1, null, 512)]), 61, 0, 0, () => info());
    expect(motion.get('n1')!.current).toBe(1024 - 32);
  });

  it('an actor that comes in part way through a tick is aimed at what it faces at once, not on the next tick', () => {
    const motion = new Motion();
    const a = actor('p0', tile(10, 10), tile(10, 10), 1, null, 0);
    motion.update(snapshot(1, [a]), 30, 0, 0, () => info());
    // Same tick, a second actor east of the first, facing it, its own orientation toward the viewer (1024).
    const b = actor('p1', tile(14, 10), tile(14, 10), 1, 'p0', 1024);
    motion.update(snapshot(1, [a, b]), 40, 0, 0, () => info());
    expect(motion.get('p1')!.current).toBe(motion.get('p1')!.target);
    expect(motion.get('p1')!.current).toBe(angleTo(14 * 128 + 64, 10 * 128 + 64, 10 * 128 + 64, 10 * 128 + 64));
    expect(motion.get('p1')!.current).not.toBe(1024);
  });

  it('an npc with turn speed 0 keeps its own orientation when it comes in facing an actor, and never turns to it', () => {
    const motion = new Motion();
    const p = actor('p0', tile(12, 9), tile(12, 9), 1, null, 1024);
    // A 7x7 npc facing south (0) with the player south-east of it, as Duke Sucellus over a scene player.
    const n = actor('n0', tile(5, 10), tile(5, 10), 7, 'p0', 0);
    const fixed = (a: ActorView): MoverInfo => info(a.key === 'n0' ? { turnSpeed: 0 } : {});
    motion.update(snapshot(1, [p, n]), 30, 0, 0, fixed);
    expect(motion.get('n0')!.current).toBe(0);
    motion.update(snapshot(2, [p, { ...n, instantTurn: true }]), 60, 0, 0, fixed);
    for (let c = 61; c <= 120; c++) motion.update(snapshot(3, [p, n]), c, 0, 0, fixed);
    expect(motion.get('n0')!.current).toBe(0);
    expect(motion.get('n0')!.target).not.toBe(0);
  });

  it('infers run steps diagonal first', () => {
    expect(inferSteps(tile(0, 0), tile(2, 1))).toEqual([tile(1, 1), tile(2, 1)]);
    expect(inferSteps(tile(0, 0), tile(0, 2))).toEqual([tile(0, 1), tile(0, 2)]);
    expect(inferSteps(tile(0, 0), tile(3, 0))).toBeNull();
  });
});

function actor(key: string, prevTile: Tile, t: Tile, size: number, facing: string | null, orientation = 0, moveMode: ActorView['moveMode'] = 'none'): ActorView {
  return {
    key, kind: key.startsWith('p') ? 'player' : 'npc', name: key, combatLevel: 1, size, prevTile, tile: t,
    moveMode, orientation, facing, baseSeq: SEQS.stand, actionSeq: null, spotAnims: [], health: null,
    healthUntil: 0, overhead: null, dead: false, tint: null,
  } as ActorView;
}

function snapshot(tickNo: number, actors: ActorView[]): WorldSnapshot {
  return { tick: tickNo, actors } as unknown as WorldSnapshot;
}
