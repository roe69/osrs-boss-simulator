import { describe, expect, it } from 'vitest';
import { CYCLES_PER_TICK } from '../shared';
import { MOTE, landedAt } from '../render/loot';
import { createScenePlayer, parseScene, sceneManifest, sceneProps, type SceneAnchor, type SceneDefs, type StageScene } from './stageScene';

const C = CYCLES_PER_TICK;
const DEFS: SceneDefs = {
  obj: () => undefined,
  npc: () => ({ size: 1, standSeq: 77, name: 'Dummy' }),
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
};
/** A size 4 boss facing south at 100,100: its centre is (102, 102). */
const BOSS: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 4, orientation: 0, key: 'n4', attackSeq: 555, scale: 1 };

const base: StageScene = {
  loop: 20,
  actors: [{ id: 'p', player: [], at: [3, 3] }],
  items: [],
};
const withItem = (item: Record<string, unknown>): unknown => ({ ...base, items: [{ id: 'a', item: 4151, at: [0, 0], ...item }] });
const error = (data: unknown): string => {
  const r = parseScene(data);
  return 'error' in r ? r.error : '';
};

describe('loot scene fields: parsing', () => {
  it('takes beam, orbit, hover, drop and appear', () => {
    for (const f of [
      { beam: [255, 186, 72] },
      { appear: 4, beam: [176, 96, 255] },
      { orbit: { around: 'boss', radius: 3, periodTicks: 40, phase: 0.25 } },
      { orbit: { around: 'p', radius: 1.5, periodTicks: -24 } },
      { orbit: { around: [2, 1], radius: 2, periodTicks: 8 }, hover: true },
      { hover: { amp: 12, periodTicks: 6 } },
      { drop: { from: 'boss', tick: 3 }, beam: [255, 186, 72] },
      { drop: { from: 'p', tick: 0 } },
    ]) expect(parseScene(withItem(f)), JSON.stringify(f)).toHaveProperty('scene');
  });

  it('refuses a bad beam, appear, orbit, hover or drop', () => {
    expect(error(withItem({ beam: [255, 186] }))).toMatch(/beam/);
    expect(error(withItem({ beam: [256, 0, 0] }))).toMatch(/beam/);
    expect(error(withItem({ appear: 20 }))).toMatch(/appear/);
    expect(error(withItem({ orbit: { around: 'nobody', radius: 2, periodTicks: 10 } }))).toMatch(/around/);
    expect(error(withItem({ orbit: { around: 'a', radius: 2, periodTicks: 10 } }))).toMatch(/around/);
    expect(error(withItem({ orbit: { around: 'boss', radius: 0, periodTicks: 10 } }))).toMatch(/radius/);
    expect(error(withItem({ orbit: { around: 'boss', radius: 99, periodTicks: 10 } }))).toMatch(/radius/);
    expect(error(withItem({ orbit: { around: 'boss', radius: 2, periodTicks: 1 } }))).toMatch(/periodTicks/);
    expect(error(withItem({ orbit: { around: 'boss', radius: 2, periodTicks: 2.5 } }))).toMatch(/periodTicks/);
    expect(error(withItem({ orbit: { around: 'boss', radius: 2, periodTicks: 10, phase: 2 } }))).toMatch(/phase/);
    expect(error(withItem({ hover: false }))).toMatch(/hover/);
    expect(error(withItem({ hover: { amp: -1 } }))).toMatch(/amp/);
    expect(error(withItem({ drop: { from: 'a', tick: 1 } }))).toMatch(/from/);
    expect(error(withItem({ drop: { from: 'boss', tick: 20 } }))).toMatch(/tick/);
  });

  it('refuses a key the new options do not know, and a drop that also orbits or appears', () => {
    expect(error(withItem({ orbit: { around: 'boss', radius: 2, periodTicks: 10, speed: 3 } }))).toMatch(/no speed/);
    expect(error(withItem({ hover: { height: 3 } }))).toMatch(/no height/);
    expect(error(withItem({ drop: { from: 'boss', tick: 1, bounce: 2 } }))).toMatch(/no bounce/);
    expect(error(withItem({ drop: { from: 'boss', tick: 1 }, orbit: { around: 'boss', radius: 2, periodTicks: 10 } }))).toMatch(/drop/);
    expect(error(withItem({ drop: { from: 'boss', tick: 1 }, appear: 2 }))).toMatch(/drop/);
  });

  it('takes a tumble, normalises its axis, refuses a zero axis, a bad speed or a stray key', () => {
    const r = parseScene(withItem({ tumble: { axis: [0, 3, 4], speed: 20 } }));
    expect(r).toHaveProperty('scene');
    const o = createScenePlayer((r as { scene: StageScene }).scene, BOSS, DEFS, 0).frame(0).objs[0]!;
    expect(o.tumble!.x).toBeCloseTo(0);
    expect(o.tumble!.y).toBeCloseTo(0.6);
    expect(o.tumble!.z).toBeCloseTo(0.8);
    expect(o.tumble!.speed).toBeCloseTo(20 / C);
    expect(error(withItem({ tumble: { axis: [0, 0, 0], speed: 20 } }))).toMatch(/axis/);
    expect(error(withItem({ tumble: { axis: [1, 0], speed: 20 } }))).toMatch(/axis/);
    expect(error(withItem({ tumble: { axis: [1, 0, 0], speed: 1.5 } }))).toMatch(/speed/);
    expect(error(withItem({ tumble: { axis: [1, 0, 0], speed: 20, tilt: 1 } }))).toMatch(/no tilt/);
  });

  it('keeps the old item format as it was', () => {
    const s = { loop: 4, items: [{ id: 'i', item: 4151, at: [0, 0], height: 96, spin: 32, scale: 128, flat: false }] };
    expect(parseScene(s)).toEqual({ scene: s });
  });

  it('an item can be drawn as an npc (a pet as its creature): the view carries the npc and it moves like any item', () => {
    expect(error(withItem({ npc: -1 }))).toMatch(/npc/);
    const r = parseScene(withItem({ npc: 5893, orbit: { around: 'boss', radius: 2, periodTicks: 20 }, tumble: { axis: [0, 1, 0], speed: 400 } }));
    if ('error' in r) throw new Error(r.error);
    const o = createScenePlayer(r.scene, BOSS, DEFS, 0).frame(1).objs[0]!;
    expect(o).toMatchObject({ item: 4151, npc: 5893 });
    expect(o.orbit).toBeDefined();
    expect(o.tumble).toBeDefined();
    // The npc's def and model load with the scene.
    expect(sceneManifest(r.scene, []).npcs).toContain(5893);
  });
});

