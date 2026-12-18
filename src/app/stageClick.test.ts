import { describe, expect, it } from 'vitest';
import { carryPoint, type ActorKey, type ActorView, type Area, type ProjectileView, type Tile } from '../shared';
import { CLICK_PAUSE, clickAttack, clickCombat, clickRoute, createClickPlayer, floorCollision, inQuad, uncarryPoint, type ClickAttack } from './stageClick';
import { SCENE_LIMITS, SCENE_NPC_KEY, type SceneFrame, type StageScene } from './stageScene';

const T = (x: number, y: number): Tile => ({ x, y, plane: 0 });
const view = (key: ActorKey, tile: Tile, prevTile: Tile, seq: number | null = null, kind: 'player' | 'npc' = 'player'): ActorView => ({
  key, kind, name: '', combatLevel: 0, size: 1, prevTile, tile, moveMode: prevTile.x === tile.x && prevTile.y === tile.y ? 'none' : 'walk', orientation: 0,
  facing: kind === 'player' ? 'n0' : 'p1', baseSeq: 808, actionSeq: seq === null ? null : { seqId: seq, startCycle: 0 }, spotAnims: [], health: null,
  healthUntil: 0, overhead: null, dead: false, tint: null,
});
/** His shot step is step 2 of the scene below: its projectile ids are SCENE_NPC_KEY + loop * steps + 2. */
const SHOT_STEP = 2;
const scene: Pick<StageScene, 'actors' | 'steps' | 'crowd'> = {
  actors: [{ id: 'me', at: [0, 0], player: [] }, { id: 'pet', at: [0, -1], npc: 1, follows: 'me' }],
  steps: [
    { at: 0, actor: 'me', seq: 390 }, { at: 1, actor: 'boss', by: 'me', hit: { amount: 3 } },
    { at: 0, actor: 'me', projectile: { id: 1120, to: 'boss', ticks: 2 } },
  ],
};
/**
 * A scene player: 'me' stands where `at(t)` says and swings seq 390 (with a shot from his tile, as an actor with
 * moves fires: no source key) every 4 ticks; his pet stands south of where he stood the tick before.
 */
const fake = (at: (t: number) => Tile) => ({
  keys: new Map<string, ActorKey>([['me', 'p1'], ['pet', 'n1'], ['boss', 'n0']]),
  frame(t: number): SceneFrame {
    const me = at(t), pet = (u: number) => ({ ...at(u - 1), y: at(u - 1).y - 1 });
    const swing = Math.floor(t / 4) * 4;
    const shots: ProjectileView[] = t - swing <= 2 ? [{
      id: SCENE_NPC_KEY + swing * SCENE_LIMITS.steps + SHOT_STEP, spotAnimId: 1120, source: null, sourceTile: at(swing), target: 'n0', targetTile: T(5, 0),
      startCycle: swing * 30, endCycle: swing * 30 + 60, startHeight: 40, endHeight: 30, slope: 16, progress: 64,
    }] : [];
    return {
      tick: t, actors: [view('p1', me, at(t - 1), t === swing ? 390 : null), { ...view('n1', pet(t), pet(t - 1), null, 'npc') }],
      projectiles: shots, mapAnims: [], locs: [], objs: [], sprites: [], marks: [], splats: [], bars: [],
      ground: null, crowd: null, boss: { actionSeq: null, spotAnims: [], facing: null, move: null, form: null, hidden: false },
    };
  },
  begin() {},
  bind() {},
});
const actor = (f: SceneFrame, k: ActorKey): ActorView => f.actors.find((a) => a.key === k)!;
const mine = (f: SceneFrame): ActorView => actor(f, 'p1');
const open = (): boolean => true;
const BOSS: Area = { x: 5, y: 0, plane: 0, size: 3 };
const MELEE: ClickAttack = { seq: 390, ranged: false, speed: 4, targets: ['boss'] };
const opts = (o: Partial<Parameters<typeof createClickPlayer>[1]> = {}) => ({ id: 'me', stride: 1, walk: open, boss: BOSS, attack: MELEE, scene, ...o });
const fightScene: Pick<StageScene, 'actors' | 'steps' | 'crowd'> = {
  actors: [{ id: 'me', at: [0, 0], player: [] }],
  steps: [{ at: 0, actor: 'me', seq: 390 }, { at: 1, actor: 'boss', by: 'me', hit: { amount: 3 } }, { at: 4, actor: 'me', seq: 390 }, { at: 5, actor: 'boss', by: 'me', hit: { amount: 3 } }],
};
const same = (a: Tile, b: Tile): boolean => a.x === b.x && a.y === b.y;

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
});

