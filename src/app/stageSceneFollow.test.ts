import { describe, expect, it } from 'vitest';
import { createScenePlayer, parseScene, type SceneAnchor, type SceneDefs, type SceneFrame } from './stageScene';
import { createFollowPlayer, followStep, FOLLOW_TELEPORT } from './stageFollow';
import { clickCombat, createClickPlayer } from './stageClick';
import { forcedPoint, Motion, PLAYER_TURN, type MoverInfo } from '../render/motion';
import type { ActorView, Tile, WorldSnapshot } from '../shared';

const DEFS: SceneDefs = {
  obj: () => undefined,
  npc: () => ({ size: 1, standSeq: 77, name: 'Dummy' }),
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
};
const BOSS: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 4, orientation: 0, key: 'n4', attackSeq: 555, scale: 1 };
const T = (x: number, y: number): Tile => ({ x, y, plane: 0 });
const span = (a: Tile, b: Tile): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const on = (a: Tile, b: Tile): boolean => a.x === b.x && a.y === b.y;

describe('followStep', () => {
  const open = (): boolean => true;
  it('stands orthogonally next to the tile he stood on, never on it or on him', () => {
    expect(followStep(T(-1, 0), T(0, 0), [T(1, 0)], 1, 1, open)).toEqual([]);
    // Diagonal to it: one straight step.
    expect(followStep(T(-1, -1), T(0, 0), [T(1, 0)], 1, 1, open)).toEqual([T(0, -1)]);
  });

  it('walks a tile a tick after a walker and two after a runner, diagonally first', () => {
    expect(followStep(T(-3, -2), T(0, 0), [T(1, 0)], 1, 1, open)).toEqual([T(-2, -1)]);
    expect(followStep(T(-4, 0), T(0, 0), [T(2, 0)], 1, 2, open)).toEqual([T(-3, 0), T(-2, 0)]);
  });

  it('goes round a wall, never cutting its corner', () => {
    const wall = (t: Tile): boolean => t.x === 1 && Math.abs(t.y) <= 2;
    let pet = T(-1, 0);
    for (let k = 0; k < 12; k++) {
      const s = followStep(pet, T(3, 0), [T(3, 0)], 1, 1, (t) => !wall(t));
      for (const t of s) expect(wall(t)).toBe(false);
      pet = s.at(-1) ?? pet;
    }
    expect(span(pet, T(3, 0))).toBe(1);
  });

  it('steps out of his way when he walks onto it', () => {
    // He walked from (1, 0) onto its tile (0, 0); it must leave, and not onto him or the tile he left.
    const s = followStep(T(0, 0), T(1, 0), [T(0, 0)], 1, 1, (t) => !on(t, T(0, 0)));
    expect(s).toHaveLength(1);
    expect(on(s[0]!, T(0, 0)) || on(s[0]!, T(1, 0))).toBe(false);
  });

  it('a 2x block steps clear of him when he walks onto it', () => {
    const s = followStep(T(0, 0), T(0, 2), [T(0, 1), T(0, 0)], 2, 2, open);
    const end = s.at(-1)!;
    expect(s.length).toBeGreaterThan(0);
    for (const o of [T(0, 0), T(0, 1), T(0, 2)]) expect(Math.abs(end.x - o.x) < 2 && Math.abs(end.y - o.y) < 2).toBe(false);
  });

  it('steps in world tiles in a scene scaled 2x and stands a block away', () => {
    expect(followStep(T(-4, 0), T(2, 0), [T(4, 0)], 2, 2, open)).toEqual([T(-3, 0), T(-2, 0)]);
    expect(followStep(T(0, 0), T(2, 0), [T(4, 0)], 2, 2, open)).toEqual([]);
  });
});

/** A scene player with its followers walked, and the per-tick views of `id`. */
const play = (scene: Record<string, unknown>, anchor: SceneAnchor = BOSS) => {
  const r = parseScene(scene);
  if ('error' in r) throw new Error(r.error);
  return { p: createFollowPlayer(createScenePlayer(r.scene, anchor, DEFS, 0)), scene: r.scene };
};
const viewIn = (f: SceneFrame, key: string | undefined): ActorView | undefined => f.actors.find((v) => v.key === key);

const SEQS = { stand: 808, walk: 819, back: -1, left: -1, right: -1, run: 824, runBack: -1, runLeft: -1, runRight: -1, turnLeft: -1, turnRight: -1 };
const INFO = (a: ActorView): MoverInfo => ({ seqs: SEQS, turnSpeed: a.kind === 'player' ? PLAYER_TURN : 32, rotates: true, action: () => null });
const tileAt = (x: number, y: number): Tile => T(Math.floor(x / 128), Math.floor(y / 128));