describe('loot scene fields: frames', () => {
  it('orbits the boss centre at its radius, in world tiles, phase spread by item', () => {
    const s = parseScene({
      loop: 40,
      items: [0, 1, 2, 3].map((i) => ({ id: `i${i}`, item: 4151, at: [0, 0], orbit: { around: 'boss', radius: 3, periodTicks: 40, phase: i / 4 }, beam: [255, 186, 72] })),
    });
    const play = createScenePlayer((s as { scene: StageScene }).scene, BOSS, DEFS, 0);
    const f = play.frame(0);
    expect(f.objs).toHaveLength(4);
    for (const [i, o] of f.objs.entries()) {
      expect(o.orbit).toMatchObject({ x: 102, y: 102, radius: 3, period: 40 * C, phase: i / 4 });
      expect(o.beam).toMatchObject({ rgb: [255, 186, 72], k: 1, glints: MOTE.count });
      expect(o.since).toBeUndefined();
    }
  });

  it('takes a beam item its motes (glints 0..max), refusing more', () => {
    const r = parseScene(withItem({ beam: [176, 96, 255], glints: 6 }));
    const play = createScenePlayer((r as { scene: StageScene }).scene, BOSS, DEFS, 0);
    expect(play.frame(0).objs[0]!.beam!.glints).toBe(6);
    expect(error(withItem({ beam: [176, 96, 255], glints: MOTE.max + 1 }))).toMatch(/glints/);
    expect(error(withItem({ beam: [176, 96, 255], glints: 1.5 }))).toMatch(/glints/);
  });

  it('appears at its tick: hidden before, scaled in from then, its beam rising after', () => {
    const r = parseScene(withItem({ appear: 6, beam: [176, 96, 255], hover: true }));
    const play = createScenePlayer((r as { scene: StageScene }).scene, BOSS, DEFS, 100);
    expect(play.frame(105).objs).toHaveLength(0);
    const o = play.frame(106).objs[0]!;
    expect(o.since).toBe(106 * C);
    expect(o.beam!.from).toBeGreaterThan(106 * C);
    expect(o.bob).toMatchObject({ amp: 10, period: 5 * C });
    // The next loop hides it again until its tick.
    expect(play.frame(100 + 20 + 3).objs).toHaveLength(0);
    expect(play.frame(100 + 20 + 6).objs[0]!.since).toBe(126 * C);
  });

  it('drops out of the boss on its tick; the beam rises once it has landed', () => {
    const r = parseScene(withItem({ at: [1, 2], drop: { from: 'boss', tick: 3 }, beam: [255, 186, 72] }));
    const play = createScenePlayer((r as { scene: StageScene }).scene, BOSS, DEFS, 0);
    expect(play.frame(2).objs).toHaveLength(0);
    const o = play.frame(3).objs[0]!;
    expect(o.drop).toMatchObject({ x: 102, y: 102, start: 3 * C });
    expect(o.drop!.height).toBeGreaterThan(0);
    expect(o.beam!.from).toBe(landedAt(o.drop!));
    // The throw leaves from where it was first built this loop.
    expect(play.frame(4).objs[0]!.drop).toEqual(o.drop);
  });

  it('reaches the camera fit round an orbit', () => {
    const r = parseScene(withItem({ orbit: { around: 'boss', radius: 3, periodTicks: 40 } }));
    const props = sceneProps((r as { scene: StageScene }).scene, 4, 1);
    const orb = props.find((p) => p.radius > 3 * 128)!;
    expect(orb).toMatchObject({ x: 0, z: 0 });
  });
});
