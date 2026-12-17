import { describe, expect, it } from 'vitest';
import { carryPoint, type ActorKey, type ActorView, type Tile } from '../shared';
import { clickActor, clickAttack, clickRoute, createClickPlayer, floorCollision, inQuad, uncarryPoint, CLICK_IDLE } from './stageClick';
import type { SceneFrame, StageScene } from './stageScene';

const T = (x: number, y: number): Tile => ({ x, y, plane: 0 });
const view = (tile: Tile, seq: number | null = null): ActorView => ({
  key: 'p1', kind: 'player', name: '', combatLevel: 0, size: 1, prevTile: tile, tile, moveMode: 'none', orientation: 0, facing: null,
  baseSeq: 808, actionSeq: seq === null ? null : { seqId: seq, startCycle: 0 }, spotAnims: [], health: null, healthUntil: 0, overhead: null, dead: false, tint: null,
});
/** A scene player whose 'me' stands where `at(t)` says and swings seq 390 every 4 ticks. */
const fake = (at: (t: number) => Tile) => {
  let calls = 0;
  return {
    keys: new Map<string, ActorKey>([['me', 'p1'], ['boss', 'n0']]),
    frame(t: number): SceneFrame {
      calls++;
      return {
        tick: t, actors: [view(at(t), t % 4 === 0 ? 390 : null)], projectiles: [], mapAnims: [], locs: [], objs: [], sprites: [], marks: [], splats: [], bars: [],
        ground: null, crowd: null, boss: { actionSeq: null, spotAnims: [], facing: null, move: null, form: null, hidden: false },
      };
    },
    begin() {},
    bind() {},
    get calls() { return calls; },
  };
};
const mine = (f: SceneFrame): ActorView => f.actors.find((a) => a.key === 'p1')!;
const open = (): boolean => true;

describe('clickActor', () => {
  it('is the only player of a scene without a crowd', () => {
    expect(clickActor({ actors: [{ id: 'me', at: [0, 0], player: [] }, { id: 'pet', at: [1, 0], npc: 1 }] })).toBe('me');
    expect(clickActor({ actors: [{ id: 'a', at: [0, 0], player: [] }, { id: 'b', at: [1, 0], player: [] }] })).toBeNull();
    expect(clickActor({ actors: [{ id: 'me', at: [0, 0], player: [] }], crowd: {} as never })).toBeNull();
    expect(clickActor({ actors: [{ id: 'npc', at: [0, 0], npc: 1 }] })).toBeNull();
  });
});

describe('clickRoute', () => {
  it('walks a tile a step to the clicked tile', () => {
    const r = clickRoute(floorCollision(open), T(0, 0), { kind: 'tile', x: 4, y: 2 });
    expect(r.at(-1)).toEqual(T(4, 2));
    expect(r).toHaveLength(4);
    let p = T(0, 0);
    for (const t of r) {
      expect(Math.max(Math.abs(t.x - p.x), Math.abs(t.y - p.y))).toBe(1);
      p = t;
    }
  });
  it('goes round what is not floor, and round a blocked footprint', () => {
    const wall = (x: number, y: number): boolean => !(x === 2 && y > -5 && y < 5);
    const r = clickRoute(floorCollision(wall, [{ x: 0, y: 3, plane: 0, size: 3 }]), T(0, 0), { kind: 'tile', x: 4, y: 0 });
    expect(r.at(-1)).toEqual(T(4, 0));
    expect(r.every((t) => wall(t.x, t.y) && !(t.x >= 0 && t.x < 3 && t.y >= 3 && t.y < 6))).toBe(true);
    expect(r.length).toBeGreaterThan(4);
  });
});