describe('click control', () => {
  // The scene walks him back and forth between (0, 0) and (2, 0), a tile a tick, and swings every 4 ticks.
  const zigzag = (t: number): Tile => T([0, 1, 2, 1][((t % 4) + 4) % 4]!, 0);

  it('walks there, stands, runs back and the scene plays on as scripted', () => {
    const b = fake(zigzag);
    const p = createClickPlayer(b, opts());
    expect(p.click(10, { tile: T(-3, 4) })).toBe(true);
    // The click tick is still the scene's; he sets off the tick after, a tile a tick.
    expect(mine(p.frame(10)).tile).toEqual(zigzag(10));
    expect(mine(p.frame(11))).toMatchObject({ prevTile: zigzag(10), moveMode: 'walk', actionSeq: null });
    expect(mine(p.frame(11)).tile.x).toBe(1);
    let arrived = 11;
    while (!same(mine(p.frame(arrived)).tile, T(-3, 4))) arrived++;
    // Stands a moment, facing the boss.
    for (let t = arrived + 1; t <= arrived + CLICK_PAUSE; t++) expect(mine(p.frame(t))).toMatchObject({ tile: T(-3, 4), moveMode: 'none', facing: 'n0' });
    expect(mine(p.frame(arrived + CLICK_PAUSE + 1)).moveMode).toBe('run');
    // Back on the scene's tile, then the scene's own views again.
    let back = arrived + CLICK_PAUSE + 1;
    while (!same(mine(p.frame(back)).tile, zigzag(back))) back++;
    expect(back).toBeLessThan(arrived + 12);
    for (let t = back + 1; t < back + 12; t++) {
      const v = mine(p.frame(t)), s = mine(b.frame(t));
      expect([v.tile, v.prevTile, v.moveMode]).toEqual([s.tile, s.prevTile, s.moveMode]);
      if (s.actionSeq && s.actionSeq.startCycle > back * 30) expect(v.actionSeq).toEqual(s.actionSeq);
    }
  });

  it('never jumps: every drawn tile starts where the last tick ended, his and his pet\'s', () => {
    const p = createClickPlayer(fake(zigzag), opts({ stride: 2 }));
    p.click(10, { tile: T(-6, 5) });
    p.click(14, { tile: T(4, 6) });
    for (let t = 11; t < 60; t++) {
      const f = p.frame(t), g = p.frame(t - 1);
      for (const k of ['p1', 'n1'] as const) {
        const v = actor(f, k);
        expect(v.prevTile, `${k} tick ${t}`).toEqual(actor(g, k).tile);
        expect(Math.max(Math.abs(v.tile.x - v.prevTile.x), Math.abs(v.tile.y - v.prevTile.y))).toBeLessThanOrEqual(2);
      }
    }
  });

  it('his pet follows him, not the tile the scene has him on, and goes back too', () => {
    const b = fake(zigzag);
    const p = createClickPlayer(b, opts());
    p.click(10, { tile: T(-4, 6) });
    for (let t = 12; t < 18; t++) {
      const me = mine(p.frame(t)), pet = actor(p.frame(t), 'n1');
      // On the tile he left the tick before, or still on its way there.
      expect(Math.max(Math.abs(pet.tile.x - me.prevTile.x), Math.abs(pet.tile.y - me.prevTile.y))).toBeLessThanOrEqual(1);
    }
    for (let t = 40; t < 50; t++) expect(actor(p.frame(t), 'n1')).toEqual(actor(b.frame(t), 'n1'));
  });

  it('no scripted shot or swing of his while he is away', () => {
    const b = fake(zigzag);
    const p = createClickPlayer(b, opts());
    p.click(10, { tile: T(-4, 6) });
    const away: number[] = [];
    for (let t = 11; t < 60; t++) {
      if (!same(mine(p.frame(t)).tile, mine(b.frame(t)).tile)) away.push(t);
      for (const q of p.frame(t).projectiles) expect(away.includes(q.startCycle / 30), `shot at ${q.startCycle / 30}`).toBe(false);
      const s = mine(p.frame(t)).actionSeq;
      if (s) expect(away.includes(s.startCycle / 30)).toBe(false);
    }
    expect(away.length).toBeGreaterThan(8);
    // Before the click and after he is back the scene's shots fly.
    expect(p.frame(8).projectiles).toHaveLength(1);
    expect(p.frame(56).projectiles).toHaveLength(1);
  });

  it('a click on a blocked tile walks to the nearest floor tile toward it, never onto it', () => {
    const floor = (x: number): boolean => x < 3;
    const p = createClickPlayer(fake(() => T(0, 0)), opts({ walk: floor, boss: null }));
    expect(p.click(10, { tile: T(5, 0) })).toBe(true);
    for (let t = 10; t < 30; t++) expect(floor(mine(p.frame(t)).tile.x)).toBe(true);
    expect(mine(p.frame(12)).tile).toEqual(T(2, 0));
  });

  it('gives the same frames asked out of order', () => {
    const mk = () => createClickPlayer(fake(zigzag), opts({ stride: 2 }));
    const a = mk(), b = mk();
    a.click(10, { tile: T(-4, 3) });
    b.click(10, { tile: T(-4, 3) });
    const fwd = Array.from({ length: 40 }, (_, i) => a.frame(10 + i).actors);
    const back = Array.from({ length: 40 }, (_, i) => b.frame(49 - i).actors).reverse();
    expect(back).toEqual(fwd);
  });

  it('a new click replaces the order from where he stands', () => {
    const p = createClickPlayer(fake(() => T(0, 0)), opts({ boss: null }));
    p.click(10, { tile: T(5, 0) });
    p.click(12, { tile: T(2, 3) });
    expect(mine(p.frame(12)).tile).toEqual(T(2, 0));
    expect(mine(p.frame(15)).tile).toEqual(T(2, 3));
  });

  it('attack on what he fights: back to the scene at once while away, nothing to do while in it', () => {
    const p = createClickPlayer(fake(() => T(0, 0)), opts());
    expect(p.attackable('n0')).toBe(true);
    expect(p.attackable('p1')).toBe(false);
    expect(p.click(10, { target: 'n0' })).toBe(true);
    expect(mine(p.frame(11)).tile).toEqual(T(0, 0));
    p.click(20, { tile: T(-5, 0) });
    p.click(22, { target: 'n0' });
    expect(mine(p.frame(22)).tile).toEqual(T(-2, 0));
    expect(mine(p.frame(23))).toMatchObject({ tile: T(0, 0), moveMode: 'run' });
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
