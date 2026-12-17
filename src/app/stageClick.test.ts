import { describe, expect, it } from 'vitest';
import { carryPoint, type ActorKey, type ActorView, type Area, type Tile } from '../shared';
import {
  clickAttack, clickCombat, clickRoute, createClickPlayer, floorCollision, inQuad, inReach, reachRoute, resumePlan, uncarryPoint,
  type ClickAttack,
} from './stageClick';
import type { SceneFrame, StageScene } from './stageScene';

const T = (x: number, y: number): Tile => ({ x, y, plane: 0 });
const view = (tile: Tile, seq: number | null = null): ActorView => ({
  key: 'p1', kind: 'player', name: '', combatLevel: 0, size: 1, prevTile: tile, tile, moveMode: 'none', orientation: 0, facing: null,
  baseSeq: 808, actionSeq: seq === null ? null : { seqId: seq, startCycle: 0 }, spotAnims: [], health: null, healthUntil: 0, overhead: null, dead: false, tint: null,
});
/** A scene player whose 'me' stands where `at(t)` says and swings seq 390 every 4 ticks. */
const fake = (at: (t: number) => Tile) => ({
  keys: new Map<string, ActorKey>([['me', 'p1'], ['boss', 'n0']]),
  frame(t: number): SceneFrame {
    return {
      tick: t, actors: [view(at(t), t % 4 === 0 ? 390 : null)], projectiles: [], mapAnims: [], locs: [], objs: [], sprites: [], marks: [], splats: [], bars: [],
      ground: null, crowd: null, boss: { actionSeq: null, spotAnims: [], facing: null, move: null, form: null, hidden: false },
    };
  },
  begin() {},
  bind() {},
});
const mine = (f: SceneFrame): ActorView => f.actors.find((a) => a.key === 'p1')!;
const open = (): boolean => true;
const BOSS: Area = { x: 5, y: 0, plane: 0, size: 3 };
const MELEE: ClickAttack = { seq: 390, ranged: false, speed: 4, targets: ['boss'] };
const fightScene: Pick<StageScene, 'actors' | 'steps' | 'crowd'> = {
  actors: [{ id: 'me', at: [0, 0], player: [] }],
  steps: [{ at: 0, actor: 'me', seq: 390 }, { at: 1, actor: 'boss', by: 'me', hit: { amount: 3 } }, { at: 4, actor: 'me', seq: 390 }, { at: 5, actor: 'boss', by: 'me', hit: { amount: 3 } }],
};
const swingTicks = (p: { frame(t: number): SceneFrame }, from: number, to: number): number[] => {
  const out = new Set<number>();
  for (let t = from; t <= to; t++) {
    const s = mine(p.frame(t)).actionSeq;
    if (s && s.startCycle === t * 30) out.add(t);
  }
  return [...out];
};

describe('clickCombat', () => {
  it('is a scene whose one player attacks something on the stage', () => {
    expect(clickCombat(fightScene, false)).toMatchObject({ id: 'me', attack: { seq: 390, speed: 4, targets: ['boss'] } });
  });
  it('is not a skilling, crowd, several-player or empty-stage scene', () => {
    // Skilling: a looping seq, no hits by him, no projectile.
    const skill = { actors: [{ id: 'me', at: [0, 0] as [number, number], player: [] }], steps: [{ at: 0, actor: 'me', seq: 879 }, { at: 4, actor: 'me', seq: 879 }] };
    expect(clickCombat(skill, false)).toBeNull();
    expect(clickCombat({ ...fightScene, crowd: {} as never }, false)).toBeNull();
    expect(clickCombat({ ...fightScene, actors: [...fightScene.actors!, { id: 'b', at: [1, 0], player: [] }] }, false)).toBeNull();
    expect(clickCombat({ actors: [], steps: [] }, false)).toBeNull();
    // Empty stage: the boss is not there, so his only target is gone.
    expect(clickCombat(fightScene, true)).toBeNull();
  });
  it('on an empty stage a scene npc he fights still makes it a fight', () => {
    const s: Pick<StageScene, 'actors' | 'steps'> = {
      actors: [{ id: 'me', at: [0, 0], player: [] }, { id: 'maggot', at: [3, 0], npc: 1 }],
      steps: [{ at: 0, actor: 'me', seq: 390 }, { at: 1, actor: 'maggot', by: 'me', hit: { amount: 1 } }],
    };
    expect(clickCombat(s, true)?.attack.targets).toEqual(['maggot']);
  });
  it('a ranged swing carries its projectile', () => {
    const a = clickAttack({ steps: [{ at: 0, actor: 'me', seq: 426, projectile: { id: 1120, to: 'boss', ticks: 2, slope: 10 } }] }, 'me');
    expect(a).toMatchObject({ ranged: true, shot: { id: 1120, cycles: 60, slope: 10, delay: 0 } });
    // The shot on its own step of the same tick.
    const b = clickAttack({ steps: [{ at: 2, actor: 'me', seq: 1167, spot: { id: 1546, height: 92 } }, { at: 2, actor: 'me', projectile: { id: 1547, to: 'boss', ticks: 3, delay: 51, cycles: 76 } }] }, 'me');
    expect(b).toMatchObject({ seq: 1167, ranged: true, shot: { id: 1547, delay: 51, cycles: 76 }, spot: { id: 1546, height: 92 } });
  });
});