/**
 * Ticks `from`..`ticks` drawn as the renderer does (Motion, 6 frames a tick): the pet is never on his tile, starts
 * where it ended the tick before (a snap only when he was put down himself), steps at most two tiles, and either
 * stands orthogonally next to the tile he is DRAWN on at the tick's start (his local point) or ends nearer it.
 * Returns the furthest it was from that tile (Chebyshev, world tiles) and the nearest the two were drawn (tiles).
 */
const followsWell = (p: ReturnType<typeof play>['p'], ticks: number, unit = 1, from = 1): { worst: number; nearest: number } => {
  const me = p.keys.get('me'), pet = p.keys.get('pet');
  const motion = new Motion();
  let worst = 0, nearest = Infinity;
  for (let t = 0; t <= ticks; t++) {
    const f = p.frame(t), g = p.frame(t - 1);
    // His drawn tile at the start of tick t: the renderer's mover after tick t - 1.
    const m = motion.get(me!);
    const start = m && tileAt(m.x, m.y);
    const a = viewIn(f, pet), o = viewIn(f, me), ow = viewIn(g, me), aw = viewIn(g, pet);
    for (let i = 0; i < 6; i++) {
      motion.update({ tick: t, actors: f.actors } as unknown as WorldSnapshot, t * 30 + i * 5, 0, 0, INFO);
      const mm = motion.get(me!), pm = motion.get(pet!);
      if (t < from || !mm || !pm || !a || !o) continue;
      const [ox, oy] = forcedPoint(o, t * 30 + i * 5, 0, 0) ?? [mm.x, mm.y];
      nearest = Math.min(nearest, Math.hypot(ox - pm.x, oy - pm.y) / 128);
    }
    if (t < from || !a || !o || !ow || !aw || !start) continue;
    const ctx = `tick ${t}: him ${o.prevTile.x},${o.prevTile.y} -> ${o.tile.x},${o.tile.y} (drawn ${start.x},${start.y}), pet ${a.prevTile.x},${a.prevTile.y} -> ${a.tile.x},${a.tile.y}`;
    expect(Math.abs(a.tile.x - o.tile.x) < unit && Math.abs(a.tile.y - o.tile.y) < unit, ctx).toBe(false);
    expect(a.prevTile, ctx).toEqual(aw.tile);
    const jumped = !on(o.prevTile, ow.tile) || (o.moveMode === 'teleport' && !o.forceMove);
    if (a.moveMode === 'teleport') expect(jumped, ctx).toBe(true);
    else expect(span(a.prevTile, a.tile), ctx).toBeLessThanOrEqual(2);
    if (jumped || o.forceMove) continue;
    const d0 = span(a.prevTile, start), d1 = span(a.tile, start);
    const beside = d1 === unit && Math.min(Math.abs(a.tile.x - start.x), Math.abs(a.tile.y - start.y)) < unit;
    // Out of his way (he walks over its tile this tick or the next) is the one move that may not close in.
    const on2 = viewIn(p.frame(t + 1), me)!;
    const pushed = [start, o.tile, ...(o.steps ?? []), o.prevTile, ...(on2.steps ?? []), on2.tile].some((s) => Math.abs(s.x - a.prevTile.x) < unit && Math.abs(s.y - a.prevTile.y) < unit);
    if (!pushed) expect(beside || d1 < d0 || (d1 === d0 && a.moveMode === 'none' && d0 <= unit), ctx).toBe(true);
    worst = Math.max(worst, d1);
  }
  return { worst, nearest };
};

/** At most `far` tiles from his drawn tile, and never drawn within `near` tiles of him. */
const expectFollows = (w: { worst: number; nearest: number }, far: number, near = 0.5): void => {
  expect(w.worst).toBeLessThanOrEqual(far);
  expect(w.nearest).toBeGreaterThanOrEqual(near);
};