describe('click control', () => {
  it('walks there, pauses the script, then walks back and hands him back', () => {
    const base = fake(() => T(0, 0));
    const p = createClickPlayer(base, { id: 'me', stride: 1, walk: open, boss: null, attack: null });
    expect(mine(p.frame(9)).tile).toEqual(T(0, 0));
    expect(p.click(10, { tile: T(3, 0) })).toBe(true);
    expect(mine(p.frame(10)).tile).toEqual(T(0, 0));
    expect(mine(p.frame(11))).toMatchObject({ tile: T(1, 0), prevTile: T(0, 0), moveMode: 'walk', actionSeq: null });
    expect(mine(p.frame(13)).tile).toEqual(T(3, 0));
    // Idle on the clicked tile: the script's seq (tick 16) does not play.
    for (let t = 14; t <= 13 + CLICK_IDLE; t++) expect(mine(p.frame(t))).toMatchObject({ tile: T(3, 0), moveMode: 'none', actionSeq: null });
    expect(p.released(18)).toBe(false);
    // Back over 3 ticks, then the scene's own frame again.
    expect(mine(p.frame(19)).tile).toEqual(T(2, 0));
    expect(mine(p.frame(21)).tile).toEqual(T(0, 0));
    expect(p.released(21)).toBe(true);
    expect(mine(p.frame(24)).actionSeq?.seqId).toBe(390);
  });

  it('gives the same frames asked out of order', () => {
    const a = createClickPlayer(fake((t) => T(Math.floor(t / 2), 0)), { id: 'me', stride: 2, walk: open, boss: null, attack: null });
    const b = createClickPlayer(fake((t) => T(Math.floor(t / 2), 0)), { id: 'me', stride: 2, walk: open, boss: null, attack: null });
    a.click(10, { tile: T(-4, 3) });
    b.click(10, { tile: T(-4, 3) });
    const fwd = Array.from({ length: 40 }, (_, i) => mine(a.frame(10 + i)).tile);
    const back = Array.from({ length: 40 }, (_, i) => mine(b.frame(49 - i)).tile).reverse();
    expect(back).toEqual(fwd);
  });

  it('catches up with a scene that walks on, never jumping, and is handed back', () => {
    const at = (t: number): Tile => T(Math.floor(t / 2), 0);
    const p = createClickPlayer(fake(at), { id: 'me', stride: 2, walk: open, boss: null, attack: null });
    p.click(10, { tile: T(0, 6) });
    let prev = mine(p.frame(10)).tile;
    for (let t = 11; t < 80; t++) {
      const now = mine(p.frame(t)).tile;
      expect(Math.max(Math.abs(now.x - prev.x), Math.abs(now.y - prev.y))).toBeLessThanOrEqual(2);
      prev = now;
    }
    expect(p.released(80)).toBe(true);
    expect(mine(p.frame(80)).tile).toEqual(at(80));
  });

  it('a new click replaces the order from where he stands', () => {
    const p = createClickPlayer(fake(() => T(0, 0)), { id: 'me', stride: 1, walk: open, boss: null, attack: null });
    p.click(10, { tile: T(5, 0) });
    p.click(12, { tile: T(2, 3) });
    expect(mine(p.frame(12)).tile).toEqual(T(2, 0));
    expect(mine(p.frame(15)).tile).toEqual(T(2, 3));
  });

  it('ignores a click off the floor', () => {
    const p = createClickPlayer(fake(() => T(0, 0)), { id: 'me', stride: 1, walk: (x) => x < 3, boss: null, attack: null });
    expect(p.click(10, { tile: T(5, 0) })).toBe(false);
    expect(p.released(12)).toBe(true);
  });

  it('attacks what the scene has him attack: into reach, facing it, swinging', () => {
    const scene: Pick<StageScene, 'steps'> = {
      steps: [{ at: 0, actor: 'me', seq: 390 }, { at: 1, actor: 'boss', by: 'me', hit: { amount: 3 } }, { at: 4, actor: 'me', seq: 390 }, { at: 5, actor: 'boss', by: 'me', hit: { amount: 3 } }],
    };
    const attack = clickAttack(scene, 'me');
    expect(attack).toMatchObject({ seq: 390, ranged: false, speed: 4 });
    const p = createClickPlayer(fake(() => T(0, 0)), { id: 'me', stride: 1, walk: open, boss: { x: 5, y: 0, plane: 0, size: 3 }, attack });
    expect(p.attackable('n0')).toBe(true);
    expect(p.attackable('p1')).toBe(false);
    expect(p.click(10, { target: 'n0' })).toBe(true);
    expect(mine(p.frame(14))).toMatchObject({ tile: T(4, 0), moveMode: 'walk' });
    expect(mine(p.frame(15))).toMatchObject({ tile: T(4, 0), facing: 'n0', actionSeq: { seqId: 390, startCycle: 15 * 30 } });
    expect(mine(p.frame(19)).actionSeq?.startCycle).toBe(19 * 30);
  });
});

describe('carry and quads', () => {
  it('uncarryPoint undoes carryPoint', () => {
    const c = { from: { x: 10, y: 20 }, to: { x: 13, y: 18 }, turn: 0.6 };
    const [x, y] = carryPoint(c, 14.25, 22.5);
    const [ux, uy] = uncarryPoint(c, x, y);
    expect(ux).toBeCloseTo(14.25, 9);
    expect(uy).toBeCloseTo(22.5, 9);
  });
  it('inQuad', () => {
    const q = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 12, y: 8 }, { x: -2, y: 8 }];
    expect(inQuad(q, 5, 4)).toBe(true);
    expect(inQuad(q, 11.9, 1)).toBe(false);
    expect(inQuad([...q].reverse(), 5, 4)).toBe(true);
  });
});