describe('paths', () => {
  it('walks a tile a step to the clicked tile', () => {
    const r = clickRoute(floorCollision(open), T(0, 0), { kind: 'tile', x: 4, y: 2 });
    expect(r.at(-1)).toEqual(T(4, 2));
    expect(r).toHaveLength(4);
  });
  it('never crosses a blocked tile: round a wall and a footprint', () => {
    const wall = (x: number, y: number): boolean => !(x === 2 && y > -5 && y < 5);
    const col = floorCollision(wall, [{ x: 0, y: 3, plane: 0, size: 3 }]);
    const r = clickRoute(col, T(0, 0), { kind: 'tile', x: 4, y: 0 });
    expect(r.at(-1)).toEqual(T(4, 0));
    let p = T(0, 0);
    for (const t of r) {
      expect(Math.max(Math.abs(t.x - p.x), Math.abs(t.y - p.y))).toBe(1);
      expect(col.canStep({ ...p, size: 1 }, t.x - p.x, t.y - p.y)).toBe(true);
      p = t;
    }
    expect(r.length).toBeGreaterThan(4);
  });
  it('a click on a blocked tile walks to the nearest reachable tile toward it', () => {
    // A lava pool x 4..8: clicking its middle stops on its west edge.
    const lava = (x: number, y: number): boolean => !(x >= 4 && x <= 8 && y >= -2 && y <= 2);
    const r = clickRoute(floorCollision(lava), T(0, 0), { kind: 'tile', x: 6, y: 0 });
    expect(r.at(-1)).toEqual(T(3, 0));
    expect(r.every((t) => lava(t.x, t.y))).toBe(true);
  });
  it('nothing reachable: no walk', () => {
    const boxed = (x: number, y: number): boolean => x === 0 && y === 0;
    expect(clickRoute(floorCollision(boxed), T(0, 0), { kind: 'tile', x: 5, y: 0 })).toEqual([]);
  });
  it('reach: melee a side tile, ranged within 7 and not under', () => {
    expect(inReach(T(4, 1), BOSS, 1)).toBe(true);
    expect(inReach(T(4, 3), BOSS, 1)).toBe(false);
    expect(inReach(T(-2, 1), BOSS, 7)).toBe(true);
    expect(inReach(T(-3, 1), BOSS, 7)).toBe(false);
    expect(inReach(T(6, 1), BOSS, 7)).toBe(false);
    const col = floorCollision(open, [BOSS]);
    expect(reachRoute(col, T(-10, 1), BOSS, 7).at(-1)).toEqual(T(-2, 1));
    expect(inReach(reachRoute(col, T(0, 8), BOSS, 1).at(-1)!, BOSS, 1)).toBe(true);
  });
  it('resume plan: back into reach of the first target on the stage', () => {
    const col = floorCollision(open, [BOSS]);
    const p = resumePlan(col, T(0, 1), [{ id: 'boss', area: null }, { id: 'add', area: { x: 0, y: 5, plane: 0, size: 1 } }], 1);
    expect(p?.target).toBe('add');
    expect(inReach(p!.route.at(-1)!, { x: 0, y: 5, plane: 0, size: 1 }, 1)).toBe(true);
    expect(resumePlan(col, T(4, 1), [{ id: 'boss', area: BOSS }], 1)).toEqual({ target: 'boss', route: [] });
    expect(resumePlan(col, T(0, 0), [{ id: 'boss', area: null }], 1)).toBeNull();
  });
});