describe('actor follows', () => {
  const strafe = (extra: Record<string, unknown> = {}, steps?: unknown[]) => ({
    loop: 12,
    actors: [
      { id: 'me', player: [], at: [3, 2] },
      { id: 'pet', npc: 5, at: [2, 2], follows: 'me', face: 'me', fit: false, ...extra },
    ],
    // He runs back and forth along his row, through the tile beside him.
    steps: steps ?? [
      { at: 2, actor: 'me', move: { to: [1, 2], run: true } },
      { at: 6, actor: 'me', move: { to: [3, 2], run: true } },
    ],
  });

  it('follows him as he is drawn: never on him, no jumps, a step toward where he just stood, as fast as he goes', () => {
    const { p } = play(strafe());
    expectFollows(followsWell(p, 40), 2);
    // Standing it faces him; walking, its way.
    for (let t = 1; t < 24; t++) {
      const a = viewIn(p.frame(t), p.keys.get('pet'))!;
      if (a.moveMode === 'none') expect(a.facing).toBe(p.keys.get('me'));
      else expect(a.facing).toBeNull();
    }
  });

  it('keeps up with a long run, at his speed', () => {
    const { p } = play(strafe({}, [
      { at: 1, actor: 'me', move: { to: [3, 14], run: true } },
      { at: 9, actor: 'me', move: { to: [3, 2], run: true } },
    ]), { ...BOSS, tile: T(100, 80) });
    expectFollows(followsWell(p, 30), 2);
  });

  it('is the same on a slot turned off the map grid and over a floor with holes', () => {
    const holes = (x: number, y: number): boolean => ((x * 7 + y * 13) % 6) !== 0;
    const { p } = play(strafe(), { ...BOSS, orientation: 293, floor: holes });
    // A sixth of the floor gone leaves it fewer ways aside as he runs back past it.
    expectFollows(followsWell(p, 40), 3, 0.4);
    for (let t = 0; t < 40; t++) {
      const a = viewIn(p.frame(t), p.keys.get('pet'))!;
      expect(p.floor!(a.tile.x, a.tile.y), `tick ${t}`).toBe(true);
    }
  });

  it('runs after an exact move, never snapping with it', () => {
    const { p } = play(strafe({}, [
      { at: 2, actor: 'me', move: { to: [3, 5], exact: 20 } },
      { at: 5, actor: 'me', move: { to: [3, 2], run: true } },
    ]));
    // He runs straight back over where it followed him to: they pass as in the game (it steps aside that tick).
    expectFollows(followsWell(p, 40), 3, 0.1);
    for (let t = 1; t < 40; t++) expect(viewIn(p.frame(t), p.keys.get('pet'))!.moveMode).not.toBe('teleport');
  });

  it('is put back with him when the loop puts him back, as at the loop start', () => {
    // He walks away and the loop puts him home again (no walk back).
    const { p } = play(strafe({}, [{ at: 2, actor: 'me', move: { to: [3, 7] } }]));
    expectFollows(followsWell(p, 40), 2);
    const pet = (t: number): ActorView => viewIn(p.frame(t), p.keys.get('pet'))!;
    expect(pet(12).moveMode).toBe('teleport');
    for (const t of [12, 13, 24, 25]) expect(pet(t).tile).toEqual(pet(t % 12).tile);
  });

  it('is put down beside him when he is out of its reach', () => {
    const { p } = play(strafe({}, [{ at: 2, actor: 'me', move: { to: [3, 2 + FOLLOW_TELEPORT + 2], exact: 10 } }]), { ...BOSS, tile: T(100, 60) });
    const a = viewIn(p.frame(2), p.keys.get('pet'))!, o = viewIn(p.frame(2), p.keys.get('me'))!;
    expect(a.moveMode).toBe('teleport');
    expect(span(a.tile, o.tile)).toBe(1);
  });

  it('agrees whatever order its ticks are asked in', () => {
    const a = play(strafe()).p, b = play(strafe()).p;
    const order = [20, 18, 22, 19, 5, 21, 30];
    const got = new Map(order.map((t) => [t, viewIn(a.frame(t), a.keys.get('pet'))!.tile]));
    for (let t = 0; t <= 30; t++) {
      const v = viewIn(b.frame(t), b.keys.get('pet'))!;
      if (got.has(t)) expect(got.get(t), `tick ${t}`).toEqual(v.tile);
    }
  });

  it('follows his click walk away and back, the one walk for both', () => {
    const r = parseScene({
      ...strafe(),
      steps: [{ at: 0, actor: 'me', seq: 390 }, { at: 1, actor: 'boss', by: 'me', hit: { amount: 3 } }, { at: 4, actor: 'me', seq: 390 }, { at: 5, actor: 'boss', by: 'me', hit: { amount: 3 } }],
    });
    if ('error' in r) throw new Error(r.error);
    const fight = clickCombat(r.scene, false)!;
    const base = createScenePlayer(r.scene, BOSS, DEFS, 0);
    const p = createFollowPlayer(createClickPlayer(base, { id: 'me', stride: 1, walk: () => true, boss: { ...BOSS.tile, size: BOSS.size }, attack: fight.attack, scene: r.scene }));
    const home = viewIn(p.frame(6), p.keys.get('me'))!.tile;
    expect(p.click(6, { tile: T(home.x - 6, home.y - 4) })).toBe(true);
    expectFollows(followsWell(p, 50, 1, 7), 2);
    // He went and came back.
    const went = Array.from({ length: 40 }, (_, i) => span(viewIn(p.frame(i + 7), p.keys.get('me'))!.tile, home));
    expect(Math.max(...went)).toBeGreaterThanOrEqual(5);
    expect(went.at(-1)).toBe(0);
  });

  it('shows only while its owner does', () => {
    const { p } = play({ ...strafe(), steps: [{ at: 3, hide: ['me'] }, { at: 6, show: ['me'] }] });
    const has = (t: number, id: string): boolean => p.frame(t).actors.some((v) => v.key === p.keys.get(id));
    expect([2, 3, 4, 6].map((t) => has(t, 'pet'))).toEqual([true, false, false, true]);
  });

  it('keeps to followTiles', () => {
    // He stands; the one tile it may use is behind him, not the side tile its `at` names.
    const { p } = play({ ...strafe({ followTiles: [[3, 1]] }), steps: [] });
    const probe = parseScene({ loop: 12, actors: [{ id: 'x', npc: 5, at: [3, 1] }] });
    if ('error' in probe) throw new Error('parse');
    const want = createScenePlayer(probe.scene, BOSS, DEFS, 0).frame(1).actors[0]!.tile;
    for (let t = 0; t < 12; t++) expect(viewIn(p.frame(t), p.keys.get('pet'))!.tile).toEqual(want);
  });

  it('stands on its one followTile when it is diagonal to him, never on the rocks beside him', () => {
    // A miner between three rocks: the only open tile is on his corner.
    const { p } = play({ ...strafe({ followTiles: [[4, 1]] }), steps: [] });
    const probe = parseScene({ loop: 12, actors: [{ id: 'x', npc: 5, at: [4, 1] }] });
    if ('error' in probe) throw new Error('parse');
    const want = createScenePlayer(probe.scene, BOSS, DEFS, 0).frame(1).actors[0]!.tile;
    for (let t = 0; t < 30; t++) expect(viewIn(p.frame(t), p.keys.get('pet'))!.tile, `tick ${t}`).toEqual(want);
  });

  it('never stands on blocked floor when every side of him is blocked, walking or put down', () => {
    const probe = play({ ...strafe(), steps: [] }).p;
    const home = viewIn(probe.frame(0), probe.keys.get('me'))!.tile;
    // Rocks on his four sides and on the tile he runs to.
    const rock = (x: number, y: number): boolean => span(T(x, y), home) === 1 && (x === home.x || y === home.y);
    const { p } = play(strafe(), { ...BOSS, floor: (x, y) => !rock(x, y) });
    for (let t = 0; t < 40; t++) {
      const a = viewIn(p.frame(t), p.keys.get('pet'));
      expect(a, `tick ${t}`).toBeDefined();
      expect(p.floor!(a!.tile.x, a!.tile.y), `tick ${t} ${a!.tile.x},${a!.tile.y}`).toBe(true);
    }
  });

  it('walks off floor fire round him and keeps off it while it burns', () => {
    const fire = [[2, 2], [4, 2], [3, 1], [3, 3]].map((at) => ({ at: 4, mapAnim: { id: 1434, at, height: 0 } }));
    const { p } = play({ ...strafe(), steps: fire });
    const burning = p.frame(4).mapAnims.map((m) => m.tile);
    expect(burning).toHaveLength(4);
    for (let t = 4; t < 7; t++) {
      const a = viewIn(p.frame(t), p.keys.get('pet'))!;
      expect(burning.some((b) => on(b, a.tile)), `tick ${t} ${a.tile.x},${a.tile.y}`).toBe(false);
    }
  });

  it('is not drawn while no tile near him is clear', () => {
    const probe = play({ ...strafe(), steps: [] }).p;
    const home = viewIn(probe.frame(0), probe.keys.get('me'))!.tile;
    const { p } = play({ ...strafe(), steps: [] }, { ...BOSS, floor: (x, y) => on(T(x, y), home) });
    for (let t = 0; t < 12; t++) expect(viewIn(p.frame(t), p.keys.get('pet')), `tick ${t}`).toBeUndefined();
    expect(viewIn(p.frame(3), p.keys.get('me'))).toBeDefined();
  });

  it('refuses a follower that walks itself, follows itself or follows a follower', () => {
    const bad = (s: Record<string, unknown>) => 'error' in parseScene(s);
    expect(bad({ ...strafe(), steps: [{ at: 1, actor: 'pet', move: { to: [0, 0] } }] })).toBe(true);
    expect(bad({ loop: 4, actors: [{ id: 'a', npc: 5, at: [0, 0], follows: 'a' }] })).toBe(true);
    expect(bad({ loop: 4, actors: [{ id: 'me', player: [], at: [0, 0] }, { id: 'a', npc: 5, at: [1, 0], follows: 'me' }, { id: 'b', npc: 5, at: [2, 0], follows: 'a' }] })).toBe(true);
    expect(bad({ loop: 4, actors: [{ id: 'me', player: [], at: [0, 0] }, { id: 'a', npc: 5, at: [1, 0], followTiles: [[1, 0]] }] })).toBe(true);
    expect(bad(strafe())).toBe(false);
  });
});