describe('click control', () => {
  it('walks there, then walks back into reach and keeps attacking (never back to the scripted tile)', () => {
    const p = createClickPlayer(fake(() => T(4, 1)), { id: 'me', stride: 1, walk: open, boss: BOSS, attack: MELEE });
    expect(p.click(10, { tile: T(0, 1) })).toBe(true);
    expect(mine(p.frame(11))).toMatchObject({ tile: T(3, 1), moveMode: 'walk', actionSeq: null });
    expect(mine(p.frame(14)).tile).toEqual(T(0, 1));
    // Then straight back beside the boss and swinging on his speed, for good.
    expect(mine(p.frame(15)).moveMode).toBe('walk');
    const at = mine(p.frame(18));
    expect(inReach(at.tile, BOSS, 1)).toBe(true);
    const sw = swingTicks(p, 15, 60);
    expect(sw.length).toBeGreaterThan(8);
    for (let i = 1; i < sw.length; i++) expect(sw[i]! - sw[i - 1]!).toBe(4);
    expect(mine(p.frame(60))).toMatchObject({ facing: 'n0', moveMode: 'none' });
    expect(inReach(mine(p.frame(60)).tile, BOSS, 1)).toBe(true);
  });

  it('a walk that stays in reach keeps his rhythm', () => {
    const p = createClickPlayer(fake(() => T(4, 1)), { id: 'me', stride: 1, walk: open, boss: BOSS, attack: MELEE });
    p.click(10, { target: 'n0' });
    p.click(12, { tile: T(4, 2) });
    const sw = swingTicks(p, 10, 30);
    expect(sw[0]).toBe(10);
    for (let i = 1; i < sw.length; i++) expect(sw[i]! - sw[i - 1]!).toBe(4);
    expect(mine(p.frame(30)).tile).toEqual(T(4, 2));
  });

  it('a click on a blocked tile walks to the nearest floor tile toward it, never onto it', () => {
    const floor = (x: number): boolean => x < 3;
    const p = createClickPlayer(fake(() => T(0, 0)), { id: 'me', stride: 1, walk: floor, boss: null, attack: { ...MELEE, targets: [] } });
    expect(p.click(10, { tile: T(5, 0) })).toBe(true);
    for (let t = 10; t < 30; t++) expect(floor(mine(p.frame(t)).tile.x)).toBe(true);
    expect(mine(p.frame(14)).tile).toEqual(T(2, 0));
  });

  it('gives the same frames asked out of order', () => {
    const mk = () => createClickPlayer(fake((t) => T(Math.floor(t / 2), 0)), { id: 'me', stride: 2, walk: open, boss: BOSS, attack: MELEE });
    const a = mk(), b = mk();
    a.click(10, { tile: T(-4, 3) });
    b.click(10, { tile: T(-4, 3) });
    const fwd = Array.from({ length: 40 }, (_, i) => mine(a.frame(10 + i)));
    const back = Array.from({ length: 40 }, (_, i) => mine(b.frame(49 - i))).reverse();
    expect(back.map((v) => [v.tile, v.actionSeq])).toEqual(fwd.map((v) => [v.tile, v.actionSeq]));
  });

  it('a new click replaces the order from where he stands', () => {
    const p = createClickPlayer(fake(() => T(0, 0)), { id: 'me', stride: 1, walk: open, boss: null, attack: { ...MELEE, targets: [] } });
    p.click(10, { tile: T(5, 0) });
    p.click(12, { tile: T(2, 3) });
    expect(mine(p.frame(12)).tile).toEqual(T(2, 0));
    expect(mine(p.frame(15)).tile).toEqual(T(2, 3));
  });

  it('attack: into reach, facing it, swinging; ranged fires his projectile', () => {
    const p = createClickPlayer(fake(() => T(0, 0)), { id: 'me', stride: 1, walk: open, boss: BOSS, attack: MELEE });
    expect(p.attackable('n0')).toBe(true);
    expect(p.attackable('p1')).toBe(false);
    expect(p.click(10, { target: 'n0' })).toBe(true);
    expect(mine(p.frame(14))).toMatchObject({ tile: T(4, 0), moveMode: 'walk' });
    expect(mine(p.frame(15))).toMatchObject({ tile: T(4, 0), facing: 'n0', actionSeq: { seqId: 390, startCycle: 15 * 30 } });
    expect(mine(p.frame(19)).actionSeq?.startCycle).toBe(19 * 30);

    const bow: ClickAttack = { seq: 426, ranged: true, speed: 5, targets: ['boss'], shot: { id: 1120, delay: 0, cycles: 60, startHeight: 40, endHeight: 30, slope: 10, progress: 64 } };
    const r = createClickPlayer(fake(() => T(-20, 1)), { id: 'me', stride: 1, walk: open, boss: BOSS, attack: bow, scale: 2 });
    r.click(10, { target: 'n0' });
    const f = r.frame(30);
    const v = mine(f);
    expect(inReach(v.tile, BOSS, 7)).toBe(true);
    const shots = f.projectiles.filter((s) => s.source === 'p1');
    expect(shots.length).toBeGreaterThan(0);
    expect(shots[0]).toMatchObject({ spotAnimId: 1120, target: 'n0', startHeight: 80, endHeight: 30, progress: 128 });
  });

  it('follows the boss when it moves off', () => {
    const base = fake(() => T(4, 1));
    const moving = {
      ...base,
      frame(t: number): SceneFrame {
        const f = base.frame(t);
        return t >= 20 ? { ...f, boss: { ...f.boss, move: { tile: T(5, 6), prevTile: T(5, 6), moveMode: 'none' } } } : f;
      },
    };
    const p = createClickPlayer(moving, { id: 'me', stride: 1, walk: open, boss: BOSS, attack: MELEE });
    p.click(10, { target: 'n0' });
    expect(inReach(mine(p.frame(40)).tile, { ...T(5, 6), size: 3 }, 1)).toBe(true);
    expect(swingTicks(p, 32, 40).length).toBeGreaterThan(0);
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
